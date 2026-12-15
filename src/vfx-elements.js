import * as T from "three";
import { vaporSheets, jaggedGeometry, strikeEnvelope, impactWave } from './vfx-polish.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const phase = (age, start, span) => clamp((age - start) / span);
const pulse = (age, start, span) => Math.sin(phase(age, start, span) * Math.PI);
const V = value => value?.isVector3 ? value.clone() : new T.Vector3(...value);
const COUNT = (kit, detailed, small) => kit.economy ? small : detailed;
const ELEMENTS = new Set(["fire", "lightning", "cold", "acid", "poison", "thunder", "force", "psychic", "cloud", "wall", "wind", "ensnare", "thorns", "arcane"]);

// This module makes bodies, streaks, debris and smoke. The shared kernel owns
// shader noise, native-footprint clipping, age updates and resource disposal.
// No layer below creates a gameplay area, condition, summon, light or document.
function fade(kit, object, start, span, fn = () => {}) {
  kit.updates.push(age => {
    const u = phase(age, start, span), a = pulse(age, start, span);
    object.visible = age >= start && age < start + span;
    object.material && (object.material.opacity = a);
    fn(u, age, a);
  });
  return object;
}
function body(kit, group, name, geometry, style, color, hot, clip, position = [0, 0, 0], scale = [1, 1, 1]) {
  return kit.mesh(name, geometry, { parent: group, style, color, hot, clip, position, scale });
}
function cluster(kit, group, name, geometry, style, color, hot, clip, cells, transform, start = .5, span = 2.8) {
  const mesh = new T.InstancedMesh(geometry, kit.material(style, { color, hot, clip }), cells.length);
  mesh.name = name; mesh.frustumCulled = false; group.add(mesh);
  const dummy = new T.Object3D();
  fade(kit, mesh, start, span, (u, age) => {
    for (let i = 0; i < cells.length; i++) {
      dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      transform(dummy, cells[i], i, u, age); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}
function curlPoints(radius, height, turns, count = 27, offset = 0) {
  return Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1), a = u * TAU * turns + offset;
    return new T.Vector3(Math.cos(a) * radius * (1 - u * .35), u * height, Math.sin(a) * radius * (1 - u * .35));
  });
}
function burst(kit, group, tag, radius, color, hot, clip, start = .65) {
  kit.particles(`${tag}-hot-fragments`, [0, radius * .4, 0], { parent: group, color: hot, hot,
    count: COUNT(kit, 68, 30), size: .045, spread: radius * .75, speed: radius * 1.8,
    up: radius * .5, gravity: radius * .8, start, span: 2, clip });
  kit.shards(`${tag}-solid-fragments`, [0, radius * .15, 0], { parent: group, color, hot,
    count: COUNT(kit, 15, 7), radius, size: .07 * radius, gravity: radius * 1.7, start, span: 1.8, clip });
}
function smoke(kit, group, tag, radius, clip, { start = .9, span = 2.5, color = 0x30333e, hot = 0x665755, stretch = [1.3, .8, 1.3] } = {}) {
  kit.cloud(`${tag}-after-smoke`, [0, radius * .3, 0], { parent: group, style: "smoke", color, hot,
    radius, count: COUNT(kit, 9, 4), start, span, clip, stretch });
}
function targetData(kit) {
  if (kit.area) {
    const { bounds, radius } = kit.area;
    return [{ position: kit.area.center, radius: Math.max(.28, Math.min(12, radius,
      Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * .5)), clip: true, area: kit.area }];
  }
  if (kit.event.templateId) return [];
  return kit.targets.slice(0, 8).map(position => ({ position, radius: .68, clip: false, area: null }));
}
function sites(data, kit, count) {
  if (data.area) return data.area.sample(count).map(p => p.clone().sub(data.position));
  return Array.from({ length: count }, (_, i) => {
    const a = i / count * TAU + kit.rng() * .5, r = data.radius * (.35 + .45 * kit.rng());
    return new T.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  });
}
function travel(kit, destination, profile, index, radius = .075) {
  const begin = kit.source, end = destination.clone().add(new T.Vector3(0, .65, 0));
  const color = kit.profile.colors[0], hot = kit.profile.colors[1], isMissile = ["projectile","swarm"].includes(kit.event.visualVariant) && profile === "arcane";
  const orb = kit.mesh(`${profile}-travel-core-${index}`, new T.IcosahedronGeometry(radius, 1), { style: profile === "fire" ? "flame" : "energy", color, hot });
  const launch = kit.timing.launch + index * .06, arrival = kit.timing.impact;
  const tail = kit.cloud(`${profile}-travel-wake-${index}`, begin, { style: profile === "fire" ? "flame" : "energy", color, hot,
    radius: radius * 2.8, count: COUNT(kit, 5, 3), start: launch, span: arrival - launch, stretch: [1, 1, 1] });
  orb.userData.arrival = arrival;
  fade(kit, orb, launch, arrival - launch, u => {
    orb.position.copy(begin).lerp(end, u);
    orb.position.y += Math.sin(u * Math.PI) * (isMissile ? .6 + index * .18 : .22);
    if (isMissile) orb.position.x += Math.sin(u * Math.PI) * (index - 1) * .36;
    orb.rotation.set(u * 4, u * 9, 0);
    tail.position.copy(orb.position);
    orb.material.opacity = u < 1 ? Math.min(1, u * 12) : 0;
  });
}

