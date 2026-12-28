import { wardDamage } from './class-abjuration.js';
import { damageDeath, isDead } from './combat-death.js';
import { gameRules } from './combat-rulings.js';
import { withPortent } from './class-portent.js';
import { spellRule } from './abilities/spells.js';
import { focusMetadata } from './abilities/ongoing-spells.js';
import { withSavePenalty } from './abilities/next-roll.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { legendarySave, monsterSurvival } from './monster-rules.js';
import { saveAura } from './class-auras.js';
import { incapacitated, bonusDistribution } from './basic-attack-rules.js';
import { lifeFeature } from './class-restoration.js';
import { maximizeSpell } from './class-overchannel.js';
import { applyWeaponDamage, evaluate, incomingParts } from './basic-attack-rolls.js';
import { d20Conditions, singleD20, testConfig, testLabel } from './combat-tests.js';
import { damageConfig } from './basic-attack-rolls.js';
import { enrichSpellDamage } from './class-magic.js';
import { hunterBenefit, markFocus, noteMarkDrop } from './class-marks.js';
import { rescueSave, saveRolls } from './class-inspiration.js';
import { addDieBoon } from './class-die-boons.js';
import { fortune } from './class-fortune.js';
import { formResistance, dissipate } from './class-preparations.js';
import { shareBondDamage } from './class-warding-bond.js';
import { baneResistance,linkTransfer,linkedDamage,receivingLink } from './spell-links.js';
import { absorbElements,barbsTest } from './combat-reaction-spells.js';

// dnd5e formats damage parts with spaces, while the original card omits them.
// Check the roll we will actually split before any slot or action is committed.
export function boltBase(spell,data) {
  const base=data?.rolls?.[0],formula=base?.parts?.[0],level=spell.cost?.level;
  if (!Number.isInteger(level) || level<1 || level>9 || base?.options?.type!=='force' ||
    typeof formula!=='string' || !/^2d8\s*\+\s*1d6$/.test(formula.trim())) throw Error('混乱箭基础伤害已变化');
  return base;
}

export function prepareSpellDamage(spell, ctx, repeat=false) {
  repeat ||= !!spell.continuation;
  if (spell.attackOnly) return {attackOnly:true,rolls:[]};
  if (spell.restoration || !spell.damage && !spell.heal) return;
  const activity = spell.scaled, config = ctx.CONFIG ?? globalThis.CONFIG;
  const construct=spellRule(spell.id).construct;
  if (construct && spell.when.zone) return {subject:activity,hookNames:['damage'],critical:{allow:false},isCritical:false,
    rolls:[{parts:[String(construct.damage)],data:{},options:{type:construct.type,properties:['mgc']}}]};
  if (spell.attack) {
    if (spell.orb&&!spell.elements.includes(spell.element)) throw Error('请确认七彩球的伤害类型');
    const data=damageConfig({activity},config,ctx.game.system,spell.orb?spell.element:undefined);
    if (spell.id==='chaos-bolt') boltBase(spell,data);
    enrichSpellDamage(spell,data,repeat);
    if (spell.overchannel) maximizeSpell(data,config,ctx.game.settings);
    return data;
  }
  const classes = ctx.game.system.documents?.activity;
  const native = spell.heal ? classes?.HealActivity : activity.type === 'save' ? classes?.SaveActivity : classes?.DamageActivity;
  const build = native && activity instanceof native ? native.prototype.getDamageConfig : activity.getDamageConfig;
  const data = build.call(activity,{});
  if (spell.weaponDie) {
    const o=data.rolls?.[0]?.options;
    if (data.rolls?.length!==1 || o?.type!=='piercing' || spell.element && !spell.elements.includes(spell.element))
      throw Error('未确认弹药的伤害类型');
    o.type=spell.element??'piercing';o.types=[o.type];
  }
  if (spell.maximizePlant) {
    const r=data.rolls?.[0],n=spell.cost.level+4;
    if (data.rolls?.length!==1 || r.parts?.[0]!==n+'d8' || r.options?.type!=='necrotic')
      throw Error('未确认枯萎术的生命伤害骰，请 GM 核对');
    r.parts[0]=String(n*8);
  }
  if (spell.toll && spell.wounded) {
    const r=data.rolls?.[0], dice=r?.parts?.[0];
    if (data.rolls?.length!==1 || !/^[1-4]d8$/.test(dice) || r.options?.type!=='necrotic')
      throw Error('无法确认亡者丧钟基础伤害骰，请 GM 核对');
    r.parts[0]=dice.replace('d8','d12');
  }
  if (spell.wave) {
    const choice=spell.element??'necrotic',o=data.rolls?.[0]?.options;
    if (!spell.elements.includes(choice) || o?.type!=='necrotic' || data.rolls[1]?.options?.type!=='thunder')
      throw Error('未确认湮灭波的伤害类型');
    o.type=choice;o.types=[choice];
  }
  if (spell.when.follow) {
    const choice=spell.element, options=data.rolls?.[0]?.options;
    if (!spell.elements.includes(choice) || !options || data.rolls.length!==1) throw Error('未确认灵体卫士的伤害类型');
    options.type=choice;
    options.types=[choice];
  }
  if (!data.rolls?.length || data.rolls.some(r => !r.parts?.length || r.options?.types?.length > 1 ||
    (spell.heal ? spell.heal!==r.options?.type : !Object.hasOwn(config.DND5E.damageTypes,r.options?.type))))
    throw Error('无法核对法术伤害或治疗类型与公式');
  enrichSpellDamage(spell,data);
  if (spell.overchannel) maximizeSpell(data,config);
  if (spell.heal==='healing' && spell.item.type==='spell' &&
    lifeFeature(ctx.game,spell.item.actor,'supreme-healing',17)) {
    for (const roll of data.rolls) {
      const formula=config.Dice.BasicRoll.replaceFormulaData(roll.parts.join(' + '),roll.data??{});
      const dist=bonusDistribution(formula);
      if (!dist || /-\s*\d*d\d/i.test(formula)) throw Error('至高治疗无法核对该治疗公式，请用角色卡处理');
      roll.parts=[String(dist.fixed+dist.weights.length-1)];
    }
    data.supremeHealing=true;
  }
  return { ...data, subject:activity, hookNames:[spell.heal?'healing':'damage'], isCritical:false, critical:{allow:false} };
}

