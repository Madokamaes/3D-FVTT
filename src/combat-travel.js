import { attackTurn, bodyStamp } from './basic-attack.js';
import { feet } from './basic-attack-rules.js';
import { checkApproach } from './combat-path.js';
import { canSeeToken, checkFear, exitTime, gapVector, moveProhibited, position, samePosition, threatsFor } from './combat-reach.js';
import { evaluatePathBudget, movementSegmentVisible, readTokenMovementBudget } from './movement-budget.js';

const fail = (text='战斗或路线已经变化，已保留原生确认的位置') => { throw Error(text); };
const compact = p => ({ x:Math.round(p.x), y:Math.round(p.y), elevation:p.elevation,
  action:p.action ?? 'walk', ...(p.linkId ? {linkId:p.linkId} : {}) });
const stable = d => !['pending','paused'].includes(d.movement?.state);

// Ignore grid-centre samples used only to calculate cost. A Region can split
// a straight edge, and a wall can shorten it. Neither may introduce a detour,
// a different action, or a continuation beyond the declared stop.
export function matchesCombatPath(movement, path, action='walk') {
  let from=movement.origin, i=0;
  const points=[...movement.passed.waypoints,...(movement.pending?.waypoints ?? [])].filter(p=>!p.intermediate);
  if (!points.length) return false;
  for (const p of points) {
    const end=path[i];
    if (!end || (p.action ?? action)!==(end.action ?? action) || ![p.x,p.y,p.elevation].every(Number.isFinite)
      || ['width','height','shape'].some(k=>p[k] != null && p[k]!==movement.origin[k])) return false;
    if (samePosition(end,p)) i++;
    else {
      const d=[end.x-from.x,end.y-from.y,end.elevation-from.elevation];
      const w=[p.x-from.x,p.y-from.y,p.elevation-from.elevation];
      const t=d[2] ? w[2]/d[2] : (w[0]*d[0]+w[1]*d[1])/(d[0]**2+d[1]**2 || 1);
      if (t<0 || t>1 || Math.abs(w[2]-t*d[2])>1e-6 || Math.hypot(w[0]-t*d[0],w[1]-t*d[1])>1) return false;
    }
    from=p;
  }
  return i===path.length || movement.constrained===true;
}

// A player does not enumerate enemy items. Ask the GM only when a path
// could leave a nearby reach. Planning the hover never makes any request.
export function possibleReactions(ctx, doc, start, points) {
  if (!ctx.attacks || !ctx.game?.combat?.started || !points.length
    || points.some(p=>!['walk','crawl','swim','climb','fly'].includes(p.action ?? doc.movementAction ?? 'walk'))) return;
  const turn = attackTurn(ctx,ctx.game.user,{movementOnly:true});
  if (!turn || turn.source.document !== doc || moveProhibited(turn)) return;
  checkFear(ctx,turn,start,points);
  const threats = threatsFor(ctx,turn);
  const unit = feet(turn.scene.grid.units);
  const enemies = threats.filter(({box,known}) => points.some((p,i) => {
    const a = points[i-1] ?? start;
    if (known) return exitTime(box,a,p) !== null;
    // Account for non-standard reaches too. A segment exits some possible
    // radius iff it exits the largest one just inside its endpoint.
    const radius = Math.min(box.radius+25/unit, Math.hypot(...gapVector(box,p)) - .0001);
    return radius >= box.radius && exitTime({...box,radius},a,p) !== null;
  }));
  return enemies.length ? enemies.map(t=>t.token.id) : null;
}