function directedBeam(kit, destination, profile, index) {
  const [color, hot] = kit.profile.colors, begin = kit.source.clone(), end = destination.clone().add(new T.Vector3(0, .7, 0));
  const tether = kit.event.visualVariant === "tether", direction = end.clone().sub(begin), side = new T.Vector3(-direction.z, 0, direction.x).normalize();
  for (let i = 0; i < (tether ? 2 : 3); i++) {
    const points = Array.from({ length: 19 }, (_, j) => {
      const u = j / 18, p = begin.clone().lerp(end, u);
      const waviness = tether ? .16 : profile === "lightning" ? .15 : .025;
      p.addScaledVector(side, Math.sin(u * TAU * (tether ? 2 : 4) + i) * Math.sin(u * Math.PI) * waviness);
      p.y += Math.sin(u * TAU * 3 + i) * waviness * .4;
      return p;
    });
    const strand = kit.tube(`${profile}-${tether ? "living-tether" : "directed-ray"}-${index}-${i}`, points, {
      radius: tether ? .018 + i * .012 : .025 + i * .025, style: profile === "fire" ? "flame" : "beam", color: i ? color : hot, hot,
      segments: 40 });
    fade(kit, strand, .3 + i * .035, tether ? 2.2 : .85, (u, age) => { strand.material.opacity *= .7 + .3 * Math.sin(age * (tether ? 8 : 21) + i); });
  }
}

function nativeBeam(kit, group, data) {
  const pair = data.area.spine(), [color, hot] = kit.profile.colors;
  const points = pair.map(p => p.clone().sub(data.position).add(new T.Vector3(0, .55, 0)));
  const middle = pair[0].clone().lerp(pair[1], .5);
  const radius = Math.max(.035, Math.min(.38, data.area.clearance(middle.x, middle.z) * .6));
  for (let i = 0; i < 2; i++) {
    const beam = kit.tube(`${kit.event.effect}-native-area-flow-beam-${i}`, points, { parent: group,
      radius: radius * (i ? .5 : 1), style: kit.event.effect === "fire" ? "flame" : "beam", color: i ? hot : color, hot,
      clip: true, segments: 28 });
    fade(kit, beam, .4 + i * .045, 1.45);
  }
}

function stormAccent(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  const freeze = kit.event.effect === "cold";
  kit.cloud(`${kit.event.effect}-storm-canopy`, [0, r * 1.6 + 1.3, 0], { parent: group, style: "smoke", color: 0x3f4b60, hot: color,
    radius: r * .9, count: COUNT(kit, 8, 4), start: .36, span: 2.8, clip, stretch: [1.2, .42, 1.2] });
  const stones = sites(data, kit, COUNT(kit, 17, 8)).map(p => ({ p, s: r * (.05 + kit.rng() * .045) }));
  cluster(kit, group, `${kit.event.effect}-falling-storm-bodies`, new T.IcosahedronGeometry(1, 0), freeze ? "ice" : "energy", color, hot, clip,
    stones, (dummy, cell, i, u, age) => {
      const progress = phase(age, .53 + i * .071, .82);
      dummy.position.set(cell.p.x, (r * 1.7 + 1.3) * (1 - progress * progress), cell.p.z);
      dummy.scale.setScalar(progress > 0 && progress < 1 ? cell.s : 0); dummy.rotation.set(progress * 7, i, progress * 5);
    }, .5, 2.2);
}

function vortexAccent(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  for (let i = 0; i < COUNT(kit, 5, 3); i++) {
    const helix = kit.tube(`${kit.event.effect}-converging-vortex-arm-${i}`, curlPoints(r * (.75 + i * .06), r * 1.3, 1.8, 33, i / 5 * TAU),
      { parent: group, radius: r * .07, style: kit.event.effect === "wind" ? "mist" : "energy", color, hot, clip, segments: 44 });
    fade(kit, helix, .52 + i * .03, 2.5, (u, age) => { helix.rotation.y = -age * 2.5; helix.scale.setScalar(1 - u * .7); });
  }
  const core = body(kit, group, `${kit.event.effect}-vortex-collapse-heart`, new T.SphereGeometry(r * .4, 16, 10), "void", color, hot, clip,
    [0, r * .7, 0], [1, 1.65, 1]);
  fade(kit, core, .7, 1.8, (u, age) => { core.scale.setScalar(.3 + Math.sin(u * Math.PI)); core.rotation.y = -age * 2; });
}

function weaponAccent(kit) {
  const [color, hot] = kit.profile.colors, source = kit.source;
  const aim = kit.targets[0]?.clone().sub(source), yaw = aim ? Math.atan2(aim.x, aim.z) : 0;
  const group = kit.group(`${kit.event.effect}-weapon-charge`, source); group.rotation.y = yaw;
  const blade = body(kit, group, `${kit.event.effect}-charged-blade-silhouette`, new T.BoxGeometry(.075, .9, .035),
    kit.event.effect === "fire" ? "flame" : "energy", color, hot, false, [.38, .12, .12]);
  blade.rotation.z = -.38;
  const wake = kit.cloud(`${kit.event.effect}-weapon-energy-sheath`, [.4, .22, .12], { parent: group, style: kit.event.effect === "fire" ? "flame" : "energy",
    color, hot, radius: .25, count: 5, start: .15, span: 1.25, stretch: [.7, 2.6, .7] });
  fade(kit, blade, .14, 1.3, u => { blade.rotation.z = -.38 - u * 1.7; blade.position.x = .38 + Math.sin(u * Math.PI) * .35; wake.position.copy(blade.position); });
}

