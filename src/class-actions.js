import { creatureType } from './combat-creature.js';
import { camouflageChoices,planCamouflage } from './class-camouflage.js';
import { wardChoice,planWard } from './class-abjuration.js';
import { portentActions,planPortent } from './class-portent.js';
import { techniques, techniqueRule, reservedSaves as savesOnce, mobilityPatch } from './abilities/techniques.js';
import { knownPotion } from './abilities/equipment.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { collisionTest, obscured, opposing } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { combatRoll } from './combat-impact.js';
import { interventionBlock, interventionPool, intervene } from './class-intervention.js';
import { feralStart,legacyRage } from './class-legacy-rage.js';
import { beaconHeal } from './class-beacon.js';
import { addTechnique, dieSize, dropTrait, enabledOnTurn, feat, featKey, featurePool, grantTrait, isScripted,
  keyOf, levelOf, matchesCost, ongoing, spendPool, spendSlot, usableFeature, passive, trait,
  nativeForm, wildShape, formSlots } from './class-features.js';
import { silenced, spellRestriction } from './combat-resources.js';
import { modernRules, slotChoices } from './spell-activity.js';
import { endFocus, concentrating } from './spell-damage.js';
import { channelPool, channelSource, channels, channelSaves, destroyLimit, dimLight, saveRecipients, sparkFormula, sparkType } from './class-divinity.js';
import { oathChoices, planOath, planShadow } from './class-oaths.js';
import { beastChoice, planPerception } from './class-awareness.js';
import { blessInitiative, eyesPlan, hideCheck, senseReport } from './class-support.js';
import { planSeries, seriesChoices } from './combat-series.js';
import { enhancedFocus, initiativeRecovery, instinctivePounce, stillnessChoices, planStillness, martialActions, martialBlock, martialCard, martialOptions,
  monkDie, recoveryPlan, rememberPreparation, savePool } from './class-martial.js';
import { markChoices, planTransfer } from './class-marks.js';
import { longChoices, planLong } from './class-long-casting.js';
import { giveInspiration,magicSong,planSong } from './class-magical-inspiration.js';
import { classTempHP, inspirationChoice } from './class-inspiration.js';
import { heroChoice } from './class-heroism.js';
import { dismissBond } from './class-warding-bond.js';
import { vitalityChoice, vitalityPlan } from './class-vitality.js';
import { holyChoice, holyPlan } from './holy-weapon.js';
import { armamentActions, planArmament } from './armament-attacks.js';
import { psionicActions,planPsionic } from './class-psionics.js';
import { vineChoices,planVine } from './spell-vine.js';
import { farStepChoice,planFarStep } from './class-far-step.js';
import { controlActions,planControl } from './spell-manipulation.js';
import { soulActions,planSoul } from './class-soul-cage.js';
import { battleActions,planBattle } from './class-battle-master.js';
import { wildCompanionChoice,planWildCompanion } from './class-wild-companion.js';
import { legacyMoonHeal } from './class-wild-resource.js';
import { artificerChoices, planArtificer } from './class-artificer-martial.js';
import { storageChoices, planStorage } from './class-storage-loan.js';
import { elementChoices,planElement } from './class-area-actions.js';
import { cleansingTouch, lifeFeature, prepareTouch, preserveLife } from './class-restoration.js';

