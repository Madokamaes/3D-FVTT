import {
  AdditiveBlending, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, MeshStandardMaterial, Object3D, PlaneGeometry, Points, PropertyBinding, ShaderMaterial, Vector2
} from "three";
import { MaterialBindings } from "./camera-occlusion-fade.js";
import { windField } from "./vegetation.js";

const cityWind = windField.replaceAll("fieldPhase", "uCityFieldPhase")
  .replaceAll("fieldWind", "cityWindAt").replaceAll("breeze", "cityBreeze");

// Coordinates here are in the authored metre prototypes. The halyard and
// crossbar carry zero weight. The fold normal follows the moving surface.
function animateWeave(shader,uniforms,kind) {
  Object.assign(shader.uniforms,uniforms);
  const weight=kind==="ensign" ? "uv.x" : kind==="laundry" ?
    "smoothstep(.02,.75,-position.y/1.524-.212*(1.-pow(abs(position.x)/2.5908,2.)))" :
    "smoothstep(.08,.37,-position.y/1.524)";
  const travel=kind==="ensign" ? ".62" : kind==="laundry" ? ".28" : ".11";
  shader.vertexShader=cityWind+"\nuniform float uCityAllowed;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>",`#include <begin_vertex>
      vec4 weave=vec4(position,1.);
      #ifdef USE_INSTANCING
        weave=instanceMatrix*weave;
      #endif
      vec3 at=(modelMatrix*weave).xyz;
      float freeEnd=${weight};
      float wind=cityWindAt(at.xz);
      float phase=at.x*2.8+at.y*1.35+at.z*1.17-uCityFieldPhase*32.;
      float billow=.74*sin(phase)+.26*cos(phase*1.84375-.79*at.x);
      float lift=uCityAllowed*freeEnd*${travel};
      transformed.z+=lift*(.43*wind+(.43+.31*wind)*billow);
      transformed.x+=lift*.21*sin(phase*.625+at.z);
      transformed.y+=lift*(.11+.16*wind+.20*cos(phase));
    `);
  shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`
    #include <normal_fragment_maps>
    vec3 clothNormal=cross(dFdx(vViewPosition),dFdy(vViewPosition));
    normal=normalize(normal+.47*clothNormal*inversesqrt(max(1e-18,dot(clothNormal,clothNormal))));
  `);
}

// Board cells, matching the city generator's (x, height, -depth) export and the board's 1.524 m cells.
export const constantinopleHearth = Object.freeze([45.20, .25, 42.50]);
const rampartFires = [
  [-23.21, 6.07, 30.37], [95.21, 10.55, 29.99], [-51.21, 7.81, 32.25], [123.21, 9.34, 31.57],
  [-23.21, 8.49, 60.37], [95.21, 8.94, 59.99], [-51.21, 12.44, 62.25], [123.21, 8.13, 61.57],
  [-79.21, 11.17, 38.20], [151.21, 10.15, 36.57], [151.21, 8.68, 66.57]
];
export const constantinopleWatchFires = Object.freeze(rampartFires.slice(0, 2).map(p => Object.freeze(p.slice())));
const harbourLights = [[-98.00, 1.97, -92.50], [-120.06, 1.97, -181.50], [-76.42, 1.97, -310.50]];
const standards = [
  [-3.63, 5.19, 29.41], [75.77, 5.46, 26.71], [-11.50, 5.64, 30.14], [83.89, 7.64, 27.33],
  [-19.57, 5.87, 31.35], [91.83, 9.86, 28.34], [-3.63, 5.17, 59.41], [75.77, 5.33, 56.71],
  [28.05, 0, 44.75], [43.55, 0, 39.10], [16.95, 0, 48.10], [56.80, 0, 40.65]
];
const campCanvas = [
  [12.72, 34.56, 1.77, 1.77], [12.19, 41.39, 1.90, 1.90], [13.11, 48.47, 1.71, 1.71],
  [24.27, 43.68, 2.13, 2.13], [59.04, 35.55, 1.64, 1.64], [58.06, 42.44, 1.84, 1.84],
  [51.17, 51.23, 2.49, 1.54], [18.62, 52.93, 1.80, 1.18]
];

const limit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const noRaycast = () => {};

const spatialHash = `
float cityHash(vec3 p) {
  p = fract(p * vec3(.1031, .11369, .13787));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}`;

