import * as T from "three";
import { vaporSheets, strikeEnvelope, impactWave } from './vfx-polish.js';

// Distinct, temporary visual performances. The kit clips public native areas,
// limits resources and owns disposal. Nothing here creates gameplay documents.
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const pulse = (age, start, span) => Math.sin(clamp((age - start) / span) * Math.PI);
const opacity = (mesh, value) => { mesh.material.opacity = clamp(value); mesh.visible = value > .003; };
const asVector = p => p?.isVector3 ? p.clone() : new T.Vector3(...p);
const foot = k => k.source.clone().add(new T.Vector3(0, -.85, 0));
const lifted = (p, y) => asVector(p).add(new T.Vector3(0, y, 0));

function pieces(k, name, geometry, parent, { count, color, hot, style = "energy", alpha = 1, clip = false }) {
  const m = new T.InstancedMesh(geometry, k.material(style, { color, hot, alpha, clip }), count);
  m.name = name; m.frustumCulled = false; parent.add(m);
  const dummy = new T.Object3D();
  return { mesh: m, apply(i, position, rotation, scale) {
    dummy.position.copy(asVector(position)); dummy.rotation.set(...rotation);
    if (typeof scale === "number") dummy.scale.setScalar(scale); else dummy.scale.copy(asVector(scale));
    dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
  }, finish(value) { m.instanceMatrix.needsUpdate = true; opacity(m, value); } };
}

function ribbonGeometry(points, widths, thickness = .026) {
  // An extruded irregular blade/ribbon; six surfaces provide an actual volume.
  // The broad faces remain legible from a board camera, unlike a thin Line.
  const verts = [], indices = [];
  for (let i = 0; i < points.length; i++) {
    const p = asVector(points[i]), before = asVector(points[Math.max(0, i - 1)]), after = asVector(points[Math.min(points.length - 1, i + 1)]);
    const tangent = after.sub(before).normalize(), side = new T.Vector3(-tangent.y, tangent.x, 0).normalize();
    if (side.lengthSq() < .01) side.set(1, 0, 0);
    const w = typeof widths === "number" ? widths : widths[i];
    for (const z of [-thickness, thickness]) for (const s of [-1, 1]) {
      const v = p.clone().addScaledVector(side, s * w); v.z += z; verts.push(v.x, v.y, v.z);
    }
    if (i) {
      const a = (i - 1) * 4, b = i * 4;
      indices.push(a, b, a + 1, b, b + 1, a + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3,
        a, a + 2, b, b, a + 2, b + 2, a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
    }
  }
  indices.push(0, 1, 2, 1, 3, 2);
  const a = (points.length - 1) * 4; indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  const geometry = new T.BufferGeometry(); geometry.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}

function blade(k, parent, name, { color, hot, radius = .85, start = .05, span = 1.15, rotation = 0, reverse = false, style = "slash", sweep = Math.PI * 1.45, alpha = .95 } = {}) {
  const points = [], widths = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26, a = -.25 + u * sweep, r = radius * (1 + .12 * Math.sin(u * 13));
    points.push([Math.cos(a) * r, Math.sin(a) * r * .6, Math.sin(u * 4) * .018]);
    widths.push(.018 + Math.sin(u * Math.PI) ** .5 * radius * .17);
  }
  const m = k.mesh(name, ribbonGeometry(points, widths, radius * .03), { parent, color, hot, style });
  m.rotation.z = rotation; m.userData.extrudedBlade = true;
  k.updates.push(age => { const u = clamp((age - start) / span), e = pulse(age, start, span);
    m.rotation.z = rotation + (reverse ? -1 : 1) * u * 1.45; m.scale.setScalar(.38 + ease(u) * .7); opacity(m, e * alpha); });
  return m;
}

function shaft(k, parent, name, { color, hot, height = 2, radius = .25, start = .25, span = 2, style = "flame", position = [0, 0, 0], alpha = .7, clip = false } = {}) {
  const m = k.mesh(name, new T.CylinderGeometry(radius * .17, radius, height, 10, 6, true), { parent, color, hot, style, position: lifted(position, height / 2), flow: 1.4, clip });
  k.updates.push(age => { const e = pulse(age, start, span); m.scale.set(.55 + .45 * e, .06 + ease((age - start) / .24), .55 + .45 * e); opacity(m, e * alpha); });
  return m;
}

function ghost(k, parent, name, color, hot, { scale = .8, tail = 1.15, phase = 0, clip = false, hoodColor = hot, hoodHot = hot, hoodStyle = "energy" } = {}) {
  const g = k.group(name, [0, 0, 0], parent); g.scale.setScalar(scale); g.userData.spectralAnatomy = true;
  const body = k.mesh(`${name}-shoulders`, new T.LatheGeometry([
    new T.Vector2(.06, -.2), new T.Vector2(.16, .05), new T.Vector2(.23, .34),
    new T.Vector2(.34, .52), new T.Vector2(.18, .64), new T.Vector2(.10, .70)
  ], 12), { parent: g, color, hot, style: "mist", flow: .7, clip });
  const hood = k.mesh(`${name}-hood`, new T.SphereGeometry(.14, 12, 8, 0, TAU, 0, Math.PI * .83), { parent: g, color: hoodColor, hot: hoodHot, style: hoodStyle, position: [0, .77, 0], alpha: .7, clip });
  const points = Array.from({ length: 18 }, (_, i) => {
    const u = i / 17; return [Math.sin(u * 7 + phase) * .16 * u, -.05 - u * tail, Math.sin(u * 4 + phase) * .2 * u];
  });
  const train = k.mesh(`${name}-tattered-train`, ribbonGeometry(points, points.map((_, i) => .19 * (1 - i / 19) + .009), .025), { parent: g, color, hot, style: "mist", flow: 1.2, clip });
  g.userData.parts = [body, hood, train]; g.userData.hood = hood; return g;
}

function sourceMotes(k, name, { color, hot, style = "energy", span = 1, radius = .26 } = {}) {
  k.cloud(`${name}-source-turbulence`, k.source, { color, hot, style, span, radius, count: k.economy ? 4 : 7, stretch: [1, 1.2, 1] });
  k.particles(`${name}-source-grains`, k.source, { color, hot, count: k.economy ? 14 : 28, start: .06, span, spread: radius, speed: .4, up: .18, size: .04 });
}

function supportivePoints(k) { return k.targets.length ? k.targets : [foot(k)]; }

