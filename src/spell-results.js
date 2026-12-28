import { creatureType } from './combat-creature.js';
import { blessedCantrip } from './class-holy-strikes.js';
import { convertedHealing, moveFailedSaves } from './abilities/effects.js';
import { empowerSpell } from './class-metamagic-rolls.js';
import { lure, afterSavingStrike } from './abilities/strike-motion.js';
import { rememberLinks } from './spell-links.js';
import { plantVine } from './spell-vine.js';
import { resolveControl } from './spell-manipulation.js';
import { antagonize } from './abilities/antagonize.js';
import { resolveSpray } from './abilities/prismatic.js';
import { spellRule } from './abilities/spells.js';
import { resolveSacrifice } from './spell-damage.js';
import { healActor } from './combat-impact.js';
import { spellRestriction } from './combat-resources.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { publicSpellVisual } from './combat-events.js';
import { unseen } from './basic-attack-rules.js';
import { hiddenToken } from './spell-targets.js';
import { groupedSaves, rollSave, saveMultiplier } from './spell-saves.js';
import { barbsSequence } from './combat-reaction-spells.js';
import { songBonus } from './class-magical-inspiration.js';
import { concentrating, endFocus, prepareSpellDamage, resolveDamage, rollSpellDamage } from './spell-damage.js';
import { highTarget, thresholdTarget, specialSurvival } from './spell-high-magic.js';
import { deathWard, reserveDeathWard } from './death-ward.js';
import { controlledNpc } from './monster-passives.js';
import { applyMonsterSave } from './monster-gaze.js';
import { resolveRemedy } from './spell-cleansing.js';
import { applyConditions,conditionOf,effectsOf } from './spell-effects.js';
import { triggerIllusion } from './abilities/turn-effects.js';
import { heatedObject } from './abilities/heated-metal.js';
import { resolveCommand } from './spell-command.js';
import { resolvePool } from './spell-sleep.js';
import { directResults } from './class-spell-results.js';
import { spellRebukes } from './spell-rebuke.js';
import { publicImpact, impactOf, ownerImpacts } from './combat-impact.js';
import { passive } from './class-features.js';
import { saveRolls } from './class-inspiration.js';
import { rewardDefeat } from './class-defeat.js';
import { bloomResult } from './spell-bloom.js';
import { protectTargets } from './abilities/interception.js';
import { resolveRestoration } from './abilities/restoration.js';
import { protectedFromFear, protectedFromCharm } from './class-auras.js';
import { drainLife } from './abilities/ongoing-spells.js';
import { classTempHP } from './class-inspiration.js';
import { deathState, isDead, removeDown } from './combat-death.js';
import { gameRules } from './combat-rulings.js';

const html = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('[','&#91;').replaceAll('@','&#64;');
const format = lines => lines.map(line=>'<div>'+html(line)+'</div>').join('');
const fullName = token => token.document.name || '人物';
const publicName = entry => [30,50].includes(entry.token.document.displayName) ? fullName(entry.token) : entry.side;
const detail = (r, strict = false) => r.needsReview ? (strict?'豁免待 GM 核对':r.save.label) : [
  strict && r.entry?.heightened && '升阶',
  r.index && '第 '+r.index+' 段',
  r.shield ? '护盾术挡下' : r.attack && [r.critical?'重击':r.hit?'命中':'未命中',!strict && (r.attackTotal??r.attack.total)].filter(Boolean).join(' '),
  r.healing && ((r.healing==='temphp'?'临时生命':'治疗')+(strict?'已结算':' +'+r.amount)),
  r.save && (strict ? r.save.success ? '豁免成功' : '豁免失败' : r.save.label),
  r.evasion && '闪避', !r.healing && r.total && (r.multiplier === 0 ? '无伤' : r.multiplier === .5 ? '减半' : '全额'),
  !strict && r.notes?.join('、'),!strict && r.modifiers?.join('、'), !r.healing && r.total && (r.amount == null ? 'GM 未扣血' : strict ? '已结算' : '实际伤害 ' + r.amount),
  !strict && r.focus, !strict && r.effects?.join('、')
].filter(Boolean).join(' · ');

