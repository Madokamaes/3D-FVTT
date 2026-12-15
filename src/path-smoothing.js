// Waypoints describe incoming edges. A link pins both of its landings.
export function smoothSurfacePath(start, rawPath, canDirect) {
  const job = pullSegments(start,rawPath,canDirect);
  let step;
  do { step = job.next(); } while (!step.done);
  return step.value;
}

function* pullSegments(start, rawPath, canDirect, graded = false) {
  const result = [];
  let from = start;
  for (let i = 0; i < rawPath.length;) {
    const first = rawPath[i];
    let last = i;
    if (first.linkId == null && (graded || first.elevation === from.elevation)
      && (from.levelId == null || from.levelId === first.levelId)) {
      // A graded shortcut must still pass the full sweep and native wall
      // check. Bound lookahead on hills where slope breaks are frequent.
      let sloped = first.elevation !== from.elevation;
      while (last + 1 < rawPath.length) {
        const next = rawPath[last + 1];
        if (next.linkId != null || next.action !== first.action || next.levelId !== first.levelId
          || (!graded && next.elevation !== first.elevation)) break;
        sloped ||= next.elevation !== first.elevation;
        if (sloped && last - i >= 11) break;
        last++;
      }
      while (last > i && !canDirect(from, rawPath[last])) {
        last--;
        yield;
      }
    }
    from = rawPath[last];
    result.push(from);
    i = last + 1;
  }
  return result;
}

// isReachable checks the entire prefix from start, including the footprint.
// Callers with masked geometry must never pass a collision oracle here.
export function findNearestReachablePoint(start, target, isReachable, { steps = 20 } = {}) {
  if (isReachable(target)) return target;
  if (!isReachable(start)) return null;
  let lo = 0, hi = 1, best = start;
  for (let i = 0; i < Math.min(48, steps); i++) {
    const t = (lo + hi) / 2;
    const point = { ...target, x: start.x + (target.x - start.x) * t, y: start.y + (target.y - start.y) * t };
    if (Number.isFinite(target.elevation)) point.elevation = start.elevation + (target.elevation - start.elevation) * t;
    if (isReachable(point)) { lo = t; best = point; }
    else hi = t;
  }
  return best;
}

function neighbors(point, position) {
  const offset = size => size < 1 ? (1 - size) / 2 : 0;
  const x = point.x - offset(point.width), y = point.y - offset(point.height);
  const result = [];
  for (const col of new Set([Math.floor(x), Math.ceil(x)])) {
    for (const row of new Set([Math.floor(y), Math.ceil(y)])) {
      const candidate = position(point.levelId, col, row);
      if (candidate) result.push(candidate);
    }
  }
  return result;
}

// Multi-source A*: the four fractional entry/exit edges carry their actual
// costs. At a legal exit the straight-line heuristic equals its final edge.
export function* searchNavigationNodes(nav, start, finish, direct, support, maxExpanded) {
  const positions = new Map();
  const position = (levelId, x, y) => {
    const id = `${levelId}:${x},${y}`;
    if (positions.has(id)) return positions.get(id);
    const p = { ...start, levelId, x: x + Math.max(0, 1-start.width)/2, y: y + Math.max(0, 1-start.height)/2 };
    // Only cache support on the immutable authored grid for this search.
    // Native wall, door and token collision checks still run on every candidate edge.
    try { p.elevation = support(nav,p).elevation; positions.set(id, p); return p; }
    catch { positions.set(id, null); return null; }
  };
  const key = p => `${p.levelId}:${Math.floor(p.x)},${Math.floor(p.y)}`;
  const distance = (a,b) => Math.hypot((a.x-b.x)*nav.distance,(a.y-b.y)*nav.distance,a.elevation-b.elevation);
  const exits = new Map(), landings = [];
  for (const p of neighbors(finish, position)) {
    const edge = direct(p, finish);
    if (edge) { exits.set(key(p), edge); landings.push({p, last:distance(p,finish)}); }
  }
  // The planar lower bound for eight-way grid edges is octile distance.
  // A fractional final edge has its own cost. Long inter-floor connections
  // can bypass lattice edges, so retain the straight bound for those maps.
  function remaining(p) {
    if (nav.outgoing?.size) return distance(p,finish);
    let best = Infinity;
    for (const { p:q, last } of landings) {
      const dx=Math.abs(p.x-q.x), dy=Math.abs(p.y-q.y);
      const horizontal = (Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy))*nav.distance;
      best = Math.min(best,Math.hypot(horizontal,p.elevation-q.elevation)+last);
    }
    return best;
  }
  const heap = [], records = new Map();
  function offer(p, edge, previous, g) {
    const id = key(p);
    if (records.has(id) && records.get(id).g <= g) return;
    const node = {p, edge, previous, g, f:g + remaining(p)};
    records.set(id,node);
    let i = heap.length;
    heap.push(node);
    while (i > 0) {
      const parent = (i-1) >> 1;
      if (heap[parent].f <= node.f) break;
      heap[i] = heap[parent]; i = parent;
    }
    heap[i] = node;
  }
  function pop() {
    const top = heap[0], tail = heap.pop();
    if (!heap.length) return top;
    let i = 0;
    while (2*i+1 < heap.length) {
      let child = 2*i+1;
      if (child+1 < heap.length && heap[child+1].f < heap[child].f) child++;
      if (tail.f <= heap[child].f) break;
      heap[i] = heap[child]; i = child;
    }
    heap[i] = tail;
    return top;
  }
  for (const p of neighbors(start,position)) {
    const edge = direct(start,p);
    if (edge) offer(p,edge,null,distance(start,p));
  }
  let expanded = 0;
  while (exits.size && heap.length && expanded < maxExpanded) {
    const current = pop(), id = key(current.p);
    if (records.get(id) !== current) continue;
    expanded++;
    yield;
    if (exits.has(id)) {
      const raw = [exits.get(id)];
      for (let n = current; n; n = n.previous) raw.push(n.edge);
      raw.reverse();
      return yield* pullSegments(start,raw.filter((p,i) => distance(i ? raw[i-1] : start,p) > 0),direct,!!nav.terrain);
    }
    const x = Math.floor(current.p.x), y = Math.floor(current.p.y);
    const visit = (level, col, row) => {
      const p = position(level,col,row);
      if (!p) return;
      const cost = current.g + distance(current.p,p);
      if (records.get(key(p))?.g <= cost) return;
      const edge = direct(current.p,p);
      if (edge) offer(p,edge,current,cost);
    };
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) visit(current.p.levelId,x+dx,y+dy);
    for (const link of nav.outgoing?.get(id) ?? []) visit(link.to.levelId,...link.to.cell);
  }
  throw new Error('没有找到通过站立面、楼梯与原生墙体的路线');
}
