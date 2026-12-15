import { SPELL_CATALOG, normalizeSpellAlias } from "./spell-catalog.js";
import { bindHudDock } from "./hud-dock.js";
import { isolatePanel } from "./input.js";

// Explicit spell policies, never the shared visual "teleport" effect. Native
// activities/macros own resources, saves, allies, concentration and GM approval.
// A scene coordinate is not a valid substitute for a planar/circle destination.
export const TELEPORT_POLICIES = Object.freeze({
  'misty-step': { mode: 'point', name: '迷踪步', guidance: '标准迷踪步自动提供三维落点预览；已有传送宏时按原生落点流程完成，30 尺范围与可见性仍须满足。', review: false },
  'dimension-door': { mode: 'point', name: '任意门', guidance: '按原生流程指定 500 尺内的位置（可描述方向与距离），并确认自愿同行者；不可用落点的失败与伤害交给原生规则或 GM。无需把目的地限制为可见位置。', review: true },
  'far-step': { mode: 'point', name: '渺远步', guidance: '按原生流程选择 60 尺内可见的未占据位置；维持专注及后续奖励动作由原生活动管理。再次传送请使用已有后续动作，不要重复消耗法术位施放。', review: true },
  'thunder-step': { mode: 'point', name: '雷霆步', guidance: '按原生流程选择 90 尺内可见的未占据位置并确认自愿同行者；原地雷鸣范围、豁免和伤害结算完成后，由原生传送流程或 GM 移动。', review: true },
  'vortex-warp': { mode: 'point', name: '涡旋翘曲', guidance: '先完成原生目标选择、自愿放弃豁免或体质豁免，再选择法术范围内可见且能支撑目标的未占据位置。目标与落点都受施法范围约束；不能直接移动施法者或跳过 GM 权限。', review: true },
  'teleportation-circle': { mode: 'destination', name: '传送法阵', guidance: '按原生流程或由 GM 确认已知的同位面永久法阵、施法时间与材料；目的地是法阵标识，不能用当前场景任意点替代。', review: true },
  'teleport': { mode: 'destination', name: '传送术', guidance: '由原生流程或 GM 确认同位面目的地、目标和熟悉度，并结算传送结果表；当前场景落点预览不能保证精确到达。', review: true },
  'plane-shift': { mode: 'destination', name: '异界传送', guidance: '由原生流程或 GM 确认目的位面、材料及同行者；攻击用法还须完成命中与豁免。不能转换成同场景移动。', review: true },
  'gate': { mode: 'destination', name: '异界之门', guidance: '由原生流程或 GM 确认另一位面的门户目的地、专注与可能的生物召来；三维界面不会自行创建跨位面传送或移动目标。', review: true },
  'word-of-recall': { mode: 'destination', name: '回返真言', guidance: '由原生流程或 GM 确认预先指定的圣所及自愿同行者；不要用附近任意点代替圣所。', review: true },
  'transport-via-plants': { mode: 'destination', name: '植物传送', guidance: '由原生流程或 GM 确认两端植物、同位面目的地及通道持续时间；通过通道的生物按原生规则处理。', review: true },
  'tree-stride': { mode: 'point', name: '树跃术', guidance: '由原生流程或 GM 确认同种且足够大的树木、500 尺范围、专注和每回合限制；任意空地不是有效目的地。', review: true },
  'blink': { mode: 'transition', name: '闪现术', guidance: '回合末掷骰、以太位面状态与返回位置由原生流程或 GM 管理，施法卡不等于立即传送。', review: true },
  'banishment': { mode: 'transition', name: '放逐术', guidance: '豁免、专注、目标位面与返回由原生流程或 GM 管理；不以同场景移动代替放逐。', review: true },
  'etherealness': { mode: 'transition', name: '以太化', guidance: '以太位面、持续时间和返回由原生流程或 GM 管理；三维显示不改变位面或目标权限。', review: true },
  'astral-projection': { mode: 'transition', name: '星界投射', guidance: '身体、星界形态、目标及返回由原生流程或 GM 管理；不复制棋子或直接跨场景移动。', review: true }
});
const identifiers = new Set(Object.keys(TELEPORT_POLICIES)), names = new Map();
for (const [id, policy] of Object.entries(TELEPORT_POLICIES)) {
  names.set(normalizeSpellAlias(policy.name), id);
  names.set(normalizeSpellAlias(id.replaceAll('-', ' ')), id);
}
for (const spell of SPELL_CATALOG) {
  if (!identifiers.has(spell.identifier)) continue;
  for (const name of [spell.canonicalName, ...spell.aliases]) names.set(normalizeSpellAlias(name), spell.identifier);
}
export function nativeTeleportPolicy(activity) {
  const item = activity?.item;
  if (item?.type !== 'spell') return null;
  const identifier = typeof item.system?.identifier === 'string' ? item.system.identifier.trim().toLowerCase() : '';
  const id = identifier || names.get(normalizeSpellAlias(item.name));
  return TELEPORT_POLICIES[id] ? { identifier: id, ...TELEPORT_POLICIES[id] } : null;
}
export function nativePointSpell(activity) {
  const policy = nativeTeleportPolicy(activity);
  return policy && policy.mode !== 'transition' ? policy.identifier : null;
}

