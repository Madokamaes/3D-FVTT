import { creatureType } from './combat-creature.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction, tokenResources } from './combat-resources.js';
import { combatRoll, healActor } from './combat-impact.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { dropTrait, grantTrait, turningEffects } from './class-features.js';
import { grantTeam, teamReason } from './class-heroism.js';
import { healingTarget, immediateHealing } from './class-prepared-healing.js';
import { recordAction } from './combat-action-runtime.js';
import { transition } from './combat-handoff.js';
import { savePlan, rollSave } from './spell-saves.js';
import { extraDamage } from './abilities/turn-effects.js';
import { saveAura } from './class-auras.js';
import { feastOn } from './class-feast.js';
import { endFocus } from './spell-damage.js';
import { checkNap, recordNap, finishNap, wakeNap, napChoices, installCatnap } from './class-catnap.js';
import { burstTargets, resolveBurst } from './class-area-actions.js';
import { checkPreparation, prepareForm, prepareChoices, preparedAction, dissipate } from './class-preparations.js';

const origin=new WeakMap(), timers=new Map(), blinkAway=new WeakMap();
const wards=new Map(), elementNames={acid:'强酸',cold:'冷冻',fire:'火焰',lightning:'闪电',thunder:'雷鸣'};
const sizes=['tiny','sm','med','lg','huge','grg'];
const traits=(key,value,mode=2)=>({key,value:String(value),mode,priority:mode*10});
const fail=(msg='施法对象、来源或持续时间发生变化，请核对')=>{throw Error(msg);};
function valid(ctx,r) {
  return r && activeGM(ctx.game) && r.gm===ctx.game.user && r.actor.effects.get(r.e.id)===r.e &&
    !r.e.disabled && !r.e.isSuppressed && r.e._stats?.modifiedTime===r.revision && r.e.origin===r.origin &&
    ctx.game.settings.get(ID,'spatialSpells')!=='off' && ctx.game.time.worldTime<r.expires &&
    (!r.focus || r.combat===ctx.game.combat && r.combat.started && !r.focus.disabled && !r.focus.isSuppressed &&
      r.caster.concentration.effects.has(r.focus) && r.caster.items.get(r.item.id)===r.item &&
      r.item._stats?.modifiedTime===r.itemRevision);
}
export function activeBuff(ctx,actor,id) {
  for (const e of actor?.effects?.values?.()??[]) {
    const r=origin.get(e);
    if (r?.id===id && r.actor===actor && valid(ctx,r)) return r;
  }
}
export async function invokeWard(ctx,actor,row,multiplier,check,reactions) {
  const r=activeBuff(ctx,actor,'primordial-ward');
  if (!r || !reactions || wards.has(r.focus) || incapacitated(actor.statuses)) return;
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  const ready=()=>{
    check();
    const turn=tokenResources(ctx,r.token);
    if (turn?.actor!==actor || turn.combat!==r.combat || turn.record?.pending || turn.reacted ||
      turn.reactionBlocked || turn.reactionPending || turn.current.defeated || turn.current.hidden ||
      turningEffects(turn).length || activeBuff(ctx,actor,r.id)!==r) return;
    return turn;
  };
  if (!ready()) return;
  const choices=[...new Set(row.damage.filter(d=>Object.hasOwn(elementNames,d.type) && d.value*multiplier>=1 &&
    !actor.system.traits.di.value.has(d.type)).map(d=>d.type))];
  if (!choices.length) return;
  const type=await dialog?.prompt?.({window:{title:'原初守御 · 反应'},rejectClose:false,
    content:'<p>请核对受术者的选择。消耗反应，立即失去本法术的五类抗性，免疫选中类型至自己下一回合结束。关闭保留反应。</p>'+
      '<select name="element">'+choices.map(t=>'<option value="'+t+'">'+elementNames[t]+'</option>').join('')+'</select>',
    ok:{label:'消耗反应',callback:(_,b)=>b.form.elements.element.value}});
  if (!choices.includes(type)) return;
  const turn=ready();
  if (!turn) return;
  const c=turn.combat, i=c.turns.indexOf(turn.current), round=c.round+Number(i<=c.turn);
  if (i<0) return;
  await reactions.spend(turn,async reserved=>{
    const guard=()=>{check();reserved();};
    guard();
    if (!valid(ctx,r) || wards.has(r.focus)) fail();
    const name='原初守御 · '+elementNames[type]+'免疫';
    const e=await grantTrait(turn,actor,'primordial-immunity',name,{item:r.item,focus:r.focus,rounds:round-c.round,
      end:true,changes:[traits('system.traits.di.value',type)]},guard);
    if (!valid(ctx,r) || !actor.system.traits.di.value.has(type)) fail();
    wards.set(r.focus,{...r,e,round});
    await dropTrait(r.e,guard);
    if (!actor.system.traits.di.value.has(type)) fail();
    (row.notes??=[]).push(name);
  });
}
// Foundry can already project this legacy spell's exact transfer onto its
// owner. Keep the original document intact and charge the cast normally.
function transferredJaunt(ctx,actor,item) {
  const speed=actor.system.attributes.movement;
  if (!(speed?.walk>0)) fail('无法确认步行速度');
  const active=[...actor.appliedEffects??[]].filter(e=>!e.disabled && !e.isSuppressed && e.parent===item && e.transfer);
  if (!active.length) return false;
  const [e]=active, change=e.changes?.[0];
  if (active.length!==1 || item.actor!==actor || item.effects.get('lZWkUzZnN8JTqkDT')!==e ||
      e.changes?.length!==1 || change?.key!=='system.attributes.movement.walk' || change.mode!==2 ||
      String(change.value)!=='10' || feet(speed.units || ctx.canvas.scene.grid.units)!==1)
    fail('动力短行的原卡步速加值或单位不明确，请核对');
  return true;
}

