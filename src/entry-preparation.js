import { Group } from "three";
import { markEntry } from "./entry-timing.js";

// Three's compileAsync traverses hidden descendants. Supply only renderable
// material/vertex-layout combinations, with the real scene as the light source.
// No scene nodes are detached, cloned or temporarily made visible.
export function compileList(scene, camera) {
  const batch = new Group(), seen = new Map();
  scene.traverseVisible(node => {
    if (!(node.isMesh || node.isPoints || node.isLine || node.isSprite) ||
        (camera?.layers && !node.layers.test(camera.layers))) return;
    const { attributes: a, morphAttributes: m } = node.geometry;
    const layout = [node.type, +!!node.isSkinnedMesh, +!!node.isInstancedMesh, +!!node.instanceColor,
      +!!node.morphTexture, +!!node.isBatchedMesh, +!!node._colorsTexture, +!!a.position, +!!a.normal,
      +!!a.tangent, +!!a.uv, a.color?.itemSize, m.position?.length, m.normal?.length, m.color?.length].join('/');
    for (const material of [].concat(node.material ?? [])) {
      if (!material?.visible) continue;
      let variants = seen.get(material);
      if (!variants) seen.set(material, variants = new Set());
      if (variants.has(layout)) continue;
      variants.add(layout);
      // Read-only leaf view. Keep instancing, skinning, morphs and all original
      // attributes available to WebGLPrograms without cloning a skeleton.
      const leaf = Object.create(node);
      leaf.material = material;
      leaf.children = [];
      batch.children.push(leaf);
    }
  });
  return batch;
}

function collectTextures(root, uploaded, textures, materials = new Set()) {
  root?.traverseVisible(node => {
    for (const material of [].concat(node.material ?? [])) {
      if (!material?.visible || materials.has(material)) continue;
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture && uploaded.get(value) !== value.version) textures.add(value);
      }
    }
  });
}

// Use otherwise idle loading frames. The work list belongs to its live root:
// revoked or replaced tokens and maps cannot remain in an upload queue.
export function uploadWhileLoading(view, gate) {
  if (!view.renderer?.initTexture || gate.warming || gate.resourcesReady || gate.boardError ||
      gate.uploadDeferred || !view.snapshot?.vision?.ready || view.snapshot.vision.withdrawing) return;
  const uploaded = view.uploadedTextures ??= new WeakMap();
  const queues = gate.uploadQueues ??= new WeakMap();
  const metrics = view.entryMetrics ??= {};
  const start = performance.now();
  let count = 0;
  function upload(root) {
    if (!root?.visible) return true;
    let queue = queues.get(root);
    if (!queue) {
      const textures = new Set();
      collectTextures(root, uploaded, textures);
      queues.set(root, queue = [...textures]);
    }
    while (queue.length) {
      if (performance.now() - start >= 3) return false;
      const texture = queue.pop();
      if (uploaded.get(texture) === texture.version) continue;
      view.renderer.initTexture(texture);
      uploaded.set(texture, texture.version);
      count++;
    }
    return true;
  }
  try {
    for (const item of view.meshes.values()) {
      if (item.group.visible && !upload(item.model ?? item.portrait)) return;
    }
    if (gate.board && view.sceneAwaitingFrame) upload(view.sceneModel);
  } catch {
    // The mandatory final pass retries with normal error reporting.
    gate.uploadDeferred = true;
  } finally {
    if (count) {
      metrics.earlyUploads = (metrics.earlyUploads ?? 0) + count;
      metrics.earlyUploadCpuMs = (metrics.earlyUploadCpuMs ?? 0) + performance.now() - start;
    }
  }
}

export async function warmEntry(view, gate, signature) {
  const { renderer, scene, camera, mapLoading } = view;
  const current = () => view.entryGate === gate && gate.target === signature &&
    !view.parked && !view.closed && !view.failed && view.snapshot?.vision?.ready !== false && !view.snapshot?.vision?.withdrawing;
  const metrics = view.entryMetrics = { ...view.entryMetrics, reused: false, uploads: 0, materials: 0 };
  const uploaded = view.uploadedTextures ??= new WeakMap();
  const textures = new Set(), materials = new Set();
  const collect = root => collectTextures(root, uploaded, textures, materials);
  for (const item of view.meshes.values()) collect(item.model ?? item.portrait);
  if (view.floorMesh?.visible) collect(view.floorMesh);
  collect(view.sceneModel);
  // Harbour textures are already initialized by loadHarbourBackdrop.
  if (gate.panorama && view.mapSkyTexture && uploaded.get(view.mapSkyTexture) !== view.mapSkyTexture.version)
    textures.add(view.mapSkyTexture);
  if (!current()) return;
  // Submit the shader work first, so the driver can compile while JS uploads
  // textures. Always restore the target synchronously, even on failure.
  let compiling, error;
  if (renderer.compileAsync) {
    const batch = compileList(scene, camera);
    metrics.materials = batch.children.length;
    mapLoading?.show(`正在准备 ${metrics.materials} 组首帧材质…`, 0, 0, 2);
    const previous = renderer.getRenderTarget();
    markEntry("compileStart");
    try {
      renderer.setRenderTarget(view.postProcessing?.hdrActive ? view.postProcessing.target : null);
      compiling = Promise.resolve(renderer.compileAsync(batch, camera, scene)).then(() => {
        if (current()) markEntry("compileReady");
      }, reason => { error = reason ?? new Error("材质准备失败"); });
    } finally { renderer.setRenderTarget(previous); }
    markEntry("compileSubmitted");
  }
  markEntry("uploadStart");
  let deadline = performance.now() + 4;
  if (renderer.initTexture) for (const texture of textures) {
    if (!current()) return;
    if (error) throw error;
    renderer.initTexture(texture);
    uploaded.set(texture, texture.version);
    metrics.uploads++;
    if (performance.now() >= deadline) {
      mapLoading?.show(`正在上传贴图（${metrics.uploads} / ${textures.size}）`, metrics.uploads, textures.size, 2);
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 4;
    }
  }
  if (!current()) return;
  markEntry("uploadsReady");
  mapLoading?.show("正在等待显卡完成首帧着色器…", 0, 0, 2);
  await compiling;
  if (error) throw error;
  return current();
}
