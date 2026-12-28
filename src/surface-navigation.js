import { compileTerrain, terrainHeight, onTerrain } from './terrain-grid.js';
import { searchNavigationNodes } from './path-smoothing.js';
import { withDistrict, onDistrict, overDistrict, districtPath } from './raised-district.js';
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

// Roof profiles are isolated from the street height field. Only the surveyed
// outlines may interpolate between adjacent tile centres. Across an eave the
// normal full-footprint and ladder checks still apply.
function roofProfiles(list, heights, grid) {
  if (!Array.isArray(list) || list.length>128) fail('屋面范围清单无效');
  const cells=new Map();
  for(const r of list){
    const [x,y,w,d,mask]=Array.isArray(r)?r:[];
    if(![x,y,w,d].every(Number.isInteger)||x<0||y<0||w<1||d<1||w*d>256||
      x+w>grid.columns||y+d>grid.rows)fail('屋面超出地形范围');
    if(mask!==undefined && (typeof mask!=='string'||mask.length!==w*d||!/^[01]+$/.test(mask)||!mask.includes('1')))
      fail('屋面轮廓无效');
    const area=Object.freeze({x,y,w,d});
    const rise=grid.distance*(mask?1.8:.5)+EPS;
    for(let j=y;j<y+d;j++)for(let i=x;i<x+w;i++){
      if(mask?.[(j-y)*w+i-x]==='0')continue;
      const h=heights[j][i],k=j*grid.columns+i;
      if(!finite(h)||cells.has(k)||i>x&&cells.get(k-1)===area&&Math.abs(h-heights[j][i-1])>rise||
        cells.get(k-grid.columns)===area&&Math.abs(h-heights[j-1][i])>rise)fail('屋面重叠、缺失或坡度过大');
      cells.set(k,area);
    }
  }
  return cells;
}

