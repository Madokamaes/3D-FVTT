import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { canSeeToken } from '../combat-reach.js';
import { silenced,tokenResources } from '../combat-resources.js';
import { spellCost } from '../spell-activity.js';
import { spellBody } from '../spell-volume.js';
import { planSpell,targetStamp } from '../spell-targets.js';
import { conditionData,conditionOf,conditionSource,concentrationOf,effectsOf,removeConditions } from '../spell-effects.js';
import { resolveTargets,reportCast } from '../spell-results.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { saveRolls } from '../class-inspiration.js';
import { cleanActivity } from './authored-activity.js';
import { chooseBodies } from './zone-cycles.js';
import { offensiveAction } from './pacification.js';
import { authority,check,confirm,directedCard } from './directed-cards.js';
import { directionFor } from './directed-motion.js';

const id='compulsion';
export function planCompulsion(ctx,turn,card,request,user) {
  const a=card.activity,item=a.item,cost=spellCost(a,request.slot,ctx.game),dc=a.save.dc.value;
  const spell={id,item,activity:a,scaled:cleanActivity(a),cost,modern:false,concentration:true,
    shape:{kind:'token',range:30/feet(turn.scene.grid.units)},save:{ability:'wis',dc,onSave:'none'},
    statuses:[{status:'compelled'}],when:{rounds:10,initial:true}};
  const base=()=>{
    authority(ctx,turn,user);
    check(turn.actor.items.get(item.id)===item && directedCard(ctx.game,a) && !silenced(turn.actor) && a.save.dc.value===dc);
  };
  const aim=t=>{
    if (!canSeeToken(t) || t===turn.source || !t.document?.actor || t.document.actor.statuses?.has('deafened') ||
        silenced(t.document.actor) || !turn.combat.turns.some(c=>c.tokenId===t.id && !c.defeated)) return;
    const plan=planSpell(ctx,turn,spell,{target:t.id},{execute:true,user});
    if (!plan.reason && plan.targets[0] && !plan.targets[0].nullified) return plan.targets[0];
  };
  let chosen;
  const verify=()=>{
    base();check(chosen?.length);
    chosen=chosen.map(e=>{
      const fresh=aim(e.token);
      check(fresh && fresh.actor===e.actor && fresh.body.x===e.body.x && fresh.body.y===e.body.y &&
        fresh.body.elevation===e.body.elevation && targetStamp(fresh)===targetStamp(e));
      return fresh;
    });
  };
  base();
  return {verify,async approve(){
    base();
    const all=ctx.canvas.tokens.placeables.map(aim).filter(Boolean);
    check(all.length>0 && all.length<=64,'未找到 30 尺内能听到施法者的可见参战者');
    chosen=await chooseBodies(ctx,'强迫术','勾选能听见你且要影响的生物。免疫魅惑者自动通过。',all,64,base);
    check(new Set(chosen.map(e=>e.actor)).size===chosen.length,'同一角色只能选择一次');
    return !!chosen.length;
  },async run(env,cast,guard,result) {
    guard();verify();
    const part={...cast,spell,plan:{targets:chosen},conditions:await conditionData(ctx,spell)};
    const checkLive=e=>{
      guard();base();
      if (e) check(ctx.canvas.tokens.get(e.token.id)===e.token && e.actor===e.token.document.actor);
    };
    const outcome=await resolveTargets(ctx,part,chosen,{...env,check:checkLive});
    await reportCast(ctx,part,outcome,env.post,{privateOnly:true});
    check(!outcome.rows.some(r=>r.needsReview),'需要核对强迫术豁免');
    await offensiveAction(ctx,turn,chosen.map(e=>e.token),guard,false);
    result.audit.push('可使用附赠动作指定水平方向。请 GM 核对安全路线和正常借机攻击。');
    return result;
  }};
}

function affected(ctx,t) {
  return effectsOf(t.document.actor).filter(e=>{
    const info=conditionOf(e),p=conditionSource(e);
    return info?.compelled && info.combat===ctx.game.combat.id && p?.spell===id && p.cast===info.cast &&
      p.target===t && p.actor===t.document.actor && p.item.actor===p.source.document.actor &&
      p.focus===p.item.actor.effects.get(info.focus) && p.focus?.uuid===e.origin && concentrationOf(p.focus)?.cast===info.cast &&
      !p.focus.disabled && !p.focus.isSuppressed && p.version===e._stats?.modifiedTime && !e.disabled && !e.isSuppressed &&
      p.item.actor.items.get(p.item.id)===p.item && !e.changes?.length && !e.statuses?.size;
  });
}
const attempted=new WeakMap();
const pending=(ctx,token)=>{
  const all=affected(ctx,token).map(e=>({e,dir:directionFor(ctx.game.combat,token.document,e)}))
    .filter(r=>r.dir && attempted.get(r.e)!==r.dir.key);
  return all.length===1 && all[0];
};

