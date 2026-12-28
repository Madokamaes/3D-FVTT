import { pointDistance } from './continuous-range.js';
import { ambush } from './combat-opening.js';
import { hasteEffect } from './haste-state.js';
import { turnChoice,moveLocked } from './combat-turn-choice.js';
import { findNearestReachablePoint } from './path-smoothing.js';
import { movementWalls,wallCosts,wallHistory } from './spell-barriers.js';

export const MOVEMENT_COLORS = Object.freeze({normal:0x33bc4e, double:0xf1d836, triple:0xe72124});
const EPS = 1e-6;
const publicGeometry = ({canvas,game,gmVisionPreview}) => canvas.scene.tokenVision === false
  || (game.user?.isGM === true && gmVisionPreview !== true);

// Restrict movement queries to the same currently visible footprint used by
// the mover. A blind click is submitted to Foundry without probing the edge.
export function movementSegmentVisible(context,doc,from,to) {
  if (publicGeometry(context)) return true;
  const {canvas} = context, size = canvas.scene.grid.size;
  const steps = Math.max(1,Math.ceil(2*Math.hypot(to.x-from.x,to.y-from.y)/size));
  if (!Number.isFinite(steps) || steps > 256) return false;
  const last = from.x===to.x && from.y===to.y ? 0 : steps;
  for (let i=0;i<=last;i++) {
    for (const [u,v] of [[.5,.5],[.01,.01],[.99,.01],[.01,.99],[.99,.99]]) {
      const x = from.x+(to.x-from.x)*i/steps+u*doc.width*size;
      const y = from.y+(to.y-from.y)*i/steps+v*doc.height*size;
      if (canvas.visibility?.testVisibility?.({x,y},{tolerance:0,object:null}) !== true) return false;
    }
  }
  return true;
}

export function measureRulerSegment(context, doc, fromPoint, toPoint) {
  const grid = context.canvas.scene.grid;
  const distance = pointDistance({x:fromPoint.x,y:fromPoint.y,elevation:fromPoint.elevation ?? 0},
    {x:toPoint.x,y:toPoint.y,elevation:toPoint.elevation ?? fromPoint.elevation ?? 0},grid);
  return {distance, units:grid.units ?? ''};
}

// Foundry's TokenDocument.inCombat refers to this particular token in the
// active encounter. Another copy of the same Actor may still be exploring.
export function usesTurnMovement({game,canvas}, doc) {
  const combat = game.combat;
  if (!combat?.started) return false;
  const scene = combat.scene?.id ?? combat.scene ?? combat.sceneId;
  return (scene == null || scene === canvas.scene.id) && doc.inCombat === true;
}

function rulesFor(context, doc) {
  if (!usesTurnMovement(context,doc)) return null;
  const {user,system} = context.game;
  if (!user || (system?.id && system.id !== 'dnd5e')) return null;
  if (user.isGM !== true && doc.actor?.testUserPermission?.(user,'OWNER') !== true) return null;
  return doc.actor?.system?.attributes?.movement ?? null;
}

function segmentCost(distance, point, movement, action) {
  const mode = point.action ?? action;
  if (mode === 'teleport' || mode === 'displace' || mode === 'fvtt3d-force' || mode === 'fvtt3d-vault') return 0;
  const ignored = movement.ignoredDifficultTerrain;
  const terrain = point.terrain;
  // D&D5e has already filtered each Region by immunity when producing
  // TerrainData5e. The combined result no longer carries the magical flag.
  const ignoresType = key => ignored?.has?.(key) || ignored?.includes?.(key);
  const ignores = ignored === true || ignoresType('all') || ignoresType(mode) ||
    ((!terrain?.difficultTerrain || typeof terrain.magical === 'boolean') &&
      ignoresType(terrain?.magical ? 'magical' : 'nonmagical'));
  // Core Region multipliers (e.g. Plant Growth) are independent of the
  // dnd5e difficult-terrain flag. Ignoring difficult terrain removes only +1.
  const difficult = terrain?.difficultTerrain || terrain?.difficult ||
    (terrain?.difficultTerrain==null && terrain?.difficulty===2) || point.difficultTerrain;
  const posture = mode === 'crawl' || mode === 'climb' || (mode === 'swim' && !movement.swim) ? 2 : 1;
  const difficulty = Math.max(difficult ? 2 : 1,terrain?.difficulty ?? 1);
  const cost = distance * posture * (ignores && difficult ? Math.max(1,difficulty-1) : difficulty);
  // SquareGrid's ordinary stored cost is quantized. Only explicit Region
  // surcharges/overrides carry information independent of that grid distance.
  if (Number.isFinite(terrain?.extraCost)) return cost + Math.max(0,terrain.extraCost);
  if (terrain?.cost != null && Number.isFinite(point.cost)) return Math.max(cost,point.cost);
  return cost;
}