function holyStrike(k) {
  const color = 0xc47b21, hot = 0xffe2a1, start = k.timing.impact;
  const g = k.group('smite-weapon-ignition', k.source);
  blade(k, g, 'smite-incandescent-broken-blade', { color, hot, radius: k.targets.length ? .7 : .42,
    start: .04, span: .48, rotation: -.7, sweep: Math.PI * .95, alpha: .65 });
  k.particles('smite-weapon-ember-grains', [0, 0, 0], { parent: g, color, hot, spread: .12, speed: .2, count: 18, size: .02, start: .07, span: .55 });
  for (const p of k.targets) {
    const hit = k.group('smite-impact', p);
    const aim = k.source.clone().sub(p); hit.rotation.y = Math.atan2(aim.x, aim.z) + Math.PI / 2;
    for (const [i, width] of [.095, .023].entries()) {
      const pts = [[-.37, 2.5, 0], [-.26, 1.8, 0], [-.11, .95, 0], [.16, .22, 0], [.28, .09, 0]];
      const cut = k.mesh(i ? 'smite-white-hot-strike-core' : 'smite-descending-holy-lance', ribbonGeometry(pts, [.004, width * .6, width, width * .8, .001], .012),
        { parent: hit, color: i ? hot : color, hot: 0xfff1c9, style: 'slash' });
      k.updates.push(age => { const e = strikeEnvelope(age, start, i ? .42 : .78, .018); opacity(cut, e * (i ? .9 : .65)); cut.scale.y = .92 + e * .08; });
    }
    impactWave(k, hit, 'smite-ground-pressure-wave', { color, hot, radius: 1.02, start, span: .52, alpha: .48 });
    vaporSheets(k, hit, 'smite-scorched-gold-breath', { radius: .46, height: .72, count: 5, color: 0x886944, hot: 0xecc27d,
      start: start + .04, span: 1.15, alpha: .58, rise: .44 });
    k.particles('smite-hot-armored-fragments', [0, .25, 0], { parent: hit, color: 0xffb44b, hot, count: k.economy ? 22 : 48,
      spread: .04, speed: 1.25, up: .88, gravity: 1.2, start, span: 1.1, size: .028 });
  }
}

function twilightField(k) {
  const area = k.area, center = area?.center ?? foot(k), g = k.group('twilight-sanctuary-night-field', center);
  const r = area ? Math.min(area.radius, ((area.bounds.maxX-area.bounds.minX)+(area.bounds.maxZ-area.bounds.minZ))/4) : .62;
  const start = area ? k.timing.impact : .1, clip = Boolean(area), color = 0x635497, hot = 0xbcc6ec;
  const dome = k.mesh('twilight-translucent-aurora-canopy', new T.SphereGeometry(1, 36, 16, 0, TAU, 0, Math.PI / 2),
    { parent: g, color, hot, style: 'aurora', clip, scale: [r, Math.min(1.55, r * .85), r] });
  k.updates.push(age => { const u = ease((age-start)/.28), e = strikeEnvelope(age,start,3,.13);
    dome.scale.set(r*u, Math.min(1.55,r*.85)*u, r*u); opacity(dome,e*.45); });
  impactWave(k,g,'twilight-starlit-awakening-front',{radius:r,color:0x5678b7,hot,clip,start,span:.85,alpha:.38});
  vaporSheets(k,g,'twilight-layered-night-vapor',{radius:r*.65,height:.23,count:k.economy?5:9,color:0x303f72,hot:0x7197bd,
    points:area?.sample(9).map(p=>p.sub(center)),start:start+.08,span:3,alpha:.42,clip,rise:.08,outward:0});
  k.particles('twilight-sanctuary-luminous-stardust',[0,.35,0],{parent:g,color:0x97b8ee,hot:0xd6e3ff,count:k.economy?45:88,
    spread:r*.9,size:.023,speed:.015,up:.17,start:start+.06,span:2.9,clip});
  g.userData.nativeFootprint = area?.points.map(p=>[...p]) ?? null;
}

function mistyTransit(k) {
  const points = [foot(k), ...k.targets].slice(0,8), color = 0x729ac9, hot = 0xd9eafa;
  for (const [i,p] of points.entries()) {
    const start = i ? k.timing.impact : .1, g = k.group(i ? 'teleport-arrival-vapor' : 'teleport-departure-vapor',p);
    vaporSheets(k,g,'teleport-turbulent-silver-mist',{radius:.64,height:1.22,count:9,color:0x536c91,hot,
      start,span:1.55,alpha:.53,rise:.37,outward:i?.36:-.45});
    const pts = Array.from({length:34},(_,j)=>{const u=j/33,a=u*TAU*1.35; return [Math.cos(a)*(.37-u*.1),.08+u*1.52,Math.sin(a)*(.37-u*.1)];});
    const spiral = k.mesh('teleport-dissolving-silver-fold',ribbonGeometry(pts,pts.map((_,j)=>Math.sin(j/33*Math.PI)*.06+.002),.008),
      {parent:g,color,hot,style:'aurora'});
    k.updates.push(age=>{const t=clamp((age-start)/1.3),e=strikeEnvelope(age,start,1.3,.12);
      spiral.rotation.y=(i?1:-1)*t*2.3;spiral.scale.setScalar(i?.55+t*.6:1-t*.55);opacity(spiral,e*.58);});
    k.particles('teleport-scattered-silver-motes',[0,.55,0],{parent:g,color,hot,count:k.economy?22:42,
      spread:.36,speed:i?.36:-.16,up:.34,spiral:i?1.5:-1.5,size:.021,start,span:1.5});
  }
}

function radiant(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect;
  if (effect === "radiant-form" && k.area) {
    const field = k.group("radiant-form-native-sacred-field", k.area.center);
    field.userData.nativeFootprint = k.area.points.map(p => [...p]);
    const radius = Math.min(k.area.radius, ((k.area.bounds.maxX - k.area.bounds.minX) + (k.area.bounds.maxZ - k.area.bounds.minZ)) / 4);
    const mist = k.cloud("radiant-form-native-low-sacred-breath", [0, .09, 0], { parent: field, color: 0xc69a46, hot: 0xf2c975,
      style: "flame", radius, count: k.economy ? 7 : 11, stretch: [1, .24, 1], alpha: .17, clip: true, start: .12, span: 2.75 });
    mist.scale.y = .19;
    for (const [i, p] of k.area.sample(k.economy ? 5 : 8).entries()) {
      const clearance = k.area.clearance(p.x, p.z), width = Math.max(.025, Math.min(.12, clearance * .55));
      shaft(k, field, "radiant-form-native-ground-flame", { color: 0xc98f28, hot: 0xffc35c, height: .35 + (i % 3) * .12,
        radius: width, position: p.clone().sub(k.area.center), start: .2 + i * .025, span: 2.5, alpha: .35, clip: true });
    }
    k.particles("radiant-form-native-golden-ash", [0, .19, 0], { parent: field, color: 0xc79a45, hot: 0xf6d997,
      count: k.economy ? 40 : 72, spread: radius * .88, speed: .035, up: .14, size: .03, start: .16, span: 2.7, clip: true, spiral: .2 });
    return;
  }
  if (effect === "sacred-flame") {
    sourceMotes(k, "sacred-flame", { color, hot, radius: .21, span: .85 });
    for (const p of k.targets) {
      const g = k.group("sacred-flame-target", p);
      const spear = shaft(k, g, "sacred-flame-sky-spear", { color, hot, radius: .19, height: 2.6, start: .22, span: 1.4 });
      k.updates.push(age => { spear.position.y = 1.3 + (1 - ease((age - .12) / .4)) * 2.5; });
      k.cloud("sacred-flame-target-plumes", [0, .35, 0], { parent: g, color, hot, style: "flame", count: 9, radius: .58, start: .46, span: 1.7, stretch: [.8, 2.6, .8] });
      k.particles("sacred-flame-ash", [0, .7, 0], { parent: g, color: hot, hot, count: 35, size: .05, spread: .45, up: 1.1, speed: .35, start: .45, span: 1.75 });
    }
    return;
  }
  const g = k.group(`${effect}-body-awakening`, foot(k));
  const intervention = effect === "divine-intervention", soul = effect === "divine-soul";
  k.cloud(`${effect}-layered-body-fire`, [0, .7, 0], { parent: g, color, hot, style: "flame", radius: .47, count: k.economy ? 8 : 13, stretch: [.7, soul ? 2 : 2.6, .7], span: 2.7, start: .12 });
  const count = intervention ? 4 : soul ? 3 : 7;
  for (let i = 0; i < count; i++) {
    const a = i / count * TAU, x = Math.cos(a) * .31, z = Math.sin(a) * .31;
    const s = shaft(k, g, `${effect}-ragged-radiant-plume`, { color, hot, height: intervention ? 3.2 : 1.4 + .35 * (i % 3), radius: .07 + .03 * (i % 2), start: .13 + i * .06, span: 2.5, position: [x, .02, z] });
    s.rotation.z = Math.cos(a) * .18; s.rotation.x = Math.sin(a) * .18;
  }
  k.particles(`${effect}-ascending-incandescent-dust`, [0, .65, 0], { parent: g, color: hot, hot, count: 64, spread: .6, speed: .15, up: intervention ? 1.7 : .9, size: .05, start: .16, span: 2.9 });
  if (intervention) for (const p of k.targets) {
    const target = k.group("divine-intervention-visible-destination", p);
    shaft(k, target, "divine-intervention-parted-sky", { color, hot, height: 4, radius: .55, start: .55, span: 2.3 });
    k.cloud("divine-intervention-cloudbreak", [0, 2.3, 0], { parent: target, color, hot, style: "mist", radius: .9, count: 11, stretch: [1.3, .25, 1.3], start: .54, span: 2.4 });
    k.shards("divine-intervention-falling-gold", [0, 2, 0], { parent: target, color: hot, hot, count: 15, radius: .9, size: .035, gravity: .45, start: .65, span: 2.25 });
  }
}