function checkBranch(spell,entry) {
  const rule=spellRule(spell.id);
  if (!spell.high && !rule.thresholds) return;
  const current=rule.thresholds?thresholdTarget(rule,entry.actor):highTarget(spell,entry.actor);
  if (!entry.branch || entry.branch!==current.branch || entry.deathWard!==current.deathWard)
    throw Error('目标生命阈值或死亡保护已改变，请 GM 核对');
}

// Resolve a real HP transition first. Resistance, temporary HP or Undead
// Fortitude can all prevent a lethal follow-up. A direct death, by contrast,
// must never fire on-damage or reduced-to-zero events.
async function finishHighMagic(ctx,cast,row,env) {
  const {actor,branch}=row.entry, {turn,id,spell}=cast, {combat,scene}=turn;
  if (branch==='none') {row.effects=['超过旧版律令生命上限，未生效'];return;}
  const direct=branch==='kill', dust=branch==='dust';
  if (!direct && (!row.dropped || !dust && branch!=='finger')) return;
  const guard=()=>env.check(row.entry);
  guard();
  if (direct) checkBranch(spell,row.entry);
  else if (actor.system.attributes.hp.value!==0) throw Error('目标降至零血后的状态已改变');
  // Finger of Death requires a kill by this spell. Dying, then failing
  // saves on later turns, never schedules a zombie at the caster's turn.
  if (branch==='finger' && gameRules(ctx) && deathState(actor).down) {
    row.gmNote='死亡一指仅使目标倒地，未触发僵尸起身。';
    return;
  }
  if (!direct && (ctx.offlineCombat!==true || !controlledNpc(actor) || actor.system.traits?.ci?.value?.has('dead'))) {
    row.gmNote=dust?'解离术已将目标降至零血，请核对目标与所携非魔法物品化灰，仅完全复生术或祈愿术可复活。':
      '死亡一指已将类人生物降至零血。请核对是否当场死亡，若确实死于此术，在施法者下回合开始时作为听命僵尸起身。';
    env.areas.flagReview(combat,scene,row.gmNote+' 伤害已结算，勿重复施放。');
    return;
  }
  const name=direct?(spell.id==='divine-word'?'圣言术':'律令死亡')+' · 直接死亡':dust?'解离术 · 化灰':'死亡一指 · 死亡';
  const data=cast.death??{name,statuses:['dead']};
  const dead=await applyDirectDeath(ctx,turn,actor,data,name,spell.id,id,guard,
    dust?{disintegrated:true}:branch==='finger'?{pendingZombie:true}:{});
  if (dead && row.death?.down) row.death=deathState(actor);
  row.effects=[dead?name:'防死结界 · 抵消直接死亡'];
  if (dust) row.gmNote='所携非魔法物品随之化灰，仅完全复生术或祈愿术可复活。演习保留物品原始资料。';
  if (branch==='finger') row.gmNote='施法者下回合开始时转为听命僵尸，届时暂停，由 GM 决定加入战斗。';
}

export async function applyDirectDeath(ctx,turn,actor,data,name,cause,cast,guard,metadata={}) {
  const {combat}=turn;
  guard();
  if (cause==='power-word-kill' || cause==='destroy-undead' || cause==='divine-word') {
    if (!controlledNpc(actor) || actor.statuses?.has('dead') || actor.system.traits?.ci?.value?.has('dead') ||
      !(actor.system.attributes.hp.value>0) || specialSurvival(actor))
      throw Error('直接死亡的目标或保护已变化，请 GM 核对');
    const ward=deathWard(actor,ctx);
    if (ward!==undefined) {
      const spendWard=reserveDeathWard(ctx,actor,ward,guard);
      await spendWard();
      return false;
    }
  }
  const flags={...data.flags};
  if (ctx.offlineCombat===true) flags[ID]={spellDeath:{source:turn.source.id,combat:combat.id,round:combat.round,
    cast,cause,...metadata}};
  guard();
  const [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[{...data,flags,name,disabled:false,transfer:false}]);
  if (!effect?.id || actor.effects.get(effect.id)!==effect || !actor.statuses.has('dead'))
    throw Error('死亡状态回执不完整');
  await removeDown(actor,guard);
  for (const e of concentrating(actor)) {guard();await endFocus(actor,e.id);}
  return true;
}

