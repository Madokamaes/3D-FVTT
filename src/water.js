import { BufferAttribute, Color, ShaderMaterial, Vector2, Vector3 } from "three";
import { livingSeaFragment, livingSeaVertex } from "./water-shaders.js";
import { createFlightWake } from "./flight-wake.js";

export { SHORE_SEA_LEVEL, SHORE_WAVE_GLSL } from "./water-shaders.js";

// The shore can face in any direction. Recover the downhill direction of the
// baked distance field once per geometry, including on the opposite bank.
function* shoreDirectionBatches(geometry) {
  if (geometry.hasAttribute("shoreDirection")) return;
  const { position, uv } = geometry.attributes;
  if (!uv || !position) return;
  const index = geometry.index;
  const count = index?.count ?? position.count;
  const sum = new Float32Array(position.count * 2);
  for (let i = 0; i + 2 < count; i += 3) {
    if (i && i % (3 * 128) === 0) yield;
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    const u = uv.getX(a), du = uv.getX(b) - u, dv = uv.getX(c) - u;
    if (du === 0 && dv === 0) continue;
    const x = position.getX(a), z = position.getZ(a);
    const bx = position.getX(b) - x, bz = position.getZ(b) - z;
    const cx = position.getX(c) - x, cz = position.getZ(c) - z;
    const sign = Math.sign(bx * cz - cx * bz);
    const gx = sign * (dv * bz - du * cz), gz = sign * (du * cx - dv * bx);
    sum[2 * a] += gx; sum[2 * a + 1] += gz;
    sum[2 * b] += gx; sum[2 * b + 1] += gz;
    sum[2 * c] += gx; sum[2 * c + 1] += gz;
  }
  const packed = new Int8Array(sum.length);
  for (let i = 0; i < sum.length; i += 2) {
    if (i && i % 512 === 0) yield;
    const length = Math.hypot(sum[i], sum[i + 1]);
    if (length > 0) {
      packed[i] = Math.round(127 * sum[i] / length);
      packed[i + 1] = Math.round(127 * sum[i + 1] / length);
    }
  }
  geometry.setAttribute("shoreDirection", new BufferAttribute(packed, 2, true));
}

// Synchronous entry for offline geometry preparation.
export function prepareShoreDirection(geometry) {
  const batches = shoreDirectionBatches(geometry);
  while (!batches.next().done) { /* Drain the same batches used by the renderer. */ }
}

function scheduleShoreDirection(geometry, material, mesh, scene, finished) {
  const batches = shoreDirectionBatches(geometry);
  const useFrame = typeof requestAnimationFrame === "function";
  let handle;
  function cancel() {
    if (useFrame) cancelAnimationFrame(handle);
    else clearTimeout(handle);
    geometry.removeEventListener("dispose", cancel);
    material.removeEventListener("dispose", cancel);
    mesh?.removeEventListener("removed", cancel);
    finished();
  }
  function schedule() {
    handle = useFrame ? requestAnimationFrame(run) : setTimeout(run, 0);
  }
  function run() {
    let ancestor = mesh;
    while (ancestor && ancestor !== scene) ancestor = ancestor.parent;
    if (geometry.hasAttribute("shoreDirection") || (mesh && (mesh.geometry !== geometry || (scene && ancestor !== scene)))) {
      cancel();
      return;
    }
    // Leave headroom for the last batch and scheduling on the four-ms budget.
    const deadline = performance.now() + 3.5;
    for (let batch = 0; batch < 80; batch++) {
      if (batches.next().done) { cancel(); return; }
      if (performance.now() >= deadline) break;
    }
    schedule();
  }
  geometry.addEventListener("dispose", cancel);
  material.addEventListener("dispose", cancel);
  mesh?.addEventListener("removed", cancel);
  schedule();
}

function waterMaterial(uniforms, board) {
  const depthTexture = uniforms.depthTexture ?? { value: null };
  const material = new ShaderMaterial({
    name: board ? "water" : "Strait",
    defines: board ? { BOARD_POOL: 1 } : {},
    vertexColors: !board, toneMapped: false, fog: true, transparent: true, depthWrite: true,
    uniforms: {
      ...(uniforms.uFlightHead ? null : createFlightWake()),
      ...uniforms,
      cloudMap: uniforms.cloudMap ?? { value: null },
      cloudMapEnabled: uniforms.cloudMapEnabled ?? { value: 0 },
      rainIntensity: uniforms.rainIntensity ?? { value: 0 },
      storminess: uniforms.storminess ?? { value: 0 },
      lightningFlash: uniforms.lightningFlash ?? { value: 0 },
      volumetricClouds: uniforms.volumetricClouds ?? { value: 1 },
      lightningDirection: uniforms.lightningDirection ?? { value: new Vector3(.4, .45, -.8).normalize() },
      depthTexture,
      // The opaque-pass depth texture may be supplied or withdrawn after construction.
      hasWaterDepth: { get value() { return depthTexture.value?.isDepthTexture === true; } },
      cameraNear: uniforms.cameraNear ?? { value: 0 },
      cameraFar: uniforms.cameraFar ?? { value: 0 },
      resolution: uniforms.resolution ?? { value: new Vector2() },
      fogColor: uniforms.fogColor ?? { value: new Color() },
      fogNear: uniforms.fogNear ?? { value: 0 },
      fogFar: uniforms.fogFar ?? { value: 1 },
      fogDensity: uniforms.fogDensity ?? { value: 0 }
    },
    vertexShader: livingSeaVertex,
    fragmentShader: livingSeaFragment
  });
  if (!board) {
    material.defaultAttributeValues.shoreDirection = [0, 0];
    const pending = new WeakSet();
    material.onBeforeRender = (_renderer, scene, _camera, geometry, mesh) => {
      if (geometry.hasAttribute("shoreDirection") || pending.has(geometry) || !geometry.attributes.uv) return;
      pending.add(geometry);
      scheduleShoreDirection(geometry, material, mesh, scene, () => pending.delete(geometry));
    };
  }
  return material;
}

export function makeLivingWater(uniforms,field,ward) {
  const water=waterMaterial(uniforms,false);
  if(field) {
    water.defines.FVTT_CITY_SEA=1;
    water.uniforms.cityField={value:field};
    water.uniforms.ward=ward??{value:new Vector2()};
  }
  return water;
}

export function makeBoardWater(uniforms) {
  return waterMaterial(uniforms, true);
}

// Keep the GLB materials owned by the root. In particular, masked board
// views need their original materials with the native vision shader chain.
export function bindWaterMaterials(root, name, createMaterial) {
  const placements = [];
  let water;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const original = mesh.material;
    const materials = Array.isArray(original) ? original : [original];
    if (!materials.some(material => material?.name === name)) return;
    if (!water) {
      water = createMaterial();
      // The next frame samples this depth attachment for the bed below.
      water.depthWrite = false;
    }
    const replacement = materials.map(material => material?.name === name ? water : material);
    placements.push({ mesh, original, replacement: Array.isArray(original) ? replacement : water });
  });
  if (!water) return null;
  let active = false;
  const setActive = value => {
    if (!water || active === value) return;
    active = value;
    for (const { mesh, original, replacement } of placements) mesh.material = active ? replacement : original;
  };
  return { setActive, dispose() { setActive(false); water?.dispose(); water = null; } };
}
