import { activeGM,tokenResources } from './combat-resources.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { grantTrait,keyOf,levelOf,nativeForm,ongoing,usableFeature } from './class-features.js';

// Keep the distinction native. Once 5.2 has combined the Regions, the
// resulting difficult-terrain bit no longer says whether it was magical.
export function landStride(actor) {
  if (!actor?.items || nativeForm(actor)) return;
  const ranger=levelOf(actor,'ranger')>=8,druid=levelOf(actor,'druid')>=6;
  if (!ranger && !druid) return;
  for (const item of actor.items.values()) {
    if (item.type!=='feat' || item.system.type?.value!=='class' || item.system.source?.rules!=='2014') continue;
    const s=item.system,source=s.source.custom;
    if (!(ranger && item.name==="大地行者 (游侠) Land's Stride" && s.requirements==='游侠等级 8' && source==='PHB pg. 92' ||
          druid && item.name==="大地行者 (德鲁伊) Land's Stride" && s.requirements==='大地结社等级 6' && source==='PHB pg. 69')) continue;
    if (!keyOf(item) && !s.activities?.size && !s.uses?.max && !item.effects?.size &&
        item.dependentOrigin?.active!==false && usableFeature(item)) return item;
  }
}
export function plantSave(actor,item,states) {
  const id=keyOf(item);
  return (item?.type==='spell' && (['entangle','ensnaring-strike','grasping-vine'].includes(id) ||
    id==='wrath-of-nature' && states?.includes('restrained')) ||
    item?.type==='feat' && states?.includes('restrained') &&
      (id==='natures-wrath' || item.name==="引导神力：自然之怒 Channel Divinity: Nature's Wrath")) && landStride(actor);
}
export async function startStride(ctx,token,guard) {
  const {game}=ctx,actor=token?.document.actor;
  const item=landStride(actor);
  if (!item || !activeGM(game) || !['auto','confirm'].includes(game.settings.get(ID,'basicAttacks')) ||
      ongoing(actor,'lands-stride') || actor.system.attributes.movement.ignoredDifficultTerrain?.has?.('nonmagical')) return;
  const turn=tokenResources(ctx,token);
  if (!turn || turn.current!==turn.combat.combatant || turn.current.defeated) return;
  await grantTrait(turn,actor,'lands-stride','大地行者',{item,rounds:10000,changes:[
    {key:'system.attributes.movement.ignoredDifficultTerrain',mode:2,value:'nonmagical',priority:20}
  ]},guard);
}