function fire(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  const fan = kit.event.visualVariant === "cone";
  const samples = sites(data, kit, COUNT(kit, fan ? 18 : 13, 7)).map(p => ({ p, s: .7 + kit.rng() * .4, twist: kit.rng() * TAU }));
  const plumes = cluster(kit, group, "fire-roiling-plumes", new T.SphereGeometry(1, 12, 8), "flame", color, hot, clip,
    samples, (dummy, cell, i, u, age) => {
      const progress = phase(age, .56 + i * .012, 1.7), grow = Math.min(1, progress * 7), a = pulse(age, .56 + i * .012, 1.7);
      const s = (data.area ? Math.max(.24, r * .27) : r * .54) * cell.s * grow;
      dummy.position.copy(cell.p); dummy.position.y += r * (.16 + progress * .55);
      dummy.scale.set(s * (1 + progress * .2), s * (fan ? 1.3 : 2.3) * (.5 + a), s);
      dummy.rotation.y = cell.twist + age * .13;
    }, .54, 2.1);
  plumes.userData.elementBody = "flame-plume";
  const core = body(kit, group, "fire-incandescent-core", new T.SphereGeometry(1, 16, 10), "flame", hot, 0xffffdc, clip, [0, r * .45, 0], [r * .4, r * .65, r * .4]);
  fade(kit, core, .54, .82, u => core.scale.set(r * (.2 + u * .55), r * (.45 + u * 1.2), r * (.2 + u * .55)));
  burst(kit, group, "fire", r, 0xca4e24, hot, clip);
  smoke(kit, group, "fire", r * .72, clip);
}
function lightning(kit, group, data) {
  const { clip } = data, r = data.radius, color = 0x5489ff, hot = 0xdbf2ff, start = kit.timing.impact;
  const nativeLine = data.area?.spine(), beam = ['beam', 'tether'].includes(kit.event.visualVariant);
  const first = nativeLine ? nativeLine[0].clone().sub(data.position).add(new T.Vector3(0, .55, 0))
    : beam ? kit.source.clone().sub(data.position) : new T.Vector3(.2, r * 2 + .9, 0);
  const last = nativeLine ? nativeLine[1].clone().sub(data.position).add(new T.Vector3(0, .55, 0)) : new T.Vector3(0, .5, 0);
  const count = kit.economy ? 17 : 25, axis = last.clone().sub(first).normalize(), side = new T.Vector3(-axis.z, 0, axis.x);
  if (side.lengthSq() < .01) side.set(1, 0, 0); side.normalize();
  const up = axis.clone().cross(side).normalize();
  const path = Array.from({ length: count }, (_, i) => {
    const u = i / (count - 1), p = first.clone().lerp(last, u), edge = Math.sin(u * Math.PI);
    return p.addScaledVector(side, (kit.rng() - .5) * .43 * edge).addScaledVector(up, (kit.rng() - .5) * .33 * edge);
  });
  const add = (name, points, width, c, offset = 0, strength = 1) => {
    const mesh = kit.mesh(name, jaggedGeometry(points, width), { parent: group, color: c, hot, clip, style: 'beam' });
    mesh.userData.hardLightningBends = true;
    kit.updates.push(age => {
      const t = age - start - offset, flash = strikeEnvelope(age, start + offset, .62, .014);
      const flicker = t < .08 || (t > .115 && t < .19) || (t > .26 && t < .35) ? 1 : .17;
      mesh.visible = flash > .001; mesh.material.opacity = flash * flicker * strength;
    });
    return mesh;
  };
  add('lightning-plasma-main-stroke', path, .027, color, 0, .65);
  add('lightning-white-core', path, .010, hot);
  const branches = kit.targets.length > 3 ? 2 : COUNT(kit, 6, 3);
  for (let i = 0; i < branches; i++) {
    const at = Math.floor((.19 + i / branches * .62) * (count - 1)), from = path[at];
    const to = from.clone().addScaledVector(side, (i % 2 ? 1 : -1) * (.2 + kit.rng() * .35)); to.y += (kit.rng() - .6) * .65;
    const points = Array.from({ length: 6 }, (_, j) => from.clone().lerp(to, j / 5).addScaledVector(axis, Math.sin(j * 4.1) * .1));
    add(`lightning-ground-fork-${i}`, points, .007, hot, i * .008, .8);
  }
  vaporSheets(kit, group, 'lightning-ozone-wisps', { radius: Math.min(r, .7), height: .3, count: 4, color: 0x35466a, hot: 0x779dcc,
    start: start + .12, span: 1.3, alpha: .32, clip });
  kit.particles('lightning-ejected-hot-points', [0, .48, 0], { parent: group, count: COUNT(kit, 38, 18), color: hot, hot,
    size: .026, spread: .05, speed: .9, up: .3, gravity: .8, start, span: .9, clip });
}

