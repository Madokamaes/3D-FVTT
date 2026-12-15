import { DataTexture, LinearFilter, RGBAFormat, Vector3, Vector4 } from "three";

// This is deliberately a ground/wall corner approximation, not screen-space AO
// or a general light bake. Only actual, static, opaque triangles from the current
// integrity-checked map contribute. Native walls, tokens and documents are never
// read. A single dominant horizontal layer prevents a ground field being applied
// to roofs, bridges or floors above it.
export const SCENE_OCCLUSION_LIMITS = Object.freeze({
  nodes: 2048, meshes: 256, triangles: 160000, horizontal: 80, height: 24,
  resolution: 192, nodesPerUpdate: 128, trianglesPerUpdate: 2048,
  cellsPerUpdate: 4096, rasterCells: 2000000
});
// The shipping siege package was inspected: architectural/terrain primitives
// fit the existing budget after its explicitly named vegetation is omitted.
// This narrow profile never broadens the geometry or visibility gate.
export const SCENE_OCCLUSION_REVIEWED_MAP = Object.freeze({ packageId: "ue-siege-realistic-v1",
  sha256: "ba300a65db1881c96035571277761fc05a5b4e4b0f698b69ececb21329e86c05" });
// New authoring revision supplies physical-scale PBR and its own material AO.
// This only excludes non-architectural vegetation from the bounded join scan;
// it never opts the new terrain into the old procedural material override.
export const SCENE_OCCLUSION_REVIEWED_HD_MAP = Object.freeze({ packageId: "ue-siege-realistic-v1",
  sha256: "8a6d740ed3822692ea464141f01915fe1fd4c9582055cecc3a3677964baa3141" });
const REVIEWED_MAPS = [SCENE_OCCLUSION_REVIEWED_MAP, SCENE_OCCLUSION_REVIEWED_HD_MAP];
const RADIUS = .85, LAYER_TOLERANCE = .065, MIN_HEIGHT = .035;
const A = new Vector3(), B = new Vector3(), C = new Vector3(), EDGE = new Vector3(), NORMAL = new Vector3();

export function sceneOcclusionAllowed(snapshot, { quality = "balanced", model, descriptor, levelClipHeight = null } = {}) {
  const asset = snapshot?.environment?.sceneAsset;
  return ["balanced", "high"].includes(quality) && Boolean(snapshot?.key && model && descriptor && asset)
    && snapshot.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode)
    && snapshot.vision.preview !== true && snapshot.visionPreview !== true
    && snapshot.environment.geometryAllowed === true && snapshot.environment.geometryMasked === false
    && levelClipHeight === null && typeof descriptor.src === "string" && descriptor.src.length > 0
    && /^[a-f0-9]{64}$/i.test(descriptor.sha256 ?? "")
    && ["src", "sha256", "revision", "cellCm", "packageId"].every(key => descriptor[key] === asset[key])
    && JSON.stringify(descriptor.originCm) === JSON.stringify(asset.originCm);
}

