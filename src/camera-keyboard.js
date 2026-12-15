import { Vector3 } from "three";
import { constrainCameraAboveGround, createCameraMotion } from "./camera.js";

const CODES = new Map([
  ["KeyW", "w"], ["KeyA", "a"], ["KeyS", "s"], ["KeyD", "d"],
  ["KeyQ", "q"], ["KeyE", "e"], ["Space", " "], ["KeyX", "x"], ["KeyC", "c"], ["KeyF", "f"]
]);
const INPUT_CONTEXT = "input, textarea, select, summary, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='searchbox'], [role='combobox'], [role='listbox'], [role='menu'], [role='menubar'], [role='menuitem'], .fvtt3d-input-settings, .fvtt3d-settings-content, .fvtt3d-model-picker, .fvtt3d-tool";
const FORWARD_EPSILON = 1e-8;
const UP = new Vector3(0, 1, 0);
const TURN_SPEED = Math.PI / 2;

/** The focused stage owns free camera keys by default. The optional token mode
 * keeps the native movement adapter and Shift camera shortcuts. */
export function createBoardKeyboardController({ element, camera, controls,
  speed = 8, enabled = () => true, canTurn = () => true, getMovementContext = () => null,
  onMove, onToggleFlight, onRecenter, onError = () => {}, onCameraPanChange = () => {}, repeatInterval = .18,
  keyboardMode = "camera", getCameraMotion, plainTurnInTokenMode = false,
  doc = element.ownerDocument, win = doc.defaultView } = {}) {
  const held = new Set(), claimed = new Set(), removers = [];
  const forward = new Vector3(0, 0, -1), right = new Vector3(), movement = new Vector3();
  const targetOffset = new Vector3();
  const unitsPerSecond = Number.isFinite(speed) && speed > 0 ? speed : 8;
  let tokenMode = keyboardMode === "token";
  const ownedMotion = getCameraMotion ? null : createCameraMotion(camera, controls);
  const motion = getCameraMotion ?? (() => ownedMotion);
  const interval = Number.isFinite(repeatInterval) && repeatInterval > 0 ? Math.max(.1, repeatInterval) : .18;
  let disposed = false, windowActive = true, shift = false, generation = 0, panning = false;
  let panSensitivity = 1, turnSensitivity = 1, pendingTurn = 0;
  let wheelLift = null;
  let movementContext = null, pending = false, clock = 0, nextStep = 0;
  const contains = node => !!node && (element.contains(node) || (tokenMode && !!node.closest?.(
    '#token-action-hud-app, #bg3-hotbar, #bg3-hotbar-container, #token-hud.fvtt3d-native-token-hud')));
  const editable = node => !!node?.closest?.(INPUT_CONTEXT) || node?.isContentEditable === true;
  const focusAllowed = node => contains(node) && !editable(node);
  const neutral = node => tokenMode && (node === doc.body || node === doc.documentElement);
  let contextActive = focusAllowed(doc.activeElement);
  const setPanning = value => {
    if (panning === value) return;
    panning = value;
    onCameraPanChange(value);
  };
  const resetHeld = () => { held.clear(); pendingTurn = 0; movementContext = null; clock = nextStep = 0; generation++; setPanning(false); };
  const clear = () => { claimed.clear(); resetHeld(); motion()?.cancel(); };
  const available = () => !disposed && windowActive && !doc.hidden && element.isConnected !== false && enabled();
  const active = () => available() && contextActive && (focusAllowed(doc.activeElement) || neutral(doc.activeElement));
  const accepts = node => focusAllowed(node) || (neutral(node) && contextActive);
  const cameraMode = () => !tokenMode || shift;
  const canRotate = () => !shift || canTurn();
  const turnDirection = () => canRotate() ? Number(held.has('q')) - Number(held.has('e')) : 0;
  const refreshPanning = () => setPanning(active() && cameraMode()
    && (turnDirection() !== 0 || held.has(' ') !== held.has('x') || held.has('w') !== held.has('s') || held.has('a') !== held.has('d')));
  const identity = value => value?.sceneKey && value?.tokenId
    ? `${value.sceneKey}/${value.tokenId}/${value.movementMode ?? ''}/${!!value.flightControls}` : null;
  function projectMovement(ahead, sideways, rise) {
    camera.getWorldDirection(movement);
    movement.y = 0;
    if (movement.lengthSq() > FORWARD_EPSILON) forward.copy(movement).normalize();
    else {
      // At a vertical view the forward projection has no reliable heading.
      // Camera-right still defines the orbit azimuth; retain the last valid
      // heading only if that projection is also degenerate.
      right.setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0;
      if (right.lengthSq() > FORWARD_EPSILON) {
        right.normalize(); forward.set(right.z, 0, -right.x);
      }
    }
    right.set(-forward.z, 0, forward.x);
    if (camera.up.y < 0 && movement.lengthSq() > FORWARD_EPSILON) right.negate();
    movement.copy(forward).multiplyScalar(ahead).addScaledVector(right, sideways);
    movement.y = rise;
    movement.normalize();
  }
  function gridDirection() {
    const angle = Math.round(Math.atan2(movement.z, movement.x) / (Math.PI / 4)) * Math.PI / 4;
    return [Math.round(Math.cos(angle)) || 0, Math.round(Math.sin(angle)) || 0];
  }
  // On an axis with overlapping keys the most recent physical press wins.
  // OS repeat does not reorder the Set. Free camera panning still cancels out.
  function axis(positive, negative) {
    const value = Number(held.has(positive)) - Number(held.has(negative));
    if (value || cameraMode() || !held.has(positive)) return value;
    for (const key of held) {
      if (key === positive) return -1;
      if (key === negative) return 1;
    }
    return 0;
  }
  const setShift = value => {
    if (shift === value) return;
    shift = value;
    if (tokenMode) resetHeld();
    else refreshPanning();
  };
  const keyName = ({ code, key }) => CODES.get(code || (key === ' ' ? 'Space' : `Key${key?.toUpperCase()}`));
  const consume = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  function tokenDirection() {
    const ahead = axis("w", "s"), sideways = axis("d", "a");
    const rise = movementContext?.flightControls ? axis(' ', 'x') : 0;
    if (!ahead && !sideways && !rise) return null;
    projectMovement(ahead,sideways,0);
    const direction = ahead || sideways ? gridDirection() : [0,0];
    if (movementContext?.flightControls) direction.push(rise);
    return direction;
  }
  function startStep() {
    const direction = tokenDirection();
    if (!direction) return false;
    const ticket = generation, request = movementContext;
    // An exploration walk can accept a fresh press after keyup while its
    // last write settles. Never transfer it to a different actor or mode.
    const readStride = ({ live = false } = {}) => {
      if (ticket !== generation || cameraMode() || !active() || !movementContext) return null;
      if (!live && request !== movementContext) return null;
      if (identity(movementContext) !== identity(request)) return null;
      const current = getMovementContext();
      return identity(current) === identity(request) ? tokenDirection() : null;
    };
    const started = clock;
    nextStep = clock + (request.flightControls ? .08 : interval); pending = true;
    Promise.resolve().then(() => {
      if (disposed || ticket !== generation || !active() || identity(getMovementContext()) !== identity(request)) return;
      return onMove(request, direction, readStride);
    }).then(result => {
      if (ticket !== generation || request !== movementContext) return;
      if (result?.ok === false || result?.stopStride) clear();
      else if (Number.isFinite(result?.repeatSpeed) && result.repeatSpeed > 0)
        nextStep = Math.max(nextStep, started + Math.hypot(...direction) / result.repeatSpeed);
    }).catch(error => {
      if (!disposed && ticket === generation && active()) { clear(); onError(error); }
    }).finally(() => { pending = false; });
    return true;
  }
  const listen = (target, type, fn) => {
    target.addEventListener(type, fn, true);
    removers.push(() => target.removeEventListener(type, fn, true));
  };
  const keydown = event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) { clear(); return; }
    if (event.key === 'Shift') { setShift(true); return; }
    const key = keyName(event);
    if (!key) return;
    if (key === 'f') {
      if (!onToggleFlight || event.shiftKey || !active() || !accepts(event.target)
        || event.target?.closest?.('button, [role="button"]')) return;
      const request = getMovementContext();
      if (!request && !claimed.has(key)) return;
      consume(event);
      if (event.repeat || claimed.has(key)) return;
      claimed.add(key);
      resetHeld();
      Promise.resolve(onToggleFlight(request)).catch(onError);
      return;
    }
    const turnKey = key === 'q' || key === 'e';
    const riseKey = key === ' ', recenter = key === 'c';
    const lift = tokenMode && (riseKey || key === 'x') && !event.shiftKey && getMovementContext()?.flightControls;
    if ((tokenMode && ((recenter && !controls.boardOrbit) || key === 'x' && !lift)) || (recenter && event.shiftKey)) return;
    if (tokenMode && (riseKey && !lift || turnKey && !plainTurnInTokenMode) && !event.shiftKey) {
      if (event.repeat && claimed.has(key) && active() && accepts(event.target)) consume(event);
      return;
    }
    if (!active() || !accepts(event.target)) { clear(); return; }
    setShift(event.shiftKey === true);
    if (turnKey && !canRotate()) {
      claimed.delete(key); held.delete(key); pendingTurn = 0; refreshPanning();
      return;
    }
    if (riseKey && event.target?.closest?.('button, [role="button"]')) return;
    // A key held before focus/visibility changed cannot restart movement from
    // OS auto-repeat. Still suppress it here so it cannot move a native Token.
    consume(event);
    claimed.add(key);
    if (recenter) {
      if (!event.repeat) {
        resetHeld();
        motion()?.cancel();
        if (onRecenter) onRecenter();
        else motion()?.focusPoint();
      }
      return;
    }
    if (cameraMode() || !controls.boardOrbit) motion()?.cancel();
    if (!event.repeat && !held.has(key)) {
      if (!held.size && !cameraMode()) {
        const current = getMovementContext();
        movementContext = current ? { ...current } : null;
      }
      held.add(key);
      if (turnKey) pendingTurn += key === 'q' ? 1 : -1;
      else if (!cameraMode() && onMove && movementContext && !pending && clock >= nextStep) {
        // Start validation between frames. A synchronous update or a second
        // key in the same event loop must not issue another movement.
        const request = movementContext;
        queueMicrotask(() => {
          if (pending || request !== movementContext || !active() || cameraMode() || clock < nextStep) return;
          startStep();
        });
      }
    }
    refreshPanning();
  };
  const keyup = event => {
    if (event.key === 'Shift') { setShift(event.shiftKey === true); return; }
    const key = keyName(event), wasClaimed = claimed.delete(key);
    held.delete(key);
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) { clear(); return; }
    if (wasClaimed && active() && accepts(event.target)
      && !(event.shiftKey && (key === 'q' || key === 'e') && !canTurn())) consume(event);
    if (!held.size) { movementContext = null; nextStep = 0; }
    refreshPanning();
  };
  const focusin = event => {
    if (neutral(event.target)) return;
    contextActive = focusAllowed(event.target);
    if (event.target?.closest?.('button, [role="button"]') && held.has(' ')) resetHeld();
    if (!contextActive) clear();
  };
  const focusout = event => {
    if (!focusAllowed(event.relatedTarget)) {
      // A native HUD can replace its focused button while rendering. Retain
      // board ownership on the neutral body, but never retain a held command.
      if (!tokenMode || (event.relatedTarget && !neutral(event.relatedTarget))) contextActive = false;
      clear();
    }
  };
  const pointerdown = event => {
    motion()?.cancel();
    contextActive = focusAllowed(event.target);
    if (!contextActive) clear();
  };
  // Preserve who owns input across app/tab switches. Re-deriving ownership
  // from a stale stage focus could undo a prior click on a native canvas div.
  const blur = () => { windowActive = false; shift = false; clear(); };
  const focus = () => { windowActive = true; shift = false; clear(); };
  const visibility = () => { shift = false; clear(); };
  listen(win, "keydown", keydown);
  listen(win, "keyup", keyup);
  listen(doc, "focusin", focusin);
  listen(doc, "focusout", focusout);
  listen(doc, "pointerdown", pointerdown);
  // Window blur does not bubble; listening on the window avoids confusing
  // ordinary focus moves between accessible portrait buttons with app blur.
  win.addEventListener("blur", blur);
  win.addEventListener("focus", focus);
  removers.push(() => win.removeEventListener("blur", blur), () => win.removeEventListener("focus", focus));
  listen(doc, "visibilitychange", visibility);
  return {
    clear,
    setKeyboardMode(mode) {
      if (!["camera", "token"].includes(mode)) return false;
      if (tokenMode !== (mode === "token")) {
        // Keep claims until release so switching does not send repeat events
        // from an old gesture to native Foundry shortcuts.
        resetHeld();
        motion()?.cancel();
        shift = false;
        tokenMode = mode === "token";
        contextActive = focusAllowed(doc.activeElement);
      }
      return true;
    },
    resetWheelHeight() { wheelLift = null; motion()?.cancel(); },
    adjustWheelHeight(event) {
      if (wheelLift === null || !available() || !controls.enabled || !controls.enableZoom
        || controls.state !== -1 || !Number.isFinite(event.deltaY)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? (element.clientHeight || 100) : 1;
      const pixels = Math.max(-100, Math.min(100, event.deltaY * unit));
      const change = Math.max(-wheelLift, pixels * unitsPerSecond * controls.zoomSpeed / 500);
      wheelLift += change;
      camera.position.y += change;
      controls.target.y += change;
    },
    setSensitivity(pan, turn) {
      panSensitivity = pan;
      turnSensitivity = turn;
    },
    update(deltaSeconds) {
      if (!active()) { resetHeld(); return false; }
      if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return false;
      const delta = Math.min(deltaSeconds, .1);
      if (!held.size && !pendingTurn) return ownedMotion?.update(delta) ?? false;
      if (cameraMode() || !controls.boardOrbit) motion()?.cancel();
      const turn = turnDirection();
      // A tap may finish between render frames. Keep one small step for it.
      const tap = !held.has('q') && !held.has('e') ? pendingTurn / 60 : 0;
      pendingTurn = 0;
      const angle = canRotate() ? (turn * delta + tap) * TURN_SPEED * turnSensitivity : 0;
      if (angle) {
        const orbit = controls.boardOrbit && !cameraMode();
        const pivot = orbit ? controls.target : camera.position;
        const moving = orbit ? camera.position : controls.target;
        targetOffset.copy(moving).sub(pivot).applyAxisAngle(UP, camera.up.y < 0 ? -angle : angle);
        moving.copy(pivot).add(targetOffset);
        camera.lookAt(controls.target);
      }
      const ahead = axis("w", "s");
      const sideways = axis("d", "a");
      const rise = Number(held.has(' ')) - Number(held.has('x'));
      if (!ahead && !sideways && !rise) return Boolean(angle);
      if (!cameraMode()) {
        const current = getMovementContext();
        if (!onMove || !identity(current) || identity(current) !== identity(movementContext)) { clear(); return false; }
        clock += delta;
        return pending || clock < nextStep ? false : startStep();
      }
      projectMovement(ahead, sideways, rise);
      movement.multiplyScalar(unitsPerSecond * panSensitivity * delta);
      if (rise < 0) movement.y = Math.max(movement.y, -Math.max(0, controls.target.y));
      if (rise) wheelLift = Math.max(0, (wheelLift ?? 0) + movement.y);
      camera.position.add(movement);
      controls.target.add(movement);
      if (rise < 0) constrainCameraAboveGround(camera, controls);
      // The view already updates OrbitControls once after all camera inputs.
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; contextActive = false; clear();
      ownedMotion?.dispose();
      for (const remove of removers) remove();
      removers.length = 0;
    }
  };
}

// Preserve the existing camera-only helper for standalone integrations.
export function createCameraKeyboardController(options) {
  return createBoardKeyboardController({ ...options, keyboardMode: "camera", onMove: undefined });
}
