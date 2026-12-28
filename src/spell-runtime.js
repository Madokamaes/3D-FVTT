import { expertDivination } from './class-wizard-school.js';
import { gameRules, waterSurface } from './combat-rulings.js';
import { weaveWard } from './class-abjuration.js';
import { endStoppedTime } from './abilities/time-stop.js';
import { combatRoll } from './combat-impact.js';
import { startTimeStop } from './spell-time.js';
import { ATTACK_MODULE as ID, attackTurn, bodyStamp, poseStamp } from './basic-attack.js';
import { unseen } from './basic-attack-rules.js';
import { activeGM, recordFor, saveResources, resourceUpdate, spellPayment } from './combat-resources.js';
import { consumeSpell, readSpell, spellBlock } from './spell-activity.js';
import { chooseEssence,verifyEssence } from './spell-links.js';
import { breakVeil } from './class-psionics.js';
import { completeWarp,prepareWarp,verifyWarp } from './spell-warp.js';
import { prepareControl,verifyControl } from './spell-manipulation.js';
import { spendPool } from './class-features.js';
import { blessedHealer } from './class-restoration.js';
import { recordOverchannel,overchannelCost } from './class-overchannel.js';
import { recordChain } from './class-invocations.js';
import { pushAway } from './combat-tactics.js';
import { moveBody, planAttraction } from './combat-motion.js';
import { choosePulse } from './abilities/strike-motion.js';
import { chooseReality } from './abilities/reality-break.js';
import { voluntaryTarget } from './abilities/constraint-spells.js';
import { temporalShunt } from './combat-reaction-spells.js';
import { hiddenToken, planSpell, spellIntent, targetStamp } from './spell-targets.js';
import { counterSpell } from './spell-counter.js';
import { counterSource } from './abilities/spell-copy.js';
import { sameRemedy } from './spell-cleansing.js';
import { chooseEnchant, verifyEnchant } from './class-weapon-enchant.js';
import { chooseBlade, verifyBlade, resolveBlade } from './blade-strike.js';
import { checkArmament } from './armament-state.js';
import { createRubble } from './spell-zones.js';
import { breakInvisibility } from './spell-invisibility.js';
import { chooseCalm,verifyCalm,offensiveAction } from './abilities/pacification.js';
import { prepareSustain,stormDamage,refreshSustain } from './abilities/ongoing-spells.js';
import { validateMetal } from './abilities/heated-metal.js';
import { castingTest } from './abilities/affliction-actions.js';
import { acceptBoon, dieBoon } from './class-die-boons.js';
import { approveCommand, verifyCommand } from './spell-command.js';
import { beginFocus, endFocus, prepareSpellDamage } from './spell-damage.js';
import { conditionData, conditionOf, effectsOf } from './spell-effects.js';
import { confirmSpells, reportCast, resolveTargets } from './spell-results.js';
import { checkSpiritual } from './class-spiritual-weapon.js';
import { chooseExemptions,zoneBudget } from './abilities/fixed-zones.js';
import { spellRule } from './abilities/spells.js';
import { chooseCurse,checkChannels } from './abilities/turn-effects.js';
import { checkRestoration, prepareRestoration } from './abilities/restoration.js';

const stale = () => { throw Error('施法条件已变化，请重新瞄准'); };
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
export const interruptedSpell = '施法结算中断，请 GM 核对环位、反应、专注、状态和各目标生命后校正，勿重新施放';

// Only controlled NPCs that passed the ward, immunity and survival checks
// in highTarget / thresholdTarget reach this point.
async function prepareDeath(ctx,entry,spell) {
  const cls=(ctx.CONFIG??globalThis.CONFIG).ActiveEffect?.documentClass;
  const data=(await cls?.fromStatusEffect?.('dead'))?.toObject();
  if (!data || ![...(data.statuses??[])].includes('dead') || typeof entry.actor.createEmbeddedDocuments!=='function')
    throw Error('未确认原生死亡状态，未施法，请 GM 裁决');
  delete data._id;
  if (ctx.offlineCombat!==true && (!gameRules(ctx) || ctx.game.settings.get(ID,'spatialSpells')!=='auto')) {
    const name=String(entry.token.document.name||'该 NPC').replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
    const accepted=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:(spell.id==='divine-word'?'圣言术':'律令死亡')+' · GM 核对'},
      content:'<p>'+name+(spell.id==='divine-word'?' 的当前生命不超过 20，魅力豁免失败时触发直接死亡。':' 的当前生命不超过 100。')+
        '若未被反制，防死结界可抵消一次直接死亡。否则将标记死亡并结束专注，不扣除生命或临时生命。请先核对特殊保护。</p>',
      yes:{label:'确认并施法'},no:{label:'取消，不消耗动作与环位'},defaultYes:false,rejectClose:false
    });
    if (accepted!==true) throw Error('GM 未批准直接死亡，未施法');
  }
  return data;
}

