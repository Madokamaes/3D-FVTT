import { activeGM, recordFor } from './combat-resources.js';
import { turnChoice, moveLocked, voluntary } from './combat-turn-choice.js';
import { checkDirection } from './abilities/directed-motion.js';
import { hasteState } from './class-haste.js';
import { feet } from './basic-attack-rules.js';
import { position, projectedToken, samePosition, contactBox, crossesBody, publicMap, checkFear, canSeeToken } from './combat-reach.js';
import { matchesCombatPath } from './combat-travel.js';
import { aerialMoveDestination, authorizeAerialSubmission } from './aerial-navigation-runtime.js';
import { flightFloor } from './flight-control.js';
import { evaluatePathBudget, readTokenMovementBudget } from './movement-budget.js';
import { ongoing, trait } from './class-features.js';
import { barriers,wallPathBlocked,trackWallMove } from './spell-barriers.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { areaPoint } from './template-volume.js';
import { spellBody, spellVolume, volumeContact } from './spell-volume.js';

export const FORCE='fvtt3d-force', LEAP='fvtt3d-leap', VAULT='fvtt3d-vault';
const eps=1e-6;
const fail=text=>{throw Error(text);};
const moving=d=>['pending','paused'].includes(d.movement?.state);
const floor=(ctx,t,p,skim=false)=>flightFloor(ctx,t.document,p,skim);
const native=(p,action)=>({x:Math.round(p.x),y:Math.round(p.y),elevation:p.elevation,action,snapped:false,explicit:true});
const authorized=new WeakMap();

// These movement actions have no HUD entry. Only a locally validated GM
// transaction may initiate them. They are non-teleports, including falls.
export function guardCombatMotion(env) {
  env.hooks.on('moveToken',(doc,m)=>trackWallMove(env.getContext(),doc,m));
  env.hooks.on('preMoveToken',(doc,m,op)=>{
    const pass=authorized.get(doc);
    const steps=m?.passed?.waypoints ?? [];
    if (!op?.isUndo && steps.length && doc.parent===env.getContext().canvas?.scene) {
      const ctx=env.getContext();
      let from=m.origin;
      try {
        const walls=barriers(ctx);
        if (walls.length) for (const to of steps) {
          if (to.intermediate) continue;
          if (wallPathBlocked(ctx,doc,from,to,m.teleport,walls)) {
            env.warn?.(walls.some(w=>w.kind==='vortex')?'受持续区域阻挡，离开漩涡请先通过战术检定':'路径穿过持续法术屏障，请绕行或改变高度');
            return false;
          }
          from=to;
        }
      } catch {env.warn?.('无法确认移动路径与持续屏障的关系');return false;}
    }
    if (!m?.teleport && !op?.isUndo && steps.some(voluntary)) {
      try {checkDirection(env.getContext(),doc,m.origin,steps.filter(p=>voluntary(p) && !p.intermediate));}
      catch (error) {env.warn?.(error.message);return false;}
      const {game,canvas}=env.getContext(),c=game.combat,active=c?.combatant;
      if (c?.started && active?.tokenId===doc.id && active.actor===doc.actor && canvas.scene===doc.parent &&
          (c.scene?.id??c.scene)===doc.parent?.id) {
        const rec=recordFor(c,active);
        if (moveLocked(turnChoice(c,doc,rec?.round===c.round && rec.token===doc.id?rec:null)) ||
            hasteState(c,doc.actor,doc.id,game)==='haste-lethargy') {
          env.warn?.('当前状态禁止主动移动');
          return false;
        }
      }
    }
    if (!pass && !steps.some(p=>[FORCE,LEAP,VAULT].includes(p.action))) return;
    if (!pass || op?.fvtt3dMotion!==pass.id || pass.seen) return false;
    try {
      if (!pass.live() || m.constrained || m.teleport || !samePosition(m.origin,pass.start) ||
        !steps.length || !matchesCombatPath(m,pass.path) || m.pending?.waypoints?.length ||
        !samePosition(steps.at(-1),pass.path.at(-1))) return false;
      if (pass.leap) jumpBudget(env.getContext(),doc,pass.start,steps,true);
      pass.seen=true;
    } catch {return false;}
  });
}

