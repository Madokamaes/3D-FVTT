import { compileTerrain, terrainHeight, onTerrain } from './terrain-grid.js';
import { searchNavigationNodes } from './path-smoothing.js';
import { compileLayeredNavigation, layeredSurfaceSupport, planLayeredSegment, searchLayeredPath, layeredLevelStep } from './layered-navigation.js';

// Explicit surface topology. Coordinates are local grid cells; heights are absolute
// native Scene distance units (e.g. feet), never Three.js units or model metres.
export const SURFACE_FLAG = 'fvtt-browser-3d';
class GradeBreak extends Error {}
const EPS = 1e-7;
const fail = message => { throw new Error(message); };
const finite = n => typeof n === 'number' && Number.isFinite(n);
const sameHeight = (a, b) => Math.abs(a - b) <= EPS;
const key = ([x, y]) => `${x},${y}`;
const edgeKey = (a, b) => `${key(a)}>${key(b)}`;

/** Missing/disabled data is deliberately not an inferred floor or roof. */
export function compileSurfaceNavigation(value, scene, dimensions) {
  if (!value || value.enabled !== true) return null;
  const g = value.grid, native = scene?.grid;
  if (![1,2].includes(value.version) || !g || ![0, 1].includes(native?.type)
    || ![g.columns, g.rows].every(n => Number.isInteger(n) && n > 0 && n <= 672)
    || g.columns * g.rows > 268800 || !finite(g.size) || !(g.size > 0)
    || !finite(g.distance) || !(g.distance > 0) || typeof g.units !== 'string'
    || native.size !== g.size || native.distance !== g.distance || native.units !== g.units
    || !dimensions || ![dimensions.sceneX, dimensions.sceneY, dimensions.sceneWidth, dimensions.sceneHeight].every(finite)
    || dimensions.sceneWidth !== g.columns * g.size || dimensions.sceneHeight !== g.rows * g.size
    || (finite(scene.width) && scene.width !== dimensions.sceneWidth) || (finite(scene.height) && scene.height !== dimensions.sceneHeight))
    fail('高度地图与当前场景格距、单位或实际边界不一致；请先修复或关闭此场景的地形导航');
  if (value.version === 2) return compileLayeredNavigation(value,g,dimensions);
  if (!Array.isArray(value.heights) || value.heights.length !== g.rows
    || value.heights.some(row => !Array.isArray(row) || row.length !== g.columns
      || row.some(h => h !== null && (!finite(h) || Math.abs(h) > 1e6))))
    fail('单高度地图必须为每一格提供唯一高程或 null 禁行标记');
  if (!Array.isArray(value.links) || value.links.length > 10000) fail('梯子连接数据无效');
  const terrain = compileTerrain(value.terrain,g);
  const links = new Map(), ids = new Set();
  const cell = p => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger)
    && p[0] >= 0 && p[0] < g.columns && p[1] >= 0 && p[1] < g.rows;
  for (const link of value.links) {
    if (!link || typeof link.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(link.id) || ids.has(link.id)
      || !['ladder', 'climb'].includes(link.kind) || typeof link.bidirectional !== 'boolean'
      || !cell(link.from) || !cell(link.to)
      || Math.abs(link.from[0] - link.to[0]) + Math.abs(link.from[1] - link.to[1]) !== 1)
      fail('梯子必须连接两格正交相邻的有效落脚点，且标识唯一');
    const a = value.heights[link.from[1]][link.from[0]], b = value.heights[link.to[1]][link.to[0]];
    if (!finite(a) || !finite(b) || sameHeight(a, b)) fail('梯子两端必须有明确且不同的站立高程');
    const add = (from, to) => {
      const k = edgeKey(from, to);
      if (links.has(k)) fail('同一方向的梯子连接不能重复');
      links.set(k, Object.freeze({ id: link.id, kind: link.kind }));
    };
    add(link.from, link.to);
    if (link.bidirectional) add(link.to, link.from);
    ids.add(link.id);
  }
  return Object.freeze({ ...g, ...(terrain?{terrain}:{}), x: dimensions.sceneX, y: dimensions.sceneY,
    heights: Object.freeze(value.heights.map(row => Object.freeze([...row]))), links });
}

export function readSurfaceNavigation(scene, dimensions, cache) {
  const value = scene?.flags?.[SURFACE_FLAG]?.surfaceNavigation;
  if (!cache || cache.invalid || cache.scene !== scene) return compileSurfaceNavigation(value, scene, dimensions);
  if (cache.surface?.source !== value || !cache.surface) {
    cache.surface = { source: value, compiled: compileSurfaceNavigation(value, scene, dimensions) };
  }
  return cache.surface.compiled;
}

