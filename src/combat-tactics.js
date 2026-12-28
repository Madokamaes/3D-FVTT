import { timeActions,planTimeAction } from './spell-time.js';
import { checkRecipient } from './class-actions.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { dodging, grantTrait, passive } from './class-features.js';
import { assistanceChoices, planAssistance } from './spell-assistance.js';
import { escapeActions,planEscape } from './abilities/affliction-actions.js';
import { spellRestriction } from './combat-resources.js';
import { weaponTactic, planWeapon } from './class-spiritual-weapon.js';
import { modernRules } from './spell-activity.js';
import { martialGear } from './combat-series.js';
import { moveProhibited, position } from './combat-reach.js';
import { rollSave, savePlan } from './spell-saves.js';
import { rollCheck, testLabel } from './combat-tests.js';
import { readTokenMovementBudget } from './movement-budget.js';
import { jumpArc, moveBody, planPush } from './combat-motion.js';
import { inspire, saveRolls } from './class-inspiration.js';

const fail=text=>{throw Error(text);};
const sizes=['tiny','sm','med','lg','huge','grg'];
const rank=t=>{
  const size=sizes.indexOf(t.document.actor?.system?.traits?.size);
  return size<0 ? 1+Math.ceil(Math.max(t.document.width,t.document.height)) : size;
};
const proneEffects=actor=>[...actor.effects.values()].filter(e=>!e.disabled && e.statuses?.has('prone'));
const canStand=actor=>{
  const list=proneEffects(actor);
  // Never remove a compound condition, item buff, transferred effect or
  // independent ability just because one of its statuses is prone.
  return list.length>0 && list.every(e=>e.statuses.size===1 && !e.changes?.length && e.transfer!==true);
};
export async function prone(actor,guard) {
  if (actor.statuses.has('prone')) return '已倒地';
  if (actor.system.traits?.ci?.value?.has('prone')) return '免疫倒地';
  guard();
  await actor.toggleStatusEffect('prone',{active:true});guard();
  if (!actor.statuses.has('prone')) fail('未确认原生倒地状态');
  return '倒地';
}

export function tactics(ctx,turn) {
  if (turn.lethargic || turn.surprised) return [];
  if (turn.commanded) return turn.choice==='maze'?escapeActions(turn).filter(a=>a.key==='leave-maze'):[];
  const {actor,source}=turn;
  const gas=spellRestriction(actor,turn.combat,'gaseous');
  const budget=readTokenMovementBudget(ctx,source.document,{action:gas?'fly':'walk'});
  const impaired=moveProhibited(turn);
  const down=actor.statuses.has('prone');
  const block=turn.action && turn.action!=='attack' || turn.pactOnly || turn.used>=turn.limit ? '没有剩余攻击次数':'';
  const out=[...timeActions(ctx,turn),...escapeActions(turn),...assistanceChoices(ctx,turn).map(a=>({...a,assistance:true}))];
  const spiritual=weaponTactic(ctx,turn);
  if (spiritual && !gas) out.push(spiritual);
  if (!turn.action && !dodging(actor)) out.push({key:'dodge',title:'闪避',price:'action',target:'self',
    detail:'至下回合开始，能看到的敌人攻击劣势，自己敏捷豁免优势',disabled:impaired?'无法移动':''});
  if (ctx.allowMovement && (!turn.action || turn.haste)) out.push({key:'dash',title:turn.haste?'加速 · 疾走':'疾走',price:turn.haste?'haste':'action',target:'self',
    detail:'本回合额外获得一份移动速度',disabled:impaired?'无法移动':''});
  if (gas) return out.filter(a=>a.price!=='attack' && !a.assistance);
  if (down && budget) out.push({key:'stand',title:'起身',price:'move',target:'self',
    detail:'消耗基础速度的一半 · '+budget.baseSpeed/2+' '+budget.units,
    disabled:impaired || !budget.baseSpeed || budget.remaining<budget.baseSpeed/2?'移动力不足':!canStand(actor)?'需先解除其他来源的倒地':''});
  if (ctx.allowMovement && !down && budget) out.push({key:'jump',title:'跳跃',price:'move',target:'self',
    detail:'选择平台或地面落点，直线助跑 10 尺可增加距离',disabled:impaired || !budget.remaining?'无法移动':''});
  out.push({key:'knockdown',title:'推撞 · 击倒',price:'attack',target:'enemy',range:5,detail:'尝试使邻近目标倒地',disabled:block});
  if (ctx.allowMovement) out.push({key:'push',title:'推撞 · 推离',price:'attack',target:'enemy',range:5,
    detail:'直线推开 5 尺，遇到障碍停止',disabled:block});
  return out;
}

