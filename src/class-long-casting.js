import { gameRules, understands } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { poseStamp } from './basic-attack.js';
import { activeGM, silenced, spellLimit, spellPayment } from './combat-resources.js';
import { transition } from './combat-handoff.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { dropTrait, featKey, featurePool, grantTrait, levelOf, matchesCost, nativeForm,
  passive, spendPool, trait, usableFeature } from './class-features.js';
import { consumeSpell, modernRules, scaledSpell, spellCost } from './spell-activity.js';
import { beginFocus, concentrating, endFocus } from './spell-damage.js';
import { counterSpell } from './spell-counter.js';
import { grantTimedPool, speechEligible } from './class-heroism.js';
import { checkForesight, grantForesight, installLongBuffs, longBuffCard } from './class-long-buffs.js';
import { installArrivals, prepareSummon, summonCard, summonProfile } from './class-native-summon.js';
import { automaticSummon } from './summon-placement.js';
import { buffCard } from './class-buff-cards.js';
import { applyBuff, buffChoices, checkBuff, installBuffs, useBuff } from './class-buffs.js';
import { inviteFeast, installFeast } from './class-feast.js';
import { shapeCard, shapeRecipient, chooseShapes, queueShapes } from './class-shape-spells.js';
import { healingTarget, immediateHealing, prayerMod } from './class-prepared-healing.js';
import { berryChoices, makeBerries, useBerry, installBerries } from './class-berries.js';
import { cleanActivity } from './abilities/authored-activity.js';
import { contingencyList, canArm, armTrigger, installTriggers } from './class-contingency.js';
import { zoneCard, planZone, installZones,zoneChoices,followZone } from './class-long-zones.js';
import { transitCard, planTransit, passageChoices, passThrough, installTransit } from './class-transit.js';
import { waterLevel } from './class-preparations.js';
import { awarenessCard, awareTarget, grantAwareness } from './class-awareness.js';
import { bindingPayment } from './class-bindings.js';

// An owner-editable duration flag is enough to draw the next button but
// never proves that a character spent the preceding turns casting.
const receipts=new Map();
const check=(ok,message='施法进度已变化，请 GM 核对')=>{if (!ok) throw Error(message);};
const info=e=>e.flags?.[ID]?.casting ?? (trait(e)?.key==='pact-ritual'?trait(e):null);
const enabled=game=>['auto','confirm'].includes(game.settings.get(ID,'spatialSpells')) &&
  !legacyActive(game) && !game.modules?.get('dae')?.active;
const casting=(item,card)=>({item,activation:{type:card.bonus?'bonus':'action'}});

function rite(game,actor,item) {
  const id=featKey(item), modern=id==='magical-cunning', level=levelOf(actor,'warlock');
  if (!modern && id!=='eldritch-master' || level<(modern?2:20) || !usableFeature(item,game) ||
    modernRules(game,item)!==modern || item.effects?.size || item.system.activities?.size>1) return;
  return {id,rite:true,rounds:10,modern,title:modern?'魔能机巧':'魔能大师'};
}
function pact(game,actor,item,card) {
  const pool=featurePool(actor,[],1,item), {value,max}=actor.system.spells?.pact??{};
  const a=item.system.activities?.values().next().value;
  if (a?.activation.type==='minute') {
    const [cost,...extra]=a.consumption.targets??[];
    check(a.type==='utility' && Number(a.activation.value)===1 && !a.activation.condition && !a.effects?.length &&
      !a.requiresConcentration && !a.requiresSpellSlot && !extra.length && (!cost || !cost.optional && !cost.scaling?.mode &&
        Number(cost.value)===1 && cost.type===(pool.activity?'activityUses':'itemUses') &&
        (!cost.target || cost.target===(pool.activity??item.id))),'请核对契约仪式的额外条件');
  } else check(matchesCost(item,pool,'special',{game}),'请核对契约仪式的动作和消耗');
  check(Number.isSafeInteger(value) && value>=0 && Number.isSafeInteger(max) && value<max,'没有可恢复的契约法术位');
  const master=card.modern && levelOf(actor,'warlock')>=20 && passive(actor,'eldritch-master');
  const full=!card.modern || master && modernRules(game,master) && matchesCost(master,null,'free',{game});
  return {pool,value,max,after:full?max:Math.min(max,value+Math.ceil(max/2))};
}