export async function rollSpellDamage(data, config, empower) {
  if (!data) return {damage:[],rolls:[],total:0};
  const rolls = await evaluate(config.Dice.DamageRoll,'damage',data);
  const empowered=await empower?.(rolls);
  const damage = rolls.map(r => {
    if (!Object.hasOwn(config.DND5E.damageTypes,r.options?.type)) throw Error('法术伤害类型已改变');
    return { value:Math.max(0,r.total+(empowered?.get(r)??0)), type:r.options.type, properties:new Set(r.options.properties ?? []) };
  });
  return { rolls, damage, total:damage.reduce((n,d)=>n+d.value,0) };
}

// dnd5e 5.2's applyDamage calls update(updates) without forwarding options.
// For a protected HP transition, use its native calculateDamage and
// the same damage hooks, forwarding concentrationCheck:false on this specific
// HP write. This avoids a second system prompt or a second Midi item roll
// without patching the Actor prototype or suppressing unrelated damage.
async function applyWithCheck(actor, parts, options, hooks, survive, minimum=0) {
  const calculated = actor.calculateDamage(parts,options);
  if (!Number.isFinite(calculated?.amount) || calculated.amount < 0 || calculated.temp) return;
  const hp = actor.system.attributes.hp;
  const amount=minimum?Math.min(calculated.amount,Math.max(0,hp.value-minimum)+hp.temp):calculated.amount;
  const updates = {
    'system.attributes.hp.temp':Math.max(0,hp.temp-amount),
    'system.attributes.hp.value':Math.max(0,hp.value-Math.max(0,amount-hp.temp))
  };
  if (hooks.call('dnd5e.preApplyDamage',actor,amount,updates,options) === false ||
    hooks.call('modifyTokenAttribute',{attribute:'attributes.hp',value:amount,isDelta:false,isBar:true},updates) === false) return;
  const spent=await survive?.(amount,updates,calculated);
  const expected = [updates['system.attributes.hp.value'],updates['system.attributes.hp.temp']];
  // At 1 HP a ward can leave both fields unchanged. A blow at 0 HP can
  // do the same. Require a receipt even for an empty diff so a veto cannot
  // consume the ward or cause a death save failure.
  const mustWrite=!!spent || hp.value===0 && amount>hp.temp;
  const unchanged=mustWrite && hp.value===expected[0] && hp.temp===expected[1];
  const written=await actor.update(updates,{dnd5e:{concentrationCheck:false},noConcentrationCheck:true,
    ...(unchanged?{diff:false}:{})});
  const after = actor.system.attributes.hp;
  if (mustWrite && !written || after.value !== expected[0] || after.temp !== expected[1]) throw Error('伤害后的生命值回执不符');
  hooks.callAll('dnd5e.applyDamage',actor,amount,options);
  await spent?.();
}

