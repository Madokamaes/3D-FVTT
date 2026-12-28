import { opposing, collisionTest } from './basic-attack.js';
import { attackCover, feet } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { passive, levelOf } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { tokenResources } from './combat-resources.js';
import { classTempHP } from './class-inspiration.js';
import { recordAction } from './combat-action-runtime.js';
import { isDead } from './combat-death.js';

// Invoke only on a confirmed transition from positive HP to zero. Do not
// infer kills from damage totals, animation messages or a GM editing HP.
export async function rewardDefeat(ctx,env,attacker,victim,request,guard) {
  const {scene}=ctx.canvas, seen=new Set();
  for (const c of ctx.game.combat.turns) {
    const token=ctx.canvas.tokens.get(c.tokenId);
    if (!token || c.defeated || token.isPreview || !opposing(token,victim) || token.document.parent!==scene) continue;
    const turn=tokenResources(ctx,token), actor=turn?.actor;
    // Instant death can leave positive HP. Such a combatant cannot
    // receive a ward when another creature falls during a legendary action.
    if (!actor || seen.has(actor) || !(actor.system.attributes.hp.value>0) || isDead(ctx,actor)) continue;
    const item=passive(actor,'dark-ones-blessing');
    if (!item || levelOf(actor,'warlock')<(modernRules(ctx.game,item)?3:1)) continue;
    if (token!==attacker) {
      if (!modernRules(ctx.game,item)) continue;
      const g=measureAttackDistance({actionType:'rsak'},token,victim,scene);
      if (!g || !(g.distance*feet(scene.grid.units)<=10.0001) ||
        attackCover(g,scene.grid,collisionTest(ctx))===Infinity) continue;
    }
    const level=levelOf(actor,'warlock'), value=Math.max(1,level+actor.system.abilities.cha?.mod);
    if (!level || !Number.isSafeInteger(value) || !(value>actor.system.attributes.hp.temp)) continue;
    seen.add(actor);
    guard();
    const row=await classTempHP(actor,value,env.hooks,guard);
    row.effects=['黑暗赐福',...row.effects??[]];
    const publicRoll=request?.rollMode==='publicroll' && !victim.document.hidden && !victim.document.isSecret;
    await recordAction(ctx,env,turn,{rollMode:publicRoll?'publicroll':'gmroll'},
      {title:'黑暗赐福',key:'dark-ones-blessing',item},{hits:[{token,row}]},env.newId());
    guard();
  }
}
