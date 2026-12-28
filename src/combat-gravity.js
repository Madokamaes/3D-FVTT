import { ATTACK_MODULE as ID, collisionTest, obscured, poseStamp } from './basic-attack.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { activeGM, combatStamp, silenced, spellLimit, tokenResources } from './combat-resources.js';
import { position, publicMap } from './combat-reach.js';
import { measureAttackDistance } from './continuous-range.js';
import { flightFloor } from './flight-control.js';
import { pillarUnder } from './abilities/pillar-support.js';
import { snareHolds } from './abilities/snare-support.js';
import { hasNativeLevitateEffect } from './aerial-navigation-runtime.js';
import { FORCE, guardCombatMotion, moveBody } from './combat-motion.js';
import { combatRoll } from './combat-impact.js';
import { recordAction } from './combat-action-runtime.js';
import { prone } from './combat-tactics.js';
import { feat, isScripted, keyOf, levelOf, matchesCost, ongoing, trait } from './class-features.js';
import { consumeSpell, reactionCost, reactionPayment } from './spell-activity.js';
import { reactionShape } from './spell-reaction-shape.js';
import { resolveDamage } from './spell-damage.js';
import { catLanding } from './class-enhance-ability.js';
import { conditionOf,concentrationOf } from './spell-effects.js';

const fail=()=>{throw Error('坠落过程中人物、战斗或位置已经变化');};
const fallingStatus=actor=>incapacitated(actor.statuses) || ['prone','grappled','restrained'].some(s=>actor.statuses?.has(s));
const flightChange=e=>trait(e)?.key==='fly' || e?.statuses?.has('levitating') ||
  e?.changes?.some(c=>/^system\.attributes\.movement\.(fly|hover)$/.test(c.key));

// A target effect can point to the spell itself or to its concentration
// document. A concentration tracker on the *caster* is never a passenger.
function levitation(ctx,e) {
  if (!e?.origin || e.statuses?.has('concentrating') || e.statuses?.has(ctx.CONFIG?.specialStatusEffects?.CONCENTRATING))
    return false;
  const lookup=ctx.fromUuidSync??globalThis.fromUuidSync;
  const resolve=id=>{
    if (typeof id!=='string' || !id) return;
    try {
      return lookup?.(id,{strict:false}) ??
        [...(e.parent?.items?.values?.()??[])].find(item=>item.uuid===id);
    } catch {return;}
  };
  let source=resolve(e.origin);
  if (source?.statuses?.has('concentrating')) source=resolve(source.origin);
  return source?.type==='spell' && keyOf(source)==='levitate' && source.system.level===2 &&
    source.actor?.items?.get(source.id)===source && !isScripted(source);
}

