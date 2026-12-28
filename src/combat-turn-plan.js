// Compare the turn an enemy will actually get to take. Estimate attacks
// from visible positions and observed capabilities, never from a hostile
// spell list, the encounter identifier or a future roll.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const hp=u=>u.hp+u.temp;
const ready=u=>u.hp>0 && !u.locked && !u.threat.skip;
function add(c,name,value) {
  if (!Number.isFinite(value) || Math.abs(value)<.1) return;
  (c.factors??=[]).push({name,value});
  c.score+=value;
}

function opportunity(state,a,b) {
  const t=a.threat;
  const {distance,cover,vertical}=state.line(a,b);
  const step=distance<=a.speed+a.reach+.51 && (vertical<.01 || a.flying);
  const ray=(t.bow || t.cast) && distance<=a.range+a.speed+.51;
  if (!step && !ray) return 0;
  const hit=clamp((21+t.hit-b.ac)/20,.12,.95)*(a.impaired?.55:1);
  const weapon=step || ray && t.bow?hit*t.damage*t.attacks:0;
  const magic=ray && t.cast?t.magic*(t.area?1.25:.8):0;
  return Math.max(weapon,magic)*(cover===Infinity?.24:1);
}

function priorities(state,team,foes) {
  const targets=new Map();
  const ranged=u=>u.threat.bow || u.threat.cast || u.range>=30;
  const answer=u=>ranged(u) || u.flying;
  const ground=team.filter(a=>!answer(a));
  const coverAir=ground.length && foes.some(e=>e.flying && ranged(e));
  const air=team.some(a=>a.flying && ranged(a)) && foes.some(e=>!answer(e));
  const shooters=air?foes.filter(answer).length:0;
  for (const e of foes) {
    let support=0,soon=0,output=0;
    for (const a of team) {
      output=Math.max(output,opportunity(state,e,a));
      if (a!==state.self) {
        const hit=opportunity(state,a,e);
        support+=hit;
        if (a.wait<e.wait) soon+=hit;
      }
    }
    const t=e.threat;
    const soft=e.caster && !t.bow && e.ac<18;
    const pressure=output+Math.max(0,t.healPower*t.aid*.8)+
      (t.disable || t.stun?5:0)+(e.focus?4:0);
    const leverage=(t.area?13:soft?7:0)+(t.healer?17:9*t.aid)+(t.stun || t.disable?6:0);
    // A flyer can outlast a whole group that cannot reach it. Use the
    // shots we have now, even if a wounded ground target is closer. From
    // the other side, protect a surviving flyer by clearing enemy bows.
    let airPriority=0;
    if (coverAir && e.flying && ranged(e) && ground.some(a=>state.line(a,e).vertical>0))
      airPriority=team.length-ground.length<=1?76:50;
    if (air && answer(e)) airPriority=Math.max(airPriority,shooters===1?40:21);
    targets.set(e.id,{e,soon,support,pressure,leverage,airPriority});
  }
  return targets;
}

function triage(c,state,foes,canAttack) {
  const s=c.plan.spell;
  let revives=0,danger=0,need=0;
  for (const r of c.rows) {
    const u=state.friends.find(a=>a.id===r.token.id);
    if (!u) continue;
    if (u.hp<=0) {revives++;continue;}
    const loss=foes.reduce((n,e)=>n+opportunity(state,e,u)/(1+.18*e.wait),0);
    danger=Math.max(danger,loss/Math.max(1,hp(u)));
    need+=r.gain*clamp(loss/Math.max(1,hp(u)),0,1);
  }
  if (revives) {
    if (s.bonus) add(c,'用附赠动作救援，保留主动作',17);
    if (s.cost.slot && c.rows.length===1) add(c,'单人救援的法术位消耗',-4*(s.cost.level-1));
    return;
  }
  if (canAttack && !s.bonus && !c.potential)
    add(c,'治疗占用本轮进攻机会',-clamp(27-need*.8,7,27));
  if (danger<.4 && (s.cost.slot || s.cost.resource))
    add(c,'保留治疗应对集火与倒地',-clamp(44-need*2,9,44));
}

