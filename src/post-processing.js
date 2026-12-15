import { Color, DepthTexture, GLSL3, HalfFloatType, Mesh, Scene, Vector2, WebGLRenderTarget } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import { TemporalResolve } from "./temporal-resolve.js";

export function normalizeBloomPreset(value) {
  return value === "off" ? "off" : "subtle";
}

// Inspect IEEE exponent bits directly. Fast-math drivers can optimize isnan
// away even when a half-float render target supplied a non-finite value.
const hdrFinite = `bool finiteRgb(vec3 rgb) {
  return all(lessThan(floatBitsToUint(abs(rgb)), uvec3(0x7f800000u)));
}`;

class ScaledBloom extends UnrealBloomPass {
  constructor() {
    super(new Vector2(1, 1), .22, .36, 1.04);
    this.nMips = 2;
    for (let i = this.nMips; i < this.renderTargetsVertical.length; i++) {
      this.compositeMaterial.uniforms["blurTexture" + (i + 1)].value = null;
    }
    // r186 may invalidate multisample color after resolving. An empty final
    // blend draw would resolve that undefined color over the scene texture.
    const draw = this._fsQuad.render.bind(this._fsQuad);
    this._fsQuad.render = renderer => {
      if (this._fsQuad.material !== this.blendMaterial) draw(renderer);
    };
    // One non-finite half-float sample otherwise propagates through every
    // Gaussian mip and turns a rectangular region black during tone mapping.
    this.materialHighPassFilter.fragmentShader = `
      uniform sampler2D tDiffuse;
      ${hdrFinite}
      uniform float luminosityThreshold, smoothWidth;
      varying vec2 vUv;
      void main() {
        vec3 light = texture2D(tDiffuse, vUv).rgb;
        if (!finiteRgb(light)) {
          gl_FragColor = vec4(0.0);
          return;
        }
        // Leave headroom for the weighted sum in the RGBA16F composite.
        light = clamp(light, 0.0, 1024.0);
        float weight = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(light));
        gl_FragColor = vec4(light * weight, 1.0);
      }`;
  }

  setSize(width, height) {
    const scale = Math.min(.5, 1280 / Math.max(width, height));
    super.setSize(Math.max(1, width * scale), Math.max(1, height * scale));
  }

  dispose() {
    this.materialHighPassFilter.dispose(); // omitted in r186.1
    super.dispose();
  }
}

class HalfResolutionGTAO extends GTAOPass {
  constructor(scene, camera) {
    super(scene, camera, 1, 1, undefined, undefined, { radius: 3.5, depthPhi: 1.5, normalPhi: 2.5, lumaPhi: 10 });
    // Retain skylight in the shadowed façades of maps with baked occlusion.
    this.blendIntensity = .20;
    // This pass uses one denoise iteration (index zero). Select its noise
    // channel directly and reject background depth in either convention.
    this.pdMaterial.fragmentShader = this.pdMaterial.fragmentShader
      .replaceAll("noiseTexel[index % 4]", "noiseTexel.x")
      .replace("if (depth == 1.", `
        #ifdef USE_REVERSED_DEPTH_BUFFER
          bool background = depth <= 0.0;
        #else
          bool background = depth >= 1.0;
        #endif
        if (background`);
    // The output pass composites AO without disturbing scene depth.
    this.output = GTAOPass.OUTPUT.Off;
    this.needsSwap = false;
  }

  setSize(w, h) { super.setSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))); }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;
    if (!depth) return;
    if (this._renderGBuffer) this.setGBuffer(depth);
    else if (depth !== this.depthTexture) {
      this.depthTexture = depth;
      this.gtaoMaterial.uniforms.tDepth.value = this.pdMaterial.uniforms.tDepth.value = depth;
    }
    super.render(renderer, writeBuffer, readBuffer);
  }

  dispose() {
    // r186.1 omits these owned materials from GTAOPass.dispose().
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
    super.dispose();
  }
}

// Composite linear light in the same draw as tone mapping. OutputPass uses a
// raw material, so opt into GLSL 3 explicitly for the half-float safety checks.
class SceneOutputPass extends OutputPass {
  render(renderer, writeBuffer, readBuffer) {
    const resolved = this.temporal?.resolve(renderer, readBuffer);
    super.render(renderer, writeBuffer, resolved ?? readBuffer);
  }

