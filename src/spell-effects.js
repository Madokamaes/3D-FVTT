import { creatureType } from './combat-creature.js';
import { spellRule } from './abilities/spells.js';
import { gazeSaved } from './abilities/eyebite.js';
import { recordTrial,trialGuard,advanceTrial } from './abilities/endurance.js';
import { calmData } from './abilities/pacification.js';
import { affliction,afflictionData } from './abilities/afflictions.js';
import { focusMetadata } from './abilities/ongoing-spells.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { incapacitated,feet } from './basic-attack-rules.js';
import { concentrating, endFocus } from './spell-damage.js';
import { rollSave, savePlan } from './spell-saves.js';
import { protectedFromFear, protectedFromCharm } from './class-auras.js';
import { divineHealth } from './class-oath-rules.js';
import { repelled } from './class-personal-wards.js';
import { freeMovement } from './spell-protection.js';
import { registerInvisibility } from './spell-invisibility.js';
import { dieBoon, registerBoon } from './class-die-boons.js';

export const effectsOf = actor => [...(actor?.effects?.values?.() ?? [])];
export const conditionOf = effect => effect?.flags?.[ID]?.spellCondition;
export const concentrationOf = effect => effect?.flags?.[ID]?.concentration;
// Keep the item identity and original slot off the recipient's public
// document. A new GM cannot authorize a dispel from copied flags alone.
const origins=new WeakMap();
export const conditionSource=effect=>origins.get(effect);
const labels = { blinded:'目盲', deafened:'耳聋', charmed:'魅惑', frightened:'恐慌', incapacitated:'失能',
  paralyzed:'麻痹', petrified:'石化', poisoned:'中毒', prone:'倒地', restrained:'束缚', stunned:'震慑',
  unconscious:'昏迷', invisible:'隐身', grappled:'擒抱', bane:'灾祸术',
  guidance:'神导术 · 一次属性检定可加 1d4',resistance:'提升抗性 · 一次豁免可加 1d4' };
const riders={channel:'巫术箭 · 闪电弧',deferredDamage:'强酸 · 下回合结束受伤',curse:'降咒',boundIce:'束缚冰霜 · 速度为零，可用动作破冰',mindSpike:'心灵尖刺 · 对施法者隐形无效',nextAttackDisadvantage:'恶言相加 · 下一次攻击劣势',nextWeaponDisadvantage:'霜噬 · 下一次武器攻击劣势',
  caught:'操控水体 · 困在漩涡中，用动作游离',
  sickened:'摄心目光 · 患病',
  shatteredReality:'崩坏现实 · 无法反应',
  suspended:'反转重力 · 悬浮',
  antimagic:'反魔法场 · 魔法受到压制',
  compelled:'强迫术 · 遵从指定的水平方向',
  drawn:'关怀术 · 趋近指定结界',
  coinDistraction:'吉姆的闪光钱币 · 察觉与先攻劣势',
  elementalBane:'元素祸害 · 对应元素失去抗性并有额外伤害',
  essenceLink:'精魂系结 · 伤害和治疗共享',
  coated:'塔莎酸蚀酿 · 附酸，可用动作洗去',
  radiance:'致病辐射 · 显形',
  nextSavePenalty:'心灵之楔 · 下一次豁免减 1d4',halfSpeed:'重力放大 · 速度减半',
  faerieFire:'妖火 · 显形标记',noReactions:'电爪 · 无法反应',
  banished:'放逐 · 暂离战场',duel:'强令对决 · 攻击其他生物劣势',slowed:'缓慢术 · 速度减半，AC 与敏捷豁免减 2',
  confused:'困惑术 · 回合开始判定',enfeebled:'衰弱射线 · 力量武器伤害减半',calmed:'安定心神',
  burning:'焚身术 · 回合结束敏捷豁免',mindCell:'心灵监牢 · 束缚，隔绝外界',holyWard:'反制善恶 · 异界生物攻击劣势',
  synaptic:'突触静止 · 思维混乱',
  mindWhip:'塔莎心灵鞭 · 禁止反应，下一回合移动、动作、附赠动作三选一',
  noHealing:'冻寒之触 · 无法恢复生命',chillTouch:'冻寒之触 · 亡灵攻击施法者劣势'};

