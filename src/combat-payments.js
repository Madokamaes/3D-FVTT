// Campaign convention: casting uses actions, slots and personal resources.
// Never turn a material description into an inventory search. 5.2.5 also
// permits explicit material and currency consumption *targets*. Their indices
// refer to the original activity, so filtering must never renumber a charge.
const ID='fvtt-browser-3d';
function freeComponent(activity,target) {
  if (activity?.item?.type!=='spell' || !target) return false;
  if (target.type==='attribute') return /^currency\.(?:cp|sp|ep|gp|pp)$/.test(target.target);
  if (target.type!=='material') return false;
  const item=activity.actor?.items?.get?.(target.target);
  return !item?.flags?.[ID]?.combat?.ammunition && item?.system?.type?.value!=='ammo';
}

export function resourceIndices(activity) {
  return (activity?.consumption?.targets??[]).flatMap((t,i)=>freeComponent(activity,t)?[]:[i]);
}

// Also cover supported sheet / HUD casts in combat. Never alter the item's
// document, another system's activities, linked item costs, or ammo rolls.
export function installSpellPayments(hooks,getContext) {
  function skipMaterials(a,c) {
    if (a?.item?.type!=='spell' || !c?.consume || !a.consumption?.targets?.length) return;
    const game=getContext()?.game;
    if (!game?.combat?.started || game.settings.get(ID,'spatialSpells')==='off') return;
    const all=c.consume===true, selected=all || c.consume.resources===true
      ? Array.from(a.consumption.targets.keys()) : c.consume.resources;
    if (!Array.isArray(selected)) return;
    const keep=selected.filter(i=>!freeComponent(a,a.consumption.targets[i]));
    if (selected.length===keep.length) return;
    if (all) {
      c.consume={action:true,spellSlot:true,resources:keep};
      if (c.cause) c.cause.resources=true;
    } else c.consume.resources=keep;
  }
  hooks.on('dnd5e.preUseActivity',skipMaterials);
  hooks.on('dnd5e.preActivityConsumption',skipMaterials);
}