export const concentrating = actor => [...(actor.concentration?.effects ?? [])];
export async function endFocus(actor, id) {
  if (!id || !concentrating(actor).some(e=>e.id===id)) return;
  await actor.endConcentration(id);
  if (concentrating(actor).some(e=>e.id===id)) throw Error('原生专注未结束');
}

export async function beginFocus(turn, spell, cast, check) {
  if (!spell.concentration) return;
  const actor = turn.actor;
  if (spell.replace) {
    if (!concentrating(actor).some(e=>e.id===spell.replace)) throw Error('待替换的专注已改变');
    await endFocus(actor,spell.replace);
    check();
  }
  const effect = await actor.beginConcentrating(spell.scaled,{
    'flags.dnd5e.scaling':spell.cost.level - spell.cost.base,
    ...(spell.meta?.split('+').includes('extended-spell') || spellRule(spell.id).durations?
      {duration:{seconds:spell.when.rounds*6,rounds:null,turns:null}}:{}),
    ['flags.'+ID+'.concentration']:{combat:turn.combat.id,cast,round:turn.combat.round,
      source:turn.source.id,rounds:spell.when.rounds,conditional:!spell.when.zone && !spell.sustain && spell.id!=='mislead' && !!(spell.statuses.length || spell.protection),
      ...focusMetadata(spell),
      ...(spell.id==='true-strike'?{untilEnd:true}:{}),
      ...(spellRule(spell.id).maintain?{maintain:spell.id}:{}),
      ...(spellRule(spell.id).trial==='stone'?{stone:true}:{}),
      ...markFocus(turn,spell),...(spell.extendFocus?{extended:true}:{})}
  });
  if (!effect?.id || !concentrating(actor).some(e=>e.id===effect.id)) throw Error('未收到原生专注效果');
  return effect;
}

// A personal cost is always derived by the GM from the spell profile. Never
// take resistance overrides from the intent or from arbitrary Item flags.
const sacrifice=Symbol();
export const resolveSacrifice=(ctx,hooks,actor,row,check)=>resolveDamage(ctx,hooks,actor,row,check,1,sacrifice);

export async function resolveDamage(ctx, hooks, actor, result, check, multiplier = 1, reason, minimum=0, origin) {
  if (!multiplier || !result.damage.length || isDead(ctx,actor)) { result.amount = 0; return; }
  const fixed=linkTransfer(result);
  const parts=incomingParts(result);
  const ward=!fixed && reason!==sacrifice && reason!=='overchannel' &&
    await wardDamage(ctx,actor,parts,multiplier,check);
  const damage=ward?.damage??parts;
  if (ward) {
    (result.notes??=[]).push((ward.projected?'投射守御':'奥术守御')+' · 结界吸收 '+ward.spent);
    if (damage.reduce((n,d)=>n+d.value*multiplier,0)<1) {result.amount=0;result.calculated=[];return;}
  }
  if (!fixed && reason!==sacrifice) await absorbElements(ctx,actor,
    damage===result.damage?result:{...result,damage,notes:result.notes??=[]},multiplier,check);
  const auto = ctx.game.settings.get(ID,'spatialSpells') !== 'off' && !ctx.game.settings.get('dnd5e','disableConcentration');
  const active=e=>!e.disabled && !e.isSuppressed;
  const focus = auto ? concentrating(actor).filter(active) : [];
  const {value,temp}=actor.system.attributes.hp, before={value,temp};
  const health = before.value + before.temp, alive=before.value>0;
  check();
  const survive=minimum?null:monsterSurvival(ctx,actor,result,check);
  const finish=receivingLink(actor);
  let loss;
  try {
    await applyWeaponDamage(actor,result,hooks,{multiplier,damage,unreduced:reason===sacrifice,overchannel:reason==='overchannel',fixed,ignoreResistance:baneResistance(ctx,actor),
      formResistance:formResistance(ctx,actor,origin,result.attack),
      apply:focus.length || survive || minimum || !alive && gameRules(ctx) ?
      (...args)=>applyWithCheck(...args,survive,minimum) : null});
    const hp = actor.system.attributes.hp;
    result.dropped=alive && hp.value<=0 && result.amount>0;
    if (result.dropped) {noteMarkDrop(ctx,actor);await dissipate(ctx,actor,check);}
    loss = health - hp.value - hp.temp;
    if (result.amount > 0 && health > 0 && loss <= 0 && !result.fortitude && !result.deathWard) throw Error('未确认原生生命变化');
    const death=await damageDeath(ctx,actor,result.amount,before,check);
    if (death) result.death=death;
    await shareBondDamage(ctx,hooks,actor,result,check,resolveDamage);
    await linkedDamage(ctx,hooks,actor,result,check);
  } finally {if (finish) await finish(check);}
  if (!focus.length || loss <= 0 && !result.fortitude && !result.deathWard) return;
  return checkConcentration(ctx,actor,result,check,focus);
}