  constructor() {
    super();
    Object.assign(this.uniforms, {
      bloomMap: { value: null }, useBloom: { value: false },
      aoMap: { value: null }, aoStrength: { value: 0 }, cityAdaptation: { value: 0 }, fvttRestricted: { value: true }
    });
    const m = this.material;
    m.depthTest = m.depthWrite = false;
    m.glslVersion = GLSL3;
    m.vertexShader = m.vertexShader.replaceAll("attribute ", "in ").replace("varying ", "out ");
    m.fragmentShader = m.fragmentShader.replace("varying ", "in ")
      .replaceAll("texture2D(", "texture(").replaceAll("gl_FragColor", "result")
      .replace("uniform sampler2D tDiffuse;", `
        precision highp int;
        precision highp sampler2D;
        uniform sampler2D tDiffuse, bloomMap, aoMap;
        uniform bool useBloom, fvttRestricted;
        uniform float aoStrength, cityAdaptation;
        out vec4 result;
        ${hdrFinite}`)
      .replace("// tone mapping", `
        if (!finiteRgb(result.rgb) || floatBitsToUint(abs(result.a)) >= 0x7f800000u) result = vec4(0.,0.,0.,1.);
        // VisionMaterials already wrote the unknown floor in display space.
        if (fvttRestricted && all(lessThan(abs(result.rgb - vec3(.0196,.0275,.0392)), vec3(.00004)))) return;
        vec3 base = result.rgb;
        if (aoStrength > 0.0) {
          vec3 ao = texture(aoMap, vUv).rgb;
          if (finiteRgb(ao)) result.rgb *= mix(vec3(1.0), ao, aoStrength);
        }
        if (useBloom) {
          vec3 glow = texture(bloomMap, vUv).rgb;
          if (finiteRgb(glow)) result.rgb += glow;
        }
        float visibleColor = fvttRestricted ? smoothstep(.04, .09, max(max(base.r, base.g), base.b)) : 1.0;
        result.rgb = clamp(mix(base, result.rgb, visibleColor), 0.0, 65504.0);
        // Protect the shoulder and specular colour. Lift only lower linear
        // midtones, smoothly preserving black and the value of a white card.
        if (!fvttRestricted && cityAdaptation > 0.) {
          float Y = dot(result.rgb, vec3(.2126,.7152,.0722));
          result.rgb *= 1. + cityAdaptation / (1. + Y * 9.);
        }
        // tone mapping`);
  }
}

function supportsHDR(renderer) {
  return renderer?.capabilities?.isWebGL2 === true && typeof renderer.setRenderTarget === "function"
    && (renderer.extensions?.has?.("EXT_color_buffer_float") || renderer.extensions?.has?.("EXT_color_buffer_half_float"));
}

function sampleCount(renderer) {
  const limit = Math.min(4, renderer.capabilities.maxSamples ?? 0);
  const gl = renderer.getContext?.();
  if (!limit || !gl?.getInternalformatParameter) return 0;
  // MAX_SAMPLES alone does not guarantee both attachments support that count.
  const supported = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
  const depth = supported(gl.DEPTH_COMPONENT24);
  return Math.max(0, ...Array.from(supported(gl.RGBA16F) ?? []).filter(n => n <= limit && depth?.includes(n)));
}

export function supportsMsaaDepthResolve(renderer, samples = renderer?.capabilities?.isWebGL2 ? sampleCount(renderer) : 0) {
  return renderer?.capabilities?.isWebGL2 === true && samples > 0;
}

class SceneDepthPass extends RenderPass {
  render(renderer, writeBuffer, readBuffer) {
    super.render(renderer, writeBuffer, readBuffer);
    if (this.verifyResolve?.has(readBuffer) && readBuffer.samples && readBuffer.depthTexture) {
      // WebGL reports a failed blit through getError, usually without throwing.
      // Check each rebuilt FBO once to avoid a synchronous query on every frame.
      this.verifyResolve.delete(readBuffer);
      if (!this.verifyResolve.size) this.verifyResolve = null;
      const gl = renderer.getContext();
      const error = gl.getError?.();
      if (error && (error === gl.INVALID_OPERATION || error === gl.INVALID_FRAMEBUFFER_OPERATION)) {
        throw new Error("MSAA depth blit failed");
      }
    }
  }
}

const positive = value => Number.isFinite(value) && value > 0 ? value : 1;

