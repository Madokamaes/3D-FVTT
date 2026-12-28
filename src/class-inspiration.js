import { combatRoll, healActor } from './combat-impact.js';
import { flashBonus } from './class-artifice.js';
import { martialPreparation, monkReroll, savePool } from './class-martial.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { ongoing, trait, dropTrait, feat, featurePool, levelOf, matchesCost, spendPool } from './class-features.js';

// An existing pool of temporary HP can carry other benefits. Even when the
// new number is higher, the recipient may prefer to keep the old source.
const playerChoice=actor=>actor.type==='character' || actor.hasPlayerOwner;
export async function classTempHP(actor,value,hooks,guard) {
  guard();
  if (playerChoice(actor) && actor.system.attributes.hp.temp>0 && value>0)
    return {effects:['保留原临时生命，由玩家决定是否改取 '+value+' 点']};
  return healActor(actor,value,'temphp',hooks,guard);
}

// Accepting a Bardic Inspiration die does not consent to spending it.
// Use the recipient's own, authenticated turn action to arm this exact die.
export function inspirationChoice(turn) {
  const {actor}=turn, die=ongoing(actor,'bardic-inspiration'), info=trait(die);
  if (!playerChoice(actor) || !die || info.armedMagic || info.combat!==turn.combat.id || ![6,8,10,12].includes(info.die) ||
    typeof die.update!=='function') return;
  const armed=info.armed===true;
  return {key:armed?'keep-inspiration':'arm-inspiration',title:armed?'保留诗人激励':'预备诗人激励',
    price:'free',target:'self',range:0,receipt:die.id,
    detail:armed?'取消自动使用，不消耗激励骰':'下次攻击或豁免失败且可能挽回时，自动使用 1d'+info.die,
    async apply(guard) {
      guard();
      if (ongoing(actor,'bardic-inspiration')!==die || (trait(die).armed===true)!==armed)
        throw Error('激励骰已变化');
      await die.update({['flags.'+ID+'.technique.armed']:!armed});
      guard();
      if (ongoing(actor,'bardic-inspiration')!==die || trait(die).armed!==!armed)
        throw Error('未确认激励骰选择');
    }};
}

// Pre-armed saves are not reactions. They work on other turns, keep their
// charge on success, and cannot introduce another blocking decision window.
export async function rescueSave(ctx,actor,roll,dc,guard,reroll) {
  if (!ctx || !guard || !(roll.total<dc)) return {roll};
  const flash=await flashBonus(ctx,actor,roll,dc,guard);
  if (flash) return {roll,bonus:await combatRoll(ctx,String(flash)),kind:'灵光一闪'};
  const inspiration=await inspire(ctx,actor,roll.total,dc,guard);
  if (inspiration) return {roll,bonus:inspiration,kind:'激励'};
  const e=ongoing(actor,'indomitable') ?? ongoing(actor,'dark-ones-own-luck') ?? ongoing(actor,'disciplined-survivor') ??
    ongoing(actor,'diamond-soul') ?? ongoing(actor,'stroke-of-luck'), info=trait(e);
  if (!e || rolling.has(e) || info.combat!==ctx.game.combat?.id) return {roll};
  if (info.key==='stroke-of-luck') {
    const change=await stroke(ctx,actor,roll,dc,guard,false);
    return change?{roll,bonus:await combatRoll(ctx,String(change.bonus)),kind:'好运 · 骰面改为 20'}:{roll};
  }
  const item=feat(actor,info.key), luck=info.key==='dark-ones-own-luck';
  const monk=monkReroll(info.key);
  if (monk && (!martialPreparation(ctx,actor,info.key) || levelOf(actor,'monk')<14)) return {roll};
  if (!item || e.origin!==item.uuid || luck && roll.total+10<dc) return {roll};
  let pool;
  try {pool=savePool(actor,info.key,item);} catch {return {roll};}
  if (!matchesCost(item,pool,'free') || !monk && !luck && levelOf(actor,'fighter')<9 || luck && levelOf(actor,'warlock')<6)
    return {roll};
  rolling.add(e);
  try {
    guard();
    if (ongoing(actor,info.key)!==e) throw Error('豁免预备状态已变化');
    await spendPool(actor,pool,guard);
    await dropTrait(e,guard);
    if (luck) return {roll,bonus:await combatRoll(ctx,'1d10'),kind:'黑暗强运'};
    const n=!monk && info.modern?levelOf(actor,'fighter'):0;
    const replacement=await reroll(n);
    guard();
    return {roll:replacement,original:roll,kind:monk?(info.modern?'严苛修行':'金刚魂')+'重掷':'不屈重掷'+(n?'（含战士 +'+n+'）':'')};
  } finally {rolling.delete(e);}
}
export const saveRolls=result=>[result?.original,result?.roll,result?.bonus].filter(Boolean);

// A single granted die belongs to the recipient. A second ray or concurrent
// save cannot reuse it. Do not roll when even its best face cannot help.
const rolling=new WeakSet();
export async function inspire(ctx,actor,total,dc,guard) {
  if (!ctx || !guard || !(total<dc)) return;
  const effect=ongoing(actor,'bardic-inspiration'), meta=trait(effect);
  if (!meta || meta.armedMagic || playerChoice(actor) && meta.armed!==true || meta.combat!==ctx.game.combat?.id || ![6,8,10,12].includes(meta.die)
    || total+meta.die<dc || rolling.has(effect)) return;
  rolling.add(effect);
  try {
    guard();
    const roll=await combatRoll(ctx,'1d'+meta.die);
    guard();
    if (ongoing(actor,'bardic-inspiration')!==effect) throw Error('激励骰已变化');
    await dropTrait(effect,guard);
    return roll;
  } finally {rolling.delete(effect);}
}
export async function stroke(ctx,actor,roll,dc,guard,attack,ability=false) {
  const ready=martialPreparation(ctx,actor,'stroke-of-luck'), face=roll.d20?.total;
  if (!ready || rolling.has(ready.e) || levelOf(actor,'rogue')!==20 || !Number.isSafeInteger(face) ||
    face<1 || face>20 || !attack && (!ability && !ready.modern || roll.total+20-face<dc)) return;
  let pool;
  try {pool=featurePool(actor,[],1,ready.item);} catch {return;}
  if (!matchesCost(ready.item,pool,'free')) return;
  rolling.add(ready.e);
  try {
    await spendPool(actor,pool,guard);
    await dropTrait(ready.e,guard);
    return {modern:ready.modern,bonus:ready.modern?20-face:0};
  } finally {rolling.delete(ready.e);}
}
export async function inspireAttack(ctx,turn,result,ac,guard) {
  const {attack}=result;
  const bonus=!attack.isFumble && attack.d20?.total!==1 && await inspire(ctx,turn.actor,attack.total,ac,guard);
  if (bonus) {
    result.rolls.push(bonus);
    result.attackTotal=attack.total+bonus.total;
    result.hit=result.attackTotal>=ac;
    (result.notes??=[]).push('诗人激励 +'+bonus.total);
  }
  if (result.hit) return;
  const change=await stroke(ctx,turn.actor,attack,ac,guard,true);
  if (!change) return;
  result.hit=true;
  result.critical=change.modern;
  result.luckyHit=true;
  result.attackTotal=(result.attackTotal??attack.total)+change.bonus;
  (result.notes??=[]).push(change.modern?'好运 · 骰面改为 20':'好运 · 改为命中');
}
