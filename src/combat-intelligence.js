import { ATTACK_MODULE as ID } from './combat-traits.js';
import { blockedRecovery } from './combat-death.js';
import { unseen } from './basic-attack-rules.js';
import { attackCount, combatMovementState, spellRestriction } from './combat-resources.js';
import { feat, levelOf, passive } from './class-features.js';
import { timeFrozen } from './abilities/time-stop.js';

// Only the active GM remembers public actions. Never keep the message,
// Actor, item, amount of a private roll or any remaining enemy resource.
// Separate live combats (and separate offline games with the same IDs).
const memory=new WeakMap();
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const number=(x,d=0)=>Number.isFinite(x)?x:d;

export function observePublicAction(ctx,m) {
  const game=ctx?.game,combat=game?.combat,scene=ctx?.canvas?.scene;
  if (!combat?.started || ctx.gmVisionPreview || !game.user?.isGM || game.users?.activeGM?.id!==game.user.id ||
      m.author?.id!==game.user.id || !m.author?.isGM || m.blind || m.whisper?.length || !m.isContentVisible ||
      !scene || scene.id!==m.speaker?.scene || combat.scene?.id!==scene.id) return;
  const f=m.flags?.[ID],atk=f?.attackResult;
  if (!f || f.spellAudit || !(atk?.summary && !atk.receipt && !atk.error || f.spatialRelease?.id)) return;
  const visible=id=>{
    const t=id && ctx.canvas.tokens?.get(id),d=t?.document;
    return d?.parent===scene && !d.isSecret && !d.hidden && !t.isPreview && t.visible && t.isVisible &&
      !unseen(d.actor?.statuses) && combat.turns.some(c=>!c.hidden && c.tokenId===id) && d;
  };
  const source=visible(m.speaker.token);
  if (!source) return;
  const round=combat.round;
  let ledger=memory.get(combat);
  if (!ledger || ledger.round>round || ledger.scene!==scene.id) {
    ledger={round,scene:scene.id,byToken:new WeakMap(),seen:new Set()};
    memory.set(combat,ledger);
  }
  ledger.round=round;
  const key=(atk?'a':'s')+(atk?.id??f.spatialRelease.id);
  if (ledger.seen.has(key)) return;
  if (ledger.seen.size>=256) ledger.seen.delete(ledger.seen.values().next().value);
  ledger.seen.add(key);
  function get(d) {
    let row=ledger.byToken.get(d);
    if (!row || row.actor!==d.actorId || round-row.round>3) {
      row={round,actor:d.actorId,attacks:0,damage:0,hits:0,count:0};
      ledger.byToken.set(d,row);
    }
    row.round=round;
    return row;
  }
  const row=get(source);
  if (atk && combat.combatant?.tokenId===source.id) {
    if (row.at!==round) {row.at=round;row.count=0;}
    row.attacks=Math.max(row.attacks,++row.count);
    if (atk.riders?.includes('stunning-strike')) row.stun=true;
    if (atk.riders?.some(k=>['sneak-attack','divine-smite','eldritch-smite'].includes(k))) row.burst=true;
  }
  if (f.spatialRelease) row.cast=true;
  let victims=0,total=0,recipients=0,healing=0;
  for (const r of f.impacts??[]) {
    const doc=visible(r.token);
    if (!doc) continue;
    const target=get(doc);
    if (source.disposition*doc.disposition<0) recipients++;
    for (const s of r.notes??[]) {
      if (s==='护盾术') target.shield=true;
      else if (s==='闪避') target.evasion=true;
      else if (!atk && (s==='豁免成功' || s==='豁免失败')) row.saveCast=true;
      else if (s==='直觉闪避') target.dodge=true;
      else if (/^拨挡 /.test(s)) target.deflect=true;
      else if (/^格挡 /.test(s)) target.parry=true;
      else if (/^拦截 /.test(s)) target.covered=true; // provider is unknown
    }
    let damage=0;
    for (const p of r.parts??[]) {
      if (p.type==='healing' && source.disposition===doc.disposition)
        healing=Math.max(healing,number(p.value));
      else if (p.type!=='temphp' && p.type!=='healing') damage+=number(p.value);
    }
    if (damage>0) {
      victims++;total+=damage;
      if (atk && !r.notes?.includes('重击')) {row.damage+=Math.min(64,damage);row.hits++;}
    }
    if (r.notes?.some(s=>/麻痹|震慑|失能|催眠|定身/.test(s))) row.disable=true;
  }
  if (healing>0) {
    row.healer=true;
    row.healPower=clamp((healing+(row.healPower??healing))*.5,3,40);
  }
  // Infer a quick heal only from separate actions on the same active turn.
  if (combat.combatant?.tokenId===source.id) {
    if (healing>0) {
      if (row.struck===round) row.quickAid=true;
      row.helped=round;
    } else if (atk || victims) {
      if (row.helped===round) row.quickAid=true;
      row.struck=round;
    }
  }
  if (f.spatialRelease && victims) {
    if (recipients>1) row.area=true;
    row.spellPower=Math.min(54,.5*((row.spellPower??total/victims)+total/victims));
  }
}

