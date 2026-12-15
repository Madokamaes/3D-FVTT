// A GLB can share one skin across hundreds of equipment primitives. Remap
// the skin once per instance while keeping bones and poses private per token.
function cloneRig(source) {
  const instance = source.clone(), nodes = new Map(), skins = new Map();
  function pair(from, to) {
    nodes.set(from, to);
    for (let i = 0; i < from.children.length; i++) pair(from.children[i], to.children[i]);
  }
  pair(source, instance);
  for (const [original, copy] of nodes) if (original.isSkinnedMesh) {
    const skin = original.skeleton;
    if (!skins.has(skin)) {
      const owned = skin.clone();
      owned.bones = skin.bones.map(bone => nodes.get(bone));
      skins.set(skin, owned);
    }
    copy.bind(skins.get(skin), original.bindMatrix);
  }
  return instance;
}

export function disposeObject(object, ...otherScenes) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
  const instances = new Set();
  for (const root of new Set([object, ...otherScenes])) root.traverse(child => {
    if (child.isInstancedMesh) instances.add(child);
    if (child.geometry) geometries.add(child.geometry);
    if (child.skeleton) skeletons.add(child.skeleton);
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  // GLTF meshes may share a rig within one loaded asset. Its renderer-created
  // bone texture is owned by Skeleton, not by any of the mesh materials.
  for (const instance of instances) instance.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

function disposeTemplate(template) {
  const roots = new Set([template.scene, ...(template.scenes ?? [])]);
  const images = new Set();
  if (typeof ImageBitmap !== 'undefined') for (const root of roots) root?.traverse(node => {
    for (const material of [].concat(node.material ?? [])) {
      for (const texture of Object.values(material)) {
        if (texture?.isTexture && texture.image instanceof ImageBitmap) images.add(texture.image);
      }
    }
  });
  disposeObject(...roots);
  for (const image of images) image.close();
}

// Each caller owns one lease. A canceled waiter never cancels another token's
// parse. Late non-abortable parser results still release their GPU resources.
export class CharacterAssetPool {
  entries = new Map();
  disposed = false;

  acquire(key, load) {
    if (this.disposed) throw new Error("人物资源池已关闭");
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { abort: new AbortController(), leases: new Set(), bounds: new Map() };
      this.entries.set(key, entry);
      entry.ready = Promise.resolve().then(() => load(entry.abort.signal)).then(template => {
        if (entry.abort.signal.aborted) {
          disposeTemplate(template);
          entry.abort.signal.throwIfAborted();
        }
        // GLTFLoader addresses unnamed animated nodes by their original UUID.
        // Clones receive new UUIDs. Preserve the track binding as a node name.
        template.scene.traverse(node => { if (!node.name) node.name = node.uuid; });
        entry.template = template;
        return template;
      });
    }
    let instance;
    const lease = {
      bounds: entry.bounds,
      signal: entry.abort.signal,
      release: () => {
        if (!entry.leases.delete(lease)) return;
        if (instance) {
          instance.removeFromParent();
          const skeletons = new Set();
          instance.traverse(o => {
            if (o.skeleton) skeletons.add(o.skeleton);
            if (o.isInstancedMesh) o.dispose();
          });
          for (const skeleton of skeletons) skeleton.dispose();
          instance = null;
        }
        if (!entry.leases.size) {
          this.entries.delete(key);
          entry.abort.abort();
          if (entry.template) disposeTemplate(entry.template);
          entry.bounds.clear();
        }
      }
    };
    entry.leases.add(lease);
    lease.ready = entry.ready.then(template => {
      if (!entry.leases.has(lease)) throw new DOMException("已取消", "AbortError");
      instance = cloneRig(template.scene);
      return { scene: instance, animations: template.animations, digest: template.digest };
    }).catch(error => { lease.release(); throw error; });
    return lease;
  }

  dispose() {
    this.disposed = true;
    for (const entry of this.entries.values()) for (const lease of entry.leases) lease.release();
  }
}