function profile(game,actor,item,summons=summonCard) {
  if (item.type==='feat') return rite(game,actor,item);
  if (item.type!=='spell' || item.actor!==actor || !item.system.activities?.size ||
    game.settings.get('dnd5e','disableConcentration') || item.flags?.[ID]?.combat?.require!=null) return;
  const a=(item.system.identifier==='alter-self'?item.system.activities.get('HqnKOJ5VL6mvBwc3'):null)??
    item.system.activities.get('PlUJsRpyyFV5IjI1')??item.system.activities.get('dnd5eactivity000')??
    item.system.activities.values().next().value;
  if (!a) return;
  const buff=buffCard(game,a);
  if (!a.canUse || a.visible===false || a.isRider || a.dependentOrigin ||
    !a.requiresSpellSlot || !a.consumption?.spellSlot || a.consumption.targets?.length ||
    typeof a.consume!=='function' || !buff?.cleanBreath &&
      (isScripted(item,a) && buff?.id!=='shadow-of-moil' && !buff?.prayer || item.flags?.dae?.macro?.command) ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>item.flags?.['midi-qol']?.[k])) return;
  const card=buff || awarenessCard(a) || zoneCard(game,a) || transitCard(game,a) || shapeCard(game,a,summons===summonProfile) ||
    item.system.activities.size===1 && (longBuffCard(game,a) || summons(game,a));
  if (card?.trigger) Object.assign(card,contingencyList(game,actor));
  return card && (a.activation?.condition||'')===(card.condition||'') && {...card,activity:a};
}

// Inventory may inspect the exact metadata of a historical profile without
// inventing a client, token or placement API for an offline Actor.
export function longRoute(ctx,turn,activity) {
  if (!enabled(ctx.game) || nativeForm(turn.actor) || activity?.item.type!=='spell') return;
  const card=profile(ctx.game,turn.actor,activity.item,ctx.offlineCombat?summonProfile:summonCard);
  if (card?.activity!==activity) return;
  let block;
  try {ready(ctx,turn,activity.item,{...card,stage:1,finish:card.rounds===1});} catch (error) {block=error.message;}
  if (card.shape) return {path:'technique',requiresTransform:true,detail:card.title+' · 主 GM 选择自愿同伴与原生形态，手动还原',block:block??''};
  if (card.summon && automaticSummon(ctx.game,card)) return {path:'technique',autoPlacement:true,block:block??'',
    detail:card.title+' · '+card.rounds+' 轮 · '+(card.id==='animate-dead'?'使用 10 尺内最近的一具敌对类人 NPC 遗体，':'')+
      '选择原生形态，自动寻找邻近可见空地，须有原生召唤权限与对应资料包'};
  const detail=card.title+' · '+(card.bonus?'附赠动作':card.rounds+' 轮')+' · '+(card.summon?
    '须主 GM 核准并原生放置棋子'+(card.prompt?' · '+card.prompt:''):card.corrected || (card.rounds>1?'保持专注，末轮选择目标和环位':card.focus?'专注':'无需专注'));
  return {path:'technique',detail,block:block??'',...(card.summon?{requiresPlacement:true}:{})};
}

