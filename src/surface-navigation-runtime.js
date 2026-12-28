import { flightPixel, stairAt, stairStride } from './switchback.js';
import { movementSegmentVisible } from './movement-budget.js';
import { findNearestReachablePoint } from './path-smoothing.js';
import { routeCandidate } from './route-candidate.js';
import { supportedMajor } from './runtime-version.js';
import { SURFACE_FLAG, readSurfaceNavigation, nativeSurfacePosition, nativeSurfaceWaypoint,
  surfaceSupport, planSurfaceSegment, straightSurfaceRoute, findSurfacePath, searchSurfacePath, surfaceHeightEqual } from './surface-navigation.js';

const GROUND_ACTIONS = new Set(['walk', 'crawl', 'climb']);
const installed = new WeakMap();
const has = (object, key) => Object.prototype.hasOwnProperty.call(object ?? {}, key);
const sourcePosition = doc => ({ x: doc._source?.x ?? doc.x, y: doc._source?.y ?? doc.y,
  elevation: doc._source?.elevation ?? doc.elevation, width: doc._source?.width ?? doc.width,
  height: doc._source?.height ?? doc.height, shape: doc._source?.shape ?? doc.shape });
const stamp = doc => JSON.stringify(sourcePosition(doc));
const free = doc => doc.flags?.[SURFACE_FLAG]?.surfaceMode === 'free';
const mapValue = scene => scene.flags?.[SURFACE_FLAG]?.surfaceNavigation;
const mapStamp = (scene, dimensions) => JSON.stringify([mapValue(scene), scene.grid, scene.width, scene.height, dimensions?.sceneX, dimensions?.sceneY, dimensions?.sceneWidth, dimensions?.sceneHeight]);
const fullGeometry = ctx => ctx.canvas?.scene?.tokenVision === false || (ctx.game?.user?.isGM === true && ctx.gmVisionPreview !== true);
const fail = text => { throw new Error(text); };

function activeScene(context, doc) {
  const scene = doc.parent ?? context.canvas?.scene;
  return scene && context.canvas?.scene === scene ? scene : null;
}
function sourceIsFree(nav, source) {
  // An explicitly elevated, hovering token is not silently pulled to the floor.
  // A sunken/malformed token instead needs an explicit new placement by the GM.
  const support = surfaceSupport(nav, nativeSurfacePosition(nav, source), { below: nav.version === 2 });
  return source.elevation > support.elevation + 1e-7;
}
// Public snapshot capability, called only for owned Tokens and complete geometry.
// An invalid/sunken support remains managed (and will fail validation), never a
// license to switch to an unrestricted elevated plane.
export function usesSurfaceMovement(doc, nav) {
  if (!nav || free(doc) || !GROUND_ACTIONS.has(doc.movementAction ?? 'walk')) return false;
  try { return !sourceIsFree(nav, sourcePosition(doc)); } catch { return true; }
}

export function surfaceLevelForToken(doc, nav) {
  if (nav?.version !== 2 || !usesSurfaceMovement(doc,nav)) return null;
  try { return surfaceSupport(nav,nativeSurfacePosition(nav,sourcePosition(doc))).levelId; } catch { return null; }
}

function permitted(doc, user) {
  try { return doc.canUserModify?.(user, 'update') === true; } catch { return false; }
}

