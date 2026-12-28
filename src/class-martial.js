import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { voluntary } from './combat-turn-choice.js';
import { incapacitated } from './basic-attack-rules.js';
import { feat, featKey, featurePool, keyOf, levelOf, matchesCost, nativeForm, ongoing, trait, usableFeature } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { legacyMartial,oldMartialId } from './class-martial-legacy.js';
import { conditionOf, removeConditions } from './spell-effects.js';
import { isScripted } from './combat-compat.js';
import { installDedicatedWeapon } from './class-dedicated-weapon.js';

// These additions have no vetted name-only legacy cards. A matching level,
// usable embedded document, edition and unambiguous activation are required.
export function martialFeature(actor,key,cls,min,game,modern) {
  if (!actor || levelOf(actor,cls)<min) return;
  const item=feat(actor,key);
  if (!item || !martialCard(actor,item,game) || !matchesCost(item,null,'free',{game}) ||
    modern!=null && modernRules(game,item)!==modern) return;
  return item;
}
export function martialCard(actor,item,game) {
  if (oldMartialId(item)) return item.actor===actor && !!item.uuid && !!legacyMartial(item,game);
  const f=item.flags;
  if (!keyOf(item) || !item.uuid || actor.items.get(item.id)!==item || item.actor!==actor ||
    !usableFeature(item,game) || f?.dae?.macro?.command || f?.['advanced-macros'] || f?.warpgate ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>!!f?.['midi-qol']?.[k]) ||
    item.system.activities?.size>1) return false;
  for (const a of item.system.activities?.values?.()??[]) {
    if (a.effects?.length || a.getLinkedActivity?.() || a.otherActivityId && a.otherActivityId!=='none' || a.roll?.formula ||
      !['utility','damage','save','heal'].includes(a.type)) return false;
  }
  return true;
}
export const monkDie=(n,modern=true)=>modern?(n>=17?12:n>=11?10:n>=5?8:6):(n>=17?10:n>=11?8:n>=5?6:4);
export function instinctivePounce(game,actor) {
  const i=martialFeature(actor,'instinctive-pounce','barbarian',7,game,false);
  if (!i || i.system.requirements!=='野蛮人等级 7' || i.system.type?.value!=='class' ||
      i.system.source?.custom!=='TCE' || i.system.source.rules!=='2014' ||
      i.effects?.size || i.system.activities?.size) return false;
  const ref=i._stats?.compendiumSource??i._source?._stats?.compendiumSource;
  return ref?ref==='Compendium.dnd5e_classpack.extra-ability.Item.8TU66NBWGPJ6wRNt':i.id==='8TU66NBWGPJ6wRNt';
}
function removable(actor,status) {
  if (!actor.statuses?.has(status)) return;
  const list=[...actor.effects.values()].filter(e=>!e.disabled && !e.isSuppressed && e.statuses?.has(status));
  const e=list[0];
  // Never choose among duplicate sources or drop a multi-condition effect.
  if (list.length!==1 || e.parent!==actor || e.transfer || e.statuses.size!==1 || e.changes?.length ||
      isScripted(e) || e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.isAura ||
      e.flags?.dnd5e?.concentration || e.statuses.has('concentrating')) return;
  return e;
}
export function stillnessChoices(ctx,turn) {
  const {actor}=turn, item=feat(actor,'stillness-of-mind');
  if (levelOf(actor,'monk')<7 || !item || !martialCard(actor,item,ctx.game) ||
      modernRules(ctx.game,item) || !matchesCost(item,null,'action',{game:ctx.game})) return [];
  const actions=[];
  for (const [status,name] of [['charmed','魅惑'],['frightened','恐慌']]) {
    if (!actor.statuses.has(status)) continue;
    const effect=removable(actor,status);
    actions.push({key:'stillness-'+status,title:'心如止水 · 解除'+name,price:'action',target:'self',item,
      detail:'结束一项正在影响自己的'+name+'效果',stillness:status,effect,
      disabled:turn.action?'动作已用':!effect?'效果来源重复、含其他状态或由物品授予，请 GM 核对':''});
  }
  return actions;
}
export function planStillness(turn,action) {
  const {actor,source:target}=turn, {stillness:status,effect}=action;
  return {action,target,patch:{action:'other'},async run(env,guard) {
    guard();
    if (!effect || removable(actor,status)!==effect) throw Error('心如止水的状态来源已变化');
    if (conditionOf(effect)) await removeConditions(actor,[effect],guard);
    else await effect.delete();
    guard();
    if (actor.effects.has(effect.id)) throw Error('心如止水的状态解除未确认');
    return {rolls:[],hits:[{token:target,row:{effects:[action.title]}}]};
  }};
}
export const monkReroll=key=>key==='diamond-soul' || key==='disciplined-survivor';
export const savePool=(actor,key,item)=>monkReroll(key)?
  featurePool(actor,[key==='diamond-soul'?'ki':'monks-focus']):featurePool(actor,[],1,item);