function requireMotion(ctx,t,action) {
  const d=t?.document, config=(ctx.CONFIG??globalThis.CONFIG)?.Token?.movement?.actions?.[action];
  if (!activeGM(ctx.game) || ctx.game.paused || !ctx.allowMovement || !ctx.game.socket?.connected ||
    !publicMap(ctx) || !ctx.canvas.ready || !d || moving(d) || d.parent!==ctx.canvas.scene || t.isPreview ||
    !d.rendered || ctx.canvas.tokens.get(t.id)!==t || !d.canUserModify?.(ctx.game.user,'update') ||
    !config || config.walls!=='move' || config.teleport || typeof d.move!=='function')
    fail('请确认 GM 的原生移动权限、人物和三维场景已就绪');
}
function obstacles(ctx,t) {
  return ctx.canvas.tokens.placeables.filter(o=>o!==t && !o.isPreview && o.document.actor &&
    o.document.parent===ctx.canvas.scene && !o.document.actor.statuses?.has('dead'))
    .map(o=>contactBox(t,o,ctx.canvas.scene,0));
}

function clearEdge(ctx,t,a,b,boxes) {
  if (wallPathBlocked(ctx,t.document,a,b)) fail('路径穿过持续法术屏障');
  if (boxes.some(box=>crossesBody(box,a,b))) fail('路径会穿过其他人物');
  // Direct only: no path finding, wall bypass or alternative landing.
  aerialMoveDestination(ctx,t.document,b,{movementMode:'free',origin:a,direct:true});
  const g=ctx.canvas.scene.grid;
  const steps=Math.max(1,Math.ceil(Math.hypot((b.x-a.x)/g.size,(b.y-a.y)/g.size,
    (b.elevation-a.elevation)/g.distance)*4));
  for (let i=1;i<=steps;i++) {
    const p={x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps,
      elevation:a.elevation+(b.elevation-a.elevation)*i/steps};
    if (floor(ctx,t,p,true)>p.elevation+eps) fail('路径穿过了较高地面');
  }
}

// Check terrain and barriers using the same vertical segment as a fall.
// The planner checks bodies separately, using only visible combatants.
export function landingColumn(ctx,source,p,boxes=[]) {
  try {
    const elevation=floor(ctx,source,p);
    if (elevation>p.elevation+eps) return false;
    if (elevation<p.elevation-eps) clearEdge(ctx,source,p,{...p,elevation},boxes);
    return true;
  } catch {return false;}
}

// A valid horizontal knockback can leave the target above a lower ledge.
// Each possible ray count could be the last hit. Test the fall separately
// from the push, without moving a token or changing forced-movement rules.
export function safePushLanding(ctx,source,target,feetPerHit,hits) {
  const scene=ctx.canvas.scene;
  const visible=ctx.canvas.tokens.placeables.filter(t=>t!==target && canSeeToken(t) &&
    t.document.parent===scene && t.document.actor &&
    !['dead','invisible','hidden','hiding'].some(s=>t.document.actor.statuses?.has(s)));
  const overhead=visible.filter(t=>t.document.movementAction==='fly');
  if (!overhead.length && !scene.flags?.[ID]?.surfaceNavigation?.enabled && !target.document.elevation) return true;
  try {
    requireMotion(ctx,target,FORCE);
    const boxes=visible.map(t=>contactBox(target,t,scene,0));
    let start=position(target);
    for (let i=1;i<=hits;i++) {
      // Each hit rounds separately and can stop short. Gravity is queued
      // until the cast ends, so the next beam starts at the pushed height.
      const end=pushEnd(ctx,source,target,feetPerHit,false,undefined,start,boxes);
      if (!end) break;
      if (!landingColumn(ctx,target,end,boxes)) return false;
      start={...start,...end};
      // A grounded victim can also block another creature's later fall.
      if (!overhead.length) continue;
      const elevation=target.document.movementAction==='fly'?end.elevation:floor(ctx,target,end);
      const moved=projectedToken(target,{...end,elevation});
      for (const flyer of overhead) {
        const p=position(flyer);
        if (p.elevation<=elevation) continue;
        const box=contactBox(flyer,moved,scene,0);
        if (!crossesBody(box,p,{...p,elevation})) continue;
        const ground=floor(ctx,flyer,p);
        if (ground<p.elevation-eps && crossesBody(box,p,{...p,elevation:ground})) return false;
      }
    }
    return true;
  } catch {return false;}
}

