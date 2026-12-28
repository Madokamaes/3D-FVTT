import { weaveWard } from './class-abjuration.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { collisionTest, obscured, opposing } from './basic-attack.js';
import { silenced, spellLimit, tokenResources } from './combat-resources.js';
import { measureAttackDistance } from './continuous-range.js';
import { abilities, consumeSpell, reactionCost, reactionPayment } from './spell-activity.js';
import { reactionShape } from './spell-reaction-shape.js';
import { rollSave, savePlan } from './spell-saves.js';
import { rollCheck, testLabel } from './combat-tests.js';
import { hiddenToken } from './spell-targets.js';
import { isScripted, keyOf } from './class-features.js';
import { inspire } from './class-inspiration.js';

function counterFor(ctx, source, token, incoming, reactions) {
  if (!token || token.isPreview || !opposing(source,token) || hiddenToken(token) || hiddenToken(source)) return;
  const turn = tokenResources(ctx,token);
  if (!turn || turn.current.hidden || turn.current.defeated || turn.reacted || turn.reactionBlocked || turn.reactionPending
    || turn.record?.pending && !reactions?.nestedCounter?.(turn)
    || !(turn.actor.system.attributes.hp?.value > 0) || incapacitated(turn.actor.statuses)
    || turn.actor.statuses?.has('blinded') || unseen(source.document.actor.statuses)) return;
  const {actor,scene} = turn;
  const range = measureAttackDistance({actionType:'rsak'},token,source,scene);
  if (!range || !(range.distance * feet(scene.grid.units) <= 60 + 1e-6)
    || obscured(scene,range.origin,actor.statuses) || obscured(scene,range.dest,source.document.actor.statuses)) return;
  for (const item of actor.items.values()) {
    if (item.type !== 'spell' || keyOf(item) !== 'counterspell' || item.system.level !== 3
      || isScripted(item) || item.system.properties?.has('vocal') && silenced(actor)) continue;
    for (const activity of item.system.activities.values()) {
      const shape=reactionShape(ctx.game,activity,'counterspell');
      if (!shape) continue;
      const {modern}=shape;
      if (modern && !['vocal','somatic','material'].some(key => (incoming.scaled?.item??incoming.item).system.properties?.has(key))) continue;
      let cost;
      try { cost = reactionCost(activity,ctx.game); } catch { continue; }
      if (turn.record?.pending && !cost.slot && !cost.selection) continue;
      if (!cost.slot && !cost.selection && !cost.resource && !['atwill','innate'].includes(item.system.method) ||
        spellLimit(ctx.game,turn,activity,!!cost.slot)) continue;
      const ability = activity.spellcastingAbility || item.system.ability || actor.system.attributes.spellcasting;
      const dc = activity.save?.dc?.value ?? actor.system.abilities?.[ability]?.dc;
      if (modern ? !Number.isInteger(dc) || dc < 1 || typeof source.document.actor.rollSavingThrow!=='function'
        : cost.level<incoming.cost.level && (!Object.hasOwn(abilities,ability) || typeof actor.rollAbilityCheck!=='function')) continue;
      if (attackCover(range,scene.grid,collisionTest(ctx)) === Infinity) return;
      return {turn,item,activity,modern,cost,ability,dc};
    }
  }
}

// Collect decisions together. Resolve only still-legal attempts in initiative
// order; a success cancels all later offers without spending their resources.
export async function counterSpell(ctx, turn, spell, reactions, check) {
  const attempts = [];
  if (spell.item.type !== 'spell' || spell.subtle && ((spell.subtleModern??spell.modern) ||
    !(spell.scaled?.item??spell.item).system.properties?.has('material'))) return {attempts};
  const options=[];
  for (const c of turn.combat.turns ?? []) {
    const token = ctx.canvas.tokens.get(c.tokenId);
    const option = counterFor(ctx,turn.source,token,spell,reactions);
    if (option) options.push({...option,token,kind:'counterspell',details:{item:option.item.id,level:option.cost.level,
      pact:option.cost.slot==='pact',modern:option.modern,waiver:option.cost.selection}});
  }
  if (!options.length) return {attempts};
  const accepted = await reactions.askAll(options);
  for (const [i,option] of options.entries()) {
    check();
    if (!accepted[i]) continue;
    const {token,item,activity,modern,cost,ability,dc} = option;
    const live = counterFor(ctx,turn.source,token,spell,reactions);
    if (!live || live.turn.previous?.id!==option.turn.previous?.id || live.item !== item || live.activity !== activity || live.cost.slot !== cost.slot
      || live.cost.value !== cost.value || live.cost.uses!==cost.uses || live.cost.units!==cost.units ||
      live.cost.level!==cost.level || live.cost.resource!==cost.resource ||
      live.cost.selection!==cost.selection || live.cost.version!==cost.version || live.cost.feature!==cost.feature ||
      live.ability !== ability || live.dc !== dc || live.modern !== modern)
      continue;
    const result = {token,level:cost.level,modern};
    await reactions.spend(live.turn,async guard => {
      check(); guard();
      await consumeSpell(live,{game:ctx.game,check:()=>{check();guard();}});
      check(); guard();
      if (modern) {
        const plan = savePlan(turn.actor,{save:{ability:'con',dc,onSave:'none'},item},0,ctx.CONFIG ?? globalThis.CONFIG,0,ctx.game);
        const saved = await rollSave(turn.actor,plan,ctx,()=>{check();guard();});
        Object.assign(result,{roll:saved.roll,bonus:saved.bonus,original:saved.original,label:saved.label,stopped:!saved.success});
      } else if (cost.level >= spell.cost.level) {
        Object.assign(result,{label:'环级足够',stopped:true});
      } else {
        const target = 10 + spell.cost.level;
        const roll=await rollCheck(ctx,live.turn.actor,{ability,target,abjuration:item,source:token,check:()=>{check();guard();}});
        check();guard();
        const bonus=await inspire(ctx,live.turn.actor,roll.total,target,()=>{check();guard();});
        const total=roll.total+(bonus?.total??0);
        Object.assign(result,{roll,bonus,label:abilities[ability]+'检定'+testLabel(roll)+' '+total+' / DC '+target,stopped:total >= target});
      }
      await weaveWard(ctx,live.turn.actor,live,()=>{check();guard();});
    },cost.slot || cost.selection?reactionPayment(activity,cost):null);
    attempts.push(result);
    if (result.stopped) return {attempts,stopped:true,preserveSlot:modern};
  }
  return {attempts};
}
