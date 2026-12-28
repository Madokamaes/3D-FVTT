import { Heap } from './aerial-navigation.js';
import { aerialMoveDestination } from './aerial-navigation-runtime.js';
import { prepareAttack } from './basic-attack.js';
import { attackRange } from './basic-attack-rules.js';
import { canSeeToken, contactBox, crossesBody, crossings, exitTime, gapVector, moveProhibited,
  position, projectedToken, publicMap, samePosition, threatsFor } from './combat-reach.js';
import { evaluatePathBudget, movementEdgeCost, movementSegmentVisible, readTokenMovementBudget } from './movement-budget.js';
import { runPreviewSearch } from './movement-preview.js';
import { nativeSurfacePosition, nativeSurfaceWaypoint, planSurfaceSegment, readSurfaceNavigation, surfaceSupport } from './surface-navigation.js';
import { usesSurfaceMovement } from './surface-navigation-runtime.js';
import { stairAt, stairPoint } from './switchback.js';
import { gameRules } from './combat-rulings.js';

const EPS = 1e-6;
const fail = text => { throw Error(text); };
// Two 26-bit integer pixel coordinates fit exactly in a JS number. Keep
// strings for fractional, negative or unusually large scene coordinates.
const span = 2**26;
const pixelKey = p => Number.isInteger(p.x) && Number.isInteger(p.y) &&
  p.x>=0 && p.y>=0 && p.x<span && p.y<span ? p.x*span+p.y : p.x+'/'+p.y;
const better = (a,b) => !b || a.cost < b.cost-EPS || Math.abs(a.cost-b.cost) < EPS
  && (a.risk < b.risk || a.risk === b.risk && a.turns < b.turns);
const directions = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