const campLamps = `
  float tentLamp(vec2 offset) { return 1.0 - smoothstep(.08, 1.21, dot(offset, offset)); }
  uniform vec2 uCampOffset;
  float campLamp(vec2 p) {
    p -= uCampOffset;
    float light = 0.0;
    ${campCanvas.map(([x, z, rx, rz]) => `light = max(light, tentLamp((p - vec2(${x}, ${z})) / vec2(${rx}, ${rz})));`).join("\n")}
    return light;
  }`;

const windowGrid = `
  vec2 facade = vec2(abs(wallNormal.x) > abs(wallNormal.z) ? vCityWorld.z : vCityWorld.x, vCityWorld.y);
  vec2 cell = facade / vec2(1.38, 1.62);
  cell.x += .27 * mod(floor(cell.y), 2.0);
  vec2 bay = floor(cell);
  float wall = abs(wallNormal.x) > abs(wallNormal.z) ? vCityWorld.x : vCityWorld.z;
  vec3 key = vec3(bay, floor(wall * 1.6));
  vec2 p = fract(cell) - vec2(.5, .54);
  float halfWidth = mix(.12, .20, cityHash(key + 13.0));
  float top = .19;
  if (cityHash(key + 4.0) < .65) top = .12 + sqrt(max(0.0, 1.0 - pow(abs(p.x) / halfWidth, 2.0))) * .13;
  float aa = clamp(max(fwidth(cell.x), fwidth(cell.y)) * .5, .004, .17);
  float windowShape = (1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(p.x)))
    * smoothstep(-.21 - aa, -.21 + aa, p.y) * (1.0 - smoothstep(top - aa, top + aa, p.y));
  float bars = smoothstep(.012 - aa, .025 + aa, abs(p.x)) * smoothstep(.010 - aa, .025 + aa, abs(p.y - .025));
  float pane = windowShape * mix(.43, 1.0, bars);
  vec3 district = floor(vCityWorld / vec3(23.0, 80.0, 23.0));
`;

// The peninsula's 4 × 2 facade atlas already paints these lintels, jambs and casements.
const atlasWindows = `
  vec2 tile = vMapUv * vec2(4.0, 2.0);
  vec2 px = fract(tile) * vec2(256.0, 512.0);
  float bay = floor(tile.x) + 4.0 * floor(tile.y);
  float column = clamp(floor((px.x - 7.0) / 80.0), 0.0, 2.0);
  float row = clamp(floor((px.y + 25.0) / 158.0), 0.0, 2.0);
  float centerX = column < .5 ? 47.0 : column < 1.5 ? 126.0 : 208.0;
  float top = row < .5 ? 54.0 : row < 1.5 ? 213.0 : 369.0;
  vec2 p = px - vec2(centerX, top);
  float halfWidth = mod(bay, 3.0) < .5 ? 22.0 : 17.0;
  float radius = mod(bay, 2.0) < .5 ? 2.0 : 7.0;
  vec2 arch = vec2(max(abs(p.x) - halfWidth + radius, 0.0), max(radius - p.y, 0.0));
  float aa = clamp(max(fwidth(px.x), fwidth(px.y)) * .55, .55, 12.0);
  float pane = (1.0 - smoothstep(radius - aa, radius + aa, length(arch)))
    * (1.0 - smoothstep(58.0 - aa, 58.0 + aa, p.y));
  pane *= mix(.34, 1.0, smoothstep(.8, 2.8 + aa, min(abs(p.x), abs(p.y - 30.0))));
  if (row > 1.5 && column > .5 && column < 1.5) pane = 0.0;
  // Project the center of this painted pane to world space so its seed is constant across the face.
  mat2 pxGradient = mat2(dFdx(tile), dFdy(tile));
  pxGradient[0] *= vec2(256.0, 512.0);
  pxGradient[1] *= vec2(256.0, 512.0);
  vec3 worldDx = dFdx(vCityWorld), worldDy = dFdy(vCityWorld);
  vec3 windowCenter = vCityWorld;
  if (abs(determinant(pxGradient)) > 1e-7) {
    vec2 delta = inverse(pxGradient) * (vec2(0.0, 29.0) - p);
    windowCenter += worldDx * delta.x + worldDy * delta.y;
  }
  vec3 key = floor(windowCenter * 2.0 + .23) + vec3(column * 3.0, row * 5.0, bay * 7.0);
  vec3 district = floor(windowCenter / vec3(23.0, 80.0, 23.0));
`;

