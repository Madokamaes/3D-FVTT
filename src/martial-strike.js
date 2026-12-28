import { addDamageRoll } from './abilities/effects.js';
import { grantTrait, dropTrait, levelOf, ongoing, trait, traitsOf } from './class-features.js';
import { martialFeature, monkDie } from './class-martial.js';
import { maneuverHit } from './class-battle-master.js';
import { assassination } from './class-rogue.js';
import { modernRules } from './spell-activity.js';
import { combatantFor, combatStamp } from './combat-resources.js';
import { savePlan, rollSave } from './spell-saves.js';
import { saveRolls } from './class-inspiration.js';
import { concentrating, endFocus } from './spell-damage.js';
import { position, samePosition } from './combat-reach.js';
import { planPush } from './combat-motion.js';
import { prone, pushAway } from './combat-tactics.js';
import { martialGear, monkWeapon, unarmedStrike } from './combat-series.js';

const info=(result,text)=>(result.notes??=[]).push(text);
const blows=[['force','猛推'],['hamstring','断筋'],['stagger','踉跄'],['sunder','破甲']];
const tricks=[['trip','绊倒',1,'dex','prone'],['poison','投毒',1,'con','poisoned'],
  ['daze','晕眩',2,'con'],['obscure','遮目',3,'dex','blinded'],['knockout','击昏',6,'con','unconscious']];
const hasKit=actor=>[...actor.items.values()].some(i=>i.type==='tool' && i.system.quantity>=1 &&
  (i.system.type?.baseItem==='pois' || ['poisoners-kit','poisoner-s-kit'].includes(i.system.identifier)));
const pairs=(list,double)=>list.flatMap((a,i)=>[[a],...double?list.slice(i+1).map(b=>[a,b]):[]]);
const option=(kind,effects,title,item,cost=0)=>({kind,effects,item,cost,id:kind+'/'+effects.map(a=>a[0]).join('+'),
  title:title+' · '+effects.map(a=>a[1]).join('、')+(cost?' −'+cost+'d6':'')});

// Choices are generated again by the GM. Neither the DC nor the die cost,
// target size, equipment or number of effects comes from a player request.
export function martialRiders(turn,game) {
  const {actor,current,combat,record}=turn, result=[];
  if (current.id!==combat.combatant?.id) return result;
  const barbarian=(key,min)=>martialFeature(actor,key,'barbarian',min,game,true);
  const rogue=(key,min)=>martialFeature(actor,key,'rogue',min,game,true);
  const rage=trait(ongoing(actor,'reckless-attack'));
  const brutal=rage?.modern && rage.combat===combat.id && rage.source===turn.source.id &&
    !record?.brutal && barbarian('brutal-strike',9);
  if (brutal) {
    const improved=barbarian('improved-brutal-strike',13);
    const double=!!improved && levelOf(actor,'barbarian')>=17;
    for (const effects of pairs(improved?blows:blows.slice(0,2),double))
      result.push({...option('brutal',effects,'猛力打击',brutal),dice:double?'2d10':'1d10'});
  }
  const cunning=rogue('cunning-strike',5);
  if (cunning && rogue('sneak-attack',1) && turn.previous?.sneak!==combatStamp(combat,turn.scene)) {
    const devious=rogue('devious-strikes',14);
    const list=tricks.filter(([key,,n])=>n>1?!!devious:key!=='poison'||hasKit(actor));
    const dc=8+actor.system.abilities?.dex?.mod+actor.system.attributes.prof;
    const dice=Math.ceil(levelOf(actor,'rogue')/2);
    if (Number.isSafeInteger(dc)) for (const effects of pairs(list,rogue('improved-cunning-strike',11))) {
      const cost=effects.reduce((n,e)=>n+e[2],0);
      if (cost<=dice) result.push({...option('cunning',effects,'诡诈打击',cunning,cost),dc});
    }
  }
  const empowered=martialFeature(actor,'empowered-strikes','monk',6,game,true);
  if (empowered) result.push({kind:'empowered',item:empowered,id:'empowered',title:'强化打击 · 徒手改为力场'});
  return result;
}