function manifest(k) {
  const [color, hot] = k.profile.colors;
  if (!k.targets.length) {
    k.duration = 1.15;
    sourceMotes(k, "manifest-mind", { color, hot, span: .95, radius: .34 });
    const g = k.group("manifest-source-leaves", k.source);
    for (let i = 0; i < 4; i++) {
      const m = k.mesh("manifest-source-unbound-parchment", new T.BoxGeometry(.19, .025, .26), { parent: g, color: hot, hot, style: "energy" });
      k.updates.push(age => { const e = pulse(age, .06, .95), a = i / 4 * TAU + age * 1.6;
        m.position.set(Math.cos(a) * .3 * e, age * .35 - .12, Math.sin(a) * .3 * e); m.rotation.set(age + i, age * 2 + i, .2); opacity(m, e * .7); });
    }
    return;
  }
  const g = k.group("manifest-mind-apparition", lifted(k.targets[0], 1.15));
  g.userData.ephemeral = true; g.userData.hasRulePosition = false;
  const spine = k.mesh("manifest-book-binding", new T.BoxGeometry(.07, .12, .62), { parent: g, color, hot, style: "energy" });
  const covers = [-1, 1].map(side => {
    const cover = k.mesh("manifest-book-embossed-cover", new T.BoxGeometry(.38, .038, .67), { parent: g, color, hot, style: "energy", position: [side * .2, -.06, 0] }); cover.rotation.z = side * -.17; return cover;
  });
  const leaves = [];
  for (let i = 0; i < (k.economy ? 5 : 9); i++) {
    const pivot = k.group("manifest-page-hinge", [0, .02 + i * .007, 0], g);
    const m = k.mesh("manifest-turning-parchment", new T.BoxGeometry(.33, .012, .56), { parent: pivot, color: 0x8f9b96, hot: 0xd9d3bc, style: "ice", position: [.17, 0, 0], alpha: .36, flow: .15 });
    pivot.userData.page = i; leaves.push({ pivot, m, i });
  }
  for (let i = 0; i < 3; i++) {
    const pts = Array.from({ length: 25 }, (_, j) => { const u = j / 24, a = u * TAU * 1.3 + i * TAU / 3; return [Math.cos(a) * (.3 + u * .14), -.25 + u * 1.25, Math.sin(a) * (.3 + u * .14)]; });
    const ink = k.tube("manifest-suspended-ink-train", pts, { parent: g, color, hot, style: "mist", radius: .045, segments: 40 });
    k.updates.push(age => { ink.rotation.y = -age * .5 + i; opacity(ink, pulse(age, .15, 3.1) * .55); });
  }
  k.particles("manifest-escaped-ink-grains", [0, .15, 0], { parent: g, color, hot, count: 45, spread: .35, size: .04, speed: .18, up: .42, start: .17, span: 3.1, spiral: 1.1 });
  k.updates.push(age => {
    const e = pulse(age, .12, 3.2); spine.material.opacity = e * .57; covers.forEach(m => opacity(m, e * .48));
    g.position.y = k.targets[0].y + 1.15 + Math.sin(age * 2) * .11; g.rotation.y = -.42 + Math.sin(age) * .24; g.rotation.x = .18;
    leaves.forEach(({ pivot, m, i }) => { pivot.rotation.z = -.23 - ease(((age * .7 + i / leaves.length) % 1)) * 2.75; opacity(m, e * .36); });
  });
}

function night(k) {
  const effect = k.event.effect, isSteps = effect === "steps-of-night";
  if (!isSteps) { twilightField(k); return; }
  const [color, hot] = isSteps ? k.profile.colors : [0x283c5f, 0x8ea7d4];
  const center = isSteps ? foot(k) : k.area?.center ?? foot(k), g = k.group(`${effect}-night-field`, center);
  const nativeRadius = k.area ? ((k.area.bounds.maxX - k.area.bounds.minX) + (k.area.bounds.maxZ - k.area.bounds.minZ)) / 4 : .85;
  const radius = isSteps ? .65 : Math.min(k.area?.radius ?? .85, nativeRadius), clip = Boolean(k.area) && !isSteps;
  const vapor = k.cloud(`${effect}-layered-night-vapor`, [0, isSteps ? .12 : .1, 0], { parent: g, color, hot, style: "void", count: isSteps ? 10 : k.economy ? 8 : 12, radius, stretch: [1, isSteps ? .33 : .25, 1], clip, start: .1, span: 3.2, alpha: isSteps ? .45 : .15 });
  if (!isSteps) vapor.scale.y = .18;
  k.particles(`${effect}-luminous-stardust`, [0, isSteps ? .15 : .28, 0], { parent: g, color: hot, hot, count: k.economy ? 44 : 88, spread: radius * .88, size: .035, speed: .025, up: isSteps ? .75 : .07, start: .15, span: 3.3, spiral: isSteps ? 1.9 : .3, clip });
  if (isSteps) {
    for (let i = 0; i < 4; i++) {
      const pts = Array.from({ length: 22 }, (_, j) => { const u = j / 21, a = i * TAU / 4 + u * TAU * 1.2; return [Math.cos(a) * (.15 + u * .27), u * .86, Math.sin(a) * (.15 + u * .27)]; });
      const thread = k.tube("steps-of-night-stellar-slipstream", pts, { parent: g, color, hot, style: "mist", radius: .052, segments: 35 });
      k.updates.push(age => { thread.rotation.y = age * .6; opacity(thread, pulse(age, .12 + i * .03, 2.7) * .64); });
    }
    return;
  }
  const placements = k.area ? k.area.sample(k.economy ? 5 : 9) : Array.from({ length: 6 }, (_, i) => lifted(center, 0).add(new T.Vector3(Math.cos(i) * .55, 0, Math.sin(i) * .55)));
  for (const [i, p] of placements.entries()) {
    const scale = Math.max(.06, Math.min(.19, k.area?.clearance(p.x, p.z) ?? .19));
    const veil = k.mesh("twilight-folded-night-curtain", new T.SphereGeometry(1, 12, 8), { parent: g, color, hot, style: "void", clip, position: p.clone().sub(center), scale: [scale * 1.8, .22, scale * 1.8], alpha: .11 });
    veil.position.y = .2;
    k.updates.push(age => { const e = pulse(age, .12 + i * .015, 3.3); veil.scale.y = .04 + e * .18; veil.rotation.y = age * .12; opacity(veil, e * .11); });
  }
}

