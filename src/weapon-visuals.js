import { heldOrder } from './combat-loadout.js';
import { importedStaff } from './weapon-motion.js';
import { bladeBases,bladeVisual,heldBlade,bladeOf } from './manifested-weapon.js';

// Read-only dnd5e display adapter. Callers must establish Actor ownership first.
// IDs match CONFIG.DND5E.weaponIds (5.2.5); siege weapons are intentionally absent.
const groups = {
  blade: ['longsword','shortsword','scimitar','sickle','dagger'],
  thrust: ['rapier'], haft: ['battleaxe','handaxe','club','mace','morningstar','warpick','warhammer','lighthammer'],
  heavy: ['greataxe','greatclub','greatsword','maul'], polearm: ['glaive','halberd','pike','lance','javelin','spear','trident'],
  staff: ['quarterstaff'], bow: ['shortbow','longbow'], crossbow: ['lightcrossbow','heavycrossbow'],
  handcrossbow: ['handcrossbow'], firearm: ['musket'], pistol: ['pistol'], blowgun: ['blowgun'],
  sling: ['sling'], whip: ['whip'], flail: ['flail'], thrown: ['dart'], net: ['net'],
  unarmed: ['unarmed'], natural: ['natural'], improvised: ['improvised']
};
export const WEAPON_FAMILIES = Object.freeze(Object.fromEntries(Object.entries(groups).flatMap(([family,ids]) => ids.map(id => [id,family]))));
// Visual choreography is separate from geometry families and native rules.
export const WEAPON_MOTION_STYLES = Object.freeze({
 longsword:'sword',shortsword:'shortblade',dagger:'knife',scimitar:'curved',sickle:'hook',rapier:'duelist',
 battleaxe:'axe',handaxe:'axe',club:'club',improvised:'club',mace:'mace',morningstar:'spiked',warpick:'pick',warhammer:'hammer',lighthammer:'hammer',
 greataxe:'heavyaxe',greatclub:'heavyclub',greatsword:'greatblade',maul:'maul',
 glaive:'glaive',halberd:'halberd',pike:'pike',lance:'lance',javelin:'spear',spear:'spear',trident:'trident',quarterstaff:'staff',
 flail:'flail',whip:'whip',sling:'sling',unarmed:'fist',natural:'claw'
});
const twoHanded = new Set(['greataxe','greatclub','greatsword','maul','glaive','halberd','pike','longbow','shortbow','lightcrossbow','heavycrossbow','musket']);
const needsFreeHand = new Set(['bow','crossbow','firearm','sling','blowgun']);
const types = new Set(['simpleM','simpleR','martialM','martialR','natural','improv']);
const prop = (item,key) => item?.system?.properties?.has?.(key) === true || Array.isArray(item?.system?.properties) && item.system.properties.includes(key);
export function weaponId(item) {
  if (item?.type !== 'weapon' || !types.has(item.system?.type?.value)) return null;
  const id = item.system?.type?.baseItem;
  if (Object.hasOwn(WEAPON_FAMILIES,id ?? '')) return id;
  if (importedStaff(item)) return 'quarterstaff';
  if (item.system.type.value === 'natural') return ['unarmedstrike','unarmed-strike','unarmed'].includes(item.system?.identifier) ? 'unarmed' : 'natural';
  if (item.system.type.value === 'improv') return 'improvised';
  // Custom native weapons without a base item retain their rules and use a
  // neutral prop; names, damage formulas and private text are never guessed.
  return 'improvised';
}
// These are native weapon categories, not attack range: throwing a spear does
// not turn its otherwise melee loadout into a bow/pistol loadout.
const rangedFamilies = new Set(['bow','crossbow','handcrossbow','firearm','pistol','blowgun','sling','thrown','net']);
const visualItemId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
const isRanged = value => rangedFamilies.has(WEAPON_FAMILIES[value.weapon]) || value.ranged === true;
const canPair = value => value.grip !== 'two' && !twoHanded.has(value.weapon) && !needsFreeHand.has(WEAPON_FAMILIES[value.weapon]);
export function normalizeWeaponVisual(value, fallback = null) {
  if (!value || !Object.hasOwn(WEAPON_FAMILIES,value.weapon ?? '')) return fallback;
  const weapon=value.weapon, family=WEAPON_FAMILIES[weapon];
  const grip=twoHanded.has(weapon) || value.grip === 'two' && !['blowgun','sling'].includes(family) ? 'two' : value.grip === 'offhand' ? 'offhand' : 'one';
  const ranged=isRanged(value), itemId=visualItemId(value.itemId), otherId=visualItemId(value.offhandItemId);
  const shield=value.shield === true && grip === 'one' && !needsFreeHand.has(family);
  const partner={weapon:value.offhand,grip:value.offhandGrip,ranged:value.offhandRanged};
  // For native offhand attacks, weapon is the attacking (left-hand) item and
  // offhand is its right-hand partner. This keeps both distinct items visible.
  const offhand=!shield && canPair({weapon,grip}) && Object.hasOwn(WEAPON_FAMILIES,value.offhand ?? '')
    && canPair(partner) && ranged === isRanged(partner) && !(itemId && itemId === otherId) ? value.offhand : null;
  const result={weapon,family,grip,shield,offhand,thrown:value.thrown === true,shieldBash:shield && value.shieldBash === true,
    itemId,offhandItemId:offhand ? otherId : null,ranged,offhandRanged:offhand ? isRanged(partner) : false};
  if(typeof value.inventoryKey === 'string' && value.inventoryKey.length <= 65536)result.inventoryKey=value.inventoryKey;
  if (Object.hasOwn(bladeBases,value.manifest) && bladeBases[value.manifest]===weapon && grip!=='two')
    result.manifest=value.manifest;
  return result;
}
function itemVisual(item, {mode,shield=false,partner=null}={}) {
  const weapon=weaponId(item); if(!weapon)return null;
  return normalizeWeaponVisual({weapon,itemId:visualItemId(item.id ?? item._id),
    ranged:['simpleR','martialR'].includes(item.system?.type?.value),
    grip:mode === 'twoHanded' || prop(item,'two') ? 'two' : mode === 'offhand' || mode === 'thrown-offhand' ? 'offhand' : 'one',
    shield,offhand:partner?.weapon,offhandItemId:partner?.itemId,offhandGrip:partner?.grip,offhandRanged:partner?.ranged,
    thrown:mode === 'thrown' || mode === 'thrown-offhand' || weapon === 'dart' || weapon === 'net'});
}
function selectPartner(primary,candidates) {
  if(!primary || !canPair(primary))return null;
  return candidates.find(candidate=>candidate !== primary && canPair(candidate) && isRanged(candidate) === isRanged(primary)
    // Without document IDs an attack cannot prove that a same-type candidate
    // is a second item. Never manufacture a second copy of the attacking item.
    && (primary.itemId && candidate.itemId ? primary.itemId !== candidate.itemId : candidates.includes(primary) || primary.weapon !== candidate.weapon)) ?? null;
}
export function projectWeaponEquipment(actor,{allowed=false,armorProjection,game,tokenId}={}) {
  if(!allowed)return null; // Never access items before authorization.
  const collection=actor?.items;
  const iterable=collection?.values?.() ?? collection;
  if(iterable == null || typeof iterable[Symbol.iterator] !== 'function')return null;
  const equipped=Array.from(iterable).filter(item=>item?.system?.equipped === true);
  const equippedShield=equipped.some(item=>item.type === 'equipment' && item.system?.type?.value === 'shield');
  const order = heldOrder(actor);
  if (order) {
    const priority = item => item.id === order.main ? 2 : item.id === order.off ? 1 : 0;
    equipped.sort((a,b) => priority(b) - priority(a));
  }
  const candidates=[],seen=new Set();
  for(const item of equipped) {
    // Innate attacks can stay equipped while the active hand slots change.
    if (item.system.type?.value === 'natural') continue;
    const visual=itemVisual(item, {mode: order && item.id === order.main ? order.mode : undefined}); if(!visual || visual.itemId && seen.has(visual.itemId))continue;
    if(visual.itemId)seen.add(visual.itemId);
    candidates.push({itemId:visual.itemId,weapon:visual.weapon,grip:visual.grip,ranged:visual.ranged});
  }
  const primary=candidates[0],partner=selectPartner(primary,candidates);
  const profile=normalizeWeaponVisual(primary ? {...primary,shield:equippedShield,offhand:partner?.weapon,
    offhandItemId:partner?.itemId,offhandGrip:partner?.grip,offhandRanged:partner?.ranged} : {weapon:'unarmed',shield:equippedShield});
  // Only this local owner-authorized projection retains candidates. Attack
  // events carry a selected profile, never Actor documents or inventory text.
  const held=heldBlade(actor,game,tokenId);
  const display=held?normalizeWeaponVisual(bladeVisual(held.blade,{...profile,equippedShield},held)):profile;
  return {...display,equippedShield,candidates,...(held?.empty?{dismissed:held.blade}:{}),
    ...(armorProjection?{armor:armorProjection(equipped)}:{}),
    inventoryKey:JSON.stringify(held?[equippedShield,candidates,held]:[equippedShield,candidates])};
}
const attackMode=message=>message?.flags?.dnd5e?.roll?.attackMode ??
  message?.rolls?.find(r=>r?.options?.attackMode)?.options.attackMode ??
  message?.flags?.['midi-qol']?.attackRoll?.options?.attackMode;