function planNativeRoute(context, doc, nav, source, destination, action, { preview = false, runSearch, traversed = false, directional = false } = {}) {
  const from = nativeSurfacePosition(nav, source), to = nativeSurfacePosition(nav, destination);
  const object = doc.object ?? context.canvas?.tokens?.get?.(doc.id);
  const config = (context.CONFIG ?? globalThis.CONFIG)?.Token?.movement?.actions;
  const canClimb = !!config?.climb;
  let route;
  if (fullGeometry(context) && typeof object?.checkCollision === 'function') {
    const canTraverse = (a, b) => {
      if (b.action === 'climb' && !canClimb) return false;
      const origin = { x: nav.x + (a.x + a.width / 2) * nav.size, y: nav.y + (a.y + a.height / 2) * nav.size, elevation: a.elevation };
      const target = { x: nav.x + (b.x + b.width / 2) * nav.size, y: nav.y + (b.y + b.height / 2) * nav.size, elevation: b.elevation };
      try { return object.checkCollision(target, { origin, type: 'move', mode: 'any' }) === false; } catch { return false; }
    };
    // Revalidate each traversed edge at submission. Never substitute a new
    // detour for the path that the player has actually walked.
    if (traversed) {
      const point = planSurfaceSegment(nav, from, to, {action});
      if (!canTraverse(from, point)) fail('移动途中通路已变化，请重新选择落点');
      return [point];
    }
    // WASD describes a direction. A blocked key must never start a city-wide
    // search, nor reuse a mouse detour to the cell on the other side.
    if (directional) {
      const points = straightSurfaceRoute(nav,from,to,action);
      if (!points.every((p,i)=>canTraverse(points[i-1] ?? from,p))) fail('没有找到沿当前方向的通路');
      return points;
    }
    const scene = context.canvas.scene;
    // Without live document hooks (e.g. a standalone preview) keep the
    // conservative stamp. Document update guards never reuse preview routes.
    const candidate = (preview || runSearch) && routeCandidate(context, doc,
      ['surface', action, canClimb, source.shape], from, to, preview,
      () => JSON.stringify([mapStamp(scene, context.canvas.dimensions),
        [...(scene.walls ?? [])].map(w => [w.id, w.c, w.move, w.door, w.ds, w.dir])]));
    if (candidate) route = candidate.read(canTraverse);
    if (!route) {
      if (runSearch) return Promise.resolve(runSearch(searchSurfacePath(nav, from, to, { action, canTraverse })))
        .then(result => candidate ? candidate.save(result) : result);
      route = findSurfacePath(nav, from, to, { action, canTraverse });
      if (candidate) candidate.save(route);
    }
  } else {
    const stairRoute=nav.stairs?.length&&(!nav.annex || stairAt(nav.stairs,from)||stairAt(nav.stairs,to)||
      to.surfaceTarget&&from.elevation!==to.elevation);
    route = stairRoute && !traversed ? findSurfacePath(nav,from,to,{action,straightOnly:true})
      : nav.terrain && !traversed ? straightSurfaceRoute(nav, from, to, action)
      : [planSurfaceSegment(nav, from, to, { action })];
    if (route.some(p => p.action === 'climb') && !canClimb) fail('当前规则系统未提供原生攀爬动作，不能使用此梯子');
  }
  return route;
}

// The path has already passed native collision checks. A cut inside a flat
// edge must still support the entire rounded Token footprint when persisted.
export function surfaceStandingCheck(context,doc) {
  if (!fullGeometry(context) || !mapValue(context.canvas?.scene ?? {})?.enabled || free(doc)) return null;
  let nav;
  return point => {
    nav ??= readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
    try {
      const landing = nativeSurfacePosition(nav,{...point,x:Math.round(point.x),y:Math.round(point.y),width:doc.width,height:doc.height});
      return surfaceHeightEqual(surfaceSupport(nav,landing).elevation,point.elevation);
    } catch { return false; }
  };
}

// Use the same rounded slope landing for drag previews and actual travel.
// A masked client can only resample its own visible straight step.
export function surfaceBudgetChecks(context,doc,goal) {
  if (!goal.surfacePath || goal.aerialRoute || goal.nativeFlight) return null;
  let nav;
  return {
    canStand:surfaceStandingCheck(context,doc),
    flightPoint:goal.stairRoute && mapValue(context.canvas.scene)?.stairs?.some(d=>d.path) ? (from,p) => {
      if (!fullGeometry(context) && !movementSegmentVisible(context,doc,from,p)) return null;
      nav ??= readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
      const q=flightPixel(nav,p,doc);
      return q && (fullGeometry(context) || movementSegmentVisible(context,doc,from,q)) ? q : null;
    } : null,
    gradePoint(from,p) {
      const q = {...p,x:Math.round(p.x),y:Math.round(p.y),width:doc.width,height:doc.height};
      if (!fullGeometry(context) && (!goal.visibleSurface || !movementSegmentVisible(context,doc,from,q))) return null;
      nav ??= readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
      if (!nav?.terrain) return null;
      try {
        const support = surfaceSupport(nav,nativeSurfacePosition(nav,q));
        return support.graded ? {...q,elevation:support.elevation} : null;
      } catch { return null; }
    }
  };
}