export function compulsionActions(ctx,turn) {
  const list=[],seen=new Set();
  const focus=effectsOf(turn.actor).some(e=>concentrationOf(e)?.source===turn.source.id &&
    concentrationOf(e)?.combat===turn.combat.id && !e.disabled && !e.isSuppressed);
  const source=focus && [...turn.actor.items.values()].some(i=>i.type==='spell' && i.system.identifier===id);
  for (const t of source?ctx.canvas.tokens.placeables:[]) {
    if (t.isPreview || !t.document.actor || t.document.parent!==turn.scene) continue;
    for (const e of affected(ctx,t)) {
      const p=conditionSource(e);
      if (p.source!==turn.source || seen.has(p.cast)) continue;
      seen.add(p.cast);
      list.push({key:'steer-compulsion',receipt:p.cast,price:'bonus',target:'self',title:'强迫术 · 指定方向',
        detail:'以自身为起点，点选一个水平方向。受术者在下回合尽量沿该方向安全移动。',disabled:turn.bonus?'附赠动作已用':'',
        long:{follow:true,directed:true,p,points:[{name:'强迫方向',range:0}]}});
    }
  }
  const r=turn.combat.flags?.[ID]?.steering && pending(ctx,turn.source);
  if (r) list.push({key:'finish-compulsion',receipt:r.e.id,price:'free',target:'self',title:'强迫术 · 移动后重试豁免',
    detail:'在完成本回合安全移动后，由主 GM 核对并重试感知豁免',long:{follow:true,directed:true,r}});
  return list;
}

async function retry(ctx,token,r,guard) {
  const {e,dir}=r,p=conditionSource(e),actor=token.document.actor;
  const live=()=>{guard();check(affected(ctx,token).includes(e));};
  live();
  check(attempted.get(e)!==dir.key);
  attempted.set(e,dir.key);
  const roll=await rollSave(actor,savePlan(actor,{item:p.item,id,save:{ability:'wis',dc:p.dc,onSave:'none'},
    statuses:[{status:'compelled'}]},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game),ctx,live);
  live();
  if (roll.success) await removeConditions(actor,[e],live);
  return {rolls:saveRolls(roll),audit:['强迫术 · '+roll.label+(roll.success?'，已解除':'，仍然受影响')],hits:[]};
}
const done=()=>confirm('强迫术 · 重试豁免','请确认已尽可能向指定方向安全移动，已核对障碍、致命危险和借机攻击。现在重试感知豁免？');

export function planSteering(ctx,turn,action,target,request,user) {
  authority(ctx,turn,user);
  const {combat,source}=turn,{p,r}=action.long;
  check(target===source);
  if (r) return {action,target,patch:{},async run(env,guard){
    guard();
    if (!await done()) return {hits:[],rolls:[],audit:['本次暂不重试豁免']};
    guard();authority(ctx,turn,user);
    check(pending(ctx,target)?.e===r.e);
    return retry(ctx,target,r,guard);
  }};
  const body=spellBody(source,turn.scene.grid),point=request.points?.[0],dx=point?.x-body.x,dy=point?.y-body.y,d=Math.hypot(dx,dy);
  check(!turn.bonus && d>1 && Number.isFinite(d) && d<=1e6 && p.source===source,'请选择不同于自身位置的水平方向');
  const dir={key:turn.stamp,source:source.id,focus:p.focus.id,round:combat.round,turn:combat.turn,x:dx/d,y:dy/d};
  return {action,target,patch:{bonus:true},async run(env,guard){
    guard();authority(ctx,turn,user);
    check(combat.flags[ID]?.steering?.[p.cast]?.key!==turn.stamp && turn.actor.effects.get(p.focus.id)===p.focus);
    await combat.setFlag(ID,'steering.'+p.cast,dir);
    guard();check(combat.flags[ID]?.steering?.[p.cast]?.key===turn.stamp);
    return {hits:[],rolls:[],audit:['水平角 '+Math.round((Math.atan2(dy,dx)*180/Math.PI+360)%360)+'°，向右为 0°，顺时针计']};
  }};
}

export function installCompulsion(env) {
  env.hooks.on('combatTurnChange',(c,prev)=>{
    if (!prev?.tokenId || !c.started) return;
    const ctx=env.getContext(),token=ctx.canvas.tokens.get(prev.tokenId);
    if (!token?.document.actor || !c.flags?.[ID]?.steering) return;
    const matches=affected(ctx,token).map(e=>({e,dir:directionFor(c,token.document,e,prev)}))
      .filter(r=>r.dir && attempted.get(r.e)!==r.dir.key);
    if (matches.length!==1) return;
    const stamp=[c.round,c.turn];
    env.areas.enqueue(async(ctx,c,guard)=>{
      const turn=tokenResources(ctx,token);
      if (!turn || !await done()) return;
      const live=()=>{guard();authority(ctx,turn);check(c.round===stamp[0] && c.turn===stamp[1]);};
      const result=await retry(ctx,token,matches[0],live);
      await env.post({whisper:[ctx.game.user.id],rolls:result.rolls,content:result.audit.join(' ')});
    },c);
  });
  env.hooks.on('deleteActiveEffect',e=>{
    const m=concentrationOf(e),c=env.getContext().game.combat;
    if (m?.cast && c?.flags?.[ID]?.steering?.[m.cast]?.focus===e.id)
      env.areas.enqueue(async()=>{await c.unsetFlag(ID,'steering.'+m.cast);},c);
  });
}
