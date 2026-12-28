import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { usableFeature } from './class-features.js';

// Read only GM-controlled NPCs. Never infer a rule from a translated label,
// a natural-language description, an image or macro output.
export const controlledNpc = actor => actor?.type==='npc' && actor.hasPlayerOwner===false;
export function monsterFeat(actor,key) {
  if (!controlledNpc(actor)) return;
  for (const item of actor.items?.values?.()??[]) {
    if (item.type==='feat' && item.system.identifier===key && usableFeature(item) && !item.system.uses?.max &&
      ![...(item.system.activities?.values?.()??[])].some(a=>a.consumption?.targets?.length || a.uses?.max)) return item;
  }
}

export function monsterAttackConditions(ctx,turn,target,conditions,collision,strict) {
  const {actor,source,scene}=turn;
  if (strict || !monsterFeat(actor,'pack-tactics')) return;
  const side=source.document.disposition;
  if (![1,-1].includes(side) || target.document.disposition!==-side) return;
  for (const ally of ctx.canvas.tokens.placeables) {
    const d=ally.document;
    if (ally===source || ally===target || ally.isPreview || d?.parent!==scene || d.hidden || d.isSecret ||
      d.disposition!==side || !ctx.game.user.isGM && (!ally.visible || !ally.isVisible)) continue;
    const a=d.actor;
    if (!a || a===actor || !(a.system.attributes.hp?.value>0) || incapacitated(a.statuses) ||
      unseen(a.statuses) || turn.combat?.turns?.some(c=>c.tokenId===d.id && (c.hidden || c.defeated || c.isDefeated))) continue;
    const reach=measureAttackDistance({actionType:'mwak'},ally,target,scene);
    if (reach && reach.distance*feet(scene.grid.units)<=5.000001 && attackCover(reach,scene.grid,collision)!==Infinity) {
      conditions.advantage.push('集群战术');
      return;
    }
  }
}