// Visible posture is a prior. Use demonstrated action counts, damage,
// area attacks and defenses as evidence, never as guaranteed availability.
export function threatProfile(ctx,turn,c,t,u) {
  const d=t.document,a=d.actor,{abilities:ab,attributes:s}=a.system;
  const v=combatMovementState(turn.combat,c,turn.scene,t,ctx.game);
  const raw=memory.get(turn.combat)?.byToken.get(d),age=turn.combat.round-raw?.round;
  const seen=age>=0 && age<=3 && raw.actor===d.actorId?raw:{};
  const frozen=timeFrozen(ctx.game,turn.combat,c);
  const unable=v.surprised || v.lethargic || v.commanded || frozen;
  const shield=a.statuses?.has('shield') || [...a.effects?.values?.()??[]].some(e=>
    !e.disabled && !e.isSuppressed && e.flags?.[ID]?.shield?.combat===turn.combat.id);
  const tier=clamp(number(s.prof,2),2,8),dex=number(ab?.dex?.mod),str=number(ab?.str?.mod);
  const magic=number(ab?.[s.spellcasting]?.mod,2);
  const team=!u.enemy && !a.hasPlayerOwner && a.type==='npc';
  const monk=team?levelOf(a,'monk'):0;
  let damage=0,mod=Math.max(dex,str),bow=false,physical=false,held=false;
  for (const item of a.items?.values?.()??[]) {
    if (!item.system?.equipped) continue;
    if (['shield','simpleM','simpleR','martialM','martialR'].includes(item.system.type?.value)) held=true;
    if (item.type!=='weapon') continue;
    const w=item.system,b=w.damage?.base;
    const ranged=['simpleR','martialR'].includes(w.type?.value) || w.range?.value>=30;
    const stat=ranged?dex:w.properties?.has?.('fin') || w.type?.value==='natural'?Math.max(dex,str):str;
    const hit=number(b?.number)*(number(b?.denomination)+1)*.5+stat;
    if (hit>damage) {damage=hit;mod=stat;}
    if (ranged) bow=true;
    if ([...b?.types??[]].some(k=>['bludgeoning','piercing','slashing'].includes(k))) physical=true;
  }
  if (!(damage>1)) damage=4+tier*1.25;
  if (seen.hits) damage=(damage*2+seen.damage)/(2+seen.hits);
  const prior=team?attackCount(a):tier>=3 && !seen.burst && (!u.caster || u.ac>=18)?2:1;
  const attacks=clamp(Math.max(seen.attacks??0,prior),1,4);
  const legacy=ctx.game.settings.get('dnd5e','rulesVersion')==='legacy';
  const deflect=!!(seen.deflect || monk>=3 && passive(a,legacy?'deflect-missiles':'deflect-attacks'));
  const spellPower=4.5+3.5*tier;
  // Use a conservative prior for an unobserved rescue. A bow or heavy
  // weapon posture makes an attack more likely than first aid. This
  // does not inspect a hostile spellbook or assume a remaining slot.
  const aid=seen.healer?1:bow?0:s.spellcasting==='wis'?(u.ac>=17? .76:.44):
    s.spellcasting==='cha' && u.ac<17? .43:0;
  const healPower=7+2*tier;
  return {
    ready:!u.locked && !unable && !v.reacted && !v.reactionPending && !v.record?.pending &&
      !spellRestriction(a,turn.combat,'noReactions'),
    evasion:!!(seen.evasion || team && passive(a,'evasion')),saveCast:!!seen.saveCast,
    skip:!!unable,shielded:!!shield,shield:!!seen.shield,dodge:!!(seen.dodge || team && passive(a,'uncanny-dodge')),
    deflect,missilesOnly:legacy,intercept:!!(team && held && passive(a,'interception')),
    parry:!!seen.parry,covered:!!seen.covered,cast:!!(seen.cast || u.caster),area:!!seen.area,
    healer:!!seen.healer,aid,quickAid:!!seen.quickAid,healPower:.52*healPower+.48*(seen.healPower??healPower),
    noHealing:!!blockedRecovery(a,turn.combat),
    disable:!!seen.disable,stun:!!(seen.stun || monk>=5 && feat(a,'stunning-strike')),burst:!!seen.burst,
    tier,bow,physical,attacks,damage:clamp(damage,2,52),hit:clamp(tier+mod,0,18),
    save:clamp(number(ab?.con?.save?.value,number(ab?.con?.mod)),-5,18),
    spellHit:clamp(tier+magic,1,18),magic:clamp(.58*spellPower+.42*(seen.spellPower??spellPower),6,42),
    deflection:clamp(5.5+dex+(monk || Math.max(3,tier*4-6)),2,35)
  };
}
