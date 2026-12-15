import * as T from 'three';

// These identities come from the existing, permission-filtered projection.
// Nothing here inspects an Actor, scene object, hit, save or rule outcome.
const ROUTES = Object.freeze({
  'steel-wind-strike': ['force', 'weapon'], catapult: ['force', 'projectile'],
  'sword-burst': ['force', 'blast'], 'gravity-sinkhole': ['force', 'vortex'],
  'mind-slivertce': ['psychic', 'projectile'], 'raulothims-psychic-lance': ['psychic', 'beam'],
  'synaptic-static': ['psychic', 'blast'], 'tashas-mind-whip': ['psychic', 'tether']
});
export const FORCE_PSYCHIC_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
export function forcePsychicSpellId(event) {
  const id = event?.spellId, route = typeof id === 'string' && Object.hasOwn(ROUTES, id) ? ROUTES[id] : null;
  return route && event.effect === route[0] && event.visualVariant === route[1] ? id : null;
}
export function forcePsychicSpellRejected(event) {
  return !!forcePsychicSpellId(event) && (typeof event.sourceKey !== 'string' || !event.sourceKey.trim()
    || event.spatial === false || event.geometryMasked === true
    || (event.templateId != null && (typeof event.templateId !== 'string' || !event.templateId.trim() || event.area !== true || event.motion !== null))
    || ['sustain', 'ending'].includes(event.lifecycle?.phase));
}
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const TAU = Math.PI * 2;
const DESIGNS = Object.freeze({
  'steel-wind-strike': { castPeak: 0.062404, peak: 0.008186, tint: 0x506d87, hot: 0xdde7eb, span: .48 },
  catapult: { castPeak: 0.084444, peak: 0.024785, tint: 0x6c7894, hot: 0xd7d9fa, span: .49 },
  'sword-burst': { castPeak: 0.028095, peak: 0.051202, tint: 0x537591, hot: 0xcbdde9, span: .57 },
  'gravity-sinkhole': { castPeak: 0.118503, peak: 0.176077, tint: 0x444b6e, hot: 0xc3beda, span: .66 },
  'mind-slivertce': { castPeak: 0.037438, peak: 0.013107, tint: 0x754e95, hot: 0xe1b7e6, span: .39 },
  'raulothims-psychic-lance': { castPeak: 0.092472, peak: 0.010726, tint: 0x615591, hot: 0xddc7ed, span: .44 },
  'synaptic-static': { castPeak: 0.081542, peak: 0.029229, tint: 0x855784, hot: 0xe3bfd7, span: .64 },
  'tashas-mind-whip': { castPeak: 0.019116, peak: 0.022517, tint: 0x905b94, hot: 0xe2bad9, span: .53 }
});
const batch = () => ({ p: [], uv: [], center: [], piece: [], path: [], delta: [], index: [], grains: 0 });
function vertex(b, p, uv, piece, center, path = -1, delta = [0, 0, 0]) {
  b.p.push(...p); b.uv.push(...uv); b.center.push(...center); b.piece.push(piece); b.path.push(path); b.delta.push(...delta);
}
function face(b, points, piece, center, uv) {
  const first = b.p.length / 3;
  points.forEach((p, i) => vertex(b, p, uv?.[i] ?? [i / Math.max(1, points.length - 1), i % 2], piece, center));
  for (let i = 1; i < points.length - 1; i++) b.index.push(first, first + i, first + i + 1);
}
// Finite-width, finite-thickness cross-section. No camera-facing paper sprites.
function band(b, path, width, depth, steps, piece, center, orient = 'vertical') {
  const first = b.p.length / 3;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = path(t), w = typeof width === 'function' ? width(t) : width;
    const d = typeof depth === 'function' ? depth(t) : depth;
    const cross = orient === 'horizontal' ? [[-w, -d], [w, -d], [w, d], [-w, d]] : [[-d, -w], [d, -w], [d, w], [-d, w]];
    for (let j = 0; j < 4; j++) vertex(b, [p[0], p[1] + cross[j][1], p[2] + cross[j][0]], [t, j / 3], piece, center, t);
    if (i) for (let j = 0; j < 4; j++) { const a = first + (i - 1) * 4 + j, c = first + i * 4 + j, n = (j + 1) % 4;
      b.index.push(a, first + (i - 1) * 4 + n, c, c, first + (i - 1) * 4 + n, first + i * 4 + n); }
  }
}
function rotateRange(b, first, yaw = 0, roll = 0, pitch = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
  for (let i = first; i < b.p.length; i += 3) {
    let x = b.p[i], y = b.p[i + 1], z = b.p[i + 2];
    [x, y] = [x * cr - y * sr, x * sr + y * cr]; [y, z] = [y * cp - z * sp, y * sp + z * cp];
    b.p[i] = x * cy + z * sy; b.p[i + 1] = y; b.p[i + 2] = z * cy - x * sy;
  }
}
function orientRange(b, first, direction) {
  const n = Math.hypot(...direction); if (n < 1e-7) return;
  const x = direction.map(v => v / n), side = Math.abs(x[1]) < .9 ? [-x[2], 0, x[0]] : [x[1], -x[0], 0];
  const sn = Math.hypot(...side); for (let j = 0; j < 3; j++) side[j] /= sn;
  const up = [side[1] * x[2] - side[2] * x[1], side[2] * x[0] - side[0] * x[2], side[0] * x[1] - side[1] * x[0]];
  for (let i = first; i < b.p.length; i += 3) { const a = b.p[i], c = b.p[i + 1], d = b.p[i + 2];
    for (let j = 0; j < 3; j++) b.p[i + j] = x[j] * a + up[j] * c + side[j] * d; }
}
function geometry(b) {
  const g = new T.BufferGeometry();
  for (const [name, data, size] of [['position', b.p, 3], ['fpUv', b.uv, 2], ['fpCenter', b.center, 3], ['fpPiece', b.piece, 1], ['fpPath', b.path, 1], ['fpDelta', b.delta, 3]])
    g.setAttribute(name, new T.Float32BufferAttribute(data, size));
  g.setIndex(b.index); g.computeVertexNormals(); return g;
}
// Every motif has its own construction, including the compact source form.
function motif(body, edge, id, center, economy, scale = 1, source = false, grains = 0) {
  const bs = body.p.length, es = edge.p.length, n = economy ? 12 : 22;
  if (id === 'steel-wind-strike') {
    if (source) for (let j = 0; j < 2; j++) {
      const a = body.p.length, e = edge.p.length;
      band(body, t => [(t - .5) * 1.13, Math.sin(t * Math.PI) * .03, (j - .5) * .075], t => Math.sin(t * Math.PI) * .053, .015, n, j, center);
      band(edge, t => [(t - .5) * 1.13, Math.sin(t * Math.PI) * .03 + .036, (j - .5) * .075], .008, .003, n, j, center);
      rotateRange(body, a, .13, j ? -.72 : .72); rotateRange(edge, e, .13, j ? -.72 : .72);
    } else {
      // One broad crescent, not five assumed strikes or a copy of the caster.
      const curve = (t, radius = 1) => { const a = -.23 + t * 2.57; return [Math.cos(a) * radius - .28, Math.sin(a) * radius - .54, Math.sin(a * 2) * .065]; };
      band(body, t => curve(t, .94), t => .14 * Math.pow(Math.sin(t * Math.PI), .8), .025, n, 0, center);
      band(edge, t => curve(t, 1.055), t => .016 * Math.sin(t * Math.PI), .005, n, 0, center);
      for (let j = 0; j < 3; j++) band(edge, t => curve(.12 + j * .22 + t * .11, .75), .007, .004, economy ? 3 : 5, j + 1, center);
      rotateRange(body, bs, .14, -.64, .12); rotateRange(edge, es, .14, -.64, .12);
    }
  } else if (id === 'catapult') {
    // Uneven, bent compression vanes: no object, flight axis, barcode or impact.
    const count = source ? 2 : 3;
    for (let j = 0; j < count; j++) {
      const a = body.p.length, e = edge.p.length, sign = j % 2 ? -1 : 1;
      const length = source ? .59 : .92 + j * .15, y = (j - (count - 1) / 2) * .16;
      const path = t => [(t - .47) * length, y + (t < .38 ? t * .41 : (.38 - (t - .38) * .35)) * sign, (j - 1) * .095];
      band(body, path, t => .075 * Math.pow(Math.sin(t * Math.PI), .8), t => .021 * Math.sin(t * Math.PI), economy ? 5 : 10, j, center);
      band(edge, t => { const q = path(.12 + t * .71); q[1] += .040 * Math.sin(t * Math.PI); return q; },
        t => .009 * Math.sin(t * Math.PI), .003, economy ? 4 : 8, j, center);
      rotateRange(body, a, -.28 + j * .24, (j - 1) * .36, .20); rotateRange(edge, e, -.28 + j * .24, (j - 1) * .36, .20);
    }
  } else if (id === 'sword-burst') {
    const count = source ? 3 : economy ? 6 : 9;
    for (let j = 0; j < count; j++) {
      const a = -.35 + j / count * 5.35, s = body.p.length, e = edge.p.length;
      // Straight-edged, bevelled blades with a short sharp tip; no leaf arch.
      const length = source ? .65 : .92 + .10 * Math.sin(j * 2.1);
      const shoulder=length-.18;
      const polygon = [[.24,-.12,-.045],[shoulder,.078,-.057],[length,.13,0],[shoulder,.078,.057],[.24,-.12,.045]];
      const top = polygon.map(q => [q[0],q[1]+.010,q[2]]), bottom = polygon.map(q => [q[0],q[1]-.010,q[2]]);
      face(body, top, j, center); face(body, [...bottom].reverse(), j, center);
      for(let h=0;h<polygon.length;h++) { const next=(h+1)%polygon.length; face(body,[top[h],bottom[h],bottom[next],top[next]],j,center); }
      face(edge, [top[0],top[1],[shoulder,.090,-.048],[.24,-.108,-.037]],j,center);
      face(edge, [top[1],top[2],[length-.021,.134,0],[shoulder,.090,-.048]],j,center);
      // A very short guard/notch breaks the crystal-spike outline.
      face(body, [[.24,-.112,-.13],[.285,-.096,-.13],[.285,-.096,.13],[.24,-.112,.13]],j,center);
      face(edge, [[.275,-.091,-.13],[.285,-.091,-.13],[.285,-.091,.13],[.275,-.091,.13]],j,center);
      // Extra fine centre bevel in balanced mode, not another broad white face.
      if(!economy) band(body,t=>[.34+t*(length-.39),-.063+t*.18,.002],.009,.011,4,j,center);
      rotateRange(body, s, a, .08+.19*Math.sin(j*2.7), .14); rotateRange(edge, e, a, .08+.19*Math.sin(j*2.7), .14);
    }
  } else if (id === 'gravity-sinkhole') {
    for (let j = 0; j < (source ? 2 : 3); j++) {
      const steps = economy ? 16 : 28, radius = .36 + j * .27;
      // Corrugated open strata stay low. Only this effect's surfaces collapse.
      for (let i = 0; i < steps; i++) {
        const at = (t, outer) => { const a = .35 + t * 5.20 + j * .46, r = radius + (outer ? .10 : -.08);
          return [Math.cos(a) * r, -.13 + j * .085 + .055 * Math.sin(a * 3 + j) + (outer ? -.035 : .04), Math.sin(a) * r * .78]; };
        const t = i / steps, u = (i + 1) / steps;
        face(body, [at(t, false), at(u, false), at(u, true), at(t, true)], j, center, [[t, 0], [u, 0], [u, 1], [t, 1]]);
        if (i % 7 !== 0) { const p = at(t, false), q = at(u, false);
          face(edge, [p, q, [q[0], q[1] + .009, q[2]], [p[0], p[1] + .009, p[2]]], j, center); }
      }
    }
    band(edge, t => [(t - .5) * .42, .04 + .025 * Math.sin(t * Math.PI), 0], .012, .005, n, 8, center);
  } else if (id === 'mind-slivertce') {
    // Paired slender wedge laminae, not a sphere, head injury or debuff icon.
    for (let j = 0; j < 2; j++) {
      const sign = j ? -1 : 1, offset = j ? -.08 : .035;
      band(body, t => [-.66 + t * 1.21 + offset, sign * .045 * (1 - t), sign * .035],
        t => .07 * Math.sin(t * Math.PI) * (1 - t * .56), t => .025 * Math.sin(t * Math.PI), economy ? 7 : 13, j, center);
      band(edge, t => [-.60 + t * 1.15 + offset, sign * .045 * (1 - t) + .045 * Math.sin(t * Math.PI), sign * .035],
        t => .007 * Math.sin(t * Math.PI), .002, economy ? 7 : 13, j, center);
    }
    if (source) { rotateRange(body, bs, -.35, .5); rotateRange(edge, es, -.35, .5); }
  } else if (id === 'raulothims-psychic-lance') {
    // A small hollow, flattened diamond mouth for source/unknown destination.
    lanceShell(body, edge, center, .91, economy);
    for (const b of [body,edge]) { const first=b===body?bs:es; for(let i=first;i<b.p.length;i+=3)b.p[i]-=.43; }
    rotateRange(body, bs, -.28, .24); rotateRange(edge, es, -.28, .24);
  } else if (id === 'synaptic-static') {
    const count = source ? (economy ? 3 : 5) : economy ? 9 : 19;
    for (let j = 0; j < count; j++) {
      const x = (j % 5 - 2) * .27, y = Math.floor(j / 5) * .15 - .22, z = .11 * Math.sin(j * 1.8);
      const length = .17 + .04 * (j % 3);
      band(body, t => [x + t * length, y + (t < .5 ? t : 1 - t) * (j % 2 ? -.18 : .18), z], .012, .009, 4, j, center);
      band(edge, t => [x + t * length, y + (t < .5 ? t : 1 - t) * (j % 2 ? -.18 : .18), z + .01], .0045, .003, 4, j, center);
      if (j % 3 === 0) face(body, [[x-.025,y,z],[x,y+.04,z+.015],[x+.025,y,z],[x,y-.02,z-.01]], j, center);
    }
    rotateRange(body, bs, -.18, .12, -.26); rotateRange(edge, es, -.18, .12, -.26);
  } else if (id === 'tashas-mind-whip') {
    // Unknown endpoint: a small folded return loop, with no default +Z lash.
    const path = t => [Math.sin(t * TAU) * .34, Math.sin(t * TAU * 2) * .12, Math.cos(t * TAU) * .14];
    band(body, path, t => .035 * (.55 + .45 * Math.sin(t * Math.PI)), .009, n + 6, 0, center);
    band(edge, t => { const p = path(t); p[1] += .025; return p; }, .006, .003, n + 6, 0, center);
  }
  for (const [b, start] of [[body, bs], [edge, es]]) for (let i = start; i < b.p.length; i++) b.p[i] *= scale;
  // Merged short streaks, counted per whole event, not an instanced per-target budget.
  for (let j = 0; j < grains; j++) {
    const a = j * 2.39996, r = (.38 + (j % 3) * .12) * scale, p = [Math.cos(a) * r, Math.sin(a * 1.4) * .16 * scale, Math.sin(a) * r * .64];
    band(edge, t => [p[0] + (t - .5) * .065 * scale, p[1], p[2]], .004 * scale, .003 * scale, 1, 50 + j, center); edge.grains++;
  }
}
// One continuous four-faced hollow shell, with only two selective ridge glints.
// The front collapses exactly onto the supplied endpoint; no opaque inner core.
function lanceShell(body, edge, center, length, economy) {
  const steps=economy?9:18, width=Math.min(.27,length*.24);
  const at=(t,j)=>{const a=Math.PI/4+j/4*TAU,r=width*(1-t)*(.65+.35*Math.sin(t*Math.PI));
    return [t*length,Math.cos(a)*r,Math.sin(a)*r*.42];};
  for(let i=0;i<steps;i++)for(let j=0;j<4;j++) {
    const t=i/steps,u=(i+1)/steps;
    face(body,[at(t,j),at(u,j),at(u,j+1),at(t,j+1)],j,center,[[t,0],[u,0],[u,1],[t,1]]);
    for(let n=body.path.length-4;n<body.path.length;n++)body.path[n]=body.uv[n*2];
  }
  for(const j of [0,2])band(edge,t=>at(t,j),t=>.007*Math.sin(t*Math.PI),.002,steps,j,center);
}
// Proof is independent of a native anchor or potentially-outside concave centroid.
export function forcePsychicInterior(area) {
  const candidates = [area.center, ...area.sample(48)];
  let best = null, clearance = -1;
  for (const p of candidates) if (area.contains(p.x, p.z)) { const c = area.clearance(p.x, p.z);
    if (c > clearance) { best = p; clearance = c; } }
  return best ? { center: [best.x, area.center.y, best.z], clearance } : null;
}
function connection(body, edge, id, from, to, economy) {
  const direction = to.map((v, j) => v - from[j]), length = Math.hypot(...direction);
  if (length < 1e-5) return false;
  const bs = body.p.length, es = edge.p.length;
  if (id === 'mind-slivertce') {
    motif(body, edge, id, from, economy, .67, false, 0);
    let leading = -Infinity;
    for (const [b, first] of [[body, bs], [edge, es]]) for (let i = first; i < b.p.length; i += 3) leading = Math.max(leading, b.p[i]);
    // Front tip, rather than centre, arrives at the real public endpoint .78.
    for (const [b, first] of [[body, bs], [edge, es]]) for (let i = first; i < b.p.length; i += 3) b.p[i] -= leading;
  } else if (id === 'raulothims-psychic-lance') {
    lanceShell(body, edge, from, length, economy);
  } else {
    const amplitude = Math.min(.62, length * .16);
    const path = t => [t * length, Math.sin(t * TAU) * Math.sin(t * Math.PI) * amplitude, Math.sin(t * Math.PI) * amplitude * .32];
    band(body, path, t => .045 * Math.pow(Math.sin(t * Math.PI), .55), .012, economy ? 24 : 38, 0, from);
    band(edge, t => { const p = path(t); p[1] += .032 * Math.sin(t * Math.PI); return p; }, .007, .003, economy ? 24 : 38, 0, from);
    for (let j = 0; j < 3; j++) band(edge, t => [( .82 + .18 * t) * length, Math.sin(t * Math.PI) * (j - 1) * .08, (j - 1) * .025 * Math.sin(t * Math.PI)],
      t => .009 * Math.sin(t * Math.PI), .003, economy ? 5 : 9, j + 1, from);
  }
  for (const [b, first] of [[body, bs], [edge, es]]) {
    orientRange(b, first, direction);
    for (let i = first / 3; i < b.path.length; i++) { if (id === 'mind-slivertce') b.path[i] = 2;
      for (let j = 0; j < 3; j++) b.delta[i * 3 + j] = direction[j]; }
  }
  return true;
}
const MOTION = {
  'steel-wind-strike': 'float a=(1.-kick)*-.38+u*.24;mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));q.xy=r*q.xy;q.x+=(kick-.5)*.13; ',
  catapult: 'q.x*=.37+.80*kick+.17*u;q.y*=1.12-.30*kick;q.z*=1.-u*.35;',
  'sword-burst': 'q.xz*=.50+.65*kick+.18*u;q.y+=sin(piece*1.7)*kick*.075-u*.12;',
  'gravity-sinkhole': 'q.xz*=1.14-.15*kick-.76*smoothstep(.03,.96,u);q.y*=1.-u*.7;q.y-=u*.05;',
  'mind-slivertce': 'q.y+=sin(piece*2.4)*(1.-kick)*.10;q.x*=.78+.22*kick;q.z+=sin(piece*2.+u*5.)*.014;',
  'raulothims-psychic-lance': 'q.yz*=.58+.42*kick;q.x*=1.-u*.12;',
  'synaptic-static': 'float ph=sin(piece*4.7);q.x+=ph*u*.11;q.y+=sin(piece*2.2)*u*.15;q.z+=cos(piece*1.7)*u*.08;',
  'tashas-mind-whip': 'q.x*=.73+.27*kick;q.y*=1.-kick*.35+u*.40;q.z*=1.-u*.38;'
};
function surface(k, id, name, b, { start = .1, span = .5, bright = false, clip = false, travel = false, connected = false, sourceCue = false } = {}) {
  if (!b.p.length) return;
  const d = DESIGNS[id], peak = sourceCue ? d.castPeak : d.peak, mesh = k.mesh(name, geometry(b), { style: bright ? 'energy' : 'liquid', color: d.tint, hot: d.hot, alpha: 0, clip });
  mesh.frustumCulled = false; mesh.material.forceSinglePass = true;
  mesh.userData.forcePsychicGrains = b.grains; mesh.userData.transient = true;
  mesh.userData.actionAt = start; mesh.userData.actionPeak = start + peak;
  if (bright) mesh.renderOrder = 1;
  const m = mesh.material;
  const clock = `float dt=max(0.,age-${start.toFixed(4)});float u=clamp(dt/${span.toFixed(4)},0.,1.);float kick=smoothstep(0.,${peak.toFixed(6)},dt);`;
  m.vertexShader = 'attribute vec2 fpUv;attribute vec3 fpCenter;attribute float fpPiece;attribute float fpPath;attribute vec3 fpDelta;varying vec2 fUv;varying float piece;varying float pathU;uniform float age;\n' + m.vertexShader
    .replace('void main(){', 'void main(){fUv=fpUv;piece=fpPiece;pathU=fpPath;')
    .replace('localP=q.xyz;', `${clock}
      ${travel ? 'float front=clamp((age-.18)/.60,0.,1.);q.xyz+=fpDelta*front;' : connected ? (id === 'tashas-mind-whip' ? 'vec3 axis=normalize(fpDelta);vec3 spine=axis*dot(q.xyz,axis);q.xyz=spine+(q.xyz-spine)*(1.-kick*.55+u*.85);' : 'vec3 axis=normalize(fpDelta);vec3 spine=axis*dot(q.xyz,axis);q.xyz=spine+(q.xyz-spine)*(.55+.45*kick-u*.36);') : MOTION[id]}
      ${!travel && !connected ? 'if(piece>=50.){q.xyz*=1.+u*.48;q.y-=u*.09;}' : ''}
      q.xyz+=fpCenter;localP=q.xyz;`);
  m.fragmentShader = 'varying vec2 fUv;varying float piece;varying float pathU;\n' + m.fragmentShader.slice(0, m.fragmentShader.indexOf('void main(){')) + `
void main(){if(!permitted(worldP))discard;${clock}
  float n=texture2D(flowTex,vec2(fUv.x*2.7+seed,fUv.y*1.8-age*.17)).r;
  float facing=abs(dot(normalize(normalV),normalize(viewV)));
  float bevel=.25+.75*abs(dot(normalize(normalV),normalize(vec3(.3,.8,.5))));
  float rim=pow(1.-facing,3.);float glint=pow(.5+.5*cos(fUv.y*6.28318),8.);
  vec3 c=mix(tint*.62,hot,${bright ? '.73' : '.10+bevel*.21+rim*.12+glint*.06'});
  float a=opacity*${bright ? '(.65+.35*n)' : '(.42+.35*bevel+.23*rim)'};
  ${id === 'sword-burst' && !bright ? 'a*=.40;c=mix(tint*.42,hot,bevel*.20+rim*.19);' : ''}
  ${id === 'gravity-sinkhole' && !bright ? 'a*=.48+.38*n;c=mix(tint*.42,hot,bevel*.17+rim*.25);' : ''}
  ${id === 'synaptic-static' ? 'float phase=fract(piece*.381966);float cut=sin(dt*39.+phase*8.);a*=mix(.20,1.,smoothstep(-.35,.12,cut))*(1.-smoothstep(.52,1.,u));' : ''}
  ${connected ? 'if(pathU>kick)discard;a*=1.-smoothstep(.24,.96,u);' : ''}
  ${id === 'tashas-mind-whip' && connected ? 'a*=1.-smoothstep(.17+pathU*.38,.64+pathU*.30,u);' : ''}
  ${!travel && !connected ? 'if(piece>=50.)a*=.70;' : ''}
  if(a<.006)discard;gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
  m.needsUpdate = true;
  k.updates.push(age => {
    const dt = age - start;
    const e = smooth(dt / peak) * (travel ? 1 : (1 - smooth((dt - peak) / Math.max(.03, span - peak))));
    mesh.visible = e > .001 && (!travel || age < .78); m.opacity = (bright ? .76 : .83) * e;
  });
}
function layers(k, id, name, body, edge, options) {
  surface(k, id, `${name}-body`, body, options);
  surface(k, id, `${name}-edge-grains`, edge, { ...options, bright: true });
}
export function buildForcePsychicSpellVisual(k) {
  const id = forcePsychicSpellId(k.event); if (!id) return false;
  k.root.userData.forcePsychicSpell = id; k.root.userData.presentationOnly = true;
  k.root.userData.persistentPolicy = 'reject-no-proved-sustained-body';
  if (forcePsychicSpellRejected(k.event)) return true;
  const e = k.event, area = k.area, impact = k.timing.impact, span = DESIGNS[id].span;
  k.duration = Math.max(.90, impact + span + .04);
  if (e.templateId && area) {
    const body = batch(), edge = batch(), inside = forcePsychicInterior(area);
    if (!inside) return true;
    k.root.userData.forcePsychicInterior = inside.center;
    const size = Math.max(.012, Math.min(1.4, Math.sqrt((area.bounds.maxX - area.bounds.minX) * (area.bounds.maxZ - area.bounds.minZ)) * .30));
    if (id === 'gravity-sinkhole') {
      const center = [inside.center[0], inside.center[1] + .22, inside.center[2]];
      const tiny = inside.clearance < .012;
      motif(body, edge, id, center, k.economy, tiny ? Math.max(.0001, inside.clearance) : Math.min(area.radius * .83, 6), tiny, tiny ? 0 : k.economy ? 7 : 17);
    } else {
      const points = area.sample(k.economy ? 4 : 7);
      if (!points.length) points.push(new T.Vector3(...inside.center));
      for (const p of points) {
        const bs=body.p.length,es=edge.p.length;
        motif(body, edge, id, [p.x, p.y + (id === 'sword-burst' ? .40 : .65), p.z], k.economy,
          size * (.72 + .28 * Math.sin(p.x * 2.7 + p.z * 3.1) ** 2), false, k.economy ? 1 : 3);
        const yaw=Math.sin(p.x*3.11+p.z*2.23)*1.10;
        rotateRange(body,bs,yaw);rotateRange(edge,es,yaw);
      }
    }
    layers(k, id, 'force-psychic-native-contact-fragments', body, edge, { start: impact, span, clip: true });
    return true;
  }
  const sourceBody = batch(), sourceEdge = batch();
  // Purely local public-source decoration; no hand/socket or weapon inferred.
  motif(sourceBody, sourceEdge, id, [k.source.x - .49, k.source.y + .10, k.source.z + .24], k.economy,
    id === 'synaptic-static' ? .65 : id === 'gravity-sinkhole' ? .78 : .66, true, k.economy ? 1 : 2);
  layers(k, id, 'force-psychic-source-casting', sourceBody, sourceEdge, { start: .1, span: .40, sourceCue: true });
  if (e.area || e.templateId) return true;
  const body = batch(), edge = batch(), lineBody = batch(), lineEdge = batch(), seen = new Set(); let recipients = 0;
  for (let i = 0; i < k.targets.length; i++) {
    const key = Array.isArray(e.targetKeys) ? e.targetKeys[i] : null; if (typeof key !== 'string' || !key.trim() || seen.has(key)) continue;
    seen.add(key); recipients++;
    const p = k.targets[i], samePoint = e.source.every((v, j) => v === e.targets[i][j]);
    const connected = !samePoint && ['mind-slivertce', 'raulothims-psychic-lance', 'tashas-mind-whip'].includes(id);
    if (connected) connection(lineBody, lineEdge, id, k.source.toArray(), [p.x, p.y + .85, p.z], k.economy);
    // Local ornaments do not pretend to show a rule-sized area or hit result.
    if (!connected || id === 'mind-slivertce') motif(body, edge, id,
      id === 'mind-slivertce' ? [p.x-.43,p.y+.70,p.z+.24] : id === 'gravity-sinkhole' ? [p.x-.16,p.y+.38,p.z+.15] : [p.x,p.y+.85,p.z], k.economy,
      id === 'mind-slivertce' ? .80 : id === 'gravity-sinkhole' ? 1.20 : 1, false, k.economy ? 3 : 8);
  }
  k.root.userData.forcePsychicRecipients = recipients;
  layers(k, id, 'force-psychic-target-contact-fragments', body, edge, { start: impact, span });
  const travel = id === 'mind-slivertce';
  layers(k, id, travel ? 'force-psychic-travel-core' : 'force-psychic-linked-contact-fragments', lineBody, lineEdge,
    { start: travel ? .18 : impact, span: travel ? .70 : span, travel, connected: !travel });
  return true;
}