export function projectBladeAttack(blade,message,equipment) {
  const mode=attackMode(message);
  return normalizeWeaponVisual(bladeVisual(blade,equipment,{
    off:blade!=='flame-blade' && (mode==='offhand' || mode==='thrown-offhand' ||
      blade==='psychic-blades' && message?.flags?.dnd5e?.activity?.id==='wtxIZB5h23KYU6tJ'),
    thrown:blade!=='flame-blade' && (mode==='thrown'||mode==='thrown-offhand')}));
}
export function projectWeaponAttack(item,message,equipment) {
  const blade=bladeOf(item,item?.system?.activities?.get?.(message?.flags?.dnd5e?.activity?.id));
  if (blade) return projectBladeAttack(blade,message,equipment);
  const mode=attackMode(message);
  let profile;
  if(item?.type === 'feat' && ['unarmedstrike','unarmed-strike'].includes(item.system?.identifier))profile=normalizeWeaponVisual({weapon:'unarmed'});
  else if(item?.type === 'equipment' && item.system?.type?.value === 'shield')profile=normalizeWeaponVisual({weapon:'unarmed',shield:true,shieldBash:true});
  else {
    const primary=itemVisual(item,{mode}); if(!primary)return null;
    const shield=equipment?.equippedShield ?? equipment?.shield;
    const partner=shield ? null : selectPartner(primary,Array.isArray(equipment?.candidates) ? equipment.candidates : []);
    profile=itemVisual(item,{mode,shield,partner});
  }
  return normalizeWeaponVisual({...profile,inventoryKey:equipment?.inventoryKey});
}
export function weaponClip(profile,kind) {
  if(!profile)return null;
  const stance=profile.grip === 'offhand' ? 'offhand' : profile.shield ? 'shield' : profile.offhand ? 'dual' : profile.grip;
  if(kind === 'melee' || kind === 'ranged')return profile.shieldBash ? 'unarmed-offhand-attack' : `${profile.thrown ? 'throw' : profile.family}-${stance}-attack`;
  return kind === 'idle' || kind === 'walk' ? `${profile.family}-${stance}-${kind}` : null;
}