function cold(kit, group, data) {
  const r = data.radius, { clip } = data, start = kit.timing.impact, color = 0x377ba3, hot = 0xd2f5ff;
  const samples = sites(data, kit, COUNT(kit, 27, 12));
  // An offset tip and uneven shoulders give a fractured plate instead of a cone.
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -.6,0,-.35, .55,0,-.3, .7,0,.28, -.45,0,.48,
    -.44,.53,-.29, .30,.70,-.22, .38,.46,.20, -.3,.58,.32, .12,1,-.08
  ], 3));
  geometry.setIndex([0,1,4,1,5,4,1,2,5,2,6,5,2,3,6,3,7,6,3,0,7,0,4,7,4,5,8,5,6,8,6,7,8,7,4,8]); geometry.computeVertexNormals();
  const cells = samples.map(p => ({ p, h: Math.min(1.15, r * (.12 + kit.rng() * .43)), w: .05 + kit.rng() * .10,
    rotation: [(kit.rng() - .5) * .8, kit.rng() * TAU, (kit.rng() - .5) * .9] }));
  cluster(kit, group, 'cold-glacial-spires', geometry, 'ice', color, hot, clip, cells,
    (dummy, cell, i, u, age) => {
      const grow = 1 - (1 - phase(age, start + i * .005, .16)) ** 3;
      dummy.position.copy(cell.p); dummy.rotation.set(...cell.rotation); dummy.scale.set(cell.w * grow, cell.h * grow, cell.w * .6 * grow);
    }, start, 2.15);
  vaporSheets(kit, group, 'cold-ground-frost-fog', { radius: r * .78, height: Math.min(.62, r * .48), count: COUNT(kit, 8, 5),
    points: samples, color: 0x628ca6, hot: 0xc3e0ef, start, span: 2, alpha: .56, clip, rise: .24, outward: .11 });
  kit.shards('cold-airborne-ice-chips', [0, .24, 0], { parent: group, count: COUNT(kit, 36, 16), radius: r * .83,
    size: .035, color: 0x94c9dc, hot, start: start + .06, span: 1.4, gravity: .8, clip });
  kit.particles('cold-suspended-diamond-dust', [0, .2, 0], { parent: group, count: COUNT(kit, 90, 35), spread: r * .8,
    speed: .2, up: .35, size: .017, color: 0xaad6f1, hot, start, span: 1.7, clip });
  impactWave(kit, group, 'cold-pressure-front', { radius: r, color, hot, clip, start, span: .48, alpha: .25 });
}
function acid(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  const pool = body(kit, group, "acid-viscous-splash-body", new T.SphereGeometry(1, 18, 10), "liquid", color, hot, clip,
    [0, .07, 0], [r, .13 * r, r]);
  fade(kit, pool, .6, 2.5, u => pool.scale.set(r * (.35 + clamp(u * 5) * .75), .08 + r * .13 * (1 - u), r * (.35 + clamp(u * 5) * .75)));
  const bubbles = sites(data, kit, COUNT(kit, 13, 6)).map(p => ({ p, s: r * (.065 + kit.rng() * .1) }));
  cluster(kit, group, "acid-boiling-bubbles", new T.SphereGeometry(1, 10, 7), "liquid", color, hot, clip, bubbles,
    (dummy, cell, i, u, age) => {
      const progress = phase(age, .62 + i * .06, 1.7), a = Math.sin(progress * Math.PI);
      dummy.position.set(cell.p.x, .08 + a * r * .3, cell.p.z); dummy.scale.setScalar(a * cell.s * (1.1 + a));
    }, .6, 2.55);
  kit.particles("acid-ballistic-droplets", [0, .12, 0], { parent: group, count: COUNT(kit, 75, 28), size: .065,
    spread: r * .1, speed: r * 1.4, up: r * 1.5, gravity: r * 2.3, start: .61, span: 1.5, color, hot, clip });
  smoke(kit, group, "acid-caustic", r * .6, clip, { color: 0x697247, hot: 0xbcc867, start: .95, span: 2 });
}
function poison(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  kit.cloud("poison-dense-pestilent-fume", [0, r * .42, 0], { parent: group, style: "smoke", color: 0x244738, hot: color,
    radius: r, count: COUNT(kit, 16, 7), start: .52, span: 3.1, clip, stretch: [1.2, 1.15, 1.2] });
  kit.cloud("poison-luminous-spore-clusters", [0, r * .55, 0], { parent: group, style: "liquid", color, hot,
    radius: r * .58, count: COUNT(kit, 11, 5), start: .65, span: 2.4, clip, stretch: [.7, .85, .7] });
  kit.particles("poison-suspended-spores", [0, r * .2, 0], { parent: group, count: COUNT(kit, 90, 38), size: .027,
    spread: r, speed: r * .2, up: r * .32, gravity: -.02, spiral: .4, start: .6, span: 2.9, color, hot, clip });
}
function thunder(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  for (let i = 0; i < 3; i++) {
    const shell = body(kit, group, `thunder-air-pressure-shell-${i}`, new T.SphereGeometry(1, 24, 14), "shield", color, hot, clip,
      [0, r * .35, 0], [.1, .1, .1]);
    fade(kit, shell, .54 + i * .11, .95, u => { shell.scale.set(r * (.08 + u * 1.5), r * (.06 + u * .62), r * (.08 + u * 1.5)); });
  }
  kit.cloud("thunder-compressed-dust-front", [0, .08, 0], { parent: group, style: "smoke", color: 0x64646a, hot: 0xbbb4ab,
    radius: r * .9, count: COUNT(kit, 9, 4), start: .65, span: 1.4, clip, stretch: [1.4, .35, 1.4] });
  burst(kit, group, "thunder", r * .95, 0x8d8b90, hot, clip, .62);
}
function force(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  cluster(kit, group, "force-impact-wedges", new T.OctahedronGeometry(1, 0), "energy", color, hot, clip,
    Array.from({ length: COUNT(kit, 5, 3) }, (_, i) => ({ angle: i / 5 * TAU })), (dummy, cell, i, u, age) => {
      const progress = phase(age, .55 + i * .018, 1.5), d = r * progress * 1.2;
      dummy.position.set(Math.cos(cell.angle) * d, r * (.35 + progress * .4), Math.sin(cell.angle) * d);
      dummy.rotation.z = .45; dummy.rotation.y = cell.angle;
      dummy.scale.set(r * .17 * (1 - progress), r * (.9 - progress * .3), r * .17 * (1 - progress));
    }, .53, 1.65);
  kit.cloud("force-refractive-impact-core", [0, r * .6, 0], { parent: group, style: "energy", color, hot,
    radius: r * .6, count: COUNT(kit, 7, 3), start: .56, span: 1.1, clip, stretch: [1.2, .7, 1.2] });
  kit.shards("force-prismatic-fragments", [0, r * .5, 0], { parent: group, count: COUNT(kit, 28, 12), radius: r,
    size: r * .085, color, hot, start: .62, span: 1.8, gravity: 0, clip });
}
function psychic(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  const nodeCount = COUNT(kit, 9, 5);
  const cells = Array.from({ length: nodeCount }, (_, i) => { const angle = i / nodeCount * TAU;
    return { p: new T.Vector3(Math.cos(angle) * r * .55, r * .85, Math.sin(angle) * r * .55) }; });
  cluster(kit, group, "psychic-dislocated-mind-fragments", new T.TetrahedronGeometry(r * .24), "void", color, hot, clip, cells,
    (dummy, cell, i, u, age) => {
      const progress = phase(age, .54 + i * .025, 2.25), p = cell.p;
      const displacement = Math.sin(age * 19 + i) * r * .09;
      dummy.position.set(p.x + displacement, p.y + Math.sin(age * 8 + i) * r * .3, p.z - displacement);
      dummy.rotation.set(progress * 4 + i, progress * 5 - i, Math.sin(age * 5 + i));
      dummy.scale.setScalar(.45 + Math.sin(progress * Math.PI));
    }, .52, 2.55);
  const brain = body(kit, group, "psychic-distortion-mass", new T.IcosahedronGeometry(r * .55, 2), "void", 0x472469, hot, clip, [0, r * .85, 0], [1.2, 1, 1.2]);
  fade(kit, brain, .56, 1.5, (u, age) => { brain.scale.set(1 + Math.sin(age * 24) * .2, 1 + Math.cos(age * 19) * .18, 1); brain.rotation.y = u * 4; });
  kit.particles("psychic-neural-static", [0, r * .85, 0], { parent: group, count: COUNT(kit, 56, 24), size: .027,
    spread: r * .8, speed: r * .18, up: .04, start: .63, span: 2.1, color, hot, clip, spiral: 2 });
}
function cloud(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors, variant = kit.event.visualVariant ?? "";
  const daggers = variant === "orbit", darkness = variant === "veil", kill = variant === "swarm";
  kit.cloud("cloud-deep-interleaved-bank", [0, r * .38, 0], { parent: group, style: darkness ? "void" : "smoke",
    color: darkness ? 0x15101f : kill ? 0x3d4e23 : color, hot: darkness ? 0x28203e : kill ? 0x828144 : hot,
    radius: r, count: COUNT(kit, 18, 8), start: .45, span: 3.35, clip, stretch: [1.35, .95, 1.35] });
  kit.cloud("cloud-high-scudding-layer", [0, r * .7, 0], { parent: group, style: "mist", color, hot,
    radius: r * .85, count: COUNT(kit, 9, 4), start: .72, span: 2.8, clip, stretch: [1.3, .6, 1.3] });
  kit.particles("cloud-turbulent-grains", [0, r * .25, 0], { parent: group, count: COUNT(kit, 45, 20), size: .025,
    spread: r, speed: r * .18, up: r * .15, start: .6, span: 3, color, hot, spiral: .8, clip });
  if (daggers) kit.shards("cloud-orbiting-blade-splinters", [0, r * .55, 0], { parent: group, color: 0x9daac4, hot: 0xf7f9ff,
    count: COUNT(kit, 28, 12), radius: r * .8, size: r * .18, start: .6, span: 2.6, gravity: 0, clip });
}
function wall(kit, group, data) {
  const r = data.radius, { clip } = data, isFire = kit.event.effect === "fire", isIce = kit.event.effect === "cold";
  const [color, hot] = isFire ? [0xee5819, 0xffda86] : isIce ? [0x71bbd7, 0xf2feff] : kit.profile.colors;
  const pair = data.area?.spine(), a = pair ? pair[0].clone().sub(data.position) : new T.Vector3(-r * .7, 0, 0), b = pair ? pair[1].clone().sub(data.position) : new T.Vector3(r * .7, 0, 0);
  const direction = b.clone().sub(a), yaw = Math.atan2(direction.x, direction.z), n = COUNT(kit, 13, 7);
  const columns = Array.from({ length: n }, (_, i) => ({ p: a.clone().lerp(b, i / (n - 1)), h: r * (.65 + kit.rng() * .45) + .25 }));
  cluster(kit, group, isFire ? "wall-thick-fire-columns" : "wall-rising-solid-slabs", isFire ? new T.SphereGeometry(1, 12, 8) : new T.BoxGeometry(1, 1, 1),
    isFire ? "flame" : isIce ? "ice" : "energy", color, hot, clip, columns, (dummy, cell, i, u, age) => {
      const grow = Math.min(1, phase(age, .5 + i * .027, 2.7) * 6);
      dummy.position.set(cell.p.x, cell.h * .5 * grow, cell.p.z); dummy.rotation.y = yaw - Math.PI / 2;
      const wide = Math.max(.18, direction.length() / n * (isFire ? 1.5 : 1.1)), deep = Math.max(.16, r * .22);
      const unit = isFire ? .5 : 1; dummy.scale.set(wide * unit, cell.h * grow * unit, deep * unit);
    }, .48, 3.05);
  smoke(kit, group, "wall-foundation", r * .75, clip, { start: .6, span: 2.5, color: isFire ? 0x453435 : 0x54524f, hot });
  kit.shards("wall-foundation-chip-storm", [0, .12, 0], { parent: group, count: COUNT(kit, 24, 10), radius: r,
    size: r * .08, start: .58, span: 1.9, color, hot, gravity: r * 2, clip });
}
function wind(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  for (let i = 0; i < COUNT(kit, 5, 3); i++) {
    const ribbon = kit.tube(`wind-helix-volume-ribbon-${i}`, curlPoints(r * (.4 + i * .07), r * 1.8, 1.4, 33, i * 1.5),
      { parent: group, radius: r * (.035 + i * .007), style: "mist", color, hot, clip, segments: 44 });
    fade(kit, ribbon, .5 + i * .05, 2.5, (u, age) => { ribbon.rotation.y = age * (2.5 + i * .3); ribbon.scale.set(1, .5 + u * .6, 1); });
  }
  kit.cloud("wind-entrained-sweeping-dust", [0, r * .2, 0], { parent: group, style: "mist", color: 0x7a8b91, hot,
    radius: r * .9, count: COUNT(kit, 11, 5), start: .55, span: 2.55, clip, stretch: [1.25, .65, 1.25] });
  kit.particles("wind-lofted-leaf-debris", [0, .15, 0], { parent: group, count: COUNT(kit, 95, 36), size: .038,
    spread: r * .85, speed: r * .25, up: r * .7, spiral: 4, start: .52, span: 2.6, color, hot, gravity: .08, clip });
}
function ensnare(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  for (let i = 0; i < COUNT(kit, 7, 4); i++) {
    const vine = kit.tube(`ensnare-muscular-vine-coil-${i}`, curlPoints(r * (.3 + i * .045), r * (1.2 + kit.rng() * .6), 1.1 + kit.rng() * .5, 29, i / 7 * TAU),
      { parent: group, radius: r * .055, style: "liquid", color, hot, clip, segments: 36 });
    fade(kit, vine, .5 + i * .055, 2.6, u => { vine.scale.y = Math.min(1, u * 6); vine.rotation.y = .15 * Math.sin(u * Math.PI); });
  }
  const p = sites(data, kit, COUNT(kit, 15, 7)).map(v => ({ v, roll: (kit.rng() - .5) * 1.4 }));
  cluster(kit, group, "ensnare-root-spurs", new T.ConeGeometry(r * .065, r * .42, 4), "liquid", color, hot, clip, p,
    (dummy, cell, i, u, age) => { dummy.position.set(cell.v.x, r * .12, cell.v.z); dummy.rotation.z = cell.roll;
      dummy.scale.setScalar(Math.min(1, phase(age, .6 + i * .03, 2.3) * 6));
    }, .56, 2.8);
  kit.particles("ensnare-torn-earth-and-leaves", [0, .04, 0], { parent: group, count: COUNT(kit, 48, 20), size: .03,
    spread: r * .3, speed: r * .6, up: r * .8, gravity: r * 1.7, start: .56, span: 1.6, color: 0x899665, hot, clip });
}
function thorns(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors;
  const cells = sites(data, kit, COUNT(kit, 34, 15)).map(p => ({ p, h: r * (.3 + kit.rng() * .9), rotation: [(kit.rng() - .5) * 1.1, kit.rng() * TAU, (kit.rng() - .5) * 1.1] }));
  cluster(kit, group, "thorns-barbed-ground-spikes", new T.ConeGeometry(1, 1, 4), "liquid", color, hot, clip, cells,
    (dummy, cell, i, u, age) => { const grow = Math.min(1, phase(age, .48 + i * .008, 2.25) * 9);
      dummy.position.set(cell.p.x, cell.h * .5 * grow, cell.p.z); dummy.rotation.set(...cell.rotation);
      dummy.scale.set(r * .065 * grow, cell.h * grow, r * .065 * grow);
    }, .46, 2.65);
  kit.shards("thorns-splinter-barrage", [0, r * .38, 0], { parent: group, count: COUNT(kit, 45, 18), radius: r,
    size: r * .13, start: .62, span: 1.7, color, hot, gravity: r * 1.6, clip });
  smoke(kit, group, "thorns-earth", r * .62, clip, { start: .7, span: 1.6, color: 0x534d3d, hot: 0x948367 });
}
function arcane(kit, group, data) {
  const r = data.radius, { clip } = data, [color, hot] = kit.profile.colors, orbital = kit.event.visualVariant === "projectile";
  cluster(kit, group, "arcane-suspended-resonance-crystals", new T.OctahedronGeometry(r * .25), "energy", color, hot, clip,
    Array.from({ length: COUNT(kit, 7, 4) }, (_, i) => ({ angle: i / 7 * TAU })), (dummy, cell, i, u, age) => {
      const progress = phase(age, .55 + i * .028, 2), d = r * (.65 + progress * .42);
      dummy.position.set(Math.cos(cell.angle + age * .5) * d, r * (.6 + Math.sin(age * 4 + i) * .2), Math.sin(cell.angle + age * .5) * d);
      dummy.rotation.y = age * 2 + i; dummy.scale.set(.75, 1.6, .75);
    }, .53, 2.25);
  const core = body(kit, group, "arcane-unstable-aether-nucleus", new T.IcosahedronGeometry(r * .5, 2), "energy", color, hot, clip,
    [0, r * .7, 0], [1, 1.25, 1]);
  fade(kit, core, .58, 1.45, (u, age) => { core.rotation.set(age, age * 1.5, age * .5); core.scale.setScalar(.35 + Math.sin(u * Math.PI) * (orbital ? 1.2 : 1)); });
  burst(kit, group, "arcane", r * .65, color, hot, clip);
  kit.cloud("arcane-shattered-aether-nebula", [0, r * .6, 0], { parent: group, style: "energy", color, hot,
    radius: r * .7, count: COUNT(kit, 8, 4), start: .67, span: 1.6, clip, stretch: [1, 1.25, 1] });
}