export function canJoinSurfaceRoute(context,doc,from,to) {
  const token = doc.object ?? context.canvas.tokens?.get?.(doc.id);
  if (!fullGeometry(context) || typeof token?.checkCollision !== 'function') return false;
  const nav = readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
  if (!nav || !usesSurfaceMovement(doc,nav)) return false;
  try {
    const [end] = planNativeRoute(context,doc,nav,from,{...to,surfaceTarget:true},to.action ?? 'walk',{traversed:true});
    return surfaceHeightEqual(end.elevation,to.elevation);
  } catch { return false; }
}

// Native Token coordinates are integer pixels. Sample the grade at the
// same centre that the destination document will actually retain.
function surfacePixelLanding(nav, point) {
  if ((nav.terrain||nav.stairs?.length) && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    point.x = Math.round(point.x);
    point.y = Math.round(point.y);
    if(nav.stairs?.length){
      const stair=stairAt(nav.stairs,nativeSurfacePosition(nav,point));
      if(stair&&(!point.surfaceTarget||Math.abs(stair.elevation-point.elevation)<.05))point.elevation=stair.elevation;
    }
  }
  return point;
}

/** 3D action adapter. Unknown maps and explicit free/flying modes retain the
 * existing action. Hidden geometry is not inspected during hover previews. */
