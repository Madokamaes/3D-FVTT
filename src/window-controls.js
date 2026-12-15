import { updateTool } from "./board-tool.js";

export function fitWindow(rect, viewport) {
  const availableW = Math.max(1, viewport.width - 16), availableH = Math.max(1, viewport.height - 16);
  const width = Math.min(availableW, Math.max(Math.min(420, availableW), rect.width));
  const height = Math.min(availableH, Math.max(Math.min(440, availableH), rect.height));
  return { width, height, left: Math.max(8, Math.min(viewport.width - width - 8, rect.left)),
    top: Math.max(8, Math.min(viewport.height - height - 8, rect.top)) };
}

// Explicit pointer-captured resizing works even when the browser's native CSS
// resize corner is hidden by Foundry styles. No global input interception.
// Maximization fills the browser content viewport, never the OS. The native
// sidebar overlays it at Foundry's own higher application layer; opening the
// sidebar must not resize the 3D camera or the underlying 2D canvas.
// It never calls the Fullscreen API or
// changes Foundry settings, the 2D canvas, native applications or HUD ownership.
export function bindWindowControls(root, header, grip, maximize, collapse, win = window, { onPresentationChange } = {}) {
  let gesture = null, maximized = false, collapsed = false, normal = null, expanded = null, disposed = false;
  const body = root.ownerDocument?.body, removers = [];
  let observer = null, suspension = null;
  const suspensions = new Set();
  const savedRootMaximized = root.classList.contains?.('fvtt3d-maximized') ?? false;
  const savedBodyMaximized = body?.classList.contains('fvtt3d-maximized') ?? false;
  const savedCollapsed = root.classList.contains?.('fvtt3d-collapsed') ?? false;
  const savedStyle = ['left', 'top', 'width', 'height'].map(name => [name, root.style[name]]);
  const savedGrip = grip.hidden;
  const on = (target, type, fn) => { target.addEventListener(type, fn); removers.push(() => target.removeEventListener(type, fn)); };
  const setClass = (node, name, value) => value ? node?.classList.add(name) : node?.classList.remove(name);
  const presentation = () => {
    setClass(root, 'fvtt3d-maximized', maximized && !collapsed || savedRootMaximized);
    setClass(body, 'fvtt3d-maximized', !suspensions.size && (maximized && !collapsed || savedBodyMaximized));
    updateTool(maximize, maximized ? '还原窗口' : '最大化棋盘', maximized ? 'fa-compress' : 'fa-expand');
    maximize.setAttribute('aria-pressed', String(maximized));
    grip.hidden = maximized || collapsed;
    onPresentationChange?.({ maximized, collapsed, suspended: suspensions.size > 0 });
  };
  const viewport = () => ({ width: win.innerWidth, height: win.innerHeight });
  const rect = () => { const r = root.getBoundingClientRect(); return { left:r.left, top:r.top, width:r.width, height:r.height }; };
  const write = r => {
    for (const k of ['left', 'top', 'width', 'height']) {
      const value = `${r[k]}px`;
      if (root.style[k] !== value) root.style[k] = value;
    }
  };
  const apply = r => write(fitWindow(r, viewport()));
  // Only the browser viewport determines the maximized surface. In particular,
  // never reserve the sidebar's animated width or change native board geometry.
  const full = () => {
    // Do not route maximization through the normal-window safety margins.
    write({ left: 0, top: 0, width: Math.max(1, win.innerWidth), height: Math.max(1, win.innerHeight) });
  };

  const cancelGesture = () => {
    const active = gesture; gesture = null;
    if (active?.surface.hasPointerCapture?.(active.id)) active.surface.releasePointerCapture(active.id);
  };
  const expand = () => {
    if (disposed || suspensions.size || !collapsed) return;
    collapsed = false; root.classList.remove('fvtt3d-collapsed'); updateTool(collapse, '收起窗口', 'fa-minus');
    collapse.setAttribute('aria-expanded', 'true');
    presentation();
    if (maximized) full(); else apply(expanded);
  };
  for (const [surface, mode] of [[header, 'move'], [grip, 'resize']]) {
    on(surface, 'pointerdown', event => {
      if (event.button !== 0 || suspensions.size || maximized || (mode === 'resize' && collapsed) || (mode === 'move' && event.target.closest("button, input, textarea, select, summary, .fvtt3d-input-settings, [contenteditable='true'], [role='button']"))) return;
      cancelGesture();
      gesture = { mode, id:event.pointerId, x:event.clientX, y:event.clientY, rect:rect(), surface };
      surface.setPointerCapture(event.pointerId); event.preventDefault();
    });
    on(surface, 'pointermove', event => {
      if (!gesture || gesture.id !== event.pointerId) return;
      if (event.buttons === 0) { cancelGesture(); return; }
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      const r = { ...gesture.rect };
      if (gesture.mode === 'resize') { r.width += dx; r.height += dy; }
      else { r.left += dx; r.top += dy; }
      if (collapsed) {
        const v = viewport();
        r.left = Math.max(8, Math.min(v.width - r.width - 8, r.left));
        r.top = Math.max(8, Math.min(v.height - r.height - 8, r.top));
        expanded = { ...expanded, left:r.left, top:r.top }; write(r);
      } else apply(r);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(surface, type, cancelGesture);
  }
  on(win, 'blur', cancelGesture);
  const restore = () => {
    if (disposed || suspensions.size || !maximized) return false;
    cancelGesture();
    maximized = collapsed = false;
    root.classList.remove('fvtt3d-collapsed');
    updateTool(collapse, '收起窗口', 'fa-minus'); collapse.setAttribute('aria-expanded', 'true');
    presentation(); apply(normal);
    return true;
  };
  on(maximize, 'click', () => {
    if (suspensions.size) return;
    cancelGesture();
    if (maximized) { restore(); return; }
    expand(); normal = rect(); maximized = true; presentation(); full();
    // The header is hidden while maximized. Do not strand keyboard focus on
    // its now-hidden button or leave an open settings dropdown over the map.
    header.querySelector?.('.fvtt3d-input-settings[open]')?.removeAttribute('open');
    root.querySelector?.('.fvtt3d-stage')?.focus({ preventScroll: true });
  });
  const sizeCollapsed = () => {
    apply(maximized ? normal : expanded);
    root.style.height = `${header.getBoundingClientRect().height + 2}px`;
  };
  on(collapse, 'click', () => {
    if (suspensions.size) return;
    cancelGesture();
    if (collapsed) { expand(); return; }
    expanded = rect(); collapsed = true; root.classList.add('fvtt3d-collapsed');
    presentation(); sizeCollapsed();
    updateTool(collapse, '展开窗口', 'fa-window-maximize'); collapse.setAttribute('aria-expanded', 'false');
  });
  on(win, 'resize', () => {
    cancelGesture();
    if (suspensions.size) return;
    if (collapsed) sizeCollapsed(); else if (maximized) full(); else apply(rect());
  });
  collapse.setAttribute('aria-expanded', 'true'); presentation(); apply(rect());
  const restoreSuspensionStyle = () => {
    if (!suspension) return;
    if (suspension.display) root.style.setProperty('display', suspension.display, suspension.priority);
    else root.style.removeProperty('display');
    suspension = null;
  };
  // An explicitly delegated native targeting workflow may temporarily borrow
  // the 2D board. Leases keep overlapping workflows from restoring too early,
  // and a late completion after close cannot resurrect the view or chrome.
  const suspend = () => {
    if (disposed) return () => {};
    cancelGesture();
    if (!suspensions.size) suspension = { rect: rect(), display: root.style.getPropertyValue('display'), priority: root.style.getPropertyPriority('display') };
    const lease = {}; suspensions.add(lease);
    root.style.setProperty('display', 'none', 'important'); presentation();
    return () => {
      if (!suspensions.delete(lease) || disposed || suspensions.size) return;
      if (!root.isConnected) { dispose(); return; }
      const previous = suspension.rect;
      restoreSuspensionStyle(); presentation();
      if (collapsed) sizeCollapsed(); else if (maximized) full(); else apply(previous);
    };
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true; cancelGesture(); observer?.disconnect();
    suspensions.clear(); restoreSuspensionStyle();
    for (const remove of removers) remove();
    maximized = collapsed = false;
    setClass(root, 'fvtt3d-maximized', savedRootMaximized);
    setClass(body, 'fvtt3d-maximized', savedBodyMaximized);
    setClass(root, 'fvtt3d-collapsed', savedCollapsed);
    for (const [name, value] of savedStyle) root.style[name] = value ?? '';
    grip.hidden = savedGrip;
    updateTool(maximize, '最大化棋盘', 'fa-expand'); maximize.setAttribute('aria-pressed', 'false');
    updateTool(collapse, '收起窗口', 'fa-minus'); collapse.setAttribute('aria-expanded', 'true');
    onPresentationChange?.({ maximized, collapsed, suspended: false });
  };
  if (body && win.MutationObserver) {
    observer = new win.MutationObserver(() => {
      if (!root.isConnected) dispose();
    });
    for (let parent = root.parentNode ?? body; parent; parent = parent.parentElement) {
      observer.observe(parent, { childList: true });
      if (parent === body) break;
    }
  }
  return { get collapsed() { return collapsed || suspensions.size > 0; }, get maximized() { return maximized; },
    get suspended() { return suspensions.size > 0; }, expand, restore, suspend, dispose };
}