export async function resolveTargets(ctx, cast, targets, env) {
  const {hooks,check,approve}=env;
  const {spell,damageConfig} = cast;
  check();
  if (cast.plan?.impacts && !cast.impact) {
    const mapped=new Map(targets.map(e=>[e.token,e]));
    const combined=cast.outcome={shared:{total:0,rolls:[]},rows:[]};
    for (const [i,list] of cast.plan.impacts.entries()) {
      const live=list.filter(e=>!isDead(ctx,e.actor));
      if (!live.length) continue;
      const impact={...cast,impact:i+1,damageConfig:i?prepareSpellDamage(spell,ctx):damageConfig};
      const result=await resolveTargets(ctx,impact,live,{...env,check:e=>{
        if (e && mapped.get(e.token)?.actor!==e.actor) throw Error('微流星目标改变');
        check(e?mapped.get(e.token):null);
      }});
      combined.shared.total+=result.shared.total;
      combined.shared.rolls.push(...result.shared.rolls);
      for (const row of result.rows) {
        (row.notes??=[]).unshift('第 '+(i+1)+' 颗');
        combined.rows.push(row);
      }
      if (result.rows.some(r=>r.needsReview)) break;
    }
    return combined;
  }
  if (targets.some(e=>e.nullified)) {
    // Pay for a suppressed spell. Preserve ordinary public rolls for areas
    // to avoid exposing how many creatures were standing inside the field.
    targets=targets.filter(e=>!e.nullified);
    if (spell.shape.kind==='token') {
      cast.suppressed=true;
      if (!targets.length) return cast.outcome={shared:{rolls:[],total:0},rows:[]};
    }
  }
  if (cast.request && !cast.steps && !cast.prismPart) {
    targets=await protectTargets(ctx,cast,targets,env);
    if (cast.intercepted && !targets.length) return cast.outcome={shared:{rolls:[],total:0},rows:[]};
  }
  if (cast.exercise) return resolveControl(ctx,cast,targets,env);
  if (spell.hpPool) return resolvePool(ctx,cast,targets,check);
  if (spell.command) return resolveCommand(ctx,cast,targets,env);
  if (spell.restoration) return resolveRestoration(ctx,cast,targets,env);
  if (spell.attack || spell.missile || spell.heal || spell.enhance) return directResults(ctx,cast,targets,env);
  // A legal empty area and an area containing only unseen creatures must
  // produce the same public roll. Never use the target count as a side channel.
  const config=ctx.CONFIG ?? globalThis.CONFIG;
  if (spell.high) for (const e of targets) checkBranch(spell,e);
  const skipDamage=spell.high && targets.every(e=>['kill','none'].includes(e.branch));
  const tetherSave=spell.tether && !spell.continuation;
  const shared = cast.steps || tetherSave ? {total:0,rolls:[]} : await rollSpellDamage(skipDamage?null:damageConfig,config,
    cast.impact || cast.prismPart?null:rolls=>empowerSpell(ctx,cast,rolls,check));
  const rows = [];
  cast.outcome = {shared,rows};
  const rule=spellRule(spell.id);
  if (spell.id==='negative-energy-flood' && targets[0]?.branch==='negativeTemp') {
    const entry=targets[0];
    const result=await classTempHP(entry.actor,Math.floor(shared.total/2),hooks,()=>check(entry));
    rows.push({entry,...result,complete:true});
    return cast.outcome;
  }
  if (spell.sacrifice) {
    const {conversion}=rule;
    const entry=targets[0],actor=cast.turn.actor;
    if (targets.length!==1 || !entry.actor || entry.actor===actor || shared.damage?.length!==1 ||
        shared.damage[0].type!==conversion.type || !Number.isSafeInteger(shared.total) || shared.total<1)
      throw Error('未确认生命转换伤害，不自动治疗');
    const guard=()=>check(entry);
    guard();
    const source={actor,token:cast.turn.source},loss={entry:source,total:shared.total,damage:shared.damage,
      notes:['生命转换 · 不可减免'],multiplier:1,unreduced:conversion.unreduced};
    rows.push(loss);
    if (ctx.game.settings.get(ID,'spatialSpells')==='confirm' && !await approve(shared.total,rows)) {
      loss.gmNote='未确认生命转换的自伤，未治疗目标。';
      loss.complete=true;
      return cast.outcome;
    }
    await resolveSacrifice(ctx,hooks,actor,loss,guard);
    guard();
    if (!Number.isSafeInteger(loss.amount) || loss.amount<shared.total) throw Error('自伤受到其他效果干预，治疗请 GM 核对');
    loss.complete=true;
    if (spellRestriction(entry.actor,cast.turn.combat,'noHealing')) rows.push({entry,effects:['无法治疗'],complete:true});
    else rows.push({entry,...await healActor(entry.actor,convertedHealing(conversion,loss.amount),'healing',hooks,guard),complete:true});
    return cast.outcome;
  }
  const bloom=spell.bloom && targets.find(e=>e.bloom);
  if (bloom) targets=targets.filter(e=>e!==bloom);
  const saves=cast.steps?null:await groupedSaves(targets,e=>{
    check(e);
    if (cast.prismSave) return cast.prismSave;
    if (spell.when.reverse && e.noAnchor) return {success:false,label:'无固定物可抓'};
    if (spell.when.water && e.outsize) return {success:true,label:'体型过大 · 自动成功'};
    if (spell.metal) return;
    if (e.protected) return {success:true,label:spell.sculpt?'法术塑形 · 自动成功':'谨慎法术 · 自动通过'};
    if (spell.id==='dissonant-whispers' && e.actor.statuses.has('deafened'))
      return {success:true,label:'耳聋 · 自动成功'};
    if (rule.immunity && (e.actor.system.traits?.ci?.value?.has(rule.immunity) ||
      rule.immunity==='charmed' && protectedFromCharm(ctx,e.token) ||
      rule.immunity==='frightened' && protectedFromFear(ctx,e.token))) return {success:true,label:'状态免疫 · 自动成功'};
    if (cast.calm?.get(e)?.skip) return {success:true,label:'没有需要暂缓的魅惑或恐慌'};
    if (cast.calm?.get(e)?.yield || cast.consent===e || cast.waived?.has(e))
      return {success:false,label:'自愿放弃豁免'};
    return e.save && rollSave(e.actor,e.save,ctx,()=>check(e),{allowReview:true});
  },{serial:!!ctx.game.modules?.get?.('midi-qol')?.active || targets.length>1 && barbsSequence(ctx)});
  if (spell.when.spray) return resolveSpray(ctx,cast,targets,saves,env,resolveTargets);
  for (const entry of targets) {
    check(entry);
    if (cast.steps) {
      // Separate damage instances preserve rounding, threshold and
      // concentration rules. One GM decision covers the whole path.
      for (let i=0;i<cast.steps;i++) {
        check(entry);
        const hit=await rollSpellDamage(i ? prepareSpellDamage(spell,ctx) : damageConfig,config);
        shared.total+=hit.total;
        shared.rolls.push(...hit.rolls);
        rows.push({entry,total:hit.total,damage:hit.damage,multiplier:1});
      }
      continue;
    }
    const save=saves.get(entry);
    if (save?.needsReview) {
      rows.push({entry,save,needsReview:true,multiplier:0});
      continue;
    }
    let multiplier = ['kill','none'].includes(entry.branch)?0:saveMultiplier(entry.save, save?.success);
    if (tetherSave) {
      if (targets.length!==1 || damageConfig.rolls?.length!==1 || !save) throw Error('汲能术的豁免或目标已改变');
      if (save.success) damageConfig.rolls[0].parts=['2d8'];
      Object.assign(shared,await rollSpellDamage(damageConfig,config));
      multiplier=1;
    }
    if (entry.protected && (spell.sculpt || (spell.carefulModern??spell.modern) && spell.careful) && spell.save.onSave==='half') multiplier=0;
    if (!entry.protected && save?.success && !entry.save.evasion && !entry.save.circle && !multiplier && spell.item.type==='spell'
      && !spell.cost.level && passive(cast.turn.actor,'potent-cantrip')) multiplier=.5;
    const noRoll=entry.branch==='kill' || entry.branch==='none';
    rows.push({entry,save,evasion:entry.save?.evasion,damage:noRoll?[]:shared.damage,total:noRoll?0:shared.total,multiplier,
      ...(entry.heightened?{notes:['升阶']}:{})});
  }
  const pending=rows.filter(r=>r.needsReview);
  const linked=spell.id==='tether-essence';
  const binds=linked && rows.length===2 && rows.every(r=>!r.needsReview && r.save?.success===false);
  if (pending.length) {
    const warning=pending.map(r=>fullName(r.entry.token)+' · '+r.save.label).join('，')+'。已跳过这些目标的伤害和状态，请勿重复施法。';
    if (env.warn) env.warn(html(warning));
    else globalThis.ui?.notifications?.warn?.(html(warning));
  }
  if (['lightning-lure','lightning-luretce'].includes(spell.id))
    for (const row of rows) await lure(ctx,cast,row,env);
  const apply = !shared.total || !rows.some(r=>r.multiplier) ||
    ctx.game.settings.get(ID,'spatialSpells') !== 'confirm' || await approve(shared.total,rows.filter(r=>!r.needsReview));
  for (const row of rows) check(row.entry);
  for (const row of rows) {
    check(row.entry);
    if (row.needsReview) continue;
    // Path damage is rolled together for approval, but earlier portions
    // may already have killed this recipient. Keep the original dice.
    if (isDead(ctx,row.entry.actor)) {row.skippedDead=true;row.complete=true;continue;}
    checkBranch(spell,row.entry);
    if (apply && row.multiplier) {
      await songBonus(ctx,cast,row,()=>check(row.entry));
      await blessedCantrip(ctx,cast,row,()=>check(row.entry));
    }
    if (apply || !row.multiplier) await resolveDamage(ctx,hooks,row.entry.actor,row,check,row.multiplier,undefined,rule.minimumHP,spell.item);
    if (rule.minimumHP) row.entry.ceilingLoss=row.amount??0;
    if (spell.high) await finishHighMagic(ctx,cast,row,env);
    if (spell.tether) await drainLife(ctx,cast,row,hooks,()=>check(row.entry));
    if (spell.id==='negative-energy-flood' && (row.death?.dead || row.dropped && !row.death))
      row.gmNote=row.death?.dead?'受术者已死亡，请在施法者下回合开始时处理僵尸起身。':
        '请核实受术者是否被此术杀死。若是，在施法者下回合开始时作为僵尸起身。';
    if (spell.id==='cone-of-cold' && (row.death?.dead || row.dropped && !row.death)) {
      row.gmNote=row.death?.dead?'目标死于寒冰锥，成为冰冻塑像，直至解冻。':
        '寒冰锥已将目标降至零血。若由此死亡，目标成为冰冻塑像，直至解冻。';
      if (ctx.offlineCombat!==true)
        env.areas.flagReview(cast.turn.combat,cast.turn.scene,row.gmNote+' 伤害已结算，勿重复施放。');
    }
    if (spell.cleanse) await resolveRemedy(ctx,cast,row,check);
    if (row.dropped) await rewardDefeat(ctx,env,cast.turn.source,row.entry.token,cast.request,check);
    if (isDead(ctx,row.entry.actor)) {row.complete=true;continue;}
    const compelled=spell.id==='antagonize' && await antagonize(ctx,env,cast,row);
    if (spell.metal) {
      if (await heatedObject(ctx,cast,row,check))
        row.effects=await applyConditions(ctx,cast,row.entry,false,check);
    } else if (rule.thresholds) {
      if (!row.save?.success) {
        const tier=rule.thresholds.find(t=>t.branch===row.entry.branch);
        if (row.entry.branch==='kill') await finishHighMagic(ctx,cast,row,env);
        else if (tier) {
          const selected={...cast,conditions:cast.conditions.slice(0,tier.count),
            spell:{...spell,when:{...spell.when,rounds:tier.rounds}}};
          row.effects=await applyConditions(ctx,selected,row.entry,false,check);
        } else row.effects=['超过生命阈值'];
        if (['celestial','elemental','fey','fiend'].includes(creatureType(row.entry.actor)))
          row.gmNote='请核对原属位面。异界来客需遣返，24 小时内无法自行返回。';
      }
    } else if (linked && !binds) row.effects=[pending.length?'豁免待核对 · 未连接':'任一豁免成功 · 未连接'];
    else if (!compelled && spell.statuses.length && row.entry.branch!=='none') {
      check(row.entry);
      const special=spell.item.type==='feat'?await applyMonsterSave(ctx,cast,row,check):null;
      row.effects = special??await applyConditions(ctx,cast,row.entry,row.save?.success,check);
      if (spell.statuses.some(r=>r.status==='phantasm'))
        for (const e of effectsOf(row.entry.actor)) if (conditionOf(e)?.cast===cast.id)
          await triggerIllusion(ctx,env,row.entry.token,e,'turn/'+cast.turn.combat.round,check);
    }
    row.complete = true;
  }
  if (bloom) rows.push(await bloomResult(ctx,cast,bloom,env));
  rememberLinks(ctx,env,cast,rows);
  if (spell.id==='grasping-vine') await plantVine(ctx,cast,rows[0],env);
  const survivors=rows.filter(r=>!r.skippedDead && !isDead(ctx,r.entry.actor));
  await afterSavingStrike(ctx,cast,survivors,env);
  const move=rule.movement;
  if (move && spell.save?.ability===move.save && (move.direction!=='center' || spell.attract))
    await moveFailedSaves(move,survivors,cast.plan,cast.turn.source,env);
  await spellRebukes(env,cast,rows);
  return cast.outcome;
}

