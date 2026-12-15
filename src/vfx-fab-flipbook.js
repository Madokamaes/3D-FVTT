import * as T from 'three';
import { fabFlipbooks } from './runtime-data.js';

export function fabFlipbooksReady() {
  if (fabFlipbooks.get()) return true;
  void fabFlipbooks.load();
  return false;
}

// Only requested incorporated masks are decoded. A pending download never
// changes an already running or cancelled spell.
const cached = new Map();
function retain(name) {
  const library = fabFlipbooks.get();
  if (!Object.hasOwn(library, name)) throw new Error('Unknown effect mask');
  const data = library[name];
  let entry = cached.get(name);
  if (!entry) {
    const encoded = atob(data.rle), pixels = new Uint8Array(data.width * data.height);
    let cursor = 0;
    if (encoded.length % 2) throw new Error('Invalid Fab flipbook data');
    for (let i = 0; i < encoded.length; i += 2) {
      const count = encoded.charCodeAt(i);
      if (!count || cursor + count > pixels.length) throw new Error('Invalid Fab flipbook run');
      pixels.fill(encoded.charCodeAt(i + 1), cursor, cursor + count); cursor += count;
    }
    if (cursor !== pixels.length) throw new Error('Incomplete Fab flipbook');
    const texture = new T.DataTexture(pixels, data.width, data.height, T.RedFormat);
    texture.name = `fab-${name}-authored-flipbook`;
    texture.minFilter = texture.magFilter = T.LinearFilter;
    texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping;
    // Half-texel UV bounds below and no mipmaps prevent adjacent frame bleed.
    texture.generateMipmaps = false; texture.needsUpdate = true;
    entry = { texture, owners: 0 }; cached.set(name, entry);
  }
  entry.owners++;
  let released = false;
  return { texture: entry.texture, data, release() {
    if (released) return;
    released = true;
    if (--entry.owners === 0) { entry.texture.dispose(); cached.delete(name); }
  } };
}

// Hold one reference to each small authored mask until the renderer closes.
// A running spell holds its own reference, so releasing the warm set is safe.
export function warmFabMasks(renderer, active) {
  let stopped = false, cancel;
  const held = [];
  const release = () => {
    stopped = true;
    cancel?.();
    for (const mask of held.splice(0)) mask.release();
  };
  const idle = run => {
    if (typeof globalThis.requestIdleCallback === 'function') {
      const id = globalThis.requestIdleCallback(run, {timeout: 1500});
      cancel = () => globalThis.cancelIdleCallback?.(id);
    } else {
      const id = setTimeout(run, 55);
      cancel = () => clearTimeout(id);
    }
  };
  idle(async () => {
    if (stopped || !active()) return;
    const library = await fabFlipbooks.load();
    if (!library) return;
    const keys = Object.keys(library);
    let remaining = 1024 * 1024;
    const next = () => {
      if (stopped || !active() || !keys.length || held.length >= 8) return;
      const name = keys.shift(), data = library[name];
      const bytes = data.width * data.height;
      if (bytes > 0 && bytes <= remaining) {
        try {
          const mask = retain(name);
          held.push(mask);
          remaining -= bytes;
          renderer.initTexture?.(mask.texture);
        } catch { /* Optional artwork stays on its normal first-use fallback. */ }
      }
      if (keys.length) idle(next);
    };
    next();
  });
  return release;
}

// Reuses the kit's age, opacity, tint, hot color and exact native world-space
// clipping function. Existing geometry count and rule/lifecycle gates remain.
export function applyFabFlipbook(material, name, { start = 0, span = 2, loop = false, intensity = 1 } = {}) {
  if (!fabFlipbooksReady()) return false;
  if (material.userData.fabFlipbook) throw new Error('Flipbook already attached');
  const marker = material.fragmentShader.indexOf('void main(){');
  if (marker < 0 || !material.vertexShader.includes('void main(){')) throw new Error('Unsupported VFX shader');
  const resource = retain(name), { data } = resource;
  material.uniforms.fabTex = { value: resource.texture };
  material.uniforms.fabGrid = { value: data.grid };
  material.uniforms.fabFrames = { value: data.frames };
  material.uniforms.fabTile = { value: data.tileSize };
  material.uniforms.fabStart = { value: start };
  material.uniforms.fabSpan = { value: Math.max(.01, span) };
  material.uniforms.fabLoop = { value: loop ? 1 : 0 };
  material.uniforms.fabIntensity = { value: intensity };
  material.uniforms.fabVolume = { value: name === 'aura' ? 1 : 0 };
  material.uniforms.fabFeather = { value: 0 };
  material.vertexShader = 'varying vec2 fabUv;\n' + material.vertexShader.replace('void main(){', 'void main(){fabUv=uv;');
  material.fragmentShader = `varying vec2 fabUv;
uniform sampler2D fabTex;
uniform float fabGrid,fabFrames,fabTile,fabStart,fabSpan,fabLoop,fabIntensity,fabVolume,fabFeather;
` + material.fragmentShader.slice(0, marker) + `
float frameMask(float frame){
  vec2 cell=vec2(mod(frame,fabGrid),floor(frame/fabGrid));
  // Exporter rows are top-down; DataTexture bytes are uploaded without flipY.
  vec2 p=clamp(vec2(fabUv.x,1.-fabUv.y),vec2(.5/fabTile),vec2(1.-.5/fabTile));
  return texture2D(fabTex,(cell+p)/fabGrid).r;
}
void main(){
  if(!permitted(worldP))discard;
  float time=max(0.,(age-fabStart)/fabSpan);
  float frame=fabLoop>.5?mod(time*fabFrames,fabFrames):min(time*(fabFrames-1.),fabFrames-1.);
  float nextFrame=fabLoop>.5?mod(floor(frame)+1.,fabFrames):min(floor(frame)+1.,fabFrames-1.);
  float mask=mix(frameMask(floor(frame)),frameMask(nextFrame),fract(frame));
  float a=clamp(opacity*mask*fabIntensity,0.,1.);
  if(fabFeather>.5){
    a*=smoothstep(0.,.18,fabUv.x)*(1.-smoothstep(.82,1.,fabUv.x));
    a*=smoothstep(0.,.08,fabUv.y)*(1.-smoothstep(.72,1.,fabUv.y));
  }
  if(fabVolume>.5){
    a*=pow(abs(dot(normalize(normalV),normalize(viewV))),.6);
    a*=smoothstep(0.,.12,fabUv.y)*(1.-smoothstep(.65,1.,fabUv.y));
  }
  if(a<.006)discard;
  vec3 c=mix(tint,hot,pow(mask,.7)*.8);
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
  material.userData.fabFlipbook = name;
  const release = () => { material.removeEventListener('dispose', release); resource.release(); };
  material.addEventListener('dispose', release);
  material.needsUpdate = true;
  return material;
}
