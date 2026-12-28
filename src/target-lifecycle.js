import {sceneKey} from "./scene-key.js";
import {chained} from './combat-compat.js';
import {isPointTeleport, localNativeUseEvent} from './native-point-targeting.js';

// Only clear native user target markers. Workflow targets, rolls, templates,
// Actor documents and damage cards are never changed by this policy.
export function installTargetLifecycle({hooks, getContext, getView, onError = () => {}}) {
  const records = new Map(), activeWorkflows = new Set(), revisions = new Map(), deferred = new Map(), registrations = [];
  const usages=new WeakMap(), subjects=new WeakMap();
  let lastControlled = null, currentScene = null, generation=0;
  const viewActive = () => { const v=getView(); return v && !v.closed && !v.failed && !v.parked && !v.watchKey && !v.windowControls?.collapsed && !v.windowControls?.suspended; };
  const reset = () => { generation++;records.clear(); activeWorkflows.clear(); revisions.clear(); deferred.clear(); lastControlled=null; currentScene=null; };
  const ready = () => {
    const ctx=getContext(), key=sceneKey(ctx);
    if(currentScene!==key){reset();currentScene=key;}
    return ctx.game?.ready && ctx.game.socket?.connected && ctx.canvas?.ready ? ctx : null;
  };
  const version = token => revisions.get(token.id)??0;
  const capture = targets => new Map([...targets].map(token=>[token,{version:version(token)}]));
  const ownWorkflow = (workflow,ctx) => workflow?.token?.document?.parent?.id===ctx.canvas.scene.id
    && workflow.token.controlled===true && workflow.token.actor?.isOwner===true;
  const protectedTarget = token => [...records.values()].some(r=>r.targets.has(token) || r.workflow?.targets?.has(token));
  const clear = (targets,ctx) => {
    if(!ctx || ctx.targetSelector?.isActive)return;
    for(const [token,entry] of targets){
      if(!ctx.game.user.targets?.has(token) || version(token)!==entry.version)continue;
      if(protectedTarget(token)){deferred.set(token,entry);continue;}
      if(token.document?.parent!==ctx.canvas.scene || ctx.canvas.tokens?.get && ctx.canvas.tokens.get(token.id)!==token)continue;
      token.setTarget(false,{user:ctx.game.user,releaseOthers:false});
    }
  };
  const drain = ctx => {
    const pending=new Map(deferred); deferred.clear(); clear(pending,ctx);
  };
  // A marker is a local selection, not a token ID. Re-selecting the same
  // token, changing scenes or reopening the view invalidates an old grant.
  const selected=(ctx,tokens)=>{
    const wanted=tokens==null?null:new Set(tokens);
    return capture([...ctx.game.user.targets??[]].filter(t=>!wanted || wanted.has(t) ||
      wanted.has(t.document) || wanted.has(t.id)));
  };
  const safe=fn=>(...args)=>{try{return fn(...args);}catch(error){try{onError(error);}catch{}}};
  const current=r=>{
    const ctx=ready();
    if(ctx && generation===r.generation && ctx.canvas.scene===r.scene && ctx.game.user===r.user &&
      viewActive() && getView()===r.view && ctx.autoClearTargets!==false && !ctx.targetSelector?.isActive)return ctx;
  };
  function trackTargets(tokens) {
    const ctx=ready();
    if(!ctx || !viewActive() || ctx.autoClearTargets===false || ctx.targetSelector?.isActive)return;
    const r={generation,scene:ctx.canvas.scene,user:ctx.game.user,view:getView(),targets:selected(ctx,tokens)};
    let used=false;
    return safe(()=>{if(!used){used=true;clear(r.targets,current(r));}});
  }
  function nativeSource(activity,token,usage) {
    const ctx=ready();
    if(!ctx || !viewActive() || !usage || typeof usage!=='object' || usage.workflow || usage.cause ||
      usage.midiOptions?.rollAs || usage.consume===false || usage.create===false || !activity?.uuid || records.size>=64 ||
      !token && !localNativeUseEvent(getView(),usage.event))return;
    const controlled=ctx.canvas.tokens?.controlled;
    const source=token?.document??token??(controlled?.length===1?controlled[0].document:null);
    const actor=source?.actor;
    if(!actor || source.parent!==ctx.canvas.scene || actor!==(activity.actor??activity.item?.actor) ||
      !(actor.isOwner || actor.testUserPermission?.(ctx.game.user,'OWNER')===true))return;
    return {generation,source,actor,scene:ctx.canvas.scene,user:ctx.game.user,uuid:activity.uuid,view:getView(),
      auto:ctx.autoClearTargets!==false,targets:selected(ctx)};
  }
  function settle(r) {
    if(!r.accepted || r.cleared || r.roll && !r.rolled)return;
    r.cleared=true;
    const ctx=current(r);
    const card=r.result.message;
    if(!ctx || !r.auto || r.source.actor!==r.actor || ctx.canvas.scene.tokens?.get?.(r.source.id)!==r.source ||
      ctx.game.messages && ctx.game.messages.get(card.id)!==card ||
      !(r.actor.isOwner || r.actor.testUserPermission?.(r.user,'OWNER')===true))return;
    clear(r.targets,ctx);
  }
  // Only an invocation with a finally callback can own a movement lock.
  // preUseActivity alone is not enough: a cancelled dialog has no post hook.
  function nativeUse(activity,token,usage) {
    const r=nativeSource(activity,token,usage);
    if(!r || usages.has(usage))return;
    r.wrapped=true;usages.set(usage,r);records.set(r,r);activeWorkflows.add(r);
    return {finish:safe(result=>{
      if(!records.delete(r))return;
      activeWorkflows.delete(r);usages.delete(usage);
      r.accepted=!!result && result===r.result;
      settle(r);drain(ready());
    })};
  }
  function prepared(usage,derived) {
    const r=usages.get(usage);
    if(r && derived && typeof derived==='object')usages.set(derived,r);
  }
  function templateTargets(activity,tokens) {
    const r=subjects.get(activity),ctx=r && current(r);
    if(!ctx || r.result || r.uuid!==activity.uuid || !tokens)return;
    r.templates=true;r.targets=selected(ctx,tokens);
  }
  const listen = (name,fn) => registrations.push([name,hooks.on(name,(...args)=>{
    try { fn(...args); } catch(error){onError(error);} // Never return false and abort Midi's workflow.
  })]);
  listen("targetToken",(user,token)=>{
    if(user?.id!==getContext().game.user?.id)return;
    revisions.set(token.id,version(token)+1);
  });
  listen("controlToken",(token,controlled)=>{
    const ctx=ready(); if(!ctx || token.document?.parent?.id!==ctx.canvas.scene.id)return;
    // Remember the released source too: core emits release before new control.
    if(!controlled){lastControlled??=token.id;return;}
    const previous=lastControlled; lastControlled=token.id;
    if(!previous || previous===token.id || !ctx.game.user.isGM || !viewActive() || ctx.targetSelector?.isActive)return;
    clear(capture(ctx.game.user.targets??[]),ctx);
  });
  listen('dnd5e.preUseActivity',(activity,usage)=>{
    if(usage?.workflow || usage?.cause)return;
    const r=usages.get(usage)??nativeSource(activity,null,usage);
    if(!r || generation!==r.generation || r.uuid!==activity.uuid || r.actor!==(activity.actor??activity.item?.actor))return;
    usages.set(usage,r);subjects.set(activity,r);
  });
  // Scaling can replace the Activity inside the same prepared item.
  listen('dnd5e.preActivityConsumption',(activity,usage)=>{
    const r=usages.get(usage);
    if(r && r.generation===generation && activity?.uuid===r.uuid && activity.actor===r.actor)
      subjects.set(activity,r);
  });
  listen('dnd5e.postUseActivity',(activity,usage,result)=>{
    const r=usages.get(usage),m=result?.message,f=m?.flags?.dnd5e;
    if(!r || r.result || !r.auto || !current(r) || usage.workflow || usage.cause || usage.subsequentActions===false ||
      chained(activity) || !m?.id || f?.messageType!=='usage' ||
      (m.author?.id??m.author)!==r.user.id || m.speaker?.token!==r.source.id || m.speaker.scene!==r.scene.id ||
      f.activity?.uuid!==r.uuid || activity.uuid!==r.uuid || r.actor!==(activity.actor??activity.item?.actor))return;
    if(usage.create?.measuredTemplate){
      const placed=result.templates?.flat?.();
      if(!r.templates || placed?.length!==(Number(activity.target?.template?.count)||1) ||
        !placed?.every(t=>t?.id && r.scene.templates?.get?.(t.id)===t && !t.hidden &&
          t.flags?.dnd5e?.origin===activity.uuid && (t.author?.id??t.author??t.user?.id??t.user)===r.user.id))return;
    }
    if(!r.templates){
      if(isPointTeleport(activity) || activity.target?.affects?.type==='self')return;
      // dnd5e 5.2.5 snapshots Actor UUIDs on the usage card. A marker
      // selected while a dialog was open belongs to the next operation.
      const ids=new Set((f.targets??[]).map(t=>t.uuid).filter(Boolean));
      r.targets=new Map([...r.targets].filter(([t])=>ids.has(t.actor?.uuid) || ids.has(t.document?.uuid)));
    }
    r.result=result;subjects.set(activity,r);
    r.roll=activity.type==='attack'?'attack':['damage','heal'].includes(activity.type)?'damage':null;
    // Native postUseActivity precedes the automatic attack/damage roll.
    // Wait for the exact prepared clone; cancelled rolls never clear targets.
    if(!r.wrapped)queueMicrotask(safe(()=>{r.accepted=true;settle(r);}));
  });
  for(const [name,kind] of [['dnd5e.postRollAttack','attack'],['dnd5e.rollDamage','damage']])
    listen(name,(rolls,{subject}={})=>{
      const r=subjects.get(subject);
      if(r?.roll!==kind || !rolls?.some?.(d=>d?._evaluated!==false && Number.isFinite(d?.total)))return;
      r.rolled=true;subjects.delete(subject);settle(r);
    });
  const begin = workflow => {
    const ctx=ready(); if(!ctx || !viewActive() || !ownWorkflow(workflow,ctx))return;
    // Movement/workflow ownership is independent of automatic target cleanup.
    // Disabling cleanup must not let WASD move a source during its settlement.
    activeWorkflows.add(workflow);
    if(ctx.autoClearTargets===false)return;
    if(records.has(workflow))return;
    // Bounded local bookkeeping; no workflow, user or target state is stored remotely.
    if(records.size>=64)return;
    records.set(workflow,{workflow,scene:sceneKey(ctx),user:ctx.game.user.id,targets:capture(ctx.game.user.targets??[])});
  };
  // preTargeting can be cancelled before Midi ever starts its state machine.
  // Track only actual Start/Preamble states, so cancelling a use dialog cannot
  // leave a permanent pending lock in this UI.
  listen("midi-qol.preStart",begin);
  listen("midi-qol.prePreambleComplete",workflow=>{
    begin(workflow);
    const record=records.get(workflow); if(!record)return;
    // Template targeting is now finished. Record versions so a later re-target
    // for the next action is not removed when this older workflow completes.
    record.targets=capture(workflow.targets??[]);
  });
  listen("midi-qol.postCleanup",workflow=>{
    activeWorkflows.delete(workflow);
    const record=records.get(workflow); if(!record)return;
    records.delete(workflow);
    const ctx=ready();
    if(!ctx || record.scene!==sceneKey(ctx) || record.user!==ctx.game.user.id)return;
    const author=workflow.chatCard?.author;
    const authorId=typeof author==="string"?author:author?.id;
    // Triggered activity chains run after Cleanup in Midi 13.0.51. Leave their
    // markers for explicit clearing rather than breaking the following activity.
    const chain=chained(workflow.activity);
    if(chain)for(const token of record.targets.keys())deferred.delete(token);
    if(!workflow.aborted && (!authorId || authorId===record.user) && !chain)
      clear(record.targets,ctx);
    drain(ctx);
  });
  listen("midi-qol.preAbort",workflow=>{activeWorkflows.delete(workflow);records.delete(workflow);drain(ready());});
  listen("canvasTearDown",reset);
  listen("canvasReady",reset);
  const socket=getContext().game?.socket;
  socket?.on?.('disconnect',reset);
  const track=safe(trackTargets);
  return {nativeUse:safe(nativeUse),prepared:safe(prepared),templateTargets:safe(templateTargets),
    trackTargets:tokens=>track(tokens)??(()=>{}),
    get busy(){ready();return activeWorkflows.size>0;},
    dispose(){for(const [name,id] of registrations)hooks.off(name,id);socket?.off?.('disconnect',reset);reset();}};
}
