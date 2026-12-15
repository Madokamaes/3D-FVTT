// A small client-local working set for *derived* geometry. Only the live
// Foundry integration supplies this cache. Import checks, document guards and
// final permission/collision decisions always read the native documents.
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
    const stamp = [scene, scene.id, game.world?.id, user.id, user.role, user.isGM, scene.tokenVision,
      scene.width, scene.height, scene.padding, grid?.size, grid?.type, grid?.distance, grid?.units,
      d?.sceneX, d?.sceneY, d?.sceneWidth, d?.sceneHeight, scene.walls, scene.walls?.size ?? scene.walls?.length,
      flags?.scenePackage, flags?.surfaceNavigation, flags?.groundElevation, scene.background?.src];
    if (!active || stamp.some((v, i) => v !== active.stamp[i])) {
      reset();
      active = { stamp, scene, routeRevision: ++serial };
    }
    return active;
  };
}