export const stopMovement=()=>['walk','swim','fly','climb','burrow'].map(mode=>({
  key:'system.attributes.movement.'+mode,mode:5,priority:100,value:'0'
}));

export async function conditionData(ctx, spell, branch) {
  const cls = (ctx.CONFIG ?? globalThis.CONFIG).ActiveEffect?.documentClass;
  if (branch==='none') return [];
  if (branch==='stop') {
    const changes=stopMovement();
    return [{status:'stop',data:{name:'律令震慑 · 速度为零',img:spell.item.img,statuses:[],changes}}];
  }
  if (spell.when.follow) return [{status:ID+'-guardians',data:{name:'灵体卫士 · 速度减半',
    img:spell.item.img,statuses:[ID+'-guardians']}}];
  const prepared = [];
  for (const rule of spell.statuses) {
    const custom=affliction(rule.status);
    if (custom) {
      prepared.push({...rule,data:{name:custom.name,img:spell.item.img,statuses:[],changes:[]}});
      continue;
    }
    if (dieBoon(rule.status) && spell.support && spell.id===rule.status) {
      prepared.push({...rule,data:{name:labels[rule.status],img:spell.item.img,statuses:[],changes:[]}});
      continue;
    }
    if ((spell.hpPool || spell.id==='eyebite') && rule.status==='unconscious') {
      prepared.push({...rule,data:{name:spell.hpPool?'睡眠术 · 昏迷':'摄心目光 · 沉睡',img:spell.item.img,
        statuses:['sleeping','unconscious','incapacitated'],changes:[]}});
      continue;
    }
    if (Object.hasOwn(riders,rule.status)) {
      const name=spell.id==='arms-of-hadar'?'哈达之臂 · 无法反应':
        spell.id==='antagonize'?'敌意术 · 下一次攻击劣势':riders[rule.status];
      const changes=['boundIce','banished'].includes(rule.status)?stopMovement():
        rule.status==='slowed'?['attributes.ac.bonus','abilities.dex.bonuses.save'].map(path=>({
          key:'system.'+path,mode:2,value:'-2',priority:20})):
        rule.status==='synaptic'?['mwak.attack','rwak.attack','msak.attack','rsak.attack','abilities.check']
        .map(path=>({key:'system.bonuses.'+path,mode:2,value:'-1d6',priority:20})):[];
      const statuses=rule.status==='banished'?['incapacitated']:rule.status==='mindCell'?['restrained','blinded','deafened']:
        ['halfSpeed','slowed'].includes(rule.status)?[ID+'-half-speed']:[];
      prepared.push({...rule,data:{name,img:spell.item.img,statuses,changes}});
      continue;
    }
    if (rule.status==='bane') {
      const changes=['abilities.save','mwak.attack','rwak.attack','msak.attack','rsak.attack'].map(path=>
        ({key:'system.bonuses.'+path,mode:2,value:'-1d4',priority:20}));
      prepared.push({...rule,data:{name:'灾祸术',img:spell.item.img,statuses:[],changes}});
      continue;
    }
    const effect = await cls?.fromStatusEffect?.(rule.status);
    if (!effect) throw Error('未找到系统状态 ' + rule.status);
    const data = effect.toObject();
    if (spell.id==='invisibility' || spell.id==='blindness-deafness') {
      if (data.changes?.length || data.statuses?.length!==1 || data.statuses[0]!==rule.status)
        throw Error('系统状态含额外修改，请 GM 核对');
      prepared.push({...rule,data:{name:data.name,img:data.img,statuses:[rule.status]}});
      continue;
    }
    // A shared static status ID would overwrite an unrelated source. Each
    // timed instance must be identifiable by its own cast and dependency.
    delete data._id;
    prepared.push({...rule,data});
  }
  return prepared;
}

