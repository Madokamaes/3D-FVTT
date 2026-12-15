import city from "./data/constantinople-city.json" with { type: "json" };
import { readSceneRendering } from "./scene-package.js";

export const garrisonAssets = new Map([
  [
    "b8ba85018d0e0c8a6142dedbcd10b4cb689fed74831e2ae0f25edc256f86879d",
    {
      "folder": "constantinople-garrison",
      "boardBytes": 91679248,
      "cityBytes": 18000492,
      "cityHash": "f6bb481284a0f7370c09d19f3a25abc490aa0a7e8020243c660577cb574bcb55",
      "shadows": true,
      "transition": false
    }
  ],
  [
    "d483fb14b51ede72c34de15c534d229dc2dba6774e7400a9c69564a25f06ec66",
    {
      "folder": "constantinople-garrison-0590",
      "boardBytes": 91664408,
      "cityBytes": 15889480,
      "cityHash": "b63093b3221faa9f67de85d0f98833dea097ec67e9b2b4cc08bf66f7d63f3689",
      "transition": true,
      "coastalLight": true,
      "livingLand": true,
      "joinery": true,
      "shadows": true,
      "meshCache0540": true
    }
  ],
  [
    "ab61c01edc86fffc5b71565e32d0fe97ed4d0e757b69d94d2c4b975a73840cd4",
    {
      "folder": "constantinople-garrison-ktx2",
      "boardBytes": 159610484,
      "cityBytes": 17519544,
      "cityHash": "e4da2d6ed303a41183878e633f7e7dfb1160b82594870e0e87c9dd9b29e544d4",
      "transition": true,
      "coastalLight": true,
      "livingLand": true,
      "joinery": true,
      "shadows": true,
      "meshCache0540": true
    }
  ],
  [
    "caeadbe32014685b59f0920a8ed21f46033949cb93dc493ceaf8c4927ee0af37",
    {
      "folder": "constantinople-garrison-ktx2-v2",
      "boardBytes": 89880036,
      "cityBytes": 15293072,
      "cityHash": "9dc24a59749205e0608662f3050b42ea42b5d905e083bd1adc308bcebf0ed4f9",
      "transition": true,
      "coastalLight": true,
      "livingLand": true,
      "joinery": true,
      "shadows": true,
      "meshCache0540": true
    }
  ]
]);

const cityProfile = { ...garrisonAssets.get("caeadbe32014685b59f0920a8ed21f46033949cb93dc493ceaf8c4927ee0af37"),
  boardBytes:102296020, cityOffset:[36,140] };
const originalCity = "d60b35ded92b9879252d763979d837e17e9cb47f117b5f7f841e38b593308220";
garrisonAssets.set(originalCity,{ ...cityProfile, boardBytes:102013732 });
const insetCity="4b0ab2e9385b76944a658b18c4ac4355d7c057982e876ca2b077f7ec23106d42";
garrisonAssets.set(insetCity,{ ...cityProfile, skyline:true });
// Existing full-peninsula scenes keep their own geometry and sky bake.
const firstPeninsula="da8e3d840c99431ec581ccf005e678b3cd1c252fc41cb32b8f57665c865d9ade";
garrisonAssets.set(firstPeninsula,{ ...cityProfile, boardBytes:133156404, cityOffset:[136,556], peninsula:true, originalPeninsula:true });
garrisonAssets.set("c4b0fb451a26925905e4a45dfa1c30e554cd1512c654270c27a820804f728d16",
  { ...cityProfile, boardBytes:123430672, cityOffset:[136,556], peninsula:true, survey0691:true });
if (city.sha256!==insetCity && city.sha256!==originalCity)
  garrisonAssets.set(city.sha256,{ ...cityProfile, boardBytes:city.bytes, cityOffset:city.offset, peninsula:true, meshCache:city.meshCache });

export function getGarrison(descriptor) {
  if (descriptor?.packageId === "constantinople-city" && [originalCity, insetCity].includes(descriptor.sha256) &&
      descriptor.cellCm === 152.4 && descriptor.originCm?.join() === "-7924.8,-25603.2,0") return garrisonAssets.get(descriptor.sha256);
  if (descriptor?.packageId === "constantinople-city" && garrisonAssets.get(descriptor.sha256)?.peninsula &&
      descriptor.cellCm===152.4 && descriptor.originCm?.join()==="-23164.8,-89001.6,0") return garrisonAssets.get(descriptor.sha256);
  if (descriptor?.packageId === "constantinople-garrison" && !garrisonAssets.get(descriptor.sha256)?.cityOffset) return garrisonAssets.get(descriptor.sha256);
}

export function resolveRenderingProfile(descriptor) {
  return { ...getGarrison(descriptor), ...readSceneRendering(descriptor?.rendering) };
}
