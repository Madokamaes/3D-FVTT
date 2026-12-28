import { collisionTest, combatSight, obscured, opposing } from './basic-attack.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { readLoadout } from './combat-loadout.js';
import { silenced, spellRestriction, tokenResources } from './combat-resources.js';
import { measureAttackDistance } from './continuous-range.js';
import { combatRoll } from './combat-impact.js';
import { dieSize, featKey, featurePool, matchesCost, passive, levelOf, spendPool, umbralSight } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { martialFeature } from './class-martial.js';
import { parryOffer } from './class-battle-master.js';
import { blindFighting,fightingStyle } from './class-fighting-styles.js';
import { catchMissile,missileAttack } from './class-deflect-missiles.js';

const note=(row,text)=>(row.notes??=[]).push(text);
const ready=(turn,reactions)=>turn && !turn.reacted && !turn.reactionPending && reactions.available(turn) && !turn.current.defeated &&
  !incapacitated(turn.actor.statuses) && turn.actor.system.attributes.hp?.value>0;
const active=(ctx,t)=>t && !t.isPreview && t.document.parent===ctx.canvas.scene && !!t.document.actor;
const gap=(ctx,t,b)=>measureAttackDistance({actionType:'rsak'},t,b,ctx.canvas.scene);
export function sees(ctx,turn,source,range=Infinity) {
  const g=gap(ctx,turn.source,source);
  const distance=g && g.distance*feet(turn.scene.grid.units);
  if (!g || !(distance<=range+.0001) || unseen(combatSight(source.document.actor,turn.combat,
    turn.source,ctx.game,distance)) || attackCover(g,turn.scene.grid,collisionTest(ctx))===Infinity) return false;
  return blindFighting(turn.actor,distance,ctx.game) || !turn.actor.statuses.has('blinded') &&
    !obscured(turn.scene,g.origin,turn.actor.statuses) && !obscured(turn.scene,g.dest,source.document.actor.statuses) &&
    !umbralSight(ctx,source,turn.source,distance);
}

function protectionOffers(ctx,source,target,reactions) {
  const list=[];
  if (source.document.hidden || source.document.isSecret || target.document.hidden || target.document.isSecret) return list;
  for (const c of ctx.game.combat.turns) {
    const t=ctx.canvas.tokens.get(c.tokenId);
    if (!active(ctx,t) || t===target || t===source || !opposing(source,t) ||
        t.document.disposition!==target.document.disposition) continue;
    const item=fightingStyle(t.document.actor,'protection',ctx.game);
    if (!item) continue;
    const turn=tokenResources(ctx,t);
    if (!ready(turn,reactions) || !sees(ctx,turn,source)) continue;
    const g=gap(ctx,t,target),gear=readLoadout(turn.actor);
    if (!g || g.distance*feet(turn.scene.grid.units)>5.0001 || attackCover(g,turn.scene.grid,collisionTest(ctx))===Infinity ||
        gear.conflict || !gear.held.some(i=>i.type==='equipment' && i.system.type?.value==='shield')) continue;
    list.push({turn,item,kind:'protection',details:{item:item.id,origin:source.id}});
  }
  return list;
}
// Protection is chosen before any attack die exists. A fresh roll plan
// keeps the original attack snapshot intact for the GM's stale check.
export async function protectAttack(ctx,source,target,plan,reactions,guard) {
  const {conditions,roll}=plan;
  if (plan.deflected || conditions.disadvantage.length || !reactions) return plan;
  const offers=protectionOffers(ctx,source,target,reactions);
  if (!offers.length) return plan;
  const accepted=await reactions.askAll(offers);
  guard();
  const fresh=protectionOffers(ctx,source,target,reactions);
  for (const [i,o] of offers.entries()) {
    if (!accepted[i] || !fresh.some(f=>f.item===o.item && f.turn.source===o.turn.source &&
      f.turn.previous?.id===o.turn.previous?.id)) continue;
    await reactions.spend(o.turn,async check=>{guard();check();});
    guard();
    const mode=conditions.advantage.length?0:-1;
    return {...plan,protectedByShield:true,conditions:{...conditions,disadvantage:['守护'],mode},
      roll:{...roll,options:{...roll.options,advantage:false,disadvantage:mode<0}}};
  }
  return plan;
}