export function nativeSurfacePosition(nav, token) {
  return { x: (token.x - nav.x) / nav.size, y: (token.y - nav.y) / nav.size,
    width: token.width, height: token.height, elevation: token.elevation,
    ...(token.surfaceTarget === true ? {surfaceTarget:true} : {}) };
}

/** Conservative rectangular footprint, including partially occupied cells.
 * A round token does not squeeze through a corner using an invisible radius. */
export function surfaceSupport(nav, p, options = {}) {
  if (nav.version === 2) return layeredSurfaceSupport(nav,p,options);
  if (!p || ![p.x, p.y, p.width, p.height].every(finite) || p.width <= 0 || p.height <= 0
    || p.x < -EPS || p.y < -EPS || p.x + p.width > nav.columns + EPS || p.y + p.height > nav.rows + EPS)
    fail('棋子必须完整落在实际地图边界内');
  const cells = [], x0 = Math.floor(p.x + EPS), y0 = Math.floor(p.y + EPS);
  const x1 = Math.ceil(p.x + p.width - EPS), y1 = Math.ceil(p.y + p.height - EPS);
  let elevation, mixed=false, graded=!!nav.terrain;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const h = nav.heights[y]?.[x];
    if (!finite(h)) fail('棋子足迹覆盖了不可站立的格子');
    if (elevation !== undefined && !sameHeight(elevation, h)) mixed=true;
    if(graded && !onTerrain(nav,x,y)) graded=false;
    elevation = h; cells.push([x, y]);
  }
  if (!cells.length) fail('棋子尺寸无效');
  if(graded) return {elevation:terrainHeight(nav.terrain,p.x+p.width/2,p.y+p.height/2),cells,graded:true};
  if(mixed) fail('棋子足迹横跨不同高度，无法在这里站立');
  return { elevation, cells };
}

// Exact swept rectangular footprint: changes happen only when a leading or
// trailing edge crosses a grid line. Check the open intervals AND boundaries.
function sweepPositions(a, b) {
  const times = new Set([0, 1]);
  for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) <= EPS) continue;
    for (const offset of [0, a[size]]) {
      const low = Math.min(a[axis] + offset, b[axis] + offset), high = Math.max(a[axis] + offset, b[axis] + offset);
      for (let line = Math.ceil(low); line <= Math.floor(high); line++) {
        const t = (line - a[axis] - offset) / delta;
        if (t > EPS && t < 1 - EPS) times.add(t);
      }
    }
  }
  const sorted = [...times].sort((x, y) => x - y), samples = [...sorted];
  for (let i = 1; i < sorted.length; i++) samples.push((sorted[i - 1] + sorted[i]) / 2);
  return samples.map(t => ({ ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }));
}

/** Validate a requested straight segment. No hidden-geometry path search, jump,
 * wall override, invented movement budget, or upper layer over a ground gate. */
