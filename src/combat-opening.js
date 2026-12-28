import {isScripted} from './combat-compat.js';
// Legacy Dread Ambusher belongs to the first turn, not to later rounds
// or the 2024 psychic-damage version. Read the prepared class item only.
export function ambush(combat,doc) {
  if (combat?.round!==1 || combat.combatant?.tokenId!==doc?.id) return false;
  for (const item of doc.actor?.items?.values?.() ?? []) {
    if (item.type!=='feat' || item.system.source?.rules==='2024' || isScripted(item)) continue;
    const key=item.system.identifier?.replace(/^-+/,'');
    if (key==='dread-ambusher' || !key && item.name==='恐惧奇兵 Dread Ambusher') return true;
  }
  return false;
}
