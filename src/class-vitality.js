import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { levelOf, ongoing, passive, trait } from './class-features.js';
import { teamEnded, teamProof } from './class-heroism.js';
import { combatRoll } from './combat-impact.js';
import { beaconHeal } from './class-beacon.js';
import { poseStamp } from './basic-attack.js';

const key='aura-of-vitality';
// The receipt identifies this casting. A second focus on the same card
// must never accept an old confirmation from the first casting.
export function vitalityChoice(ctx,turn) {
  const e=ongoing(turn.actor,key), m=trait(e);
  if (!e || m.source!==turn.source.id || m.target!==turn.source.id || m.combat!==turn.combat.id ||
    teamEnded(e,turn.combat) || ctx.game.settings.get(ID,'spatialSpells')==='off' ||
    activeGM(ctx.game) && !teamProof(ctx,e)) return;
  return {key,title:'活力灵光 · 治疗',price:'bonus',target:'creature',range:30,receipt:e.id,
    detail:'治疗自己或一名生物 2d6，沿用当前专注，无需再消耗环位',disabled:turn.bonus?'附赠动作已用':''};
}

// This is an option granted by the ongoing spell. No second spell use,
// counterspell window, concentration replacement or bonus-spell limit.
export function vitalityPlan(ctx,turn,action,target,validate) {
  const actor=target.document.actor, {combat,source}=turn;
  const e=turn.actor.effects.get(action.receipt), from=poseStamp(source), to=poseStamp(target);
  const ready=()=>{
    validate();
    if (ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==actor ||
      poseStamp(target)!==to || poseStamp(source)!==from || actor.statuses?.has('coverTotal') && target!==source ||
      vitalityChoice(ctx,turn)?.receipt!==action.receipt) throw Error('活力灵光、目标或距离已变化');
  };
  const eligible=()=>{
    const hp=actor.system.attributes?.hp;
    if (!(hp?.value>=0 && hp.value<(hp.effectiveMax??hp.max)) || typeof actor.applyDamage!=='function' ||
      actor.system.attributes.death?.failure>=3 || spellRestriction(actor,combat,'noHealing') ||
      actor.system.traits?.di?.value?.has('healing') || [...actor.effects.values()].some(e=>!e.disabled &&
        !e.isSuppressed && e.flags?.[ID]?.monsterCurse==='mummy-rot')) throw Error('生命已满、无法恢复或治疗对象无效');
  };
  ready();
  if (!activeGM(ctx.game)) return;
  eligible();
  const proof=teamProof(ctx,e);
  if (!proof || proof.key!==key || proof.item!==turn.actor.items.get(proof.item.id) ||
    proof.focus.parent!==turn.actor || !Number.isInteger(proof.level) || proof.level<3 || proof.level>9)
    throw Error('未确认活力灵光的施法来源');
  const disciple=passive(turn.actor,'disciple-of-life');
  const legacy=disciple && (disciple.system.source?.rules==='2014' ||
    !disciple.system.source?.rules && ctx.game.settings.get('dnd5e','rulesVersion')==='legacy');
  const bonus=legacy && levelOf(turn.actor,'cleric')>=1 ? 2+proof.level : 0;
  return async (hooks,guard,rolls,hits)=>{
    const check=()=>{guard();ready();};
    check();
    const roll=await combatRoll(ctx,'2d6'+(bonus?'+'+bonus:''),'healing');
    check();
    eligible();
    if (!Number.isSafeInteger(roll.total) || roll.total<2+bonus || roll.total>12+bonus)
      throw Error('未确认活力灵光的治疗骰');
    const row=await beaconHeal(ctx,actor,[roll],roll.total,hooks,check);
    if (bonus) (row.effects??=[]).push('生命门徒 +'+bonus);
    rolls.push(roll);
    hits.push({token:target,row});
  };
}
