import { nativeSurfacePosition, readSurfaceNavigation, surfaceSupport } from './surface-navigation.js';
import { movementSegmentVisible } from './movement-budget.js';
import { onTerrain, terrainHeight } from './terrain-grid.js';
import { cityBasin } from './city-water.js';
import { overDistrict } from './raised-district.js';

export const flightMode = mode => mode === 'fly' || mode === 'free';
export const preferredFlight = modes => modes?.includes('fly') ? 'fly' : modes?.includes('free') ? 'free' : null;
const EPS = 1e-6;
const skimHeight = .18;

export function validStride(request, direction) {
  if (!Array.isArray(direction) || (direction.length !== 2 && !(direction.length === 3 && flightMode(request.movementMode)))
    || !Number.isFinite(direction[0]) || !Number.isFinite(direction[1])
    || !direction.every(v => Number.isFinite(v) && Math.abs(v) <= 1) || !direction.some(Boolean)
    || (direction.length === 3 && !Number.isInteger(direction[2]))) return false;
  return direction.every(Number.isInteger) || (request.cameraRelative === true
    && Math.abs(Math.hypot(direction[0],direction[1])-1) < EPS);
}

// A trench, pond or a gap in a deck may have no standable cell. Follow the
// surveyed ground under it without turning it into an authorized landing.
function skimFloor(scene,nav,p,base) {
  if (p.x<-EPS || p.y<-EPS || p.x+p.width>nav.columns+EPS || p.y+p.height>nav.rows+EPS)
    throw Error('飞行方向超出地图边界');
  const x=p.x+p.width/2, z=p.y+p.height/2;
  const levels=nav.version===2?nav.levels:overDistrict(nav,p)?nav.annex.levels:null;
  let floor=nav.terrain ? terrainHeight(nav.terrain,x,z) : -Infinity;
  for (let j=Math.floor(p.y+EPS);j<Math.ceil(p.y+p.height-EPS);j++) {
    for (let i=Math.floor(p.x+EPS);i<Math.ceil(p.x+p.width-EPS);i++) {
      if (levels) {
        for (const level of levels) {
          const h=level.heights[j]?.[i];
          if (Number.isFinite(h) && h<=p.elevation+EPS) floor=Math.max(floor,h);
        }
        if(nav.version===2)continue;
      }
      const upper=nav.heights[j]?.[i],lower=nav.underRoofs?.get(j*nav.columns+i);
      const h=Number.isFinite(lower)&&p.elevation<upper-EPS?lower:upper;
      if (Number.isFinite(h) && (!nav.terrain || !onTerrain(nav,i,j,h))) floor=Math.max(floor,h);
    }
  }
  const b=cityBasin, flags=scene.flags?.['fvtt-browser-3d'];
  if (flags?.scenePackage?.id==='constantinople-city' &&
    Math.abs(x-b.origin[0]-b.x)<(b.width+p.width)/2 && Math.abs(z-b.origin[2]-b.z)<(b.depth+p.height)/2)
    floor=Math.max(floor,(flags.groundElevation ?? 0)+b.height*nav.distance);
  return Number.isFinite(floor) ? floor : base;
}

// Find a landing under the whole footprint, never a nearby cell or a visual mesh.
// A masked client may request only the support at its own visible position.
export function flightFloor(context, doc, position, skim=false) {
  const { scene, dimensions } = context.canvas;
  if (!movementSegmentVisible(context, doc, position, position)) throw Error('当前脚下不可见，无法确认落点');
  const nav = readSurfaceNavigation(scene, dimensions, context.geometryCache);
  const ground = scene.flags?.levels?.backgroundElevation ?? scene.flags?.['fvtt-browser-3d']?.groundElevation ?? 0;
  if (!Number.isFinite(ground)) throw Error('无法确认场景地面高度');
  if (nav) {
    const point = nativeSurfacePosition(nav, {...position, width:doc.width, height:doc.height});
    if (skim) {
      if (nav.version===2 || overDistrict(nav,point)) {
        // Preserve a graded stair surface where possible. On an opening,
        // use the lower deck for clearance only; landing is still strict.
        try { return surfaceSupport(nav,point,{below:true}).elevation; }
        catch { /* A flight may cross a gap without a full standable footprint. */ }
      }
      return skimFloor(scene,nav,point,ground);
    }
    return surfaceSupport(nav, point, {below:true}).elevation;
  }
  return ground;
}

