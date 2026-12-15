// Use the 3D pointer, never the stale hover state of the canvas underneath it.
export function bindTargetKey(surface, root, onTarget, {doc = document, win = window, enabled = () => true} = {}) {
  let point = null;
  const move = event => { point = {clientX:event.clientX, clientY:event.clientY}; };
  const leave = () => { point = null; };
  const eligible = event => {
    if (!point || !enabled() || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return false;
    if (event.code !== "KeyT" && event.key?.toLowerCase() !== "t") return false;
    if (event.target?.closest?.("input, textarea, select, .fvtt3d-input-settings, .fvtt3d-settings-content, .fvtt3d-tool, [contenteditable='true'], [role='textbox']")) return false;
    const focused = doc.activeElement;
    const hud = focused?.closest?.("#token-action-hud-app, #bg3-hotbar, #bg3-hotbar-container");
    if (focused && focused !== doc.body && !root.contains(focused) && !hud) return false;
    return doc.elementFromPoint(point.clientX, point.clientY) === surface;
  };
  const key = event => {
    if (!eligible(event)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.type === "keydown" && !event.repeat) onTarget({...point, releaseOthers:!event.shiftKey});
  };
  surface.addEventListener("pointermove", move);
  surface.addEventListener("pointerleave", leave);
  win.addEventListener("blur", leave);
  // Capture before FVTT's window bubbling handler, including when body has focus.
  win.addEventListener("keydown", key, true);
  win.addEventListener("keyup", key, true);
  return () => {
    surface.removeEventListener("pointermove", move); surface.removeEventListener("pointerleave", leave);
    win.removeEventListener("blur", leave); win.removeEventListener("keydown", key, true); win.removeEventListener("keyup", key, true);
    point = null;
  };
}

