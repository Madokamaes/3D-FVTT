import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { combatRoll } from './combat-impact.js';
import { dropTrait, feat, featurePool, levelOf, nativeForm, usableFeature } from './class-features.js';
import { modernRules } from './spell-activity.js';

const week=7*24*60*60;
const marks=actor=>[...actor.effects.values()].filter(e=>e.flags?.[ID]?.intervention!=null);
function readMark(actor,item,e) {
  const state=e.flags?.[ID]?.intervention;
  if (state && e.origin===item.uuid && e.parent===actor && actor.effects.get(e.id)===e && !e.changes?.length &&
    !e.statuses?.size && !e.transfer && !e.disabled && !e.isSuppressed && typeof state.success==='boolean' &&
    Number.isFinite(state.at)) return state;
}
export function interventionBlock(game,actor,item) {
  if (!Number.isFinite(game.time?.worldTime) || nativeForm(actor)) return '请在原角色卡核对世界时间和次数';
  const list=marks(actor);
  if (!list.length) return '';
  const state=list.length===1 && readMark(actor,item,list[0]);
  if (!state) return '请 GM 核对神圣干预的冷却记录';
  if (!state.success) return '祈求未得到回应，长休后可再尝试';
  return game.time.worldTime>=state.at+week?'':'已获得回应，须等待七天';
}
export function interventionPool(actor,item) {
  if (!item.system.uses?.max && ![...(item.system.activities?.values?.()??[])].some(a=>a.uses?.max)) return;
  const pool=featurePool(actor,[],1,item);
  if (pool.spent+pool.before!==1) throw Error('请在角色卡确认神圣干预的次数');
  return pool;
}

// No spell is cast on behalf of the deity. Preserve the independent seven
// days even when the native feature also restores its use on every long rest.
export async function intervene(ctx,turn,item,guard,rolls) {
  const {actor}=turn, {game}=ctx, level=levelOf(actor,'cleric');
  const check=()=>{
    guard();
    if (level<10 || levelOf(actor,'cleric')!==level || actor.items.get(item.id)!==item ||
      modernRules(game,item) || interventionBlock(game,actor,item)) throw Error('请核对神圣干预的状态与消耗');
  };
  check();
  const roll=level===20?null:await combatRoll(ctx,'1d100');
  if (roll) {
    if (!Number.isInteger(roll.total) || roll.total<1 || roll.total>100) throw Error('神圣干预的百分骰未确认');
    rolls.push(roll);
  }
  check();
  for (const e of marks(actor)) await dropTrait(e,check);
  check();
  const success=!roll || roll.total<=level, at=game.time.worldTime;
  const name=success?'神圣干预 · 七天后恢复':'神圣干预 · 长休后恢复';
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name,img:item.img,origin:item.uuid,
    statuses:[],changes:[],transfer:false,disabled:false,flags:{[ID]:{intervention:{success,at}}}}]);
  guard();
  const state=e && readMark(actor,item,e);
  if (state?.at!==at || state.success!==success) throw Error('神圣干预的冷却未确认，请 GM 核对');
  const label=roll?'百分骰 '+roll.total+'，牧师等级 '+level:'20 级自动成功';
  return [label,success?'神祇回应，七天后恢复。请 GM 裁定并执行干预内容':'未得到回应，长休后可再尝试'];
}
export async function restIntervention(game,actor,allowed) {
  const list=marks(actor);
  if (list.length!==1) return;
  const item=feat(actor,'divine-intervention');
  if (!item || !usableFeature(item,game) || modernRules(game,item)) return;
  const state=readMark(actor,item,list[0]);
  if (state && (!state.success || game.time?.worldTime>=state.at+week))
    await dropTrait(list[0],()=>{if (!allowed()) throw Error('请在角色卡核对神圣干预的冷却');});
}
