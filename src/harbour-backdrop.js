import { readHarbourShips, bindShips } from "./harbour-ships.js";
import { loadHighlands, raiseHighlands } from "./city-highlands.js";
import { fitPeninsula, retainFarBanks } from "./constantinople-city.js";
import { dressHillside, dressSkyline } from "./market-hillside.js";
import { bindWaterMaterials, makeLivingWater } from "./water.js";
import { addGrasses, moveFoliage } from "./vegetation.js";
import { LoadingManager, ShaderChunk } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { loadCachedMap } from "./map-loading.js";
import { downloadAssetParts } from "./board-transfer.js";
import { embeddedScene } from "./scene-download.js";
import { improveTexture } from "./render-quality.js";

import { getGarrison, resolveRenderingProfile } from "./garrison-assets.js";
export { getGarrison };
export function isGarrison(descriptor) {
  return Boolean(getGarrison(descriptor));
}
export function hasHarbourBackdrop(descriptor) {
  if (isGarrison(descriptor)) return true;
  return descriptor?.packageId === "siege-environment-final" && [
    "d4357edd9dd2675cb94bf5c4694bf75e1d781c5ad2ddfdd1f070a7b2254cfdf5",
    "2fe26d6e341ffdae014730f5fb5aa89b18389bbd66e07ae4a09d8d93366cb3e6"
  ].includes(descriptor.sha256);
}

export function fetchHarbourBackdrop(descriptor, signal) {
  const garrison = getGarrison(descriptor);
  const folder = garrison?.folder ?? "constantinople";
  const url = new URL(`../assets/${folder}/peninsula.glb`, import.meta.url).href;
  const size = garrison?.cityBytes ?? 27624452;
  return loadCachedMap(url, {
    sha256: garrison?.cityHash ?? "bf925106b3151efd88a8c7d03991649d961f0246428fde7604bf8bcd1cca571d",
    expectedSize: size, limit: size, concurrency: garrison ? 1 : 3, signal,
    ...(garrison && { download: (path, options) => downloadAssetParts(path, { ...options, sha256: garrison.cityHash, priority: 'environment' }) })
  });
}