export function checkBuff(ctx,turn,card,token,variant) {
  const actor=token.document.actor,id=card.id;
  if (id==='protection-from-evil-and-good') {
    const problem=teamReason(ctx,{id},turn.source,token);
    if (problem) fail(problem);
    return;
  }
  if ([...actor.effects.values()].some(e=>!e.disabled && !e.isSuppressed &&
    (e.flags?.[ID]?.casterBuff===id || e.flags?.[ID]?.technique?.key===id ||
      !e.statuses?.has('concentrating') && e.sourceItem?.system.identifier===id))) fail('已有同名效果，请先核对或结束原效果');
  if (id==='regenerate') {
    healingTarget(turn,actor);
    return;
  }
  if (token!==turn.source && incapacitated(actor.statuses)) fail('请先核对受术者的意愿');
  checkPreparation(ctx,actor,id);
  if (id==='catnap') checkNap(actor);
  if (id==='skill-empowerment') {
    const skill=actor.system.skills?.[variant];
    if (!Object.hasOwn(card.variants,variant) || skill?.value!==1 || skill.prof?.multiplier>1)
      fail('只能选择目标已熟练且没有专精加倍的技能');
  }
  if (id==='darkvision' && !Number.isFinite(actor.system.attributes.senses?.darkvision??0)) fail('无法确认原生黑暗视觉');
  if (id==='kinetic-jaunt') transferredJaunt(ctx,actor,card.activity.item);
  if (['holy-aura','draconic-transformation','dragons-breath'].includes(id) && !Number.isSafeInteger(dc(turn.actor)))
    fail('请核对施法者的豁免难度');
  if (id==='enlargereduce') {
    const i=sizes.indexOf(actor.system.traits?.size);
    if (i<0 || !sizes[i+(variant==='enlarge'?1:-1)]) fail('无法确认目标体型变化');
  }
}
const dc=actor=>actor.system.abilities?.[actor.system.attributes.spellcasting]?.dc??
  actor.system.attributes.spell?.dc??actor.system.attributes.spelldc;

