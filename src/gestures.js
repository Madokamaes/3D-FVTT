// A click is not a camera drag. Track maximum travel (even if the mouse returns
// to its start) and cancel on focus/capture/multiple-pointer interruptions.
export function bindSurfaceTap(surface, onTap, { win = window, doc = document, threshold = 5, button = 0, accept = () => true } = {}) {
  const buttons = button === 2 ? 2 : 1;
  let gesture = null, disposed = false, revision = 0;
  const cancel = () => { gesture = null; revision++; };
  const down = event => {
    if (gesture) { cancel(); return; }
    if (!accept() || event.button !== button || event.buttons !== buttons || event.isPrimary === false || event.pointerType === "touch") return;
    revision++;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
  };
  const move = event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    if (event.buttons !== buttons) { cancel(); return; }
    gesture.dragged ||= Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > threshold;
  };
  const up = event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    const current = gesture;
    gesture = null;
    if (event.button !== button || event.buttons !== 0 || current.dragged
      || Math.hypot(event.clientX - current.x, event.clientY - current.y) > threshold) return;
    const rect = surface.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientY < rect.top || event.clientX >= rect.left + rect.width || event.clientY >= rect.top + rect.height) return;
    // OrbitControls must first receive its normal pointerup on ownerDocument.
    const point = { clientX: event.clientX, clientY: event.clientY,
      shiftKey: !!event.shiftKey, ctrlKey: !!event.ctrlKey, metaKey: !!event.metaKey, altKey: !!event.altKey };
    const currentRevision = revision;
    queueMicrotask(() => { if (!disposed && revision === currentRevision) onTap(point); });
  };
  // A normal OrbitControls pointerup releases capture after our up handler.
  // Only an unexpected loss during an active gesture should cancel a tap.
  const lost = () => { if (gesture) cancel(); };
  const visibility = () => { if (doc.hidden) cancel(); };
  const listeners = [[surface, "pointerdown", down], [doc, "pointermove", move], [doc, "pointerup", up],
    [surface, "pointercancel", cancel], [surface, "lostpointercapture", lost],
    [win, "blur", cancel], [doc, "visibilitychange", visibility]];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, true);
  return { cancel, dispose() { disposed = true; cancel(); for (const [target, type, fn] of listeners) target.removeEventListener(type, fn, true); } };
}
