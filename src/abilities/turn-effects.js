import { gameRules } from '../combat-rulings.js';
import { feet,attackCover,unseen } from '../basic-attack-rules.js';
import { collisionTest,combatSight,obscured,poseStamp } from '../basic-attack.js';
import { measureAttackDistance } from '../continuous-range.js';
import { conditionOf,conditionSource,effectsOf,removeConditions,concentrationOf } from '../spell-effects.js';
import { activeGM } from '../combat-resources.js';
import { combatRoll } from '../combat-impact.js';
import { endFocus,resolveDamage } from '../spell-damage.js';
import { confirmSpells } from '../spell-results.js';
import { spellRule } from './spells.js';
import { followup } from './followups.js';
import { expireTethers } from './ongoing-spells.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';

const choices={str:'力量',dex:'敏捷',con:'体质',int:'智力',wis:'感知',cha:'魅力',attack:'对施法者的攻击'};
export async function chooseCurse() {
  const choice=await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
    window:{title:'降咒 · 选择劣势'},rejectClose:false,
    content:'<p>选择一项属性的检定和豁免劣势，或对施法者的攻击劣势。其他诅咒请取消并使用角色卡。</p>',
    buttons:Object.entries(choices).map(([action,label])=>({action,label,callback:()=>action}))
  });
  if (!Object.hasOwn(choices,choice)) throw Error('未选择诅咒，未消耗资源');
  return choice;
}

function authorized(ctx,e,token) {
  const m=conditionOf(e),ref=conditionSource(e),actor=token.document.actor;
  return m && ref && activeGM(ctx.game) && ref.combat===ctx.game.combat && m.combat===ref.combat.id &&
    ref.target===token && ref.actor===actor && m.cast===ref.cast && actor.effects.get(e.id)===e &&
    ctx.canvas.tokens.get(token.id)===token && !e.disabled && !e.isSuppressed &&
    ref.source===ctx.canvas.tokens.get(m.source) && ref.source.document.actor===ref.item.actor &&
    ref.item.actor.items.get(ref.item.id)===ref.item && ref.item._stats?.modifiedTime===ref.revision &&
    e.origin===(ref.focus?.uuid??ref.item.uuid) && (!ref.focus || ref.item.actor.effects.get(ref.focus.id)===ref.focus &&
      !ref.focus.disabled && !ref.focus.isSuppressed && concentrationOf(ref.focus)?.cast===m.cast) && ref;
}

export { authorized as paidEffect };

export function canSeeFear(ctx,t,e) {
  const source=ctx.canvas.tokens.get(conditionOf(e).source);
  if (!source) throw Error('无法核对恐惧来源');
  const g=measureAttackDistance({actionType:'rsak'},t,source,ctx.canvas.scene);
  if (!g) throw Error('无法核对恐惧视线');
  return !t.document.actor.statuses.has('blinded') &&
    !unseen(combatSight(source.document.actor,ctx.game.combat,t,ctx.game,g.distance*feet(ctx.canvas.scene.grid.units))) &&
    !obscured(ctx.canvas.scene,g.origin,t.document.actor.statuses) &&
    !obscured(ctx.canvas.scene,g.dest,source.document.actor.statuses) &&
    attackCover(g,ctx.canvas.scene.grid,collisionTest(ctx))!==Infinity;
}

// Eyebite's panic ends on distance AND broken sight. There is no repeat
// saving throw for this mode, and a successful escape does not immunize.
export async function escapePanic(ctx,token,guard) {
  if (!token?.document?.actor?.statuses?.has('frightened')) return;
  for (const e of effectsOf(token.document.actor)) {
    const m=conditionOf(e);
    if (!m?.panic || m.combat!==ctx.game.combat?.id) continue;
    const ref=authorized(ctx,e,token);
    if (ref?.spell!=='eyebite' || ref.version!==e._stats?.modifiedTime || !ref.focus) continue;
    const scene=ctx.canvas.scene,gap=measureAttackDistance({actionType:'rsak'},token,ref.source,scene);
    if (gap && gap.distance*feet(scene.grid.units)>=60 && !canSeeFear(ctx,token,e)) {
      guard();
      await removeConditions(ref.actor,[e],guard);
    }
  }
}

export async function extraDamage(ctx,env,target,formula,type,guard,label) {
  guard();
  const actor=target.document.actor,roll=await combatRoll(ctx,formula,type);
  const row={entry:{token:target,actor},total:roll.total,damage:[{value:roll.total,type,properties:new Set(['mgc'])}],
    multiplier:1,notes:[label]};
  guard();
  if (ctx.game.settings.get(ID,'spatialSpells')!=='confirm' || await (env.approve??confirmSpells)(row.total,[row])) {
    guard();
    await resolveDamage(ctx,env.hooks,actor,row,guard);
  } else row.notes.push('GM 未扣血');
  return {row,rolls:[roll,...row.focusRolls??[]]};
}

