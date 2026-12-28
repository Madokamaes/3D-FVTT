import { solidInterval } from '../spell-volume.js';
import { creatureType } from '../combat-creature.js';

export const circleTypes={celestial:'天界生物',elemental:'元素生物',fey:'精类',fiend:'邪魔',undead:'不死生物'};
export const selectedTypes=types=>Array.isArray(types) && types.length>0 && types.length<=5 &&
  new Set(types).size===types.length && types.every(type=>Object.hasOwn(circleTypes,type));
const eps=1e-7;
const at=({grid:g},p)=>[p.x/g.size,p.z/g.distance,p.y/g.size];
const inside=({v},p)=>Math.hypot(p[0]-v.origin[0],p[2]-v.origin[2])<=v.radius+eps &&
  p[1]>=v.origin[1]-eps && p[1]<=v.origin[1]+v.length+eps;
const nullified=(wall,p)=>wall.fields?.some(w=>!!solidInterval(w.v,p,[0,0,0],0,0));
export const applies=(wall,actor)=>wall.kind==='magic-circle' && wall.ref.long.types.includes(creatureType(actor));

// Geometry is measured at the same body center for normal and reversed
// circles. A teleport tests endpoints only. A walk can cross both rims.
export function circleCrosses(wall,start,end,transit) {
  const a=at(wall,start),b=at(wall,end),reverse=wall.ref.long.variant==='prison';
  const entered=inside(wall,a),finished=inside(wall,b);
  if (transit) return (reverse?entered && !finished:!entered && finished);
  if (reverse?finished:entered) return false;
  const delta=b.map((n,i)=>n-a[i]),hit=solidInterval(wall.v,a,delta,0,1);
  if (!hit || hit[1]-hit[0]<=eps && (reverse?!entered:!finished)) return false;
  return !nullified(wall,a.map((n,i)=>n+delta[i]*hit[reverse?1:0]));
}

export function circleProtects(wall,source,dest) {
  const p=at(wall,dest);
  if (nullified(wall,p)) return false;
  if (wall.ref.long.variant==='ward') return inside(wall,p);
  const origin=at(wall,source);
  return inside(wall,origin) && !nullified(wall,origin) && !inside(wall,p);
}
