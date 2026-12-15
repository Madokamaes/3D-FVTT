import { DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, Vector4 } from 'three';
import { textureAnisotropy } from './render-quality.js';
import { finishMasonry, streetFinish } from './land-wall-materials.js';
import { getGarrison } from './garrison-assets.js';
import groundControls from './data/garrison-ground.json' with { type: 'json' };

export const GARRISON_GROUND = 'Library ground transition atlas';
const roadDetail = { texture: 'ground', projection: 'road', tileMeters: .54, heightMeters: .0035,
  roughnessVariation: .18, colorVariation: .16 };

function createGroundControls() {
  const {size, runs} = groundControls;
  const data = new Uint8Array(size * size * 4), packed = atob(runs);
  let offset = 0;
  for (let i = 0; i < packed.length; i += 3) {
    const count = packed.charCodeAt(i), value = packed.charCodeAt(i+1);
    const red = (value & 15) * 17, green = packed.charCodeAt(i+2);
    for (let j = 0; j < count; j++) {
      data[offset++] = red; data[offset++] = green;
      data[offset++] = value & 128 ? 255 : 0; data[offset++] = 255;
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// These names are from the bundled, reviewed GLBs, not guesses based on words
// such as "skin" in arbitrary user assets. Source GLBs and authored maps remain
// unchanged. Maps opt in by identity or an explicit rendering profile.
const COURTYARD = /(?:^|\/)vienna-courtyard(?:-v[23])?\/scene(?:-batched)?\.glb$/;
const CHARACTER = /(?:^|\/)characters\/(knight-animated)\.glb$/;
const STONE = Object.freeze({ tileMeters: .72, heightMeters: .004, roughnessVariation: .16, colorVariation: .18 });
const PAVING = Object.freeze({ tileMeters: .58, heightMeters: .003, roughnessVariation: .20, colorVariation: .22 });
const PLASTER = Object.freeze({ tileMeters: .42, heightMeters: .0014, roughnessVariation: .10, colorVariation: .10 });
// Identity checked after the loader has verified the actual bytes. Paths and
// broad labels such as "stone" are not sufficient to opt an unknown map in.
export const REVIEWED_SIEGE_MATERIAL_ASSET = Object.freeze({
  packageId: 'ue-siege-realistic-v1',
  sha256: 'ba300a65db1881c96035571277761fc05a5b4e4b0f698b69ececb21329e86c05'
});
const SIEGE_FINISHES = {
  terrain: { roughness: .94, authored: true, detail: {
    texture: 'ground', projection: 'ground', tileMeters: .50, heightMeters: .006,
    roughnessVariation: .24, colorVariation: .42 } },
  stone: { roughness: .89, authored: true, detail: {
    tileMeters: .54, heightMeters: .0015, roughnessVariation: .16, colorVariation: .10 } },
  paving: { roughness: .88, authored: true, detail: {
    tileMeters: .48, heightMeters: .0012, roughnessVariation: .18, colorVariation: .12 } },
  plaster: { roughness: .91, authored: true, detail: PLASTER },
  rock: { authored: true, detail: {
    tileMeters: .48, heightMeters: .0018, roughnessVariation: .14, colorVariation: .10 } },
  mortar: { detail: STONE },
  iron: { roughness: .55, metalness: .72 },
  verdigris: { roughness: .76 },
  cloth: { roughness: .90 }
};
const CHARACTER_FINISHES = {
  'knight-animated': {
    'Weathered dark steel': { roughness: .39, metalness: .80 },
    'Aged brass': { roughness: .43, metalness: .74 },
    'Sword steel': { roughness: .31, metalness: .87 },
    Chainmail: { roughness: .55, metalness: .64 },
    'Dark leather': { roughness: .88 }, Skin: { roughness: .58 }
  }
};
const active = new WeakMap();
const clamp01 = value => Math.max(0, Math.min(1, value));

function assetPath(descriptor) {
  if (typeof descriptor?.src !== 'string') return '';
  try { return new URL(descriptor.src, 'https://local.invalid/').pathname; } catch { return ''; }
}

function profileFor(material, descriptor) {
  if (!material?.isMeshStandardMaterial || material.transparent || material.alphaTest > 0
    || material.opacity < 1 || material.transmission > 0) return null;
  const path = assetPath(descriptor), name = material.name;
  if (getGarrison(descriptor) && material.map) {
    if (name === GARRISON_GROUND) return { authored: true, detail: roadDetail };
    if (name === 'Library / medieval_wall_02') return { wallStone: true };
    if (name === 'Land wall cut limestone') return { wallStone: true, trim: true };
  }
  // Reviewed opaque skin only: retain the authored color/normal/ORM and
  // compensate part of the missing skin multi-scattering in indirect diffuse.
  // No emission, extra light, visibility change, or changes to the sisters.
  if ((path === '/modules/fvtt-browser-3d/characters/sparrow.glb' && name === 'M_Sparrow_New_Head')
    || (path === '/modules/fvtt-browser-3d/characters/greystone.glb' && ['M_Greystone_Flesh_head', 'M_Greystone_Flesh_Arms'].includes(name)) ) return { skinReadability: true };
  if (descriptor?.rendering?.materialProfile === "siege" || (descriptor?.packageId === REVIEWED_SIEGE_MATERIAL_ASSET.packageId
    && descriptor.sha256 === REVIEWED_SIEGE_MATERIAL_ASSET.sha256)) {
    return Object.hasOwn(SIEGE_FINISHES, name) ? SIEGE_FINISHES[name] : null;
  }
  if (descriptor?.rendering?.materialProfile === "courtyard" || COURTYARD.test(path)) {
    // Never overwrite later authored PBR maps, even at the recognized path.
    if (/^limestone[0-5]$/.test(name) || ['cutstone', 'darkstone', 'mortar'].includes(name)) return { detail: STONE };
    if (/^paving[0-4]$/.test(name)) return { detail: PAVING };
    if (['plaster', 'plasterLight'].includes(name)) return { detail: PLASTER };
    if (name === 'iron') return { roughness: .55, metalness: .72 };
    if (name === 'verdigris') return { roughness: .76 };
    if (name === 'cloth') return { roughness: .90 };
    return null;
  }
  const character = path.match(CHARACTER)?.[1];
  return character && Object.hasOwn(CHARACTER_FINISHES[character], name) ? CHARACTER_FINISHES[character][name] : null;
}

function installSkinReadability(material) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      // Artistic diffuse compensation, not an emissive face: zero incoming
      // indirect illumination remains zero. Preserve direct shadow/specular.
      reflectedLight.indirectDiffuse *= 2.5;
    `);
  };
  material.customProgramCacheKey = () => `${previousKey}/fvtt-reviewed-skin-readability-v1`;
  material.needsUpdate = true;
}

function installIrisOnlyEye(material) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
  #ifdef USE_MAP
    // The reviewed UV layout centers each forward-facing eye at (.5,.5).
    // Sample the original brown iris at its proper scale and reconstruct the
    // missing opaque sclera. Lighting, specular, depth and shadows stay PBR.
    vec2 fvttEyeUv = vMapUv - vec2(.5);
    float fvttIrisRadius = .18;
    float fvttIrisMask = 1.0 - smoothstep(fvttIrisRadius - .012, fvttIrisRadius, length(fvttEyeUv));
    vec4 fvttIris = texture2D(map, fvttEyeUv / (fvttIrisRadius * 2.0) + vec2(.5));
    vec3 fvttSclera = vec3(.62, .59, .53);
    diffuseColor *= vec4(mix(fvttSclera, fvttIris.rgb, fvttIrisMask), 1.0);
  #endif`);
  };
  material.customProgramCacheKey = () => `${previousKey}/fvtt-iris-only-eye-v1`;
  material.needsUpdate = true;
}