function visible(object) {
  for (let node = object; node; node = node.parent) if (node.visible === false) return false;
  return Boolean(object);
}
function attached(object, ancestor) {
  for (let node = object; node; node = node.parent) if (node === ancestor) return true;
  return false;
}
function materials(mesh) { return Array.isArray(mesh.material) ? mesh.material : [mesh.material]; }
// Within that exact reviewed package, vegetation labels only remove optional
// contributors: its high-poly opaque trunks do not supply architectural joins.
const VEGETATION_MATERIAL = /(?:^|[-_\s])(?:laurel|sedge|poppy|bark|pinebark|leaves|pineleaves|bushleaves|foliage|grasses|grass|clover|fern)(?:$|[-_\s])/i;
function opaque(mesh, excludeVegetation = false) {
  return mesh?.isMesh && !mesh.userData.fieldGrass && !mesh.isSkinnedMesh && !mesh.isInstancedMesh && !mesh.isBatchedMesh
    && !mesh.morphTargetInfluences?.length && !mesh.geometry?.morphAttributes?.position?.length && visible(mesh)
    && mesh.geometry?.attributes?.position?.itemSize === 3 && materials(mesh).length > 0
    && materials(mesh).every(m => m?.isMeshStandardMaterial && !(excludeVegetation && VEGETATION_MATERIAL.test(m.name ?? ""))
      && m.visible !== false && !m.transparent
      && m.opacity === 1 && !m.alphaTest && !m.alphaMap && !m.displacementMap && !m.clippingPlanes?.length);
}
function ranges(mesh) {
  const geometry = mesh.geometry, count = geometry.index?.count ?? geometry.attributes.position.count;
  const start = Math.max(0, geometry.drawRange.start), end = Math.min(count, start + geometry.drawRange.count);
  if (!Number.isFinite(end) || start % 3 || end % 3) return [];
  return (Array.isArray(mesh.material) ? geometry.groups : [{ start: 0, count }])
    .map(group => [Math.max(start, group.start), Math.min(end, group.start + group.count)])
    .filter(([a, b]) => a < b && a % 3 === 0 && b % 3 === 0);
}
function fingerprint(record) {
  const mesh = record.mesh, geometry = mesh.geometry;
  mesh.updateWorldMatrix(true, false);
  return [geometry, geometry?.attributes?.position, geometry?.attributes?.position?.version, geometry?.attributes?.position?.data, geometry?.attributes?.position?.data?.version,
    geometry?.attributes?.position?.itemSize, geometry?.attributes?.position?.count, geometry?.attributes?.position?.normalized,
    geometry?.attributes?.position?.offset, geometry?.attributes?.position?.data?.stride, geometry?.attributes?.position?.array, geometry?.index,
    geometry?.index?.version, geometry?.index?.data, geometry?.index?.data?.version, geometry?.index?.itemSize, geometry?.index?.count,
    geometry?.index?.normalized, geometry?.index?.offset, geometry?.index?.data?.stride, geometry?.index?.array, geometry?.drawRange?.start, geometry?.drawRange?.count, mesh.material, opaque(mesh, record.excludeVegetation),
    ...mesh.matrixWorld.elements, ...materials(mesh).flatMap(m => [m, m?.version, m?.name, m?.visible, m?.transparent, m?.opacity,
      m?.alphaTest, m?.alphaMap, m?.aoMap, m?.aoMapIntensity, m?.displacementMap, m?.clippingPlanes?.length]),
    ...(geometry?.groups ?? []).flatMap(group => [group.start, group.count, group.materialIndex])];
}
function same(a, b) { return a?.length === b?.length && a.every((value, i) => value === b[i]); }
function cloneMaterial(source, uniforms) {
  const material = source.clone(), previous = source.onBeforeCompile, key = source.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 fvttCornerPosition;\n${shader.vertexShader}`
      .replace("#include <project_vertex>", "#include <project_vertex>\nfvttCornerPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = `varying vec3 fvttCornerPosition;
uniform sampler2D fvttCornerField;
uniform vec4 fvttCornerBounds;
uniform vec4 fvttCornerSettings;
${shader.fragmentShader}`.replace("#include <aomap_fragment>", `#include <aomap_fragment>
// Only indirect diffuse receives this approximation; direct sun, emissive,
// specular and source textures retain their existing physical meaning.
if (fvttCornerSettings.x > 0.5) {
  vec2 cornerUV = (fvttCornerPosition.xz - fvttCornerBounds.xy) / fvttCornerBounds.zw;
  if (all(greaterThanEqual(cornerUV, vec2(0.0))) && all(lessThan(cornerUV, vec2(1.0)))) {
    vec4 cornerField = texture2D(fvttCornerField, cornerUV);
    float cornerGround = fvttCornerSettings.y + (cornerField.b - 0.5) * 2.0 * fvttCornerSettings.w;
    vec3 cornerNormal = inverseTransformDirection(normal, viewMatrix);
    float cornerAO = 1.0;
    if (cornerNormal.y > 0.9 && abs(fvttCornerPosition.y - cornerGround) < fvttCornerSettings.w && cornerField.g > 0.99) {
      cornerAO = cornerField.r;
    } else if (abs(cornerNormal.y) < 0.15) {
      // A wall gets ground contact only where a real adjacent floor exists on
      // its visible side. An empty floor opening cannot become an AO receiver.
      vec2 groundUV = cornerUV + cornerNormal.xz * 0.28 / fvttCornerBounds.zw;
      vec4 wallGround = texture2D(fvttCornerField, clamp(groundUV, vec2(0.0), vec2(1.0)));
      float wallY = fvttCornerSettings.y + (wallGround.b - 0.5) * 2.0 * fvttCornerSettings.w;
      float wallHeight = fvttCornerPosition.y - wallY;
      if (wallGround.g > 0.99 && wallHeight >= 0.0 && wallHeight < fvttCornerSettings.z
        && all(greaterThanEqual(groundUV, vec2(0.0))) && all(lessThan(groundUV, vec2(1.0)))) {
        cornerAO = 1.0 - 0.42 * pow(1.0 - wallHeight / fvttCornerSettings.z, 2.0);
      }
    }
    reflectedLight.indirectDiffuse *= cornerAO;
  }
}`);
  };
  material.customProgramCacheKey = () => `${key}/fvtt-static-ground-corner-v1`;
  material.needsUpdate = true;
  return material;
}

export class CachedSceneOcclusion {
  constructor({ scene = null, quality = "balanced" } = {}) {
    this.scene = scene; this.quality = this.initialQuality = quality;
    this.bindings = []; this.ownedMaterials = new Set(); this.records = []; this.nodes = [];
    this.uniforms = { fvttCornerField: { value: null }, fvttCornerBounds: { value: new Vector4() },
      fvttCornerSettings: { value: new Vector4(0, 0, RADIUS, LAYER_TOLERANCE) } };
    this.status = "idle"; this.lastWork = { nodes: 0, triangles: 0, cells: 0, tasks: 0 };
  }

  setQuality(quality) {
    this.quality = ["balanced", "high"].includes(quality) && this.initialQuality !== "economy" ? quality : "economy";
    if (this.quality === "economy") this.clear();
  }

  update(snapshot, { model, descriptor, levelClipHeight = null } = {}) {
    this.lastWork = { nodes: 0, triangles: 0, cells: 0, tasks: 0 };
    if (this.disposed || !sceneOcclusionAllowed(snapshot, { quality: this.quality, model, descriptor, levelClipHeight })
      || !visible(model) || (this.scene && !attached(model, this.scene))) { this.clear(); return false; }
    const context = [snapshot.key, model, descriptor.src, descriptor.sha256, descriptor.revision, descriptor.packageId, descriptor.cellCm,
      JSON.stringify(descriptor.originCm), snapshot.width, snapshot.depth];
    if (this.status === "omitted" && same(this.context, context)) return false;
    const changed = !same(this.context, context) || this.nodes.some(record => record.object.visible !== record.visible
      || record.object.parent !== record.parent || record.object.children.length !== record.count
      || (record.children && !same(record.children, record.object.children))
      || (record.object.isMesh && Boolean(opaque(record.object, this.excludeVegetation)) !== record.opaque))
      || this.records.some(record => !attached(record.mesh, model)
      || !same(record.state, fingerprint(record)));
    if (changed) {
      this.clear(); this.context = context; this.model = model; this.status = "collecting";
      this.excludeVegetation = REVIEWED_MAPS.some(asset => descriptor.packageId === asset.packageId
        && descriptor.sha256 === asset.sha256);
      this.queue = [model]; this.nodeCount = this.triangleCount = 0;
      this.horizontal = []; this.vertical = []; this.layers = new Map();
      this.bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    }
    try {
      if (this.status === "collecting") this.collect();
      else if (this.status === "extracting") this.extract();
      else if (["ground", "walls", "packing"].includes(this.status)) this.raster();
    } catch { this.fail("unsupported-static-geometry"); }
    return this.status === "ready";
  }

  fail(reason) {
    // Keep the rejected identity to avoid repeatedly scanning an over-budget
    // map every frame. A new model/revision or explicit clear retries it.
    const context = this.context, model = this.model;
    this.clear(); this.context = context; this.model = model;
    this.status = "omitted"; this.reason = reason;
  }

  collect() {
    const limit = SCENE_OCCLUSION_LIMITS;
    while (this.queue.length && this.lastWork.nodes < limit.nodesPerUpdate) {
      const object = this.queue.pop(); this.lastWork.nodes++;
      // Moving landmarks and orbiting lights do not belong in a static bake.
      // Keep the parent's child inventory, but ignore per-frame transforms.
      if (object.isAnimatedScenery === true) continue;
      this.nodes.push({ object, parent: object.parent, visible: object.visible, count: object.children.length,
        children: object.children.length <= limit.nodes ? [...object.children] : null, opaque: object.isMesh ? Boolean(opaque(object, this.excludeVegetation)) : false });
      if (++this.nodeCount > limit.nodes || object.children.length + this.queue.length > limit.nodes) return this.fail("node-budget");
      this.queue.push(...object.children);
      if (!opaque(object, this.excludeVegetation)) continue;
      const selected = ranges(object), count = selected.reduce((sum, [start, end]) => sum + (end - start) / 3, 0);
      if (!count) continue;
      this.triangleCount += count;
      if (this.triangleCount > limit.triangles || this.records.length >= limit.meshes) return this.fail("geometry-budget");
      const record = { mesh: object, ranges: selected, excludeVegetation: this.excludeVegetation };
      record.state = fingerprint(record);
      if (!object.matrixWorld.elements.every(Number.isFinite) || Math.abs(object.matrixWorld.determinant()) < 1e-12) return this.fail("invalid-transform");
      this.records.push(record);
    }
    if (!this.queue.length) {
      this.queue = null;
      if (!this.records.length) return this.fail("no-static-surfaces");
      // Nothing would receive the approximation. Retain invalidation records
      // but avoid triangle extraction, raster work and a redundant GPU texture.
      if (this.records.every(record => materials(record.mesh).every(material => material.aoMap)))
        return this.fail("authored-occlusion");
      this.status = "extracting"; this.recordIndex = this.rangeIndex = 0; this.offset = this.records[0].ranges[0][0];
    }
  }

  extract() {
    while (this.recordIndex < this.records.length && this.lastWork.triangles < SCENE_OCCLUSION_LIMITS.trianglesPerUpdate) {
      const record = this.records[this.recordIndex], geometry = record.mesh.geometry, position = geometry.attributes.position, index = geometry.index;
      for (const [point, add] of [[A, 0], [B, 1], [C, 2]]) {
        point.fromBufferAttribute(position, index ? index.getX(this.offset + add) : this.offset + add).applyMatrix4(record.mesh.matrixWorld);
        if (![point.x, point.y, point.z].every(Number.isFinite)) return this.fail("invalid-geometry");
        const bounds = this.bounds;
        bounds.minX = Math.min(bounds.minX, point.x); bounds.maxX = Math.max(bounds.maxX, point.x);
        bounds.minY = Math.min(bounds.minY, point.y); bounds.maxY = Math.max(bounds.maxY, point.y);
        bounds.minZ = Math.min(bounds.minZ, point.z); bounds.maxZ = Math.max(bounds.maxZ, point.z);
      }
      NORMAL.subVectors(B, A).cross(EDGE.subVectors(C, A));
      const area2 = NORMAL.length();
      if (area2 > 1e-9) {
        NORMAL.divideScalar(area2);
        if (NORMAL.y > .999 && Math.max(A.y, B.y, C.y) - Math.min(A.y, B.y, C.y) < .015) {
          const y = (A.y + B.y + C.y) / 3, bucket = Math.round(y / .05);
          this.horizontal.push([A.x, A.z, B.x, B.z, C.x, C.z, y]);
          const layer = this.layers.get(bucket) ?? { area: 0, weightedY: 0 };
          layer.area += area2; layer.weightedY += y * area2; this.layers.set(bucket, layer);
          if (this.layers.size > 512) return this.fail("layer-budget");
        } else if (Math.abs(NORMAL.y) < .015) {
          this.vertical.push([A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z]);
        }
      }
      this.lastWork.triangles++; this.offset += 3;
      if (this.offset >= record.ranges[this.rangeIndex][1]) {
        this.rangeIndex++;
        if (this.rangeIndex >= record.ranges.length) { this.recordIndex++; this.rangeIndex = 0; }
        if (this.recordIndex < this.records.length) this.offset = this.records[this.recordIndex].ranges[this.rangeIndex][0];
      }
    }
    if (this.recordIndex < this.records.length) return;
    const b = this.bounds, width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
    if (!(width > 0 && depth > 0) || width > SCENE_OCCLUSION_LIMITS.horizontal || depth > SCENE_OCCLUSION_LIMITS.horizontal
      || b.maxY - b.minY > SCENE_OCCLUSION_LIMITS.height || !this.layers.size) return this.fail("bounds-or-layer-budget");
    let layer = null;
    for (const candidate of this.layers.values()) if (!layer || candidate.area > layer.area) layer = candidate;
    this.groundY = layer.weightedY / layer.area;
    if (!this.horizontal.length || !this.vertical.length) return this.fail("no-ground-wall-joins");
    const resolution = SCENE_OCCLUSION_LIMITS.resolution;
    this.width = Math.max(1, Math.ceil(resolution * width / Math.max(width, depth)));
    this.height = Math.max(1, Math.ceil(resolution * depth / Math.max(width, depth)));
    this.dx = width / this.width; this.dz = depth / this.height;
    const count = this.width * this.height;
    this.ground = new Float32Array(count); this.ground.fill(NaN);
    this.horizons = new Float32Array(count * 4); this.pixels = new Uint8Array(count * 4);
    this.rasterCount = this.rasterIndex = 0; this.task = null; this.status = "ground";
  }

  rectangle(minX, maxX, minZ, maxZ) {
    const b = this.bounds;
    const x0 = Math.max(0, Math.floor((minX - b.minX) / this.dx)), x1 = Math.min(this.width - 1, Math.floor((maxX - b.minX) / this.dx));
    const z0 = Math.max(0, Math.floor((minZ - b.minZ) / this.dz)), z1 = Math.min(this.height - 1, Math.floor((maxZ - b.minZ) / this.dz));
    return { x0, x1, z0, z1, x: x0, z: z0 };
  }

  raster() {
    const limit = SCENE_OCCLUSION_LIMITS;
    while (this.lastWork.cells < limit.cellsPerUpdate && this.lastWork.tasks < limit.trianglesPerUpdate) {
      if (this.status === "packing") {
        if (this.rasterIndex >= this.ground.length) { this.finish(); return; }
        const index = this.rasterIndex++, y = this.ground[index], base = index * 4;
        const obstruction = this.horizons[base] + this.horizons[base + 1] + this.horizons[base + 2] + this.horizons[base + 3];
        this.pixels.set([Math.round(255 * (1 - Math.min(.68, obstruction * .48))), Number.isFinite(y) ? 255 : 0,
          Math.round(255 * Math.max(0, Math.min(1, .5 + ((Number.isFinite(y) ? y : this.groundY) - this.groundY) / (2 * LAYER_TOLERANCE)))), 255], base);
        this.lastWork.cells++; continue;
      }
      const list = this.status === "ground" ? this.horizontal : this.vertical;
      if (!this.task) {
        if (this.rasterIndex >= list.length) {
          this.rasterIndex = 0; this.status = this.status === "ground" ? "walls" : "packing"; continue;
        }
        const triangle = list[this.rasterIndex++], ground = this.status === "ground";
        this.lastWork.tasks++;
        if (ground ? Math.abs(triangle[6] - this.groundY) >= LAYER_TOLERANCE
          : Math.min(triangle[1], triangle[4], triangle[7]) >= this.groundY + LAYER_TOLERANCE
            || Math.max(triangle[1], triangle[4], triangle[7]) <= this.groundY + MIN_HEIGHT) continue;
        const xs = ground ? [triangle[0], triangle[2], triangle[4]] : [triangle[0], triangle[3], triangle[6]];
        const zs = ground ? [triangle[1], triangle[3], triangle[5]] : [triangle[2], triangle[5], triangle[8]];
        const margin = ground ? 0 : RADIUS;
        this.task = { triangle, ...this.rectangle(Math.min(...xs) - margin, Math.max(...xs) + margin,
          Math.min(...zs) - margin, Math.max(...zs) + margin) };
      }
      const task = this.task;
      if (task.x0 > task.x1 || task.z0 > task.z1 || task.z > task.z1) { this.task = null; continue; }
      if (++this.rasterCount > limit.rasterCells) return this.fail("raster-budget");
      const index = task.z * this.width + task.x, x = this.bounds.minX + (task.x + .5) * this.dx, z = this.bounds.minZ + (task.z + .5) * this.dz;
      if (this.status === "ground") this.groundCell(task.triangle, index, x, z);
      else if (Number.isFinite(this.ground[index])) this.wallCell(task.triangle, index, x, z);
      this.lastWork.cells++;
      if (++task.x > task.x1) { task.x = task.x0; task.z++; }
    }
  }

  groundCell(t, index, x, z) {
    const ab = (t[2] - t[0]) * (z - t[1]) - (t[3] - t[1]) * (x - t[0]);
    const bc = (t[4] - t[2]) * (z - t[3]) - (t[5] - t[3]) * (x - t[2]);
    const ca = (t[0] - t[4]) * (z - t[5]) - (t[1] - t[5]) * (x - t[4]);
    if ((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) {
      this.ground[index] = Number.isFinite(this.ground[index]) ? Math.max(t[6], this.ground[index]) : t[6];
    }
  }

  wallCell(t, index, x, z) {
    // A vertical triangle projects to a finite segment. Intersect its three
    // edges at the nearest segment coordinate to recover actual top/bottom,
    // rather than treating a triangle's bounding box as a solid wall.
    let a = 0, b = 3, length2 = 0;
    for (const [i, j] of [[0, 3], [0, 6], [3, 6]]) {
      const d2 = (t[j] - t[i]) ** 2 + (t[j + 2] - t[i + 2]) ** 2;
      if (d2 > length2) { length2 = d2; a = i; b = j; }
    }
    if (length2 < 1e-12) return;
    const sx = t[b] - t[a], sz = t[b + 2] - t[a + 2];
    const u = Math.max(0, Math.min(1, ((x - t[a]) * sx + (z - t[a + 2]) * sz) / length2));
    const vx = t[a] + sx * u - x, vz = t[a + 2] + sz * u - z, distance = Math.hypot(vx, vz);
    if (distance >= RADIUS) return;
    let low = Infinity, high = -Infinity;
    for (const [i, j] of [[0, 3], [3, 6], [6, 0]]) {
      const p = ((t[i] - t[a]) * sx + (t[i + 2] - t[a + 2]) * sz) / length2;
      const q = ((t[j] - t[a]) * sx + (t[j + 2] - t[a + 2]) * sz) / length2;
      if (Math.abs(p - q) < 1e-9) {
        if (Math.abs(u - p) < 1e-7) { low = Math.min(low, t[i + 1], t[j + 1]); high = Math.max(high, t[i + 1], t[j + 1]); }
      } else if (u >= Math.min(p, q) - 1e-7 && u <= Math.max(p, q) + 1e-7) {
        const y = t[i + 1] + (t[j + 1] - t[i + 1]) * (u - p) / (q - p);
        low = Math.min(low, y); high = Math.max(high, y);
      }
    }
    const ground = this.ground[index];
    if (low > ground + LAYER_TOLERANCE || high < ground + MIN_HEIGHT) return;
    const ax = t[a] - x, az = t[a + 2] - z, bx = t[b] - x, bz = t[b + 2] - z;
    const angular = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / Math.max(1e-9, Math.hypot(ax, az) * Math.hypot(bx, bz))))) / Math.PI;
    const horizon = Math.atan2(high - ground, Math.max(.015, distance)) / (Math.PI / 2);
    const obstruction = angular * horizon * (1 - distance / RADIUS) ** 2;
    const direction = Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 0 : 1) : (vz > 0 ? 2 : 3), at = index * 4 + direction;
    this.horizons[at] = Math.max(this.horizons[at], obstruction);
  }

  finish() {
    const texture = this.texture = new DataTexture(this.pixels, this.width, this.height, RGBAFormat);
    texture.minFilter = texture.magFilter = LinearFilter; texture.generateMipmaps = false; texture.flipY = false; texture.needsUpdate = true;
    this.uniforms.fvttCornerField.value = texture;
    this.uniforms.fvttCornerBounds.value.set(this.bounds.minX, this.bounds.minZ, this.bounds.maxX - this.bounds.minX, this.bounds.maxZ - this.bounds.minZ);
    this.uniforms.fvttCornerSettings.value.set(1, this.groundY, RADIUS, LAYER_TOLERANCE);
    const clones = new Map();
    for (const record of this.records) {
      const mesh = record.mesh, original = mesh.material;
      const next = materials(mesh).map(source => {
        // Authored AO is authoritative. Geometry may still define nearby wall
        // joins, but never stack this approximation onto an existing AO map.
        // Retain the exact source material and shared textures in that slot.
        if (source.aoMap) return source;
        if (!clones.has(source)) { const clone = cloneMaterial(source, this.uniforms); clones.set(source, clone); this.ownedMaterials.add(clone); }
        return clones.get(source);
      });
      if (next.every((material, index) => material === materials(mesh)[index])) continue;
      const installed = Array.isArray(original) ? next : next[0];
      mesh.material = installed; this.bindings.push({ mesh, original, installed });
    }
    // Both the prior detail and vision shader callbacks were copied explicitly.
    // Do not bind VisionMaterials again: that would inject its declarations twice.
    for (const record of this.records) record.state = fingerprint(record);
    this.horizontal = this.vertical = this.ground = this.horizons = this.layers = this.task = null;
    this.status = "ready";
  }

  clear() {
    this.uniforms.fvttCornerSettings.value.set(0, 0, RADIUS, LAYER_TOLERANCE);
    this.uniforms.fvttCornerBounds.value.set(0, 0, 0, 0);
    this.uniforms.fvttCornerField.value = null;
    for (const { mesh, original, installed } of this.bindings) if (mesh.material === installed) mesh.material = original;
    this.bindings = [];
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedMaterials.clear(); this.texture?.dispose(); this.texture = null;
    this.records = []; this.nodes = []; this.excludeVegetation = false; this.context = this.model = this.queue = null;
    this.horizontal = this.vertical = this.ground = this.horizons = this.pixels = this.layers = this.task = this.bounds = null;
    this.groundY = this.width = this.height = this.dx = this.dz = this.nodeCount = this.triangleCount = null;
    this.rasterCount = this.rasterIndex = this.recordIndex = this.rangeIndex = this.offset = null;
    this.status = "idle"; this.reason = null;
  }
  dispose() { this.clear(); this.disposed = true; }
}
