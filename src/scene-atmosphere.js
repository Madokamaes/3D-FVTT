import { getGarrison } from "./garrison-assets.js";
import { AdditiveBlending, Color, DataTexture, Fog, LinearFilter, PointLight, SpotLight, Sprite, SpriteMaterial } from "three";

// Shared linear RGB horizon tint. The backdrop applies output conversion; Three
// converts fog uniforms to the output colour space in refreshFogUniforms.
export const SCENE_HAZE_COLOR = Object.freeze([.22, .265, .30]);
export const SCENE_ATMOSPHERE_LIMITS = Object.freeze({ lights: 8, projectedLights: 24, spotLights: 4, maxTorchSprites: 8,
  inspectedSources: 512, lightRadius: 16,
  lightIntensity: 6, horizontal: 500, elevation: 100 });
const finite = Number.isFinite;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const compareIds = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const publicAnimations = new Set(["torch", "flame", "pulse"]);
const isSpot = value => finite(value?.angle) && value.angle > 0 && value.angle < 360 && finite(value.rotation);
const colorNumber = value => value == null ? 0xffffff
  : Number.isInteger(value) && value >= 0 && value <= 0xffffff ? value
    : typeof value === "string" && /^#[a-f\d]{6}$/i.test(value) ? Number.parseInt(value.slice(1), 16) : null;

// Fog and unmasked local-light falloff are intentionally unavailable in native
// vision previews. A hidden source must never light an otherwise visible wall,
// nor may fog brighten black fog-of-war pixels or expose discarded geometry.
export function sceneAtmosphereAllowed(snapshot, { enabled = true, quality = "balanced" } = {}) {
  return enabled === true && ["balanced", "high"].includes(quality) && Boolean(snapshot?.key)
    && snapshot.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode)
    && snapshot.vision.preview !== true && snapshot.visionPreview !== true
    && snapshot.environment?.geometryAllowed === true && snapshot.environment.geometryMasked === false
    && ([snapshot.width, snapshot.depth].every(n => finite(n) && n > 0 && n <= SCENE_ATMOSPHERE_LIMITS.horizontal)
      || (snapshot.width === 400 && snapshot.depth === 672 && getGarrison(snapshot.environment.sceneAsset)?.peninsula === true));
}

/**
 * Read-only v13 native active-source projection. The caller places the result in
 * environment.localLights; no renderer receives Foundry objects or documents.
 * Unlike scene.lights, this collection has already undergone native source
 * activation/suppression. Visibility and current-document checks still precede
 * ALL reads of source.active/source.data, including their native getters.
 */
