import { ATTACK_MODULE as ID, readLoadout } from './combat-loadout.js';
import { isScripted } from './combat-compat.js';
import { resourceIndices } from './combat-payments.js';

// The equipped item is the authority. A chat request names an activity, never
// a charge pool, cost, execution script, extra target or alternate spell.
export function gearActivity(item,a) {
  if (!['equipment','weapon','consumable'].includes(item?.type) || a?.item!==item) return false;
  if (item.type==='consumable' && !['wand','rod','trinket'].includes(item.system.type?.value)) return false;
  if (a.type==='attack') return a.attack?.type?.classification==='spell' && !a.damage?.includeBase;
  return ['save','heal','damage'].includes(a.type);
}
// An inactive backup item should never suspend an otherwise playable turn.
// Distinguish temporary unavailability from an unsupported *ready* effect.
export function gearUnavailable(item) {
  const s=item.system;
  if (s.quantity!==1 || item.type!=='consumable' && s.equipped!==true) return '需要一件已装备的物品或一支独立魔杖';
  if (s.attunement==='required' && s.attuned!==true) return '装备尚未同调';
  const magical=item.flags?.[ID]?.combat?.magical!==false || s.properties?.has('mgc');
  if (s.identified===false || magical && s.magicAvailable===false) return '装备未鉴定或魔法已失效';
  if (item.type==='weapon' || item.type==='equipment' && s.type?.value==='shield') {
    const loadout=readLoadout(item.actor);
    if (loadout.conflict || !loadout.held.includes(item)) return '请核对当前手持装备和武器组';
  }
}
export function gearBlock(item,a) {
  if (!gearActivity(item,a)) return '不是可独立结算的装备活动';
  const s=item.system;
  // consumption.spellSlot defaults to true on *every* 5.2.5 activity.
  // requiresSpellSlot is the prepared check for whether that field applies.
  if (s.uses?.autoDestroy || a.uses?.autoDestroy || s.uses?.autoDestroyOnEmpty ||
    a.requiresSpellSlot || a.requiresConcentration ||
    a.consumption?.scaling?.allowed || a.target?.affects?.special && a.target.affects.special!=='-self' ||
    a.range?.special || a.isRider || a.dependentOrigin || isScripted(item,a) ||
    a.otherActivityId==='' && [...s.activities.values()].some(other=>other!==a && other.isOtherActivityCompatible))
    return '装备含额外消耗、关联活动、专注或销毁规则';
  if (!a.consumption?.targets?.length && item.flags?.[ID]?.combat?.atWill!==true)
    return '未声明装备的充能消耗或随意使用';
  if (item.type==='weapon' && a.range?.override!==true) return '装备能力须声明独立射程';
}

export const independentAttack=(item,a)=>item?.type==='feat' && item.flags?.[ID]?.combat?.independentAttack===true &&
  a?.item===item && a.type==='attack' && a.attack?.type?.classification==='spell' &&
  !a.requiresSpellSlot && !a.requiresConcentration && !a.isRider && !a.dependentOrigin &&
  !a.target?.affects?.special && !a.target?.template?.type && !a.range?.special && !a.consumption?.scaling?.allowed &&
  !item.system.uses?.autoDestroy && !a.uses?.autoDestroy && !a.effects?.length && !a.effects?.size;

// Fixed positive costs only. The native activity must charge its own exact
// pool. Variable, external, optional and multi-resource costs remain native.
export function fixedCost(activity) {
  const indices=resourceIndices(activity),index=indices[0],first=activity.consumption?.targets?.[index];
  if (!first) return !indices.length && !activity.uses?.max && !activity.item.system.uses?.max ? {units:0}:null;
  const byItem=first.type==='itemUses';
  const units=Number(first.value);
  if (indices.length!==1 || !byItem && first.type!=='activityUses' ||
    first.target && first.target!==(byItem?activity.item.id:activity.id) ||
    !/^[1-9]\d{0,2}$/.test(String(first.value)) || first.scaling?.mode || first.optional ||
    activity.consumption?.scaling?.allowed && !byItem) return null;
  const pool=byItem?activity.item.system.uses:activity.uses;
  return {resource:first.type,uses:pool?.value,units,index};
}