export async function applyBuff(ctx,env,cast,token,guard,result) {
  const {turn,spell,variant,card,focus,patch}=cast,{item,id}=spell, actor=token.document.actor;
  guard();
  if (id==='protection-from-evil-and-good') {
    const detail=await grantTeam(ctx,cast,{token,actor},guard,{},env.hooks);
    return {effects:[detail]};
  }
  const changes=[],statuses=[],row={effects:[card.title]}, units=feet(turn.scene.grid.units);
  if (!Number.isFinite(units) || units<=0) fail();
  prepareForm(actor,id,units,changes,statuses,row);
  if (id==='feign-death')
    for (const e of [...actor.concentration.effects]) {guard();await endFocus(actor,e.id);guard();}
  if (id==='gift-of-alacrity') changes.push(traits('system.attributes.init.bonus','+1d8'));
  if (id==='draconic-transformation') {
    changes.push(traits('system.attributes.movement.fly',60/units,4),traits('system.attributes.senses.blindsight',30/units,4));
    row.effects.push('可立即吐息一次，以后每回合可用附赠动作吐息');
  }
  if (id==='dragons-breath') row.effects.push('有嘴的受术者可用动作喷吐魔法能量');
  if (id==='catnap') {
    statuses.push('unconscious','incapacitated');
    for (const e of [...actor.concentration.effects]) {guard();await endFocus(actor,e.id);guard();}
    checkNap(actor);
  }
  if (id==='skill-empowerment') changes.push(traits('system.skills.'+variant+'.value',2,5));
  if (id==='fizbans-platinum-shield' || id==='primordial-ward') {
    for (const type of ['acid','cold','fire','lightning',id==='primordial-ward'?'thunder':'poison'])
      changes.push(traits('system.traits.dr.value',type));
    if (id==='fizbans-platinum-shield') row.effects.push('半身掩护、反射闪避 · 微光由 GM 核对');
  }
  if (id==='fortunes-favor') row.effects.push('可消耗一次，额外掷 1d20 并选用其中一颗');
  if (id==='darkvision') changes.push(traits('system.attributes.senses.darkvision',60/units,4));
  if (id==='kinetic-jaunt') {
    if (transferredJaunt(ctx,actor,item)) row.effects.push('沿用原卡已有的步速 +10 尺，请 GM 核对常驻转移');
    else changes.push(traits('system.attributes.movement.walk',10/units));
    statuses.push('disengaging');
  }
  if (id==='fire-shield' || id==='shadow-of-moil')
    changes.push(traits('system.traits.dr.value',id==='shadow-of-moil'?'radiant':variant==='warm'?'cold':'fire'));
  if (id==='expeditious-retreat') patch.mobility=(turn.record?.mobility??0)+1;
  if (id==='enlargereduce') {
    const i=sizes.indexOf(actor.system.traits.size)+(variant==='enlarge'?1:-1);
    changes.push(traits('system.traits.size',sizes[i],5));
  }
  if (variant) row.effects.push(card.variants[variant]);
  const start=ctx.game.time.worldTime, seconds=card.duration*6, name=row.effects.join(' · ');
  let e;
  if (focus) e=await grantTrait(turn,actor,id,name,{item,focus,changes,statuses,rounds:card.duration,
    data:{target:token.id,cast:cast.id,item:item.id,...(id==='dragons-breath'?{variant,level:spell.cost.level}:{})}},guard);
  else [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name,img:item.img,origin:item.uuid,changes,statuses,
    transfer:false,disabled:false,duration:{startTime:start,seconds},flags:{[ID]:{casterBuff:id}}}]);
  guard();
  if (!e || e.origin!==(focus??item).uuid) fail();
  const r={actor,e,id,variant,token,item,focus,cast:cast.id,level:spell.cost?.level,caster:turn.actor,gm:ctx.game.user,combat:turn.combat,source:turn.source,
    revision:e._stats?.modifiedTime,itemRevision:item._stats?.modifiedTime,origin:e.origin,start:turn.combat.round,
    rounds:card.duration,expires:start+seconds,dc:dc(turn.actor),count:id==='mirror-image'?3:undefined};
  if (!valid(ctx,r)) fail();
  if (id==='water-walk') r.surface=cast.surface;
  origin.set(e,r);
  if (!focus) timers.set(e,r);
  if (id==='catnap') {recordNap(r);row.effects.push('昏迷十分钟，伤害或动作摇醒将中断短休');}
  if (id==='etherealness') row.effects.push('暂离战场，位面相连、视听、移动、回归点和占位伤害请 GM 核对');
  if (id==='regenerate') {
    const reply={hits:[],rolls:result.rolls};
    await immediateHealing(ctx,env,cast,[{a:actor,token,validate:()=>{if (!valid(ctx,r)) fail();}}],reply,guard);
    const [{row:healed},...more]=reply.hits;
    result.hits.push(...more);
    return {...healed,effects:[...row.effects,...healed.effects??[]]};
  }
  return row;
}

