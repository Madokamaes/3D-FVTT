import { gameRules } from '../combat-rulings.js';
import { attackCover, feet, unseen } from '../basic-attack-rules.js';
import { combatSight, obscured } from '../basic-attack.js';
import { spellBody,collisionPoint } from '../spell-volume.js';
import { wallEffects } from '../spell-barriers.js';
import { spellFloor } from '../spell-aim.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { readSurfaceNavigation } from '../surface-navigation.js';

export function spiritLimit(spell,actor) {
  const key=spell.scaled.ability || spell.item.system.ability || actor.system.attributes.spellcasting;
  const mod=actor.system.abilities?.[key]?.mod;
  if (!Number.isInteger(mod) || mod< -5 || mod>10) throw Error('无法确认治愈之魂的施法关键属性');
  return {limit:Math.max(2,1+mod),title:'治愈之魂',perAttempt:true,spirit:true};
}

function canSee(ctx,plan,token,body) {
  const {grid,collision,source}=plan,scene=ctx.canvas.scene;
  if (token===source) return true;
  const from=spellBody(source,grid),actor=source.document.actor;
  const distance=Math.hypot((body.x-from.x)/grid.size,(body.y-from.y)/grid.size,
    (body.elevation-from.elevation)/grid.distance)*grid.distance*feet(grid.units);
  return !actor.statuses.has('blinded') && !obscured(scene,from,actor.statuses) &&
    !unseen(combatSight(token.document.actor,ctx.game.combat,source,ctx.game,distance)) &&
    !obscured(scene,body,token.document.actor.statuses) && !wallEffects(ctx,from,body).opaque &&
    attackCover({origin:from,dest:body},grid,collision)!==Infinity;
}
export function visibleSpirit(ctx,plan,token) {
  return canSee(ctx,plan,token,spellBody(token,plan.grid));
}

export async function offerHealing(ctx,cast,entry,guard) {
  const {token,actor,body}=entry,hp=actor.system.attributes.hp;
  const {budget,construct}=cast;
  if (actor.statuses.has('dead') || !(hp.value<hp.max) || !canSee(ctx,cast.plan,token,body)) return false;
  const name=String(token.document.name??'当前人物').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const source=cast.turn.source;
  const decision=gameRules(ctx)?source===token || [1,-1].includes(source.document.disposition) &&
    source.document.disposition===token.document.disposition:await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'治愈之魂 · 本次恢复'},rejectClose:false,defaultYes:false,
    content:'<p>请核对施法者意愿。是否为'+name+'恢复生命？剩余 '+(construct.limit-budget.spent)+' 次。</p>',
    yes:{label:'治疗'},no:{label:'不使用'}});
  guard(entry);
  return decision===true && canSee(ctx,cast.plan,token,body);
}

// The physical ball has radius 2.5 feet. A creature at the end of its
// turn is tested against a separate 5-foot margin, not the placement test.
export function ballPoint(ctx,plan,token) {
  const {grid:g,origin:o,volume:v,collision}=plan,body=spellBody(token,g);
  const dust=plan.spell.when.dust,r=dust?v.length/2:v.radius;
  // The cube's circumscribed circle is a conservative path bound.
  const p=r*g.size*(dust?Math.SQRT2:1),name=dust?'尘卷风':'法球';
  const dx=body.x-o.x,dy=body.y-o.y,s=Math.hypot(dx,dy);
  const rx=body.width*g.size/g.distance/2,ry=body.depth*g.size/g.distance/2;
  const gap=t=>Math.hypot(Math.max(0,Math.abs(dx)*(1-t)-rx),Math.max(0,Math.abs(dy)*(1-t)-ry));
  if (gap(0)<=p || body.elevation>=o.elevation+2*r*g.distance || body.top<=o.elevation)
    throw Error(name+'需要同一高度、尚未接触的目标');
  let lo=0,hi=1;
  for (let i=0;i<24;i++) {
    const mid=(lo+hi)/2;
    if (gap(mid)<=p) hi=mid; else lo=mid;
  }
  const at=t=>({x:o.x+dx*t,y:o.y+dy*t,elevation:o.elevation});
  const mid={...o,elevation:o.elevation+r*g.distance};
  const dest={...at(hi),elevation:mid.elevation};
  if (s*hi/g.size*g.distance*feet(g.units)>30+1e-7) throw Error(name+'本次最多移动 30 尺');
  const {dimensions:d,scene}=ctx.canvas,nav=readSurfaceNavigation(scene,d,ctx.geometryCache);
  const frame={sceneX:d.sceneX,sceneY:d.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  for (const edge of [-.999,0,.999]) {
    const shift=q=>({x:q.x-edge*p*dy/s,y:q.y+edge*p*dx/s,elevation:q.elevation});
    if (collision(collisionPoint(shift(mid)),collisionPoint(shift(dest)))) throw Error(name+'路线被墙门阻挡');
    const n=Math.ceil(s*hi/g.size*2);
    for (let i=0;i<=n;i++) {
      const z=spellFloor(nav,frame,shift(at(hi*i/n)));
      if (!Number.isFinite(z) || Math.abs(z-o.elevation)>.02*g.distance) throw Error(name+'移动需要连续同高地面');
    }
  }
  for (const other of ctx.canvas.tokens.placeables) {
    if (other===token || other.isPreview || other.document.parent!==scene || !other.document.actor) continue;
    const b=spellBody(other,g);
    if (b.elevation>=o.elevation+2*r*g.distance || b.top<=o.elevation) continue;
    const q=at(Math.max(0,Math.min(hi,((b.x-o.x)*dx+(b.y-o.y)*dy)/s**2)));
    if (bodyGap(b,q,g)<p-.01) throw Error(name+'在到达目标前会碰到其他人物');
  }
  const q=at(lo);
  return {...o,x:Math.round(q.x),y:Math.round(q.y)};
}
export function bodyGap(b,point,g) {
  return Math.hypot(Math.max(0,Math.abs(point.x-b.x)-b.width*g.size/g.distance/2),
    Math.max(0,Math.abs(point.y-b.y)-b.depth*g.size/g.distance/2));
}