export async function applyConditions(ctx, cast, entry, success, check) {
  const {actor} = entry, {turn,spell,conditions} = cast, notes = [];
  const gaze=spell.id==='eyebite',prior=gaze && spell.cost.focus;
  const original=prior && concentrationOf(prior);
  const id=original?.cast??cast.id;
  // The wall's initial blindness lasts a minute or until a successful save,
  // including after the final segment has been spent on a light beam.
  const focus=spell.when?.barrier==='light' || spell.when?.storm?null:prior||cast.focus;
  const trial=spell.when?.indigo?'indigo':spellRule(spell.id).trial;
  const added = [];
  for (const {status,onSave,data} of conditions) {
    if (success && !onSave) continue;
    const custom=affliction(status);
    const rider=!!custom || Object.hasOwn(riders,status);
    if (status==='chillTouch' && creatureType(actor)!=='undead') continue;
    const label = spell.when.follow ? '速度减半' : status==='stop'?'速度为零':rider?data.name:labels[status];
    const silence=spellRule(spell.id).silence===true;
    if ((custom || ['bane','slowed','duel','mindCell','burning'].includes(status)) &&
      effectsOf(actor).some(e=>!e.disabled && !e.isSuppressed && conditionOf(e)?.[status])) {
      notes.push(label+'不叠加');continue;
    }
    const immune=actor.system.traits?.ci?.value?.has(status) || custom?.status &&
      (actor.system.traits?.ci?.value?.has(custom.status) || custom.status==='restrained' && freeMovement(ctx,actor)) || status==='frightened' && protectedFromFear(ctx,entry.token) ||
      status==='diseased' && divineHealth(actor) ||
      (['charmed','mindCell'].includes(status) || status==='incapacitated' && spell.id==='hypnotic-pattern') && protectedFromCharm(ctx,entry.token) ||
      status==='mindCell' && actor.system.traits?.ci?.value?.has('charmed') ||
      (spell.item?.type==='spell' || spell.magical===true) && ['paralyzed','restrained','stop','boundIce','halfSpeed',ID+'-guardians'].includes(status) &&
        freeMovement(ctx,actor) ||
      repelled(ctx,actor,turn.actor,status,turn.source,entry.token) ||
      status==='incapacitated' && spell.id==='hypnotic-pattern' && repelled(ctx,actor,turn.actor,'charmed',turn.source,entry.token);
    if (immune && !silence || status === 'incapacitated' && spell.when.wake &&
      actor.system.traits?.ci?.value?.has('charmed')) { notes.push('免疫' + label); continue; }
    const untilSave=!!spell.recovery && (status==='stunned' || spell.when.untilSave);
    const lasting = (spell.when.rounds || spell.recovery) && status !== 'prone';
    if (!lasting && actor.statuses?.has(status) || added.some(d=>d.statuses.includes(status)) ||
      lasting && status!=='radiance' && effectsOf(actor).some(e=>conditionOf(e)?.cast===id && !!conditionOf(e).violet===!!spell.when.violet &&
        (silence || (rider?conditionOf(e)[status]:e.statuses?.has(status))))) continue;
    const info = {combat:turn.combat.id, cast:id, source:turn.source.id, round:turn.combat.round,
      rounds:status==='stop'?1:spell.id==='symbol' && spell.long?10:spellRule(spell.id).effectRounds??spell.when.rounds,
      wake:!!spell.when.wake, focus:focus?.id ?? null,
      ...(spell.when.untilEnd?{untilEnd:true}:{}),
      ...(spell.when.violet?{violet:true}:{}),
      ...(spell.when.pointFear?{pointFear:true}:{}),
      ...(spell.when.funnel?{airborne:true}:{}),
      ...(spell.when.water?{engulfed:true}:{}),
      ...(untilSave?{untilSave:true,repeat:spell.recovery.ability,dc:spell.recovery.dc}:{}),
      ...(status==='stop'?{stop:true}:{}),
      ...(status==='bane'?{bane:true}:{}),
      ...(dieBoon(status)?{dieBoon:status}:{}),
      ...(spell.when.occupancy?{occupancy:true,silence}:{}),
      ...(status==='restrained' && (spellRule(spell.id).escape || spell.pillars) && (spell.save || spell.escapeDC) ?
        {escape:spell.id,modern:spell.modern,dc:spell.escapeDC??spell.save.dc}:{}),
      ...((spell.when.repeat || spellRule(spell.id).damageOnly) && spell.save ? {repeat:spell.save.ability,dc:spell.save.dc,
        damageOnly:!!spellRule(spell.id).damageOnly,
        heightened:!!entry.heightened && spell.heightened==='all'} : {})};
    if (spellRule(spell.id).approach && status==='charmed') {
      info.approach=true;
      info.noReactions=true;
    }
    if ((spellRule(spell.id).maintain || spellRule(spell.id).control) && status==='charmed') info.control=true;
    if (status==='slowed' || status==='banished') info.noReactions=true;
    if (info.repeat) info.repeatMagic=spell.item.type==='spell' || spell.magical===true;
    if (status==='invisible' && ['invisibility','mislead'].includes(spell.id) && spell.support) info.invisibility=true;
    if (spell.hpPool && status==='unconscious') info.sleep=true;
    if (gaze) {
      if (original) info.rounds=original.round+original.rounds-info.round;
      if (status==='unconscious') info.eyeSleep=true;
      if (spell.when.panic) {info.flee=true;info.panic=true;}
    }
    if (rider) info[status]=true;
    if (status==='starlight') Object.assign(info,focusMetadata(spell));
    const customData=custom && afflictionData(custom,info,actor,feet(turn.scene.grid.units),entry,spell);
    if (custom && !customData) {notes.push(label+'未生效');continue;}
    if (status==='radiance') {
      const layers=effectsOf(actor).filter(e=>conditionOf(e)?.radiance && !e.disabled && !e.isSuppressed);
      const immuneExhaustion=actor.system.traits?.ci?.value?.has('exhaustion');
      if (layers.length>=6 || immuneExhaustion && layers.some(e=>conditionOf(e).cast===id)) continue;
      if (!immuneExhaustion) {
        info.exhaustion=true;
        notes.push('临时力竭 +1');
      }
    }
    if (spell.recovery && spell.when.onHit)
      Object.assign(info,{repeat:spell.recovery.ability,dc:spell.recovery.dc,repeatMagic:true});
    if (trial) Object.assign(info,{trial,passed:0,failed:0});
    if (status==='confused' || status==='shatteredReality') info.noReactions=true;
    if (status==='restrained' && spell.id==='snare') info.snare=true;
    if (status==='curse') info.curseMode=cast.curse;
    if (spellRule(spell.id).flee) info.flee=true;
    if (spell.when.targetEnd || status==='noReactions' || status==='mindWhip') {
      const target=turn.combat.turns.findIndex(c=>c.tokenId===entry.token.id);
      if (target<0) throw Error('无法确认目标的下回合');
      info.endAt=entry.token.id;
      if (status==='noReactions' || status==='mindWhip') info.noReactions=true;
      if (spell.when.targetEnd || status==='mindWhip') info.untilEnd=true;
      info.rounds=spell.when.currentTurn || target>turn.combat.turn?0:1;
      if (spell.when.currentTurn) info.currentTurn=true;
    }
    if (status==='chillTouch') info.untilEnd=true;
    const flags = {...data.flags};
    if (lasting) flags[ID] = {spellCondition:info};
    if (lasting && focus) flags.dnd5e = {...flags.dnd5e,dependentOn:focus.uuid};
    const concentration=actor.system.attributes?.concentration?.ability ||
      (ctx.CONFIG??globalThis.CONFIG).DND5E.defaultAbilities?.concentration || 'con';
    const free=['slowed','mindCell'].includes(status) && freeMovement(ctx,actor);
    const calm=status==='calmed'?calmData(ctx,cast,entry,info):null;
    added.push({...data,...calm,...customData,transfer:false,disabled:false,flags,origin:focus?.uuid ?? spell.item.uuid,
      ...(info.exhaustion?{name:'致病辐射 · 显形、临时力竭 +1',
        changes:[{key:'system.attributes.exhaustion',mode:2,value:'1',priority:20}]}:{}),
      ...(free?{statuses:data.statuses.filter(s=>s!==ID+'-half-speed' && s!=='restrained')}:{}),
      ...(info.synaptic && concentration==='con'?{changes:[...data.changes,
        {key:'system.attributes.concentration.bonuses.save',mode:2,value:'-1d6',priority:20}]}:{}),
      ...(silence?{name:spell.id==='dark-star'?'暗黑星辰 · 沉默':'沉默术',statuses:immune?[]:data.statuses,
        changes:[{key:'system.traits.di.value',mode:globalThis.CONST?.ACTIVE_EFFECT_MODES?.ADD ?? 2,value:'thunder'}]}:{}),
      ...(custom?.permanent?{duration:{}}:info.outlasts?{duration:{seconds:info.rounds*6,startTime:ctx.game.time.worldTime}}:
        untilSave || info.endAt || info.chillTouch || info.nextSavePenalty || spell.hitSave ? {duration:{}} : lasting ?
        {duration:{rounds:info.rounds,startRound:info.round,startTurn:turn.combat.turn,combat:info.combat}} : {})});
    notes.push(silence ? '沉默、雷鸣免疫'+(immune?'':'、耳聋') : customData?.name??calm?.name??label);
  }
  if (added.length) {
    check();
    if (focus && !concentrating(turn.actor).some(e=>e.id===focus.id)) return ['专注已结束'];
    const created = await actor.createEmbeddedDocuments('ActiveEffect',added);
    if (created?.length !== added.length || created.some(e=>!e.id || actor.effects.get(e.id)!==e ||
      (spell.when.rounds || spell.recovery) && !e.statuses?.has('prone') && conditionOf(e)?.cast!==id))
      throw Error('状态效果未完整应用');
    for (const e of created) if (conditionOf(e)?.cast===id) origins.set(e,{
      spell:spell.item.type==='spell'?spell.id:null,item:spell.item,level:spell.cost?.level,
      dc:(spell.save??spell.recovery)?.dc,ability:spell.when.indigo?'con':(spell.save??spell.recovery)?.ability,version:e._stats?.modifiedTime,time:ctx.game.time?.worldTime,
      cast:id,actor,target:entry.token,source:turn.source,focus,
      ...(spell.id==='reality-break' && cast.reality ? {reality:cast.reality} : {}),
      ...(spell.id==='contagion' && spell.option?{disease:spell.option}:{}),
      element:spell.id==='elemental-bane'?spell.element:spell.transmute?.to,combat:turn.combat,revision:spell.item._stats?.modifiedTime
    });
    if (trial) for (const e of created) recordTrial(e,trial);
    if (['invisibility','mislead'].includes(spell.id)) for (const e of created) registerInvisibility(ctx.game,actor,e);
    if (spell.support && dieBoon(spell.id)) for (const e of created) registerBoon(e,cast,entry);
    if (incapacitated(actor.statuses)) {
      for (const effect of concentrating(actor)) { check(); await endFocus(actor,effect.id); }
    }
  }
  return notes;
}

