import { TRAVEL_SPEED, TRAVEL_MULTIPLIER, STAIR_SPEED, FLIGHT_SPEED, LIFT_SPEED } from './board-scale.js';
import { flightMode, stridePoint } from './flight-control.js';
import { routeCandidate } from './route-candidate.js';
import { canJoinSurfaceRoute, surfaceStandingCheck } from './surface-navigation-runtime.js';
import { evaluatePathBudget, movementSegmentVisible, usesTurnMovement } from './movement-budget.js';
import { findNearestReachablePoint } from './path-smoothing.js';
import { searchSurfacePath, nativeSurfacePosition, nativeSurfaceWaypoint } from './surface-navigation.js';

const position = doc => {
  const source = doc._source ?? doc;
  return {x:source.x ?? doc.x,y:source.y ?? doc.y,elevation:source.elevation ?? doc.elevation,
    width:source.width ?? doc.width,height:source.height ?? doc.height,shape:source.shape ?? doc.shape};
};
const same = (a,b) => a.x === b.x && a.y === b.y && Math.abs(a.elevation-b.elevation)<1e-6;
function clearFlatEdge(context,doc,a,b) {
  const size = context.canvas.scene.grid.size;
  const center = p => ({x:p.x+doc.width*size/2,y:p.y+doc.height*size/2,elevation:p.elevation});
  return context.canvas.tokens.get(doc.id).checkCollision(center(b),{origin:center(a),type:'move',mode:'any'}) === false;
}
const denied = () => { throw new Error('移动路径或棋子状态已改变，已停在 FVTT 确认的位置'); };

// On ordinary flat scenes share the bounded surface search. Only inspect
// detours through public geometry; a player's private map uses native planning.
export async function flatRoute(context, doc, source, destination, runSearch, preview = false, directional = false) {
  const {canvas} = context;
  const {sceneX:x,sceneY:y,sceneWidth,sceneHeight} = canvas.dimensions;
  const {size,distance} = canvas.scene.grid;
  const clear = (a,b) => b.x >= x && b.y >= y && b.x+size*doc.width <= x+sceneWidth
    && b.y+size*doc.height <= y+sceneHeight && clearFlatEdge(context,doc,a,b);
  if (clear(source,destination)) return [destination];
  const truncate = () => {
    const nearest = findNearestReachablePoint(source,destination,p=>clear(source,p) && clear(source,pixel(p)));
    if (directional) return nearest && !same(pixel(nearest),source) ? [pixel(nearest)] : [];
    return nearest ? [nearest] : [];
  };
  // A held direction should stop at a wall, never walk around it on its own.
  if (directional) return truncate();
  const candidate = routeCandidate(context, doc, 'flat', source, destination, preview);
  const reused = candidate?.read(clear);
  if (reused) return reused;
  const columns = Math.ceil(sceneWidth / size), rows = Math.ceil(sceneHeight / size);
  if (columns > 4096 || rows > 4096) return truncate();
  const nav = {version:1, x,y,size,distance,columns,rows,
    heights:Array(rows).fill(Array(columns).fill(source.elevation)),links:new Map()};
  const from = nativeSurfacePosition(nav, source);
  const to = nativeSurfacePosition(nav, {...source,...destination});
  try {
    const route = await runSearch(searchSurfacePath(nav, from, to, { action:doc.movementAction ?? 'walk', maxExpanded:2048,
      canTraverse:(a,b)=>clear(nativeSurfaceWaypoint(nav,a),nativeSurfaceWaypoint(nav,b))
    }));
    const points = route.map(p=>nativeSurfaceWaypoint(nav,p));
    return candidate ? candidate.save(points) : points;
  } catch (error) {
    if (!error.message.includes('没有找到')) throw error;
    return truncate();
  }
}

const CONFIRM_TIMEOUT = 'FVTT 移动确认超时，已撤回本地预览。等原请求返回后可再次移动；连接中断时请重连。';
const UNCONFIRMED = '上一笔移动的结果尚未确认，请等待 FVTT 返回或重新连接。';
const ROUTE_TIMEOUT = '寻路等待超时，请重新选择落点。';
const STRIDE_SPEED = 2;
const STRIDE_ACCELERATION = 10; // cells/s², from 60% to full speed in 80 ms
const STRIDE_LEAD = 2; // bounded local display, including the in-flight write
const STRIDE_BATCH = .5; // combine rapid changes of direction into one native path
function strideDirection(request) {
  const direction = request.readStride?.({live:true});
  return Array.isArray(direction) && (direction.length === 2 || direction.length === 3 && flightMode(request.movementMode)) && direction.some(v=>v!==0)
    && direction.every(v=>Number.isInteger(v) && Math.abs(v)<=1) ? direction : null;
}
function sameStride(request) {
  return strideDirection(request)?.every((v,i)=>v===request.direction[i]) === true;
}
const BATCH_DISTANCE = 3;
const PREDICTION_LIMIT = 6;
const MAX_PENDING_POINTS = 24;
// preview here limits terrain queries to what the player may know. It does
// not draw a ruler or a route.
const findPath = (context,doc,points) => context.canvas.tokens.get(doc.id).findMovementPath(points,
  {preview:true,history:true,ignoreWalls:false,ignoreCost:false,delay:0});