function nativeCost(token, path) {
  try {
    const measurement = token?.measureMovementPath?.(path.map(p => ({...p})), {preview:true});
    const cost = measurement?.cost ?? measurement?.waypoints?.at(-1)?.cost;
    return typeof cost === 'number' && cost >= 0 ? cost : null;
  } catch { return null; }
}

// Use the same terrain boundaries and cost function in every branch of an
// attack-position search. Movement history is common to all branches.
export function movementEdgeCost(context, doc) {
  const movement = rulesFor(context, doc);
  const walls=movementWalls(context);
  if (!movement) throw Error('无法确认本回合移动力');
  const { canvas } = context, grid = canvas.scene.grid;
  const token = doc.object ?? canvas.tokens.get(doc.id), full = publicGeometry(context);
  const action = doc.movementAction ?? 'walk';
  const point = p => ({ width:doc.width, height:doc.height, shape:doc.shape, ...p, action:p.action ?? action });
  return (from,to) => {
    const edge = [point(from), point(to)];
    const path = full && token.createTerrainMovementPath ? token.createTerrainMovementPath(edge,{preview:true}) : edge;
    if (path.length < 2) return Infinity;
    let cost = 0;
    for (let i=1;i<path.length;i++) {
      const a = path[i-1], b = path[i], distance = pointDistance(a,b,grid);
      cost += (grid.type === 0 && full ? nativeCost(token,[{...a,cost:0},b]) : null)
        ?? segmentCost(distance,b,movement,action);
      if (walls.length) for (const [l,r,n] of wallCosts(walls,doc,a,b,b.action??action)) cost+=distance*(r-l)*n;
    }
    return cost;
  };
}

// Foundry can store intermediate grid centers (including snapped elevation)
// inside one real edge. Project those samples onto that edge before applying
// their recorded terrain; their lateral offset is not distance travelled.
function* continuousEdges(grid,startPoint,points) {
  let from = startPoint;
  const scale = grid.distance/grid.size;
  for (let i=0;i<points.length;) {
    let last = i;
    while (last+1<points.length && points[last].intermediate) last++;
    const end = points[last], samples = [from];
    if (i < last) {
      const dx=(end.x-from.x)*scale, dy=(end.y-from.y)*scale, dz=(end.elevation ?? 0)-(from.elevation ?? 0);
      const norm = dx*dx+dy*dy+dz*dz;
      let t = 0;
      for (;i<last;i++) {
        const p = points[i];
        const dot = ((p.x-from.x)*scale*dx + (p.y-from.y)*scale*dy + ((p.elevation ?? 0)-(from.elevation ?? 0))*dz);
        t = Math.max(t,Math.min(1,dot/(norm || 1)));
        samples.push({...p,x:from.x+t*(end.x-from.x),y:from.y+t*(end.y-from.y),elevation:(from.elevation ?? 0)+t*dz});
      }
    }
    samples.push(end);
    yield {from,end,samples};
    from = end;
    i = last+1;
  }
}

const movementAction = (doc,mode) => mode === 'ground' ? doc.movementAction ?? 'walk' : mode;