function readTurn(ctx,user,request,reserved,committedPose) {
  const {game} = ctx, turn = attackTurn(ctx,user,{spellOnly:true});
  if (!turn || turn.stamp !== request.turn || !activeGM(game) || !user.active || game.users.get(user.id)!==user
    || !user.isGM && user.viewedScene!==turn.scene.id || game.paused
    || (committedPose ? poseStamp(turn.source)!==committedPose : bodyStamp(turn.source)!==request.actor)
    || (reserved ? turn.record?.id !== reserved || !turn.record?.pending : request.previous !== (turn.previous?.id ?? ''))) stale();
  return turn;
}

function readPlan(ctx,user,request,reserved,borrow) {
  const turn = readTurn(ctx,user,request,reserved);
  const activity = turn.actor.items.get(request.item)?.system?.activities.get(request.activity);
  const spell = borrow ? borrow(ctx,turn) : readSpell(ctx,turn,activity,request.slot,undefined,request.magic);
  checkArmament(ctx,turn,spell);
  if (spell.spiritualWeapon) checkSpiritual(ctx,turn);
  const reason = spellBlock(ctx,{...turn,record:{...turn.record,pending:false}},spell);
  if (reason) throw Error(reason);
  const plan = planSpell(ctx,turn,spell,request.aim,{execute:true,user});
  if (plan.reason) throw Error(plan.reason);
  const intent = spellIntent(turn,plan);
  if (intent.revision !== request.revision || spell.replace !== request.replace) stale();
  // The submitted IDs are stale-preview guards, never an allow-list. A
  // malicious request cannot opt a friend out or add an out-of-range target.
  const shown = new Map(request.shown);
  if (shown.size !== request.shown.length || plan.heightened && !shown.has(plan.heightened)) stale();
  // A strict preview omits Actor data. Intelligence immunity is always
  // evaluated by the GM, even where players may preview save chances.
  if ((plan.privacy==='strict' || spell.id==='synaptic-static') && spell.shape.kind!=='token') {
    for (const e of plan.entries) if (e.ineligible && shown.get(e.token.id)?.startsWith(poseStamp(e.token)+'|'))
      shown.delete(e.token.id);
  }
  for (const entry of plan.targets) {
    const t = entry.token;
    if (shown.has(t.id)) {
      if (!user.isGM && hiddenToken(t) || shown.get(t.id) !== targetStamp(entry)) stale();
      shown.delete(t.id);
    } else if (t===turn.source || spell.shape.kind==='token' || spell.selective || spell.id==='faerie-fire' ||
      !turn.scene.tokenVision && !hiddenToken(t) && !unseen(entry.actor.statuses)) stale();
    if (['pending','paused'].includes(t.document.movement?.state)
      || (spell.damage || spell.heal) && typeof entry.actor.applyDamage !== 'function') stale();
  }
  if (shown.size) stale();
  return {turn,spell:plan.spell,plan};
}

