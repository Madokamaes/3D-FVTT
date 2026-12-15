import * as T from 'three';

// Exact display-only exceptions. Public targets prove selection, never a hit,
// failed save, damage application, poison, freezing or a destroyed object.
const ROUTES = Object.freeze({
  'acid-splash': ['acid', 'blast'], 'acid-arrow': ['acid', 'projectile'],
  'poison-spray': ['poison', 'cone'], 'ray-of-sickness': ['poison', 'projectile'],
  thunderwave: ['thunder', 'blast'], shatter: ['thunder', 'blast'],
  'ice-knife': ['cold', 'projectile'], 'cone-of-cold': ['cold', 'cone']
});
export const ELEMENTAL_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
export function elementalSpellId(event) {
  const id = event?.spellId, route = typeof id === 'string' && Object.hasOwn(ROUTES, id) ? ROUTES[id] : null;
  return route && route[0] === event.effect && route[1] === event.visualVariant ? id : null;
}
export function elementalSpellRejected(event) {
  return !!elementalSpellId(event) && (typeof event.sourceKey !== 'string' || !event.sourceKey.trim()
    || event.spatial === false || event.geometryMasked === true
    || (event.templateId != null && (typeof event.templateId !== 'string' || !event.templateId.trim() || event.area !== true || event.motion !== null))
    || ['sustain', 'ending'].includes(event.lifecycle?.phase));
}
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const TAU = Math.PI * 2;
const DESIGNS = Object.freeze({
  'acid-splash': { tint: 0x697923, hot: 0xe7ef9e, span: .67 },
  'acid-arrow': { tint: 0x758b36, hot: 0xe5efad, span: .60 },
  'poison-spray': { tint: 0x43684f, hot: 0xb5c985, span: .73 },
  'ray-of-sickness': { tint: 0x376955, hot: 0xc5d6a2, span: .49 },
  thunderwave: { tint: 0x708995, hot: 0xe3e9e2, span: .56 },
  shatter: { tint: 0x6b7b8e, hot: 0xecedef, span: .61 },
  'ice-knife': { tint: 0x659db4, hot: 0xe2f4f2, span: .63 },
  'cone-of-cold': { tint: 0x7eafbb, hot: 0xe3edf0, span: .79 }
});

// Geometry evidence only: a public anchor that is one unique apex, two equal
// radial sides and a convex flat/round fan. A square/ray, circle or concavity
// has no inferred direction. No use of spell name, template.t or area.spine().
export function elementalConeAxis(event) {
  if (!event?.templateId || !Array.isArray(event.shape?.points) || !Array.isArray(event.targets?.[0])) return null;
  let p = event.shape.points.map(q => Array.isArray(q) ? q.slice() : [q?.x, q?.z]);
  if (!p.every(q => q.length === 2 && q.every(Number.isFinite))) return null;
  p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 1e-6);
  if (p.length > 2 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 1e-6) p.pop();
  if (p.length < 3 || p.length > 64) return null;
  const origin = [event.targets[0][0], event.targets[0][2]];
  const found = p.map((q, i) => Math.hypot(q[0] - origin[0], q[1] - origin[1]) < 1e-5 ? i : -1).filter(i => i >= 0);
  if (found.length !== 1) return null;
  p = [...p.slice(found[0]), ...p.slice(0, found[0])];
  const r = p.slice(1).map(q => Math.hypot(q[0] - origin[0], q[1] - origin[1]));
  const radius = Math.max(...r);
  if (radius < 1e-5 || radius > 80 || Math.min(...r) < radius * .975) return null;
  let winding = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-8) continue;
    if (winding && Math.sign(cross) !== winding) return null; winding = Math.sign(cross);
  }
  const a = p[1].map((v, i) => (v - origin[i]) / r[0]), b = p.at(-1).map((v, i) => (v - origin[i]) / r.at(-1));
  const cosine = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]));
  const angle = Math.acos(cosine), direction = [a[0] + b[0], a[1] + b[1]], n = Math.hypot(...direction);
  if (angle < .05 || angle > Math.PI * .86 || n < 1e-6) return null;
  direction[0] /= n; direction[1] /= n;
  return { origin, direction, length: p.length === 3 ? radius * Math.cos(angle / 2) : radius, angle };
}