function ready(ctx,turn,item,card,e) {
  const {actor,combat,source}=turn, {game}=ctx;
  check(card.bonus?!turn.bonus:!turn.action,card.bonus?'本回合附赠动作已用':'本回合动作已用');
  if (e) {
    const p=receipts.get(e);
    check(card.stage>=2 && card.stage<=card.rounds && !e.disabled && !e.isSuppressed &&
      (!activeGM(game) || p?.gm===game.user && p.actor===actor && p.combat===combat && p.item===item &&
        p.source===source && p.last===combat.round-1 && p.revision===item._stats?.modifiedTime &&
        p.effectRevision===e._stats?.modifiedTime && p.start===combat.round-card.stage+1),
    '每回合须连续投入一个动作，缺少进度回执时请取消后重来');
  }
  if (card.rite) return pact(game,actor,item,card);
  if (card.trigger) canArm(ctx,turn,card);
  const focus=concentrating(actor);
  if (card.rounds>1 || card.focus || card.spirit)
    check(e?focus.length===1 && focus.includes(e):!focus.length,'需要维持本次施法的专注，请先结束其他专注');
  const bound=bindingPayment(card.activity,game);
  const problem=spellLimit(game,turn,casting(item,card),card.finish && !bound);
  check(!problem,problem);
  check(!item.system.properties.has('vocal') || !silenced(actor),'无法发声');
  const cost=spellCost(card.activity,bound?.selection,game,!!bound);
  check((cost.slot || bound && cost.binding===bound.binding) && !cost.resource,'请核对法术位和额外消耗');
  card.bound=bound;
}

export function longChoices(ctx,turn) {
  const {actor,combat,source}=turn, {game}=ctx, list=[];
  if (nativeForm(actor) || !enabled(game)) return list;
  list.push(...buffChoices(ctx,turn),...berryChoices(ctx,turn),...passageChoices(ctx,turn));
  list.push(...zoneChoices(ctx,turn));
  const e=[...actor.effects.values()].find(e=>info(e)?.combat===combat.id && info(e).source===source.id);
  const m=e && info(e);
  if (e && actor.items.get(m.item)) list.push({key:'cancel-casting',title:'停止施法或仪式',target:'self',price:'free',
    item:actor.items.get(m.item),long:{cancel:true,e},detail:'放弃进度，不消耗法术位或次数'});
  for (const item of actor.items.values()) {
    if (e && m.item!==item.id) continue;
    let card;
    try {card=profile(game,actor,item);} catch {continue;}
    if (!card) continue;
    const stage=e?combat.round-m.start+1:1, finish=stage===card.rounds;
    const target=finish && !card.self && !card.summon && !card.rite?'ally':'self';
    Object.assign(card,{stage,finish,e});
    let disabled;
    try {ready(ctx,turn,item,card,e);} catch (error) {disabled=error.message;}
    const name=card.title+(card.rounds===1?'':' · '+stage+'/'+card.rounds);
    list.push({key:'cast-'+card.id,title:name,item,price:card.bonus?'bonus':'action',range:card.range,target,disabled,long:card,
      detail:finish?(card.corrected || (card.rite?'消耗一次，恢复契约法术位':card.summon?
        automaticSummon(game,card)?card.id==='animate-dead'?'选择形态，使用 10 尺内最近的一具敌对小型或中型类人 NPC 遗体':
          '选择形态，自动寻找附近的可见空地':'主 GM 选择形态，消耗环位后放置':'选择目标和法术位')):
        card.condition?card.prompt:
        (card.rite?'连续举行仪式，完成时消耗次数':'保持专注，每回合继续施法，完成时才扣环位')});
  }
  return list;
}