// One graph, many legal ends. The lower bound is the remaining distance to
// the reach envelope, not to the enemy's centre. Costs include terrain even
// when there is a collision-free direct line.
function* search({ grid, start, singleSurface, box, edge, costOf, threats, goal, adjacent, flying, full, maxNodes }) {
  const open = new Heap(), records = new Map();
  const pointKey = singleSurface ? pixelKey : p => [p.x,p.y,p.elevation,p.levelId].join('/');
  const lower = p => Math.max(0, Math.hypot(...gapVector(box,p))-box.radius);
  const initial = { p:start, f:lower(start), cost:0, risk:0, turns:0 };
  records.set(pointKey(start),initial);
  open.push(initial);
  let best, count = 0, checks = 0;
  // Each airborne edge additionally calls the native 3D collision adapter.
  // Bound the number of such calls independently of the node count.
  const edgeLimit = flying ? 256 : maxNodes*10;
  function visit(from, raw, endOnly = false) {
    if (checks>=edgeLimit) return;
    // On a single surface an ordinary edge costs at least the XY distance
    // between the native pixels. Reject dominated branches before calling
    // wall and Region providers. Preserve ties for risk and corner ranking.
    if (singleSurface) {
      raw.x = Math.round(raw.x);
      raw.y = Math.round(raw.y);
    }
    const seen=records.get(pointKey(raw));
    if (seen && seen.cost < from.cost-EPS) return;
    if (singleSurface && (seen || best)) {
      const min = from.cost + Math.hypot(raw.x-from.p.x,raw.y-from.p.y)*box.scale;
      if (seen && seen.cost < min-EPS) return;
      // The landing height on a slope is resolved by edge(), so use
      // only the horizontal distance to the attack envelope here.
      if (best) {
        const [dx,dy] = gapVector(box,raw);
        if (min+Math.max(0,Math.hypot(dx,dy)-box.radius) > best.cost+EPS) return;
      }
    }
    checks++;
    const p = edge(from.p,raw);
    if (!p || samePosition(from.p,p)) return;
    const k = pointKey(p), old = records.get(k);
    const cost = from.cost + costOf(from.p,p);
    if (!Number.isFinite(cost) || old?.cost < cost-EPS) return;
    const h = lower(p);
    if (best && cost+h > best.cost+EPS) return;
    const dx=(p.x-from.p.x)/grid.size, dy=(p.y-from.p.y)/grid.size, dz=(p.elevation-from.p.elevation)/grid.distance;
    const length=Math.hypot(dx,dy,dz), ux=dx/length, uy=dy/length, uz=dz/length;
    const bend = from.previous && (Math.abs(ux-from.ux)>.001 || Math.abs(uy-from.uy)>.001 || Math.abs(uz-from.uz)>.001);
    let risk = from.risk;
    for (const threat of threats) if (exitTime(threat.box,from.p,p)!==null) risk++;
    const node = { p, cost, ux, uy, uz, f:cost+h, risk, turns:from.turns+Number(!!bend), previous:from };
    if (!better(node,old)) return;
    if (h <= EPS && better(node,best)) {
      const plan = goal(p);
      if (!plan.reason) best = { ...node, plan };
    }
    if (endOnly || best && cost >= best.cost-EPS) return;
    records.set(k,node);
    open.push(node);
  }
  function finish(from) {
    const p = from.p, gap = gapVector(box,p);
    const radius = flying ? box.radius : Math.sqrt(Math.max(0,box.radius**2-gap[2]**2));
    if (!flying && Math.abs(gap[2]) > box.radius+EPS) return;
    const distance = Math.hypot(gap[0],gap[1],flying ? gap[2] : 0);
    if (distance <= radius + EPS) return;
    const fraction = 1-radius/distance;
    // Round toward the target to remain in reach at the confirmed pixel.
    const move = (n,g) => n-Math.sign(g)*Math.ceil(Math.abs(g)*fraction/box.scale-EPS);
    visit(from,{ x:move(p.x,gap[0]), y:move(p.y,gap[1]),
      elevation:flying ? p.elevation-gap[2]*fraction : p.elevation, levelId:p.levelId },true);
  }
  while (open.data.length) {
    const node = open.pop();
    if (node !== records.get(pointKey(node.p))) continue;
    if (best && node.f > best.cost+EPS) break;
    if (++count > maxNodes || checks>=edgeLimit) break;
    yield;
    finish(node);
    if (!full || best && best.cost <= initial.f+EPS && !best.risk && !best.turns) break;
    for (const candidate of adjacent(node.p)) {
      if (checks>=edgeLimit) break;
      yield;
      visit(node,candidate);
    }
  }
  const bounded=count>maxNodes || checks>=edgeLimit;
  if (!best) fail(!full ? '当前视野内没有可确认的直达站位，请手动接近'
    : bounded ? '已达到寻路上限，请先靠近目标' : '没有找到可触及目标的合法站位');
  // Remove lattice kinks only after rechecking occupancy, terrain and
  // individual threat exits. Never straighten a floor change or a stair.
  const nodes=[];
  for (let n=best;n;n=n.previous) nodes.push(n);
  nodes.reverse();
  const points = [];
  for (let i=0;i<nodes.length-1;) {
    const a=nodes[i];
    let next=i+1;
    if (!flying && full && checks<edgeLimit) {
      const via=[];
      for (let j=i+1;j<Math.min(i+11,nodes.length);j++) {
        const b=nodes[j], q=b.p;
        if (q.linkId || q.stairId || q.elevation!==a.p.elevation || q.levelId!==a.p.levelId) break;
        via.push(q);
        if (j===i+1) continue;
        if (checks>=edgeLimit) break;
        checks++;
        yield;
        const direct=edge(a.p,q);
        if (!direct || !samePosition(direct,q) || direct.action!==q.action
          || !(costOf(a.p,direct) <= b.cost-a.cost+EPS)) continue;
        if (threats.some(t=>exitTime(t.box,a.p,q)!==null && !via.some((v,k)=>exitTime(t.box,via[k-1]??a.p,v)!==null))) continue;
        next=j;
      }
    }
    points.push(nodes[next].p);
    i=next;
  }
  return { points, plan:best.plan, bounded };
}

