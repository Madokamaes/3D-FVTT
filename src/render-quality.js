import { DataTexture, FloatType, RGBAFormat, EquirectangularReflectionMapping, PMREMGenerator, Vector3 } from 'three';

const sharedPmremGenerators = new WeakMap();

export function acquireSharedPmremGenerator(renderer, Generator = PMREMGenerator) {
  let generator = sharedPmremGenerators.get(renderer);
  if (!generator) {
    generator = new Generator(renderer);
    sharedPmremGenerators.set(renderer, generator);
  }
  return generator;
}

export function releaseSharedPmremGenerator(renderer) {
  const generator = sharedPmremGenerators.get(renderer);
  if (sharedPmremGenerators.delete(renderer)) generator.dispose();
}

export function renderQuality(value) {
  return value === 'economy' || value === 'high' ? value : 'balanced';
}

// Bound both total fill cost and the longest renderbuffer edge. High follows
// native DPR up to 2, rather than allocating an unbounded Retina framebuffer.
export function renderPixelRatio(quality, dpr, width, height, maxSize = 8192) {
  quality = renderQuality(quality);
  const cap = quality === 'economy' ? 1 : quality === 'high' ? 2 : 1.5;
  const pixels = quality === 'high' ? 16000000 : 9000000;
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const native = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const size = Number.isFinite(maxSize) && maxSize > 0 ? maxSize : 8192;
  return Math.min(native, cap, Math.sqrt(pixels / (w * h)), size / Math.max(w, h));
}

export function textureAnisotropy(renderer, quality) {
  const cap = Number(renderer?.capabilities?.getMaxAnisotropy?.()) || 1;
  return Math.max(1, Math.min(cap, quality === 'economy' ? 1 : quality === 'high' ? 16 : 8));
}

export function improveTexture(texture, renderer, quality) {
  if (!texture?.isTexture || texture.isDataTexture || texture.isDepthTexture || texture.isRenderTargetTexture) return;
  const anisotropy = textureAnisotropy(renderer, quality);
  if (texture.anisotropy !== anisotropy) { texture.anisotropy = anisotropy; texture.needsUpdate = true; }
}

export function improveModelTextures(root, renderer, quality) {
  const textures = new Set();
  root?.traverse(object => {
    for (const material of [].concat(object.material ?? [])) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  for (const texture of textures) improveTexture(texture, renderer, quality);
}

// A small procedural daylight probe, independent of map/actor data. It gives
// rough metals a sky reflection without loading an HDR asset or a scene capture.
// It cannot capture hidden geometry. The returned target belongs to the view.
export function createDaylightEnvironment(renderer, { Generator = PMREMGenerator, climate = null, generator = null } = {}) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('GPU 不支持浮点天空反射目标');
  const previousTarget = renderer.getRenderTarget();
  const previousFace = renderer.getActiveCubeFace(), previousLevel = renderer.getActiveMipmapLevel();
  const previousXR = renderer.xr.enabled;
  const width = 128, height = 64, data = new Float32Array(width * height * 4);
  const sun = new Vector3().fromArray(climate?.sunDirection ?? [10, 20, 8]).normalize(), direction = new Vector3();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const theta = Math.PI * (y + .5) / height, phi = 2 * Math.PI * ((x + .5) / width - .5);
    direction.set(Math.sin(theta) * Math.cos(phi), -Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    const sky = Math.max(0, direction.y), ground = Math.max(0, -direction.y);
    const glow = Math.pow(Math.max(0, direction.dot(sun)), 32) * .6;
    const i = (y * width + x) * 4;
    data[i] = .32 + sky * .12 - ground * .19 + glow;
    data[i + 1] = .37 + sky * .18 - ground * .24 + glow * .88;
    data[i + 2] = .43 + sky * .28 - ground * .33 + glow * .7;
    if (climate) {
      // Scene-independent weather colours, not a scene capture. Cloud motion
      // intentionally does not regenerate PMREM; this is a low-frequency probe.
      const horizon = climate.horizonColor, zenith = climate.hemisphereSky, groundColor = climate.hemisphereGround;
      const sunScale = climate.timeOfDay === 'night' ? .06 : climate.weather === 'overcast' ? .12 : 1;
      for (let c = 0; c < 3; c++) {
        const upper = horizon[c] * (1 - sky * .55) + zenith[c] * sky * .55;
        data[i + c] = Math.max(0, upper * (1 - ground) + groundColor[c] * ground
          + glow * climate.sunColor[c] * sunScale);
      }
    }
    data[i + 3] = 1;
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.mapping = EquirectangularReflectionMapping; texture.needsUpdate = true;
  let ownedGenerator;
  try {
    const pmrem = generator ?? (ownedGenerator = new Generator(renderer));
    return pmrem.fromEquirectangular(texture);
  } finally {
    renderer.setRenderTarget(previousTarget, previousFace, previousLevel);
    renderer.xr.enabled = previousXR;
    texture.dispose(); ownedGenerator?.dispose();
  }
}
