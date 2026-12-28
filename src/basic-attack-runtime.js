import { installAbjuration } from './class-abjuration.js';
import { observePublicAction } from './combat-intelligence.js';
import { withPortent } from './class-portent.js';
import { endStoppedTime } from './abilities/time-stop.js';
import { ammoRule, arrowSpread } from './abilities/equipment.js';
import { foeSlayer } from './class-ranger.js';
import { chooseDrink,drinkHeal } from './class-invocations.js';
import { rememberKi,rescueManeuver } from './class-battle-master.js';
import { deathStrike } from './class-rogue.js';
import { ATTACK_MODULE as ID, arrowFan, attackBlock, attackIntent, attackTurn, poseStamp, prepareAttack, turnWeapons } from './basic-attack.js';
import { consumeAdvantage, hitEffect, payRider, riderPlan, weaponRiders } from './class-strike.js';
import { checkSmite, nativeSmite, resolveSmite } from './class-smite-spells.js';
import { weaponEnchant } from './class-weapon-enchant.js';
import { wardDamage } from './armament-modifiers.js';
import { resolveLightning } from './class-ranger-hits.js';
import { addShroud, checkShroud, shroudDamage } from './class-spirit-shroud.js';
import { defendHit, mitigate, protectAttack } from './class-defense.js';
import { returnMissile } from './class-deflect-missiles.js';
import { inspireAttack } from './class-inspiration.js';
import { installClassEffects } from './class-lifecycle.js';
import { installFarStep } from './class-far-step.js';
import { buffOnHit } from './class-buffs.js';
import { installTurnHandoff } from './combat-handoff.js';
import { installCombatDeath } from './combat-death.js';
import { installDeathTurns } from './combat-death-turn.js';
import { installBoonPrompt, spendNativeBoon } from './class-die-boons.js';
import { installGravity } from './combat-gravity.js';
import { breakInvisibility } from './spell-invisibility.js';
import { offensiveAction } from './abilities/pacification.js';
import { breakVeil,homingStrike,soulBlade } from './class-psionics.js';
import { installBloom } from './spell-bloom.js';
import { installMonsterRules, monsterHit } from './monster-rules.js';
import { blink } from './combat-teleport.js';
import { actionInterrupted, runAction } from './combat-action-runtime.js';
import { impactOf, ownerImpacts, publicImpact } from './combat-impact.js';
import { renderImpactLog } from './combat-feedback.js';
import { applyLoadout, loadoutChange, loadoutStamp } from './combat-loadout.js';
import { activeGM as elected, spellRestriction, attackPayment, disengagePayment, installNativeEconomy, nativePayment, recordFor,
  resourceUpdate, saveResources as save, tokenResources } from './combat-resources.js';
import { installReactions } from './combat-reactions.js';
import { installSpellReactions,temporalShunt,barbsAttack } from './combat-reaction-spells.js';
import { installArtifice } from './class-artifice.js';
import { afterDamageRebuke } from './spell-rebuke.js';
import { rewardDefeat } from './class-defeat.js';
import { installOpportunity } from './combat-opportunity.js';
import { moveProhibited } from './combat-reach.js';
import { incapacitated,unseen } from './basic-attack-rules.js';
import { damageConfig, describeResult, rollWeapon } from './basic-attack-rolls.js';
import { arrowChoices, spendAmmunition } from './combat-ammunition.js';
import { castSpell, interruptedSpell } from './spell-runtime.js';
import { installSpellAreas } from './spell-areas.js';
import { resolveDamage } from './spell-damage.js';
import { endSanctuary,intercepted } from './abilities/interception.js';
import { installSpirits } from './abilities/summons.js';
import { meleeRetaliation } from './class-heroism.js';
import { checkChannels, retaliate } from './abilities/turn-effects.js';

const stale = '回合、目标、装备或攻击次数已变化，请重新瞄准';
const interrupted = '普攻未确认完成，请 GM 核对骰子、生命、弹药与次数，勿重复投掷';
const interruptedAction = '操作未确认，请 GM 核对装备、反应和行动记录，勿重复操作';
const refused = kind => kind === 'spell' ? 'GM 未确认本次施法，请核对回合、落点和可用资源'
  : kind === 'gates' ? '未确认借机范围，已停止前进，可重新规划'
  : kind ? 'GM 无法确认战斗操作，请核对回合、位置和装备' : 'GM 无法确认此次普攻，请核对回合、位置和装备';
const fail = reason => { throw new Error(reason); };
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
const author = m => m.author?.id ?? m.author;
const mode = game => game.settings.get(ID, 'basicAttacks');
const random = () => globalThis.foundry.utils.randomID();
const confirmDamage = ({ total }) => globalThis.foundry.applications.api.DialogV2.confirm({
  window: { title: '普通攻击 · GM 确认' }, yes: { label: '应用伤害' }, no: { label: '不扣血' },
  content: `<p>本次掷出 ${total} 点伤害。由 dnd5e 计算抗性、免疫与临时生命后应用一次？</p>`
});