export function surfaceMoveDestination(context, doc, destination, { preview = false, origin, runSearch, keyboard, stairHeading, live = false } = {}) {
  if (context.surfaceNavigationSupported === false && mapValue(context.canvas?.scene ?? {})?.enabled === true)
    fail('当前 FVTT 版本或其他模组不允许安全接入高度导航，请关闭此场景的地形导航后使用原生移动');
  if (free(doc) || !GROUND_ACTIONS.has(doc.movementAction ?? 'walk')) {
    const elevation = mapValue(context.canvas?.scene ?? {})?.enabled === true && fullGeometry(context) ? doc._source?.elevation : undefined;
    return Number.isFinite(elevation) ? { ...destination, elevation } : destination;
  }
  const masked=!fullGeometry(context);
  if (masked && preview) return destination;
  const source = origin ?? sourcePosition(doc);
  const raw=mapValue(context.canvas?.scene??{}),a=raw?.district;
  const nearby=p=>p.x>=(a.x-3)*raw.grid.size&&p.x<(a.x+a.columns+2)*raw.grid.size&&
    p.y>=(a.y-3)*raw.grid.size&&p.y<(a.y+a.rows+2)*raw.grid.size;
  const hasStairs=raw?.stairs?.length&&(!a||nearby(source)||nearby(destination));
  // The local controller may follow the grade of its own visible straight
  // command. Never search alternatives or expose the map to a masked preview.
  const visibleStep = masked && live && !context.gmVisionPreview
    && movementSegmentVisible(context,doc,source,destination);
  if (masked && !destination.surfaceTarget && !hasStairs && !visibleStep) return destination;
  const nav = readSurfaceNavigation(context.canvas?.scene, context.canvas?.dimensions, context.geometryCache);
  if (!nav) return destination;
  if (sourceIsFree(nav, source)) return { ...destination, elevation: source.elevation };
  const action = doc.movementAction ?? 'walk';
  let end = surfacePixelLanding(nav, {...source,...destination});
  const from=nativeSurfacePosition(nav,source), to=nativeSurfacePosition(nav,end);
  const stride=keyboard&&!destination.surfaceTarget&&stairStride(nav,from,to,stairHeading);
  if(keyboard&&!destination.surfaceTarget&&!stride&&stairAt(nav.stairs,to))
    fail('请从本层楼梯入口朝梯道前进');
  if(stride) end=surfacePixelLanding(nav,{...source,...nativeSurfaceWaypoint(nav,stride),surfaceTarget:true});
  if(masked&&hasStairs&&!destination.surfaceTarget&&!stride&&!stairAt(nav.stairs,from)&&!stairAt(nav.stairs,to)&&!visibleStep)return destination;
  if(masked&&hasStairs&&!movementSegmentVisible(context,doc,source,end))fail('楼梯落点超出了当前视野');
  if(!keyboard&&!destination.surfaceTarget&&stairAt(nav.stairs,from)&&!stairAt(nav.stairs,to)){
    const hit=stairAt(nav.stairs,from);
    end.elevation=hit.s<=hit.d.length/2?hit.d.low:hit.d.high;
    end.surfaceTarget=true;
  }
  function fallback(error) {
    // Retain errors from cancellation, invalid maps, unavailable actions or a
    // different floor. Only a public same-floor blocked edge can be shortened.
    if ((!fullGeometry(context) && !visibleStep) || destination.surfaceTarget || !/没有找到|不可站立|站立面|不同高度|实际地图边界|坡道边界|越过屋檐|高差不能|高度断层/.test(error.message)) throw error;
    const valid = p => {
      try {
        const edge = planNativeRoute(context,doc,nav,source,p,action,{traversed:true})[0];
        return edge?.graded || edge?.elevation === source.elevation;
      } catch { return false; }
    };
    const rounded = p=>({...p,x:Math.round(p.x),y:Math.round(p.y)});
    const near = findNearestReachablePoint(source,end,p=>valid(rounded(p)),{
      steps:Math.ceil(Math.log2(Math.max(1,Math.abs(end.x-source.x),Math.abs(end.y-source.y))))+2
    });
    if (!near) throw error;
    const point = rounded(near);
    return complete(planNativeRoute(context,doc,nav,source,point,action,{traversed:true}),true);
  }
  try {
    const plans = planNativeRoute(context,doc,nav,source,end,action,{preview,runSearch,directional:keyboard && !destination.surfaceTarget && !stride});
    if (runSearch) return Promise.resolve(plans).then(plans=>complete(plans),fallback);
    return complete(plans);
  } catch (error) { return fallback(error); }
  function complete(plans,truncated = false) {
    if (!plans.length) return { ...destination, elevation: source.elevation };
    const surfacePath = plans.map((p, i) => ({ ...nativeSurfaceWaypoint(nav,p),
      ...(p.stairId ? {stairId:p.stairId} : {}), ...(p.graded ? {graded:true} : {}),
      ...(p.levelId != null ? {levelId:p.levelId} : {}), ...(p.linkId != null ? {linkId:p.linkId} : {}),
      checkpoint:i === plans.length-1 }));
    const stairs=surfacePath.some(p=>p.stairId);
    if(masked&&stairs&&surfacePath.some((p,i)=>!movementSegmentVisible(context,doc,surfacePath[i-1]??source,p)))
      fail('请选择当前可见的梯段');
    return { ...destination,...(stairs?{stairRoute:true}:{}), ...(visibleStep ? {visibleSurface:true} : {}),
      ...(stride?{stairHeading:stride.stairHeading,stairExit:stride.stairExit}:{}), ...surfacePath.at(-1), ...(truncated ? {truncated:true} : {}), surfacePath,
    surfaceWallsChecked: fullGeometry(context) && typeof (doc.object ?? context.canvas?.tokens?.get?.(doc.id))?.checkCollision === 'function' };
  }
}

/** Transform before native _preUpdate: native walls, terrain, cost, Region
 * checkpoints, movement history and broadcast all see the real elevation. */