function defenseOffers(ctx,source,target,plan,row,damage,reactions) {
  const reaction=(item,pool)=>matchesCost(item,pool,'reaction',{game:ctx.game});
  const offers=[], total=row.attackTotal??row.attack.total, physical=damage.rolls.some(r=>
    ['slashing','piercing','bludgeoning'].includes(r.options.type));
  const turn=tokenResources(ctx,target);
  // Critical-on-hit (paralysis, Assassinate) still has to hit AC. A
  // critical d20 or a forced hit survives Shield and Cutting Words.
  const automatic=row.luckyHit || (row.natural!=null ?
    row.natural>=(plan.roll?.options?.criticalSuccess??20) : row.attack.isCritical || row.attack.d20?.total===20);
  if (ready(turn,reactions)) {
    const {actor}=turn;
    if (!automatic && total<plan.ac+5) {
      const shield=reactions.shieldOffer(target);
      if (shield) offers.push(shield);
    }
    const block=passive(actor,'deflect-attacks','deflect-missiles'), dodge=passive(actor,'uncanny-dodge');
    const parry=!plan.range.ranged && Number.isInteger(actor.system.abilities?.dex?.mod) && parryOffer(turn,ctx.game);
    if (parry) offers.push({...parry,turn,kind:'parry'});
    if (block && levelOf(actor,'monk')>=3 && reaction(block) &&
      (featKey(block)==='deflect-attacks' ?
      modernRules(ctx.game,block) && (physical || martialFeature(actor,'deflect-energy','monk',13,ctx.game,true)) :
      !modernRules(ctx.game,block) && missileAttack(plan)))
      offers.push({turn,kind:'deflect',item:block});
    if (dodge && reaction(dodge) && sees(ctx,turn,source)) offers.push({turn,kind:'dodge',item:dodge});
  }
  for (const c of ctx.game.combat.turns) {
    const t=ctx.canvas.tokens.get(c.tokenId);
    if (!active(ctx,t) || t===source || !opposing(source,t) || t.document.disposition!==target.document.disposition) continue;
    const ally=tokenResources(ctx,t);
    if (!ready(ally,reactions)) continue;
    const {actor}=ally, cutting=passive(actor,'cutting-words'), protect=t!==target && passive(actor,'interception');
    if (!automatic && cutting && levelOf(actor,'bard')>=3 && !silenced(actor) &&
      (modernRules(ctx.game,cutting) || !source.document.actor.statuses.has('deafened') &&
        !source.document.actor.system.traits?.ci?.value?.has('charmed')) &&
      total-plan.ac<dieSize(levelOf(actor,'bard')) && sees(ctx,ally,source,60)) {
      let pool;
      try {pool=featurePool(actor,['bardic-inspiration']);} catch { /* depleted or ambiguous */ }
      if (pool && reaction(cutting,pool)) offers.push({turn:ally,kind:'cutting',item:cutting,pool,margin:total-plan.ac});
    }
    if (!protect || !reaction(protect) || !sees(ctx,ally,source)) continue;
    const g=gap(ctx,t,target);
    if (!g || g.distance*feet(ally.scene.grid.units)>5.0001 ||
      attackCover(g,ally.scene.grid,collisionTest(ctx))===Infinity) continue;
    const gear=readLoadout(actor);
    if (!gear.conflict && gear.held.some(i=>['shield','simpleM','simpleR','martialM','martialR'].includes(i.system.type?.value)))
      offers.push({turn:ally,kind:'intercept',item:protect});
  }
  for (const o of offers) o.details??={item:o.item.id};
  return offers;
}

