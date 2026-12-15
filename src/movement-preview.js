import { measureRulerSegment, usesTurnMovement } from './movement-budget.js';
import { measureNativePreview, NEUTRAL_MOVEMENT_COLOR } from './movement-ruler.js';

// Native collision checks must stay on the main thread. Between short slices
// the browser can dispatch input or paint, even on a high-refresh display.
export async function runPreviewSearch(iterator, { signal, check = () => {}, yieldTask =
  () => globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0)) }) {
  try {
    for (;;) {
      signal.throwIfAborted();
      check();
      const until = performance.now() + 3;
      do {
        const step = iterator.next();
        if (step.done) return step.value;
      } while (performance.now() < until);
      await yieldTask();
    }
  } finally { iterator.return?.(); }
}

// Read-only adapter. The existing action adapter validates scene, permissions and
// connectivity before calling this function. Submission still goes through move().
export function previewNativeMove(context, doc, point, snapDestination, options = {}) {
  const { canvas, game } = context;
  const destination = snapDestination(context, doc, point);
  const { sceneX, sceneY } = canvas.dimensions;
  const size = canvas.scene.grid.size;
  const base = canvas.scene.flags?.['fvtt-browser-3d']?.groundElevation ?? 0;
  const unit = canvas.scene.grid.distance;
  const fullGeometry = canvas.scene.tokenVision === false ||
    (game.user.isGM === true && context.gmVisionPreview !== true);
  // Native animation display fields are the only allowed origin in masked view.
  // _source may already contain a committed destination that is not yet visible.
  const source = fullGeometry ? (doc._source ?? doc) : doc;
  const sourceElevation = Number.isFinite(source.elevation) ? source.elevation : doc.elevation;
  const center = {
    x: destination.x + doc.width * size / 2,
    y: destination.y + doc.height * size / 2,
    elevation: destination.elevation
  };
  const result = {
    point: [(center.x - sceneX) / size, (center.y - sceneY) / size],
    elevation: (destination.elevation - base) / unit,
    distance: measureRulerSegment(context,doc,{x:source.x,y:source.y,elevation:sourceElevation},destination).distance,
    units: String(canvas.scene.grid.units ?? ''),
    freeMove: !usesTurnMovement(context,doc), metric: 'straight', blocked: null, measuredDistance: null,
    movementCost: null, totalCost: null, historyCost: null,
    color: NEUTRAL_MOVEMENT_COLOR, tier: null,
    source: [(source.x - sceneX) / size + doc.width / 2,
      (source.y - sceneY) / size + doc.height / 2]
  };
  if (destination.truncated) result.truncated = true;
  if (destination.surfaceTarget === true) result.movePoint = [...result.point,destination.elevation];
  if (destination.surfacePath && fullGeometry) {
    result.sourceElevation = (sourceElevation - base) / unit;
    result.path = [[...result.source.slice(0, 1), result.sourceElevation, result.source[1]],
      ...destination.surfacePath.map(p => [(p.x - sceneX) / size + doc.width / 2, (p.elevation - base) / unit, (p.y - sceneY) / size + doc.height / 2])];
    result.surfaceRoute = true;
    result.aerialRoute = destination.aerialRoute === true;
    result.aerialNotice = destination.aerialNotice;
    result.distance = result.path.slice(1).reduce((total, p, i) => total + Math.hypot(...p.map((v, axis) => v - result.path[i][axis])) * unit, 0);
  }
  // Never probe undisclosed geometry through repeated collision tests. A masked
  // player/GM-preview gets only a destination and explicitly unvalidated distance.
  if (!fullGeometry) return result;
  const token = canvas.tokens.get(doc.id);
  try {
    const blocked = destination.surfacePath ? (destination.surfaceWallsChecked === true ? false : undefined) : token?.checkCollision?.(center, { type: 'move', mode: 'any' });
    if (typeof blocked === 'boolean') result.blocked = blocked;
  } catch { /* A third-party backend may not support this read-only query. */ }
  try {
    const path = [
      { x: source.x, y: source.y, elevation: sourceElevation, width: doc.width, height: doc.height, shape: doc.shape },
      ...(destination.surfacePath ?? [{ x: destination.x, y: destination.y, elevation: destination.elevation, ...(destination.action ? { action: destination.action } : {}) }]).map(p => ({ ...p, width: doc.width, height: doc.height, shape: doc.shape }))
    ];
    const native = measureNativePreview(context, doc, token, path, options);
    if (native) {
      Object.assign(result, { measuredDistance: native.distance, metric: native.metric ?? 'native',
        movementCost: native.cost, totalCost: native.totalCost, historyCost: native.historyCost,
        color: native.color, tier: native.tier, routeInfo:native.routeInfo ?? null });
      return result;
    }
    // Basic document measurement respects the grid, but cannot prove terrain or
    // cumulative cost. Keep it unclassified rather than infer a speed band.
    const measured = doc.measureMovementPath?.(path);
    if (Number.isFinite(measured?.distance) && measured.distance >= 0) {
      result.measuredDistance = measured.distance;
      result.metric = 'native';
    }
  } catch { /* Keep the Euclidean estimate, never invent path/cost results. */ }
  return result;
}