function defensive(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect;
  for (const p of supportivePoints(k)) {
    const g = k.group(`${effect}-defensive-body`, lifted(p, .8));
    if (effect === "shield") {
      const shell = k.mesh("shield-refractive-pressure-shell", new T.SphereGeometry(.77, 24, 14), { parent: g, color, hot, style: "shield", alpha: .47, flow: .28 });
      const plates = pieces(k, "shield-broken-lamellar-plates", new T.SphereGeometry(.80, 16, 10, .035, TAU / 5 - .07, .28, 2.35), g,
        { count: 5, color, hot, style: "shield", alpha: .73 });
      k.particles("shield-impact-frosted-grains", [0, 0, .68], { parent: g, color: hot, hot, count: 30, spread: .22, speed: .45, size: .04, start: .15, span: 1.75 });
      k.updates.push(age => { const e = pulse(age, .06, 2.8); opacity(shell, e * .37); shell.scale.setScalar(.12 + ease(age / .25) * .88);
        for (let i = 0; i < 5; i++) plates.apply(i, [0, Math.sin(age * 3 + i) * .025, 0], [0, i / 5 * TAU + age * .1, 0], .89 + e * .13);
        plates.finish(e * .67); });
    } else if (effect === "protection") {
      const plate = k.mesh("protection-gilded-aegis", new T.CylinderGeometry(.36, .64, 1.3, 6, 5, true, -.32, Math.PI * 1.35), { parent: g, color, hot, style: "shield", alpha: .5 });
      plate.rotation.y = -.25; plate.scale.z = .42;
      k.cloud("protection-golden-vapor", [0, -.1, 0], { parent: g, color, hot, style: "mist", radius: .53, count: 9, stretch: [.85, 1.75, .75], start: .1, span: 2.7 });
      const wards = pieces(k, "protection-heavy-satellite-wards", new T.OctahedronGeometry(.13, 0), g, { count: 3, color: hot, hot, style: "ice" });
      k.updates.push(age => { const e = pulse(age, .12, 2.8); for (let i = 0; i < 3; i++) { const a = i * TAU / 3;
        wards.apply(i, [Math.cos(a + age * .55) * .65, .45 + Math.sin(age * 2 + i) * .08, Math.sin(a + age * .55) * .65], [age, a, age * .7], 1); }
        wards.finish(e * .77); });
      k.updates.push(age => { opacity(plate, pulse(age, .1, 2.85) * .55); plate.scale.y = .15 + ease(age / .3) * .85; });
    } else {
      const petals = pieces(k, "bless-falling-golden-petals", new T.SphereGeometry(1, 10, 6), g, { count: 5, color: hot, hot });
      shaft(k, g, "bless-soft-descending-luminance", { color, hot, height: 1.75, radius: .28, start: .1, span: 2.65, position: [0, -.8, 0], style: "mist" });
      k.particles("bless-golden-rain", [0, .9, 0], { parent: g, color: hot, hot, count: 42, spread: .38, up: -.35, speed: .035, gravity: .08, size: .05, start: .11, span: 2.7 });
      k.updates.push(age => { const e = pulse(age, .12, 2.7); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + age * .65;
        petals.apply(i, [Math.cos(a) * .4, .85 - ((age * .5 + i * .17) % 1) * .8, Math.sin(a) * .4], [age + i, a, .8], [.06, .17, .015]); } petals.finish(e * .8); });
    }
  }
}

function psychicSignature(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect, targetPoints = effect === "divination" ? supportivePoints(k) : k.targets;
  if (!targetPoints.length) { sourceMotes(k, effect, { color, hot }); return; }
  for (const p of targetPoints) {
    const g = k.group(`${effect}-mental-phenomenon`, lifted(p, 1.03));
    if (effect === "divination") {
      const lens = k.mesh("divination-condensed-scrying-lens", new T.SphereGeometry(.29, 20, 12), { parent: g, color, hot, style: "shield", scale: [1, 1.25, .44], alpha: .6 });
      const pupil = k.mesh("divination-black-depth", new T.SphereGeometry(.13, 12, 8), { parent: g, color: 0x0d263c, hot: color, style: "void", position: [0, 0, .1], alpha: .8 });
      const splinters = k.shards("divination-suspended-prismatic-cinders", [0, 0, 0], { parent: g, color, hot, count: 16, radius: .58, size: .06, gravity: -.1, start: .12, span: 2.7 });
      splinters.userData.scryingDecor = true;
      k.particles("divination-spectral-thought-grains", [0, .12, 0], { parent: g, color, hot, count: 34, size: .04, spread: .35, up: .12, speed: .1, spiral: .6, start: .12, span: 2.7 });
      k.updates.push(age => { const e = pulse(age, .12, 2.7); opacity(lens, e * .65); opacity(pupil, e * .82); lens.rotation.y = Math.sin(age * .8) * .24; g.position.y = p.y + 1.03 + Math.sin(age * 2) * .11; });
    } else if (effect === "charm") {
      // Petal clusters flowing inward, without a literal cartoon heart sign.
      const count = k.economy ? 7 : 11, petals = pieces(k, "charm-crimson-petals", new T.SphereGeometry(1, 10, 6), g, { count, color, hot, style: "mist" });
      const phases = Array.from({ length: count }, () => k.rng() * TAU);
      k.cloud("charm-perfumed-rose-turbulence", [0, -.15, 0], { parent: g, color, hot, style: "mist", radius: .52, count: 8, start: .2, span: 2.6, stretch: [1, 1.45, 1] });
      k.updates.push(age => { const e = pulse(age, .2, 2.6); for (let i = 0; i < count; i++) { const u = (age * .36 + i / count) % 1, a = phases[i] + age * 1.4;
        petals.apply(i, [Math.cos(a) * (.7 - u * .5), -.6 + u * 1.1, Math.sin(a) * (.7 - u * .5)], [age + phases[i], a, age * .8], [.095, .19, .025]); } petals.finish(e * .65); });
    } else {
      const mirrors = pieces(k, "illusion-displaced-mirror-shards", new T.BoxGeometry(.28, .65, .025), g, { count: 5, color, hot, style: "shield", alpha: .42 });
      k.cloud("illusion-refracted-mirage-haze", [0, -.25, 0], { parent: g, color, hot, style: "mist", count: 7, radius: .62, start: .13, span: 2.6, stretch: [1, 1.3, .3] });
      k.particles("illusion-chromatic-dust", [0, 0, 0], { parent: g, color, hot, count: 34, spread: .55, size: .04, up: .18, speed: .12, start: .15, span: 2.7 });
      k.updates.push(age => { const e = pulse(age, .12, 2.7); for (let i = 0; i < 5; i++) {
        mirrors.apply(i, [(i - 2) * .22 + Math.sin(age * 2 + i) * .08, Math.sin(age * 2 + i) * .12, Math.cos(i + age) * .23], [.15 * Math.sin(age + i), (i - 2) * .3 + age * .16, .12 * Math.sin(age * 2 + i)], 1); } mirrors.finish(e * .54); });
    }
  }
}

