import { ammoRule } from './abilities/equipment.js';
import { addDamageRoll } from './abilities/effects.js';
import { attackNotes } from './basic-attack.js';
import { damageInk } from './combat-impact.js';
import { managedDamage } from './combat-death.js';
import { damageGuard } from './combat-compat.js';
import { enchantDamage } from './class-weapon-enchant.js';
import { armamentDamage } from './armament-modifiers.js';
import { greatWeapon,styleDamage } from './class-fighting-style-attacks.js';
import { trackBondDamage } from './class-warding-bond.js';

// Use dnd5e's configure/evaluate stages. A single result card is posted by the
// coordinator, so there is no Activity.use workflow, ammo selection or second
// chat-driven damage application, even when Midi replaces the attack class.
export async function evaluate(builder, type, config) {
  const message = { create: false, data: { flags: { dnd5e: { roll: { type } } } } };
  const rolls = await builder.buildConfigure(config, { configure: false }, message);
  if (!rolls.length || (type === 'attack' && rolls.length !== 1) || message.create !== false)
    throw new Error('原生掷骰已取消或配置改变');
  await builder.buildEvaluate(rolls, config, message);
  if (rolls.some(r => !Number.isFinite(r.total) || !r._evaluated)) throw new Error('原生掷骰未完成');
  return rolls;
}

export function damageConfig(plan, config, system, selectedType) {
  // Midi 13 replaces the registered activity class and takes the grip from
  // its workflow. Use the system's own method on the prepared activity so a
  // versatile weapon still uses its two-handed dice without such a workflow.
  const native = system.documents?.activity?.AttackActivity;
  const build = native && plan.activity instanceof native
    ? native.prototype.getDamageConfig : plan.activity.getDamageConfig;
  const data = build.call(plan.activity, { attackMode: plan.attackMode });
  if (plan.style) styleDamage(plan,data.rolls?.[0],build);
  if (plan.sacred && data.rolls?.[0]) {
    const r=data.rolls[0];
    r.options={...r.options,properties:[...new Set([...(r.options?.properties??[]),'mgc'])]};
  }
  if (plan.enchant && data.rolls?.length) enchantDamage(data,plan.enchant);
  if (plan.arm && data.rolls?.length) armamentDamage(data,plan.arm);
  if (plan.sizeVariant && !plan.arm?.lightning && data.rolls?.length)
    data.rolls[0].parts.push(plan.sizeVariant==='enlarge'?'1d4':'-1d4');
  const extra=ammoRule(plan.ammo?.kind)?.damage;
  if (extra && data.rolls?.length) addDamageRoll(data,extra.dice,extra.type,{independent:true});
  if (selectedType!=null) {
    const options=data.rolls?.[0]?.options;
    if (data.rolls?.length!==1 || !options || !plan.activity.damage?.parts?.[0]?.types?.has(selectedType)
      || options.types?.length && !options.types.includes(selectedType)) throw Error('无法确认七彩球伤害类型');
    data.rolls[0].options={...options,type:selectedType,types:[selectedType]};
  }
  if (!data.rolls?.length || data.rolls.some(r => !Object.hasOwn(config.DND5E.damageTypes, r.options?.type)
    || r.options.types?.length > 1 || !r.parts?.length)) throw new Error('需要选择伤害类型或手动处理此活动');
  return data;
}

export async function rollWeapon(plan, damage, config, recheck, settings, defend, rider, rescue) {
  const { activity, roll, ac, conditions, attackMode } = plan;
  // These defaults live in DamageRoll.build, above the two stages we call.
  damage.critical ??= {};
  damage.critical.multiplyNumeric ??= settings.get('dnd5e', 'criticalDamageModifiers');
  damage.critical.powerfulCritical ??= settings.get('dnd5e', 'criticalDamageMaxDice');
  const test=async()=>(await evaluate(config.Dice.D20Roll, 'attack', { subject: plan.subject??activity, attackMode,
    rolls: [roll], hookNames: ['attack','d20Test'] }))[0];
  let attack=await (plan.portent?plan.portent(test):test());
  if (plan.fortune) attack=await plan.fortune(attack,recheck);
  const natural = attack.d20?.total;
  if (!Number.isInteger(natural) || natural < 1 || natural > 20) throw new Error('无法确认攻击的 d20 结果');
  if (plan.deflected)
    return {attack,hit:false,critical:false,rolls:[attack],damage:[],total:0,notes:['风墙偏转']};
  const hit = !attack.isFumble && natural !== 1 && (attack.isCritical || natural === 20 || attack.total >= ac);
  const critical = hit && (attack.isCritical || natural === 20 || conditions.criticalOnHit);
  const result = { attack, hit, critical, rolls: [attack], damage: [], total: 0 };
  if (attack.options?.fvtt3dDie) result.notes=[attack.options.fvtt3dDie];
  if (plan.protectedByShield) (result.notes??=[]).push('守护 · 攻击劣势');
  if (plan.water) result.water=true;
  if (plan.shunt) {
    const attempt=await plan.shunt();
    if (attempt) {
      (result.notes??=[]).push(attempt.label);
      result.rolls.push(...attempt.rolls);
      if (attempt.stopped) return {...result,hit:false,critical:false,shunted:true};
    }
  }
  if (plan.mirror) {
    const image=await plan.mirror(attack,recheck);
    result.rolls.push(image.roll);
    (result.notes??=[]).push(image.note);
    if (image.redirected) return {...result,hit:false,critical:false,redirected:true,finishImage:image.finish};
  }
  if (!result.hit && plan.seekSpell) await plan.seekSpell(result,ac,recheck);
  if (!result.hit && rescue) await rescue(result,ac);
  if (!result.hit && plan.slayer) await plan.slayer(result,ac,recheck);
  if (result.hit) await plan.rerollHit?.(result);
  if (!result.hit) return result;
  recheck();
  result.critical=!!(result.critical || conditions.criticalOnHit);
  if (defend && await defend(result)) return result;
  recheck();
  if (damage.attackOnly===true) return result;
  if (plan.slayer && damage.rolls?.length) await plan.slayer(result,null,recheck);
  if (rider) await rider(result,damage);
  plan.burst?.add(damage,result);
  recheck();
  const rolls = await evaluate(config.Dice.DamageRoll, 'damage', { ...damage, subject: plan.subject??activity,
    isCritical: result.critical, hookNames: ['damage'] });
  const empowered=await plan.empowerSpell?.(rolls,recheck);
  const rerolled=await greatWeapon(plan,result,damage,rolls[0],config,recheck);
  for (const r of rolls) {
    if (!Object.hasOwn(config.DND5E.damageTypes, r.options.type)) throw new Error('无法确认伤害类型');
    // A fixed Wisdom modifier applies once, including on a critical hit.
    const value = Math.max(0, r.total+(empowered?.get(r)??0)+(result.damage.length ? 0 : rerolled+(result.slayerDamage??0)));
    result.damage.push({ value, type: r.options.type, properties: new Set(r.options.properties ?? []) });
    result.total += value;
    result.rolls.push(r);
  }
  return result;
}