// One cancellable UI wait. Native writes themselves cannot be unsent.
function interruptible(trip, promise) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { if (trip.wake === wake) trip.wake = null; };
    const wake = () => { cleanup(); resolve(); };
    trip.wake = wake;
    promise.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
  });
}

const pixel = p => ({...p,x:Math.round(p.x),y:Math.round(p.y)});
// Releasing a key can stop between two pixels. Recompute the elevation
// of the actual integer pixel on that same grade before submission.
function settlePixel(p,leg){
  const q=pixel(p);
  if(p.stairId && leg?.end && leg.end.y!==leg.from.y){
    const t=(q.y-leg.from.y)/(leg.end.y-leg.from.y);
    q.elevation=leg.from.elevation+t*(leg.end.elevation-leg.from.elevation);
  }
  return q;
}
const lengthInCells = (grid,a,b) => Math.hypot((a.x-b.x)/grid.size,(a.y-b.y)/grid.size,(a.elevation-b.elevation)/grid.distance);

// A constrained native receipt can shorten a submitted polyline, including
// a zero-length stop. A different floor or an unrelated displacement cannot.
function onSubmittedPath(origin, points, actual, aerial = false) {
  let from = origin;
  for (const to of points) {
    const dx = to.x-from.x, dy = to.y-from.y;
    const t = Math.min(1,Math.max(0,((actual.x-from.x)*dx+(actual.y-from.y)*dy)/(dx*dx+dy*dy || 1)));
    if (same(actual,from) || same(actual,to)) return true;
    const dz = to.elevation-from.elevation;
    if ((aerial || to.stairId) && dz) {
      const fraction = (actual.elevation-from.elevation)/dz;
      if (fraction >= 0 && fraction <= 1
        && Math.hypot(actual.x-from.x-dx*fraction,actual.y-from.y-dy*fraction)<=2) return true;
    }
    if (from.elevation === to.elevation && Math.abs(actual.elevation-from.elevation)<1e-6
      && Math.hypot(actual.x-from.x-t*dx,actual.y-from.y-t*dy)<=2) return true;
    from = to;
  }
  return false;
}