async function stop(actor,e,guard) {
  if (trait(e)?.key==='pact-ritual') await dropTrait(e,guard);
  else await endFocus(actor,e.id);
  guard();check(!actor.effects.has(e.id));
  receipts.delete(e);
}
async function start(ctx,turn,item,card,guard) {
  const {actor,combat,source}=turn, {rounds}=card;
  const data={combat:combat.id,source:source.id,item:item.id,start:combat.round,rounds};
  let e;
  if (card.rite) e=await grantTrait(turn,actor,'pact-ritual',card.title,{item,rounds,data:{item:item.id}},guard);
  else {
    const duration={override:true,concentration:true,units:'minute',value:String(rounds/10)};
    const clone=item.clone({'system.properties':[...item.system.properties,'concentration'],
      ['system.activities.'+card.activity.id+'.duration']:duration},{keepId:true});
    const copy=clone.system.activities.get(card.activity.id);
    check(copy.actor===actor && copy.requiresConcentration && copy.duration.concentration && clone.uuid===item.uuid);
    e=await actor.beginConcentrating(copy,{['flags.'+ID+'.casting']:data});
    check(concentrating(actor).includes(e));
  }
  guard();check(e && actor.effects.get(e.id)===e && e.origin===item.uuid && info(e)?.item===item.id);
  receipts.set(e,{actor,combat,source,item,gm:ctx.game.user,start:data.start,last:data.start,
    revision:item._stats?.modifiedTime,effectRevision:e._stats?.modifiedTime});
}

