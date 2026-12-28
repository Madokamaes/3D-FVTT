import { prepareAttack, turnWeapons } from './basic-attack.js';
import { damageConfig } from './basic-attack-rolls.js';
import { criticalChance, expectedRolls, laterAttack, repeatDice } from './combat-advice-score.js';
import { projectedToken } from './combat-reach.js';

// Compile only confirmed options. A branch never submits an intent, pays
// for a slot or rolls real dice. A new observation follows every live step.
function quantiles(weights) {
  if (!weights?.size) return null;
  const a=[...weights].sort((a,b)=>a[0]-b[0]);
  const result=new Float32Array(256);
  let i=0,p=a[0][1];
  for (let k=0;k<result.length;k++) {
    while ((k+.5)/256>p && i+1<a.length) p+=a[++i][1];
    result[k]=a[i][0];
  }
  return result;
}

function physical(item) {
  const types=item?.system?.damage?.base?.types;
  return !!types && [...types].some(k=>['bludgeoning','piercing','slashing'].includes(k));
}

export function compilePlans(ctx,turn,state,decision,options,followups) {
  const units=state.observation.units;
  const index=new Map(units.map((u,i)=>[u.id,i]));
  const prepared=new WeakMap(),weapons=new Map(),strikes=new Map();
  const series=turn.record?.sequence??decision.series?.sequence;
  if (series?.length) for (const w of turnWeapons(turn)) if (!w.offhand && !w.hew) weapons.set(w.key,w);
  const targets=new Map(options.filter(c=>c.enemy).map(c=>[c.enemy.token.id,c.enemy.token]));
  for (const u of state.foes) if (!u.locked && !targets.has(u.id)) targets.set(u.id,ctx.canvas.tokens.get(u.id));

  // Follow-ups must have a real attack line from the same projected body.
  // Do not copy a first-hit rider or smite to every swing or new target.
  function choices(mover,w,first,powerTarget) {
    const key=(mover.key??'here')+'|'+w.key+'|'+first+'|'+(powerTarget??'');
    if (strikes.has(key)) return strikes.get(key);
    const after=mover===state.self?turn:{...turn,source:projectedToken(turn.source,mover)};
    const available=[];
    for (const [id,target] of targets) {
      const j=index.get(id),u=units[j];
      if (!u || !target || u.locked && !u.reserve) continue;
      try {
        const opening=prepareAttack(ctx,after,w,target,{power:id===powerTarget});
        if (opening.reason || !(opening.chance>0)) continue;
        const plan=laterAttack(turn,opening,target.document.actor,id===first);
        const {rolls,critical}=damageConfig(plan,ctx.CONFIG??globalThis.CONFIG,ctx.game.system);
        const curve={};
        const hit=expectedRolls(repeatDice(ctx,after,w,target,plan,rolls,critical),target.document.actor,Math.max(1,u.hp)+u.temp,
          plan.chance,{critical:criticalChance(plan),curve});
        if (!(hit?.effective>0)) continue;
        available.push({j,dice:quantiles(curve.first),chance:plan.chance,attack:true,physical:physical(w.item),
          ranged:plan.range.ranged,priority:u.reserve?0:hit.effective+hit.drop*19+(u.focus?4:0)+(u.wait===1?3:0)});
      } catch { /* An unverifiable follow-up is not a forecast attack. */ }
    }
    available.sort((a,b)=>b.priority-a.priority);
    strikes.set(key,available);
    return available;
  }

  function compile(c) {
    if (prepared.has(c)) return prepared.get(c);
    const s=c.plan?.spell;
    const next=followups.get(c);
    const mover=state.project(c.destination?{points:[c.destination]}:c.route);
    const rows=[],chain=[];
    const risks=c.disengage?[]:[...new Set((c.route?.risks??[]).map(r=>index.get(r.threat?.token.id)).filter(j=>j>0))];
    if (c.kind==='attack') {
      const j=index.get(c.enemy.token.id),curve=c.curve;
      if (j===undefined || !curve?.first) return;
      const hit={j,dice:quantiles(curve.first),chance:c.plan.chance,physical:physical(c.weapon.item),
        attack:true,ranged:c.plan.range.ranged,stun:curve.stun??0};
      rows.push(hit);
      if (!c.weapon.offhand && !c.weapon.hew && !c.weapon.haste && !turn.choice) {
        const more=series?.length?series.slice(1,8):Array(Math.max(0,(curve.rays??1)-1)).fill(c.weapon.key);
        for (const name of more) {
          const w=name===c.weapon.key?c.weapon:weapons.get(name);
          if (!w) break;
          const available=choices(mover,w,c.enemy.token.id,c.plan.power && w===c.weapon?c.enemy.token.id:undefined);
          if (!available.length) break;
          chain.push(available);
        }
      }
    } else if (s) for (const r of c.rows) {
      const j=index.get(r.token.id);
      if (j===undefined) return;
      const curve=!c.potential && r.curve;
      const direct=s.damage && !c.potential;
      const dice=quantiles(curve?.first);
      rows.push({j,dice,repeat:curve?.repeat!==curve?.first?quantiles(curve?.repeat):dice,
        count:curve?.rays??1,shared:!!curve?.shared,attack:!!s.attack,physical:false,ranged:true,
        save:!!s.save,missile:!!s.missile,death:r.branch==='kill'?r.drop:0,nonlethal:s.id==='harm',
        // Reducing a target to zero with Finger of Death leaves it
        // eligible for a save or a rescue under the shared game rules.
        fatal:r.branch==='kill' || r.branch==='dust' || r.branch==='finger' && !state.observation.deathSaves,
        chance:r.chance,control:r.denial??0,hard:s.statuses?.some(k=>
          ['stunned','incapacitated','paralyzed','unconscious','petrified'].includes(k.status)),
        heal:s.heal?r.gain:0,temp:s.heal==='temphp',
        gain:direct?r.gain:0,concentration:!!s.concentration});
    }
    let follow=next && compile(next);
    if (follow && next.curve?.plain) {
      const root={...follow.rows[0],dice:quantiles(next.curve.plain),stun:0};
      follow={...follow,rows:[root]};
    }
    const veil=!follow && (['invisibility','greater-invisibility'].includes(s?.id) && rows.some(r=>r.j===0) ||
      c.kind==='position' && state.self.conditions?.includes('invisible'));
    const ambush=veil && c.escape?.next && compile(c.escape.next);
    const item={mover:follow?.mover??c.escape?.p??mover,rows,chain,risks,follow,veil,ambush,concentration:!!s?.concentration,finish:!!c.enemy?.down,
      closing:c.kind==='approach',position:c.kind==='position',wait:!turn.action &&
        (c.kind==='position' || c.kind==='approach') && !turn.choice && !series?.length};
    prepared.set(c,item);
    return item;
  }
  return compile;
}
