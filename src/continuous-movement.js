import { bindFlightFrame, FlightOriginChanged, flightValidationSlice, yieldFlightTask } from './aerial-navigation-runtime.js';

import { flightPixel } from './switchback.js';
import { TRAVEL_SPEED, TRAVEL_MULTIPLIER, STAIR_SPEED, FLIGHT_SPEED, LIFT_SPEED, LANDING_SPEED, WALK_SPEED, RUN_SPEED, streamLeadIn } from './board-scale.js';
import { flightMode, stridePoint, validStride } from './flight-control.js';
import { combatStamp } from './combat-resources.js';
import { routeCandidate } from './route-candidate.js';
import { canJoinSurfaceRoute, surfaceStandingCheck, surfaceBudgetChecks } from './surface-navigation-runtime.js';
import { evaluatePathBudget, movementSegmentVisible, usesTurnMovement } from './movement-budget.js';
import { findNearestReachablePoint } from './path-smoothing.js';
import { readSurfaceNavigation, searchSurfacePath, nativeSurfacePosition, nativeSurfaceWaypoint, surfaceSupport } from './surface-navigation.js';
import { terrainHeight } from './terrain-grid.js';

const position = doc => {
  const source = doc._source ?? doc;
  return {x:source.x ?? doc.x,y:source.y ?? doc.y,elevation:source.elevation ?? doc.elevation,
    width:source.width ?? doc.width,height:source.height ?? doc.height,shape:source.shape ?? doc.shape};
};
const same = (a,b) => Math.abs(a.x-b.x)<1e-6 && Math.abs(a.y-b.y)<1e-6 && Math.abs(a.elevation-b.elevation)<1e-6;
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
    const nearest = findNearestReachablePoint(source,destination,p=>p===source || clear(source,p) && clear(source,pixel(p)),
      {steps:directional ? Math.ceil(Math.log2(Math.max(1,size)))+2 : 20});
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
const strideSpeed = request => request.readRun?.() ? RUN_SPEED : WALK_SPEED;
const STRIDE_ACCELERATION = 10; // cells/s², from 60% to full speed in 80 ms
const STRIDE_LEAD = 2; // bounded local display, including the in-flight write
const STRIDE_BATCH = .5; // combine rapid changes of direction into one native path
function strideDirection(request) {
  const direction = request.readStride?.({live:true});
  return validStride(request,direction) ? direction : null;
}
// An orbit varies continuously. Keep small changes on the validated edge
// instead of adding a native waypoint and collision query per pointer sample.
const TURN_THRESHOLD = 2 * Math.sin(2.5 * Math.PI / 180);
function sameDirection(a,b) {
  return !!a && a[2] === b[2] && Math.hypot(a[0]-b[0], a[1]-b[1]) < TURN_THRESHOLD;
}
function sameStride(request) {
  return sameDirection(strideDirection(request),request.direction);
}
const BATCH_DISTANCE = 3;
const PREDICTION_LIMIT = 6;
const MAX_PENDING_POINTS = 24;
// Keep validated bends during a slow receipt, but bound native work per write.
const MAX_BUFFERED_TURNS = 72;
const MAX_BATCH_TURNS = 16;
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
function settlePixel(p,leg,body=p){
  const step=p.stairId&&flightPixel(leg?.nav,p,body);
  if(step)return step;
  const q=pixel(p);
  if(p.stairId && leg?.end && (leg.end.y!==leg.from.y||leg.end.x!==leg.from.x)){
    const axis=Math.abs(leg.end.y-leg.from.y)>=Math.abs(leg.end.x-leg.from.x)?'y':'x';
    const t=(q[axis]-leg.from[axis])/(leg.end[axis]-leg.from[axis]);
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
export function createContinuousMover({resolve, destinationFor, submit, react,
  externalClock = false, frame = done => globalThis.requestAnimationFrame(done), timers = globalThis, now = () => performance.now()}) {
  const trips = new Map(), uncertain = new WeakMap();
  let latest = null, serial = 0, movementFrame;
  let scheduled = false, clockTime, clockSample;
  const frameWaiters = new Set();
  function schedule() {
    if (externalClock || scheduled) return;
    scheduled = true;
    frame(time => { scheduled = false; tick(time); });
  }
  function tick(time, frameSeconds, sample) {
    if (!Number.isFinite(time)) return;
    clockTime = time;
    clockSample = now();
    const waiters = [...frameWaiters];
    frameWaiters.clear();
    movementFrame = sample;
    for (const trip of trips.values()) {
      bindFlightFrame(trip.report.flight, sample);
      trip.advance?.(time,frameSeconds);
    }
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
    uncertain.get(doc)?.checkReceipt?.();
    if (uncertain.has(doc)) throw new Error(UNCONFIRMED);
    if (['pending','paused'].includes(doc.movement?.state)) throw new Error('FVTT 正在处理区域或暂停的移动，请等待原生处理结束');
  }
  function submitChecked(context,doc,destination,request,abort,status,write = {}) {
    requireSettledDocument(doc);
    // A matching native broadcast also resolves uncertainty when a socket
    // acknowledgement is lost. Never resubmit an ambiguous movement.
    const releaseUncertainty = () => {
      if (uncertain.get(doc) === write) {
        uncertain.delete(doc);
        status?.('FVTT 已返回移动结果');
        request.display?.reconciled?.();
      }
    };
    let receipt;
    const broadcast = new Promise(done => { receipt = done; });
    function recordedByFoundry() {
      if (write.recorded) return;
      write.recorded = true;
      releaseUncertainty();
      // The matching post-update hook runs after the document was applied.
      // Its movement id, user and operation have already been checked.
      receipt(true);
    }
    const slow = timers.setTimeout(() => {
      write.checkReceipt?.();
      if (!write.recorded) status?.('正在等待 FVTT 确认位置…');
    }, 1500);
    let deadline;
    const timeout = new Promise((accept,reject) => {
      deadline = timers.setTimeout(() => {
        write.checkReceipt?.();
        if (write.recorded) { accept(true); return; }
        abort.abort();
        // A still-pending local check is cancellable. Once the native
        // guard passed, only a matching receipt can resolve ambiguity.
        if (write.canCancel?.()) {
          reject(new Error('移动校验超时，已取消未提交的移动，请重新移动。'));
          return;
        }
        uncertain.set(doc,write);
        reject(new Error(CONFIRM_TIMEOUT));
      }, 8000);
    });
    let original;
    try { original = Promise.resolve(submit(context,doc,destination,{...request,signal:abort.signal,recordedByFoundry,
      watchSubmission: (canCancel,checkReceipt) => { write.canCancel = canCancel; write.checkReceipt = checkReceipt; }})); }
    catch (error) { original = Promise.reject(error); }
    original.then(releaseUncertainty, () => {});
    return Promise.race([original,broadcast,timeout]).finally(() => {
      timers.clearTimeout(slow);
      timers.clearTimeout(deadline);
    });
  }
  async function travel(trip,initial) {
    const {doc, report} = trip;
    // A held key may span several receipts, but never spends the next turn's allowance.
    const currentTurn = ctx => usesTurnMovement(ctx,doc) ? combatStamp(ctx.game.combat,ctx.canvas.scene) : null;
    const turn = currentTurn(initial);
    function checkTurn(ctx) { if (currentTurn(ctx) !== turn) denied(); }
    let anchor = position(doc), shown = anchor, recorded = anchor;
    let travelled = 0, confirmed = 0, sent = 0, receiptSeconds = 0;
    let displayedSeconds = 0, sentSeconds = 0, debt = 0, stall = 0, sampleAt;
    // Fixed-grid controls preserve one write per cell and short reversals
    // in a single path. Only free camera steering needs sub-cell dispatch.
    const freeStride = r => r.stride && r.request.keyboard && r.request.cameraRelative && r.request.direction && !r.masked
      && !r.goal.stairRoute && !r.atomic && turn === null && !r.context.game.combat?.started;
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
    // A slope is a continuous surface. Snap only the native pivot, then
    // resample its exact height so steering and submission start together.
    function landing(point) {
      const q = settlePixel(point,route,doc);
      if (point.graded && route?.nav) {
        const support = surfaceSupport(route.nav,nativeSurfacePosition(route.nav,q));
        if (!support.graded) denied();
        q.elevation = support.elevation;
      }
      return q;
    }
    function remember(point, goal, request) {
      if (same(recorded,point)) return;
      const endpoint = route?.budget?.clamped && route.request === request && route.index >= route.points.length-1
        && same(point,route.points.at(-1)) ? route.budget.nativeEnd : null;
      // Preserve sub-pixel distance in the pending combat budget. Only a
      // slope or stair needs its elevation recomputed before startWrite.
      const waypoint = {...(point.graded || point.stairId ? landing(point) : point),
        ...endpoint,snapped:false,explicit:true,checkpoint:true};
      if (same(waypoint,recorded)) return;
      pending.push({waypoint, goal, request, distance:travelled, seconds:displayedSeconds});
      recorded = waypoint;
    }
    function startWrite(destination, request, distance, nativeOnly = false) {
      const context = check(trip);
      checkTurn(context);
      checkPosition();
      destination = destination.surfacePath ? {...pixel(destination),surfacePath:destination.surfacePath.map(pixel)} : pixel(destination);
      const end = destination.surfacePath?.at(-1) ?? destination;
      const write = {end, aerial:destination.aerialRoute || destination.nativeFlight, points:destination.surfacePath ?? [end]};
      active = write;
      write.frame = clockTime ?? now();
      const stages = {};
      const markMove = name => { stages[name] = now(); report.lastPhase = name; };
      sent = distance;
      const started = now(), submittedFrame = clockTime;
      report.firstSubmitMs ??= elapsed();
      report.lastPhase = 'prepare';
      report.submissions++;
      const abort = new AbortController();
      trip.submission = abort;
      write.done = submitChecked(context,doc,destination,{...request,flightStats:report.flight,markMove,checkTurn,settling:trip.stopping && !trip.cancelled,
        onBudgetStop:()=>{trip.message='已按本回合剩余移动力截停';}},abort,status,write).then(accepted => {
        const current = position(doc);
        if (trip.cancelled || !accepted || current.width !== anchor.width || current.height !== anchor.height
          || current.shape !== anchor.shape) denied();
        check(trip);
        // On an undisclosed surface core can supply the landing elevation.
        const adjusted = nativeOnly && !write.aerial && current.x===end.x && current.y===end.y
          && context.canvas.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled === true;
        if ((!same(current,end) && !adjusted) || ['paused','pending'].includes(doc.movement?.state)) {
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
        report.confirmations++;
        if (report.lastConfirmWaitMs >= report.maxConfirmWaitMs) {
          report.maxConfirmWaitMs = report.lastConfirmWaitMs;
          const span = (a,b) => b >= a ? Math.round((b-a)*10)/10 : null;
          const {native,guard,ready,beforeUpdate,applied,receipt} = stages;
          report.slowest = {prepare:span(started,native), native:span(native,guard),
            guard:span(guard,ready), preUpdate:span(ready,beforeUpdate),
            pending:span(beforeUpdate ?? ready,applied ?? receipt),
            hooks:span(applied,receipt), final:span(receipt ?? applied,now())};
        }
        // A write in flight and the next buffered batch span two round
        // trips. Learn only from accepted writes, within this gesture.
        const seconds = Math.max(report.lastConfirmWaitMs, (clockTime ?? 0) - (submittedFrame ?? 0)) / 1000;
        receiptSeconds = Math.max(seconds, receiptSeconds * .8);
      }).catch(error => {
        failure = error;
        pending.length = 0;
        wake(trip);
      }).finally(() => {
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
        // Costly synchronous probes multiply on delayed acknowledgements.
        // Split a backlog at real waypoints, retaining each corner and its
        // final native check. Allow enough distance to cover a round trip.
        let maxBatch = first.request.cameraRelative && !first.goal.nativeFlight && turn === null
          ? MAX_BATCH_TURNS : Infinity;
        if (first.goal.aerialRoute && maxBatch !== Infinity && report.flight.maxMs > 4) {
          maxBatch = Math.min(maxBatch, Math.max(3, Math.ceil(receiptSeconds * FLIGHT_SPEED) + 1));
        }
        while (count < pending.length && (!first.request.direction || count < maxBatch)) {
          const next = pending[count];
          if (!!next.goal.aerialRoute !== !!first.goal.aerialRoute || !!next.goal.nativeFlight !== !!first.goal.nativeFlight
            || first.goal.nativeFlight && next.distance-confirmed > PREDICTION_LIMIT
            || next.request.keyboard !== first.request.keyboard
            || first.goal.aerialRoute && !next.request.direction
            || next.request.movementMode !== first.request.movementMode) break;
          count++;
        }
      }
      const batch = pending.splice(0,count), last = batch.at(-1);
      // Foundry splits a movement at the first checkpoint. Intermediate corners
      // describe the path; core inserts any additional Region checkpoints itself.
      const surfacePath = batch.map(({waypoint},index) => ({...waypoint, checkpoint:index === count-1}));
      // v13 measures animation in XY, while the display follows 3D arc
      // length with different speeds for strides, ramps and stairs. Send
      // just the time spent moving, excluding any wait for a receipt.
      let playbackSeconds = last.seconds - sentSeconds;
      if (!sentSeconds && (first.goal.aerialRoute || first.goal.nativeFlight)) playbackSeconds += streamLeadIn(playbackSeconds);
      sentSeconds = last.seconds;
      return startWrite({...last.goal,...last.waypoint,surfacePath}, {...first.request, playbackSeconds},last.distance);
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
      trip.request.display.show(shown,shown,shown,{moving:false,speedScale:.45,remainingDistance:0,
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
        displayedSeconds = route.legStartSeconds;
        shown = route.from;
      }
      if (shown.stairId || shown.graded) shown = landing(shown);
      remember(shown,route.goal,route.request);
    }
    trip.redirect = () => {
      lookahead = Math.min(lookahead,.35);
      transition = true;
    };
    trip.pendingCost = () => {
      if (turn === null) return 0;
      const points = [];
      const current = position(doc);
      if (active && !same(active.end,current)) points.push(...active.points);
      points.push(...pending.map(p=>p.waypoint));
      if (!same(recorded,shown)) points.push(shown);
      if (!points.length) return 0;
      return evaluatePathBudget(check(trip),doc,current,points,{costOnly:true,
        movementMode:route?.request.movementMode})?.cost ?? 0;
    };
    function beginLeg() {
      const r = route;
      r.from = shown;
      r.end = r.points[r.index];
      r.length = lengthInCells(r.grid,shown,r.end);
      if (!r.request.direction) r.tail = r.index + 1 === r.points.length ? 0 : Math.max(0,r.tail-r.length);
      if (!Number.isFinite(r.length)) denied();
      r.progress = 0;
      r.legStartSeconds = displayedSeconds;
      r.atomic = !r.goal.aerialRoute && !r.goal.nativeFlight && !r.end.stairId && !r.end.graded
        && (r.end.linkId != null || Math.abs(r.end.elevation-shown.elevation)>1e-6);
      const next = r.points[r.index+1];
      r.brake = !next && !r.more && !trip.queuedGoals.length && queuedRequest !== trip.request;
      if (next && r.length) {
        const vector = (a,b) => [(b.x-a.x)/r.grid.size,(b.y-a.y)/r.grid.size,(b.elevation-a.elevation)/r.grid.distance];
        const a = vector(shown,r.end), b = vector(r.end,next);
        r.brake = a.reduce((dot,v,i)=>dot+v*b[i],0) < .5*r.length*Math.hypot(...b);
      }
    }
    function verifyContext(expected) {
      const fresh = check(trip);
      checkTurn(fresh);
      if (fresh.canvas.scene !== expected.scene || fresh.game.user.isGM !== expected.gm
        || fresh.gmVisionPreview !== expected.preview || fresh.canvas.scene.tokenVision !== expected.vision) denied();
      checkPosition();
      return fresh;
    }
    // A grid edge is a bounded planning horizon, not a commitment to finish
    // that cell. On a turn retain the actual corner for native collision and
    // region checks. Never interrupt a submitted document operation.
    let steering = null, prepared = null, turnPose = null;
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
    // Look one cell ahead, only on disclosed, revision-tracked maps. This
    // ticket cannot display a pose, change the write queue or grant movement.
    let ahead;
    function prepareFlight(r,context){
      // A quick local receipt invalidates any probe already in progress.
      // Spend up to the first quarter cell letting that write finish.
      if (active && r.progress < .25 || !r.goal.aerialRoute || !context.geometryCache?.stamp || turn!==null
        || context.game.combat?.started || trip.queuedGoals.length || trip.stopStride
        || steering?.request!==trip.request || ahead?.origin===r.end && ahead.confirmations===report.confirmations) return;
      const origin=r.end, owner=trip.request, direction=[...r.request.direction];
      const next={...owner,continuation:true,direction,point:undefined,released:false};
      const ticket=ahead={origin,next,owner,confirmations:report.confirmations};
      const current=()=>{
        if(ahead!==ticket || failure || trip.finished || trip.stopping || trip.stopStride || trip.queuedGoals.length
          || trip.request!==ticket.owner)denied();
        const live=strideDirection(owner);
        if(!live || live.length!==direction.length || live.some((d,i)=>d!==direction[i]))denied();
        checkPosition();
        return resolve(next);
      };
      ticket.pending=yieldFlightTask().then(async()=>{
        const fresh=current();
        if(!fresh.caps.canMove || fresh.doc!==doc || fresh.context.geometryCache!==context.geometryCache
          || fresh.context.gmVisionPreview!==r.access.preview || fresh.context.canvas.scene.tokenVision!==r.access.vision
          || context.geometryCache.invalid || context.geometryCache.routeRevision!==r.revision) return;
        const slice=flightValidationSlice(context,doc,{...next,flightStats:report.flight},current,true);
        if(!slice)return;
        slice.check();
        report.flight.aheadStarted++;
        next.point=stridePoint(context,doc,origin,direction);
        const goal=await destinationFor(context,doc,next.point,{origin,movementMode:next.movementMode,
          flightStats:report.flight,flightPhase:'continuation',slice},next);
        ticket.check=slice.check;
        ticket.goal=goal;
      }).catch(()=>{ /* A stale or refused prediction must go through live planning. */ });
    }
    function takeFlight(direction){
      const ticket=ahead;
      if(!ticket || !same(ticket.origin,shown) || ticket.owner!==trip.request || !direction
        || direction.length!==ticket.next.direction.length || direction.some((v,i)=>v!==ticket.next.direction[i]))return;
      return ticket;
    }
    // Core v13 exposes an immediate result on ordinary ground. When the
    // entire next edge is legal we can spend the rest of this frame on it.
    // Async providers and shortened paths go through the regular planner.
    function extendStride(context, direction) {
      const r = route;
      if (!direction || !r.stride || trip.queuedGoals.length) return false;
      const air = r.airStride;
      if (!air && (!r.immediate || r.goal.stairRoute
        || (doc.movementAction ?? 'walk') !== 'walk')) return false;
      // Never start a native flight sweep inside the rendering loop.
      const cached=air && r.goal.aerialRoute && takeFlight(direction);
      if(air && r.goal.aerialRoute && (!cached?.goal || cached.goal.truncated))return false;
      const next = cached?.next ?? nextStride(trip.request,direction,context);
      let goal;
      try {
        if(cached)cached.check(true);
        next.point ??= stridePoint(context,doc,shown,direction);
        goal = cached?.goal ?? destinationFor(context,doc,next.point,{origin:shown,movementMode:next.movementMode,flightStats:report.flight},next);
      } catch { return false; }
      if (goal?.then) { prepared = {next,goal}; return false; }
      if (goal.truncated) {
        if(!cached)prepared={next,goal};
        return false;
      }
      if (goal.stairRoute || goal.linkId != null || same(shown,goal)
        || goal.surfacePath && goal.surfacePath.length !== 1 || air && !(goal.aerialRoute || goal.nativeFlight)
        || !air && goal.elevation !== shown.elevation && !goal.graded
        || r.masked && !air && context.canvas.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled && !goal.visibleSurface
        || !movementSegmentVisible(context,doc,shown,goal)) return false;
      let end = {...(goal.surfacePath?.[0] ?? goal),width:doc.width,height:doc.height,shape:doc.shape};
      if (!goal.aerialRoute) {
        if (!r.masked && !goal.surfaceWallsChecked && !clearFlatEdge(context,doc,shown,end)) return false;
        const revision = context.geometryCache?.routeRevision;
        const job = findPath(context,doc,[shown,end]);
        const path = job.result;
        if (context.geometryCache?.invalid || context.geometryCache?.routeRevision !== revision) denied();
        if (path?.length !== 2 || !same(path[0],shown) || !same(path[1],end)
          || path[1].linkId != null || (path[1].action ?? 'walk') !== (air ? 'fly' : 'walk')) {
          prepared = {next,goal,job};
          return false;
        }
        end = goal.graded ? {...path[1],graded:true} : path[1];
      }
      const budget = turn !== null && evaluatePathBudget(context,doc,shown,[end],{
        movementMode:next.movementMode,limitMode:context.combatMovementLimit,pendingCost:trip.pendingCost()});
      if (budget?.clamped || budget?.warning || react?.(context,doc,shown,[end],next)) {
        prepared={next,goal}; return false;
      }
      verifyContext(r.access);
      if (trip.message) { trip.message = undefined; status('正在移动…'); }
      if ((end.graded || end.stairId) && !r.nav) r.nav = readSurfaceNavigation(context.canvas.scene,context.canvas.dimensions,context.geometryCache);
      if(cached){report.flight.aheadUsed++;ahead=null;}
      Object.assign(r,{request:next,context,goal,budget,points:[end],index:0,end:null,
        walkSpeed:budget?.action === 'walk' ? doc.actor?.system?.attributes?.movement?.walk : undefined});
      return true;
    }
    function steer(live, afterStep = null) {
      if (!steering || steering.request !== trip.request || trip.queuedGoals.length) return;
      const {request,access,waiting} = steering;
      const direction = afterStep ?? strideDirection(request);
      const heading = trip.advancing ? route.request.direction : request.direction;
      // A provider without a synchronous result cannot change the edge
      // halfway through a render tick. Use the current legal edge this frame,
      // then ask for the next one from the actual pivot between frames.
      // Key release and sharp reversals still take effect immediately.
      const vertical = direction && !direction[0] && !direction[1];
      // A validated flight stride is only one cell. For a shallow curve
      // keep that edge until the next cell instead of slicing it into
      // tiny corners, each with its own 27 probes at plan AND commit.
      // Release, vertical changes, sharp turns and combat remain immediate.
      if (trip.advancing && direction && !vertical && !trip.stopStride && route.airStride
        && route.goal.aerialRoute && freeStride(route) && direction[2] === heading[2]
        && direction[0]*heading[0]+direction[1]*heading[1] > .97
        && (!route.end || displayedSeconds-route.legStartSeconds < .15)) return;
      const defer = trip.advancing && request.cameraRelative && direction && !route.immediate
        && !route.goal.aerialRoute && !route.goal.stairRoute && !trip.stopStride
        && direction[2] === heading[2] && (vertical ? !heading[0] && !heading[1]
          : direction[0]*heading[0]+direction[1]*heading[1] > .85);
      if (defer && !afterStep) return direction;
      // Leave one maximum follow tick of headroom. The next request still
      // starts at the exact rounded pixel reached, never beyond it.
      const handoff = .08 * (vertical ? LIFT_SPEED : route?.airStride ? FLIGHT_SPEED : strideSpeed(request));
      const renew = defer && route.end && route.length-route.progress <= handoff;
      if (waiting ? !direction : !renew && sameDirection(direction,heading)) return;
      // While coasting slowly on a delayed write, a tiny turn often rounds
      // to the same native pixel. Keep the checked heading for a short arc
      // only. Never defer a release, a sharp turn or a change of altitude.
      if (active && trip.advancing && freeStride(route) && !renew && direction
        && direction[2] === heading[2] && pending.length >= 20
        && route.progress < .12 && Math.hypot(direction[0]-heading[0],direction[1]-heading[1]) < .18) return;
      const context = live || verifyContext(access);
      if (!flightMode(request.movementMode) && (doc.movementAction ?? 'walk') !== 'walk') return;
      if (trip.advancing) {
        // Validate both edges at exactly the same native pixel. Keep the
        // fractional pose until we know whether a continuous turn is legal.
        const pose = shown;
        shown = landing(shown);
        closeLeg();
        if (direction && route.stride) trip.stopStride = false;
        if (extendStride(context,direction)) {
          // Rendering from the rounded pivot adds up to 0.71 px of sudden
          // motion on every heading change. Interpolate from the last displayed
          // point instead, converging to the same validated endpoint. This
          // never changes a pending waypoint or bypasses per-step visibility.
          if (request.cameraRelative && (direction[0] || direction[1])
            && !pose.stairId && (pose.elevation === shown.elevation || route.goal.graded)) shown = pose;
          return;
        }
        if (defer) turnPose = {pose, pivot:shown};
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
        // A normal receipt should not flash a "waiting" notice on arrival.
        if (trip.message) status(trip.message);
        await interruptible(trip,flush());
        checkPosition();
        if (trip.queuedGoals.length) break;
      }
      steering = null;
    }
    function advance(time, frameSeconds) {
      if (trip.stopping) return;
      try {
        const cache = route?.context.geometryCache;
        const context = trip.advancing && verifyContext(route.access);
        const changedSpeed = context && route.budget?.action === 'walk'
          && route.walkSpeed !== doc.actor?.system?.attributes?.movement?.walk;
        if (trip.advancing && (changedSpeed || cache && (cache.invalid || cache.routeRevision !== route.revision))) {
          report.routeResets++;
          report.lastRouteReset = changedSpeed ? "speed" : cache.invalid ? "layout" : "obstacle";
          // A speed change, door, wall or blocking tile invalidated the plan. Do not
          // coast through the old route until the next document receipt.
          if (queuedRequest === trip.request) {
            trip.queuedGoals.unshift(queuedRequest);
            trip.request = route.request;
          }
          const request = trip.request;
          shown = landing(shown);
          closeLeg();
          endRoute();
          const direction = request.readStride && strideDirection(request);
          trip.request = direction ? nextStride(request,direction,context)
            : request.readStride ? {...request,released:true} : {...request,continuingClick:true};
          route = steering = prepared = queuedRequest = null;
          transition = true;
          wake(trip);
          return;
        }
        const deferredTurn = steer(context);
        if (!trip.advancing) {
          if (moving && trip.request.continuation && !trip.request.released) report.pathWaitFrames++;
          if (!trip.request.continuation && !trip.request.continuingClick) displayIdle();
          return;
        }
        let dt = lastTime == null ? Math.min(.04,Math.max(0,time/1000)) : Math.max(0,(time-lastTime)/1000);
        // Only recover short input stalls, never time spent blocked, paused
        // or in a background tab. Every substep still uses the validated edge.
        if (Number.isFinite(frameSeconds)) {
          if (route.stride && dt < .4 && frameSeconds > 0) {
            const available = dt + debt;
            dt = Math.min(available, .08, frameSeconds * 1.5);
            debt = Math.min(.1, available - dt);
          } else { debt = 0; dt = Math.min(dt,frameSeconds); }
        }
        lastTime = time;
        while (dt > 1e-10 && trip.advancing && !trip.stopping) {
          const r = route;
          if (!r.end) beginLeg();
          if (r.airStride) prepareFlight(r,context);
          if (r.atomic && !r.progress && (pending.length || active)) {
            report.receiptWaitFrames++;
            flush();
            displayIdle();
            return;
          }
          const remaining = r.length-r.progress;
          const baseLimit = r.stride && !r.airStride ? STRIDE_LEAD : PREDICTION_LIMIT;
          const free = freeStride(r);
          const maxPoints = free ? MAX_BUFFERED_TURNS : MAX_PENDING_POINTS;
          // Prefer the next whole air edge to splitting it into two expensive
          // sweeps. A delayed write or change of heading can still flush early.
          const batch = r.airStride ? (report.submissions ? 2 : 1) : 1;
          if (!active && pending.length && (free ? pending.at(-1).distance-sent >= batch-1e-7 || pending.length >= MAX_BATCH_TURNS :
            r.stride && !r.airStride && !r.end.stairId &&
            (travelled-sent >= STRIDE_BATCH || pending.length >= MAX_PENDING_POINTS))) {
            // Include progress since the last corner so a delayed receipt
            // frees the full distance covered by this batch.
            // A fresh turn already recorded this distance at its validated
            // integer pivot. Don't submit its fractional pose a second time.
            if (pending.at(-1).distance !== travelled) remember(shown,r.goal,r.request);
            flush();
          }
          // Count the batch already sent separately from up to 750 ms
          // of fresh steering. Slow accepted round trips can widen the
          // window, but never beyond twice the usual rollback distance.
          const cruise = r.airStride ? FLIGHT_SPEED : strideSpeed(r.request);
          let limit = baseLimit;
          if (active && r.stride && !r.end.stairId && r.request.direction) {
            limit = Math.min(2*baseLimit,Math.max(baseLimit,sent-confirmed + cruise*.75,
              (2*receiptSeconds+.08)*cruise));
          }
          if (free && active) {
            // Grow with this outstanding write, including the very first one.
            // Never exceed the existing four walking / twelve flying cells.
            const age = Math.max(0,time-active.frame)/1000;
            limit = Math.min(2*baseLimit, Math.max(limit,sent-confirmed + cruise*(age+.4)));
          }
          const room = active ? Math.max(0,limit-(travelled-confirmed)) : Infinity;
          if (room < 1e-7 || lookahead < 1e-7 || (r.atomic && lookahead !== Infinity)
            || (active && pending.length >= maxPoints)) {
            if (room < 1e-7 || pending.length >= maxPoints) {
              report.receiptWaitFrames++;
              status('正在等待 FVTT 确认位置…');
            } else report.pathWaitFrames++;
            displayIdle();
            return;
          }
          const ramp = Math.min(1,(r.accelerated+r.progress)/.28, r.brake ? remaining/.3 : 1,lookahead/.35);
          const frameTime = Math.min(dt,.04);
          if (r.stride && !r.airStride) r.speed = Math.min(cruise,r.speed + STRIDE_ACCELERATION*frameTime);
          const landing = r.request.landing && r.end.elevation < r.from.elevation && (r.goal.aerialRoute || r.goal.nativeFlight);
          const gait = r.airStride || landing ? 1 : r.stride ? r.speed/cruise : .45 + .55*Math.max(0,ramp);
          // Links are visual transitions between validated landings. A tall
          // ladder does not leave the Token suspended for several seconds.
          const stair=r.end.stairId;
          const rate = (r.goal.aerialRoute || r.goal.nativeFlight) && flightMode(r.request.movementMode)
            ? (landing ? LANDING_SPEED : r.end.x===r.from.x && r.end.y===r.from.y ? LIFT_SPEED : FLIGHT_SPEED)
            : stair ? STAIR_SPEED : r.atomic ? Math.max(TRAVEL_SPEED,r.length/.35*TRAVEL_MULTIPLIER) : r.stride ? cruise : TRAVEL_SPEED;
          // Pace the remaining legal distance instead of racing to a hard
          // stop. The reserve includes both sent and unsent motion.
          const reserve = 2*baseLimit - (travelled-confirmed);
          const horizon = Math.min(2, Math.max(1.1,receiptSeconds*.65));
          const pace = free && active ? Math.min(1,Math.max(.06,reserve/(rate*horizon))) : 1;
          const speedScale = gait * pace;
          const step = Math.min(remaining,frameTime*rate*speedScale,r.atomic ? Infinity : room,lookahead);
          const seconds = step/(rate*speedScale);
          dt -= seconds;
          displayedSeconds += seconds;
          r.progress += step;
          travelled += step;
          report.peakLead = Math.max(report.peakLead,travelled-confirmed);
          lookahead -= step;
          const landed = step === remaining;
          if (step > 0) {
            const t = r.progress/r.length;
            const sample = landed ? r.end : {...r.end,x:r.from.x+(r.end.x-r.from.x)*t,
              y:r.from.y+(r.end.y-r.from.y)*t,elevation:r.from.elevation+(r.end.elevation-r.from.elevation)*t};
            if (r.masked && !movementSegmentVisible(context,doc,shown,sample)) denied();
            if (!landed && sample.graded) {
              const nav = r.nav;
              sample.elevation=nav.roofs
                ? surfaceSupport(nav,nativeSurfacePosition(nav,{...sample,width:doc.width,height:doc.height})).elevation
                : terrainHeight(nav.terrain,(sample.x-nav.x)/nav.size+doc.width/2,(sample.y-nav.y)/nav.size+doc.height/2);
            }
            shown = sample;
            report.firstStepMs ??= elapsed();
            moving = true;
            r.request.display.show(shown,r.from,r.end,{moving:true,speedScale:r.stride && !r.airStride && !stair ? r.speed*pace/WALK_SPEED : speedScale,cellsPerSecond:rate*speedScale,visibleStep:r.masked,
              remainingDistance:r.request.direction ? null : (r.tail+lengthInCells(r.grid,shown,r.end))*r.grid.distance,
              routeBudget:r.budget,smoothTransition:transition || r.atomic});
            transition = false;
          }
          const batchDistance = free ? (!report.submissions && !r.airStride ? .2 : batch)
            : r.airStride ? 1.5 : r.end.stairId ? .8 : r.masked ? 1 : BATCH_DISTANCE;
          const due = travelled-sent >= batchDistance-(free ? 1e-7 : 0) && (!free || !r.airStride || landed);
          if (landed || (!r.atomic && !active && due)) remember(shown,r.goal,r.request);
          if (!active && (due || landed && (r.atomic || r.brake && !r.airStride))) flush();
          if (!landed) continue;
          r.accelerated = r.brake ? 0 : r.accelerated+r.length;
          r.end = null;
          if (++r.index >= r.points.length) {
            if (dt > 1e-10 && !trip.stopStride && steering?.request === trip.request && r.stride
              && extendStride(context,strideDirection(trip.request))) continue;
            endRoute();
          }
        }
        if (deferredTurn && trip.advancing) steer(context,deferredTurn);
      } catch (error) {
        failure = error;
        endRoute();
        wake(trip);
      }
    }
    trip.advance = (time,frameSeconds) => {
      const before = travelled;
      const interval = sampleAt == null ? 0 : time-sampleAt;
      sampleAt = time;
      advance(time,frameSeconds);
      const held = !!(trip.request.readStride && !trip.stopping && !trip.stopStride
        && !trip.request.released && !failure && (trip.advancing || steering && !steering.waiting));
      trip.request.display.setHeld?.(held);
      if (!held || travelled !== before || interval < 0) stall = 0;
      else {
        stall += interval;
        report.stallMs += interval;
        report.longestStallMs = Math.max(report.longestStallMs,stall);
      }
      if (!held || travelled === before || !trip.advancing) debt = 0;
    };
    try {
      while (!trip.stopping) {
        const request = trip.request, context = check(trip);
        const priorTurn = turnPose;
        turnPose = null;
        checkPosition();
        checkTurn(context);
        const access = {scene:context.canvas.scene,vision:context.canvas.scene.tokenVision,gm:context.game.user.isGM,preview:context.gmVisionPreview};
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
        // In fog we cannot probe a connector between an off-pixel display
        // sample and core's rounded origin. Start at the actual pivot instead.
        if (!queued && (masked || shown.graded || shown.stairId)) shown=landing(shown);
        const origin = queued ? route.points.at(-1) : shown, planStart = now();
        if (!trip.advancing && !queued && !request.continuation && !request.continuingClick) { status('正在计算移动路线…'); displayIdle(); }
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
        const walking = request.keyboard === true && typeof request.readStride === 'function'
          && !access.preview
          && !request.movementMode && (doc.movementAction ?? 'walk') === 'walk'
          && request.point?.length === 2 && Array.isArray(request.direction) && request.direction.length === 2;
        const flying = request.keyboard && flightMode(request.movementMode) && request.direction && typeof request.readStride === 'function';
        if ((walking || flying) && !queued && !trip.advancing) steering = {request,access};
        const ready = prepared?.next === request ? prepared : null;
        prepared = null;
        let goal, path, nativeOnly, constrained = false, deadline, immediate = false, more = false;
        const plan = async () => {
          if (flying && request.continuation) request.point ??= stridePoint(context,doc,origin,request.direction);
          let target = request.point;
          const airClick = !request.keyboard && request.movementMode === 'fly' && [2,3].includes(target?.length);
          if (masked && !access.preview && !request.keyboard && !queued && !trip.queuedGoals.length &&
              (airClick || target?.length===2 && (!request.movementMode || request.movementMode==='ground'))) {
            // Keep a distant click interruptible even when the rest of the
            // street is undisclosed. Only ask for the next short straight leg.
            const {sceneX,sceneY}=context.canvas.dimensions, size=access.scene.grid.size;
            const x=(origin.x-sceneX)/size+doc.width/2, y=(origin.y-sceneY)/size+doc.height/2;
            const dx=target[0]-x, dy=target[1]-y;
            const dz=airClick ? (target[2] ?? origin.elevation)-origin.elevation : 0;
            const length=Math.hypot(dx,dy,dz/access.scene.grid.distance), step=airClick ? 1 : 2;
            if (length > step) {
              target=[x+step*dx/length,y+step*dy/length];
              if (airClick) target.push(origin.elevation+dz/length);
              more=true;
            }
          }
          if(ready?.pending){
            await ready.pending;
            valid();
            if(ready.goal){
              try{
                ready.check(true);
                goal=ready.goal;
                report.flight.aheadUsed++;
              }catch{ /* Replan from the real pivot after a changed receipt or turn. */ }
            }
            ahead=null;
          }else if(ready)goal=await ready.goal;
          if(!goal){
            const options={movementMode:request.movementMode,origin,runSearch,flightStats:report.flight,
              flightPhase:request.continuation?'continuation':'plan'};
            if(flying && !masked){
              const live=()=>{
                if(trip.finished || trip.stopping || trip.request!==request)denied();
                const direction=strideDirection(request);
                if(!sameDirection(direction,request.direction)){
                  trip.request=direction ? nextStride(request,direction,context) : {...request,released:true};
                  denied();
                }
                checkPosition();
                return resolve(request);
              };
              options.slice=flightValidationSlice(context,doc,{...request,flightStats:report.flight},live,true);
              if(ready?.pending){
                options.slice?.check();
                target=stridePoint(context,doc,origin,request.direction);
              }
            }
            goal=await destinationFor(context,doc,target,options,request);
          }
          valid();
          const visible = movementSegmentVisible(context,doc,origin,goal);
          nativeOnly = goal.nativeFlight ? !(flying || airClick || request.landing) || !visible
            : (masked && (!visible || (access.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled && !goal.stairRoute && !goal.visibleSurface)))
              || (!goal.aerialRoute && !['walk','crawl','climb'].includes(doc.movementAction ?? 'walk'));
          if ((goal.aerialRoute || goal.nativeFlight || goal.truncated) && same(origin,goal)) {
            constrained = true;
            return [origin];
          }
          if (masked && access.preview) nativeOnly = true;
          let points = goal.surfacePath;
          if (!points) points = nativeOnly || masked ? [goal] : await flatRoute(context,doc,origin,goal,runSearch,false,walking);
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
          if (goal.surfacePath && !goal.aerialRoute && !goal.nativeFlight) {
            const canStand = surfaceStandingCheck(context,doc);
            const landings = [found[0]];
            let authoredIndex = 0;
            for (const p of found.slice(1)) {
              if (p.elevation !== landings.at(-1).elevation && canStand && !canStand(p)) {
                if (p.intermediate) continue;
                constrained = true;
                break;
              }
              // Foundry strips module metadata when constraining a path.
              // Native grid samples may be inserted between the ordered
              // waypoints. A long grade should not rescan its entire prefix.
              const authored = authoredIndex < points.length && same(p,points[authoredIndex]) ? points[authoredIndex++] : null;
              landings.push(authored?{...authored,...p}:p);
            }
            return landings;
          }
          return found;
        };
        const priorWrite=active, priorConfirmations=report.confirmations;
        try {
          const timeout = new Promise((_,reject)=>{deadline=timers.setTimeout(()=>{
            reject(new Error(ROUTE_TIMEOUT)); trip.job?.cancel();
          },8000);});
          path = await interruptible(trip,Promise.race([plan(),timeout]));
        } catch (error) {
          if (trip.request === request && !trip.stopping) {
            // Foundry may apply the document before moveToken acknowledges
            // this exact write. Coordinates alone never prove acceptance.
            if(error instanceof FlightOriginChanged && flying && !masked && priorWrite?.aerial){
              await priorWrite.done;
              if(failure)throw failure;
              if(trip.request!==request || trip.stopping)continue;
              valid();
              if(report.confirmations===priorConfirmations+1 && same(anchor,priorWrite.end)){
                if(!sameStride(request)){
                  const direction=strideDirection(request);
                  trip.request=direction ? nextStride(request,direction,context) : {...request,released:true};
                }
                continue;
              }
            }
            // A blocked next stride must not lose earlier legal turns. The
            // commit still revalidates their permissions, walls and costs.
            if ((flying || walking) && request.continuation && !trip.cancelled) await drain();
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
        if (request.continuation && !sameStride(request)) {
          if ((flying || walking) && (active || pending.length)) {
            await finishWrites(request,access,true);
            if (request !== trip.request) continue;
          }
          break;
        }
        closeLeg();
        const budget = evaluatePathBudget(context,doc,shown,path.slice(1),{movementMode:request.movementMode,
          limitMode:context.combatMovementLimit,forceOverLimit:request.forceOverLimit,pendingCost:trip.pendingCost(),
          ...surfaceBudgetChecks(context,doc,goal)});
        const points = budget?.path ?? path.slice(1);
        if (!request.direction && request.display.route) request.display.route(budget ?? (masked ? null : {
          units:access.scene.grid.units, segments:points.map((to,i)=>({from:i ? points[i-1] : shown,to,
            distance:lengthInCells(access.scene.grid,i ? points[i-1] : shown,to)*access.scene.grid.distance}))
        }));
        const skim = flying && constrained && request.direction[2] < 0 && same(origin,goal);
        trip.message = budget?.warning || (goal.sightLimit ? '已到当前视野边缘，飞行已停下'
          : skim ? '已贴近地面，按 F 降落' : constrained ? '通路受阻，已停在最近合法落点' : undefined);
        if (constrained || budget?.clamped) trip.queuedGoals.length = 0;
        lookahead = Infinity;
        // A shortened walk remains steerable right up to the wall or budget limit.
        const stairStride=!!(goal.stairHeading && request.direction && request.readStride && !constrained && points.length && !budget?.clamped);
        if(goal.stairExit)trip.stopStride=true;
        const airStride = !!(flying && (goal.aerialRoute || goal.nativeFlight) && !constrained && !budget?.clamped && points.length===1);
        const stride = airStride || stairStride || walking && !goal.aerialRoute && goal.linkId == null
          && points.length === 1 && points[0].linkId == null
          && (points[0].graded || goal.elevation === shown.elevation && points[0].elevation === shown.elevation)
          && (!constrained || onSubmittedPath(shown,[goal],points[0]))
          && validStride(request,request.direction)
          && request.direction.every((v,i) => Math.abs(goal[i ? 'y' : 'x'] - shown[i ? 'y' : 'x']
            - v*access.scene.grid.size) <= (request.cameraRelative ? .50001 : 1e-5));
        steering = stride && !nativeOnly ? {request,access} : null;
        if (request.keyboard && (constrained || budget?.clamped || !points.length)) trip.stopStride = true;
        // Stop predictive playback before a threatened edge. A reaction is
        // not a slow movement acknowledgement and must not race its timeout.
        const gated = points.length && react?.(context,doc,shown,budget?.clamped
          ? [...points.slice(0,-1),{...points.at(-1),...budget.nativeEnd}] : points,request);
        if (gated) {
          steering = null;
          endRoute();
          route = null;
          await drain();
          if (trip.request !== request || trip.stopping) continue;
          valid();
          if (request.continuation && !sameStride(request)) break;
          // Only resume a still-held direction after the GM and the native
          // animation both finish. A refused reaction throws before resume.
          if (!stride) trip.stopStride = true;
          trip.queuedGoals.length = 0;
          displayIdle();
          request.display.setNativePlayback?.(true);
          try { await gated(); }
          finally {
            shown = recorded = anchor = position(doc);
            request.display.setNativePlayback?.(false);
          }
        } else if (nativeOnly) {
          endRoute();
          route = null;
          await drain();
          if (trip.request !== request || trip.stopping) continue;
          if (request.continuation && !sameStride(request)) break;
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
          // Keep the visual fraction across the asynchronous handoff too.
          // The submitted corner and all rule checks use the native pixel.
          if (priorTurn && stride && !constrained && !budget?.clamped && !goal.stairRoute
            && same(priorTurn.pivot,shown) && (priorTurn.pose.elevation === shown.elevation || goal.graded)) {
            shown = priorTurn.pose;
          }
          const nav = points.some(p=>p.graded||p.stairId) ? readSurfaceNavigation(access.scene,context.canvas.dimensions,context.geometryCache) : null;
          const grid = access.scene.grid;
          const tail = request.direction ? 0 : points.reduce((n,p,i)=>n+lengthInCells(grid,points[i-1] ?? shown,p),0);
          route = {goal,request,context,masked,access,revision,points,budget,stride,airStride,immediate,index:0,nav,more,tail,grid,
            walkSpeed:budget?.action === 'walk' ? doc.actor?.system?.attributes?.movement?.walk : undefined,
            speed:route?.stride && moving ? route.speed : strideSpeed(request)*.6,
            accelerated:transition ? .28 : 0};
          lastTime = clockTime == null ? null : clockTime + (moving || airStride ? 0 : Math.max(0,now()-clockSample));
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
        if (more && !constrained && !budget?.clamped && !gated && !same(shown,origin) && !trip.queuedGoals.length) {
          trip.request = {...request,continuingClick:true};
          continue;
        }
        if (trip.queuedGoals.length) {
          queuedRequest = trip.request = trip.queuedGoals.shift();
          transition = true;
          continue;
        }
        const canResume = stride && !nativeOnly && !trip.stopStride;
        const direction = canResume && strideDirection(request);
        if (direction) {
          if(!prepared && route?.airStride){
            prepared=takeFlight(direction);
            if(prepared)prepared.owner=prepared.next;
          }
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
    tick, submitChecked, hasActiveTrips: () => trips.size > 0, isMoving: doc => trips.has(doc),
    diagnostics: () => latest && {...latest,slowest:latest.slowest && {...latest.slowest},
      flight:{...latest.flight,phases:Object.fromEntries(Object.entries(latest.flight.phases).map(([key,value])=>[key,{...value}]))}},
    usesDisplay: display => [...trips.values()].some(trip=>trip.request.display === display),
    move(request) {
      const {context,doc,caps} = resolve(request);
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
        trip.stopStride = false;
        trip.request = request;
        trip.redirect?.();
        wake(trip);
        return trip.done;
      }
      latest = {tripId:++serial,stage:'正在计算移动路线…',submissions:0,confirmations:0,maxConfirmWaitMs:0,
        pathWaitFrames:0,receiptWaitFrames:0,routeResets:0,stallMs:0,longestStallMs:0,peakLead:0,
        flight:{edges:0,rays:0,ms:0,maxMs:0,phases:{},aheadStarted:0,aheadUsed:0}};
      bindFlightFrame(latest.flight, movementFrame);
      trip = {request,doc,queuedGoals:[],stopping:false,started:now(),report:latest};
      trips.set(doc,trip);
      trip.done = travel(trip,context).then(()=>({ok:true,message:trip.message ?? '移动已完成',
        ...(trip.stopStride && !trip.report.submissions ? {stopped:true} : {}),
        ...(trip.repeatSpeed ? {repeatSpeed:trip.repeatSpeed} : {}),
        ...(request.keyboard && (trip.stopStride || trip.authoritativeStop || trip.stopping) ? {stopStride:true} : {})})).finally(()=>{
        trips.delete(doc); trip.request.display.finish();
      });
      return trip.done;
    },
    pendingCost: doc => trips.get(doc)?.pendingCost?.() ?? 0,
    async stop(doc, landingControl) {
      const trip = trips.get(doc);
      if (!trip || (landingControl && trip.request.landingControl !== landingControl)) return {stopped:false};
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
