import { Box3, Material, Vector3, Vector4 } from "three";

// Both effects need the same deformed world position, including GLB instances.
// Keep project_vertex intact for vision and the other per-material decorators.
export function ensureSharedWorldPos(shader) {
  if (shader.vertexShader.includes("varying vec3 fvttSharedWorldPos;")) return;
  const declaration = "varying vec3 fvttSharedWorldPos;\n";
  shader.vertexShader = declaration + shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
    vec4 fvttSharedLocal = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      fvttSharedLocal = batchingMatrix * fvttSharedLocal;
    #endif
    #ifdef USE_INSTANCING
      fvttSharedLocal = instanceMatrix * fvttSharedLocal;
    #endif
    fvttSharedWorldPos = (modelMatrix * fvttSharedLocal).xyz;`);
  shader.fragmentShader = declaration + shader.fragmentShader;
}

export function worldPositionVarying(shader, name) {
  ensureSharedWorldPos(shader);
  if (name === "fvttSharedWorldPos") return;
  const alias = `#define ${name} fvttSharedWorldPos\n`;
  shader.vertexShader = alias + shader.vertexShader;
  shader.fragmentShader = alias + shader.fragmentShader;
}

// A later controller can outlive an inner one. When the outer hook eventually
// detaches, skip retired hooks instead of reinstalling them on the material.
const hookRecords = new WeakMap();

export class MaterialBindings {
  constructor() {
    this.materials = new Set();
    this.restores = new Set();
  }

  add(material, suffix, decorate) {
    if (this.materials.has(material)) return;
    const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
    const baseKey = () => previousKey === Material.prototype.customProgramCacheKey ? previous.toString() : previousKey.call(material);
    const compile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      if (!record.retired) decorate(shader);
    };
    const cacheKey = () => `${baseKey()}/${typeof suffix === "function" ? suffix() : suffix}`;
    const record = { previous, previousKey, retired: false };
    hookRecords.set(compile, record);
    const restore = () => {
      record.retired = true;
      let current = record;
      while (hookRecords.get(current.previous)?.retired) current = hookRecords.get(current.previous);
      if (material.onBeforeCompile === compile) material.onBeforeCompile = current.previous;
      if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = current.previousKey;
      material.removeEventListener("dispose", restore);
      material.needsUpdate = true;
      this.materials.delete(material);
      this.restores.delete(restore);
    };
    this.materials.add(material);
    this.restores.add(restore);
    material.addEventListener("dispose", restore);
    material.onBeforeCompile = compile;
    material.customProgramCacheKey = cacheKey;
    material.needsUpdate = true;
  }

  dispose() {
    for (const restore of this.restores) restore();
  }
}

function decorateFade(shader, uniforms) {
  if (!shader.vertexShader.includes("#include <project_vertex>") ||
      !shader.fragmentShader.includes("#include <dithering_fragment>")) return;
  Object.assign(shader.uniforms, uniforms);
  ensureSharedWorldPos(shader);
  shader.fragmentShader = `
    uniform vec3 fvttOccludeCam, fvttOccludeFocus;
    uniform vec4 fvttOccludeParams;
    float fvttBayer2(vec2 p) {
      vec2 b = mod(p, 2.0);
      return 2.0 * b.x + 3.0 * b.y - 4.0 * b.x * b.y;
    }
    ${shader.fragmentShader}`.replace("#include <dithering_fragment>", `
    if (fvttOccludeParams.x > 0.005 && fvttSharedWorldPos.y > fvttOccludeFocus.y - 0.15) {
      vec3 ab = fvttOccludeFocus - fvttOccludeCam;
      vec3 ap = fvttSharedWorldPos - fvttOccludeCam;
      float L = length(ab);
      float t = dot(ap, ab) / max(L * L, 1e-4);
      bool clearLens = fvttOccludeParams.z > 0.99;
      if (t > (clearLens ? 0.0 : 0.05) && (1.0 - t) * L > fvttOccludeParams.w) {
        float d = length(ap - t * ab);
        float radius = fvttOccludeParams.y;
        if (clearLens) radius *= mix(.36, 1., smoothstep(.08, .61, t));
        float w = 1.0 - smoothstep(radius * (clearLens ? .67 : .45), radius, d);
        if (clearLens) w = max(w, 1.0 - smoothstep(.40, .73, length(ap) / fvttOccludeParams.y));
        vec2 p = floor(gl_FragCoord.xy);
        float bayer = (4.0 * fvttBayer2(p) + fvttBayer2(floor(p * 0.5)) + 0.5) / 16.0;
        if (bayer < w * fvttOccludeParams.x * fvttOccludeParams.z) discard;
      }
    }
    #include <dithering_fragment>`);
}