function darkSouls(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect, feign = effect === "feign-death";
  const variant = k.event.visualVariant;
  const aura = !feign && ["aura", "orbit"].includes(variant);
  const points = feign || aura ? supportivePoints(k) : k.targets;
  if (!points.length) { sourceMotes(k, effect, { color, hot, style: "void" }); return; }
  for (const p of points) {
    const g = k.group(`${effect}-soul-phenomenon`, lifted(p, feign ? .5 : .7));
    const spirit = ghost(k, g, `${effect}-torn-soul`, color, hot, { scale: feign ? .68 : .8, tail: feign ? .55 : 1.15, clip: Boolean(k.area) });
    const transit = !feign && variant === "projectile";
    const destination = lifted(p, .7);
    if (!feign && ["beam", "tether"].includes(variant)) {
      for (let i = 0; i < 3; i++) {
        const pts = Array.from({ length: 24 }, (_, j) => { const u = j / 23, v = k.source.clone().lerp(destination, u), a = u * TAU * 2 + i * TAU / 3;
          v.y += Math.sin(a) * .10 * Math.sin(u * Math.PI); v.x += Math.cos(a) * .08 * Math.sin(u * Math.PI); return v; });
        const vein = k.tube("necrotic-braided-life-drain", pts, { color, hot, style: "void", radius: .065, segments: 45 });
        k.updates.push(age => opacity(vein, pulse(age, .12 + i * .025, 2.45) * .73));
      }
    }
    k.cloud(`${effect}-blackened-breath`, [0, .1, 0], { parent: g, color: 0x211c31, hot: color, style: "void", radius: aura ? .66 : .52, count: 10, stretch: [1, feign ? .35 : 1.4, 1], start: transit ? .62 : .2, span: transit ? 2.1 : 2.8, clip: Boolean(k.area) });
    k.particles(`${effect}-soul-ash`, [0, .32, 0], { parent: g, color, hot, count: 45, spread: .47, up: feign ? -.35 : .8, gravity: feign ? .08 : -.12, speed: .18, size: .04, start: transit ? .63 : .2, span: transit ? 2 : 2.6, clip: Boolean(k.area) });
    k.updates.push(age => { const u = clamp((age - .25) / 2.55), e = pulse(age, .25, 2.55);
      spirit.position.set(Math.sin(age * 2) * .08, feign ? -.55 * ease(u) : .15 + u * .9, 0); spirit.scale.set(.7, feign ? .7 * (1 - .7 * u) : .7 + u * .22, .7);
      if (transit) { const travel = clamp((age - .13) / .5), v = k.source.clone().lerp(destination, travel).sub(destination);
        spirit.position.add(v); spirit.position.y += Math.sin(travel * Math.PI) * .15; }
      if (aura) { spirit.position.x = Math.sin(age * .7) * .39; spirit.position.z = Math.cos(age * .7) * .39; }
      spirit.rotation.y = age * -.45; spirit.userData.parts.forEach(m => opacity(m, e * .55)); });
  }
}

function portals(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect;
  if (effect === 'teleport') { mistyTransit(k); return; }
  const points = effect === "teleport" ? [foot(k), ...k.targets] : k.targets;
  if (!points.length) { sourceMotes(k, effect, { color, hot, style: "void" }); return; }
  for (const [i, p] of points.slice(0, 8).entries()) {
    if (effect === "summon" && k.event.visualVariant === "weapon") {
      const weapon = k.group("summon-ephemeral-sacred-weapon", lifted(p, 1));
      weapon.userData.summonedDocument = false;
      const blade = k.mesh("summon-forged-spectral-sword", ribbonGeometry([[0, -.15, 0], [0, .32, 0], [0, .65, 0], [0, .81, 0]], [.045, .14, .11, .001], .05), { parent: weapon, color, hot, style: "ice" });
      const crossguard = k.mesh("summon-spectral-sword-crossguard", new T.BoxGeometry(.55, .065, .085), { parent: weapon, color, hot, style: "energy", position: [0, -.13, 0] });
      const hilt = k.mesh("summon-spectral-sword-hilt", new T.CylinderGeometry(.045, .055, .32, 8), { parent: weapon, color, hot, style: "energy", position: [0, -.31, 0] });
      k.cloud("summon-sacred-weapon-forging-breath", [0, .2, 0], { parent: weapon, color, hot, style: "flame", radius: .38, count: 8, start: .14, span: 2.4, stretch: [.8, 2, .8] });
      k.shards("summon-forging-sparks", [0, .2, 0], { parent: weapon, color, hot, count: 13, radius: .46, size: .035, gravity: .1, start: .3, span: 2.2 });
      k.updates.push(age => { const e = pulse(age, .1, 2.85); weapon.position.y = p.y + 1 + Math.sin(age * 2) * .1; weapon.rotation.set(.12, age * .38, -.27); [blade, crossguard, hilt].forEach(m => opacity(m, e * .78)); });
      continue;
    }
    const g = k.group(`${effect}-dimensional-rift`, lifted(p, .82));
    const core = k.mesh(`${effect}-rift-depth`, new T.SphereGeometry(1, 18, 12), { parent: g, color: 0x100d20, hot: color, style: "void", scale: [.40, .91, .055], alpha: .93 });
    const surfaces = [-1, 1].map(side => {
      const pts = Array.from({ length: 24 }, (_, j) => { const u = j / 23; return [side * (.12 + Math.sin(u * Math.PI) * .31) + Math.sin(u * 28) * .035, -.88 + u * 1.76, 0]; });
      return k.mesh(`${effect}-torn-rift-lip`, ribbonGeometry(pts, pts.map((_, j) => .02 + Math.sin(j / 23 * Math.PI) * .10), .025), { parent: g, color, hot, style: "flame" });
    });
    const dust = k.shards(`${effect}-levitating-rift-debris`, [0, -.3, 0], { parent: g, color, hot, count: 15, radius: .63, size: .05, gravity: -.08, start: .12 + i * .035, span: 2.35 });
    dust.userData.decorativeOnly = true;
    k.particles(`${effect}-rift-suction-grains`, [0, 0, 0], { parent: g, color, hot, count: 45, spread: .64, speed: -.15, up: .04, spiral: -1.4, size: .04, start: .16, span: 2.35 });
    if (effect === "summon") {
      const apparition = ghost(k, g, "summoning-brief-unformed-echo", color, hot, { scale: .55, tail: .45 });
      k.updates.push(age => { const e = pulse(age, .65, 1.7); apparition.userData.parts.forEach(m => opacity(m, e * .37)); apparition.position.y = -.5 + ease((age - .6) / .55) * .4; });
      g.userData.summonedDocument = false;
    }
    k.updates.push(age => { const e = pulse(age, .1 + i * .035, 2.4); core.scale.x = .4 * (.08 + e * .92); core.scale.y = .91 * (.25 + e * .75); opacity(core, e * .88); surfaces.forEach(m => { m.scale.x = .1 + e * .9; opacity(m, e * .9); }); });
  }
}

