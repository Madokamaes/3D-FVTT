import { fightingStyle,heldBlade } from './class-fighting-styles.js';
import { combatRoll } from './combat-impact.js';

const applied=(actor,item)=>[...actor.appliedEffects??[]].some(e=>e===item.effects.values().next().value);
const zero=value=>!value || /^[+\s-]*0$/.test(String(value).trim());

// dnd5e 5.2 prepares both transfer effects. Correct the unconditional
// armor bonus only with proof of attribution. Flat AC ignores every bonus.
export function defenseStyle(game,actor) {
  const ac=actor?.system?.attributes?.ac;
  if (!ac || ac.calc==='flat') return 0;
  const style=fightingStyle(actor,'defense',game);
  if (!style) return 0;
  const worn=[...actor.items.values()].some(i=>i.type==='equipment' && i.system.equipped &&
    ['light','medium','heavy'].includes(i.system.type?.value));
  const override=actor.overrides?.system?.attributes?.ac?.bonus;
  if (applied(actor,style) && override!=null && Number.isFinite(ac.bonus)) return worn?0:-1;
  return worn && zero(ac.bonus) && override==null && !applied(actor,style)?1:0;
}

// Weapon projections intentionally bypass the inventory. A thrown
// Psychic Blade / Shadow Blade is a melee weapon used at range. Flame
// Blade and Magic Stone keep their spell attack and damage formulas.
export function styleAttack(ctx,actor,w,range,roll) {
  const {item,activity,attackMode}=w, {game}=ctx;
  if (w.spellRange || w.conjured || w.fragment) return;
  if (w.innate && fightingStyle(actor,'unarmed',game)===item) {
    const mod=actor.system.abilities.str?.mod,offset=mod-actor.system.abilities[activity.ability]?.mod;
    if (!Number.isInteger(offset)) throw Error('未确认徒手战斗的力量调整值');
    if (offset) roll.parts.push(String(offset));
    return {unarmed:mod};
  }
  const s=item.system;
  if (w.natural || item.type!=='weapon' || activity.attack?.type?.classification!=='weapon' ||
      !['simpleM','simpleR','martialM','martialR'].includes(s.type?.value)) return;
  const ranged=s.type.value.endsWith('R'), melee=!ranged;
  if (ranged && range.ranged && !activity.attack.flat) {
    const archery=fightingStyle(actor,'archery',game);
    if (archery && !applied(actor,archery) && zero(actor.system.bonuses?.rwak?.attack) &&
        actor.overrides?.system?.bonuses?.rwak?.attack==null) roll.parts.push('2');
  }
  let bonus=0;
  const thrown=range.ranged && s.properties?.has('thr') && (attackMode==='thrown' || ranged && !s.properties.has('amm'));
  if (thrown && fightingStyle(actor,'thrown',game)) bonus+=2;
  if (melee && !w.two && !w.offhand && (attackMode==='oneHanded' || thrown) && !s.properties.has('two') &&
      fightingStyle(actor,'dueling',game) && ![...actor.items.values()].some(i=>i!==item && i.type==='weapon' &&
        i.system.equipped && i.system.type?.value!=='natural') &&
      (s.identifier==='shadow-blade' || !heldBlade(actor,'shadow-blade'))) bonus+=2;
  const offhand=w.offhand && !!fightingStyle(actor,'two-weapon-fighting',game);
  const great=melee && !range.ranged && attackMode==='twoHanded' && (s.properties.has('two') || s.properties.has('ver') ||
    s.isVersatile) && !!fightingStyle(actor,'great-weapon-fighting',game);
  if (bonus || offhand || great) return {bonus,offhand,great,offline:ctx.offlineCombat};
}

export function styleDamage(plan,base,build) {
  const style=plan.style;
  if (!style || !base || plan.arm?.lightning) return;
  if (style.unarmed!=null) {
    base.data={...base.data,mod:style.unarmed};
    return;
  }
  if (style.offhand) {
    // The native offhand roll keeps negative modifiers and explicit @mod
    // formulas. Restore only a single positive term omitted from that roll.
    const main=build.call(plan.activity,{attackMode:'oneHanded'}).rolls?.[0];
    const mod=main?.data?.mod,term=style.offline?String(mod):'@mod';
    if (Number.isInteger(mod) && mod>0 && base.data?.mod===mod && main.parts.length===base.parts.length+1 &&
        main.parts.some((p,i)=>p===term && main.parts.filter((_,j)=>j!==i).every((q,j)=>q===base.parts[j])))
      base.parts.push(term);
  }
  if (style.bonus) base.parts.push(String(style.bonus));
}

// Re-roll each low weapon die once, keeping even a lower replacement.
// Never inspect a rider die or re-roll a die with native modifiers.
export async function greatWeapon(plan,result,damage,roll,config,check) {
  if (!plan.style?.great || plan.arm?.lightning) return 0;
  const base=damage.rolls[0],match=/^([1-9]?)d(4|6|8|10|12)$/i.exec(base.parts[0]);
  if (!match) return 0;
  const sides=Number(match[2]),critical={...damage.critical,...base.options.critical};
  const n=Number(match[1]||1)*(result.critical && !critical.powerfulCritical?critical.multiplier??2:1);
  let faces;
  if (plan.style.offline) faces=roll.faces?.slice(0,n);
  else {
    const die=roll.dice?.[0];
    if (die?.faces!==sides || die.modifiers?.length || die.results?.some(r=>r.rerolled || r.discarded)) return 0;
    faces=die.results?.filter(r=>r.active!==false).slice(0,n).map(r=>r.result);
  }
  if (!faces || faces.length!==n || faces.some(v=>!Number.isInteger(v) || v<1 || v>sides)) return 0;
  const low=faces.filter(v=>v<=2);
  if (!low.length) return 0;
  check();
  const replacement=await combatRoll({CONFIG:config},low.length+'d'+sides,base.options.type);
  check();
  result.rolls.push(replacement);
  (result.notes??=[]).push('巨武器战斗 · '+low.join(' + ')+' → '+replacement.total);
  return replacement.total-low.reduce((a,b)=>a+b,0);
}