export function flightTogglePoint(context, doc, source, landing) {
  const { grid } = context.canvas.scene;
  const { sceneX, sceneY } = context.canvas.dimensions;
  const floor = flightFloor(context, doc, source);
  if (source.elevation < floor-EPS) throw Error('当前人物低于标注地面，请先确认棋子位置');
  if (landing !== (source.elevation > floor+EPS)) throw Error('人物高度已改变，请重新确认起降');
  return [(source.x-sceneX)/grid.size + doc.width/2, (source.y-sceneY)/grid.size + doc.height/2,
    landing ? floor : source.elevation + grid.distance];
}

// A non-flyer can request a checked vertical descent outside combat only.
// A GM, a flying creature or a levitating creature uses its own movement modes.
export function recoveryAllowed(context,doc,modes) {
  return !context.game?.combat?.started && modes?.length===0 &&
    context.canvas.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled===true &&
    doc.flags?.['fvtt-browser-3d']?.surfaceMode!=='free' &&
    ['walk','fly'].includes(doc.movementAction ?? 'walk');
}
export function projectFlight(context, doc, position, owner, modes, movement=doc.movement) {
  const action = movement?.passed?.waypoints?.at(-1)?.action;
  const flying = action === 'fly' || (!action && doc.movementAction === 'fly');
  // A teleport, interrupted landing or walk can leave a controller above
  // support. A confirmed floor (including stairs) wins over stale animation.
  const recover=owner && recoveryAllowed(context,doc,modes);
  if (!flying && !recover && (!owner || !preferredFlight(modes))) return false;
  if (!owner && context.canvas.scene.tokenVision !== false) {
    return flying && movement?.updateOptions?.animation?.fvtt3dAirborne === true;
  }
  // Foundry does not persist the last movement across a reload. A controller
  // can resume a low pass above a lake even though it has no landing cell.
  try {
    const p = owner && doc._source && Number.isFinite(doc._source.elevation) ? doc._source : position;
    try { return p.elevation > flightFloor(context,doc,p)+EPS; }
    catch { return !recover && p.elevation > flightFloor(context,doc,p,true)+EPS; }
  }
  catch { return flying && movement?.updateOptions?.animation?.fvtt3dAirborne !== false; }
}

// A key command has a one-cell planning horizon, including straight up/down.
// C approaches the ground in a low skim. Only F commits a landing.
export function stridePoint(context, doc, source, direction) {
  const { sceneX, sceneY } = context.canvas.dimensions;
  const { size, distance } = context.canvas.scene.grid;
  const [dx, dy, rise] = direction;
  const point = [(source.x-sceneX)/size + doc.width/2 + dx, (source.y-sceneY)/size + doc.height/2 + dy];
  if (direction.length===3) {
    let target = source.elevation + rise*distance;
    if (rise <= 0) {
      const to={x:Math.round(source.x+dx*size),y:Math.round(source.y+dy*size),elevation:source.elevation};
      if (!movementSegmentVisible(context,doc,source,to)) throw Error('飞行方向超出当前视野，已停下');
      const floor = flightFloor(context,doc,to,true);
      const clearance = floor + distance*skimHeight;
      // Small contours should not send a low pass underground. A taller
      // obstacle needs an explicit climb; this never raises a route over a wall.
      if (floor>source.elevation+distance*.46) throw Error('前方地势较高，请先上升');
      target = Math.max(target,dx || dy ? clearance : Math.min(source.elevation,clearance));
    }
    point.push(target);
  }
  return point;
}