export function martialPlan(ctx,turn,weapon,choice,plan,target) {
  const rider=martialRiders(turn,ctx.game).find(r=>r.id===choice);
  if (!rider || rider.kind==='empowered' && !unarmedStrike(weapon)) throw Error('无法确认追加能力与武器');
  if (rider.kind==='brutal' && (weapon.activity.ability!=='str' || plan && !plan.conditions.forgone))
    throw Error('猛力打击须在本人回合放弃鲁莽攻击的力量攻击优势');
  if (rider.kind==='cunning' && target) {
    if (!combatantFor(ctx,target) || rider.effects.some(([k])=>k==='trip') &&
      !['tiny','sm','med','lg'].includes(target.document.actor.system.traits?.size))
      throw Error('诡诈打击须有参战目标，绊倒限大型及以下');
  }
  return rider;
}

export function martialDamage(ctx,current,result,damage) {
  const {turn,weapon,plan,rider}=current, {actor}=turn, base=damage.rolls[0], {options}=base;
  const arts=martialFeature(actor,'martial-arts','monk',1,ctx.game);
  if (arts && weapon) {
    const modern=modernRules(ctx.game,arts), sides=monkDie(levelOf(actor,'monk'),modern);
    const one=/^1d(4|6|8|10)$/i.exec(base.parts[0]);
    if (one && Number(one[1])<sides && (unarmedStrike(weapon) || monkWeapon(plan.item,modern)) &&
      martialGear(actor,modern)) {
      base.parts[0]='1d'+sides;
      info(result,'武艺 d'+sides);
    }
  }
  if (rider?.kind==='brutal') {
    addDamageRoll(damage,rider.dice,options.type);
    info(result,rider.title+' +'+rider.dice);
  }
  if (rider?.kind==='empowered') {
    options.type='force';options.types=['force'];
    info(result,rider.title);
  } else if (unarmedStrike(weapon) && martialFeature(actor,'ki-empowered-strikes','monk',6,ctx.game,false)) {
    options.properties=[...new Set([...(options.properties??[]),'mgc'])];
    info(result,'气劲拳');
  }
  // Set only the first weapon die's critical bonus. Native extra critical
  // dice or formulas already present on the roll take precedence.
  if (result.critical && !plan.range.ranged && !unarmedStrike(weapon) && plan.item.type==='weapon' &&
    martialFeature(actor,'brutal-critical','barbarian',9,ctx.game,false) && /^\d*d\d+\b/i.test(base.parts[0]) &&
    !options.critical?.bonusDice && !options.critical?.bonusDamage && !damage.critical?.bonusDice &&
    !damage.critical?.bonusDamage && !actor.getFlag?.('dnd5e','meleeCriticalDamageDice')) {
    const n=levelOf(actor,'barbarian')>=17?3:levelOf(actor,'barbarian')>=13?2:1;
    options.critical={...options.critical,bonusDice:n};
    info(result,'凶蛮重击 +'+n+' 枚武器骰');
  }
}

const marker=(actor,combat,key)=>traitsOf(actor).filter(e=>trait(e).combat===combat.id && trait(e).key===key);
export function openingModifiers(ctx,turn,target,defender,conditions) {
  const {actor,source,combat}=turn;
  const aim=ongoing(actor,'steady-aim'), ready=trait(aim);
  const aiming=ready?.combat===combat.id && ready.source===source.id && ready.start===combat.round &&
    !ready.used && currentAttack(turn);
  if (aiming) conditions.advantage.push('稳定瞄准');
  assassination(ctx,turn,target,defender,conditions);
  const studied=marker(actor,combat,'studied-attacks').filter(e=>trait(e).source===source.id &&
    trait(e).target===target.id);
  const item=martialFeature(actor,'studied-attacks','fighter',13,ctx.game,true);
  if (item && studied.some(e=>e.origin===item.uuid)) conditions.advantage.push('研究攻击');
  const sunder=defender?marker(defender,combat,'brutal-sunder').filter(e=>trait(e).source!==source.id):[];
  const distract=defender?marker(defender,combat,'battle-distract').filter(e=>trait(e).source!==source.id):[];
  if (distract.length) conditions.advantage.push('扰乱打击');
  if (marker(actor,combat,'battle-goad').some(e=>trait(e).source!==target.id))
    conditions.disadvantage.push('挑衅攻击');
  return {bonus:sunder.length?5:0,async finish(hit,check){
    for (const effect of [...studied,...sunder,...distract]) await dropTrait(effect,check);
    if (aiming && ongoing(actor,'steady-aim')===aim) {
      check();
      await aim.update({['flags.fvtt-browser-3d.technique.used']:true});
      check();
      if (!trait(aim).used) throw Error('未确认瞄准效果消耗');
    }
    if (!hit && item && actor.items.get(item.id)===item)
      await grantTrait(turn,actor,'studied-attacks','研究攻击',{item,end:true,rounds:Number(
        combat.turn>=combat.turns.indexOf(turn.current)),data:{target:target.id}},check);
  }};
}
const currentAttack=turn=>turn.combat.combatant?.id===turn.current.id;