const builders = { fire, lightning, cold, acid, poison, thunder, force, psychic, cloud, wall, wind, ensnare, thorns, arcane };

function arcaneSupport(kit,group,site,variant){
  const {clip}=site,r=site.radius,[color,hot]=kit.profile.colors;
  if(variant==='shield'){
    const shell=body(kit,group,'arcane-layered-ward-shell',new T.SphereGeometry(1,20,12),'shield',color,hot,clip,[0,.75,0],[r,1.1,r]);
    fade(kit,shell,.08,2.6,(u,age)=>{shell.scale.set(r*(.15+Math.min(1,u*8)),1.1,r);shell.rotation.y=age*.22;});
    kit.shards('arcane-ward-lamellae',[0,.7,0],{parent:group,color,hot,radius:r,size:.13,start:.12,span:2.5,count:COUNT(kit,14,7),gravity:0,clip});
  }else if(variant==='veil'){
    kit.cloud('arcane-translucent-mirage-veil',[0,.7,0],{parent:group,style:'mist',color,hot,radius:r,count:COUNT(kit,9,4),start:.1,span:2.5,alpha:.22,stretch:[.9,1.7,.35],clip});
    const plate=body(kit,group,'arcane-offset-mirage-plane',new T.BoxGeometry(r*1.3,1.5,.06),'shield',color,hot,clip,[0,.8,0]);
    fade(kit,plate,.12,2.6,(u,age)=>{plate.position.x=Math.sin(age*3)*r*.15;plate.material.opacity*=.25;});
  }else if(variant==='portal'){
    const depth=body(kit,group,'arcane-portal-dark-depth',new T.SphereGeometry(1,16,10),'void',0x100e20,color,clip,[0,.8,0],[r*.6,1.05,.09]);
    fade(kit,depth,.12,2.5);
    kit.shards('arcane-portal-breakaway-stones',[0,.8,0],{parent:group,color,hot,radius:r*.6,size:.14,count:COUNT(kit,18,8),start:.18,span:2.5,gravity:0,clip});
  }else if(variant==='aura'){
    const cells=Array.from({length:COUNT(kit,9,4)},(_,i)=>({a:i/9*TAU}));
    cluster(kit,group,'arcane-upward-aura-petals',new T.OctahedronGeometry(.16),'energy',color,hot,clip,cells,(dummy,c,i,u,age)=>{
      const a=c.a+age*.4;dummy.position.set(Math.cos(a)*r*.65,(age*.35+i*.15)%1.25,Math.sin(a)*r*.65);dummy.rotation.set(age,c.a,0);dummy.scale.set(1,2,.3);
    },.1,2.8);
    kit.particles('arcane-aura-rising-grains',[0,.2,0],{parent:group,color,hot,spread:r*.7,count:COUNT(kit,42,20),size:.027,speed:.03,up:.55,span:2.7,clip});
  }else{
    const lens=body(kit,group,'arcane-condensed-rune-lens',new T.IcosahedronGeometry(.27,1),'shield',color,hot,clip,[0,1.2,0],[1,1,.45]);
    fade(kit,lens,.1,2.4,(u,age)=>{lens.rotation.set(.2,age*.35,0);});
    cluster(kit,group,'arcane-unfolding-rune-tablets',new T.BoxGeometry(.22,.12,.055),'energy',color,hot,clip,
      Array.from({length:COUNT(kit,7,4)},(_,i)=>({a:i/7*TAU})),(dummy,c,i,u,age)=>{
        const a=c.a+age*.25;dummy.position.set(Math.cos(a)*r*.65,1.2+Math.sin(a)*r*.65,0);dummy.rotation.set(0,.2,a);dummy.scale.setScalar(.1+Math.min(1,u*6));
      },.1,2.6);
  }
}

