import { dragRouteVisual, previewHeadVisible } from './movement-preview.js';
import { attackTurn } from './basic-attack.js';
import { crossings, position, publicMap, threatsFor } from './combat-reach.js';

const point = (p,frame,token) => [(p.x-frame.sceneX)/frame.size+token.width/2,
  (p.elevation-frame.baseElevation)/frame.distance,(p.y-frame.sceneY)/frame.size+token.depth/2];

// Horizontal section of each known reach volume. Corners have the same
// round contact margin as the distance calculation, even for large tokens.
export function drawThreats(view, source, target, route) {
  const frame = view.snapshot?.coordinateFrame, ctx = view.getContext?.();
  if (!frame || !ctx?.attacks || !view.movementHud?.setThreats) return;
  const full=publicMap(ctx), vision=view.snapshot.vision;
  if (!full && (vision?.mode!=='masked' || !vision.ready || vision.withdrawing || !view.visionMaterials?.maskingActive)) return;
  const turn = attackTurn(ctx);
  if (!turn || turn.source.id !== source.id) return;
  const start=route?.start ?? position(turn.source), points=route?.points ?? [];
  let threats=route?.threats ?? threatsFor(ctx,turn);
  if (!full) threats=threats.filter(t=>view.snapshot.tokens.some(visible=>visible.id===t.token.id
    && previewHeadVisible(view.snapshot,[visible.position[0],visible.position[2]])));
  const risks=full && route?.risks ? route.risks : crossings(threats,start,points);
  const lines=[];
  for (const {threat,i,t} of risks.slice(0,24)) {
    const a=point(points[i-1]??start,frame,source), b=point(points[i],frame,source);
    const [x,y,z]=a.map((n,j)=>n+(b[j]-n)*t);
    for (const sign of [-1,1])
      lines.push({from:[x-.19,y+.1,z-.19*sign],to:[x+.19,y+.1,z+.19*sign],tier:'risk'});
  }
  for (const threat of threats) {
    if (lines.length>1024) break;
    const {box,token} = threat;
    const event=risks.find(r=>r.threat===threat);
    if (!event && target?.id!==token.id) continue;
    const a=points[event?.i-1]??start;
    const z=event ? a.elevation+(points[event.i].elevation-a.elevation)*event.t : points.at(-1)?.elevation ?? a.elevation;
    const dz=Math.max(0,box.lo[2]-z,z-box.hi[2]);
    if (dz>box.radius+.0001) continue;
    const r=Math.sqrt(Math.max(0,box.radius**2-dz*dz));
    const outline=[];
    for (let i=0;i<4;i++) for (let j=0;j<=6;j++) {
      const angle=(i+j/6)*Math.PI/2;
      const x=(i===0||i===3 ? box.hi : box.lo)[0]+r*Math.cos(angle);
      const y=(i<2 ? box.hi : box.lo)[1]+r*Math.sin(angle);
      outline.push(point({x:x/box.scale,y:y/box.scale,elevation:z},frame,source));
    }
    outline.forEach((to,i)=>lines.push({from:outline.at(i-1),to,tier:event?'risk':'threat'}));
  }
  view.movementHud.setThreats(lines,!full);
  return risks.length;
}

export function drawApproach(view, token, route) {
  const frame=view.snapshot?.coordinateFrame;
  if (!frame || !route?.points.length) return;
  const {budget,start,points}=route;
  const fromWorld=point(start,frame,token), toWorld=point(points.at(-1),frame,token);
  const visual=route.full ? dragRouteVisual({routeInfo:budget},frame,token) : {};
  view.setPreviewMovementCost?.(budget.acceptedCost);
  view.movementHud?.setDragPreview({fromWorld,toWorld,units:budget.units,distance:budget.totalDistance,
    ...visual,clamped:false,valid:!budget.clamped,tier:budget.clamped?'double':'normal'});
}