export function planSurfaceSegment(nav, start, destination, { action = 'walk' } = {}) {
  if (nav.version === 2) return planLayeredSegment(nav,start,destination,{action});
  if (!['walk', 'crawl', 'climb'].includes(action)) fail('此动作不是地面导航动作');
  if (start.width !== destination.width || start.height !== destination.height) fail('移动同时改变体型不属于单高度导航');
  const origin = surfaceSupport(nav, start), target = surfaceSupport(nav, destination);
  if (!finite(start.elevation) || !sameHeight(start.elevation, origin.elevation))
    fail('当前棋子未站在已标注表面上；请由 GM 重新放置，或为飞行棋子选择自由高程');
  let movementAction = action, link = null;
  const unitStep = start.width === 1 && start.height === 1 &&
    [start.x, start.y, destination.x, destination.y].every(Number.isInteger) &&
    Math.abs(start.x - destination.x) <= 1 && Math.abs(start.y - destination.y) <= 1;
  if (origin.graded && target.graded && unitStep) {
    // A one-cell axis sweep contains only the already checked end cells.
    // A diagonal also touches both flanks. Test those exact cells without
    // constructing and resampling a full sweep at every grid expansion.
    if (start.x !== destination.x && start.y !== destination.y) {
      if (!finite(nav.heights[start.y][destination.x]) || !finite(nav.heights[destination.y][start.x]))
        fail('棋子足迹覆盖了不可站立的格子');
      if (!onTerrain(nav,destination.x,start.y) || !onTerrain(nav,start.x,destination.y))
        fail('路线越过了坡道边界');
    }
  } else if(origin.graded && target.graded){
    // Only surveyed ground can join two grades. Sweep the complete footprint,
    // including both flank cells at every diagonal. A-to-B shortcuts across a
    // crest must be broken into native waypoints so costs see the actual rise.
    const dx=destination.x-start.x,dy=destination.y-start.y;
    let bend = false;
    for(const point of sweepPositions(start,destination)){
      const support=surfaceSupport(nav,point);
      if(!support.graded) fail('路线越过了坡道边界');
      if(Math.abs(dx)<=1 && Math.abs(dy)<=1)continue;
      const t=Math.abs(dx)>Math.abs(dy)?(point.x-start.x)/dx:(point.y-start.y)/dy;
      const linear=origin.elevation+t*(target.elevation-origin.elevation);
      if(Math.abs(support.elevation-linear)>nav.distance*.025) bend=true;
    }
    if(bend) throw new GradeBreak('坡度改变，需要沿地面分段移动');
  } else if (!sameHeight(origin.elevation, target.elevation)) {
    // Narrow ladders have explicit, unambiguous lower/upper landings. Larger
    // footprints remain supported on level platforms but cannot use v1 ladders.
    if (start.width > 1 + EPS || start.height > 1 + EPS || origin.cells.length !== 1 || target.cells.length !== 1)
      fail('此梯子只支持完整位于单格内的棋子；大体型需要另行设计足够宽的通道');
    link = nav.links.get(edgeKey(origin.cells[0], target.cells[0]));
    if (!link) fail('高差不能直接走过；请先走到梯子入口，再选择相邻的梯子出口');
    movementAction = 'climb';
  } else if (unitStep) {
    // An axis step covers only its two validated end cells. A diagonal also
    // sweeps both adjacent cells for the full unit-square token footprint.
    if (start.x !== destination.x && start.y !== destination.y) {
      const horizontal = nav.heights[start.y][destination.x], vertical = nav.heights[destination.y][start.x];
      if (!finite(horizontal) || !finite(vertical)) fail('棋子足迹覆盖了不可站立的格子');
      if (!sameHeight(horizontal, origin.elevation) || !sameHeight(vertical, origin.elevation))
        fail('棋子足迹横跨不同高度，无法在这里站立');
    }
  } else {
    for (const point of sweepPositions(start, destination)) {
      const support = surfaceSupport(nav, point);
      if (!sameHeight(support.elevation, origin.elevation)) fail('路线经过高度断层，不能跨越墙边或门洞上方');
    }
    // The rectangular sweep covers every corner-adjacent cell, including exact
    // diagonals. No diagonal corner cutting through a blocked/mismatched cell.
  }
  return { ...destination, elevation: target.elevation, action: movementAction, linkId: link?.id ?? null };
}

// A restricted user can submit a straight move across a change of grade.
// No detour, preview of hidden geometry or collision queries. Validate the
// complete original sweep before splitting at native pixel coordinates.
export function straightSurfaceRoute(nav, start, end, action) {
  const route = [];
  function add(a, b, depth) {
    try {
      const step = planSurfaceSegment(nav, a, b, { action });
      route.push(step);
      return step;
    } catch (error) {
      if (!(error instanceof GradeBreak) || depth >= 12) throw error;
      const mid = { ...a };
      for (const axis of ['x','y']) {
        const centre = nav[axis] + (a[axis] + b[axis]) * nav.size / 2;
        mid[axis] = (Math.round(centre) - nav[axis]) / nav.size;
      }
      return add(add(a, mid, depth+1), b, depth+1);
    }
  }
  add(start, end, 0);
  return route;
}

export function nativeSurfaceWaypoint(nav, point) {
  return { x: nav.x + point.x * nav.size, y: nav.y + point.y * nav.size,
    elevation: point.elevation, action: point.action, snapped: false, explicit: true, checkpoint: true };
}

export const surfaceHeightEqual = sameHeight;

export function surfaceLevelStep(nav,start,direction,options) {
  if(nav?.version!==2)fail('当前场景没有多楼层导航');
  return layeredLevelStep(nav,start,direction,options);
}

/** Bounded A* over authored cells, only when the caller may inspect the whole
 * map. Costs here choose a geometric route; native dnd5e still measures and
 * charges the real actions, terrain and recorded diagonal history. */
export function findSurfacePath(...args) {
  const search = searchSurfacePath(...args);
  let step;
  do { step = search.next(); } while (!step.done);
  return step.value;
}

export function* searchSurfacePath(nav, start, destination, { action = 'walk', canTraverse = () => true, maxExpanded = 8192, straightOnly = false } = {}) {
  if (!Number.isInteger(maxExpanded) || maxExpanded <= 0 || maxExpanded > 65536) fail('路径搜索上限无效');
  if (nav.version === 2) return yield* searchLayeredPath(nav,start,destination,{action,canTraverse,maxExpanded,straightOnly});
  const direct = (a, b) => {
    try { const point = planSurfaceSegment(nav, a, b, { action }); return canTraverse(a, point) ? point : null; } catch { return null; }
  };
  const straight = direct(start, destination);
  if (straight) return [straight];
  surfaceSupport(nav,start);
  const finish = { ...destination, elevation: surfaceSupport(nav,destination).elevation };
  return yield* searchNavigationNodes(nav,start,finish,direct,surfaceSupport,maxExpanded);
}
