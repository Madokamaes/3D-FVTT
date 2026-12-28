import { activeGM } from './combat-resources.js';
import { isScripted } from './combat-compat.js';
import { mistyStepUnsupported, nativeTeleportPaid } from './misty-step.js';
import { selectWarp, warpMove } from './spell-warp.js';

// A follow-up is a use of the original concentration, never another cast.
// Keep evidence only for the native effect and usage message observed here.
const starts=new WeakMap(), destinations=new WeakMap();
const check=v=>{if (!v) throw Error('渺远步的原生消耗、专注、回合或落点已改变');};
function activity(ctx,actor,focus) {
  const flags=focus?.flags?.dnd5e;
  const item=actor?.items?.get(flags?.item?.id);
  if (item?.system?.identifier!=='far-step' || item.actor!==actor || item.uuid!==focus.origin ||
    flags.item.uuid!==item.uuid || !item.system.properties?.has('concentration')) return;
  const a=item.system.activities?.get(flags.activity?.id);
  if (!a?.uuid || flags.activity?.uuid!==a.uuid || a.activation?.type!=='bonus' || (a.activation.value??1)!==1 ||
    a.activation.condition || a.duration?.units!=='minute' || a.duration.value!==1 || !a.requiresConcentration ||
    !a.requiresSpellSlot || !a.consumption?.spellSlot || a.consumption.targets?.length || a.effects?.length ||
    isScripted(item,a) || mistyStepUnsupported(a,ctx)) return;
  return a;
}
function matches(r,a,message) {
  const {speaker,flags}=message??{}, data=flags?.dnd5e;
  return speaker?.token===r.doc.id && speaker.actor===r.actor.id && speaker.scene===r.doc.parent.id &&
    data?.messageType==='usage' && data.activity?.uuid===a.uuid && data.use?.concentrationId===r.focus.id &&
    nativeTeleportPaid(a,message);
}

export function installFarStep(env) {
  const {hooks,getContext}=env;
  const changes=new WeakMap();
  hooks.on('updateActor',(actor,delta,options,userId)=>{
    if (!userId || !delta?.system?.spells && !Object.keys(delta??{}).some(k=>k.startsWith('system.spells.'))) return;
    const {game,canvas}=getContext(),combat=game.combat;
    if (!combat?.started || canvas?.scene?.tokens.get(combat.combatant?.tokenId)?.actor!==actor) return;
    changes.set(actor,{combat,round:combat.round,userId,delta});
  });
  hooks.on('createActiveEffect',(focus,options,userId)=>{
    if (!userId || focus.flags?.dnd5e?.item?.type!=='spell' || focus.duration?.seconds!==60) return;
    const ctx=getContext(),{combat,time}=ctx.game,actor=focus.parent;
    if (!combat?.started || !Number.isInteger(combat.round) || !Number.isFinite(time?.worldTime)) return;
    const doc=ctx.canvas?.scene?.tokens.get(combat.combatant?.tokenId),paid=changes.get(actor);
    if (!doc || doc.actor!==actor || starts.has(focus) || paid?.combat!==combat ||
      paid.round!==combat.round || paid.userId!==userId) return;
    const a=activity(ctx,actor,focus);
    if (!a) return;
    changes.delete(actor);
    starts.set(focus,{env,actor,doc,combat,item:a.item,focus,userId,delta:paid.delta,round:combat.round,time:time.worldTime,
      gm:ctx.game.users.activeGM?.id,version:a.item._stats?.modifiedTime});
  });
  hooks.on('createChatMessage',(message,options,userId)=>{
    const id=message.flags?.dnd5e?.use?.concentrationId;
    if (!id) return;
    const ctx=getContext(),doc=ctx.canvas?.scene?.tokens.get(message.speaker?.token);
    const r=starts.get(doc?.actor?.effects?.get(id)),user=ctx.game.users.get(userId);
    if (!r || r.doc!==doc || r.message || !user || r.userId!==userId || message.author?.id!==userId ||
      (!user.isGM && !r.actor.testUserPermission(user,'OWNER')) ||
      r.combat!==ctx.game.combat || r.round!==r.combat.round || r.combat.combatant?.tokenId!==doc.id) return;
    const a=activity(ctx,r.actor,r.focus);
    if (a && matches(r,a,message) && nativeTeleportPaid(a,message,null,{updates:{actor:r.delta}})) {
      r.message=message;
      delete r.delta;
    }
  });
}
function live(ctx,turn) {
  const {actor,source,combat}=turn,{game}=ctx;
  if (!ctx.allowMovement || game.settings.get('fvtt-browser-3d','spatialSpells')==='off' ||
    (game.user.isGM && !activeGM(game))) return;
  for (const focus of actor.concentration?.effects??[]) {
    const r=starts.get(focus);
    if (!r?.message || r.actor!==actor || r.doc!==source.document || r.combat!==combat ||
      game.users.activeGM?.id!==r.gm || game.messages?.get(r.message.id)!==r.message ||
      combat.round<=r.round || combat.round>=r.round+10 || !(game.time.worldTime>=r.time && game.time.worldTime<r.time+60) ||
      actor.effects.get(focus.id)!==focus || focus.disabled || focus.isSuppressed ||
      focus.duration?.seconds!==60 || focus.duration.remaining<=0) continue;
    const a=activity(ctx,actor,focus);
    if (a && a.item===r.item && a.item._stats?.modifiedTime===r.version && matches(r,a,r.message)) return r;
  }
}
export function farStepChoice(ctx,turn) {
  if (!turn.actor.concentration?.effects?.size) return;
  const r=live(ctx,turn);
  if (r) return {key:'far-step-again',title:'渺远步 · 再次传送',item:r.item,price:'bonus',target:'self',
    detail:'维持原专注，由 GM 选择 60 尺内可见空位，不再消耗法术位',disabled:turn.bonus?'已使用附赠动作':''};
}
export function planFarStep(ctx,turn,action,request) {
  const r=live(ctx,turn),target=turn.source;
  check(r && !turn.bonus && r.item===action.item);
  return {action,target,patch:{bonus:true},async beforeReserve() {
    const p=await selectWarp(ctx,r.env,turn,{token:target,actor:turn.actor},60,action.title,
      {follow:true,hint:'须能看见落点。取消选点不消耗附赠动作。'});
    destinations.set(request,p);
    return ()=>{check(live(r.env.getContext(),turn)===r);p.verify();};
  },async run(env,guard) {
    const p=destinations.get(request);
    destinations.delete(request);
    check(p);
    const moved=await warpMove(env,turn,p,()=>{guard();check(live(env.getContext(),turn)===r);});
    if (moved) env.gravity.queue(target);
    return {hits:[{token:target,row:{effects:[moved?'已传送':'未能传送']}}]};
  }};
}