// Necessary conditions only, on an ungraded single-height grid. A 1x1
// footprint includes its centre cell even on fractional landings. Changes
// in height need a marked link; a level diagonal also needs both flanks.
// EPS is deliberately wider than the support tolerance (at most four
// touched cells). Always let the full surface solver decide close calls.
function impossibleStep(nav,a,b) {
  if (a.width!==1 || a.height!==1 || b.width!==1 || b.height!==1) return false;
  const x=Math.floor(b.x+.5), y=Math.floor(b.y+.5), h=nav.heights[y]?.[x];
  if (!Number.isFinite(h)) return true;
  // A fractional landing can straddle the edge of a tall platform.
  // Reject only cells strictly inside the footprint, with a wider
  // tolerance than surfaceSupport. All survivors run the full solver.
  if (x!==b.x || y!==b.y) {
    const x1=Math.ceil(b.x-EPS),y1=Math.ceil(b.y-EPS);
    for (let j=Math.floor(b.y+EPS);j<=y1;j++) for (let i=Math.floor(b.x+EPS);i<=x1;i++) {
      const z=nav.heights[j]?.[i];
      if (!Number.isFinite(z) || Math.abs(h-z)>EPS) return true;
    }
  }
  if (Math.abs(h-a.elevation)>EPS) {
    return !nav.links.has(Math.floor(a.x+.5)+','+Math.floor(a.y+.5)+'>'+x+','+y);
  }
  // A same-height shortcut across a trench or ridge may have two
  // perfectly valid endpoints. Only reject a definite obstruction.
  if (Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))>1+EPS) {
    const z=nav.heights[Math.floor((a.y+b.y+1)/2)]?.[Math.floor((a.x+b.x+1)/2)];
    if (!Number.isFinite(z) || Math.abs(z-h)>EPS) return true;
  }
  if (b.x!==x || b.y!==y || !Number.isInteger(a.x) || !Number.isInteger(a.y)
    || Math.abs(a.x-x)!==1 || Math.abs(a.y-y)!==1) return false;
  const horizontal=nav.heights[a.y]?.[x], vertical=nav.heights[y]?.[a.x];
  return !Number.isFinite(horizontal) || !Number.isFinite(vertical)
    || Math.abs(horizontal-a.elevation)>EPS || Math.abs(vertical-a.elevation)>EPS;
}

// Match forced movement for confirmed corpses. A dying or stable creature
// still occupies its square and may get up before the route is executed.
function occupants(ctx,source,scene) {
  const rules=gameRules(ctx);
  return ctx.canvas.tokens.placeables.filter(t=>t!==source && canSeeToken(t) && t.document.parent===scene &&
    !(rules && t.document.actor?.statuses?.has('dead')));
}

