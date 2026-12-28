// Interop is opt-in by module presence. A stale global is not a workflow.
// Old macros and linked activities can survive on a card after uninstall.
// Detect those declarations even when their prepared getters no longer exist.
export const legacyActive=(game=globalThis.game)=>game?.modules?.get?.('midi-qol')?.active===true;
export const damageGuard=()=>legacyActive()?{midi:{noCalc:true}}:{};

// Version tag for inactive data only. A match grants no permissions. Neither
// known nor unknown declarations are ever evaluated, copied onto an actor or
// used as a source of executable logic.
export function inertTag(s) {
  if (typeof s!=='string' || !s || s.length>32768) return '';
  let tag=2166136261;
  for (let i=0;i<s.length;i++) tag=Math.imul(tag^s.charCodeAt(i),16777619);
  return (tag>>>0).toString(16).padStart(8,'0');
}

const linked=v=>!!v && v!=='none';
export const chained=a=>[a?.otherActivityId,a?.midiProperties?.triggeredActivityId,
  a?.midiProperties?.otherActivityId,a?._source?.midiProperties?.triggeredActivityId].some(linked);
export function isScripted(item,a,{allowTrigger}={}) {
  const flags=item?.flags, macro=flags?.['midi-qol'];
  if (macro?.onUseMacroName || macro?.onUseMacroParts?.items?.length || flags?.itemacro?.macro?.command ||
      flags?.['item-macro']?.macro?.command || flags?.dnd5e?.cachedFor) return true;
  if (['weapon','equipment','consumable'].includes(item?.type) &&
      (flags?.dae?.macro?.command || flags?.['advanced-macros'] || flags?.warpgate ||
       ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(key=>!!macro?.[key]))) return true;
  if (!a) return false;
  const raw=a._source??item?._source?.system?.activities?.[a.id];
  for (const source of [a,raw]) {
    const m=source?.midiProperties;
    if (source?.macroData?.command || source?.useConditionText || linked(source?.otherActivityId) ||
        m?.automationOnly || m?.useCondition || m?.effectCondition || linked(m?.otherActivityId) ||
        linked(m?.triggeredActivityId) && m.triggeredActivityId!==allowTrigger) return true;
  }
  return false;
}
