import * as T from 'three';
import { clamp } from './vfx-kernel.js';
import { applyFabFlipbook } from './vfx-fab-flipbook.js';

export function strikeEnvelope(age, start, span, attack = .045) {
  const t = age - start;
  return t <= 0 || t >= span ? 0 : Math.min(1, t / attack) * Math.pow(1 - t / span, .85);
}

// Several softly dissolved sheets occupy a volume. Unlike closed sphere puffs,
// their boundaries vanish in the shader. Instances share one draw/material.
export function vaporSheets(k, parent, name, { radius = .7, height = .7, count = 8,
  start = .1, span = 2, alpha = .65, color = 0x7596a8, hot = 0xd6e8eb,
  clip = false, points, rise = .3, outward = .2, ground = false } = {}) {
  const n = Math.min(k.economy ? 6 : 12, count);
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2, 2), k.material('vaporSheet', { color, hot, clip, flow: .8 }), n);
  applyFabFlipbook(mesh.material, 'smoke', { start, span, intensity: 2.2 });
  mesh.name = name; mesh.frustumCulled = false; parent.add(mesh);
  const cells = Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2, rr = radius * (.15 + k.rng() * .4);
    const p = points?.[i % points.length]?.clone() ?? new T.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    return { p, a, s: .65 + k.rng() * .55, y: k.rng() * height * .3 };
  });
  const dummy = new T.Object3D();
  k.updates.push(age => {
    const t = clamp((age - start) / span), e = strikeEnvelope(age, start, span, .13);
    mesh.visible = e > .001; mesh.material.opacity = e * alpha;
    for (const [i, c] of cells.entries()) {
      dummy.position.copy(c.p).multiplyScalar(1 + outward * t);
      dummy.position.y += c.y + height * .25 + t * rise;
      dummy.rotation.set(ground ? -Math.PI / 2 : .1 * Math.sin(c.a), c.a + age * .08, ground ? c.a : .14 * Math.sin(c.a + age));
      dummy.scale.set(radius * c.s * (.62 + t * .48), height * c.s * (.55 + t * .45), 1);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}

// Hard bends remain hard bends: no Catmull-Rom interpolation for electricity.
export function jaggedGeometry(points, width) {
  const positions = [], indices = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], axis = b.clone().sub(a).normalize();
    const side = new T.Vector3(0, 1, 0);
    if (Math.abs(axis.y) > .92) side.set(1, 0, 0);
    side.cross(axis).normalize(); const up = axis.clone().cross(side).normalize();
    const base = positions.length / 3;
    for (const p of [a, b]) for (let j = 0; j < 4; j++) {
      const angle = j * Math.PI / 2;
      const v = p.clone().addScaledVector(side, Math.cos(angle) * width).addScaledVector(up, Math.sin(angle) * width);
      positions.push(v.x, v.y, v.z);
    }
    for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; indices.push(base + j, base + q, base + j + 4, base + q, base + q + 4, base + j + 4); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); g.setIndex(indices); g.computeVertexNormals();
  return g;
}

export function impactWave(k, parent, name, { radius = .8, start = .5, span = .5, color, hot, clip = false, alpha = .55 } = {}) {
  const mesh = k.mesh(name, new T.CylinderGeometry(1, 1, .055, 48, 1, true), { parent, style: 'beam', color, hot, clip });
  mesh.position.y = .035;
  k.updates.push(age => {
    const u = clamp((age - start) / span), e = strikeEnvelope(age, start, span, .025);
    mesh.visible = e > .001; mesh.material.opacity = e * alpha;
    mesh.scale.setScalar(radius * (.12 + u * .98));
  });
  return mesh;
}
