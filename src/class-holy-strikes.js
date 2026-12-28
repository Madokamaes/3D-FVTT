import { legacyActive } from './combat-compat.js';
import { featurePool, levelOf, matchesCost, passive, spendPool } from './class-features.js';
import { combatRoll } from './combat-impact.js';

export function strikeCost(ctx,actor,item) {
  const {uses}=item.system;
  if (!uses?.max) return null;
  const recovery=uses.recovery?.[0];
  if (uses.max!==1 || uses.recovery?.length!==1 || recovery?.period!=='turnStart' ||
    recovery.type!=='recoverAll' || recovery.formula ||
    legacyActive(ctx.game) && [...item.effects.values()].some(e=>e.changes?.some(c=>c.key?.startsWith('flags.midi-qol.optional.'))))
    return false;
  try {
    const pool=featurePool(actor,[],1,item);
    return matchesCost(item,pool,'free',{game:ctx.game}) && pool;
  } catch {return false;}
}

// The prepared 5.2 AttackActivity already includes the PHB transfer in the
// first part. Split that exact term out, so its resistance is radiant and
// the ordinary melee hit path adds it once. Never edit an Item formula.
export function splitSmite(actor,item,damage) {
  const key='system.bonuses.mwak.damage',raw=actor.system.bonuses?.mwak?.damage;
  if (!raw || !item || ![...item.effects.values()].some(e=>e.transfer && !e.disabled && !e.isSuppressed &&
      e.changes?.some(c=>c.key===key && c.mode===2 && /^\+?1d8\[radiant\]$/i.test(c.value)))) return;
  const first=damage.rolls[0],index=first.parts.findIndex((p,i)=>i>0 && p===raw);
  if (index<0) return;
  const rest=raw.replace(/(^|\+)\s*1d8\s*\[radiant\](?=\s*(?:$|[+-]))/i,'').trim();
  if (rest===raw) return;
  first.parts=first.parts.slice();
  if (rest) first.parts[index]=rest.replace(/^\+\s*/,'');
  else first.parts.splice(index,1);
}

export function blessedPool(ctx,turn,item) {
  if (!item || item.system.source?.rules!=='2014' || levelOf(turn.actor,'cleric')<8 ||
      (turn.previous?.blessedAt??turn.record?.blessedAt)===turn.cycle ||
      passive(turn.actor,'potent-spellcasting','divine-strike')) return;
  const {activities,source}=item.system,a=activities?.size===1 && activities.values().next().value;
  const part=a?.damage?.parts?.length===1 && a.damage.parts[0];
  if ((source.custom||source.book)!=='TCE' || a?.type!=='damage' || !part || part.number!==1 ||
      part.denomination!==8 || part.bonus || part.custom?.enabled || part.types?.size!==1 ||
      !part.types.has('radiant') || a.effects?.length || a.consumption?.targets?.length!==1 ||
      a.consumption.targets[0].type!=='itemUses') return;
  return strikeCost(ctx,turn.actor,item)||undefined;
}

// A saving throw or a multi-beam cantrip has one shared cast but can
// include multiple recipients. Only the first damaging row gets the die.
export async function blessedCantrip(ctx,cast,row,guard) {
  const {spell,turn}=cast;
  if (!cast.request || spell.item.type!=='spell' || spell.cost.level!==0 || spell.continuation ||
      spell.heal || spell.attackOnly || !row.multiplier || !(row.total>0) || !row.damage?.length ||
      cast.riderPayment?.blessedAt===turn.cycle) return;
  const item=passive(turn.actor,'blessed-strikes'),pool=blessedPool(ctx,turn,item);
  if (!pool) return;
  guard();
  const die=await combatRoll(ctx,row.critical?'2d8':'1d8','radiant');
  guard();
  if (blessedPool(ctx,turn,item)?.item!==pool.item || !(die.total>0)) throw Error('受祝击次数已变化');
  await spendPool(turn.actor,pool,guard);
  (cast.riderPayment??={}).blessedAt=turn.cycle;
  row.damage=[...row.damage,{type:'radiant',value:die.total,properties:new Set(['mgc'])}];
  row.total+=die.total;
  row.rolls=[...(row.rolls??[]),die];
  (row.notes??=[]).push('受祝击 · 光耀 +'+die.total);
}
