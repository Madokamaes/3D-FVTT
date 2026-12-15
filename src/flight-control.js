import { nativeSurfacePosition, readSurfaceNavigation, surfaceSupport } from './surface-navigation.js';
import { movementSegmentVisible } from './movement-budget.js';
import { onTerrain, terrainHeight } from './terrain-grid.js';
import { cityBasin } from './city-water.js';

export const flightMode = mode => mode === 'fly' || mode === 'free';
export const preferredFlight = modes => modes?.includes('fly') ? 'fly' : modes?.includes('free') ? 'free' : null;
const EPS = 1e-6;
const skimHeight = .18;

// A trench, pond or a gap in a deck may have no standable cell. Follow the
// surveyed ground under it without turning it into an authorized landing.
function skimFloor(scene,nav,p,base) {
  if (p.x<-EPS || p.y<-EPS || p.x+p.width>nav.columns+EPS || p.y+p.height>nav.rows+EPS)
    throw Error('飞行方向超出地图边界');
  const x=p.x+p.width/2, z=p.y+p.height/2;
  let floor=nav.terrain ? terrainHeight(nav.terrain,x,z) : -Infinity;
  for (let j=Math.floor(p.y+EPS);j<Math.ceil(p.y+p.height-EPS);j++) {
    for (let i=Math.floor(p.x+EPS);i<Math.ceil(p.x+p.width-EPS);i++) {
      if (nav.version===2) {
        for (const level of nav.levels) {
          const h=level.heights[j]?.[i];
          if (Number.isFinite(h) && h<=p.elevation+EPS) floor=Math.max(floor,h);
        }
        continue;
      }
      const h=nav.heights[j]?.[i];
      if (Number.isFinite(h) && (!nav.terrain || !onTerrain(nav,i,j))) floor=Math.max(floor,h);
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
      if (nav.version===2) {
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

// Never turn an upper storey, stairs, a jump in document position or a cast
// message into flight. Remote poses use only the visible native action.
export function projectFlight(context, doc, position, owner, modes, movement=doc.movement) {
  const action = movement?.passed?.waypoints?.at(-1)?.action;
  const flying = action === 'fly' || (!action && doc.movementAction === 'fly');
  if (!flying && (action || !owner || !preferredFlight(modes))) return false;
  if (!owner && context.canvas.scene.tokenVision !== false) {
    return flying && movement?.updateOptions?.animation?.fvtt3dAirborne === true;
  }
  // Foundry does not persist the last movement across a reload. A controller
  // can resume a low pass above a lake even though it has no landing cell.
  try { return position.elevation > flightFloor(context, doc, position, !flying)+EPS; }
  catch { return flying && movement?.updateOptions?.animation?.fvtt3dAirborne !== false; }
}

// A key command has a one-cell planning horizon, including straight up/down.
// X approaches the ground in a low skim. Only F commits a landing.
export function stridePoint(context, doc, source, direction) {
  const { sceneX, sceneY } = context.canvas.dimensions;
  const { size, distance } = context.canvas.scene.grid;
  const [dx, dy, rise] = direction;
  const point = [(source.x-sceneX)/size + doc.width/2 + dx, (source.y-sceneY)/size + doc.height/2 + dy];
  if (direction.length===3) {
    let target = source.elevation + rise*distance;
    if (rise <= 0) {
      const to={x:source.x+dx*size,y:source.y+dy*size,elevation:source.elevation};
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