// Sleet Storm uses the caster's spell DC without pretending the creature
// took damage. Damage-only bonuses must not modify this concentration save.
export async function checkConcentration(ctx,actor,result,check,focus,spellDC) {
  check();
  const remaining = () => concentrating(actor).filter(e => !e.disabled && !e.isSuppressed && focus.some(old=>old.id===e.id));
  if (!remaining().length) { result.focus = '专注已结束'; return; }
  const disabled = actor.system.attributes.hp.value <= 0 || incapacitated(actor.statuses);
  const protectedMark=spellDC==null && !disabled && remaining().find(e=>hunterBenefit(ctx,actor,'relentless-hunter',e));
  if (protectedMark && remaining().length===1) {
    result.focus='不懈猎手 · 受伤不打断猎人印记';
    return;
  }
  if (!disabled) {
    const dc = spellDC??actor.getConcentrationDC(result.amount);
    const aura=saveAura(ctx,actor);
    const extended=remaining().every(e=>e.flags?.[ID]?.concentration?.extended===true);
    const conditions=d20Conditions(ctx,actor,{kind:'concentration',extended,damage:spellDC==null});
    const penalty=withSavePenalty(actor,ctx,check);
    const run=async n=>singleD20(await actor.rollConcentration({target:dc,...penalty.config(testConfig(ctx,conditions,aura+n))},
      {configure:false},{create:false,rollMode:'selfroll'}));
    const initial=await withPortent(ctx,actor,'save',check,()=>run(0));
    await penalty.consume();
    await conditions.silver?.(check);
    const chosen=await fortune(ctx,actor,initial,check,'专注豁免');
    const first=await addDieBoon(ctx,actor,chosen,{kind:'concentration',dc,check});
    const save=await rescueSave(ctx,actor,first,dc,check,run);
    const {bonus,kind,original}=save;
    const roll=await barbsTest(ctx,actor,save.roll,bonus,dc,check);
    result.focusRoll = roll;
    result.focusRolls=saveRolls(save);
    const total=roll.total+(bonus?.total??0);
    const label=[testLabel(roll,conditions),penalty.label].filter(Boolean).join(' · ');
    result.focus = '专注 ' + (label?label+' · ':'') + (original?'初次 '+original.total+' · '+kind+' ':'') + roll.total +
      (aura?'（含守护灵光 +'+aura+'）':'') + (bonus?' + '+kind+' '+bonus.total:'') + ' / DC ' + dc;
    if (total >= dc) { result.focus += ' 成功'; return; }
    const resistance=await legendarySave(ctx,actor,{ability:'con',dc},{success:false,label:result.focus},check);
    if (resistance.success) {result.focus=resistance.label;return;}
  }
  for (const effect of remaining()) if (effect!==protectedMark) { check(); await endFocus(actor,effect.id); }
  result.focus = disabled ? '失能 · 专注结束' : result.focus + ' 失败 · 专注结束';
}
