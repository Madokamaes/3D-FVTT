import { ATTACK_MODULE as ID, collisionTest, obscured, poseStamp, prepareAttack } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { activeGM, combatantFor, recordFor } from './combat-resources.js';
import { canSeeToken } from './combat-reach.js';
import { measureAttackDistance, pointDistance } from './continuous-range.js';
import { bodyCenter, collisionPoint,spellBody } from './spell-volume.js';
import { dropTrait, grantTrait, trait } from './class-features.js';
import { supported } from './class-smite-cards.js';
import { spiritualId } from './class-spiritual-weapon-card.js';
import { readSpell } from './spell-activity.js';
import { prepareSpellDamage } from './spell-damage.js';
import { directResults } from './class-spell-results.js';
import { confirmSpells } from './spell-results.js';

const issued=new WeakMap(), axes=['x','y','elevation'];
const stale=()=>{throw Error('灵体武器的来源、位置或持续时间已改变，请 GM 核对');};
const same=(a,b)=>axes.every(k=>Number.isFinite(a?.[k]) && a[k]===b?.[k]);

// The GM derives both points from the current scene. No location supplied
// by a player is ever used as a weapon origin or accepted as a movement.
function path(ctx,turn,target,start,maximum,execute,crossBarrier) {
  const {source,actor,scene}=turn, {grid}=scene, scale=feet(grid.units);
  if (!canSeeToken(target) || target.document.disposition===-2) throw Error('请选择可见的灵体武器目标');
  const g=measureAttackDistance({actionType:'rsak'},source,target,scene), collision=collisionTest(ctx);
  if (!g || actor.statuses.has('blinded') || obscured(scene,g.origin,actor.statuses) ||
      execute && (unseen(target.document.actor.statuses) || obscured(scene,g.dest,target.document.actor.statuses)) ||
      attackCover(g,grid,collision)===Infinity) throw Error('施法者看不见灵体武器的目标');
  const from=start??bodyCenter(g.origin), to=bodyCenter(g.dest);
  const distance=pointDistance(from,to,grid)*scale;
  if (!Number.isFinite(distance) || !Number.isFinite(maximum) || maximum<0 || distance>maximum+5.00001)
    throw Error(start?'移动 '+maximum+' 尺后仍无法触及目标':'超出灵体武器的召唤及触及距离');
  const travel=start?Math.max(0,distance-5):Math.min(maximum,distance);
  const ratio=distance?travel/distance:0;
  const point=Object.fromEntries(axes.map(k=>[k,from[k]+ratio*(to[k]-from[k])]));
  if (travel>0 && !crossBarrier && collision(collisionPoint(from),collisionPoint(point))!==false ||
      distance>travel && collision(collisionPoint(point),collisionPoint(to))!==false)
    throw Error('灵体武器直线路径受阻，绕行请 GM 处理');
  return {g,point,travel};
}