export async function loadHarbourBackdrop({ descriptor, quality, skyUniforms, signal, current, install, dispose, ktx2Loader,
  vegetationEnv, bindEffects, prefetched, renderer, board }) {
  const garrison = getGarrison(descriptor);
  const rendering = resolveRenderingProfile(descriptor);
  const landscape = loadHighlands(descriptor,signal);
  const data = await (prefetched ?? fetchHarbourBackdrop(descriptor, signal));
  if (!current()) return;
  const embedded = embeddedScene(data, MeshoptDecoder, signal, undefined,
    { directImages: Boolean(garrison), directKtx2: true });
  let root, water, releaseEffects;
  try {
    const manager = new LoadingManager();
    manager.setURLModifier(resource => {
      if (/^(blob:|data:)/.test(resource)) return resource;
      throw new Error("杩滄櫙璐村浘蹇呴』鍐呭祵鍦ㄦā鍨嬩腑");
    });
    const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).register(embedded.plugin);
    if (ktx2Loader) loader.setKTX2Loader(ktx2Loader);
    root = (await loader.parseAsync(embedded.json, "")).scene;
    if (!current()) return;
    root.visible = false;
    const boats = rendering.coastalLight ? readHarbourShips(root) : [];
    if (garrison?.joinery) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!current()) return;
      await dressHillside(root, signal, !!garrison.cityOffset);
      if (garrison.peninsula) await retainFarBanks(root,signal,boats);
      else if (garrison.cityOffset) await fitPeninsula(root,signal,garrison.skyline);
      if (garrison.skyline) await dressSkyline(root,signal);
      if (!current()) return;
    }
    root.traverse(node => {
      if (!node.isMesh) return;
      node.raycast = () => {};
      node.castShadow = node.receiveShadow = false;
      if (rendering.coastalLight && node.material.name === "Strait") return;
      if (garrison?.transition) {
        node.receiveShadow = ["RampartStone", "RampartWalk", "BondingBrick", "LandVerge", "VergeFerns"].includes(node.material.name);
        if (node.receiveShadow) node.userData.sceneShadowBackdropReceiver = true;
        node.material.onBeforeCompile = shader => {
          if (rendering.coastalLight) {
            shader.vertexShader = "varying vec3 coastWorld;\n" + shader.vertexShader.replace(
              "#include <begin_vertex>", "#include <begin_vertex>\ncoastWorld=(modelMatrix*vec4(transformed,1.0)).xyz;");
            shader.fragmentShader = "varying vec3 coastWorld;\n" + shader.fragmentShader;
          }
          shader.vertexShader = "varying float vVergeDistance;\n" + shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nvVergeDistance = length(max(max(-position.xz, position.xz - vec2(72.0, 76.0)), vec2(0.0)));"
          );
          shader.fragmentShader = "varying float vVergeDistance;\n" + shader.fragmentShader.replace(
            "#include <fog_fragment>", ShaderChunk.fog_fragment.replace("fogNear, fogFar,",
              "fogNear, fogFar * mix(1.0, 2.9, smoothstep(0.0, 45.0, vVergeDistance)),").replaceAll("vFogDepth", rendering.coastalLight ? "mix(vFogDepth, length(cameraPosition-coastWorld), smoothstep(0.0, 45.0, vVergeDistance))" : "vFogDepth")
          );
        };
        return;
      }
      // Wall extensions share the board's shadow receiving and fog distance.
      if (["RampartStone", "RampartWalk"].includes(node.material.name)) {
        node.receiveShadow = true;
        node.userData.sceneShadowBackdropReceiver = true;
        return;
      }
      // The city reaches farther than the combat board. Its own materials
      // attenuate over the strait without changing the lighting on the board.
      node.material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>",
          ShaderChunk.fog_fragment.replace("fogNear, fogFar,", "fogNear, fogFar * 2.9,"));
      };
    });
    if (rendering.livingLand) {
      moveFoliage(root, skyUniforms.fieldPhase, true, vegetationEnv);
      if(!garrison?.peninsula) addGrasses(root, "coast", skyUniforms.fieldPhase, quality, vegetationEnv);
    }
    if (garrison?.peninsula) {
      const heights = await landscape;
      if (!current()) return;
      if (heights) {
        try { await raiseHighlands(root, heights, board, skyUniforms, signal, boats); }
        catch (e) {
          if (!current()) return;
          const group = root.getObjectByName("Watershed");
          if (group) group.visible = false;
          console.warn("山地布置失败，保留原有海岸", e);
        }
      }
    }
    if (rendering.coastalLight) {
      water = bindWaterMaterials(root, "Strait", () => makeLivingWater(skyUniforms,board?.cityField,board?.ward));
      water?.setActive(true);
    }
    if (renderer?.initTexture) {
      const textures = new Set();
      root.traverse(node => {
        if (!node.isMesh) return;
        for (const material of [].concat(node.material ?? [])) {
          for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        }
      });
      let start = performance.now();
      for (const texture of textures) {
        if (!current()) return;
        improveTexture(texture, renderer, quality);
        renderer.initTexture(texture);
        if (performance.now() - start >= 6) {
          await new Promise(resolve => setTimeout(resolve, 0));
          start = performance.now();
        }
      }
      if (!current()) return;
    }
    const updateShips = rendering.coastalLight
      ? await bindShips(boats.filter(boat => !boat.hidden), root, garrison?.peninsula ? board : null, skyUniforms, signal)
      : undefined;
    if (!current()) return;
    const model = root;
    releaseEffects = bindEffects?.(model);
    install({ root: model, updateShips, dispose() {
      updateShips?.(false);
      releaseEffects?.();
      water?.dispose();
      model.removeFromParent();
      dispose(model);
    } });
    root = null;
  } finally {
    embedded.dispose();
    if (root) {
      releaseEffects?.();
      water?.dispose();
      dispose(root);
    }
  }
}
