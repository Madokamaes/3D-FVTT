import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { combatRoll } from '../combat-impact.js';
import { prone } from '../combat-tactics.js';
import { position,samePosition,canSeeToken } from '../combat-reach.js';
import { FORCE,planPush,moveBody,translation } from '../combat-motion.js';
import { movingZoneEntry } from '../spell-zones.js';
import { targetingContext,contactFor } from '../spell-targets.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { conditionOf,conditionData,effectsOf,applyConditions,removeConditions } from '../spell-effects.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { spellBody,volumeContact,spellVolume } from '../spell-volume.js';
import { areaPoint } from '../template-volume.js';
import { planeOf } from '../spell-barriers.js';
import { chooseBodies } from './zone-cycles.js';

const stale=()=>{throw Error('受困人物、区域或可用落点已改变，请 GM 核对');};
const held=(actor,id)=>effectsOf(actor).filter(e=>!e.disabled && !e.isSuppressed &&
  conditionOf(e)?.cast===id && e.statuses?.has('restrained'));
const large=actor=>actor.system.traits?.size==='lg';
const huge=actor=>['huge','grg'].includes(actor.system.traits?.size);
const occupants=(ctx,id)=>ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.parent===ctx.canvas.scene &&
  t.document.actor && held(t.document.actor,id).length);

export async function captureSaves(ctx,cast,targets,guard) {
  if (cast.spell.when.reverse) {
    if (cast.spell.gameRules && !cast.spell.cardDecision) {
      for (const e of targets) if (e.actor.flags?.[ID]?.combat?.anchor===false) e.noAnchor=true;
      return;
    }
    const selected=await chooseBodies(ctx,'反转重力 · 抓住固定物','请勾选可以抓住固定物的生物。其余生物直接向上坠落。',targets,64,guard);
    for (const e of targets) if (!selected.includes(e)) e.noAnchor=true;
  }
  if (cast.spell.when.water) for (const e of targets) if (huge(e.actor)) e.outsize=true;
}

export async function rise(ctx,env,cast,token,guard) {
  const {plan,spell,id}=cast,actor=token?.document?.actor;
  if (!actor || !effectsOf(actor).some(e=>{
    const m=conditionOf(e);
    return m?.cast===id && (m.airborne || m.suspended) && !e.disabled && !e.isSuppressed;
  })) return;
  const body=spellBody(token,plan.grid),p=position(token);
  if (!volumeContact(plan.volume,body,plan.grid,plan.blocked)?.hit) return;
  const roof=plan.origin.elevation+spell.shape.height-(body.top-body.elevation);
  const elevation=spell.when.reverse?roof:Math.min(roof,p.elevation+5/feet(plan.grid.units));
  if (!(elevation>p.elevation)) return;
  guard();
  if (!await moveBody(env,token,[{...p,elevation,action:FORCE}],guard)) stale();
}

async function eject(ctx,env,id,token,check) {
  const {scene}=ctx.canvas,g=scene.grid,ref=ctx.game.combat.flags[ID].areas[id];
  const doc=scene.templates.get(ref.template),tag=doc?.flags[ID]?.volume;
  if (!doc || tag?.cast!==id || ref.plane!==planeOf(doc) || !ref.water) stale();
  const p=areaPoint(doc,g),v=spellVolume(tag.shape,p,g),b=spellBody(token,g);
  if (!volumeContact(v,b,g)?.hit) return;
  // First try the nearest radial exit. If it is blocked compare nearby
  // radial solutions and stop at the first verified, unoccupied exit.
  const x=(b.x-p.x)/g.size,y=(b.y-p.y)/g.size;
  const angle=Math.atan2(y,x),limit=v.radius+Math.max(0,Math.max(b.width,b.depth)/g.distance-1)/2+.04;
  for (const n of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8]) {
    const a=angle+n*Math.PI/8,axis={x:limit*Math.cos(a)-x,y:limit*Math.sin(a)-y};
    const end=planPush(ctx,token,token,Math.hypot(axis.x,axis.y)*g.distance*feet(g.units),false,axis);
    if (!end) continue;
    const dest={...b,x:end.x+token.document.width*g.size/2,y:end.y+token.document.height*g.size/2};
    if (volumeContact(v,dest,g)?.hit) continue;
    if (!await moveBody(env,token,[end],check)) stale();
    env.gravity.queue(token);
    return;
  }
  stale();
}