// A repeated failure may deal damage only for the authenticated cast.
// An editable flag can never supply a damage formula, DC, slot or recipient.
export function recurringDamage(ctx,env,token,e,guard) {
  const ref=conditionSource(e),rule=spellRule(ref?.spell).recurring;
  if (!rule) return;
  const check=()=>{
    guard();
    const m=conditionOf(e);
    if (authorized(ctx,e,token)!==ref || !ref.focus || !Number.isInteger(ref.level) ||
      m.repeat!==ref.ability || m.dc!==ref.dc || e._stats?.modifiedTime!==ref.version ||
      !(e.statuses?.has(rule.status) || m[rule.status]===true))
      throw Error('持续伤害来源、难度或受术者改变，请 GM 复核');
  };
  check();
  return async()=>{
    const dice=rule.dice+(rule.upcast?ref.level-rule.upcast:0);
    const label='回合结束 · 再次豁免失败';
    const {row,rolls}=await extraDamage(ctx,env,token,dice+'d'+rule.die,ref.element??rule.type,check,label);
    return {rolls,text:row.amount==null?'未扣血':'追加伤害 '+row.amount};
  };
}


// In game mode the phantasm follows its victim. Crossing the prison on a
// verified move triggers it once. Roll only from the paid effect.
const processed=new WeakMap();
export async function triggerIllusion(ctx,env,target,e,key,guard) {
  const ref=authorized(ctx,e,target),m=conditionOf(e);
  if (!ref || !ref.focus || !(m.phantasm || m.mindCell) || e._stats?.modifiedTime!==ref.version ||
      ref.spell!==(m.phantasm?'phantasmal-force':'mental-prison') ||
      ref.actor.statuses.has('dead') || ctx.offlineCombat===true && !gameRules(ctx) || processed.get(e)===key) return;
  const name=m.phantasm?'魅影之力':'心灵监牢';
  const check=()=>{guard();if (authorized(ctx,e,target)!==ref || e._stats?.modifiedTime!==ref.version)
    throw Error('幻象的来源或受术者改变');};
  check();
  processed.set(e,key);
  const agreed=gameRules(ctx) || await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:name+' · GM 核对'},
    content:m.phantasm?'<p>受术者在幻象中或其 5 尺内，且相信它能造成伤害吗？若是，受到 1d6 心灵伤害。</p>':
      '<p>受术者这次移动是否穿过了包围自己的幻象？若是，受到 10d10 心灵伤害并解除监牢。</p>',
    yes:{label:'结算'},no:{label:'保持原状'},defaultYes:false,rejectClose:false});
  if (agreed!==true) return;
  check();
  const {row,rolls}=await extraDamage(ctx,env,target,m.phantasm?'1d6':'10d10','psychic',check,name);
  if (m.mindCell && ref.item.actor.effects.get(ref.focus.id)===ref.focus) {
    guard();
    await endFocus(ref.item.actor,ref.focus.id);
  }
  await env.post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:target.id},
    content:name+' · 心灵伤害 '+(row.amount??'未扣血'),rolls});
}

export async function illusionTurn(ctx,env,active,guard) {
  if (!active?.document.actor?.concentration?.effects?.size) return;
  for (const target of ctx.canvas.tokens.placeables) for (const e of effectsOf(target.document.actor)) {
    const m=conditionOf(e);
    if (m?.source===active.id && m.phantasm && m.combat===ctx.game.combat.id)
      await triggerIllusion(ctx,env,target,e,'turn/'+ctx.game.combat.round,guard);
  }
}

export async function retaliate(ctx,env,target,ward,guard) {
  const {row,rolls}=await extraDamage(ctx,env,target,String(ward.value),ward.type,guard,ward.title);
  await env.post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:target.id},
    content:ward.title+' · 近战反伤 '+(row.amount??'未扣血'),rolls});
}

// Only the GM that installed the marker can authorize damage. Do not
// interpret a formula, target, or amount taken from editable effect flags.
export async function finishDelayed(ctx,env,token,prev,guard) {
  for (const e of effectsOf(token.document.actor)) {
    const m=conditionOf(e);
    if (!m?.deferredDamage || m.combat!==ctx.game.combat.id || m.endAt!==token.id ||
        m.round+m.rounds!==prev.round || e.disabled || e.isSuppressed) continue;
    const ref=authorized(ctx,e,token);
    if (!ref) throw Error('延迟伤害缺少原施法记录，请 GM 核对');
    const rule=(followup(ref.spell)??spellRule(ref.spell)).delayed;
    if (!rule) throw Error('延迟伤害来源改变');
    const dice=rule.dice+(rule.upcast?ref.level-ref.item.system.level:0);
    const check=()=>{guard();if (authorized(ctx,e,token)!==ref) throw Error('延迟伤害的受术者已改变');};
    if (!token.document.actor.statuses.has('dead')) {
      const {row,rolls}=await extraDamage(ctx,env,token,dice+'d'+rule.die,ref.element??rule.type,check,'回合末追加伤害');
      await env.post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:token.id},
        content:'回合末追加伤害 · '+(row.amount??'未扣血'),rolls});
    }
    await removeConditions(ref.actor,[e],guard);
  }
}