export function planLong(ctx,turn,action,request,target,user,recipient) {
  const {actor,source}=turn, {game,canvas}=ctx, {item,long:card}=action, {e,finish,rite}=card;
  if (card.passage) return passThrough(ctx,turn,action,target,request,user);
  if (card.directed && card.follow) return followZone(ctx,turn,action,target,request,user);
  if (card.prepared) check(activeGM(game) && user===game.user,'场地法术须由当前主 GM 发起并维持');
  if (card.follow) return card.berries?useBerry(ctx,turn,action,target,recipient):useBuff(ctx,turn,action,target,request);
  const patch=card.cancel?{}:card.bonus?{bonus:true}:{action:'other'}, result={hits:[],audit:[],rolls:[]};
  if (card.cancel) {
    check(receipts.get(e)?.actor===actor && receipts.get(e)?.gm===game.user || !activeGM(game),'请在原生角色卡结束未确认来源的施法');
    return {action,target,patch,async run(env,guard){await stop(actor,e,guard);return result;}};
  }
  const recovery=ready(ctx,turn,item,card,e), identities=new Set();
  const targets=!finish || card.summon || rite?[]:card.speech || card.multi?request.allies:[{token:target.id,position:request.position}];
  if (action.target!=='self') check(Array.isArray(targets) && targets.length>0 && targets.length<=(card.meal?12:card.multi?128:5) &&
    targets[0]?.token===target.id,card.multi?'请选择范围内的同伴':'请选择一至五名听众');
  const variant=card.variants && request.variant;
  if (finish && card.variants) check(Object.hasOwn(card.variants,variant),'请选择合法的法术效果');
  const entries=targets.map(row=>{
    const token=canvas.tokens.get(row.token), a=token?.document.actor;
    check(a && !identities.has(a),'目标重复或已失效');identities.add(a);
    const validate=()=>{
      check(canvas.tokens.get(token.id)===token && token.document.actor===a && poseStamp(token)===row.position);
      recipient(token);
      if (card.speech) check(!a.statuses.has('deafened') && !silenced(a) && (!gameRules(ctx) || understands(a)) &&
        speechEligible(a),'听众必须能听见并理解演说，且没有临时生命');
      else if (card.prayer) {healingTarget(turn,a,true);prayerMod(turn,card.activity);}
      else if (card.awareness) awareTarget(turn,card,token);
      else if (card.buff) checkBuff(ctx,turn,card,token,variant);
      else if (card.shape) shapeRecipient(ctx,token,user);
      else if (!card.meal && !card.berries && !card.trigger && !card.zone && !card.transit) checkForesight(ctx,actor,a,e);
    };
    validate();return {token,a,validate};
  });
  const selected=card.bound && request.slot===card.bound.selection;
  const cost=finish && !rite && spellCost(card.activity,request.slot,game,!!selected);
  if (cost) {
    check(!cost.resource && (cost.slot || selected && cost.binding===card.bound.binding),'请核对施法消耗');
    const issue=spellLimit(game,turn,casting(item,card),!!cost.slot);
    check(!issue,issue);
  }
  if (card.id==='etherealness') {
    check(entries.some(r=>r.token===source),'以太化必须包含施法者本人，八环及以上可额外携带同伴');
    entries.sort((x,y)=>Number(x.token===source)-Number(y.token===source));
  }
  if (cost && card.limit) check(entries.length<=card.limit(cost.level),'此环阶可选择至多 '+card.limit(cost.level)+' 名同伴');
  const scaled=cost && scaledSpell(card.activity,cost.level);
  const summon=card.summon && finish && prepareSummon(ctx,turn,card,scaled,request.profile,user,cost.level,variant);
  const trigger=card.trigger && finish && armTrigger(ctx,turn,card,variant,user);
  const zone=card.transit?planTransit(ctx,turn,card,request,user,entries):
    card.zone && finish && planZone(ctx,turn,card,request,user);
  const spell=cost && {item,id:card.id,activity:card.activity,cost,scaled,concentration:!!(card.spirit||card.focus),statuses:[],
    when:{rounds:card.duration??600},tempGrant:{title:card.title}};
  if (spell && (card.cleanBreath || ['feign-death','glibness','pass-without-trace','alter-self'].includes(card.id)))
    spell.scaled=cleanActivity(scaled);
  if (spell && card.id==='animate-objects') spell.scaled=cleanActivity(scaled,{
    duration:{override:true,units:'minute',value:'1',concentration:true}});
  if (card.id==='protection-from-evil-and-good' && spell.concentration) {
    const clone=item.clone({'system.properties':[...item.system.properties,'concentration'],
      ['system.activities.'+card.activity.id+'.duration']:{override:true,concentration:true,units:'minute',value:'10'}},{keepId:true});
    spell.scaled=clone.system.activities.get(card.activity.id);
    check(spell.scaled?.actor===actor && spell.scaled.requiresConcentration && clone.uuid===item.uuid);
  }
  const policy=game.settings.get(ID,'spatialSpells');
  return {action,target,patch,async run(env,reserved) {
    const guard=()=>{
      reserved();check(enabled(game) && game.settings.get(ID,'spatialSpells')===policy &&
        actor.items.get(item.id)===item && poseStamp(source)===request.actor);
    };
    guard();
    if (!finish) {
      if (!e) await start(ctx,turn,item,card,guard);
      else receipts.get(e).last=turn.combat.round;
      result.audit.push('本轮已维持，尚余 '+(card.rounds-card.stage)+' 轮');
      return result;
    }
    let shapes;
    if (card.shape) {
      try {shapes=await chooseShapes(ctx,card,entries,guard);}
      catch {guard();env.warn('未确认原生形态，已取消施法。请核对资料来源、类型、体型与挑战等级。');}
    }
    const submerged=card.id==='water-walk' && variant==='submerged';
    const surface=submerged?await waterLevel(ctx,entries):undefined;
    if (submerged && surface===undefined || card.shape && !shapes || summon && !await summon.approve() || trigger && !await trigger.approve() ||
      zone?.approve && !await zone.approve()) {
      guard();delete patch.action;
      action.title='已取消施法，未消耗动作或环位';
      return result;
    }
    guard();ready(ctx,turn,item,card,e);
    if (rite) {
      await stop(actor,e,guard);
      const {pool,value,max,after}=pact(game,actor,item,card);
      check(value===recovery.value && after===recovery.after && pool.spent===recovery.pool.spent);
      await spendPool(actor,pool,guard);
      const slots=()=>actor.system.spells.pact;
      check(slots().value===value && slots().max===max);
      await actor.update({'system.spells.pact.value':after});
      guard();check(slots().value===after);
      result.audit.push('契约法术位 '+value+' → '+after);
      return result;
    }
    if (summon) summon.verify();
    if (trigger) trigger.verify();
    if (zone) zone.verify();
    const counter=await counterSpell(ctx,turn,spell,env.reactions,guard);
    guard();ready(ctx,turn,item,card,e);
    for (const attempt of counter.attempts) {
      result.rolls.push(...[attempt.roll,attempt.bonus].filter(Boolean));
      result.audit.push('法术反制 · '+(attempt.label??(attempt.stopped?'生效':'失败')));
    }
    for (const entry of entries) entry.validate();
    if (summon) summon.verify();
    if (trigger) trigger.verify();
    if (zone) zone.verify();
    if (e) await stop(actor,e,guard);
    await consumeSpell(spell,{preserveSlot:counter.preserveSlot,game,check:guard});
    guard();Object.assign(patch,spellPayment(turn,casting(item,card),!!cost.slot && !counter.preserveSlot));
    if (cost.binding) result.audit.push(cost.label+' · 按原环施放，不消耗环位');
    if (trigger && !counter.preserveSlot) await trigger.pay(guard);
    if (counter.stopped) {result.audit.push('已被反制');return result;}
    const cast={turn,spell,request,id:env.newId(),card,variant,patch,surface};
    if (trigger) return trigger.grant(cast,guard);
    if (card.meal) return inviteFeast(ctx,cast,entries,guard);
    if (card.berries) return makeBerries(ctx,cast,guard);
    if (card.prayer) return immediateHealing(ctx,env,cast,entries,result,guard);
    if (spell.concentration) {
      check(!concentrating(actor).length);
      cast.focus=await beginFocus(turn,spell,cast.id,guard);
    }
    if (zone) return zone.run(env,cast,guard,result);
    if (card.awareness) return grantAwareness(ctx,cast,target,guard,result);
    if (card.shape) {
      guard();queueShapes(ctx,env,cast,shapes);
      result.audit.push('已确认消耗，等待原生换形结果。');
      return result;
    }
    if (summon) {
      guard();result.audit.push(await summon.place(env,guard,cast,result));
    }
    for (const {token,a,validate} of entries) {
      validate();
      const row=card.buff?await applyBuff(ctx,env,cast,token,guard,result):
        card.speech?await grantTimedPool(ctx,{turn,spell},a,5*(cost.level-2),env.hooks,guard):
        await grantForesight(ctx,turn,item,a,guard);
      result.hits.push({token,row});
    }
    return result;
  }};
}