// tick takes a monotonic timestamp in milliseconds. One frame advances every
// trip; planning continuations run after the visible positions for that frame.
export function createContinuousMover({resolve, destinationFor, submit,
  externalClock = false, frame = done => globalThis.requestAnimationFrame(done), timers = globalThis, now = () => performance.now()}) {
  const trips = new Map(), uncertain = new WeakMap();
  let latest = null;
  let scheduled = false, clockTime, clockSample;
  const frameWaiters = new Set();
  function schedule() {
    if (externalClock || scheduled) return;
    scheduled = true;
    frame(time => { scheduled = false; tick(time); });
  }
  function tick(time) {
    if (!Number.isFinite(time)) return;
    clockTime = time;
    clockSample = now();
    const waiters = [...frameWaiters];
    frameWaiters.clear();
    for (const trip of trips.values()) trip.advance?.(time);
    for (const done of waiters) done();
    if ([...trips.values()].some(t=>t.advancing) || frameWaiters.size) schedule();
  }

  function check(trip) {
    const {context, doc, caps} = resolve(trip.request);
    if (trip.cancelled || doc !== trip.doc || !caps.canMove || !trip.request.display.active()) denied();
    return context;
  }
  function wake(trip) {
    trip.wake?.();
    trip.job?.cancel();
    trip.resumeSearch?.();
  }
  function requireSettledDocument(doc) {
    if (!doc) return;
    if (uncertain.has(doc)) throw new Error(UNCONFIRMED);
    if (['pending','paused'].includes(doc.movement?.state)) throw new Error('FVTT 正在处理区域或暂停的移动，请等待原生处理结束');
  }
  async function travel(trip) {
    const {doc, report} = trip;
    let anchor = position(doc), shown = anchor, recorded = anchor;
    let travelled = 0, confirmed = 0, sent = 0;
    let active = null, failure = null;
    const pending = [];
    const elapsed = () => Math.round(now() - trip.started);
    const status = message => {
      report.stage = message;
      trip.request.display.status?.(message);
    };
    function checkPosition() {
      if (failure) throw failure;
      const current = position(doc);
      if (current.width !== anchor.width || current.height !== anchor.height || current.shape !== anchor.shape
        || (!same(current,anchor) && !(active && onSubmittedPath(anchor,active.points,current,active.aerial)))) denied();
    }
    function remember(point, goal, request) {
      if (same(recorded,point)) return;
      const endpoint = route?.budget?.clamped && route.request === request && route.index >= route.points.length-1
        && same(point,route.points.at(-1)) ? route.budget.nativeEnd : null;
      const waypoint = {...(point.stairId ? settlePixel(point,route) : point),...endpoint,snapped:false,explicit:true,checkpoint:true};
      if(point.stairId && same(waypoint,recorded))return;
      pending.push({waypoint, goal, request, distance:travelled});
      recorded = point.stairId ? waypoint : point;
    }
    function startWrite(destination, request, distance, nativeOnly = false) {
      const context = check(trip);
      checkPosition();
      destination = destination.surfacePath ? {...pixel(destination),surfacePath:destination.surfacePath.map(pixel)} : pixel(destination);
      const end = destination.surfacePath?.at(-1) ?? destination;
      const write = {end, aerial:destination.aerialRoute, points:destination.surfacePath ?? [end]};
      active = write;
      sent = distance;
      const started = now();
      report.firstSubmitMs ??= elapsed();
      report.submissions++;
      const abort = new AbortController();
      trip.submission = abort;
      // A matching native broadcast also resolves uncertainty when a socket
      // acknowledgement is lost. Never resubmit an ambiguous movement.
      const releaseUncertainty = () => {
        if (uncertain.get(doc) === write) {
          uncertain.delete(doc);
          report.stage = 'FVTT 已返回移动结果';
          request.display?.reconciled?.();
        }
      };
      let slowReceipt, slowRequest = false;
      const broadcast = new Promise(done => { slowReceipt = done; });
      function recordedByFoundry() {
        write.recorded = true;
        releaseUncertainty();
        if (slowRequest) slowReceipt(true);
      }
      const slow = timers.setTimeout(() => {
        slowRequest = true;
        if (write.recorded) slowReceipt(true);
        else status('正在等待 FVTT 确认位置…');
      }, 1500);
      let deadline;
      const timeout = new Promise((accept,reject) => {
        deadline = timers.setTimeout(() => {
          if (write.recorded) { accept(true); return; }
          uncertain.set(doc,write);
          abort.abort();
          reject(new Error(CONFIRM_TIMEOUT));
        }, 8000);
      });
      let original;
      try {
        original = Promise.resolve(submit(context,doc,destination,{...request, settling:trip.stopping && !trip.cancelled, signal:abort.signal, recordedByFoundry,
          onBudgetStop:()=>{trip.message='已按本回合剩余移动力截停';}}));
      } catch (error) { original = Promise.reject(error); }
      original.then(releaseUncertainty, () => {});
      write.done = Promise.race([original,broadcast,timeout]).then(accepted => {
        const current = position(doc);
        if (trip.cancelled || !accepted || current.width !== anchor.width || current.height !== anchor.height
          || current.shape !== anchor.shape) denied();
        check(trip);
        if (!same(current,end) || ['paused','pending'].includes(doc.movement?.state)) {
          if (!nativeOnly && !onSubmittedPath(anchor,write.points,current,write.aerial)) denied();
          pending.length = trip.queuedGoals.length = 0;
          trip.stopping = true;
          trip.authoritativeStop = true;
          trip.message ??= 'FVTT 已在合法落点截停移动';
          shown = recorded = position(doc);
          displayIdle();
          wake(trip);
        }
        anchor = position(doc);
        confirmed = distance;
        report.firstConfirmMs ??= elapsed();
        report.lastConfirmWaitMs = Math.round(now()-started);
      }).catch(error => {
        failure = error;
        pending.length = 0;
        wake(trip);
      }).finally(() => {
        timers.clearTimeout(slow);
        timers.clearTimeout(deadline);
        active = null;
        trip.submission = null;
      });
      return write.done;
    }
    function flush() {
      if (active) return active.done;
      checkPosition();
      if (!pending.length) return;
      const first = pending[0];
      // Each air edge is revalidated at commit, including mid-cell turns.
      // Never mix ground and air, different abilities or separate gestures.
      let count = 1;
      if (!first.goal.aerialRoute || first.request.direction) {
        while (count < pending.length) {
          const next = pending[count];
          if (!!next.goal.aerialRoute !== !!first.goal.aerialRoute || next.request.keyboard !== first.request.keyboard
            || first.goal.aerialRoute && !next.request.direction
            || next.request.movementMode !== first.request.movementMode) break;
          count++;
        }
      }
      const batch = pending.splice(0,count), last = batch.at(-1);
      // Foundry splits a movement at the first checkpoint. Intermediate corners
      // describe the path; core inserts any additional Region checkpoints itself.
      const surfacePath = batch.map(({waypoint},index) => ({...waypoint, checkpoint:index === count-1}));
      return startWrite({...last.goal,...last.waypoint,surfacePath}, first.request,last.distance);
    }
    async function drain() {
      while (active || pending.length) {
        await flush();
        checkPosition();
      }
      checkPosition();
    }

    let route = null, lastTime, lookahead = Infinity;
    let moving = false, routeEnded, queuedRequest, transition = false;
    function displayIdle() {
      if (!moving) return;
      moving = false;
      trip.request.display.show(shown,shown,shown,{moving:false,speedScale:.45,remainingPath:[],
        routeBudget:route?.budget ?? null,smoothTransition:false});
    }
    function endRoute() {
      trip.advancing = false;
      if (moving && !routeEnded) schedule();
      routeEnded?.();
    }
    function closeLeg() {
      if (!route) return;
      // An interrupted link always settles on its last actual landing.
      if (route.atomic && route.progress > 0 && route.progress < route.length) {
        travelled -= route.progress;
        shown = route.from;
      }
      if(shown.stairId)shown=settlePixel(shown,route);
      remember(shown,route.goal,route.request);
    }
    trip.redirect = () => {
      lookahead = Math.min(lookahead,.35);
      transition = true;
    };
    trip.pendingCost = () => {
      const points = [];
      const current = position(doc);
      if (active && !same(active.end,current)) points.push(...active.points);
      points.push(...pending.map(p=>p.waypoint));
      if (!same(recorded,shown)) points.push(shown);
      if (!points.length) return 0;
      return evaluatePathBudget(check(trip),doc,current,points,{limitMode:'warn',
        movementMode:route?.request.movementMode})?.cost ?? 0;
    };
    function beginLeg() {
      const r = route;
      r.from = shown;
      r.end = r.points[r.index];
      r.length = lengthInCells(r.grid,shown,r.end);
      if (!Number.isFinite(r.length)) denied();
      r.progress = 0;
      r.atomic = !r.goal.aerialRoute && !r.end.stairId && (r.end.linkId != null || Math.abs(r.end.elevation-shown.elevation)>1e-6);
      const next = r.points[r.index+1];
      r.brake = !next && !trip.queuedGoals.length && queuedRequest !== trip.request;
      if (next && r.length) {
        const vector = (a,b) => [(b.x-a.x)/r.grid.size,(b.y-a.y)/r.grid.size,(b.elevation-a.elevation)/r.grid.distance];
        const a = vector(shown,r.end), b = vector(r.end,next);
        r.brake = a.reduce((dot,v,i)=>dot+v*b[i],0) < .5*r.length*Math.hypot(...b);
      }
    }
    function verifyContext(expected) {
      const fresh = check(trip);
      if (fresh.canvas.scene !== expected.scene || usesTurnMovement(fresh,doc) !== expected.inCombat || fresh.game.user.isGM !== expected.gm
        || fresh.gmVisionPreview !== expected.preview || fresh.canvas.scene.tokenVision !== expected.vision) denied();
      checkPosition();
      return fresh;
    }
    // A grid edge is a bounded planning horizon, not a commitment to finish
    // that cell. On a turn retain the actual corner for native collision and
    // region checks. Never interrupt a submitted document operation.
    let steering = null, prepared = null;
    function nextStride(request, direction, context) {
      const stairHeading=route?.goal?.stairHeading;
      const old=request.direction;
      const dot=old?direction[0]*old[0]+direction[1]*old[1]:0;
      // A flight step can be refused by the terrain or visibility check.
      // Probe it inside the planner, so earlier valid steps still drain.
      return {...request,stairHeading:stairHeading&&dot?stairHeading*Math.sign(dot):undefined,
        released:false, continuation:true, direction,
        point:direction.length===3 ? undefined : stridePoint(context,doc,shown,direction)};
    }
    // Core v13 exposes an immediate result on ordinary ground. When the
    // entire next edge is legal we can spend the rest of this frame on it.
    // Async providers and shortened paths go through the regular planner.
    function extendStride(context, direction) {
      const r = route;
      if (!direction || !r.stride || trip.queuedGoals.length) return false;
      if (r.airStride) {
        // Spend the rest of the frame on the next checked straight segment.
        // Shortened, blocked and exhausted moves go back through the planner,
        // which drains any earlier legal corners before reporting the stop.
        const next = nextStride(trip.request,direction,context);
        let goal;
        try {
          next.point ??= stridePoint(context,doc,shown,direction);
          goal = destinationFor(context,doc,next.point,{origin:shown,movementMode:next.movementMode},next);
        }
        catch { return false; }
        if (!goal.aerialRoute || goal.surfacePath.length !== 1 || same(shown,goal)) return false;
        const end = {...goal.surfacePath[0],width:doc.width,height:doc.height,shape:doc.shape};
        const budget = evaluatePathBudget(context,doc,shown,[end],{movementMode:next.movementMode,
          limitMode:context.combatMovementLimit,pendingCost:trip.pendingCost()});
        if (budget?.clamped || budget?.warning) { prepared={next,goal}; return false; }
        verifyContext(r.access);
        Object.assign(r,{request:next,context,goal,budget,points:[end],index:0,end:null});
        return true;
      }
      if (!r.immediate || r.goal.surfacePath
        || context.game.combat?.started || (doc.movementAction ?? 'walk') !== 'walk'
        || context.canvas.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled) return false;
      const next = nextStride(trip.request,direction,context);
      const goal = destinationFor(context,doc,next.point,{origin:shown},next);
      if (goal?.then) { prepared = {next,goal}; return false; }
      if (goal.truncated || goal.surfacePath || goal.elevation !== shown.elevation || same(shown,goal)
        || !movementSegmentVisible(context,doc,shown,goal) || (!r.masked && !clearFlatEdge(context,doc,shown,goal))) return false;
      const end = {...goal,width:doc.width,height:doc.height,shape:doc.shape};
      const revision = context.geometryCache?.routeRevision;
      const job = findPath(context,doc,[shown,end]);
      const path = job.result;
      if (context.geometryCache?.invalid || context.geometryCache?.routeRevision !== revision) denied();
      if (path?.length !== 2 || !same(path[0],shown) || !same(path[1],goal)
        || path[1].linkId != null || (path[1].action ?? 'walk') !== 'walk') {
        prepared = {next,goal,job};
        return false;
      }
      verifyContext(r.access);
      if (trip.message) {
        trip.message = undefined;
        status('正在移动…');
      }
      r.request = next;
      r.context = context;
      r.goal = goal;
      r.points = [path[1]];
      r.index = 0;
      r.end = null;
      return true;
    }
    function steer() {
      if (!steering || steering.request !== trip.request || trip.queuedGoals.length) return;
      const {request,access,waiting} = steering;
      const direction = strideDirection(request);
      const heading = trip.advancing ? route.request.direction : request.direction;
      if (waiting ? !direction : direction?.every((v,i)=>v===heading[i])) return;
      const context = verifyContext(access);
      if (!flightMode(request.movementMode)
        && ((context.game.combat?.started&&!route?.goal.stairRoute) || (doc.movementAction ?? 'walk') !== 'walk')) return;
      if (trip.advancing) {
        // FVTT accepts pixels. Use the same pivot for the outgoing waypoint
        // and the next route, including on a 180-degree reversal.
        shown = settlePixel(shown,route);
        closeLeg();
        if (direction && route.stride) trip.stopStride = false;
        if (extendStride(context,direction)) return;
        endRoute();
      }
      steering = null;
      trip.request = direction ? prepared?.next ?? nextStride(request,direction,context) : {...request,released:true};
      wake(trip);
    }
    async function finishWrites(request, access, canResume) {
      displayIdle();
      if (canResume) steering = {request,access,waiting:true};
      while ((active || pending.length) && request === trip.request && !trip.stopping) {
        // startWrite reports an actual slow confirmation after 1.5 seconds.
        if (!canResume) status(trip.message ?? '正在等待 FVTT 确认落点…');
        await interruptible(trip,flush());
        checkPosition();
        if (trip.queuedGoals.length) break;
      }
      steering = null;
    }
    trip.advance = time => {
      if (trip.stopping) return;
      try {
        steer();
        if (!trip.advancing) { if (!trip.request.continuation) displayIdle(); return; }
        const context = verifyContext(route.access);
        let dt = lastTime == null ? Math.min(.04,Math.max(0,time/1000)) : Math.max(0,(time-lastTime)/1000);
        lastTime = time;
        while (dt > 1e-10 && trip.advancing && !trip.stopping) {
          const r = route;
          if (!r.end) beginLeg();
          if (r.atomic && !r.progress && (pending.length || active)) {
            flush();
            displayIdle();
            return;
          }
          const remaining = r.length-r.progress;
          const limit = r.airStride ? 3 : r.stride ? STRIDE_LEAD : PREDICTION_LIMIT;
          if (r.stride && !r.airStride && !r.end.stairId && !active && pending.length &&
            (travelled-sent >= STRIDE_BATCH || pending.length >= MAX_PENDING_POINTS)) {
            // Include progress since the last corner so a delayed receipt
            // frees the full distance covered by this batch.
            remember(shown,r.goal,r.request);
            flush();
          }
          const room = active ? Math.max(0,limit-(travelled-confirmed)) : Infinity;
          if (room < 1e-7 || lookahead < 1e-7 || (r.atomic && lookahead !== Infinity)
            || (active && pending.length >= MAX_PENDING_POINTS)) {
            if (room < 1e-7 || pending.length >= MAX_PENDING_POINTS) status('正在等待 FVTT 确认位置…');
            displayIdle();
            return;
          }
          const ramp = Math.min(1,(r.accelerated+r.progress)/.28, r.brake ? remaining/.3 : 1,lookahead/.35);
          const frameTime = Math.min(dt,.04);
          if (r.stride && !r.airStride) r.speed = Math.min(STRIDE_SPEED,r.speed + STRIDE_ACCELERATION*frameTime);
          const speedScale = r.airStride ? 1 : r.stride ? r.speed/STRIDE_SPEED : .45 + .55*Math.max(0,ramp);
          // Links are visual transitions between validated landings. A tall
          // ladder does not leave the Token suspended for several seconds.
          const rate = r.goal.aerialRoute && flightMode(r.request.movementMode)
            ? (r.end.x===r.from.x && r.end.y===r.from.y ? LIFT_SPEED : FLIGHT_SPEED)
            : r.end.stairId ? STAIR_SPEED : r.atomic ? Math.max(TRAVEL_SPEED,r.length/.35*TRAVEL_MULTIPLIER) : r.stride ? STRIDE_SPEED : TRAVEL_SPEED;
          const step = Math.min(remaining,frameTime*rate*speedScale,r.atomic ? Infinity : room,lookahead);
          dt -= step/(rate*speedScale);
          r.progress += step;
          travelled += step;
          lookahead -= step;
          const landed = step === remaining;
          if (step > 0) {
            if (r.masked && !movementSegmentVisible(r.context,doc,shown,r.end)) denied();
            const t = r.progress/r.length;
            shown = landed ? r.end : {...r.end,x:r.from.x+(r.end.x-r.from.x)*t,
              y:r.from.y+(r.end.y-r.from.y)*t,elevation:r.from.elevation+(r.end.elevation-r.from.elevation)*t};
            report.firstStepMs ??= elapsed();
            moving = true;
            r.request.display.show(shown,r.from,r.end,{moving:true,speedScale,cellsPerSecond:rate*speedScale,remainingPath:r.request.direction ? null : r.points.slice(r.index),
              routeBudget:r.budget,smoothTransition:transition || r.atomic});
            transition = false;
          }
          const batchDistance=r.airStride ? 1.5 : r.end.stairId ? .8 : BATCH_DISTANCE;
          if (landed || (!r.atomic && !active && travelled-sent >= batchDistance)) remember(shown,r.goal,r.request);
          if (!active && (travelled-sent >= batchDistance || landed && (r.atomic || r.brake && !r.airStride))) flush();
          if (!landed) continue;
          r.accelerated = r.brake ? 0 : r.accelerated+r.length;
          r.end = null;
          if (++r.index >= r.points.length) {
            if (dt > 1e-10 && !trip.stopStride && steering?.request === trip.request && r.stride
              && extendStride(context,strideDirection(trip.request))) continue;
            endRoute();
          }
        }
      } catch (error) {
        failure = error;
        endRoute();
        wake(trip);
      }
    };
    try {
      while (!trip.stopping) {
        const request = trip.request, context = check(trip);
        checkPosition();
        const access = {scene:context.canvas.scene,inCombat:usesTurnMovement(context,doc),vision:context.canvas.scene.tokenVision,gm:context.game.user.isGM,preview:context.gmVisionPreview};
        steering = null;
        if (request.released) {
          await finishWrites(request,access,true);
          if (request === trip.request && !trip.queuedGoals.length) break;
          if (request === trip.request) queuedRequest = trip.request = trip.queuedGoals.shift();
          continue;
        }
        const masked = access.vision !== false && !(access.gm && !access.preview);
        if (queuedRequest !== request && trip.advancing && route?.atomic && route.progress > 0 && route.progress < route.length) {
          lookahead = Infinity;
          route.points = route.points.slice(0,route.index+1);
          await interruptible(trip,new Promise(done=>{routeEnded=done;}));
          routeEnded = null;
          continue;
        }
        const queued = queuedRequest === request && route;
        const origin = queued ? route.points.at(-1) : shown, planStart = now();
        if (!trip.advancing && !queued && !request.continuation) { status('正在计算移动路线…'); displayIdle(); }
        const revision = context.geometryCache?.routeRevision;
        const valid = () => {
          if (context.geometryCache?.invalid || context.geometryCache?.routeRevision !== revision) denied();
          if (trip.finished || request !== trip.request || trip.stopping) throw new Error('移动路线已变化');
          verifyContext(access);
        };
        const runSearch = async (iterator,resumed) => {
          // Check the full document and permissions at every asynchronous
          // boundary. Within a slice, catch synchronous hook invalidations
          // without re-projecting capabilities for each neighbour of a node.
          valid();
          let slice = now();
          for (;;) {
            const step = iterator.next();
            if (step.done) { valid(); return step.value; }
            if (trip.finished || trip.cancelled || request !== trip.request || trip.stopping
              || context.geometryCache?.invalid || context.geometryCache?.routeRevision !== revision) valid();
            if (now()-slice < 4) continue;
            await new Promise(done=>{
              const resume = () => { frameWaiters.delete(resume); trip.resumeSearch = null; done(); };
              trip.resumeSearch = resume;
              frameWaiters.add(resume);
              schedule();
            });
            valid();
            if (now()-planStart >= 8000) throw new Error(ROUTE_TIMEOUT);
            resumed?.();
            slice = now();
          }
        };
        const exploring = request.keyboard === true && typeof request.readStride === 'function'
          && !access.inCombat && !context.game.combat?.started && !access.preview
          && !request.movementMode && (doc.movementAction ?? 'walk') === 'walk'
          && request.point?.length === 2 && Array.isArray(request.direction) && request.direction.length === 2;
        const flying = request.keyboard && flightMode(request.movementMode) && request.direction && typeof request.readStride === 'function';
        if ((exploring || flying) && !queued && !trip.advancing) steering = {request,access};
        const ready = prepared?.next === request ? prepared : null;
        prepared = null;
        let goal, path, nativeOnly, constrained = false, deadline, immediate = false;
        const plan = async () => {
          if (flying && request.continuation) request.point ??= stridePoint(context,doc,origin,request.direction);
          goal = await (ready?.goal ?? destinationFor(context,doc,request.point,{movementMode:request.movementMode,origin,runSearch},request));
          valid();
          const visible = movementSegmentVisible(context,doc,origin,goal);
          nativeOnly = goal.nativeFlight || (masked && (!visible || (access.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled && !goal.stairRoute))) || (!goal.aerialRoute && !['walk','crawl','climb'].includes(doc.movementAction ?? 'walk'));
          if ((goal.aerialRoute || goal.nativeFlight) && same(origin,goal)) {
            constrained = true;
            return [origin];
          }
          if (masked && access.preview) nativeOnly = true;
          let points = goal.surfacePath;
          if (!points) points = nativeOnly || masked ? [goal] : await flatRoute(context,doc,origin,goal,runSearch,false,exploring);
          valid();
          const waypoints = [origin,...points.map(p=>({...p,width:doc.width,height:doc.height,shape:doc.shape}))];
          constrained = !same(waypoints.at(-1),goal) || goal.truncated === true;
          if (nativeOnly || goal.aerialRoute || waypoints.length === 1) return waypoints;
          const job = ready?.job ?? findPath(context,doc,waypoints);
          immediate = Array.isArray(job.result);
          trip.job = job;
          const found = await job.promise;
          valid();
          if (!found?.length) denied();
          if (!same(found[0],origin)) {
            const first = found[0], next = found[1] ?? first;
            if (masked) {
              if(goal.stairRoute)denied();
              nativeOnly = true; return [origin,goal];
            }
            if (Math.abs(first.elevation-origin.elevation)>1e-6 || Math.hypot(first.x-origin.x,first.y-origin.y)>2
              || !movementSegmentVisible(context,doc,origin,next)
              || !(goal.surfacePath ? canJoinSurfaceRoute(context,doc,origin,next) : clearFlatEdge(context,doc,origin,next))) denied();
          }
          if (masked && found.slice(1).some((p,i)=>!movementSegmentVisible(context,doc,found[i],p))) {
            if(goal.stairRoute)denied();
            nativeOnly = true;
            return [origin,goal];
          }
          if (!same(found.at(-1),waypoints.at(-1)) && !onSubmittedPath(origin,waypoints.slice(1),found.at(-1))) denied();
          constrained = !same(found.at(-1),goal) || goal.truncated === true;
          if (goal.surfacePath && !goal.aerialRoute) {
            const canStand = surfaceStandingCheck(context,doc);
            const landings = [found[0]];
            for (const p of found.slice(1)) {
              if (p.elevation !== landings.at(-1).elevation && canStand && !canStand(p)) {
                if (p.intermediate) continue;
                constrained = true;
                break;
              }
              // Foundry strips module metadata when constraining a path.
              const authored=goal.stairRoute&&points.find(q=>q.stairId&&same(p,q));
              landings.push(authored?{...p,stairId:authored.stairId,levelId:authored.levelId}:p);
            }
            return landings;
          }
          return found;
        };
        try {
          const timeout = new Promise((_,reject)=>{deadline=timers.setTimeout(()=>{
            reject(new Error(ROUTE_TIMEOUT)); trip.job?.cancel();
          },8000);});
          path = await interruptible(trip,Promise.race([plan(),timeout]));
        } catch (error) {
          if (trip.request === request && !trip.stopping) {
            // A blocked next flight edge must not lose earlier legal turns.
            if (flying && request.continuation && !trip.cancelled) await drain();
            throw error;
          }
        } finally {
          timers.clearTimeout(deadline);
          trip.job = null;
          report.lastPlanMs = Math.round(now()-planStart);
        }
        checkPosition();
        if (trip.request !== request || trip.stopping) continue;
        valid();
        if (queued && trip.advancing) {
          await interruptible(trip,new Promise(done=>{routeEnded=done;}));
          routeEnded = null;
          checkPosition();
          if (trip.request !== request || trip.stopping) continue;
        }
        if (!same(shown,origin)) {
          // Coasting changes the start of the new route. Validate the actual
          // connecting edge; if it is unsafe, replan from the coasting limit.
          const next = path[1];
          const join = next && !masked && !goal.aerialRoute
            && (goal.surfacePath ? canJoinSurfaceRoute(context,doc,shown,next)
              : shown.elevation === next.elevation && clearFlatEdge(context,doc,shown,next));
          if (!join) {
            lookahead = 0;
            continue;
          }
        }
        // A delayed path search must not start a second cell after release.
        if (request.continuation && (!sameStride(request) || (context.game.combat?.started&&!goal.stairRoute&&!flying))) {
          if ((flying || exploring && !context.game.combat?.started) && (active || pending.length)) {
            await finishWrites(request,access,true);
            if (request !== trip.request) continue;
          }
          break;
        }
        closeLeg();
        const budget = evaluatePathBudget(context,doc,shown,path.slice(1),{movementMode:request.movementMode,
          limitMode:context.combatMovementLimit,forceOverLimit:request.forceOverLimit,pendingCost:trip.pendingCost(),
          canStand:goal.surfacePath && !goal.aerialRoute && !goal.nativeFlight ? surfaceStandingCheck(context,doc) : null});
        const points = budget?.path ?? path.slice(1);
        if (!request.direction && request.display.route) request.display.route(budget ?? (masked ? null : {
          units:access.scene.grid.units, segments:points.map((to,i)=>({from:i ? points[i-1] : shown,to,
            distance:lengthInCells(access.scene.grid,i ? points[i-1] : shown,to)*access.scene.grid.distance}))
        }));
        const skim = flying && constrained && request.direction[2] < 0 && same(origin,goal);
        trip.message = budget?.warning || (skim ? '已贴近地面，按 F 降落' : constrained ? '通路受阻，已停在最近合法落点' : undefined);
        if (constrained || budget?.clamped) trip.queuedGoals.length = 0;
        lookahead = Infinity;
        // A shortened straight walk may still be interrupted before the wall.
        // Only reaching that wall should stop the held command.
        const stairStride=!!(goal.stairHeading && request.direction && request.readStride && !constrained && points.length && !budget?.clamped);
        if(goal.stairExit)trip.stopStride=true;
        const airStride = !!(flying && goal.aerialRoute && !constrained && !budget?.clamped && points.length===1);
        const stride = airStride || stairStride || exploring && !goal.aerialRoute && goal.linkId == null
          && !budget?.clamped && points.length === 1 && points[0].linkId == null
          && goal.elevation === shown.elevation && points[0].elevation === shown.elevation
          && (!constrained || onSubmittedPath(shown,[goal],points[0]))
          && request.direction.every((v,i) => Number.isInteger(v) && Math.abs(v) <= 1
            && Math.abs(goal[i ? 'y' : 'x'] - shown[i ? 'y' : 'x'] - v*access.scene.grid.size) < 1e-5);
        steering = stride && !nativeOnly ? {request,access} : null;
        if (request.keyboard && (constrained || budget?.clamped || !points.length)) trip.stopStride = true;
        if (nativeOnly) {
          endRoute();
          route = null;
          await drain();
          if (trip.request !== request || trip.stopping) continue;
          if (request.continuation && (!sameStride(request) || context.game.combat?.started)) break;
          if (points.length) {
            const last = {...points.at(-1),...(budget?.clamped ? budget.nativeEnd : {})};
            const nativeStride = goal.nativeFlight || masked && request.keyboard && !goal.aerialRoute && (doc.movementAction ?? 'walk') === 'walk';
            if (nativeStride) request.display.setNativePlayback?.(true);
            try {
              await startWrite({...goal,...last,...(goal.surfacePath ? {surfacePath:[...points.slice(0,-1),last]} : {})},
                {...request,display:undefined},travelled,true);
              if (nativeStride) trip.repeatSpeed = goal.nativeFlight
                ? (origin.x===last.x && origin.y===last.y ? LIFT_SPEED : FLIGHT_SPEED) : TRAVEL_SPEED;
            } finally {
              if (nativeStride) request.display.setNativePlayback?.(false);
            }
            checkPosition();
            shown = recorded = anchor;
          }
        } else if (points.length) {
          transition = !!route;
          route = {goal,request,context,masked,access,points,budget,stride,airStride,immediate,index:0,
            speed:route?.stride && moving ? route.speed : STRIDE_SPEED*.6,
            accelerated:transition ? .28 : 0,grid:access.scene.grid};
          lastTime = clockTime == null ? null : clockTime + (airStride ? 0 : Math.max(0,now()-clockSample));
          status(trip.message ?? '正在移动…');
          trip.advancing = true;
          schedule();
          if (!trip.queuedGoals.length) {
            trip.waitingForArrival = true;
            await interruptible(trip,new Promise(done=>{routeEnded=done;}));
            trip.waitingForArrival = false;
            routeEnded = null;
            checkPosition();
          }
        } else endRoute();
        if (request !== trip.request || trip.stopping) continue;
        if (trip.queuedGoals.length) {
          queuedRequest = trip.request = trip.queuedGoals.shift();
          transition = true;
          continue;
        }
        const canResume = stride && !nativeOnly && !trip.stopStride && (stairStride||airStride||!context.game.combat?.started);
        const direction = canResume && strideDirection(request);
        if (direction) {
          trip.request = prepared?.next ?? nextStride(request,direction,context);
          continue;
        }
        await finishWrites(request,access,canResume);
        if (request === trip.request && trip.queuedGoals.length) {
          queuedRequest = trip.request = trip.queuedGoals.shift();
          transition = true;
        } else if (request === trip.request) break;
      }
      endRoute();
      if (!trip.cancelled && !failure && !trip.authoritativeStop) closeLeg();
      displayIdle();
      await drain();
      if (trip.cancelled) denied();
      report.stage = trip.message ?? '移动已完成';
      if (trip.request.keyboard && !trip.stopping) trip.request.display.status?.(report.stage);
    } catch (error) {
      endRoute();
      pending.length = 0;
      if (active) await active.done;
      report.stage = (failure ?? error).message === CONFIRM_TIMEOUT ? '移动确认超时'
        : error.message === ROUTE_TIMEOUT ? '寻路超时' : '移动已中止';
      throw failure ?? error;
    } finally { trip.finished = true; trip.advance = null; trip.resumeSearch?.(); report.totalMs = elapsed(); }
  }
  return {
    tick, hasActiveTrips: () => trips.size > 0, isMoving: doc => trips.has(doc),
    diagnostics: () => latest && {...latest},
    usesDisplay: display => [...trips.values()].some(trip=>trip.request.display === display),
    move(request) {
      const {doc,caps} = resolve(request);
      if (!caps.canMove) throw new Error(caps.moveReason);
      requireSettledDocument(doc);
      let trip = trips.get(doc);
      if (trip) {
        if (trip.stopping) throw new Error('上一个动作正在确认当前位置');
        if (request.append === true) {
          trip.queuedGoals.push(request);
          if (trip.waitingForArrival) trip.wake?.();
          return trip.done;
        }
        trip.queuedGoals.length = 0;
        trip.request = request;
        trip.redirect?.();
        wake(trip);
        return trip.done;
      }
      latest = {stage:'正在计算移动路线…',submissions:0};
      trip = {request,doc,queuedGoals:[],stopping:false,started:now(),report:latest};
      trips.set(doc,trip);
      trip.done = travel(trip).then(()=>({ok:true,message:trip.message ?? '移动已完成',
        ...(trip.stopStride && !trip.report.submissions ? {stopped:true} : {}),
        ...(trip.repeatSpeed ? {repeatSpeed:trip.repeatSpeed} : {}),
        ...(request.keyboard && (trip.stopStride || trip.authoritativeStop || trip.stopping) ? {stopStride:true} : {})})).finally(()=>{
        trips.delete(doc); trip.request.display.finish();
      });
      return trip.done;
    },
    pendingCost: doc => trips.get(doc)?.pendingCost?.() ?? 0,
    async stop(doc) {
      const trip = trips.get(doc);
      if (!trip) return {stopped:false};
      trip.stopping = true;
      trip.queuedGoals.length = 0;
      trip.message = '已在当前位置停步';
      wake(trip);
      await trip.done;
      return {stopped:true};
    },
    cancelAll() {
      for (const trip of trips.values()) {
        trip.cancelled = trip.stopping = true;
        trip.submission?.abort();
        wake(trip);
      }
    },
    async settle(doc) {
      requireSettledDocument(doc);
      const trip = trips.get(doc);
      if (trip) { trip.stopping = true; wake(trip); await trip.done; }
    }
  };
}