export class PostProcessingPipeline {
  constructor({ renderer, scene, camera, quality = "balanced", bloomPreset = "subtle", gtaoEnabled = null,
    fxaaEnabled = false, temporal = false, directOutput = false, width = 1, height = 1, pixelRatio = 1 }) {
    Object.assign(this, { renderer, scene, camera, quality, initialQuality: quality, gtaoEnabled, fxaaEnabled, temporal, directOutput,
      gtaoPass: null, bloomPass: null, active: false, disposed: false, gtaoAllowed: false, composer: null });
    this.sizeLimit = Math.min(8192, positive(renderer?.capabilities?.maxTextureSize ?? 8192));
    const gl = quality !== "economy" && renderer?.getContext?.();
    if (gl?.getParameter) {
      const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      this.sizeLimit = Math.min(this.sizeLimit, positive(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),
        positive(viewport?.[0] ?? this.sizeLimit), positive(viewport?.[1] ?? this.sizeLimit));
    }
    this.clearColor = new Color();
    this.setSize(width, height, pixelRatio);
    this.bloomPreset = normalizeBloomPreset(bloomPreset);
    this.setClimate();
    this.syncEffects();
  }

  open() {
    if (this.disposed || this.initialQuality === "economy" || !["balanced", "high"].includes(this.quality)
      || !supportsHDR(this.renderer)) return;
    try {
      const samples = this.depthResolveFailed ? 0 : sampleCount(this.renderer);
      this.target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, stencilBuffer: false,
        resolveDepthBuffer: true, storeMultisampledDepthBuffer: true });
      this.composer = new EffectComposer(this.renderer, this.target);
      // Size in physical pixels exactly once, including half-resolution AO.
      this.composer.setPixelRatio(1);
      this.renderPass = new SceneDepthPass(this.scene, this.camera);
      this.outputPass = new SceneOutputPass();
      this.fxaaPass = new FXAAPass();
      this.fxaaPass.material.fragmentShader = this.fxaaPass.material.fragmentShader
        .replace("_SubpixelBlending = 1.0", "_SubpixelBlending = 0.35")
        .replace("texture( tex2D, uv )", "textureLod( tex2D, uv, 0.0 )")
        // One final sample on both paths also avoids an ANGLE/D3D uninitialized-result warning.
        .replace(/if \( ShouldSkipPixel\( luminance \) \) \{\s*return Sample\( tex2D, uv \);\s*\}/,
          "if ( !ShouldSkipPixel( luminance ) ) {")
        .replace(/return Sample\( tex2D, uv \);\s*\}\s*void main/, "} return Sample( tex2D, uv ); }\nvoid main");
      this.fxaaPass.material.depthTest = this.fxaaPass.material.depthWrite = false;
      for (const pass of [this.renderPass, this.outputPass, this.fxaaPass]) this.composer.addPass(pass);
      this.composer.setSize(this.width, this.height);
      this.updatePasses();
      this.active = true;
    } catch {
      this.dispose();
    }
  }

  setSize(width, height, pixelRatio = 1) {
    const limit = this.sizeLimit;
    const w = positive(width), h = positive(height);
    const ratio = Math.min(positive(pixelRatio), limit / Math.max(w, h));
    const nextW = Math.max(1, Math.round(w * ratio)), nextH = Math.max(1, Math.round(h * ratio));
    if (nextW === this.width && nextH === this.height) return;
    this.resetHistory();
    this.width = nextW;
    this.height = nextH;
    this.depthReady = false;
    this.composer?.setSize(nextW, nextH);
    if (this.target?.depthTexture && this.target.samples) this.renderPass.verifyResolve = new Set([this.target, this.composer.renderTarget2]);
  }

  setQuality(quality) {
    if (this.disposed) return;
    if (quality !== this.quality) this.releaseHistory();
    this.quality = this.initialQuality === "economy" ? "economy" : quality;
    this.syncEffects();
  }

  setVisionState(state = {}) {
    const { mode, ready, preview } = state ?? {};
    this.gtaoAllowed = ready === true && ["full", "off"].includes(mode) && preview !== true && !state?.withdrawing;
    if (!this.gtaoAllowed || this.visionMode !== mode) this.releaseHistory();
    this.visionMode = mode;
    if (!this.gtaoAllowed) this.depthReady = false;
    this.updatePasses();
  }

  setGtaoEnabled(enabled) { this.gtaoEnabled = enabled; this.syncEffects(); }
  setDirectOutput(enabled) { this.directOutput = enabled === true; this.syncEffects(); }
  setFxaaEnabled(enabled) { this.fxaaEnabled = enabled !== false; this.updateOptics(); }
  setBloomPreset(preset) { this.bloomPreset = normalizeBloomPreset(preset); this.syncEffects(); }
  setWaterDepthEnabled(enabled) {
    this.waterDepthEnabled = enabled === true;
    this.depthReady = false;
    this.syncEffects();
  }

  syncEffects() {
    if (this.disposed) return;
    const useAO = this.gtaoEnabled ?? this.quality === "high";
    if (this.directOutput || this.quality === "economy" || (!useAO && this.bloomPreset === "off" && !this.waterDepthEnabled)) this.release();
    else if (!this.active) this.open();
    else this.updatePasses();
  }

  setClimate(climate = {}) {
    const night = climate.night ?? Number(climate.timeOfDay === "night");
    const dusk = climate.dusk ?? Number(climate.timeOfDay === "dusk");
    const overcast = climate.weather === "overcast" || !!climate.overcast;
    this.cityAdaptation = climate.peninsula
      ? .054 + .214 * (climate.rainIntensity ?? 0) + .29 * dusk + .36 * night : 0;
    if (this.outputPass) this.outputPass.uniforms.cityAdaptation.value = this.cityAdaptation;
    const dayBloom = overcast ? .82 : 1;
    const duskBloom = dayBloom + (1.12 - dayBloom) * dusk;
    this.bloomScale = duskBloom + (1.15 - duskBloom) * night;
    if (this.bloomPass) this.bloomPass.strength = .22 * this.bloomScale;
  }

  updatePasses() {
    if (!this.outputPass) return;
    const u = this.outputPass.uniforms;
    u.cityAdaptation.value = this.cityAdaptation ?? 0;
    const useAO = this.gtaoEnabled ?? this.quality === "high";
    if (useAO && this.gtaoAllowed && !this.gtaoPass) {
      this.gtaoPass = new HalfResolutionGTAO(this.scene, this.camera);
      this.composer.insertPass(this.gtaoPass, 1);
    } else if (!useAO && this.gtaoPass) {
      this.composer.removePass(this.gtaoPass);
      this.gtaoPass.dispose();
      this.gtaoPass = null;
    }
    if (this.gtaoPass) this.gtaoPass.enabled = this.gtaoAllowed;
    u.aoMap.value = this.gtaoPass?.enabled ? this.gtaoPass.gtaoMap : null;
    u.aoStrength.value = this.gtaoPass?.enabled ? this.gtaoPass.blendIntensity : 0;
    u.fvttRestricted.value = !this.gtaoAllowed;
    if (this.bloomPreset !== "off" && !this.bloomPass) {
      this.bloomPass = new ScaledBloom();
      this.bloomPass.strength = .22 * this.bloomScale;
      this.composer.insertPass(this.bloomPass, this.gtaoPass ? 2 : 1);
    } else if (this.bloomPreset === "off" && this.bloomPass) {
      this.composer.removePass(this.bloomPass);
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    u.useBloom.value = !!this.bloomPass;
    u.bloomMap.value = this.bloomPass?.renderTargetsHorizontal[0].texture ?? null;
    this.updateOptics();
  }

  updateOptics() {
    if (!this.target) return;
    const optics = this.gtaoAllowed && this.quality !== "economy";
    const needsDepth = optics && !!(this.gtaoPass || this.waterDepthEnabled);
    if (needsDepth !== !!this.target.depthTexture) this.configureDepth(needsDepth);
    // FXAA samples neighbouring pixels. Preserve the exact fog sentinel at restricted boundaries.
    this.fxaaPass.enabled = optics && this.target.samples === 0 && this.fxaaEnabled !== false;
  }

  configureDepth(attach) {
    this.releaseHistory();
    const targets = [this.target, this.composer.renderTarget2];
    const multisampled = !this.depthResolveFailed && supportsMsaaDepthResolve(this.renderer, this.target.samples);
    this.lastSceneTarget = null;
    this.depthReady = false;
    if (this.gtaoPass) {
      this.gtaoPass.depthTexture = this.gtaoPass.gtaoMaterial.uniforms.tDepth.value = this.gtaoPass.pdMaterial.uniforms.tDepth.value = null;
    }
    for (const target of targets) {
      target.dispose();
      if (!multisampled) target.samples = 0;
      target.depthTexture = attach ? new DepthTexture(target.width, target.height) : null;
    }
    this.renderPass.verifyResolve = attach && multisampled ? new Set(targets) : null;
  }

  // The scene compiler never sees these full-screen passes. Submit their
  // actual materials while the board is loading. No draw, history, depth
  // sampling or synthetic light is needed to ask the driver to start linking.
  preparePrograms() {
    const { renderer, bloomPass: bloom, gtaoPass: ao } = this;
    const geometry = this.outputPass?._fsQuad?._mesh?.geometry;
    if (!this.hdrActive || !geometry || !renderer.compile) return 0;
    const materials = [];
    if (bloom?.enabled) materials.push(bloom.materialHighPassFilter,
      ...bloom.separableBlurMaterials.slice(0, bloom.nMips), bloom.compositeMaterial);
    if (ao?.enabled && this.target.depthTexture) {
      if (ao._renderGBuffer) ao.setGBuffer(this.target.depthTexture);
      materials.push(ao.gtaoMaterial, ao.pdMaterial);
    }
    const prepared = this.preparedMaterials ??= new WeakSet();
    const pending = materials.filter(material => !prepared.has(material));
    if (!pending.length) return 0;
    const batch = new Scene();
    batch.add(new Mesh(geometry, pending));
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(bloom?.renderTargetBright ?? ao.gtaoRenderTarget);
      renderer.compile(batch, this.camera);
      for (const material of pending) prepared.add(material);
      return pending.length;
    } finally { renderer.setRenderTarget(previous); }
  }

  get hdrActive() {
    return this.active && !!(this.bloomPass || this.gtaoPass?.enabled || (this.gtaoAllowed && this.waterDepthEnabled));
  }
  getDepthTexture() { return this.gtaoAllowed && this.hdrActive && this.depthReady ? this.lastSceneTarget?.depthTexture ?? null : null; }

  resetHistory() {
    this.history?.reset();
    if (this.outputPass) {
      this.outputPass.temporal = null;
      this.outputPass.uniforms.tDiffuse.value = null;
    }
  }

  releaseHistory() {
    this.resetHistory();
    this.history?.dispose();
    this.history = null;
  }

  render(stable = false, meshes) {
    if (!this.hdrActive) return false;
    const { renderer, scene, composer } = this;
    const target = renderer.getRenderTarget(), autoClear = renderer.autoClear, override = scene.overrideMaterial;
    const face = renderer.getActiveCubeFace?.(), mip = renderer.getActiveMipmapLevel?.();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    let history;
    try {
      // Consumers can sample the last completed depth in the next scene draw.
      // Never render that draw into the published attachment (feedback loop).
      const first = composer.renderTarget1, second = composer.renderTarget2;
      const sceneTarget = this.lastSceneTarget === second ? first : second;
      composer.readBuffer = sceneTarget;
      composer.writeBuffer = sceneTarget === first ? second : first;
      renderer.autoClear = false;
      let allow = stable && this.temporal && this.quality === "high" && this.gtaoAllowed
        && sceneTarget.depthTexture && sceneTarget.samples > 0 && this.camera.isPerspectiveCamera
        && !renderer.capabilities.reversedDepthBuffer && !renderer.capabilities.logarithmicDepthBuffer;
      if (allow && meshes) for (const item of meshes.values()) {
        if (item.travelMoving || item.movement?.active || item.nativeWalk?.active || item.animator?.isActing) {
          allow = false;
          break;
        }
      }
      if (allow) {
        history = this.history ??= new TemporalResolve();
        history.begin(this.camera,this.width,this.height,this.getDepthTexture());
        this.outputPass.temporal = history;
      } else this.resetHistory();
      composer.render();
      this.lastSceneTarget = sceneTarget;
      this.depthReady = this.gtaoAllowed;
      return true;
    } catch (error) {
      if (this.target.samples && this.target.depthTexture && /blit|multisampl.*resolve/i.test(String(error))) {
        this.depthResolveFailed = true;
        this.configureDepth(true);
        this.updateOptics();
        return false; // Direct draw this frame. Resume the composer next frame.
      }
      if (history) {
        this.temporal = false;
        this.releaseHistory();
        this.depthReady = false;
        return false;
      }
      this.dispose();
      return false;
    } finally {
      history?.restore(this.camera);
      scene.overrideMaterial = override;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, alpha);
      renderer.setRenderTarget(target, face, mip);
    }
  }

  release() {
    this.releaseHistory();
    this.active = this.depthReady = false;
    for (const pass of [this.gtaoPass, this.bloomPass, this.outputPass, this.fxaaPass]) pass?.dispose();
    if (this.composer) this.composer.dispose(); // owns both ping-pong targets
    else this.target?.dispose();
    this.composer = this.target = this.lastSceneTarget = this.renderPass = this.gtaoPass = this.bloomPass = null;
    this.outputPass = this.fxaaPass = null;
  }

  dispose() {
    if (this.disposed) return;
    this.release();
    this.disposed = true;
    this.renderer = this.camera = this.scene = null;
  }
}
