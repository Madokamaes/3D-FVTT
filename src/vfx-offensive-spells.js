import * as T from 'three';

// Eight exact, presentation-only exceptions. Public endpoints are selections,
// never evidence of a hit, failed save, damage application or life transfer.
const ROUTES = Object.freeze({
  'shocking-grasp': ['lightning', 'contact'],
  'witch-bolt': ['lightning', 'tether'],
  'lightning-bolt': ['lightning', 'beam'],
  'scorching-ray': ['fire', 'beam'],
  'chill-touch': ['necrotic', 'contact'],
  'inflict-wounds': ['necrotic', 'contact'],
  'toll-the-dead': ['necrotic', 'rune'],
  'vampiric-touch': ['necrotic', 'contact']
});
export const OFFENSIVE_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
export function offensiveSpellId(event) {
  const id = event?.spellId;
  const route = typeof id === 'string' && Object.hasOwn(ROUTES, id) ? ROUTES[id] : null;
  return route && route[0] === event.effect && route[1] === event.visualVariant ? id : null;
}
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const DESIGNS = Object.freeze({
  'shocking-grasp': { color: 0x547ed0, hot: 0xf0f5ff, span: .58 },
  'witch-bolt': { color: 0x6856ae, hot: 0xc1d6ff, span: .92 },
  'lightning-bolt': { color: 0x476caa, hot: 0xe4f0ff, span: .67 },
  'scorching-ray': { color: 0xcc4719, hot: 0xffe9a9, span: .96 },
  'chill-touch': { color: 0x53676e, hot: 0xcbd2c4, span: .94 },
  'inflict-wounds': { color: 0x15111f, hot: 0xa39aaa, span: .76 },
  'toll-the-dead': { color: 0x575149, hot: 0xc4b8a1, span: 1.15 },
  'vampiric-touch': { color: 0x572234, hot: 0xce8973, span: .92 }
});

// The native projection exposes points, not template.t. Accept only an actual
// template with a near-rectangular four-point footprint. A same-shaped rect is
// indistinguishable from a ray here; no range, mouse or target-based guess.
export function offensiveRayAxis(event) {
  if (!event?.area || typeof event.templateId !== 'string' || !event.templateId.trim() || !Array.isArray(event.shape?.points)
      || event.shape.points.length !== 4) return null;
  const p = event.shape.points.map(v => Array.isArray(v) ? v : [v?.x, v?.z]);
  if (!p.every(v => v.length === 2 && v.every(n => Number.isFinite(n) && Math.abs(n) < 1e6))) return null;
  const edge = p.map((a, i) => [p[(i + 1) % 4][0] - a[0], p[(i + 1) % 4][1] - a[1]]);
  const length = edge.map(v => Math.hypot(...v));
  if (length.some(n => n < 1e-5 || n > 80)) return null;
  for (let i = 0; i < 4; i++) {
    const a = edge[i], b = edge[(i + 1) % 4], other = edge[(i + 2) % 4];
    if (Math.abs(a[0] * b[0] + a[1] * b[1]) > length[i] * length[(i + 1) % 4] * .015) return null;
    if (Math.hypot(a[0] + other[0], a[1] + other[1]) > length[i] * .015) return null;
  }
  if (Math.max(length[0], length[1]) / Math.min(length[0], length[1]) < 1.25) return null;
  const i = length[0] <= length[1] ? 0 : 1;
  const mid = j => [(p[j][0] + p[(j + 1) % 4][0]) / 2, (p[j][1] + p[(j + 1) % 4][1]) / 2];
  const a = mid(i), b = mid((i + 2) % 4), width = (length[i] + length[(i + 2) % 4]) / 2;
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) return null;
  // Orient from the endpoint closest to the public source, never stretch it.
  const s = event.source;
  if (Array.isArray(s) && Math.hypot(b[0] - s[0], b[1] - s[2]) < Math.hypot(a[0] - s[0], a[1] - s[2])) return { a: b, b: a, width };
  return { a, b, width };
}
export function offensiveSpellRejected(event) {
  const id = offensiveSpellId(event);
  if (!id) return false;
  if (event.spatial === false || event.geometryMasked === true) return true;
  if (['sustain', 'ending'].includes(event.lifecycle?.phase) && !['witch-bolt', 'vampiric-touch', 'chill-touch'].includes(id)) return true;
  if (id !== 'lightning-bolt') return !!(event.area || event.templateId);
  return !!(event.templateId && !offensiveRayAxis(event));
}

