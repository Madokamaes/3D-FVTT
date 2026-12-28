import { stroke } from './class-inspiration.js';
import { ongoing } from './class-features.js';

// Only a known failure can trigger Stroke of Luck. Preserve every bonus
// on the original roll, including dice, and validate before charging.
export async function luckyCheck(ctx,actor,roll,dc,guard=()=>{}) {
  const old=roll.d20,face=old?.total,total=roll.total+20-face;
  if (!Number.isFinite(dc) || !Number.isFinite(roll.total) || roll.total>=dc || total<dc ||
      !Number.isInteger(face) || face<1 || face>=20 || !ongoing(actor,'stroke-of-luck')) return roll;
  const options={...roll.options,configured:true,advantage:false,disadvantage:false,advantageMode:0,
    fvtt3dDie:[roll.options?.fvtt3dDie,'好运 '+face+' → 20'].filter(Boolean).join(' · ')};
  let result;
  if (ctx.offlineCombat && !roll.constructor.fromTerms) {
    result={...roll,d20:{...old,total:20},face:20,faces:[20],options,total,isCritical:true,isFumble:false};
  } else {
    if (!roll.constructor.fromTerms || roll.terms?.[0]!==old || !old.toJSON || !old.constructor.fromData) return roll;
    const data=old.toJSON();
    if (data.faces!==20) return roll;
    const die=old.constructor.fromData({...data,number:1,modifiers:[],results:[{active:true,result:20}]});
    result=roll.constructor.fromTerms([die,...roll.terms.slice(1)],options);
    if (!result._evaluated || result.d20?.total!==20 || result.total!==total) return roll;
  }
  guard();
  return await stroke(ctx,actor,roll,dc,guard,false,true)?result:roll;
}