export async function escapeWater(ctx,env,token,group,guard) {
  const tag=conditionOf(group[0]);
  if (tag?.engulfed) await eject(ctx,env,tag.cast,token,guard);
}

async function capacity(ctx,env,cast,rows,guard) {
  const {id}=cast,recent=rows.filter(r=>!r.save?.success && !r.needsReview && held(r.entry.actor,id).length);
  const before=occupants(ctx,id).filter(t=>!recent.some(r=>r.entry.token===t));
  for (const row of recent) {
    const {token,actor}=row.entry;
    while (before.length && (large(actor) || before.some(t=>large(t.document.actor)) || before.length>=4)) {
      guard();
      const roll=before.length>1?await combatRoll(ctx,'1d'+before.length):null;
      if (roll) (row.rolls??=[]).push(roll);
      const [out]=before.splice((roll?.total??1)-1,1);
      if (!out) stale();
      const who=out.document.actor,old=held(who,id);
      if (!old.length) stale();
      await removeConditions(who,old,guard);
      await eject(ctx,env,id,out,guard);
      await prone(who,guard);
      (row.effects??=[]).push('超出容纳量 · 原受困者跌出倒地');
    }
    before.push(token);
  }
}

export async function afterCapture(ctx,env,cast,rows,guard) {
  const {spell,plan,id}=cast,g=plan.grid;
  for (const row of rows) {
    const {token,actor,body}=row.entry;
    if (row.needsReview || !(actor.system.attributes.hp?.value>0)) continue;
    const check=()=>guard(row.entry);
    if (spell.when.reverse) {
      if (!row.save.success) await rise(ctx,env,cast,token,check);
      continue;
    }
    if (row.save?.success) {
      if (spell.when.water) await eject(ctx,env,id,token,check);
      continue;
    }
    if (spell.when.funnel && !huge(actor)) {
      const part={...spell,save:{...spell.save,ability:'str',onSave:'none'},statuses:[{status:'restrained'}]};
      const second=await rollSave(actor,savePlan(actor,part,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game),ctx,check);
      (row.rolls??=[]).push(...[second.original,second.roll,second.bonus].filter(Boolean));
      (row.effects??=[]).push(second.label);
      if (!second.success) {
        const conditions=await conditionData(ctx,part);
        check();
        row.effects.push(...await applyConditions(ctx,{...cast,spell:part,conditions},row.entry,false,check));
      }
    }
    if (held(actor,id).length && !volumeContact(plan.volume,spellBody(token,g),g,plan.blocked)?.hit) {
      const h=position(token);
      const stop={x:Math.round(body.x-token.document.width*g.size/2),y:Math.round(body.y-token.document.height*g.size/2),
        elevation:body.elevation,action:FORCE};
      if (Math.abs(h.elevation-body.elevation)>.001 || !await moveBody(env,token,[stop],check)) stale();
    }
  }
  if (spell.when.water) await capacity(ctx,env,cast,rows,guard);
}