function guardians(k) {
  const color = 0x967431, hot = 0xe9b85e;
  if (!k.area) { sourceMotes(k, "spirit-guardians", { color, hot, style: "mist", span: 1.3, radius: .4 }); return; }
  const g = k.group("spirit-guardians-native-field", k.area.center), count = k.economy ? 3 : 5;
  g.userData.nativeFootprint = k.area.points.map(p => [...p]);
  const placements = k.area.sample(count);
  for (const [i, p] of placements.entries()) {
    const a = i / Math.max(1, placements.length) * TAU, spirit = ghost(k, g, "guardian-robed-spectral-body", color, hot, { scale: .74, tail: .8, phase: a, clip: true, hoodColor: 0xc38c27, hoodHot: 0xf2b649, hoodStyle: "mist" });
    spirit.position.copy(p).sub(k.area.center); spirit.position.y = .9;
    const base = spirit.position.clone();
    k.updates.push(age => {
      const e = pulse(age, .15, 3.6), drift = Math.min(.22, k.area.clearance(p.x, p.z) * .55);
      spirit.position.set(base.x + Math.sin(a + age * .8) * drift, .9 + Math.sin(age * 2 + a) * .17, base.z + Math.cos(a + age * .8) * drift);
      spirit.rotation.y = a - age * .45; spirit.visible = k.area.contains(spirit.position.x + k.area.center.x, spirit.position.z + k.area.center.z);
      spirit.userData.parts.forEach(m => opacity(m, e * (m === spirit.userData.hood ? .28 : .53)));
    });
  }
  const radius = Math.min(k.area.radius, ((k.area.bounds.maxX - k.area.bounds.minX) + (k.area.bounds.maxZ - k.area.bounds.minZ)) / 4);
  const mist = k.cloud("guardians-sacred-mist-field", [0, .09, 0], { parent: g, color, hot, style: "mist", radius, count: k.economy ? 7 : 10, stretch: [1, .16, 1], clip: true, start: .15, span: 3.6, alpha: .1 });
  mist.scale.y = .15;
  k.particles("guardians-spectral-ash-field", [0, .28, 0], { parent: g, color, hot, count: 60, spread: radius * .84, up: .12, speed: .025, size: .028, start: .2, span: 3.5, spiral: .4, clip: true });
}

function physical(k) {
  const [color, hot] = k.profile.colors, effect = k.event.effect, offensive = ["sneak-attack", "precision-strike", "claw-strike"].includes(effect);
  if (offensive) {
    const g = k.group(`${effect}-source-weapon-cue`, k.source);
    blade(k, g, `${effect}-source-cut`, { color, hot, radius: .36, span: .65, rotation: effect === "precision-strike" ? -.45 : .4 });
    for (const p of k.targets) {
      const hit = k.group(`${effect}-target-cut`, lifted(p, .7));
      if (effect === "claw-strike") {
        for (let i = 0; i < 3; i++) {
          const pts = Array.from({ length: 15 }, (_, j) => { const u = j / 14; return [-.45 + u * .9, .5 - u * .95 + i * .13, Math.sin(u * Math.PI) * .04]; });
          const m = k.mesh("claw-three-deep-tearing-gashes", ribbonGeometry(pts, pts.map((_, j) => .012 + Math.sin(j / 14 * Math.PI) * .065), .023), { parent: hit, color, hot, style: "slash" });
          k.updates.push(age => { const e = pulse(age, .17 + i * .035, .88); m.scale.x = .12 + ease((age - .13) / .16) * .88; opacity(m, e * .8); });
        }
      } else if (effect === "sneak-attack") {
        blade(k, hit, "sneak-attack-shadow-crosscut", { color, hot, radius: .63, start: .2, span: .8, rotation: -.8 });
        blade(k, hit, "sneak-attack-reverse-shadow-cut", { color: 0x282c40, hot, radius: .51, start: .23, span: .95, rotation: .7, reverse: true, style: "void" });
        k.cloud("sneak-attack-shadow-splinters", [0, 0, 0], { parent: hit, color: 0x2d263f, hot: color, style: "void", radius: .34, count: 6, start: .22, span: .9, stretch: [1.5, .45, 1] });
      } else {
        const lance = k.mesh("precision-strike-compressed-lance", new T.ConeGeometry(.065, .86, 6), { parent: hit, color, hot, style: "slash" }); lance.rotation.z = Math.PI / 2;
        k.updates.push(age => { const u = clamp((age - .17) / .37); lance.position.x = -.48 + u * .85; lance.scale.y = .2 + Math.sin(u * Math.PI) * .8; opacity(lance, pulse(age, .17, .6) * .95); });
      }
      k.shards(`${effect}-contact-fragments`, [0, 0, 0], { parent: hit, color: hot, hot, count: 10, radius: .5, size: .04, start: .25, span: .82, gravity: .6 });
    }
    return;
  }
  const g = k.group(`${effect}-movement-cue`, foot(k));
  g.userData.visualOnlyMotion = true;
  if (["dash", "disengage"].includes(effect)) {
    const split = effect === "disengage", trails = split ? 2 : 3;
    for (let i = 0; i < trails; i++) {
      const side = split ? (i ? 1 : -1) : (i - 1) * .3;
      const pts = Array.from({ length: 15 }, (_, j) => { const u = j / 14; return [split ? side * u * .7 : side + Math.sin(u * Math.PI) * .13, .05 + Math.sin(u * Math.PI) * (split ? .4 : .15), -.7 + u * 1.4]; });
      const m = k.mesh(split ? "disengage-diverging-slipstream" : "dash-compressed-ground-shear", ribbonGeometry(pts, pts.map((_, j) => .008 + Math.sin(j / 14 * Math.PI) * .075), .014), { parent: g, color, hot, style: "mist" });
      k.updates.push(age => { const u = clamp(age / 1.3); m.position.z = -.2 + u * .45; m.scale.setScalar(.35 + ease(age / .25) * .65); opacity(m, pulse(age, .02, 1.15) * .75); });
    }
    k.particles(`${effect}-scattered-foot-dust`, [0, .1, 0], { parent: g, color, hot, count: 24, spread: .36, speed: .45, up: .1, gravity: .1, start: .02, span: 1.15, size: .04 });
  } else if (effect === "aim") {
    const diamond = k.mesh("aim-tapered-focus-crystal", new T.OctahedronGeometry(.09, 0), { parent: g, color, hot, style: "ice", position: [.28, .8, .26], scale: [.45, 1.8, .45] });
    const compressed = k.cloud("aim-held-breath-condensation", [0, .6, .2], { parent: g, color, hot, style: "mist", radius: .22, count: 5, start: .07, span: 1.5, stretch: [.7, 1.4, .5] });
    compressed.userData.noTargetLock = true;
    k.updates.push(age => { const e = pulse(age, .07, 1.5); opacity(diamond, e * .7); diamond.scale.set(.45 * (.5 + e * .5), 1.8, .45); });
  } else {
    const radius = effect === "shadow-veil" ? .75 : .52;
    k.cloud(`${effect}-draped-shadow-smoke`, [0, .55, 0], { parent: g, color: 0x161d29, hot: color, style: "void", radius, count: k.economy ? 8 : 13, start: .1, span: effect === "hide" ? 1.75 : 2.5, stretch: [.8, 1.6, .8] });
    k.particles(`${effect}-withdrawing-cinders`, [0, .45, 0], { parent: g, color, hot, count: 35, spread: radius * .7, speed: -.12, up: -.17, start: .15, span: 1.8, size: .03, spiral: -.9 });
    if (effect === "shadow-veil") for (let i = 0; i < 3; i++) {
      const pts = Array.from({ length: 18 }, (_, j) => { const u = j / 17, a = i * TAU / 3 + u * TAU; return [Math.cos(a) * (.4 - .18 * u), u * 1.25, Math.sin(a) * (.4 - .18 * u)]; });
      const m = k.tube("shadow-veil-folded-darkness", pts, { parent: g, color, hot, style: "void", radius: .1, segments: 30 });
      k.updates.push(age => { m.rotation.y = -age * .45; opacity(m, pulse(age, .1, 2.35) * .35); });
    }
    if (effect === "shadow-veil" && k.area) {
      k.cloud("shadow-veil-native-ground-mantle", lifted(k.area.center, .12), { color: 0x172030, hot: color, style: "void", radius: k.area.radius, count: k.economy ? 10 : 18, stretch: [1, .17, 1], clip: true, start: .14, span: 2.4 });
      k.particles("shadow-veil-native-silenced-foot-dust", lifted(k.area.center, .18), { color, hot, count: 65, spread: k.area.radius * .9, speed: .01, up: .035, size: .03, clip: true, start: .15, span: 2.4 });
    }
  }
}

