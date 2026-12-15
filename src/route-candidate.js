// One candidate per token. Only cache public geometry, never budget, permission,
// fog, or the result of a native wall/terrain query. The caller must recheck
// every edge before using a candidate and still submit through Foundry.
const recent = new WeakMap();
const position = p => [p.x, p.y, p.elevation, p.width, p.height, p.shape, p.surfaceTarget === true];
const clone = route => route.map(p => ({ ...p }));

export function routeCandidate(context, doc, kind, from, to, preview, fallbackStamp) {
  const { canvas: { scene }, game, gmVisionPreview, geometryCache: cache } = context;
  if (scene.tokenVision !== false && !(game.user.isGM && !gmVisionPreview)) return;
  const live = cache && cache.scene === scene && !cache.invalid;
  if (!live && !(preview && fallbackStamp)) return;
  const revision = live ? cache.routeRevision : fallbackStamp();
  const key = JSON.stringify([kind, position(from), position(to), doc.movementAction, doc.width, doc.height, doc.shape,
    game.world?.id, game.user.id, game.user.isGM, gmVisionPreview, scene.id, scene.tokenVision]);
  const valid = () => !live || !cache.invalid && cache.routeRevision === revision;
  return {
    read(clear) {
      const saved = recent.get(doc);
      if (!saved || saved.scene !== scene || saved.revision !== revision || saved.key !== key || !valid()) return;
      let prior = from;
      for (const p of saved.route) {
        if (!clear(prior, p)) { recent.delete(doc); return; }
        prior = p;
      }
      return clone(saved.route);
    },
    save(route) {
      // Validation on a hit is synchronous. Leave unusually long routes to
      // the regular time-sliced planner rather than stall a pointer frame.
      if (preview && valid() && route.length && route.length <= 64)
        recent.set(doc, { scene, revision, key, route: clone(route) });
      return route;
    }
  };
}