function canStay(ctx,t,forced) {
  if (pillarUnder(ctx,t) || snareHolds(ctx,t)) return true;
  const d=t.document, a=d.actor, m=a.system.attributes.movement;
  const c=ctx.game.combat;
  if (c?.started && [...a.effects.values()].some(e=>{
    const info=conditionOf(e);
    if (info?.combat!==c.id || !(info.airborne || info.suspended) || e.disabled || e.isSuppressed) return false;
    const ref=c.flags?.[ID]?.areas?.[info.cast];
    const focus=ctx.canvas.tokens.get(info.source)?.document.actor?.effects.get(info.focus);
    return ref?.scene===d.parent.id && (info.suspended?ref.reverse:ref.capture) && ref.focus===info.focus &&
      ref.source===info.source && concentrationOf(focus)?.cast===info.cast && !focus.disabled && !focus.isSuppressed &&
      e.origin===focus.uuid;
  })) return true;
  if (hasNativeLevitateEffect(ctx,a)) return true;
  // Fly sustains a prone recipient in both editions: magical support in
  // 2014, an explicit Hover grant in 2024. The prepared speed may be zero.
  const flight=ongoing(a,'fly'), magic=ongoing(a,'steps-of-night');
  if (flight || magic && !trait(magic).modern || m?.hover && (m.fly>0 || magic ||
    d.movementAction==='fly' || d.movement?.passed?.waypoints?.at(-1)?.action==='fly')) return true;
  if (!m?.fly || fallingStatus(a)) return false;
  return !forced || !!magic || d.movementAction==='fly' || d.movement?.passed?.waypoints?.at(-1)?.action==='fly';
}
function feather(ctx,turn,falling) {
  const {actor,source,scene}=turn;
  for (const item of actor.items.values()) {
    if (item.type!=='spell' || keyOf(item)!=='feather-fall' || item.system.level!==1 ||
      item.system.properties?.has('vocal') && silenced(actor)) continue;
    for (const activity of item.system.activities.values()) {
      const shape=reactionShape(ctx.game,activity,'feather-fall');
      if (!shape) continue;
      const {modern,self,count}=shape;
      let cost;
      try {cost=reactionCost(activity,ctx.game);} catch {continue;}
      if (!cost.slot && !cost.selection || spellLimit(ctx.game,turn,activity,!!cost.slot)) continue;
      const allies=falling.filter(({token:t,ft,gentle})=>{
        if (gentle || ft<10) return false;
        if (t===source) return true;
        if (self || t.document.hidden || t.document.isSecret || t.document.disposition!==source.document.disposition ||
          ![-1,1].includes(source.document.disposition) || unseen(t.document.actor.statuses)) return false;
        const g=measureAttackDistance({actionType:'rsak'},source,t,scene);
        return g && g.distance*feet(scene.grid.units)<=60 && (!modern || !actor.statuses.has('blinded') &&
          !obscured(scene,g.origin,actor.statuses) && !obscured(scene,g.dest,t.document.actor.statuses)) &&
          attackCover(g,scene.grid,collisionTest(ctx))!==Infinity;
      }).sort((a,b)=>b.ft-a.ft).slice(0,count);
      if (!allies.length) continue;
      return {turn,kind:'feather',allies,item,activity,cost,details:{item:item.id,level:cost.level,pact:cost.slot==='pact',waiver:cost.selection}};
    }
  }
}
const ready=turn=>turn && !turn.current.defeated && !turn.reacted && !turn.reactionBlocked && !turn.reactionPending && !turn.record?.pending &&
  !incapacitated(turn.actor.statuses) && turn.actor.system.attributes.hp.value>0;

function slowFall(actor,game) {
  const item=feat(actor,'slow-fall');
  if (item && levelOf(actor,'monk')>=4 && !item.flags?.dae?.macro?.command &&
      !isScripted(item) && matchesCost(item,null,'reaction',{game})) return item;
}
async function responses(ctx,env,c,falls,guard) {
  const offers=[];
  for (const p of c.turns) {
    const t=ctx.canvas.tokens.get(p.tokenId);
    const turn=t && tokenResources(ctx,t);
    if (!ready(turn)) continue;
    const own=falls.find(e=>e.token===t && !e.gentle);
    const slow=own && own.ft>=10 && slowFall(turn.actor,ctx.game);
    const level=levelOf(turn.actor,'monk');
    const slowOffer=slow && {turn,kind:'slowFall',item:slow,details:{item:slow.id},own};
    const f=feather(ctx,turn,falls);
    // If the free reaction will absorb even the maximum damage on this
    // one monk, let it precede spending a spell slot on the same fall.
    const free=slowOffer && f?.allies.length===1 && f.allies[0]===own && level*5>=Math.min(20,Math.floor(own.ft/10))*6;
    if (free) offers.push(slowOffer);
    if (f) offers.push(f);
    if (slowOffer && !free) offers.push(slowOffer);
  }
  if (!offers.length) return;
  const replies=await env.reactions.askAll(offers);
  for (const [i,offer] of offers.entries()) {
    if (!replies[i]) continue;
    guard();
    const live=tokenResources(ctx,offer.turn.source);
    if (!ready(live) || live.previous?.id!==offer.turn.previous?.id || live.actor!==offer.turn.actor) continue;
    if (offer.own) {
      if (offer.own.safe || slowFall(live.actor,ctx.game)!==offer.item) continue;
      await env.reactions.spend(live,async check=>{
        guard();check();offer.own.reduction=levelOf(live.actor,'monk')*5;
      });
      continue;
    }
    const usable=offer.allies.filter(e=>!e.safe && !e.reduction);
    const fresh=feather(ctx,live,usable);
    if (!fresh || fresh.activity!==offer.activity || fresh.cost.value!==offer.cost.value ||
      fresh.cost.selection!==offer.cost.selection || fresh.cost.version!==offer.cost.version || fresh.cost.feature!==offer.cost.feature ||
      fresh.cost.slot!==offer.cost.slot || fresh.cost.level!==offer.cost.level || fresh.cost.uses!==offer.cost.uses ||
      fresh.cost.units!==offer.cost.units || fresh.cost.resource!==offer.cost.resource) continue;
    await env.reactions.spend(live,async check=>{
      guard();check();await consumeSpell(fresh,{game:ctx.game,check:()=>{guard();check();}});check();guard();
      for (const e of fresh.allies) e.safe=true;
    },reactionPayment(offer.activity,offer.cost));
  }
}

