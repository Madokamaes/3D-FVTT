const MOD='fvtt-browser-3d';
export const preset=()=>({task:'pursue',rank:0,radius:2});
export function openingRoutine(turn,choices,multi){
  const order=multi?.flags?.[MOD]?.combat?.sequence;
  if(!Array.isArray(order) || order.length<2 || order.length>8 ||
    !order.every(id=>typeof id==='string' && /^[a-z0-9_-]+$/i.test(id)))return;
  const keys=order.map(id=>{
    const hits=choices.filter(w=>w.item.system.identifier===id && (w.item.type==='weapon' || w.innate) &&
      !w.offhand && !w.manual && !w.hew && !w.arrow && !w.haste);
    return hits.length===1?hits[0].key:null;
  });
  return keys.every(Boolean)?keys:undefined;
}