export async function castSpell(user, request, env, borrow) {
  if (!validId(request.item) || !validId(request.activity) || !Array.isArray(request.shown) || request.shown.length>64
    || request.shown.some(p=>!Array.isArray(p) || !validId(p[0]) || typeof p[1]!=='string' || p[1].length>300)) stale();
  const {getContext,post,reactions,warn,newId,areas} = env;
  const ctx = getContext(), policy = ctx.game.settings.get(ID,'spatialSpells'), automatic=gameRules(ctx);
  if (!['auto','confirm'].includes(policy)) stale();
  const {turn,plan} = readPlan(ctx,user,request,undefined,borrow);
  let spell=plan.spell;
  const id = newId(), damageConfig = prepareSpellDamage(spell,ctx);
  const needsConditions = spell.statuses.length || spell.when.follow;
  const branch=plan.targets[0]?.branch;
  const conditions = needsConditions && !spell.command ? await conditionData(ctx,spell,branch) : [];
  if (spell.support && dieBoon(spell.id)) await acceptBoon(ctx,turn,spell,plan.targets[0]);
  let death=null;
  for (const entry of plan.targets) if (entry.branch==='kill') death=await prepareDeath(ctx,entry,spell);
  const rubble=spell.when.terrain==='rubble';
  if (rubble && !spell.gameRules && ctx.offlineCombat!==true) {
    const {x,y,elevation,direction}=plan.point;
    const yes=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:'土石喷发 · GM 核对地形'},
      content:'<p>中心像素 ('+x+', '+y+')，高程 '+elevation+'，方向 '+direction+'°。请确认施法者看得见地面，20 尺方形内无隔墙、悬空或其他楼层。</p>'+
        '<p>施法生效后会在场景永久生成可编辑的碎石困难地形。每 5 尺见方至少需 1 分钟人工清理，请在原生区域层编辑或删除。</p>',
      yes:{label:'确认地形并继续'},no:{label:'取消，不消耗动作与环位'},defaultYes:false,rejectClose:false
    });
    if (yes!==true) throw Error('土石喷发需要 GM 确认地形，未消耗动作与环位');
  }
  const mappedWater=spell.gameRules && spell.id==='control-water' && spell.when.vortex &&
    waterSurface(turn.scene,[plan.point],true)!==undefined;
  if (spell.cardDecision && !mappedWater) {
    // Read the mismatch from the GM's freshly validated rule, never the request.
    const text=spell.cardDecision.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const agreed=ctx.offlineCombat!==true && await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:'GM 核对旧版战斗卡'},content:'<p>'+text+'</p><p>是否仅本次按上述规则施放？原物品不变。</p>',
      yes:{label:'按规则施放'},no:{label:'取消，不扣费'},defaultYes:false,rejectClose:false
    });
    if (agreed!==true) throw Error('旧卡差异未确认，未消耗动作与环位');
  }
  if (spell.legacyConflict) {
    // The original native damage and old overtime instructions disagree.
    // An absent GM dialog (including a headless run) is never consent.
    const level=spell.cost.level;
    const accepted=ctx.offlineCombat!==true && await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:'昆虫疫群 · GM 核对旧卡'},
      content:'<p>旧持续效果使用 d8，旧正文的升环起点也与原生活动不符。是否仅本次按 2014 版原生活动统一结算？</p>'+
        '<p>五环 4d10，每升一环加 1d10。本次使用 '+level+' 环位，建立、首次进入和结束回合时各按 '+
        (level-1)+'d10 穿刺伤害结算，体质豁免成功减半。视力察觉的轻度遮蔽请 GM 核对。</p>',
      yes:{label:'按原生活动施放'},no:{label:'取消，不消耗动作与环位'},defaultYes:false,rejectClose:false
    });
    if (accepted!==true) throw Error('昆虫疫群旧卡需要 GM 确认伤害，未消耗动作与环位');
  }
  const enchant=spell.enchant?await chooseEnchant(ctx,turn,spell,plan.targets[0],user):null;
  const cast = {turn,spell,plan,id,request,damageConfig,conditions,death,enchant,mappedWater};
  await prepareWarp(ctx,env,cast);
  await prepareControl(ctx,env,cast);
  if (spell.id==='tether-essence') await chooseEssence(ctx,cast);
  if (spell.id==='pulse-wave') cast.pull=spell.option?spell.option==='pull':await choosePulse(ctx);
  if (spell.id==='reality-break') cast.reality=await chooseReality(ctx,spell);
  if (spell.id==='calm-emotions') cast.calm=await chooseCalm(ctx,cast);
  if (spellRule(spell.id).willing) cast.consent=await voluntaryTarget(ctx,cast);
  if (spell.sustain) await prepareSustain(ctx,cast);
  if (spell.blade) cast.blade=await chooseBlade(ctx,cast,user);
  if (spell.restoration) cast.restoration=await prepareRestoration(ctx,spell,plan.targets);
  if (spell.id==='bestow-curse' && spell.item.type==='spell') cast.curse=spell.option??await chooseCurse();
  const budget=zoneBudget(spellRule(spell.id),spell.cost.level);
  if (budget?.exemptions) cast.exemptions=await chooseExemptions(ctx,budget,turn.source);
  if (spell.command) await approveCommand(ctx,cast);
  const reservation = resourceUpdate(turn,id,{pending:true});
  // Updating synthetic Actor HP, slots or effects can update Token._stats.
  // From the first authorized write on, guard identity and pose separately.
  let pose = poseStamp(turn.source);
  const original = new Map(plan.targets.map(e=>[e,{stamp:targetStamp(e),pose:poseStamp(e.token)}]));
  const replaced=spell.replace && turn.actor.effects.get(spell.replace);
  const itemVersion=spell.item._stats?.modifiedTime;
  let expected=request;
  const check = entry => {
    const fresh = getContext(), current = readTurn(fresh,user,request,id,pose);
    if (current.actor!==turn.actor || current.combat!==turn.combat || current.scene!==turn.scene
      || fresh.game.settings.get(ID,'spatialSpells')!==policy || gameRules(fresh)!==automatic) stale();
    if (entry && (fresh.canvas.tokens.get(entry.token.id)!==entry.token || entry.actor!==entry.token.document.actor
      || poseStamp(entry.token)!==original.get(entry)?.pose)) stale();
  };
  const preflight = reserved => {
    verifyWarp(ctx,cast);
    verifyControl(ctx,env,cast);
    verifyEssence(ctx,cast);
    if (spell.command) verifyCommand(ctx,cast);
    if (cast.metal) validateMetal(cast);
    const live = readPlan(getContext(),user,expected,reserved,borrow);
    if (enchant) verifyEnchant(getContext(),cast);
    if (cast.blade) verifyBlade(getContext(),cast);
    if (mappedWater && waterSurface(turn.scene,[live.plan.point],true)===undefined ||
      live.spell.cardDecision!==spell.cardDecision ||
      live.turn.actor!==turn.actor || live.turn.combat!==turn.combat || live.spell.item!==spell.item
      || (!cast.replaced && live.spell.activity!==spell.activity) || live.spell.activity.id!==spell.activity.id ||
      live.spell.activity.type!==spell.activity.type || live.spell.scaled.type!==spell.scaled.type ||
      spell.item._stats?.modifiedTime!==itemVersion ||
      live.spell.wounded!==spell.wounded || live.spell.maximizePlant!==spell.maximizePlant || live.plan.targets.length!==plan.targets.length) stale();
    const now = new Map(live.plan.targets.map(e=>[e.token,e]));
    if (plan.impacts) {
      const exposures=p=>JSON.stringify(p.impacts?.map(group=>group.map(e=>[e.token.id,e.cover,e.save])));
      if (exposures(plan)!==exposures(live.plan)) stale();
    }
    for (const e of plan.targets) {
      const current = now.get(e.token);
      if (spell.restoration) checkRestoration(ctx,cast,e);
      if (cast.calm) verifyCalm(ctx,cast,e);
      if (current?.actor!==e.actor || current.branch!==e.branch || current.deathWard!==e.deathWard || !sameRemedy(current.remedy,e.remedy) ||
        targetStamp(current)!==original.get(e).stamp
        || JSON.stringify(current.save)!==JSON.stringify(e.save)) stale();
    }
    // Deleting the selected concentration effect resets its parent Actor in
    // v13. Item5e may now own a fresh Activity instance. Rebind the whole
    // validated spell, including the scaled clone and payment, never just
    // a method from the new instance onto old targeting or charge data.
    if (cast.replaced && (spell.replace || live.spell.activity!==spell.activity)) {
      spell=plan.spell=cast.spell=live.spell;
      cast.damageConfig=prepareSpellDamage(spell,ctx);
    }
  };
  const falling=new Set();
  const arrived=entry=>{
    if (entry.token===turn.source) pose=poseStamp(entry.token);
    if (original.has(entry)) original.get(entry).pose=poseStamp(entry.token);
    else if (entry.token!==turn.source) stale();
  };
  const trackBolt=(entry,primary)=>{
    if (spell.id!=='chaos-bolt' || ![...original.keys()].some(e=>e.token===primary) ||
        [...original.keys()].some(e=>e.token===entry.token || e.actor===entry.actor)) stale();
    original.set(entry,{stamp:targetStamp(entry),pose:poseStamp(entry.token)});
    check(entry);
  };
  const forceStep=async (entry,dest)=>{
    check(entry);
    const token=entry.token;
    if (!dest || !await moveBody(env,token,[dest],()=>check(entry))) return false;
    // Only a confirmed native movement of the caster can change this stamp.
    if (token===turn.source) pose=poseStamp(token);
    original.get(entry).pose=poseStamp(token);
    check(entry);
    if (!env.gravity.canStay(token)) falling.add(token);
    env.gravity.queue(token);
    return true;
  };
  const attract=async entry=>{
    if (!spell.attract && !(spell.id==='gravity-fissure' && entry.fringe)) stale();
    check(entry);
    if (!ctx.allowMovement) return '移动已关闭';
    const dest=planAttraction(ctx,entry.token,entry.body,entry.fringe??plan.point,falling,env.gravity.canStay(entry.token));
    return await forceStep(entry,dest)?'已沿直线拉向中心':'已在中心或受到阻挡';
  };
  const repel=async (entry,distance,pull=false)=>{
    check(entry);
    const msg=await pushAway(ctx,env,turn.source,entry.token,distance,()=>check(entry),pull);
    check();
    // Authorize only the position just confirmed by this cast's native
    // movement. Other changes still invalidate the remaining rays.
    original.get(entry).pose=poseStamp(entry.token);
    return msg;
  };
  if (needsConditions || death || spell.legacyConflict || spell.cardDecision || rubble || enchant || spell.restoration) preflight();
  let stage = '预留行动';
  try {
    await saveResources(turn,reservation);
    check();
    // In both editions starting a second concentration spell ends the old
    // focus, even if Counterspell stops the new spell. Revalidate the exact
    // selected effect before deletion. Only rebase the actor revision caused
    // by that deletion, keeping the original item and recipient snapshots.
    if (spell.replace) {
      stage='替换专注';
      preflight(id);
      if (!replaced || turn.actor.effects.get(spell.replace)!==replaced) stale();
      await endFocus(turn.actor,spell.replace);
      check();
      cast.replaced=spell.replace;
      expected={...request,actor:bodyStamp(turn.source),replace:null,revision:spellIntent(turn,plan).revision};
      preflight(id);
    }
    stage = '施法前检定';
    cast.castingTest=await castingTest(ctx,turn,spell,()=>preflight(id));
    stage = '反制';
    cast.counter = cast.castingTest?.success===false?{stopped:true,preserveSlot:false}:
      spell.continuation || spell.cost.storage?{stopped:false,preserveSlot:true}:await counterSpell(ctx,turn,counterSource(spell),reactions,()=>preflight(id));
    preflight(id);
    stage = '施法消耗';
    let {stopped,preserveSlot} = cast.counter;
    // Modern Counterspell cancels the slot cost before any slot write.
    if (!spell.continuation) await consumeSpell(spell,{preserveSlot,game:ctx.game,check});
    if (spell.cost.selection==='class-chains-of-carceri' && !spell.continuation && cast.castingTest?.success!==false)
      await recordChain(cast,check);
    if (!stopped && !spell.continuation && !spell.cost.storage && spell.item.type==='spell' && !spell.subtle) {
      cast.shunt=await temporalShunt(ctx,turn,check);
      if (cast.shunt?.stopped) cast.counter.stopped=stopped=true;
    }
    if (stopped && spell.attack) await breakInvisibility(ctx,turn.actor);
    check();
    if (!spell.bonus) await checkChannels(ctx,turn.combat,check,turn.source,null,spell.cost.focus);
    if (spell.pool) await spendPool(turn.actor,spell.pool,check);
    const paid = {...reservation,...spellPayment(turn,spell.payment ?? spell.activity,spell.cost.slot && !preserveSlot)};
    if (spell.quickened) paid.quickened=true;
    if (spell.apotheosis) paid.techniques=[...new Set([...paid.techniques,'arcane-apotheosis'])];
    await saveResources(turn,paid);
    check();
    let outcome = {shared:{rolls:[]},rows:[]};
    if (!stopped) {
      if (spell.item.type==='spell' && !spell.continuation) {
        if (spell.item.system.school==='abj') cast.schoolNote=await weaveWard(ctx,turn.actor,spell,check);
        if (spell.item.system.school==='div') cast.schoolNote=await expertDivination(ctx,cast,check);
        check();
      }
      if (spell.overchannel) {
        stage='超限导能';
        await recordOverchannel(ctx,cast,check);
      }
      stage = '专注与区域';
      if (spell.sustain) stormDamage(cast);
      cast.focus = await beginFocus(turn,spell,id,check);
      check();
      if (spell.when.zone) await areas.create(cast,check);
      if (rubble) {
        stage=spell.gameRules?'土石喷发 · 临时碎石地形':'土石喷发 · 永久碎石地形';
        await createRubble(cast,check);
        cast.rubble=true;
      }
      stage = '豁免、伤害和状态';
      const thunder=spell.id==='thunder-step';
      if (thunder) await completeWarp(ctx,env,cast,[],arrived,check);
      const affected=thunder?plan.targets.filter(e=>!cast.travel.some(p=>p.entry.token===e.token)):plan.targets;
      if (cast.blade) outcome=await resolveBlade(ctx,cast,env,check);
      else if (spell.id==='time-stop') {
        const roll=await combatRoll(ctx,'1d4');
        check();
        if (!Number.isInteger(roll.total) || roll.total<1 || roll.total>4) throw Error('时间停止回合数无效');
        cast.extraTurns=roll.total+1;
        outcome.shared={rolls:[roll],total:cast.extraTurns};
      } else if (spell.when.initial) outcome = await resolveTargets(ctx,cast,affected,{
        ...env,check,repel,attract,forceStep,trackBolt,approve:env.approve ?? confirmSpells
      });
      if (cast.travel && !thunder) await completeWarp(ctx,env,cast,outcome.rows,arrived,check);
      // Payment has already occurred. Retain the paid reservation and the
      // per-recipient audit until a GM resolves the unknown native save.
      if (outcome.rows.some(r=>r.needsReview)) throw Error('豁免回执不完整');
      if (spell.sustain) await refreshSustain(ctx,cast,outcome.rows,check);
      if (!spell.enhance && !spell.support && !spell.heal && !spell.cleanse && !cast.calm && !spell.restoration &&
        (spell.attack || spell.save || spell.damage || spell.high))
        await offensiveAction(ctx,turn,outcome.rows.filter(r=>r.entry && !r.skippedDead && (!spell.attack || r.attack)).map(r=>r.entry.token),check,false);
      await blessedHealer(ctx,cast,outcome.rows,env.hooks,check);
      if (spell.overchannel) {
        stage='超限导能反噬';
        await overchannelCost(ctx,cast,env.hooks,check);
      }
      if (spell.attack || outcome.rows.some(r=>r.save)) await breakVeil(turn.actor,check);
      if (cast.focus && !spell.sustain && !spell.when.zone && spell.statuses.length &&
        !plan.targets.some(e=>effectsOf(e.actor).some(f=>conditionOf(f)?.cast===id))) {
        check();
        await endFocus(turn.actor,cast.focus.id);
      }
    }
    check();
    stage = '施法记录';
    const receipt = await reportCast(ctx,cast,outcome,post);
    check();
    const final={...paid,...cast.riderPayment,...reactions.counterPayment?.(turn,id),pending:false};
    if (!stopped && !cast.extraTurns) endStoppedTime(turn,[...outcome.rows.map(r=>r.entry?.token),
      ...plan.targets.map(e=>e.token),...(cast.travel??[]).map(p=>p.entry.token)]);
    await saveResources(turn,cast.extraTurns?await startTimeStop(ctx,turn,final,cast.extraTurns,check):final);
    if (recordFor(turn.combat,turn.current)?.id!==id || recordFor(turn.combat,turn.current)?.pending) stale();
    return receipt;
  } catch (error) {
    warn(stage + ' · ' + interruptedSpell);
    console.warn('[3DFVTT] 空间施法中断',stage,error);
    if (!cast.audited && activeGM(ctx.game) && ctx.game.socket?.connected) {
      const partial = cast.outcome ?? {shared:{rolls:[]},rows:[]};
      await reportCast(ctx,cast,partial,post,{interrupted:stage}).catch(()=>{});
    }
    throw Error(interruptedSpell);
  }
}