// Preflight an entire translation in front-to-back order. A creature that
// has already moved occupies its verified destination for later sweeps.
// moveBody repeats all checks against live documents before each write.
export function translation(ctx,tokens,dx,dy) {
  const g=ctx.canvas.scene.grid;
  if (!Number.isInteger(dx) || !Number.isInteger(dy) ||
      Math.hypot(dx,dy)*feet(g.units)*g.distance/g.size>50.001 || tokens.length>64) fail('整体移动距离或人数超过限制');
  const progress=t=>{
    const p=position(t);
    return dx*(p.x+p.width*g.size/2)+dy*(p.y+p.height*g.size/2);
  };
  const projected=new Map();
  return [...tokens].sort((a,b)=>progress(b)-progress(a)).map(token=>{
    requireMotion(ctx,token,FORCE);
    const from=position(token),end=native({...from,x:from.x+dx,y:from.y+dy},FORCE);
    const boxes=ctx.canvas.tokens.placeables.filter(t=>t!==token && !t.isPreview &&
      t.document.parent===ctx.canvas.scene && t.document.actor && !t.document.actor.statuses?.has('dead'))
      .map(t=>contactBox(token,projected.get(t)??t,ctx.canvas.scene,0));
    clearEdge(ctx,token,from,end,boxes);
    projected.set(token,projectedToken(token,end));
    return {token,from,end};
  });
}

export function planLift(ctx,token,height) {
  requireMotion(ctx,token,FORCE);
  if (!(Number.isFinite(height) && height>0 && height<=30)) fail('无法确认石柱高度');
  const from=position(token),to=native({...from,elevation:from.elevation+height/feet(ctx.canvas.scene.grid.units)},FORCE);
  clearEdge(ctx,token,from,to,obstacles(ctx,token));
  return to;
}

export function planPush(ctx,source,t,ft,pull=false,axis) {
  requireMotion(ctx,t,FORCE);
  return pushEnd(ctx,source,t,ft,pull,axis,position(t),obstacles(ctx,t));
}

function pushEnd(ctx,source,t,ft,pull,axis,b,boxes) {
  const g=ctx.canvas.scene.grid, a=position(source);
  // A pull must end before the caster, even if a token has no solid body.
  // A vertical pull needs a landing decision, not a horizontal projection.
  if (pull && (source===t || Math.abs(a.elevation-b.elevation)>eps || !Number.isFinite(a.elevation))) return;
  const dx=axis?.x??(b.x-a.x+(b.width-a.width)*g.size/2), dy=axis?.y??(b.y-a.y+(b.height-a.height)*g.size/2);
  const d=Math.hypot(dx,dy), pixels=ft*g.size/feet(g.units)/g.distance;
  if (d<eps || !Number.isFinite(pixels) || !(pixels>0) || ft>120) return;
  const travel=pull?-Math.min(d,pixels):pixels;
  const at=u=>native({...b,x:b.x+Math.trunc(u*travel*dx/d),y:b.y+Math.trunc(u*travel*dy/d)},FORCE);
  // A horizontal shove can clear the ledge but leave a grounded target
  // above a blocked vertical segment. Shorten it before paying the move,
  // using the same collision and body checks as the actual descent.
  return lastClear(ctx,t,b,boxes,at,t.document.movementAction==='fly'?null:(p,h)=>{
    if (h<p.elevation-eps) clearEdge(ctx,t,p,{...p,elevation:h},boxes);
    return true;
  });
}

// A commanded walk cannot intentionally cross a damaging spell. Use the
// same GM-owned templates as the turn resolver, including moved ones.
export function groundHazards(ctx) {
  const c=ctx.game.combat,scene=ctx.canvas.scene,volumes=[];
  for (const [id,r] of Object.entries(c?.flags?.[ID]?.areas??{})) {
    if (r.scene!==scene.id || !r.avoidEntry || r.exhausted) continue;
    const doc=scene.templates.get(r.template),tag=doc?.flags?.[ID]?.volume;
    const v=tag?.cast===id && tag.combat===c.id && spellVolume(tag.shape,areaPoint(doc,scene.grid),scene.grid);
    if (!v) return;
    volumes.push(v);
  }
  return volumes;
}

// Check support along the entire path. A command may stop at the first
// obstacle, while Dissonant Whispers requires a full retreat.
export function groundRoute(ctx,source,target,ft,{pull=false,partial=false}={}) {
  if (!(ft>0) || ft>120 || !ctx.allowMovement) return;
  const start=position(target),g=ctx.canvas.scene.grid;
  const end=planPush(ctx,source,target,ft,pull);
  if (!end) return;
  const distance=Math.hypot(end.x-start.x,end.y-start.y);
  if (!partial && distance+1.5<ft*g.size/g.distance/feet(g.units)) return;
  const hazards=groundHazards(ctx);
  if (!hazards || !distance) return;
  const steps=Math.ceil(distance*4/g.size),body=hazards.length?spellBody(target,g):null;
  for (let i=0;i<=steps;i++) {
    const p={...start,x:start.x+(end.x-start.x)*i/steps,y:start.y+(end.y-start.y)*i/steps};
    if (!(Math.abs(floor(ctx,target,p)-p.elevation)<eps) ||
        hazards.some(v=>volumeContact(v,{...body,x:body.x+p.x-start.x,y:body.y+p.y-start.y},g)?.hit)) return;
  }
  return end;
}
export const whisperRoute=groundRoute;

