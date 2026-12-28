// Pure plans are produced by trusted adapters, never by the socket or a macro.
// A failed or unknown receipt cannot settle a later step. No global listener,
// second damage writer or retry: each caller keeps its original guard/ledger.
export function convertedHealing(rule,amount) {
  if (!Number.isSafeInteger(amount) || amount<0) throw Error('伤害回执无效，无法换算治疗');
  const healing=Math.floor(amount*rule.multiply);
  if (!Number.isSafeInteger(healing) || healing<0) throw Error('治疗换算结果无效');
  return healing;
}

// All targets finish their saves and conditions before any forced movement.
// Outward pushes clear the far side first. Attraction fills the centre first.
export async function moveFailedSaves(move,rows,plan,source,env) {
  const inward=move.direction==='center';
  const failed=rows.filter(r=>!r.needsReview && !r.save?.needsReview && r.save?.success===false);
  if (inward) {
    const {point,grid}=plan;
    const distance=({entry:{body:b}})=>Math.hypot((b.x-point.x)/grid.size,(b.y-point.y)/grid.size,
      Math.max(b.elevation-point.elevation,point.elevation-b.top,0)/grid.distance);
    failed.sort((a,b)=>distance(a)-distance(b) || a.entry.token.id.localeCompare(b.entry.token.id));
  } else {
    if (move.direction!=='away' || !(move.feet>0)) throw Error('未知的强制位移');
    if (!env.repel) return;
    if (failed.length>1) {
      const distance=({entry:{body:b}})=>Math.hypot(b.x-plan.center.x,b.y-plan.center.y);
      failed.sort((a,b)=>distance(b)-distance(a));
    }
  }
  for (const r of failed) {
    if (!inward && !move.onHit && (r.entry.token===source || !(r.entry.actor.system.attributes.hp?.value>0))) continue;
    const note=inward ? await env.attract(r.entry) : await env.repel(r.entry,move.feet);
    (r.effects??=[]).push(note);
  }
}

// The original DamageRoll builder applies critical dice and resistances once.
// Weapon riders inherit properties, enchantments are magical, ammunition
// adds a distinct part without inheriting the weapon's properties or data.
export function addDamageRoll(damage,formula,type,{magical=false,independent=false}={}) {
  const source=damage.rolls[0];
  const properties=magical ? ['mgc'] : independent ? [] : [...(source.options.properties??[])];
  damage.rolls.push({parts:[formula],data:independent ? {} : source.data??{},options:{type,types:[type],properties}});
}