// Deterministic seamless value noise. The one small linear-data tile packs
// height / roughness variation / neutral albedo variation, rather than baking
// arbitrary lighting into a color texture. All octaves wrap at the tile edge.
function random2(x, y, seed) {
  let value = Math.imul(x + seed, 374761393) ^ Math.imul(y + seed * 7, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y, period, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const sample = (a, b) => random2((a + period) % period, (b + period) % period, seed);
  const lower = sample(ix, iy) * (1 - u) + sample(ix + 1, iy) * u;
  const upper = sample(ix, iy + 1) * (1 - u) + sample(ix + 1, iy + 1) * u;
  return lower * (1 - v) + upper * v;
}

// Exported for offline material previews, not an artwork snapshot test.
export function createStoneDetailTexture(options = {}) { return createDetailTexture({ ...options, kind: 'stone' }); }

function createDetailTexture({ renderer, quality = 'balanced', kind = 'stone' } = {}) {
  const size = quality === 'economy' ? 128 : 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size;
    const broad = noise(u * 6, v * 6, 6, 29), grain = noise(u * 19, v * 19, 19, 47);
    const fine = noise(u * 61, v * 61, 61, 71);
    const pits = Math.pow(clamp01((fine - .59) / .41), 2);
    // Ground gets compact granular relief rather than the stone tile's broad
    // weathering. Neither tile contains road/grass masks or painted shadows:
    // the original full-map albedo remains the sole source of those regions.
    const ground = kind === 'ground';
    const height = ground
      ? clamp01(.5 + (broad - .5) * .16 + (grain - .5) * .43 + (fine - .5) * .41 - pits * .13)
      : clamp01(.5 + (broad - .5) * .52 + (grain - .5) * .31 + (fine - .5) * .17 - pits * .22);
    const at = (y * size + x) * 4;
    data[at] = Math.round(height * 255);
    data[at + 1] = Math.round(clamp01(.5 + (.5 - height) * .8 + (grain - .5) * .3) * 255);
    data[at + 2] = Math.round(clamp01(ground ? .5 + (grain - .5) * .40 + (fine - .5) * .60 : .5 + (broad - .5) * .85 + (fine - .5) * .15) * 255);
    data[at + 3] = ground ? Math.round(broad * 255) : 255;
  }
  const texture = new DataTexture(data, size, size);
  texture.name = `FVTT procedural ${kind} height-roughness-detail`;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = textureAnisotropy(renderer, quality);
  texture.needsUpdate = true;
  return texture;
}