function patchMaterial(source, kind, uniforms, facadeAtlas) {
  const material = source.clone();
  const previous = source.onBeforeCompile;
  const cacheKey = source.customProgramCacheKey;
  material.customProgramCacheKey = () => `${cacheKey.call(source)}/city/${kind}/${facadeAtlas}`;
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const cloth = kind !== "windows";
    shader.vertexShader = "varying vec3 vCityWorld;\n" + (cloth ? cityWind + `
      uniform float uCityAllowed;
      varying float vClothPressure;
    ` : "") + shader.vertexShader;
    if (cloth) shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
      vec3 clothWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      float clothWind = cityWindAt(clothWorld.xz);
      float clothTension = ${kind === "camp" ? "smoothstep(.20, 1.10, clothWorld.y) * (1.0 - smoothstep(1.25, 2.25, clothWorld.y))" : ".66"};
      float clothWave = sin(dot(clothWorld, vec3(1.2, 2.7, .96)) - uCityFieldPhase * 19.0);
      vClothPressure = .30 * clothWave + .70 * clothWind;
      float clothOffset = uCityAllowed * clothTension * (.060 * vClothPressure + .019 * clothWave);
      if (clothOffset != 0.0) {
        transformed += inverse(mat3(modelMatrix)) * (vec3(cityBreeze.x, .71, cityBreeze.y) * clothOffset);
      }
      #include <project_vertex>`);
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
      #include <project_vertex>
      vec4 cityPosition = vec4(transformed, 1.0);
      #ifdef USE_BATCHING
        cityPosition = batchingMatrix * cityPosition;
      #endif
      #ifdef USE_INSTANCING
        cityPosition = instanceMatrix * cityPosition;
      #endif
      vCityWorld = (modelMatrix * cityPosition).xyz;`);
    shader.fragmentShader = `
      varying vec3 vCityWorld;
      uniform float uCityGlow, uCityTime;
      ${spatialHash}
      ` + (cloth ? "varying float vClothPressure;\n" : "") + (kind === "camp" ? campLamps + "\n" : "") + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      if (uCityGlow > 0.0) {
        ${cloth ? `
          vec2 clothCell = vCityWorld.xz / 3.2;
          vec2 clothCenter = fract(clothCell) - .5;
          float clothLamp = ${kind === "camp" ? "campLamp(vCityWorld.xz)" : "1.0 - smoothstep(.03, .58, length(clothCenter))"};
          float clothHeight = ${kind === "camp" ? "smoothstep(.22, .98, vCityWorld.y) * (1.0 - smoothstep(1.45, 2.5, vCityWorld.y))" : "smoothstep(-1.7, 1.5, vCityWorld.y)"};
          float clothBreath = .94 + .04 * sin(uCityTime * 1.65 + dot(floor(clothCell), vec2(2.6, 4.3))) + .035 * vClothPressure;
          totalEmissiveRadiance += uCityGlow * clothLamp * clothHeight * clothBreath * vec3(.63, .26, .074);
        ` : `
          vec3 wallNormal = normalize(cross(dFdx(vCityWorld), dFdy(vCityWorld)));
          ${facadeAtlas ? atlasWindows : windowGrid}
          float occupied = step(cityHash(key), mix(.25, .51, cityHash(district)));
          float warmth = cityHash(key + 7.23);
          float phase = cityHash(key + 19.4) * 6.28319;
          float flicker = .976 + .017 * sin(uCityTime * mix(1.4, 2.8, warmth) + phase)
            + .007 * sin(uCityTime * 6.15 + phase * 3.0);
          vec3 lamp = mix(vec3(1.34, .63, .23), vec3(1.65, 1.03, .37), warmth);
          if (abs(wallNormal.y) < .45) totalEmissiveRadiance += lamp * (uCityGlow * pane * occupied * flicker);
        `}
      }`);
  };
  return material;
}