function shoveCheck(ctx,turn,t) {
  const {actor}=turn, foe=t.document.actor;
  if (rank(t)>rank(turn.source)+1) fail('目标体型过大');
  const modern=ctx.game.settings.get('dnd5e','rulesVersion')==='modern';
  const arts=passive(actor,'martial-arts');
  const martial=modern && arts && modernRules(ctx.game,arts) && martialGear(actor,true);
  const abilities=actor.system.abilities;
  const atk=martial && abilities.dex?.mod>abilities.str?.mod?abilities.dex:abilities?.str;
  if (!Number.isFinite(atk?.mod)) fail('没有力量属性');
  if (modern) {
    const dc=8+actor.system.attributes.prof+atk.mod;
    if (!Number.isSafeInteger(dc)) fail('无法计算推撞难度');
    const plans=['str','dex'].map(ability=>savePlan(foe,{item:{type:'feat'},save:{ability,dc,onSave:'none'}},0,
      ctx.CONFIG??globalThis.CONFIG,0,ctx.game));
    const plan=plans.sort((a,b)=>(a.chance??1)-(b.chance??1))[0];
    return async (guard,rolls,row)=>{
      const save=await rollSave(foe,plan,ctx,guard);
      rolls.push(...saveRolls(save));
      row.save=save;
      return !save.success;
    };
  }
  if (!actor.system.skills?.ath || !foe.system.skills?.ath || !foe.system.skills?.acr ||
    typeof actor.rollSkill!=='function' || typeof foe.rollSkill!=='function') fail('未取得原生运动和体操检定');
  const skill=foe.system.skills.acr.total>foe.system.skills.ath.total?'acr':'ath';
  return async (guard,rolls,row)=>{
    if (incapacitated(foe.statuses)) return true;
    const a=await rollCheck(ctx,actor,{source:turn.source,skill:'ath',ability:'str',check:guard});guard();
    const b=await rollCheck(ctx,foe,{source:t,skill,ability:skill==='ath'?'str':'dex',check:guard});guard();
    const bonus=await inspire(ctx,actor,a.total,b.total+1,guard);
    rolls.push(a,b,...(bonus?[bonus]:[]));
    row.notes=['运动'+testLabel(a)+' '+a.total+(bonus?' + '+bonus.total:'')+' 对 '+
      (skill==='ath'?'运动':'体操')+testLabel(b)+' '+b.total];
    return a.total+(bonus?.total??0)>b.total;
  };
}

export function planTactic(ctx,turn,request,user) {
  const action=tactics(ctx,turn).find(a=>a.key===request.key);
  if (!action || action.disabled || !turn.source.document.canUserModify?.(user,'update')) fail(action?.disabled||'战术条件已改变');
  const {actor,source}=turn, {key}=action;
  const target=action.target==='self'?source:ctx.canvas.tokens.get(request.target);
  if (key.startsWith('leave-') && action.assistance)
    return {action,target,patch:{action:'other'},...planEscape(ctx,turn,key.slice(6))};
  checkRecipient(ctx,turn,target,action,user);
  if (action.timeStop) return planTimeAction(ctx,turn,action);
  if (target!==source && (spellRestriction(actor,turn.combat,'sealed') ||
    spellRestriction(target.document.actor,turn.combat,'sealed') ||
    spellRestriction(target.document.actor,turn.combat,'banished'))) fail('目标或行动者与战场隔绝');
  if (key==='spiritual-weapon-strike') return planWeapon(ctx,turn,request,user,action,target);
  const patch={};
  let contest,arc;
  if (action.assistance) {
    const bonus=action.price==='bonus';
    if (bonus?turn.bonus:action.price!=='free' && turn.action) fail('对应动作已用');
    return {action,target,patch:bonus?{bonus:true}:{action:'other'},...planAssistance(ctx,turn,action,target,request,user)};
  }
  if (key==='dodge') patch.action='dodge';
  if (key==='dash') Object.assign(patch,turn.haste?{hasted:'dash'}:{action:'dash'},{mobility:(turn.record?.mobility??0)+1});
  if (key==='stand') {
    const b=readTokenMovementBudget(ctx,source.document,{action:'walk'});
    patch.standing=(turn.record?.standing??0)+b.baseSpeed/2;
  }
  if (key==='jump') arc=jumpArc(ctx,turn,request.destination,true);
  if (action.price==='attack') {
    if (key==='knockdown' && target.document.actor.statuses.has('prone')) fail('目标已经倒地');
    contest=shoveCheck(ctx,turn,target);
    Object.assign(patch,{action:'attack',used:turn.used+1});
  }
  return {action,target,patch,async run(env,guard) {
    const rolls=[],row={effects:[]};
    guard();
    if (key==='dodge') {
      await grantTrait(turn,actor,key,action.title,{},guard);
      row.effects.push(action.title);
    } else if (key==='stand') {
      if (!canStand(actor)) fail('倒地条件已变化');
      await actor.deleteEmbeddedDocuments('ActiveEffect',proneEffects(actor).map(e=>e.id));guard();
      if (actor.statuses.has('prone')) fail('仍受到其他倒地状态影响');
      row.effects.push('起身');
    } else if (key==='jump') {
      const result=await env.opportunities.leap(user,request,arc.path,guard,
        points=>moveBody(env,source,points,guard));
      if (result.stopped) {
        patch.stopped=!!result.sentinel;
        env.gravity.queue(source,true);
      }
      if (arc.vault) patch.vaultCost=arc.cost;
      row.effects.push(result.stopped?'跳跃被截停':arc.vault?'跳跃术':arc.running?'助跑跳跃':'原地跳跃');
    } else if (contest) {
      const won=await contest(guard,rolls,row);guard();
      if (!won) row.effects.push('抵挡推撞');
      else if (key==='knockdown') {
        row.effects.push(await prone(target.document.actor,guard));
        env.gravity.queue(target);
      } else row.effects.push(await pushAway(ctx,env,source,target,5,guard));
    } else row.effects.push('疾走');
    return {rolls,hits:[{token:target,row}]};
  }};
}

export async function pushAway(ctx,env,source,target,ft,check,pull=false) {
  const start=position(target),g=ctx.canvas.scene.grid;
  if (!ctx.allowMovement) return '移动已关闭';
  if (pull && Math.abs(position(source).elevation-start.elevation)>1e-6) return '拉近有高低差，请 GM 裁定落点';
  const end=planPush(ctx,source,target,ft,pull);
  if (!end || !await moveBody(env,target,[end],check)) return '受阻';
  const distance=Math.hypot(end.x-start.x,end.y-start.y)*g.distance/g.size*feet(g.units);
  env.gravity.queue(target);
  return (pull?'拉近 ':'击退 ')+Number(distance.toFixed(1))+' 尺';
}
