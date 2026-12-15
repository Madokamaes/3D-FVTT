import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { resolveSkyWeather } from "./sky-weather.js";
import { acquireSharedPmremGenerator } from "./render-quality.js";

const limit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

function createSky() {
  const uniforms = {
    uZenith: { value: new Color() }, uHorizon: { value: new Color() }, uGround: { value: new Color() },
    uSunColor: { value: new Color() }, uCloudLight: { value: new Color() }, uCloudShade: { value: new Color() },
    uSun: { value: new Vector3() }, uMoon: { value: new Vector3() },
    uNight: { value: 0 }, uCloud: { value: 0 }, uSunIntensity: { value: 1 }
  };
  return new Mesh(new SphereGeometry(24, 24, 12), new ShaderMaterial({
    uniforms, side: BackSide, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec3 vSkyRay;
      void main() {
        vSkyRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uGround, uSunColor, uCloudLight, uCloudShade, uSun, uMoon;
      uniform float uNight, uCloud, uSunIntensity;
      varying vec3 vSkyRay;
      void main() {
        vec3 ray = normalize(vSkyRay);
        vec3 sky = mix(uHorizon, uZenith, pow(max(ray.y, 0.0), .55));
        sky = mix(sky, uGround, smoothstep(-.027, .48, -ray.y));
        vec2 cloudUV = ray.xz / (.39 + max(ray.y, 0.0));
        float cloud = sin(dot(cloudUV, vec2(2.6, 5.6)) + .67 * sin(cloudUV.x * 5.1));
        cloud += .26 * sin(dot(cloudUV, vec2(10.7, -4.4)));
        float bands = smoothstep(.18 - .75 * uCloud, .85, cloud) * smoothstep(.025, .24, ray.y);
        sky = mix(sky, mix(uCloudShade, uCloudLight, .35 + .4 * bands), bands * mix(.38, .84, uCloud));
        float sunAngle = max(0.0, dot(ray, uSun));
        float moonAngle = max(0.0, dot(ray, uMoon));
        float sun = (pow(sunAngle, 580.0) * 3.8 + pow(sunAngle, 22.0) * .49) * (1.0 - uNight);
        float moon = (pow(moonAngle, 1100.0) * .92 + pow(moonAngle, 49.0) * .095) * uNight;
        float transmission = mix(1.0, .26, uCloud) * (1.0 - bands * .61);
        sky += (uSunColor * sun * uSunIntensity + vec3(.42, .56, .79) * moon) * transmission;
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }`
  }));
}

function copyColor(target, source, fallback) {
  if (source?.isColor) target.copy(source);
  else target.fromArray(source ?? fallback);
}

function copyDirection(target, source, fallback) {
  if (source?.isVector3) target.copy(source);
  else target.fromArray(source ?? fallback);
  if (!target.lengthSq()) target.fromArray(fallback);
  target.normalize();
}

function climateBucket(climate, quality) {
  const night = limit(climate.night ?? Number(climate.timeOfDay === "night"));
  const dusk = limit(climate.dusk);
  const weather = climate.weather ?? "sunny";
  const overcast = limit(climate.overcast ?? Number(weather === "overcast" || weather === "rain"));
  const time = climate.timeBucket ?? (night >= .85 ? "night" : night > 0 ? "late-dusk" : dusk > 0 ? "dusk" : "day");
  const duskStep = Math.min(3, Math.floor(dusk * 4));
  const key = `${time}|${duskStep}|${Math.round(night * 4)}|${weather}|${Math.round(overcast * 4)}|${quality}|${climate.harbourLight === true}`;
  return { key, night, weather, overcast };
}

export function dynamicIblKey(climate = {}, quality = "balanced") {
  return climateBucket(climate, quality).key;
}

export class DynamicSkyIbl {
  constructor(scene, renderer, { Generator = PMREMGenerator, generator = null, sharedGenerator = false } = {}) {
    if (scene?.scene) ({ scene, renderer, Generator = PMREMGenerator, generator = null, sharedGenerator = false } = scene);
    this.scene = scene;
    this.renderer = renderer;
    this.Generator = Generator;
    this.generator = generator;
    this.sharedGenerator = generator === null && sharedGenerator === true && Generator === PMREMGenerator;
    this.ownsGenerator = generator === null && !this.sharedGenerator;
    this.needsWebGL = generator === null ? Generator === PMREMGenerator : generator instanceof PMREMGenerator;
    this.targets = new Map();
  }

  update(climate = {}, { quality = climate.quality ?? "balanced", restricted = climate.restricted ?? true, prewarm = false } = {}) {
    if (this.disposed || !this.scene) return null;
    if (restricted !== false || quality === "economy") {
      this.releaseTarget();
      this.key = null;
      return null;
    }
    const renderer = this.renderer;
    if (this.needsWebGL) {
      const gl = renderer?.isWebGLRenderer && renderer.getContext?.();
      if (!gl || gl.isContextLost?.() || !renderer.extensions?.has("EXT_color_buffer_float")) {
        this.releaseTarget();
        this.key = null;
        return null;
      }
    }
    const { key, night, weather, overcast } = climateBucket(climate, quality);
    if (this.quality !== quality) { this.releaseTarget(); this.quality = quality; }
    if (this.key === key) return this.target ?? null;
    if (!prewarm) this.deactivate();
    let target = this.targets.get(key);
    if (!target) {
      // Sunny and overcast, each by day and night (maps without an HDR also
      // need a procedural overcast day). Evict older weather combinations.
      if (this.targets.size >= 4) {
        const oldest = [...this.targets.keys()].find(k => k !== this.key);
        this.targets.get(oldest).dispose();
        this.targets.delete(oldest);
      }
      target = this.bake(climate, quality, night, weather, overcast);
    }
    if (!prewarm) this.key = key;
    if (!target) return null;
    this.targets.delete(key);
    this.targets.set(key, target);
    if (!prewarm) {
      this.previousEnvironment = this.scene.environment;
      this.target = target;
      this.scene.environment = target.texture;
    }
    return target;
  }

  bake(climate, quality, night, weather, overcast) {
    const renderer = this.renderer;
    if (!this.capture) {
      this.capture = new Scene();
      this.sky = createSky();
      this.capture.add(this.sky);
    }
    const defaults = resolveSkyWeather({ timeOfDay: night > .5 ? "night" : "day", weather }, climate.harbourLight === true);
    const u = this.sky.material.uniforms;
    copyColor(u.uZenith.value, climate.zenithColor, defaults.zenithColor);
    copyColor(u.uHorizon.value, climate.horizonColor, defaults.horizonColor);
    copyColor(u.uGround.value, climate.groundColor, defaults.groundColor);
    copyColor(u.uCloudLight.value, climate.cloudLight, defaults.cloudLight);
    copyColor(u.uCloudShade.value, climate.cloudShade, defaults.cloudShade);
    copyColor(u.uSunColor.value, climate.sunColor, defaults.sunColor);
    copyDirection(u.uSun.value, climate.sunDirection, defaults.sunDirection);
    const moon = resolveSkyWeather({ timeOfDay: "night" }, climate.harbourLight === true).sunDirection;
    copyDirection(u.uMoon.value, climate.moonDirection ?? (night >= .85 ? climate.sunDirection : null), moon);
    u.uNight.value = night;
    u.uCloud.value = overcast;
    u.uSunIntensity.value = climate.sunIntensityScale ?? defaults.sunIntensityScale;

    const previousTarget = renderer?.getRenderTarget?.();
    const previousFace = renderer?.getActiveCubeFace?.();
    const previousLevel = renderer?.getActiveMipmapLevel?.();
    const previousXR = renderer?.xr?.enabled;
    const previousToneMapping = renderer?.toneMapping;
    try {
      const generator = this.sharedGenerator ? acquireSharedPmremGenerator(renderer) : (this.generator ??= new this.Generator(renderer));
      const target = generator.fromScene(this.capture, .04, .1, 40, { size: quality === "high" ? 128 : 64 });
      if (!target?.texture) { target?.dispose(); return null; }
      return target;
    } catch {
      if (this.ownsGenerator) {
        this.generator?.dispose();
        this.generator = null;
      }
      return null;
    } finally {
      if (previousTarget !== undefined) renderer.setRenderTarget(previousTarget, previousFace, previousLevel);
      if (previousXR !== undefined) renderer.xr.enabled = previousXR;
      if (previousToneMapping !== undefined) renderer.toneMapping = previousToneMapping;
    }
  }

  deactivate() {
    if (this.target && this.scene.environment === this.target.texture) this.scene.environment = this.previousEnvironment;
    this.key = null;
    this.target = this.previousEnvironment = null;
  }

  releaseTarget() {
    this.deactivate();
    for (const target of this.targets.values()) target.dispose();
    this.targets.clear();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseTarget();
    if (this.ownsGenerator) this.generator?.dispose();
    if (this.sky) {
      this.sky.removeFromParent();
      this.sky.geometry.dispose();
      this.sky.material.dispose();
    }
    this.generator = this.sky = this.capture = this.scene = this.renderer = null;
  }
}
