import { gameRules } from '../combat-rulings.js';
import { feet } from '../basic-attack-rules.js';
import { measureAttackDistance } from '../continuous-range.js';
import { combatRoll } from '../combat-impact.js';
import { moveProhibited, position } from '../combat-reach.js';
import { planPush,whisperRoute } from '../combat-motion.js';
import { tokenResources } from '../combat-resources.js';
import { incapacitated } from '../basic-attack-rules.js';
import { turningEffects } from '../class-features.js';

// Use the same occupied columns as volumeContact. Find a point in the actual
// finite oriented box, including the end caps, instead of a wider square ray.
export function fissureFringe(plan,body) {
  const {grid,volume:v,blocked}=plan,{size,distance}=grid;
  const radius=10/feet(grid.units)/distance;
  const [ox,oy,oz]=v.origin,c=Math.cos(v.direction),s=Math.sin(v.direction);
  const cp=Math.cos(v.pitch),sp=Math.sin(v.pitch);
  const nx=Math.ceil(body.width/distance),nz=Math.ceil(body.depth/distance);
  const from={x:ox*size,y:oz*size,z:oy*distance};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  let best;
  for (let i=0;i<nx;i++) for (let j=0;j<nz;j++) {
    const x=body.x/size+((i+.5)/nx-.5)*body.width/distance-ox;
    const z=body.y/size+((j+.5)/nz-.5)*body.depth/distance-oz;
    const t=x*c+z*s,w=z*c-x*s,dw=w-clamp(w,-v.width/2,v.width/2);
    if (Math.abs(dw)>radius) continue;
    let lo=body.elevation/distance-oy,hi=body.top/distance-oy;
    // Vertical distance to a convex box has a monotone derivative.
    let u,h,y,du,dh;
    for (let k=0;k<30;k++) {
      y=(lo+hi)/2;
      u=t*cp+y*sp;h=y*cp-t*sp;
      du=u-clamp(u,0,v.length);dh=h-clamp(h,-v.height/2,v.height/2);
      const slope=du*sp+dh*cp;
      if (Math.abs(slope)<1e-9) break;
      if (slope>0) hi=y;else lo=y;
    }
    const gap=Math.hypot(du,dw,dh);
    if (gap>radius+1e-7 || best && gap>=best.gap ||
        blocked?.(from,{x:(x+ox)*size,y:(z+oz)*size,z:(y+oy)*distance})) continue;
    const axial=u-du;
    best={gap,x:(ox+c*cp*axial)*size,y:(oz+s*cp*axial)*size,elevation:(oy+sp*axial)*distance};
  }
  return best && {hit:true,fringe:best};
}

export async function choosePulse(ctx) {
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (ctx.offlineCombat || !dialog?.confirm) throw Error('请 GM 指定脉冲波推拉方向');
  const result=await dialog.confirm({window:{title:'脉冲波 · 选择位移方向'},
    content:'<p>全部豁免失败者按同一方向移动。完全位于锥形内的物件由 GM 处理。</p>',
    yes:{label:'拉近'},no:{label:'推开'},rejectClose:true});
  if (typeof result!=='boolean') throw Error('未选择脉冲波方向');
  return result;
}

export async function lure(ctx,cast,row,env) {
  if (!['lightning-lure','lightning-luretce'].includes(cast.spell.id)) return;
  row.multiplier=0;
  if (row.save?.success!==false) return;
  const entry=row.entry;
  const note=await env.repel(entry,10,true);
  env.check(entry);
  const distance=measureAttackDistance({actionType:'rsak'},cast.turn.source,entry.token,cast.turn.scene)?.distance;
  if (!Number.isFinite(distance)) throw Error('请核对牵引后的距离');
  if (distance*feet(cast.turn.scene.grid.units)<=5.0001) row.multiplier=1;
  row.effects=[note,...(row.multiplier?[]:['牵引后距离超过 5 尺'])];
}

