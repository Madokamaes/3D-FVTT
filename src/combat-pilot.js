import { attackBlock, attackIntent, attackTurn, poseStamp, prepareAttack, turnWeapons } from './basic-attack.js';
import { incapacitated } from './basic-attack-rules.js';
import { deathState } from './combat-death.js';
import { gameRules } from './combat-rulings.js';
import { turningEffects } from './class-features.js';
import { adviceStamp, canAdvise, combatAdvice, planFlight } from './combat-advice.js';
import { confirmedSpellIntent } from './combat-spell-advice.js';
import { castingGesture } from './spell-targets.js';
import { hypnotized, moveProhibited, position, samePosition } from './combat-reach.js';
import { projectSnapshot } from './state.js';
import { magicalSleep } from './spell-sleep.js';

const fail=message=>{throw Error(message);};
const held=doc=>['pending','paused'].includes(doc.movement?.state);
const idle=ctx=>!ctx.attacks.busy && !ctx.targetPolicy?.busy && !ctx.targetSelector?.isActive;
const controlled=(ctx,source)=>ctx.canvas.tokens.controlled?.length===1 &&
  ctx.canvas.tokens.controlled[0]===source && source.controlled;

// Each run owns exactly one native turn. No delayed step holds a reusable
// authority to write, and no action with an uncertain receipt is resubmitted.
export async function playNpcTurn(view,original,{signal,options={},single=false,proposal,notify,cooperate,pacing,skipReviewed,stage=()=>{},advise=combatAdvice}) {
  const {source,actor,stamp,combat,current,scene}=original, doc=source.document;
  const sceneKey=view.key, gm=view.getContext().game.user, side=doc.disposition;
  // A creature that cannot move or act must still reach its end-of-turn
  // saves. Never skip a dying creature, a soft restriction, or a manual step.
  const asleep=()=>actor.statuses?.has('unconscious') && actor.system.attributes.hp?.value>0 &&
    [...actor.effects.values()].some(e=>magicalSleep(e,actor,combat));
  const locked=()=>!single && !actor.statuses?.has('dead') && (actor.statuses?.has('unconscious')?asleep():
    attackTurn(view.getContext())?.commanded || hypnotized(original) || ['paralyzed','stunned','petrified'].some(key=>actor.statuses?.has(key)));
  const pass=locked();
  function live(requireControl=true) {
    signal.throwIfAborted();
    const ctx=view.getContext(), turn=attackTurn(ctx);
    if (!turn || turn.combat!==combat || turn.scene!==scene || turn.current!==current || turn.stamp!==stamp)
      fail('先攻、场景或当前参战者已变化');
    if (turn.record?.pending || turn.reactionPending) fail('上一步消耗尚未结清，请 GM 核对');
    if (!(actor.system.attributes.hp?.value>0) || actor.statuses?.has('dead') || actor.statuses?.has('unconscious') && !(pass && asleep()))
      fail('请 GM 先核对生命值、昏迷与死亡状态');
    if (pass?!locked():incapacitated(actor.statuses) && (single || locked() || !turningEffects(turn).length))
      fail('行动能力已受限或发生变化，请 GM 核对');
    if (!canAdvise(ctx,turn) || ctx.game.user!==gm || !gm.active || ctx.game.paused ||
      view.closed || view.parked || view.failed || view.playingArrival || view.windowControls?.collapsed || view.entryGate ||
      view.key!==sceneKey || view.snapshot?.key!==sceneKey || sceneKey!==(ctx.game.world?.id??'world')+'/'+scene.id ||
      !view.snapshot?.vision?.ready || view.snapshot.vision.withdrawing ||
      view.templatePlacement || view.targetMode || view.moveMode || ctx.targetSelector?.isActive || ctx.targetPolicy?.busy ||
      turn.source!==source || source.document!==doc || doc.disposition!==side || turn.actor!==actor ||
      requireControl && !controlled(ctx,source)) fail('控制、回合或战斗状态变化，请 GM 核对');
    return {ctx,turn};
  }
  function ready() {
    const state=live();
    if (state.ctx.attacks.review) fail(state.ctx.attacks.review);
    if (!idle(state.ctx) || held(doc) || view.actions.isMoving?.(doc)) fail('仍有移动或战斗操作未结清');
    return state;
  }
  stage('检查回合');
  const first=live(false);
  if (!idle(first.ctx) || held(doc) || view.actions.hasActiveTrips?.()) fail('请先完成当前操作');
  const acquired=!controlled(first.ctx,source);
  if (acquired) {
    stage('选择棋子');
    if (single) fail('请先单选当前 NPC');
    await view.actions.selectToken({sceneKey,tokenId:source.id});
  }
  ready();
  stage('等待移动结算');
  await view.actions.settleMovement(doc);
  let moved=false, finished=pass, acted=false, steps=0, message='';
  // dnd5e's turn-start recovery may finish after the initial projection.
  // Discard one unsubmitted automatic plan; never retry a move, payment,
  // user-selected row, or action with an uncertain acknowledgement.
  let refreshed=false;
  function canRefresh(turn) {
    if (refreshed || single || proposal || moved || acted || steps || pass) return false;
    const fresh=ready().turn;
    if (fresh.previous?.id!==turn.previous?.id || fresh.used!==turn.used || fresh.bonus!==turn.bonus ||
        fresh.haste!==turn.haste || fresh.lethargic!==turn.lethargic ||
        fresh.action!==turn.action || locked()) return false;
    refreshed=true;
    stage('回合开始时数据更新，重新分析');
    return true;
  }
  const task=options.task??'pursue';
  // Up to eight separately targeted attacks with intervening movement, one
  // sequence setup and a bonus. A second bound catches zero-cost movement.
  while (!finished && steps<20) {
    stage('分析局面');
    const {ctx,turn}=ready();
    if (turn.commanded && single) fail('命令术限制本回合行动与移动');
    if (turn.lethargic) {
      if (single) fail('加速术结束后暂时不能行动或移动');
      break;
    }
    const selected=view.snapshot.tokens.find(t=>t.id===source.id);
    if (!selected) fail('当前棋子已离开三维场景');
    // A manual choice is bound to the exact row the GM saw. Never substitute
    // another target or a newly ranked route if the original row went stale.
    const labChoice=!single && !proposal && ctx.offlineCombat===true && !steps && options.labIndex!=null;
    let report;
    try {
      report=proposal?.report??await advise(ctx,{...options,signal,details:labChoice,stay:moved,flying:planFlight(turn,selected),
        focusTarget:cooperate?.target(turn)});
    } catch (e) {
      if (e.code==='combat-changed' && canRefresh(turn)) continue;
      throw e;
    }
    if (labChoice && (!Number.isSafeInteger(options.labIndex) || !report.choices[options.labIndex]))
      fail('该分支没有可执行的首步');
    const choice=proposal?.choice??report.choices[labChoice?options.labIndex:0];
    if (proposal && (!single || !report.choices.includes(choice))) fail('请重新选择建议');
    const verify=()=>{
      const fresh=ready();
      if (adviceStamp(fresh.ctx,fresh.turn)!==report.stamp) {
        if (canRefresh(turn)) return null;
        fail('局面已改变，已停止旧计划');
      }
      return fresh;
    };
    stage('复核方案');
    if (!verify()) continue;
    if (!report.enemies && !(report.defensiveOnly && (choice?.intent?.key==='dodge' ||
        choice?.kind==='spell' && choice.defensive===true ||
        ctx.offlineCombat && turn.action && choice?.kind==='position' && choice.defensive===true && choice.route))) {
      if (report.enemies==null || !acted) fail(report.notes[0]??'没有可确认的敌人');
      break;
    }
    if (!single && report.review?.length && !skipReviewed?.(turn,report.review)) {
      const names=report.review.slice(0,2).map(r=>r.title).join('、');
      fail(names+(report.review.length>2?'等 '+report.review.length+' 项能力':'')+'需核对，请接管或本回合跳过');
    }
    if (report.exhausted && (report.turning || task!=='retreat')) { message||='本回合可用行动已结清'; break; }
    if (report.unconfirmed && choice?.kind!=='spell') fail('请在「职业与战术」按怪物卡确认多重攻击顺序');
    if (!choice || choice.kind==='hold') {
      if (report.timedOut || report.incomplete || !report.hasAttack && !report.hasAbility && task!=='retreat')
        fail(report.error??report.notes[0]??'没有可确认的攻击，请 GM 接管');
      if (!acted && task==='pursue') fail(report.rejected[0]??'无法确认可行路线，请 GM 接管');
      message||=choice?.reasons[0]??'保持位置';
      break;
    }
    if (choice.kind==='attack' && (choice.plan.chance==null || !choice.outlook))
      fail('攻击或伤害公式未确认，请手动处理');
    const sequence=report.series && choice.kind==='attack' && !choice.route ? report.series : null;
    const label=choice.disengage?'先撤离':choice.route?'移动至建议位置':sequence?'沿用 GM 的多重攻击顺序':
      choice.kind==='spell'?choice.title+' → '+choice.rows.map(r=>r.name).join('、'):
      choice.intent?choice.title:choice.weapon.item.name+' → '+choice.enemy.name;
    stage(label);
    notify(label);
    await pacing(signal,choice);
    const fresh=verify();
    if (!fresh) continue;
    const submit=async intent=>{
      const result=await fresh.ctx.attacks.submit(intent);
      // Native effect hooks can still be draining the area queue for this
      // paid action. Wait only for completion, never resubmit the intent.
      const limit=performance.now()+2500;
      while (live().ctx.attacks.busy && performance.now()<limit)
        await new Promise(resolve=>setTimeout(resolve,25));
      const next=ready().turn;
      if (!next.record?.id || next.record.id===intent.previous) fail('行动记录未更新，请核对后接管');
      message=result;
      return next;
    };
    if (choice.disengage) {
      const bonus=choice.disengage.kind==='technique';
      const paid=await submit(bonus?choice.disengage:{kind:'disengage',turn:stamp,previous:turn.previous?.id??''});
      if (bonus?!paid.bonus || !paid.record.techniques?.includes('disengage'):
          paid.action!=='disengage' && !(turn.haste && paid.record.hasted==='disengage')) fail('撤离消耗未确认');
    } else if (choice.route) {
      const {points,movementMode,start}=choice.route;
      if (!points.length || !samePosition(position(source),start)) fail('移动起点已变化');
      let displaced=false;
      try {
        const result=await view.actions.approach({sceneKey,tokenId:source.id,points,movementMode,
          check:()=>live(),onStatus:notify});
        if (!result?.ok || !samePosition(position(source),points.at(-1))) fail('未确认到达，请核对移动记录');
        message=result.message;
      } catch(e) {
        displaced=e.code==='opportunity-push';
        if (!displaced && (e.code!=='opportunity-stop' || !moveProhibited(ready().turn))) throw e;
        message=displaced?'遭借机击退，从新位置重新判断':'移动被截停，按当前位置重新判断';
      }
      ready();
      moved=!displaced;
      finished=!displaced && (turn.choice || task==='retreat' && !report.turning);
    } else if (choice.kind==='spell') {
      const intent=confirmedSpellIntent(fresh.ctx,fresh.turn,choice);
      const casting=castingGesture(sceneKey,selected.key);
      view.beginCasting?.(casting);
      try {
        const paid=await submit({...intent,gesture:casting.id});
        if (choice.plan.spell.bonus ? !paid.bonus : paid.action!=='spell') fail('施法行动未确认，请 GM 核对');
      } catch(e) {view.cancelCasting?.(casting);throw e;}
      if (message.includes('被反制')) view.cancelCasting?.(casting);
      else view.finishCasting?.(casting);
      const {spell}=choice.plan;
      if (!spell.heal && !spell.enhance && !spell.support && !spell.when.obscures && choice.rows.length===1 &&
          (!choice.rows[0].finisher || choice.rows[0].finisher.afterDrop))
        cooperate?.record(turn,choice.rows[0].token);
      moved=false;
    } else if (choice.kind==='blink') {
      const paid=await submit(choice.intent);
      if (!paid.bonus || !paid.record.bonusSpell) fail('未确认迷踪步的附赠动作');
      moved=false;
    } else if (choice.kind==='technique' || choice.kind==='tactic') {
      const paid=await submit(choice.intent);
      for (const key of ['action','used','bonus','bonusSpell','sequence','mobility','standing','hasted']) {
        if (Object.hasOwn(choice.patch,key) && JSON.stringify(paid.record[key])!==JSON.stringify(choice.patch[key]))
          fail('战术或职业行动回执不一致，请核对');
      }
      // A defensive action after an approach must not reset the movement
      // guard and send a melee unit back to its previous square.
      moved=moved && report.search?.policy==='horizon' && choice.intent.key==='dodge';
    } else if (sequence) {
      const pose=poseStamp(source);
      const paid=await submit({kind:'technique',key:'multiattack',turn:stamp,actor:pose,target:source.id,
        position:pose,previous:turn.previous?.id??'',...sequence});
      if (paid.action!=='multiattack' || JSON.stringify(paid.record.sequence)!==JSON.stringify(sequence.sequence))
        fail('连击记录不一致，请核对');
    } else {
      const target=choice.enemy.token, w=turnWeapons(fresh.turn).find(w=>w.key===choice.weapon.key);
      const d=target.document.actor && deathState(target.document.actor);
      if (!w || attackBlock(fresh.ctx,fresh.turn,w) || held(target.document) ||
        fresh.ctx.canvas.tokens.get(target.id)!==target || !d || d.dead ||
        (choice.enemy.down ? !gameRules(fresh.ctx) || !d.down || d.failure!==choice.enemy.down.failure :
          !(target.document.actor.system.attributes.hp?.value>0)))
        fail('攻击、目标或资源已变化');
      const plan=prepareAttack(fresh.ctx,fresh.turn,w,target,{power:choice.plan.power===true});
      if (plan.reason || !!plan.power!==!!choice.plan.power || plan.ac!==choice.plan.ac || plan.formula!==choice.plan.formula ||
        plan.conditions.mode!==choice.plan.conditions.mode) fail('请重新核对攻击条件');
      const queue=turn.record?.sequence?.slice();
      const paid=await submit({...attackIntent(fresh.turn,w,target,plan),...(plan.power?{power:true}:{}),
        ...(choice.rider?{rider:choice.rider}:{})});
      const accelerated=turn.haste && paid.record.hasted==='attack' && paid.used===turn.used && paid.action===turn.action;
      if (queue?.length ? JSON.stringify(paid.record.sequence)!==JSON.stringify(queue.slice(1)) :
        w.hew || w.offhand ? !paid.bonus : !accelerated && paid.used!==turn.used+1) fail('攻击次数未确认，请 GM 核对');
      if (!choice.enemy.down) cooperate?.record(turn,target);
      moved=false;
    }
    acted=true;steps++;
    if (single) return message;
    notify(message);
  }
  if (single) return message||'无可执行步骤';
  if (steps>=20 || typeof view.onEndTurn!=='function') fail('请 GM 手动结束回合');
  stage('结束回合');
  const before=ready();
  const last=adviceStamp(before.ctx,before.turn);
  notify(pass || before.turn.lethargic?'状态禁止行动和移动 · 进入回合末结算':'准备结束回合');
  await pacing(signal);
  const {ctx,turn}=ready();
  if (view.endingTurn || last!==adviceStamp(ctx,turn)) fail('回合状态已变化，请 GM 核对');
  // Capture an up-to-date projection after our own resource updates. The view
  // callback also checks private Combat identity before calling nextTurn().
  const snapshot=projectSnapshot(ctx);
  if (snapshot.key!==sceneKey || !snapshot.combat?.canEndTurn) fail('当前无法结束回合');
  view.endingTurn=true;
  try {
    await view.onEndTurn(snapshot);
    if (combat.started && combat.combatant===current && combat.round===original.cycle)
      fail('FVTT 未确认推进回合，请 GM 核对');
  } finally { view.endingTurn=false; }
  // A GM controlling a sighted token can lose sight of the next NPC. Give
  // back only the control acquired by this run after a confirmed handoff.
  // Failure to deselect must never turn a committed turn into a retry.
  const atExit=view.getContext(), next=combat.combatant, round=combat.round;
  if (!acquired || next===current || !(scene.tokenVision===true || atExit?.canvas?.visibility?.tokenVision===true))
    return '已结束回合';
  // v13 may dispatch the next turn's effects before nextTurn resolves.
  // Settle only that queue, then recheck the control and exact handoff.
  if (!signal.aborted && atExit?.game?.user===gm && atExit?.game?.combat===combat && atExit.attacks?.busy)
    try { await atExit.attacks.settleEffects?.(); }
    catch {return '已结束回合 · 请 GM 核对回合交接与视野';}
  const after=view.getContext();
  if (!signal.aborted && !view.closed && !view.parked && after?.game?.user===gm && after.game.users?.activeGM===gm &&
      after.canvas?.scene===scene && after.game.combat===combat && combat.combatant===next && combat.round===round &&
      idle(after) && controlled(after,source) && after.canvas.tokens.get(source.id)===source) {
    try {await view.actions.releaseToken({sceneKey,tokenId:source.id});}
    catch {return '已结束回合 · 请 GM 手动取消当前选中以恢复完整视野';}
  }
  return '已结束回合';
}