export function roofHeight(nav,roof,u,v){
  const {x,y,w,d}=roof;
  u=Math.min(x+w-1,Math.max(x,u-.5));
  v=Math.min(y+d-1,Math.max(y,v-.5));
  // Do not blend street or neighbouring building heights across an eave.
  let sum=0,weight=0;
  for(let j=Math.floor(v);j<=Math.ceil(v);j++)for(let i=Math.floor(u);i<=Math.ceil(u);i++){
    if(nav.roofs.get(j*nav.columns+i)!==roof)continue;
    const a=(1-Math.abs(i-u))*(1-Math.abs(j-v));
    sum+=nav.heights[j][i]*a;
    weight+=a;
  }
  return sum/weight;
}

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
  const roofs=value.roofs===undefined?null:roofProfiles(value.roofs,value.heights,g);
  const underRoofs=new Map();
  if(value.underRoofs!==undefined){
    if(!Array.isArray(value.underRoofs)||value.underRoofs.length>(roofs?.size??0))fail('屋檐下的地面清单无效');
    for(const entry of value.underRoofs){
      const [x,y,h]=Array.isArray(entry)?entry:[];
      const k=y*g.columns+x;
      if(!cell([x,y])||!roofs?.has(k)||underRoofs.has(k)||!finite(h)||Math.abs(h)>1e6||h>value.heights[y][x]-g.distance)
        fail('屋檐净空不足或地面重复 '+[x,y]);
      underRoofs.set(k,h);
    }
  }
  const base=Object.freeze({ ...g, ...(underRoofs.size?{underRoofs}:{}), ...(terrain?{terrain}:{}), ...(roofs?{roofs}:{}), x: dimensions.sceneX, y: dimensions.sceneY,
    heights: Object.freeze(value.heights.map(row => Object.freeze([...row]))), links });
  return withDistrict(base,value,dimensions);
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
  if (p && options.below && overDistrict(nav,p)) {
    const raised=layeredSurfaceSupport(nav.annex,p,{...options,aboveBase:true});
    if(raised)return raised;
    // The street grid owns the ground, including gaps beneath the inset.
  } else if (p && onDistrict(nav,p)) return layeredSurfaceSupport(nav.annex,p,options);
  if (!p || ![p.x, p.y, p.width, p.height].every(finite) || p.width <= 0 || p.height <= 0
    || p.x < -EPS || p.y < -EPS || p.x + p.width > nav.columns + EPS || p.y + p.height > nav.rows + EPS)
    fail('棋子必须完整落在实际地图边界内');
  const cells = [], x0 = Math.floor(p.x + EPS), y0 = Math.floor(p.y + EPS);
  const x1 = Math.ceil(p.x + p.width - EPS), y1 = Math.ceil(p.y + p.height - EPS);
  let elevation, roof, mixed=false, graded=!!nav.terrain;
  const cx=p.x+p.width/2,cy=p.y+p.height/2;
  const center=nav.roofs?.get(Math.floor(cy)*nav.columns+Math.floor(cx));
  const slope=center && p.width<=1 && p.height<=1 ? roofHeight(nav,center,cx,cy) : undefined;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k=y*nav.columns+x,top=nav.heights[y]?.[x],lower=nav.underRoofs?.get(k);
    const surface=slope??top;
    const below=finite(lower) && finite(p.elevation) && (options.below
      ? p.elevation<surface-EPS : p.elevation<(lower+surface)/2);
    const h=below?lower:top,area=below?undefined:nav.roofs?.get(k);
    if(cells.length && roof!==area)fail('棋子足迹越过屋檐，无法在这里站立');
    roof=area;
    if (!finite(h)) fail('棋子足迹覆盖了不可站立的格子');
    if (elevation !== undefined && !sameHeight(elevation, h)) mixed=true;
    if(graded && !onTerrain(nav,x,y,h)) graded=false;
    elevation = h; cells.push([x, y]);
  }
  if (!cells.length) fail('棋子尺寸无效');
  if(roof && finite(slope))return {elevation:slope,cells,graded:true,roof};
  if(graded) return {elevation:terrainHeight(nav.terrain,p.x+p.width/2,p.y+p.height/2),cells,graded:true};
  if(mixed) fail('棋子足迹横跨不同高度，无法在这里站立');
  return { elevation, cells, ...(roof?{roof}:{}) };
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
  if (onDistrict(nav,start)||onDistrict(nav,destination))return planLayeredSegment(nav.annex,start,destination,{action});
  if (!['walk', 'crawl', 'climb'].includes(action)) fail('此动作不是地面导航动作');
  if (start.width !== destination.width || start.height !== destination.height) fail('移动同时改变体型不属于单高度导航');
  const origin = surfaceSupport(nav, start), target = surfaceSupport(nav, destination);
  if (!finite(start.elevation) || !sameHeight(start.elevation, origin.elevation))
    fail('当前棋子未站在已标注表面上；请由 GM 重新放置，或为飞行棋子选择自由高程');
  let movementAction = action, link = null;
  const unitStep = start.width === 1 && start.height === 1 &&
    [start.x, start.y, destination.x, destination.y].every(Number.isInteger) &&
    Math.abs(start.x - destination.x) <= 1 && Math.abs(start.y - destination.y) <= 1;
  const graded=origin.graded && target.graded && origin.roof===target.roof;
  const flank=(x,y)=>nav.underRoofs?.get(y*nav.columns+x)??nav.heights[y][x];
  if (graded && unitStep && !origin.roof) {
    // A one-cell axis sweep contains only the already checked end cells.
    // A diagonal also touches both flanks. Test those exact cells without
    // constructing and resampling a full sweep at every grid expansion.
    if (start.x !== destination.x && start.y !== destination.y) {
      if (!finite(nav.heights[start.y][destination.x]) || !finite(nav.heights[destination.y][start.x]))
        fail('棋子足迹覆盖了不可站立的格子');
      if (!onTerrain(nav,destination.x,start.y,flank(destination.x,start.y)) || !onTerrain(nav,start.x,destination.y,flank(start.x,destination.y)))
        fail('路线越过了坡道边界');
    }
  } else if(graded){
    // Only surveyed ground can join two grades. Sweep the complete footprint,
    // including both flank cells at every diagonal. A-to-B shortcuts across a
    // crest must be broken into native waypoints so costs see the actual rise.
    const dx=destination.x-start.x,dy=destination.y-start.y;
    let bend = false;
    for(const point of sweepPositions(start,destination)){
      const support=surfaceSupport(nav,point);
      if(!support.graded || support.roof!==origin.roof) fail('路线越过了坡道边界');
      if(Math.abs(dx)<=1 && Math.abs(dy)<=1)continue;
      const t=Math.abs(dx)>Math.abs(dy)?(point.x-start.x)/dx:(point.y-start.y)/dy;
      const linear=origin.elevation+t*(target.elevation-origin.elevation);
      if(Math.abs(support.elevation-linear)>nav.distance*.025) bend=true;
    }
    if(bend) throw new GradeBreak('坡度改变，需要沿地面分段移动');
  } else if (origin.roof!==target.roof || !sameHeight(origin.elevation, target.elevation)) {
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
      const horizontal = flank(destination.x,start.y), vertical = flank(start.x,destination.y);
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
  return { ...destination, elevation: target.elevation, action: movementAction, linkId: link?.id ?? null,
    ...(graded ? {graded:true} : {}) };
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
  if (onDistrict(nav,start)||onDistrict(nav,destination))
    return yield* districtPath(nav,start,destination,{action,canTraverse,maxExpanded,straightOnly},searchSurfacePath);
  const direct = (a, b) => {
    try { const point = planSurfaceSegment(nav, a, b, { action }); return canTraverse(a, point) ? point : null; } catch { return null; }
  };
  const straight = direct(start, destination);
  if (straight) return [straight];
  // A bend in the height field is not an obstacle. Keep a clear street
  // straight in XY and insert only the grade changes needed by Foundry.
  if (nav.terrain && (Math.abs(destination.x-start.x)>1 || Math.abs(destination.y-start.y)>1)) {
    let route;
    try { route = straightSurfaceRoute(nav,start,destination,action); } catch { /* Try a detour below. */ }
    if (route?.length > 1 && route.every((p,i)=>p.graded && canTraverse(route[i-1] ?? start,p))) return route;
  }
  if (straightOnly) fail('没有找到沿当前方向的通路');
  const from=surfaceSupport(nav,start),to=surfaceSupport(nav,destination);
  const finish = { ...destination, elevation: to.elevation };
  // During a search keep the requested roof continuous across archways.
  const support=nav.underRoofs ? (n,p)=>{
    const k=Math.floor(p.y)*n.columns+Math.floor(p.x),area=n.roofs.get(k);
    if(!n.underRoofs.has(k))return surfaceSupport(n,p);
    const elevation=area===from.roof||area===to.roof?n.heights[Math.floor(p.y)][Math.floor(p.x)]:n.underRoofs.get(k);
    return surfaceSupport(n,{...p,elevation});
  } : surfaceSupport;
  return yield* searchNavigationNodes(nav,start,finish,direct,support,maxExpanded);
}
