import { refreshStaticBounds } from "./static-bounds.js";
import { getGarrison } from "./garrison-assets.js";
import { Box3, Matrix4, Vector3, PCFShadowMap } from "three";
import { createTreeShadowBatch } from "./tree-shadow-proxies.js";
import { createGroundShadowBatch } from "./garrison-shadows.js";

// Resource limits, not native map/rules limits. An over-budget display simply
// omits optional shadows and never reads extra actors or changes FVTT data.
export const SCENE_SHADOW_LIMITS = Object.freeze({
  resolution: 2048, highResolution: 4096, horizontal: 80, height: 24,
  sceneNodes: 8192, meshes: 768, drawCalls: 1024, characters: 16, bones: 256, skeletonBones: 512,
  // Receiver bounds scan positions, not index triangles, and never draw a
  // depth pass. Keep its worst-case vertex work at the old balanced ceiling,
  // independently of the per-pass caster budget and its animation throughput.
  receiverVertices: 1500000, receiverInstances: 4096,
  triangles: 500000, highTriangles: 1000000, refreshMs: 1000 / 24, highRefreshMs: 1000 / 30,
  trianglesPerSecond: 12000000, highTrianglesPerSecond: 24000000
});

// Exact identity from the reviewed HD delivery inventory. Material roles only
// affect optional caster priority; no geometry or native visibility is changed.
// Unknown/replaced maps never acquire this policy from a material name alone.
export const REVIEWED_SIEGE_SHADOW_ASSET = Object.freeze({
  packageId: "ue-siege-realistic-v1",
  sha256: "8a6d740ed3822692ea464141f01915fe1fd4c9582055cecc3a3677964baa3141"
});
// The v3 authoring revision replaces masonry and adds overlapping roof tiles.
// Its geometry remains intact; only optional depth work is ordered differently.
export const REVIEWED_BUILDING_SHADOW_ASSET = Object.freeze({
  packageId: "ue-siege-realistic-v1",
  sha256: "00dc6208fd4e391ef6228cf2a492fe2ded5b47dc07f270b93446cc0df041d996"
});
const REVIEWED_SHADOW_ASSETS = [REVIEWED_SIEGE_SHADOW_ASSET, REVIEWED_BUILDING_SHADOW_ASSET];
const FINAL_PACKAGE = "siege-environment-final";
const FINAL_SHA = "d4357edd9dd2675cb94bf5c4694bf75e1d781c5ad2ddfdd1f070a7b2254cfdf5";
const OPTIMIZED_FINAL_REVISION = "constantinople-vegetation-v1";
const SIEGE_TREE_MATERIALS = new Set(["bark", "pinebark", "leaves", "pineleaves", "bushleaves", "Verge_laurel"]);
const SIEGE_GROUND_MATERIALS = new Set(["ground_grass", "ground_dirt", "ground_cobble", "grass_volume", "grasses", "fern", "clover", "water"]);
const NON_SHADOWING_FINAL_MATERIALS = /^(?:grass_volume|grasses|clover|fern|fern_02|nettle_plant|Library ground transition atlas)$/i;

function optimizedFinalMap(descriptor) {
  return (descriptor?.packageId === FINAL_PACKAGE && descriptor.revision === OPTIMIZED_FINAL_REVISION)
    || getGarrison(descriptor)?.shadows === true;
}

function nonShadowingFinalSurface(object, descriptor) {
  return optimizedFinalMap(descriptor) && materials(object).every(m => NON_SHADOWING_FINAL_MATERIALS.test(m?.name ?? ""));
}

function reviewedFinalMap(descriptor) {
  return optimizedFinalMap(descriptor) || (descriptor?.packageId === FINAL_PACKAGE && descriptor.sha256 === FINAL_SHA);
}

// A vision-bound color shader does NOT mask Three's separate depth pass.
// No depth texture, including a cached one, may survive a restricted view.
export function characterShadowsAllowed(snapshot, { quality = "balanced", levelClipHeight = null } = {}) {
  return ["balanced", "high"].includes(quality) && Boolean(snapshot?.key)
    && snapshot.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode)
    && snapshot.vision.preview !== true && snapshot.visionPreview !== true && snapshot.gmVisionPreview !== true
    && snapshot.environment?.geometryAllowed === true && snapshot.environment.geometryMasked === false
    && levelClipHeight === null;
}

