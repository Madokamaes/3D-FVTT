import { affliction,afflictions } from './afflictions.js';
import { speciesIs } from '../combat-creature.js';
import { activeGM } from '../combat-resources.js';
import { conditionOf, conditionSource, effectsOf, removeConditions } from '../spell-effects.js';
import { spellRule } from './spells.js';
import { rollCheck,testLabel } from '../combat-tests.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { inspire,saveRolls } from '../class-inspiration.js';
import { endFocus } from '../spell-damage.js';

const fail=()=>{throw Error('持续效果的来源或行动者已变化，请 GM 核对');};
function current(turn,key) {
  return effectsOf(turn.actor).filter(e=>{
    const m=conditionOf(e);
    return m?.[key] && m.combat===turn.combat.id && !e.disabled && !e.isSuppressed && !e.transfer;
  });
}
function proof(ctx,turn,key,e) {
  const m=conditionOf(e), ref=conditionSource(e), focus=ref?.focus;
  if (!ref || !activeGM(ctx.game) || ref.combat!==turn.combat || ref.target!==turn.source ||
    ref.actor!==turn.actor || ref.source!==ctx.canvas.tokens.get(m.source) || ref.item.actor!==ref.source.document.actor ||
    !spellRule(ref.spell).statuses?.includes(key) || m.cast!==ref.cast ||
    e._stats?.modifiedTime!==ref.version || turn.actor.effects.get(e.id)!==e ||
    !current(turn,key).includes(e) || e.origin!==(focus?.uuid??ref.item.uuid) ||
    focus && (m.focus!==focus.id || ref.item.actor.effects.get(m.focus)!==focus || focus.disabled || focus.isSuppressed))
    fail();
  return ref;
}
export function escapeActions(turn) {
  return Object.keys(afflictions).flatMap(key=>{
    const q=affliction(key).escape;
    if (!q || current(turn,key).length!==1) return [];
    return [{key:'leave-'+key,title:q.title,price:'action',target:'self',assistance:true,
      disabled:turn.action?'主动作已用':'',detail:q.detail??(q.save?'感知豁免成功则结束法术':'DC 20 智力检定成功则返回战场')}];
  });
}
export function planEscape(ctx,turn,key) {
  const {actor,source}=turn, effects=current(turn,key), e=effects[0], q=affliction(key)?.escape;
  if (!q || effects.length!==1 || turn.action) fail();
  const ref=proof(ctx,turn,key,e),dc=q.dc??ref.dc;
  if (!ref.focus || !(dc>0) || dc!==conditionOf(e).dc) fail();
  return {async run(env,guard){
    const check=()=>{guard(); if (proof(ctx,turn,key,e)!==ref || conditionOf(e).dc!==dc) fail();};
    check();
    const row={}, rolls=[];
    let success;
    if (q.save) {
      const plan=savePlan(actor,{item:ref.item,save:{ability:q.save,dc,onSave:'none'}},0,ctx.CONFIG,0,ctx.game);
      const result=await rollSave(actor,plan,ctx,check);
      success=result.success;rolls.push(...saveRolls(result));row.notes=[result.label];
    } else if (key==='maze' && speciesIs(actor,'minotaur','goristro','牛头人','巨牛魔')) {
      success=true;row.notes=['天生识途 · 自动成功'];
    } else {
      const roll=await rollCheck(ctx,actor,{ability:q.check,skill:q.skill,target:dc,source,check});
      check();
      const bonus=await inspire(ctx,actor,roll.total,dc,check);
      const total=roll.total+(bonus?.total??0);
      success=total>=dc;rolls.push(roll,...(bonus?[bonus]:[]));
      row.notes=[(q.skill?'调查':q.check==='str'?'力量':'智力')+'检定 '+testLabel(roll)+' '+total+' / DC '+dc];
    }
    check();
    if (success) {
      await removeConditions(actor,effects,check);
      guard();
      await endFocus(ref.item.actor,ref.focus.id);
      guard();
    }
    row.effects=[success?(q.save?'停止跳舞':key==='maze'?'返回原位，若位置被占请 GM 指定最近的空位':q.title+'成功'):'未能挣脱'];
    return {rolls,hits:[{token:source,row}]};
  }};
}
export async function castingTest(ctx,turn,spell,guard) {
  if (spell.continuation || spell.cost.storage || spell.item.type!=='spell') return;
  const effects=current(turn,'pain');
  if (!effects.length) return;
  if (effects.length!==1) fail();
  const e=effects[0], ref=proof(ctx,turn,'pain',e), check=()=>{
    guard();if (proof(ctx,turn,'pain',e)!==ref || conditionOf(e).dc!==ref.dc) fail();
  };
  check();
  const plan=savePlan(turn.actor,{item:ref.item,save:{ability:'con',dc:ref.dc,onSave:'none'}},0,ctx.CONFIG,0,ctx.game);
  const result=await rollSave(turn.actor,plan,ctx,check);
  check();
  return result;
}