function mark(k) {
  const [color, hot] = k.profile.colors;
  if (k.event.visualVariant === "weapon") {
    const weapon = k.group("mark-ephemeral-enchanted-blade", k.source);
    const blade = k.mesh("mark-forged-shadow-blade", ribbonGeometry([[0, -.15, 0], [0, .3, 0], [0, .62, 0], [0, .78, 0]], [.04, .13, .10, .001], .045), { parent: weapon, color, hot, style: "void" });
    const hilt = k.mesh("mark-shadow-blade-hilt", new T.CylinderGeometry(.035, .05, .28, 8), { parent: weapon, color, hot, style: "energy", position: [0, -.28, 0] });
    k.cloud("mark-shadow-blade-dark-breath", [0, .2, 0], { parent: weapon, color: 0x171420, hot: color, style: "void", radius: .34, count: 8, stretch: [.7, 1.6, .6], start: .12, span: 2.5 });
    k.particles("mark-shadow-blade-incandescent-filings", [0, .15, 0], { parent: weapon, color, hot, count: 35, spread: .2, speed: .15, up: .23, size: .04, start: .2, span: 2.3 });
    k.updates.push(age => { const e = pulse(age, .1, 2.65); opacity(blade, e * .75); opacity(hilt, e * .68); weapon.rotation.set(.1, age * .32, -.55); });
    return;
  }
  sourceMotes(k, "hunter-mark", { color, hot, span: .8, radius: .2 });
  for (const p of k.targets) {
    const g = k.group("hunter-mark-target-scent", lifted(p, .76));
    // Three toothlike pieces contract toward the target; no cartoon bullseye.
    const teeth = pieces(k, "hunter-mark-bloodstone-teeth", new T.ConeGeometry(.075, .39, 5), g, { count: 3, color, hot, style: "slash" });
    k.updates.push(age => { const e = pulse(age, .25, 2.25), d = .58 - ease((age - .25) / .4) * .2;
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3; teeth.apply(i, [Math.cos(a) * d, .10 + Math.sin(age * 2 + i) * .06, Math.sin(a) * d], [0, 0, a + Math.PI / 2], 1); } teeth.finish(e * .77); });
    k.cloud("hunter-mark-copper-scent-breath", [0, 0, 0], { parent: g, color, hot, style: "mist", radius: .41, count: 6, start: .23, span: 2.2, stretch: [.8, 1.4, .8] });
    k.particles("hunter-mark-scent-flecks", [0, .14, 0], { parent: g, color, hot, count: 26, spread: .35, speed: .12, up: .26, spiral: .6, start: .25, span: 2.15, size: .04 });
  }
}

function rope(k) {
  const [color, hot] = k.profile.colors, points = k.targets.length ? [k.targets[0]] : [foot(k)];
  for (const p of points) {
    const g = k.group("rope-trick-ephemeral-rope", p), placed = k.targets.length > 0;
    const pts = Array.from({ length: 30 }, (_, i) => { const u = i / 29; return [.06 * Math.sin(u * 12), .18 + u * (placed ? 2.15 : .7), .06 * Math.cos(u * 13)]; });
    const cord = k.tube("rope-trick-twisted-material-cord", pts, { parent: g, color, hot, style: "energy", radius: .035, segments: 45 });
    const lip = k.mesh("rope-trick-dark-extradimensional-pocket", new T.SphereGeometry(.38, 16, 10), { parent: g, color: 0x171325, hot: color, style: "void", position: [0, placed ? 2.4 : .9, 0], scale: [1, .18, .85] });
    k.particles("rope-trick-pocket-motes", [0, placed ? 2.3 : .75, 0], { parent: g, color, hot, count: 26, spread: .23, up: -.15, speed: .07, start: .22, span: placed ? 2.6 : 1.3, size: .04, spiral: .7 });
    k.updates.push(age => { const e = pulse(age, .14, placed ? 2.6 : 1.3); cord.scale.y = .12 + ease((age - .15) / .65) * .88; opacity(cord, e * .72); opacity(lip, e * .75); lip.scale.x = e; lip.scale.z = e * .85; });
  }
}