export async function removeConditions(actor, effects, check) {
  const ids = effects.filter(e => actor.effects.get(e.id) === e && conditionOf(e)).map(e=>e.id);
  if (!ids.length) return;
  check();
  await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
  if (ids.some(id=>actor.effects.get(id))) throw Error('状态清理回执不完整');
}

export async function repeatSave(ctx, token, effects, check, damaged=false) {
  const info = conditionOf(effects[0]), actor = token.document.actor;
  if (!info.repeat || !Number.isInteger(info.dc) || !['str','dex','con','int','wis','cha'].includes(info.repeat)) return;
  const magical=info.repeatMagic!==false;
  const repeatEffects=effects.filter(e=>{
    const ref=conditionSource(e);
    return ref?.actor===actor && ref.cast===info.cast && ref.combat===ctx.game.combat &&
      ref.source===ctx.canvas.tokens.get(info.source) && ref.source?.document.actor===ref.item.actor &&
      e.origin===(ref.focus?.uuid??ref.item.uuid);
  });
  const plan = savePlan(actor,{item:{type:magical?'spell':'feat'},magical,heightenedSave:info.heightened===true,
    repeatEffects,damageRepeat:damaged && repeatEffects.length===1 && spellRule(conditionSource(repeatEffects[0])?.spell).onDamage,
    statuses:effects.flatMap(e=>[...e.statuses??[]].map(status=>({status}))),
    save:{ability:info.repeat,dc:info.dc,onSave:'none'}},0,ctx.CONFIG ?? globalThis.CONFIG,0,ctx.game);
  const trial=trialGuard(ctx,token,effects[0],check);
  if (trial) {if (effects.length!==1) throw Error('累计豁免来源重复'); trial();}
  const result = await rollSave(actor,plan,ctx,trial??check,{allowReview:true});
  if (trial) await advanceTrial(ctx,effects[0],result,trial);
  else if (result.success) {
    for (const e of repeatEffects) {
      const ref=conditionSource(e);
      if (ref.spell==='eyebite' && ref.focus) gazeSaved(ref.focus,actor);
    }
    await removeConditions(actor,effects,check);
  }
  return result;
}