const check=(condition,message)=>{if (!condition) throw Error(message);};
const own='self', ally='ally', enemy='enemy';
const activityOf=item=>[...(item?.system.activities?.values?.() ?? [])].find(a=>a.canUse!==false && a.visible!==false);
function levelReady(actor,key,modern,item) {
  const gate=techniqueRule(key)?.gate;
  if (gate) return levelOf(actor,gate[0])>=gate[1];
  // Goblins and other NPCs can have their own bonus action without any
  // class levels. Its authorization still comes from a concrete feat.
  if (key.startsWith('cunning-action-') && featKey(item)!=='nimble-escape')
    return levelOf(actor,'rogue')>=2 || actor.type==='npc' && !levelOf(actor,'rogue');
  if (key==='harness-divine-power') return levelOf(actor,'paladin')>=3 || levelOf(actor,'cleric')>=2;
  if (key==='natures-veil') return levelOf(actor,'ranger')>=(modern?14:10);
  return true;
}
export function techniqueChoices(ctx,turn) {
  if (turn.lethargic || turn.commanded) return [];
  if (turn.surprised && !feralStart(ctx,turn)) return [];
  const {actor}=turn;
  const list=seriesChoices(ctx,turn);
  const holy=holyChoice(ctx,turn);
  if (holy) list.push(holy);
  list.push(...armamentActions(ctx,turn));
  list.push(...psionicActions(ctx,turn));
  list.push(...vineChoices(ctx,turn));
  const step=farStepChoice(ctx,turn);
  if (step) list.push(step);
  list.push(...controlActions(ctx,turn));
  list.push(...soulActions(ctx,turn));
  list.push(...battleActions(ctx,turn));
  list.push(...stillnessChoices(ctx,turn));
  const wild=wildCompanionChoice(ctx,turn);
  if (wild) list.push(wild);
  list.push(...artificerChoices(ctx,turn));
  list.push(...storageChoices(ctx,turn));
  list.push(...elementChoices(ctx,turn));
  list.push(...markChoices(ctx,turn));
  list.push(...longChoices(ctx,turn));
  list.push(...oathChoices(ctx,turn));
  list.push(...beastChoice(ctx,turn));
  const inspiration=inspirationChoice(turn);
  if (inspiration) list.push(inspiration);
  list.push(...camouflageChoices(ctx,turn));
  list.push(...portentActions(ctx,turn));
  const ward=wardChoice(ctx,turn);
  if (ward) list.push(ward);
  const preparedSong=magicSong(ctx,turn);
  if (preparedSong) list.push(preparedSong);
  for (const choice of [heroChoice(ctx,turn),vitalityChoice(ctx,turn),dismissBond(ctx,turn)]) if (choice) list.push(choice);
  // Build a fresh index per preview/use. A resource update can replace a
  // prepared Item without changing the Actor's identity.
  const index=new Map();
  for (const item of actor.items.values()) {
    const id=featKey(item);
    // On old sheets Sorcery Points is the counter, Font of Magic the
    // activity. The order of embedded Items must not bypass its restrictions.
    if (id && (!index.has(id) || id==='font-of-magic' && keyOf(index.get(id))==='sorcery-points'
        && keyOf(item)!=='sorcery-points')) index.set(id,item);
  }
  const clericPool=index.has('channel-divinity') && levelOf(actor,'cleric')>=2 && channelSource(actor,'turn-undead');
  for (const rule of techniques) {
    const {key,title,cost,target,range,detail,sources}=rule;
    let item=sources.map(id=>index.get(id)).find(Boolean);
    if (!item && ['patient-defense','step-of-the-wind'].includes(key)) item=index.get('monks-focus')??index.get('ki');
    if (!item && clericPool && (sparkType(key) || ['divine-spark','turn-undead'].includes(key)) &&
      modernRules(ctx.game,clericPool)) item=clericPool;
    if (!usableFeature(item,ctx.game)) continue;
    if (martialActions.has(key) && !martialCard(actor,item,ctx.game)) continue;
    const modern=modernRules(ctx.game,item);
    if (!levelReady(actor,key,modern,item)) continue;
    if (rule.modern!=null && modern!==rule.modern) continue;
    if (key==='primeval-awareness' && index.has('primal-awareness')) continue;
    if (key==='preserve-life' && modern && levelOf(actor,'cleric')<3) continue;
    if (['wild-slot','archdruid-slot'].includes(key) && (!item.system.uses?.max || !index.has('wild-shape'))) continue;
    const incarnate=key==='innate-sorcery' && levelOf(actor,'sorcerer')>=7 && index.get('sorcery-incarnate');
    const substitute=!!(incarnate && modernRules(ctx.game,incarnate) && matchesCost(incarnate,null,'free') &&
      item.system.uses?.max>0 && item.system.uses.value===0 && item.system.uses.spent===item.system.uses.max);
    if (key==='combat-wild-shape' && (!wildShape(actor) || !formSlots(actor))) continue;
    if (key==='sear-undead') {
      const turning=index.get('turn-undead')??clericPool;
      if (!usableFeature(turning) || !modernRules(ctx.game,turning)) continue;
    }
    if (savesOnce.includes(key) || key==='relentless-rage') {
      const ready=ongoing(actor,key);
      list.push({key,title:ready?'取消'+title:title,price:cost,target,range,detail:ready?'保留剩余次数':detail,item,modern,
        cancel:!!ready,disabled:ready?'':key==='relentless-rage'?martialBlock(ctx,turn,key):
          savesOnce.some(k=>ongoing(actor,k))?'已预备其他豁免能力':''});
      continue;
    }
    const price=(modern?rule.modernCost:rule.legacyCost)??cost;
    if (enabledOnTurn(turn,'surge') && ctx.game.settings.get('dnd5e','rulesVersion')==='modern' &&
      price==='action' && channels.includes(key)) continue;
    const missing=price==='bonus'?turn.bonus:price==='action'?turn.action:false;
    const active=rule?.rounds && ongoing(actor,key);
    const disabled=key==='wild-resurgence' && nativeForm(actor)?'还原形态不会回写特性次数，请用原角色卡':
      missing ? price==='bonus'?'附赠动作已用':'动作已用' : active?'已经生效':
      key==='countercharm' && silenced(actor)?'反迷惑需要能发声':
      key==='divine-intervention'?interventionBlock(ctx.game,actor,item):
      key==='action-surge' && turn.choice?'塔莎心灵鞭限制本回合的额外动作':
      key==='action-surge' && (!turn.action || turn.action==='attack' && turn.used<turn.limit ||
        turn.record?.sequence?.length || enabledOnTurn(turn,'surge')) ?
        '先完成原动作，每回合一次' : key==='reckless-attack' && (turn.used || turn.record?.attacked || turn.record?.hasted==='attack')?
          '须在首次攻击前开启':martialActions.has(key)?martialBlock(ctx,turn,key):'';
    const destroy=key==='turn-undead' && !modern && destroyLimit(ctx,actor);
    const help=destroy?detail+'，失败且挑战等级 ≤ '+destroy+' 时摧毁，需 GM 确认':
      key==='rage' && !modern && instinctivePounce(ctx.game,actor)?detail+' · 直觉猛扑，可立即移动半速':
      modern && key==='patient-defense'?'撤离并获得闪避，消耗 1 专注点':
      modern && key==='step-of-the-wind'?'撤离、疾走且跳跃距离翻倍，消耗 1 专注点':detail;
    list.push({key,title,price,target,range,detail:substitute?'术法化身 · 天生魔力用尽，消耗 2 术法点':help,
      item,modern,disabled,destroy,substitute});
  }
  if (ongoing(actor,'rage')) list.push({key:'end-rage',title:'结束狂暴',price:'bonus',target:own,
    disabled:turn.bonus?'附赠动作已用':'',detail:'提前结束自己的狂暴'});
  const song=ongoing(actor,'countercharm'), performance=trait(song);
  if (song && performance.combat===turn.combat.id && performance.source===turn.source.id && song.parent===actor &&
    !song.transfer && !song.changes?.length && !song.statuses?.size)
    list.push({key:'end-countercharm',title:'停止反迷惑',price:'free',target:own,
      receipt:song.id,detail:'停止自己的表演，友方失去这次优势'});
  if (trait(ongoing(actor,'rage'))?.modern)
    list.push({key:'maintain-rage',title:'维持狂暴',price:'bonus',target:own,
      disabled:turn.bonus?'附赠动作已用':'',detail:'本回合未攻击时延长狂暴'});
  for (const item of actor.items.values()) {
    const bottle=healingPotion(item);
    if (!bottle) continue;
    const {price,formula}=bottle;
    list.push({key:'potion',title:item.name,price,target:ally,range:5,item,bottle,detail:'消耗一瓶 · '+formula,
      disabled:(price==='bonus'?turn.bonus:turn.action)?'对应动作已用':''});
  }
  if (turn.surprised) return list.filter(a=>a.key==='rage' && !a.modern && a.item?.system.source?.rules==='2014')
    .map(a=>({...a,detail:'野性直觉 · 首先进入狂暴即可正常行动。'+a.detail}));
  if (spellRestriction(actor,turn.combat,'gaseous')) return list.filter(a=>
    a.key!=='potion' && !a.choices && !a.arm && !a.forge && !a.storage && !a.vine && !a.psi &&
    !['spiritual-weapon-strike','countercharm','bardic-inspiration','turn-undead','holy-burst',
      'sacred-weapon','abjure-enemy','turn-the-unholy','turn-the-faithless','dread-lord-strike',
      'eat-goodberry','hand-goodberry','breathe-dragons-breath','breathe-draconic-transformation'].includes(a.key));
  return list;
}

