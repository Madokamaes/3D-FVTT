import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, Points, ShaderMaterial, Vector3, Vector4 } from "three";
import { constantinopleHearth, constantinopleWatchFires } from "./city-atmosphere.js";

const budgets = { high: 768, balanced: 480, economy: 192 };
const noRaycast = () => {};
const limit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const shoreDepths = [0, 24, 45, 63, 79, 94, 120, 150, 183, 210, 240, 270, 300, 312, 340, 370];
const banks = [
  [-84, -75.66, -73, -79.88, -85.44, -93.15, -105.32, -114.79, -115.21, -110.49, -101.74, -96, -77.29, -71.57, -56.37, -39.68],
  [174, 180.61, 184, 189.90, 197.34, 202.26, 218.86, 232.41, 240.86, 244.36, 243.78, 235, 229.21, 225.76, 216.14, 202.80]
];
// The ribbon follows the surveyed Golden Horn and Marmara banks, toward open water on both sides.
const constantinopleShore = banks.map((xs, i) => ({
  points: xs.map((x, j) => [x, -shoreDepths[j]]), waterSide: i === 0 ? -1 : 1
}));

function makeMotes(uniforms) {
  const seeds = new Float32Array(budgets.high * 3);
  for (let i = 0; i < budgets.high; i++) {
    // Interleave dust, embers, smoke and fireflies so every draw budget retains each population.
    seeds.set([i + 1, i % 12, (i * .61803398875) % 1], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(seeds, 3));
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uMoteTime, uPixelScale;
      uniform vec4 uMoteWeights, uMeadowBounds;
      uniform vec3 uFires[3];
      varying vec3 vMoteColor;
      varying float vMoteAlpha, vMoteKind, vMoteSeed;
      float moteHash(float n) { return fract(sin(n * 127.13) * 43758.5453); }
      void main() {
        float seed = position.x;
        float kind = position.y;
        float t = uMoteTime;
        vec3 random = vec3(moteHash(seed), moteHash(seed + 431.0), position.z);
        vec3 world;
        float alpha, radius;
        if (kind < 4.0) {
          vec3 center = vec3(cameraPosition.x, max(1.4, cameraPosition.y * .44), cameraPosition.z);
          vec3 span = vec3(26.0, clamp(cameraPosition.y * .64 + 4.0, 5.0, 21.0), 26.0);
          vec3 drift = vec3(t * .095, t * .034, t * .060) + .34 * sin(t * .36 + seed + vec3(0.0, 2.0, 3.0));
          vec3 wrapped = mod(random * span + drift - center, span) / span;
          world = center + (wrapped - .5) * span;
          vec3 edge = abs(wrapped - .5);
          alpha = (.25 + .32 * random.y) * uMoteWeights.x * (1.0 - smoothstep(.33, .49, max(edge.y, max(edge.x, edge.z))));
          radius = mix(.012, .038, random.x);
          vMoteColor = vec3(1.0, .76, .38);
          vMoteKind = 0.0;
        } else if (kind < 8.0) {
          bool smoke = kind >= 6.0;
          // Two thirds of the sparks rise from the camp hearth. The rest mark the watch fires.
          int fire = random.x < .67 ? 0 : random.x < .84 ? 1 : 2;
          float life = fract(random.z + t * (smoke ? .087 : .28) * mix(.71, 1.16, random.y));
          float spiral = seed + life * (smoke ? 2.15 : 7.2);
          float spread = smoke ? .16 + .9 * life : .10 + .39 * life;
          vec2 trail = spread * vec2(sin(spiral), cos(spiral)) + vec2(.92, .42) * life * life * (smoke ? 2.8 : 1.4);
          world = uFires[fire] + vec3(trail.x, life * (smoke ? 5.1 : 2.8), trail.y);
          alpha = smoothstep(0.0, .12, life) * (1.0 - smoothstep(.44, 1.0, life)) * uMoteWeights.y;
          radius = smoke ? mix(.16, .72, life) : mix(.026, .056, random.y);
          vMoteColor = smoke ? mix(vec3(.29, .21, .17), vec3(.23, .27, .32), life) : vec3(3.55, 1.03, .16);
          alpha *= smoke ? .16 : .87;
          vMoteKind = smoke ? 1.0 : 0.0;
        } else {
          vec2 span = vec2(26.0, 28.0);
          vec2 wrapped = mod(random.xz * span + vec2(t * .03, t * .046) - cameraPosition.xz, span) / span;
          vec2 p = cameraPosition.xz + (wrapped - .5) * span + .66 * sin(vec2(t * .54, t * .63) + seed);
          float meadow = smoothstep(0.0, 2.0, min(p.x - uMeadowBounds.x, p.y - uMeadowBounds.y))
            * smoothstep(0.0, 2.0, min(uMeadowBounds.z - p.x, uMeadowBounds.w - p.y));
          world = vec3(p.x, .42 + random.y * 1.85 + .22 * sin(t * 1.18 + seed), p.y);
          float blink = pow(.5 + .5 * sin(t * mix(1.15, 2.9, random.x) + seed * 2.43), 3.0);
          alpha = uMoteWeights.z * meadow * (.045 + .83 * blink)
            * (1.0 - smoothstep(.34, .49, max(abs(wrapped.x - .5), abs(wrapped.y - .5))));
          radius = mix(.035, .075, random.x);
          vMoteColor = vec3(1.5, 1.51, .34);
          vMoteKind = 0.0;
        }
        vec4 eye = viewMatrix * vec4(world, 1.0);
        float depth = -eye.z;
        vMoteAlpha = alpha * smoothstep(.65, 2.5, depth) * (1.0 - smoothstep(47.0, 115.0, depth));
        vMoteSeed = seed;
        gl_Position = projectionMatrix * eye;
        if (vMoteAlpha < .001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = clamp(radius * 940.0 * uPixelScale / max(depth, 1.0), 2.2 * uPixelScale, 72.0 * uPixelScale);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform float uHdrOutput;
      varying vec3 vMoteColor;
      varying float vMoteAlpha, vMoteKind, vMoteSeed;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = (gl_PointCoord - .5) * 2.0;
        float r = length(p);
        float falloff = exp(-6.5 * r * r) * (1.0 - smoothstep(.65, 1.0, r));
        float smoke = 1.0 - smoothstep(.12, 1.0, r + .09 * sin(dot(p, vec2(11.0, 8.0)) + vMoteSeed));
        float alpha = mix(falloff, smoke * smoke, vMoteKind) * vMoteAlpha;
        if (alpha < .002) discard;
        gl_FragColor = vec4(vMoteColor, alpha);
        if (uHdrOutput < .5) {
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      }`
  });
  const points = new Points(geometry, material);
  points.name = "Day dust, camp motes and fireflies";
  points.frustumCulled = false;
  points.raycast = noRaycast;
  return points;
}

function makeSeaMist(uniforms, shores, waterHeight) {
  const positions = [], uv = [], indices = [];
  for (const { points, waterSide } of shores) {
    for (const height of [.52, 1.06, 1.36]) {
      const start = positions.length / 3;
      for (const [i, [x, z]] of points.entries()) {
        const outer = (22 + 4 * Math.sin(i * .68 + height)) * waterSide;
        positions.push(x + 2 * waterSide, waterHeight + height, z, x + outer, waterHeight + height, z);
        const along = i / (points.length - 1);
        uv.push(0, along, 1, along);
        if (i > 0) {
          const prev = start + (i - 1) * 2;
          indices.push(prev, prev + 2, prev + 1, prev + 1, prev + 2, prev + 3);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const material = new ShaderMaterial({
    uniforms, side: DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vMistWorld;
      varying vec2 vRibbon;
      void main() {
        vRibbon = uv;
        vMistWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      uniform float uMoteTime, uHdrOutput;
      uniform vec4 uMoteWeights;
      varying vec3 vMistWorld;
      varying vec2 vRibbon;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vMistWorld.xz * vec2(.086, .058) - uMoteTime * vec2(.022, .027);
        float layer = sin(p.x + p.y + .83 * sin(p.y * 1.8 + vMistWorld.y * 3.1));
        layer += .38 * sin(dot(p, vec2(2.95, -.83)) + vMistWorld.y * 4.9);
        float shore = smoothstep(0.0, .23, vRibbon.x) * (1.0 - smoothstep(.52, 1.0, vRibbon.x));
        shore *= smoothstep(0.0, .065, vRibbon.y) * (1.0 - smoothstep(.88, 1.0, vRibbon.y));
        float d = length(cameraPosition - vMistWorld);
        float fade = smoothstep(3.0, 20.0, d) * (1.0 - smoothstep(355.0, 560.0, d));
        float opacity = shore * fade * (.024 + .081 * smoothstep(-.2, 1.0, layer)) * uMoteWeights.w;
        gl_FragColor = vec4(.18, .245, .31, opacity);
        if (uHdrOutput < .5) {
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "Shoreline sea mist";
  mesh.raycast = noRaycast;
  return mesh;
}

export class AmbientMotesController {
  constructor(scene, { isConstantinople = true, enabled = true, quality = "balanced",
    motesEnabled = enabled, seaMistEnabled = enabled, cityOffset: [dx,dz] = [0,0],
    fireAnchors = isConstantinople ? [constantinopleHearth, ...constantinopleWatchFires] : [[0, 0, 0]],
    meadowBounds = isConstantinople ? [-13, 32, 84, 87] : [-1e4, -1e4, 1e4, 1e4],
    shores = isConstantinople ? constantinopleShore : [], waterHeight = -3.20 } = {}) {
    this.motesEnabled = motesEnabled;
    this.seaMistEnabled = seaMistEnabled;
    this.group = new Group();
    this.group.name = "Ambient motes";
    this.group.visible = false;
    this.uniforms = {
      uMoteTime: { value: 0 }, uMoteWeights: { value: new Vector4(0, 0, 0, 0) }, uHdrOutput: { value: 0 },
      uPixelScale: { value: 1 },
      uMeadowBounds: { value: new Vector4(...meadowBounds) },
      uFires: { value: Array.from({ length: 3 }, (_, i) => new Vector3(...(fireAnchors[i] ?? fireAnchors[0] ?? [0, 0, 0]))) }
    };
    this.uniforms.uMeadowBounds.value.add(new Vector4(dx,dz,dx,dz));
    for (const point of this.uniforms.uFires.value) { point.x+=dx; point.z+=dz; }
    this.motes = makeMotes(this.uniforms);
    this.motes.visible = false;
    this.group.add(this.motes);
    if (shores.length) {
      this.mist = makeSeaMist(this.uniforms, shores, waterHeight);
      this.mist.position.set(dx,0,dz);
      this.mist.visible = false;
      this.group.add(this.mist);
    }
    this.motes.geometry.setDrawRange(0, budgets[quality] ?? budgets.balanced);
    this.quality = quality;
    scene.add(this.group);
  }

  update(elapsedSeconds, { weather, timeOfDay, dusk = 0, night = Number(timeOfDay === "night"),
    overcast = Number(weather === "overcast"), rain, restricted = true,
    enabled, motesEnabled = enabled === undefined ? this.motesEnabled : enabled,
    seaMistEnabled = enabled === undefined ? this.seaMistEnabled : enabled,
    quality = this.quality, hdrOutput = 0, pixelRatio = 1, viewportHeight } = {}) {
    if (!this.group) return;
    const startMotes = motesEnabled && !this.motesEnabled;
    const startMist = seaMistEnabled === true && this.seaMistEnabled !== true;
    this.motesEnabled = motesEnabled;
    this.seaMistEnabled = seaMistEnabled;
    this.uniforms.uHdrOutput.value = Number(hdrOutput === true || hdrOutput === 1);
    if (quality !== this.quality) {
      this.quality = quality;
      this.motes.geometry.setDrawRange(0, budgets[quality] ?? budgets.balanced);
    }
    const weights = this.uniforms.uMoteWeights.value;
    if (restricted !== false || (!motesEnabled && seaMistEnabled !== true)) {
      this.group.visible = false;
      this.motes.visible = false;
      if (this.mist) this.mist.visible = false;
      this.lastTime = undefined;
      weights.set(0, 0, 0, 0);
      return;
    }
    const time = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
    const wet = limit(Number(rain ?? (weather === "rain" || weather === "rainy" || weather === "storm")));
    const blend = this.lastTime === undefined || time < this.lastTime ? 1 : -Math.expm1(-3.7 * (time - this.lastTime));
    this.lastTime = time;
    this.uniforms.uMoteTime.value = time;
    const dpr = Number.isFinite(pixelRatio) ? pixelRatio : 1;
    const heightScale = Number.isFinite(viewportHeight) ? viewportHeight / 900 : 1;
    this.uniforms.uPixelScale.value = Math.min(2.5, Math.max(1, dpr, heightScale));
    const duskWeight = limit(dusk), nightWeight = limit(night), cloud = limit(overcast);
    const day = 1 - Math.max(duskWeight, nightWeight);
    const dry = 1 - wet;
    if (motesEnabled) {
      const mix = startMotes ? 1 : blend;
      weights.x += (dry * day * (1 - cloud) ** 2 - weights.x) * mix;
      weights.y += (dry * Math.max(duskWeight, nightWeight * .55) - weights.y) * mix;
      weights.z += (dry * nightWeight ** 2 - weights.z) * mix;
    } else weights.x = weights.y = weights.z = 0;
    if (this.mist && seaMistEnabled === true) {
      const coastalFog = limit(dry * (.38 + .28 * cloud + .24 * duskWeight + .32 * nightWeight ** 2
        - .37 * day * (1 - cloud)));
      weights.w += (coastalFog - weights.w) * (startMist ? 1 : blend);
    } else weights.w = 0;
    this.motes.visible = Math.max(weights.x, weights.y, weights.z) > .008;
    if (this.mist) this.mist.visible = weights.w > .008;
    this.group.visible = this.motes.visible || this.mist?.visible === true;
  }

  dispose() {
    if (!this.group) return;
    this.group.removeFromParent();
    for (const mesh of this.group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
    this.group = this.motes = this.mist = null;
  }
}
