import { unpackBase64 } from "./packed-bytes.js";
import { Data3DTexture, LinearFilter, RGFormat } from "three";
import cityVolume from "./data/city-skylight.json" with { type: "json" };
import { getGarrison } from "./garrison-assets.js";
import original from "./data/garrison-skylight.json" with { type: "json" };

// One nibble each for hemispherical visibility and overhead rain access.
// Inflation runs alongside the board download. No renderer resource exists
// until the matching board has finished loading and owns the material hook.
export async function readGarrisonSky(descriptor, quality) {
  const profile=getGarrison(descriptor);
  if(quality==="economy" || !globalThis.DecompressionStream)return null;
  try {
    const volume=profile?.originalPeninsula ? (await import("./data/peninsula-skylight-0690.json", {with:{type:"json"}})).default
      : profile?.survey0691 ? (await import("./data/peninsula-skylight-0691.json", {with:{type:"json"}})).default
      : profile?.peninsula ? (await import("./data/peninsula-skylight.json", {with:{type:"json"}})).default
      : profile?.cityOffset ? cityVolume : original;
    if (volume === original && (descriptor.sha256 !== "caeadbe32014685b59f0920a8ed21f46033949cb93dc493ceaf8c4927ee0af37"
        || descriptor.cellCm !== 152.4 || descriptor.originCm?.join() !== "-2438.4,-4267.2,0")) return null;
    const compressed = unpackBase64(volume.packed);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    if (data.length !== volume.width * volume.depth * volume.height) return null;
    const pixels = new Uint8Array(2*data.length);
    for (let i=0; i<data.length; i++) {
      pixels[i*2] = (data[i] >> 4)*17;
      pixels[i*2+1] = (data[i] & 15)*17;
    }
    return pixels;
  } catch { return null; }
}

export function skyVisibilityTexture(data) {
  const volume = data.length === 400*672*16*2 ? {width:400,depth:672,height:16} : data.length === cityVolume.width * cityVolume.depth * cityVolume.height * 2 ? cityVolume : original;
  const texture = new Data3DTexture(data, volume.width, volume.depth, volume.height);
  texture.userData.span = volume.height===16 ? [400,672,16] : volume === cityVolume ? [144,216,16] : [72,76.5,16];
  texture.format = RGFormat;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
