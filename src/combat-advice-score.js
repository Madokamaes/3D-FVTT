import { bonusDistribution, criticalFormula, d20Chance, feet, hitChance } from './basic-attack-rules.js';
import { damageConfig } from './basic-attack-rolls.js';
import { dodging, feat } from './class-features.js';
import { ATTACK_MODULE as ID } from './combat-traits.js';
import { markedDamage, weaponRiders } from './class-strike.js';
import { combatStamp } from './combat-resources.js';
import { weaponRadiance } from './class-radiance.js';
import { auraAt } from './class-auras.js';
import { addDamageRoll } from './abilities/effects.js';
import { damageFactors, projectedPart } from './combat-damage-traits.js';

export const ranks = ['自动','本能','基础','受训','精英','谋略'];
export const decimal = n => String(Math.round(n*10)/10);
export const percent = n => decimal(100*n)+'%';

// Use the prepared attacks, not the Actor's class, creature name or model.
export function fightingStyle(turn, weapons, override) {
  const { actor, limit }=turn, { attributes, abilities, details }=actor.system;
  const melee=weapons.some(w=>w.group==='melee'), ranged=weapons.some(w=>w.group==='ranged');
  const agile=!!feat(actor,'cunning-action','cunning-action-disengage','sneak-attack') ||
    attributes.movement?.walk*feet(attributes.movement?.units)>=40;
  const intelligence=abilities?.int?.value, cr=Number(details?.cr);
  const base=intelligence<=3 ? 1 : intelligence<=7 ? 2 : intelligence>=17 ? 5 : intelligence>=13 ? 4 : 3;
  const training=base>=2 && base<4 && (cr>=8 || limit>=2 || !!feat(actor,'interception','sentinel'));
  const rank=Number.isInteger(override) && ranks[override] && override>0 ? override : base+Number(training);
  const role=melee && ranged ? '远近兼备' : ranged ? '远程射手' : melee ? '近战' : '需查角色卡';
  const traits=[agile && '机动',limit>1 && '连续攻击',feat(actor,'sneak-attack') && '偷袭',
    feat(actor,'sentinel','interception') && '拦截',attributes.movement?.fly>0 && '可飞行'];
  return {rank, role, agile, melee, ranged, traits:traits.filter(Boolean), intelligence};
}

export function criticalChance(plan) {
  if (!plan) return 0;
  if (plan.conditions.criticalOnHit) return plan.chance;
  const {criticalSuccess=20,halflingLucky,elvenAccuracy}=plan.roll.options;
  return Math.min(plan.chance,d20Chance((21-Math.max(2,Math.min(20,criticalSuccess)))/20,
    plan.conditions.mode,halflingLucky,elvenAccuracy));
}

// The executor consumes ordinary invisibility and one-hit openings after
// the first roll, including a miss. A fresh target keeps its own opening.
// Work only on a copy of the forecast, never on effects or attack intents.
export function laterAttack(turn,plan,victim,sameTarget=true) {
  const {advantage,disadvantage,mode}=plan.conditions;
  const reveal=advantage.includes('隐身') && [...turn.actor.effects.values()].some(e=>
    !e.disabled && !e.isSuppressed && e.flags?.[ID]?.spellCondition?.invisibility);
  const left=advantage.some(a=>!(reveal && a==='隐身' || sameTarget && (a==='曳光弹' || a==='震慑拳破绽')));
  const dodge=reveal && !victim.statuses?.has('blinded') && !advantage.includes('幽域视觉') &&
    !advantage.includes('对方看不见你') && dodging(victim);
  const next=Number(left)-Number(!!disadvantage.length || dodge);
  if (next===mode || plan.deflected) return plan;
  const chance=hitChance({...plan.roll.options,formula:plan.formula,ac:plan.ac,mode:next});
  if (!Number.isFinite(chance)) return plan;
  return {...plan,chance,conditions:{...plan.conditions,mode:next}};
}