// Gravity Sinkhole pulls toward a fixed point, not the caster. Use a single
// 3D segment. The centre can be inside the body, on the ground or in midair.
export function planAttraction(ctx,t,body,point,falling,stays) {
  requireMotion(ctx,t,FORCE);
  const from=position(t), dx=point.x-body.x,dy=point.y-body.y;
  const dz=point.elevation>body.top ? point.elevation-body.top :
    point.elevation<body.elevation ? point.elevation-body.elevation : 0;
  if (![dx,dy,dz].every(Number.isFinite)) fail('引力中心或人物高度无效');
  const at=u=>native({x:from.x+Math.trunc(u*dx),y:from.y+Math.trunc(u*dy),
    elevation:from.elevation+u*dz},FORCE);
  // A higher body may have a clear destination now, yet fall straight
  // through a lower one after the batch. Reserve the swept columns only
  // for the final positions. Do not create invisible walls along the pull.
  const boxes=obstacles(ctx,t),columns=boxes.slice();
  for (const other of falling) {
    const box=contactBox(t,other,ctx.canvas.scene,0);
    const p=position(other);
    box.lo[2]-=Math.max(0,p.elevation-floor(ctx,other,p));
    columns.push(box);
  }
  return lastClear(ctx,t,from,boxes,at,(p,h)=>{
    const down=stays?p:{...p,elevation:h};
    if (columns.some(box=>crossesBody(box,p,down))) return false;
    if (!samePosition(p,down)) clearEdge(ctx,t,p,down,boxes);
    return true;
  });
}

function lastClear(ctx,t,b,boxes,at,canLand) {
  // A straight push ends at first contact. An elevated edge can only be
  // crossed if a whole-footprint landing exists below the candidate.
  let lo=0,hi=1,best;
  for (let i=0;i<15;i++) {
    const u=i?(lo+hi)/2:1, end=at(u);
    if (samePosition(end,b)) {if (u===1) return;lo=u;continue;}
    try {clearEdge(ctx,t,b,end,boxes);}
    catch {hi=u;continue;}
    try {
      const h=floor(ctx,t,end);
      if (canLand && (h>end.elevation+eps || !canLand(end,h))) {hi=u;continue;}
      if (h<=end.elevation+eps) best=end;
    } catch {if (canLand) {hi=u;continue;}}
    lo=u;
    if (u===1 && best) break;
    if (u===1 && !best) {lo=0;hi=1;}
  }
  return best;
}

function runningStart(doc,g,goal) {
  const path=doc.movementHistory ?? [];
  const end=doc._source ?? doc;
  let n=0;
  if (!path.length || !samePosition(path.at(-1),end)) return false;
  for (let i=path.length-1;i>0;i--) {
    const p=path[i-1], q=path[i], dx=q.x-p.x, dy=q.y-p.y;
    if (!['walk','dash'].includes(q.action??'walk') || Math.abs(q.elevation-p.elevation)>eps) break;
    const d=Math.hypot(dx,dy), x=goal.x-end.x,y=goal.y-end.y;
    if (dx*x+dy*y<d*Math.hypot(x,y)*.92) break;
    n+=d*g.distance/g.size*feet(g.units);
    if (n>=10-eps) return true;
  }
  return false;
}