export function checkRecipient(ctx,turn,target,action,user) {
  const {scene}=turn, source=action.long?.field?.token??turn.source, {document:doc}=target ?? {};
  check(doc && doc.parent===scene && doc.actor && !target.isPreview && !doc.isSecret && !doc.hidden && doc.disposition!==-2
    && !doc.actor.statuses?.has('dead') && ['character','npc'].includes(doc.actor.type)
    && !['pending','paused'].includes(doc.movement?.state),'请选择可见、有效的人物');
  if (target!==turn.source) check(!spellRestriction(doc.actor,turn.combat,'sealed') &&
    !spellRestriction(turn.actor,turn.combat,'sealed'),'行动者或目标与战场隔绝');
  check(target===turn.source && action.key==='dismiss-etherealness' ||
    !spellRestriction(doc.actor,turn.combat,'banished'),'目标暂离战场');
  if (action.target===enemy) check(!spellRestriction(turn.actor,turn.combat,'control',target.id),'不能伤害魅惑者');
  if (action.target===own) check(target===source,'只能对自己使用');
  if (source===target) {
    check(action.target!==enemy,'请选择敌方目标');
    return;
  }
  check(!unseen(doc.actor.statuses) && (user.isGM || target.isVisible && target.visible),'目标不可见');
  if (action.song || action.portent || action.storage==='use') return; // Selection only. The cast must pass its own targeting checks.
  if (action.key!=='aura-of-vitality')
    check(action.target===enemy ? opposing(source,target) : doc.disposition===source.document.disposition,'阵营不符');
  if (['spiritual-weapon-strike','holy-burst'].includes(action.key)) return action.checkReach(target);
  if (action.arm || action.vine || action.key==='battle-rally') return; // Their own planners validate range and cover.
  const melee=action.range<=5;
  const g=measureAttackDistance({actionType:melee?'mwak':'rsak'},source,target,scene);
  check(g && g.distance*feet(scene.grid.units)<=action.range+.0001 &&
    attackCover(g,scene.grid,collisionTest(ctx))!==Infinity,'目标超出距离或被完全遮挡');
  if (action.key==='bardic-inspiration') {
    const hears=!doc.actor.statuses?.has('deafened') && !silenced(turn.actor);
    const sees=action.modern && !unseen(turn.actor.statuses) && !doc.actor.statuses?.has('blinded') &&
      !obscured(scene,g.origin,turn.actor.statuses) && !obscured(scene,g.dest,doc.actor.statuses);
    check(hears || sees,'同伴无法感知激励');
  } else if (!melee) check(!turn.actor.statuses?.has('blinded') && !obscured(scene,g.origin,turn.actor.statuses)
    && !obscured(scene,g.dest,doc.actor.statuses),'当前看不见目标');
}
function charges(actor,key,item,value) {
  if (key==='divine-intervention') return interventionPool(actor,item);
  const uses=techniqueRule(key)?.uses;
  if (uses) return featurePool(actor,[],uses,item);
  if (key==='lay-on-hands') return featurePool(actor,[],value,item);
  if (channels.includes(key)) return channelPool(actor,key,item);
  if (['patient-defense','step-of-the-wind','wind-disengage'].includes(key)) return featurePool(actor,['ki','monks-focus']);
  if (key==='empty-body') return featurePool(actor,['ki'],4);
  if (key==='superior-defense') return featurePool(actor,['monks-focus'],3);
  if (key==='create-slot') return featurePool(actor,['font-of-magic'],[0,2,3,5,6,7][value]);
}
const refill=(actor,keys,n)=>{
  check(!nativeForm(actor),'还原形态不会回写职业次数，请在原角色卡核对恢复');
  // The current value can be zero, so do not run the spendability check.
  const entries=[...actor.items.values()].filter(i=>keys.includes(featKey(i)) && i.system.uses?.max>0);
  const item=entries.length===1?entries[0]:null, uses=item?.system.uses;
  check(usableFeature(item) && Number.isSafeInteger(uses?.spent) && uses.spent>=n &&
    Number.isSafeInteger(uses.value) && uses.value>=0 && uses.max===uses.spent+uses.value,
    '没有可恢复的完整资源额度');
  const before=uses.spent, max=uses.max;
  return async guard=>{
    guard();check(actor.items.get(item.id)===item && usableFeature(item) && item.system.uses.spent===before &&
      item.system.uses.max===max,'资源已变化');
    await item.update({'system.uses.spent':before-n});
    guard();check(actor.items.get(item.id)===item && item.system.uses.spent===before-n &&
      item.system.uses.value===max-before+n,'未确认职业资源恢复');
  };
};
function healingPotion(item) {
  if (item.type!=='consumable') return;
  const {type,quantity,activities,uses}=item.system, formula=knownPotion.get(keyOf(item));
  if (!formula || type?.value!=='potion' || !Number.isSafeInteger(quantity) || quantity<1 || activities?.size!==1) return;
  const a=activityOf(item), price=a?.activation?.type;
  if (!a || a.type!=='heal' || !['action','bonus'].includes(price) || (a.activation.value??1)!==1 || a.activation.condition ||
    isScripted(item,a) || item.flags?.dnd5e?.cachedFor || a.effects?.length || a.uses?.max || a.requiresConcentration ||
    a.healing?.types?.size!==1 || !a.healing.types.has('healing') ||
    a.healing.formula?.replace(/\s+/g,'').toLowerCase()!==formula) return;
  const targets=a.consumption?.targets ?? [], charge=targets[0];
  // A native one-use bottle may delete the whole Item on its last charge.
  // Cards tracking only stack size have neither uses nor consumption targets.
  if (targets.length) {
    if (targets.length!==1 || Number(charge.value)!==1 || typeof a.consume!=='function' ||
      charge.type==='itemUses' && (charge.target && charge.target!==item.id || !uses?.autoDestroy || uses.max!==1 || uses.value!==1) ||
      charge.type==='material' && charge.target!==item.id || !['itemUses','material'].includes(charge.type)) return;
  } else if (uses?.max || uses?.autoDestroy) return;
  const {actor,id}=item, destroy=!!uses?.autoDestroy && quantity===1;
  return {price,formula,async spend(guard) {
    guard();
    check(actor.items.get(id)===item && item.system.quantity===quantity,'药水数量已变化');
    if (charge) {
      const updates=await a.consume({consume:{resources:[0],action:false,spellSlot:false},[ID]:{handled:true}},{data:{}});
      check(updates,'原生药水消耗未完成');
    } else await item.update({'system.quantity':quantity-1});
    guard();
    const current=actor.items.get(id);
    check(destroy ? !current : current?.system.quantity===quantity-1,'未确认药水消耗');
  }};
}


