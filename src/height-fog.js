import { Color, Material, Vector3, Vector4 } from "three";

import { getGarrison } from "./garrison-assets.js";
import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";

const finiteTriplet = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const unit = value => Number.isFinite(value) ? clamp(value, 0, 1) : 0;
const mix = (a, b, t) => a + (b - a) * t;
const WATER_FRAGMENT = "// fvtt_height_fog_fragment";
const FOG_FRAGMENT = "#include <fog_fragment>";

// Relative Rayleigh and Henyey-Greenstein phase terms, in linear radiance.
// Used by both the fogged receivers and their distant horizon.
export const aerialScattering = `
#ifndef FVTT_AERIAL_SCATTER
#define FVTT_AERIAL_SCATTER
vec3 fvttAerialScatter(vec3 horizon,vec3 solar,float mu,float dusk,float night,float rain){
  mu=clamp(mu,-1.0,1.0);
  float rayleigh=.75*(1.0+mu*mu);
  vec3 air=mix(horizon,horizon*vec3(.74,.90,1.15),.48*rayleigh);
  float g=.68, denom=1.0+g*g-2.0*g*mu;
  float mie=(1.0-g*g)/(denom*sqrt(denom));
  vec3 warm=mix(vec3(1.0,.87,.64),vec3(1.0,.51,.25),dusk);
  air+=solar*mix(warm,vec3(.60,.74,1.0),night)*mie*.055*(1.0-.92*rain);
  return mix(air,horizon*vec3(.89,.99,1.07),rain*.55);
}
#endif
`;

export function heightFogAllowed(snapshot, { enabled = true, quality = "balanced", hazeEnabled = true } = {}) {
  return enabled === true && hazeEnabled === true && ["balanced", "high"].includes(quality)
    && snapshot?.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode)
    && snapshot.vision.preview !== true && snapshot.visionPreview !== true && snapshot.gmVisionPreview !== true
    && snapshot.environment?.geometryAllowed === true && snapshot.environment.geometryMasked === false;
}

const fogFunctions = `
uniform vec3 fvttHFogColor, fvttHFogSunColor, fvttHFogSunDir;
uniform vec4 fvttHFogParams;
uniform float fvttHFogNearStart, fvttHAerial;
uniform vec4 fvttHFogWeather; // dusk, night, rain intensity, coastal mist phase
${aerialScattering}

float fvttHFogAmount(float distanceToCamera, float receiverHeight){
  // Integrate exponential density along the path through heights above the
  // base. Below it, cap the density at the sea-level value.
  float a = cameraPosition.y - fvttHFogParams.w;
  float b = receiverHeight - fvttHFogParams.w;
  float low = min(a, b), high = max(a, b);
  float above = high > 0.0 ? high / max(high - min(0.0, low), .000001) : 0.0;
  float start = max(0.0, low) * fvttHFogParams.z;
  float end = max(0.0, high) * fvttHFogParams.z;
  float span = end - start;
  float mean = span < .001 ? exp(-.5 * (start + end)) : (exp(-start) - exp(-end)) / span;
  float effectiveDist = max(0.0, distanceToCamera - fvttHFogNearStart);
  float opticalDepth = effectiveDist * fvttHFogParams.y * mix(1.0, mean, above);
  // Clear mountain air still has an optical path above the coastal mist.
  // In a steep tactical view most of the path lies above the haze layer.
  // Preserve contrast on the board below without clearing distant hills.
  float climb=abs(cameraPosition.y-receiverHeight)/max(.001,distanceToCamera);
  float thickness=1.-.933*smoothstep(.155,.737,climb);
  float column = max(0.,distanceToCamera-49.)*fvttHAerial*thickness;
  return (1.-exp(-column)*( .14+.86*exp(-opticalDepth))) * smoothstep(0.0,20.0,effectiveDist);
}
`;

function fogBlend(world, linearOutput) {
  return `if (fvttHFogParams.x > 0.5) {
  vec3 fogRay = ${world} - cameraPosition;
  float fogDistance = length(fogRay);
  if (fogDistance > fvttHFogNearStart) {
    float mu = dot(fogRay / max(fogDistance, .0001), fvttHFogSunDir);
    vec3 inscatter = fvttAerialScatter(fvttHFogColor,fvttHFogSunColor,mu,
      fvttHFogWeather.x,fvttHFogWeather.y,fvttHFogWeather.z);
    float farAir = min(1.,fvttHAerial * fogDistance);
    inscatter *= mix(vec3(1.),vec3(.66,.82,1.08),farAir*(1.-.64*fvttHFogWeather.z));
    vec2 midpoint = .5*(${world}.xz+cameraPosition.xz);
    float seaBand = exp(-.32*abs(${world}.y-fvttHFogParams.w));
    float drift = sin(dot(midpoint,vec2(.035,.019))+fvttHFogWeather.w);
    float mist = 1.0+.055*drift*seaBand;
    ${linearOutput ? "" : `
    #ifdef TONE_MAPPING
      inscatter = toneMapping(inscatter);
    #endif
    inscatter = linearToOutputTexel(vec4(inscatter, 1.0)).rgb;`}
    gl_FragColor.rgb = mix(gl_FragColor.rgb, inscatter, fvttHFogAmount(fogDistance, ${world}.y) * mist);
  }
}`;
}

export class HeightFogController {
  constructor({ enabled = true, quality = "balanced", nearStart = 24 } = {}) {
    this.enabled = enabled;
    this.quality = quality;
    this.uniforms = {
      fvttHAerial: {value:0},
      fvttHFogNearStart: { value: Number.isFinite(nearStart) ? Math.max(0, nearStart) : 24 },
      fvttHFogColor: { value: new Color() },
      fvttHFogSunColor: { value: new Color() },
      fvttHFogSunDir: { value: new Vector3(0, 1, 0) },
      fvttHFogWeather: { value: new Vector4() },
      fvttHFogParams: { value: new Vector4(0, 0, .22, 0) }
    };
    this.bindings = new Map();
  }