export function sceneShadowsAllowed(snapshot, { enabled, quality, model, descriptor, levelClipHeight = null } = {}) {
  const asset = snapshot?.environment?.sceneAsset;
  return enabled === true && characterShadowsAllowed(snapshot, { quality, levelClipHeight })
    && Boolean(model && descriptor && asset)
    && ["src", "sha256", "revision"].every(key => descriptor[key] === asset[key]);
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
function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function materials(object) { return Array.isArray(object.material) ? object.material : [object.material]; }
function staticPriority(object, root, wallGroup, descriptor) {
  if (root === wallGroup) return 0;
  if (reviewedFinalMap(descriptor)) {
    if (object.name.startsWith("Garrison") || object.name.startsWith("City_")) return 0;
    const names=materials(object).map(m=>m.name??'').join(' ');
    if (/grass|fern|nettle|leaves|bark|rock|stump|ground transition/i.test(names)) return 3;
    return /stone|wall|plaster|roof|wood|mortar|iron/i.test(names) ? 0 : 1;
  }
  if (!REVIEWED_SHADOW_ASSETS.some(asset => descriptor?.packageId === asset.packageId
    && descriptor.sha256 === asset.sha256)) return 1;
  // Mixed-material meshes retain the priority of their most important part.
  return Math.min(...materials(object).map(material => SIEGE_GROUND_MATERIALS.has(material.name) ? 3
    : SIEGE_TREE_MATERIALS.has(material.name) ? 2
      : descriptor.sha256 === REVIEWED_BUILDING_SHADOW_ASSET.sha256 && material.name === "roof" ? 1.5 : 1));
}
// v3 exports each tree as an authored flora node with separate trunk and
// alpha-tested canopy primitives. Select both or neither; per-mesh cost sorting
// otherwise spends the budget on trunks and leaves floating, unshadowed crowns.
function staticCasterGroups(candidates, descriptor, high) {
  const reviewed = descriptor?.packageId === REVIEWED_BUILDING_SHADOW_ASSET.packageId
    && descriptor.sha256 === REVIEWED_BUILDING_SHADOW_ASSET.sha256;
  const byObject = new Map(candidates.map(candidate => [candidate.object, candidate]));
  const consumed = new Set(), groups = [];
  for (const candidate of candidates) {
    if (consumed.has(candidate.object)) continue;
    const parent = candidate.object.parent;
    let members = [candidate], priority = candidate.priority, completeTree = false;
    if (reviewed && /^flora-\d{4}$/.test(parent?.name ?? "") && parent.children.length === 2) {
      const pair = parent.children.map(object => byObject.get(object));
      const names = pair.map(item => item && !Array.isArray(item.object.material) ? item.object.material.name : null);
      if (pair.every(item => item?.priority === 2) && ((names.includes("bark") && names.includes("leaves"))
        || (names.includes("pinebark") && names.includes("pineleaves")))) {
        members = pair; priority = high ? 1.75 : 1.25; completeTree = true;
      }
    }
    members.forEach(item => consumed.add(item.object));
    groups.push({ members, priority, completeTree, fineVegetation: reviewed && members.every(item =>
      materials(item.object).every(material => ["grass_volume", "grasses", "fern", "clover"].includes(material.name))), cost: members.reduce((sum, item) => sum + item.cost, 0),
      drawCalls: members.reduce((sum, item) => sum + item.drawCalls, 0), id: Math.min(...members.map(item => item.object.id)) });
  }
  return groups.sort((a, b) => a.priority - b.priority || a.cost - b.cost || a.id - b.id);
}
function opaque(object) {
  return object.isMesh && !object.isBatchedMesh && object.customDepthMaterial === undefined && object.userData.sceneShadowCaster !== false
    && object.geometry?.attributes?.position && visible(object)
    && materials(object).length && materials(object).every(m => m && m.visible !== false
      && !m.transparent && m.opacity > 0 && !m.clippingPlanes?.length && !m.displacementMap);
}
function triangleCost(object) {
  const geometry = object.geometry;
  const count = Math.max(geometry.index?.count ?? 0, geometry.attributes.position.count);
  // Count full geometry conservatively, including all instances and unindexed
  // positions. Sparse indices must not hide the CPU cost of bounding/skinning
  // all positions. Draw ranges never make an oversized mesh appear cheaper.
  // Overlapping material groups can draw the same triangles more than once;
  // they must not bypass the depth-work limit while staying below drawCalls.
  let grouped = 0;
  if (Array.isArray(object.material)) {
    if (geometry.groups.length > SCENE_SHADOW_LIMITS.drawCalls) return Infinity;
    for (const group of geometry.groups) grouped += Math.min(count, Math.max(0, group.count));
  }
  return Math.ceil(Math.max(count, grouped) / 3) * (object.isInstancedMesh ? object.count : 1);
}
function drawCost(object) { return Array.isArray(object.material) ? object.geometry.groups.length : 1; }
function textureState(texture) {
  if (!texture) return [texture];
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  return [texture, texture.version, texture.source, texture.source?.version, texture.source?.data,
    texture.channel, texture.mapping, texture.format, texture.type, texture.colorSpace,
    texture.wrapS, texture.wrapT, texture.minFilter, texture.magFilter, texture.flipY,
    texture.matrixAutoUpdate, ...texture.offset.toArray(), ...texture.repeat.toArray(),
    ...texture.center.toArray(), texture.rotation, ...texture.matrix.elements];
}
function materialDepthState(material) {
  return [material, material.version, material.visible, material.opacity, material.alphaTest, material.alphaToCoverage,
    material.side, material.shadowSide, material.wireframe, material.wireframeLinewidth,
    material.displacementScale, material.displacementBias,
    ...textureState(material.map), ...textureState(material.alphaMap), ...textureState(material.displacementMap)];
}
function attributeState(attribute) {
  return attribute ? [attribute, attribute.version, attribute.data, attribute.data?.version,
    attribute.count, attribute.itemSize, attribute.normalized, attribute.offset, attribute.data?.stride] : [attribute];
}
function appendCasterState(state, object, moving, seenMaterials) {
  const geometry = object.geometry;
  state.push(object, object.layers.mask, geometry, ...attributeState(geometry.index),
    geometry.drawRange.start, geometry.drawRange.count, geometry.groups.length);
  for (const group of geometry.groups) state.push(group.start, group.count, group.materialIndex);
  for (const key in geometry.attributes) state.push(key, ...attributeState(geometry.attributes[key]));
  state.push(object.instanceMatrix?.version, object.count, object.skeleton, ...(object.bindMatrix?.elements ?? []));
  for (const material of materials(object)) {
    // Keep every binding in the signature, but expand shared atlas state once.
    state.push(material);
    if (!seenMaterials.has(material)) {
      seenMaterials.add(material);
      state.push(...materialDepthState(material));
    }
  }
  if (!moving) state.push(...object.matrixWorld.elements);
}
function finiteBox(box) { return box && !box.isEmpty() && [...box.min, ...box.max].every(Number.isFinite); }
function textureLimit(renderer, high) {
  const hardware = renderer.capabilities?.maxTextureSize ?? SCENE_SHADOW_LIMITS.resolution;
  const maximum = Math.min(hardware, high ? SCENE_SHADOW_LIMITS.highResolution : SCENE_SHADOW_LIMITS.resolution);
  return Number.isFinite(maximum) && maximum >= 512 ? 2 ** Math.floor(Math.log2(maximum)) : 0;
}

// Bound each influenced vertex in its bind-space bone box once. Every animated
// pose then needs only O(bones) box transforms, not a second CPU skinning pass.
// Nonnegative normalized skin weights are convex combinations of these boxes.
function skinBounds(object, cache) {
  const geometry = object.geometry, position = geometry.attributes.position;
  const indices = geometry.attributes.skinIndex, weights = geometry.attributes.skinWeight;
  const skeleton = object.skeleton;
  if (!indices || !weights || !skeleton || skeleton.bones.length > SCENE_SHADOW_LIMITS.skeletonBones
    || indices.count !== position.count || weights.count !== position.count
    || indices.itemSize !== 4 || weights.itemSize !== 4) return null;
  const signature = [...attributeState(position), ...attributeState(indices), ...attributeState(weights),
    skeleton, ...object.bindMatrix.elements];
  let record = cache.get(object);
  if (!record || !same(record.signature, signature)) {
    const boxes = new Map(), point = new Vector3();
    let valid = true;
    for (let i = 0; i < position.count && valid; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(object.bindMatrix);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) { valid = false; break; }
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        const weight = weights.getComponent(i, j), bone = indices.getComponent(i, j);
        if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(bone) || !skeleton.bones[bone]) { valid = false; break; }
        sum += weight;
        if (weight) {
          if (!boxes.has(bone)) {
            if (boxes.size >= SCENE_SHADOW_LIMITS.bones) { valid = false; break; }
            boxes.set(bone, new Box3());
          }
          boxes.get(bone).expandByPoint(point);
        }
      }
      if (Math.abs(sum - 1) > .001) valid = false;
    }
    // Reuse scratch math for this mesh instead of allocating a Box3 and two
    // vectors per influenced bone on every frame. Nothing returned here is
    // retained by callers; they immediately union its values into actor bounds.
    record = { signature, boxes, valid, output: new Box3(), transformed: new Box3(), matrix: new Matrix4() }; cache.set(object, record);
  }
  if (!record.valid) return null;
  // Animated morph displacements require their own bounds. Omit the affected
  // mesh rather than retaining an invalid/deformed depth silhouette.
  if (object.morphTargetInfluences?.some(value => value !== 0)) return null;
  const box = record.output.makeEmpty(), matrix = record.matrix, transformed = record.transformed;
  for (const [i, boneBox] of record.boxes) {
    const bone = skeleton.bones[i], inverse = skeleton.boneInverses[i];
    if (!bone || !inverse) return null;
    matrix.multiplyMatrices(bone.matrixWorld, inverse);
    if (object.bindMode !== "attached") matrix.premultiply(object.bindMatrixInverse).premultiply(object.matrixWorld);
    box.union(transformed.copy(boneBox).applyMatrix4(matrix));
  }
  return finiteBox(box) ? box : null;
}

