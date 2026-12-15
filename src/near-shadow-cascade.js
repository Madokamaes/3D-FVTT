import {
  Color, DoubleSide, Matrix4, MeshDepthMaterial, NearestFilter, NoBlending,
  OrthographicCamera, RGBADepthPacking, RGBAFormat, ShaderChunk, UnsignedByteType,
  Vector3, Vector4, WebGLRenderTarget
} from "three";
import { groundContactAllowed } from "./ground-contact.js";
import { MaterialBindings, ensureSharedWorldPos } from "./camera-occlusion-fade.js";

export function nearShadowAllowed(snapshot, { enabled = true, quality = "balanced", levelClipHeight = null } = {}) {
  return enabled === true && snapshot?.gmVisionPreview !== true && groundContactAllowed(snapshot, { quality, levelClipHeight });
}

const SPAN = 18;
const biasMatrix = new Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
const reversedBiasMatrix = new Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1);
const nearSampling = `
  uniform sampler2D fvttNearShadowMap;
  uniform mat4 fvttNearShadowMatrix;
  uniform vec4 fvttNearShadowParams;
  uniform bool fvttNearKeepFar;
  uniform bool fvttNearHighQuality;
  float fvttNearVisibility(float farShadow) {
    if (fvttNearShadowParams.x < 0.5) return farShadow;
    vec3 uvz = (fvttNearShadowMatrix * vec4(fvttSharedWorldPos, 1.0)).xyz;
    if (any(lessThan(uvz, vec3(0.0))) || any(greaterThan(uvz, vec3(1.0)))) return farShadow;
    vec2 edge = min(uvz.xy, 1.0 - uvz.xy);
    float weight = smoothstep(0.0, 0.12, min(edge.x, edge.y));
    float sum = 0.0;
    int last = fvttNearHighQuality ? 1 : 0;
    float center = fvttNearHighQuality ? 0.0 : 0.5;
    for (int y = -1; y <= last; ++y) {
      for (int x = -1; x <= last; ++x) {
        vec2 offset = (vec2(float(x), float(y)) + center) * fvttNearShadowParams.y;
        float depth = unpackRGBAToDepth(textureLod(fvttNearShadowMap, uvz.xy + offset, 0.0));
        #ifdef USE_REVERSED_DEPTH_BUFFER
          sum += step(depth, uvz.z + fvttNearShadowParams.z);
        #else
          sum += step(uvz.z - fvttNearShadowParams.z, depth);
        #endif
      }
    }
    float detail = mix(1.0, sum / (fvttNearHighQuality ? 9.0 : 4.0), fvttNearShadowParams.w);
    return mix(farShadow, fvttNearKeepFar ? min(detail, farShadow) : detail, weight);
  }`;

// Patch a private copy of the pinned r186 directional loop. Three unrolls i
// before preprocessing, so other lights still run their native shadow lookup.
const directionalLoop = ShaderChunk.lights_fragment_begin.replace(
  /getShadow\( directionalShadowMap\[ i \][^;]*? \)/,
  call => `(UNROLLED_LOOP_INDEX == 0 ? fvttNearVisibility(${call}) : ${call})`
);

