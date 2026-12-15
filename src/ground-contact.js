import { terrainHeight, onTerrain } from "./terrain-grid.js";
import {
  Box3, BufferGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, Matrix4,
  Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, RGBAFormat, Vector3
} from "three";

// Display-only budgets, in rendered grid units. Exceeding a budget omits this
// optional effect; it never changes native movement, elevation or visibility.
const MAX_CONTACTS = 32, MAX_MESHES = 512, MAX_TRIANGLES = 120000;
const MAX_RAYCASTS = 4, FRAME_TRIANGLES = 240000;
const MAX_PATCH_VERTICES = 12000, MAX_GAP = .45, ABOVE_FEET = .06;
const PLANE_EPSILON = .002, SURFACE_OFFSET = .001, REFRESH_MS = 70;
const DOWN = new Vector3(0, -1, 0);

export function groundContactAllowed(snapshot, { quality = "balanced", levelClipHeight = null } = {}) {
  return ["balanced", "high"].includes(quality) && Boolean(snapshot?.key)
    && snapshot.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode)
    && snapshot.vision.preview !== true && snapshot.visionPreview !== true
    && snapshot.environment?.geometryAllowed === true && snapshot.environment.geometryMasked === false
    && levelClipHeight === null;
}

function visible(object) {
  if (!object) return false;
  for (let node = object; node; node = node.parent) if (node.visible === false) return false;
  return true;
}

function attachedTo(object, parent) {
  for (let node = object; node; node = node.parent) if (node === parent) return true;
  return false;
}

function receiver(mesh) {
  if (!mesh?.isMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh || mesh.morphTexture
    || mesh.morphTargetInfluences?.some(value => value !== 0) || !visible(mesh)) return false;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  // Alpha/displacement requires texture-space knowledge that this small local
  // effect does not have. Do not silently fill cutout holes or shifted surfaces.
  return materials.length > 0 && materials.every(material => material && material.visible !== false
    && !material.transparent && material.opacity === 1 && !material.alphaTest && !material.alphaMap
    && !material.displacementMap && !material.clippingPlanes?.length);
}

function geometryRanges(mesh) {
  const geometry = mesh.geometry, count = geometry?.index?.count ?? geometry?.attributes?.position?.count ?? 0;
  const start = Math.max(0, geometry?.drawRange?.start ?? 0);
  const end = Math.min(count, start + (geometry?.drawRange?.count ?? Infinity));
  if (start % 3 || end % 3 || !Number.isFinite(end)) return [];
  return (Array.isArray(mesh.material) ? geometry.groups : [{ start: 0, count }])
    .map(group => [Math.max(start, group.start), Math.min(end, group.start + group.count)])
    .filter(([a, b]) => a < b && a % 3 === 0 && b % 3 === 0);
}

function instanceWorld(mesh, instanceId) {
  const matrix = mesh.matrixWorld.clone();
  if (mesh.isInstancedMesh) {
    if (!Number.isInteger(instanceId) || instanceId < 0 || instanceId >= mesh.count) return null;
    const local = new Matrix4(); mesh.getMatrixAt(instanceId, local); matrix.multiply(local);
  }
  return matrix.elements.every(Number.isFinite) && Math.abs(matrix.determinant()) > 1e-12 ? matrix : null;
}

function triangle(mesh, offset, matrix) {
  const index = mesh.geometry.index, position = mesh.geometry.attributes.position;
  const points = [0, 1, 2].map(i => new Vector3().fromBufferAttribute(position, index ? index.getX(offset + i) : offset + i).applyMatrix4(matrix));
  return points.every(point => point.toArray().every(Number.isFinite)) ? points : null;
}

function upward(points) {
  const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
  // A contact patch is not a general projected shadow. Steep slopes, walls and
  // undersides are deliberately omitted rather than flattened into a disk.
  return Math.abs(normal.y) > .999;
}