export function installLongCasting(env) {
  installArrivals(env);installLongBuffs(env);installBuffs(env);installFeast(env);installBerries(env);installTriggers(env);installZones(env);
  installTransit(env);
  const {hooks,areas}=env;
  hooks.on('deleteActiveEffect',e=>{receipts.delete(e);});
  hooks.on('canvasTearDown',()=>receipts.clear());
  function interrupt(c,missed) {
    for (const [e,p] of receipts) if (p.combat===c && missed(p))
      areas.enqueue(async(ctx,combat,guard)=>{
        guard();
        if (p.gm===ctx.game.user && activeGM(ctx.game) && receipts.get(e)===p && missed(p) &&
          p.actor.effects.get(e.id)===e && e.origin===p.item.uuid && e._stats?.modifiedTime===p.effectRevision) {
          await stop(p.actor,e,guard);
          env.warn('施法或仪式中断，没有消耗环位或次数。');
        }
      },c);
  }
  hooks.on('combatTurnChange',(c,previous,next)=>{
    const {prev}=transition(previous,next);
    if (prev) interrupt(c,p=>prev.tokenId===p.source.id && prev.round>p.last);
  });
  hooks.on('deleteCombatant',d=>interrupt(d.parent,p=>p.source.id===d.tokenId));
  hooks.on('deleteCombat',c=>interrupt(c,()=>true));
  hooks.on('updateCombat',(c,d)=>{if ('round' in d && !c.started) interrupt(c,()=>true);});
}
