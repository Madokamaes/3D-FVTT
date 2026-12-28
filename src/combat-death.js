import { ATTACK_MODULE as ID } from './combat-traits.js';
import { gameRules } from './combat-rulings.js';
import { combatantFor, spellRestriction } from './combat-resources.js';
import { ready } from './monster-authority.js';

const contexts=new WeakMap(), owned=new WeakSet(), healing=new WeakSet();
const key='flags.'+ID+'.death';
const counter=n=>Number.isSafeInteger(n) && n>=0;
const native=actor=>{
  const system=actor?.system, d=system?.attributes?.death;
  if (actor?.type==='npc' && system?._source?.attributes && !system._source.attributes.death &&
      !system.schema?.getField?.('attributes.death')) return null;
  return counter(d?.success) && counter(d?.failure) ? d : null;
};
const changed=()=>{throw Error('生命或死亡豁免回执不符，请 GM 核对，勿重复结算');};

// Native counters are authoritative. Some NPC adapters expose only roll
// modifiers, so store the pair together when no writable pair exists.
export function deathState(actor) {
  const marker=actor?.flags?.[ID]?.death;
  const d=native(actor)??marker;
  const zero=actor?.system?.attributes?.hp?.value===0;
  const success=zero && counter(d?.success)?Math.min(3,d.success):0;
  const failure=zero && counter(d?.failure)?Math.min(3,d.failure):0;
  const dead=!!actor?.statuses?.has('dead') || failure===3;
  const down=zero && !dead;
  return {success,failure,dead,down,stable:down && (marker?.stable===true || success===3)};
}
export const isDead=(ctx,actor)=>gameRules(ctx)?deathState(actor).dead:!!actor?.statuses?.has('dead');

export function blockedRecovery(actor,combat) {
  if (spellRestriction(actor,combat,'noHealing')) return '法术禁疗';
  if (actor.system.traits?.di?.value?.has('healing')) return '免疫治疗';
  for (const e of actor.effects?.values?.()??[])
    if (!e.disabled && !e.isSuppressed && e.flags?.[ID]?.monsterCurse==='mummy-rot') return '木乃伊腐咒禁疗';
}

function allowed(ctx,actor) {
  return !ctx.gmVisionPreview && ready(ctx) && gameRules(ctx) && actor?.isOwner && ['character','npc'].includes(actor.type) &&
    ctx.canvas.tokens.placeables.some(t=>!t.isPreview && t.document.actor===actor && combatantFor(ctx,t));
}

// The initiating client alone receives native damage and death-roll hooks.
// An owner can extend *that one native write* on their own character.
// Only the active GM creates/removes effects, and never trusts a chat card.
function ownerSheet(ctx,actor) {
  const {game,canvas}=ctx;
  return game.user?.isGM===false && game.user.active && game.users?.activeGM?.active &&
    !game.paused && game.socket?.connected && game.combat?.started && canvas?.ready &&
    !ctx.gmVisionPreview && game.system?.id==='dnd5e' && gameRules(ctx) &&
    ['auto','confirm'].includes(game.settings.get(ID,'basicAttacks')) &&
    actor?.type==='character' && actor.isOwner && actor.hasPlayerOwner && native(actor) &&
    canvas.tokens.placeables.some(t=>!t.isPreview && !t.document.hidden && !t.document.isSecret &&
      t.document.actor===actor && combatantFor(ctx,t));
}

function counters(actor,success,failure,stable) {
  const d=native(actor), marker=actor.flags?.[ID]?.death, patch={};
  if (d) {
    if (d.success!==success) patch['system.attributes.death.success']=success;
    if (d.failure!==failure) patch['system.attributes.death.failure']=failure;
  }
  if (!d && (success || failure) || stable) {
    if (marker?.stable!==stable || !d && (marker.success!==success || marker.failure!==failure))
      patch[key]=d?{stable}:{success,failure,stable};
  } else if (marker) patch['flags.'+ID+'.-=death']=null;
  return patch;
}

// Remove only the unmodified effect created for zero HP. An independent
// sleep, paralysis, prone condition or a GM-authored knockout must survive.
const downEffects=actor=>[...actor.effects?.values?.()??[]].filter(e=>e.flags?.[ID]?.zeroHP===true &&
  !e.transfer && !e.origin && !e.changes?.length && e.statuses?.size===2 &&
  e.statuses.has('unconscious') && e.statuses.has('incapacitated') &&
  Object.keys(e.flags[ID]).length===1 && Object.keys(e.flags).every(k=>[ID,'core','dnd5e'].includes(k)) &&
  !e.flags.dnd5e?.dependentOn);

