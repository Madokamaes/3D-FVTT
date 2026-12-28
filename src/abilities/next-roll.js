import { conditionOf, conditionSource, effectsOf, removeConditions } from '../spell-effects.js';
import { dropTrait, trait, traitsOf } from '../class-features.js';

// Keep the exact documents from planning this roll. A second application
// during the roll must survive. Overlapping copies affect the same roll once.
function pending(actor,combat,keys) {
  if (!combat?.started || !actor?.effects?.size) return [];
  return effectsOf(actor).filter(e=>{
    const info=conditionOf(e);
    return info?.combat===combat.id && info.cast && !e.disabled && !e.isSuppressed &&
      keys.some(k=>info[k]===true);
  });
}

export function attackPenalties(actor,combat,actionType,conditions) {
  const keys=['nextAttackDisadvantage'];
  if (['mwak','rwak'].includes(actionType)) keys.push('nextWeaponDisadvantage');
  const effects=pending(actor,combat,keys);
  if (!effects.length) return;
  for (const key of keys) if (effects.some(e=>conditionOf(e)[key]))
    conditions.disadvantage.push(key==='nextWeaponDisadvantage'?'霜噬':
      effects.some(e=>conditionSource(e)?.spell==='antagonize')?'敌意术':'恶言相加');
  return check=>removeConditions(actor,effects,check);
}

export const savePenalties=(actor,combat)=>pending(actor,combat,['nextSavePenalty']);

// Both a regular save and a concentration save go through native d20
// configuration. Never use an always-on Actor modifier for a one-shot die.
export function withSavePenalty(actor,ctx,check) {
  let effects=savePenalties(actor,ctx.game.combat);
  const staggered=traitsOf(actor).filter(e=>trait(e).key==='stagger-save' && trait(e).combat===ctx.game.combat?.id);
  return {
    label:effects.length?'心灵之楔 −1d4':'',
    config(options) {
      if (effects.length) options.rolls[0].parts.push('-1d4');
      return options;
    },
    async consume() {
      for (const e of staggered) await dropTrait(e,check);
      if (!effects.length) return;
      await removeConditions(actor,effects,check);
      effects=[];
    }
  };
}

export function curseOn(actor,combat,kind,source) {
  return combat?.started && effectsOf(actor).some(e=>{
    const m=conditionOf(e);
    return m?.curse && m.combat===combat.id && m.curseMode===kind && (!source || source===m.source) &&
      !e.disabled && !e.isSuppressed;
  });
}