// Gravity is edge-triggered. Never "correct" every elevated token on load:
// manually placed minis, unmarked roofs and effects from other modules may
// legitimately have no inferred ground. Only this combat's supported movers
// participate in an automatic fall.
export function installGravity(env) {
  const {hooks,getContext,areas,warn}=env, pending=new Map(), descending=new Map(), active=new Set();
  const speeds=new WeakMap(), buoyant=new WeakSet();
  const review=(ctx,c,text)=>areas.flagReview?areas.flagReview(c,ctx.canvas.scene,text):warn(text);
  let scheduled;
  guardCombatMotion(env);
  // Keep only a short receipt between rounds. A canvas switch destroys
  // placeables, not the in-progress fall. Never retain the old Scene or
  // its Actors, publish a position, or replay an unconfirmed segment.
  const descentKey=(c,id)=>c.id+'/'+id;
  const enabled=ctx=>activeGM(ctx.game) && ctx.game.socket?.connected && ctx.canvas?.ready &&
    ctx.allowMovement && !ctx.game.paused && publicMap(ctx) && (ctx.game.settings.get(ID,'basicAttacks')!=='off' || ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')));
  const resetPending=()=>{pending.clear();scheduled=null;};
  function queue(t,forced=false,support) {
    const ctx=getContext(), c=ctx.game.combat;
    if (!t || active.has(t.document) || !c?.started || !enabled(ctx) || !tokenResources(ctx,t)
      || descending.has(descentKey(c,t.id))) return;
    const last=pending.get(t.document);
    pending.set(t.document,{token:t,actor:t.document.actor,c,forced:forced || last?.forced,
      gentle:support==='levitate'||last?.gentle,unknown:support==='unknown'||last?.unknown});
    if (scheduled) return;
    const ticket=scheduled={};
    areas.enqueue(async(ctx,c,check)=>{
      // Coalesce simultaneous target effects removed by the same hook chain.
      await Promise.resolve();
      if (ticket!==scheduled) return;
      scheduled=null;
      const batch=[...pending.values()];pending.clear();
      if (ctx.game.combat!==c || !c.started || !enabled(ctx)) return;
      const falls=[];
      for (const entry of batch) {
        const {token:t,actor}=entry;
        if (entry.c!==c || descending.has(descentKey(c,t.id)) || ctx.canvas.tokens.get(t.id)!==t || t.document.actor!==actor ||
          !tokenResources(ctx,t) || canStay(ctx,t,entry.forced)) continue;
        const p=position(t);
        let ground;
        try {ground=flightFloor(ctx,t.document,p);} catch {review(ctx,c,'脚下没有可确认的完整支撑面，请 GM 核对落点');continue;}
        const ft=(p.elevation-ground)*feet(ctx.canvas.scene.grid.units);
        if (!Number.isFinite(ft) || ft<-.01 || ft>.01 && entry.unknown && !entry.gentle) {
          review(ctx,c,'无法确认落差或悬浮来源，请 GM 核对落点与坠落效果。');
          continue;
        }
        if (ft<=.01) continue;
        falls.push({...entry,ground,ft,stamp:poseStamp(t)});
      }
      if (!falls.length) return;
      const key=combatStamp(c,ctx.canvas.scene);
      const guard=()=>{
        check();
        if (ctx.game.combat!==c || ctx.game.paused || key!==combatStamp(c,ctx.canvas.scene) ||
          falls.some(e=>ctx.canvas.tokens.get(e.token.id)!==e.token || e.token.document.actor!==e.actor ||
            poseStamp(e.token)!==e.stamp || canStay(ctx,e.token,e.forced) ||
            Math.abs(flightFloor(ctx,e.token.document,position(e.token))-e.ground)>.001)) fail();
      };
      try {
        const risks=falls.filter(e=>!catLanding(ctx,e.token,e.ft));
        guard();if (risks.length) await responses(ctx,env,c,risks,guard);guard();
        for (const e of falls) await descend(ctx,e,check);
      } catch(error) {review(ctx,c,'坠落反应未确认，请 GM 核对。');console.warn('[3DFVTT] 坠落反应',error);}
    },c);
  }
  async function descend(ctx,e,check) {
    const {token:t,actor,c,ground,safe,gentle,reduction=0}=e, doc=t.document;
    const turn=tokenResources(ctx,t), unit=feet(ctx.canvas.scene.grid.units);
    if (!turn || turn.combat!==c || active.has(doc) || turn.actor!==actor || ctx.game.combat!==c) return;
    const start=position(t), end=safe?Math.max(ground,start.elevation-60/unit):ground;
    const guard=()=>{
      check();
      if (ctx.game.paused || ctx.game.combat!==c || !c.started || ctx.canvas.tokens.get(t.id)!==t || t.document.actor!==actor) fail();
    };
    active.add(doc);
    try {
      guard();
      if (poseStamp(t)!==e.stamp || Math.abs(flightFloor(ctx,doc,start)-ground)>.001 || canStay(ctx,t,e.forced)) return;
      const landed=await moveBody(env,t,[{...start,elevation:end,action:FORCE}],guard);
      if (!landed) fail();
      guard();
      if (safe && end>ground+.001) {
        descending.set(descentKey(c,doc.id),{combat:c.id,scene:doc.parent.id,actor:actor.id,
          ground,stamp:poseStamp(t),remaining:(e.remaining??10)-1,round:c.round});
      }
      const cat=!gentle && !safe && catLanding(ctx,t,e.ft);
      const landing=gentle?'悬浮术结束 · 安全着陆':safe?'羽落术 · 缓降':cat?'猫之优雅 · 安全着陆':'坠落';
      const rolls=[], row={effects:[landing+' '+Number((unit*(start.elevation-end)).toFixed(1))+' 尺']};
      const count=Math.min(20,Math.floor((e.ft+1e-6)/10));
      if (!gentle && !safe && !cat && count>0) {
        const roll=await combatRoll(ctx,count+'d6','bludgeoning');rolls.push(roll);
        if (reduction>0) row.effects.push('轻身坠 −'+Math.min(reduction,roll.total));
        row.total=Math.max(0,roll.total-reduction);
        row.damage=[{type:'bludgeoning',value:row.total,properties:new Set()}];
        await resolveDamage(ctx,hooks,actor,row,guard);
        if (row.focusRolls) rolls.push(...row.focusRolls);
        if (row.amount>0) row.effects.push(await prone(actor,guard));
      }
      guard();
      await recordAction(ctx,env,turn,{rollMode:'publicroll'},{title:landing},
        {rolls,hits:[{token:t,row}]},env.newId());
    } catch(error) {
      review(ctx,c,'坠落路径受阻或结算中断，请 GM 核对落点、生命和状态。');
      console.warn('[3DFVTT] 坠落',error);
    } finally {active.delete(doc);}
  }
  const affected=(actor,force=false,support)=>{
    const ctx=getContext();
    if (!actor || !activeGM(ctx.game) || !ctx.game.combat?.started) return;
    for (const t of ctx.canvas?.tokens?.placeables ?? []) if (t.document.actor===actor) queue(t,force,support);
  };
  const observe=actor=>{
    const fly=actor?.system?.attributes?.movement?.fly;
    if (speeds.get(actor)>0 && !fly || fallingStatus(actor)) affected(actor);
    speeds.set(actor,fly);
  };
  // Remember the live source before removing a concentration tracker can
  // make its dependent target effect's origin unresolvable.
  const remember=e=>{
    const ctx=getContext();
    if (!activeGM(ctx.game) || !e.parent?.system?.attributes) return;
    if (!e.disabled && !e.isSuppressed && levitation(ctx,e)) buoyant.add(e);
    else buoyant.delete(e);
  };
  const scan=()=>{
    const ctx=getContext();
    if (activeGM(ctx.game) && ctx.canvas?.ready) for (const t of ctx.canvas.tokens?.placeables??[])
      for (const e of t.document.actor?.effects?.values?.()??[]) remember(e);
  };
  const released=e=>{
    if (!e.parent?.system?.attributes || !activeGM(getContext().game)) return;
    const gentle=buoyant.has(e) || levitation(getContext(),e);
    buoyant.delete(e);
    if (conditionOf(e)?.airborne || conditionOf(e)?.suspended) affected(e.parent,true);
    else if (gentle || flightChange(e))
      affected(e.parent,false,gentle?'levitate':e.statuses?.has('levitating')?'unknown':undefined);
  };
  hooks.on('canvasReady',scan);
  hooks.on('deleteActiveEffect',e=>{if (!e.disabled) released(e);});
  hooks.on('updateActiveEffect',(e,delta)=>{if (delta.disabled) released(e);else remember(e);});
  hooks.on('createActiveEffect',e=>{remember(e);if (e.parent?.statuses && fallingStatus(e.parent)) affected(e.parent);});
  scan();
  hooks.on('preUpdateActor',a=>{speeds.set(a,a.system?.attributes?.movement?.fly);});
  hooks.on('updateActor',(a,delta)=>{
    if (delta.system?.attributes?.movement?.fly===0) affected(a);
    if (a?.statuses && a?.system?.attributes?.movement) observe(a);
  });
  hooks.on('moveToken',d=>{
    if (d.object) pillarUnder(getContext(),d.object);
    if (d.actor) speeds.set(d.actor,d.actor.system.attributes?.movement?.fly);
    const c=getContext().game.combat;
    if (!c || active.has(d)) return;
    const key=descentKey(c,d.id), old=descending.get(key);
    if (old && old.scene===d.parent?.id && poseStamp({document:d})!==old.stamp) descending.delete(key);
  });
  hooks.on('combatTurnChange',(c,prev,next)=>{
    if (!next?.tokenId || !descending.size) return;
    const {tokenId}=next;
    const key=descentKey(c,tokenId), old=descending.get(key);
    if (!old || c.round<=old.round) return;
    const round=c.round;
    areas.enqueue((ctx,c,check)=>{
      if (descending.get(key)!==old || ctx.canvas.scene.id!==old.scene || !enabled(ctx) ||
        ctx.game.combat!==c || c.round!==round || c.combatant?.tokenId!==tokenId) return;
      descending.delete(key);
      const token=ctx.canvas.tokens.get(tokenId),actor=token?.document.actor;
      if (!actor || actor.id!==old.actor || poseStamp(token)!==old.stamp) return;
      const remaining=old.remaining-(round-old.round-1);
      return descend(ctx,{...old,c,token,actor,remaining,safe:remaining>0,
        ft:(position(token).elevation-old.ground)*feet(ctx.canvas.scene.grid.units)},check);
    },c);
  });
  const clearCombat=c=>{for (const [key,e] of descending) if (c.id===e.combat) descending.delete(key);};
  hooks.on('deleteCombat',clearCombat);
  hooks.on('updateCombat',(c,d)=>{if ('round' in d && !c.started) clearCombat(c);});
  hooks.on('deleteCombatant',p=>{if (p.parent && p.tokenId) descending.delete(descentKey(p.parent,p.tokenId));});
  hooks.on('canvasTearDown',resetPending);
  getContext().game.socket?.on?.('disconnect',resetPending);
  hooks.on('userConnected',()=>{if (!activeGM(getContext().game)) {resetPending();descending.clear();}});
  return {queue,canStay:t=>canStay(getContext(),t,false)};
}
