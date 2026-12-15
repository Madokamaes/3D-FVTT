import { cachedBounds } from "./model.js";
import { Box3, Group, Matrix4, Quaternion, Vector3 } from "three";

const DOWN_STATUSES = ["dead", "unconscious", "prone"];
const normalize = value => typeof value === "string" ? value.trim().toLowerCase().replace(/[_\s]+/g, "-") : "";
const isFeignDeath = value => ["feign-death", "feigndeath", "假死术", "假死"].includes(normalize(value));
const standing = () => ({ down: false, reason: null });

// Read the prepared Actor result, never HP, learned spells, chat card content or
// Item effect templates. Native effects must actually be applied to the Actor.
// The caller decides which native status fields are visible before projecting.
export function projectCharacterPose(actor, { allowEffects = true } = {}) {
  if (!actor) return standing();
  try {
    const statuses = new Set(Array.from(actor.statuses ?? [], normalize));
    const status = DOWN_STATUSES.find(value => statuses.has(value));
    if (status) return { down: true, reason: status };
    if (!allowEffects) return standing();
    const effects = actor.appliedEffects ?? (typeof actor.allApplicableEffects === "function"
      ? actor.allApplicableEffects() : actor.effects ?? []);
    for (const entry of effects) {
      const effect = Array.isArray(entry) ? entry[1] : entry;
      if (!effect || effect.disabled === true || effect.isSuppressed === true || effect.active === false) continue;
      const source = typeof effect.origin === "string" ? effect.origin.match(/(?:^|\.)Item\.([a-zA-Z0-9_-]+)$/)?.[1] : null;
      const item = source ? actor.items?.get?.(source) : null;
      if ([effect.name, effect.label, effect.system?.identifier, item?.system?.identifier, item?.name].some(isFeignDeath)) {
        return { down: true, reason: "feign-death" };
      }
    }
  } catch { return standing(); } // A not-yet-prepared Actor does not authorize a guessed pose.
  return standing();
}

const samples = 64;

// Only the lower convex hull in the (z,y) plane can touch the floor when
// pitching from standing to prone. Merge small batches so exact support at
// all 65 angles needs neither 65 projections per vertex nor a full-mesh sort.
function lowerHull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hull = [];
  for (const p of points) {
    if (hull.at(-1)?.[0] === p[0]) continue;
    while (hull.length >= 2) {
      const a = hull.at(-2), b = hull.at(-1);
      if ((b[0]-a[0])*(p[1]-a[1]) > (b[1]-a[1])*(p[0]-a[0])) break;
      hull.pop();
    }
    hull.push(p);
  }
  return hull;
}

function* poseEnvelope(visual) {
  visual.updateWorldMatrix(true, false);
  visual.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(visual.matrixWorld).invert();
  const local = new Matrix4(), point = new Vector3(), bounds = new Box3(), bodyBounds = new Box3();
  const meshes = [];
  // Attachment containers can be toggled after loading. Preserve the
  // original support envelope across equipment changes.
  visual.traverse(mesh => { if (mesh.isMesh && mesh.visible && mesh.geometry?.attributes?.position) meshes.push(mesh); });
  let hull = [], batch = [], radius = 0;
  for (const mesh of meshes) {
    let body = false;
    for (let node = mesh; node && node !== visual; node = node.parent) {
      if (!node.visible) { body = false; break; }
      body ||= node.userData.fvttFitReference === true;
    }
    local.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(local);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) continue;
      bounds.expandByPoint(point);
      if (body) bodyBounds.expandByPoint(point);
      radius = Math.max(radius, Math.hypot(point.y, point.z));
      batch.push([point.z, point.y]);
      if (batch.length === 256) { hull = lowerHull(hull.concat(batch)); batch = []; yield; }
    }
  }
  if (bounds.isEmpty()) throw new Error("倒地显示缺少有限的人物网格");
  hull = lowerHull(hull.concat(batch));
  const supports = new Float64Array(samples + 1).fill(Infinity);
  for (let i = 0; i <= samples; i++) {
    const angle = i / samples * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle);
    for (const [z, y] of hull) supports[i] = Math.min(supports[i], y*c - z*s);
  }
  return { bounds, bodyBounds, radius, supports };
}

