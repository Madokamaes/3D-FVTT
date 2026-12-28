import { attackTurn, bodyStamp, collisionTest, obscured, poseStamp } from './basic-attack.js';
import { feet } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { canSeeToken, checkFear, position, projectedToken, samePosition } from './combat-reach.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, resourceUpdate, saveResources, spellPayment } from './combat-resources.js';
import { actionInterrupted, recordAction } from './combat-action-runtime.js';
import { isScripted } from './class-features.js';
import { legacyStep } from './combat-profile.js';
import { landingPosition, landingTurn } from './native-point-targeting.js';
import { mistyStepUnsupported, validateMistyStepDestination } from './misty-step.js';
import { consumeSpell, modernRules, spellBlock, spellCost } from './spell-activity.js';
import { counterSpell } from './spell-counter.js';
import { spellBody } from './spell-volume.js';

const changed=()=>{throw Error('迷踪步的行动、目标位置或施法资源已改变');};
function read(ctx,turn,a,slot) {
  const {source,actor,scene}=turn, d=source.document, item=a?.item;
  if (!activeGM(ctx.game) || ctx.gmVisionPreview || !ctx.allowMovement || ctx.geometryCache?.invalid ||
    actor.type!=='npc' || actor.hasPlayerOwner || turn.current.hidden || !canSeeToken(source) ||
    item?.system.identifier!=='misty-step' || item.actor!==actor || a.actor!==actor ||
    !a.canUse || a.visible===false || a.activation?.type!=='bonus' || (a.activation.value??1)!==1 ||
    a.activation.condition || a.requiresConcentration || isScripted(item,a) && !legacyStep(ctx,a) || a.damage?.parts?.length ||
    typeof a.consume!=='function' || a.effects?.length || a.effects?.size ||
    !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'))) changed();
  const unsupported=mistyStepUnsupported(a,ctx);
  if (unsupported) throw Error(unsupported);
  const spell={activity:a,item,bonus:true,id:'misty-step',modern:modernRules(ctx.game,item),cost:spellCost(a,slot,ctx.game)};
  const reason=spellBlock(ctx,turn,spell);
  if (reason) throw Error(reason);
  if (obscured(scene,spellBody(source,scene.grid),actor.statuses)) throw Error('遮蔽中无法确认传送视线');
  const ticket={token:d,actor,scene,user:ctx.game.user.id,combat:landingTurn(ctx.game),origin:landingPosition(d)};
  const {cost}=spell;
  return {spell,ticket,revision:[item._stats?.modifiedTime,actor._stats?.modifiedTime,cost.slot,
    cost.value,cost.uses,cost.units,cost.resource,spell.modern,ctx.geometryCache?.routeRevision].join('/')};
}
function landing(ctx,turn,ticket,point) {
  const {source,scene}=turn;
  const destination=validateMistyStepDestination(ctx,ticket,point,ctx.CONFIG??globalThis.CONFIG);
  checkFear(ctx,turn,position(source),[destination],{instant:true});
  const ghost=projectedToken(source,destination);
  const end=spellBody(ghost,scene.grid),origin=spellBody(source,scene.grid);
  if (obscured(scene,end) || collisionTest(ctx)({x:origin.x,y:origin.y,z:origin.top},
    {x:end.x,y:end.y,z:end.elevation+.001})!==false) throw Error('落点被遮蔽');
  return {ghost,destination};
}

// The NPC planner may propose one bonus action. It cannot manufacture a
// movement ticket, skip the caster sight check or project a free attack.
export function teleportAdvice(ctx,turn,{task,style,all,candidates,rejected,decision,allowed,keepDistance=false,until=Infinity}) {
  if (turn.bonus || !ctx.allowMovement || !all.length || turn.record?.stopped || turn.record?.sequence?.length ||
      turn.actor.statuses.has('grappled') || turn.actor.statuses.has('restrained')) return;
  const {actor,source,scene}=turn, {grid}=scene;
  // The contact planner may deliberately stop at the outer edge of
  // melee tolerance. Use the same measurement when planning an escape.
  const danger=(style.ranged || actor.system.attributes.spellcasting || task==='retreat') &&
    (all[0].distance<=5.001 || keepDistance && (!style.melee || style.ranged) &&
      measureAttackDistance({actionType:'mwak'},source,all[0].token,scene)?.distance*feet(grid.units)<=5.001);
  const closing=task==='pursue' && style.melee && !turn.action && all[0].distance>10 &&
    !candidates.some(c=>['attack','spell'].includes(c.kind) && (!c.route || !c.route.risks?.length));
  if (!danger && !closing) return;
  for (const item of actor.items.values()) {
    if (item.system.identifier!=='misty-step' || item.type!=='spell') continue;
    const a=item.system.activities?.values().next().value;
    try {
      const {spell,ticket,revision}=read(ctx,turn,a);
      const center=source.document.getCenterPoint(), scale=feet(grid.units);
      let best;
      for (const radius of [30,20,10,5]) for(let i=0;i<12;i++) {
        if (performance.now()>=until) {decision.timedOut=true;break;}
        const len=radius*grid.size/grid.distance/scale,angle=i*Math.PI/6;
        const point={x:center.x+Math.round(len*Math.cos(angle)),y:center.y+Math.round(len*Math.sin(angle)),
          elevation:source.document.elevation};
        try {
          const {ghost,destination}=landing(ctx,turn,ticket,point);
          if (!allowed(destination)) continue;
          const nearest=Math.min(...all.map(e=>measureAttackDistance({actionType:'rwak'},ghost,e.token,scene).distance*scale));
          const gain=(nearest-all[0].distance)*(danger?1:-1);
          if (gain<5 || danger && nearest<=10 || !Number.isFinite(gain)) continue;
          if (!best || gain>best.gain) best={point,destination,gain,nearest};
        } catch { /* A blocked landing vetoes only this point. */ }
      }
      if (!best) {rejected.add('迷踪步 · 未找到更合适的可见落点');continue;}
      const intent={kind:'blink',turn:turn.stamp,previous:turn.previous?.id??'',actor:bodyStamp(source),
        item:item.id,activity:a.id,slot:spell.cost.slot,point:best.point,revision};
      const payment=spell.cost.slot?spell.cost.level+' 环法术位':spell.cost.resource?spell.cost.units+' 点充能':'随意施法';
      const title='迷踪步 · '+(danger?'脱离近战':'接近敌人');
      candidates.push({kind:'blink',key:item.id,title,intent,destination:best.destination,score:best.gain+(danger?39:18),
        reasons:['附赠动作 · '+payment,'传送后最近敌人约 '+Math.round(best.nearest)+' 尺，重新判断行动']});
      decision.hasAbility=true;decision.exhausted=false;
    } catch(error) { rejected.add('迷踪步 · '+error.message); }
  }
}

export async function blink(user,request,env) {
  const ctx=env.getContext(),{game}=ctx,turn=attackTurn(ctx),id=env.newId();
  if (!turn || user!==game.user || !activeGM(game) || !user.active || turn.stamp!==request.turn ||
    request.previous!==(turn.previous?.id??'') || request.actor!==bodyStamp(turn.source) ||
    turn.record?.pending || turn.reactionPending || !Number.isFinite(request.point?.elevation)) changed();
  const {actor,source,combat,current,scene}=turn,doc=source.document;
  const a=actor.items.get(request.item)?.system.activities?.get(request.activity);
  const {spell,revision,ticket}=read(ctx,turn,a,request.slot);
  if (revision!==request.revision) changed();
  const {destination}=landing(ctx,turn,ticket,request.point);
  const original=poseStamp(source),policy=game.settings.get(ID,'spatialSpells');
  const guard=(moved=false)=>{
    const fresh=env.getContext(),live=attackTurn(fresh);
    if (!live || !activeGM(fresh.game) || fresh.game.user!==user || !user.active || fresh.game.paused ||
       !fresh.allowMovement || fresh.game.settings.get(ID,'spatialSpells')!==policy || live.stamp!==turn.stamp ||
       live.actor!==actor || live.source!==source || live.combat!==combat || live.current!==current ||
       live.scene!==scene || live.record?.id!==id || !live.record.pending || live.reactionPending ||
       (!moved && poseStamp(source)!==original)) changed();
    return {fresh,live};
  };
  const verify=()=>{
    const {fresh,live}=guard();
    const currentActivity=actor.items.get(request.item)?.system.activities?.get(request.activity);
    const state=read(fresh,{...live,record:{...live.record,pending:false}},currentActivity,request.slot);
    if (currentActivity!==a || revision!==state.revision ||
      !samePosition(landing(fresh,live,ticket,request.point).destination,destination)) changed();
  };
  const reservation=resourceUpdate(turn,id,{pending:true});
  try {
    await saveResources(turn,reservation);
    verify();
    const counter=await counterSpell(ctx,turn,spell,env.reactions,verify);
    verify();
    await consumeSpell(spell,{preserveSlot:counter.preserveSlot,game:ctx.game});
    guard();
    const paid={...reservation,...spellPayment(turn,a,spell.cost.slot && !counter.preserveSlot)};
    await saveResources(turn,paid);
    const {fresh,live}=guard();
    if (!counter.stopped) {
      const point=landing(fresh,live,ticket,request.point).destination;
      if (!samePosition(point,destination)) changed();
      const result=await doc.move({...destination,action:'displace',snapped:false,explicit:true,checkpoint:true},
        {method:'api',autoRotate:false,showRuler:false});
      guard(true);
      if (result!==true || !samePosition(position(source),destination)) changed();
    }
    const title=counter.stopped?'迷踪步 · 被反制':'迷踪步 · 已抵达';
    await recordAction(ctx,env,turn,request,{key:'misty-step',title},{hits:[],
      rolls:counter.attempts.flatMap(e=>[e.original,e.roll,e.bonus].filter(Boolean)),audit:counter.attempts.map(e=>e.label)},id);
    guard(!counter.stopped);
    await saveResources(turn,{...paid,pending:false});
    return title;
  } catch(error) {
    console.warn('[3DFVTT] 迷踪步',error);
    env.warn(actionInterrupted);
    throw Error(actionInterrupted);
  }
}
