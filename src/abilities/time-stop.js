import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';

// Only the elected GM who rolled the spell can issue another turn. Combat
// carries the public turn number, never the original position or a roll
// formula. The normal initiative order and native round are not rewritten.
const grants=new WeakMap();
const check=v=>{if (!v) throw Error('时间停止的施法或回合记录已改变，须由 GM 核对');};
const valid=(combat,c,m)=>c && combat.started && c===combat.combatant && m?.round===combat.round &&
  m.turn===combat.turn && m.token===c.tokenId && m.cast && Number.isInteger(m.count) && m.count>=2 &&
  m.count<=5 && Number.isInteger(m.index) && m.index>=1 && m.index<=m.count && !m.ended;
export function stoppedTime(combat) {
  const c=combat?.combatant,r=c && combat.flags?.[ID]?.attacks?.[c.id];
  return r && r.round===combat.round && r.token===c.tokenId && valid(combat,c,r.timeStop) ? r.timeStop : null;
}
function receipt(combat,m,closing=false) {
  const g=grants.get(combat);
  return g && g.current===combat.combatant && g.actor===g.source.document.actor && (closing || !g.ended) && g.token===m?.token &&
    g.cast===m?.cast && g.index===m.index && g.count===m.count && g.round===m.round && g.turn===m.turn?g:null;
}
export function timeFrozen(game,combat,current) {
  const m=stoppedTime(combat);
  if (!m || current===combat.combatant) return false;
  return !game?.user?.isGM || game.users?.activeGM===game.user && receipt(combat,m)?.gm===game.user;
}
export function clockVerified(game,turn,m) {
  const g=receipt(turn.combat,m);
  return !!(g && g.gm===game.user && game.user===game.users.activeGM && g.scene===turn.scene &&
    g.source===turn.source && g.actor===turn.actor && turn.combat===game.combat && turn.current===g.current);
}
function beyond(g,p) {
  const scale=g.scale;
  return Math.hypot((p.x-g.x)*scale,(p.y-g.y)*scale,((p.elevation??g.z)-g.z)*g.unit)>1000+1e-6;
}
export function newClock(ctx,turn,cast,count,resume) {
  const {combat,scene,current,source,actor}=turn,grid=scene.grid,d=source.document,p=d._source??d;
  const unit=feet(grid.units),scale=unit*grid.distance/grid.size;
  const m={cast,index:1,count,round:combat.round,turn:combat.turn,token:source.id,ended:false};
  check(!stoppedTime(combat) && valid(combat,current,m) && ctx.game.users.activeGM===ctx.game.user &&
    [p.x,p.y,p.elevation??0,unit,scale].every(Number.isFinite) && scale>0);
  grants.set(combat,{...m,resume,source,scene,current,actor,gm:ctx.game.user,unit,scale,x:p.x,y:p.y,z:p.elevation??0});
  return m;
}
export function stepClock(ctx,turn,m) {
  const g=receipt(turn.combat,m);
  check(clockVerified(ctx.game,turn,m) && valid(turn.combat,turn.current,m) && m.index<m.count &&
    !beyond(g,g.source.document._source??g.source.document));
  return {...m,index:++g.index};
}
// A cast which has finished or a new combatant cannot inherit a grant.
export function endStoppedTime(turn,targets) {
  const m=stoppedTime(turn.combat),g=m && receipt(turn.combat,m);
  if (!g || g.source!==turn.source || targets && !targets.some(t=>t && t!==g.source)) return false;
  g.ended=true;
  return true;
}
export function leftStoppedTime(ctx,doc,movement) {
  const combat=ctx.game.combat,m=stoppedTime(combat),g=m && receipt(combat,m);
  if (!g || g.gm!==ctx.game.user || g.gm!==ctx.game.users.activeGM || g.source.document!==doc || g.scene!==doc.parent) return false;
  if (!beyond(g,doc._source??doc) && !movement?.passed?.waypoints?.some(p=>beyond(g,p))) return false;
  g.ended=true;
  return m;
}
export function settleClock(turn,data) {
  const m=data.timeStop;
  if (!m || m.ended || data.pending || !valid(turn.combat,turn.current,m)) return data;
  const g=receipt(turn.combat,m,true);
  if (g && g.source===turn.source) {
    if (!g.ended && !beyond(g,g.source.document._source??g.source.document)) return data;
    grants.delete(turn.combat);
    return g.resume(data,m);
  }
  return {...data,timeStop:{...m,ended:true}};
}