// The hit opens a single decision window, even if several allies can help
// or a multiclass defender has alternatives. AC and attack changes resolve
// first. Reduction is paid only after actual damage is available.
export async function defendHit(ctx,source,target,plan,row,damage,reactions,check) {
  const offers=defenseOffers(ctx,source,target,plan,row,damage,reactions);
  if (!offers.length) return false;
  const votes=await reactions.askAll(offers);
  check();
  const fresh=defenseOffers(ctx,source,target,plan,row,damage,reactions);
  for (const [i,o] of offers.entries()) {
    if (!votes[i]) continue;
    const valid=fresh.find(f=>f.turn.source===o.turn.source && f.kind===o.kind && f.item===o.item &&
      f.turn.previous?.id===o.turn.previous?.id && f.spell?.activity===o.spell?.activity);
    if (!valid) continue;
    if (o.kind==='shield') {
      await reactions.applyShield(o,check);
      row.shield=true;row.hit=false;row.critical=false;return true;
    }
    if (o.kind==='cutting') {
      if (row.notes?.some(n=>n.startsWith('语出惊人'))) continue;
      await reactions.spend(o.turn,async guard=>{
        check();await spendPool(o.turn.actor,o.pool,guard);
        const roll=await combatRoll(ctx,'1d'+dieSize(levelOf(o.turn.actor,'bard')));
        guard();row.rolls.push(roll);
        row.attackTotal=(row.attackTotal??row.attack.total)-roll.total;
        note(row,'语出惊人 −'+roll.total);
      });
      if (row.attackTotal<plan.ac) {row.hit=false;row.critical=false;return true;}
    } else (row.defenses??=[]).push(o);
  }
  return false;
}

export async function mitigate(ctx,source,target,plan,row,reactions,guard) {
  if (!row.hit || !row.total) return 1;
  const weak=plan.activity?.ability==='str' && ['mwak','rwak'].includes(plan.activity.actionType) &&
    spellRestriction(source.document.actor,ctx.game.combat,'enfeebled');
  if (weak) note(row,'衰弱射线');
  let multiplier=weak ? .5 : 1, remaining=row.total, intercepted=false;
  if (!row.defenses?.length) return multiplier;
  // Flat prevention can entirely absorb the hit. Only then is there an
  // amount to halve, so leave a redundant Uncanny Dodge unspent.
  const ordered=row.defenses.sort((a,b)=>Number(a.kind==='dodge')-Number(b.kind==='dodge'));
  for (const o of ordered) {
    const {kind,item,turn}=o, {actor}=turn;
    const live=tokenResources(ctx,turn.source);
    if (!ready(live,reactions) || live.previous?.id!==turn.previous?.id || live.actor!==actor || actor.items.get(item.id)!==item ||
      remaining<=0 || kind==='intercept' && intercepted) continue;
    guard();
    await reactions.spend(turn,async check=>{
      guard();check();
      if (kind==='dodge') {multiplier*=.5;note(row,'直觉闪避');return;}
      const parry=kind==='parry';
      if (parry) {
        const fresh=parryOffer(live,ctx.game);
        if (fresh?.item!==item || fresh.pool.item!==o.pool.item || fresh.sides!==o.sides)
          throw Error('格挡资源已经变化');
        await spendPool(actor,o.pool,check);
      }
      const roll=await combatRoll(ctx,parry?'1d'+o.sides:'1d10');
      check();guard();
      const intercept=kind==='intercept';
      if (intercept) intercepted=true;
      let reduction=Math.max(0,roll.total+(intercept?actor.system.attributes.prof:
        (parry?0:levelOf(actor,'monk'))+(actor.system.abilities?.dex?.mod ?? 0)));
      note(row,(intercept?'拦截':parry?'格挡':'拨挡')+' −'+Math.min(remaining,reduction));
      row.rolls.push(roll);
      for (const d of row.damage) {
        const n=Math.min(d.value,reduction);
        d.value-=n;reduction-=n;remaining-=n;
      }
      if (kind==='deflect' && remaining===0) catchMissile(ctx,o,plan,row);
    });
  }
  delete row.defenses;
  return multiplier;
}