export function previewDice(ctx,rolls,critical) {
  const basic=(ctx.CONFIG??globalThis.CONFIG).Dice.BasicRoll;
  const settings=ctx.game.settings;
  const defaults=critical && {multiplyNumeric:settings.get('dnd5e','criticalDamageModifiers'),
    powerfulCritical:settings.get('dnd5e','criticalDamageMaxDice'),...critical};
  return rolls.map(roll=>{
    const text=basic.replaceFormulaData(roll.parts.join(' + '),roll.data);
    const dist=bonusDistribution(text);
    if (!dist || !text.trim()) throw Error('无法估算这项伤害或治疗公式');
    if (defaults && roll.options?.allowCritical!==false) {
      const options={...defaults,...roll.options?.critical};
      if (options.bonusDamage) options.bonusDamage=basic.replaceFormulaData(options.bonusDamage,roll.data);
      dist.critical=bonusDistribution(criticalFormula(text,options));
      if (!dist.critical) throw Error('无法估算暴击伤害');
    }
    return {...dist,options:roll.options};
  });
}

// Apply the save and resistance to each possible outcome before capping at
// current HP. Independent rays roll separately, missiles share one roll.
export function expectedRolls(dice,actor,cap,chance,{hit=1,miss=0,critical=0,rays=1,shared=false,offset=0,repeat=dice,curve,subsequent}={}) {
  if (!Number.isFinite(chance) || !Number.isFinite(cap) || cap<0 || !Number.isInteger(rays) || rays<1 || rays>12) return;
  const add=(m,key,p)=>m.set(key,(m.get(key)??0)+p);
  let work=0;
  const combine=(a,b,ceiling=cap)=>{
    if ((work+=a.size*b.size)>16384) throw Error('公式组合过多，需手动核对');
    const sum=new Map();
    for (const [x,p] of a) for (const [y,q] of b) add(sum,Math.min(ceiling,x+y),p*q);
    return sum;
  };
  const distribution=(parts,chance,critical)=>{
    const result=new Map();
    for (const [scale,p,crit] of [[hit,chance-critical],[hit,critical,true],[miss,1-chance]]) {
      if (!p) continue;
      let totals=new Map([[0,p]]);
      if (scale) for (const part of parts) {
        const factors=actor?damageFactors(actor,part.options,{multiplier:scale}):{multiplier:scale};
        const roll=new Map();
        const dist=crit && part.critical || part;
        dist.weights.forEach((weight,i)=>add(roll,Math.max(0,projectedPart(dist.fixed+i,factors)),weight));
        totals=combine(totals,roll,Math.max(cap,actor?.system.attributes?.hp?.dt??0));
      }
      // dnd5e 5.2 sums fractions from all damage parts before rounding and
      // applying the damage threshold. Distinct hits are rounded separately.
      for (const [n,q] of totals) {
        const damage=Math.floor(n);
        add(result,damage<(actor?.system.attributes?.hp?.dt??0)?0:Math.min(cap,damage),q);
      }
    }
    return result;
  };
  let totals=distribution(dice,chance,critical);
  const next=rays>1 && !shared && (repeat!==dice || subsequent) ?
    distribution(repeat,subsequent?.chance??chance,subsequent?criticalChance(subsequent):critical) : totals;
  // Optional, local, per-strike marginals. Keep them out of action data
  // and never replace the exact capped convolution used by the scorers.
  if (curve) Object.assign(curve,{first:totals,repeat:next,shared,rays});
  const byShots=[];
  for (let i=1;i<=rays;i++) {
    if (!shared && i>1) totals=combine(totals,next);
    let effective=0,drop=0;
    for (const [n,p] of totals) {
      const damage=shared?n*i:n;
      effective+=Math.max(0,Math.min(cap,damage)-offset)*p;
      if (damage>=cap) drop+=p;
    }
    byShots.push({effective,drop});
  }
  return rays>1 ? {...byShots.at(-1),byShots} : byShots[0];
}

