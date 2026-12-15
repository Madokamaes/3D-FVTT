import * as THREE from "three";

import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";

function maskTexture(image) {
  const texture = new THREE.DataTexture(image.data, image.width, image.height);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

// World XZ projection clips every fragment, including the sides of tall walls.
// A plane laid above the map would leak geometry when the camera tilts.
export class VisionMaterials {
  constructor() {
    this.texture = maskTexture({ data: new Uint8Array([0, 0, 0, 255]), width: 1, height: 1 });
    this.uniforms = { fvttVision: { value: this.texture }, fvttVisionBounds: { value: new THREE.Vector2(1, 1) },
      fvttVisionMode: { value: 1 } };
    this.maskingActive = true;
    this.bindings = new MaterialBindings();
    this.materials = this.bindings.materials;
  }
  update(vision, width, depth) {
    const masking = !["full", "off"].includes(vision?.mode) || vision.ready !== true || vision.preview === true;
    if (masking !== this.maskingActive) {
      this.maskingActive = masking;
      for (const material of this.materials) material.needsUpdate = true;
    }
    this.uniforms.fvttVisionMode.value = Number(masking);
    this.uniforms.fvttVisionBounds.value.set(width, depth);
    const valid = vision?.mode === "masked" && vision.ready === true
      && vision.pixels?.length > 0 && vision.pixels.length === vision.width * vision.height * 4;
    const pixels = valid ? vision.pixels : null;
    if (pixels === this.lastPixels && (!pixels || (vision.width === this.texture.image.width && vision.height === this.texture.image.height))) return;
    this.lastPixels = pixels;
    const image = valid ? { data: vision.pixels, width: vision.width, height: vision.height } :
      { data: new Uint8Array([0, 0, 0, 255]), width: 1, height: 1 };
    if (image.width !== this.texture.image.width || image.height !== this.texture.image.height) {
      // Three allocates immutable texStorage2D on first use. Resizing .image
      // alone leaves 1x1 black storage (or stale pixels from the previous map).
      // Keep the shared uniform object so compiled materials see the new map.
      const previous = this.texture;
      this.texture = maskTexture(image);
      this.uniforms.fvttVision.value = this.texture;
      previous.dispose();
    } else {
      this.texture.image = image;
      this.texture.needsUpdate = true;
    }
  }
  bind(object, { floor = false, currentOnly = false } = {}) {
    object?.traverse(child => {
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!material) continue;
        this.bindings.add(material, () => `fvtt-vision/${floor}/${currentOnly}/${this.maskingActive ? "mask" : "open"}`, shader => {
          if (!this.maskingActive) return;
          Object.assign(shader.uniforms, this.uniforms);
          ensureSharedWorldPos(shader);
          shader.fragmentShader = `#define FVTT_BOARD_VISION
uniform sampler2D fvttVision;
uniform vec2 fvttVisionBounds;
uniform float fvttVisionMode;
vec2 fvttSeenAt(vec2 point) {
  vec2 uv = point / fvttVisionBounds;
  vec2 seen = texture2D(fvttVision, clamp(uv, vec2(0.0), vec2(1.0))).rg;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0) seen = vec2(0.0);
  return seen;
}
${shader.fragmentShader}`
            .replace("#include <dithering_fragment>", `#include <dithering_fragment>
if (fvttVisionMode > 0.5) {
  vec2 seen = fvttSeenAt(fvttSharedWorldPos.xz);
  if (seen.${currentOnly ? "r" : "g"} < 0.5) {
    ${floor ? "gl_FragColor = vec4(0.0196, 0.0275, 0.0392, 1.0);" : "discard;"}
  } else if (seen.r < 0.5) {
    float grey = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(grey), 0.7) * 0.23;
  }
}`);
        });
      }
    });
  }
  dispose() { this.bindings.dispose(); this.texture.dispose(); this.lastPixels = null; }
}