export function rateTurn(state,candidates,until) {
  const team=state.friends.filter(ready),foes=state.foes.filter(ready);
  if (!foes.length || !team.length || performance.now()>=until) return;
  const targets=priorities(state,team,foes);
  const mean=Array.from(targets.values()).reduce((n,e)=>n+e.pressure,0)/foes.length;
  const lines=new Map();
  for (const c of candidates) if (c.kind==='attack' && !c.enemy.down && c.plan.range.ranged &&
      !c.disengage && !c.route?.risks.length && c.outlook?.effective>0) {
    const key=c.enemy.token.id;
    lines.set(key,Math.max(lines.get(key)??0,c.plan.chance));
  }
  const canAttack=candidates.some(c=>!c.disengage && (c.kind==='attack' && !c.enemy.down && c.outlook?.effective>0 ||
    c.plan?.spell?.damage && !c.plan.spell.bonus && c.effective>0));
  for (const c of candidates) {
    if (performance.now()>=until) break;
    const s=c.plan?.spell;
    if (s?.heal) {
      triage(c,state,foes,canAttack);
      continue;
    }
    if (s?.id==='greater-invisibility' && c.rows.some(r=>r.token.id===state.self.id)) {
      const risk=foes.reduce((sum,e)=>sum+opportunity(state,e,state.self),0);
      const urgency=team.length===1?65:12;
      add(c,'保留攻击能力并减少持续暴露',urgency+Math.min(38,risk*1.6));
    }
    if (c.potential || !s && c.kind!=='attack') continue;
    const odds=c.outlook?.burst??c.outlook;
    if (!s && !c.enemy.down && c.plan.range.ranged && c.plan.chance<.5) {
      const best=lines.get(c.enemy.token.id)??0;
      add(c,'放弃可用的清晰射线',-Math.max(0,best-c.plan.chance-.12)*50);
    }
    const hits=c.rows??(odds?[{token:c.enemy.token,gain:odds.effective,drop:odds.drop}]:[]);
    let value=0,damage=0,air=0,disabled=0;
    for (const r of hits) {
      const t=targets.get(r.token.id);
      if (!t) continue;
      const {e,pressure,support,soon,leverage}=t;
      damage+=r.gain;
      const p=clamp((pressure+4)/(mean+4),.35,2.2);
      const denied=r.drop+(1-r.drop)*(r.denial??0);
      // Several foes losing their next action together buys an opening
      // for the rest of the team. Count likely failures, not figures
      // touched by a template or already unable to act.
      if (s && !s.damage && (s.hpPool || s.when?.wake)) disabled+=r.denial??0;
      if (foes.length>1) {
        const progress=clamp((r.gain+.6*support+.4*soon)/hp(e),0,1);
        value+=(p-1)*(denied*24+Math.min(14,r.gain));
        value+=progress*Math.min(19,r.gain*1.5)*(1-denied)*p;
        // Score a target only to the extent that this attack can change
        // its next turn. A healer or area attacker can reverse several
        // allies' work, especially when concentrating under weak cover.
        const impact=clamp(.35*progress+.65*denied+r.gain/24,0,1);
        value+=leverage*impact;
        if (t.airPriority && r.gain>0)
          air+=t.airPriority*clamp(.12+.45*progress+.4*denied+r.gain/35,0,1);
        if (e.focus && r.gain>0) {
          const hits=c.kind==='attack'?(c.curve?.rays??1)*c.plan.chance:0;
          value+=Math.min(16,r.gain*.6+hits*4)*(1-denied);
        }
        if (r.gain && !s && c.route?.risks.length && !c.disengage && !c.plan.range.ranged &&
            denied<.5 && foes.some(a=>a!==e && state.line(state.self,a).distance<=state.self.reach+.51 &&
            (a.threat.bow || a.ac<17 || a.threat.area))) value-=23*(1-denied);
      }
      if (e.threat.ready && e.threat.shield && s?.missile) value-=Math.min(85,r.gain*3+35*r.drop);
      if (e.threat.ready && e.threat.deflect && !s && c.plan.range.ranged && !e.threat.skip) {
        const blocked=Math.min(r.gain,c.plan.chance*e.threat.deflection);
        value-=Math.min(36,blocked*3.5+12*r.drop);
      }
      if (s?.id==='hold-person' && !e.impaired && !e.bound) value+=r.denial*Math.min(53,14+soon*2+.4*support);
      if (s?.id==='tashas-mind-whip-tce' && !e.threat.cast && !e.threat.bow &&
          team.every(a=>state.line(a,e).distance>e.reach+.51))
        value+=r.chance*Math.min(33,pressure*2);
    }
    add(c,'压制能反击或施救的目标',clamp(value,-80,70));
    add(c,'争取制空，避免留下近战无法触及的射手',Math.min(85,air));
    if (disabled>1.5) add(c,'同时限制多名仍能行动的敌人',Math.min(30,(disabled-1.5)*22));
    if (s && hits.length>1 && damage>44) add(c,'多目标实际削血',Math.min(86,(damage-44)*1.65));
  }
}
