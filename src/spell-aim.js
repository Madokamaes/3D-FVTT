import { feet } from './basic-attack-rules.js';
import { canSeeToken } from './combat-reach.js';
import { bodyCenter, spellBody } from './spell-volume.js';
import { onTerrain, terrainHeight } from './terrain-grid.js';

export function spellFloor(nav,f,point) {
  if (!nav) return f.baseElevation;
  const x=(point.x-f.sceneX)/f.size, z=(point.y-f.sceneY)/f.size;
  const i=Math.floor(x),j=Math.floor(z);
  if (i<0 || j<0 || i>=nav.columns || j>=nav.rows) return null;
  if (nav.terrain && onTerrain(nav,i,j)) return terrainHeight(nav.terrain,x,z);
  const levels=nav.version===2 ? nav.levels : [nav];
  const heights=levels.map(l=>l.heights?.[j]?.[i]).filter(Number.isFinite);
  const below=heights.filter(n=>n<=point.elevation+.001);
  return below.length ? Math.max(...below) : heights.length ? Math.min(...heights) : null;
}

// Pointer input changes a world point only on intentional mouse movement.
// Camera damping, button release and final confirmation never re-raycast it.
export function spellAim(view,turn,spell) {
  const {shape} = spell, grid=turn.scene.grid;
  const center=bodyCenter(spellBody(turn.source,grid));
  const state={...center,direction:0,pitch:0};
  let pointer, fixed, layer=0, top=false, hasPoint=shape.self && !shape.directed;
  // Keyboard elevation/pitch outlives the five-pixel pointer dead zone.
  let held=false;
  const tokenAt = p=>{
    const key=view.pickToken(p,{bodyOnly:true});
    const projected=key && view.snapshot.tokens.find(t=>t.key===key);
    const token=projected && view.getContext().canvas.tokens.get(projected.id);
    // The projection can be one frame older than a native visibility change.
    return canSeeToken(token) && token.document.disposition!==-2 ? token : null;
  };
  function follow(p,cycle=false) {
    if (!p || ![p.clientX,p.clientY].every(Number.isFinite)) return false;
    if (!cycle && fixed && Math.hypot(p.clientX-fixed.clientX,p.clientY-fixed.clientY)<5) return false;
    if (!cycle) layer=0;
    fixed=null;
    pointer={clientX:p.clientX,clientY:p.clientY};
    if (shape.kind==='token') {
      const token=tokenAt(p);
      state.target=token?.id;
      hasPoint=!!token;
      return true;
    }
    if (shape.self && !shape.directed) return false;
    if (cycle) {held=false;state.pitch=0;}
    // Area placement never picks bodies. A locked point moves on one
    // horizontal plane, even across a ledge or a flying creature.
    const directionOnly=!!shape.self;
    const planeOnly=held || directionOnly;
    const candidates=view.teleportPoint(p,view.getContext(),{
      elevation:directionOnly ? center.elevation : held ? state.elevation+(top?shape.height:0) : view.snapshot.coordinateFrame.baseElevation,
      planeOnly,directionOnly,layers:true
    }) ?? [];
    layer=(layer+Number(cycle))%Math.max(1,candidates.length);
    const pick=candidates[layer];
    hasPoint=!!pick;
    if (pick) {
      if (shape.self) {
        const dx=pick.x-center.x, dy=pick.y-center.y;
        if (Math.hypot(dx,dy)>1e-6) state.direction=Math.atan2(dy,dx)*180/Math.PI;
      } else {
        state.x=pick.x;state.y=pick.y;
        if (!held) state.elevation=pick.elevation-(top?shape.height:0);
        if (shape.ground) state.elevation=view.spellFloor(state);
      }
    }
    return true;
  }
  function key(event) {
    const code=event.code;
    if (!['KeyW','KeyA','KeyS','KeyD','Space','KeyX','KeyZ','KeyF'].includes(code)) return false;
    if (shape.kind==='token') return true;
    if (code==='KeyZ') {
      if (!event.repeat && pointer) {
        follow(pointer,true); fixed=pointer;
      }
      return true;
    }
    const vertical=code==='Space' || code==='KeyX';
    // A ray through open sky can miss the board on the current plane. Allow
    // raising/lowering it until it crosses the board, never reuse a stale hit.
    const reacquire=!hasPoint && pointer && vertical && !shape.self && !shape.directed && !shape.ground;
    if (!hasPoint && !reacquire) return true;
    const step=(event.shiftKey ? .1 : 1)/feet(grid.units), angle=event.shiftKey ? 1 : 5;
    if (code==='KeyF') {
      if (!event.repeat && shape.wall && !shape.panels) {
        const max=Math.round(shape.size*feet(grid.units));
        state.span=spell.when.barrier==='force' ? ({100:50,50:20,20:10,10:100})[state.span??max] :
          (state.span??max)>5?(state.span??max)-5:max;
      }
      if (!event.repeat && shape.kind==='cylinder' && !shape.directed && !shape.self && !shape.ground && !shape.vortex) {
        const delta=top?shape.height:-shape.height;
        state.elevation+=delta;
        top=!top;
      }
    } else if (vertical) {
      const sign=code==='Space'?1:-1;
      if (reacquire && !held) state.elevation=view.snapshot.coordinateFrame.baseElevation-(top?shape.height:0);
      if (spell.when.barrier==='gust') return true;
      if (shape.directed) state.pitch=Math.max(-90,Math.min(90,state.pitch+sign*angle));
      else if (!shape.self && !shape.ground) state.elevation+=sign*step;
      if (shape.directed || !shape.self && !shape.ground) held=true;
      if (reacquire) {fixed=null;follow(pointer);}
    } else if (!shape.self) {
      // Matrix column zero is camera-right, even in a vertical top view.
      const m=view.camera.matrixWorld.elements, n=Math.hypot(m[0],m[2]);
      if (n<1e-7) return true;
      const side=Number(code==='KeyD')-Number(code==='KeyA'), forward=Number(code==='KeyW')-Number(code==='KeyS');
      const px=step*grid.size/grid.distance/n;
      state.x+=(m[0]*side+m[2]*forward)*px;
      state.y+=(m[2]*side-m[0]*forward)*px;
      if (shape.ground) state.elevation=view.spellFloor(state);
    }
    fixed=pointer;
    return true;
  }
  function rotate(delta) {
    if (!hasPoint || !(shape.directed || shape.wall || shape.kind==='cube') || !delta) return false;
    state.direction=(state.direction+Math.sign(delta)*5+360)%360;
    fixed=pointer;
    return true;
  }
  return {follow,key,rotate,get current(){return hasPoint ? {...state} : null;},get layer(){return layer;},
    get verticalLock(){return held;},get verticalValue(){return shape.directed?state.pitch:state.elevation;},
    lock(p){if (p) pointer=p; fixed=pointer;},get top(){return top;},get locked(){return !!fixed;}};
}
