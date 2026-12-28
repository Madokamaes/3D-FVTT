import { wizardCard } from './class-wizard-school.js';
import { gameRules, waterSurface } from './combat-rulings.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { feet, attackCover } from './basic-attack-rules.js';
import { collisionTest, poseStamp } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { activeBuff } from './class-buffs.js';
import { auraAt } from './class-auras.js';
import { supernatural } from './class-oath-rules.js';
import { dropTrait } from './class-features.js';
import { endFocus } from './spell-damage.js';
import { position } from './combat-reach.js';

const gas='gaseous-form',feign='feign-death',walk='water-walk';
const check=(v,message='目标、法术效果或当前场景发生变化，请 GM 核对')=>{if (!v) throw Error(message);};
const types=new Set(['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing',
  'poison','psychic','radiant','slashing','thunder']);
const speeds=['walk','climb','burrow','swim','fly'];

export function checkPreparation(ctx,actor,id) {
  if (![gas,feign,walk,'alter-self'].includes(id)) return;
  const movement=actor.system.attributes.movement;
  check(movement && feet(movement.units || ctx.canvas.scene.grid.units)>0,'无法确认目标移动单位');
  if (id===feign || id===gas) {
    check(actor.system.attributes.hp.value>0 && !actor.statuses.has('dead') &&
      !activeBuff(ctx,actor,id===gas?feign:gas),'仅限有生命且形态相容的自愿目标');
    if (id===feign) check(!['blinded','incapacitated'].some(k=>actor.system.traits.ci?.value?.has(k)),
      '假死术涉及状态免疫，请 GM 核对');
  }
  if (id==='alter-self') check(Number.isFinite(movement.walk) && movement.walk>0,'无法确认步行速度');
}
export function prepareForm(actor,id,unit,changes,statuses,row) {
  const movement=actor.system.attributes.movement;
  const speed=(key,n)=>changes.push({key:'system.attributes.movement.'+key,mode:5,value:String(n),priority:90});
  if (id==='alter-self') {
    speed('swim',movement.walk);
    row.effects.push('水生适应，游泳速度等于步行速度，可在水下呼吸');
  }
  if (id===feign || id===gas) {
    const ratio=feet(movement.units) || unit;
    for (const k of speeds) speed(k,id===gas && k==='fly'?10/ratio:0);
    if (id===gas) {
      changes.push({key:'system.attributes.movement.hover',mode:5,value:'true',priority:90});
      row.effects.push('仅能飞行 10 尺，不能攻击、施法、说话或操作物品，0 生命结束');
    } else {
      statuses.push('incapacitated','blinded');
      row.effects.push('看似死亡，仍为活物，疾病与毒素暂停请 GM 核对');
    }
  }
  if (id===walk) row.effects.push('可在液面上步行。高温伤害与地形请 GM 核对');
}

// Only alter the native, already calculated parts of this one damage call.
// Neither the actor's other resistances nor their bypass properties change.
export function formResistance(ctx,actor,origin,attack) {
  const cloud=activeBuff(ctx,actor,gas), asleep=activeBuff(ctx,actor,feign);
  const spell=origin?.type==='spell', targets=spell && ctx.canvas?.tokens?.placeables?.filter(t=>!t.isPreview && t.document.actor===actor);
  const ward=spell && wizardCard(actor,'resistance') || targets?.length===1 && auraAt(ctx,targets[0],'aura-of-warding');
  const tough=attack && !spell && supernatural(actor,ctx.game);
  if (!cloud && !asleep && !ward && !tough) return;
  return (damages,options)=>{
    if (options.ignore===true || options.ignore?.resistance===true || !Number.isFinite(damages.amount)) return;
    const vapor=cloud && activeBuff(ctx,actor,gas)===cloud;
    const still=asleep && activeBuff(ctx,actor,feign)===asleep;
    let changed=false;
    for (const d of damages) {
      if (!types.has(d.type) || !(d.value>0) || !d.active || d.active.resistance || d.active.immunity ||
        d.active.threshold || options.ignore?.resistance?.has?.(d.type) || options.downgrade===true ||
        options.downgrade?.has?.(d.type) || !(ward || still && d.type!=='psychic' ||
        (vapor || tough && ['piercing','slashing','bludgeoning'].includes(d.type)) &&
        d.properties instanceof Set && !d.properties.has('mgc'))) continue;
      d.value/=2;
      d.active.resistance=true;
      d.active.multiplier=(d.active.multiplier??1)/2;
      changed=true;
    }
    if (!changed) return;
    damages.amount=Math.trunc(damages.reduce((n,d)=>n+(d.type==='temphp'?0:d.value),0))||0;
    if (damages.amount>0 && damages.amount<actor.system.attributes.hp.dt && !options.ignore?.threshold) {
      damages.amount=0;
      for (const d of damages) {d.value=0;Object.assign(d.active,{threshold:true,multiplier:0});}
    }
  };
}

export async function dissipate(ctx,actor,guard) {
  if (!(actor?.system?.attributes?.hp?.value<=0)) return;
  const r=activeBuff(ctx,actor,gas);
  if (!r) return;
  guard();
  await endFocus(r.caster,r.focus.id);
  guard();
  if (actor.effects.get(r.e.id)===r.e) await dropTrait(r.e,guard);
}

