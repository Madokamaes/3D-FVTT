// An owned Item on a GM client may be executing on behalf of another player.
// Require the real local input object carried by Foundry/HUDs, not a serialized
// event, a workflow author guess, or an unrelated recent click timestamp.
export function localNativeUseEvent(view, event) {
  const EventClass = view?.root?.ownerDocument?.defaultView?.Event;
  const native = event?.originalEvent ?? event;
  return typeof EventClass === "function" && native instanceof EventClass && native.isTrusted === true
    && ["click", "dblclick", "pointerup", "mouseup", "keydown", "keyup", "contextmenu"].includes(native.type);
}

// Only a live Three board can acquire a paid landing. Keep native 2D use,
// including its subsequent actions, untouched even while a view is parked.
export function landingView(view) {
  if (!view?.root?.isConnected || view.root.hidden || view.closed || view.parked || view.failed
    || view.windowControls?.collapsed || view.windowControls?.suspended || view.watchKey
    || !view.renderer?.domElement?.isConnected || typeof view.teleportPoint !== 'function') return null;
  return view;
}

const pointSpells = new Set(['misty-step', 'far-step', 'dimension-door', 'thunder-step', 'vortex-warp']);
export function isPointTeleport(activity) {
  return activity?.item?.type === 'spell' && pointSpells.has(activity.item.system?.identifier);
}

export function localLandingView(getView, usage) {
  const view = landingView(getView());
  if (!view || usage?.cause || usage?.midiOptions?.rollAs || usage?.create === false
    || usage?.consume === false || !localNativeUseEvent(view, usage?.event)) return null;
  return view;
}

// Combat flags also change when a native action is paid. That must not
// invalidate the landing granted by the very same cast.
export function landingTurn(game) {
  const c = game.combat;
  return c ? `${c.id}/${c.round}/${c.turn}/${c.started}` : '';
}

const dimensions = ['x', 'y', 'elevation', 'width', 'height'];
export function landingPosition({x, y, elevation, width, height}) {
  return {x, y, elevation, width, height};
}
export function samePosition(token, origin) {
  return !!token && !!origin && dimensions.every(k => token[k] === origin[k]);
}