function readBudget(context, doc, movement, movementMode, action, pendingCost) {
  const {canvas} = context, grid = canvas.scene.grid;
  action ??= movementAction(doc,movementMode);
  const speedKey = action === 'crawl' ? 'walk' : action;
  const raw = movement[speedKey] || (['climb','swim'].includes(speedKey) ? movement.walk : 0);
  const feet = ['ft','feet','foot','尺','英尺'], meters = ['m','meter','meters','米'];
  const conversion = feet.includes(movement.units) && meters.includes(grid.units) ? .3
    : meters.includes(movement.units) && feet.includes(grid.units) ? 1/.3 : 1;
  const combat=context.game.combat, active=combat?.combatant;
  const record=active?.tokenId===doc.id && combat?.flags?.['fvtt-browser-3d']?.attacks?.[active?.id];
  const own=record && record.token===doc.id && record.round===combat.round ? record : null;
  const haste=hasteEffect(combat,doc.actor,doc.id)?.key, lethargic=haste==='haste-lethargy';
  const stride=raw>0 && speedKey==='walk' && ambush(combat,doc)?(meters.includes(grid.units)?3:10):0;
  // Native movement is already doubled. Only the first-round Ranger
  // increase is calculated outside the actor's prepared speeds.
  // Modes with no configured speed can otherwise be treated as unlimited
  // in free movement. A transformed creature has an explicit zero instead.
  let restricted=moveLocked(turnChoice(combat,doc,own));
  for (const e of doc.actor?.effects?.values?.()??[]) {
    const f=e.flags?.['fvtt-browser-3d'];
    if (!f || e.disabled || e.isSuppressed) continue;
    if (f.casterBuff==='feign-death' || f.technique?.key==='gaseous-form' &&
        f.technique.combat===combat.id && (speedKey!=='fly' || !(raw>0))) {restricted=true;break;}
  }
  const base = !lethargic && !restricted && Number.isFinite(raw) ? Math.max(0,raw)*conversion+stride*(haste==='haste'?2:1) : 0;
  const speed = base * (1+Math.min(own?.hasted==='dash'?4:3,Math.max(0,own?.mobility ?? 0)));
  const path = doc.movementHistory ?? [], clock=own?.timeStop;
  const history=clock?.historyFrom>1 && clock.historyFrom<=path.length ? path.slice(clock.historyFrom-1) : path;
  const token = doc.object ?? canvas.tokens?.get?.(doc.id);
  let historyCost = null;
  if (grid.type === 0 && history.length > 1) {
    if (publicGeometry(context)) {
      historyCost = nativeCost(token,history);
    } else if (history.slice(1).every(p=>Number.isFinite(p.cost) && p.cost>=0)) {
      historyCost = history.slice(1).reduce((total,p)=>total+p.cost,0);
    }
  }
  if (historyCost == null) {
    historyCost = 0;
    for (const {samples} of continuousEdges(grid,history[0],history.slice(1))) {
      for (let i=1;i<samples.length;i++) {
        const {distance} = measureRulerSegment(context,doc,samples[i-1],samples[i]);
        historyCost += segmentCost(distance,samples[i],movement,action);
      }
    }
  }
  historyCost+=Math.max(0,wallHistory(combat,doc)-(clock?.wall??0))+(clock?.prior??0);
  pendingCost = Number.isFinite(pendingCost) ? Math.max(0,pendingCost) : 0;
  const usedCost = historyCost + pendingCost + (own?.standing ?? 0) + (own?.vaultCost ?? 0) + (own?.transitCost ?? 0);
  return {speed, baseSpeed:base, historyCost, pendingCost, usedCost, remaining:Math.max(0,speed-usedCost),lethargic,restricted,
    action, units:grid.units ?? '', inCombat:true, colorTiers:MOVEMENT_COLORS};
}

export function readTokenMovementBudget(context, doc, {movementMode='ground',action,pendingCost=0} = {}) {
  const movement = rulesFor(context,doc);
  return movement && readBudget(context,doc,movement,movementMode,action,pendingCost);
}

const interpolate = (from,to,t) => t >= 1 ? to : {...to,
  x:from.x+(to.x-from.x)*t, y:from.y+(to.y-from.y)*t,
  elevation:(from.elevation ?? 0)+((to.elevation ?? from.elevation ?? 0)-(from.elevation ?? 0))*t};