export function prepareSurfaceUpdate(context, doc, changed, options, user) {
  const scene = activeScene(context, doc);
  if (!scene || mapValue(scene)?.enabled !== true || free(doc) || options.isUndo || options.isPaste || options.teleport === true) return null;
  const source = sourcePosition(doc), instruction = options.movement?.[doc.id];
  const waypoints = instruction?.waypoints?.length ? instruction.waypoints :
    (has(changed, 'x') || has(changed, 'y') || (options.fvtt3dSurface === true && has(changed,'elevation')) ? [{ ...source, ...Object.fromEntries(['x', 'y', 'elevation', 'width', 'height', 'shape']
      .filter(key => has(changed, key)).map(key => [key, changed[key]])) }] : null);
  if (!waypoints || !Array.isArray(waypoints) || waypoints.length > 2048) return null;
  const resizing = ['width', 'height', 'shape'].some(key => has(changed, key) && changed[key] !== source[key]);
  if (resizing) return null;
  if (waypoints.every(point => (point.x ?? source.x) === source.x && (point.y ?? source.y) === source.y
    && (point.elevation ?? source.elevation) === source.elevation)) return null;
  // Manual elevation edits, fly/teleport/displace, undo/paste and unknown action
  // modes retain native semantics. The 3D adapter marks its own height request.
  if (options.fvtt3dSurface !== true && ((has(changed, 'elevation') && changed.elevation !== source.elevation)
    || waypoints.some(p => has(p, 'elevation') && p.elevation !== source.elevation))) return null;
  let action = doc.movementAction ?? 'walk';
  const actions = waypoints.map(point => (action = point.action ?? action));
  const configurationPlacement = instruction?.method === 'config' && user?.isGM === true
    && actions.every(action => action === 'displace') && options.fvtt3dSurface !== true;
  if (!configurationPlacement && actions.some(action => !GROUND_ACTIONS.has(action))) return null;
  if (context.game?.user?.id !== user?.id || !context.game?.ready || !context.game?.socket?.connected
    || !context.canvas?.ready || !permitted(doc, user)) fail('地形导航需要当前用户的原生棋子修改权限与已连接场景');
  if (doc.rendered !== true || !doc.object || doc.object.isPreview) fail('原二维棋盘尚未准备好，不能验证地形与原生墙体');
  // The live hook registry revokes this exact compiled surface on scene,
  // grid, ownership or geometry changes. Standalone callers have no such
  // contract and keep the full before/after document comparison.
  const cache = context.geometryCache;
  const live = cache?.scene === scene && cache.stamp && !cache.invalid ? cache : null;
  const nav = readSurfaceNavigation(scene, context.canvas.dimensions,live);
  if (!configurationPlacement && sourceIsFree(nav, source)) return null;
  const plans = [], native = [];
  const nativeLanding = surface => {
    const p = nativeSurfaceWaypoint(nav,surface);
    return {...p,x:Math.round(p.x),y:Math.round(p.y)};
  };
  let previous = source;
  for (let i = 0; i < waypoints.length; i++) {
    const requested = surfacePixelLanding(nav, { ...previous, ...waypoints[i], ...(options.fvtt3dSurface === true ? {surfaceTarget:true} : {}) });
    if (requested.width !== source.width || requested.height !== source.height || requested.shape !== source.shape)
      fail('地形移动不能同时改变棋子尺寸或形状');
    let plan;
    if (configurationPlacement) {
      plan = { ...nativeSurfacePosition(nav, requested), elevation: surfaceSupport(nav, nativeSurfacePosition(nav, requested), {placement:true}).elevation, action: 'displace' };
    } else {
      const route = planNativeRoute(context, doc, nav, previous, requested, actions[i],
        {traversed:options.fvtt3dContinuous === true || options.fvtt3dCheckedRoute === true});
      if ((nav.terrain||nav.stairs?.length) && native.length + route.length > 2048) fail('坡道过长，请分段移动');
      for (const intermediate of route.slice(0, -1)) {
        const point = { ...nativeLanding(intermediate), width: source.width, height: source.height, shape: source.shape, checkpoint: false };
        plans.push({ from: previous, to: point }); native.push(point); previous = point;
      }
      plan = route.at(-1) ?? { ...nativeSurfacePosition(nav, requested), action: actions[i] };
    }
    const point = { ...nativeLanding(plan), width: source.width, height: source.height, shape: source.shape,
      explicit: waypoints[i].explicit === true, checkpoint: waypoints[i].checkpoint === true || i === waypoints.length - 1 };
    plans.push({ from: previous, to: point }); native.push(point); previous = point;
  }
  const guard = { scene, nav, documentStamp: stamp(doc), live, revision:live?.routeRevision,
    mapStamp: live ? null : mapStamp(scene, context.canvas.dimensions), plans,
    configurationPlacement, userId: user.id };
  options.movement = { ...options.movement, [doc.id]: { ...instruction, waypoints: native,
    method: instruction?.method ?? 'api',
    // Even a GM's ordinary surface drag uses real native walls and costs. An
    // explicit config displacement remains a native displacement action.
    constrainOptions: { ...instruction?.constrainOptions, ignoreWalls: false, ignoreCost: false } } };
  return guard;
}

