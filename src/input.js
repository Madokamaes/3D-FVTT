// OrbitControls listens for pointermove/up on ownerDocument. Never block those
// on an ancestor, or its gesture remains active after releasing the mouse.
export const BLOCKED_PANEL_EVENTS = ["pointerdown", "click", "dblclick", "wheel", "contextmenu"];

export function isolatePanel(root) {
  const stop = event => event.stopPropagation();
  for (const type of BLOCKED_PANEL_EVENTS) root.addEventListener(type, stop);
  return () => { for (const type of BLOCKED_PANEL_EVENTS) root.removeEventListener(type, stop); };
}

// Recover missing release events on window blur, tab switching or lost capture.
// Use the public DOM pointercancel event, not OrbitControls private fields.
export function guardPointerRelease(surface, win = window, doc = document) {
  const pointers = new Map();
  const down = event => pointers.set(event.pointerId, event.pointerType);
  const up = event => pointers.delete(event.pointerId);
  const cancel = id => {
    if (!pointers.has(id)) return;
    const type = pointers.get(id);
    pointers.delete(id);
    surface.dispatchEvent(new win.PointerEvent("pointercancel", { pointerId: id, pointerType: type, bubbles: true }));
  };
  const cancelAll = () => { for (const id of [...pointers.keys()]) cancel(id); };
  const move = event => {
    if (event.pointerType !== "touch" && event.buttons === 0) cancel(event.pointerId);
  };
  const lost = event => cancel(event.pointerId);
  const visibility = () => { if (doc.hidden) cancelAll(); };
  surface.addEventListener("pointerdown", down, true);
  surface.addEventListener("pointerup", up, true);
  surface.addEventListener("pointercancel", up, true);
  surface.addEventListener("lostpointercapture", lost);
  doc.addEventListener("pointermove", move, true);
  win.addEventListener("blur", cancelAll);
  doc.addEventListener("visibilitychange", visibility);
  return () => {
    surface.removeEventListener("pointerdown", down, true);
    surface.removeEventListener("pointerup", up, true);
    surface.removeEventListener("pointercancel", up, true);
    surface.removeEventListener("lostpointercapture", lost);
    doc.removeEventListener("pointermove", move, true);
    win.removeEventListener("blur", cancelAll);
    doc.removeEventListener("visibilitychange", visibility);
    pointers.clear();
  };
}
