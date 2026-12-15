import { Vector3 } from "three";
import { sceneKey, tokenCapabilities } from "./actions.js";

const HUD_CLASS = "fvtt3d-native-token-hud";
const VARIABLES = ["--fvtt3d-token-hud-left", "--fvtt3d-token-hud-top", "--fvtt3d-token-hud-width", "--fvtt3d-token-hud-height"];

/** Project the displayed miniature, not a future document destination. */
export function projectTokenHud(view, key) {
  const token = view.snapshot?.tokens.find(token => token.key === key);
  const position = view.meshes?.get(key)?.group?.position;
  const rect = view.renderer?.domElement?.getBoundingClientRect();
  if (!token || !position || !rect || rect.width <= 0 || rect.height <= 0 || !view.camera) return null;
  const points = [];
  for (const dx of [-token.width / 2, token.width / 2]) {
    for (const dz of [-token.depth / 2, token.depth / 2]) {
      for (const dy of [0, 1.5]) points.push(new Vector3(position.x + dx, position.y + dy, position.z + dz).project(view.camera));
    }
  }
  if (points.some(point => ![point.x, point.y, point.z].every(Number.isFinite) || point.z < -1 || point.z > 1)) return null;
  const xs = points.map(point => rect.left + (point.x + 1) * rect.width / 2);
  const ys = points.map(point => rect.top + (1 - point.y) * rect.height / 2);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  if (x < rect.left || x > rect.left + rect.width || y < rect.top || y > rect.top + rect.height) return null;
  // Keep native side controls usable at distant zoom, and within the board at
  // close zoom. These are HUD layout dimensions, never Token dimensions.
  const width = Math.min(Math.max(80, Math.max(...xs) - Math.min(...xs)), Math.max(80, rect.width - 140), 240);
  const height = Math.min(Math.max(120, Math.max(...ys) - Math.min(...ys)), Math.max(120, rect.height - 90), 260);
  const clamp = (value, min, max) => max < min ? (min + max) / 2 : Math.max(min, Math.min(max, value));
  return { left: clamp(x - width / 2, rect.left + 64, rect.left + rect.width - width - 64),
    top: clamp(y - height / 2, rect.top + 40, rect.top + rect.height - height - 40), width, height };
}

/** Temporarily present the real Foundry v13 TokenHUD over the 3D board.
 * No cloned controls, fabricated hooks, document writes, permission overrides,
 * or patches to native methods. Foundry still owns rendering and every action.
 */
