import { loadCachedMap } from "./map-loading.js";
import { downloadAssetParts } from "./board-transfer.js";

export async function scenery(url,asset,signal,transfer=false) {
  try {
    const bytes = await loadCachedMap(url.href, { signal, sha256:asset.sha256, limit:asset.bytes,
      expectedSize:asset.bytes, concurrency:1, priority:"environment", retries:1, timeoutMs:7000,
      // Only the two shared exterior GLBs have entries in the optional
      // transfer pack. Compressed surveys and canopy models use the same
      // cache and integrity check without making a speculative request.
      ...(transfer && { download: (path, options) => downloadAssetParts(path,
        { ...options, sha256: asset.sha256, priority:"environment" }) }) });
    return bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer;
  } catch (e) {
    if (!signal?.aborted) console.warn("城区附加包未加载，保留原地图", url.pathname, e);
    return null;
  }
}

export async function inflateScenery(url,entry,signal) {
  if(!globalThis.DecompressionStream)return null;
  try {
    const packed=await scenery(url,entry,signal);
    if(!packed || signal?.aborted)return null;
    const data=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    return data.byteLength===entry.raw?data:null;
  }catch(e){
    if(!signal?.aborted)console.warn("城区附加数据解压失败",url.pathname,e);
    return null;
  }
}