function onSegment(point, segment) {
  const from = segment.from, to = segment.to;
  const vector = [to.x - from.x, to.y - from.y, to.elevation - from.elevation];
  const index = vector.reduce((best,value,i)=>Math.abs(value)>Math.abs(vector[best])?i:best,0);
  const t = vector[index] ? ([point.x-from.x,point.y-from.y,point.elevation-from.elevation][index]/vector[index]) : 1;
  if (t < -1e-6 || t > 1 + 1e-6) return false;
  return Math.abs(point.x - (from.x + vector[0] * t)) <= 1.1
    && Math.abs(point.y - (from.y + vector[1] * t)) <= 1.1
    && Math.abs(point.elevation - (from.elevation + vector[2] * t)) <= .01
    && point.action === to.action;
}

/** Reject a native mid-climb wall/Region/cost stop before persistence; never
 * repair its elevation after the system has already measured the movement. */
export function validateSurfaceUpdate(context, doc, changed, options, guard) {
  if (!guard) return true;
  if (context.canvas?.scene !== guard.scene || context.game?.user?.id !== guard.userId
    || !context.canvas?.ready || !context.game?.socket?.connected || !permitted(doc, context.game.user)
    || stamp(doc) !== guard.documentStamp
    || (guard.live ? context.geometryCache !== guard.live || guard.live.invalid || guard.live.routeRevision !== guard.revision
      || guard.live.surface?.source !== mapValue(guard.scene) : mapStamp(guard.scene, context.canvas.dimensions) !== guard.mapStamp))
    fail('场景、地形、棋子位置或权限在移动处理中已变化，请重试');
  const move = options._movement?.[doc.id];
  // Native denial strips movement fields and may leave no operation at all.
  if (!has(changed, 'x') && !has(changed, 'y') && !has(changed, 'elevation')) return true;
  if (!move?.destination || !Array.isArray(move.passed?.waypoints)) fail('原生移动结果无法核验，已取消此次地形移动');
  const destination = { ...sourcePosition(doc), ...changed };
  const support = surfaceSupport(guard.nav, nativeSurfacePosition(guard.nav, destination));
  if (!surfaceHeightEqual(destination.elevation, support.elevation)
    || ['x', 'y', 'elevation', 'width', 'height', 'shape'].some(key => move.destination[key] !== destination[key]))
    fail('原生墙体、区域或移动代价将棋子停在非站立面上，已取消此次移动');
  // Intermediate points are native grid measurement samples, not landings.
  // Their elevations can legitimately differ from both end surfaces.
  for (const point of move.passed.waypoints.filter(point => !point.intermediate)) {
    if (!guard.plans.some(segment => onSegment(point, segment))) fail('原生移动路线已改变，请重新选择合法落点');
  }
  return true;
}

