import { ATTACK_MODULE as ID,obscured } from '../basic-attack.js';
import { feet } from '../basic-attack-rules.js';
import { combatRoll } from '../combat-impact.js';
import { isDead } from '../combat-death.js';
import { conditionData,conditionOf,conditionSource,effectsOf,removeConditions } from '../spell-effects.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { spellBody } from '../spell-volume.js';
import { wallEffects } from '../spell-barriers.js';
import { areaEntry } from '../spell-zones.js';

export const prismColors=['红','橙','黄','绿','蓝','靛','紫'];
const damage=['fire','acid','lightning','poison','cold'];
const stale=()=>{throw Error('虹光法术的目标、颜色或豁免回执不符，请 GM 核对');};

// A spray makes one Dexterity save per creature, even for the two rays on
// an 8. A wall rolls a new save on each intact layer. Individual rows stay
// private and share the ordinary native resistance and concentration path.
async function color(ctx,env,cast,entry,index,resolve,save) {
  const {spell}=cast,type=damage[index];
  const part={...spell,statuses:[],when:{},damage:!!type,save:{...spell.save,onSave:type?'half':'none'}};
  if (index===5 || index===6) {
    part.statuses=[{status:index===5?'restrained':'blinded'}];
    if (index===5) {
      part.recovery={...part.save,ability:'con'};
      part.when={untilSave:true,indigo:true};
    } else part.when={rounds:100,violet:true};
  }
  if (index===-1) {
    part.when={rounds:10};
    part.save.ability='con';
    part.statuses=[{status:'blinded'}];
  }
  const one={...cast,spell:part,prismSave:save,prismPart:true,outcome:null,
    conditions:await conditionData(ctx,part),damageConfig:type?{subject:spell.scaled,hookNames:['damage'],critical:{allow:false},
      isCritical:false,rolls:[{parts:['10d6'],options:{type,types:[type],properties:['mgc']},data:{}}]}:null};
  const e=save?entry:{...entry};
  if (!save) e.save=savePlan(e.actor,part,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  env.check(e);
  const {shared,rows:[row]}=await resolve(ctx,one,[e],env);
  if (!row) stale();
  (row.effects??=[]).unshift((index===-1?'耀目':prismColors[index]+'光')+(type?' · '+shared.total:''));
  (row.rolls??=[]).push(...shared.rolls);
  return row;
}

export async function resolveSpray(ctx,cast,targets,saves,env,resolve) {
  const rows=cast.outcome.rows;
  for (const entry of targets) {
    const save=saves.get(entry);
    env.check(entry);
    if (!save || save.needsReview) {rows.push({entry,save,needsReview:true});continue;}
    const rolls=[],draw=async()=>{
      if (rolls.length>=32) stale();
      const r=await combatRoll(ctx,'1d8');
      env.check(entry);
      rolls.push(r);
      if (!Number.isInteger(r.total) || r.total<1 || r.total>8) stale();
      return r.total-1;
    };
    const first=await draw(),colors=[];
    if (first<7) colors.push(first);
    else while (colors.length<2) {
      const index=await draw();
      if (index<7) colors.push(index);
    }
    for (const [k,index] of colors.entries()) {
      if (isDead(ctx,entry.actor)) break;
      const row=await color(ctx,env,cast,entry,index,resolve,save);
      if (k) row.save=null;
      else row.rolls.unshift(...rolls);
      rows.push(row);
    }
  }
  return cast.outcome;
}

// Distance from a moving occupied column to the finite upright rectangle.
// Clip the vertical span, longitudinal extent and wall thickness separately.
function near(cast,token,movement) {
  const {grid:g,volume:v}=cast.plan,body=spellBody(token,g),doc=token.document;
  const c=Math.cos(v.direction),s=Math.sin(v.direction),[x,y,z]=v.origin;
  const r=20/feet(g.units)/g.distance,high=(body.top-body.elevation)/g.distance;
  const center=p=>[p.x/g.size+doc.width/2,(p.elevation??doc.elevation)/g.distance,p.y/g.size+doc.height/2];
  const closest=([u,h,w])=>{
    const a=Math.min(v.length/2,Math.max(-v.length/2,(u-x)*c+(w-z)*s));
    const px=x+a*c,pz=z+a*s,py=Math.min(y+v.height/2,Math.max(y-v.height/2,h+high/2));
    const dist=Math.hypot(px-u,pz-w,Math.max(0,py-h-high,h-py));
    return {dist,point:{x:px*g.size,y:pz*g.size,elevation:py*g.distance,top:py*g.distance}};
  };
  let prev=center(movement?.origin??doc);
  const visible=p=>{
    const sample={...body,x:p[0]*g.size,y:p[2]*g.size,elevation:p[1]*g.distance,top:(p[1]+high)*g.distance};
    const {point,dist}=closest(p),statuses=doc.actor.statuses;
    if (dist>r+1e-6 || statuses.has('blinded') || obscured(cast.turn.scene,sample,statuses) ||
        wallEffects(cast.plan.ctx,sample,point,null,cast.id).opaque ||
        cast.plan.collision({x:sample.x,y:sample.y,z:(sample.elevation+sample.top)/2},
          {x:point.x,y:point.y,z:point.elevation})) return;
    return sample;
  };
  if (!movement) return visible(prev);
  let was=closest(prev).dist<=r;
  for (const p of movement.passed.waypoints) {
    if (p.intermediate) continue;
    const end=center(p),inside=closest(end).dist<=r;
    const at=t=>prev.map((k,i)=>k+(end[i]-k)*t);
    if (!was && !movement.teleport && !p.teleport && p.action!=='teleport') {
      // The distance to a convex rectangle is convex on a straight path.
      let lo=0,hi=1;
      for (let j=0;j<26;j++) {
        const gap=(hi-lo)/3;
        if (closest(at(lo+gap)).dist<closest(at(hi-gap)).dist) hi-=gap;
        else lo+=gap;
      }
      const probe=visible(at((lo+hi)/2));
      if (probe) return probe;
    } else if (!was && inside) return visible(end);
    was=inside;prev=end;
  }
}

export async function prismPass(ctx,cast,token,movement,env,resolve) {
  const {id,turn,plan}=cast,ref=turn.combat.flags[ID].areas[id];
  const rows=[],shared={rolls:[],total:0};
  cast.outcome={rows,shared};
  const aura=near(cast,token,movement);
  const through=movement && areaEntry(plan,token,movement);
  for (const [where,start,limit] of [[aura,-1,0],[through,ref.broken,7]]) {
    if (!where) continue;
    const actor=token.document.actor;
    if (!['character','npc'].includes(actor.type)) continue;
    const entry={token,actor,body:where};
    for (let n=start;n<limit;n++) {
      if (isDead(ctx,entry.actor)) break;
      env.check(entry);
      const row=await color(ctx,env,cast,entry,n,resolve);
      rows.push(row);
      if (row.needsReview) throw Error('虹光法墙的豁免回执缺失，后续墙层请 GM 核对');
    }
  }
  return cast.outcome;
}

export async function violetTurn(ctx,env,source,check) {
  const combat=ctx.game.combat;
  for (const token of ctx.canvas.tokens.placeables) {
    const actor=token.document.actor;
    if (!actor || token.isPreview) continue;
    for (const e of effectsOf(actor)) {
      const info=conditionOf(e);
      if (!info?.violet || info.combat!==combat.id || info.source!==source?.id || e.disabled || e.isSuppressed) continue;
      const ref=conditionSource(e);
      const guard=()=>{
        check();
        if (!ref || ref.source!==source || ref.target!==token || ref.actor!==actor || ref.combat!==combat ||
            ref.cast!==info.cast || ref.version!==e._stats?.modifiedTime || !e.statuses.has('blinded') ||
            e.origin!==ref.item.uuid || ref.item.actor?.items?.get(ref.item.id)!==ref.item ||
            ref.revision!==ref.item._stats?.modifiedTime || actor.effects.get(e.id)!==e) stale();
      };
      guard();
      const save={ability:'wis',dc:ref.dc,onSave:'none'};
      const plan=savePlan(actor,{save,item:ref.item},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
      const result=await rollSave(actor,plan,ctx,guard);
      guard();
      await removeConditions(actor,[e],guard);
      const note='紫光 · '+result.label+'，解除目盲'+(result.success?'':'，请 GM 选择并处理异界传送');
      await env.post({whisper:[ctx.game.user.id],speaker:{scene:combat.scene?.id??combat.scene,token:token.id},
        content:note,rolls:[result.original,result.roll,result.bonus].filter(Boolean)});
      if (!result.success) env.areas.flagReview(combat,ctx.canvas.scene,note);
    }
  }
}
