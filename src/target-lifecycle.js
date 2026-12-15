import {sceneKey} from "./actions.js";

// Only clear native user target markers. Workflow targets, rolls, templates,
// Actor documents and damage cards are never changed by this policy.
export function installTargetLifecycle({hooks, getContext, getView, onError = () => {}}) {
  const records = new Map(), activeWorkflows = new Set(), revisions = new Map(), deferred = new Map(), registrations = [];
  let lastControlled = null, currentScene = null;
  const viewActive = () => { const v=getView(); return v && !v.closed && !v.failed && !v.windowControls?.collapsed; };
  const reset = () => { records.clear(); activeWorkflows.clear(); revisions.clear(); deferred.clear(); lastControlled=null; currentScene=null; };
  const ready = () => {
    const ctx=getContext(), key=sceneKey(ctx);
    if(currentScene!==key){reset();currentScene=key;}
    return ctx.game?.ready && ctx.game.socket?.connected && ctx.canvas?.ready ? ctx : null;
  };
  const version = token => revisions.get(token.id)??0;
  const capture = targets => new Map([...targets].map(token=>[token,{version:version(token)}]));
  const ownWorkflow = (workflow,ctx) => workflow?.token?.document?.parent?.id===ctx.canvas.scene.id
    && workflow.token.controlled===true && workflow.token.actor?.isOwner===true;
  const protectedTarget = token => [...records.values()].some(r=>r.targets.has(token) || r.workflow.targets?.has(token));
  const clear = (targets,ctx) => {
    if(!ctx || ctx.targetSelector?.isActive)return;
    for(const [token,entry] of targets){
      if(!ctx.game.user.targets?.has(token) || version(token)!==entry.version)continue;
      if(protectedTarget(token)){deferred.set(token,entry);continue;}
      if(token.document?.parent?.id!==ctx.canvas.scene.id)continue;
      token.setTarget(false,{user:ctx.game.user,releaseOthers:false});
    }
  };
  const drain = ctx => {
    const pending=new Map(deferred); deferred.clear(); clear(pending,ctx);
  };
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
    const chain=workflow.activity?.midiProperties?.triggeredActivityId;
    if(chain)for(const token of record.targets.keys())deferred.delete(token);
    if(!workflow.aborted && (!authorId || authorId===record.user) && !chain)
      clear(record.targets,ctx);
    drain(ctx);
  });
  listen("midi-qol.preAbort",workflow=>{activeWorkflows.delete(workflow);records.delete(workflow);drain(ready());});
  listen("canvasTearDown",reset);
  listen("canvasReady",reset);
  return {get busy(){ready();return activeWorkflows.size>0;},dispose(){for(const [name,id] of registrations)hooks.off(name,id);reset();}};
}