export function projectNativeSceneLights({ game, canvas, gmVisionPreview = false } = {}, environment, vision) {
  if (game?.socket?.connected === false || !game?.user || canvas?.ready !== true || !canvas.scene
    || (gmVisionPreview === true && canvas.scene.tokenVision === true) || vision?.preview === true || vision?.ready !== true
    || !["full", "off"].includes(vision.mode) || environment?.geometryAllowed !== true
    || environment.geometryMasked !== false) return [];
  // Do not trust a synthetic full/off descriptor to expand the native policy.
  if (vision.mode === "full" && game.user.isGM !== true) return [];
  if (vision.mode === "off" && canvas.scene.tokenVision !== false) return [];
  try {
    const scene = canvas.scene, dims = canvas.dimensions;
    const size = scene.grid?.size, distance = scene.grid?.distance, base = environment.baseElevation;
    if (!dims || ![size, distance].every(n => finite(n) && n > 0) || !finite(base)
      || ![dims.sceneX, dims.sceneY, dims.sceneWidth, dims.sceneHeight].every(finite)
      || dims.sceneWidth <= 0 || dims.sceneHeight <= 0) return [];
    const sources = canvas.effects?.lightSources;
    if (typeof sources?.values !== "function") return [];
    const result = [], ids = new Set();
    let inspected = 0;
    for (const source of sources.values()) {
      if (++inspected > SCENE_ATMOSPHERE_LIMITS.inspectedSources) break;
      const object = source?.object, doc = object?.document, type = doc?.documentName;
      // AmbientLight.visible is the object flag, not worldVisible or the
      // inactive lighting editor's parent container/controlIcon. In native v13
      // isVisible independently expresses source activation, not editor state.
      if (!doc || !["AmbientLight", "Token"].includes(type) || doc.parent !== scene
        || doc.hidden === true || doc.isSecret === true || object.destroyed === true || object.isPreview === true
        || object.visible !== true || object.isVisible !== true) continue;
      if ((type === "AmbientLight" ? object.lightSource : object.light) !== source) continue;
      if (source.constructor?.sourceType !== "light" || source.isPreview === true || source.active !== true) continue;
      const data = source.data;
      if (!data || data.disabled === true || data.preview === true || (data.angle !== 360 && !isSpot(data))
        || ![data.x, data.y, data.elevation, data.radius, data.luminosity].every(finite)
        || data.radius <= 0 || data.luminosity < 0 || data.luminosity > 1) continue;
      const color = colorNumber(data.color);
      if (color === null || typeof doc.id !== "string" || !doc.id || doc.id.length > 160) continue;
      const position = [(data.x - dims.sceneX) / size, (data.elevation - base) / distance, (data.y - dims.sceneY) / size];
      if (!position.every(finite) || Math.abs(position[1]) > SCENE_ATMOSPHERE_LIMITS.elevation
        || position[0] < 0 || position[2] < 0 || position[0] >= dims.sceneWidth / size || position[2] >= dims.sceneHeight / size) continue;
      const id = type + "/" + doc.id;
      if (ids.has(id)) continue;
      ids.add(id);
      // A bounded visual approximation, not native lighting rules. In v13
      // alpha controls colouration, not emission; do not extinguish alpha=0.
      const alpha = finite(data.alpha) ? clamp(data.alpha, 0, 1) : .5;
      const tint = new Color(color).lerp(new Color(0xffffff), 1 - alpha);
      const light = { id, position, color: tint.getHex(),
        intensity: clamp(.6 + data.luminosity * 4.4, 0, SCENE_ATMOSPHERE_LIMITS.lightIntensity),
        distance: Math.min(SCENE_ATMOSPHERE_LIMITS.lightRadius, data.radius / size) };
      if (data.angle < 360) light.spot = { angle: data.angle, rotation: data.rotation };
      const animation = data.animation?.type;
      if (publicAnimations.has(animation)) light.animation = animation;
      result.push(light);
    }
    // Keep projection independent of camera state and native collection order.
    return result.sort(compareIds).slice(0, SCENE_ATMOSPHERE_LIMITS.projectedLights);
  } catch { return []; }
}

function validLight(value, snapshot) {
  return value && typeof value.id === "string" && value.id.length > 0 && value.id.length <= 180
    && Array.isArray(value.position) && value.position.length === 3 && value.position.every(finite)
    && value.position[0] >= 0 && value.position[0] < snapshot.width
    && value.position[2] >= 0 && value.position[2] < snapshot.depth
    && Math.abs(value.position[1]) <= SCENE_ATMOSPHERE_LIMITS.elevation
    && Number.isInteger(value.color) && value.color >= 0 && value.color <= 0xffffff
    && finite(value.intensity) && value.intensity > 0 && value.intensity <= SCENE_ATMOSPHERE_LIMITS.lightIntensity
    && finite(value.distance) && value.distance > 0 && value.distance <= SCENE_ATMOSPHERE_LIMITS.lightRadius
    && (value.spot === undefined || isSpot(value.spot));
}

function cameraCoordinates(camera) {
  const position = camera?.isVector3 ? [camera.x, camera.y, camera.z] : camera;
  return Array.isArray(position) && position.length === 3 && position.every(finite) ? position : null;
}

