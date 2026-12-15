import { Box3, Vector3, Group } from "three";

// UE exporter: (X,Y,Z) cm -> glTF (X,Z,Y) meters. Preserve scene layout;
// unlike miniatures, scene assets must never be centered or fitted by bounds.
export function placeSceneModel(source, { cellCm, originCm }) {
  if (!(Number.isFinite(cellCm) && cellCm > 0) || !Array.isArray(originCm) || originCm.length !== 3 || !originCm.every(Number.isFinite)) throw new Error("场景比例无效");
  const root = new Group();
  root.scale.setScalar(100 / cellCm);
  root.position.set(-originCm[0] / cellCm, -originCm[2] / cellCm, -originCm[1] / cellCm);
  root.add(source);
  return root;
}

// Share in-flight work too. Geometry and idle pose stay private to the loader
// until these exact bounds have been computed in short main-thread slices.
export async function cachedBounds(cache, key, sample, signal) {
  if (cache.has(key)) return cache.get(key);
  const compute = async () => {
    const sampler = sample();
    let start = performance.now();
    for (;;) {
      signal.throwIfAborted();
      const step = sampler.next();
      if (step.done) return step.value;
      if (performance.now() - start >= 4) {
        await new Promise(resolve => setTimeout(resolve, 0));
        start = performance.now();
      }
    }
  };
  const pending = compute();
  cache.set(key, pending);
  try {
    const result = await pending;
    cache.set(key, result);
    return result;
  } catch (error) { cache.delete(key); throw error; }
}

function* preciseBounds(source) {
  source.updateMatrixWorld(true);
  const nodes = [], bounds = new Box3(), p = new Vector3();
  const visit = (node, body) => {
    body ||= node.userData.fvttFitReference === true;
    if (node.geometry) nodes.push({node, body});
    for (const child of node.children) visit(child, body);
  };
  visit(source, false);
  const bodyOnly = nodes.some(entry => entry.body);
  for (const {node, body} of nodes) {
    if (bodyOnly && !body) continue;
    const positions = node.geometry.attributes.position;
    if (!positions || node.isInstancedMesh) {
      const owner = node.boundingBox !== undefined ? node : node.geometry;
      if (!owner.boundingBox) owner.computeBoundingBox();
      bounds.union(owner.boundingBox.clone().applyMatrix4(node.matrixWorld));
      continue;
    }
    for (let i = 0; i < positions.count; ++i) {
      if (node.isMesh) node.getVertexPosition(i, p);
      else p.fromBufferAttribute(positions, i);
      bounds.expandByPoint(p.applyMatrix4(node.matrixWorld));
      if ((i & 255) === 255) yield;
    }
  }
  return bounds;
}

export function preparePreciseFit(source, cache, key, signal) {
  return cachedBounds(cache, key, () => preciseBounds(source), signal);
}

// Normalize arbitrary model origins so the feet touch Token elevation. This
// changes only the loaded visual, never the source asset or Foundry documents.
export function fitModel(source, height = 1.4, yaw = 0, fitWidth = true, preciseFit = false, cache, key = "fit:" + preciseFit) {
  let bounds = cache?.get(key);
  if (!bounds) {
    source.updateMatrixWorld(true);
    // Opt-in for reviewed rotated/rigged multi-mesh assets whose transformed
    // cached boxes overestimate the feet. Existing models keep their old fit.
    // A rig may identify its body subtree as the fit reference. Held equipment
    // then keeps its authored size without moving the feet/center or shrinking
    // the character. Untagged models retain their existing normalization.
    const references = [];
    source.traverse(node => { if (node.userData?.fvttFitReference === true) references.push(node); });
    bounds = references.length
      ? references.reduce((box, node) => box.union(new Box3().setFromObject(node, preciseFit === true)), new Box3())
      : new Box3().setFromObject(source, preciseFit === true);
    cache?.set(key, bounds);
  }
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  if (![size.x, size.y, size.z, center.x, center.y, center.z].every(Number.isFinite) || size.y <= 0) throw new Error("模型没有有效的三维边界");
  const scale = fitWidth ? Math.min(height / size.y, 0.9 / Math.max(size.x, size.z, 0.001)) : height / size.y;
  const positioner = new Group(); positioner.add(source);
  positioner.position.set(-center.x, -bounds.min.y, -center.z);
  const scaler = new Group(); scaler.add(positioner); scaler.scale.setScalar(scale);
  const root = new Group(); root.add(scaler); root.rotation.y = yaw * Math.PI / 180;
  return root;
}