export function buffChoices(ctx,turn) {
  const list=napChoices(ctx,turn);
  prepareChoices(ctx,turn,timers,list);
  if (activeGM(ctx.game) && turn.actor.concentration?.effects?.size) {
    for (const token of ctx.canvas.tokens.placeables) {
      const r=activeBuff(ctx,token.document.actor,'fizbans-platinum-shield');
      if (!r || r.token!==token || r.caster!==turn.actor || r.source!==turn.source || r.start>=turn.combat.round) continue;
      list.push({key:'move-platinum-shield',target:'ally',price:'bonus',title:'转移白金护盾',range:60,
        item:r.item,disabled:turn.bonus?'本回合附赠动作已用':'',long:{follow:true,field:r},
        detail:'从现有力场位置量距，转给 60 尺内的另一名同伴或自己，保留专注及剩余时长'});
    }
  }
  for (const e of turn.actor.effects.values()) {
    const id=e.flags?.[ID]?.casterBuff??e.flags?.[ID]?.technique?.key;
    if (id==='draconic-transformation' || id==='dragons-breath') {
      const r=origin.get(e), m=e.flags[ID].technique, dragon=id==='draconic-transformation';
      if (e.disabled || e.isSuppressed || m.combat!==turn.combat.id || m.target!==turn.source.id ||
        activeGM(ctx.game) && (!valid(ctx,r) || r.token!==turn.source || r.breathed===turn.combat.round)) continue;
      const initial=dragon && m.start===turn.combat.round;
      const price=dragon?initial?'free':'bonus':'action', range=dragon?60:15;
      list.push({key:'breathe-'+id,price,receipt:e.id,title:dragon?'龙形变化 · 吐息':'龙息术 · 吐息',range,target:'enemy',
        disabled:initial?'':dragon?turn.bonus?'附赠动作已用':'':turn.action?'动作已用':'',
        detail:range+' 尺锥形 · 指向敌人，包含锥内同伴 · 敏捷成功半伤',long:{follow:true,breath:true,e,id}});
      continue;
    }
    const dash=id==='expeditious-retreat';
    if (!dash && !['mirror-image','blink','fire-shield','etherealness'].includes(id) || e.disabled || e.isSuppressed) continue;
    const item=dash?turn.actor.items.get(e.flags[ID].technique.item):
      [...turn.actor.items.values()].find(i=>i.uuid===e.origin);
    const card=item??(dash && [...turn.actor.items.values()].find(i=>i.system.identifier===id));
    if (!card || card.type!=='spell' || activeGM(ctx.game) && !valid(ctx,origin.get(e))) continue;
    list.push({key:dash?'spell-dash':'dismiss-'+id,item:card,target:'self',price:dash?'bonus':'action',
      title:dash?'脚底抹油 · 疾走':'解除'+e.name,disabled:(dash?turn.bonus:turn.action)?'对应动作已用':'',
      long:{follow:true,e,dash,id},detail:dash?'增加一份当前速度的移动力':'结束自己的法术效果'});
  }
  return list;
}
export function useBuff(ctx,turn,action,target,request) {
  if (action.long.preparation) return preparedAction(ctx,turn,action,target);
  if (action.long.wake) return wakeNap(ctx,turn,action,target);
  const {e,dash,id,field}=action.long;
  if (action.long.breath) {
    const r=origin.get(e), dragon=id==='draconic-transformation';
    const patch=action.price==='free'?{}:dragon?{bonus:true}:{action:'other'};
    return {action,target,patch,async run(env,guard){
      guard();
      if (!valid(ctx,r) || r.id!==id || turn.actor!==r.actor || r.token!==turn.source ||
        r.breathed===turn.combat.round || !Number.isSafeInteger(r.dc)) fail();
      const area={...action,kind:'cone',breathRange:dragon?60:15,ability:'dex',dc:r.dc,
        formula:dragon?'6d8':(r.level+1)+'d6',type:dragon?'force':r.variant};
      const entries=burstTargets(ctx,turn,target,area),hits=[],rolls=[];
      r.breathed=turn.combat.round;
      await resolveBurst(ctx,turn,area,entries,env,guard,request,rolls,hits);
      return {rolls,hits};
    }};
  }
  if (field) {
    const actor=target.document.actor, duration=field.start+field.rounds-turn.combat.round;
    const card={id:field.id,title:'费资本的白金护盾',duration};
    const ready=()=>{
      if (!valid(ctx,field) || field.actor===actor || duration<1 || turn.bonus ||
        field.token.document.actor!==field.actor || ctx.canvas.tokens.get(field.token.id)!==field.token) fail();
      checkBuff(ctx,turn,card,target);
    };
    ready();
    return {action,target,patch:{bonus:true},async run(env,guard) {
      guard();ready();
      const spell={item:field.item,id:field.id};
      const row=await applyBuff(ctx,env,{turn,spell,card,focus:field.focus,id:env.newId()},target,guard);
      guard();if (!valid(ctx,field) || !activeBuff(ctx,actor,card.id)) fail();
      await dropTrait(field.e,guard);
      return {hits:[{token:target,row}],audit:['保留专注和原剩余时长']};
    }};
  }
  const patch=dash?{bonus:true,mobility:(turn.record?.mobility??0)+1}:{action:'other'};
  return {action,target,patch,async run(env,guard){
    guard();const r=origin.get(e);
    if (!valid(ctx,r) || r.id!==id || r.actor!==turn.actor || action.item!==r.item) fail();
    if (id==='etherealness') {
      for (const member of timers.values()) if (member.id===id && member.cast===r.cast && member.caster===r.caster &&
        member.actor!==turn.actor && valid(ctx,member)) await dropTrait(member.e,guard);
      env.warn('以太化结束，请核对回归位置、受阻位移和力场伤害。');
    }
    if (!dash) await dropTrait(e,guard);
    return {hits:[],audit:[action.title]};
  }};
}

