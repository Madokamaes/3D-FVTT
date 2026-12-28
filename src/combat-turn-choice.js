import { ATTACK_MODULE as ID } from './combat-loadout.js';

// A next-turn restriction is issued by the elected GM. Never accept a
// pasted flag, including one on a player-owned Actor, as authorization.
const restrictions=new WeakMap();
export function noteRestriction(ctx,combat,token,e,info) {
  if (!combat || !token || !info?.command || info.combat!==combat.id || info.endAt!==token.id ||
      token.document.actor!==e.parent || !ctx.game.users.activeGM?.active) return;
  restrictions.set(e,{game:ctx.game,gm:ctx.game.users.activeGM,combat,token,info:{...info}});
}
export function restrictionProof(combat,doc,e) {
  const p=restrictions.get(e),m=e.flags?.[ID]?.spellCondition;
  if (p?.combat===combat && p?.token.document===doc && e.parent===doc.actor &&
      p.game.users.activeGM===p.gm && p.gm.active && p.game.combat===combat && p.game.socket?.connected &&
      p.game.settings.get(ID,'spatialSpells')!=='off' && !e.disabled && !e.isSuppressed &&
      !e.changes?.length && !e.statuses?.size && m && Object.keys(p.info).every(k=>p.info[k]===m[k]) &&
      m.round+m.rounds===combat.round && combat.combatant?.tokenId===doc.id) return p;
}

// Mind Whip blocks reactions immediately but limits only the recipient's
// next turn. Use initiative and native paid movement, not a second timer.
export function turnChoice(combat,doc,record) {
  if (!combat?.started || !doc || combat.combatant?.tokenId!==doc.id) return;
  let maze=false;
  for (const e of doc.actor?.effects?.values?.()??[]) {
    const info=e.flags?.[ID]?.spellCondition,word=info?.command;
    if (info?.banished && info.combat===combat.id && !e.disabled && !e.isSuppressed) {
      if (!info.maze) return 'command';
      maze=true;
    }
    if (info?.confusion>=2 && info.confusion<=6 && info.combat===combat.id && info.round===combat.round &&
      info.endAt===doc.id && !e.disabled && !e.isSuppressed) return 'command';
    if ((word==='halt' || word==='grovel' || word && info.autoCommand) && restrictionProof(combat,doc,e)) return 'command';
  }
  if (maze) return 'maze';
  for (const e of doc.actor?.effects?.values?.()??[]) {
    const feature=e.flags?.[ID]?.technique;
    const dazed=feature?.key==='cunning-daze';
    const m=dazed?feature:e.flags?.[ID]?.spellCondition;
    if (!(dazed || m?.mindWhip) || e.disabled || e.isSuppressed || m.combat!==combat.id ||
      m.endAt!==doc.id || (dazed?m.start:m.round)+m.rounds!==combat.round) continue;
    if (record?.action || record?.used || record?.hasted) return 'action';
    if (record?.bonus) return 'bonus';
    if (record?.standing>0 || record?.vaultCost>0 || doc.movementHistory?.some((p,i,history)=>
      i>0 && voluntary(p) && (p.cost>0 || p.cost==null && ['x','y','elevation'].some(k=>p[k]!==history[i-1][k]))))
      return 'move';
    return 'open';
  }
  for (const e of doc.actor?.effects?.values?.()??[]) {
    const m=e.flags?.[ID]?.spellCondition;
    if (m?.slowed && m.combat===combat.id && !e.disabled && !e.isSuppressed)
      return record?.action || record?.used || record?.hasted?'slowAction':record?.bonus?'slowBonus':'slow';
  }
}

export const voluntary=p=>!p.teleport && !['displace','teleport','fvtt3d-force'].includes(p.action);
export const moveLocked=choice=>choice==='action' || choice==='bonus' || choice==='command' || choice==='maze';