const renewed=new WeakMap();
function controlFocus(turn) {
  return effectsOf(turn.actor).find(e=>{
    const m=concentrationOf(e);
    return m?.combat===turn.combat.id && m.source===turn.source.id && m.round<turn.combat.round &&
      !e.disabled && !e.isSuppressed && spellRule(m.maintain).maintain;
  });
}
export function controlChoice(turn) {
  const e=controlFocus(turn);
  if (e) return {key:'maintain-control',price:'action',title:spellRule(concentrationOf(e).maintain).maintain,
    target:'self',disabled:turn.action?'动作已用':'',detail:'本回合不维持则专注结束 · 不消耗环位'};
}
export function planControl(ctx,turn,target) {
  const focus=controlFocus(turn);
  if (!focus || target!==turn.source || renewed.get(focus)===turn.combat.round) throw Error('无可维持的控制');
  return {async run(env,guard) {
    guard();
    const subject=ctx.canvas.tokens.placeables.some(t=>effectsOf(t.document.actor).some(e=>
      conditionOf(e)?.control && authorized(ctx,e,t)?.focus===focus));
    if (!subject || controlFocus(turn)!==focus) throw Error('请 GM 核对原专注和控制对象');
    renewed.set(focus,turn.combat.round);
    return {hits:[],audit:['已维持至下一施法者回合，请在受术者移动前指定可触及的近战目标。']};
  }};
}

function channelTarget(ctx,turn,t) {
  if (!t || t.isPreview || t.document?.parent!==turn.scene || !t.document.actor) return;
  const list=effectsOf(t.document.actor).filter(e=>{
    const m=conditionOf(e);
    return m?.channel && m.source===turn.source.id && m.combat===turn.combat.id &&
      m.round<turn.combat.round && !e.disabled && !e.isSuppressed;
  });
  if (list.length===1) return list[0];
}

export function channelChoice(ctx,turn) {
  if (ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  if (ctx.canvas.tokens.placeables.some(t=>t.visible && t.isVisible && !t.document.hidden && !t.document.isSecret &&
      channelTarget(ctx,turn,t))) return {key:'maintain-channel',title:'维持巫术箭',price:'action',target:'enemy',
    range:30,disabled:turn.action?'动作已用':'',detail:'仅限原目标 · 无需攻击检定或再次消耗环位'};
}

function inReach(ctx,ref,rule) {
  const g=measureAttackDistance({actionType:'rsak'},ref.source,ref.target,ctx.canvas.scene);
  return g && g.distance*feet(ctx.canvas.scene.grid.units)<=rule.range+.0001 &&
    !ref.actor.statuses.has('coverTotal') && !ref.actor.statuses.has('dead') &&
    attackCover(g,ctx.canvas.scene.grid,collisionTest(ctx))!==Infinity;
}

export function planChannel(ctx,turn,target,request) {
  const e=channelTarget(ctx,turn,target),ref=e&&authorized(ctx,e,target),rule=ref&&followup(ref.spell)?.channel;
  if (!rule || ref.source!==turn.source || !inReach(ctx,ref,rule)) throw Error('闪电弧已失效或并非原目标');
  return {async run(env,guard) {
    const check=()=>{
      guard();
      if (authorized(ctx,e,target)!==ref || poseStamp(target)!==request.position ||
          poseStamp(turn.source)!==request.actor || !inReach(ctx,ref,rule)) throw Error('闪电弧已改变');
    };
    const {row,rolls}=await extraDamage(ctx,env,target,rule.dice+'d'+rule.die,ref.element??rule.type,check,rule.title);
    return {rolls,hits:[{token:target,row}]};
  }};
}

export async function checkChannels(ctx,c,guard,otherAction,endRound,except) {
  if (otherAction && !otherAction.document.actor.concentration?.effects?.size) return;
  await expireTethers(ctx,c,guard,otherAction,endRound,except);
  for (const t of ctx.canvas.tokens.placeables) for (const e of effectsOf(t.document.actor)) {
    const m=conditionOf(e);
    if ((!m?.channel && !m?.control && !m?.duel) || m.combat!==c.id || otherAction && m.source!==otherAction.id) continue;
    const ref=authorized(ctx,e,t);
    if (m.duel) {
      if (ref?.spell==='compelled-duel' && ref.focus && endRound!=null) {
        const scene=ctx.canvas.scene;
        const gap=measureAttackDistance({actionType:'rsak'},ref.source,t,scene);
        if (!gap) throw Error('无法判断强令对决的距离');
        if (gap.distance*feet(scene.grid.units)>30.0001) { guard();await endFocus(ref.item.actor,ref.focus.id); }
      }
      continue;
    }
    if (m.control) {
      const round=endRound??c.round;
      if (otherAction && ref?.focus && spellRule(ref.spell).maintain && m.round<round && renewed.get(ref.focus)!==round) {
        guard();
        await endFocus(ref.item.actor,ref.focus.id);
      }
      continue;
    }
    if (endRound!=null) continue;
    const rule=ref&&followup(ref.spell)?.channel;
    if (rule && (otherAction || !inReach(ctx,ref,rule))) {
      guard();
      await endFocus(ref.item.actor,ref.focus.id);
    }
  }
}