export const enhancedFocus=(actor,game)=>martialFeature(actor,'heightened-focus','monk',10,game,true);
export const martialActions=new Set(['steady-aim','stroke-of-luck','disciplined-survivor','diamond-soul',
  'superior-defense','empty-body','relentless-rage','uncanny-metabolism','persistent-rage']);
export const initiativeRecovery=key=>key==='uncanny-metabolism' || key==='persistent-rage';
const initiated=new WeakMap();
export function installMartialRecovery({hooks,getContext,warn}) {
  installDedicatedWeapon({hooks,getContext,warn});
  hooks.on('dnd5e.postCombatRecovery',(current,periods)=>{
    const {game}=getContext();
    if (periods?.includes('initiative') && current?.actor && current.parent===game.combat &&
      game.users.activeGM===game.user && game.socket?.connected)
      initiated.set(current,{actor:current.actor,game,gm:game.user,combat:game.combat,round:Math.max(1,game.combat.round??0)});
  });
  hooks.on('dnd5e.restCompleted',async(actor,result)=>{
    if (!actor?.isOwner || !['short','long'].includes(result?.type)) return;
    const {game}=getContext(), item=martialFeature(actor,'relentless-rage','barbarian',11,game);
    if (!item || !item.flags?.[ID]?.rageAttempts || !game.socket?.connected ||
      !['auto','confirm'].includes(game.settings.get(ID,'basicAttacks'))) return;
    try {
      await item.update({['flags.'+ID+'.rageAttempts']:0});
      if (item.flags[ID].rageAttempts!==0) throw Error();
    } catch {warn('休息后的坚韧狂暴难度未确认重置，请核对角色卡');}
  });
}
export function recoveryPlan(ctx,turn,key) {
  const {actor,current,combat}=turn, record=initiated.get(current), {game}=ctx;
  const source=key==='uncanny-metabolism'?'monks-focus':'rage';
  const items=[...actor.items.values()].filter(i=>featKey(i)===source && i.system.uses?.max>0);
  const item=items[0], {value,max,spent}=item?.system.uses??{};
  function check() {
    if (game.user.isGM && (!record || initiated.get(current)!==record || record.actor!==actor || record.combat!==combat ||
      record.gm!==game.users.activeGM || record.game!==game || record.round!==combat.round))
      throw Error('没有本轮先攻恢复回执，请在原生入口核对');
    if (nativeForm(actor) || items.length!==1 || !Number.isSafeInteger(spent) || spent<1 ||
      !Number.isSafeInteger(value) || value<0 || value+spent!==max || actor.items.get(item.id)!==item ||
      !usableFeature(item,game) || !modernRules(game,item) || item.system.uses.value!==value ||
      item.system.uses.spent!==spent || item.system.uses.max!==max) throw Error('缺少可确认的已消耗职业资源');
  }
  check();
  return async guard=>{
    guard();check();
    initiated.delete(current);
    await item.update({'system.uses.spent':0});
    guard();
    if (actor.items.get(item.id)!==item || item.system.uses.value!==max || item.system.uses.spent!==0)
      throw Error('先攻后的资源恢复未确认');
  };
}
export function movedOnTurn(turn) {
  const r=turn.record;
  const cursor=r?.timeStop?.historyFrom??0;
  return r?.timeStop?.prior>0 || r?.standing>0 || r?.vaultCost>0 || turn.source.document.movementHistory?.some((p,i,h)=>
    i>=Math.max(cursor,1) && voluntary(p) && (p.cost>0 || ['x','y','elevation'].some(k=>p[k]!==h[i-1][k])));
}
export function martialBlock(ctx,turn,key) {
  if (key==='steady-aim' && movedOnTurn(turn)) return '本回合已移动';
  if ((key==='superior-defense' || initiativeRecovery(key)) &&
    (turn.used || turn.bonus || turn.action || turn.record?.hasted || turn.record?.techniques?.length ||
      turn.record?.sequence?.length || movedOnTurn(turn))) return '只能在回合开始时使用';
  if (['superior-defense','empty-body'].includes(key) && turn.actor.system.traits?.dr?.bypasses?.size)
    return '已有附带穿透条件的抗性，请由 GM 核对';
  if (key==='relentless-rage' && !ongoing(turn.actor,'rage')) return '须先开启狂暴';
}
export function martialOptions(ctx,turn,key,options) {
  if (key==='steady-aim') {
    options.rounds=0;options.end=true;
    options.changes=['walk','swim','climb','fly','burrow'].map(mode=>({
      key:'system.attributes.movement.'+mode,mode:5,value:'0',priority:100}));
  }
  if (key==='empty-body' || key==='superior-defense') {
    if (key==='empty-body') options.statuses=['invisible'];
    options.changes=['acid','bludgeoning','cold','fire','lightning','necrotic','piercing','poison',
      'psychic','radiant','slashing','thunder'].map(value=>({key:'system.traits.dr.value',mode:2,value,priority:20}));
  }
}

