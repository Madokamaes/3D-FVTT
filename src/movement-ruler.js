import { usesTurnMovement, evaluatePathBudget, measureRulerSegment } from './movement-budget.js';
import { supportedMajor } from './runtime-version.js';
// Read-only bridge to the installed Foundry 13.351 / dnd5e 5.2.5 ruler.
// The system owns speed selection, effects, fallback movement modes and colors.
// In particular, a red ruler is not a prohibition or a count of available Dash actions.
export const NEUTRAL_MOVEMENT_COLOR = 0x74d9ef;

const validCost = value => (Number.isFinite(value) && value >= 0) || value === Infinity;

// Native ruler labels collapse intermediate grid/terrain points, keeping their
// costs. Measuring those grid centers directly can invent vertical zigzags at
// a fractional elevation. Process history and proposed path as separate parts.
function rulerWaypoints(points) {
  const result = [];
  let carry = 0;
  for (const point of points) {
    if (!validCost(point.cost)) return null;
    if (point.intermediate) carry += point.cost;
    else {
      result.push({ ...point, cost: point.cost + carry });
      carry = 0;
    }
  }
  return result;
}

export function nativeMovementColor(context, document, token, waypoint) {
  const { game, canvas } = context;
  const config = context.CONFIG ?? globalThis.CONFIG;
  const Ruler = game?.dnd5e?.canvas?.TokenRuler5e;
  let ruler;
  try {
    // These protected hooks were audited at these versions. Do not run an
    // unfamiliar constructor or guess another system's movement budget.
    if (!supportedMajor(game?.version, 13) || game.system?.id !== 'dnd5e' || !supportedMajor(game.system.version, 5)
      || typeof Ruler !== 'function' || config?.Token?.rulerClass !== Ruler || !game.user?.id
      || token?.document !== document
      || !validCost(waypoint?.measurement?.cost)) return null;
    const actor = document.actor;
    if (!actor || (game.user.isGM !== true && actor.testUserPermission?.(game.user, 'OWNER') !== true)) return null;
    if (!actor.system?.isCreature || !actor.system.attributes?.movement) return null;
    const actionConfig = config.Token.movement?.actions?.[waypoint.action];
    if (!actionConfig?.visualize || actionConfig.teleport) return null;
    // Native destroy() also looks up the null highlight ID before draw(). Never
    // risk disposing a foreign layer registered under that unusual name.
    const grid = canvas?.interface?.grid;
    if (!grid?.highlightLayers || grid.highlightLayers[null] !== undefined
      || typeof grid.destroyHighlightLayer !== 'function') return null;
    const descriptor = Object.getOwnPropertyDescriptor(Ruler.prototype, '_getSegmentStyle');
    if (typeof descriptor?.value !== 'function') return null;
    const localPlan = Object.freeze({ [game.user.id]: Object.freeze({}) });
    const readOnlyToken = new Proxy(token, {
      get: (target, key) => key === '_plannedMovement' ? localPlan : Reflect.get(target, key, target),
      set: () => false, defineProperty: () => false, deleteProperty: () => false
    });
    // No draw(), refresh(), drag interaction, live ruler, DOM or broadcasts.
    // The private native style implementation needs its own correctly branded instance.
    ruler = new Ruler(readOnlyToken);
    const style = ruler._getSegmentStyle({ ...waypoint, actionConfig, userId: game.user.id });
    const palette = config.DND5E?.tokenRulerColors;
    const tier = ['normal', 'double', 'triple'].find(key => palette?.[key] === style?.color);
    return tier && Number.isInteger(style.color) && style.color >= 0 && style.color <= 0xffffff
      ? { color: style.color, tier } : null;
  } catch { return null; }
  finally { if (ruler) { try { ruler.destroy(); } catch { /* No live ruler or Token state to restore. */ } } }
}

/** Measure the proposed direct segment with native terrain, action costs and
 * recorded history. History is needed even for distance (alternating diagonals).
 * Call only after visibility/ownership checks and full-geometry permission. */
