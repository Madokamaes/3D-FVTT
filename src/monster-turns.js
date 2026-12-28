import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { transition } from './combat-handoff.js';
import { combatStamp } from './combat-resources.js';
import { evaluate } from './basic-attack-rolls.js';
import { healActor } from './combat-impact.js';
import { isScripted } from './class-features.js';
import { controlledNpc, monsterFeat } from './monster-passives.js';
import { audit, changed, monsterTurn, ready } from './monster-authority.js';
import { legendaryWindow } from './monster-legendary.js';

const interrupted='怪物回合未确认，请 GM 核对点数、充能、生命和状态。不会自动重试。';

function* rechargePools(actor) {
  for (const item of actor.items.values()) {
    if (isScripted(item)) continue;
    for (const a of [null,...item.system.activities?.values?.()??[]]) {
      if (a && (isScripted(item,a) || a.dependentOrigin?.active===false)) continue;
      const uses=a?a.uses:item.system.uses;
      if (uses?.spent!==1 || Number(uses.max)!==1) continue;
      const rows=uses.recovery?.filter(r=>r.period==='recharge');
      if (rows?.length!==1 || !/^[1-6]$/.test(rows[0].formula)) continue;
      yield {item,activity:a?.id,threshold:Number(rows[0].formula)};
    }
  }
}

// 5.2.5 Combat5e._recoverUses already processes items and activities at
// turnStart, and NPCData restores legact at turnEnd. Only the explicit local
// adapter lacks those hooks. A disabled native preference stays disabled.
async function recover(env,turn,check) {
  const ctx=env.getContext(), mode=ctx.game.settings.get('dnd5e','autoRecharge');
  if (!ctx.offlineCombat && mode!=='no') return;
  for (const {item,activity,threshold} of [...rechargePools(turn.actor)]) {
    check();
    // An earlier recharge can replace every prepared Activity on the Actor.
    const uses=()=>activity?item.system.activities?.get(activity)?.uses:item.system.uses;
    const live=()=>turn.actor.items.get(item.id)===item && Number(uses()?.max)===1 &&
      uses().recovery?.some(r=>r.period==='recharge' && Number(r.formula)===threshold);
    if (!live() || uses().spent!==1) changed();
    if (mode==='no') {
      await audit(env,turn,item.name+' · 原生自动充能已关闭，请 GM 在角色卡核对 1d6 ≥ '+threshold);
      continue;
    }
    const [roll]=await evaluate(ctx.CONFIG.Dice.BasicRoll,'recharge',{rolls:[{parts:['1d6'],options:{target:threshold}}]});
    check();
    const success=roll.total>=threshold;
    if (!live() || uses().spent!==1) changed();
    if (success) {
      await item.update({[(activity?'system.activities.'+activity:'system')+'.uses.spent']:0});
      check();
      if (!live() || uses().spent!==0) changed();
    }
    if (mode!=='silent') await audit(env,turn,item.name+' · 充能 '+roll.total+' / '+threshold+(success?' 成功':' 失败'),[roll]);
  }
}

function regeneration(actor) {
  const item=monsterFeat(actor,'regeneration'), data=item?.flags?.[ID]?.combat?.regeneration;
  if (Number.isInteger(data?.amount) && data.amount>0 && data.amount<=100 && Array.isArray(data.blockedBy) &&
    data.blockedBy.every(s=>['acid','fire','radiant','necrotic','cold','lightning','thunder'].includes(s))) return data;
}

