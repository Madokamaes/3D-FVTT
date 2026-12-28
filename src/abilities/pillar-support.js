import { position,samePosition } from '../combat-reach.js';

// Temporary GM knowledge of the occupied top, not a floor or a route for
// others. Leave it on the first departure and never infer it from token flags.
const supports=new WeakMap();
export function rememberPillar(ctx,token,top,id) {
  supports.set(token.document,{top,id,actor:token.document.actor,combat:ctx.game.combat,user:ctx.game.user});
}
export function pillarUnder(ctx,token) {
  const doc=token.document,proof=supports.get(doc);
  if (!proof) return;
  if (proof.actor===doc.actor && ctx.game.combat===proof.combat && proof.combat.started &&
      doc.parent===ctx.canvas.scene && ctx.game.user===proof.user && samePosition(position(token),proof.top)) return proof.id;
  supports.delete(doc);
}
