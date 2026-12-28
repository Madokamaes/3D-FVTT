import { creatureType } from './combat-creature.js';
import { poseStamp } from './basic-attack.js';
import { healActor } from './combat-impact.js';
import { spellRestriction } from './combat-resources.js';
import { levelOf, matchesCost, passive } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { lesser, remedyTarget, resolveRemedy, sameRemedy } from './spell-cleansing.js';

const poison=['poisoned',['中毒']];
export function touchOptions(game,actor,modern) {
  const item=modern && levelOf(actor,'paladin')>=14 && passive(actor,'restoring-touch');
  const allowed=new Map([poison]);
  if (!modern) allowed.set('disease',['疾病']);
  if (item && modernRules(game,item) && matchesCost(item,null,'free')) {
    for (const [status,name] of Object.entries({blinded:'目盲',charmed:'魅惑',deafened:'耳聋',
      frightened:'恐慌',paralyzed:'麻痹',stunned:'震慑'})) allowed.set(status,[name]);
  }
  return allowed;
}

export function prepareTouch(ctx,turn,action,recipient,statuses=[]) {
  const allowed=touchOptions(ctx.game,turn.actor,action.modern);
  if (!Array.isArray(statuses) || statuses.length>allowed.size || new Set(statuses).size!==statuses.length ||
    statuses.some(k=>!allowed.has(k))) throw Error('请核对圣疗可解除的状态');
  if (!statuses.length) return;
  const lookup=()=>statuses.map(k=>lesser(ctx,recipient,k,allowed).remedy);
  const entries=lookup();
  if (entries.some(v=>!v) || typeof recipient.deleteEmbeddedDocuments!=='function')
    throw Error('无法单独解除所选状态，持续区域与复合来源请 GM 核对');
  const effects=entries.flatMap(v=>v.effects);
  return {cost:entries.length*5,async apply(guard) {
    guard();
    if (!lookup().every((v,i)=>sameRemedy(v,entries[i]))) throw Error('待解除的状态已改变');
    await recipient.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));
    guard();
    if (effects.some(e=>recipient.effects.get(e.id))) throw Error('未收到完整的圣疗解除回执');
    return '圣疗解除'+entries.map(v=>v.label).join('、');
  }};
}

// 2014 Cleansing Touch ends one spell, without a dispel check. Reuse
// the same narrowly verified on-target effects as Dispel Magic.
export function cleansingTouch(ctx,turn,action,recipient) {
  const spell={id:'cleansing-touch',cost:{level:9},item:action.item,activity:{}};
  const {remedy,reason}=remedyTarget(ctx,spell,recipient);
  if (!remedy || remedy.dc) throw Error(reason||'未能识别可解除的单一法术');
  return async guard=>{
    const row={entry:{actor:recipient,remedy}};
    await resolveRemedy(ctx,{turn,spell},row,guard);
    return row;
  };
}

// The GM rebuilds recipients, range and individual caps on every preview.
// Splitting a single actor over several linked tokens cannot bypass the cap.
export function preserveLife(ctx,turn,action,request,target,verify) {
  const level=levelOf(turn.actor,'cleric'), budget=level*5, chosen=request.allies;
  if (level<(action.modern?3:2) || !Array.isArray(chosen) || !chosen.length || chosen.length>budget ||
    chosen[0]?.token!==target.id) throw Error('请选择需要维持生命的同伴');
  let total=0;
  const actors=new Set();
  const list=chosen.map(({token:id,position,value})=>{
    const token=ctx.canvas.tokens.get(id);
    verify(token);
    const actor=token.document.actor;
    if (actors.has(actor) || !Number.isSafeInteger(value) || value<1 || (total+=value)>budget)
      throw Error('不能重复分配或超过维持生命的总额度');
    actors.add(actor);
    const check=()=>{
      verify(token);
      const hp=actor.system.attributes.hp;
      if (ctx.canvas.tokens.get(id)!==token || token.document.actor!==actor || poseStamp(token)!==position ||
        !Number.isSafeInteger(hp?.value) || !Number.isSafeInteger(hp.effectiveMax??hp.max) || hp.value<0 ||
        !action.modern && ['undead','construct'].includes(creatureType(actor)) ||
        hp.value+value>Math.floor((hp.effectiveMax??hp.max)/2) || spellRestriction(actor,turn.combat,'noHealing') ||
        typeof actor.applyDamage!=='function') throw Error('维持生命只能恢复至生命上限的一半，请核对目标和点数');
    };
    check();
    return {token,actor,value,check};
  });
  return async(hooks,guard,hits)=>{
    for (const {token,actor,value,check} of list) {
      guard();check();
      hits.push({token,row:await healActor(actor,value,'healing',hooks,guard)});
    }
  };
}

export function lifeFeature(game,actor,key,level,channel=false) {
  const item=levelOf(actor,'cleric')>=level && passive(actor,key);
  return !!item && (!channel || modernRules(game,item)) && matchesCost(item,null,'free');
}

export async function blessedHealer(ctx,cast,rows,hooks,guard) {
  const {turn,spell}=cast, {source,actor}=turn;
  if (!rows.some(row=>row.complete && row.healing==='healing' && row.amount>0 && row.entry.actor!==actor) ||
    spell.item.type!=='spell' || !spell.cost.level || !lifeFeature(ctx.game,actor,'blessed-healer',6) ||
    !spell.cost.slot && modernRules(ctx.game,passive(actor,'blessed-healer')) ||
    actor.statuses.has('dead') || spellRestriction(actor,turn.combat,'noHealing')) return;
  const hp=actor.system.attributes.hp;
  if (hp.value>=(hp.effectiveMax??hp.max)) return;
  guard();
  const row=await healActor(actor,spell.cost.level+2,'healing',hooks,guard);
  rows.push({entry:{token:source,actor},...row,effects:['受祝福的医者'],complete:true});
}