// Place one object for the entire activation, including two different targets.
// Use physical feet here. Canvas X/Y are pixels and elevation is in scene units.
export function sharedWeaponPoint(ctx,turn,spell,entries,{execute=false}={}) {
  const {grid}=turn.scene, unit=feet(grid.units),pixel=grid.distance*unit/grid.size;
  const measure=p=>[p.x*pixel,p.y*pixel,p.elevation*unit];
  const toScene=([x,y,z])=>({x:x/pixel,y:y/pixel,elevation:z/unit});
  const diff=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b,k)=>a.map((v,i)=>v+k*b[i]);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const normalize=v=>v.map(x=>x/(Math.hypot(...v)||1));
  const dist=(a,b)=>Math.hypot(...diff(a,b));
  const source=bodyCenter(spellBody(turn.source,grid)),from=measure(spell.weaponPoint??source);
  const max=spell.weaponPoint?spell.travel:spell.shape.range*unit-5;
  const targets=entries.map(e=>measure(bodyCenter(e.body))),[a,b=a]=targets;
  const mid=add(a,diff(b,a),.5),axis=normalize(diff(b,a)),r2=25-dist(mid,a)**2;
  if (entries.length>2 || r2<-.00001) throw Error('两次攻击须共用一个能触及所有目标的空位');
  const candidates=[from,mid],radius=Math.sqrt(Math.max(0,r2));
  const project=d=>add(mid,normalize(add(d,axis,-dot(d,axis))),radius);
  candidates.push(project(diff(from,mid)));
  for (let n=0;n<16;n++) candidates.push(project([Math.cos(n*Math.PI/8),Math.sin(n*Math.PI/8),0]));
  candidates.push(project([0,0,1]),project([0,0,-1]));
  const bodies=ctx.canvas.tokens.placeables.filter(t=>t.document.actor && !t.isPreview && (execute||canSeeToken(t)))
    .map(t=>spellBody(t,grid));
  const collision=collisionTest(ctx),dims=ctx.canvas.dimensions??turn.scene.dimensions;
  for (const p of candidates.sort((p,q)=>dist(p,from)-dist(q,from))) {
    if (dist(p,from)>max+.00001 || targets.some(t=>dist(t,p)>5.00001)) continue;
    const point=toScene(p);
    if (point.x<dims.sceneX || point.y<dims.sceneY || point.x>=dims.sceneX+dims.sceneWidth ||
      point.y>=dims.sceneY+dims.sceneHeight || point.elevation<Math.min(...entries.map(e=>e.body.elevation))) continue;
    if (bodies.some(v=>Math.abs(v.x-point.x)*pixel<v.width*unit/2-.00001 &&
        Math.abs(v.y-point.y)*pixel<v.depth*unit/2-.00001 && point.elevation>=v.elevation && point.elevation<v.top)) continue;
    if (collision(collisionPoint(source),collisionPoint(point))!==false ||
      spell.weaponPoint && !spell.crossBarrier && collision(collisionPoint(spell.weaponPoint),collisionPoint(point))!==false ||
      targets.some(t=>collision(collisionPoint(point),collisionPoint(toScene(t)))!==false)) continue;
    return point;
  }
  throw Error('请改选目标，未找到可见且能触及所有目标的共同空位');
}

export function spiritualAttack(ctx,turn,spell,target,options={}) {
  const unit=feet(turn.scene.grid.units), activity=spell.scaled;
  const {g,point,travel}=path(ctx,turn,target,spell.commonPoint??spell.weaponPoint,
    spell.commonPoint?0:spell.weaponPoint?spell.travel??20:spell.shape.range*unit-5,options.execute,spell.crossBarrier);
  // Cover originates at the weapon. Prone, critical range and other
  // attacker-dependent effects still use the caster-to-creature distance.
  const origin={...point,top:point.elevation,width:0,depth:0};
  const spellRange={...g,origin,distance:g.distance*unit,normal:5,max:5,ranged:false,extension:0,far:false,hit:0,outside:false};
  const plan=prepareAttack(ctx,turn,{activity,item:activity.item,spellRange,sorcery:spell.sorcery},target,options);
  return {...plan,spellAttack:true,anchor:point,travel};
}

function marker(actor) {
  const list=[...actor.effects.values()].filter(e=>trait(e)?.key===spiritualId);
  if (list.length>1) stale();
  return list[0];
}

function proof(ctx,turn,e) {
  const {actor,combat,scene,source,current}=turn, r=issued.get(e), m=trait(e);
  if (!r || !activeGM(ctx.game) || !supported(ctx) || ctx.game.user!==r.gm ||
      !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')) ||
      !combat.started || ctx.game.combat!==combat || combat!==r.combat || combatantFor(ctx,source)!==current ||
      current!==r.current || current.defeated || scene!==r.scene || ctx.canvas.scene!==scene ||
      ctx.canvas.tokens.get(source.id)!==source || source!==r.source || actor!==source.document.actor ||
      actor.items.get(r.item.id)!==r.item || r.item.actor!==actor || r.item._stats?.modifiedTime!==r.version ||
      actor.effects.get(e.id)!==e || e.parent!==actor || e.disabled || e.transfer || e.isSuppressed ||
      e.statuses?.size || e.changes?.length || e.origin!==r.item.uuid || e._stats?.modifiedTime!==r.revision ||
      m?.key!==spiritualId || m.cast!==r.cast || m.source!==source.id || m.combat!==combat.id ||
      m.level!==r.level || m.start!==r.start || m.rounds!==r.rounds || m.end || m.focus ||
      combat.round<r.start || combat.round>=r.start+r.rounds || !same(m.point,r.point)) stale();
  return r;
}