function clipPolygon(points, axis, bound, keepGreater) {
  const output = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const aInside = keepGreater ? a[axis] >= bound : a[axis] <= bound;
    const bInside = keepGreater ? b[axis] >= bound : b[axis] <= bound;
    if (aInside) output.push(a);
    if (aInside !== bInside) output.push(a.clone().lerp(b, (bound - a[axis]) / (b[axis] - a[axis])));
  }
  return output;
}

// The patch contains only clipped triangles from the receiver actually hit by
// the downward ray. It cannot bridge a floor opening or hang over a platform
// edge as a free-standing plane would. No navigation/GLB bounds become floors.
function contactGeometry(hit, position, radius, scene) {
  const mesh = hit.object, matrix = instanceWorld(mesh, hit.instanceId);
  if (!matrix) return null;
  const face = triangle(mesh, hit.faceIndex * 3, matrix);
  if (!face || !upward(face)) return null;
  const height = hit.point.y, positions = [], uvs = [];
  scene.updateWorldMatrix(true, false);
  const toLocal = scene.matrixWorld.clone().invert();
  const attribute = mesh.geometry.attributes.position, index = mesh.geometry.index;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const [start, end] of geometryRanges(mesh)) for (let offset = start; offset < end; offset += 3) {
    a.fromBufferAttribute(attribute, index ? index.getX(offset) : offset).applyMatrix4(matrix);
    b.fromBufferAttribute(attribute, index ? index.getX(offset + 1) : offset + 1).applyMatrix4(matrix);
    c.fromBufferAttribute(attribute, index ? index.getX(offset + 2) : offset + 2).applyMatrix4(matrix);
    // Reuse scratch vertices while scanning a merged map mesh. Allocate only
    // for the few triangles actually near this contact, not the whole GLB.
    if (![a.y, b.y, c.y].every(y => Number.isFinite(y) && Math.abs(y - height) <= PLANE_EPSILON)
      || Math.max(a.x, b.x, c.x) < position.x - radius || Math.min(a.x, b.x, c.x) > position.x + radius
      || Math.max(a.z, b.z, c.z) < position.z - radius || Math.min(a.z, b.z, c.z) > position.z + radius) continue;
    let points = [a.clone(), b.clone(), c.clone()];
    if (!points.every(point => point.toArray().every(Number.isFinite)) || !upward(points)) continue;
    for (const [axis, bound, greater] of [["x", position.x - radius, true], ["x", position.x + radius, false],
      ["z", position.z - radius, true], ["z", position.z + radius, false]]) {
      points = clipPolygon(points, axis, bound, greater);
      if (!points.length) break;
    }
    for (let i = 1; i + 1 < points.length; i++) {
      const vertices = [points[0], points[i], points[i + 1]];
      // Normalize winding so double-sided source floors cannot turn the decal
      // upside down. Never mutate the original mesh or its geometry.
      if (vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0])).y < 0) [vertices[1], vertices[2]] = [vertices[2], vertices[1]];
      for (const point of vertices) {
        uvs.push((point.x - position.x) / (radius * 2) + .5, (point.z - position.z) / (radius * 2) + .5);
        positions.push(...point.clone().add(new Vector3(0, SURFACE_OFFSET, 0)).applyMatrix4(toLocal).toArray());
      }
      if (positions.length / 3 > MAX_PATCH_VERTICES) return null;
    }
  }
  if (!positions.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function softTexture() {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const alpha = r < 1 ? Math.exp(-r * r * 4.5) * (1 - r * r) ** 2 : 0;
    data.set([255, 255, 255, Math.round(alpha * 255)], (y * size + x) * 4);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Snapshot navigation has already passed the native grid/scene validation.
// Inspect only the occupied cell (at most 16 authored levels) per visible token.
function navigationSurface(nav, position, levelId, openingCache) {
  if (!nav || ![1, 2].includes(nav.version) || !Number.isFinite(nav.distance) || nav.distance <= 0
    || !Number.isFinite(nav.baseElevation) || ![nav.rows, nav.columns].every(n => Number.isInteger(n) && n > 0 && n <= 672)
    || nav.columns * nav.rows > 268800) return null;
  const x = Math.floor(position.x), z = Math.floor(position.z);
  if (x < 0 || z < 0 || x >= nav.columns || z >= nav.rows) return null;
  const levels = nav.version === 1 ? [nav] : nav.levels;
  if (!Array.isArray(levels) || levels.length > 16) return null;
  let highest = null;
  for (const level of levels) {
    if (!level || (nav.version === 2 && levelId != null && level.id !== levelId)) continue;
    const row = level.heights?.[z];
    if (!Array.isArray(level.heights) || level.heights.length !== nav.rows
      || !Array.isArray(row) || row.length !== nav.columns || !Number.isFinite(row[x])) continue;
    const floor=nav.terrain && onTerrain(nav,x,z) ? terrainHeight(nav.terrain,position.x,position.z) : row[x];
    const y = (floor - nav.baseElevation) / nav.distance, gap = position.y - y;
    if (gap < -ABOVE_FEET || gap >= MAX_GAP || (highest !== null && y <= highest)) continue;
    // Slab openings can have a valid navigation height (e.g. a stair landing).
    // The immutable compiled opening list is indexed once per relevant level.
    const openings = level.slab?.openings;
    if (openings?.length) {
      if (!Array.isArray(openings) || openings.length > nav.columns * nav.rows) continue;
      let cells = openingCache.get(openings);
      if (!cells) {
        cells = new Set(openings.map(cell => cell[1] * nav.columns + cell[0]));
        openingCache.set(openings, cells);
      }
      if (cells.has(z * nav.columns + x)) continue;
    }
    highest = y;
  }
  return highest;
}

export class CharacterGroundContact {
  constructor({ scene, quality = "balanced" }) {
    this.scene = scene;
    this.quality = this.initialQuality = quality;
    this.root = new Group(); this.root.name = "角色柔和接触阴影"; scene.add(this.root);
    this.entries = new Map(); this.samples = new Map(); this.raycaster = new Raycaster();
    this.openingCache = new WeakMap();
    this.receivers = []; this.context = null; this.texture = null; this.receiverBounds = new Map();
  }

  setQuality(quality) {
    this.quality = ["balanced", "high"].includes(quality) && this.initialQuality !== "economy" ? quality : "economy";
    if (this.quality === "economy") this.clear();
  }

  update(snapshot, { meshes, model, descriptor, floorMesh, surfaceFloorGroup, levelClipHeight = null, now = performance.now() } = {}) {
    if (this.disposed || !groundContactAllowed(snapshot, { quality: this.quality, levelClipHeight }) || !(meshes instanceof Map)) {
      this.clear(); return 0;
    }
    const asset = snapshot.environment.sceneAsset;
    if (model && (!asset || !descriptor || ["src", "sha256", "revision"].some(key => descriptor[key] !== asset[key]))) {
      this.clear(); return 0;
    }
    // Only the verified current GLB or the view's explicit displayed fallback
    // floors are eligible. Token meshes, previews, spell effects and walls are
    // never supplied to the raycaster.
    const roots = (model ? [model] : [floorMesh,
      snapshot.environment.surfaceNavigation?.version === 2 ? surfaceFloorGroup : null]).filter(root => root && attachedTo(root, this.scene));
    const context = [snapshot.key, ...roots, descriptor?.src, descriptor?.sha256, descriptor?.revision];
    const changed = !this.context || context.length !== this.context.length || context.some((value, i) => value !== this.context[i]);
    if (changed) {
      this.clear(); this.context = context;
      let triangles = 0;
      for (const root of roots) {
        root.updateWorldMatrix(true, true);
        root.traverse(mesh => {
          if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh || !mesh.geometry?.attributes?.position) return;
          const count = geometryRanges(mesh).reduce((total, [start, end]) => total + (end - start) / 3, 0);
          if (!count) return;
          triangles += count * (mesh.isInstancedMesh ? mesh.count : 1);
          this.receivers.push(mesh);
        });
      }
      this.triangles = triangles;
      this.overBudget = triangles > MAX_TRIANGLES || this.receivers.length > MAX_MESHES;
      if (this.overBudget) this.receivers = [];
    }
    if (!this.overBudget && !this.receivers.length) return 0;
    // A static receiver may be transformed/hidden or have its geometry updated
    // without replacing its root. Invalidate hits and misses before reusing any
    // sample, including a stationary token over a moving/disappearing surface.
    const state = [];
    for (const mesh of this.receivers) {
      mesh.updateWorldMatrix(true, false);
      state.push(receiver(mesh), attachedTo(mesh, this.scene), mesh.geometry, mesh.geometry.attributes.position,
        mesh.geometry.attributes.position?.version, mesh.geometry.index, mesh.geometry.index?.version,
        mesh.geometry.drawRange.start, mesh.geometry.drawRange.count,
        mesh.instanceMatrix?.version, mesh.count, ...mesh.matrixWorld.elements);
    }
    if (!this.receiverState || state.length !== this.receiverState.length || state.some((value, i) => value !== this.receiverState[i])) {
      if (this.receiverState) {
        for (const key of this.entries.keys()) this.remove(key);
        this.samples.clear();
      }
      this.receiverBounds.clear();
      let total = 0;
      const geometries = new Set();
      for (const mesh of this.receivers) {
        if (!geometries.has(mesh.geometry)) { mesh.geometry.computeBoundingBox(); geometries.add(mesh.geometry); }
        if (mesh.isInstancedMesh) mesh.computeBoundingBox();
        const bounds = new Box3().copy(mesh.isInstancedMesh ? mesh.boundingBox : mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
        const cost = geometryRanges(mesh).reduce((sum, [start, end]) => sum + (end - start) / 3, 0) * (mesh.isInstancedMesh ? mesh.count : 1);
        this.receiverBounds.set(mesh, { bounds, cost }); total += cost;
      }
      if (total > MAX_TRIANGLES) { this.clear(); return 0; }
    }
    this.receiverState = state;
    const live = new Set();
    let raycasts = 0, work = 0;
    for (const token of snapshot.tokens ?? []) {
      if (live.size >= MAX_CONTACTS) break;
      const item = meshes.get(token.key);
      if (!item?.group || item.refracting || token.hidden === true || !visible(item.group) || !attachedTo(item.group, this.scene)
        || ![item.model, item.miniature, item.portrait].some(object => visible(object) && attachedTo(object, item.group))
        || ![token.width, token.depth].every(value => Number.isFinite(value) && value > 0)) continue;
      item.group.updateWorldMatrix(true, false);
      const position = item.group.getWorldPosition(new Vector3());
      if (!position.toArray().every(Number.isFinite)) continue;
      live.add(token.key);
      let entry = this.entries.get(token.key);
      const sample = this.samples.get(token.key);
      const radius = Math.min(.8, Math.max(.15, Math.min(token.width, token.depth) * .44));
      if (this.overBudget) {
        const y = navigationSurface(snapshot.environment.surfaceNavigation, position, token.surfaceLevelId, this.openingCache);
        if (y === null) { this.remove(token.key); continue; }
        if (!entry) {
          entry = this.createEntry(token.key, new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
          entry.mesh.matrixAutoUpdate = false;
        }
        // Navigation and rendered token positions are in world grid units.
        this.root.updateWorldMatrix(true, false);
        const matrix = entry.mesh.matrix.makeScale(radius, 1, radius).setPosition(position.x, y + SURFACE_OFFSET, position.z);
        matrix.premultiply(this.root.matrixWorld.clone().invert());
        entry.mesh.matrixWorldNeedsUpdate = true;
        entry.mesh.material.opacity = .26 * (1 - Math.max(0, position.y - y) / MAX_GAP) ** 2;
        continue;
      }
      if (entry && (!receiver(entry.receiver) || !entry.receiver.matrixWorld.equals(entry.matrix))) {
        this.remove(token.key); entry = null;
      }
      if (sample && sample.radius === radius && sample.position.equals(position)) continue;
      // Immediately remove a departing/elevated token's old contact. A throttled
      // raycast may omit a frame; it must never leave a floating or stale disk.
      if (entry && (Math.abs(entry.position.y - position.y) > .02
        || Math.hypot(entry.position.x - position.x, entry.position.z - position.z) > radius * .5)) {
        this.remove(token.key); entry = null;
      }
      if (sample && Number.isFinite(now) && now - sample.updated < REFRESH_MS) continue;
      let cost = 0;
      const receivers = this.receivers.filter(mesh => {
        if (!receiver(mesh) || !attachedTo(mesh, this.scene)) return false;
        const record = this.receiverBounds.get(mesh), box = record.bounds;
        if (position.x < box.min.x || position.x > box.max.x || position.z < box.min.z || position.z > box.max.z
          || position.y + ABOVE_FEET < box.min.y || position.y - MAX_GAP > box.max.y) return false;
        cost += record.cost; return true;
      });
      // Include the subsequent receiver-triangle clipping scan in the same
      // per-frame CPU budget, not just the downward intersection test.
      if (raycasts >= MAX_RAYCASTS || work + cost * 2 > FRAME_TRIANGLES) continue;
      raycasts++; work += cost * 2;
      this.raycaster.set(position.clone().add(new Vector3(0, ABOVE_FEET, 0)), DOWN);
      this.raycaster.near = 0; this.raycaster.far = MAX_GAP + ABOVE_FEET;
      const hit = this.raycaster.intersectObjects(receivers, false)[0];
      const gap = hit ? position.y - hit.point.y : Infinity;
      const geometry = hit && gap >= -ABOVE_FEET && gap < MAX_GAP ? contactGeometry(hit, position, radius, this.scene) : null;
      this.samples.set(token.key, { position: position.clone(), radius, updated: now });
      if (!geometry) { this.remove(token.key); continue; }
      if (!entry) entry = this.createEntry(token.key, geometry);
      else { entry.mesh.geometry.dispose(); entry.mesh.geometry = geometry; }
      entry.mesh.material.opacity = .26 * (1 - Math.max(0, gap) / MAX_GAP) ** 2;
      Object.assign(entry, { position, radius, receiver: hit.object, matrix: hit.object.matrixWorld.clone(), updated: now });
    }
    for (const key of this.entries.keys()) if (!live.has(key)) this.remove(key);
    for (const key of this.samples.keys()) if (!live.has(key)) this.samples.delete(key);
    // No GPU texture or references to a previous visible actor survive an empty
    // result, a permission withdrawal, a map switch or view destruction.
    if (!this.entries.size && this.texture) { this.texture.dispose(); this.texture = null; }
    return this.entries.size;
  }

  createEntry(key, geometry) {
    this.texture ??= softTexture();
    const material = new MeshBasicMaterial({ color: 0x28303a, map: this.texture, transparent: true,
      depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new Mesh(geometry, material); mesh.raycast = () => {}; this.root.add(mesh);
    const entry = { mesh }; this.entries.set(key, entry);
    return entry;
  }

  remove(key) {
    const entry = this.entries.get(key); if (!entry) return;
    this.root.remove(entry.mesh); entry.mesh.geometry.dispose(); entry.mesh.material.dispose();
    this.entries.delete(key);
  }

  clear() {
    for (const key of this.entries.keys()) this.remove(key);
    this.texture?.dispose(); this.texture = null;
    this.receivers = []; this.context = null; this.receiverState = null;
    this.openingCache = new WeakMap();
    this.samples.clear(); this.receiverBounds.clear(); this.triangles = 0; this.overBudget = false;
  }

  dispose() {
    if (this.disposed) return;
    this.clear(); this.root.removeFromParent(); this.disposed = true;
  }
}