async function force(ctx,env,turn,target,result,check,moved) {
  const start=position(target);
  let expected;
  if (position(turn.source).elevation===start.elevation) {
    try {expected=planPush(ctx,turn.source,target,15);} catch { /* leave the token in place */ }
  }
  if (!expected) return '击退受阻或需 GM 核对落点';
  const text=await pushAway(ctx,env,turn.source,target,15,check);
  if (!samePosition(position(target),start)) {
    if (!samePosition(position(target),expected) || env.getContext().canvas.tokens.get(target.id)!==target)
      throw Error('击退落点与核准路径不符');
    moved();result.displaced=true;
  }
  check();
  return text;
}

export async function martialHit(ctx,current,result,check,env,moved) {
  const {turn,target,rider}=current, actor=target.document.actor;
  if (rider?.kind==='maneuver') return maneuverHit(ctx,current,result,check,
    ()=>force(ctx,env,turn,target,result,check,moved));
  if (!rider?.effects || !['brutal','cunning'].includes(rider.kind) || !(actor.system.attributes.hp.value>0) ||
    result.amount==null || rider.kind==='cunning' && !result.payment?.sneak) return;
  const {item}=rider;
  for (const [key,label,,ability,status] of rider.effects) {
    check();
    if (rider.kind==='brutal') {
      if (key==='force') {info(result,await force(ctx,env,turn,target,result,check,moved));continue;}
      const changes=[];
      if (key==='hamstring') {
        for (const e of marker(actor,turn.combat,'brutal-hamstring')) await dropTrait(e,check);
        const speed=actor.system.attributes.movement;
        if (!['ft','m'].includes(speed?.units)) {info(result,'请核对减速单位');continue;}
        for (const mode of ['walk','climb','swim','fly','burrow']) if (speed[mode]>0)
          changes.push({key:'system.attributes.movement.'+mode,mode:2,value:String(-Math.min(speed[mode],
            speed.units==='ft'?15:4.5)),priority:20});
      }
      await grantTrait(turn,actor,'brutal-'+key,'猛力打击 · '+label,{item,changes},check);
      if (key==='stagger') await grantTrait(turn,actor,'stagger-save','踉跄 · 下次豁免劣势',{item,rounds:10000},check);
      continue;
    }
    const dc=rider.dc, plan=savePlan(actor,{item,statuses:status?[{status}]:[],save:{ability,dc,onSave:'none'}},
      0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    const save=await rollSave(actor,plan,ctx,check);
    result.rolls.push(...saveRolls(save));
    info(result,label+' · '+save.label);
    if (save.success) continue;
    if (key==='trip') {info(result,await prone(actor,check));continue;}
    const next=['obscure','daze'].includes(key), victim=combatantFor(ctx,target);
    if (!victim) throw Error('目标先攻已变化');
    const repeat=key==='poison' || key==='knockout';
    const e=await grantTrait(turn,actor,'cunning-'+key,'诡诈打击 · '+label,{
      item,rounds:next?Number(turn.combat.turns.indexOf(victim)<=turn.combat.turn):10,
      end:next,statuses:status?[status]:[],data:{target:target.id,...(next?{endAt:target.id}:{}),
        ...(repeat?{repeatDC:dc}:{}),...(key==='knockout'?{wake:true}:{})}},check);
    if (!e) info(result,'免疫'+label);
    else if (key==='knockout') for (const f of concentrating(actor)) {check();await endFocus(actor,f.id);}
  }
}