// An owned Item on a GM client may be executing on behalf of another player.
// Require the real local input object carried by Foundry/HUDs, not a serialized
// event, a workflow author guess, or an unrelated recent click timestamp.
export function localNativeUseEvent(view, event) {
  const EventClass = view?.root?.ownerDocument?.defaultView?.Event;
  const native = event?.originalEvent ?? event;
  return typeof EventClass === "function" && native instanceof EventClass && native.isTrusted === true
    && ["click", "dblclick", "pointerup", "mouseup", "keydown", "keyup", "contextmenu"].includes(native.type);
}

const guidance = "三维已暂时让出原生二维棋盘。请继续原有施法流程；出现落点提示时在二维地图选点，按原生提示确认或取消。";
const limitation = "若原生只生成施法卡而没有选点，此活动未提供可用的自动传送，请由 GM 按原生规则处理位置；不要重复施放。";

/** Keep the same Three view/camera and temporarily release its presentation.
 * No native canvas listeners, workflow state, documents, permissions, resource
 * consumption or Token coordinates are changed here.
 */
export function pauseThreeForNativePoint(view, context, {
  onReturn, initialMessage = guidance, onInvalidated = () => {}, dock = bindHudDock, isolate = isolatePanel
} = {}) {
  const root = view.root, doc = root?.ownerDocument;
  if (!root?.isConnected || typeof view.windowControls?.suspend !== "function") return null;
  const body = doc.body, header = root.querySelector(".fvtt3d-header");
  const wasOpen = body.classList.contains("fvtt3d-open"), hudVisible = view.releaseHudDock?.visible === true;
  let finished = false, observer, resumeWindow, releaseNotice;
  let releasedHud = false, releasedPanel = false;
  const notice = doc.createElement("div");
  notice.className = "fvtt3d-native-point-notice";
  notice.setAttribute("role", "status");
  notice.setAttribute("aria-live", "polite");
  const message = doc.createElement("div"), hint = doc.createElement("div"), back = doc.createElement("button");
  message.textContent = initialMessage; hint.textContent = limitation;
  back.type = "button"; back.textContent = "返回三维（不取消施法）";
  const returnToThree = event => { event.preventDefault(); event.stopPropagation(); onReturn?.(); };
  const stopRelease = event => event.stopPropagation();
  const releaseEvents = ["pointerup", "mouseup", "mousedown", "touchend"];
  const board = context.canvas?.app?.view ?? doc.getElementById("board");
  const contextLost = () => { if (!finished) onInvalidated(); };
  const restore = ({ focus = false } = {}) => {
    if (finished) return;
    finished = true; observer?.disconnect(); releaseNotice?.();
    for (const type of releaseEvents) notice.removeEventListener(type, stopRelease);
    view.renderer?.domElement?.removeEventListener("webglcontextlost", contextLost);
    back.removeEventListener("click", returnToThree); notice.remove();
    resumeWindow?.();
    if (view.closed || view.failed || !root.isConnected) return;
    if (wasOpen) body.classList.add("fvtt3d-open");
    if (releasedPanel) view.releasePanelIsolation = isolate(root);
    if (releasedHud) {
      if (view.bindHudDock) view.bindHudDock(dock);
      else view.releaseHudDock = dock(root, header, { toggle: view.lowerHudToggle });
      view.releaseHudDock.setVisible?.(hudVisible, { persist: false });
    }
    view.cameraKeyboard?.clear(); view.resize?.();
    // Automatic completion must not steal focus from an open native form.
    if (focus || doc.activeElement === body || doc.activeElement === board) view.stage?.focus?.({ preventScroll: true });
  };
  try {
    view.cameraKeyboard?.clear(); view.tap?.cancel(); view.rightTap?.cancel();
    releasedHud = true; view.releaseHudDock?.();
    releasedPanel = true; view.releasePanelIsolation?.();
    resumeWindow = view.windowControls.suspend();
    body.classList.remove("fvtt3d-open");
    const hudClosing = view.nativeTokenHud?.close();
    hudClosing?.catch?.(contextLost);
    back.addEventListener("click", returnToThree);
    notice.append(message, hint, back); body.append(notice);
    // Stop bubbling activation/release events from our own UI. Arbitrary
    // third-party document-capture listeners remain outside this guarantee.
    releaseNotice = isolate(notice);
    for (const type of releaseEvents) notice.addEventListener(type, stopRelease);
    if (root.contains(doc.activeElement)) doc.activeElement?.blur?.();
    board?.focus?.({ preventScroll: true });
    view.renderer?.domElement?.addEventListener("webglcontextlost", contextLost);
    if (doc.defaultView.MutationObserver) {
      observer = new doc.defaultView.MutationObserver(() => {
        if (!finished && (!root.isConnected || view.closed || view.failed)) onInvalidated();
      });
      observer.observe(body, { childList: true });
    }
    return { setMessage(value) { if (!finished) message.textContent = value; }, restore };
  } catch (error) {
    // Roll back a partial UI setup without retrying or aborting native use.
    try { restore(); } catch { /* Preserve the original error. */ }
    throw error;
  }
}

