import { bladeOf } from './manifested-weapon.js';
import { supportedMajor } from './runtime-version.js';
import { sceneKey, tokenCapabilities } from './actions.js';
import { isPointTeleport, landingView, localNativeUseEvent } from './native-point-targeting.js';

// Local presentation only. D&D5e 5 use resolves on cancelled dialogs;
// Midi 13.0.51 use may resolve while its workflow is suspended. Consequently
// postPreambleComplete releases an ordinary Midi cast after targeting validation. No timeout, socket or rule mutation.
export function installCastingLifecycle({ hooks, getContext, getView, config = globalThis.CONFIG, onError = () => {}, onTransition = () => {}, publisher = null, handlesLanding = () => false }) {
  const records = new Set(), usageRecords = new WeakMap(), itemRecords = new WeakMap(), workflows = new WeakMap();
  const messages = new Map(), registrations = [], patches = [], entering=new WeakSet();
  let serial = 0, disposed = false;
  const safe = fn => (...args) => { try { return fn(...args); } catch (e) { try { onError(e); } catch {} } };
  const listen = (name, fn) => registrations.push([name, hooks.on(name, safe((...args) => { fn(...args); }))]);
  const valid = r => { try {
    const ctx = getContext(), view = getView();
    return !disposed && view === r.view && !view?.closed && !view?.failed
      && ctx.game?.user?.id === r.user && sceneKey(ctx) === r.sceneKey
      && ctx.canvas?.scene?.tokens?.get?.(r.token.id) === r.token && r.token.actor === r.actor
      && tokenCapabilities(ctx, r.token).canUseActivities;
    } catch { return false; }
  };
  const end = (r, success) => {
    if (!r || (!records.has(r) && !(success === false && r.phase === 'released'))) return;
    const allowed = valid(r); records.delete(r); r.ended = true; r.phase = success && allowed ? 'released' : 'canceled';
    safe(() => r.view?.[success && allowed ? 'finishCasting' : 'cancelCasting']?.(r))();
    safe(() => publisher?.end?.(r))();
    safe(() => onTransition({ id: r.id, phase: r.phase, messageIds: [...messages].filter(([, value]) => value === r).map(([id]) => id) }))();
  };
  const sync = () => { for (const r of records) if (!valid(r)) end(r, false); };
  const reset = () => { for (const r of [...records]) end(r, false); messages.clear(); };
  function start(activity, token) {
    const ctx = getContext(), view = getView();
    if (activity?.item?.type !== 'spell' || !view || view.closed || view.failed || records.size >= 64) return null;
    // Native attack activities for an already formed blade have a real
    // weapon stroke. A casting lifecycle would consume that roll's motion.
    if (activity.type==='attack' && bladeOf(activity.item,activity)) return null;
    if (!token || token.actor !== (activity.actor ?? activity.item.actor) || !tokenCapabilities(ctx, token).canUseActivities) return null;
    const sourceKey = `${sceneKey(ctx)}/${token.id}`;
    // A single body cannot hold two casts. The older native workflow continues,
    // but its later completion must never release the newer body's pose.
    for (const old of [...records]) if (old.sourceKey === sourceKey) end(old, false);
    const r = { id: `local-cast:${++serial}`, sceneKey: sceneKey(ctx), sourceKey, token, actor: token.actor,
      user: ctx.game.user.id, activity, activityUuid: activity.uuid, view, workflow: null, landing: false };
    safe(() => publisher?.start?.(r))();
    if (view.beginCasting?.(r) === false) { r.phase = 'canceled'; safe(() => publisher?.end?.(r))(); return null; }
    records.add(r); return r;
  }
  const bindWorkflow = (r, workflow) => {
    if (!r || !workflow || r.ended) return;
    if (workflow.token?.document !== r.token || workflow.activity?.uuid !== r.activityUuid) { end(r, false); return; }
    r.workflow = workflow; workflows.set(workflow, r);
  };
  function bindMessage(r, message) {
    if (!r || !message?.id || message.speaker?.token !== r.token.id || message.speaker?.scene !== r.token.parent?.id
      || (typeof message.author === 'string' ? message.author : message.author?.id) !== r.user) return;
    messages.set(message.id, r);
    safe(() => publisher?.bind?.(r, message))();
    if (messages.size > 256) messages.delete(messages.keys().next().value);
  }
  async function invoke(activity, args, original, explicitToken, aimed=false) {
    const usage = args[0] ?? {}, message = args[2] ?? {};
    if (typeof usage !== 'object') return original.apply(activity, args);
    // Nested overrides preserve the same invocation, never create another cast.
    if (entering.has(usage) || usageRecords.get(usage)?.entering) return original.apply(activity, args);
    let token = explicitToken;
    safe(() => { if (!token && localNativeUseEvent(getView(), usage.event)) {
      const ctx = getContext(), speaker = message.data?.speaker;
      if (speaker?.token && speaker.scene === ctx.canvas?.scene?.id) token = ctx.canvas.scene.tokens.get(speaker.token);
      else {
        const controlled = ctx.canvas?.tokens?.controlled ?? [];
        if (controlled.length === 1) token = controlled[0].document;
      }
    }
    })();
    if (!aimed && token && !isPointTeleport(activity) && !usage.workflow && !usage.cause && !usage.midiOptions?.rollAs
      && usage.consume!==false && usage.consume?.resources!==false && usage.consume?.spellSlot!==false
      && usage.create!==false && usage.create?.message!==false && message.create!==false && !usage.fvtt3dAim
      && localNativeUseEvent(getView(),usage.event)) {
      const controls=getView()?.attackControls;
      const routed=controls?.useWeapon?.(activity,token,usage) ?? controls?.aimSpell?.(activity,token,options=>{
        const config={...usage,...options,create:options.create?{...usage.create,...options.create}:usage.create};
        return invoke(activity,[config,...args.slice(1)],original,token,true);
      });
      if (routed) return routed;
    }
    const ticket=getContext().targetPolicy?.nativeUse?.(activity,token,usage);
    let result;
    const r = safe(start)(activity, token);
    if (!r) {
      try {
        entering.add(usage);
        let pending;
        try { pending=original.apply(activity,[usage,...args.slice(1)]); }
        finally { entering.delete(usage); }
        result=await pending;
        return result;
      }
      finally {ticket?.finish(result);}
    }
    usageRecords.set(usage, r); itemRecords.set(activity.item, r);
    // Supply an otherwise omitted usage object so clone/config hooks can bind it.
    const forwarded = [...args]; forwarded[0] = usage; forwarded[2] = message;
    safe(() => publisher?.prepareMessage?.(r, message))();
    try {
      r.entering = true;
      let pending;
      try { pending = original.apply(activity, forwarded); } finally { r.entering = false; }
      result = await pending;
      safe(bindWorkflow)(r, usage.workflow);
      if (!result || r.workflow?.aborted) end(r, false);
      else if (!r.workflow && !r.landing) end(r, true);
      return result;
    } catch (error) { end(r, false); throw error; }
    finally { ticket?.finish(result); if (usageRecords.get(usage) === r) usageRecords.delete(usage); }
  }
  listen('midi-qol.preTargetingV2', ({ workflow, usage } = {}) => bindWorkflow(usageRecords.get(usage), workflow));
  listen('dnd5e.preUseActivity', (activity, usage, dialog, messageConfig) => {
    const r = usageRecords.get(usage) ?? workflows.get(usage?.workflow);
    if (!r) return;
    itemRecords.set(activity.item, r); bindWorkflow(r, usage.workflow);
    // This is the real post-clone message config, before native roll-mode application.
    safe(() => publisher?.prepareMessage?.(r, messageConfig))();
  });
  listen('dnd5e.postCreateUsageMessage', (activity, message) => bindMessage(itemRecords.get(activity.item), message));
  listen('dnd5e.postUseActivity', (activity, usage, results) => {
    const r = usageRecords.get(usage) ?? workflows.get(usage?.workflow) ?? itemRecords.get(activity.item);
    bindMessage(r, results?.message);
    if (r && usage?.create?.measuredTemplate === true && Array.isArray(results?.templates) && !results.templates.length) end(r, false);
  });
  listen('midi-qol.preAbort', workflow => end(workflows.get(workflow), false));
  listen('midi-qol.postPreambleComplete', workflow => { const r = workflows.get(workflow); if (r && !r.landing) end(r, workflow.aborted !== true); });
  listen('midi-qol.postCleanup', workflow => {
    const r = workflows.get(workflow);
    if (r && !r.landing) end(r, workflow.aborted !== true && workflow.itemUseComplete === true);
  });
  for (const name of ['canvasTearDown', 'canvasReady']) listen(name, reset);
  for (const name of ['updateActor', 'deleteActor', 'updateToken', 'deleteToken', 'updateUser', 'pauseGame', 'refreshToken']) listen(name, sync);
  const socket = getContext().game?.socket; socket?.on?.('disconnect', reset);
  // Patch the configured concrete classes, not a guessed global prototype.
  // Restore only our own descriptor: never overwrite a later module wrapper.
  const prototypes = new Set(Object.values(config?.DND5E?.activityTypes ?? {}).map(t => t.documentClass?.prototype).filter(Boolean));
  const supported = [...prototypes].some(proto => typeof proto.use === 'function') && supportedMajor(getContext().game?.system?.version, 5);
  if (supported) for (const proto of prototypes) {
    for (const method of ['use', '_prepareUsageConfig']) {
      const original = proto[method]; if (typeof original !== 'function') continue;
      const descriptor = Object.getOwnPropertyDescriptor(proto, method);
      const wrapped = method === 'use' ? function(...args) { return invoke(this, args, original); }
      : function(usage) {
        const result=original.call(this,usage),r=usageRecords.get(usage);
        if (result && typeof result==='object') {
          getContext().targetPolicy?.prepared?.(usage,result);
          if (r) {usageRecords.set(result,r);itemRecords.set(this.item,r);}
        }
        return result;
      };
      try { Object.defineProperty(proto, method, { configurable: true, writable: true, value: wrapped }); } catch (error) { safe(() => onError(error))(); continue; }
      patches.push(() => { if (proto[method] === wrapped) { if (descriptor) Object.defineProperty(proto, method, descriptor); else delete proto[method]; } });
    }
  }
  // BG3 asks for creature targets before Item.use. A single eligible spell
  // already acquires its targets from the same board as a native hotbar click.
  // Leave ambiguous choices, external automation and all 2D targeting intact.
  const boundRules = new WeakSet();
  function bindTargeting() {
    const rules = getContext().targetSelector?.adapter?.targetingRules;
    if (!supported || typeof rules?.needsTargeting !== 'function' || boundRules.has(rules)) return;
    const original = rules.needsTargeting;
    function needsTargeting(options) {
      const skip = safe(() => {
        const view = landingView(getView()), item = options?.item;
        if (!view || !item?.isOwner || item.system.activities?.size !== 1) return false;
        const activity = item.system.activities.values().next().value;
        if (!activity?.canUse || activity.visible === false || (options.activity && options.activity !== activity)) return false;
        const controlled = getContext().canvas?.tokens?.controlled;
        if (controlled?.length !== 1 || controlled[0].document.actor !== item.actor) return false;
        return isPointTeleport(activity) ? handlesLanding(activity)
          : view.attackControls?.canAimSpell?.(activity, controlled[0].document);
      })();
      return skip ? false : original.apply(this, arguments);
    }
    rules.needsTargeting = needsTargeting;
    boundRules.add(rules);
    patches.push(() => { if (rules.needsTargeting === needsTargeting) rules.needsTargeting = original; });
  }
  if (supported) {
    safe(bindTargeting)();
    listen('bg3HudReady', bindTargeting);
  }
  return {
    supported, sync, reset,
    useActivity(activity, token, usage, dialog, message) { return supported ? invoke(activity, [usage, dialog, message], activity.use, token) : activity.use(usage, dialog, message); },
    // Called by the exact local landing ticket, after native use and before
    // Midi cleanup. The ticket owns completion; resources remain native.
    landingPending(activity, usage, message) {
      const r = workflows.get(usage?.workflow) ?? usageRecords.get(usage) ?? itemRecords.get(activity?.item);
      if (!r || r.ended) return null;
      bindMessage(r, message); r.landing = true;
      let settled = false;
      return success => { if (settled) return; settled = true; end(r, success === true); };
    },
    shouldDeferCombatMessage(message) {
      const known = messages.get(message?.flags?.dnd5e?.originatingMessage ?? message?.id);
      if (known) return known.phase !== 'released';
      const ctx = getContext();
      const author = typeof message?.author === 'string' ? message.author : message?.author?.id;
      return author === ctx.game?.user?.id && [...records].some(r => valid(r)
        && message.speaker?.scene === r.token.parent?.id && message.speaker?.token === r.token.id
        && message.flags?.dnd5e?.activity?.uuid === r.activityUuid);
    },
    decorateCombatEvent(event, message) {
      const r = messages.get(message?.flags?.dnd5e?.originatingMessage ?? message?.id);
      return r && r.sourceKey === event.sourceKey && r.sceneKey === event.sceneKey
        ? { ...event, castingId: r.id, motion: null } : event;
    },
    dispose() { reset(); disposed = true; for (const [name,id] of registrations) hooks.off(name,id); for (const restore of patches.reverse()) restore(); socket?.off?.('disconnect', reset); }
  };
}