export function incomingParts(result) {
  // A shared area roll may reach only some of its targets through water.
  // Reduce those fire parts on a copy before the native immunity pipeline.
  let damage=result.damage;
  if ((result.water || result.entry?.water) && damage.some(d=>d.type==='fire' && d.value>0)) {
    damage=damage.map(d=>d.type==='fire' && d.value>0?{...d,value:Math.floor(d.value/2)}:d);
    (result.notes??=[]).push('水墙术 · 火焰伤害减半');
  }
  return damage;
}

// applyDamage calculates resistances and temporary HP internally. Observe its
// post-hook as the method returns the Actor even when a pre-hook vetoes it.
export async function applyWeaponDamage(actor, result, hooks, { multiplier=1, damage=incomingParts(result), apply, unreduced=false, overchannel=false, fixed=false, ignoreResistance, formResistance } = {}) {
  // Midi's preCalculateDamage / calculateDamage hooks otherwise apply a second
  // set of optional multipliers to the system's calculated resistances.
  const options = managedDamage({ ...damageGuard(), multiplier });
  trackBondDamage(actor,result,options);
  if (fixed) options.ignore={immunity:true,resistance:true,vulnerability:true,threshold:true,modification:true};
  else if (unreduced) options.ignore={immunity:true,resistance:true,threshold:true,modification:true};
  else if (overchannel) options.ignore={immunity:true,resistance:true};
  else if (ignoreResistance?.size) options.ignore={resistance:ignoreResistance};
  let amount;
  const calculated = hooks.on('dnd5e.calculateDamage', (recipient, damages, data) => {
    if (recipient !== actor || data !== options) return;
    formResistance?.(damages,data);
    const changes = { immunity: '免疫', resistance: '抗性', vulnerability: '易伤', threshold: '伤害阈值', modification: '伤害修正' };
    result.modifiers=[...new Set(damages.flatMap(d=>Object.keys(changes).filter(k=>d.active?.[k])
      .map(k=>(Object.hasOwn(damageInk,d.type)?damageInk[d.type][0]:'')+changes[k])))];
    result.calculated = damages.map(d=>({type:d.type,value:d.value}));
  });
  const id = hooks.on('dnd5e.applyDamage', (recipient, value, data) => {
    if (actor === recipient && data === options) amount = amount===undefined ? value : NaN;
  });
  try {
    if (apply) await apply(actor, damage, options, hooks);
    else await actor.applyDamage(damage, options);
    if (!Number.isFinite(amount)) throw new Error('没有收到原生伤害回执');
    result.amount = amount;
  } finally {
    hooks.off('dnd5e.applyDamage', id);
    hooks.off('dnd5e.calculateDamage', calculated);
  }
}

export function describeResult(plan, result) {
  const verdict = result.shield ? '护盾术挡下' : result.critical ? '重击' : result.hit ? '命中' : result.attack.isFumble ? '大失败' : '未命中';
  const notes = [verdict + ' ' + (result.attackTotal??result.attack.total)];
  if (result.notes?.length) notes.push(...result.notes);
  if (result.hit) {
    notes.push('伤害 ' + result.total);
    if (result.amount == null) notes.push('GM 未应用伤害');
    else if (plan.privacy === 'strict') notes.push('伤害已结算');
    else {
      if (result.modifiers?.length) notes.push(result.modifiers.join('、'));
      notes.push('结算后 ' + result.amount);
    }
  }
  if (plan.privacy === 'strict') {
    const mode = plan.conditions.mode;
    notes.push(mode === 0 ? '普通检定' : mode > 0 ? '优势' : '劣势');
    if (plan.range.hit) notes.push(attackNotes(plan)[0]);
  } else notes.push(...attackNotes(plan));
  return notes.join(' · ');
}