function decorateReceiver(shader, uniforms) {
  if (!shader.vertexShader.includes("#include <project_vertex>")
    || !shader.fragmentShader.includes("#include <lights_fragment_begin>")) return;
  Object.assign(shader.uniforms, uniforms);
  ensureSharedWorldPos(shader);
  const packing = shader.fragmentShader.includes("#include <packing>") ? "" : "#include <packing>";
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${packing}\n${nearSampling}`)
    .replace("#include <lights_fragment_begin>", directionalLoop);
}

function readPoint(out, value) {
  if (!value) return false;
  if (Array.isArray(value)) out.fromArray(value);
  else out.copy(value);
  return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
}

function drawable(object) {
  return object.isMesh || object.isLine || object.isPoints || object.isSprite;
}

export class NearShadowCascade {
  constructor({ renderer, scene, quality = "balanced", enabled = true }) {
    this.renderer = renderer;
    this.scene = scene;
    this.enabled = enabled === true;
    this.quality = this.initialQuality = quality;
    this.camera = new OrthographicCamera(-9, 9, 9, -9, .1, 96);
    this.camera.layers.enableAll();
    this.depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, blending: NoBlending, side: DoubleSide });
    this.uniforms = {
      fvttNearShadowMap: { value: null },
      fvttNearKeepFar: { value: false },
      fvttNearHighQuality: { value: quality === "high" },
      fvttNearShadowMatrix: { value: new Matrix4() },
      fvttNearShadowParams: { value: new Vector4(0, 1 / this.resolution, .0006, 1) }
    };
    this.bindings = new MaterialBindings();
    this.target = null;
    this.center = new Vector3();
    this.direction = new Vector3();
    this.lastCenter = new Vector3();
    this.lastDirection = new Vector3();
    this.transforms = new Map();
    this.clearColor = new Color();
  }

  get resolution() { return this.quality === "high" ? 2048 : 1024; }

  bind(root) {
    if (this.disposed) return;
    const uniforms = this.uniforms;
    root?.traverse(mesh => {
      if (!mesh.isMesh) return;
      for (const material of [].concat(mesh.material ?? [])) {
        if (material?.isMeshStandardMaterial && !material.transparent)
          this.bindings.add(material, "fvtt-near-shadow-v1", shader => decorateReceiver(shader, uniforms));
      }
    });
  }

  fit() {
    const camera = this.camera, texel = SPAN / this.resolution;
    const up = Math.abs(this.direction.y) > .99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
    const right = up.clone().cross(this.direction).normalize();
    up.crossVectors(this.direction, right);
    camera.up.copy(up);
    const center = this.center.clone();
    for (const axis of [right, up]) {
      const coord = center.dot(axis);
      center.addScaledVector(axis, Math.round(coord / texel) * texel - coord);
    }
    camera.position.copy(center).addScaledVector(this.direction, 48);
    camera.lookAt(center);
    camera.updateMatrixWorld();
  }

  render({ snapshot, focusPoint, lightDirection, shadowIntensity = 1, casters, inventory, levelClipHeight = null,
    animationChanged = false, cameraPosition, now = performance.now() } = {}) {
    if (this.disposed || !nearShadowAllowed(snapshot, { enabled: this.enabled, quality: this.quality, levelClipHeight })
      || !readPoint(this.center, focusPoint) || !readPoint(this.direction, lightDirection)
      || this.direction.lengthSq() < 1e-8) {
      this.disable(); return false;
    }
    this.direction.normalize();
    // During a distant pan keep the 18-cell projection world-stable. The
    // fully weighted centre extends 6.84 cells in each direction. Refit on
    // the first stationary frame, or immediately for changed depth content.
    const panning = cameraPosition && snapshot.environment.sceneAsset?.packageId === "constantinople-city"
      && this.center.distanceToSquared(cameraPosition) > 64 ** 2
      && this.previousFocus && !this.previousFocus.equals(this.center);
    (this.previousFocus ??= new Vector3()).copy(this.center);
    if (panning && inventory && inventory === this.lastInventory && this.target
      && this.sceneKey === snapshot.key && !animationChanged && !this.motionPending
      && this.center.distanceToSquared(this.lastCenter) < 2.5 ** 2) this.center.copy(this.lastCenter);
    this.center.round();
    const params = this.uniforms.fvttNearShadowParams.value;
    params.w = Number.isFinite(shadowIntensity) ? Math.max(0, Math.min(1, shadowIntensity)) : 1;
    const directionChanged = this.lastDirection.distanceToSquared(this.direction) > 1e-10
      && (this.lastDirection.dot(this.direction) < .9996 || now < this.lastRender || now - this.lastRender >= 250);
    const refit = !this.target || !this.lastCenter.equals(this.center) || directionChanged;
    const inventoryChanged = inventory !== this.lastInventory;
    if (inventory && !inventoryChanged && !refit && this.sceneKey === snapshot.key) {
      this.motionPending ||= animationChanged;
      if (!this.motionPending || (now >= this.lastRender && now - this.lastRender < 1000 / 30)) return true;
    }
    const allowed = casters == null || casters instanceof Set ? casters : new Set(casters);
    const selected = new Set();
    let structural = inventoryChanged || this.sceneKey !== snapshot.key, moved = animationChanged || this.motionPending;
    let keepFar = false;
    const inspect = object => {
      if (!object.isMesh || !object.castShadow) return;
      // Keep the native silhouette wherever the single depth override cannot
      // represent a caster (for example foliage cutouts or a custom depth pass).
      const materials = [].concat(object.material ?? []);
      if ((allowed && !allowed.has(object)) || object.customDepthMaterial || !materials.length
        || !materials.every(m => m?.visible && m.allowOverride && !m.transparent
          && !m.alphaTest && !m.alphaMap && !m.displacementMap && !m.clippingPlanes?.length)) {
        keepFar = true;
        return;
      }
      if (inventory) object.updateWorldMatrix(true, false);
      selected.add(object);
      const cached = this.transforms.get(object);
      structural ||= !cached || cached.geometry !== object.geometry || cached.count !== object.count;
      moved ||= !cached || !cached.matrix.equals(object.matrixWorld)
        || cached.instanceVersion !== object.instanceMatrix?.version
        || cached.positionVersion !== object.geometry.attributes.position?.version;
    };
    if (inventory) {
      for (const object of inventory) {
        let parent = object;
        while (parent && parent !== this.scene && parent.visible) parent = parent.parent;
        if (parent === this.scene) inspect(object);
      }
    } else {
      this.scene.updateMatrixWorld();
      this.scene.traverseVisible(inspect);
    }
    this.uniforms.fvttNearKeepFar.value = keepFar;
    if (!selected.size) { this.disable(); return false; }
    this.motionPending = moved;
    if (!structural && selected.size === this.transforms.size && !refit) {
      if (!moved || (now >= this.lastRender && now - this.lastRender < 1000 / 30)) return true;
    }
    const res = this.resolution;
    this.target ??= new WebGLRenderTarget(res, res, { format: RGBAFormat, type: UnsignedByteType,
      minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
    this.fit();
    try {
      this.renderDepth(selected);
    } catch {
      this.disable();
      return false;
    }
    for (const mesh of this.transforms.keys()) if (!selected.has(mesh)) this.transforms.delete(mesh);
    for (const mesh of selected) {
      const cached = this.transforms.get(mesh) ?? { matrix: new Matrix4() };
      cached.matrix.copy(mesh.matrixWorld);
      Object.assign(cached, { geometry: mesh.geometry, count: mesh.count,
        instanceVersion: mesh.instanceMatrix?.version, positionVersion: mesh.geometry.attributes.position?.version });
      this.transforms.set(mesh, cached);
    }
    this.sceneKey = snapshot.key;
    this.lastInventory = inventory;
    this.lastCenter.copy(this.center);
    this.lastDirection.copy(this.direction);
    this.lastRender = now;
    this.motionPending = false;
    // The renderer can switch its camera to reversed depth on its first draw.
    this.uniforms.fvttNearShadowMatrix.value.copy(this.camera.reversedDepth ? reversedBiasMatrix : biasMatrix)
      .multiply(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse);
    this.uniforms.fvttNearShadowMap.value = this.target.texture;
    params.x = 1;
    params.y = 1 / res;
    return true;
  }

  renderDepth(selected) {
    const { renderer, scene } = this;
    const previousTarget = renderer.getRenderTarget(), face = renderer.getActiveCubeFace?.(), mip = renderer.getActiveMipmapLevel?.();
    const background = scene.background, override = scene.overrideMaterial, autoClear = renderer.autoClear;
    const shadow = renderer.shadowMap, autoUpdate = shadow?.autoUpdate, needsUpdate = shadow?.needsUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    const excluded = [], hidden = [], lods = [], restores = [];
    try {
      // Prune whole colour-only branches for the depth draw. A non-casting
      // mesh on a caster path must still pass its children to the renderer.
      const paths = new Set();
      for (const mesh of selected) {
        for (let node = mesh; node && !paths.has(node); node = node.parent) paths.add(node);
      }
      function filter(object) {
        if (!object.visible) return;
        if (!paths.has(object)) {
          hidden.push(object);
          object.visible = false;
          return;
        }
        if (object.isLOD && object.autoUpdate) {
          lods.push(object);
          object.autoUpdate = false;
        }
        if (drawable(object) && !selected.has(object)) {
          excluded.push([object, object.layers.mask]);
          object.layers.mask = 0;
        }
        for (const child of object.children) filter(child);
      }
      filter(scene);
      for (const mesh of selected) if (mesh.prepareNearDepth) restores.push(mesh.prepareNearDepth(this.center, this.direction));
      if (shadow) { shadow.autoUpdate = false; shadow.needsUpdate = false; }
      renderer.autoClear = false;
      scene.background = null;
      scene.overrideMaterial = this.depthMaterial;
      renderer.setRenderTarget(this.target);
      const reversed = renderer.capabilities?.reversedDepthBuffer === true;
      renderer.setClearColor(reversed ? 0 : 0xffffff, reversed ? 0 : 1);
      renderer.clear(true, true, false);
      renderer.render(scene, this.camera);
    } finally {
      for (const object of hidden) object.visible = true;
      for (const [object, mask] of excluded) object.layers.mask = mask;
      for (const lod of lods) lod.autoUpdate = true;
      for (const restore of restores) restore();
      scene.overrideMaterial = override;
      scene.background = background;
      if (shadow) { shadow.autoUpdate = autoUpdate; shadow.needsUpdate = needsUpdate; }
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, alpha);
      renderer.setRenderTarget(previousTarget, face, mip);
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled === true;
    if (!this.enabled) this.disable();
  }

  setQuality(value) {
    const quality = this.initialQuality === "economy" ? "economy" : value;
    this.uniforms.fvttNearHighQuality.value = quality === "high";
    if (quality !== this.quality) { this.disable(); this.quality = quality; }
  }

  disable() {
    this.uniforms.fvttNearShadowMap.value = null;
    this.uniforms.fvttNearKeepFar.value = false;
    this.uniforms.fvttNearShadowParams.value.x = 0;
    this.uniforms.fvttNearShadowMatrix.value.identity();
    this.target?.dispose();
    this.target = null;
    this.transforms.clear();
    this.sceneKey = null;
    this.lastInventory = null;
    this.motionPending = false;
  }

  dispose() {
    if (this.disposed) return;
    this.disable();
    this.bindings.dispose();
    this.depthMaterial.dispose();
    this.renderer = this.scene = null;
    this.disposed = true;
  }
}