export function movementGraph(ctx, turn, flying, safeEdge, preview=false) {
  const { source, scene } = turn, doc = source.document, grid = scene.grid, start = position(source);
  const { size, distance } = grid, full = publicMap(ctx);
  const { sceneX:x,sceneY:y,sceneWidth,sceneHeight } = ctx.canvas.dimensions;
  const center = p => ({ x:p.x+doc.width*size/2, y:p.y+doc.height*size/2, elevation:p.elevation });
  const map = scene.flags?.['fvtt-browser-3d']?.surfaceNavigation;
  if (map?.enabled && ctx.surfaceNavigationSupported === false) fail('地形导航未就绪');
  if (flying && !full) fail('当前视野不能自动搜索空中通路，请用飞行键靠近');
  const nav = full && !flying && readSurfaceNavigation(scene,ctx.canvas.dimensions,ctx.geometryCache);
  const action = flying ? 'fly' : doc.movementAction ?? 'walk';
  if (!flying && !['walk','climb','crawl'].includes(action)) fail('请先确认地面或飞行移动方式');
  if (nav) {
    if (!usesSurfaceMovement(doc,nav)) fail('自由高程下请手动选择站位');
    const support = surfaceSupport(nav,nativeSurfacePosition(nav,start));
    start.levelId = support.levelId;
  }
  const obstacles = occupants(ctx,source,scene)
    .map(t => contactBox(source,t,scene,5,{occupancy:true}));
  const simple = preview && nav && nav.version!==2 && !nav.terrain && !nav.roofs && !nav.underRoofs && !nav.annex;
  const local = p => {
    const q=nativeSurfacePosition(nav,{ x:p.x, y:p.y, elevation:p.elevation, surfaceTarget:p.surfaceTarget,
      width:doc.width, height:doc.height });
    q.levelId=p.levelId;
    return q;
  };
  function edge(a,raw) {
    let b = { x:Math.round(raw.x), y:Math.round(raw.y), elevation:raw.elevation, levelId:raw.levelId, action };
    if (b.x < x || b.y < y || b.x+doc.width*size > x+sceneWidth || b.y+doc.height*size > y+sceneHeight
      || !full && !movementSegmentVisible(ctx,doc,a,b)) return;
    try {
      if (nav) {
        const from=local(a), to=local(b);
        if (simple && impossibleStep(nav,from,to)) return;
        const end = planSurfaceSegment(nav,from,to,{action});
        if (end.action === 'climb' && !(ctx.CONFIG ?? globalThis.CONFIG)?.Token?.movement?.actions?.climb) return;
        b = { ...b, action:end.action, elevation:end.elevation, levelId:end.levelId, linkId:end.linkId, stairId:end.stairId };
      } else if (!flying && a.elevation !== b.elevation) return;
      if (obstacles.length) {
        // Test the swept bounds once per edge. Only nearby bodies need
        // a full 3D segment intersection, including large creatures.
        const scale = distance/size;
        const left = Math.min(a.x,b.x)*scale, right = Math.max(a.x,b.x)*scale;
        const top = Math.min(a.y,b.y)*scale, bottom = Math.max(a.y,b.y)*scale;
        for (const box of obstacles) {
          if (right < box.lo[0] || left > box.hi[0] || bottom < box.lo[1] || top > box.hi[1]) continue;
          if (crossesBody(box,a,b)) return;
        }
      }
      if (flying) {
        if (b.elevation < (scene.flags?.levels?.backgroundElevation ?? scene.flags?.['fvtt-browser-3d']?.groundElevation ?? 0)) return;
        aerialMoveDestination(ctx,doc,b,{movementMode:'fly',origin:a,direct:true});
      } else if (source.checkCollision(center(b),{origin:center(a),type:'move',mode:'any'}) !== false) return;
      if (safeEdge && !safeEdge(a,b)) return;
      return b;
    } catch { return; }
  }

  function* adjacent(p) {
    const dx = (p.x-x)/size-Math.max(0,1-doc.width)/2, dy = (p.y-y)/size-Math.max(0,1-doc.height)/2;
    const near = (n,v) => Math.abs(n-Math.round(n)) < .51/size ? Math.round(n)+v : v < 0 ? Math.floor(n) : Math.ceil(n);
    for (const z of flying ? [0,1,-1] : [0]) {
      for (const [i,j] of directions) {
        yield { x:i ? x+(near(dx,i)+Math.max(0,1-doc.width)/2)*size : p.x,
          y:j ? y+(near(dy,j)+Math.max(0,1-doc.height)/2)*size : p.y,
          elevation:p.elevation+z*distance, levelId:p.levelId };
      }
      if (z) yield { ...p, elevation:p.elevation+z*distance };
    }
    if (nav?.version !== 2) return;
    const q = local(p), col=Math.floor(q.x), row=Math.floor(q.y);
    for (const link of nav.outgoing.get(p.levelId+':'+col+','+row) ?? [])
      yield { x:p.x+(link.to.cell[0]-col)*size, y:p.y+(link.to.cell[1]-row)*size,
        elevation:p.elevation, levelId:link.to.levelId };
    if (!nav.stairs?.length || doc.width>1 || doc.height>1) return;
    const hit = stairAt(nav.stairs,q);
    for (const d of nav.stairs) {
      const at = hit?.d === d ? hit.s : p.levelId === d.lower ? 0 : p.levelId === d.upper ? d.length : null;
      if (at === null) continue;
      const point = s => {
        const v = stairPoint(d,s,q,action);
        return { ...nativeSurfaceWaypoint(nav,v),levelId:v.levelId };
      };
      const entry = point(at);
      if (!hit && !samePosition(entry,p)) {
        if (Math.hypot(entry.x-p.x, entry.y-p.y) < 1.6*size) yield entry;
        continue;
      }
      const cuts = [0,...d.cuts,d.length];
      const lower = cuts.filter(n => n < at-EPS).at(-1), upper = cuts.find(n => n > at+EPS);
      if (lower != null) yield point(Math.max(lower,at-1));
      if (upper != null) yield point(Math.min(upper,at+1));
    }
  }
  return { full, grid, start, adjacent, edge, singleSurface:nav?.version!==2 && !flying && grid.type===1 };
}

export async function planApproach(ctx, turn, weapon, target, { signal = new AbortController().signal,
  check = () => {}, flying = false, maxNodes = flying ? 192 : 768,accept,safeEdge } = {}) {
  const range = attackRange(weapon,turn.source,target,turn.scene);
  if (range.ranged) fail('远程攻击不会自动移动');
  const job=routeToRange(ctx,turn,target,range.max,source=>accept && !accept(source)?{reason:'落地空间不足'}:
    prepareAttack(ctx,{...turn,source},weapon,target),
    {flying,maxNodes,safeEdge});
  const result=await runPreviewSearch(job,{signal,check,yieldTask:ctx.offlineCombat?()=>{}:undefined});
  check();
  return result;
}

