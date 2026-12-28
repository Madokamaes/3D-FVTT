import { ATTACK_MODULE, attackTurn } from './basic-attack.js';
import { activeGM } from './combat-resources.js';
import { combatAppliesToScene, combatantTokenIdInScene } from './combat-portraits.js';
import { canAdvise, eligibleNpc } from './combat-advice.js';
import { canSeeToken } from './combat-reach.js';
import { playNpcTurn } from './combat-pilot.js';
import { spellPreview } from './combat-advice-ui.js';

const automatic=new Set(['opportunity','dodge','deflect','intercept','slowFall','legendaryResistance','legendaryAction']);
const paidReactions=new Set(['counterspell','shield','feather','cutting','rebuke']);
// Manual takeovers survive closing and reopening the view for this encounter.
// These are local vetoes only. Never cache an authorization across views.
const takeovers=new WeakMap();
function delay(signal,ms) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal.addEventListener('abort',cancel,{once:true});
  });
}

// Bind each member to the native combatant, token, actor and faction. Check
// eligibility again on every refresh, including turns with no selection.
export function installPilot(view,{node,strip,current,sync,options,beforeRun,manualBusy}) {
  const doc=view.root.ownerDocument;
  const button=(label,click)=>{
    const b=node('button','',label);b.type='button';b.onclick=click;return b;
  };
  const toggle=button('托管此怪',toggleActor);
  toggle.className='fvtt3d-delegate';
  strip.append(toggle);
  const bar=node('div','fvtt3d-pilot'), status=node('span',''), count=node('b','');
  const pause=button('暂停',()=>{
    if (paused) {
      const api=view.getContext().attacks;
      if (api?.review && (!areaReview || !api.clearReview?.(areaReview))) {
        areaReview=api.review;interrupt(areaReview);return;
      }
      if (review && !areaReview) review.skipped=true;
      areaReview=null;
      paused=false;consecutive.clear();status.textContent='已恢复托管';view.stage.focus();sync();
    }
    else interrupt('已暂停，已提交的结算仍会完成');
  });
  const stop=button('全部接管',()=>{
    if (members.size) veto.all=true;
    reset('已全部交回 GM');
    sync();
  });
  bar.append(count,status,pause,stop);bar.hidden=toggle.hidden=true;
  status.setAttribute('role','status');
  view.actionNote.before(bar);
  const members=new Map(),consecutive=new Set(),focus=new Map();
  let combat,scene,owner,veto,reconnect,job,timer,review,areaReview,paused=false,disposed=false;
  const valid=ctx=>!disposed && activeGM(ctx.game) && ctx.game.user.active && ctx.game.socket?.connected &&
    ctx.game.system?.id==='dnd5e' && ctx.game.combat?.started && ctx.canvas?.ready && ctx.attacks && !ctx.gmVisionPreview &&
    combatAppliesToScene(ctx.game.combat,ctx.canvas.scene?.id) &&
    view.key===(ctx.game.world?.id??'world')+'/'+ctx.canvas.scene.id && view.snapshot?.key===view.key &&
    !view.closed && !view.failed && !view.parked && ['auto','confirm'].includes(ctx.game.settings.get(ATTACK_MODULE,'basicAttacks'));
  const unavailable=ctx=>ctx.game.paused || doc.hidden || view.windowControls?.collapsed || view.entryGate || view.playingArrival ||
    !view.snapshot?.vision?.ready || view.snapshot.vision.withdrawing;
  const suspended=ctx=>unavailable(ctx) || view.templatePlacement || view.moveMode || view.targetMode ||
    view.snapshot?.targetSelectorActive;
  function member(turn) {
    const m=turn && members.get(turn.current);
    return !!m && !m.waiting && turn.combat===combat && turn.scene===scene && m.source===turn.source &&
      m.actor===turn.actor && m.side===turn.source.document.disposition;
  }
  function render() {
    bar.hidden=!members.size && !job;
    const ready=[...members.values()].filter(m=>!m.waiting);
    count.textContent=members.size?'托管 '+ready.length+' 人'+(paused?' · 已暂停':''):job?.signal.aborted?'等待结算':'单步执行';
    count.title=ready.map(m=>m.source.document.name).join('、');
    pause.textContent=paused?(areaReview?'已核对，继续':review && !review.skipped?'跳过并继续':'继续'):'暂停';
    pause.disabled=paused && !!job;
    pause.hidden=!members.size;
    stop.textContent=members.size?'全部接管':'停止';
    stop.disabled=!members.size && !!job?.signal.aborted;
  }
  function interrupt(text) {
    clearTimeout(timer); timer=null;
    if (!members.size && !job) return;
    paused=true; job?.abort();status.textContent=text;
    if (!disposed) {
      if (!members.size) view.actionNote.textContent=text;
      render();
    }
  }
  function reset(text) {
    const active=members.size || job;
    interrupt(text);
    members.clear();focus.clear();consecutive.clear();owner=scene=combat=veto=review=areaReview=null;
    paused=false;
    if (!disposed) {if (active) view.actionNote.textContent=text;render();}
  }
  function toggleActor() {
    const s=current(), turn=s?.turn??s?.correcting;
    if (toggle.disabled || !turn || !valid(s.ctx) || !canAdvise(s.ctx,turn) || turn.combat!==combat ||
      turn.scene!==scene || s.ctx.game.user!==owner) return;
    if (member(turn)) {
      veto.ids.add(turn.current.id);
      members.delete(turn.current);
      if (job) interrupt('已停止后续步骤');
      if (!members.size) {reset('已交回 GM');view.actionNote.textContent='已交回 GM';sync();return;}
      status.textContent='已交回 '+turn.source.document.name;
    } else {
      if (job || suspended(s.ctx)) return;
      if (!members.size) paused=false;
      veto.ids.delete(turn.current.id);
      members.set(turn.current,{source:turn.source,actor:turn.actor,side:turn.source.document.disposition});
      status.textContent='轮到时自动行动并结束回合';
      view.stage.focus();
    }
    sync();
  }
  function roster(ctx) {
    const mode=ctx.game.settings.get(ATTACK_MODULE,'npcAutomation')??'all';
    // A token in two initiative rows has ambiguous resource ownership.
    const rows=new Map();
    for (const entry of combat.turns) {
      const id=combatantTokenIdInScene(entry,{sceneId:scene.id,gm:true});
      if (id) rows.set(id,rows.has(id)?null:entry);
    }
    const eligible=new Set(),preserved=new Set();
    for (const [id,c] of rows) {
      if (!c || c.hidden) continue;
      const source=ctx.canvas.tokens.get(id), actor=source?.document.actor;
      if (!actor || source.document.parent!==scene || !eligibleNpc(ctx,{current:c,source,actor})) continue;
      const side=source.document.disposition, m=members.get(c);
      const auto=!veto.all && !veto.ids.has(c.id) && (mode==='all' || mode==='hostile' && side===-1);
      if (m && (m.source!==source || m.actor!==actor || m.side!==side)) continue;
      // Native control can temporarily move the GM's vision to a different
      // token. It suspends execution without revoking the original binding.
      if (!canSeeToken(source)) {
        if (auto || m && !m.auto) {
          if (m) m.waiting=true;
          else members.set(c,{source,actor,side,auto:true,waiting:true});
          eligible.add(c);
          if (combat.combatant===c && timer) {clearTimeout(timer);timer=null;}
        }
        preserved.add(c);
        continue;
      }
      if (m) m.waiting=false;
      preserved.add(c);
      if (!m && auto) members.set(c,{source,actor,side,auto:true});
      if (auto || m && !m.auto) eligible.add(c);
    }
    for (const c of members.keys()) if (!eligible.has(c)) {
      if (combat.combatant===c && (job || timer)) interrupt('当前参战者已变化，请核对后继续');
      if (!preserved.has(c)) veto.ids.add(c.id);
      members.delete(c);
    }
  }
  const cooperate={
    target(turn) {
      if (!member(turn)) return;
      const last=focus.get(turn.source.document.disposition);
      return last?.round===turn.combat.round && last.from!==turn.current &&
        view.getContext().canvas.tokens.get(last.target.id)===last.target ? last.target.id : undefined;
    },
    record(turn,target) {
      if (member(turn)) focus.set(turn.source.document.disposition,{round:turn.combat.round,from:turn.current,target});
    }
  };
  // Skipping only suppresses the same prompt on this turn. No unsupported
  // activity can become executable, and no later NPC inherits the answer.
  function skipReviewed(turn,items) {
    if (review?.skipped && review.stamp===turn.stamp && review.current===turn.current &&
      items.every(a=>review.items.some(b=>b.item===a.item && b.stamp===a.stamp && b.revision===a.revision))) return true;
    review={stamp:turn.stamp,current:turn.current,items};
    return false;
  }
  function stopOnError(phase,error) {
    if (disposed) return;
    // Only the GM who started the job may see a diagnostic. Nothing is
    // copied into chat, player notifications, shared flags or combat data.
    let local=false;
    try { local=!!owner?.isGM && view.getContext().game.user===owner; } catch {}
    if (!local) return reset('控制者已变化，已解除托管');
    if (error?.name!=='Error') console.warn('[3DFVTT] NPC 托管',phase,error);
    const text=phase+' · '+(error?.message||'出现异常，请检查控制台');
    status.title=text;
    if (!members.size) view.actionNote.textContent=text;
    interrupt('已停止 · '+text);
  }
  function launch(turn,proposal) {
    void start(turn,proposal).catch(error=>stopOnError('接管与交接检查',error));
  }
  async function start(turn,proposal) {
    const single=!!proposal;
    const ctx=view.getContext();
    if (job || disposed || !single && (paused || !member(turn))) return;
    if (ctx.attacks?.turnStarting) {
      if (single) view.actionNote.textContent='请等原生回合开始事件完成后重新选择';
      sync();return;
    }
    if (view.busy || view.endingTurn || manualBusy() || suspended(ctx) || !valid(ctx) || !canAdvise(ctx,turn)) {
      if (!single) interrupt('操作或控制状态变化，请核对后继续');
      return;
    }
    const run=job=new AbortController();
    clearTimeout(timer);timer=null;
    let phase='接管检查';
    const notify=message=>{
      if (!disposed && !run.signal.aborted) status.textContent=turn.source.document.name+' · '+message;
    };
    const pacing=async (signal,choice)=>{
      const guide=!single && choice?.kind==='spell' && !choice.route ? spellPreview(view,choice.plan) : null;
      try {await delay(signal,guide?800:480);}
      finally {guide?.dispose();}
    };
    view.busy=true;
    try {
      status.title='';beforeRun();notify('正在判断战场');view.syncTurnMedallion?.();sync();
      const result=await playNpcTurn(view,turn,{signal:run.signal,options:options(turn),single,proposal,notify,cooperate,pacing,skipReviewed,
        stage:name=>{phase=name;}});
      if (!run.signal.aborted) {
        notify(result);
        if (single) view.actionNote.textContent=result;
        else consecutive.add(turn.current);
      }
    } catch(e) {
      if (!run.signal.aborted) stopOnError(phase,e);
    } finally {
      job=null;view.busy=false;
      if (!disposed) {view.syncTurnMedallion?.();sync();}
    }
  }
  function refresh(s) {
    const ctx=s?.ctx??view.getContext(), selected=s?.turn??s?.correcting;
    if (!valid(ctx)) {
      if (combat || job && !job.signal.aborted) {
        if (veto && members.size && combat.started) {
          veto.interrupted=true;
          reconnect={id:combat.id,scene:scene.id,veto};
        }
        if (combat && !combat.started) {takeovers.delete(combat);reconnect=null;}
        reset('场景、连接或主 GM 变化，已解除托管');
      }
      toggle.hidden=true;
      return;
    }
    if (owner!==ctx.game.user || combat!==ctx.game.combat || scene!==ctx.canvas.scene) {
      if (combat) reset('场景或遭遇变化，已结束上场托管');
      if (suspended(ctx)) { toggle.hidden=true;return; }
      owner=ctx.game.user;combat=ctx.game.combat;scene=ctx.canvas.scene;
      const same=reconnect && reconnect.id===combat.id && reconnect.scene===scene.id;
      veto=takeovers.get(combat)??(same?reconnect.veto:{ids:new Set(),all:false});
      reconnect=null;
      takeovers.set(combat,veto);
      paused=!!veto.interrupted;
      if (paused) status.textContent='已重新连接，核对后再继续';
      veto.interrupted=false;
    }
    roster(ctx);
    if (members.size && ctx.attacks.review && (ctx.attacks.review!==areaReview || !paused)) {
      areaReview=ctx.attacks.review;
      interrupt(areaReview);
    }
    if (review && (!members.has(review.current) || review.stamp!==attackTurn(ctx)?.stamp)) review=null;
    if (!members.size) {
      clearTimeout(timer);timer=null;focus.clear();consecutive.clear();
      if (!job) paused=false;
    }
    if (!paused && (unavailable(ctx) || (job || timer) && suspended(ctx))) interrupt('战斗暂停或视图不可用，请核对后继续');
    toggle.hidden=!canAdvise(ctx,selected);
    const managed=member(selected);
    toggle.textContent=managed?'接管此怪':'托管并自动过回合';
    toggle.title=managed?'本场遭遇改由 GM 控制':'限本场遭遇。按当前任务实际移动、攻击、施法和反应，并自动结束该 NPC 的回合';
    toggle.disabled=!managed && (!!job || view.busy || view.endingTurn || manualBusy() || suspended(ctx) || ctx.attacks.busy);
    render();
    if (!members.size || paused || job) return;
    const turn=attackTurn(ctx);
    if (!member(turn)) {
      clearTimeout(timer);timer=null;
      if (members.get(combat.combatant)?.waiting) {
        status.textContent='当前托管棋子暂不可见，请恢复 GM 视野';
        return;
      }
      consecutive.clear();status.textContent='等待托管角色的回合';return;
    }
    if (consecutive.has(turn.current)) return interrupt('连续托管已完成一轮，请检查战局后继续');
    if ((turn.record?.pending || turn.reactionPending) && !ctx.attacks.busy && !ctx.attacks.turnStarting)
      return interrupt('上次操作尚未结清，请 GM 核对');
    if (!timer && !suspended(ctx) && !view.busy && !view.endingTurn && !manualBusy()) {
      status.textContent=turn.source.document.name+(ctx.attacks.turnStarting?' · 等待原生回合开始':
        ctx.attacks.busy?' · 等待上一步结算':' · 即将行动');
      timer=setTimeout(()=>{
        timer=null;
        if (disposed) return;
        try {
          const now=view.getContext(),live=attackTurn(now);
          if (live?.stamp===turn.stamp && live.actor===turn.actor && live.current===turn.current &&
              canSeeToken(live.source) && !now.attacks?.turnStarting && !now.attacks?.busy && !now.attacks?.review)
            launch(live);
          else sync();
        } catch(error) {stopOnError('读取先攻与当前棋子',error);}
      },550);
    }
  }
  const hide=()=>{if (doc.hidden) interrupt('视图不可见，已暂停托管');};
  doc.addEventListener('visibilitychange',hide);
  return {refresh,focusTarget:cooperate.target,
    adopt(turn,report,choice) {
      if (timer || member(turn) && !paused) interrupt('单步执行中，托管已暂停');
      view.stage.focus();
      launch(turn,{report,choice});
    },
    autoReaction(turn,kind) {
      const ctx=view.getContext();
      if (paused || !member(turn) || !valid(ctx) || suspended(ctx) || owner!==ctx.game.user || !canAdvise(ctx,turn)) return false;
      if (automatic.has(kind)) return true;
      if (!paidReactions.has(kind)) return false;
      const preference=ctx.game.settings.get(ATTACK_MODULE,kind+'Reaction');
      return preference==='auto' || preference!=='off' && (ctx.game.settings.get(ATTACK_MODULE,'npcAutoReactions')===true ||
        ctx.game.settings.get(ATTACK_MODULE,'npcSpendReactions')===true);
    },
    interrupt(reason) {
      if (job || timer || view.failed || view.parked || view.windowControls?.collapsed)
        interrupt(typeof reason==='string'?reason:'已暂停托管，已提交的结算仍会完成');
    },
    cancel(){ if (!job && !timer) return false; interrupt('已停止后续步骤');return true; },
    dispose(){disposed=true;doc.removeEventListener('visibilitychange',hide);reset('');bar.remove();toggle.remove();}
  };
}
