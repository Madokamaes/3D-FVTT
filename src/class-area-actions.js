import { spellRestriction } from './combat-resources.js';
import { collisionTest, poseStamp, obscured } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { dropTrait,grantTrait } from './class-features.js';
import { saveRolls } from './class-inspiration.js';
import { combatRoll } from './combat-impact.js';
import { savePlan, saveMultiplier, rollSave } from './spell-saves.js';
import { resolveDamage } from './spell-damage.js';
import { confirmSpells } from './spell-results.js';
import { spellVolume, volumeContact, spellBody, bodyCenter } from './spell-volume.js';
import { prone,pushAway } from './combat-tactics.js';
import { rewardDefeat } from './class-defeat.js';
import { armament } from './armament-state.js';
import { freeMovement } from './spell-protection.js';

const valid=(v,message='范围、目标或来源已变化，请 GM 核对')=>{if (!v) throw Error(message);};
const shapes={
  flame:['火线','line','dex','4d8','fire',15],ice:['寒风锥','cone','con','4d6','cold',15],
  stone:['震地','sphere','dex',null,null,15],wind:['清风风暴','cube','con','2d10','bludgeoning',60]
};
export function elementChoices(ctx,turn) {
  const list=[];
  for (const [form,[title,kind,ability,formula,type,range]] of Object.entries(shapes)) {
    const key='investiture-of-'+form,r=armament(ctx.game,turn.actor,key);
    if (!r) continue;
    const a=[...r.item.system.activities.values()].find(a=>a.type==='save');
    const dc=a?.save?.dc?.value;
    if (!Number.isSafeInteger(dc) || !(dc>0)) continue;
    list.push({key,item:r.item,e:r.e,title:r.item.name.replace(/\s*[a-zA-Z].*$/,'')+' · '+title,price:'action',form,
      detail:form==='stone'?'15 尺内同层地面敏捷豁免，失败倒地':'指定方向或中心 · '+formula+'，成功半伤',
      target:form==='stone'?'self':'enemy',range,kind,formula,type,ability,dc,disabled:turn.action?'动作已用':''});
  }
  return list;
}

export function burstTargets(ctx,turn,target,action) {
  const {scene,source,actor}=turn,{grid}=scene,unit=feet(grid.units);
  const at=bodyCenter(spellBody(source,grid)),dest=bodyCenter(spellBody(target,grid));
  const dx=dest.x-at.x,dy=dest.y-at.y,wind=action.form==='wind',stone=action.form==='stone';
  const point=wind?dest:{...at,direction:Math.atan2(dy,dx)*180/Math.PI,
    pitch:Math.atan2(dest.elevation-at.elevation,Math.hypot(dx,dy)*grid.distance/grid.size)*180/Math.PI};
  if (wind) valid(!actor.statuses.has('blinded') && !obscured(scene,at,actor.statuses) &&
    !obscured(scene,dest,target.document.actor.statuses),'风暴中心必须可见');
  const shape=spellVolume({kind:action.kind??(action.explode?'sphere':'cone'),size:(action.explode?20:action.breathRange??15)/unit,
    ...(action.kind==='line'?{width:5/unit}:{}),centered:wind},point,grid);
  valid(shape);
  const wall=collisionTest(ctx),out=[],seen=new Set(),stat=actor.system.abilities.int;
  const dc=action.dc??stat.dc??8+stat.mod+actor.system.attributes.prof;
  valid(Number.isInteger(dc));
  const drawn=ctx.canvas.tokens.placeables;
  if (ctx.game.user.isGM) valid([...scene.tokens.values()].every(d=>!d.actorId || d.actor && drawn.some(t=>t.document===d)));
  for (const token of drawn) {
    const d=token.document,a=d.actor;
    if (token.isPreview || !a || !action.explode && !wind && token===source || a.statuses?.has('dead') ||
        !['character','npc'].includes(a.type) || spellRestriction(a,turn.combat,'banished') ||
        token!==source && (spellRestriction(a,turn.combat,'sealed') || spellRestriction(actor,turn.combat,'sealed'))) continue;
    if (!ctx.game.user.isGM && token!==target) continue;
    if (stone && (Math.abs(source.document.elevation-d.elevation)>1e-5 || a.statuses.has('flying'))) continue;
    if ((token!==source || wind) && !volumeContact(shape,spellBody(token,grid),grid,wall)?.hit) continue;
    valid(!seen.has(a) && !['pending','paused'].includes(d.movement?.state));
    seen.add(a);
    const origin=wind?target:source;
    const gap=measureAttackDistance({actionType:'rsak'},origin,token,scene);
    const cover=origin===token?0:attackCover(gap,grid,wall);
    if (cover===Infinity) continue;
    out.push({token,actor:a,pose:poseStamp(token),plan:savePlan(a,{magical:true,item:action.form?action.item:null,
      save:{ability:action.ability??'dex',dc,onSave:stone?'none':'half'}},cover,ctx.CONFIG??globalThis.CONFIG,0,ctx.game)});
  }
  valid(stone || out.some(e=>e.token===target),'请指定范围内的目标');
  return out.sort((a,b)=>Number(a.token===source)-Number(b.token===source));
}