export function buffTests(ctx,actor,kind,ability,adv,dis) {
  if ((kind==='save' || kind==='concentration') && ['str','dex','con'].includes(ability) &&
    activeBuff(ctx,actor,'gaseous-form')) adv.push('气化形体');
  if (kind==='save' && ability==='wis' && feastOn(ctx,actor)) adv.push('英雄宴');
  if (['save','concentration','death'].includes(kind) && activeBuff(ctx,actor,'holy-aura')) adv.push('圣洁灵光');
  if (ability==='str') {
    const size=activeBuff(ctx,actor,'enlargereduce');
    if (size) (size.variant==='enlarge'?adv:dis).push(size.variant==='enlarge'?'变巨术':'缩小术');
  }
}

export function buffAttack(ctx,actor,defender,conditions,range,special,fog) {
  if (activeBuff(ctx,defender,'holy-aura')) conditions.disadvantage.push('圣洁灵光');
  const attacker=activeBuff(ctx,actor,'shadow-of-moil'), target=activeBuff(ctx,defender,'shadow-of-moil');
  const blindSight=a=>{
    const s=a?.system?.attributes?.senses;
    return s?.blindsight>0 && s.blindsight*feet(s.units||'ft')>=range.distance;
  };
  if (attacker && !blindSight(defender)) conditions.advantage.push('莫伊之影');
  if (target && !blindSight(actor)) conditions.disadvantage.push('对方莫伊之影');
  if (target || special || fog || actor.statuses.has('blinded') || defender?.statuses.has('invisible')) return;
  const r=activeBuff(ctx,defender,'mirror-image'), dex=defender?.system.abilities?.dex?.mod;
  if (!r || !Number.isInteger(dex)) return;
  // The image gets its own AC even when the attack would miss the caster.
  // Destroy it only after the guarded attack rolls are complete.
  return async(attack,check)=>{
    check();
    const count=r.count, roll=await combatRoll(ctx,'1d20');
    check();if (!valid(ctx,r) || count!==r.count || !(count>=1 && count<=3)) fail();
    const threshold=[0,11,8,6][count], redirected=roll.total>=threshold;
    const hit=redirected && !attack.isFumble && attack.d20.total!==1 &&
      (attack.isCritical || attack.d20.total===20 || attack.total>=10+dex);
    const note='镜影术 '+roll.total+' / '+threshold+(redirected?(hit?' · 分身破灭，余 '+(count-1):' · 未击中分身'):' · 攻击本体');
    return {roll,note,redirected,finish:hit?async guard=>{
      guard();if (!valid(ctx,r) || r.count!==count) fail();
      if (--r.count===0) await dropTrait(r.e,guard);
    }:null};
  };
}