function distanceSquared([x, y, z], [cx, cy, cz]) {
  return (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
}

function flicker(light, seconds) {
  if (!publicAnimations.has(light.animation)) return 0;
  let hash = 2166136261;
  for (let i = 0; i < light.id.length; i++) hash = Math.imul(hash ^ light.id.charCodeAt(i), 16777619);
  const phase = (hash >>> 0) / 4294967296 * Math.PI * 2;
  const t = seconds * (Math.PI / 30) * (light.animation === "pulse" ? 19 : 89);
  return .64 * Math.sin(t + phase) + .25 * Math.sin(t * 2 + phase * 3) + .11 * Math.sin(t * 5 - phase);
}

function torchTexture() {
  const size = 32, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot((x + .5) * 2 / size - 1, (y + .5) * 2 / size - 1);
    const offset = (y * size + x) * 4;
    data.fill(255, offset, offset + 3);
    data[offset + 3] = Math.round(255 * Math.max(0, 1 - r * r) ** 3);
  }
  const texture = new DataTexture(data, size, size);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class SceneAtmosphere {
  constructor({ scene, backdrop = null, quality = "balanced", enabled = true }) {
    this.scene = scene;
    this.backdrop = backdrop;
    this.quality = this.initialQuality = quality;
    this.enabled = enabled === true;
    this.fog = new Fog(new Color().setRGB(...SCENE_HAZE_COLOR), 10, 100);
    this.previousFog = null;
    this.fogOwned = false;
    this.lights = [];
    this.spotLights = [];
    this.torchSprites = [];
    this.key = null;
    this.active = false;
  }

  setHorizonColor(value) {
    if (Array.isArray(value) && value.length === 3 && value.every(n => finite(n) && n >= 0 && n <= 1)) this.fog.color.setRGB(...value);
  }

  setEnabled(enabled) { this.enabled = enabled === true; if (!this.enabled) this.clear(); }

  setQuality(quality) {
    this.quality = this.initialQuality !== "economy" && ["balanced", "high"].includes(quality) ? quality : "economy";
    if (this.quality === "economy") this.clear();
  }

  update(snapshot, { hazeEnabled = true, cameraPosition = null, elapsedSeconds = 0 } = {}) {
    if (this.disposed || !sceneAtmosphereAllowed(snapshot, this)) { this.clear(); return false; }
    if (this.key !== snapshot.key) { this.clear(); this.key = snapshot.key; }
    this.active = true;
    if (hazeEnabled === true) {
      const diagonal = Math.hypot(snapshot.width, snapshot.depth);
      this.fog.near = Math.max(8, diagonal * .8);
      this.fog.far = Math.max(this.fog.near + 24, diagonal * 4.5);
      if (!this.fogOwned) { this.previousFog = this.scene.fog; this.fogOwned = true; }
      this.scene.fog = this.fog;
      this.backdrop?.setAtmosphere?.(true);
    } else this.clearFog();

    const descriptors = Array.isArray(snapshot.environment.localLights) ? snapshot.environment.localLights : [];
    const selected = [], ids = new Set();
    // Treat projected descriptors defensively too. This loop cannot grow with
    // an arbitrary external snapshot, even if its array has many invalid rows.
    for (const value of descriptors.slice(0, SCENE_ATMOSPHERE_LIMITS.projectedLights)) {
      if (!validLight(value, snapshot) || ids.has(value.id)) continue;
      ids.add(value.id); selected.push(value);
    }
    const camera = cameraCoordinates(cameraPosition);
    const byCamera = (a, b) => (camera ? distanceSquared(a.position, camera)
      - distanceSquared(b.position, camera) : 0) || compareIds(a, b);
    selected.sort(byCamera);
    if (selected.length && !this.lights.length) this.createLightPools();
    const activeTorches = [];
    const seconds = finite(elapsedSeconds) && elapsedSeconds >= 0 ? elapsedSeconds % 60 : 0;
    this.updateLights(this.lights, selected.filter(light => !light.spot), seconds, activeTorches);
    this.updateLights(this.spotLights, selected.filter(light => light.spot), seconds, activeTorches);
    activeTorches.sort((a, b) => byCamera(a.value, b.value));
    this.updateTorches(activeTorches);
    return true;
  }

  createLightPools() {
    // Maintain shader light counts even as visible lights switch slots or turn off.
    for (let i = 0; i < SCENE_ATMOSPHERE_LIMITS.lights; i++) {
      const light = new PointLight(0xffffff, 0, 1, 2);
      this.scene.add(light);
      this.lights.push(light);
    }
    for (let i = 0; i < SCENE_ATMOSPHERE_LIMITS.spotLights; i++) {
      const light = new SpotLight(0xffffff, 0, 1, Math.PI / 4, .16, 2);
      this.scene.add(light, light.target);
      this.spotLights.push(light);
    }
  }

  updateLights(pool, selected, seconds, activeTorches) {
    for (let i = 0; i < pool.length; i++) {
      const light = pool[i], value = selected[i];
      light.castShadow = false;
      if (!value) {
        light.intensity = 0; light.distance = 1; light.position.set(0, 0, 0); light.color.set(0xffffff);
        light.target?.position.set(0, 0, 1);
        continue;
      }
      const shimmer = flicker(value, seconds);
      light.position.fromArray(value.position);
      light.position.y += .025 * shimmer;
      light.color.set(value.color);
      light.intensity = Math.min(SCENE_ATMOSPHERE_LIMITS.lightIntensity, value.intensity * (1 + .14 * shimmer));
      light.distance = value.distance;
      if (light.isSpotLight) {
        // FVTT's clockwise canvas rotation has its zero on the positive Y
        // axis, which maps to positive Z on the board.
        const direction = (value.spot.rotation % 360 + 90) * Math.PI / 180;
        light.angle = value.spot.angle * Math.PI / 360;
        light.target.position.copy(light.position);
        light.target.position.x += Math.cos(direction);
        light.target.position.z += Math.sin(direction);
      }
      if (value.animation === "torch" || value.animation === "flame") {
        activeTorches.push({ value, light, shimmer });
      }
    }
  }

  updateTorches(active) {
    const count = Math.min(active.length, SCENE_ATMOSPHERE_LIMITS.maxTorchSprites);
    while (this.torchSprites.length < count) {
      this.torchTexture ??= torchTexture();
      const material = new SpriteMaterial({ map: this.torchTexture, blending: AdditiveBlending, depthWrite: false,
        toneMapped: false, fog: false });
      const sprite = new Sprite(material);
      sprite.raycast = () => {};
      this.scene.add(sprite);
      this.torchSprites.push(sprite);
    }
    for (const [index, sprite] of this.torchSprites.entries()) {
      const torch = active[index];
      sprite.visible = index < count;
      if (!sprite.visible) { sprite.position.set(0, 0, 0); continue; }
      sprite.position.copy(torch.light.position);
      sprite.position.y += .21;
      sprite.scale.set(.32 + .035 * torch.shimmer, .48 + .055 * torch.shimmer, 1);
      sprite.material.color.setRGB(2.1, 1.06 + .10 * torch.shimmer, .36);
    }
  }

  clearFog() {
    // Do not undo a later owner's fog replacement during shutdown.
    if (this.fogOwned && this.scene.fog === this.fog) this.scene.fog = this.previousFog;
    this.previousFog = null; this.fogOwned = false;
    this.backdrop?.setAtmosphere?.(false);
  }

  clear() {
    if (this.disposed) return;
    this.clearFog();
    for (const light of [...this.lights, ...this.spotLights]) {
      light.intensity = 0; light.position.set(0, 0, 0); light.removeFromParent();
      light.target?.position.set(0, 0, 1);
      light.target?.removeFromParent();
      light.dispose();
    }
    for (const sprite of this.torchSprites) {
      sprite.visible = false; sprite.position.set(0, 0, 0); sprite.removeFromParent(); sprite.material.dispose();
    }
    this.torchTexture?.dispose();
    this.torchTexture = null;
    this.torchSprites.length = this.spotLights.length = this.lights.length = 0;
    this.active = false; this.key = null;
  }

  dispose() { if (this.disposed) return; this.clear(); this.disposed = true; }
}
