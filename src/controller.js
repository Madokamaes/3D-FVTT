import { emptySnapshot } from "./state.js";

export const RECONNECT_PARK_MS = 60_000;
const CLOSED_VIEW_RETENTION_MS = 30_000;

function changesField(changes, field) {
  return Object.keys(changes ?? {}).some(key => key === field || key === `-=${field}` || key.startsWith(`${field}.`));
}

export function createController({ read, createView, hooks, timer = globalThis, frame = globalThis,
  reconnectParkMs = RECONNECT_PARK_MS, page = globalThis.window, getSocket = () => globalThis.game?.socket,
  onState = () => {}, onError = () => {}, onPerceptionChange = () => {} }) {
  let view = null;
  let parked = null;
  let stopReconnect = null;
  let openSocket = null;
  let viewScope;
  const scope = () => JSON.stringify([globalThis.game?.world?.id, globalThis.game?.user?.id, globalThis.game?.user?.role, globalThis.game?.user?.isGM]);
  let releaseParkedListeners = null;
  let interval = null;
  let pending = null, visionFrame = null;
  let suspended = false;
  let registrations = [];
  let reported = false;
  let fog;
  const fogChanged = () => { onPerceptionChange(true); schedule(); };
  function bindFog() {
    fog?.removeEventListener?.("explored", fogChanged);
    fog = globalThis.canvas?.fog;
    fog?.addEventListener?.("explored", fogChanged);
  }
  function sync() {
    if (!view || suspended) return;
    try {
      const snapshot = read();
      view.update(snapshot);
      if (visionFrame !== null) frame.cancelAnimationFrame(visionFrame);
      visionFrame = null;
      function advance(mask) {
        visionFrame = frame.requestAnimationFrame(() => {
          visionFrame = null;
          if (!view || suspended) return;
          try {
            const next = mask.advance();
            if (next.sampling) advance(next);
            else schedule();
          } catch { onPerceptionChange(true); schedule(); }
        });
      }
      if (snapshot.vision?.sampling) advance(snapshot.vision);
    }
    catch (error) {
      view.update(emptySnapshot("场景数据暂不可用，请等待或重新打开视图"));
      if (!reported) onError(error, false);
      reported = true;
    }
  }
  function schedule() {
    if (!view || suspended || pending !== null) return;
    pending = frame.requestAnimationFrame(() => { pending = null; sync(); });
  }
  function takeParked() {
    const candidate = parked;
    parked = null;
    releaseParkedListeners?.();
    releaseParkedListeners = null;
    return candidate;
  }
  function discardParked() { takeParked()?.dispose(); }
  function watchParked(candidate, socket, reconnecting) {
    const canvas = candidate.renderer?.domElement;
    const listeners = [];
    const expiry = !reconnecting ? timer.setTimeout?.(discardParked, CLOSED_VIEW_RETENTION_MS) : undefined;
    const listen = (name, callback = discardParked) => listeners.push([name, hooks.on(name, callback)]);
    releaseParkedListeners = () => {
      if (expiry !== undefined) timer.clearTimeout(expiry);
      for (const [name, id] of listeners) hooks.off(name, id);
      socket?.off?.("disconnect", discardParked);
      page?.removeEventListener?.("pagehide", discardParked);
      canvas?.removeEventListener?.("webglcontextlost", discardParked);
    };
    for (const name of ["updateScene", "deleteUser", "deleteActor", "deleteToken"]) listen(name);
    // Reconnecting can tear down and recreate the same native canvas. Keep the
    // hidden renderer until a fresh ready snapshot verifies its scene and scope.
    if (!reconnecting) listen("canvasTearDown");
    listen("updateUser", (user, changes) => {
      if (!user || !changes || scope() !== viewScope || (user.id === globalThis.game?.user?.id &&
          ["role", "permissions", "character"].some(field => changesField(changes, field)))) discardParked();
    });
    const actorPermissionChanged = (_actor, changes) => {
      if (changesField(changes, "ownership")) discardParked();
    };
    listen("updateActor", actorPermissionChanged);
    listen("updateTokenActor", actorPermissionChanged);
    listen("updateToken", (_token, changes) => {
      if (["hidden", "ownership", "actorId", "delta.ownership"].some(field => changesField(changes, field)) || changes?.delta?.ownership) discardParked();
    });
    listen("updateSetting", setting => {
      if (setting?.key?.startsWith("fvtt-browser-3d.")) discardParked();
    });
    if (!reconnecting) socket?.on?.("disconnect", discardParked);
    page?.addEventListener?.("pagehide", discardParked);
    canvas?.addEventListener?.("webglcontextlost", discardParked);
  }
  function disconnected() {
    const socket = openSocket;
    if (!view || !socket) return;
    const oldScope = viewScope;
    const lostAt = Date.now();
    close({ interrupted: true });
    const readiness = [];
    const expiry = timer.setTimeout(() => close({ retain: false }), reconnectParkMs);
    function connected() {
      if (Date.now() - lostAt >= reconnectParkMs || getSocket() !== socket || scope() !== oldScope) {
        close({ retain: false });
        return;
      }
      if (!socket.connected) return;
      open(true);
    }
    for (const name of ["canvasReady", "visibilityRefresh", "initializeVisionSources"]) {
      readiness.push([name, hooks.on(name, connected)]);
    }
    function unload() { close({ retain: false }); }
    stopReconnect = () => {
      timer.clearTimeout(expiry);
      for (const [name, id] of readiness) hooks.off(name, id);
      socket.off("connect", connected);
      page?.removeEventListener?.("pagehide", unload);
      stopReconnect = null;
    };
    socket.on("connect", connected);
    page?.addEventListener?.("pagehide", unload);
  }
  function close({ retain = true, interrupted = false, reload = false } = {}) {
    if (stopReconnect) { stopReconnect(); discardParked(); }
    openSocket?.off?.("disconnect", disconnected);
    openSocket = null;
    if (interval !== null) timer.clearInterval(interval);
    if (pending !== null) frame.cancelAnimationFrame(pending);
    if (visionFrame !== null) frame.cancelAnimationFrame(visionFrame);
    interval = pending = visionFrame = null;
    for (const [name, id] of registrations) hooks.off(name, id);
    registrations = [];
    fog?.removeEventListener?.("explored", fogChanged); fog = null;
    const candidate = view;
    view = null;
    if (candidate) {
      try {
        const socket = getSocket();
        if (retain && !suspended && (interrupted || socket?.connected !== false) && candidate.park?.() === true) {
          parked = candidate;
          watchParked(candidate, socket, interrupted);
        }
      } catch (error) {
        takeParked();
        onError(error, false);
      }
      if (parked !== candidate) candidate.dispose();
    } else if (!retain) discardParked();
    onState(false);
    if (reload) open();
  }
  function resumeParked(reconnecting, fresh) {
    const candidate = takeParked();
    if (!candidate) return false;
    let resumed = false;
    try {
      const snapshot = fresh ?? read();
      if ((reconnecting && (getSocket()?.connected !== true || snapshot?.vision?.ready !== true))
          || scope() !== viewScope || !candidate.canResume(snapshot)) return false;
      // Bridge callbacks must continue to see a closed view until its first
      // new snapshot has replaced the hidden, previously drawn contents.
      candidate.update(snapshot);
      if (candidate.resume() === false) return false;
      view = candidate;
      resumed = true;
      return true;
    } catch (error) {
      reported = true;
      onError(error, false);
      return false;
    } finally {
      if (!resumed) candidate.dispose();
    }
  }
  function open(reconnecting = false) {
    let fresh;
    if (stopReconnect) {
      if (getSocket()?.connected !== true) return;
      if (scope() !== viewScope) { close({ retain: false }); return; }
      try { fresh = read(); } catch { return; }
      if (fresh?.vision?.ready !== true) return;
      stopReconnect();
      reconnecting = true;
    }
    if (view) { view.stage?.focus(); return; }
    try {
      suspended = reported = false;
      const resumed = resumeParked(reconnecting, fresh);
      if (!resumed) view = createView(close);
      viewScope = scope();
      openSocket = getSocket();
      openSocket?.on?.("disconnect", disconnected);
      bindFog();
      for (const name of ["createMeasuredTemplate", "updateMeasuredTemplate", "deleteMeasuredTemplate", "refreshMeasuredTemplate", "controlToken", "createToken", "updateToken", "deleteToken", "moveToken", "stopToken", "targetToken", "pauseGame", "updateSetting", "updateActor", "updateTokenActor", "createItem", "updateItem", "deleteItem", "createCombat", "updateCombat", "combatTurnChange", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "updateScene", "sightRefresh", "refreshToken", "updateUser", "createWall", "updateWall", "deleteWall", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
        registrations.push([name, hooks.on(name, (_doc, changes) => {
          if (name === "updateToken" && Object.keys(changes ?? {}).length && Object.keys(changes).every(k => ["x","y","elevation","rotation","movement"].includes(k))) onPerceptionChange(false);
          else if (["controlToken", "updateToken", "deleteToken", "createToken", "updateScene", "updateSetting", "updateUser", "createWall", "updateWall", "deleteWall", "updateActor", "updateTokenActor", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"].includes(name)) onPerceptionChange(true);
          else if (["sightRefresh", "refreshToken", "moveToken", "stopToken"].includes(name)) onPerceptionChange(false);
          schedule();
        })]);
      }
      registrations.push(["visibilityRefresh", hooks.on("visibilityRefresh", () => { onPerceptionChange(false); schedule(); })]);
      for (const name of ["initializeVisionSources", "initializeVisionMode", "createAmbientLight", "updateAmbientLight", "deleteAmbientLight", "createFogExploration", "updateFogExploration", "deleteFogExploration"]) {
        registrations.push([name, hooks.on(name, fogChanged)]);
      }
      registrations.push(["canvasTearDown", hooks.on("canvasTearDown", () => {
        suspended = true;
        onPerceptionChange(true);
        fog?.removeEventListener?.("explored", fogChanged); fog = null;
        view?.update(emptySnapshot("正在切换场景…"));
      })]);
      registrations.push(["canvasReady", hooks.on("canvasReady", () => { suspended = false; bindFog(); fogChanged(); })]);
      // Reads local documents only; does not poll the server or emit a socket.
      interval = timer.setInterval(schedule, 10_000);
      onState(true);
      if (!resumed) sync();
    } catch (error) { close({ retain: false }); onError(error, true); }
  }
  return { open, close, discardParked, get isOpen() { return view !== null; }, get view() { return view; } };
}
