import { activeGM } from './combat-resources.js';

// On the active GM v13 publishes updateCombat before its asynchronous
// turn recovery, regions and movement-history reset finish. It also reuses
// Combat.previous for subsequent writes. Save the outgoing turn immediately.
const outgoing=new WeakMap();
const same=(a,b)=>a?.combatantId===b?.combatantId && a?.round===b?.round && a?.turn===b?.turn;
export function transition(previous,after) {
  const prior=outgoing.get(after)??previous;
  return {prev:prior && {...prior},next:after && {...after}};
}

export function installTurnHandoff(hooks,getContext) {
  let opening;
  const clear=()=>{opening=null;};
  const matches=c=>opening && c===opening.combat && c.combatant===opening.participant &&
    c.round===opening.round && c.turn===opening.turn;
  hooks.on('updateCombat',(c,delta,options)=>{
    const {game}=getContext();
    if (game.combat!==c) return;
    if (!c.started || !c.combatant || !activeGM(game) || !game.socket?.connected) return clear();
    if (!delta || !('round' in delta || 'turn' in delta || 'combatants' in delta)) return;
    const state={round:c.round,turn:c.turn,combatantId:c.combatant.id};
    if (same(c.previous,state)) return;
    if (options?.turnEvents===false) return clear();
    if (matches(c)) return;
    opening={...state,combat:c,participant:c.combatant,previous:c.previous && {...c.previous},
      deadline:Date.now()+30000};
  });
  hooks.on('combatTurnChange',(c,previous,next)=>{
    if (!next || typeof next!=='object') return;
    const ok=matches(c) && same(opening,next);
    const before=ok && opening.previous || previous;
    if (before) outgoing.set(next,{...before});
    else outgoing.delete(next);
    if (ok) clear();
  });
  hooks.on('deleteCombat',c=>{if (opening?.combat===c) clear();});
  for (const name of ['canvasTearDown','disconnect']) hooks.on(name,clear);
  getContext().game.socket?.on?.('disconnect',clear);
  const waiting=()=>{
    if (!opening) return false;
    const {game}=getContext();
    if (!matches(game.combat) || !activeGM(game) || !game.socket?.connected) {clear();return false;}
    return true;
  };
  const review=()=>waiting() && Date.now()>=opening.deadline ?
    '回合开始事件尚未确认，请 GM 先核对先攻、移动和回合效果 · '+opening.round+' 轮 '+(opening.turn+1)+' 位' : null;
  return {waiting,review,clear(expected){if (!expected || expected!==review()) return false;clear();return true;}};
}