function fear(k) {
  const [color, hot] = k.profile.colors;
  sourceMotes(k, "fear", { color, hot, style: "void", span: 1.05, radius: .35 });
  const positions = k.area ? k.area.sample(k.economy ? 3 : 5) : k.targets;
  for (const p of positions) {
    const g = k.group("fear-nightmare-echo", lifted(p, .86));
    for (let i = 0; i < 2; i++) {
      const face = ghost(k, g, "fear-shattered-spectral-visage", color, hot, { scale: .65, tail: .6, phase: i * 2, clip: Boolean(k.area) });
      k.updates.push(age => { const e = pulse(age, .22 + i * .07, 2.45); face.position.set((i ? 1 : -1) * (.38 + age * .06), .22 + Math.sin(age * 2 + i) * .12, -.05); face.rotation.y = age * (i ? .3 : -.3); face.userData.parts.forEach(m => opacity(m, e * .48)); });
    }
    k.cloud("fear-unravelling-black-breath", [0, -.2, 0], { parent: g, color: 0x27142f, hot: color, style: "void", radius: .57, count: 9, stretch: [1.3, 1.3, .7], start: .25, span: 2.4, clip: Boolean(k.area) });
    k.particles("fear-fleeing-thought-ash", [0, .24, 0], { parent: g, color, hot, count: 36, spread: .3, speed: .25, up: .55, start: .3, span: 2.3, size: .04, clip: Boolean(k.area) });
  }
}

function heal(k) {
  const [color, hot] = k.profile.colors;
  for (const p of supportivePoints(k)) {
    const g = k.group("healing-rejuvenation", p), count = k.economy ? 6 : 9;
    if (k.event.visualVariant === "orbit") {
      const spirit = ghost(k, g, "healing-spirit-brief-restorative-echo", color, hot, { scale: .6, tail: .65 });
      k.cloud("healing-spirit-body-pollen-breath", [0, .4, 0], { parent: g, color, hot, style: "mist", count: 8, radius: .47, start: .15, span: 2.5 });
      k.particles("healing-spirit-pollen-train", [0, .45, 0], { parent: g, color: hot, hot, count: 48, spread: .42, speed: .11, up: .2, spiral: .75, size: .04, start: .15, span: 2.5 });
      k.updates.push(age => { const e = pulse(age, .15, 2.5); spirit.position.set(Math.sin(age) * .24, .75 + Math.sin(age * 2) * .12, Math.cos(age) * .24); spirit.rotation.y = -age * .5; spirit.userData.parts.forEach(m => opacity(m, e * .58)); });
      continue;
    }
    const leaves = pieces(k, "healing-luminous-opening-petals", new T.SphereGeometry(1, 12, 8), g, { count, color: 0x668f6d, hot: 0xe4d899, style: "energy" });
    vaporSheets(k, g, 'healing-body-soft-reconstruction', { radius: .44, height: 1.13, color: 0x426d55, hot: 0xc4d899, count: 6, start: .1, span: 2.5, alpha: .48, rise: .38 });
    k.particles("healing-ascending-gold-pollen", [0, .25, 0], { parent: g, color: hot, hot, count: 56, spread: .4, up: .6, speed: .035, size: .05, start: .12, span: 2.55, spiral: .6 });
    k.updates.push(age => { const e = pulse(age, .15, 2.5); for (let i = 0; i < count; i++) { const a = i / count * TAU + age * .5, u = (age * .33 + i * .13) % 1, r = .2 + u * .29;
      leaves.apply(i, [Math.cos(a) * r, .1 + u * 1.3, Math.sin(a) * r], [.4 + u, a, .7], [.10, .30, .035]); } leaves.finish(e * .82); });
  }
}

function guidingBolt(k) {
  const [color, hot] = k.profile.colors;
  sourceMotes(k, "guiding-bolt", { color, hot, style: "flame", radius: .29, span: .9 });
  for (const p of k.targets) {
    const end = lifted(p, .75), direction = end.clone().sub(k.source), g = k.group("guiding-bolt-incandescent-projectile", k.source);
    const body = k.mesh("guiding-bolt-heavy-stellar-lance", new T.ConeGeometry(.11, .74, 10), { parent: g, color, hot, style: "flame", flow: 2 });
    body.rotation.x = Math.PI / 2;
    const aura = k.cloud("guiding-bolt-turbulent-comet-tail", [0, 0, -.27], { parent: g, color, hot, style: "flame", radius: .22, count: 7, stretch: [.8, .8, 2.8], start: .13, span: .75 });
    const hit = k.group("guiding-bolt-starburst-impact", end);
    k.cloud("guiding-bolt-scorching-white-gold-impact", [0, 0, 0], { parent: hit, color, hot, style: "flame", count: 10, radius: .58, start: .67, span: 1.4, stretch: [1.2, 1.2, 1.2] });
    k.shards("guiding-bolt-stellar-fragments", [0, 0, 0], { parent: hit, color, hot, count: 17, radius: .8, size: .045, gravity: .25, start: .7, span: 1.6 });
    k.particles("guiding-bolt-clinging-luminous-ash", [0, 0, 0], { parent: hit, color: hot, hot, count: 46, spread: .47, speed: .08, up: .2, size: .05, start: .75, span: 1.9 });
    k.updates.push(age => { const u = clamp((age - .13) / .57); g.position.copy(k.source).addScaledVector(direction, u); g.lookAt(g.position.clone().add(direction)); body.visible = age >= .13 && age <= .75; aura.visible = age >= .13 && age <= .83; opacity(body, pulse(age, .1, .73) * .95); });
  }
}

export const SIGNATURE_EFFECTS = Object.freeze([
  "divine-smite", "divine-soul", "manifest-mind", "twilight-sanctuary", "radiant-form", "divine-intervention", "steps-of-night",
  "necrotic", "feign-death", "shield", "protection", "bless", "divination", "charm", "illusion", "teleport", "summon", "spirit-guardians",
  "sneak-attack", "precision-strike", "claw-strike", "dash", "disengage", "hide", "aim", "shadow-veil", "mark", "rope-trick", "fear",
  "heal", "sacred-flame", "guiding-bolt"
]);

export function buildSignatureVisual(k) {
  const effect = k.event.effect;
  if (!SIGNATURE_EFFECTS.includes(effect)) return false;
  k.root.userData.signatureStyle = effect;
  if (effect === "divine-smite") holyStrike(k);
  else if (["divine-soul", "radiant-form", "divine-intervention", "sacred-flame"].includes(effect)) radiant(k);
  else if (effect === "manifest-mind") manifest(k);
  else if (["twilight-sanctuary", "steps-of-night"].includes(effect)) night(k);
  else if (["shield", "protection", "bless"].includes(effect)) defensive(k);
  else if (["divination", "charm", "illusion"].includes(effect)) psychicSignature(k);
  else if (["necrotic", "feign-death"].includes(effect)) darkSouls(k);
  else if (["teleport", "summon"].includes(effect)) portals(k);
  else if (effect === "spirit-guardians") guardians(k);
  else if (["sneak-attack", "precision-strike", "claw-strike", "dash", "disengage", "hide", "aim", "shadow-veil"].includes(effect)) physical(k);
  else if (effect === "mark") mark(k);
  else if (effect === "rope-trick") rope(k);
  else if (effect === "fear") fear(k);
  else if (effect === "heal") heal(k);
  else if (effect === "guiding-bolt") guidingBolt(k);
  return true;
}

