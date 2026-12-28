// A small client-local working set for *derived* geometry. Only the live
// Foundry integration supplies this cache. Import checks, document guards and
// final permission/collision decisions always read the native documents.
// Scene.reset prepares fresh flag objects after embedded Token updates.
// Native Scene source data survives that reset. For adapters without a source
// compare JSON data only when references change, never on every frame.
export function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !sameData(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k) && sameData(a[k],b[k]));
}

export function createSceneRevisions(hooks) {
  let active, serial = 0;
  const reset = () => {
    if (active) active.invalid = true;
    active = undefined;
  };
  const reroute = () => {
    if (!active) return;
    active.routeRevision = ++serial;
    active.airspace = null;
  };
  const relevant = doc => !doc?.parent || doc.parent === active?.scene;
  for (const name of ["canvasReady", "canvasTearDown", "disconnect", "reconnect"]) hooks.on(name, reset);
  for (const name of ["createWall", "deleteWall"]) hooks.on(name, doc => { if (relevant(doc)) reset(); });
  hooks.on("updateWall", (doc, changes) => {
    if (!relevant(doc)) return;
    const keys = Object.keys(changes ?? {});
    if (keys.length && keys.every(k => k === "ds")) reroute();
    else reset();
  });
  for (const name of ["createTile", "updateTile", "deleteTile"]) hooks.on(name, doc => { if (relevant(doc)) reroute(); });
  hooks.on("updateScene", (doc, changes) => {
    if (doc !== active?.scene) return;
    // Foundry can animate darkness frequently. It has no effect on the layout.
    const keys = Object.keys(changes ?? {});
    if (!keys.length || keys.some(k => !["darkness", "environment", "environment.darknessLevel", "name", "navigation", "sort"].includes(k))) reset();
  });
  return (game, canvas) => {
    const scene = canvas?.scene, user = game?.user;
    if (!canvas?.ready || !scene || !user || game.socket?.connected === false) { reset(); return; }
    const grid = scene.grid, d = canvas.dimensions, flags = scene.flags?.["fvtt-browser-3d"];
    const source = scene._source?.flags?.["fvtt-browser-3d"];
    const pack = flags?.scenePackage, nav = flags?.surfaceNavigation;
    const stamp = [scene, scene.id, game.world?.id, user.id, user.role, user.isGM, scene.tokenVision,
      scene.width, scene.height, scene.padding, grid?.size, grid?.type, grid?.distance, grid?.units,
      d?.sceneX, d?.sceneY, d?.sceneWidth, d?.sceneHeight, scene.walls, scene.walls?.size ?? scene.walls?.length,
      flags?.groundElevation, scene.background?.src, pack?.id, pack?.src, pack?.revision, pack?.sha256,
      nav?.enabled, nav?.version, source?.scenePackage, source?.surfaceNavigation];
    if (!active || stamp.some((v, i) => v !== active.stamp[i])
      // A replacement within the existing prepared object is not Scene.reset.
      || ((!source?.scenePackage || active.flags === flags) && !sameData(pack, active.pack))
      || ((!source?.surfaceNavigation || active.flags === flags) && !sameData(nav, active.nav))) {
      reset();
      active = { stamp, scene, routeRevision: ++serial };
    } else if (active.surface && active.surface.source === active.nav) {
      // Rebind the prepared flag, retaining the validated immutable height
      // grid and keeping the native pre-write identity check meaningful.
      active.surface.source = nav;
    }
    active.flags = flags;
    active.pack = pack;
    active.nav = nav;
    return active;
  };
}