function createBeacons(uniforms) {
  const positions = [...rampartFires.map(([x, y, z]) => [x, y + .47, z]), ...harbourLights];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions.flat(), 3));
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying float vBeaconDepth, vBeaconSeed;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * eye;
        vBeaconDepth = -eye.z;
        vBeaconSeed = dot(position, vec3(.137, .875, .21));
        gl_PointSize = clamp(580.0 / max(vBeaconDepth, 1.0), 4.0, 29.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform float uCityGlow, uCityTime;
      varying float vBeaconDepth, vBeaconSeed;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = (gl_PointCoord - .5) * vec2(2.35, 2.0);
        float r = length(p);
        float core = 1.0 - smoothstep(.05, .4, r);
        float halo = exp(-4.5 * r) * (1.0 - smoothstep(.55, .98, r));
        float pulse = .89 + .07 * sin(uCityTime * 4.1 + vBeaconSeed) + .04 * sin(uCityTime * 7.3 + vBeaconSeed * 2.2);
        float visibility = uCityGlow * (1.0 - smoothstep(280.0, 650.0, vBeaconDepth));
        gl_FragColor = vec4(mix(vec3(2.8, .55, .065), vec3(3.5, 1.65, .48), core), (core + halo * .4) * visibility * pulse);
        #include <colorspace_fragment>
      }`
  });
  const beacons = new Points(geometry, material);
  beacons.name = "Rampart fires and harbour lights";
  beacons.raycast = noRaycast;
  return beacons;
}

function createStandards(uniforms) {
  const cloth = new MeshStandardMaterial({ color: 0xffffff, side: DoubleSide, roughness: .92 });
  cloth.onBeforeCompile = shader => {
    shader.uniforms.uCityFieldPhase = uniforms.uCityFieldPhase;
    shader.vertexShader = cityWind + "\nvarying vec2 vPennant; varying float vPennantFold;\n"
      + shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vPennant = uv;
        vec3 pole = (modelMatrix * instanceMatrix[3]).xyz;
        float gust = cityWindAt(pole.xz);
        float phase = uCityFieldPhase * 23.0 - uv.x * 8.0 + pole.x * .17 + pole.z * .12;
        float flex = pow(uv.x, 1.35);
        transformed.z += flex * (.17 * sin(phase) + .18 * gust + .07 * sin(phase * 2.0 + uv.y * 4.0));
        transformed.y += flex * (.075 * sin(phase - 1.4) + .08 * gust - .08);
        vPennantFold = .84 + .17 * cos(phase) + .095 * cos(phase * 2.0 + uv.y * 4.0);`);
    shader.fragmentShader = "varying vec2 vPennant; varying float vPennantFold;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      float swallowtail = .70 + .60 * abs(vPennant.y - .5);
      if (vPennant.x > swallowtail) discard;
      float trim = min(min(vPennant.y, 1.0 - vPennant.y), min((swallowtail - vPennant.x) * 1.9, vPennant.x * 1.9));
      float hem = 1.0 - smoothstep(.035, .062, trim);
      diffuseColor.rgb = mix(vec3(.235, .023, .028), vec3(.39, .242, .075), hem) * vPennantFold;`);
  };
  const flags = new InstancedMesh(new PlaneGeometry(2.2, .83, 16, 6).translate(1.12, -.52, 0), cloth, standards.length);
  const poles = new InstancedMesh(new CylinderGeometry(.027, .042, 1, 6), new MeshStandardMaterial({ color: 0x59402a, roughness: .94 }), standards.length);
  flags.name = "Swallowtail standards";
  poles.name = "Wooden standard poles";
  flags.raycast = poles.raycast = noRaycast;
  // Instance bounds exclude cloth displacement and are unnecessary for these sparse shared batches.
  flags.frustumCulled = poles.frustumCulled = false;
  const placement = new Object3D();
  for (const [i, [x, y, z]] of standards.entries()) {
    const height = i < 8 ? 2.0 + (i % 3) * .12 : 2.6;
    placement.position.set(x, y + height, z);
    placement.rotation.y = -.44 + .14 * Math.sin(i * 2.4);
    placement.updateMatrix();
    flags.setMatrixAt(i, placement.matrix);
    placement.position.y = y + height * .5 - .02;
    placement.scale.y = height;
    placement.updateMatrix();
    poles.setMatrixAt(i, placement.matrix);
    placement.scale.y = 1;
  }
  return { flags, poles };
}

export class CityAtmosphereController {
  constructor() {
    this.uniforms = { uCampOffset: { value: new Vector2() }, uCityGlow: { value: 0 }, uCityTime: { value: 0 }, uCityAllowed: { value: 0 }, uCityFieldPhase: { value: 0 } };
    this.bindings = new Map();
  }

  attach(root, { isConstantinople = false, quality = "balanced" } = {}) {
    if (this.root !== root || this.isConstantinople !== isConstantinople) this.detach(this.root);
    if (!root) return this;
    this.root = root;
    this.isConstantinople = isConstantinople;
    this.bind(root, isConstantinople);
    if (isConstantinople && !this.decorations) {
      this.decorations = new Group();
      this.decorations.name = "Constantinople atmosphere";
      this.decorations.visible = false;
      this.beacons = createBeacons(this.uniforms);
      Object.assign(this, createStandards(this.uniforms));
      this.decorations.add(this.flags, this.poles, this.beacons);
      root.add(this.decorations);
    }
    this.setQuality(quality);
    return this;
  }

  attachBoard(root, { isConstantinople = false, cityOffset = [0,0] } = {}) {
    this.uniforms.uCampOffset.value.fromArray(cityOffset);
    return this.bind(root, isConstantinople, true);
  }

  bind(root, isConstantinople, board = false) {
    if (!root || this.bindings.has(root)) return () => {};
    const binding = { patches: new Map(), placements: new Map(), weave: new MaterialBindings() };
    const { patches, placements } = binding;
    this.bindings.set(root, binding);
    root.traverse(node => {
      if (!node.isMesh || !node.material) return;
      const original = node.material;
      if (board && isConstantinople && original.isMeshStandardMaterial) {
        const weave = original.name?.startsWith("Ottoman ensign ") ? "ensign"
          : node.name === "Street_Washline" ? "laundry" : node.name === "Street_Valance" ? "awning" : null;
        if (weave) binding.weave.add(original, "street-cloth/" + weave, s => animateWeave(s, this.uniforms, weave));
      }
      const sources = Array.isArray(original) ? original : [original];
      const materials = sources.map(source => {
        const campCloth = isConstantinople && /^Library \/ rough_linen tinted(?:\.\d+)?$/.test(source?.name)
          && PropertyBinding.sanitizeNodeName(node.name).startsWith(PropertyBinding.sanitizeNodeName(`Garrison ${source.name}`));
        const kind = campCloth ? "camp" : board ? null
          : source?.name === "HouseFronts" ? "windows" : source?.name === "Canvas" ? "canvas" : null;
        if (!kind || !source.isMeshStandardMaterial) return source;
        let variants = patches.get(source);
        if (!variants) patches.set(source, variants = new Map());
        if (!variants.has(kind)) variants.set(kind, patchMaterial(source, kind, this.uniforms, Boolean(isConstantinople && kind === "windows" && source.map)));
        return variants.get(kind);
      });
      if (materials.some((material, index) => material !== sources[index])) {
        const replacement = Array.isArray(original) ? materials : materials[0];
        node.material = replacement;
        placements.set(node, { original, replacement });
      }
    });
    return () => { if (this.bindings.get(root) === binding) this.detach(root); };
  }

  setQuality(quality) {
    this.quality = quality;
    if (!this.decorations) return;
    this.poles.count = this.flags.count = quality === "economy" ? 10 : standards.length;
  }

  update(elapsedSeconds, { dusk = 0, night = 0, overcast = 0, windPhase = 0, restricted = true, quality = this.quality } = {}) {
    if (!this.bindings.size) return;
    const allowed = restricted === false;
    const transition = limit((limit(dusk) * .7 + limit(night) - .15) / .70);
    this.uniforms.uCityGlow.value = allowed ? transition * transition * (3 - 2 * transition) * (1 - .13 * limit(overcast)) : 0;
    this.uniforms.uCityAllowed.value = Number(allowed);
    this.uniforms.uCityFieldPhase.value = Number.isFinite(windPhase) ? windPhase : 0;
    this.uniforms.uCityTime.value = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
    if (quality !== this.quality) this.setQuality(quality);
    if (this.decorations) {
      this.decorations.visible = allowed;
      this.beacons.visible = this.uniforms.uCityGlow.value > 0;
    }
  }

  detach(root) {
    const binding = this.bindings.get(root);
    if (!binding) return;
    binding.weave.dispose();
    this.bindings.delete(root);
    for (const [node, { original, replacement }] of binding.placements) {
      if (node.material === replacement) node.material = original;
    }
    for (const variants of binding.patches.values()) for (const material of variants.values()) material.dispose();
    if (!this.bindings.size) this.uniforms.uCityGlow.value = this.uniforms.uCityAllowed.value = 0;
    if (root !== this.root) return;
    if (this.decorations) {
      this.decorations.removeFromParent();
      for (const mesh of this.decorations.children) {
        mesh.dispose?.();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      this.decorations.clear();
      this.decorations = this.flags = this.poles = this.beacons = null;
    }
    this.root = null;
  }

  dispose() {
    for (const root of this.bindings.keys()) this.detach(root);
    this.uniforms.uCityGlow.value = this.uniforms.uCityAllowed.value = 0;
  }
}
