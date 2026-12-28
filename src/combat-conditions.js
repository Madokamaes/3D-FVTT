import { combatantTokenIdInScene } from './combat-portraits.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';

function uniqueAlly(ctx,turn,key) {
  if (typeof key!=='string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(key)) return null;
  const allies=[];
  for (const c of turn.combat.turns) {
    if (c===turn.current || c.hidden) continue;
    const id=combatantTokenIdInScene(c,{sceneId:turn.scene.id,gm:true});
    const token=id && ctx.canvas.tokens.get(id), d=token?.document;
    if (!d || !d.actor || d.hidden || d.isSecret || d.parent!==turn.scene || d.disposition!==turn.source.document.disposition ||
      d.actor===turn.actor || d.actor.type!=='npc' || d.actor.hasPlayerOwner) continue;
    const identity=d.actor.flags?.[ID]?.combat?.identity;
    if (identity!==key) continue;
    allies.push({c,token,actor:d.actor});
  }
  return allies.length===1?allies[0]:null;
}
// A condition is a restriction on an otherwise valid, prepared activity.
// Never treat a free-text condition as JavaScript or import arbitrary effects.
export function activationGate(ctx,turn,activity) {
  const item=activity?.item;
  if (activity?.activation?.condition) return false;
  const rule=item?.flags?.[ID]?.combat?.require;
  if (rule==null) return true;
  if (!['bloodied','unhurt','allyDown'].includes(rule) || item.type!=='feat' ||
    turn.actor.type!=='npc' || turn.actor.hasPlayerOwner || !ctx.game.user.isGM) return false;
  const hp=turn.actor.system.attributes.hp;
  if (rule==='allyDown') {
    const ally=uniqueAlly(ctx,turn,item.flags[ID].combat.ally);
    if (!ally || !(ally.actor.system.attributes.hp?.value<=0 || ally.actor.statuses?.has('dead'))) throw Error('须先确认指定同伴倒下');
  } else if (!((hp?.effectiveMax??hp?.max)>0) || !(hp.value>0) ||
      !(rule==='bloodied'?hp.value<=(hp.effectiveMax??hp.max)/2:hp.value===(hp.effectiveMax??hp.max)))
    throw Error(rule==='bloodied'?'生命值须降至一半或以下':'须处于满生命状态');
  return true;
}