export class CameraOcclusionFade {
  constructor({ enabled = true, radius = 1.45, maxFade = 0.86, smoothTime = 0.16 } = {}) {
    this.enabled = enabled === true;
    this.smoothTime = Number.isFinite(smoothTime) ? Math.max(.001, smoothTime) : .16;
    this.uniforms = {
      fvttOccludeCam: { value: new Vector3() },
      fvttOccludeFocus: { value: new Vector3() },
      fvttOccludeParams: { value: new Vector4(0, Number.isFinite(radius) ? Math.max(.01, radius) : 1.45,
        Number.isFinite(maxFade) ? Math.min(1, Math.max(0, maxFade)) : .86, .35) }
    };
    this.maxFade = this.uniforms.fvttOccludeParams.value.z;
    this.bindings = new MaterialBindings();
    this.eye = new Vector3();
    this.direction = new Vector3();
    this.look = new Vector3();
    this.bounds = new Box3();
  }

  bind(root) {
    if (this.disposed) return;
    const uniforms = this.uniforms;
    root?.traverse(mesh => {
      if (!mesh.isMesh || mesh.userData.fieldGrass) return;
      const geometry = mesh.geometry;
      if (geometry && !mesh.isInstancedMesh && !mesh.isSkinnedMesh && !mesh.isBatchedMesh) {
        // Imported GLBs normally have bounds. Only scan small procedural meshes here.
        if (!geometry.boundingBox && geometry.attributes.position?.count <= 64) geometry.computeBoundingBox();
        if (geometry.boundingBox) {
          mesh.updateWorldMatrix(true, false);
          if (this.bounds.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld).max.y <= .35) return;
        }
      }
      for (const material of [].concat(mesh.material ?? [])) {
        if (!material || material.transparent) continue;
        if (/^(ground_|cobble|road|dirt)/i.test(material.name) && !/wall/i.test(mesh.name + " " + material.name)) continue;
        this.bindings.add(material, () => this.enabled ? "fvtt-occlude/fade-on" : "fvtt-occlude/fade-off", shader => {
          if (this.enabled) decorateFade(shader, uniforms);
        });
      }
    });
  }

  update({ camera, focusPosition, enabled = true, dt = 1 / 60, levelClipHeight = null, clearCenter = false } = {}) {
    if (this.disposed) return;
    if (levelClipHeight !== null) { this.clear(); return; }
    let target = 0;
    const { fvttOccludeCam, fvttOccludeFocus, fvttOccludeParams } = this.uniforms;
    if (this.enabled && enabled && camera && focusPosition) {
      const focus = this.direction;
      if (Array.isArray(focusPosition)) focus.fromArray(focusPosition);
      else focus.copy(focusPosition);
      camera.getWorldPosition(this.eye);
      if ([focus.x, focus.y, focus.z, this.eye.x, this.eye.y, this.eye.z].every(Number.isFinite)) {
        focus.y += .85;
        const horizontal = Math.hypot(this.eye.x - focus.x, this.eye.z - focus.z);
        if (horizontal > .2 * this.eye.distanceTo(focus) && Math.abs(camera.getWorldDirection(this.look).y) < .98) {
          fvttOccludeCam.value.copy(this.eye);
          fvttOccludeFocus.value.copy(focus);
          target = 1;
        }
      }
    }
    const params = fvttOccludeParams.value;
    params.z = clearCenter ? 1 : this.maxFade;
    params.x += (target - params.x) * -Math.expm1(-Math.max(0, Number.isFinite(dt) ? dt : 0) / this.smoothTime);
    if (!target && params.x <= .005) this.clear();
  }

  setEnabled(enabled) {
    if (this.enabled === (enabled === true)) return;
    this.enabled = enabled === true;
    if (!this.enabled) this.clear();
    for (const material of this.bindings.materials) material.needsUpdate = true;
  }

  clear() {
    this.uniforms.fvttOccludeParams.value.x = 0;
    this.uniforms.fvttOccludeCam.value.set(0, 0, 0);
    this.uniforms.fvttOccludeFocus.value.set(0, 0, 0);
    this.direction.set(0, 0, 0);
    this.eye.set(0, 0, 0);
    this.look.set(0, 0, 0);
  }

  dispose() {
    if (this.disposed) return;
    this.clear();
    this.bindings.dispose();
    this.disposed = true;
  }
}
