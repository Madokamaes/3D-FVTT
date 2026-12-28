import { creatureType } from './combat-creature.js';
import { combatRoll, healActor } from './combat-impact.js';
import { spellRestriction } from './combat-resources.js';
import { modernRules } from './spell-activity.js';
import { blessedHealer, lifeFeature } from './class-restoration.js';
import { enrichSpellDamage } from './class-magic.js';
import { beaconHeal } from './class-beacon.js';

export function healingTarget(turn,actor,prayer=false) {
  const stats=actor.system.attributes, type=creatureType(actor);
  if (!(stats.hp?.value>=0) || actor.statuses.has('dead') || stats.death?.failure>=3 ||
    actor.system.traits?.di?.value?.has('healing') || spellRestriction(actor,turn.combat,'noHealing') ||
    typeof actor.applyDamage!=='function' || prayer && (['undead','construct'].includes(type) ||
      actor.type==='npc' && !type)) throw Error('该同伴不符合治疗条件，请核对生物类型与生命状态');
}
export function prayerMod(turn,activity) {
  const s=turn.actor.system, ability=activity.spellcastingAbility || activity.item.system.ability || s.attributes.spellcasting;
  const mod=s.abilities[ability]?.mod;
  if (!Number.isSafeInteger(mod)) throw Error('请核对治疗祷言的施法属性');
  return mod;
}
export async function immediateHealing(ctx,env,cast,entries,result,guard) {
  const {turn,spell}=cast, prayer=spell.id==='prayer-of-healing', dice=prayer?spell.cost.level:4;
  const mod=prayer?prayerMod(turn,spell.activity):15;
  const parts=[String(mod)], rows=[];
  enrichSpellDamage({...spell,heal:'healing',worldModern:modernRules(ctx.game,spell.item)},
    {rolls:[{parts,options:{type:'healing'}}]});
  const plus=parts.reduce((v,n)=>v+Number(n),0);
  const supreme=lifeFeature(ctx.game,turn.actor,'supreme-healing',17);
  const roll=await combatRoll(ctx,dice+'d8'+(plus<0?'':'+')+plus,'healing');
  result.rolls.push(roll);
  guard();
  if (!Number.isSafeInteger(roll.total) || roll.total<dice+plus || roll.total>8*dice+plus)
    throw Error('未确认治疗骰与职业加值');
  for (const {a,token,validate} of entries) {
    guard();validate?.();healingTarget(turn,a,prayer);
    const row=supreme?await healActor(a,dice*8+plus,'healing',env.hooks,guard):
      await beaconHeal(ctx,a,[roll],Math.max(0,roll.total),env.hooks,guard);
    if (supreme) (row.effects??=[]).push('至高治疗');
    if (plus!==mod) (row.effects??=[]).push('职业治疗加值 +'+(plus-mod));
    rows.push({...row,entry:{actor:a,token},complete:true});
  }
  await blessedHealer(ctx,cast,rows,env.hooks,guard);
  for (const {entry,...row} of rows) result.hits.push({token:entry.token,row});
  return result;
}