// Take the snapshot on hit, before damage can end the defender's focus.
export function buffOnHit(ctx,turn,target,range) {
  const defender=target.document.actor, actor=turn.actor;
  if (actor===defender) return;
  const fire=!range.ranged && range.distance<=5.0001 && activeBuff(ctx,defender,'fire-shield');
  const moil=range.distance<=10.0001 && activeBuff(ctx,defender,'shadow-of-moil');
  const aura=!range.ranged && ['undead','fiend'].includes(creatureType(actor)) &&
    activeBuff(ctx,defender,'holy-aura');
  if (!fire && !moil && !aura) return;
  return async(env,guard)=>{
    const from=tokenResources(ctx,target);
    if (!from) {env.warn('受击方不在先攻序列，请 GM 核对反击与豁免。');return;}
    for (const r of [fire,moil]) if (r && !actor.statuses.has('dead')) {
      const type=r===fire?r.variant==='warm'?'fire':'cold':'necrotic';
      const hit=await extraDamage(ctx,env,turn.source,'2d8',type,guard,r.e.name);
      await recordAction(ctx,env,from,{rollMode:'gmroll'},{title:r.e.name,item:r.item},
        {rolls:hit.rolls,hits:[{token:turn.source,row:hit.row}]},env.newId());
      guard();
    }
    if (!aura || !valid(ctx,aura) || actor.statuses.has('dead')) return;
    const spell={item:aura.item,id:aura.id,save:{ability:'con',dc:aura.dc,onSave:'none'},statuses:[{status:'blinded'}]};
    const plan=savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,saveAura(ctx,actor),ctx.game);
    const save=await rollSave(actor,plan,ctx,guard);
    guard();
    const row={save};
    if (!save.success && valid(ctx,aura)) {
      const caster=tokenResources(ctx,aura.source);
      if (caster?.actor!==aura.caster) fail();
      const e=await grantTrait(caster,actor,'holy-aura-blind','圣洁灵光 · 目盲',{item:aura.item,focus:aura.focus,
        rounds:Math.max(1,aura.start+aura.rounds-turn.combat.round),statuses:['blinded']},guard);
      row.effects=[e?'目盲':'免疫目盲'];
    }
    await recordAction(ctx,env,from,{rollMode:'gmroll'},{title:'圣洁灵光',item:aura.item},
      {rolls:[save.roll,save.bonus].filter(Boolean),hits:[{token:turn.source,row}]},env.newId());
    guard();
  };
}