export async function resolveBurst(ctx,turn,action,entries,env,guard,request,rolls,hits) {
  const check=()=>{
    guard();
    for (const e of entries) valid(ctx.canvas.tokens.get(e.token.id)===e.token && e.actor===e.token.document.actor &&
      poseStamp(e.token)===e.pose);
  };
  check();
  if (action.explode) await dropTrait(action.gun,guard);
  const type=action.type??(action.explode?'force':'fire');
  const roll=action.form==='stone'?null:await combatRoll(ctx,action.formula??(action.explode?3:action.dice)+'d8',type);
  if (roll) rolls.push(roll);
  const rows=[];
  for (const entry of entries) {
    check();
    const save=await rollSave(entry.actor,entry.plan,ctx,check);
    rolls.push(...saveRolls(save));
    rows.push({entry,save,multiplier:saveMultiplier(entry.plan,save.success)});
  }
  const friendly=entries.some(({token:t})=>turn.source.document.disposition*t.document.disposition!==-1 ||
    t.document.hidden || t.document.isSecret || unseen(t.document.actor.statuses));
  const apply=!friendly && ctx.game.settings.get(ID,'basicAttacks')==='auto' ||
    await (env.approve??confirmSpells)(roll?.total??0,rows);
  const push=[];
  for (const {entry,save,multiplier} of rows) {
    check();
    const {token,actor}=entry,row={save,effects:[]};
    if (apply && roll) {
      row.damage=[{value:roll.total,type,properties:new Set(['mgc'])}];row.total=roll.total;
      await resolveDamage(ctx,env.hooks,actor,row,check,multiplier);
      rolls.push(...row.focusRolls??[]);
      if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,request,check);
    }
    if (!apply) row.effects.push('GM 未应用');
    else if (!save.success && !row.dropped) {
      if (action.form==='stone') row.effects.push(await prone(actor,check));
      if (action.form==='ice' && !freeMovement(ctx,actor)) {
        await grantTrait(turn,actor,'ice-gust','寒冰赋权 · 速度减半',
          {item:action.item,rounds:1,statuses:[ID+'-half-speed']},check);
        row.effects.push('至施法者下回合开始速度减半');
      }
      if (action.form==='wind' && ['tiny','sm','med','lg','large'].includes(actor.system.traits?.size))
        push.push({entry,row});
    }
    hits.push({token,row});
  }
  for (const {entry,row} of push) {
    check();
    if (entry.token===action.center) row.effects.push('风暴中心 · 推动方向请 GM 裁定');
    else {
      row.effects.push(await pushAway(ctx,env,action.center,entry.token,10,check));
      entry.pose=poseStamp(entry.token);
    }
  }
}

export function planElement(ctx,turn,action,target,request) {
  const list=burstTargets(ctx,turn,target,action);
  return {action,target,patch:{action:'other'},async run(env,guard) {
    guard();
    const live=armament(ctx.game,turn.actor,action.key);
    valid(live?.e===action.e && live.item===action.item,'赋权或专注已经结束');
    const rolls=[],hits=[];
    await resolveBurst(ctx,turn,{...action,center:target},list,env,guard,request,rolls,hits);
    if (!hits.length) hits.push({token:target,row:{effects:['未影响生物']}});
    return {rolls,hits};
  }};
}