export function stealthVeil(ctx,actor) {
  const r=activeBuff(ctx,actor,'pass-without-trace');
  if (!r) return false;
  const {token,source,combat}=r,{canvas}=ctx;
  if (canvas?.tokens?.get(token.id)!==token || canvas.tokens.get(source.id)!==source ||
    token.document.actor!==actor || source.document.actor!==r.caster ||
    spellRestriction(actor,combat,'banished') || spellRestriction(r.caster,combat,'banished')) return false;
  if (source===token) return true;
  if (spellRestriction(actor,combat,'sealed') || spellRestriction(r.caster,combat,'sealed')) return false;
  const g=measureAttackDistance({actionType:'rsak'},source,token,canvas.scene), {grid}=canvas.scene;
  return !!g && g.distance*feet(grid.units)<=30+1e-6 && attackCover(g,grid,collisionTest(ctx))!==Infinity;
}

// GM supplied water level for a single flat body of water. There is no
// terrain classifier in TokenDocument and an arbitrary elevation isn't water.
export async function waterLevel(ctx,entries) {
  if (!activeGM(ctx.game)) return;
  if (gameRules(ctx)) {
    const surface=waterSurface(ctx.canvas.scene,entries.map(e=>e.token.document));
    if (surface!==undefined) return surface;
  }
  const result=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'水上行走 · GM 核对'},rejectClose:false,
    content:'<p>确认所有目标正浸没在同一平坦液面下。填写本场景的液面高程。由各目标每轮在自己回合选择上浮，GM 逐段确认净空。</p>'+
      '<input type="number" name="surface" required step="any">',
    ok:{label:'确认液面',callback:(_,b)=>b.form.elements.surface.valueAsNumber}});
  if (result==null || result===false) return;
  check(Number.isFinite(result) && entries.every(t=>position(t.token).elevation<result),'请选择高于所有目标的有效液面');
  return result;
}
export function prepareChoices(ctx,turn,timers,list) {
  if (!activeGM(ctx.game)) return;
  for (const r of timers.values()) if (r.id===feign && r.caster===turn.actor && r.source===turn.source &&
    r.combat===turn.combat && activeBuff(ctx,r.actor,feign)===r && r.item===turn.actor.items.get(r.item.id)) {
    list.push({key:'dismiss-feign-death',target:'ally',price:'action',title:'触及解除假死术',range:5,
      receipt:r.e.id,disabled:turn.action?'本回合动作已用':'',long:{follow:true,preparation:r},
      detail:'选择自己施加假死术的原目标，提前结束假死效果'});
  }
  const r=activeBuff(ctx,turn.actor,walk);
  if (r && r.combat===turn.combat && r.token===turn.source && r.lastRise!==turn.combat.round &&
    r.surface>position(r.token).elevation && !r.arrived)
    list.push({key:'water-walk-rise',target:'self',price:'free',title:'水上行走 · 上浮',range:0,
      receipt:r.e.id,long:{follow:true,preparation:r},detail:'限浸没目标，每轮最多上浮 60 尺，到达液面停止'});
}

export function preparedAction(ctx,turn,action,target) {
  const r=action.long.preparation, doc=target.document, rise=r.id===walk;
  const verify=()=>{
    check(activeGM(ctx.game) && ctx.game.user===r.gm && ctx.game.combat===r.combat &&
      r.token===target && ctx.canvas.tokens.get(doc.id)===target && doc.actor===r.actor &&
      activeBuff(ctx,r.actor,r.id)===r && !doc.hidden && !doc.isSecret && doc.parent===ctx.canvas.scene);
    if (rise) check(r.actor===turn.actor && !r.arrived && r.lastRise!==turn.combat.round && doc.isOwner &&
      !spellRestriction(r.actor,r.combat,'sealed') && !spellRestriction(r.actor,r.combat,'banished') &&
      typeof doc.move==='function' && !['pending','paused'].includes(doc.movement?.state) && r.surface>position(target).elevation);
    else check(r.id===feign && turn.actor===r.caster && !turn.action);
  };
  verify();
  return {action,target,patch:rise?{}:{action:'other'},async run(env,guard){
    guard();verify();
    if (!rise) {
      await dropTrait(r.e,guard);
      return {hits:[{token:target,row:{effects:['已解除假死术']}}]};
    }
    const pose=poseStamp(target), {x,y,elevation:start}=position(target), scale=feet(ctx.canvas.scene.grid.units);
    const elevation=Math.min(r.surface,start+60/scale);
    check(scale>0 && Number.isFinite(elevation) && elevation>start);
    const yes=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:action.title},defaultYes:false,rejectClose:false,
      content:'<p>确认仍在原液面下，从高程 '+start+' 垂直上浮至 '+elevation+' 的路径、楼层、墙体、法术和占位均允许通行。</p>'});
    guard();verify();
    if (!yes) return {hits:[],audit:['已取消上浮']};
    check(poseStamp(target)===pose);
    r.lastRise=turn.combat.round;
    const moved=await doc.move({x,y,elevation,action:'displace',snapped:false,explicit:true,checkpoint:true},
      {method:'api',autoRotate:false,showRuler:false});
    guard();
    const after=position(target);
    check(moved===true && after.x===x && after.y===y && after.elevation===elevation &&
      doc.actor===r.actor && ctx.canvas.tokens.get(doc.id)===target,'未确认上浮结果，请 GM 核对高程和本轮上浮次数');
    r.arrived=elevation===r.surface;
    return {hits:[],audit:[r.arrived?'已到达液面':'已上浮 60 尺，下回合可继续']};
  }};
}
