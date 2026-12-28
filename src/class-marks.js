import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feet } from './basic-attack-rules.js';
import { dropTrait, grantTrait, trait, traitsOf, levelOf, passive, matchesCost } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { marks } from './class-magic.js';

// The focus records the public spell parameters only. The GM retains the
// actual recipient and the moment they fell locally, never in a player request.
const active=new WeakMap();
const names={'hunters-mark':'猎人印记',hex:'脆弱诅咒'};
const infoOf=focus=>focus.flags?.[ID]?.concentration;
export function hexSource(ctx,actor,effect) {
  const m=trait(effect);
  if (m?.key!=='hex' || m.combat!==ctx.game.combat?.id || effect.disabled || effect.isSuppressed ||
      effect.transfer || actor.effects.get(effect.id)!==effect) return;
  const caster=ctx.canvas.tokens.get(m.source)?.document.actor, focus=caster?.effects.get(m.focus);
  const state=active.get(focus);
  if (state?.effect!==effect || state.actor!==actor || state.key!=='hex' || !focus || focus.disabled ||
    focus.isSuppressed || focus.uuid!==effect.origin || state.item!==caster.items.get(infoOf(focus)?.mark?.item)) return;
  return focus;
}
// Recompute high-level benefits against the original GM cast and the
// current recipient. A transfer invalidates the old mark immediately.
export function hunterBenefit(ctx,actor,key,focus,recipient) {
  const level={'relentless-hunter':13,'precise-hunter':17,'foe-slayer':20}[key];
  if (!actor || !level || levelOf(actor,'ranger')<level) return false;
  const item=passive(actor,key), c=ctx.game.combat;
  if (!item || !modernRules(ctx.game,item) || !matchesCost(item,null,'free') || !c?.started) return false;
  return [...actor.concentration?.effects??[]].some(f=>{
    const info=infoOf(f), state=active.get(f);
    if (focus && focus!==f || f.disabled || f.isSuppressed || info?.mark?.key!=='hunters-mark' ||
        info.combat!==c.id || c.round>=info.round+info.rounds ||
        ctx.canvas.tokens.get(info.source)?.document.actor!==actor ||
        !state || state.key!=='hunters-mark' || actor.items.get(info.mark.item)!==state.item) return false;
    if (!recipient) return key==='relentless-hunter';
    return recipient===state.actor && recipient.effects.get(state.effect?.id)===state.effect &&
      !!state.effect && !state.effect.disabled && !state.effect.isSuppressed;
  });
}
export function markFocus(turn,spell) {
  if (!spell.enhance || !marks.has(spell.id)) return {};
  return {mark:{key:spell.id,item:spell.item.id,range:spell.shape.range*feet(turn.scene.grid.units),
    modern:spell.modern,...(spell.hex?{ability:spell.hex}:{})}};
}

export async function applyMark(turn,focus,actor,item,check) {
  const info=infoOf(focus), {key,ability,modern}=info.mark;
  // ADD contributes one source. DOWNGRADE would suppress even an opposing
  // advantage (e.g. Rage) in dnd5e's AdvantageModeField.
  const changes=key==='hex'?[{key:'system.abilities.'+ability+'.check.roll.mode',mode:2,value:'-1',priority:20}]:[];
  const effect=await grantTrait(turn,actor,key,names[key],{item,focus,rounds:info.rounds,changes,
    data:{start:info.round,modern,...(ability?{ability}:{})}},check);
  active.set(focus,{effect,item,actor,key});
  return names[key];
}

export function noteMarkDrop(ctx,actor) {
  const c=ctx.game.combat;
  if (!c?.started || !c.combatant || !ctx.canvas?.ready || ctx.game.users.activeGM!==ctx.game.user ||
    actor.system.attributes?.hp?.value!==0) return;
  for (const effect of traitsOf(actor)) {
    const m=trait(effect);
    if (!marks.has(m.key) || m.combat!==c.id) continue;
    const focus=ctx.canvas.tokens.get(m.source)?.document.actor?.effects?.get(m.focus);
    const state=active.get(focus);
    if (state?.effect===effect && !state.drop) state.drop={round:c.round,turn:c.combatant.id};
  }
}

export function markChoices(ctx,turn) {
  const list=[];
  if (ctx.game.settings.get(ID,'spatialSpells')==='off') return list;
  for (const focus of turn.actor.concentration?.effects ?? []) {
    const info=infoOf(focus), mark=info?.mark;
    if (!marks.has(mark?.key) || !(mark.range>0) || !Number.isFinite(mark.range) || focus.disabled || focus.isSuppressed ||
      info.source!==turn.source.id || info.combat!==turn.combat.id || turn.combat.round>=info.round+info.rounds) continue;
    const item=turn.actor.items.get(mark.item);
    if (!item) continue;
    const later=mark.key==='hex' || !mark.modern;
    list.push({key:'move-'+mark.key,title:'转移'+names[mark.key],target:'enemy',price:'bonus',range:mark.range,
      item,focus,later,detail:'原目标生命降至 0 后'+(later?'的后续回合':'')+'可用，沿用原专注',
      disabled:turn.bonus?'附赠动作已用':''});
  }
  return list;
}

export function planTransfer(ctx,turn,action,recipient) {
  if (!(recipient.system.attributes.hp?.value>0)) throw Error('请选择存活的新目标');
  if (ctx.game.user!==ctx.game.users.activeGM) return;
  const {focus,item,later}=action, state=active.get(focus);
  const {drop,actor,effect}=state ?? {};
  if (!drop || actor===recipient || state.item!==item || action.key!=='move-'+state.key ||
    actor.effects.get(effect.id)!==effect || effect.disabled || effect.isSuppressed ||
    drop.round>turn.combat.round || later && drop.round===turn.combat.round && drop.turn===turn.current.id)
    throw Error('原目标尚未倒下、时机未到或印记已改变');
  return async check=>{
    await dropTrait(effect,check);
    if (turn.actor.effects.get(focus.id)!==focus || focus.disabled) throw Error('印记专注已结束');
    await applyMark(turn,focus,recipient,item,check);
  };
}
