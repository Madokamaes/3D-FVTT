const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick',
  'contextmenu', 'mousedown', 'mouseup', 'auxclick', 'touchstart', 'touchend', 'wheel'];
const EDITABLE = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']";
const PICKING = '左键单击地图选择落点；右键或 Esc 返回此提示。';
const CAMERA_KEYS = /^(Key[WASDQEXC]|Space)$/;

/** Presentation only. The caller owns native cast correlation, permissions,
 * range/visibility/occupancy checks and the single native movement operation. */
export function createMistyStepNotice({ document: doc = globalThis.document, getView = () => null,
  getContext, elevation, getElevation, token, autoStart = false, spellName = '迷踪步', readyText, hintText, pickingText = PICKING,
  rangeLabel = '30 尺', planeOnly = false, onPreview, onPick, onCancel = () => {}, onError = () => {} } = {}) {
  const currentElevation = () => typeof getElevation === 'function' ? getElevation() : elevation;
  const ready = readyText ?? `${spellName}已施放。请选择落点；不需要再次施法。`;
  if (!doc?.body || typeof getContext !== 'function' || typeof onPick !== 'function') {
    throw new TypeError(`${spellName}落点界面缺少必要上下文`);
  }
  const win = doc.defaultView, initial = getContext(), view = getView();
  const canvas = initial?.canvas, scene = canvas?.scene, game = initial?.game, user = game?.user;
  const board = canvas?.app?.view ?? doc.getElementById('board');
  const root = view?.root, threeSurface = view?.renderer?.domElement;
  const threeOpen = () => !!(view && root?.isConnected && !view.closed && !view.failed
    && !view.windowControls?.collapsed && !view.windowControls?.suspended
    && !root.hidden && win.getComputedStyle(root).display !== 'none');
  const useThree = threeOpen(), surface = useThree ? threeSurface : board;
  const pickingMessage = pickingText + (useThree ? ' 中键、滚轮和 WASD / Q / E / Space / X 可调整镜头。' : '');
  let disposed = false, picking = false, pending = false, gesture = null, cameraPointers = new Set();
  let releaseTail = false, lease = null, observer, timer;
  const removers = [];
  const notice = doc.createElement('section');
  notice.className = 'fvtt3d-misty-step-notice';
  notice.setAttribute('aria-label', `${spellName}落点`);
  const message = doc.createElement('div'), hint = doc.createElement('div');
  message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
  message.textContent = ready;
  hint.textContent = hintText ?? `最多 ${rangeLabel}，范围计入高差；选择施法者能看见的落点。已检查可见占用；隐藏生物占用由 GM 裁定。取消选点可重新选择，不会再次施法；放弃不会退还已消耗资源。`;
  const button = (action, text) => {
    const node = doc.createElement('button'); node.type = 'button';
    node.dataset.action = action; node.textContent = text;
    return node;
  };
  const start = button('pick', `选择${spellName}落点`);
  const back = button('back', '取消选点（保留本次施法）');
  const abandon = button('abandon', '放弃本次落点');
  back.hidden = true; notice.append(message, hint, start, back, abandon);
  const safely = callback => { try { callback(); } catch (error) { report(error); } };
  const consume = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  const listen = (target, type, callback, options = true) => {
    target?.addEventListener?.(type, callback, options);
    removers.push(() => target?.removeEventListener?.(type, callback, options));
  };
  const report = error => { try { onError(error); } catch { /* Cleanup must still finish. */ } };
  const setMessage = value => { if (!disposed) message.textContent = String(value ?? ''); };
  function release() {
    const previousCameraPointers = [...cameraPointers];
    gesture = null; cameraPointers.clear();
    safely(() => view?.clearTeleportPreview?.());
    for (const pointerId of previousCameraPointers) {
      const event = new win.Event('pointercancel', { bubbles: true });
      Object.assign(event, { pointerId, pointerType: 'mouse' });
      safely(() => surface.dispatchEvent(event));
    }
    safely(() => view?.tap?.cancel?.()); safely(() => view?.rightTap?.cancel?.()); safely(() => view?.cameraKeyboard?.clear?.());
    if (lease) {
      // Only release the accessor installed by this lease. Writes by another
      // operation are retained, even if that operation also wrote `true`.
      if (Object.getOwnPropertyDescriptor(view, 'busy')?.get === lease.get) {
        if (lease.descriptor) Object.defineProperty(view, 'busy', { ...lease.descriptor,
          value: lease.changed ? lease.value : lease.descriptor.value });
        else if (lease.changed) Object.defineProperty(view, 'busy', {
          value: lease.value, writable: true, enumerable: true, configurable: true });
        else delete view.busy;
      }
      lease = null;
      safely(() => view.refreshSelection?.());
    }
    if (cursor && surface?.style) {
      if (cursor.value) surface.style.setProperty('cursor', cursor.value, cursor.priority);
      else surface.style.removeProperty('cursor');
    }
    cursor = null;
  }
  let cursor = null;
  function dispose() {
    if (disposed) return;
    disposed = true; picking = false;
    observer?.disconnect(); if (timer !== undefined) win.clearInterval(timer);
    for (const remove of removers.splice(0)) remove();
    try { release(); } catch (error) { report(error); }
    notice.remove();
  }
  function finish(reason) {
    if (disposed) return;
    dispose();
    try { Promise.resolve(onCancel({ reason })).catch(report); } catch (error) { report(error); }
  }
  function current() {
    try {
      const context = getContext();
      return !disposed && context?.canvas === canvas && canvas?.scene === scene && !!scene
        && canvas.ready !== false && (canvas.app?.view ?? doc.getElementById('board')) === board && context.game === game && game?.user === user
        && game?.ready !== false && game?.socket?.connected !== false && getView() === view
        && surface?.isConnected && notice.isConnected
        && (!picking || (!context.targetSelector?.isActive && !canvas.templates?.preview?.children?.length
          && !view?.templatePlacement && !view?.snapshot?.targetSelectorActive))
        && (!view || (!view.closed && !view.failed && root?.isConnected
          && view.renderer?.domElement === threeSurface && threeOpen() === useThree));
    } catch (error) { report(error); return false; }
  }
  function check() {
    if (!disposed && !current()) finish('invalidated');
    return !disposed;
  }
  function stopPicking(text = `已取消选点。本次${spellName}仍可选择落点，不需要再次施法。`) {
    if (!picking || pending) return;
    releaseTail = true; picking = false; release();
    start.hidden = false; back.hidden = true; setMessage(text);
    start.focus({ preventScroll: true });
  }
  function begin() {
    if (picking || pending || !check()) return;
    if (!Number.isFinite(currentElevation()) || (useThree && typeof view.teleportPoint !== 'function' && typeof view.templatePoint !== 'function')
      || (!useThree && typeof canvas.canvasCoordinatesFromClient !== 'function')) {
      setMessage('无法确认落点坐标或高程，请先检查当前地图。'); return;
    }
    try {
      const context = getContext();
      if (context?.targetSelector?.isActive || context?.canvas?.templates?.preview?.children?.length
        || (useThree && (view.busy || view.templatePlacement || view.snapshot?.targetSelectorActive))) {
        setMessage(`请先完成当前地图操作，再选择${spellName}落点。`); return;
      }
      if (useThree) {
        // Clear existing drags through the public event path before acquiring
        // input. interactions.js cancels its own known pointer ID and preview.
        threeSurface.dispatchEvent(new win.Event('pointercancel', { bubbles: true }));
        view.tap?.cancel?.(); view.rightTap?.cancel?.(); view.cameraKeyboard?.clear?.();
        const descriptor = Object.getOwnPropertyDescriptor(view, 'busy');
        if (descriptor && (!descriptor.configurable || !descriptor.writable || !Object.hasOwn(descriptor, 'value'))) {
          throw new Error('当前界面忙碌状态不可安全接管');
        }
        const owned = { descriptor, changed: false, value: view.busy, get: () => true };
        Object.defineProperty(view, 'busy', { configurable: true, enumerable: descriptor?.enumerable ?? true,
          get: owned.get, set: value => { owned.changed = true; owned.value = value; } });
        lease = owned;
        view.refreshSelection?.();
      }
      cursor = { value: surface.style.getPropertyValue('cursor'), priority: surface.style.getPropertyPriority('cursor') };
      surface.style.setProperty('cursor', 'crosshair');
      picking = true; start.hidden = true; back.hidden = false;
      setMessage(pickingMessage);
      (useThree ? view.stage : back)?.focus({ preventScroll: true });
    } catch (error) { report(error); release(); setMessage('落点选择未能启动，请重试。'); }
  }
  function pointAt(event) {
    const context = getContext();
    const elevation=currentElevation();
    if(!Number.isFinite(elevation))return null;
    if (!useThree) {const point=canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });return typeof getElevation==='function'&&point?{...point,elevation}:point;}
    if (typeof view.teleportPoint === 'function') return view.teleportPoint(event, context, { elevation, token, planeOnly });
    return view.templatePoint(event, context, { document: { elevation } });
  }
  function preview(event) {
    if (!picking || pending || typeof onPreview !== 'function') return;
    try {
      const point = pointAt(event);
      if (!point || ![point.x, point.y].every(Number.isFinite)) {
        view?.clearTeleportPreview?.(); setMessage('此处没有有效落点，请在地图内重新选择。'); return;
      }
      // Validation is read-only and repeated on confirmation. Never retain a
      // stale permission/LOS result as authorization to move.
      const result = onPreview(point);
      const destination = result?.destination;
      view?.showTeleportPreview?.(destination ?? point, { valid: result?.ok === true, message: result?.message, token, centered: !destination, allowUnseenIntent: planeOnly });
      setMessage(result?.message || pickingMessage);
    } catch (error) { view?.clearTeleportPreview?.(); report(error); setMessage('无法预览此落点，请重新选择。'); }
  }
  async function pick(event) {
    if (!picking || pending || !check()) return;
    let point;
    try {
      point = pointAt(event);
      if (!point || ![point.x, point.y].every(Number.isFinite)) {
        setMessage('此处没有有效落点，请在地图内重新选择。'); return;
      }
      pending = true; back.disabled = abandon.disabled = true;
      setMessage(`正在检查并处理${spellName}落点…`);
      const result = await onPick({ x: point.x, y: point.y, ...(point.elevation !== undefined ? { elevation: point.elevation } : {}) });
      if (!check()) return;
      if (result?.ok === true) { dispose(); return; }
      setMessage(result?.message || '此处不可落地，请重新选择。');
    } catch (error) {
      if (!disposed) { report(error); setMessage(error?.message || '落点处理未完成，请重新选择。'); }
    } finally {
      pending = false;
      if (!disposed) back.disabled = abandon.disabled = false;
    }
  }
  const isBoard = target => target === surface || target === board || target === threeSurface;
  function pointer(event) {
    if (disposed) return;
    if (notice.contains(event.target)) {
      // Handle buttons here so even their release/click cannot reach a native
      // destination listener on document. Never interpret notice coordinates.
      consume(event);
      const action = event.target.closest?.('button')?.dataset.action;
      if (event.type === 'pointerdown') { gesture = null; event.target.closest?.('button')?.focus({ preventScroll: true }); }
      if (event.type === 'click' && !pending) {
        if (action === 'pick') begin();
        else if (action === 'back') stopPicking();
        else if (action === 'abandon') finish('abandoned');
      }
      return;
    }
    if (event.type === 'pointerdown') releaseTail = false;
    const onBoard = isBoard(event.target);
    if (!picking) {
      if (releaseTail && onBoard && ['pointerup', 'mouseup', 'contextmenu', 'click', 'dblclick', 'auxclick'].includes(event.type)) consume(event);
      return;
    }
    if (!current()) { if (onBoard || gesture) consume(event); finish('invalidated'); return; }
    // Middle/touch document releases must reach OrbitControls, even when
    // released outside the canvas. Touch remains camera-only in 3D.
    if (cameraPointers.has(event.pointerId)) {
      if (event.type === 'pointerup' || event.type === 'pointercancel') cameraPointers.delete(event.pointerId);
      return;
    }
    if (!onBoard && !gesture) return;
    if (useThree && !pending && onBoard && (event.type === 'wheel'
      || ['touchstart', 'touchend'].includes(event.type)
      || (event.type === 'pointerdown' && (event.button === 1 || event.pointerType === 'touch')))) {
      if (event.type === 'pointerdown') { gesture = null; cameraPointers.add(event.pointerId); }
      return;
    }
    consume(event);
    if (!check() || pending) return;
    if (event.type === 'pointermove' && onBoard && !gesture) preview(event);
    if (event.type === 'contextmenu') { stopPicking(); return; }
    if (event.type === 'pointercancel') { gesture = null; return; }
    if (event.type === 'pointerdown') {
      if (gesture || event.target !== surface || event.button !== 0 || event.buttons !== 1 || event.pointerType === 'touch' || event.isPrimary === false) { gesture = null; return; }
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false, released: false };
    } else if (event.type === 'pointermove' && gesture) {
      if (gesture.id !== event.pointerId || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) gesture.dragged = true;
    } else if (event.type === 'pointerup') {
      if (event.button === 2) { stopPicking(); return; }
      if (!gesture || gesture.id !== event.pointerId || event.target !== surface || event.button !== 0 || event.buttons !== 0 || event.pointerType === 'touch'
        || gesture.dragged || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) gesture = null;
      else gesture.released = true;
    } else if (event.type === 'click') {
      const valid = gesture?.released && !gesture.dragged && event.target === surface && event.button === 0;
      gesture = null;
      if (valid) void pick(event);
    }
  }
  function key(event) {
    if (!picking || disposed) return;
    if (event.target !== doc.body && event.target !== board && event.target !== surface
      && event.target !== view?.stage && !notice.contains(event.target)) return;
    if (event.key === 'Tab') { event.stopImmediatePropagation(); return; }
    if (event.key === 'Escape') {
      if (event.target?.closest?.(EDITABLE) && !notice.contains(event.target)) return;
      consume(event);
      if (event.type === 'keydown' && !event.repeat && !event.isComposing) stopPicking();
      return;
    }
    // Leave native forms, free camera keys and spell pitch to their listeners. The
    // busy flag also gates the pre-existing window-capture T-key listener.
    if (event.target?.closest?.(EDITABLE)) return;
    const code = event.code || (event.key === ' ' ? 'Space' : `Key${event.key?.toUpperCase()}`);
    if (useThree && view.stage?.contains(event.target) && CAMERA_KEYS.test(code)) return;
    if (notice.contains(event.target) && ['Tab', 'Enter', ' '].includes(event.key)) {
      event.stopImmediatePropagation(); return;
    }
    consume(event);
  }
  try {
    doc.body.append(notice);
    for (const type of EVENTS) listen(win, type, pointer, { capture: true, passive: false });
    listen(win, 'keydown', key); listen(win, 'keyup', key);
    listen(win, 'blur', () => stopPicking(), false);
    listen(doc, 'visibilitychange', () => { if (doc.hidden) stopPicking(); check(); });
    listen(threeSurface, 'webglcontextlost', () => finish('invalidated'));
    if (win.MutationObserver) {
      observer = new win.MutationObserver(check);
      observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
    }
    // Observe replacement of non-DOM Foundry context without patching native
    // methods. Every input/async result also rechecks before doing any work.
    timer = win.setInterval(check, 250);
    check();
    if (autoStart && !disposed) begin();
  } catch (error) { dispose(); throw error; }
  return { dispose, setMessage };
}