export function confirmSpells(total,rows) {
  return globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'法术结算 · GM 核对伤害'},
    content:(rows[0]?.unreduced ? '<p>施法者受到 '+total+' 点不可减免的黯蚀伤害，同伴得到两倍治疗。取消时两者都不执行。</p>' :
      '<p>共享伤害 ' + total + '，由角色卡处理抗性、免疫与临时生命。状态仍按豁免结果应用。</p>') +
      format(rows.map(r=>fullName(r.entry.token)+' · '+(r.save?.label ?? '直接生效')+' · ×'+r.multiplier)),
    yes:{label:'应用伤害'},no:{label:'不扣血'},rejectClose:false
  });
}

export async function reportCast(ctx, cast, outcome, post, { pulse, interrupted, privateOnly = false } = {}) {
  const {game} = ctx, {turn,spell,request,counter,plan} = cast, {shared,rows} = outcome;
  const rolls = [...shared.rolls], details = [];
  if (cast.schoolNote && !pulse) details.push(cast.schoolNote);
  if (cast.empowerResult) {
    rolls.push(...cast.empowerResult.rolls);
    details.push(cast.empowerResult.label);
  }
  if (cast.overchannel) {
    const {n,cost}=cast.overchannel;
    if (cost) rolls.push(...cost.rolls);
    details.push('超限导能 · 本次长休后第 '+n+' 次 · 伤害骰取最大值'+
      (cost?' · 施法者承受 '+cost.amount+' 点黯蚀反噬'+(cost.focus?' · '+cost.focus:''):''));
  }
  if (cast.shunt) {
    details.push(cast.shunt.label);
    rolls.push(...cast.shunt.rolls);
  }
  if (cast.castingTest) {
    rolls.push(...saveRolls(cast.castingTest));
    details.push('律令痛苦 · 施法前 '+cast.castingTest.label);
  }
  if (cast.intercepted) details.push('庇护术 · 未生效目标 '+cast.intercepted+' 个');
  if (cast.suppressed) details.push('反魔法场内的指定目标不受本次法术影响');
  if (cast.mappedWater && !pulse) details.push('按地图中标注的水面、范围和深度施放漩涡。');
  else if (spell.cardDecision && !pulse) details.push('本次 GM 核准 · '+spell.cardDecision);
  if (spell.gameRule && !pulse) details.push('战斗规则 · '+spell.gameRule);
  if (spell.option && !pulse) details.push('法术选择 · '+spell.options[spell.option]);
  if (cast.reality) details.push('虫洞与暗虚 · '+(cast.reality.key==='card'?'旧卡 12d10':'英文规则资料 10d12'));
  if (spell.wilting && spell.maximizePlant) details.push('植物生物 · 枯萎术使用最大伤害');
  else if (spell.wilting && !spell.gameRules) details.push('仅自动结算生物。区域内普通植物或魔法植物请 GM 核对。');
  if (cast.replaced) details.push('开始施法时已结束前一项专注');
  if (cast.rubble) details.push(cast.spell.gameRules?'已创建碎石困难地形，战斗结束时清除未编辑的区域。':
    '已创建碎石困难地形。每 5 尺见方至少需 1 分钟人工清理，请在原生区域层编辑或删除。');
  if (!spell.gameRules && !interrupted && !counter?.stopped && !pulse && spell.item.type==='spell') {
    if (spell.id==='shatter') details.push('粉碎音波只自动结算生物。未被穿戴或携带的非魔法物件伤害请 GM 核对。');
    if (spell.id==='frost-finger') details.push('未被穿戴或携带的非魔法液体将冻结，请 GM 核对。');
    if (spell.id==='thunderwave') details.push('请 GM 核对松散物件的推动，以及 300 尺内可闻的巨响。');
    if (spell.id==='thunderclap') details.push('请 GM 核对 100 尺内可闻的雷鸣。');
    if (['fireball','burning-hands','lightning-bolt'].includes(spell.id))
      details.push('请 GM 核对范围内未被穿戴或携带的易燃物起火。');
  }
  if (spell.cleansingHeal && spell.restoration!=='full' && !interrupted && !counter?.stopped)
    details.push('一并解除可确认的目盲、耳聋和疾病。其他来源的疾病与复合效果请 GM 核对。');
  if (spell.id==='faerie-fire' && !interrupted && !counter?.stopped)
    details.push('妖火仅结算可见生物。物品、显形、微光与未确认的生物请 GM 处理。');
  if (spell.when.lightlyObscured && !pulse && !counter?.stopped)
    details.push((spell.legacyConflict?'本次 GM 已核准原生 '+(spell.cost.level-1)+'d10 穿刺伤害。':'')+
      '昆虫疫群提供轻度遮蔽，依赖视力的察觉检定请 GM 核对劣势。');
  for (const attempt of counter?.attempts ?? []) {
    details.push(fullName(attempt.token) + ' · ' + attempt.level + ' 环反制 · ' + attempt.label + (attempt.stopped ? ' · 已打断' : ' · 未打断'));
    rolls.push(...saveRolls(attempt));
  }
  const reason = interrupted ? '中断于'+interrupted+'，请核对文档，勿重投' :
    cast.castingTest?.success===false?'剧痛导致施法失败，资源已消耗':
    cast.shunt?.stopped?'时流刹转 · 本次法术失效':
    counter?.stopped ? '被反制' + (counter.preserveSlot && spell.cost.slot ? '，保留法术位' : '') :
    cast.failedPrism?'虹光法墙与生物占位相交，施法失败，资源已消耗':pulse || (spell.when.zone ? '区域已建立' : '已施放');
  const heading = [spell.item.name, reason, spell.cost?.label, spell.metaLabel, spell.apotheosis && '首项超魔免费', spell.shots && rows.length && spell.shots+' 段',
    cast.extraTurns ? '获得 '+cast.extraTurns+' 个额外回合' :
    spell.id!=='power-word-kill' && shared.rolls.length && (cast.steps ? '合计伤害 ' : spell.sacrifice?'施法者自伤 ':spell.hpPool?'生命值池 ':spell.tempGrant?'临时生命值 ':spell.heal?'治疗掷值 ':spell.missile?'每枚伤害 ':'共享伤害 ') + shared.total].filter(Boolean).join(' · ');
  const gm = game.user.id;
  const mode = game.settings.get('core','rollMode');
  const publish = (privateOnly ? cast.publicPulse : request?.rollMode === 'publicroll') && mode === 'publicroll'
    && !hiddenToken(turn.source) && !unseen(turn.actor.statuses);
  const projection = !privateOnly && !interrupted && publish && !counter?.stopped
    && /^spatial-\d{1,10}-\d{1,10}-\d{1,10}$/.test(request.gesture)
    ? {id:cast.id,gesture:request.gesture,item:spell.item.id,activity:spell.activity.id,
      ...(spell.orb?{element:spell.element}:{}),
      ...(spell.transmute?{transmute:spell.transmute.to}:{}),
      point:plan.point,shape:spell.shape,...(spell.shape.kind==='token'?{target:plan.targets[0].token.id,
        ...(plan.split ? {targets:plan.split} : {})}:{})} : null;
  const speaker = {scene:turn.scene.id,actor:turn.actor.id,token:turn.source.id};
  const strict = game.settings.get(ID,'attackDisclosure') !== 'exact';
  const publicRows=[],privateRows=[];
  for (const row of rows) {
    const state=row.death;
    const changed=state?.dead?'死亡':state?.down?'倒地':'';
    const verdict=row.skippedDead?[row.index && '第 '+row.index+' 段','目标已死亡，跳过'].filter(Boolean).join(' · '):
      [detail(row),changed,state?.failure && '死亡豁免失败 '+state.failure+'/3'].filter(Boolean).join(' · ');
    details.push(fullName(row.entry.token)+' · '+(interrupted && !row.complete ? '未确认完成' : verdict));
    if (row.gmNote) details.push(row.gmNote);
    if (row.save && !row.needsReview) rolls.push(...saveRolls(row.save));
    if (row.focusRolls) rolls.push(...row.focusRolls);
    if (row.rolls) rolls.push(...row.rolls);
    if (row.complete && !row.skippedDead && !interrupted) {
      const t=row.entry.token;
      const impact=!privateOnly && publish && request.shown?.some(pair=>pair[0]===t.id) && publicImpact(ctx,t,row);
      if (impact) publicRows.push(impact);
      else privateRows.push(impactOf(t,row));
    }
  }
  for (const e of plan.entries ?? []) {
    if (e.reason) details.push(fullName(e.token)+' · '+e.reason);
    else if (interrupted && !rows.some(r=>r.entry===e)) details.push(fullName(e.token)+' · 未确认处理');
  }
  const audit = await post({whisper:[gm],content:format([heading,...details]),rolls,
    flavor:'三维战斗 · GM 结算明细',speaker,flags:{[ID]:{spellAudit:cast.id,...(privateRows.length?{impacts:privateRows}:{}),
      ...(projection ? {spatialRelease:projection} : {})}}});
  if (!audit?.id) throw Error('战斗记录未确认');
  cast.audited = true;
  if (privateOnly || interrupted) {
    // A continuing area must not announce the presence or count of its
    // victims. Only send each active owner their own completed result.
    if (!interrupted && publish) await ownerImpacts(ctx,post,privateRows,{personal:true});
    return heading;
  }
  if (request.rollMode === 'blindroll' || mode === 'blindroll' || mode === 'selfroll') return 'GM 已完成私密施法结算';
  // Only include consistently public subjects. A GM cannot infer a specific
  // player's token vision from the GM's own canvas or from an intent.
  const lines = [heading];
  const owned = [], requester=game.users.get(request.user);
  for (const row of rows) {
    if (spell.command || row.skippedDead) continue;
    const t = row.entry.token;
    if (hiddenToken(t) || unseen(row.entry.actor.statuses) || !request.shown.some(pair=>pair[0]===t.id)) continue;
    if (!turn.scene.tokenVision) lines.push(publicName(row.entry)+' · '+detail(row,strict));
    else if (requester && !requester.isGM && row.entry.actor.testUserPermission?.(requester,'OWNER')===true)
      owned.push(fullName(t)+' · '+detail(row));
  }
  const data = {content:format(lines),whisper:publish ? [] : [...new Set([gm,request.user])],speaker};
  // With native vision enabled the owner can recover the approved point only
  // from their live preview. Do not broadcast its coordinates or target ID.
  if (projection) {
    const {item,activity,...publicData}=projection;
    const disclose=!turn.scene.tokenVision && (spell.shape.kind!=='token' ||
      plan.targets.every(e=>!hiddenToken(e.token) && !unseen(e.actor?.statuses) && request.shown?.some(([id])=>id===e.token.id)));
    const release=disclose?publicData:{id:cast.id,gesture:projection.gesture};
    const visual=publicSpellVisual(spell.item,spell.activity);
    if (visual) release.visual=visual;
    data.flags={[ID]:{spatialRelease:release}};
  }
  if (publicRows.length) (data.flags??={[ID]:{}})[ID].impacts=publicRows;
  if (!(await post(data))?.id) throw Error('施法回执未确认');
  if (publish) await ownerImpacts(ctx,post,privateRows);
  return [heading,...owned].join('　');
}