// Spells and melee attacks share the same movement graph, threat boundaries,
// budget and occupied boxes. The caller validates the actual action at a goal.
export function* routeToRange(ctx,turn,target,reach,goal,{flying,maxNodes,exactRange,safeEdge,tight=false}) {
  const { source, scene } = turn, doc = source.document;
  if (!ctx.allowMovement || !doc.canUserModify?.(ctx.game.user,'update') || doc.rendered !== true
    || typeof doc.move !== 'function' || typeof source.checkCollision !== 'function') fail('无法使用三维移动，请检查权限和原生棋盘');
  const movementMode = flying ? 'fly' : 'ground';
  const available = readTokenMovementBudget(ctx,doc,{movementMode});
  if (moveProhibited(turn) || !available?.remaining) fail('当前已不能继续移动');
  const graph = movementGraph(ctx,turn,flying,safeEdge,true), threats = threatsFor(ctx,turn);
  // A grid corner can be blocked by a body standing at a fractional
  // coordinate, while a legal place to stand exists alongside it. Probe
  // the adjacent *integer pixels* of these boxes only on a second search.
  // All candidates still pass through the same terrain and swept-body edge.
  if (tight && !flying && graph.full) {
    const {adjacent,grid}=graph,step=grid.size;
    const obstacles=occupants(ctx,source,scene)
      .map(t=>contactBox(source,t,scene,0,{occupancy:true}));
    graph.adjacent=function* (p) {
      yield* adjacent(p);
      for (const b of obstacles) {
        const x=p.x*b.scale,y=p.y*b.scale;
        if (x<b.lo[0]-grid.distance || x>b.hi[0]+grid.distance ||
            y<b.lo[1]-grid.distance || y>b.hi[1]+grid.distance) continue;
        for (const dim of [0,1]) {
          const v=dim?p.y:p.x;
          for (const w of [Math.floor(b.lo[dim]/b.scale+EPS),Math.ceil(b.hi[dim]/b.scale-EPS)]) {
            if (v===w || Math.abs(w-v)>step*1.01) continue;
            yield {x:dim?p.x:w,y:dim?w:p.y,elevation:p.elevation,levelId:p.levelId};
          }
        }
      }
    };
  }
  const box = contactBox(source,target,scene,reach);
  if (exactRange!=null) box.radius=exactRange-scene.grid.distance;
  if (box.radius < 0) fail('触及范围小于场景格距');
  const {points,plan,bounded}=yield* search({ ...graph, flying, maxNodes, box, threats, costOf:movementEdgeCost(ctx,doc),
    goal:p=>goal(projectedToken(source,p)) });
  const budget = evaluatePathBudget(ctx,doc,graph.start,points,{movementMode});
  if (!budget || !Number.isFinite(budget.cost)) fail('无法确认路线费用');
  const risks = crossings(threats, graph.start, points);
  return { ...plan, route:{ start:graph.start, points, movementMode, budget, risks, threats, bounded, full:graph.full },
    ...(budget.clamped ? { reason:'还差 '+Number((budget.cost-budget.remaining).toFixed(2))+' '+budget.units+' 移动力' } : {}) };
}

// A destination on the map is not a creature. Use the same graph and cost
// functions with a point goal, without manufacturing a target document.
export function* routeToPoint(ctx,turn,point,radius,{flying,maxNodes=340,safeEdge}) {
  const graph=movementGraph(ctx,turn,flying,safeEdge,true), {grid}=graph,scale=grid.distance/grid.size;
  const threats=threatsFor(ctx,turn),movementMode=flying?'fly':'ground';
  const xyz=[point.x*scale,point.y*scale,point.elevation];
  const box={lo:xyz,hi:xyz,scale,radius:radius*scale};
  const {points,bounded}=yield* search({...graph,flying,box,threats,maxNodes,
    costOf:movementEdgeCost(ctx,turn.source.document),
    goal:p=>Math.abs(point.elevation-p.elevation)<.001?{}:{reason:'高度不符'}});
  const budget=evaluatePathBudget(ctx,turn.source.document,graph.start,points,{movementMode});
  if (!budget || !Number.isFinite(budget.cost)) fail('无法确认任务路线费用');
  return {start:graph.start,points,movementMode,budget,threats,risks:crossings(threats,graph.start,points),bounded};
}

export function checkApproach(ctx, turn, points, movementMode) {
  const graph = movementGraph(ctx,turn,movementMode === 'fly');
  let from = graph.start;
  for (const p of points) {
    const live = graph.edge(from,p);
    if (!live || !samePosition(live,p) || live.action !== p.action) fail('攻击路线已变化，请重新瞄准');
    from = live;
  }
}