// Tangent-free surface-gradient bump, in view coordinates. Preserve the authored normal.
const detailNormal = `vec3 fvttDetailNormal(vec3 n, float h) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float determinant = dot(dx, r1);
  vec3 gradient = sign(determinant) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(max(abs(determinant), 1e-10) * n - gradient);
}`;

function filterWallBevels(material) {
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.vertexShader = 'varying vec3 fvttWallAxis; varying vec2 fvttWallYZ;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        fvttWallAxis = normalMatrix[2];
        fvttWallYZ = position.yz;`);
    shader.fragmentShader = 'varying vec3 fvttWallAxis; varying vec2 fvttWallYZ;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // In this GLB the two curtain walls run along X, 30 cells (45.72 m)
        // apart. Their exposed ashlar bevels sit 2.44 m from each centreline.
        float wallOffset = fvttWallYZ.y < 22.86 ? fvttWallYZ.y : fvttWallYZ.y - 45.72;
        // Include the recessed bed (2.36 m) as well as the outer bevel.
        // Leave coping stones, tower tops and the plinth outside the filter.
        float veneer = (1.0 - smoothstep(.089,.112,abs(abs(wallOffset)-2.44)))
                      * smoothstep(.08,.30,fvttWallYZ.x) * (1.0-smoothstep(5.18,5.34,fvttWallYZ.x));
        vec3 wallNormal = normalize(fvttWallAxis) * (wallOffset < 0.0 ? -1.0 : 1.0);
        float outward = smoothstep(-.55,-.04,dot(nonPerturbedNormal,wallNormal));
        // Project one pixel onto the wall in asset metres. Even a flat
        // bevel can have zero depth derivative under a grazing camera.
        float pixel = 1.524 * min(length(dFdx(vViewPosition)),length(dFdy(vViewPosition)));
        float unresolved = smoothstep(.002,.012,fwidth(fvttWallYZ.y));
        float distant = smoothstep(.012,.048,pixel);
        float edge = 1.0-smoothstep(.93,.999,dot(nonPerturbedNormal,wallNormal));
        float weight = veneer * outward * max(unresolved,distant * (.28+.72*edge));
        normal = normalize(mix(normal,wallNormal,weight));
        nonPerturbedNormal = normalize(mix(nonPerturbedNormal,wallNormal,weight));`);
  };
  material.customProgramCacheKey = () => key + '/garrison-wall-bevels-v2';
}