export function planTechnique(ctx,turn,request,user) {
  const {actor,source}=turn;
  const action=techniqueChoices(ctx,turn).find(c=>c.key===request.key && (c.item?.id??c.receipt??'')===request.item);
  check(action && !action.disabled,action?.disabled || '职业能力已变化');
  const {key,price,item,modern}=action;
  if (savesOnce.includes(key) && !action.cancel) {
    check(matchesCost(item,savePool(actor,key,item),'free'),'豁免能力含其他消耗或动作要求');
  }
  const target=action.target===own ? source : ctx.canvas.tokens.get(request.target);
  checkRecipient(ctx,turn,target,action,user);
  if (action.camouflage) return planCamouflage(ctx,turn,action,user);
  if (action.shadow) return planShadow(ctx,turn,action,target,request,user);
  if (key==='through-beast') return planPerception(ctx,turn,action);
  if (action.ward) return planWard(ctx,turn,action,user);
  if (action.portent) return planPortent(ctx,turn,action,target,request);
  if (action.storage) return planStorage(ctx,turn,action,request,target,user,()=>checkRecipient(ctx,turn,target,action,user));
  if (action.song) return planSong(ctx,turn,action,target);
  if (action.arm) return planArmament(ctx,turn,action,request,target,user);
  if (action.psi) return planPsionic(ctx,turn,action,request,target,user);
  if (action.vine) return planVine(ctx,turn,action,target);
  if (key==='far-step-again') return planFarStep(ctx,turn,action,request);
  if (action.control || action.anchor) return planControl(ctx,turn,action,target);
  if (action.soul) return planSoul(ctx,turn,action,target);
  if (action.battle) return planBattle(ctx,turn,action,request,target,user);
  if (action.stillness) return planStillness(turn,action);
  if (action.wild) return planWildCompanion(ctx,turn,action,user);
  if (action.form && action.key.startsWith('investiture-of-')) return planElement(ctx,turn,action,target,request);
  if (action.forge) return planArtificer(ctx,turn,action,request,user,target,t=>checkRecipient(ctx,turn,t,action,user));
  if (action.long) return planLong(ctx,turn,action,request,target,user,t=>checkRecipient(ctx,turn,t,action,user));
  const recipient=target.document.actor, value=request.value, rule=techniqueRule(key);
  const patch=price==='bonus'?{bonus:true}:price==='action'?{action:'other'}:{};
  if (turn.surprised && key==='rage') patch.feralStart=true;
  const touch=key==='lay-on-hands' && prepareTouch(ctx,turn,action,recipient,request.purify);
  const cleanse=key==='cleansing-touch' && cleansingTouch(ctx,turn,action,recipient);
  const preserve=key==='preserve-life' && preserveLife(ctx,turn,action,request,target,t=>checkRecipient(ctx,turn,t,action,user));
  if (key==='lay-on-hands') check(Number.isSafeInteger(value) && value>=(touch?0:1) && value+(touch?.cost??0)<=100
    && (modern || !['undead','construct'].includes(creatureType(recipient))),'请确认合法的圣疗点数和目标');
  if (key==='rage') check(![...actor.items.values()].some(i=>i.type==='equipment' && i.system.equipped && i.system.type?.value==='heavy'),
    '穿戴重甲时不能使用此狂暴流程');
  if (key==='bardic-inspiration') check(target!==source && !ongoing(recipient,key) &&
    (modern || !recipient.statuses?.has('deafened')),'目标已有激励、无法听见或为自己');
  if (key==='divine-spark') check(target!==source,'请选择另一名人物');
  if (key==='countercharm') check(!silenced(actor),'反迷惑需要能发声');
  if (key==='turn-undead' && !modern) check(!silenced(actor),'旧版驱散亡灵需要能开口祷告');
  if (['turn-the-unholy','turn-the-faithless','abjure-enemy'].includes(key))
    check(!silenced(actor) && !spellRestriction(actor,turn.combat,'noSpeak'),'需要能开口祷告');
  if (key==='steps-of-night') check(dimLight(ctx,source) && actor.system.attributes.movement?.walk>0,
    '午夜飞步需要原生微光或黑暗，且具备步行速度');
  if (key==='harness-divine-power') check(value<=Math.ceil(actor.system.attributes.prof/2),'环阶不能高于熟练加值的一半（向上取整）');
  let restore, shape;
  if (['create-slot','harness-divine-power','wild-slot','archdruid-slot'].includes(key)) {
    check(Number.isInteger(value) && value>=1 && value<=(key==='archdruid-slot'?8:5),'请选择已消耗的法术位');
    if (key==='wild-slot' || key==='archdruid-slot') {
      check(key==='wild-slot'?value===1:value%2===0,'请选择该能力可恢复的环阶');
      shape=featurePool(actor,['wild-shape'],key==='wild-slot'?1:value/2);
      check(modernRules(ctx.game,shape.item),'请核对新版荒野形态次数来源');
    }
    const name='spell'+value, {value:before,max}=actor.system.spells?.[name]??{};
    // 5.2 MultiLevelSpellcasting preserves value > max. Long-rest recovery
    // resets value to the native max, without an override or a second pool.
    check(Number.isSafeInteger(before) && before>=0 && Number.isSafeInteger(max) && max>=0 &&
      (key==='create-slot'?Number.isSafeInteger(before+1):before<max),
      key==='create-slot'?'请选择一至五环的普通法术位':'请选择一个已消耗的法术位');
    if (key==='create-slot' && modern) check(levelOf(actor,'sorcerer')>=Math.max(2,2*value-1),'术士等级不足以创造该环法术位');
    restore={name,before,max};
  }
  const rage=key==='rage' && !modern && legacyRage(ctx,turn,item);
  const pool=rage?.pool??(action.choices?planSeries(turn,user,action,request,patch,ctx.game):
    action.substitute?featurePool(actor,['font-of-magic'],2):charges(actor,key,item,touch?value+touch.cost:value));
  if (shape) check(pool.before+pool.spent===1,'请确认该兑换能力的独立长休次数');
  const channel=key==='harness-divine-power'?channelPool(actor,key,item):null;
  if (key==='sear-undead')
    check(matchesCost(feat(actor,'turn-undead')??pool.item,pool,price),'请在角色卡核对驱散亡灵的原生触发和费用');
  if (item?.type==='feat' && !savesOnce.includes(key) && !['eyes-of-night','multiattack'].includes(key)) {
    // A simple Wild Resurgence card's long-rest charge belongs to its
    // reverse exchange. The once-per-turn direction spends a slot only.
    const resurgence=key==='wild-resurgence' && item.system.uses?.max===1 && !item.system.activities?.size;
    const declared=action.substitute || resurgence?{item,cost:1}:pool;
    check(matchesCost(item,declared,price,{channel,game:ctx.game}) ||
      key==='combat-wild-shape' && !declared && price==='bonus' && legacyMoonHeal(ctx.game,actor,item),
      '原生活动含其他消耗、条件或动作要求，请使用角色卡');
  }
  if (rule?.heal && !rule.temporary && !(touch && !value) || key==='potion') {
    const hp=recipient.system.attributes?.hp;
    check(hp?.value>=0 && hp.value<(hp.effectiveMax??hp.max) && typeof recipient.applyDamage==='function',
      '目标生命已满或无法确认生命值');
    if (key==='divine-spark') sparkFormula(actor);
  }
  let slot, recover=action.apply;
  if (initiativeRecovery(key)) recover=recoveryPlan(ctx,turn,key);
  if (action.focus) recover=planTransfer(ctx,turn,action,recipient);
  if (['wild-resurgence','combat-wild-shape','convert-slot','font-inspiration','primeval-awareness'].includes(key)) {
    slot=slotChoices(actor,1).find(s=>s.slot===request.slot);
    check(slot,'请选择可用法术位');
    if (key==='wild-resurgence') {
      const source=feat(actor,'wild-shape');
      check(source && modernRules(ctx.game,source),'请核对新版荒野形态次数来源');
      check(!enabledOnTurn(turn,key) && source.system.uses?.value===0,'仅限荒野形态用尽时，每回合一次');
      recover=refill(actor,['wild-shape'],1);patch.techniques=addTechnique(turn,key);
    } else if (key==='font-inspiration') recover=refill(actor,['bardic-inspiration'],1);
    else if (key==='convert-slot') recover=refill(actor,['font-of-magic'],slot.level);
  }
  if (key==='action-surge') Object.assign(patch,{action:null,used:0,loaded:[],techniques:addTechnique(turn,'surge')});
  Object.assign(patch,mobilityPatch(rule,modern,turn.record,(...keys)=>addTechnique(turn,...keys)));
  if (key==='maintain-rage') patch.techniques=addTechnique(turn,'maintain-rage');
  if (key==='empty-body' && !modern && pool?.cost===4) patch.techniques=addTechnique(turn,'ki-action');
  if (key==='rage' && !modern && instinctivePounce(ctx.game,actor)) patch.mobility=(turn.record?.mobility??0)+.5;
  if (key==='potion') recover=action.bottle.spend;
  if (key==='cunning-action-hide' || key==='vanish') check(typeof actor.rollSkill==='function' && actor.system.skills?.ste,'未取得原生隐匿检定');
  if (key==='healing-hands-egw') check(Number.isInteger(actor.system.details?.level) && actor.system.details.level>0 &&
    actor.system.details.level<=20,'无法取得人物等级');
  const eyes=key==='eyes-of-night'?eyesPlan(ctx,turn,action,request,target,t=>checkRecipient(ctx,turn,t,action,user)):null;
  const burst=key==='holy-burst' && holyPlan(ctx,turn,action,request,target,t=>checkRecipient(ctx,turn,t,action,user));
  const vitality=key==='aura-of-vitality'?vitalityPlan(ctx,turn,action,target,()=>checkRecipient(ctx,turn,target,action,user)):null;
  if (key==='take-heroism') patch.techniques=addTechnique(turn,key);
  const oath=planOath(ctx,turn,action,target,request,rule);
  const saves=sparkType(key) || ['turn-undead','dreadful-aspect','control-undead','sear-undead','turn-the-unholy','turn-the-faithless'].includes(key)?
    saveRecipients(ctx,turn,target,action):null;
  if (saves && user.isGM) check(saves.length,'范围内没有可用目标');
  return {action,target,patch,async run(env,guard) {
    const rolls=[], hits=[];
    let audit;
    if (rage) await rage.pay(guard);
    else if (pool) await spendPool(actor,pool,guard);
    if (shape) await spendPool(actor,shape,guard);
    if (channel) await spendPool(actor,channel,guard);
    if (slot) await spendSlot(actor,slot,guard);
    if (recover) await recover(guard);
    if (oath) return oath(env,guard);
    const heal=async (formula,type='healing')=>{
      const n=typeof formula==='number'?null:await combatRoll(ctx,formula,type);
      if (n) rolls.push(n);
      const points=Math.max(rule?.minimum??0,n?.total ?? formula);
      const row=type==='temphp'?await classTempHP(recipient,points,env.hooks,guard):
        await beaconHeal(ctx,recipient,n?[n]:[],points,env.hooks,guard);
      hits.push({token:target,row});
    };
    if (savesOnce.includes(key) || key==='relentless-rage') {
      if (action.cancel) await dropTrait(ongoing(actor,key),guard);
      else {
        const e=await grantTrait(turn,actor,key,action.title,{item,rounds:10000,data:{modern}},guard);
        if (martialActions.has(key)) rememberPreparation(ctx,turn,item,e);
      }
    } else if (key==='uncanny-metabolism') {
      const level=levelOf(actor,'monk');
      await heal('1d'+monkDie(level)+'+'+level);
    } else if (preserve) await preserve(env.hooks,guard,hits);
    else if (cleanse) hits.push({token:target,row:await cleanse(guard)});
    else if (key==='divine-spark' && lifeFeature(ctx.game,actor,'supreme-healing',17,true)) {
      await heal((1+[7,13,18].filter(n=>levelOf(actor,'cleric')>=n).length)*8+actor.system.abilities.wis.mod);
      hits[0].row.effects=['至高治疗'];
    } else if (rule?.heal) {
      const formula=rule.heal({actor,value,slot,level:k=>levelOf(actor,k),spark:()=>sparkFormula(actor)});
      if (!touch || value) await heal(formula,rule.temporary?'temphp':'healing');
      if (touch) {
        if (!hits.length) hits.push({token:target,row:{}});
        (hits[0].row.effects??=[]).push(await touch.apply(guard));
      }
    }
    else if (key==='eyes-of-night') await eyes(guard,hits);
    else if (burst) await burst(env,guard,rolls,hits);
    else if (key==='aura-of-vitality') await vitality(env.hooks,guard,rolls,hits);
    else if (key==='take-heroism') hits.push({token:target,row:await action.take(env.hooks,guard)});
    else if (key==='dismiss-warding-bond') hits.push({token:target,row:await action.dismiss(guard)});
    else if (key==='vigilant-blessing') await blessInitiative(ctx,target,action,guard);
    else if (key==='divine-intervention') audit=await intervene(ctx,turn,item,guard,rolls);
    else if (key==='cunning-action-hide' || key==='vanish') audit=await hideCheck(actor,rolls,guard,ctx,source);
    else if (key==='divine-sense' || key==='primeval-awareness') {
      const ranger=key==='primeval-awareness';
      audit=senseReport(ctx,turn,ranger);
      await grantTrait(turn,actor,key,ranger?action.title+' · '+slot.level+' 分钟':action.title,
        {item,...(ranger?{rounds:slot.level*10}:{end:true})},guard);
    }
    else if (key==='potion') await heal(action.bottle.formula);
    else if (restore) {
      const {name,before,max}=restore;
      guard();
      check(actor.system.spells[name]?.value===before && actor.system.spells[name].max===max,'待恢复环位已变化');
      await actor.update({['system.spells.'+name+'.value']:before+1});guard();
      check(actor.system.spells[name].value===before+1 && actor.system.spells[name].max===max,'未确认法术位更新');
      if (key==='create-slot') audit=['第 '+value+' 环 '+before+' → '+(before+1)+'，消耗 '+pool.cost+' 术法点'];
    } else if (key==='end-rage') await dropTrait(ongoing(actor,'rage'),guard);
    else if (key==='end-countercharm') {
      const song=ongoing(actor,'countercharm');
      check(song && song.id===action.receipt && trait(song).source===source.id,'反迷惑的来源已经变化');
      await dropTrait(song,guard);
    } else if (key==='bardic-inspiration') {
      await giveInspiration(ctx,turn,recipient,action,dieSize(levelOf(actor,'bard')),guard);
      if (recipient.type==='character' || recipient.hasPlayerOwner)
        hits.push({token:target,row:{effects:['获得诗人激励，请在自己的「职业与战术」中预备后使用']}});
    } else if (rule?.rounds) {
      const options={item,rounds:rule.rounds,data:{modern}};
      if (martialActions.has(key)) martialOptions(ctx,turn,key,options);
      if (key==='rage') {
        for (const f of concentrating(actor)) {guard();await endFocus(actor,f.id);}
        options.changes=['bludgeoning','piercing','slashing'].map(value=>({key:'system.traits.dr.value',mode:2,value,priority:20}));
      }
      if (key==='natures-veil') options.statuses=['invisible'];
      if (key==='steps-of-night') options.changes=[{key:'system.attributes.movement.fly',mode:4,
        value:String(actor.system.attributes.movement.walk),priority:40}];
      if (key==='rage' && modern) {options.rounds=99;options.end=true;}
      if (key==='natures-veil' && modern || key==='countercharm') options.end=true;
      if (key==='twilight-sanctuary') options.data.public=request.rollMode==='publicroll';
      const effect=await grantTrait(turn,actor,key,action.title,options,guard);
      if (key==='patient-defense' && modern && enhancedFocus(actor,ctx.game))
        await heal('2d'+monkDie(levelOf(actor,'monk')),'temphp');
      if (key==='twilight-sanctuary') patch.sanctuary=effect?.id ?? null;
    } else if (saves) await channelSaves(ctx,turn,action,saves,guard,hits,rolls,
      request.rollMode==='publicroll' && ctx.game.settings.get('core','rollMode')==='publicroll',env);
    if (!hits.length && !saves) hits.push({token:target,row:{effects:[action.title]}});
    return {rolls,hits,audit};
  }};
}
