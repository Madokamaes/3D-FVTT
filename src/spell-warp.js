import { activeGM,spellRestriction } from './combat-resources.js';
import { landingMode } from './combat-rulings.js';
import { flightFloor } from './flight-control.js';
import { collisionTest,obscured,poseStamp } from './basic-attack.js';
import { feet,unseen } from './basic-attack-rules.js';
import { checkFear,position,projectedToken,samePosition } from './combat-reach.js';
import { landingPosition,landingTurn,landingView } from './native-point-targeting.js';
import { measureAttackDistance,pointDistance } from './continuous-range.js';
import { spellBody,bodyCenter,collisionPoint } from './spell-volume.js';
import { createMistyStepNotice } from './misty-step-picker.js';
import { validateMistyStepDestination } from './misty-step.js';
import { cageTransit } from './abilities/forcecage.js';
import { cageExits,transitSuppressed } from './spell-barriers.js';

const names={'thunder-step':'雷霆步','grasping-vine':'擒抱藤',scatter:'散射术','vortex-warp':'涡旋翘曲'};
const check=(v,msg='传送的场景、站位、视线或落点已改变')=>{if (!v) throw Error(msg);};
const label=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
const member=(ctx,token)=>token && ctx.canvas.tokens.get(token.id)===token && token.document.parent===ctx.canvas.scene &&
  !token.isPreview && !token.document.hidden && !token.document.isSecret && !['pending','paused'].includes(token.document.movement?.state);
const size=['tiny','sm','med','lg','huge','grg'];
const near=(scene,a,b)=>measureAttackDistance({actionType:'rsak'},a,b,scene)?.distance*feet(scene.grid.units)<=5.0001;
const canCarry=(turn,e)=>turn.actor.system.traits.size && size.indexOf(turn.actor.system.traits.size)>=size.indexOf(e.actor.system.traits?.size)
  && size.includes(e.actor.system.traits?.size) && e.token!==turn.source && !unseen(e.actor.statuses) &&
  near(turn.scene,turn.source,e.token) && e.token.document.disposition===turn.source.document.disposition;

function distinct(ctx,a,b) {
  const grid=ctx.canvas.scene.grid;
  if (grid.type===1) {
    const used=new Set(a.doc.getOccupiedGridSpaceOffsets(a.dest).map(p=>p.i+'/'+p.j));
    return b.doc.getOccupiedGridSpaceOffsets(b.dest).every(p=>!used.has(p.i+'/'+p.j));
  }
  const x=a.dest,y=b.dest;
  return x.x>=y.x+b.doc.width*grid.size || y.x>=x.x+a.doc.width*grid.size ||
    x.y>=y.y+b.doc.height*grid.size || y.y>=x.y+a.doc.height*grid.size;
}
function validate(ctx,turn,p) {
  const {source,scene}=turn, {entry,doc,point,ticket}=p;
  check(activeGM(ctx.game) && ctx.allowMovement && !ctx.game.paused && !ctx.gmVisionPreview &&
    !ctx.geometryCache?.invalid && ctx.canvas.scene===scene && member(ctx,source) && member(ctx,entry.token) &&
    entry.token.document===doc && doc.actor===entry.actor && poseStamp(entry.token)===p.from &&
    !spellRestriction(entry.actor,turn.combat,'sealed') && !spellRestriction(entry.actor,turn.combat,'banished'));
  const dest=validateMistyStepDestination(ctx,ticket,point,ctx.CONFIG??globalThis.CONFIG,source.document,p.fromTarget===true);
  if (p.requested && !p.distance)
    check(Math.abs(flightFloor(ctx,doc,dest)-dest.elevation)<.001,'请选择能承载目标的空地');
  const origin=spellBody(source,scene.grid),end=spellBody(projectedToken(entry.token,dest),scene.grid);
  check(!obscured(scene,origin,turn.actor.statuses) && !obscured(scene,end) &&
    collisionTest(ctx)(collisionPoint(bodyCenter(origin)),collisionPoint(bodyCenter(end)))===false &&
    !transitSuppressed(ctx,doc,dest),'落点的施法视线或魔法受到阻挡');
  if (p.ground) check(scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled ||
    dest.elevation===(p.fromTarget?doc:source.document).elevation,'未确认跨层站立面，请选择同层地面');
  if (p.distance) {
    const from=spellBody(entry.token,scene.grid);
    check(from.elevation===dest.elevation && pointDistance(from,end,scene.grid)*feet(scene.grid.units)<=p.distance+.0001,
      '请选择同层 '+p.distance+' 尺内的位置');
  }
  if (p.vine) {
    const body=spellBody(p.vine.token,scene.grid);
    check(body.elevation===dest.elevation && pointDistance(body,point,scene.grid)*feet(scene.grid.units)<=30.0001 &&
      collisionTest(ctx)(collisionPoint(point),collisionPoint(bodyCenter(body)))===false,'藤蔓与目标须在同层 30 尺内，且中间无墙');
  } else if (entry.token===source) checkFear(ctx,turn,position(source),[dest],{instant:true});
  if (p.thunder) check(!cageExits(ctx,doc,dest).length,'穿出力场监牢的雷霆步需要 GM 单独裁定');
  if (p.dest) check(samePosition(p.dest,dest));
  return dest;
}

