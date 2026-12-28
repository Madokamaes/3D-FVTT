import { attackRange, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { measureAttackDistance, MELEE_TOUCH_TOLERANCE } from './continuous-range.js';
import { armament } from './armament-state.js';
import { ATTACK_MODULE as ID, opposing, obscured, weaponChoices, fearSources } from './basic-attack.js';
import { combatantFor, combatMovementState, spellRestriction } from './combat-resources.js';
import { turningEffects, trait, ongoing } from './class-features.js';

const EPS = 1e-7;
export const position = token => {
  const d = token.document, { x, y, elevation } = d._source ?? d;
  return { x, y, elevation, width: d.width, height: d.height, shape: d.shape };
};

export function projectedToken(token, p) {
  const d = token.document, body = token.losHeight - d.elevation;
  return { id: token.id, losHeight: p.elevation + body, visible: token.visible, isVisible: token.isVisible,
    document: { ...position(token), ...p, id: d.id, actor: d.actor, actorId: d.actorId, actorLink: d.actorLink,
      parent: d.parent, flags:d.flags, hidden: d.hidden, isSecret: d.isSecret, disposition: d.disposition } };
}

export const samePosition = (a,b) => a.x === b.x && a.y === b.y && Math.abs(a.elevation - b.elevation) < 1e-6;
export const canSeeToken = t => t && !t.isPreview && !t.document.hidden && !t.document.isSecret && t.isVisible && t.visible;
export const publicMap = ctx => ctx.canvas.scene.tokenVision === false || ctx.game.user.isGM && !ctx.gmVisionPreview;

// Minkowski sum of the two occupied prisms. Coordinates are the mover's
// top-left pixel and foot elevation. Keep the existing melee contact margin.
export function contactBox(source, target, scene, reach, {occupancy=false}={}) {
  const { origin, dest, padding } = measureAttackDistance({ actionType: 'mwak' }, source, target, scene);
  const grid = scene.grid, scale = grid.distance / grid.size;
  const extra=occupancy || !reach ? 0 : padding;
  const halfX = dest.width / 2 + extra, halfY = dest.depth / 2 + extra;
  return {
    lo: [dest.x * scale - halfX - origin.width, dest.y * scale - halfY - origin.depth, dest.elevation - (origin.top - origin.elevation)],
    hi: [dest.x * scale + halfX, dest.y * scale + halfY, dest.top], scale,
    radius: reach / feet(grid.units) - grid.distance + (feet(grid.units) === 1 ? MELEE_TOUCH_TOLERANCE : grid.distance * .1)
  };
}

const coords = (b,p) => [p.x * b.scale,p.y * b.scale,p.elevation];
export function gapVector(box, p) {
  return coords(box,p).map((n,i) => n - Math.max(box.lo[i], Math.min(n, box.hi[i])));
}

export function crossesBody(box, from, to) {
  const a = coords(box,from), b = coords(box,to);
  let enter = 0, leave = 1;
  for (let i = 0; i < 3; i++) {
    const lo = box.lo[i] + EPS, hi = box.hi[i] - EPS, d = b[i]-a[i];
    if (Math.abs(d) < EPS) {
      if (a[i] < lo || a[i] > hi) return false;
      continue;
    }
    const u = (lo-a[i])/d, v = (hi-a[i])/d;
    enter = Math.max(enter,Math.min(u,v));
    leave = Math.min(leave,Math.max(u,v));
    if (enter > leave) return false;
  }
  return true;
}

// Squared distance to a box along a segment is convex. Bracket its minimum
// first, so an edge which both enters and leaves reach is not missed.
export function exitTime(box, from, to) {
  const { lo, hi, radius } = box;
  if (!(radius >= 0) || to.action === 'teleport' || to.action === 'displace') return null;
  const a = coords(box,from), b = coords(box,to);
  for (let i=0;i<3;i++) if (Math.min(a[i],b[i]) > hi[i]+radius+EPS || Math.max(a[i],b[i]) < lo[i]-radius-EPS) return null;
  const d = b.map((n,i) => n-a[i]);
  function distance(t, slope = false) {
    let n = 0;
    for (let i=0;i<3;i++) {
      const x = a[i] + d[i]*t, gap = x-Math.max(lo[i],Math.min(x,hi[i]));
      n += gap * (slope ? d[i] : gap);
    }
    return n;
  }
  const inside = t => distance(t) <= radius*radius+EPS;
  if (inside(1)) return null;
  let l = 0, r = 1;
  if (!inside(0)) {
    if (distance(0,true) >= 0 || distance(1,true) <= 0) return null;
    for (let i=0;i<28;i++) {
      const m = (l+r)/2;
      if (distance(m,true) > 0) r=m;
      else l=m;
    }
    if (!inside(l)) return null;
    r = 1;
  }
  for (let i=0;i<32;i++) {
    const m = (l+r)/2;
    if (inside(m)) l=m;
    else r=m;
  }
  return l;
}

export function hypnotized(turn) {
  if (!turn.actor.statuses?.has('incapacitated')) return false;
  for (const e of turn.actor.effects?.values?.()??[]) {
    const info=e.flags?.[ID]?.spellCondition;
    if (info?.wake && info.combat===turn.combat?.id && !e.disabled && !e.isSuppressed && e.statuses?.has('incapacitated')) return true;
  }
  return false;
}

export function moveProhibited(turn) {
  const status = turn.actor.statuses;
  return !!(turn.lethargic || turn.moveLocked || turn.record?.stopped || turn.current.defeated || turn.actor.system.attributes.hp?.value <= 0 || hypnotized(turn)
    || ['unconscious','paralyzed','petrified','stunned','dead','grappled','restrained'].some(k=>status?.has(k)));
}

export function checkFear(ctx,turn,start,path,{instant=false}={}) {
  for (const e of turn.actor.effects?.values?.()??[]) {
    const m=e.flags?.[ID]?.spellCondition;
    if (!m?.approach || m.combat!==turn.combat?.id || e.disabled || e.isSuppressed) continue;
    const source=ctx.canvas.tokens.get(m.source);
    if (!canSeeToken(source)) throw Error('请 GM 核对魅惑来源与安全路线');
    const box=contactBox(turn.source,source,turn.scene,5);
    let distance=Math.hypot(...gapVector(box,start));
    for (const p of path) {
      const next=Math.hypot(...gapVector(box,p));
      if (distance<=box.radius+EPS || next>=distance-EPS) throw Error('只能安全接近施法者，在 5 尺内停步');
      distance=next;
    }
  }
  const sources=new Set(fearSources(ctx,turn));
  for (const effect of turningEffects(turn)) {
    const origin=ctx.canvas.tokens.get(trait(effect).source);
    if (origin && origin!==turn.source && origin.document.parent===turn.scene && canSeeToken(origin)) sources.add(origin);
  }
  for (const source of sources) {
    const box=contactBox(turn.source,source,turn.scene,0);
    let from=start;
    for (const p of path) {
      // Convex distance to the occupied box cannot decrease anywhere along
      // an edge if the initial derivative is non-negative. A teleport has
      // no intervening spaces, so only its destination is relevant.
      const gap=gapVector(box,from), a=coords(box,from), b=coords(box,p);
      const closer=instant || p.action==='teleport'
        ? Math.hypot(...gapVector(box,p))<Math.hypot(...gap)-.001
        : gap.some(v=>v!==0) && gap.reduce((n,v,i)=>n+v*(b[i]-a[i]),0)<-EPS;
      if (closer) throw Error('恐慌中不能主动靠近恐惧来源');
      from=p;
    }
  }
}

export function threatsFor(ctx, turn, spell) {
  const { source, actor, scene } = turn;
  if (turn.action === 'disengage' || turn.record?.techniques?.includes('disengage') || actor.statuses?.has('disengage') || actor.statuses?.has('disengaging')
    || armament(ctx.game,actor,'zephyr-strike') || armament(ctx.game,actor,'ashardalons-stride')
    || unseen(actor.statuses) || ctx.game.settings.get(ID, 'opportunityAttacks') === false) return [];
  const threats = [];
  for (const token of ctx.canvas.tokens.placeables) {
    if (!canSeeToken(token) && !(ctx.game.user.isGM && publicMap(ctx)
      && !token.document.hidden && !token.document.isSecret && !token.isPreview) || !opposing(source,token)) continue;
    const current = combatantFor(ctx, token);
    if (!current) continue;
    // No inventory/conditions oracle for the player. The GM resolves actual
    // reach on commit, the player sees only a conventional adjacent warning.
    const known = ctx.game.user.isGM || token.document.actor?.testUserPermission?.(ctx.game.user,'OWNER');
    let weapon, reach = 5;
    if (known) {
      if (!token.document.actor) continue;
      const enemy = combatMovementState(turn.combat,current,scene,token,ctx.game);
      if (enemy.lethargic || spellRestriction(enemy.actor,turn.combat,'noReactions') ||
        trait(ongoing(enemy.actor,'brutal-stagger'))?.combat===turn.combat.id) continue;
      const channel=spell?.turn?.source===token && spell.spell?.id==='dissonant-whispers' && spell.id &&
        enemy.record?.id===spell.id && spell.turn.actor===enemy.actor;
      if (enemy.reacted || enemy.reactionPending || enemy.record?.pending && !channel || current.defeated || enemy.actor.system.attributes.hp?.value <= 0
        || incapacitated(enemy.actor.statuses) || turningEffects(enemy).length || enemy.actor.statuses?.has('blinded')) continue;
      let best = -1;
      for (const w of weaponChoices(enemy.actor)) {
        if (w.group !== 'melee' || w.offhand) continue;
        try {
          const range = attackRange(w, token, source, scene);
          if (range.max > best) { best = range.max; weapon = w; }
        } catch { /* an unsupported native activity offers no automated reaction */ }
      }
      if (!weapon) continue;
      reach = best;
    }
    try {
      const box = contactBox(source, token, scene, reach);
      if (Number.isFinite(box.radius)) threats.push({ token, weapon, reach, box, known });
    } catch { /* no valid occupied volume for this Token */ }
  }
  return threats;
}

export function consciousOfMover(scene, range, enemy, mover) {
  return !unseen(mover.statuses) && !enemy.statuses?.has('blinded')
    && !obscured(scene, range.origin, enemy.statuses) && !obscured(scene, range.dest, mover.statuses);
}

export function crossings(threats, start, points) {
  const events = [];
  for (const threat of threats) {
    let a = start;
    for (const [i,b] of points.entries()) {
      const t = exitTime(threat.box, a, b);
      if (t !== null) events.push({ threat, i, t });
      a = b;
    }
  }
  return events.sort((a,b) => a.i-b.i || a.t-b.t);
}

// Commit an integer-pixel stop just *inside* the last contact, not the
// animate-frame position and not an unreachable point mid-ladder.
export function contactStop(box, a, b, t) {
  const inside = p => Math.hypot(...gapVector(box,p)) <= box.radius+EPS;
  if (b.linkId || b.action === 'climb' && a.elevation !== b.elevation) {
    if (inside(a)) return { ...a };
    throw Error('这段换层途中不能停步，请由 GM 处理借机攻击');
  }
  const dx=b.x-a.x, dy=b.y-a.y, pixels = Math.max(Math.abs(dx),Math.abs(dy));
  for (let k=0;k<=4;k++) {
    const u = pixels ? Math.max(0,(Math.floor(pixels*t+EPS)-k)/pixels) : Math.max(0,t-1e-6);
    const p = { ...b, x:Math.round(a.x+dx*u), y:Math.round(a.y+dy*u), elevation:a.elevation+(b.elevation-a.elevation)*u };
    if (inside(p)) return p;
  }
  if (inside(a)) return { ...a };
  throw Error('无法确认触及边界的合法站位，请分段移动');
}

// Integer rounding can place a later, nearly tangent exit *before* the
// preceding one. Sort the actual legal stops along the original segment,
// retaining every offer. Preview and settlement must split the route alike.
export function contactStops(events,start,points) {
  return events.map(({threat,i,t})=>{
    const a=points[i-1]??start,b=points[i],stop=contactStop(threat.box,a,b,t);
    const progress=(stop.x-a.x)*(b.x-a.x)+(stop.y-a.y)*(b.y-a.y)+
      (stop.elevation-a.elevation)*(b.elevation-a.elevation);
    return {threat,i,stop,progress};
  }).sort((a,b)=>a.i-b.i || a.progress-b.progress);
}