export async function removeDown(actor,check) {
  const ids=downEffects(actor).map(e=>e.id);
  if (!ids.length) return;
  check();
  await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
  check();
  if (ids.some(id=>actor.effects.has(id))) changed();
}

async function write(actor,patch,check) {
  if (!Object.keys(patch).length) return;
  check();
  const updated=await actor.update(patch,{[ID]:{death:true}});
  check();
  if (!updated) changed();
}

export async function setDeathState(ctx,actor,{success,failure},check) {
  const combat=ctx.game.combat;
  const guard=()=>{
    check();
    if (ctx.game.combat!==combat || !allowed(ctx,actor) || actor.system.attributes.hp.value!==0) changed();
  };
  guard();
  if (!counter(success) || success>3 || !counter(failure) || failure>4 ||
      actor.statuses.has('dead') || deathState(actor).dead && failure<3) changed();
  failure=Math.min(failure,3);
  const dead=failure===3, stable=!dead && success===3;
  if (stable) success=failure=0;
  await write(actor,counters(actor,success,failure,stable),guard);
  guard();
  const state=deathState(actor);
  if (state.success!==success || state.failure!==failure || state.stable!==stable || state.dead!==dead) changed();
  if (dead && !actor.statuses.has('dead') || !dead && !downEffects(actor).length) {
    const now=ctx.game.time?.worldTime;
    const effect=dead?{name:'死亡',statuses:['dead'],img:'systems/dnd5e/icons/svg/statuses/dead.svg',
      ...(Number.isFinite(now)?{duration:{startTime:now}}:{})}:
      {name:'零生命 · 昏迷',statuses:['unconscious','incapacitated'],flags:{[ID]:{zeroHP:true}},
        img:'systems/dnd5e/icons/svg/statuses/unconscious.svg'};
    const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{...effect,transfer:false,disabled:false}]);
    guard();
    if (!e?.id || actor.effects.get(e.id)!==e || (dead?!actor.statuses.has('dead'):!downEffects(actor).includes(e))) changed();
  }
  if (dead) await removeDown(actor,guard);
  for (const effect of [...actor.concentration?.effects??[]]) {
    guard();
    await actor.endConcentration(effect.id);
    guard();
    if ([...actor.concentration.effects].some(e=>e.id===effect.id)) changed();
  }
  return state;
}

export async function damageDeath(ctx,actor,amount,before,check) {
  if (!(amount>0) || actor.system.attributes.hp.value!==0 || actor.statuses?.has('dead') ||
      !allowed(ctx,actor) || before.value===0 && amount<=before.temp) return;
  const {success,failure,stable,dead}=deathState(actor);
  if (dead) return;
  if (before.value===0 && actor.system.attributes.hp.temp!==0) changed();
  return setDeathState(ctx,actor,before.value>0?{success:0,failure:0}:
    {success:stable?0:success,failure:failure+1},check);
}

async function recover(ctx,actor,check) {
  const guard=()=>{
    check();
    if (!allowed(ctx,actor) || !(actor.system.attributes.hp.value>0) || actor.statuses.has('dead')) changed();
  };
  guard();
  await write(actor,counters(actor,0,0,false),guard);
  if (Object.keys(counters(actor,0,0,false)).length) changed();
  await removeDown(actor,guard);
}

export const managedDamage=options=>{owned.add(options);return options;};
export const deathContext=hooks=>contexts.get(hooks)?.();
export async function recoverDeath(hooks,actor,check) {
  const ctx=deathContext(hooks);
  if (ctx && allowed(ctx,actor)) await recover(ctx,actor,check);
}

export async function resetRevival(ctx,actor,check) {
  if (!gameRules(ctx)) return;
  const guard=()=>{
    check();
    if (!allowed(ctx,actor) || !actor.statuses.has('dead') || actor.system.attributes.hp.value!==0) changed();
  };
  guard();
  await write(actor,counters(actor,0,0,false),guard);
  if (Object.keys(counters(actor,0,0,false)).length) changed();
}

export async function applyHealing(actor,parts,options) {
  if (healing.has(actor)) changed();
  healing.add(actor);
  try {await actor.applyDamage(parts,options);}
  finally {healing.delete(actor);}
}