export function normalizeSurfaceCreation(context, doc, data, options, userId) {
  const scene = activeScene(context, doc);
  if (!scene || mapValue(scene)?.enabled !== true || free(doc) || options?.isUndo || options?.keepId
    || context.game?.user?.id !== userId) return;
  const user = context.game.user;
  let allowed = false;
  try { allowed = doc.canUserModify?.(user, 'create') === true; } catch { /* Native permission remains required. */ }
  if (!allowed) return;
  const position = sourcePosition(doc), action = doc.movementAction ?? data?.movementAction ?? 'walk';
  // Native prototypes commonly carry elevation 0. Nonzero explicit placement,
  // flying actions and the free-mode flag are intentional altitude choices.
  if (!GROUND_ACTIONS.has(action) || position.elevation !== 0) return;
  const nav = readSurfaceNavigation(scene, context.canvas.dimensions);
  const elevation = surfaceSupport(nav, nativeSurfacePosition(nav, position), {placement:true}).elevation;
  doc.updateSource({ elevation }); // New, not-yet-persisted Token only.
}

export function installSurfaceNavigation({ hooks, getContext, onNotice = () => {} }) {
  const initial = getContext(), Class = (initial.CONFIG ?? globalThis.CONFIG)?.Token?.documentClass;
  if (!supportedMajor(initial.game?.version, 13) || !Class?.prototype)
    return { supported: false, reason: '高度导航的二维移动适配仅核验过 FVTT 13；当前版本未启用前置适配' };
  if (installed.has(Class)) return installed.get(Class);
  const prototype = Class.prototype, descriptor = Object.getOwnPropertyDescriptor(prototype, '_preUpdate');
  let owner = prototype, effective;
  while (owner && !(effective = Object.getOwnPropertyDescriptor(owner, '_preUpdate'))) owner = Object.getPrototypeOf(owner);
  if (!effective || typeof effective.value !== 'function' || effective.get || effective.set || (descriptor && descriptor.configurable !== true) || (!descriptor && !Object.isExtensible(prototype)))
    return { supported: false, reason: '现有模组锁定了 Token 移动方法；高度适配未启用，原生功能保留' };
  const original = effective.value, guards = new WeakMap();
  let enabled = true;
  const wrapped = async function(changed, options, user) {
    if (!enabled) return original.call(this, changed, options, user);
    let guard;
    try { guard = prepareSurfaceUpdate(getContext(), this, changed, options, user); }
    catch (error) { onNotice(error.message); return false; }
    const result = await original.call(this, changed, options, user);
    if (result === false || !guard) return result;
    try {
      validateSurfaceUpdate(getContext(), this, changed, options, guard);
      let map = guards.get(options); if (!map) guards.set(options, map = new Map()); map.set(this.id, guard);
      return result;
    } catch (error) { onNotice(error.message); return false; }
  };
  try { Object.defineProperty(prototype, '_preUpdate', { configurable: true, writable: true, value: wrapped }); }
  catch { return { supported: false, reason: '无法安全接入现有 Token 移动方法；原生功能保留' }; }
  const updateId = hooks.on('preUpdateToken', (doc, changed, options) => {
    try { return validateSurfaceUpdate(getContext(), doc, changed, options, guards.get(options)?.get(doc.id)); }
    catch (error) { onNotice(error.message); return false; }
  });
  const createId = hooks.on('preCreateToken', (doc, data, options, userId) => {
    try { return normalizeSurfaceCreation(getContext(), doc, data, options, userId); }
    catch (error) { onNotice(error.message); return false; }
  });
  const result = { supported: true, uninstall() {
    enabled = false;
    hooks.off('preUpdateToken', updateId); hooks.off('preCreateToken', createId);
    // Never remove a wrapper another module installed after this one.
    if (prototype._preUpdate === wrapped) {
      if (descriptor) Object.defineProperty(prototype, '_preUpdate', descriptor); else delete prototype._preUpdate;
    }
    installed.delete(Class);
  } };
  installed.set(Class, result); return result;
}
