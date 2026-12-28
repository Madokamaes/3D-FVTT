// Small read-only primitives shared with movement and equipment. No card
// catalogues, class registries or attack loadouts on this import path.
export const ATTACK_MODULE='fvtt-browser-3d';
export const keyOf = i=>String(i?.system?.identifier ?? '').trim().toLowerCase().replace(/^-+|-+$/g,'');
export function levelOf(actor,cls) {
  const n=actor?.classes?.[cls]?.system?.levels ??
    [...(actor?.items?.values?.() ?? [])].find(i=>i.type==='class' && keyOf(i)===cls)?.system?.levels;
  return Number.isSafeInteger(n) && n>0 && n<=20 ? n : 0;
}

export const traitsOf=actor=>[...(actor?.effects?.values?.() ?? [])].filter(e=>!e.disabled && !e.isSuppressed && e.flags?.[ATTACK_MODULE]?.technique);
export const trait=e=>e?.flags?.[ATTACK_MODULE]?.technique;
export const ongoing=(actor,key)=>traitsOf(actor).find(e=>trait(e).key===key);
