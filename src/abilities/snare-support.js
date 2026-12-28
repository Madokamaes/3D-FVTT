import { position,samePosition } from '../combat-reach.js';

// A player-authored status, even with the same name, cannot lift a token
// or keep it in the air. Release only the exact receipt on the original GM.
const supports=new WeakMap();
export function holdSnare(token,r) {
  supports.set(token.document,r);
}
export function snareHolds(ctx,token) {
  const doc=token.document,r=supports.get(doc);
  if (!r) return false;
  return r.user===ctx.game.user && r.turn.combat===ctx.game.combat && r.turn.combat.started &&
    doc.parent===r.turn.scene && doc.actor===r.actor && doc.actor.effects.get(r.effect.id)===r.effect &&
    !r.effect.disabled && !r.effect.isSuppressed && samePosition(position(token),r.top);
}
export function unhookSnare(r) {
  if (supports.get(r.token.document)!==r) return false;
  supports.delete(r.token.document);
  return true;
}
