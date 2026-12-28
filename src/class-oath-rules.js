import { creatureType } from './combat-creature.js';
import { attackCover, feet, incapacitated } from './basic-attack-rules.js';
import { collisionTest, opposing } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { classSpell, levelOf, matchesCost, ongoing, passive, trait, traitsOf } from './class-features.js';
import { oathChannels, oathForms } from './class-oath-cards.js';
import { modernRules } from './spell-activity.js';

const issued=new WeakMap(), forms=new WeakMap();
export function oathRecord(ctx,turn,item,e,data={}) {
  const r={gm:ctx.game.user,actor:turn.actor,combat:turn.combat,source:turn.source,item,e,
    version:e._stats?.modifiedTime,revision:item._stats?.modifiedTime,...data};
  issued.set(e,r);
  if (oathForms.has(trait(e).key)) {
    const list=forms.get(turn.combat)??new Set();
    list.add(e);
    forms.set(turn.combat,list);
  }
  return r;
}
export function oathProof(ctx,e) {
  const r=e && issued.get(e);
  if (!r || !activeGM(ctx.game) || ctx.game.user!==r.gm || ctx.game.combat!==r.combat ||
    !r.combat.started || r.combat.id!==trait(e)?.combat || e.disabled || e.isSuppressed ||
    r.source.document.actor!==r.actor || ctx.canvas?.tokens?.get?.(r.source.id)!==r.source ||
    e.parent?.effects?.get(e.id)!==e || e.origin!==r.item.uuid || r.actor.items.get(r.item.id)!==r.item ||
    r.revision!==r.item._stats?.modifiedTime || r.version!==e._stats?.modifiedTime) return;
  const m=trait(e), index=r.combat.turns.findIndex(t=>t.tokenId===r.source.id), end=m.start+m.rounds;
  if (index<0 || r.combat.round<m.start || r.combat.round>end || r.combat.round===end && r.combat.turn>=index) return;
  return r;
}
export function oathForm(ctx,actor,key) {
  const r=oathProof(ctx,ongoing(actor,key));
  return r && r.actor===actor && levelOf(actor,'paladin')===20 ? r : undefined;
}
// Only the few activated capstones can affect others. Movement and
// attacks should never scan all scene actors and their effect lists.
export function* activeOaths(ctx,keys) {
  const list=forms.get(ctx.game.combat);
  if (!list || !activeGM(ctx.game)) return;
  for (const e of list) {
    const key=trait(e)?.key;
    if (e.parent?.effects?.get(e.id)!==e) {list.delete(e);continue;}
    if (!keys.includes(key)) continue;
    const r=oathForm(ctx,e.parent,key);
    if (r?.e===e) yield r;
  }
}
export function oathReach(ctx,source,target,radius) {
  if (source===target) return true;
  const {scene,tokens}=ctx.canvas, c=ctx.game.combat;
  for (const t of [source,target]) {
    const d=t?.document;
    if (!d?.actor || t.isPreview || d.parent!==scene || tokens.get(t.id)!==t || d.hidden || d.isSecret || d.disposition===-2 ||
      d.actor.statuses.has('dead') || spellRestriction(d.actor,c,'banished') || spellRestriction(d.actor,c,'sealed')) return false;
  }
  const g=measureAttackDistance({actionType:'rsak'},source,target,scene);
  return !!g && g.distance*feet(scene.grid.units)<=radius+1e-6 && attackCover(g,scene.grid,collisionTest(ctx))!==Infinity;
}
export function divineHealth(actor) {
  const item=levelOf(actor,'paladin')>=3 && passive(actor,'divine-health');
  return !!item && item.system.source?.rules!=='2024' && item.dependentOrigin?.active!==false && matchesCost(item,null,'free');
}
export function supernatural(actor,game) {
  const item=levelOf(actor,'paladin')>=15 && passive(actor,'supernatural-resistance');
  return !!item && !modernRules(game,item) && item.dependentOrigin?.active!==false && matchesCost(item,null,'free',{game});
}
export function elderOption(turn,spell,ctx) {
  const {actor,source,combat}=turn, e=ongoing(actor,'elder-champion'),m=trait(e);
  if (!m || m.combat!==combat.id || m.source!==source.id || levelOf(actor,'paladin')!==20 ||
    spell.item?.type!=='spell' || spell.continuation || spell.activity.activation.type!=='action' ||
    spell.cost?.intervention || spell.cost?.storage || spell.cost?.copy || !classSpell(spell.item,'paladin')) return false;
  if (ctx && activeGM(ctx.game)) return !!oathProof(ctx,e);
  const item=passive(actor,'elder-champion');
  return !!item && item.uuid===e.origin;
}
export function oathSave(ctx,actor,item,adv,dis) {
  const caster=item?.actor;
  if (!caster || !ctx?.canvas?.tokens || !activeGM(ctx.game)) return;
  if (item.type==='spell' && ['fiend','undead'].includes(creatureType(caster)) &&
    oathForm(ctx,actor,'holy-nimbus')) adv.push('至圣光轮');
  const elder=oathForm(ctx,caster,'elder-champion');
  if (!elder || caster===actor || !(item.type==='spell'?classSpell(item,'paladin'):
    item.type==='feat' && [...oathChannels,'control-undead','dreadful-aspect'].some(key=>passive(caster,key)===item))) return;
  const targets=ctx.canvas.tokens.placeables.filter(t=>t.document.actor===actor && !t.isPreview);
  if (targets.length===1 && opposing(elder.source,targets[0]) && oathReach(ctx,elder.source,targets[0],10)) dis.push('上古斗士');
}
export function oathAttack(ctx,turn,target,conditions,canSee,weapon) {
  if (!activeGM(ctx.game)) return;
  const actor=target.document.actor;
  if (!incapacitated(actor.statuses) && actor.system.attributes.hp.value>0 &&
    traitsOf(actor).some(e=>trait(e).key==='vow-of-enmity' && oathProof(ctx,e)?.source===turn.source))
    conditions.advantage.push('仇敌誓言');
  if (actor.statuses.has('frightened') && traitsOf(actor).some(e=>trait(e).key==='angel-fear' && oathProof(ctx,e)))
    conditions.advantage.push('复仇天使');
  if (canSee) for (const form of activeOaths(ctx,['dread-lord'])) {
    if (form.shadows.has(target) && oathReach(ctx,form.source,target,30)) {
      conditions.disadvantage.push('恐惧之王');break;
    }
  }
  const sacred=oathProof(ctx,ongoing(turn.actor,'sacred-weapon'));
  if (sacred && weapon?.item===sacred.weapon && sacred.weapon.system.equipped && sacred.source===turn.source &&
    !turn.actor.statuses.has('unconscious') && Number.isInteger(turn.actor.system.abilities.cha.mod))
    return Math.max(1,turn.actor.system.abilities.cha.mod);
}