function installRegeneration(env) {
  const applied=new WeakMap();
  // calculateDamage also runs during previews. Only a matching positive HP
  // or temporary HP loss may inhibit the next regeneration.
  env.hooks.on('dnd5e.calculateDamage',(actor,parts,options)=>{
    applied.delete(options);
    if (!ready(env.getContext()) || !controlledNpc(actor) || !options || typeof options!=='object') return;
    const rule=regeneration(actor);
    if (rule && parts.some(p=>p.value>0 && rule.blockedBy.includes(p.type))) applied.set(options,actor);
  });
  env.hooks.on('dnd5e.preApplyDamage',(actor,n,updates,options)=>{
    const ctx=env.getContext();
    if (!(n>0) || applied.get(options)!==actor || !ready(ctx)) return;
    applied.delete(options);
    const turn=monsterTurn(ctx,actor);
    // Include the marker in the same native HP write. Vetoes discard both,
    // and a handover cannot grant an extra regeneration. An expired marker
    // is harmless outside its own Combat, combatant and initiative cycle.
    if (turn && updates && (updates['system.attributes.hp.value']<actor.system.attributes.hp.value ||
        updates['system.attributes.hp.temp']<actor.system.attributes.hp.temp))
      updates['flags.'+ID+'.inhibitRegeneration']={combat:turn.combat.id,combatant:turn.current.id,cycle:turn.cycle+1};
  });
  return async (turn,check)=>{
    const {actor}=turn, rule=regeneration(actor), hp=actor.system.attributes.hp;
    if (!rule || !(hp.value>0) || !(hp.value<(hp.effectiveMax??hp.max))) return;
    const block=actor.flags?.[ID]?.inhibitRegeneration;
    if (block?.combat===turn.combat.id && block.combatant===turn.current.id && block.cycle===turn.cycle)
      return audit(env,turn,'再生暂时被伤害压制');
    check();
    const row=await healActor(actor,rule.amount,'healing',env.hooks,check);
    await audit(env,turn,'再生 · 恢复 '+Math.abs(row.amount)+' 点生命');
  };
}

function relevant(ctx,combat,next) {
  return combat.turns.some(c=>{
    const actor=ctx.canvas.tokens.get(c.tokenId)?.document.actor;
    if (!controlledNpc(actor)) return false;
    return actor.system.resources?.legact?.max || c.id===next?.combatantId &&
      (regeneration(actor) || (ctx.offlineCombat || ctx.game.settings.get('dnd5e','autoRecharge')==='no') &&
        !rechargePools(actor).next().done);
  });
}

