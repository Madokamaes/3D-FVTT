import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feat,featKey,levelOf,matchesCost,nativeForm } from './class-features.js';
import { inertTag,isScripted,legacyActive } from './combat-compat.js';
import { incapacitated } from './basic-attack-rules.js';
import { voluntary } from './combat-turn-choice.js';

// A completed Rage, paid as the very first act of a surprised barbarian,
// unlocks only this turn. The original system status is never removed.
export function feralStart({game},turn) {
  const {actor,source,record,current,combat}=turn;
  if (!turn.surprised || !actor.statuses.has('surprised') || combat.combatant!==current ||
      levelOf(actor,'barbarian')<7 || incapacitated(actor.statuses) || !(actor.system.attributes.hp?.value>0) ||
      current.defeated || nativeForm(actor) || turn.bonus || turn.reacted || record?.action || record?.used ||
      record?.standing || record?.hasted || record?.techniques?.length || record?.attacked || legacyActive(game) ||
      game.modules?.get('dae')?.active || source.document.movementHistory?.some((p,i,path)=>i>0 && voluntary(p) &&
        (p.cost>0 || p.cost==null && ['x','y','elevation'].some(k=>p[k]!==path[i-1][k])))) return;
  const i=feat(actor,'feral-instinct'),s=i?.system;
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  if (!i || !i.uuid || i.actor!==actor || actor.items.get(i.id)!==i || s.source?.rules!=='2014' ||
      i.canUse===false || s.activities?.size || !matchesCost(i,null,'free',{game}) ||
      i.flags?.dae?.macro?.command || i.flags?.warpgate || i.flags?.['advanced-macros'] ||
      ['itemCondition','otherCondition','reactionCondition','effectCondition'].some(k=>i.flags?.['midi-qol']?.[k])) return;
  if (s.identifier==='feral-instinct' && !i.effects.size) return i;
  const e=i.effects.get('hnKoD7R19GbqxsbQ'),c=e?.changes?.[0];
  if ((ref?ref==='Compendium.dnd5e_classpack.class-abilityphb.Item.f85D3abl2j34fKxB':i.id==='f85D3abl2j34fKxB') &&
      !s.identifier && s.source.custom==='PHB pg. 49' && s.source.revision===1 && s.type?.value==='class' &&
      s.requirements==='野蛮人等级 7' && i.effects.size===1 && e?.transfer && !e.disabled && !e.isSuppressed &&
      !e.statuses?.size && !isScripted(e) && !e.flags?.dae?.macro?.command && e.changes?.length===1 &&
      c.key==='flags.dnd5e.initiativeAdv' && c.mode===5 && c.value==='true') return i;
}

function original(i) {
  const ref=i._stats?.compendiumSource??i._source?._stats?.compendiumSource;
  if (ref?ref!=='Compendium.dnd5e_classpack.class-abilityphb.Item.gLNFWGL05O0FUNTD':i.id!=='gLNFWGL05O0FUNTD') return false;
  const s=i.system,a=s.activities.get('dnd5eactivity000'),e=i.effects.get('gHVr8Rjfy69bsjZy'),r=s.uses.recovery;
  return !s.identifier && s.type?.value==='class' && s.source?.custom==='PHB pg. 48' && s.source.revision===1 &&
    s.requirements==='野蛮人等级 1' && r?.length===1 && r[0].period==='lr' && r[0].type==='recoverAll' &&
    s.activities.size===1 && a?.type==='utility' && a.item===i && a.actor===i.actor && a.activation.type==='bonus' &&
    a.duration?.units==='minute' && Number(a.duration.value)===1 && a.target?.affects?.type==='self' &&
    a.range?.units==='self' && !a.consumption?.scaling?.allowed && a.consumption?.targets?.length===1 &&
    !a.getLinkedActivity?.() && !a.roll?.formula && !a.damage?.parts?.length && a.effects?.length===1 &&
    a.effects[0]._id==='gHVr8Rjfy69bsjZy' && i.effects.size===1 && e && !e.disabled && !e.transfer && !isScripted(e) &&
    !e.flags?.dae?.macro?.command && !e.flags?.dae?.enableCondition && !e.flags?.dae?.disableCondition &&
    inertTag(JSON.stringify([[...e.statuses??[]],[...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)])]))==='405649ea';
}
const cap=n=>n>=17?6:n>=12?5:n>=6?4:n>=3?3:2;

// This PHB card ships with a literal placeholder. Only migrate it together
// with an actual use. Native rest restores the pool, and a GM edit to the
// maximum ends tracking. Never write an infinity value to a numeric field.
export function legacyRage({game},{actor},item) {
  const s=item?.system, pool={item,cost:1}, n=levelOf(actor,'barbarian');
  if (!Number.isInteger(n) || n<1 || n>20 || nativeForm(actor) || legacyActive(game) || game?.modules?.get('dae')?.active ||
      !item?.uuid || item.actor!==actor || actor.items.get(item.id)!==item || item.canUse===false ||
      s.source?.rules!=='2014' || featKey(item)!=='rage' || isScripted(item) || !matchesCost(item,pool,'bonus',{game}) ||
      item.flags?.dae?.macro?.command || item.flags?.warpgate || item.flags?.['advanced-macros'] ||
      ['itemCondition','otherCondition','reactionCondition','effectCondition'].some(k=>item.flags?.['midi-qol']?.[k])) return;
  const {spent,max,value}=s.uses,track=item.flags?.[ID]?.rageTrack;
  const standard=original(item);
  if (!standard && !(n===20 && s.identifier==='rage' && !s.activities.size && !item.effects.size)) return;
  if (n!==20 && (max!==1 && !(track?.origin===item.uuid && track.max===max) ||
      String(item._source?.system?.uses?.max??max)!==String(max) || max===cap(n))) return;
  if (![max,spent,value].every(x=>Number.isSafeInteger(x) && x>=0) || value!==max-spent ||
      n!==20 && spent>=cap(n)) throw Error('请核对狂暴剩余次数');
  return {pool,async pay(check) {
    check();
    if (levelOf(actor,'barbarian')!==n || item.system.uses.max!==max || item.system.uses.spent!==spent ||
        !legacyRage({game},{actor},item)) throw Error('狂暴资源已变化');
    if (n===20) return;
    await item.update({'system.uses.max':cap(n),'system.uses.spent':spent+1,
      ['flags.'+ID+'.rageTrack']:{origin:item.uuid,max:cap(n)}});
    check();
    if (item.system.uses.max!==cap(n) || item.system.uses.spent!==spent+1 || item.system.uses.value!==cap(n)-spent-1)
      throw Error('未确认原角色卡狂暴次数');
  }};
}