// Used for a declared attack route and for ordinary 3D movement that may
// trigger a reaction. The mover always submits their own TokenDocument.move.
// Nothing beyond a reaction boundary is sent to Foundry in the first batch.
export async function travelInCombat({ getContext, doc, points, movementMode='ground', enemies,
  approach=false, check=()=>{}, write, onStatus=()=>{}, forceOverLimit=false }) {
  const initial = getContext(), original = attackTurn(initial);
  if (!original || original.source.document !== doc || !points.length) fail();
  const scene = original.scene, revision = initial.geometryCache?.routeRevision;
  const budget = readTokenMovementBudget(initial,doc,{movementMode});
  const foes = enemies?.map(id => initial.canvas.tokens.get(id)) ?? [];
  const stamps = foes.map(bodyStamp);
  const start = position(original.source);
  let here = start;
  const validate = () => {
    const ctx = getContext(), turn = attackTurn(ctx);
    check();
    if (!turn || turn.stamp !== original.stamp || turn.actor !== original.actor || turn.source.document !== doc
      || !samePosition(position(turn.source),here) || moveProhibited(turn) || turn.record?.pending || turn.reactionPending
      || !stable(doc) || ctx.game.paused || !ctx.allowMovement || !doc.canUserModify(ctx.game.user,'update')
      || initial.geometryCache?.invalid || ctx.geometryCache?.routeRevision !== revision
      || foes.some((t,i)=>ctx.canvas.tokens.get(t.id)!==t || !canSeeToken(t) || bodyStamp(t)!==stamps[i])) fail();
    const live = readTokenMovementBudget(ctx,doc,{movementMode});
    if (!live?.speed || live.speed < budget?.speed || approach && live.usedCost > live.speed+1e-6)
      fail('移动力已变化，已停在确认的位置');
    return { ctx, turn };
  };
  validate();
  let stops = [];
  if (foes.length) {
    onStatus('正在确认近战威胁…');
    stops = await initial.attacks.submit({kind:'gates',turn:original.stamp, actor:bodyStamp(original.source),
      enemies,points:points.map(compact)});
    validate();
    if (!Array.isArray(stops)) fail();
  }
  async function commit(batch) {
    if (!batch.length) return;
    const { ctx, turn } = validate();
    const path = batch.map((p,i)=>({...p,x:Math.round(p.x),y:Math.round(p.y),checkpoint:i===batch.length-1}));
    if (approach) checkApproach(ctx,turn,path,movementMode);
    if (path.some((p,i)=>!movementSegmentVisible(ctx,doc,path[i-1]??here,p))) fail('移动路线已经离开当前视野');
    const limit = approach || !forceOverLimit && ctx.combatMovementLimit !== 'warn';
    const cost = evaluatePathBudget(ctx,doc,here,path,{movementMode});
    if (limit && (!cost || cost.clamped || !Number.isFinite(cost.cost))) fail('本回合移动力不足，未继续前进');
    onStatus('正在移动…');
    const ok = await write(ctx,path,validate,limit);
    // A move can enter a persistent area, or trigger a second native move.
    // Wait for those consequences before advancing past a reaction boundary.
    await ctx.attacks.settleEffects?.();
    if (ctx.attacks.review) fail(ctx.attacks.review);
    const end = path.at(-1);
    if (ok !== true || !samePosition(position(turn.source),end) || !stable(doc)) fail('FVTT 未确认抵达，已停止后续动作');
    here=end;
    const animation = doc.object?.movementAnimationPromise;
    if (animation) {
      let timer;
      try {
        await Promise.race([animation,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('移动动画未确认完成，已取消后续动作')),15000);
        })]);
      } finally { clearTimeout(timer); }
    }
    // A confirmed leg may itself incapacitate the mover. Keep the interruption
    // distinct from a stale route, an unconfirmed landing or a pending reaction.
    if (turn.actor.system.attributes.hp?.value===0 ||
        ['paralyzed','stunned','petrified'].some(k=>turn.actor.statuses?.has(k)))
      throw Object.assign(Error('移动效果使行动者失去行动能力，已停止后续移动'),{code:'movement-stop'});
    validate();
  }
  let index = 0;
  for (const stop of stops) {
    if (!Number.isInteger(stop?.i) || stop.i < index || stop.i >= points.length) fail();
    const batch = points.slice(index,stop.i), prev=batch.at(-1) ?? here, end=points[stop.i];
    // Never accept a destination from another client. The stop must be on
    // the original segment, at native pixel precision.
    const scale=scene.grid.size/scene.grid.distance;
    const v=[end.x-prev.x,end.y-prev.y,(end.elevation-prev.elevation)*scale];
    const w=[stop.x-prev.x,stop.y-prev.y,(stop.elevation-prev.elevation)*scale];
    const t=w.reduce((n,x,i)=>n+x*v[i],0)/(v.reduce((n,x)=>n+x*x,0)||1);
    if (!w.every(Number.isFinite) || Math.hypot(...w.map((x,i)=>x-v[i]*Math.max(0,Math.min(1,t)))) > 1.5) fail();
    if (!samePosition(stop,prev)) batch.push({...end,x:stop.x,y:stop.y,elevation:stop.elevation});
    await commit(batch);
    const {ctx,turn} = validate();
    onStatus('等待借机攻击与反应…');
    const response = await ctx.attacks.submit({ kind:'opportunity', turn:turn.stamp, ticket:stop.id });
    await ctx.attacks.settleEffects?.();
    if (ctx.attacks.review) fail(ctx.attacks.review);
    // Gravity may settle *after* the strike has returned. A prone flyer
    // that landed directly below this stop must discard the old flight.
    const now=position(turn.source);
    const fell=response==='继续移动' && movementMode==='fly' && turn.actor.statuses?.has('prone') &&
      now.x===here.x && now.y===here.y && now.elevation<here.elevation-1e-6;
    if (response === '停止移动' || fell) {
      // Never resume a previously approved path. A GM can replan after a
      // confirmed push, but a Sentinel hit also forbids further movement.
      const live=attackTurn(getContext());
      if (live?.stamp===turn.stamp && live.source===turn.source && stable(doc) && !moveProhibited(live) &&
          !samePosition(position(live.source),here))
        throw Object.assign(Error('借机攻击改变了位置，请从当前落点重新移动'),{code:'opportunity-push'});
      throw Object.assign(Error('借机攻击截停了移动，已保留未使用的攻击'),{code:'opportunity-stop'});
    }
    if (response !== '继续移动') fail('借机攻击结果未确认，请 GM 核对');
    validate();
    index=stop.i;
  }
  await commit(points.slice(index));
  return {ok:true,message:'FVTT 已确认抵达'};
}