function jumpBudget(ctx,doc,from,path,recorded=false) {
  if (path[0]?.action===VAULT) {
    const cost=10/feet(ctx.canvas.scene.grid.units);
    const b=readTokenMovementBudget(ctx,doc,{action:'walk'});
    if (!(b?.remaining>=cost-eps) || !trait(ongoing(doc.actor,'jump'))?.modern ||
      path.some(p=>p.cost===Infinity)) fail('跳跃术需要至少 10 尺移动力');
    return cost;
  }
  const b=evaluatePathBudget(ctx,doc,from,path,{recorded});
  if (!b || b.clamped || !b.speed || !(b.cost>0) || !Number.isFinite(b.cost) ||
    b.cost>readTokenMovementBudget(ctx,doc).remaining+eps) fail('跳跃所需移动力超过剩余额度');
  return b.cost;
}
export function jumpArc(ctx,turn,dest,execute) {
  const {actor,scene,source:t}=turn, d=t.document, start=position(t);
  const g=scene.grid, unit=feet(g.units), str=actor.system.abilities.str;
  if (!dest || ![dest.x,dest.y,dest.elevation,unit,str?.value,str?.mod].every(Number.isFinite) ||
    !Number.isInteger(dest.x) || !Number.isInteger(dest.y) || Math.abs(dest.elevation)>1e6 ||
    !ctx.allowMovement || actor.statuses.has('prone') || !d.inCombat) fail('请站立后选择合法的起跳点和落脚点');
  const horizontal=Math.hypot(dest.x-start.x,dest.y-start.y)*g.distance/g.size;
  const rise=dest.elevation-start.elevation, running=runningStart(d,g,dest);
  const jump=trait(ongoing(actor,'jump')), wind=turn.record?.techniques?.includes('wind');
  const factor=(running?1:.5)*(wind?2:1)*(jump&&!jump.modern?3:1);
  let maxLong=Math.max(0,str.value)*factor/unit, maxHigh=Math.max(0,3+str.mod)*factor/unit;
  const vault=jump?.modern && !turn.record?.vaultCost && Math.hypot(horizontal,rise)*unit<=30+eps &&
    (horizontal>maxLong+eps || Math.abs(rise)>maxHigh+eps || Math.hypot(horizontal,rise)*unit>10);
  const action=vault?VAULT:LEAP;
  if (vault) maxLong=maxHigh=30/unit;
  if (horizontal<g.distance*.05 || horizontal>maxLong+eps || rise>maxHigh+eps || rise < -maxHigh-eps ||
    horizontal>120/unit || !(maxHigh>0)) fail('落点超出跳跃距离或高差，先向跳跃方向助跑 10 尺可增加距离');
  const end=native(dest,action);
  checkFear(ctx,turn,start,[end]);
  const h=Math.min(maxHigh,Math.max(rise+g.distance*.12,horizontal*.26,g.distance*.15));
  const v=Math.sqrt(h), w=Math.sqrt(h-rise);
  const steps=Math.min(40,Math.max(8,Math.ceil((horizontal+2*h-rise)/g.distance*3)));
  const path=[];
  for (let i=1;i<=steps;i++) {
    const u=i/steps;
    path.push(i===steps?end:native({x:start.x+(end.x-start.x)*u,y:start.y+(end.y-start.y)*u,
      elevation:start.elevation+h-(v-(v+w)*u)**2},action));
  }
  if (execute || publicMap(ctx)) {
    if (Math.abs(floor(ctx,t,start)-start.elevation)>eps || Math.abs(floor(ctx,t,end)-end.elevation)>eps)
      fail('起跳点和落点都需要完整支撑');
  }
  if (execute) {
    requireMotion(ctx,t,action);
    const boxes=obstacles(ctx,t);
    for (const [i,p] of path.entries()) clearEdge(ctx,t,path[i-1]??start,p,boxes);
  }
  return {path,cost:jumpBudget(ctx,d,start,path),running,vault};
}

export async function moveBody(env,t,points,guard) {
  const ctx=env.getContext(), doc=t.document, start=position(t), action=points[0].action;
  requireMotion(ctx,t,action);
  if (authorized.has(doc) || ![FORCE,LEAP,VAULT].includes(action) || points.some(p=>p.action!==action)) fail('移动结算正在进行');
  const path=points.filter((p,i)=>!samePosition(points[i-1]??start,p)).map(p=>native(p,action));
  if (!path.length) return false;
  const boxes=obstacles(ctx,t);
  for (const [i,p] of path.entries()) clearEdge(ctx,t,path[i-1]??start,p,boxes);
  const id=env.newId(), leap=action!==FORCE;
  if (leap) jumpBudget(ctx,doc,start,path);
  const live=()=>{
    guard();
    const fresh=env.getContext();
    return activeGM(fresh.game) && !fresh.game.paused && fresh.allowMovement && fresh.canvas.scene===doc.parent &&
      fresh.canvas.tokens.get(t.id)===t && samePosition(position(t),start);
  };
  const route={surfacePath:path,movementMode:'free'};
  const release=authorizeAerialSubmission(ctx,doc,route,live);
  const pass={id,live,start,path,leap};
  try {
    authorized.set(doc,pass);
    const moved=await doc.move(path,{method:'api',autoRotate:false,showRuler:false,fvtt3dMotion:id,
      animation:{movementSpeed:leap?7:12},...release.options,constrainOptions:{ignoreWalls:false,ignoreCost:false}});
    if (!moved && !pass.seen && samePosition(position(t),start)) return false;
    if (!moved || !pass.seen || moving(doc) || !samePosition(position(t),path.at(-1))) fail('未确认原生移动到达');
    return true;
  } finally {authorized.delete(doc);release();}
}