export class CachedSceneShadows {
  constructor({ renderer, light, scene = light.parent, enabled = false, charactersEnabled = true, quality = "balanced" }) {
    Object.assign(this, { renderer, light, scene, enabled: enabled === true, charactersEnabled: charactersEnabled === true,
      quality, initialQuality: quality });
    this.objects = new Map(); this.skinCache = new WeakMap(); this.geometryCache = new WeakMap();
    this.direction = light.position.clone().sub(light.target.position).normalize();
    this.fittedDirection = this.direction.clone();
    this.lastDirectionFit = -Infinity;
    this.nearCasters = null;
    this.originalPosition = light.position.clone(); this.originalTarget = light.target.position.clone();
    this.active = false; this.lastRefresh = -Infinity; this.omittedCharacterCount = this.omittedMapCasterCount = 0; this.refreshIntervalMs = 0;
  }

  setEnabled(value) {
    this.enabled = value === true;
    // The legacy option controls map casters only. Clear the old combined
    // texture immediately; the next update can re-enable public characters.
    this.disable();
  }
  setQuality(value) {
    this.quality = ["balanced", "high"].includes(value) && ["balanced", "high"].includes(this.initialQuality) ? value : "economy";
    this.disable();
  }

  releaseTexture() {
    this.light.shadow.dispose();
    this.light.shadow.map = this.light.shadow.mapPass = null;
  }