// An intent carries identity and stale-state guards only. Never accept a
// formula, roll, defense, effect, number of attacks or damage from a requester.
function resolve(ctx, user, intent, reservation) {
  const { game, canvas } = ctx;
  const turn = attackTurn(ctx, user);
  if (!turn || !elected(game) || !user.active || game.users.get(user.id) !== user
    || (!user.isGM && user.viewedScene !== turn.scene.id) || turn.stamp !== intent.turn
    || !validId(intent.targetId)) fail(stale);
  const target = canvas.tokens.get(intent.targetId);
  const weapon = arrowChoices(turn,turnWeapons(turn)).find(w => w.key === intent.weapon);
  const reason = attackBlock(ctx, reservation ? { ...turn, record: { ...turn.record, pending:false } } : turn, weapon);
  if (reason) fail(reason);
  if (!target || !weapon || (reservation && (!turn.record?.pending || turn.record.id !== reservation))) fail(stale);
  if (intent.chain && (!weapon.offhand || !(target.document.actor?.system.attributes.hp?.value > 0))) fail(stale);
  const live = attackIntent(turn, weapon, target);
  if (live.actor !== intent.actor || live.target !== intent.target || live.revision !== intent.revision || live.used !== intent.used
    || (!reservation && live.previous !== intent.previous)) fail(stale);
  if ([turn.source, target].some(t => ['pending','paused'].includes(t.document.movement?.state))) fail('请等棋子移动完成');
  const plan = prepareAttack(ctx, turn, weapon, target, { execute: true, user, power:intent.power===true,fragments:intent.fragments,rider:intent.rider });
  if (plan.reason) fail(plan.reason);
  if (attackIntent(turn, weapon, target, plan).geometry !== intent.geometry) fail(stale);
  if (!plan.fragments && intent.fragments!==undefined) fail(stale);
  return { turn, target, plan, weapon, user, rider:riderPlan(ctx,turn,weapon,intent.rider,plan,target) };
}

function card({ turn, target, plan }, result, summary, request, game) {
  const { item, activity, attackMode } = plan;
  const gmMode = game.settings.get('core', 'rollMode');
  const publish = request.rollMode === 'publicroll' && gmMode === 'publicroll';
  const blind = request.rollMode === 'blindroll' || gmMode === 'blindroll';
  const gmOnly = blind || gmMode === 'selfroll' || request.user === game.user.id;
  return { speaker: { scene: turn.scene.id, token: turn.source.id, actor: turn.actor.id },
    whisper: publish ? [] : gmOnly ? [game.user.id] : [request.user, game.user.id], blind,
    rolls: result.rolls, flavor: request.kind === 'legendary' ? '三维传奇攻击' : request.kind === 'opportunity' ? '三维借机攻击' : attackMode === 'offhand' ? '三维副手攻击' : '三维普通攻击', sound: globalThis.CONFIG?.sounds?.dice,
    flags: {
      // Do not set dnd5e.targets. Its tray independently compares against raw
      // AC and would both disclose it and misreport attacks against cover.
      dnd5e: { item: { id: item.id, uuid: item.uuid, type: plan.subject?.item.type??item.type },
        activity: { id: activity.id, uuid: activity.uuid, type: plan.subject?.type??'attack' },
        messageType: 'roll', roll: { type: 'attack', attackMode } },
      [ID]: { attackResult: { id: request.id, target: target.id, summary, hit:result.hit===true, resourceId: request.resourceId } }
    } };
}