/** Observe actual local activity hooks. Hooks never return false, restart use,
 * choose a destination or resolve/reject a native workflow. Midi's postCleanup
 * and preAbort are verified in 13.0.51; early dialog cancellation and arbitrary
 * macro/GM tasks have no universal completion signal, so keep an explicit
 * return control instead of guessing from a timeout or a chat card.
 */
export function installNativePointFallback({ hooks, getContext, getView,
  pause = pauseThreeForNativePoint, handledByAssistant = () => false, onInvalidated = () => {}, onError = () => {}
}) {
  const registrations = [], records = new Map(), dismissed = new WeakSet();
  let session = null, disposed = false;
  const listen = (name, callback) => registrations.push([name, hooks.on(name, (...args) => {
    try { callback(...args); } catch (error) { onError(error); }
  })]);
  function restore({ focus = false } = {}) {
    if (!session) return false;
    const current = session; session = null;
    for (const key of records.keys()) if (typeof key === "object") dismissed.add(key);
    records.clear();
    current.presentation?.restore({ focus });
    return true;
  }
  function invalidate() {
    if (!session) return;
    // Close a lost/changed view before restoring any presentation. A delayed
    // macro callback must never resurrect it or take over a newly opened view.
    onInvalidated(session.view);
    restore();
  }
  function openSession(view, context, activity) {
    const ticket = { view, scene: context.canvas.scene, user: context.game.user.id, presentation: null };
    session = ticket;
    try {
      const policy = nativeTeleportPolicy(activity);
      ticket.presentation = pause(view, context, {
        initialMessage: policy ? `${policy.name}：${policy.guidance} ${guidance}` : guidance,
        onReturn: () => { if (session === ticket) restore({ focus: true }); },
        onInvalidated: () => { if (session === ticket) invalidate(); }
      });
      if (!ticket.presentation) { if (session === ticket) session = null; return false; }
      return true;
    } catch (error) { if (session === ticket) session = null; throw error; }
  }
  function begin(activity, workflow = null, event = null, explicit = false) {
    if (disposed || handledByAssistant(activity) || (workflow && dismissed.has(workflow))) return;
    const context = getContext(), view = getView(), item = activity?.item, user = context.game?.user;
    if (!view || view.closed || view.failed || (!session && view.windowControls?.collapsed)
      || view.templatePlacement || !context.canvas?.ready || !context.canvas.scene
      || context.game?.ready !== true || context.game.socket?.connected !== true || !user
      || item?.isOwner !== true || activity.canUse !== true || !nativePointSpell(activity)) return;
    const actor = activity.actor ?? item.actor;
    if (!actor || (!user.isGM && actor.testUserPermission?.(user, "OWNER") !== true)) return;
    if (workflow?.token?.document?.parent && workflow.token.document.parent !== context.canvas.scene) return;
    if (session && (session.view !== view || session.scene !== context.canvas.scene || session.user !== user.id)) {
      invalidate(); return;
    }
    const activityKey = activity.uuid;
    if (typeof activityKey !== "string" || !activityKey || records.size >= 32) return;
    const explicitRecord = records.get(activityKey);
    if (!explicit && !localNativeUseEvent(view, event) && explicitRecord?.explicit !== true) return;
    if (!workflow && [...records.values()].some(record => record.activityKey === activityKey)) return;
    const key = workflow ?? activityKey;
    if (records.has(key)) return;
    if (!session && !openSession(view, context, activity)) return;
    if (workflow && explicitRecord?.explicit) records.delete(activityKey);
    records.set(key, { activityKey, workflow, explicit, policy: nativeTeleportPolicy(activity) });
  }
  function finish(workflow, { aborted = false } = {}) {
    if (!session || !records.has(workflow)) return;
    const context = getContext();
    if (getView() !== session.view || context.canvas?.scene !== session.scene || context.game?.user?.id !== session.user
      || context.game?.socket?.connected !== true) { invalidate(); return; }
    // Midi starts triggered activity chains after Cleanup. Do not obscure a
    // later picker or a pending GM approval by restoring at the first link.
    if (!aborted && workflow.activity?.midiProperties?.triggeredActivityId) {
      session.presentation.setMessage("本段施法已结算，后续原生活动可能仍在等待；完成原生操作后可返回三维。");
      return;
    }
    const policy = records.get(workflow)?.policy;
    if (!aborted && policy?.review) {
      session.presentation.setMessage(`${policy.name}的原生施法已结算。${policy.guidance} 若落点、同行者或 GM 确认仍在等待，请完成后再返回三维；不要重复施放。`);
      return;
    }
    records.delete(workflow); dismissed.add(workflow);
    if (!records.size) restore();
  }
  listen("midi-qol.preTargetingV2", ({ workflow, usage } = {}) => begin(workflow?.activity, workflow, usage?.event));
  listen("dnd5e.preUseActivity", (activity, config) => begin(activity, config?.workflow, config?.event));
  listen("midi-qol.postCleanup", workflow => finish(workflow));
  listen("midi-qol.preAbort", workflow => finish(workflow, { aborted: true }));
  listen("dnd5e.postUseActivity", (activity, config) => {
    if (!config?.workflow && records.has(activity?.uuid)) {
      const policy = nativeTeleportPolicy(activity);
      session?.presentation.setMessage(`${policy?.name ?? '原生施法'}已处理。${policy?.guidance ?? ''} 若仍有落点选择或 GM 确认，请先完成；随后点击返回三维，不要重复施放。`);
    }
  });
  listen("canvasTearDown", invalidate);
  const socket = getContext().game?.socket;
  socket?.on?.("disconnect", invalidate);
  return {
    get active() { return Boolean(session); },
    // Called only by this module's already-authorized Activity action after its
    // fresh Token/Actor checks, before the one and only native Activity.use.
    beginExplicit(activity) { try { begin(activity, null, null, true); } catch (error) { onError(error); } },
    openNativeView() {
      if (disposed || session) return;
      try {
        const view = getView(), context = getContext();
        if (!view || view.closed || view.failed || view.templatePlacement || view.windowControls?.collapsed
          || context.canvas?.ready !== true || !context.canvas.scene || !context.game?.user
          || context.game.socket?.connected !== true) return;
        openSession(view, context);
      } catch (error) { onError(error); }
    },
    restore: () => restore({ focus: true }),
    reset: () => restore(),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [name, id] of registrations) hooks.off(name, id);
      socket?.off?.("disconnect", invalidate);
      restore();
    }
  };
}

