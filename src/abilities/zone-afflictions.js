import { conditionOf,conditionSource,concentrationOf,effectsOf,removeConditions } from '../spell-effects.js';
import { extraDamage } from './turn-effects.js';
import { checkRecipient } from '../class-actions.js';
import { poseStamp } from '../basic-attack.js';

const brew='tashas-caustic-brew-tce';
function coated(ctx,target) {
  return effectsOf(target.document.actor).filter(e=>{
    const info=conditionOf(e);
    return info?.coated && info.combat===ctx.game.combat?.id && info.focus && !e.disabled && !e.isSuppressed &&
      !e.transfer && !e.changes?.length && !e.statuses?.size;
  });
}
// A marker on its own is never permission to apply damage. Require the
// elected GM's original spell, level, recipient, concentration and effect.
function proof(ctx,token,e) {
  const ref=conditionSource(e),info=conditionOf(e);
  if (ref?.spell!==brew || ref.combat!==ctx.game.combat || ref.cast!==info.cast || ref.actor!==token.document.actor ||
    ref.target!==token || token!==ctx.canvas.tokens.get(token.id) || token.document.actor.effects.get(e.id)!==e ||
    ref.source!==ctx.canvas.tokens.get(info.source) || ref.source.document.actor!==ref.item.actor ||
    ref.item.actor.items.get(ref.item.id)!==ref.item || ref.item._stats?.modifiedTime!==ref.revision ||
    ref.item.actor.effects.get(info.focus)!==ref.focus || !ref.focus || ref.focus.disabled || ref.focus.isSuppressed ||
    concentrationOf(ref.focus)?.cast!==ref.cast || ref.focus.uuid!==e.origin || ref.version!==e._stats?.modifiedTime ||
    !Number.isInteger(ref.level) || ref.level<1 || ref.level>9) throw Error('无法核对附酸的施法回执，请 GM 处理');
  return ref;
}
export async function acidTurn(ctx,env,token,guard) {
  if (!token || token.document.actor?.statuses?.has('dead')) return;
  for (const e of coated(ctx,token)) {
    const ref=proof(ctx,token,e);
    const check=()=>{
      guard();
      if (proof(ctx,token,e)!==ref || !coated(ctx,token).includes(e)) throw Error('附酸来源已变化');
    };
    const {row,rolls}=await extraDamage(ctx,env,token,2*ref.level+'d4',ref.element??'acid',check,'回合开始 · 附酸');
    await env.post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:token.id},
      content:'塔莎酸蚀酿 · '+(row.amount==null?'未扣血':'实际伤害 '+row.amount),rolls});
    break; // Identical ongoing spell effects do not add their damage.
  }
}

export const hasAcid=(ctx,t)=>coated(ctx,t).length>0;
export function planWash(ctx,turn,target,action,request,user) {
  const marks=coated(ctx,target);
  if (!marks.length || turn.action || (target===turn.source)!==(action.key==='wash-acid')) throw Error('请选择附酸的受术者');
  return {async run(env,guard) {
    const check=()=>{
      guard();
      checkRecipient(ctx,turn,target,action,user);
      const live=coated(ctx,target);
      if (poseStamp(target)!==request.position || poseStamp(turn.source)!==request.actor ||
          live.length!==marks.length || !live.every(e=>marks.includes(e))) throw Error('附酸状态已变化');
      for (const e of marks) proof(ctx,target,e);
    };
    check();
    await removeConditions(target.document.actor,marks,guard);
    return {rolls:[],hits:[{token:target,row:{effects:['洗去附酸']}}]};
  }};
}