export function installBasicAttacks({ hooks, getContext, getView, confirm = confirmDamage, approve, newId = random, decide, autoReaction,
  post = data => globalThis.ChatMessage.create(data), warn = text => globalThis.ui.notifications.warn(text) }) {
  let working = false, waiting = null;
  const handoff=installTurnHandoff(hooks,getContext);
  installBoonPrompt(getContext);
  const handled = new Set();
  const reactions = installReactions({ hooks, getContext, newId, warn, decide, autoReaction });
  installArtifice(getContext().game,reactions);
  installAbjuration(getContext().game,reactions);
  const opportunities = installOpportunity({ getContext, newId, reactions, strike });
  const spells = {hooks,getContext,getView,newId,warn,post,approve,reactions,opportunities,autoReaction,strike,busy:()=>working};
  const areas = spells.areas = installSpellAreas(spells);
  installCombatDeath(spells);
  installDeathTurns(spells);
  spells.monsters=installMonsterRules(spells);
  installSpellReactions(spells);
  installClassEffects(spells);
  installFarStep(spells);
  spells.gravity=installGravity(spells);
  installBloom(getContext);
  async function strike(current, request, check) {
    const { game, CONFIG } = getContext(), config = CONFIG ?? globalThis.CONFIG;
    const { target } = current, policy = mode(game);
    let {plan}=current;
    const damage = current.damage ?? damageConfig(plan, config, game.system);
    const {turn}=current, from=poseStamp(turn.source), defender=target.document.actor;
    let to=poseStamp(target);
    const committed=()=>{
      const ctx=getContext(), user=current.user;
      const record=recordFor(turn.combat,turn.current);
      if (ctx.game!==game || !elected(game) || !game.socket.connected || game.paused || mode(game)!==policy || game.combat!==turn.combat
        || (!request.kind || ['fragment','blade','conjured'].includes(request.kind)) && (!record?.pending || record.id!==request.resourceId)
        || user && (!user.active || game.users.get(user.id)!==user || !user.isGM &&
          (user.viewedScene!==turn.scene.id || turn.actor.testUserPermission?.(user,'OWNER')!==true))
        || ctx.canvas.tokens.get(turn.source.id)!==turn.source || turn.source.document.actor!==turn.actor
        || ctx.canvas.scene!==turn.scene || tokenResources(ctx,turn.source)?.stamp!==turn.stamp
        || ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==defender
        || poseStamp(turn.source)!==from || poseStamp(target)!==to) fail(interrupted);
    };
    let paid=false, shroud;
    const recheck = () => {
      committed();
      if (plan.enchant && weaponEnchant(getContext(),turn,plan.item)?.effect!==plan.enchant.effect) fail(interrupted);
      if (shroud) checkShroud(getContext(),turn,shroud);
      if (!paid) check();
    };
    recheck();
    if (await intercepted(getContext(),spells,turn,target,committed)) {
      await endSanctuary(getContext(),turn.actor,committed);
      return {hit:false,damage:[],rolls:[],total:0,summary:'庇护术 · 本次攻击未生效',private:true};
    }
    plan=current.plan=await protectAttack(getContext(),turn.source,target,plan,reactions,recheck);
    if (!request.kind) plan.shunt=async()=>{
      recheck();
      const attempt=await temporalShunt(getContext(),turn,committed,true);
      if (attempt) paid=true;
      return attempt;
    };
    plan.rerollHit=async r=>{
      recheck();
      if (await barbsAttack(getContext(),turn,r,plan,committed)) paid=true;
    };
    if (!plan.deflected) plan.portent=run=>withPortent(getContext(),turn.actor,'attack',recheck,run);
    if (!current.weapon?.fragment) plan.slayer=foeSlayer(getContext(),turn,target);
    const result = await rollWeapon(plan,damage,config,recheck,game.settings,
      r => defendHit(getContext(),turn.source,target,plan,r,damage,reactions,recheck),async (r,data)=>{
        if (current.rider) {
          recheck();
          paid=true;
          await payRider(getContext(),current,r,committed,reactions);
        }
        const ctx=getContext();
        if (!current.weapon?.fragment && !current.weapon?.conjured) {
          weaponRiders(ctx,current,r,data,true);
          await chooseDrink(ctx,current,r,data,recheck);
        }
        shroud=addShroud(ctx,turn,target,data);
    },current.weapon?.fragment?null:async(r,ac)=>{
        recheck();
        await inspireAttack(getContext(),turn,r,ac,committed);
        if (r.attackTotal!=null) paid=true;
        if (!r.hit && soulBlade(current.weapon)) {
          await homingStrike(getContext(),current,r,ac,committed);
          if (r.attackTotal!=null) paid=true;
        }
        if (!r.hit && await rescueManeuver(getContext(),current,r,ac,committed)) paid=true;
      });
    if (!result.shield) recheck();
    if (result.hit) await deathStrike(getContext(),current,result,committed);
    const ward=result.hit && !plan.range.ranged && defender!==turn.actor && meleeRetaliation(getContext(),defender);
    const response=result.hit && buffOnHit(getContext(),turn,target,plan.range);
    if (result.hit && (policy === 'auto' || await confirm(result))) {
      recheck();
      const multiplier=await mitigate(getContext(),turn.source,target,plan,result,reactions,recheck);
      checkSmite(getContext(),result);
      if (shroud) checkShroud(getContext(),turn,shroud);
      wardDamage(getContext(),defender,plan,result);
      await resolveDamage(getContext(),hooks,target.document.actor,result,committed,current.weapon?.fragment?multiplier*arrowSpread.multiplier:multiplier);
      if (shroud) await shroudDamage(getContext(),turn,shroud,result,committed,warn);
      if (!current.weapon?.fragment) await monsterHit(getContext(),current,result,committed,()=>{to=poseStamp(target);});
      if (result.dropped) await rewardDefeat(getContext(),spells,turn.source,target,request,committed);
    }
    // Removing the marker changes the Actor revision. Finish the attack's
    // guarded rolls first, as for Guiding Bolt, including on a miss.
    if (plan.consumePenalty) await plan.consumePenalty(committed);
    if (result.payment?.drinkAt) await drinkHeal(getContext(),turn,result,hooks,committed);
    if (plan.arm?.lightning) await resolveLightning(getContext(),spells,current,result,committed);
    await endSanctuary(getContext(),turn.actor,committed);
    await consumeAdvantage(defender,committed);
    await plan.afterRoll?.(result.hit,committed);
    await result.finishImage?.(committed);
    if (current.rider?.kind==='brutal') (result.payment??={}).brutal=true;
    rememberKi(current,result);
    await breakInvisibility(getContext(),turn.actor);
    await offensiveAction(getContext(),turn,[target],committed,true);
    await breakVeil(turn.actor,committed);
    if (ward) await retaliate(getContext(),spells,turn.source,ward,committed);
    if (response) await response(spells,committed);
    if (result.hit && !current.weapon?.fragment && !current.weapon?.conjured) {
      await hitEffect(getContext(),current,result,committed,spells,()=>{to=poseStamp(target);});
      await resolveSmite(getContext(),current,result,spells,committed,()=>{to=poseStamp(target);});
    }
    if (plan.ammo?.item) await spendAmmunition(game,turn,current.weapon,plan.ammo,committed);
    const ammoName=ammoRule(plan.ammo?.kind)?.name;
    const prefix=request.kind==='returnMissile'?'拨挡飞弹 · 反掷 · ':soulBlade(current.weapon)?'念刃 · ':request.kind==='antagonize'?'敌意术 · ':request.kind==='blade'?'剑术戏法 · ':request.kind==='conjured'?'法术武装 · ':
      current.weapon?.fragment?'多靶箭 · 次目标半伤 · ':ammoName?ammoName+' · ':'';
    const summary = prefix+describeResult(plan, result);
    if (!elected(game)) fail(stale);
    endStoppedTime(turn,[target]);
    const data = card(current, result, summary, request, game);
    if (prefix) data.flavor=prefix+data.flavor;
    const blade=soulBlade(current.weapon)?'psychic-blades':request.kind==='conjured' &&
      ['flame-blade','shadow-blade'].includes(current.weapon.key)?current.weapon.key:null;
    if (blade && !plan.subject?.item.flags?.[ID]?.effect && !data.blind &&
        !turn.source.document.hidden && !turn.source.document.isSecret && !unseen(turn.actor.statuses))
      data.flags[ID].attackResult.manifest=blade;
    const impact=publicImpact(getContext(),target,result);
    if (impact) {
      data.flags[ID].impacts=[impact];
      if (result.hit && game.settings.get(ID,'attackDisclosure')==='exact') {
        const riders=[];
        if (result.payment?.sneak) riders.push('sneak-attack');
        if (current.rider && !current.rider.stopped) riders.push({smite:'divine-smite',eldritch:'eldritch-smite',
          stun:'stunning-strike'}[current.rider.kind]);
        if (riders.length) data.flags[ID].attackResult.riders=riders.filter(Boolean);
      }
    }
    else if (turn.scene.tokenVision) {
      if (!data.whisper.length) delete data.flags[ID].attackResult.target;
      else if (data.whisper.length===1 && data.whisper[0]===game.user.id) data.flags[ID].impacts=[impactOf(target,result)];
    }
    const message = await post(data);
    if (!message?.id || !elected(game)) fail(interrupted);
    if (!data.whisper.length && !impact) await ownerImpacts(getContext(),post,[impactOf(target,result)],{gm:true});
    if (result.focus || result.death) {
      const d=result.death;
      const state=d?.dead?'死亡 · 三次失败':d?'零生命倒地 · 死亡豁免失败 '+d.failure+'/3':'';
      const audit=await post({whisper:[game.user.id],content:[state,result.focus].filter(Boolean).join(' · '),
        speaker:{scene:current.turn.scene.id,token:target.id,actor:target.document.actor.id},
        flavor:d?'三维战斗 · 受伤后状态':'三维战斗 · 受伤后的专注检定',rolls:result.focusRolls ?? [],
        flags:{[ID]:{spellAudit:request.resourceId ?? request.id}}});
      if (!audit?.id || !elected(game)) fail(interrupted);
    }
    await afterDamageRebuke(spells,turn,target,result,committed,request.resourceId,current.rider?.payment);
    await returnMissile(spells,result,turn.source,request,committed);
    return { ...result, summary, private: data.whisper.length && !data.whisper.includes(request.user) };
  }

  async function splitArrow(current,request,user,lock,result,sourcePose,primaryPose) {
    const {plan,turn,target,weapon}=current;
    if (!plan.fragments || !result.hit || result.amount==null) return;
    const check=()=>{
      const ctx=getContext(),r=recordFor(turn.combat,turn.current);
      if (r?.id!==lock || !r.pending || !elected(ctx.game) || ctx.game.combat!==turn.combat ||
          ctx.canvas.tokens.get(turn.source.id)!==turn.source || tokenResources(ctx,turn.source)?.stamp!==turn.stamp ||
          !ctx.game.socket.connected || ctx.game.paused) fail(interrupted);
    };
    const validWeapon=()=>weapon.item._stats?.modifiedTime===current.issuedWeapon &&
      turn.actor.items.get(weapon.item.id)===weapon.item;
    let shots=0;
    for (const e of plan.fragments) {
      check();
      const ctx=getContext();
      const validUser=()=>{
        const fresh=getContext(),t=attackTurn(fresh,user);
        return user.active && fresh.game.users.get(user.id)===user && (user.isGM || user.viewedScene===turn.scene.id) &&
          t?.stamp===turn.stamp && t.actor===turn.actor && t.source===turn.source;
      };
      if (!validWeapon() || !validUser()) break;
      const w=turnWeapons(turn).find(v=>v.item===weapon.item && v.key===weapon.key.split('/ammo/')[0]);
      if (!w || ctx.canvas.tokens.get(target.id)!==target || poseStamp(target)!==primaryPose ||
          poseStamp(turn.source)!==sourcePose || turn.actor.system.attributes.hp.value<=0 || incapacitated(turn.actor.statuses)) break;
      const [live]=arrowFan(ctx,turn,w,target,{execute:true,user,fragments:[e.stamp]});
      if (!live || live.target!==e.target || live.actor!==e.actor || live.plan.activity.id!==weapon.activity.id ||
          JSON.stringify(live.stamp)!==JSON.stringify(e.stamp)) continue;
      await strike(live,{...request,id:newId(),kind:'fragment',resourceId:lock},()=>{
        check();
        if (!validWeapon() || !validUser()) fail(interrupted);
      });
      shots++;
    }
    check();
    result.summary+=' · 已分射 '+shots+'/'+plan.fragments.length+' 人';
  }

  async function changeGear(user, request) {
    const ctx = getContext(), turn = attackTurn(ctx,user);
    if (!turn || !elected(ctx.game) || !user.active || !user.isGM && user.viewedScene !== turn.scene.id
      || turn.stamp !== request.turn || request.previous !== (turn.previous?.id ?? '') || turn.record?.pending
      || turn.surprised || turn.commanded || turn.lethargic || turn.current.defeated || !(turn.actor.system.attributes.hp?.value > 0) || incapacitated(turn.actor.statuses)
      || ['pending','paused'].includes(turn.source.document.movement?.state)
      || turn.reactionPending || loadoutStamp(turn.actor) !== request.before || ctx.game.paused) fail(stale);
    if (turn.record?.sequence?.length) fail('请先完成或放弃已安排的连击');
    const next = loadoutChange(turn.actor,request.data);
    if (spellRestriction(turn.actor,turn.combat,'approach') || next.cost && spellRestriction(turn.actor,turn.combat,'flee'))
      fail('魅惑或恐惧术限制本次换装');
    if (next.cost > 1 || next.cost && (turn.action || !request.confirmShield)) fail('穿脱盾牌需要单独消耗动作');
    if (next.changes.some(i=>!user.isGM && !i.canUserModify?.(user,'update'))) fail(stale);
    const id = newId();
    const record = resourceUpdate(turn,id,{pending:true});
    const check = () => {
      const live = attackTurn(getContext(),user);
      if (!live || live.actor !== turn.actor || live.stamp !== turn.stamp || live.record?.id !== id
        || live.surprised || live.commanded || live.lethargic || live.current.defeated || !(live.actor.system.attributes.hp?.value > 0) || incapacitated(live.actor.statuses)
        || !live.record.pending || !elected(ctx.game) || !user.active || ctx.game.paused
        || !user.isGM && (user.viewedScene !== turn.scene.id || next.changes.some(i=>!i.canUserModify?.(user,'update')))) fail(stale);
    };
    try {
      await save(turn,record);
      if (loadoutStamp(turn.actor) !== request.before) fail(stale);
      await applyLoadout(turn.actor,next,check);
      if (next.cost) await checkChannels(getContext(),turn.combat,check,turn.source);
      await save(turn,{...record,pending:false,action:next.cost ? 'shield' : turn.action});
    } catch {
      warn('换装中断，请核对角色卡实际装备、武器组和动作，再校正记录');
      fail(interruptedAction);
    }
    return next.cost ? '已切换装备 · 穿脱盾牌消耗动作' : '已切换武器组';
  }

  async function execute(user, request) {
    // A posted native payment can race an effect triggered by its own
    // update. Wait for that queue once, then re-read the GM, turn and
    // previous receipt below. Never re-run the original activity.
    if (request.kind==='native' && !working && areas.busy) await areas.flush();
    if (working || areas.busy || request.kind !== 'native' && consuming()) fail('上一项战斗操作仍在结算');
    working = true;
    let reserved = false;
    try {
      const ctx = getContext(), { game } = ctx;
      if (!elected(game) || !user.active || game.users.get(user.id)!==user || !game.socket.connected) fail(stale);
      if (request.kind==='dieBoon') return await spendNativeBoon(ctx,user,request);
      if (request.kind === 'native') {
        const receipt = nativePayment(ctx,user,request);
        if (!receipt) fail(stale);
        const record=resourceUpdate(receipt.turn,newId(),receipt.patch);
        await save(receipt.turn,record);
        if (receipt.patch.action) await checkChannels(getContext(),receipt.turn.combat,()=>{
          if (recordFor(receipt.turn.combat,receipt.turn.current)?.id!==record.id) fail(interrupted);
        },receipt.turn.source);
        nativeSmite(receipt.turn,request,warn);
        return '已记录原生活动';
      }
      if (request.kind === 'technique' || request.kind === 'tactic') return await runAction(user,request,spells);
      if (request.kind === 'gates') return opportunities.gates(user,request);
      if (request.kind === 'spell') return await castSpell(user,request,spells);
      if (request.kind === 'blink') return await blink(user,request,spells);
      if (request.kind === 'opportunity') return await opportunities.opportunity(user,request);
      if (request.kind === 'gear') return await changeGear(user,request);
      if (request.kind === 'disengage') {
        const turn = attackTurn(ctx,user);
        if (!turn || turn.stamp !== request.turn || turn.action && !turn.haste || attackBlock(ctx,turn)
          || turn.action==='disengage' || turn.record?.techniques?.includes('disengage')
          || !user.isGM && user.viewedScene !== turn.scene.id || request.previous !== (turn.previous?.id ?? '')) fail(stale);
        await save(turn,resourceUpdate(turn,newId(),disengagePayment(turn)));
        return '已撤离 · 本回合移动不会触发普通借机攻击';
      }
      if (request.kind) fail(stale);
      const current = resolve(ctx, user, request), { turn, plan, target, weapon } = current;
      current.damage = damageConfig(plan, ctx.CONFIG ?? globalThis.CONFIG, game.system);
      const reservation = resourceUpdate(turn,newId(),{pending:true,hew:weapon.hew ? turn.record.hew : null});
      const check = () => {
        const live = resolve(getContext(), user, request, reservation.id);
        if (live.turn.combat !== turn.combat || live.turn.actor !== turn.actor || live.target !== target
          || live.plan.item !== plan.item || live.plan.activity !== plan.activity || live.plan.ac !== plan.ac
          || live.plan.formula !== plan.formula || live.plan.privacy !== plan.privacy
          || JSON.stringify(live.plan.style)!==JSON.stringify(plan.style)
          || live.plan.fragments?.length!==plan.fragments?.length ||
          live.plan.fragments?.some((e,i)=>e.target!==plan.fragments[i].target || e.actor!==plan.fragments[i].actor)
          || live.plan.conditions.mode !== plan.conditions.mode
          || live.plan.conditions.criticalOnHit !== plan.conditions.criticalOnHit) fail(stale);
      };
      // A lost acknowledgement leaves a visible lock, never an automatic retry.
      reserved = true;
      await save(turn, reservation);
      const sourcePose=poseStamp(turn.source),primaryPose=poseStamp(target);
      current.issuedWeapon=weapon.item._stats?.modifiedTime;
      const result = await strike(current,{...request,resourceId:reservation.id},check);
      if (!weapon.haste && !weapon.offhand && weapon.price!=='bonus') await checkChannels(getContext(),turn.combat,()=>{
        if (recordFor(turn.combat,turn.current)?.id!==reservation.id) fail(interrupted);
      },turn.source);
      await splitArrow(current,request,user,reservation.id,result,sourcePose,primaryPose);
      if (recordFor(turn.combat,turn.current)?.id !== reservation.id) fail(interrupted);
      await save(turn,{...reservation, ...attackPayment(weapon,turn), ...result.payment, ...current.rider?.payment,
        ...reactions.counterPayment(turn,reservation.id), pending:false});
      if (result.private) {
        const receipt = 'GM 已完成私密普攻结算';
        await post({ content: receipt, whisper: [user.id],
          flags: { [ID]: { attackResult: { id: request.id, receipt } } } });
      }
      return result.summary;
    } catch (e) {
      if (!reserved) throw e;
      console.warn('[3DFVTT] 普攻中断', e);
      warn(interrupted);
      fail(interrupted);
    } finally { working = false; await areas.flush(); }
  }

  async function receive(message, senderId) {
    const { game } = getContext();
    if (!senderId || senderId !== author(message)) return;
    const flags = message.flags?.[ID], reply = flags?.attackResult;
    const sender = game.users.get(senderId);
    if (reply && waiting && reply.id === waiting.id && waiting.gm === senderId && sender?.isGM
      && message.isContentVisible === true && (!message.whisper?.length || message.whisper.includes(game.user.id))) {
      if (reply.resourceId && reply.summary) {
        // The result card may arrive before the Combat update. Keep input
        // locked until the *same* reservation has actually closed.
        waiting.result = reply;
        waiting.check = () => {
          if (waiting?.result !== reply || !waiting.current) return;
          const record = recordFor(waiting.combat,waiting.current);
          if (record?.id === reply.resourceId && !record.pending)
            waiting.finish(reply.summary);
        };
        setTimeout(waiting.check,0);
        return;
      }
      waiting.finish(reply.error ? null : reply.receipt ?? reply.summary, reply.error);
      return;
    }
    const request = flags?.attackRequest, key = senderId + '/' + request?.id;
    if (!request || !elected(game) || request.gm !== game.user.id || !sender?.active
      || request.user !== senderId || !validId(request.id) || !validId(message.id)
      || message.whisper?.length !== 1 || message.whisper[0] !== game.user.id
      || message.isContentVisible !== true || handled.has(key)) return;
    handled.add(key);
    if (handled.size > 128) handled.delete(handled.values().next().value);
    try {
      if (!Number.isFinite(request.at) || Math.abs(game.time.serverTime - request.at) > 15000) fail(stale);
      if (!['publicroll', 'gmroll', 'blindroll'].includes(request.rollMode)) fail(stale);
      const receipt = await execute(sender, request);
      if (request.kind && elected(game)) {
        // No formulas, inventory or private target data in action acknowledgements.
        const response = await post({ content:'战斗操作已确认', whisper:[senderId],
          flags:{[ID]:{attackResult:{id:request.id,receipt}}} });
        if (response?.id && author(response)===game.user.id) response.delete?.().catch(()=>{});
      }
    } catch (e) {
      // Never return a caught native error, private Actor data or raw formulas.
      const error = [interrupted,interruptedAction,interruptedSpell,actionInterrupted].includes(e.message) ? e.message : refused(request.kind);
      if (elected(game)) await post({ content: error, whisper: [senderId],
        flags: { [ID]: { attackResult: { id: request.id, error } } } });
    }
  }

  let uncertain;
  async function submit(intent) {
    const { game } = getContext();
    const gm = game.users.activeGM;
    if (!gm || working || waiting || intent.kind !== 'native' && (areas.busy || consuming())) fail('需要在线 GM，且上一项操作已经结清');
    const request = { ...intent, id: newId(), user: game.user.id, gm: gm.id, at: game.time.serverTime,
      rollMode: game.settings.get('core', 'rollMode') };
    if (elected(game)) return execute(game.user, request);
    if (request.rollMode === 'selfroll') {
      if (!request.kind || request.kind==='spell') fail('仅自己可见的骰子请通过角色卡投掷，三维战斗需要 GM 结算');
      request.rollMode = 'blindroll';
    }
    const stamp = [intent.turn, intent.previous, intent.used, intent.kind, intent.ticket].join('/');
    if (stamp === uncertain) fail(request.kind ? interruptedAction : interrupted);
    // Use the server-authored createChatMessage hook userId. A module socket
    // or a query payload carrying a caller-supplied user ID is not authority.
    let transient;
    const response = new Promise((resolve, reject) => {
      const finish = (summary, error) => {
        if (waiting?.id !== request.id) return;
        clearTimeout(timer);
        waiting = null;
        if ([interrupted,interruptedAction,interruptedSpell,actionInterrupted].includes(error)) {
          if (request.kind === 'gates') error = refused(request.kind);
          else {
            uncertain = stamp;
            if (request.kind) error = request.kind==='spell' ? interruptedSpell : interruptedAction;
          }
        }
        if (summary) resolve(summary);
        else reject(new Error(error || interrupted));
      };
      const timer = setTimeout(() => finish(null, interrupted), request.kind === 'gates' ? 15000 : request.kind==='spell' ? 180000 : 90000);
      waiting = { id: request.id, gm: gm.id, finish, combat:game.combat, current:game.combat?.combatant };
      Promise.resolve().then(() => post({ content: '战斗操作 · 等待 GM 确认', whisper: [gm.id],
        flags: { [ID]: { attackRequest: request } } })).then(message => {
        if (!message?.id) finish(null, interrupted);
        else transient = message;
      }).catch(() => finish(null, interrupted));
    });
    try { return await response; }
    finally {
      if (stamp !== uncertain && transient && author(transient) === game.user.id
        && transient.flags?.[ID]?.attackRequest?.id === request.id)
        transient.delete?.().catch(() => {});
    }
  }

  installSpirits({hooks,getContext,warn});
  const consuming = installNativeEconomy({hooks,getContext,warn,report:submit,
    busy:()=>!!waiting || working || areas.busy || handoff.waiting()});
  const interrupt = () => waiting?.finish(null,interrupted);
  getContext().game.socket?.on?.('disconnect',interrupt);
  hooks.on('canvasTearDown',interrupt);
  hooks.on('deleteCombat', combat => { if (combat === waiting?.combat) interrupt(); });
  hooks.on('userConnected', (user,online) => { if (!online && user?.id === waiting?.gm) interrupt(); });
  hooks.on('updateCombat', () => waiting?.check?.());

  async function correct(original, limit, used, changes = {}) {
    const ctx = getContext(), turn = tokenResources(ctx,ctx.canvas.tokens.get(original.source.id));
    if (working || waiting || areas.busy || consuming() || !elected(ctx.game) || !ctx.game.socket?.connected || !turn || turn.stamp !== original.stamp
      || turn.record?.id !== original.record?.id || turn.used !== original.used || !Number.isInteger(limit) || !Number.isInteger(used)
      || limit < 1 || limit > 20 || used < 0 || used > limit) fail(stale);
    working = true;
    try {
      if (original.previous?.id !== turn.previous?.id) fail(stale);
      const action = used ? 'attack' : changes.action === true
        ? turn.action && turn.action !== 'attack' ? turn.action : 'other' : null;
      await save(turn,resourceUpdate(turn,newId(),{limit, used, pending:false, action,
        bonus:changes.bonus ?? turn.bonus, qualifier:used ? turn.record?.qualifier ?? null : null,
        slotTurn:(changes.slot ?? turn.record?.slotTurn) ? turn.stamp : null,
        bonusSpell:!!(changes.bonus ?? turn.bonus) && !!(changes.bonusSpell ?? turn.record?.bonusSpell),
        leveled:!!(changes.leveled ?? turn.record?.leveled),
        reaction:(changes.reacted ?? turn.reacted) ? turn.cycle : null,
        reactionPending:null, stopped:changes.stopped ?? !!turn.record?.stopped}));
      await post({ content: `GM 校正了本回合战斗资源 · 普攻已用 ${used} / ${limit}，角色卡保持不变`, whisper: [ctx.game.user.id] });
    } finally { working = false; await areas.flush(); }
  }

  hooks.on('createChatMessage', (message, options, userId) => {
    if (message.flags?.[ID]?.attackRequest || message.flags?.[ID]?.attackResult)
      void receive(message, userId).catch(() => warn(interrupted));
    const data=message.flags?.[ID];
    if (userId && userId===message.author?.id && (data?.attackResult?.summary || data?.spatialRelease)) {
      try { observePublicAction(getContext(),message); }
      catch { /* Optional evidence must not interrupt a paid action. */ }
    }
  });
  hooks.on('dnd5e.renderChatMessage', (message, html) => {
    const receipt=message.flags?.[ID];
    if (message.author?.isGM && (receipt?.spellAudit || receipt?.attackResult?.summary)) {
      // Already adjudicated. Remove the duplicate application controls
      // before enriching the card with optional visual details.
      html.querySelectorAll('damage-application, midi-damage-application').forEach(el=>el.remove());
    }
    renderImpactLog(message,html,getContext);
    const result = receipt?.attackResult;
    if (!result?.summary || !message.isContentVisible || !message.author?.isGM) return;
    const content = html.querySelector('.message-content');
    if (!content) return;
    const { canvas, game } = getContext();
    const target = canvas?.ready && canvas.scene?.id === message.speaker?.scene && canvas.tokens.get(result.target);
    const named = target && (game.user.isGM || (!target.document.hidden && !target.document.isSecret
      && target.isVisible && target.visible && [30, 50].includes(target.document.displayName)));
    const note = html.ownerDocument.createElement('p');
    note.textContent = (named ? target.document.name + ' · ' : '') + result.summary;
    const roll = message.rolls?.[0];
    if (message.rolls?.length > 1 && roll?.d20?.results?.length) {
      const line = html.ownerDocument.createElement('small');
      const faces = roll.d20.results.map(r => r.active ? r.result : '(' + r.result + ')').join('、');
      line.textContent = `命中骰 ${faces} · ${roll.formula} = ${roll.total}`;
      note.append(html.ownerDocument.createElement('br'), line);
    }
    content.append(note);
  });
  hooks.on('dnd5e.createActivityTemplate', (activity, templates) => {
    if (activity.item?.type !== 'spell' || !['fog-cloud','darkness'].includes(activity.item.system.identifier)
      || mode(getContext().game) === 'off') return;
    for (const t of templates ?? []) t.document?.updateSource({ [`flags.${ID}.obscures`]: true });
  });
  return {
    submit, correct, settleEffects:areas.flush, get busy() { return !!waiting || working || areas.busy || consuming(); },
    get turnStarting(){return handoff.waiting();},
    get review(){return areas.review??handoff.review();},
    clearReview:expected=>areas.review?areas.clearReview?.(expected)===true:handoff.clear(expected),
    cannotMove(doc, game) {
      // A motion projection checks every visible token. Only the active
      // combatant needs a fresh turn context and movement restrictions.
      if (game && game.combat?.combatant?.tokenId !== doc.id) return false;
      const ctx = getContext();
      if (ctx.game.combat?.combatant?.tokenId !== doc.id) return false;
      const turn = attackTurn(ctx,ctx.game.user,{movementOnly:true});
      return turn?.source.document === doc && moveProhibited(turn);
    },
    blocks(game, doc) {
      const combat = game.combat, current = combat?.combatant;
      if (!combat?.started || !current || (doc && current.tokenId !== doc.id)) return false;
      const record = combat.flags?.[ID]?.attacks?.[current.id];
      return this.busy || ((record?.pending || record?.reactionPending) && record.token === current.tokenId && mode(game) !== 'off');
    }
  };
}
