// 只投影有限的表现类别；调用者必须先通过物品和聊天权限检查。
export const WEAPON_MOTIONS = Object.freeze(['weapon-sword', 'weapon-spear', 'weapon-bow', 'weapon-unarmed', 'weapon-staff', 'weapon-axe', 'weapon-hammer', 'weapon-crossbow']);
const normalize = value => typeof value === 'string' ? value.toLowerCase().replace(/[\s_-]/g, '') : '';
// Some imported magic staves have an identifier but no dnd5e base item.
// Keep an explicit base authoritative and never infer equipment from display text.
const staffIds = new Set(['quarterstaff', 'staff', 'staffofwithering']);
export function importedStaff(item) {
  const system = item?.system;
  return item?.type === 'weapon' && system?.type?.value === 'simpleM' && !system.type.baseItem &&
    staffIds.has(normalize(system.baseItem || system.identifier));
}
const categories = {
  'weapon-sword': ['longsword','shortsword','greatsword','scimitar','rapier','dagger','长剑','短剑','巨剑','弯刀','刺剑','匕首'],
  'weapon-spear': ['spear','pike','javelin','trident','lance','矛','长矛','长枪','标枪','三叉戟','骑枪'],
  'weapon-bow': ['shortbow','longbow','短弓','长弓'],
  'weapon-staff': ['quarterstaff','长棍','木棍','法杖'],
  'weapon-axe': ['battleaxe','greataxe','handaxe','战斧','巨斧','手斧'],
  'weapon-hammer': ['warhammer','maul','mace','light-hammer','战锤','巨锤','硬头锤','轻锤'],
  'weapon-crossbow': ['lightcrossbow','heavycrossbow','handcrossbow','轻弩','重弩','手弩'],
  'weapon-unarmed': ['unarmedstrike','unarmed','徒手打击','徒手攻击','空手攻击']
};
const lookup = new Map(Object.entries(categories).flatMap(([motion, ids]) => ids.map(id => [normalize(id), motion])));
export function weaponMotion(item, activity, fallback = null) {
  if (activity?.type !== 'attack' || item?.type === 'spell') return fallback;
  // 投掷标枪/匕首不能播放近战捅刺或弓箭拉弦。
  const ranged = activity.attack?.type?.value === 'ranged';
  const base = normalize(item?.system?.type?.baseItem ?? item?.system?.baseItem);
  const identity = normalize(item?.system?.identifier);
  const exact = importedStaff(item) ? 'weapon-staff' : lookup.get(base) ?? lookup.get(identity) ?? lookup.get(normalize(item?.name));
  if (!exact || (item?.type !== 'weapon' && exact !== 'weapon-unarmed')) return fallback;
  if (ranged && !['weapon-bow','weapon-crossbow'].includes(exact)) return fallback;
  if (!ranged && ['weapon-bow','weapon-crossbow'].includes(exact)) return fallback;
  return exact;
}