export function createNativeTokenHud(view, {
  getContext = () => null, hooks = globalThis.Hooks,
  project = key => projectTokenHud(view, key), onError = () => {}
} = {}) {
  const doc = view.root.ownerDocument;
  const portal = doc.createElement("div");
  portal.className = "fvtt3d-token-hud-portal";
  portal.hidden = true;
  doc.body.append(portal);
  let disposed = false, request = null, lease = null, queue = Promise.resolve();
  const removers = [];
  const listen = (target, event, callback, options) => {
    target?.addEventListener?.(event, callback, options);
    return () => target?.removeEventListener?.(event, callback, options);
  };
  const available = () => !disposed && !view.closed && !view.failed && !doc.hidden
    && view.root.isConnected && !view.windowControls?.collapsed && !view.templatePlacement
    && !view.targetMode && !view.snapshot?.targetSelectorActive;
  const current = ticket => ticket === request && available() && view.key === ticket.sceneKey
    && view.snapshot?.key === ticket.sceneKey && view.selectedKey === ticket.key
    && (view.selectionGeneration ?? 0) === ticket.generation;
  function resolve(ticket) {
    if (!current(ticket)) return null;
    try {
      const token = view.snapshot.tokens.find(token => token.key === ticket.key);
      const context = getContext();
      if (!token?.actions?.canControl || !context || sceneKey(context) !== ticket.sceneKey) return null;
      const object = context.canvas?.tokens?.get?.(token.id);
      const document = context.canvas?.scene?.tokens?.get?.(token.id);
      const hud = context.canvas?.tokens?.hud;
      if (!object || object.document !== document || object.scene !== context.canvas.scene
        || object.controlled !== true || !tokenCapabilities(context, document).canControl
        || object.can?.(context.game.user, "HUD") !== true
        || typeof hud?.bind !== "function" || typeof hud?.close !== "function" || typeof hud?.render !== "function") return null;
      return { object, hud };
    } catch { return null; }
  }
  const enqueue = work => {
    const result = queue.then(work);
    queue = result.catch(error => { if (!disposed) onError(error); });
    return queue;
  };
  function restorePresentation(active) {
    for (const remove of active.listeners.splice(0)) remove();
    const saved = active.saved;
    if (!saved) return;
    const { node, parent, next, hadClass, variables } = saved;
    if (!hadClass) node.classList.remove(HUD_CLASS);
    for (const [name, value, priority] of variables) {
      if (value) node.style.setProperty(name, value, priority);
      else node.style.removeProperty(name);
    }
    // Never resurrect a node which Foundry has removed while closing.
    if (node.parentNode === portal) {
      const destination = parent?.isConnected ? parent : doc.getElementById("hud");
      if (destination) destination.insertBefore(node, next?.parentNode === destination ? next : null);
      else node.remove();
    }
    active.saved = null;
    portal.hidden = true;
  }
  async function release(active = lease) {
    if (!active) return;
    if (lease === active) lease = null;
    portal.hidden = true;
    try {
      // A queued native rebind may not have changed hud.object yet. Flush
      // already queued renders through the public, non-forcing render API,
      // then check ownership again before requesting close. No private queue
      // access, object rebinding, or forced reopening is involved.
      if (active.hud.object === active.object) await active.hud.render({ force: false });
      // A native rebind belongs to Foundry, not to this bridge.
      if (active.hud.object === active.object) await active.hud.close({ animate: false });
    } finally { restorePresentation(active); }
  }
  function adopt(active) {
    if (lease !== active) return false;
    // A slow render from an older bind must never cancel a newer request.
    // The serialized worker will close only this old lease when bind resolves.
    if (request !== active.ticket) { portal.hidden = true; return false; }
    const fresh = resolve(active.ticket);
    if (!fresh || fresh.object !== active.object || fresh.hud !== active.hud) {
      portal.hidden = true;
      void close();
      return false;
    }
    if (active.hud.object !== active.object) {
      if (request === active.ticket) request = null;
      lease = null;
      restorePresentation(active);
      return false;
    }
    const node = active.hud.element;
    if (!node?.nodeType || !node.isConnected) return false;
    if (active.saved?.node !== node) {
      const previous = active.saved;
      if (active.saved) {
        // The native render may replace its root. Restore only the old root;
        // keep this lease's native lifecycle listeners for the replacement.
        const listeners = active.listeners;
        active.listeners = [];
        restorePresentation(active);
        active.listeners = listeners;
      }
      active.saved = { node,
        parent: node.parentNode === portal ? previous?.parent : node.parentNode,
        next: node.parentNode === portal ? previous?.next : node.nextSibling,
        hadClass: node.classList.contains(HUD_CLASS),
        variables: VARIABLES.map(name => [name, node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]) };
      node.classList.add(HUD_CLASS);
      portal.append(node);
      // Inherit the real HUD container's theme without its 2D transform.
      portal.classList.remove("themed", "theme-light", "theme-dark");
      for (const name of ["themed", "theme-light", "theme-dark"]) {
        if (active.saved.parent?.classList?.contains(name)) portal.classList.add(name);
      }
    }
    const box = project(active.ticket.key);
    portal.hidden = !box;
    if (box) for (const [index, key] of ["left", "top", "width", "height"].entries()) {
      const value = `${box[key]}px`;
      if (node.style.getPropertyValue(VARIABLES[index]) !== value) node.style.setProperty(VARIABLES[index], value);
    }
    return !!box;
  }
  function close() {
    if (!request && !lease) return queue;
    request = null;
    portal.hidden = true;
    return enqueue(() => release());
  }
  function sync() {
    if (!request) return;
    if (!current(request)) { void close(); return; }
    if (lease) adopt(lease);
  }
  async function toggle(key) {
    if (request?.key === key) { await close(); return false; }
    const ticket = { key, sceneKey: view.key, generation: view.selectionGeneration ?? 0 };
    request = ticket;
    portal.hidden = true;
    return enqueue(async () => {
      try { await release(); }
      catch (error) { if (request === ticket) request = null; throw error; }
      if (!current(ticket)) { if (request === ticket) request = null; return false; }
      // Left click may still be awaiting the serialized native control action.
      // Do not open a stale actor's HUD while that operation is unresolved.
      if (view.selectionRunning) {
        try { await view.selectionTask; }
        catch (error) { if (request === ticket) request = null; throw error; }
      }
      const fresh = resolve(ticket);
      if (!fresh) { if (request === ticket) request = null; return false; }
      const active = lease = { ...fresh, ticket, saved: null, listeners: [] };
      active.listeners.push(listen(active.hud, "render", () => adopt(active)),
        listen(active.hud, "position", () => adopt(active)),
        listen(active.hud, "close", () => {
          if (lease !== active) return;
          lease = null;
          if (request === ticket) request = null;
          restorePresentation(active);
        }));
      try {
        await active.hud.bind(active.object);
        if (lease !== active || !current(ticket) || !resolve(ticket)) {
          await release(active); return false;
        }
        adopt(active);
        return true;
      } catch (error) {
        if (request === ticket) request = null;
        await release(active);
        throw error;
      }
    });
  }
  // Fresh permission checks also cover the interval before the next snapshot.
  // Cancel unauthorized input before any original native action can run.
  const guard = event => {
    if (lease && lease.hud.object === lease.object && resolve(lease.ticket)) return;
    event.preventDefault(); event.stopImmediatePropagation(); void close();
  };
  for (const type of ["pointerdown", "click", "dblclick", "contextmenu", "keydown", "change", "submit"]) {
    removers.push(listen(portal, type, guard, true));
  }
  for (const type of ["pointerdown", "click", "dblclick", "wheel", "contextmenu", "keydown", "keyup"]) {
    removers.push(listen(portal, type, event => {
      if (type === "click" && event.target?.closest?.('[data-action="togglePalette"]')
        && lease && lease.hud.object === lease.object && resolve(lease.ticket)) {
        // Native togglePalette focuses the hidden 2D canvas. Return only that
        // exact focus handoff to the 3D board after the original action ran;
        // leave input, dialog and third-party focus decisions untouched.
        try {
          const nativeCanvas = getContext()?.canvas?.app?.view;
          if (nativeCanvas && doc.activeElement === nativeCanvas) view.stage.focus();
        } catch { /* A scene transition can withdraw the native canvas. */ }
      }
      if (type === "keydown" && event.key === "Escape") { event.preventDefault(); void close(); view.stage.focus(); }
      event.stopPropagation();
    }));
  }
  removers.push(listen(doc, "visibilitychange", sync));
  for (const name of ["controlToken", "updateToken", "deleteToken", "updateActor", "updateTokenActor", "updateUser", "sightRefresh", "refreshToken", "updateScene", "canvasReady"]) {
    if (hooks?.on && hooks?.off) {
      const id = hooks.on(name, sync);
      removers.push(() => hooks.off(name, id));
    }
  }
  if (hooks?.on && hooks?.off) {
    const id = hooks.on("canvasTearDown", () => { void close(); });
    removers.push(() => hooks.off("canvasTearDown", id));
  }
  return { toggle, close, sync, get element() { return portal; },
    get active() { return !!request; },
    dispose() {
      if (disposed) return queue;
      disposed = true;
      for (const remove of removers.splice(0)) remove();
      // Hide immediately; native async bind/close is drained before removing
      // the portal so a late render cannot strand a live form in the document.
      const result = close();
      result.finally(() => portal.remove());
      return result;
    }
  };
}