// All recipients share these immutable indexed layers. No TubeGeometry per
// recipient, per-frame allocations, new texture, light or model transforms.
const batch = () => ({ p: [], uv: [], travel: [], piece: [], anchors: [], indices: [] });
function vertex(b, p, uv, piece, anchor) {
  b.p.push(...p); b.uv.push(...uv); b.travel.push(-1); b.piece.push(piece); b.anchors.push(...anchor);
}
function basis(dx, dy, dz) {
  const n = Math.hypot(dx, dy, dz);
  if (n < 1e-8) return [[1, 0, 0], [0, 0, 1]];
  dx /= n; dy /= n; dz /= n;
  // Cross with the least parallel reference, including vertical and zero paths.
  const side = Math.abs(dy) < .9 ? [-dz, 0, dx] : [dy, -dx, 0];
  const l = Math.hypot(...side); for (let i = 0; i < 3; i++) side[i] /= l;
  return [side, [dy * side[2] - dz * side[1], dz * side[0] - dx * side[2], dx * side[1] - dy * side[0]]];
}
function tube(b, path, radius, steps, sides, piece, anchor) {
  const base = b.p.length / 3;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = path(t), lo = path(Math.max(0, t - .001)), hi = path(Math.min(1, t + .001));
    const [a, c] = basis(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    const r = radius * (.32 + .68 * Math.sin(Math.PI * t));
    for (let j = 0; j < sides; j++) {
      const angle = j / sides * TAU, x = Math.cos(angle) * r, y = Math.sin(angle) * r;
      vertex(b, p.map((v, k) => v + a[k] * x + c[k] * y), [t, j / sides], piece, anchor);
      if (i) { const n = base + i * sides + j, next = base + i * sides + (j + 1) % sides;
        // Outward winding: tangent x circumferential tangent points inward.
        b.indices.push(n - sides, next - sides, n, n, next - sides, next); }
    }
  }
}
function stroke(b, points, radius, steps, sides, piece, anchor) {
  tube(b, t => { const u = t * (points.length - 1), i = Math.min(points.length - 2, Math.floor(u)), v = u - i;
    return points[i].map((n, j) => n + (points[i + 1][j] - n) * v); }, radius, steps, sides, piece, anchor);
}
function facet(b, corners, piece, anchor) {
  const base = b.p.length / 3;
  corners.forEach((p, i) => vertex(b, p, [i / Math.max(1, corners.length - 1), i % 2], piece, anchor));
  for (let i = 1; i < corners.length - 1; i++) b.indices.push(base, base + i, base + i + 1);
}
function grain(b, p, size, piece, anchor) {
  const base = b.p.length / 3;
  [[0, size, 0], [-size * .6, -size * .45, size * .5], [size * .65, -size * .45, size * .4], [0, -size * .4, -size * .6]]
    .forEach((v, i) => vertex(b, v.map((n, j) => n + p[j]), [i / 3, .25], piece, anchor));
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 3, base + 1, base + 1, base + 3, base + 2);
}
function geometry(b) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
  g.setAttribute('offUv', new T.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('offPiece', new T.Float32BufferAttribute(b.piece, 1));
  g.setAttribute('offTravel', new T.Float32BufferAttribute(b.travel, 1));
  g.setAttribute('offAnchor', new T.Float32BufferAttribute(b.anchors, 3));
  g.setIndex(b.indices); g.computeVertexNormals(); return g;
}
function shape(core, glow, id, anchor, small, scale = 1) {
  const sides = small ? 4 : 5, steps = small ? 5 : 10;
  const scaled = points => points.map(p => p.map(v => v * scale));
  const line = (points, radius, piece, bright = false) => stroke(bright ? glow : core, scaled(points), radius * scale, steps, sides, piece, anchor);
  const curve = (path, radius, piece, bright = false, count = steps) => tube(bright ? glow : core, t => path(t).map(v => v * scale), radius * scale, count, sides, piece, anchor);
  if (id === 'shocking-grasp') {
    const arcs = [
      [[-.55, .17, .09], [-.30, .30, .15], [-.17, .10, .23], [.02, .32, .10], [.21, .22, .18]],
      [[-.28, -.12, .05], [-.12, -.02, .18], [.08, -.17, .24], [.23, .09, .10], [.51, -.03, .16]],
      [[-.38, .43, -.09], [-.10, .49, .10], [.03, .36, .17], [.34, .48, .04]]
    ];
    arcs.forEach((p, i) => { line(p, .049, i); line(p, .019, i, true); });
    for (let i = 0; i < (small ? 2 : 4); i++) line([[.10 - i * .17, .28, .16], [.19 - i * .17, .42 + (i % 2) * .12, .20]], .012, 4 + i, true);
  } else if (id === 'witch-bolt') {
    for (let i = 0; i < 2; i++) curve(t => [(t - .5) * .79, .13 + (i ? -.17 : .18) * Math.sin(t * 4.8) + i * .09, .12 + Math.cos(t * 5 + i) * .14], .045, i);
    line([[-.20, .08, .04], [-.06, .22, .17], [.09, .12, .18]], .016, 2, true);
  } else if (id === 'lightning-bolt') {
    line([[-.15, -.23, .05], [.06, -.03, .17], [-.07, .19, .08], [.12, .45, .03]], .065, 0);
    line([[-.08, .10, .11], [-.37, .29, .01], [-.25, .37, .09]], .022, 1, true);
    line([[.02, .15, .15], [.29, .27, .18]], .025, 2, true);
  } else if (id === 'scorching-ray') {
    for (let i = 0; i < 3; i++) curve(t => [(i - 1) * .14 + Math.sin(t * 4 + i) * .08, t * .64 - .16, Math.cos(t * 5 + i) * .10], .072 - i * .009, i);
    curve(t => [Math.sin(t * 4) * .06, t * .48 - .12, .06], .019, 1, true);
  } else if (id === 'chill-touch') {
    for (let i = 0; i < (small ? 3 : 4); i++) {
      const x = (i - 1.5) * .24;
      const path = t => [x + .10 * Math.sin(t * 3.2 + i * .35), -.20 + t * .83 + (i % 2) * .09, .10 + Math.sin(t * 2.7) * .28];
      // A deliberate knuckle break, not a complete skeleton or extracted soul.
      for (const [lo, hi] of [[0, .43], [.54, .92]]) {
        curve(t => path(lo + (hi - lo) * t), .057, i, false, small ? 3 : 7);
        curve(t => { const p = path(lo + (hi - lo) * t); p[0] -= .016; p[2] += .045; return p; }, .012, i, true, small ? 3 : 7);
      }
    }
  } else if (id === 'inflict-wounds') {
    for (let i = 0; i < (small ? 4 : 6); i++) {
      const a = i * TAU / 6 + .24, c = Math.cos(a), s = Math.sin(a), r = .49 + (i % 2) * .11;
      const p = [[c * r - s * .08, s * r + c * .08, .03], [c * .12 - s * .10, s * .12 + c * .10, .18],
        [c * .04, s * .04, .21], [c * .26 + s * .07, s * .26 - c * .07, .16], [c * r + s * .035, s * r - c * .035, .06]];
      facet(core, scaled(p), i, anchor);
      line([p[0], p[1], p[2]], .011, i, true);
      if (!small) facet(core, scaled([p[0], [p[0][0], p[0][1], -.06], p[2]]), i, anchor);
    }
  } else if (id === 'toll-the-dead') {
    // Broken, hollow bell mouth: flared lower lip, detached ribs and small crown.
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + .18;
      curve(t => { const angle = a + t * 1.52; return [Math.cos(angle) * .55, -.24 + Math.sin(angle) * .10, Math.sin(angle) * .34]; }, .058, i);
      curve(t => { const angle = a + t * 1.48; return [Math.cos(angle) * .56, -.26 + Math.sin(angle) * .10, Math.sin(angle) * .35]; }, .016, i, true);
      const columns = small ? 4 : 8, rows = small ? 3 : 4;
      for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
        const shell = (u, v) => { const angle = a + .08 + u * 1.35, r = .17 + .39 * v * v;
          return [Math.cos(angle) * r, .62 - v * .84, Math.sin(angle) * r * .75]; };
        facet(core, scaled([shell(col / columns, row / rows), shell((col + 1) / columns, row / rows),
          shell((col + 1) / columns, (row + 1) / rows), shell(col / columns, (row + 1) / rows)]), 12 + i, anchor);
      }
    }
    curve(t => { const a = t * 4.3 + .28; return [Math.cos(a) * .21, .64 + Math.sin(a) * .055, Math.sin(a) * .15]; }, .033, 6);
    for (let i = 0; i < 2; i++) curve(t => { const a = (t - .5) * 1.28; return [(i ? 1 : -1) * (.68 + Math.cos(a) * .10), -.12 + Math.sin(a) * .54, .10 + Math.cos(a) * .12]; }, .018, 8 + i, true);
  } else if (id === 'vampiric-touch') {
    for (let i = 0; i < (small ? 3 : 4); i++) {
      const a = i * TAU / 4 + .35;
      const path = t => { const r = .64 * (1 - t) + .10; return [Math.cos(a + t * .42) * r, Math.sin(a + t * .42) * r, .03 + Math.sin(t * Math.PI) * .30]; };
      for (let j = 0; j < (small ? 3 : 6); j++) {
        const t = j / (small ? 3 : 6), u = (j + 1) / (small ? 3 : 6), p = path(t), q = path(u);
        const r = [.12 * Math.sin(Math.PI * t), -.07 * Math.sin(Math.PI * t), -.10];
        facet(core, scaled([p, q, q.map((v, k) => v + r[k]), p.map((v, k) => v + r[k])]), i, anchor);
      }
      curve(path, .022, i, true);
    }
  }
  const fragments = small ? 2 : 5;
  for (let i = 0; i < fragments; i++) {
    const a = i * 2.39996 + .4;
    grain(glow, [Math.cos(a) * .44 * scale, (.12 + Math.sin(a) * .42) * scale, (.08 + (i % 3) * .07) * scale], .027 * scale, 20 + i, anchor);
  }
}