// Only a full-visibility measurement may supply a route or a budget. Convert
// native top-left pixel coordinates to the token centre in board units.
export function dragRouteVisual(preview, frame, token) {
  if (preview?.blocked === true) return {};
  const budget = preview?.routeInfo;
  const point = p => [(p.x-frame.sceneX)/frame.size + token.width/2,
    (p.elevation-frame.baseElevation)/frame.distance, (p.y-frame.sceneY)/frame.size + token.depth/2];
  const segments = budget?.segments?.map(({ from, to, tier }) => ({ from: point(from), to: point(to), tier }))
    ?? preview?.path?.slice(1).map((to,i) => ({ from: preview.path[i], to, tier: preview.tier }));
  const stop = budget?.clamped ? (budget.nativeEnd ? point(budget.nativeEnd) : segments?.[0]?.from)
    : preview?.truncated ? (segments?.at(-1)?.to ?? [preview.point[0], preview.elevation, preview.point[1]]) : null;
  return { segments, stop, truncated: preview?.truncated, clamped: budget?.clamped, overLimit: budget?.overLimit,
    cost: budget?.acceptedCost ?? preview?.movementCost, remaining: budget?.remainingAfter };
}

export function previewLabel(result) {
  if (!result) return '';
  const value = result.measuredDistance ?? result.distance;
  const distance = `${Number(value.toFixed(2))} ${result.units}`.trim();
  const metric = result.metric === 'continuous' ? '连续路段测距' : result.metric === 'native' ? '原生路段测距' : result.aerialRoute ? '三维路线距离估计' : result.surfaceRoute ? '格路线距离估计' : '直线距离';
  const status = result.blocked === true ? '直线路段受阻；可提交由 FVTT 裁定' :
    result.blocked === false ? (result.aerialRoute ? '已按三维障碍物选路；最终仍由原生约束' : result.surfaceRoute ? '已按站立面与楼梯／梯子选路；最终仍由原生约束' : '直线路段无墙体阻挡；非自动寻路') : '路径与阻挡未验证';
  if (result.freeMove) return `${metric} ${distance} · ${status}${result.aerialNotice ? ` · ${result.aerialNotice}` : ''}`;
  const budget = result.routeInfo ? (result.routeInfo.warning || `剩余移动力 ${displayNumber(result.routeInfo.remaining)} ${result.units}`) : result.tier ? `${result.metric === 'continuous' ? '路程' : '原生'}${({ normal: '绿', double: '黄', triple: '红' })[result.tier]}档（含已记录移动代价；不代表移动禁令）`
    : '速度分档未验证';
  return `${metric} ${distance} · ${status} · ${budget} · 最终移动及代价由 FVTT 裁定${result.aerialNotice ? ` · ${result.aerialNotice}` : ''}`;
}

const displayNumber = value => value === Infinity ? '∞' : String(Number(value.toFixed(2)));

export function previewHeadLabel(result) {
  if (!result) return '';
  const distance = result.measuredDistance ?? result.distance;
  const lines = [`${['native','continuous'].includes(result.metric) ? '' : '≈ '}${displayNumber(distance)} ${result.units}`.trim()];
  if (result.movementCost !== null && result.movementCost !== undefined
    && result.movementCost !== distance) lines.push(`代价 ${displayNumber(result.movementCost)}`);
  if (result.historyCost > 0) lines.push(`累计 ${displayNumber(result.totalCost)}`);
  if (result.routeInfo?.warning) lines.push(result.routeInfo.warning);
  if (!result.freeMove && !result.tier) lines.push('分档未验证');
  return lines.join('\n');
}

// DOM labels must obey the same current-only mask as their Three.js ghost.
export function previewHeadVisible(snapshot, point) {
  const vision = snapshot?.vision;
  if (vision?.mode === 'full' || vision?.mode === 'off') return true;
  if (vision?.mode !== 'masked' || !Array.isArray(point)) return false;
  const [width, depth] = vision.bounds ?? [snapshot.width, snapshot.depth];
  if (!(width > 0 && depth > 0) || point[0] < 0 || point[1] < 0 || point[0] >= width || point[1] >= depth) return false;
  const x = Math.floor(point[0] / width * vision.width), y = Math.floor(point[1] / depth * vision.height);
  return vision.pixels?.[(y * vision.width + x) * 4] >= 128;
}

export function normalizePreferences(value = {}, mac = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) value = {};
  const sensitivity = input => {
    const number = Number(input);
    return Number.isFinite(number) ? Math.min(2, Math.max(.4, number)) : 1;
  };
  const threshold = Number(value.threshold);
  return {
    profile: ['mouse', 'trackpad'].includes(value.profile) ? value.profile : mac ? 'trackpad' : 'mouse',
    sensitivity: sensitivity(value.sensitivity),
    keyboardPan: sensitivity(value.keyboardPan),
    keyboardTurn: sensitivity(value.keyboardTurn),
    threshold: Number.isFinite(threshold) ? Math.min(16, Math.max(3, threshold)) : 5
  };
}