function installDetail(material, texture, profile, descriptor, quality, enabled, control) {
  const cellMeters = Number.isFinite(descriptor?.cellCm) && descriptor.cellCm > 0 ? descriptor.cellCm / 100 : 1.524;
  const settings = new Vector4(cellMeters / profile.tileMeters, profile.heightMeters / cellMeters,
    profile.roughnessVariation, profile.colorVariation);
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey();
  // Enabled detail presets mix a rotated second frequency so the tile's
  // large repeating patches are less obvious on broad surfaces.
  const secondary = quality !== 'economy';
  const road = profile.projection === 'road', ground = profile.projection === 'ground' || road;
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, { fvttDetailTexture: { value: texture }, fvttDetailSettings: { value: settings }, fvttDetailEnabled: enabled });
    if (road) shader.uniforms.fvttRoadControl = { value: control };
    shader.vertexShader = `varying vec3 fvttDetailPosition;\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 fvttDetailLocal = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    fvttDetailLocal = batchingMatrix * fvttDetailLocal;
  #endif
  #ifdef USE_INSTANCING
    fvttDetailLocal = instanceMatrix * fvttDetailLocal;
  #endif
  fvttDetailPosition = (modelMatrix * fvttDetailLocal).xyz;`);
    shader.fragmentShader = `varying vec3 fvttDetailPosition;
uniform sampler2D fvttDetailTexture;
${road ? '#ifndef FVTT_ROAD_CONTROL\n#define FVTT_ROAD_CONTROL\nuniform sampler2D fvttRoadControl;\n#endif' : ''}
uniform vec4 fvttDetailSettings;
uniform float fvttDetailEnabled;
${shader.fragmentShader}`.replace('#include <common>', `#include <common>
vec3 fvttDetailSample(vec2 p) {
  vec3 a = texture2D(fvttDetailTexture, p).rgb;
  ${secondary ? 'vec3 b = texture2D(fvttDetailTexture, vec2(-p.y, p.x) * .731 + vec2(.371, .619)).rgb;\n  return mix(a, b, .38);' : 'return a;'}
}
${road ? streetFinish : ''}
${detailNormal}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // Derivative geometry normal works with flat shading, mirrored transforms
  // and meshes without UVs. Blend projections at corners without UV seams.
  vec3 fvttDetail = vec3(.5);
  if (fvttDetailEnabled > .5) {
  vec3 fvttDetailP = fvttDetailPosition * fvttDetailSettings.x;
  ${road ? `float paving = texture2D(fvttRoadControl, vMapUv).r;
    vec3 soil = texture2D(fvttDetailTexture, fvttDetailP.xz * .81).rgb;
    vec3 stone = texture2D(fvttDetailTexture, fvttDetailP.zx * 2.4).rgb;
    float nearDetail = 1.0 - smoothstep(8.0, 26.0, length(vViewPosition));
    fvttDetail = mix(vec3(.5), mix(soil, stone, paving), nearDetail);
    landWallRoad(diffuseColor.rgb, fvttDetail, vMapUv * vec2(109.728,115.824) - vec2(24.384,42.672),
                 paving, nearDetail, fvttDetailTexture, soil, texture2D(fvttRoadControl, vMapUv, 2.65).b);` :
    ground ? 'fvttDetail = fvttDetailSample(fvttDetailP.xz);' : `
  vec3 fvttDetailGeomNormal = normalize(cross(dFdx(fvttDetailPosition), dFdy(fvttDetailPosition)));
  vec3 fvttDetailWeights = pow(abs(fvttDetailGeomNormal), vec3(4.0));
  fvttDetailWeights /= max(dot(fvttDetailWeights, vec3(1.0)), 1e-6);
  fvttDetail = fvttDetailSample(fvttDetailP.yz) * fvttDetailWeights.x
    + fvttDetailSample(fvttDetailP.xz) * fvttDetailWeights.y
    + fvttDetailSample(fvttDetailP.xy) * fvttDetailWeights.z;`}
  // Attenuate detail that occupies only a handful of screen pixels. Apply
  // the same footprint to albedo, roughness and the height gradient.
  float tileFootprint = max(length(dFdx(fvttDetailP)), length(dFdy(fvttDetailP)));
  fvttDetail = mix(fvttDetail, vec3(.5), smoothstep(.045, .30, tileFootprint));
  diffuseColor.rgb *= 1.0 + (fvttDetail.b - .5) * fvttDetailSettings.w;
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (fvttDetail.g - .5) * fvttDetailSettings.z, .04, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (fvttDetailEnabled > .5) {
    normal = fvttDetailNormal(normal, (fvttDetail.r - .5) * fvttDetailSettings.y);
    vec3 nx = dFdx(normal), ny = dFdy(normal);
    float variance = min(.12, .18 * (dot(nx,nx) + dot(ny,ny)));
    roughnessFactor = min(1., sqrt(roughnessFactor * roughnessFactor + variance));
  }`);
  };
  material.customProgramCacheKey = () => `${previousKey}/fvtt-surface-detail-v2/${secondary}/${ground}/${road}`;
  material.needsUpdate = true;
}