const batch = () => ({ p: [], uv: [], center: [], piece: [], path: [], index: [], grains: 0 });
function vertex(b, p, uv, piece, center, path = -1) {
  b.p.push(...p); b.uv.push(...uv); b.center.push(...center); b.piece.push(piece); b.path.push(path);
}
function facet(b, points, piece, center, uv) {
  const first = b.p.length / 3;
  points.forEach((p, i) => vertex(b, p, uv?.[i] ?? [i / (points.length - 1), i % 2], piece, center));
  for (let i = 1; i < points.length - 1; i++) b.index.push(first, first + i, first + i + 1);
}
function ribbon(b, path, width, segments, piece, center) {
  // Curved thin sheets with actual finite width, never screen-space point halos.
  const first = b.p.length / 3;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, q = path(t), w = width * (.12 + .88 * Math.sin(Math.PI * t));
    vertex(b, [q[0], q[1] - w, q[2]], [t, 0], piece, center);
    vertex(b, [q[0], q[1] + w, q[2]], [t, 1], piece, center);
    if (i) { const j = first + i * 2; b.index.push(j - 2, j - 1, j, j, j - 1, j + 1); }
  }
}
function shard(b, p, size, piece, center, liquid = false) {
  const first = b.p.length / 3;
  if (liquid) {
    // A pinched round teardrop instead of an emissive tetrahedral ice shard.
    const rings = [[-.70, 0], [-.37, .56], [.12, .72], [.86, .35], [1.9, 0]], sides = 8;
    for (let i = 0; i < rings.length; i++) for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU, q = [Math.cos(a) * rings[i][1] * size, rings[i][0] * size, Math.sin(a) * rings[i][1] * size];
      vertex(b, p.map((v, k) => v + q[k]), [j / sides, i / (rings.length - 1)], piece, center);
      if (i) { const x = first + i * sides + j, y = first + i * sides + (j + 1) % sides;
        b.index.push(x - sides, y - sides, x, x, y - sides, y); }
    }
  } else {
    [[-size, -size * .18, 0], [size * .85, size * .3, 0], [size * .3, size * 1.5, size * .15], [0, 0, -size * .22]]
      .forEach((q, i) => { const a = piece * 2.39996, c = Math.cos(a), s = Math.sin(a), stretch = .5 + (piece % 3) * .5;
        const rotated = [q[0] * c - q[1] * s * stretch, q[0] * s + q[1] * c * stretch, q[2] + q[1] * Math.sin(piece * 3.) * .4];
        vertex(b, p.map((v, j) => v + rotated[j]), [i / 3, i % 2], piece, center); });
    b.index.push(first, first + 1, first + 2, first, first + 3, first + 1, first, first + 2, first + 3, first + 1, first + 3, first + 2);
  }
  b.grains++;
}
function geometry(b) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
  g.setAttribute('elUv', new T.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('elCenter', new T.Float32BufferAttribute(b.center, 3));
  g.setAttribute('elPiece', new T.Float32BufferAttribute(b.piece, 1));
  g.setAttribute('elPath', new T.Float32BufferAttribute(b.path, 1));
  g.setIndex(b.index); g.computeVertexNormals(); return g;
}
function shape(body, edge, id, center, economy, scale = 1, auxiliary = false, grains = economy ? 3 : 7) {
  const bodyStart = body.p.length, edgeStart = edge.p.length;
  const n = economy ? 16 : 32, sc = p => p.map(v => v * scale);
  const sheet = (points, piece, bright = false, uv) => facet(bright ? edge : body, points.map(sc), piece, center, uv);
  const line = (path, width, piece, bright = false, steps = n) => ribbon(bright ? edge : body, t => sc(path(t)), width * scale, steps, piece, center);
  if (id === 'acid-splash') {
    // An open, asymmetrically torn crown. No disc, pool, bubble sphere or ring.
    for (let i = 0; i < n; i++) {
      const a = .22 + i / n * 5.25, b = .22 + (i + 1) / n * 5.25;
      const at = (angle, top) => { const r = top ? .58 + .07 * Math.sin(angle * 3) : .23;
        return [Math.cos(angle) * r, top ? .27 + .15 * Math.sin(angle * 3 + .5) + .055 * Math.sin(angle * 7) : -.19, Math.sin(angle) * r * .79]; };
      sheet([at(a, false), at(b, false), at(b, true), at(a, true)], i);
      if (i % 5 !== 1) { const c = at(a, true), d = at(b, true); sheet([c, d, [d[0], d[1] - .028, d[2]], [c[0], c[1] - .025, c[2]]], i, true); }
    }
    line(t => [Math.sin(t * 5) * .10, -.18 + t * .43, Math.cos(t * 5) * .075], .075, 35, false, economy ? 6 : 10);
  } else if (id === 'acid-arrow') {
    if (!auxiliary) {
      sheet([[-.65, -.04, 0], [-.22, .10, .04], [.65, 0, 0], [-.22, -.13, .04], [-.49, -.10, 0], [-.35, -.015, 0]], 0);
      sheet([[-.65, -.04, 0], [-.22, .02, -.11], [.65, 0, 0], [-.22, .10, .04]], 1);
      line(t => [-.30 + t * .92, .027 * Math.sin(t * 3), .03], .018, 0, true);
    } else for (let i = 0; i < 3; i++) line(t => [(i - 1) * .19 + Math.sin(t * 4 + i) * .05, .20 - t * .38, Math.sin(t * 3 + i) * .065], .028, i);
    for (let i = 0; i < 2; i++) line(t => [-.42 - t * .52, (i ? -.07 : .07) + Math.sin(t * 5) * .034, (i - .5) * .045], .012, 4 + i, true);
  } else if (id === 'poison-spray') {
    // Folded gaseous tongues: separated layers taper and tear, never globes.
    for (let j = 0; j < (economy ? 3 : 5); j++) {
      const steps = economy ? 7 : 12;
      for (let i = 0; i < steps; i++) {
        const at = (t, side) => [t * 1.10 - .45, (j - 2) * .11 + Math.sin(t * 4 + j * .5) * .11 + side * (.025 + t * .12),
          Math.sin(t * 3 + j * 1.8) * .16 + side * (.035 + t * .20)];
        const t = i / steps, u = (i + 1) / steps;
        sheet([at(t, -1), at(u, -1), at(u, 1), at(t, 1)], j, false, [[t, 0], [u, 0], [u, 1], [t, 1]]);
      }
    }
    for (let i = 0; i < 2; i++) line(t => [-.25 + t * .77, -.05 + i * .17 + Math.sin(t * 4 + i) * .13, -.03 + Math.sin(t * 5) * .16], .012, i, true);
  } else if (id === 'ray-of-sickness') {
    const count = auxiliary ? 2 : 5;
    for (let i = 0; i < count; i++) for (let j = 0; j < 2; j++) {
      const x = (i - count / 2) * .21;
      line(t => [x + t * .155, (j - .5) * .074 + Math.sin(t * 3 + i) * .02, (j - .5) * .039], j ? .014 : .022, i * 2 + j, j === 1, economy ? 3 : 5);
    }
  } else if (id === 'thunderwave') {
    // Low folded pressure fans have three discontinuities, not sphere shells.
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < n; i++) {
      if (i % Math.floor(n / 3) === 0) continue;
      const a = i / n * TAU, b = (i + 1) / n * TAU, r = .48 + layer * .21;
      const at = (ang, outer) => [Math.cos(ang) * (r + (outer ? .17 : -.055)), -.20 + layer * .062 + (outer ? .025 : .11), Math.sin(ang) * (r + (outer ? .17 : -.055)) * .81];
      const uv = [[a / TAU, 0], [b / TAU, 0], [b / TAU, 1], [a / TAU, 1]];
      sheet([at(a, false), at(b, false), at(b, true), at(a, true)], layer, false, uv);
      if (layer === 1) sheet([at(a, false), at(b, false), at(b, true), at(a, true)], layer, true, uv);
    }
  } else if (id === 'shatter') {
    // Freestanding resonance laminae, vertically offset and broken at their
    // centre. They never derive from scene props, walls or character meshes.
    for (let i = 0; i < (economy ? 5 : 8); i++) {
      const a = i * 2.39996, x = Math.cos(a) * .34, y = Math.sin(a) * .56, z = Math.sin(i * 1.7) * .18;
      const w = .10 + .075 * (.5 + .5 * Math.sin(i * 5.3));
      sheet([[x - w, y - .19, z], [x + w * .8, y - .06, z + .08], [x + w * .55, y + .24, z], [x - .025, y + .33, z - .04]], i);
      sheet([[x - w, y - .185, z + .004], [x + w * .8, y - .058, z + .084], [x + w * .76, y - .038, z + .08]], i, true);
    }
  } else if (id === 'ice-knife') {
    if (!auxiliary) {
      sheet([[-.58, -.12, 0], [-.31, .15, 0], [.68, .02, 0], [-.22, -.11, .025]], 0);
      sheet([[-.31, .15, 0], [-.24, .00, .12], [.68, .02, 0]], 1);
      sheet([[-.58, -.12, 0], [-.24, .00, .12], [.68, .02, 0], [-.22, -.11, .025]], 2);
      sheet([[-.29, .15, .003], [.68, .023, .004], [-.23, .12, .018]], 0, true);
    } else for (let i = 0; i < (economy ? 3 : 5); i++) {
      const a = i * 1.02 + .4, x = Math.cos(a) * .22, y = Math.sin(a) * .22;
      sheet([[x - .075, y - .13, .02], [x + .11, y + .03, .08], [x + .02, y + .19, -.02]], i);
    }
  } else if (id === 'cone-of-cold') {
    // Flat feathered frost and wispy folded pages, no ground ice plantation.
    for (let j = 0; j < (economy ? 3 : 5); j++) {
      const steps = economy ? 5 : 9;
      for (let i = 0; i < steps; i++) {
        const t = i / steps, u = (i + 1) / steps;
        const at = (v, side) => [(v - .5) * 1.27, (j - 2) * .10 + Math.sin(v * 5 + j) * .075,
          (j - 2) * .105 + side * Math.sin(v * Math.PI) * (.11 + j * .012)];
        sheet([at(t, -1), at(u, -1), at(u, 1), at(t, 1)], j, false, [[t, 0], [u, 0], [u, 1], [t, 1]]);
      }
      sheet([[-.44, (j - 2) * .13, (j - 2) * .12], [.51, (j - 2) * .13 + .03, (j - 2) * .12], [-.10, (j - 2) * .13 + .06, (j - 2) * .12 + .055]], j, true);
    }
  }
  if (id === 'shatter') for (const [b, first] of [[body, bodyStart], [edge, edgeStart]]) for (let i = first; i < b.p.length; i += 3) {
    const piece = b.piece[i / 3], angle = Math.sin(piece * 4.71) * .90 + .20, c = Math.cos(angle), s = Math.sin(angle);
    const x = b.p[i], y = b.p[i + 1], z = b.p[i + 2], pitch = Math.sin(piece * 3.7) * .62;
    b.p[i] = x * c - y * s; b.p[i + 1] = (x * s + y * c) * Math.cos(pitch) - z * Math.sin(pitch);
    b.p[i + 2] = (x * s + y * c) * Math.sin(pitch) + z * Math.cos(pitch);
  }
  for (let i = 0; i < grains; i++) {
    const a = .38 + i * 2.39996, r = .28 + (i % 3) * .10;
    shard(edge, sc([Math.cos(a) * r, Math.sin(a) * .26, Math.sin(i * 1.3) * .27]),
      (id.startsWith('acid') ? .037 : id === 'shatter' || id === 'ice-knife' ? .039 : .020) * scale * (.60 + .64 * (.5 + .5 * Math.sin(i * 7.2))), 50 + i, center, id.startsWith('acid'));
  }
}
function nativeSheets(body, id, area, economy) {
  const rows = economy ? 6 : 10, columns = economy ? 6 : 12;
  const layers = id === 'thunderwave' ? 3 : economy ? 2 : 3;
  const {minX, maxX, minZ, maxZ} = area.bounds;
  for (let layer = 0; layer < layers; layer++) for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const at = (u, v) => [minX + (maxX - minX) * u,
      area.center.y + (id === 'thunderwave' ? .12 + layer * .095 : .18 + layer * .22)
        + (id === 'thunderwave' ? .018 : .065) * Math.sin(u * 9 + v * 7 + layer), minZ + (maxZ - minZ) * v];
    const u = col / columns, v = row / rows, w = (col + 1) / columns, z = (row + 1) / rows;
    // Already world-positioned sheets have a zero anchor and bypass local
    // radial deformation. Only bounded vertical corrugation is animated.
    facet(body, [at(u, v), at(w, v), at(w, z), at(u, z)], 80 + layer, [0, 0, 0], [[u, v], [w, v], [w, z], [u, z]]);
  }
}
function orientRange(b, first, direction) {
  const n = Math.hypot(...direction); if (n < 1e-7) return;
  const x = direction.map(v => v / n), s = Math.abs(x[1]) < .9 ? [-x[2], 0, x[0]] : [x[1], -x[0], 0], sn = Math.hypot(...s);
  for (let i = 0; i < 3; i++) s[i] /= sn;
  const up = [s[1] * x[2] - s[2] * x[1], s[2] * x[0] - s[0] * x[2], s[0] * x[1] - s[1] * x[0]];
  for (let i = first; i < b.p.length; i += 3) {
    const a = b.p[i], c = b.p[i + 1], d = b.p[i + 2];
    for (let j = 0; j < 3; j++) b.p[i + j] = x[j] * a + up[j] * c + s[j] * d;
  }
}
function travel(body, edge, id, from, to, economy) {
  const direction = to.map((v, i) => v - from[i]);
  if (Math.hypot(...direction) < 1e-5) return false;
  const bs = body.p.length, es = edge.p.length;
  if (id === 'ray-of-sickness') {
    // Both ribbons follow the same public path. Discontinuous authored widths
    // and a moving reveal distinguish the ray from a wide poison exhalation.
    const length = Math.hypot(...direction), steps = economy ? 18 : 32;
    for (let i = 0; i < 2; i++) {
      const b = i ? edge : body, start = b.path.length;
      ribbon(b, t => [t * length, (i - .5) * .038 + Math.sin(t * 24) * .013, (i - .5) * .025], i ? .014 : .026, steps, i, from);
      for (let j = start; j < b.path.length; j++) b.path[j] = b.uv[j * 2];
    }
  } else {
    shape(body, edge, id, from, economy, id === 'ice-knife' ? .70 : .67, false, 0);
    // The leading tip, not the geometric centre, reaches the public endpoint
    // at .78. Shifting both thin layers prevents an early endpoint crossing.
    let leading = -Infinity;
    for (const [b, first] of [[body, bs], [edge, es]]) for (let i = first; i < b.p.length; i += 3) leading = Math.max(leading, b.p[i]);
    for (const [b, first] of [[body, bs], [edge, es]]) for (let i = first; i < b.p.length; i += 3) b.p[i] -= leading;
  }
  orientRange(body, bs, direction); orientRange(edge, es, direction);
  if (id !== 'ray-of-sickness') for (const [b, start] of [[body, bs], [edge, es]]) for (let i = start / 3; i < b.path.length; i++) {
    // A vector attribute permits all eight public endpoints in one draw.
    b.path[i] = 2;
    b.center[i * 3] = from[0]; b.center[i * 3 + 1] = from[1]; b.center[i * 3 + 2] = from[2];
  }
  for (const [b, start] of [[body, bs], [edge, es]]) {
    if (!b.delta) b.delta = new Array(start).fill(0);
    for (let i = start; i < b.p.length; i += 3) b.delta.push(...direction);
  }
  return true;
}
const MOTION = {
  'acid-splash': 'q.xz*=.55+1.10*rise-.36*late;q.y*=.64+.65*rise;q.y-=late*.31;q.x+=sin(piece*1.7+u*8.)*.026*rise;',
  'acid-arrow': 'if(aux>.5){q.y-=u*.26;q.x*=1.+u*.12;}else{q.y+=sin(q.x*5.+u*9.)*.018;q.x*=1.-late*.28;}',
  'poison-spray': 'q.x*=.64+u*.9;q.y+=sin(q.x*4.+piece+u*7.)*.065*rise;q.z*=.74+u*.70;',
  'ray-of-sickness': 'q.y+=sin(q.x*10.+piece+u*13.)*.008;q.x*=1.+u*.16;',
  thunderwave: 'q.xz*=.46+rise*1.42;q.y*=1.-u*.45;',
  shatter: 'q.xy*=1.06-.38*smoothstep(0.,.08,u)+.94*smoothstep(.08,.34,u);q.z+=sin(piece*2.4)*rise*.46;q.y-=late*.20;',
  'ice-knife': 'if(aux>.5){q.xy*=.50+rise*1.24;q.z+=sin(piece*2.2)*rise*.20;q.y-=late*.20;}else{q.x*=.44+.68*smoothstep(0.,.26,u);q.y*=.55+.48*smoothstep(0.,.25,u);q.z+=sin(piece*2.+u*6.)*.027;}',
  'cone-of-cold': 'q.x*=.73+u*.56;q.y+=sin(q.x*4.+piece+u*4.)*.036;q.z*=.7+u*.54;'
};
function surface(k, id, name, b, { start = .1, span = .65, alpha = .8, bright = false, clip = false, auxiliary = false, projectile = false, axis = null, pressure = null, impact = start } = {}) {
  if (!b.p.length) return null;
  const d = DESIGNS[id], g = geometry(b);
  g.setAttribute('elDelta', new T.Float32BufferAttribute(b.delta ?? new Array(b.p.length).fill(0), 3));
  const mesh = k.mesh(name, g, { style: bright ? 'energy' : 'liquid', color: d.tint, hot: d.hot, alpha, clip });
  mesh.frustumCulled = false; mesh.material.forceSinglePass = true;
  mesh.userData.elementalGrains = b.grains; mesh.userData.transient = true;
  if (bright) mesh.renderOrder = 1;
  const m = mesh.material;
  const clock = `float u=clamp((age-${impact.toFixed(4)})/${span.toFixed(4)},0.,1.);float rise=smoothstep(0.,.34,u);float late=smoothstep(.34,1.,u);float aux=${auxiliary ? '1.' : '0.'};`;
  m.vertexShader = 'attribute vec2 elUv;attribute vec3 elCenter;attribute float elPiece;attribute float elPath;attribute vec3 elDelta;varying vec2 eUv;varying float piece;varying float pathU;uniform float age;\n' + m.vertexShader
    .replace('void main(){', 'void main(){eUv=elUv;piece=elPiece;pathU=elPath;')
    .replace('localP=q.xyz;', `${clock}
      ${projectile ? `float front=clamp((age-.18)/.60,0.,1.);if(elPath>1.)q.xyz+=elDelta*front;` : `if(piece<80.){${MOTION[id]}}else q.y+=sin(eUv.x*9.+eUv.y*7.+age*4.+piece)*.024;`}
      ${!projectile ? 'if(piece>=50.&&piece<80.){q.xyz*=.55+rise*1.40;q.y-=late*.26;}' : ''}
      q.xyz+=elCenter;localP=q.xyz;`);
  const ray = projectile && id === 'ray-of-sickness';
  const mist = id === 'poison-spray' || id === 'cone-of-cold';
  const pressureCode = pressure ? `float radial=distance(worldP.xz,vec2(${pressure.origin[0].toFixed(5)},${pressure.origin[1].toFixed(5)}))/${pressure.radius.toFixed(5)};float wave=exp(-pow((radial-(.07+u*1.8-(piece-80.)*.10))/.13,2.));a*=wave*(.36+.64*smoothstep(.18,.63,n));c=mix(tint,hot,wave*.38);` : '';
  const axisCode = axis ? `float along=dot(worldP.xz-vec2(${axis.origin[0].toFixed(5)},${axis.origin[1].toFixed(5)}),vec2(${axis.direction[0].toFixed(7)},${axis.direction[1].toFixed(7)}))/${axis.length.toFixed(5)};a*=1.-smoothstep(u*1.55+.04,u*1.55+.18,along);` : '';
  m.fragmentShader = 'varying vec2 eUv;varying float piece;varying float pathU;\n' + m.fragmentShader.slice(0, m.fragmentShader.indexOf('void main(){')) + `
void main(){if(!permitted(worldP))discard;${clock}
  float n=texture2D(flowTex,vec2(eUv.x*3.6+seed,eUv.y*1.9-age*.24)).r;
  float fine=texture2D(flowTex,vec2(eUv.x*11.+seed,eUv.y*3.+age*.12)).r;
  float face=abs(dot(normalize(normalV),normalize(viewV)));
  float facetLight=.38+.62*abs(dot(normalize(normalV),normalize(vec3(.2,.85,.5))));
  float edge=pow(1.-face,2.);float thread=pow(.5+.5*cos(eUv.y*6.28318),9.);
  vec3 c=mix(tint,hot,${bright ? '.81' : '.12+facetLight*.23+thread*.11'});
  float a=opacity*${bright ? '(.60+.40*n)' : mist ? '(.27+.62*smoothstep(.19,.70,n))' : '(.40+.30*facetLight+.30*edge)'};
  ${mist && !bright ? 'a*=pow(max(0.,sin(eUv.y*3.14159)),.38)*smoothstep(.08,.30,n)*(.72+.28*fine);' : ''}
  ${id === 'acid-splash' && !bright ? 'a*=.45+.45*n;c=mix(tint*.52,hot,n*n*.39+edge*.15);' : ''}
  ${id === 'shatter' && !bright ? 'a*=.17;c=mix(tint,hot,facetLight*.27+fine*.13);' : ''}
  ${id === 'thunderwave' ? 'if(piece<50.){a*=pow(max(0.,sin(eUv.y*3.14159)),1.15)*(.17+.27*n)*(1.-u*.5);c=mix(tint,hot,.22+fine*.15);}' : ''}
  ${ray ? `float front=clamp((age-.18)/.60,0.,1.);if(pathU>front||pathU<front-.44)discard;float head=1.-smoothstep(.02,.15,front-pathU);a*=smoothstep(.18,.38,abs(sin(pathU*32.+piece*1.8)))*(.38+.62*head);c=mix(c,hot,head*.7);` : ''}
  ${!projectile ? `if(piece>=50.&&piece<80.){a*=smoothstep(0.,.035,u)*${id.startsWith('acid') ? '.56' : '.64'};c=mix(tint,hot,${id.startsWith('acid') ? '.40' : '.65'});}` : ''}
  ${pressureCode}
  ${axisCode}
  a*=1.-smoothstep(.57,.99,u);if(a<.006)discard;gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
  m.needsUpdate = true;
  k.updates.push(age => {
    const e = smooth((age - start) / (projectile ? .025 : .014)) * (1 - smooth((age - impact - span * .63) / (span * .37)));
    mesh.visible = e > .001 && (!projectile || age < .78); m.opacity = alpha * e;
  });
  return mesh;
}
function layers(k, id, name, body, edge, options = {}) {
  surface(k, id, `${name}-body`, body, options);
  surface(k, id, `${name}-edge-grains`, edge, { ...options, bright: true, alpha: (options.alpha ?? .8) * .74 });
}
export function buildElementalSpellVisual(k) {
  const id = elementalSpellId(k.event); if (!id) return false;
  k.root.userData.elementalSpell = id; k.root.userData.presentationOnly = true;
  k.root.userData.persistentPolicy = 'reject-no-proved-sustained-body';
  if (elementalSpellRejected(k.event)) return true;
  const e = k.event, area = k.area, realArea = !!(e.templateId && area), impact = k.timing.impact;
  const auxiliary = (id === 'acid-arrow' && (!!e.damageOnly || e.attack !== true))
    || (['ray-of-sickness', 'ice-knife'].includes(id) && (e.attack !== true || !!e.damageOnly));
  k.duration = Math.max(1.10, impact + DESIGNS[id].span + .05);
  if (realArea) {
    const body = batch(), edge = batch(), axis = ['cone-of-cold', 'poison-spray'].includes(id) ? elementalConeAxis(e) : null;
    let pressure = null;
    if (id === 'thunderwave') {
      const radius = Math.max(.06, Math.max(...area.points.map(p => Math.hypot(p[0] - area.center.x, p[1] - area.center.z))));
      nativeSheets(body, id, area, k.economy); pressure = { origin: [area.center.x, area.center.z], radius };
    } else {
      if (['poison-spray', 'cone-of-cold'].includes(id)) nativeSheets(body, id, area, k.economy);
      const points = area.sample(id === 'shatter' ? (k.economy ? 4 : 7) : (k.economy ? 5 : 9)), scale = Math.max(.10, Math.min(1.30, Math.sqrt((area.bounds.maxX - area.bounds.minX) * (area.bounds.maxZ - area.bounds.minZ)) * .36));
      for (const p of points) {
        const bs = body.p.length, es = edge.p.length;
        const variation = .79 + .21 * (.5 + .5 * Math.sin(p.x * 4.7 + p.z * 9.1));
        shape(body, edge, id, [p.x, p.y + (id === 'shatter' ? .83 : id === 'acid-splash' ? .38 + variation * .13 : .53), p.z], k.economy, scale * variation,
          auxiliary || ['acid-arrow', 'ray-of-sickness', 'ice-knife'].includes(id), k.economy ? 2 : 5);
        if (axis) { const dir = [axis.direction[0], 0, axis.direction[1]]; orientRange(body, bs, dir); orientRange(edge, es, dir); }
        else if (id === 'acid-splash' || id === 'shatter') { const a = p.x * 2.31 + p.z * 3.13, dir = [Math.cos(a), 0, Math.sin(a)]; orientRange(body, bs, dir); orientRange(edge, es, dir); }
      }
    }
    k.root.userData.nativeConeAxis = axis;
    layers(k, id, 'elemental-native-contact-fragments', body, edge,
      { start: impact, impact, span: DESIGNS[id].span, clip: true, auxiliary: true, axis, pressure, alpha: id === 'shatter' ? .90 : .80 });
    return true;
  }
  const sourceBody = batch(), sourceEdge = batch();
  shape(sourceBody, sourceEdge, id, [k.source.x - .47, k.source.y + .19, k.source.z + .29], k.economy,
    id === 'thunderwave' ? .37 : ['cone-of-cold', 'poison-spray'].includes(id) ? .78 : id === 'ice-knife' ? .65 : .56, auxiliary, k.economy ? 1 : 3);
  layers(k, id, 'elemental-source-casting', sourceBody, sourceEdge, { start: .10, impact: .10, span: .61, auxiliary, alpha: .72 });
  if (e.area || e.templateId) return true; // Usage may be waiting for its real native footprint.
  const body = batch(), edge = batch(), travelBody = batch(), travelEdge = batch(), seen = new Set(); let recipients = 0;
  for (let i = 0; i < k.targets.length; i++) {
    const key = e.targetKeys?.[i]; if (typeof key !== 'string' || !key.trim() || seen.has(key)) continue;
    seen.add(key); recipients++;
    const p = k.targets[i], center = [p.x - .12, p.y + (id === 'thunderwave' ? .30 : .95), p.z + .20];
    const bs = body.p.length, es = edge.p.length;
    // Every destination motif is a short ornament, never a rules-sized circle.
    shape(body, edge, id, center, k.economy,
      id === 'ice-knife' ? .61 : id === 'ray-of-sickness' ? .65 : id === 'cone-of-cold' ? .66 : 1,
      auxiliary || ['acid-arrow', 'ray-of-sickness', 'ice-knife'].includes(id), k.economy ? 3 : 8);
    if (id === 'poison-spray') { const dir = center.map((v, j) => v - k.source.toArray()[j]); orientRange(body, bs, dir); orientRange(edge, es, dir); }
    if (['acid-arrow', 'ray-of-sickness', 'ice-knife'].includes(id) && !auxiliary)
      travel(travelBody, travelEdge, id, k.source.toArray(), [p.x, p.y + .85, p.z], k.economy);
  }
  k.root.userData.elementalRecipients = recipients;
  layers(k, id, 'elemental-target-contact-fragments', body, edge,
    { start: impact, impact, span: DESIGNS[id].span, auxiliary: true, alpha: id === 'shatter' ? .90 : .80 });
  layers(k, id, 'elemental-travel-core', travelBody, travelEdge,
    { start: .18, impact: .18, span: .78, projectile: true, alpha: .90 });
  return true;
}