function beam(core, glow, id, from, to, economy, width = 1) {
  const d = to.map((v, i) => v - from[i]), length = Math.hypot(...d), [side, up] = basis(...d);
  if (length < 1e-6) { shape(core, glow, id, to, economy, .48); return; }
  const coreStart = core.travel.length, glowStart = glow.travel.length;
  const steps = economy ? 12 : 25, sides = economy ? 4 : 6;
  const at = (t, x = 0, y = 0) => d.map((v, i) => v * t + side[i] * x + up[i] * y);
  if (id === 'witch-bolt') {
    for (let i = 0; i < 2; i++) {
      const path = t => at(t, Math.sin(t * (i ? 23 : 17) + i) * Math.sin(t * 7 + i) * .115, Math.sin(t * 29 + i * 2) * .054);
      tube(core, path, i ? .024 : .037, steps, sides, i, from);
      tube(glow, path, .021, steps, sides, i, from);
    }
  } else if (id === 'scorching-ray') {
    // One heatfront per unique endpoint. Its co-axial shell is material depth,
    // not a claim about per-ray allocation or the level of the actual cast.
    tube(core, t => at(t), .059, steps, sides, 0, from);
    tube(glow, t => at(t), .022, steps, sides, 0, from);
    for (let i = 0; i < (economy ? 2 : 4); i++) {
      const t = .22 + i * .17, sign = i % 2 ? -1 : 1;
      facet(core, [at(t, .035 * sign, .015), at(t + .035, .093 * sign, .037), at(t + .13, .038 * sign, .012)], 2 + i, from);
    }
    for (let i = 0; i < (economy ? 2 : 4); i++) stroke(glow, [at(.97), at(1, Math.cos(i * 2.2) * .15, Math.sin(i * 2.2) * .15)], .016, 3, sides, 10 + i, from);
  } else {
    const spread = Math.min(.22, width * .18), radius = Math.min(.070, Math.max(.014, width * .09));
    const path = t => at(t, Math.sin(t * 51) * spread * .3, Math.sin(t * 31) * .08);
    tube(core, path, radius, steps, sides, 0, from);
    tube(glow, path, radius * .42, steps, sides, 0, from);
    for (let i = 0; i < (economy ? 4 : 9); i++) {
      const t = .08 + i * .095, sign = i % 2 ? -1 : 1;
      stroke(glow, [at(t), at(t + .025, spread * sign, .08), at(t + .045, spread * 1.6 * sign, .14), at(t + .07, spread * 2 * sign, .03)], radius * .26, economy ? 3 : 6, sides, i + 2, from);
    }
  }
  for (let i = 0; i < (economy ? 3 : 7); i++) grain(glow, at(.12 + i * .12, Math.sin(i * 5) * .10, Math.cos(i * 4) * .08), .025, 20 + i, from);
  for (const [b, start] of [[core, coreStart], [glow, glowStart]]) for (let i = start; i < b.travel.length; i++)
    b.travel[i] = clamp((b.p[i * 3] * d[0] + b.p[i * 3 + 1] * d[1] + b.p[i * 3 + 2] * d[2]) / (length * length));
}
const MOTION = {
  'shocking-grasp': 'q.x*=1.-.38*smoothstep(0.,.3,u)+.20*smoothstep(.6,1.,u);q.y+=sin(piece*7.+u*39.)*.018*(1.-u);',
  'witch-bolt': 'q.y+=sin(offV.x*21.+u*11.+piece)*.021*sin(u*3.14159);',
  'lightning-bolt': 'q.y+=sin(offV.x*62.+u*48.)*.018*(1.-u);',
  'scorching-ray': 'if(piece>1.&&piece<10.)q.y+=sin(u*18.+piece)*.022*(1.-u);',
  'chill-touch': 'float grip=smoothstep(0.,.34,u);float open=smoothstep(.40,1.,u);q.x*=1.18-.32*grip+.36*open;q.y-=open*.11;q.z+=sin(piece*2.)*open*.13;',
  'inflict-wounds': 'float press=smoothstep(0.,.38,u);float breakaway=smoothstep(.46,1.,u);q.xy*=1.28-.55*press+.72*breakaway;q.z+=sin(piece*2.4)*breakaway*.21;',
  'toll-the-dead': 'float swing=sin(u*12.56637)*.09*(1.-u);float xx=q.x;q.x=cos(swing)*q.x-sin(swing)*q.y;q.y=sin(swing)*xx+cos(swing)*q.y;',
  'vampiric-touch': 'float fold=smoothstep(0.,.67,u);q.xy*=1.-.66*fold;q.z+=sin(piece*1.7)*.16*fold;'
};
function surface(k, id, name, b, { start, span, alpha = 1, glow = false, beam = false, clip = false, neutral = false, position } = {}) {
  if (!b.p.length) return null;
  const d = DESIGNS[id], electric = id.includes('bolt') || id === 'shocking-grasp', fire = id === 'scorching-ray';
  const mesh = k.mesh(name, geometry(b), { style: electric || fire || glow ? 'energy' : 'void', color: d.color, hot: d.hot, alpha, clip, position });
  const m = mesh.material; m.forceSinglePass = true; mesh.frustumCulled = false;
  if ((electric || fire) && !glow) m.blending = T.NormalBlending;
  if (electric || (fire && glow)) m.side = T.FrontSide;
  // A deterministic local layer order prevents a distant camera/bounding-sphere
  // change from sorting the transparent sheath over the narrow additive core.
  if ((electric || fire) && glow) mesh.renderOrder = 1;
  const time = `float u=clamp((age-${start.toFixed(3)})/${span.toFixed(3)},0.,1.);`;
  m.vertexShader = 'attribute vec2 offUv;attribute float offPiece;attribute float offTravel;attribute vec3 offAnchor;varying vec2 offV;varying float piece;varying float offT;uniform float age;\n' + m.vertexShader
    .replace('void main(){', 'void main(){offV=offUv;piece=offPiece;offT=offTravel;')
    .replace('localP=q.xyz;', `${time}${neutral ? '' : MOTION[id]}
      ${neutral ? '' : 'if(piece>=20.){float shed=smoothstep(.24,.94,u);q.xyz*=1.+shed*.35;q.y-=shed*.12;}'}
      q.xyz+=offAnchor;localP=q.xyz;`);
  const travel = beam && (id === 'witch-bolt' || fire)
    ? `float front=clamp((age-${start.toFixed(3)})/${(.30-start).toFixed(3)},0.,1.);if(offT>front||(offT<-.5&&age<.300))discard;
      float head=1.-smoothstep(.012,.11,abs(offT-front));
      ${id === 'witch-bolt' ? 'float weave=.24+.76*pow(max(0.,.5+.5*sin(offT*27.-u*16.+piece*2.)),3.);float gap=smoothstep(.14,.32,abs(sin(offT*13.+piece*2.1)));a*=weave*gap;c=mix(c,hot,head*.65);' : `a*=(${glow ? '.76+.24' : '.52+.48'}*head)*smoothstep((age-.30)*1.45-.10,(age-.30)*1.45+.12,offT);c=mix(c,hot,head*.75);`}
      ${fire ? 'if(piece>=10.&&piece<20.&&age<.300)discard;' : ''}` : '';
  m.fragmentShader = 'varying vec2 offV;varying float piece;varying float offT;\n' + m.fragmentShader.slice(0, m.fragmentShader.indexOf('void main(){')) + `
void main(){if(!permitted(worldP))discard;${time}
  float noise=texture2D(flowTex,vec2(offV.x*3.+seed,offV.y*2.-age*.32)).r;
  float facetLight=.42+.58*abs(dot(normalize(normalV),normalize(vec3(.3,.7,.6))));
  float edge=pow(max(0.,.5+.5*cos(offV.y*6.28318)),5.);
  vec3 c=mix(tint,hot,${glow ? '.88' : electric || fire ? '.08+edge*.19' : '.10+facetLight*.28'});
  float a=opacity*${glow ? '(.66+.34*noise)' : '(.64+.36*noise)'};
  ${neutral ? 'c=mix(tint,hot,.32);a*=.64+.14*sin(age*.8+offV.x*4.);' : `
  float dissolve=smoothstep(.42,1.,u);a*=1.-smoothstep(1.-dissolve,1.08-dissolve,noise*.75);
  ${id === 'shocking-grasp' ? 'a*=.58+.42*pow(max(0.,.5+.5*sin(u*57.+piece*1.7)),2.);' : ''}
  ${id === 'inflict-wounds' && !glow ? 'c=tint*(.42+.65*noise);' : ''}
  ${id === 'toll-the-dead' && !glow ? 'if(piece>=12.){a*=.26;c=mix(tint,hot,.16+noise*.26);}' : ''}
  ${id === 'toll-the-dead' && glow ? 'a*=piece>7.?(.3+.7*pow(max(0.,sin(u*6.28318)),2.)):1.;' : ''}
  ${id === 'vampiric-touch' && !glow ? 'c=mix(tint*.8,hot,edge*.25+noise*.20);a*=.86;' : ''}
  if(piece>=20.){a*=smoothstep(.12,.34,u)*(1.-smoothstep(.72,1.,u));c=mix(tint,hot,.70);}
  ${travel}`}
  if(a<.006)discard;gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
  m.needsUpdate = true;
  k.updates.push(age => {
    const u = (age - start) / span;
    const e = smooth((age - start) / .025) * (1 - smooth((u - .62) / .38));
    mesh.visible = e > .001; m.opacity = alpha * e;
  });
  return mesh;
}
function layers(k, id, group, core, glow, options) {
  const a = surface(k, id, `${group.name}-body`, core, options);
  const b = surface(k, id, `${group.name}-edge-grains`, glow, { ...options, glow: true, alpha: (options.alpha ?? 1) * .86 });
  if (a) group.add(a); if (b) group.add(b);
}
function invocation(k, id, resumed) {
  if (!resumed && !(id === 'witch-bolt' && k.event.damageOnly)) {
    const core = batch(), glow = batch();
    const sourceScale = id === 'vampiric-touch' ? 1.02 : id === 'toll-the-dead' ? .43 : .49;
    shape(core, glow, id, [0, 0, 0], k.economy, sourceScale);
    const group = k.group(`offensive-source-casting-${id}`, [k.source.x - .36, k.source.y + .02, k.source.z + .29]);
    layers(k, id, group, core, glow, { start: .10, span: id === 'vampiric-touch' ? 1.02 : .65, alpha: .85 });
  }
  if (!['witch-bolt', 'vampiric-touch'].includes(id)) return;
  const core = batch(), glow = batch(); shape(core, glow, id, [0, 0, 0], true, .18);
  surface(k, id, `offensive-${id}-source-invocation-residue`, core,
    { start: .10, span: 2.50, alpha: .13, neutral: true, position: [k.source.x - .42, k.source.y - .06, k.source.z + .28] });
}
export function buildOffensiveSpellVisual(k) {
  const id = offensiveSpellId(k.event); if (!id) return false;
  if (offensiveSpellRejected(k.event)) return true;
  const resumed = ['sustain', 'ending'].includes(k.event.lifecycle?.phase);
  k.root.userData.offensiveSpell = id; k.root.userData.presentationOnly = true;
  k.duration = ['witch-bolt', 'vampiric-touch'].includes(id) ? 2.60 : id === 'toll-the-dead' ? 1.94 : 1.45;
  if (id === 'lightning-bolt' && k.event.templateId) {
    if (resumed) return true;
    const axis = offensiveRayAxis(k.event), y = k.area.center.y + .67;
    const core = batch(), glow = batch(), from = [axis.a[0], y, axis.a[1]], to = [axis.b[0], y, axis.b[1]];
    beam(core, glow, id, from, to, k.economy, axis.width);
    const group = k.group('offensive-lightning-bolt-contact-fragments');
    group.userData.nativeAxis = { from, to, width: axis.width };
    layers(k, id, group, core, glow, { start: .62, span: .67, clip: true, alpha: 1 });
    return true;
  }
  invocation(k, id, resumed);
  // A native template is indispensable for a full Lightning Bolt. Even a
  // custom non-area event with selected targets only gets the source cue.
  if (resumed || id === 'lightning-bolt') return true;
  const core = batch(), glow = batch(), seen = new Set(); let recipients = 0;
  for (let i = 0; i < k.targets.length; i++) {
    const key = k.event.targetKeys?.[i]; if (typeof key !== 'string' || !key || seen.has(key)) continue;
    seen.add(key); recipients++;
    const target = k.targets[i], anchor = id === 'toll-the-dead' ? [target.x - .22, target.y + 1.12, target.z + .38] : [target.x, target.y + .84, target.z + .25];
    if (id === 'witch-bolt' || id === 'scorching-ray') beam(core, glow, id, k.source.toArray(), [target.x, target.y + .85, target.z], k.economy);
    else shape(core, glow, id, anchor, k.economy, id === 'vampiric-touch' ? .36 : 1);
  }
  if (recipients) {
    const group = k.group(`offensive-${id}-contact-fragments`); group.userData.recipientCount = recipients;
    const isBeam = id === 'witch-bolt' || id === 'scorching-ray';
    layers(k, id, group, core, glow, { start: id === 'toll-the-dead' ? .72 : isBeam ? (id === 'witch-bolt' && k.event.damageOnly ? .24 : .10) : .30,
      span: id === 'witch-bolt' && k.event.damageOnly ? .56 : DESIGNS[id].span, beam: isBeam, alpha: id === 'vampiric-touch' ? .43 : 1 });
  }
  return true;
}