/**
 * Apply reviewed per-asset finishes. Call after scene placement (world grid
 * units), before AO/vision shader bindings. It reads no Foundry documents and
 * creates no occlusion/visibility data. Geometry and original textures are
 * borrowed. dispose() restores originals and frees only our clones and tile.
 * Reverse the order of layered controllers when disposing, then dispose GLB.
 */
export function applySceneMaterialDetails(root, { descriptor, renderer, quality = 'balanced' } = {}) {
  if (!root?.traverse) return { setQuality() {}, dispose() {} };
  if (active.has(root)) return active.get(root);
  const assignments = [], clones = new Map();
  const textures = new Map();
  function grain(kind) {
    if (!textures.has(kind)) textures.set(kind, createDetailTexture({ renderer, quality, kind }));
    return textures.get(kind);
  }
  let disposed = false;
  const enabled = { value: quality === 'economy' ? 0 : 1 };
  const controller = {
    get groundControl() { return textures.get('control'); },
    // Existing shader hooks remain installed so AO/vision chains are intact.
    // Economy bypasses texture reads/normal work. An initially economy root
    // allocates no detail resources; enabling detail on it needs a fresh load.
    setQuality(value) { if (!disposed) enabled.value = value === 'economy' ? 0 : 1; },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const { object, before, after } of assignments) if (object.material === after) object.material = before;
      for (const material of clones.values()) material.dispose();
      for (const texture of textures.values()) texture.dispose();
      assignments.length = 0; clones.clear(); textures.clear();
      active.delete(root);
    }
  };
  try {
    root.traverse(object => {
      if (!object.isMesh || !object.material) return;
      const before = object.material;
      const materials = Array.isArray(before) ? before : [before];
      let changed = false;
      const after = materials.map(source => {
        const profile = profileFor(source, descriptor);
        if (profile?.detail === roadDetail && !textures.has('control')) textures.set('control', createGroundControls());
        if (!profile || (profile.detail && (quality === 'economy' || object.isSkinnedMesh))) return source;
        if (clones.has(source)) { changed = true; return clones.get(source); }
        // The siege profile may layer detail over authored color and tangent
        // normals. Preserve their maps, scales and UVs, and
        // perturb the already evaluated normal after normal_fragment_maps.
        const detail = profile.detail && !source.bumpMap && (profile.detail === roadDetail || (!source.roughnessMap && !source.metalnessMap))
          && (profile.authored || (!source.normalMap && !source.map));
        if (profile.detail && !detail) return source;
        // Existing ORM textures already encode differentiated PBR finishes.
        if (!detail && !profile.skinReadability && !profile.wallStone && (source.roughnessMap || source.metalnessMap)) return source;
        const clone = source.clone();
        clones.set(source, clone);
        clone.onBeforeCompile = source.onBeforeCompile;
        clone.customProgramCacheKey = source.customProgramCacheKey;
        if (Number.isFinite(profile.roughness) && !(profile.skinReadability && source.roughnessMap)) clone.roughness = profile.roughness;
        if (Number.isFinite(profile.metalness)) clone.metalness = profile.metalness;
        if (profile.irisOnlyEye) installIrisOnlyEye(clone);
        if (profile.wallStone) {
          if (!profile.trim) filterWallBevels(clone);
          if (quality !== 'economy') finishMasonry(clone, grain('ground'), enabled, !!profile.trim);
        }
        if (profile.skinReadability) installSkinReadability(clone);
        if (detail) {
          const kind = profile.detail.texture ?? 'stone';
          installDetail(clone, grain(kind), profile.detail, descriptor, quality, enabled, controller.groundControl);
        }
        changed = true;
        return clone;
      });
      if (changed) {
        const assigned = Array.isArray(before) ? after : after[0];
        assignments.push({ object, before, after: assigned });
        object.material = assigned;
      }
    });
    active.set(root, controller);
    return controller;
  } catch (error) {
    controller.dispose();
    throw error;
  }
}