export function installMonsterTurns(env) {
  const regenerate=installRegeneration(env);
  const processed=new WeakMap(), native=new WeakMap(), running=new WeakSet();
  const resume=()=>{
    const ctx=env.getContext(), combat=ctx.game.combat;
    if (ready(ctx) && !running.has(combat) && !env.areas.review && combat.flags?.[ID]?.monsterClock?.pending)
      env.areas.flagReview(combat,ctx.canvas.scene,interrupted);
  };
  env.hooks.on('canvasReady',resume);
  env.hooks.on('userConnected',resume);
  env.getContext().game.socket?.on?.('connect',resume);
  resume();
  // If a GM chose to use a native legendary activity before advancing,
  // never offer another for that same turn, even if points remain. Native
  // use owns its own payment and may update the Actor via a cloned Item.
  const observedUses=new WeakSet();
  function observed(activity,usage) {
    if (activity?.activation?.type!=='legendary') return;
    if (usage && typeof usage==='object') {
      if (observedUses.has(usage)) return;
      observedUses.add(usage);
    }
    const ctx=env.getContext(), turn=monsterTurn(ctx,activity.actor);
    if (!turn || turn.current===turn.combat.combatant ||
      !turn.actor.items.get(activity.item?.id)?.system.activities?.has(activity.id)) return;
    native.set(turn.actor,{combat:turn.combat,round:turn.combat.round,turn:turn.combat.turn});
  }
  env.hooks.on('dnd5e.postActivityConsumption',observed);
  env.hooks.on('dnd5e.postUseActivity',observed);
  env.hooks.on('updateCombat',(combat,delta)=>{
    if ('round' in delta && combat.round===0 && !combat.started) processed.delete(combat);
  });
  env.hooks.on('combatTurnChange',(combat,previous,after)=>{
    // v13 mutates Combat.previous on every update, even our own setFlag.
    // Capture both actors before the first asynchronous listener runs.
    const {prev,next}=transition(previous,after);
    const ctx=env.getContext();
    if (!ready(ctx) || env.areas.review || ctx.game.combat!==combat || !next?.combatantId || combat.combatant?.id!==next.combatantId ||
      combat.round!==next.round || combat.turn!==next.turn || prev && (next.round<prev.round ||
        next.round===prev.round && next.turn<=prev.turn) || !relevant(ctx,combat,next)) return;
    const {round,turn}=next, stamp=combatStamp(combat,ctx.canvas.scene);
    const already=clock=>clock && (clock.round>round || clock.round===round && clock.turn>=turn);
    const restart=prev?.round===0 && round===1;
    if (already(processed.get(combat)) || !restart && already(combat.flags?.[ID]?.monsterClock)) return;
    processed.set(combat,{round,turn});
    env.areas.enqueue(async (ctx,c,outer)=>{
      const guard=()=>{
        outer();
        const live=env.getContext();
        if (!ready(live) || live.game.combat!==c || combatStamp(c,live.canvas.scene)!==stamp) changed();
      };
      if (env.areas.review) return;
      running.add(c);
      try {
        guard();
        // A shared high-water mark survives a GM handover and initiative
        // rewinds, but records no hidden actor, NPC ability or target IDs.
        if (!restart && already(c.flags?.[ID]?.monsterClock)) return;
        await c.setFlag(ID,'monsterClock',{round,turn,pending:true});
        guard();
        const clock=c.flags?.[ID]?.monsterClock;
        if (clock?.round!==round || clock.turn!==turn || clock.pending!==true) changed();
        const lookup=id=>monsterTurn(ctx,ctx.canvas.tokens.get(id)?.document.actor);
        const before=prev?.round>0 && lookup(prev.tokenId);
        if (ctx.offlineCombat && before && before.current.id===prev.combatantId &&
          before.actor.system.resources?.legact?.spent>0) {
          await before.actor.update({'system.resources.legact.spent':0});
          guard();
          if (before.actor.system.resources.legact.spent!==0) changed();
        }
        let flights=0;
        if (prev?.round>0 && prev.combatantId && c.turns.some(t=>t.id===prev.combatantId && t.tokenId===prev.tokenId)) {
          for (const participant of c.turns) {
            if (participant.id===prev.combatantId || participant.tokenId===prev.tokenId ||
              !ctx.canvas.tokens.get(participant.tokenId)?.document.actor?.system.resources?.legact?.value) continue;
            const monster=lookup(participant.tokenId);
            if (!monster || monster.current!==participant) continue;
            const used=native.get(monster.actor);
            if (used?.combat===c && used.round===prev.round && used.turn===prev.turn) continue;
            guard();
            const result=await legendaryWindow(env,monster,guard);
            if (result?.flight) flights++;
            if (env.areas.review) return;
          }
        }
        const current=lookup(next.tokenId);
        if (current && current.current.id===next.combatantId) {
          const check=()=>{
            guard();
            if (lookup(next.tokenId)?.actor!==current.actor) changed();
          };
          check();
          await recover(env,current,check);
          check();
          await regenerate(current,check);
        }
        guard();
        await c.setFlag(ID,'monsterClock',{round,turn,pending:false});
        const receipt=c.flags?.[ID]?.monsterClock;
        if (receipt?.round!==round || receipt.turn!==turn || receipt.pending!==false) changed();
        // An accepted manual flight is a GM handoff, not a failed attack.
        // Finish all independent monster windows before requesting review.
        if (flights && !env.areas.review) env.areas.flagReview(c,ctx.canvas.scene,
          flights+' 次传奇飞行待 GM 处理。请按私密记录沿原生合法路线移动，每次至多 40 尺，核对借机、区域与落点后再恢复托管。');
      } catch (error) {
        console.warn('[3DFVTT] 怪物回合',error);
        env.areas.flagReview(c,ctx.canvas.scene,interrupted);
      } finally {running.delete(c);}
    },combat);
  });
}
