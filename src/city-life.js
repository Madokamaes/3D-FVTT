import { Vector3 } from "three";
import { buildGate } from "./city-gate.js";
import { bindDrains } from "./city-drains.js";
import { bindTide } from "./city-tide.js";
import { bindGarden } from "./city-garden.js";
import { bindAtlas } from "./city-atlas.js";
import { bindClock } from "./city-clock.js";
import { bindPost } from "./city-post.js";
import { bindCistern } from "./city-mill.js";
import { gateDoves } from "./city-doves.js";

// Receive only this frame's public, rendered participants. Never read world
// documents or publish interaction state. The wet ground only matches the
// current frame against the preceding frame's visible projection.
export function bindCityLife(frame,groups,sky,time) {
  const doves=gateDoves(frame);
  const gate=buildGate(frame,sky.lamps);
  const cistern=groups.water && bindCistern(frame,sky);
  const post=bindPost(frame);
  const garden=bindGarden(frame);
  const tide=bindTide(frame);
  const drains=bindDrains(frame,sky,time);
  const clock=groups.bell && bindClock(frame,groups.bell,sky,time);
  const atlas=groups.archive && bindAtlas(frame,groups.archive,sky);
  let last;
  const points=[];
  return (seconds,eye,visible,active)=>{
    let n=0;
    if(active)for(const token of visible){
      if(token.hidden || token.visible===false)continue;
      const p=token.position;
      if(!p)continue;
      const x=p.x??p[0],y=p.y??p[1],z=p.z??p[2];
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))continue;
      (points[n++]??=new Vector3()).set(x,y,z).actor=token.key;
    }
    points.length=n;
    const dt=Math.min(.1,Math.max(0,seconds-(last??seconds)));
    last=seconds;
    gate(seconds);
    doves(seconds,eye,points,active);
    cistern?.(seconds,dt,eye,points);
    post?.(seconds,dt,eye,points);
    garden?.(seconds,dt,eye,points);
    tide?.(seconds,dt,eye,points);
    drains?.(seconds,dt,eye,points);
    clock?.(seconds,dt,eye,points);
    atlas?.(seconds,dt,eye,points);
  };
}
