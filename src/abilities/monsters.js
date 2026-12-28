// Compile only the finite, scalar hit schema (also used by old cards).
// New effects still pass the GM's source and revision checks at commit.
const allowed=new Set(['paralyzed','poisoned','frightened','blinded','deafened','restrained','stunned','prone']);
const sizes=['tiny','sm','med','lg','huge','grg'];
export function validHit(h) {
  if (!h || typeof h!=='object' || Array.isArray(h) || Object.keys(h).some(k=>!['drain','curse','ability','dc','status','rounds','repeat','push','maxSize','magical'].includes(k)) ||
    h.magical!=null && typeof h.magical!=='boolean') return;
  if (h.drain) return h.drain==='necrotic' && Object.keys(h).length===1 ? h : null;
  if (!['str','dex','con','int','wis','cha'].includes(h.ability) || !Number.isInteger(h.dc) || h.dc<1 || h.dc>40) return;
  if (h.curse==='mummy-rot') return h.ability==='con' && !h.status && !h.repeat && !h.push ? h : null;
  if (h.push!=null && (![5,10,15,20].includes(h.push) || !sizes.includes(h.maxSize)) || !h.push && h.maxSize) return;
  if (h.curse || h.repeat!=null && typeof h.repeat!=='boolean') return;
  if (!h.status) return h.push && !h.repeat && !h.rounds ? h : null;
  if (!allowed.has(h.status)) return;
  if (h.status==='prone' ? h.rounds || h.repeat : !Number.isInteger(h.rounds) || h.rounds<1 || h.rounds>10) return;
  return h;
}

export function hitPlan(item,h) {
  if (h.drain) return {conversion:{type:h.drain,multiply:.5,exclude:['undead','construct']}};
  return {
    spell:{id:item.system.identifier,item,magical:h.magical===true,save:{ability:h.ability,dc:h.dc,onSave:'none'},
      statuses:h.status?[{status:h.status,onSave:false}]:[],when:{rounds:h.rounds??0,repeat:h.repeat===true}},
    movement:h.push?{direction:'away',feet:h.push,onHit:true,maxSize:sizes.indexOf(h.maxSize)}:null,
    curse:h.curse
  };
}

export function fitsMovement(move,size) {
  const rank=sizes.indexOf(size);
  return rank>=0 && rank<=move.maxSize;
}

const gazes={
  dreadful:{save:'wis',rounds:1,status:'frightened',failureBy:5,extra:'paralyzed',immunity:24*60*60}
};
export const gazeRule=kind=>Object.hasOwn(gazes,kind)?gazes[kind]:undefined;
