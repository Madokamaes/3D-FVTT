import { TRAVEL_MULTIPLIER, STAIR_SPEED, FLIGHT_SPEED, LIFT_SPEED } from './board-scale.js';
import { stairEdge } from './switchback.js';
import { Vector3 } from "three";
import { projectSnapshot } from "./state.js";

// Only the local replay of an already-confirmed, fully disclosed path speeds up.
// Native Token movement, masked live coordinates, and rig playback keep their clocks.
export const VISUAL_TRANSLATION_SPEED = 2 * TRAVEL_MULTIPLIER;

// Foundry 13 moveToken(document, movement, operation): passed contains only the
// confirmed/constrained path. Never animate the requested or pending waypoints.
export function projectMovement(document, movement, operation, ctx, snapshot) {
  if (!snapshot?.key || !snapshot.environment?.geometryAllowed || !ctx.canvas?.ready
    || document.parent?.id !== ctx.canvas.scene.id || operation?.animate === false
    || !["api", "dragging", "keyboard"].includes(movement?.method)) return null;
  const token = snapshot.tokens.find(t => t.id === document.id), f = snapshot.coordinateFrame;
  const passed = movement.passed?.waypoints;
  if (!token || !f || !Array.isArray(passed) || !passed.length || passed.length > 128) return null;
  const mode = passed.every(p => p.action === "fly") ? "fly" : passed.every(p => p.action === "walk") ? "walk" : null;
  if (!mode) return null; // Teleport/displace never become an interpolated flight.
  const nav=snapshot.environment.surfaceNavigation;
  const climbing=mode==='walk' && nav?.stairs?.length && movement.origin &&
    [movement.origin,...passed].some(p=>p&&!p.intermediate&&Math.abs(p.elevation-token.elevation)>.01);
  const waypoints = [movement.origin, ...(climbing || mode==="fly" ? passed.filter(p=>!p.intermediate):passed)];
  if (waypoints.length<2) return null;
  if (waypoints.some(p => !p || ![p.x,p.y,p.elevation,p.width,p.height].every(Number.isFinite)
    || p.width !== token.width || p.height !== token.depth || (mode === "walk" && !climbing && Math.abs(p.elevation - token.elevation) > .01))) return null;
  if(climbing){
    const local=p=>({...p,x:(p.x-f.sceneX)/f.size,y:(p.y-f.sceneY)/f.size,surfaceTarget:true});
    try{
      for(let i=1;i<waypoints.length;i++){
        const a=local(waypoints[i-1]),b=local(waypoints[i]);
        if(!stairEdge(nav,a,b,'walk')&&Math.abs(a.elevation-b.elevation)>.01)return null;
      }
    }catch{return null;}
  }
  const points = waypoints.map(p => [(p.x-f.sceneX)/f.size+p.width/2,
    (p.elevation-f.baseElevation)/f.distance,(p.y-f.sceneY)/f.size+p.height/2]);
  if (Math.hypot(...points.at(-1).map((v,i)=>v-token.position[i])) > .01) return null;
  return { key: token.key, sceneKey: snapshot.key, points, ...(mode === "fly" ? { locomotion: "fly" } : climbing ? {locomotion:"stairs"} : {}) };
}

export class VisualMovement {
  constructor() { this.points = []; this.elapsed = 0; this.duration = 0; this.distance = 0; }
  start(points, mode = "walk") {
    this.mode = mode === "fly" ? "fly" : "walk";
    if (!Array.isArray(points) || points.length < 2 || points.length > 256
      || points.some(p => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))) return false;
    const list = points.map(p=>new Vector3(...p));
    const distance = list.slice(1).reduce((n,p,i)=>n+p.distanceTo(list[i]),0);
    if (distance < .01 || distance > 48) return false;
    this.points = list; this.distance = distance; this.elapsed = 0;
    const airSpeed = list.every(p=>p.x===list[0].x && p.z===list[0].z) ? LIFT_SPEED : FLIGHT_SPEED;
    this.duration = mode==="fly" ? VISUAL_TRANSLATION_SPEED*Math.max(.09,distance/airSpeed)
      : Math.max(.35, mode==="stairs" ? distance*VISUAL_TRANSLATION_SPEED/STAIR_SPEED : distance / .85);
    return true;
  }
  accepts(point) { return this.active && this.points.at(-1).distanceTo(new Vector3(...point)) < .015; }
  update(dt) {
    if (!this.active) return null;
    const previous = this.elapsed;
    this.elapsed = Math.min(this.duration,this.elapsed+Math.max(0,dt));
    const gaitTime=this.elapsed/this.duration;
    const t=Math.min(1,gaitTime*VISUAL_TRANSLATION_SPEED + Number.EPSILON);
    // Short acceleration/deceleration ramps; keep the middle of long walks at a steady pace.
    const ramp=Math.min(.15,.18/this.duration);
    const integral=t<ramp?t*t/(2*ramp):t>1-ramp?1-ramp-(1-t)**2/(2*ramp):t-ramp/2;
    const u=Math.max(0,Math.min(1,integral/(1-ramp)));
    let distance=u*this.distance;
    for(let i=1;i<this.points.length;i++){
      const a=this.points[i-1],b=this.points[i],length=a.distanceTo(b);
      if(distance<=length||i===this.points.length-1){
        const position=a.clone().lerp(b,length?Math.min(1,distance/length):1);
        // Keep the original real-time pace for the rig and its clip-driven
        // footsteps, even during acceleration. Arrival still stops the gait.
        // This is deliberately not the world-space translation speed.
        const moving=this.elapsed>previous && t<1;
        const speed=!moving?0:(gaitTime<ramp?gaitTime/ramp:gaitTime>1-ramp?(1-gaitTime)/ramp:1)*this.distance/this.duration/(1-ramp);
        const speedScale=Math.min(1,Math.max(.45,speed*this.duration*(1-ramp)/this.distance));
        return {position,moving,speedScale,yaw:Math.hypot(b.x-a.x,b.z-a.z) > 1e-6 ? Math.atan2(b.x-a.x,b.z-a.z) : null,speed,done:t>=1,locomotion:this.mode};
      }distance-=length;
    }
  }
  clear() { this.points=[]; }
  get active() { return this.points.length>1; }
}

export function installMovementBridge({hooks,getContext,getView,onError=()=>{}}) {
  const id=hooks.on("moveToken",(doc,movement,operation)=>{
    try {
      // The controller already coalesces native continuous updates into the next frame.
      const view=getView();if(!view)return;
      if (operation?.fvtt3dContinuous && (doc.movement?.user?.isSelf
        || movement?.passed?.waypoints?.at(-1)?.action!=="fly")) return;
      const ctx=getContext(),snapshot=projectSnapshot(ctx);
      const projected=projectMovement(doc,movement,operation,ctx,snapshot);
      // Refresh visibility before reading/rendering any path.
      view.update(snapshot);
      if(projected)view.playMovement(projected);
      // In fog the view may already be blending the visible height on the
      // same footprint. Cancelling here would snap it to the end in one frame.
      else if (!snapshot.environment?.geometryMasked || !snapshot.tokens.some(t => t.id === doc.id && (t.nativeWalk || t.nativeLift)))
        view.cancelMovement(`${snapshot.key}/${doc.id}`);
    }catch(error){onError(error);}
  });
  return ()=>hooks.off("moveToken",id);
}

