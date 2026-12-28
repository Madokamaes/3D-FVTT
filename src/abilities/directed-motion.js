import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { collisionTest,obscured } from '../basic-attack.js';
import { barriers,wallEffects,spellSuppressed } from '../spell-barriers.js';
import { spellBody,bodyCenter,collisionPoint } from '../spell-volume.js';

export function zoneAnchor(w) {
  const [x,z,y]=w.v.origin,g=w.grid;
  return {x:x*g.size,y:y*g.size,elevation:z*g.distance,top:z*g.distance};
}
export function seesPoint(ctx,token,point) {
  const status=token.document.actor.statuses,scene=ctx.canvas.scene;
  const body=spellBody(token,scene.grid),dest={...point,top:point.elevation};
  return !status.has('blinded') && !obscured(scene,body,status) && !obscured(scene,dest) &&
    !wallEffects(ctx,body,dest).opaque &&
    collisionTest(ctx)(collisionPoint(bodyCenter(body)),collisionPoint(point))===false;
}
export function pointWall(ctx,info) {
  return barriers(ctx).find(w=>w.cast===info.cast && w.ref.source===info.source &&
    ['illusory-dragon','antipathysympathy','symbol'].includes(w.kind));
}
export function seesPointFear(ctx,token,info) {
  const wall=pointWall(ctx,info);
  return !!wall && seesPoint(ctx,token,zoneAnchor(wall));
}
export function pointFear(ctx,turn) {
  if (!turn.actor.statuses?.has('frightened')) return false;
  for (const e of turn.actor.effects.values()) {
    const info=e.flags?.[ID]?.spellCondition;
    if (info?.pointFear && info.combat===turn.combat?.id && !e.disabled && !e.isSuppressed &&
        e.statuses.has('frightened') && seesPointFear(ctx,turn.source,info)) return true;
  }
  return false;
}

function checkApproach(ctx,doc,start,path,info) {
  const w=pointWall(ctx,info);
  if (!w || !doc.object) return;
  const g=w.grid,body=spellBody(doc.object,g),p=zoneAnchor(w);
  if (spellSuppressed(w.fields,body)) return;
  const at=t=>[(t.x-p.x)/g.size+doc.width/2,(t.y-p.y)/g.size+doc.height/2,
    ((t.elevation??doc.elevation)-p.elevation+(body.top-body.elevation)/2)/g.distance];
  // The fear source of a triggered glyph is the point of inscription.
  const extents=[(doc.width+(w.v.length??0))/2,(doc.height+(w.v.width??0))/2,
    ((body.top-body.elevation)/g.distance+(w.v.height??0))/2];
  const offset=a=>a.map((x,i)=>Math.sign(x)*Math.max(0,Math.abs(x)-extents[i]));
  let a=at(start);
  for (const next of path) {
    const b=at(next),gap=offset(a);
    if (info.drawn) {
      const distance=Math.hypot(...gap),end=Math.hypot(...offset(b));
      if (distance>1e-6?end>=distance-1e-6:end>1e-6) throw Error('关怀术要求接近结界，进入后不可主动离开');
    } else if (gap.reduce((s,n,i)=>s+n*(b[i]-a[i]),0)<-1e-6) throw Error('恐慌中不能主动靠近恐惧来源');
    a=b;
  }
}

export function directionFor(combat,doc,e,at=combat) {
  const info=e.flags?.[ID]?.spellCondition;
  if (!info?.compelled || info.combat!==combat?.id || e.disabled || e.isSuppressed ||
      combat.turns[at.turn]?.tokenId!==doc.id) return;
  const dir=combat.flags?.[ID]?.steering?.[info.cast];
  if (dir && dir.source===info.source && dir.focus===info.focus && dir.round+(at.turn<=dir.turn?1:0)===at.round &&
      Math.abs(Math.hypot(dir.x,dir.y)-1)<1e-6) return dir;
}

export function checkDirection(ctx,doc,start,path) {
  const c=ctx.game.combat;
  if (!c?.started || ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  for (const effect of doc.actor?.effects?.values?.()??[]) {
    const m=effect.flags?.[ID]?.spellCondition;
    if (m?.combat===c.id && (m.pointFear || m.drawn) && !effect.disabled && !effect.isSuppressed)
      checkApproach(ctx,doc,start,path,m);
    const dir=directionFor(c,doc,effect);
    if (!dir) continue;
    let from=start;
    for (const to of path) {
      const dx=to.x-from.x,dy=to.y-from.y;
      if (Math.hypot(dx,dy)>1e-6 && dx*dir.x+dy*dir.y<=1e-6)
        throw Error('受强迫术影响，请尽可能沿指定方向移动。致命危险和绕行请 GM 核对');
      from=to;
    }
  }
}