// Copy numeric center coordinates only. The server-side plan determines
// the affected tokens, order, range, willingness and caster.
export function requestedLanding(cast,entry) {
  const mode=landingMode(cast.spell);
  if (!mode) return;
  const targets=mode==='source'?[cast.turn.source]:cast.plan.targets.map(e=>e.token);
  const points=cast.request?.landings;
  check(Array.isArray(points) && points.length===targets.length && points.length<=5 &&
    points.every((q,i)=>q?.token===targets[i].id && [q.x,q.y,q.elevation].every(Number.isFinite)),
    '请为每名目标指定一个有效落点');
  const q=points[targets.indexOf(entry.token)];
  check(q);
  return {x:q.x,y:q.y,elevation:q.elevation};
}

async function pick(ctx,env,turn,p,prior) {
  const {ticket,doc}=p,text=ticket.rule.name+' · '+(p.vine?'藤蔓':doc.name);
  const hint=p.fromTarget?'从被传送者测距，须施法者可见。取消后仍会结算伤害和倒地。':p.hint??'';
  const read=point=>{
    check(Number.isFinite(point?.x) && Number.isFinite(point?.y));
    p.point={x:point.x,y:point.y,elevation:point.elevation??doc.elevation};
    const dest=validate(env.getContext(),turn,p);
    const row={...p,dest};
    check(prior.every(q=>distinct(ctx,row,q)),'与其他落点重复');
    if (p.passenger) check(near(turn.scene,projectedToken(turn.source,prior[0].dest),
      projectedToken(p.entry.token,dest)),'同伴须落在施法者目的地 5 尺内');
    p.dest=dest;
  };
  if (p.requested) {
    read(p.requested);
    return;
  }
  if (!landingView(env.getView?.())) {
    const point=await globalThis.foundry.applications.api.DialogV2.prompt({window:{title:text},
      content:'<p>GM 输入同层落点中心的场景像素坐标，将复核占用、距离和视线。'+hint+'</p>'+
        '<label>X<input type="number" name="x" required></label><label>Y<input type="number" name="y" required></label>',
      rejectClose:false,ok:{label:'核对落点',callback:(_,b)=>({x:b.form.elements.x.valueAsNumber,y:b.form.elements.y.valueAsNumber})}});
    read(point);
    return;
  }
  await new Promise((resolve,reject)=>{
    let notice,timer;
    const stop=()=>{clearTimeout(timer);notice?.dispose();reject(Error(p.paid?'取消选点，已消耗灵能骰':
      p.follow?'已取消本次位移':'取消选点，未消耗法术资源'));};
    notice=createMistyStepNotice({getView:env.getView,getContext:env.getContext,token:doc,autoStart:true,
      spellName:text,elevation:doc.elevation,rangeLabel:ticket.rule.feet+' 尺',readyText:'请为本次行动选择位置',
      hintText:hint || (p.paid?'已掷灵能骰，取消将放弃传送，不返还骰子。':'从施法者测距，须确认地面及负重。取消将放弃本次行动。'),onError:stop,onCancel:stop,
      onPick:point=>{
        try {read(point);clearTimeout(timer);resolve();return {ok:true};}
        catch(error) {return {ok:false,message:error.message};}
      }});
    if (!notice) return stop();
    timer=setTimeout(stop,120000);
  });
}
export async function selectWarp(ctx,env,turn,entry,range,name,extra={},prior=[]) {
  const doc=entry.token.document;
  const p={entry,doc,from:poseStamp(entry.token),...extra,ticket:{token:doc,actor:entry.actor,scene:turn.scene,
    user:ctx.game.user.id,combat:landingTurn(ctx.game),origin:landingPosition(doc),
    rule:{feet:range,meters:range*.3,name}}};
  await pick(ctx,env,turn,p,prior);
  p.verify=()=>validate(env.getContext(),turn,p);
  return p;
}
export async function prepareWarp(ctx,env,cast) {
  const {turn,plan,spell}=cast, id=spell.id;
  if (!Object.hasOwn(names,id)) return;
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  const automatic=!!landingMode(spell);
  check(activeGM(ctx.game) && ctx.allowMovement && (automatic || !ctx.offlineCombat && dialog?.prompt),'需要当前 GM 核对传送或位移落点');
  const name=names[id],self={token:turn.source,actor:turn.actor},list=cast.travel=[];
  if (id==='thunder-step') {
    const friends=plan.targets.filter(e=>canCarry(turn,e));
    let passenger;
    if (!automatic && friends.length) {
      const n=await dialog.prompt({window:{title:'雷霆步 · 请确认同伴自愿且没有超载'},
        content:'<select name="target"><option value="-1">单独传送</option>'+
          friends.map((e,j)=>'<option value="'+j+'">'+label(e.token.document.name)+'</option>').join('')+'</select>',
        rejectClose:false,ok:{label:'选择',callback:(_,b)=>Number(b.form.elements.target.value)}});
      check(Number.isSafeInteger(n) && n>=-1 && n<friends.length,'未选择是否带上同伴');
      passenger=friends[n];
    }
    list.push(await selectWarp(ctx,env,turn,self,90,name,{thunder:true,requested:requestedLanding(cast,self)}));
    if (passenger) list.push(await selectWarp(ctx,env,turn,passenger,95,name,{thunder:true,passenger:true},list));
  } else if (id==='grasping-vine') {
    list.push(await selectWarp(ctx,env,turn,self,30,name,{ground:true,vine:plan.targets[0],requested:requestedLanding(cast,self)}));
  } else {
    const chosen=automatic?plan.targets.map(e=>e.token===turn.source):await dialog.prompt({window:{title:name+' · 请勾选明确同意放弃豁免的目标'},
      content:plan.targets.map((e,j)=>'<label><input type="checkbox" name="target'+j+'">'+label(e.token.document.name)+'</label>').join(''),
      rejectClose:false,ok:{label:'确认',callback:(_,b)=>plan.targets.map((_,j)=>b.form.elements['target'+j].checked)}});
    check(Array.isArray(chosen) && chosen.length===plan.targets.length && chosen.every(b=>typeof b==='boolean'),
      '未确认是否自愿放弃豁免');
    cast.waived=new Set(plan.targets.filter((e,j)=>chosen[j]));
    const range=id==='scatter'?120:spell.shape.range*feet(turn.scene.grid.units);
    for (const e of plan.targets) list.push(await selectWarp(ctx,env,turn,e,range,name,{ground:true,requested:requestedLanding(cast,e)},list));
  }
  if (automatic) return;
  const ok=await dialog.confirm({window:{title:name+' · 确认落点后施放'},content:'<p>请确认地面可支撑、空间无挤压，且各位置均符合本次法术要求。</p>'+
    list.map(p=>'<p>'+label(p.vine?'藤蔓':p.doc.name)+' · '+p.point.x+'，'+p.point.y+' · 高程 '+p.point.elevation+'</p>').join(''),
    defaultYes:false,rejectClose:false});
  check(ok===true,'已取消，未消耗动作或环位');
}
export function verifyWarp(ctx,cast) {
  if (!cast.travel) return;
  for (const p of cast.travel) {
    validate(ctx,cast.turn,p);
    if (p.passenger) check(canCarry(cast.turn,p.entry));
    check(cast.travel.every(q=>p===q || distinct(ctx,p,q)));
  }
}
export async function warpMove(env,turn,p,guard) {
  guard();
  validate(env.getContext(),turn,p);
  const reply=await cageTransit(env.getContext,p.doc,p.dest,()=>{
    guard();
    validate(env.getContext(),turn,p);
    return p.doc.move({...p.dest,action:'displace',snapped:false,explicit:true,checkpoint:true},
      {method:'api',autoRotate:false,showRuler:false});
  });
  if (reply.denied) return false;
  check(reply.moved===true && samePosition(position(p.entry.token),p.dest),'未确认原生传送回执，请 GM 核对，勿重复执行');
  return true;
}
export async function completeWarp(ctx,env,cast,rows,arrive,guard) {
  if (!cast.travel || cast.travel[0].vine) return;
  verifyWarp(ctx,cast);
  for (const p of cast.travel.slice().sort((a,b)=>Number(a.entry.token===cast.turn.source)-Number(b.entry.token===cast.turn.source))) {
    const row=rows.find(r=>r.entry===p.entry);
    if (!p.thunder && (row?.save?.success!==false || row.needsReview)) continue;
    const verify=()=>guard(p.thunder && !p.passenger?undefined:p.entry);
    if (await warpMove(env,cast.turn,p,verify)) {
      arrive(p.entry);
      if (row) (row.effects??=[]).push('已传送');
      env.gravity.queue(p.entry.token);
    } else if (row) (row.effects??=[]).push('未能传送');
    else throw Error('传送未确认，请 GM 核对');
    verify();
  }
}
