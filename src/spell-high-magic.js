import { creatureType } from './combat-creature.js';
import { feet } from './basic-attack-rules.js';
import { isScripted, keyOf, nativeForm } from './class-features.js';
import { controlledNpc } from './monster-passives.js';
import { deathWard, knownDeathWard } from './death-ward.js';

// The save on Power Word Stun belongs to recovery, never to the cast.
// The damage line on Power Word Kill is only its modern fallback.
const levels=new Map([['disintegrate',6],['finger-of-death',7],['power-word-stun',8],['power-word-kill',9]]);
export const highMagicSpell=id=>levels.has(id);

export function highMagicError(spell) {
  const {id,item,scaled:a,modern,cost,save,statuses,when}=spell;
  if (cost.base!==levels.get(id) || item.system.activities.size!==1 || a.requiresConcentration ||
    a.activation.type!=='action' || when.rounds || !(Math.abs(a.range.value*feet(a.range.units)-60)<.001) ||
    !item.system.properties?.has('vocal') || !['creature','enemy','creatureOrObject'].includes(a.target.affects?.type) ||
    a.target.affects?.special || ![1,'1',null,undefined,''].includes(a.target.affects?.count))
    return '高环法术的活动、环级、目标、成分或持续时间与规则不符';
  if (id==='power-word-stun') {
    if (save?.ability!=='con' || spell.damage || statuses.some(s=>s.status!=='stunned' || s.onSave))
      return '律令震慑需要明确的回合末体质豁免';
    return;
  }
  if (statuses.length) return '该法术有额外状态';
  if (id==='power-word-kill' && !modern)
    return a.type==='utility' && !spell.damage ? undefined : '旧版律令死亡不含伤害骰';
  const parts=a.damage?.parts, p=parts?.[0], rise=cost.level-cost.base;
  const formula=String(p?.scaledFormula?.(rise)??p?.formula??'').replace(/\s+/g,'').toLowerCase();
  if (parts?.length===1 && p.types?.size===1) {
    if (id==='power-word-kill' && a.type==='damage' && p.types.has('psychic') && formula==='12d12') return;
    if (id==='disintegrate' && save?.ability==='dex' && save.onSave==='none' &&
      p.types.has('force') && formula===(10+rise*3)+'d6+40') return;
    if (id==='finger-of-death' && save?.ability==='con' && save.onSave==='half' &&
      p.types.has('necrotic') && formula==='7d8+30') return;
  }
  return '高环法术的伤害、升环或豁免与规则不符';
}

// Unknown survival effects, transformations and GM/player-controlled death
// saves must be decided before spending any resources on an execution.
const wards=new Set(['death-ward','relentless-endurance','relentless-rage','relentless','strength-of-the-grave',
  'misty-escape','rejuvenation','deathless-nature','soul-cage','polymorph','true-polymorph','wild-shape']);
export function specialSurvival(actor) {
  if (nativeForm(actor) || deathWard(actor)===null) return true;
  for (const effect of actor.effects?.values?.()??[]) {
    if (effect.disabled || effect.isSuppressed || knownDeathWard(actor,effect)) continue;
    if (wards.has(keyOf(effect)) || wards.has(keyOf(effect.sourceItem)) || isScripted(effect) ||
      /death[ -]?ward|防死结界|防死結界|免死结界|野性变身|变形术/i.test(effect.name) ||
      effect.changes?.some(c=>/macro|deathward|death-ward/i.test(c.key))) return true;
  }
  for (const item of actor.items.values()) if (item.type==='feat' &&
    (wards.has(keyOf(item)) || isScripted(item) || [...(item.system.activities?.values?.()??[])].some(a=>isScripted(item,a))))
    return true;
  return false;
}

// Private GM computation. Never serialize this branch or HP into a preview
// stamp, client-supplied aim or public spell heading.
export function thresholdTarget(rule,actor) {
  const hp=actor.system.attributes.hp?.value;
  if (!Number.isSafeInteger(hp) || hp<=0 || actor.statuses.has('dead')) return {reason:'需要核对目标生命与濒死状态'};
  const branch=rule.thresholds.find(v=>hp<=v.hp)?.branch??'unaffected';
  if (branch==='kill') {
    if (!controlledNpc(actor) || actor.system.traits?.ci?.value?.has('dead') || specialSurvival(actor))
      return {reason:'玩家控制目标、特殊存活或死亡免疫，请由 GM 亲自裁决'};
    return {branch,deathWard:deathWard(actor)?.id};
  }
  return {branch};
}
export function highTarget(spell,actor) {
  const hp=actor.system.attributes.hp?.value, type=creatureType(actor);
  if (!Number.isSafeInteger(hp) || hp<=0 || actor.statuses?.has('dead')) return {reason:'需要核对目标生命与濒死状态'};
  if (spell.id==='power-word-stun') {
    const branch=hp<=150?'stun':spell.modern?'stop':'none';
    if (branch==='stun' && typeof actor.rollSavingThrow!=='function') return {reason:'无法进行回合末复判'};
    return {branch};
  }
  if (spell.id==='power-word-kill' && hp>100 && !spell.modern) return {branch:'none'};
  if (specialSurvival(actor)) return {reason:'死亡防护、变形或特殊濒死能力需要 GM 核对'};
  if (spell.id==='power-word-kill') {
    if (hp>100) return {branch:'psychic'};
    if (!controlledNpc(actor) || actor.system.traits?.ci?.value?.has('dead'))
      return {reason:'玩家控制目标或特殊死亡免疫，请由 GM 亲自裁决'};
    return {branch:'kill',deathWard:deathWard(actor)?.id};
  }
  if (spell.id==='finger-of-death' && !type) return {reason:'死亡一指需要确认目标生物类型'};
  return {branch:spell.id==='disintegrate'?'dust':type==='humanoid'?'finger':'damage'};
}
