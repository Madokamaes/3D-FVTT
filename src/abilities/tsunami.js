import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { position,samePosition } from '../combat-reach.js';
import { moveBody,translation } from '../combat-motion.js';
import { targetingContext } from '../spell-targets.js';
import { spellBody } from '../spell-volume.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { concentrationOf } from '../spell-effects.js';
import { checkWall,intersectsBody,planeOf,spellSuppressed } from '../spell-barriers.js';

const resizing=new WeakMap();
export const resizingWave=(doc,d)=>{
  const key='flags.'+ID+'.volume.shape.depth',depth=resizing.get(doc);
  return depth!=null && (d?.[key]??d?.flags?.[ID]?.volume?.shape?.depth)===depth &&
    Object.keys(d).every(k=>k==='flags' || k===key);
};
const check=ok=>{if (!ok) throw Error('未确认海啸推进、受影响者或高度变化，请 GM 核对地形和水墙');};

function active({turn,id,focus}) {
  const r=turn.combat.flags[ID]?.areas?.[id],doc=turn.scene.templates.get(r?.template);
  check(r?.long?.id==='tsunami' && turn.actor.effects.get(r.focus)===focus && !focus?.disabled &&
    !focus?.isSuppressed && concentrationOf(focus)?.cast===id && doc && !doc.hidden && doc.flags[ID].volume.cast===id);
  return {r,doc};
}

// The water moves one complete wall thickness. Preflight occupants as a
// group, then sweep the new front once in the same turn transaction.
export async function advanceWave(ctx,env,cast,guard,newTurn) {
  const {turn,id,plan,spell}=cast,{scene,combat}=turn,{grid:g,origin:p}=plan;
  guard();
  const {r,doc}=active(cast),step=combat.round-r.round;
  check(step>=1 && step<=5 && step===r.long.step+1 && r.long.step===r.long.drop && r.plane===planeOf(doc));
  const b=spellBody(turn.source,g),across=p.direction===90;
  const diff=across?p.x-b.x:p.y-b.y;
  check(Math.abs(diff)>1 && Math.abs(across?p.y-b.y:p.x-b.x)<=1);
  const amount=50*g.size/(g.distance*feet(g.units)),distance=Math.round(amount)*Math.sign(diff);
  check(Math.abs(Math.abs(distance)-amount)<1e-5);
  const dx=across?distance:0,dy=across?0:distance;
  const dims=ctx.canvas.dimensions,nav=readSurfaceNavigation(scene,dims,ctx.geometryCache);
  const frame={sceneX:dims.sceneX,sceneY:dims.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  const floor=point=>spellFloor(nav,frame,point);
  const next=targetingContext(ctx,turn.source,spell,{...p,x:p.x+dx,y:p.y+dy});
  checkWall(next,floor,dims);
  checkWall(targetingContext(ctx,turn.source,spell,{...p,x:p.x+dx/2,y:p.y+dy/2}),floor,dims);
  const riders=ctx.canvas.tokens.placeables.filter(t=>{
    if (t.isPreview || t.document.parent!==scene || !t.document.actor || t.document.actor.statuses?.has('dead')) return false;
    const body=spellBody(t,g);
    return intersectsBody(plan.volume,g,body) && !spellSuppressed(plan.fields,body);
  });
  const moves=translation(ctx,riders,dx,dy);
  guard();
  for (const {token,from,end} of moves) {
    guard();active(cast);
    check(samePosition(position(token),from) && await moveBody(env,token,[end],guard));
  }
  guard();active(cast);
  await env.areas.move(id,doc,{x:doc.x+dx,y:doc.y+dy,elevation:p.elevation});
  newTurn();
  check(active(cast).r.plane===planeOf(doc));
  await combat.setFlag(ID,'areas.'+id+'.long.step',step);
  newTurn();
  check(active(cast).r.long.step===step);
}

export async function lowerWave(cast,guard) {
  guard();
  const {r,doc}=active(cast),{step,drop}=r.long;
  if (step===drop) return;
  check(step===drop+1 && r.plane===planeOf(doc));
  const {scene,combat}=cast.turn,depth=(300-step*50)/feet(scene.grid.units);
  resizing.set(doc,depth);
  try {await doc.update({['flags.'+ID+'.volume.shape.depth']:depth});}
  finally {resizing.delete(doc);}
  guard();
  check(active(cast).doc.flags[ID].volume.shape.depth===depth);
  await combat.setFlag(ID,'areas.'+cast.id,{...r,long:{...r.long,drop:step},plane:planeOf(doc)});
  guard();
  const current=active(cast).r;
  check(current.long.drop===step && current.plane===planeOf(doc));
}