// A successful escape from the whirlwind still entails a randomly
// directed throw. Use two legal native segments for distances above 120 ft.
export async function fling(ctx,env,token,row,rolls,guard) {
  const length=await combatRoll(ctx,'3d6'),direction=await combatRoll(ctx,'1d8');
  rolls.push(length,direction);
  const a=direction.total*Math.PI/4,axis={x:Math.cos(a),y:Math.sin(a)},g=ctx.canvas.scene.grid;
  let remaining=length.total*10;
  while (remaining>0) {
    const ft=Math.min(120,remaining),start=position(token),to=planPush(ctx,token,token,ft,false,axis);
    if (!to || !await moveBody(env,token,[to],guard) ||
        Math.hypot(to.x-start.x,to.y-start.y)+1.5<ft*g.size/g.distance/feet(g.units)) break;
    remaining-=ft;
  }
  row.effects.push('旋风抛出 '+length.total*10+' 尺'+(remaining?'，路径受阻，请 GM 核对':''));
  env.gravity.queue(token,true);
}

export async function endWater(ctx,combat,check,id) {
  for (const t of occupants(ctx,id)) {
    const actor=t.document.actor;
    if (!held(actor,id).some(e=>conditionOf(e)?.engulfed && conditionOf(e).combat===combat.id)) continue;
    await prone(actor,check);
  }
}

export function captureEntry(cast,entry) {
  return !held(entry.actor,cast.id).length;
}

// End at first contact, rather than dragging passengers through the chosen
// target. Sweeps over additional bystanders require manual placement.
export function captureMove(ctx,turn,zone,target) {
  const {spell,origin:o,cast}=zone,g=turn.scene.grid;
  const b=spellBody(target,g),x=b.x-o.x,y=b.y-o.y,d=Math.hypot(x,y),unit=g.size/g.distance;
  const from=targetingContext(ctx,turn.source,spell,o),dust=spell.when.funnel;
  const max=30*unit/feet(g.units),stop=Math.min(d,max);
  if (!d || contactFor(from,b)?.hit || Math.abs(o.elevation-b.elevation)>.02*g.distance) stale();
  let lo=0,hi=stop;
  const at=t=>({...o,x:o.x+Math.round(x*t/d),y:o.y+Math.round(y*t/d)});
  for (let j=0;j<16;j++) {
    const mid=(lo+hi)/2,v=spellVolume(spell.shape,at(mid),g);
    if (volumeContact(v,b,g)?.hit) hi=mid;else lo=mid;
  }
  const point=at(hi),dx=point.x-o.x,dy=point.y-o.y;
  const to=targetingContext(ctx,turn.source,spell,point),height=dust?spell.shape.height:spell.shape.size;
  if (Math.hypot(dx,dy)>max+1e-6 || !contactFor(to,b)?.hit ||
      from.collision({x:o.x,y:o.y,z:o.elevation+height/2},{x:point.x,y:point.y,z:point.elevation+height/2}))
    throw Error('推进路线受阻或 30 尺内无法触及目标');
  const dims=ctx.canvas.dimensions,nav=readSurfaceNavigation(turn.scene,dims,ctx.geometryCache);
  const frame={sceneX:dims.sceneX,sceneY:dims.sceneY,size:g.size,baseElevation:turn.scene.flags?.[ID]?.groundElevation??0};
  for (let j=1;j<=16;j++) {
    const z=spellFloor(nav,frame,at(hi*j/16));
    if (!Number.isFinite(z) || Math.abs(z-o.elevation)>.02*g.distance) throw Error('推进需要连续平坦的地面');
  }
  const riders=occupants(ctx,cast);
  for (const t of ctx.canvas.tokens.placeables) {
    if (t===target || t.isPreview || t.document.parent!==turn.scene || !t.document.actor || riders.includes(t)) continue;
    if (movingZoneEntry(to,from,t)) throw Error('路径可能波及其他生物，请 GM 裁定');
  }
  if (!canSeeToken(target)) stale();
  return {...point,carried:translation(ctx,riders,dx,dy)};
}

export async function carryZone(env,id,point,guard) {
  for (const {token,from,end} of point.carried) {
    guard();
    if (!held(token.document.actor,id).length || !samePosition(position(token),from) ||
        !await moveBody(env,token,[end],guard)) stale();
  }
}