// Expensive first-use skinning yields to input/rendering. Concurrent identical
// clones wait for the same immutable envelope, with their own pose state.
export async function prepareCharacterPose(visual, cache, key, signal) {
  return cachedBounds(cache, key, () => poseEnvelope(visual), signal);
}

export function createCharacterPose(visual, { initialDown = false, fallDuration = .42, riseDuration = .58, envelope } = {}) {
  if (!visual?.isObject3D) throw new Error("倒地显示需要有效的三维人物");
  if (!envelope) {
    const sampler = poseEnvelope(visual);
    let step;
    do { step = sampler.next(); } while (!step.done);
    envelope = step.value;
  }
  const { bounds, bodyBounds, radius, supports } = envelope;
  const pivot = new Group();
  pivot.name = "FVTTCharacterPose";
  for (const child of [...visual.children]) pivot.add(child);
  visual.add(pivot);
  const center = bounds.getCenter(new Vector3()), baseY = bounds.min.y;
  const pivotHeight = (bodyBounds.isEmpty() ? bounds : bodyBounds).getCenter(new Vector3()).y;
  let banking = false, heading, inverse;
  const fall = Number.isFinite(fallDuration) && fallDuration > 0 ? fallDuration : .42;
  const rise = Number.isFinite(riseDuration) && riseDuration > 0 ? riseDuration : .58;
  let down = initialDown === true, progress = down ? 1 : 0, disposed = false;
  const smooth = value => value * value * (3 - 2 * value);
  function apply() {
    const phase = smooth(progress), angle = phase * Math.PI / 2;
    const sample = phase * samples, index = Math.min(samples - 1, Math.floor(sample)), blend = sample - index;
    const minY = supports[index] + (supports[index + 1] - supports[index]) * blend;
    // Linear interpolation of a curved support function can underestimate its
    // required ground offset; retain a small conservative curvature correction.
    const margin = progress > 0 && progress < 1 ? radius * (Math.PI / (2 * samples)) ** 2 / 8 : 0;
    banking = false;
    pivot.rotation.set(angle, 0, 0);
    pivot.position.x = 0;
    pivot.position.y = baseY - minY + margin;
    pivot.position.z = -center.y * Math.sin(angle) + center.z * (1 - Math.cos(angle));
  }
  apply();
  return {
    setFlight(pitch, roll, lift, yaw = 0) {
      if (disposed || down || progress > 0) return;
      if (!pitch && !roll && !lift) { if (banking) apply(); return; }
      banking = true;
      pivot.rotation.set(pitch, 0, roll, "ZXY");
      if (yaw) {
        heading ??= new Quaternion().setFromAxisAngle(new Vector3(0,1,0), yaw);
        inverse ??= heading.clone().invert();
        pivot.quaternion.premultiply(inverse).multiply(heading);
      }
      pivot.position.set(0, -pivotHeight, 0).applyQuaternion(pivot.quaternion);
      pivot.position.y += pivotHeight + lift;
    },
    setDown(value, { immediate = false } = {}) {
      if (disposed) return false;
      down = value === true;
      if (immediate) { progress = down ? 1 : 0; apply(); }
      else if (down && banking) apply();
      return true;
    },
    update(dt) {
      if (disposed || !Number.isFinite(dt) || dt < 0) return;
      const target = down ? 1 : 0;
      if (progress !== target) {
        progress = Math.max(0, Math.min(1, progress + (down ? dt / fall : -dt / rise)));
        apply();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      // Restore the visual's original hierarchy so model replacement and view
      // cleanup never leave detached children or a stale pitch transform.
      for (const child of [...pivot.children]) visual.add(child);
      visual.remove(pivot);
    },
    get down() { return down; },
    get progress() { return progress; },
    get blocksActions() { return !disposed && (down || progress > 0); },
    get isTransitioning() { return !disposed && progress !== (down ? 1 : 0); },
    get root() { return pivot; },
    get bounds() { return bodyBounds.isEmpty() ? bounds : bodyBounds; }
  };
}