export function checkSpiritual(ctx,turn) {
  const e=marker(turn.actor);
  if (e) proof(ctx,turn,e);
  return e;
}

export async function summonWeapon(ctx,cast,attack,check) {
  const {turn,spell,id}=cast, {actor,combat,source,current,scene}=turn, {item}=spell;
  const old=checkSpiritual(ctx,turn), level=spell.cost.level, point={...attack.anchor}, rounds=spell.when.rounds;
  if (!id || !same(point,point) || !spell.spiritualWeapon || !activeGM(ctx.game)) stale();
  if (old) await dropTrait(old,check);
  const e=await grantTrait(turn,actor,spiritualId,'灵体武器',{item,rounds,data:{cast:id,level,point}},check);
  issued.set(e,{gm:ctx.game.user,combat,source,current,scene,item,version:item._stats?.modifiedTime,
    revision:e._stats?.modifiedTime,cast:id,level,start:combat.round,rounds,point:{...point}});
  proof(ctx,turn,e);
  return '灵体武器已召唤 · '+rounds+' 轮 · 后续用附赠动作移动及攻击';
}

export function weaponTactic(ctx,turn) {
  let e;
  try {e=marker(turn.actor);} catch {return;}
  const m=trait(e);
  if (!m || m.source!==turn.source.id || m.combat!==turn.combat.id || !same(m.point,m.point)) return;
  let disabled=turn.bonus?'附赠动作已用':'';
  if (activeGM(ctx.game)) try {proof(ctx,turn,e);} catch (error) {disabled=error.message;}
  return {key:'spiritual-weapon-strike',title:'灵体武器 · 移动并攻击',price:'bonus',target:'enemy',
    receipt:e.id,disabled,detail:'从武器当前位置直线移动至多 20 尺，攻击 5 尺内的敌人，不再消耗环位',
    checkReach:target=>path(ctx,turn,target,m.point,20,false)};
}

export function planWeapon(ctx,turn,request,user,action,target) {
  const e=checkSpiritual(ctx,turn);
  if (!e || request.item!==e.id || turn.bonus) stale();
  const r=issued.get(e), {item,level,point}=r, actor=target.document.actor;
  const activity=item.system.activities.get('dnd5eactivity000');
  const spell={...readSpell(ctx,turn,activity,undefined,level),weaponPoint:point};
  if (!spell.spiritualWeapon) stale();
  const attack=spiritualAttack(ctx,turn,spell,target,{execute:true,user});
  if (attack.reason) throw Error(attack.reason);
  const damageConfig=prepareSpellDamage(spell,ctx,true), patch={bonus:true};
  return {action,target,patch,async run(env,guard) {
    const check=()=>{
      guard();
      if (checkSpiritual(ctx,turn)!==e || ctx.canvas.tokens.get(target.id)!==target ||
          target.document.actor!==actor || poseStamp(turn.source)!==request.actor ||
          poseStamp(target)!==request.position) stale();
    };
    check();
    if (!same(point,attack.anchor)) {
      await e.update({['flags.'+ID+'.technique.point']:{...attack.anchor}});
      r.revision=e._stats?.modifiedTime;
      r.point={...attack.anchor};
      check();
    }
    const id=recordFor(turn.combat,turn.current).id, entry={token:target,actor};
    const cast={id,turn,spell,request:{...request,user:user.id},plan:{targets:[entry]},damageConfig,continuation:true};
    const {rows}=await directResults(ctx,cast,[entry],{...env,check,approve:env.approve??confirmSpells});
    const [row]=rows;
    if (!row?.complete || row.needsReview || typeof row.hit!=='boolean') stale();
    Object.assign(patch,cast.riderPayment,env.reactions.counterPayment?.(turn,id));
    (row.effects??=[]).push('灵体武器移动 '+Number(attack.travel.toFixed(2))+' 尺');
    return {rolls:[...row.rolls??[],...row.focusRolls??[]],hits:[{token:target,row}]};
  }};
}