export function measureNativePreview(context, document, token, waypoints, options = {}) {
  const scene = context.canvas?.scene;
  if (scene) {
    if (scene.tokenVision !== false && !(context.game.user?.isGM && !context.gmVisionPreview)) return null;
    if (context.game.user?.isGM !== true && document.actor?.testUserPermission?.(context.game.user,'OWNER') !== true) return null;
    if ([0,1].includes(scene.grid?.type)) {
      const [origin,...points] = waypoints;
      const routeInfo = evaluatePathBudget(context,document,origin,points,{...options,limitMode:context.combatMovementLimit,
        movementMode:options.movementMode ?? (points.at(-1)?.action === 'fly' ? 'fly' : 'ground')});
      if (!usesTurnMovement(context,document) || routeInfo || scene.grid.type === 1) {
        const last = routeInfo?.segments.at(-1);
        const distance = routeInfo?.totalDistance ?? points.reduce((sum,p,i)=>sum+measureRulerSegment(context,document,i ? points[i-1] : origin,p).distance,0);
        return {distance,cost:routeInfo?.cost ?? null,totalCost:routeInfo?.totalCost ?? null,historyCost:routeInfo?.historyCost ?? null,
          color:last?.color ?? NEUTRAL_MOVEMENT_COLOR,tier:last?.tier ?? null,metric:'continuous',routeInfo};
      }
    }
  }
  if (typeof token?.createTerrainMovementPath !== 'function'
    || typeof token.measureMovementPath !== 'function'
    || typeof document.getCompleteMovementPath !== 'function') return null;
  const history = document.movementHistory;
  if (!Array.isArray(history) || history.length > 4096) return null;
  const terrain = token.createTerrainMovementPath(waypoints, { preview: true });
  const complete = document.getCompleteMovementPath(terrain);
  if (!Array.isArray(complete) || complete.length < 2 || complete.length > 8192) return null;
  const path = complete.map(waypoint => ({ ...waypoint }));
  const recorded = history.map(waypoint => ({ ...waypoint }));
  // Match native planned-movement preparation: freeze each proposed segment's
  // native cost, normalize the origin, then let the ruler remeasure the result.
  const initial = token.measureMovementPath([...recorded, ...path], { preview: true });
  if (initial?.waypoints?.length !== recorded.length + path.length) return null;
  for (let index = 0; index < path.length; index++) {
    const cost = initial.waypoints[recorded.length + index].backward?.cost ?? 0;
    if (!validCost(cost)) return null;
    path[index].cost = cost;
  }
  const previous = history.at(-1);
  if (previous) {
    if (typeof document.constructor.arePositionsEqual !== 'function') return null;
    path[0].action = document.constructor.arePositionsEqual(previous, path[0])
      ? previous.action : 'displace';
  }
  Object.assign(path[0], { terrain: null, snapped: false, explicit: false, checkpoint: true, cost: 0 });
  const rulerHistory = rulerWaypoints(recorded), rulerPath = rulerWaypoints(path);
  if (!rulerHistory || !rulerPath || rulerPath.length < 2) return null;
  const combined = [...rulerHistory, ...rulerPath];
  const measurement = token.measureMovementPath(combined, { preview: true });
  const origin = measurement?.waypoints?.[rulerHistory.length];
  const endpoint = measurement?.waypoints?.at(-1);
  if (!origin || !endpoint || measurement.waypoints.length !== combined.length
    || ![origin.distance, endpoint.distance].every(Number.isFinite)
    || !validCost(origin.cost) || !validCost(endpoint.cost)) return null;
  const distance = endpoint.distance - origin.distance;
  if (!Number.isFinite(distance) || distance < 0) return null;
  const cost = endpoint.cost === Infinity ? Infinity : endpoint.cost - origin.cost;
  if (!validCost(cost)) return null;
  const feedback = nativeMovementColor(context, document, token,
    { ...rulerPath.at(-1), measurement: endpoint });
  return { distance, cost, totalCost: endpoint.cost, historyCost: origin.cost,
    color: feedback?.color ?? NEUTRAL_MOVEMENT_COLOR, tier: feedback?.tier ?? null };
}