// The system publishes applyDamage only on the initiating client. Observe
// separate GM applications once, never infer extra hits from HP updates.
export function installCombatDeath({hooks,getContext,areas}) {
  if (contexts.has(hooks)) return;
  contexts.set(hooks,getContext);
  const pending=new WeakMap();
  function queue(actor,task) {
    const ctx=getContext();
    if (!allowed(ctx,actor)) return;
    areas.enqueue(async(ctx,combat,check)=>{
      if (ctx.game.combat===combat && allowed(ctx,actor)) await task(ctx,check);
    });
  }
  hooks.on('dnd5e.preApplyDamage',(actor,amount,updates,options)=>{
    if (!options || typeof options!=='object' || owned.has(options)) return;
    const ctx=getContext(), sheet=ownerSheet(ctx,actor);
    if (!sheet && !allowed(ctx,actor)) return;
    pending.delete(options);
    if (deathState(actor).dead) return false;
    if (amount>0 && updates?.['system.attributes.hp.value']===0) {
      const {value,temp}=actor.system.attributes.hp;
      if (sheet) {
        // A rejected application cancels the counter and HP together.
        if (value===0 && amount>temp && updates['system.attributes.hp.temp']===0) {
          const d=deathState(actor);
          Object.assign(updates,counters(actor,d.stable?0:d.success,d.failure+1,false));
        } else if (value>0) Object.assign(updates,counters(actor,0,0,false));
        return;
      }
      pending.set(options,{actor,value,temp,amount});
    }
  });
  hooks.on('dnd5e.applyDamage',(actor,amount,options)=>{
    const before=pending.get(options);
    if (!before || before.actor!==actor || before.amount!==amount) return;
    pending.delete(options);
    queue(actor,(ctx,check)=>damageDeath(ctx,actor,amount,before,check));
  });
  // A third success clears BOTH counters in dnd5e 5.2.5. Require its
  // explicit roll outcome and post-update receipt, never a sheet reset.
  const successes=new WeakMap();
  hooks.on('dnd5e.rollDeathSaveV2',(rolls,details)=>{
    const ctx=getContext(), actor=details?.subject, roll=rolls?.[0], patch=details?.updates;
    const sheet=ownerSheet(ctx,actor);
    if (!sheet && !allowed(ctx,actor)) return;
    const d=deathState(actor);
    if (d.dead || d.stable || !d.down) return false;
    if (!roll || !patch) return;
    if (roll.isCritical && details.chatString==='DND5E.DeathSaveCriticalSuccess' &&
        patch['system.attributes.hp.value']===1 && blockedRecovery(actor,ctx.game.combat)) {
      delete patch['system.attributes.hp.value'];
      patch['system.attributes.death.success']=(d.success+1)%3;
      patch['system.attributes.death.failure']=d.success===2?0:d.failure;
      details.chatString=d.success===2?'DND5E.DeathSaveSuccess':undefined;
    }
    if (details.chatString!=='DND5E.DeathSaveSuccess' || !(roll.total>=(roll.options?.target??10)) ||
        patch['system.attributes.death.success']!==0 || patch['system.attributes.death.failure']!==0 ||
        native(actor)?.success!==2) return;
    if (sheet) {patch[key]={stable:true};return;}
    successes.set(rolls,{actor,combat:ctx.game.combat});
  });
  hooks.on('dnd5e.postRollDeathSave',(rolls,{subject:actor})=>{
    const ref=successes.get(rolls);
    if (!ref || ref.actor!==actor) return;
    successes.delete(rolls);
    queue(actor,(ctx,check)=>{
      const d=deathState(actor);
      if (ctx.game.combat===ref.combat && d.down && !d.stable && !d.failure && !d.success)
        return setDeathState(ctx,actor,{success:3,failure:0},check);
    });
  });
  // Updates to native death saves also reach the GM when the player rolls
  // on their sheet. The module's own receipt already handles its writes.
  hooks.on('updateActor',(actor,delta,options,userId)=>{
    if (options?.[ID]?.death) return;
    const a=delta.system?.attributes;
    if ((a?.death?.failure??delta['system.attributes.death.failure'])>=3)
      queue(actor,(ctx,check)=>{
        const d=deathState(actor);
        if (!actor.statuses.has('dead') && d.failure===3) return setDeathState(ctx,actor,d,check);
      });
    const hp=a?.hp?.value??delta['system.attributes.hp.value'];
    if (hp===0 && userId && userId!==getContext().game.user?.id && actor.type==='character' && actor.hasPlayerOwner &&
        options?.dnd5e?.hp?.value>0 && deathState(actor).down)
      queue(actor,(ctx,check)=>{
        const owner=ctx.game.users.get(userId), d=deathState(actor);
        if (owner && !owner.isGM && actor.testUserPermission?.(owner,'OWNER') && d.down && !downEffects(actor).length)
          return setDeathState(ctx,actor,d.stable?{success:3,failure:0}:d,check);
      });
    if (hp>0 && !healing.has(actor) &&
        (actor.flags?.[ID]?.death || downEffects(actor).length))
      queue(actor,(ctx,check)=>{
        if (actor.system.attributes.hp.value>0 && !actor.statuses.has('dead')) return recover(ctx,actor,check);
      });
  });
}