function coneFront(kit,group,site){
  if(!site.area)return;
  const [color,hot]=kit.profile.colors,center=site.position,points=site.area.points;
  const average=new T.Vector3(points.reduce((s,p)=>s+p[0],0)/points.length,center.y,points.reduce((s,p)=>s+p[1],0)/points.length);
  const dir=average.sub(center);if(dir.length()<.05)return;dir.normalize();
  const length=Math.max(...points.map(([x,z])=>(x-center.x)*dir.x+(z-center.z)*dir.z));
  if(length<=.1)return;
  const front=body(kit,group,`${kit.event.effect}-advancing-cone-front`,new T.ConeGeometry(length*.38,length,14,3,true),'mist',color,hot,true);
  front.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.clone().negate());
  fade(kit,front,.34,1.55,(u,age)=>{
    const expand=.04+Math.min(1,u*3.8);front.position.copy(dir).multiplyScalar(length*.5*expand);front.position.y=.2;
    front.scale.set(expand,expand,expand);front.material.opacity*=.34;
  });
}

export function buildElementalVisual(kit) {
  const effect = kit.event.effect;
  if (!ELEMENTS.has(effect)) return false;
  const data = targetData(kit);
  kit.root.userData.visualFamily = `element-${effect}`;
  kit.root.userData.visualVariant = kit.event.visualVariant ?? effect;
  // Source-only casting is supplied by the kernel. Unknown target geometry is
  // never turned into a fake impact or a radius centred on the caster.
  if (kit.event.visualVariant === "weapon") weaponAccent(kit);
  if (!data.length) return true;
  kit.duration = Math.max(kit.duration, effect === "cloud" ? 4.2 : effect === "poison" ? 4 : 3.8);
  for (const [i, site] of data.entries()) {
    const group = kit.group(`${effect}-material-impact-${i}`, site.position);
    group.userData.element = effect; group.userData.nativeClipped = site.clip;
    const variant = kit.event.visualVariant;
    if (variant === "contact") group.scale.setScalar(.68);
    if (variant === "ground") group.scale.y = .28;
    if (variant === "column") group.scale.y = 2.2;
    const impactUpdates = kit.updates.length;
    if(effect==='arcane'&&['rune','veil','aura','portal','shield'].includes(variant))arcaneSupport(kit,group,site,variant);
    else if (variant === "wall") wall(kit, group, site);
    else if (variant === "vines" && effect !== "ensnare") ensnare(kit, group, site);
    else if (variant === "vortex") vortexAccent(kit, group, site);
    else builders[effect](kit, group, site);
    if(variant==='cone' && effect !== 'cold')coneFront(kit,group,site);
    if (variant === "storm") stormAccent(kit, group, site);
    if (variant === "beam" && site.area && effect !== "lightning") nativeBeam(kit, group, site);
    if (variant === "orbit") kit.updates.push(age => { group.rotation.y = age * .75; });
    // Legacy elemental bursts were authored around .54 s. Move the entire
    // destination sequence together; freshly polished builders use the clock.
    if (!['lightning', 'cold'].includes(effect) && (kit.timing.projectile || effect === 'fire')) {
      const delay = kit.timing.impact - .54;
      for (let j = impactUpdates; j < kit.updates.length; j++) { const update = kit.updates[j]; kit.updates[j] = age => update(age - delay); }
      kit.updates.push(age => { group.visible = age >= kit.timing.impact; });
    }
    if (!kit.area && ["beam", "tether"].includes(variant) && effect !== 'lightning') directedBeam(kit, site.position, effect, i);
    else if (!kit.area && (["projectile","swarm"].includes(variant) || (!variant && ["fire", "cold", "acid", "force", "arcane"].includes(effect)))) {
      const volley = effect === "arcane" && ["projectile","swarm"].includes(variant) ? 3 : variant==='swarm'?COUNT(kit,4,2):1;
      for (let j = 0; j < volley; j++) travel(kit, site.position, effect, j, .075 + j * .01);
    }
  }
  return true;
}