  releaseTreeShadows() {
    for (const mesh of [this.treeShadows?.mesh, this.treeShadows?.ground?.mesh]) {
      if (!mesh) continue;
      this.objects.delete(mesh);
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.treeShadows = null;
  }

  bounds(object) {
    if (object.isSkinnedMesh) return skinBounds(object, this.skinCache);
    if (object.morphTargetInfluences?.some(value => value !== 0)) return null;
    const geometry = object.geometry;
    const signature = [...attributeState(geometry.attributes.position), ...attributeState(geometry.index)];
    if (!geometry.boundingBox || !geometry.boundingSphere || !same(this.geometryCache.get(geometry), signature)) {
      refreshStaticBounds(geometry);
      this.geometryCache.set(geometry, signature);
    }
    if (object.isInstancedMesh) { object.computeBoundingBox(); object.computeBoundingSphere(); }
    const box = (object.isInstancedMesh ? object.boundingBox : geometry.boundingBox)?.clone().applyMatrix4(object.matrixWorld);
    return finiteBox(box) ? box : null;
  }

  update(snapshot, { model, descriptor, wallGroup, meshes, floorMesh, surfaceFloorGroup, levelClipHeight = null,
    now = performance.now(), deferAnimation = false, animationChanged = false } = {}) {
    const high = this.quality === "high", limit = textureLimit(this.renderer, high);
    const expanded = model && getGarrison(descriptor)?.cityOffset;
    const horizontal = expanded ? (getGarrison(descriptor).peninsula ? 672 : 216) : SCENE_SHADOW_LIMITS.horizontal;
    const heightLimit = expanded ? 40 : SCENE_SHADOW_LIMITS.height;
    if (this.disposed || !characterShadowsAllowed(snapshot, { quality: this.quality, levelClipHeight })
      || ![snapshot.width, snapshot.depth].every(n => Number.isFinite(n) && n > 0 && n <= horizontal)
      || !limit || this.direction.lengthSq() < .99) { this.disable(); return false; }
    this.scene ??= this.light.parent;
    const asset = snapshot.environment.sceneAsset;
    if (model && (!descriptor || !asset || ["src", "sha256", "revision"].some(key => descriptor[key] !== asset[key]))) {
      this.disable(); return false;
    }
    const mapEnabled = sceneShadowsAllowed(snapshot, { ...this, model, descriptor, levelClipHeight });
    const treeModel = optimizedFinalMap(descriptor) && this.scene && visible(model) && attachedTo(model, this.scene) ? model : null;
    if (this.treeShadows && (this.treeShadows.model !== treeModel || this.treeShadows.enabled !== mapEnabled)) {
      this.releaseTreeShadows();
    }
    // Explicitly inventory the actual render scene, including invisible nodes.
    // Cloned previews or unrelated effects can inherit castShadow=true. They
    // must be excluded even though they were never registered with this class.
    const all = [], stack = this.scene ? [this.scene] : [model, wallGroup].filter(Boolean);
    while (stack.length) {
      const object = stack.pop(); all.push(object);
      if (all.length > SCENE_SHADOW_LIMITS.sceneNodes) { this.disable(); return false; }
      if (all.length + stack.length + object.children.length > SCENE_SHADOW_LIMITS.sceneNodes) { this.disable(); return false; }
      stack.push(...object.children);
    }
    if (treeModel && !this.treeShadows) {
      treeModel.updateWorldMatrix(true, true);
      const batch = createTreeShadowBatch(treeModel, this.scene, mapEnabled && all.length < SCENE_SHADOW_LIMITS.sceneNodes);
      this.treeShadows = { ...batch, model: treeModel, enabled: mapEnabled };
      if (batch.mesh) {
        this.scene.add(batch.mesh);
        batch.mesh.updateMatrixWorld(true);
        all.push(batch.mesh);
      }
      if (mapEnabled && getGarrison(descriptor)?.joinery && all.length < SCENE_SHADOW_LIMITS.sceneNodes) {
        const ground = this.treeShadows.ground = createGroundShadowBatch(treeModel);
        if (ground) all.push(ground.mesh);
      }
    }
    const roots = (model ? [model] : [floorMesh,
      snapshot.environment.surfaceNavigation?.version === 2 ? surfaceFloorGroup : null]).filter(Boolean);
    const staticRoots = [...roots, wallGroup].filter(root => root && visible(root) && (!this.scene || attachedTo(root, this.scene)));
    const receivers = new Set(), mapCasters = new Set(), characters = new Set();
    const bounds = new Box3(new Vector3(0, 0, 0), new Vector3(snapshot.width, 0, snapshot.depth));
    const staticCandidates = [];
    let staticCount = 0, receiverVertices = 0, receiverInstances = 0, surfaceDraws = 0, triangles = 0, draws = 0, failed = false;
    const optimizedFinal = optimizedFinalMap(descriptor);
    const budget = optimizedFinal ? (high ? 1250000 : 850000) : (high ? SCENE_SHADOW_LIMITS.highTriangles : SCENE_SHADOW_LIMITS.triangles);
    const excludedVegetation = this.treeShadows?.excluded;
    for (const root of staticRoots) root.traverseVisible(object => {
      if (failed || object.userData.fieldGrass || excludedVegetation?.has(object) || object.userData.sceneShadowReceiver === false
        || !opaque(object) || object.isSkinnedMesh || receivers.has(object)) return;
      const cost = triangleCost(object), drawCalls = drawCost(object), vertices = object.geometry.attributes.position.count;
      const instances = object.isInstancedMesh ? object.count : 0;
      receiverVertices += vertices; receiverInstances += instances; surfaceDraws += drawCalls;
      // Check scan costs before bounds() can read positions or instance matrices.
      // Dense indexed receivers need no extra depth work when map casting is off.
      if (++staticCount > SCENE_SHADOW_LIMITS.meshes || !Number.isFinite(cost) || cost < 0
        || !Number.isSafeInteger(vertices) || vertices < 0 || receiverVertices > SCENE_SHADOW_LIMITS.receiverVertices
        || !Number.isSafeInteger(instances) || instances < 0 || receiverInstances > SCENE_SHADOW_LIMITS.receiverInstances
        || object.geometry.groups.length > SCENE_SHADOW_LIMITS.drawCalls || surfaceDraws > SCENE_SHADOW_LIMITS.drawCalls) { failed = true; return; }
      // Colour-only lots, grass and dormant tree tiers can outnumber the
      // receivers by thousands. Update just the paths used by the depth fit.
      object.updateWorldMatrix(true, false);
      const box = this.bounds(object);
      if (!box) { failed = true; return; }
      receivers.add(object); bounds.union(box);
      if (mapEnabled && !this.treeShadows?.ground?.sources.has(object) && !nonShadowingFinalSurface(object, descriptor)) {
        staticCandidates.push({ object, cost, drawCalls, priority: staticPriority(object, root, wallGroup, descriptor) });
      }
    });
    const size = bounds.getSize(new Vector3());
    // The reviewed final map has a small decorative garden beyond its 76-cell
    // board. Keep the board/depth-work limits; allow only its measured apron.
    const boundsLimit = horizontal + (reviewedFinalMap(descriptor) ? 2 : 0);
    if (failed || !finiteBox(bounds) || size.x > boundsLimit || size.z > boundsLimit
      || size.y > heightLimit || !receivers.size) { this.disable(); return false; }
    let treeCaster = this.treeShadows?.mesh;
    if (treeCaster) {
      treeCaster.updateWorldMatrix(true, false);
      const treeBounds = this.bounds(treeCaster);
      const span = treeBounds && bounds.clone().union(treeBounds).getSize(new Vector3());
      // A decoration outside the supported shadow extent must never take the
      // existing building and character shadows with it.
      if (!span || span.x > boundsLimit || span.z > boundsLimit || span.y > heightLimit) treeCaster = null;
      else bounds.union(treeBounds);
    }

    // Fit the public static map independently of the camera. Character motion
    // remains inside this fixed envelope; pose changes never wobble its edges.
    // An extra vertical envelope accommodates normal standing/flying figures.
    const characterBounds = bounds.clone();
    const architectureReserve = optimizedFinal && mapEnabled
      ? Math.min(340000, staticCandidates.reduce((sum, item) => sum + (item.priority === 0 ? item.cost : 0), 0))
      : 0;
    const characterBudget = Math.max(0, budget - architectureReserve);
    let omittedCharacterCount = 0;
    if (this.charactersEnabled && this.scene && meshes instanceof Map) {
      let count = 0;
      // Native collection iteration can change after synchronization. Keep the
      // same public token priority rather than flickering budgeted silhouettes.
      const candidates = (snapshot.tokens ?? []).filter(token => token && token.hidden !== true
        && token.preview !== true && typeof token.key === "string")
        .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
      for (const token of candidates) {
        const item = meshes.get(token.key);
        if (token.hidden === true || token.preview === true || !item?.group || item.refracting || item.group.userData.tokenKey !== token.key
          || !visible(item.group) || !attachedTo(item.group, this.scene)) continue;
        const root = [item.model, item.miniature].find(object => visible(object) && attachedTo(object, item.group));
        if (!root) continue;
        // SkinnedMesh overrides updateMatrixWorld (not updateWorldMatrix) to keep
        // bindMatrixInverse synchronized with matrixWorld in attached bind mode.
        root.parent?.updateWorldMatrix(true, false);
        root.updateMatrixWorld(true);
        const selected = [], actorBounds = new Box3(); let cost = 0, actorDraws = 0, budgetExceeded = false;
        root.traverseVisible(object => {
          if (!opaque(object)) return;
          const candidateCost = triangleCost(object), candidateDraws = drawCost(object);
          // Check costs BEFORE computing skin bounds or touching any vertices.
          if (!Number.isFinite(candidateCost) || candidateCost < 0) { budgetExceeded = true; cost = Infinity; return; }
          if (count >= SCENE_SHADOW_LIMITS.characters || triangles + cost + candidateCost > characterBudget
            || characters.size + selected.length >= SCENE_SHADOW_LIMITS.meshes
            || object.geometry.groups.length > SCENE_SHADOW_LIMITS.drawCalls
            || draws + actorDraws + candidateDraws > SCENE_SHADOW_LIMITS.drawCalls) { cost = Infinity; budgetExceeded = true; return; }
          const box = this.bounds(object);
          if (!box) return;
          cost += candidateCost; actorDraws += candidateDraws; selected.push(object); actorBounds.union(box);
        });
        if (budgetExceeded) { omittedCharacterCount++; continue; }
        if (!selected.length || !Number.isFinite(cost) || triangles + cost > characterBudget || !finiteBox(actorBounds)) continue;
        // Refuse extreme/invalid display bounds instead of growing an unbounded
        // shadow camera or reading more scene data to follow an actor.
        const envelope = characterBounds.clone().union(actorBounds), span = envelope.getSize(new Vector3());
        if (span.x > boundsLimit || span.z > boundsLimit || span.y > heightLimit) {
          omittedCharacterCount++; continue;
        }
        for (const object of selected) characters.add(object);
        triangles += cost; draws += actorDraws; characterBounds.union(actorBounds); count++;
      }
    }
    // Characters get the first share of every depth resource. A dense map
    // must not suppress otherwise eligible public actors. Native closed doors
    // come next. The reviewed HD map keeps architecture ahead of foliage and
    // ground detail. Reviewed v3 complete trees precede dense roof tiles in
    // balanced mode; High retains all architecture before tree pairs.
    // All authored masonry, including copings, keeps its original priority.
    // Cost and stable IDs break ties within each priority.
    // Rejected map meshes remain receivers; no additional shadow pass or cap.
    // Do not spend leftover crumbs on fine grass when a complete visible tree
    // could not fit. This affects the optional depth pass only, not foliage
    // rendering or receivers; ample-budget/map-only scenes retain grass shadows.
    let omittedMapCasterCount = 0, omittedCompleteTree = false;
    for (const { members, cost, drawCalls, completeTree, fineVegetation } of staticCasterGroups(staticCandidates, descriptor, high)) {
      if (members.some(({ object }) => characters.has(object))) continue;
      if ((fineVegetation && omittedCompleteTree) || triangles + cost > budget || draws + drawCalls > SCENE_SHADOW_LIMITS.drawCalls
        || characters.size + mapCasters.size + members.length > SCENE_SHADOW_LIMITS.meshes) {
        if (completeTree) omittedCompleteTree = true;
        omittedMapCasterCount += members.length; continue;
      }
      for (const { object } of members) mapCasters.add(object);
      triangles += cost; draws += drawCalls;
    }
    const casters = new Set([...mapCasters, ...characters]);
    // One independently bounded static batch, added after normal allocation so
    // tree silhouettes do not consume a wall's or character's caster slot.
    const treeShadowTriangles = treeCaster ? triangleCost(treeCaster) : 0;
    if (treeCaster) {
      casters.add(treeCaster);
      triangles += treeShadowTriangles;
      draws++;
    }
    if (!casters.size) {
      this.disable(); Object.assign(this, { omittedCharacterCount, omittedMapCasterCount }); return false;
    }
    // Quantize only the character envelope to generous cells. It can grow but
    // cannot shrink while a scene stays active, preventing walking/idle jitter.
    if (characters.size) {
      for (const axis of ["x", "y", "z"]) {
        characterBounds.min[axis] = Math.floor(characterBounds.min[axis] / 2) * 2;
        characterBounds.max[axis] = Math.ceil(characterBounds.max[axis] / 2) * 2;
      }
      bounds.union(characterBounds);
    }
    const context = [snapshot.key, snapshot.width, snapshot.depth, model, wallGroup, floorMesh, surfaceFloorGroup,
      descriptor?.src, descriptor?.sha256, descriptor?.revision, this.quality, this.enabled, limit];
    const contextChanged = !same(context, this.context);
    if (!contextChanged && this.fitBounds) bounds.union(this.fitBounds);
    const selection = [...casters];
    // Include material/geometry identities and versions, so an in-place asset
    // replacement or visibility/material withdrawal cannot leave old depth.
    const state = [];
    const transforms = [], skeletons = new Set(), seenMaterials = new Set();
    for (const object of selection) {
      appendCasterState(state, object, characters.has(object), seenMaterials);
      if (!characters.has(object)) continue;
      transforms.push(...object.matrixWorld.elements);
      // Equipment primitives share their instance's skeleton. Keep the mesh
      // transforms and caster signature per piece but copy each bone set once.
      if (object.skeleton && !skeletons.has(object.skeleton)) {
        skeletons.add(object.skeleton);
        for (const bone of object.skeleton.bones) transforms.push(...bone.matrixWorld.elements);
      }
    }
    const changed = contextChanged || !same(state, this.casterState);
    const fitChanged = contextChanged || !this.fitBounds?.equals(bounds);
    // The near cascade can reuse this inventory until a caster or its depth state changes.
    if (changed || fitChanged) this.nearCasters = casters;
    if (changed) this.releaseTexture();
    const generation = {};
    for (const object of all) {
      if (!object.isMesh && !object.isLine && !object.isPoints) continue;
      let record = this.objects.get(object);
      if (!record) {
        record = { previous: { castShadow: object.castShadow, receiveShadow: object.receiveShadow, frustumCulled: object.frustumCulled } };
        this.objects.set(object, record);
      }
      record.generation = generation;
      object.castShadow = casters.has(object);
      // Receivers are limited to public surfaces and accepted character meshes.
      object.receiveShadow = receivers.has(object) || characters.has(object)
        || (mapEnabled && (object.userData.fieldGrass === true || object.userData.sceneShadowBackdropReceiver === true));
      if (characters.has(object)) object.frustumCulled = false; // stale bind-pose spheres must not drop animated limbs
      else object.frustumCulled = record.previous.frustumCulled;
    }
    // Detached/disposed meshes should not retain a caster flag or controller
    // reference after token removal, even when no render follows this update.
    for (const [object, record] of this.objects) if (record.generation !== generation) {
      Object.assign(object, record.previous);
      this.objects.delete(object);
    }
    const directionChanged = this.directionNeedsFit(now);
    if (fitChanged || directionChanged) this.fit(bounds, limit, high, now);
    const moving = characters.size > 0 && (animationChanged || !same(transforms, this.renderedTransforms));
    // Dense authored maps may need a larger single pass, but not more sustained
    // animated depth throughput. Keep the previous high-quality 800k × 30Hz
    // work ceiling; only the bounded instantaneous pass grows to one million.
    // Privacy/geometry withdrawals still invalidate immediately, never waiting
    // for this animation-only rate limiter to erase an obsolete silhouette.
    const refreshIntervalMs = characters.size ? Math.max(high ? SCENE_SHADOW_LIMITS.highRefreshMs : SCENE_SHADOW_LIMITS.refreshMs,
      triangles * 1000 / (high ? SCENE_SHADOW_LIMITS.highTrianglesPerSecond : SCENE_SHADOW_LIMITS.trianglesPerSecond)) : 0;
    // Camera gestures can keep sampling the cached depth map without running
    // animated refreshes. Structural and visibility changes still take effect.
    const refresh = changed || fitChanged || directionChanged || (!deferAnimation && moving && (!Number.isFinite(now) || now < this.lastRefresh
      || now - this.lastRefresh >= refreshIntervalMs));
    if (refresh) {
      this.renderer.shadowMap.needsUpdate = this.light.shadow.needsUpdate = true;
      this.renderedTransforms = transforms;
      this.lastRefresh = Number.isFinite(now) ? now : -Infinity;
    }
    this.light.castShadow = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = this.light.shadow.autoUpdate = false;
    this.renderer.shadowMap.enabled = true;
    Object.assign(this, { active: true, context, casterState: state, fitBounds: bounds.clone(), model, wallGroup,
      characterCount: characters.size, omittedCharacterCount, omittedMapCasterCount, triangles, drawCalls: draws,
      receiverVertices, receiverInstances, refreshIntervalMs, treeShadowTriangles });
    return true;
  }

  directionNeedsFit(now) {
    return this.direction.distanceToSquared(this.fittedDirection) > 1e-10
      && (this.direction.dot(this.fittedDirection) < .9996 || now < this.lastDirectionFit || now - this.lastDirectionFit >= 250);
  }

  setDirection(direction, now = performance.now()) {
    this.direction.fromArray(direction).normalize();
    this.originalPosition.copy(this.originalTarget).addScaledVector(this.direction, 24);
    if (!this.active) { this.light.position.copy(this.originalPosition); return; }
    if (this.directionNeedsFit(now)) {
      const high = this.quality === "high";
      this.fit(this.fitBounds, textureLimit(this.renderer, high), high, now);
      this.renderer.shadowMap.needsUpdate = this.light.shadow.needsUpdate = true;
    }
  }

  fit(bounds, limit, high, now) {
    this.fittedDirection.copy(this.direction);
    this.lastDirectionFit = now;
    const light = this.light, shadow = light.shadow, camera = shadow.camera;
    const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
    light.target.position.copy(center); light.position.copy(center).addScaledVector(this.direction, size.length() + 4);
    light.updateWorldMatrix(true, false); light.target.updateWorldMatrix(true, false);
    camera.position.copy(light.position); camera.lookAt(center); camera.updateMatrixWorld(true);
    const box = bounds.clone().applyMatrix4(camera.matrixWorldInverse), extent = box.getSize(new Vector3());
    // More texels on large scenes, with an explicit device/quality cap. An
    // orthographic fit keeps all public map edges, including outside courtyards.
    const desired = 2 ** Math.ceil(Math.log2(Math.max(extent.x, extent.y) * (high ? 64 : 48)));
    const resolution = Math.min(limit, Math.max(1024, desired));
    const padding = Math.max(.1, Math.max(extent.x, extent.y) / resolution * 3);
    const width = extent.x + padding * 2, height = extent.y + padding * 2;
    const texelX = width / resolution, texelY = height / resolution;
    const cx = Math.round((box.min.x + box.max.x) / 2 / texelX) * texelX;
    const cy = Math.round((box.min.y + box.max.y) / 2 / texelY) * texelY;
    camera.left = cx - width / 2; camera.right = cx + width / 2;
    camera.bottom = cy - height / 2; camera.top = cy + height / 2;
    camera.near = Math.max(.1, -box.max.z - padding); camera.far = -box.min.z + padding;
    camera.updateProjectionMatrix();
    if (shadow.mapSize.x !== resolution) this.releaseTexture();
    shadow.mapSize.set(resolution, resolution);
    shadow.bias = -.00005; shadow.normalBias = Math.max(.003, Math.min(.015, Math.max(texelX, texelY) * .3));
  }

  disable() {
    this.nearCasters = null;
    this.renderer.shadowMap.enabled = false; this.renderer.shadowMap.needsUpdate = false;
    this.light.castShadow = false; this.light.shadow.needsUpdate = false;
    this.releaseTexture();
    for (const [object, record] of this.objects) Object.assign(object, record.previous);
    this.objects.clear(); this.skinCache = new WeakMap(); this.geometryCache = new WeakMap();
    this.renderedTransforms = null;
    this.releaseTreeShadows();
    this.light.position.copy(this.originalPosition); this.light.target.position.copy(this.originalTarget);
    this.light.updateWorldMatrix(true, false); this.light.target.updateWorldMatrix(true, false);
    this.active = false; this.context = this.casterState = this.fitBounds = this.model = this.wallGroup = null;
    this.lastRefresh = -Infinity;
    this.characterCount = this.omittedCharacterCount = this.omittedMapCasterCount = this.triangles = this.drawCalls = this.receiverVertices = this.receiverInstances = this.refreshIntervalMs = 0;
    this.treeShadowTriangles = 0;
  }
  dispose() { this.disable(); this.disposed = true; }
}