async function infestation(ctx,cast,row,env) {
  const {entry}=row,{actor,token}=entry,grid=cast.turn.scene.grid;
  if (!(actor.system.attributes.movement?.walk*feet(grid.units)>=5) ||
      moveProhibited({actor,current:{defeated:false}})) return '无法移动 5 尺';
  const die=await combatRoll(ctx,'1d4');
  env.check(entry);
  (row.rolls??=[]).push(die);
  const [name,x,y]=[['北',0,-1],['南',0,1],['东',1,0],['西',-1]][die.total-1];
  if (!ctx.allowMovement) return '向'+name+' · 移动关闭';
  const start=position(token),dest=planPush(ctx,cast.turn.source,token,5,false,{x,y});
  const ok=dest && Math.hypot(dest.x-start.x,dest.y-start.y)*grid.distance*feet(grid.units)/grid.size>=4.9999;
  const moved=ok && await env.forceStep(entry,dest);
  return '向'+name+(moved?'移动 5 尺':'受阻，留在原地');
}

export async function afterSavingStrike(ctx,cast,rows,env) {
  const {id,cost}=cast.spell;
  if (id==='dissonant-whispers') {
    for (const row of rows) if (row.save?.success===false && !row.dropped && !row.needsReview)
      await whisper(ctx,cast,row,env);
    return;
  }
  if (!['pulse-wave','infestation','gravity-fissure'].includes(id)) return;
  const failed=rows.filter(r=>!r.needsReview && r.save?.success===false && r.entry.actor.system.attributes.hp.value>0);
  const {center}=cast.plan;
  const dist=({entry:e})=>e.fringe?.gap??Math.hypot(e.body.x-center.x,e.body.y-center.y);
  failed.sort((a,b)=>(id==='pulse-wave' && !cast.pull?-1:1)*(dist(a)-dist(b)));
  for (const row of failed) {
    const {entry}=row;
    env.check(entry);
    let note;
    if (id==='infestation') note=await infestation(ctx,cast,row,env);
    if (id==='gravity-fissure' && entry.fringe) note=await env.attract(entry);
    if (id==='pulse-wave') note=await env.repel(entry,15+5*(cost.level-3),cast.pull);
    if (note) (row.effects??=[]).push(note);
  }
}

async function whisper(ctx,cast,row,env) {
  const {entry}=row,turn=tokenResources(ctx,entry.token),actor=entry.actor;
  if (!turn || turn.actor!==actor || turn.reactionBlocked || turn.reacted || turn.reactionPending ||
      turn.record?.pending || incapacitated(actor.statuses) || turningEffects(turn).length || moveProhibited(turn)) {
    row.gmNote='低语 · 未确认可用反应或移动能力，未自动移动。';
    return;
  }
  const speed=()=>actor.system.attributes.movement.walk*feet(turn.scene.grid.units);
  const distance=speed(),auto=gameRules(ctx),manual=auto?'低语 · 无法安全直线后退，本次不移动。':
    '低语 · 请 GM 核对安全路径并手动处理反应、绕行与借机攻击。';
  let end;
  try {
    if (!actor.statuses.has('prone')) end=whisperRoute(ctx,cast.turn.source,entry.token,distance);
  } catch { /* No trusted route. Movement and the reaction remain manual. */ }
  if (!end || !auto && (ctx.offlineCombat || !await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'不谐低语 · 核对安全路径'},defaultYes:false,rejectClose:false,
    content:'<p>目标将使用反应，沿背离施法者的直线步行 '+distance+' 尺，经过威胁范围时将询问借机攻击。'+
      '请确认同层、没有明显危险或困难地形，且当前速度正确。其他路线请手动处理。</p>',
    yes:{label:'确认使用反应并移动'},no:{label:'手动处理'}
  }))) {row.gmNote=manual;return;}
  env.check(entry);
  const fresh=whisperRoute(ctx,cast.turn.source,entry.token,distance);
  if (!fresh || fresh.x!==end.x || fresh.y!==end.y || speed()!==distance ||
      moveProhibited(turn) || actor.statuses.has('prone')) {row.gmNote=manual;return;}
  await env.reactions.spend(turn,async reserved=>{
    const check=()=>{reserved();env.check(entry);};
    const note=await env.opportunities.retreat(cast,entry,fresh,check,p=>env.forceStep(entry,p));
    check();
    (row.effects??=[]).push('低语反应 · '+note);
  });
}