  // The returned release function owns this root's bindings. Release before
  // disposing scene materials or replacing a root, in reverse shader-hook order.
  bind(root) {
    if (this.disposed) return () => {};
    const materials = new Set();
    const collect = material => {
      if (material?.fog === true && (!material.isShaderMaterial || material.fragmentShader.includes(WATER_FRAGMENT))) {
        materials.add(material);
      }
    };
    if (root?.isMaterial) collect(root);
    else root?.traverse(object => {
      for (const material of [].concat(object.material ?? [])) collect(material);
    });
    const bindings = [...materials].map(material => {
      const binding = this.bindings.get(material) ?? this.install(material);
      binding.users++;
      return binding;
    });
    return () => {
      for (const binding of bindings.splice(0)) {
        if (--binding.users === 0) this.restore(binding);
      }
    };
  }

  install(material) {
    const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
    const baseKey = () => previousKey === Material.prototype.customProgramCacheKey ? previous.toString() : previousKey.call(material);
    const uniforms = this.uniforms;
    const compile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      if (!binding.attached) return;
      const water = shader.fragmentShader.includes(WATER_FRAGMENT);
      // Older coastal materials inline Three's fog chunk in their own hook.
      const anchor = water ? WATER_FRAGMENT : shader.fragmentShader.includes(FOG_FRAGMENT)
        ? FOG_FRAGMENT : "#include <premultiplied_alpha_fragment>";
      if (!shader.fragmentShader.includes(anchor) || (!water && !shader.vertexShader.includes("#include <project_vertex>"))) return;
      Object.assign(shader.uniforms, uniforms);
      if (!water) ensureSharedWorldPos(shader);
      const blend = fogBlend(water ? "point" : "fvttSharedWorldPos", water);
      // Keep directional in-scattering visible even beyond native fogFar.
      const injection = anchor === FOG_FRAGMENT ? anchor + "\n" + blend
        : water ? blend : blend + "\n" + anchor;
      shader.fragmentShader = fogFunctions + shader.fragmentShader.replace(anchor, injection);
    };
    const cacheKey = () => `${baseKey()}/fvtt-height-fog-v3`;
    const binding = { material, previous, previousKey, compile, cacheKey, users: 0, attached: true };
    material.onBeforeCompile = compile;
    material.customProgramCacheKey = cacheKey;
    material.needsUpdate = true;
    this.bindings.set(material, binding);
    return binding;
  }

  restore(binding) {
    const { material, previous, previousKey, compile, cacheKey } = binding;
    if (this.bindings.get(material) !== binding) return;
    this.bindings.delete(material);
    binding.attached = false;
    if (material.onBeforeCompile === compile) material.onBeforeCompile = previous;
    if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = previousKey;
    material.needsUpdate = true;
  }

  update(snapshot, { climate, hazeEnabled = true, baseHeight, density } = {}) {
    if (this.disposed || !heightFogAllowed(snapshot, { enabled: this.enabled, quality: this.quality, hazeEnabled })) {
      this.clear();
      return false;
    }
    const rendering = snapshot.environment.sceneAsset?.rendering;
    baseHeight ??= rendering?.fogHeight ?? 0;
    density ??= rendering?.fogDensity;
    const dusk = unit(climate?.dusk), night = unit(climate?.night);
    const rain = unit(climate?.rainIntensity), storm = unit(climate?.storminess);
    const mist = mix(mix(mix(.0042, .0068, unit(climate?.overcast)), .0055, dusk), .0050, night);
    const color = finiteTriplet(climate?.horizonColor) ? climate.horizonColor : [.25, .39, .53];
    const sun = finiteTriplet(climate?.sunColor) ? climate.sunColor : [1, .745, .418];
    const direction = finiteTriplet(climate?.sunDirection) ? climate.sunDirection : [.84, .46, -.29];
    this.uniforms.fvttHFogColor.value.setRGB(...color);
    this.uniforms.fvttHFogSunColor.value.setRGB(...sun).multiplyScalar(mix(1, .25, night));
    this.uniforms.fvttHFogSunDir.value.fromArray(direction).normalize();
    this.uniforms.fvttHFogWeather.value.set(dusk, night, rain, (performance.now() % 96000) * Math.PI / 48000);
    const peninsula = getGarrison(snapshot.environment.sceneAsset)?.peninsula;
    // Thin the two overlapping columns together. A little blue separation
    // remains between ridges even when the low-lying mist has burned off.
    const clearDay = (1-unit(climate?.overcast))*(1-Math.max(dusk,night,rain,storm));
    this.uniforms.fvttHAerial.value = peninsula ? mix(.00129,.00034,clearDay)*(1+.63*rain+.43*unit(climate?.overcast)) : 0;
    const baseDensity = Number.isFinite(density) ? density : peninsula ? mist*mix(.58,.074,clearDay) : mist;
    this.uniforms.fvttHFogParams.value.set(1, clamp(baseDensity * (1 + .85 * rain + .72 * storm), 0, .05),
      .22, Number.isFinite(baseHeight) ? clamp(baseHeight, -50, 50) : 0);
    return true;
  }

  setEnabled(enabled) { this.enabled = enabled; if (enabled !== true) this.clear(); }
  setQuality(quality) { this.quality = quality; if (!["balanced", "high"].includes(quality)) this.clear(); }
  clear() { this.uniforms.fvttHFogParams.value.x = 0; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    for (const binding of this.bindings.values()) this.restore(binding);
  }
}