// Subsequent hits keep ongoing marks, active auras and the selected attack
// mode. Never replay a smite, sneak attack or another once-per-turn effect.
export function repeatDice(ctx,turn,weapon,target,plan,rolls,critical) {
  const damage={rolls:rolls.map(r=>({...r,parts:[...r.parts]}))};
  if (plan.power) damage.rolls[0].parts.push('10');
  if (!plan.range.ranged) {
    const bonus=auraAt(ctx,turn.source,'aura-of-hate');
    if (bonus) damage.rolls[0].parts.push(String(bonus));
  }
  if (!weapon.fragment) for (const _ of weaponRadiance(ctx,turn,plan))
    addDamageRoll(damage,'1d4','radiant',{magical:true});
  markedDamage(turn,target,plan,{},damage,{favoredAt:combatStamp(turn.combat,turn.scene)},ctx);
  return previewDice(ctx,damage.rolls,critical??{});
}

// Weight ordinary and critical hits separately. Planning consumes no dice.
export function damageOutlook(ctx,turn,weapon,target,plan,hp,follow=1,curve) {
  if (plan.chance==null) return;
  const config=ctx.CONFIG ?? globalThis.CONFIG;
  try {
    const {rolls,critical}=damageConfig(plan,config,ctx.game.system);
    const copy={rolls:rolls.map(r=>({...r,parts:[...r.parts]}))}, result={};
    weaponRiders(ctx,{turn,weapon,target,plan},result,copy);
    const dice=previewDice(ctx,copy.rolls,critical??{});
    const resultOdds=expectedRolls(dice,target.document.actor,hp,plan.chance,
      {critical:criticalChance(plan),curve});
    // A forecast never grants Extra Attack or spends a resource.
    if (resultOdds && follow>1 && !weapon.offhand && !weapon.hew && !weapon.haste) {
      try {
        const burst=expectedRolls(dice,target.document.actor,hp,plan.chance,
          {critical:criticalChance(plan),rays:Math.min(4,follow),
            subsequent:curve?.ongoing?laterAttack(turn,plan,target.document.actor):undefined,
            repeat:curve?.ongoing?repeatDice(ctx,turn,weapon,target,plan,rolls,critical):previewDice(ctx,rolls,critical??{}),curve});
        if (burst) resultOdds.burst={drop:burst.drop,effective:burst.effective};
      } catch { /* Keep the verified one-hit distribution for complex formulas. */ }
    }
    if (resultOdds) return {...resultOdds,notes:result.notes??[]};
  } catch { return; } // Unresolved native formula or nonstandard activity.
}

// Scores are comparative points, not probabilities. Reason strings are built
// from the same contributions used to sort the actual alternatives.
export function rateAttack({style,task,enemy,plan,outlook,route,cover,nearest,guardDistance,focusTarget}) {
  const {rank,agile}=style, distance=plan.range.distance, cost=route?.budget.cost??0;
  const factors=[], add=(name,value)=>{
    if (Math.abs(value)>=.05) factors.push({name,value});
  };
  if (rank===1) {
    add('能出手',60);
    add('接触代价',-cost*feet(route?.budget.units??'ft')*1.2);
    if (!plan.range.ranged) add('近身本能',2);
    add('距离',-distance*.1);
  } else {
    add('可攻击',25);
    add('命中把握',(plan.chance??.45)*12);
    if (rank>=3 && enemy.token.id===focusTarget) add('配合队友集火',8);
    if (outlook) {
      add('有效伤害',Math.min(45,2.5*outlook.effective));
      add('压至零血',outlook.drop*(rank>=3?24:9));
      if (rank>=4 && enemy.next) add('抢在其行动前',outlook.drop*17);
      if (rank>=4 && enemy.focus) add('干扰专注',plan.chance*12);
    }
    if (rank>=3 && plan.range.ranged) {
      add('自身掩护',Math.min(6,cover)*2);
      add('保持距离',Math.min(1,nearest/25)*(agile?12:8));
      if (nearest<=5.01) add('近身受威胁',-10);
    }
    if (rank>=5 && enemy.next) add('下位敌人',4);
    if (route) add('移动代价',-6*cost/route.budget.speed);
    if (route?.risks.length) add('借机风险',-Math.min(3,route.risks.length)*(rank>=3?22:8));
  }
  if (task==='guard') add('守点优先',18/(1+guardDistance/10));
  const score=factors.reduce((s,f)=>s+f.value,0);
  return {score,factors};
}