const issued=new WeakMap();
export function rememberPreparation(ctx,turn,item,effect) {
  if (effect) issued.set(effect,{actor:turn.actor,item,game:ctx.game,gm:ctx.game.user,combat:turn.combat,
    source:turn.source,modern:modernRules(ctx.game,item),revision:effect._stats?.modifiedTime});
}
export function martialPreparation(ctx,actor,key) {
  const e=ongoing(actor,key), p=issued.get(e), {game}=ctx;
  if (p && p.actor===actor && p.game===game && p.gm===game.users.activeGM && p.gm===game.user &&
    p.combat===game.combat && game.combat?.started && !nativeForm(actor) &&
    p.source.document.actor===actor && ctx.canvas.tokens.get(p.source.id)===p.source &&
    p.item===feat(actor,key) && p.modern===modernRules(game,p.item) && e.origin===p.item.uuid &&
    e._stats?.modifiedTime===p.revision && trait(e).source===p.source.id && trait(e).combat===p.combat.id &&
    martialCard(actor,p.item,game)) return {...p,e};
}

export function martialThreshold(ctx,turn,weapon) {
  const {actor}=turn, threshold=weapon.activity.criticalThreshold??20;
  if (weapon.spellRange) return threshold;
  for (const [key,level,n] of [['superior-critical',15,18],['improved-critical',3,19]]) {
    const item=martialFeature(actor,key,'fighter',level,ctx.game);
    if (item && (weapon.item.type==='weapon' && !weapon.natural || modernRules(ctx.game,item) &&
      (weapon.item.system.type?.value==='natural' || weapon.activity.attack?.type?.classification==='unarmed')))
      return Math.min(threshold,n);
  }
  return threshold;
}
export function elusive(ctx,actor) {
  return actor && !incapacitated(actor.statuses) && martialFeature(actor,'elusive','rogue',18,ctx.game);
}
