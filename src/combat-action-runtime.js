import { endStoppedTime } from './abilities/time-stop.js';
import { spellRestriction } from './combat-resources.js';
import { ATTACK_MODULE as ID, attackTurn, poseStamp } from './basic-attack.js';
import { incapacitated, unseen } from './basic-attack-rules.js';
import { activeGM, recordFor, resourceUpdate, saveResources } from './combat-resources.js';
import { planTechnique } from './class-actions.js';
import { turningEffects, trait } from './class-features.js';
import { planTactic } from './combat-tactics.js';
import { damageInk, impactOf, ownerImpacts, publicImpact, visibleImpact } from './combat-impact.js';
import { checkChannels } from './abilities/turn-effects.js';

const stale=()=>{throw Error('本次操作的人物、位置、状态或行动额度已改变');};
const safe=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('[','&#91;').replaceAll('@','&#64;');
export const actionInterrupted='战斗操作中断，请 GM 核对动作、人物状态与已花费资源，勿重复执行';

export async function recordAction(ctx,env,turn,request,action,result,id) {
  const {game}=ctx, {source,scene,actor}=turn;
  const speaker={scene:scene.id,token:source.id,actor:actor.id};
  const rolls=result.rolls ?? [], gm=game.user.id;
  const details=[action.title,...(result.audit ?? [])], impacts=[];
  for (const {token,row} of result.hits) {
    const data=impactOf(token,row);
    impacts.push(data);
    const parts=data.parts.map(p=>damageInk[p.type][0]+' '+p.value);
    const notes=[row.save?.label,...data.notes,...parts,row.focus].filter(Boolean);
    if (notes.length) details.push([token.document.name,...notes].join(' · '));
  }
  const mode=game.settings.get('core','rollMode');
  const publish=!action.camouflage && !action.portent && !action.ward && !action.storage && !action.long?.private && request?.rollMode==='publicroll' && mode==='publicroll' && !source.document.hidden &&
    !source.document.isSecret && !unseen(actor.statuses);
  const shared=publish ? result.hits.map(({token,row})=>publicImpact(ctx,token,row)).filter(Boolean) : [];
  const personal=impacts.filter(data=>!shared.some(p=>p.token===data.token));
  const technique=publish && action.item && action.item.flags?.[ID]?.effect!=='off' && !action.choices &&
    {id,item:action.item.id,key:action.key,target:result.hits[0]?.token.id};
  if (!(await env.post({speaker,rolls,whisper:[gm],flavor:'三维战斗 · GM 结算明细',
    content:details.map(s=>'<div>'+safe(s)+'</div>').join(''), flags:{[ID]:{spellAudit:id,impacts:personal,
      ...(technique && scene.tokenVision ? {technique} : {})}}}))?.id) stale();
  if (publish) {
    const flags={impacts:shared};
    if (technique && visibleImpact(ctx,source)) flags.technique={...technique,target:shared[0]?.token};
    if (!(await env.post({speaker,whisper:[],content:'<strong>'+safe(action.title)+'</strong>',flags:{[ID]:flags}}))?.id) stale();
    await ownerImpacts(ctx,env.post,personal);
  }
  return action.title+' · 已结算';
}

// Both tactical manoeuvres and class actions reserve the same per-combatant
// ledger used by spells, movement, attacks and native activity receipts.
export async function runAction(user,request,env) {
  const ctx=env.getContext(), {game,canvas}=ctx, turn=attackTurn(ctx,user);
  if (!turn || turn.stamp!==request.turn || (turn.previous?.id ?? '')!==request.previous ||
    turn.record?.pending || turn.reactionPending || poseStamp(turn.source)!==request.actor) stale();
  const {actor,source,scene,combat,current}=turn;
  const id=env.newId(), policy=game.settings.get(ID,'basicAttacks');
  const guard=(reserved=true)=>{
    const live=attackTurn(env.getContext(),user);
    if (!live || live.actor!==actor || live.stamp!==turn.stamp || live.source!==source || live.scene!==scene ||
      live.combat!==combat || live.current!==current || !activeGM(game) || game.paused ||
      !user.active || game.users.get(user.id)!==user || !user.isGM && user.viewedScene!==scene.id ||
      game.settings.get(ID,'basicAttacks')!==policy || reserved && (live.record?.id!==id || !live.record.pending)) stale();
  };
  const available=price=>{
    if (spellRestriction(actor,combat,'approach')) throw Error('魅惑期间只能安全接近施法者');
    if (actor.statuses.has('frightened') && spellRestriction(actor,combat,'flee') &&
        !['dash','stand'].includes(request.key) && ['action','attack'].includes(price)) throw Error('恐惧术要求疾走远离来源');
    const turning=turningEffects(turn);
    if (turning.length && (turning.some(e=>trait(e).modern) || request.kind!=='tactic' ||
      !['dash','dodge','escape-spell','stand'].includes(request.key))) throw Error('受驱散亡灵限制，须优先远离来源');
    if (current.defeated || !(actor.system.attributes.hp.value>0) || incapacitated(actor.statuses)
      || ['pending','paused'].includes(source.document.movement?.state) || poseStamp(source)!==request.actor) stale();
  };
  guard(false);
  const prepare=()=>request.kind==='tactic'?planTactic(ctx,turn,request,user):planTechnique(ctx,turn,request,user);
  const first=prepare(), {target}=first;
  available(first.action.price);
  if (first.action.price==='attack' && spellRestriction(actor,combat,'control',target.id)) throw Error('不能攻击魅惑者');
  const recipient=target.document.actor;
  if (request.position!==poseStamp(target)) stale();
  // A loaned item must enter the ordinary spell transaction exactly once.
  if (first.castStorage) return first.castStorage(env,()=>guard(false));
  let recheck;
  if (first.beforeReserve) {
    recheck=await first.beforeReserve();
    guard(false);available(first.action.price);
    const now=attackTurn(env.getContext(),user);
    if (now.record?.pending || now.reactionPending || (now.previous?.id??'')!==request.previous) stale();
    recheck();
  }
  const reservation=resourceUpdate(turn,id,{pending:true});
  try {
    await saveResources(turn,reservation);
    guard();available(first.action.price);
    if (canvas.tokens.get(target.id)!==target || target.document.actor!==recipient || poseStamp(target)!==request.position) stale();
    const live=prepare();
    if (live.target!==target || live.action.item!==first.action.item || live.action.price!==first.action.price) stale();
    recheck?.();
    const result=await live.run(env,()=>guard());
    guard();
    if (live.patch?.action && !['maintain-channel','maintain-control'].includes(request.key)) await checkChannels(ctx,combat,guard,source);
    if (!live.action.timeStop && !live.action.song && !live.action.portent) endStoppedTime(turn,[target,...result.hits.map(h=>h.token)]);
    const summary=await recordAction(ctx,env,turn,request,live.action,result,id);
    guard();
    // A reaction to an opportunity attack during a jump shares this
    // reservation. Keep its payment when completing the original action.
    const paid=recordFor(combat,current);
    if (paid.reactionPending) stale();
    await saveResources(turn,{...paid,...live.patch,pending:false});
    if (recordFor(combat,current)?.id!==id || recordFor(combat,current).pending) stale();
    return summary;
  } catch (error) {
    console.warn('[3DFVTT] 职业与战术',error);
    env.warn(actionInterrupted);
    throw Error(actionInterrupted);
  }
}