async function onTurn(ctx,c,guard,env,prev,next) {
  const prior=ctx.canvas.tokens.get(prev?.tokenId), actor=prior?.document.actor;
  for (const [focus,r] of wards) if (r.combat===c && r.token===prior && r.round===prev.round && r.gm===ctx.game.user) {
    guard();
    if (actor===r.actor && actor.concentration.effects.has(focus) && focus.origin===r.item.uuid)
      await endFocus(actor,focus.id);
    guard();wards.delete(focus);
  }
  const blink=activeBuff(ctx,actor,'blink');
  if (blink && blink.combat===c && blink.token===prior && blink.last!==prev.round && !actor.statuses.has('dead')) {
    const turn=tokenResources(ctx,prior);
    if (!turn) return;
    guard();blink.last=prev.round;
    const roll=await combatRoll(ctx,'1d20'), id=env.newId();
    guard();if (!valid(ctx,blink)) return;
    if (roll.total>=11) {
      const info={combat:c.id,cast:id,source:prior.id,round:prev.round,rounds:1,banished:true,noReactions:true};
      const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'闪现术 · 暂离位面',origin:blink.item.uuid,
        disabled:false,transfer:false,statuses:[],changes:[],flags:{[ID]:{spellCondition:info}}}]);
      guard();if (!e || actor.effects.get(e.id)!==e || !spellRestriction(actor,c,'banished')) fail();
      blinkAway.set(blink.e,e);
    }
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'闪现术',item:blink.item},
      {rolls:[roll],hits:[],audit:[roll.total>=11?'暂离战场，回归点由 GM 核对':'留在当前位面']},id);
    guard();
  }
  const token=ctx.canvas.tokens.get(next.tokenId), target=token?.document.actor;
  const back=activeBuff(ctx,target,'blink'), away=back && blinkAway.get(back.e);
  if (away) {
    if (target.effects.has(away.id)) await dropTrait(away,guard);
    blinkAway.delete(back.e);
    env.warn('闪现术回归，请核对原位或 10 尺内可见空位。未自动移动棋子。');
  }
  const regen=activeBuff(ctx,target,'regenerate');
  if (!regen || regen.last===next.round && regen.lastCombat===c || target.statuses.has('dead') ||
    spellRestriction(target,c,'noHealing')) return;
  const hp=target.system.attributes.hp, turn=tokenResources(ctx,token);
  if (!turn || !(hp.value>=0) || hp.value>=(hp.effectiveMax??hp.max)) return;
  guard();regen.last=next.round;regen.lastCombat=c;
  const row=await healActor(target,1,'healing',env.hooks,guard);
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'再生术',item:regen.item},
    {rolls:[],hits:[{token,row}]},env.newId());
}

export function installBuffs(env) {
  installCatnap(env);
  const expire=(ctx,r,guard)=>r.id==='catnap'?finishNap(ctx,env,r,guard):dropTrait(r.e,guard);
  const {hooks,areas,getContext}=env;
  hooks.on('updateActor',actor=>{
    const ctx=getContext();
    if (actor.system?.attributes?.hp?.value<=0 && activeBuff(ctx,actor,'gaseous-form'))
      areas.enqueue((live,c,guard)=>dissipate(live,actor,guard),ctx.game.combat);
  });
  hooks.on('deleteActiveEffect',e=>{
    wards.delete(e);
    timers.delete(e);
    const away=blinkAway.get(e), r=origin.get(e);
    if (away && r && r.gm===getContext().game.user) areas.enqueue(async(ctx,c,guard)=>{
      if (activeGM(ctx.game) && r.gm===ctx.game.user && away.parent===r.actor) await dropTrait(away,guard);
    },r.combat);
  });
  hooks.on('combatTurnChange',(c,previous,after)=>{
    const {prev,next}=transition(previous,after);
    if (!c.started || !next?.tokenId || !timers.size && !wards.size || !activeGM(getContext().game) ||
      prev && (prev.round>next.round || prev.round===next.round && prev.turn>=next.turn)) return;
    areas.enqueue(async(ctx,c,guard)=>{
      guard();
      if (ctx.game.combat!==c || c.round!==next.round || c.combatant?.tokenId!==next.tokenId) return;
      for (const [e,r] of timers) if (r.combat===c && r.gm===ctx.game.user && r.source.id===next.tokenId &&
        next.round>=r.start+r.rounds && e.origin===r.origin && e._stats?.modifiedTime===r.revision) await expire(ctx,r,guard);
      await onTurn(ctx,c,guard,env,prev,next);
    },c);
  });
  hooks.on('canvasTearDown',()=>{timers.clear();wards.clear();});
  hooks.on('updateWorldTime',()=>{
    if (!timers.size) return;
    const ctx=getContext();
    for (const [e,r] of timers) if (activeGM(ctx.game) && r.gm===ctx.game.user && ctx.game.time.worldTime>=r.expires)
      areas.enqueue(async(live,c,guard)=>{
        if (timers.get(e)===r && live.game.time.worldTime>=r.expires && r.gm===live.game.user &&
          e._stats?.modifiedTime===r.revision && e.origin===r.origin) await expire(live,r,guard);
      },r.combat);
  });
}