export function evaluatePathBudget(context, doc, startPoint, pathPoints, {
  movementMode='ground', pendingCost=0, limitMode='clamp', forceOverLimit=false, canStand=null, gradePoint=null, flightPoint=null, recorded=false, costOnly=false
} = {}) {
  const movement = rulesFor(context,doc);
  if (!movement) return null;
  // Buffered corners need only their own cost. The caller accounts for
  // committed history once, when budgeting the new leg.
  const budget = costOnly ? {action:movementAction(doc,movementMode),usedCost:0}
    : readBudget(context,doc,movement,movementMode,undefined,pendingCost);
  const {speed,usedCost,remaining} = budget;
  const full = publicGeometry(context), grid = context.canvas.scene.grid;
  const token = doc.object ?? context.canvas.tokens?.get?.(doc.id);
  const segments = [], path = [];
  const walls=movementWalls(context);
  let totalCost = usedCost, totalDistance = 0, clamped = false;
  const limited = budget.lethargic || budget.restricted || speed > 0 || budget.action === 'walk' && movement.walk === 0;
  const enforce = budget.inCombat && limited && limitMode === 'clamp' && forceOverLimit !== true;
  for (const {from,end,samples} of continuousEdges(grid,startPoint,pathPoints)) {
    // Ask for terrain boundaries on the real edge, never for intermediate
    // square-grid measurement centers. Keep the original navigable waypoints.
    const edge = samples.map(p=>({width:doc.width,height:doc.height,shape:doc.shape,...p,action:p.action ?? budget.action}));
    const terrain = full && !recorded && token?.createTerrainMovementPath
      ? token.createTerrainMovementPath(edge,{preview:true}) : edge;
    let cut = null;
    for (let i=1;i<terrain.length;i++) {
      const a = terrain[i-1], b = terrain[i];
      const {distance} = measureRulerSegment(context,doc,a,b);
      totalDistance += distance;
      const recordedCost = recorded && grid.type === 0 && Number.isFinite(b.cost) ? b.cost : null;
      const baseCost = recordedCost ?? (grid.type === 0 && full ? nativeCost(token,[{...a,cost:0},b]) : null)
        ?? segmentCost(distance,b,movement,budget.action);
      const extra=walls.length ? wallCosts(walls,doc,a,b,b.action??budget.action) : null;
      if (!extra?.length) charge(a,b,baseCost);
      else for (const [l,r,n] of extra)
        charge(l?interpolate(a,b,l):a,r===1?b:interpolate(a,b,r),(baseCost+distance*n)*(r-l));
    }
    function charge(a,b,cost) {
      const before = totalCost;
      totalCost += cost;
      if (costOnly) return;
      if (enforce && !clamped && totalCost > speed + EPS) {
        clamped = true;
        if (remaining > EPS && end.linkId == null && (end.stairId || end.graded && gradePoint || movementMode !== 'ground'
          || (end.elevation === from.elevation && (from.levelId == null || from.levelId === end.levelId)))) {
          cut = interpolate(a,b,Math.max(0,(speed-before)/cost));
        }
      }
      // Split the display geometry at exact speed boundaries even when the
      // native route consists of one long segment.
      let prior = a, cumulative = before;
      const boundaries = (speed>0 ? [speed,2*speed] : []).filter(n=>n>before && n<totalCost);
      for (const next of [...boundaries,totalCost]) {
        const to = next === totalCost ? b : interpolate(a,b,(next-before)/cost);
        const tier = next <= speed+EPS ? 'normal' : next <= 2*speed+EPS ? 'double' : 'triple';
        segments.push({from:prior,to,distance:measureRulerSegment(context,doc,prior,to).distance,
          cost:next-cumulative,totalCost:next,tier,color:MOVEMENT_COLORS[tier]});
        prior = to; cumulative = next;
      }
    }
    if (costOnly) continue;
    if (!clamped) path.push(end);
    else if (cut) {
      const snap = end.stairId ? flightPoint : end.graded ? gradePoint : null;
      if (snap) {
        // A sloped street has a legal landing between grid centres. Use
        // the true height at the native pixel, never a floating midpoint.
        const allowance = measureRulerSegment(context,doc,from,cut).distance;
        const fits = p => {
          if (p === from) return true;
          const landing = snap(from,{...p,stairId:end.stairId});
          return landing && measureRulerSegment(context,doc,from,landing).distance <= allowance+EPS;
        };
        const p = findNearestReachablePoint(from,cut,fits,{steps:12});
        cut = p && p !== from ? snap(from,{...p,stairId:end.stairId}) ?? from : from;
      } else if(end.stairId){
        // Truncate toward the affordable pixel, including on descents.
        const axis=Math.abs(end.y-from.y)>=Math.abs(end.x-from.x)?'y':'x';
        const span=end[axis]-from[axis];
        const n=span>0?Math.floor(cut[axis]+EPS):Math.ceil(cut[axis]-EPS);
        cut=interpolate(from,end,span?Math.max(0,(n-from[axis])/span):0);
      }
      if(measureRulerSegment(context,doc,from,cut).distance>EPS)
        path.push({...end,x:cut.x,y:cut.y,elevation:cut.elevation,...(cut.levelId!=null?{levelId:cut.levelId}:{})});
    }
  }
  if (costOnly) return {cost:totalCost};
  if (clamped && remaining <= EPS) path.length = 0;
  if (clamped && full && canStand) {
    while (path.length && !canStand(path.at(-1))) {
      const rejected = path.pop(), prior = path.at(-1) ?? startPoint;
      if (rejected.linkId != null || rejected.elevation !== prior.elevation) continue;
      const stop = findNearestReachablePoint(prior,rejected,canStand);
      if (stop && stop !== prior) { path.push(stop); break; }
    }
  }
  // Persist integer pixels without rounding an affordable prefix over its
  // allowance. The view keeps the exact floating-point cut in path.
  let nativeEnd = path.at(-1);
  if (clamped && nativeEnd) {
    const prior = path.at(-2) ?? startPoint;
    if (nativeEnd.linkId == null && (prior.elevation === nativeEnd.elevation || nativeEnd.action === "fly")) {
      const allowance = measureRulerSegment(context,doc,prior,nativeEnd).distance;
      const roundedFits = p => measureRulerSegment(context,doc,prior,{...p,x:Math.round(p.x),y:Math.round(p.y)}).distance <= allowance + EPS;
      nativeEnd = findNearestReachablePoint(prior,nativeEnd,roundedFits) ?? prior;
    }
  }
  nativeEnd = nativeEnd && {x:Math.round(nativeEnd.x),y:Math.round(nativeEnd.y),elevation:nativeEnd.elevation};
  const overLimit = limited && totalCost > speed + EPS;
  // A link may leave some allowance unused when its far landing is unaffordable.
  const acceptedDistance = path.reduce((sum,to,i)=>sum+measureRulerSegment(context,doc,i ? path[i-1] : startPoint,to).distance,0);
  let distanceLeft = acceptedDistance, acceptedCost = 0;
  for (const segment of segments) {
    if (distanceLeft <= EPS) break;
    const distance = Math.min(distanceLeft,segment.distance);
    acceptedCost += segment.distance ? segment.cost*distance/segment.distance : segment.cost;
    distanceLeft -= distance;
  }
  const remainingAfter = Math.max(0,remaining-acceptedCost);
  const format = n => Number(n.toFixed(2));
  const warning = !overLimit ? '' : clamped
    ? `${remainingAfter>EPS ? '剩余移动力不足以到达合法落点' : '已达本回合移动上限'} ${format(usedCost+acceptedCost)} / ${format(speed)} ${budget.units}，已自动截停（按住 Shift 点击可单次强制继续）`
    : `预计移动 ${format(totalCost)} / ${format(speed)} ${budget.units}，超出移动速度`;
  return {...budget, segments, path, totalDistance, totalCost, cost:totalCost-usedCost, overLimit, clamped,
    acceptedCost,remainingAfter,nativeEnd,zeroRemaining:clamped && remaining <= EPS, warning};
}
