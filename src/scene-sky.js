import { loadCachedMap } from "./map-loading.js";
import { downloadScene } from "./scene-download.js";
import { readSkyLighting } from "./sky-pixels.js";
import { DataTexture, EquirectangularReflectionMapping } from "three";

async function downloadPackedSky(url, options) {
  const size = 4335717;
  const packed = await downloadScene(new URL("sky-overcast-rgbe.bin", url), { ...options,
    limit: size, retries: 0, chunkSize: size });
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const output = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      options.signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      output.set(value, offset);
      offset += value.length;
    }
    if (offset !== size) throw new Error("地图天空展开长度不一致");
    return output;
  } finally { void reader.cancel().catch(() => {}); }
}

async function decodeSky(buffer, signal) {
  let worker;
  try {
    if (typeof Worker !== "undefined") worker = new Worker(new URL("./sky-hdr-worker.js", import.meta.url), { type: "module" });
  } catch { /* A restricted client can still use the local decoder. */ }
  if (!worker) return readSkyLighting(buffer);
  let cancel;
  try {
    const pixels = await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      signal.throwIfAborted();
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.pixels);
      // A client that cannot start module workers retains the input for fallback.
      worker.onerror = event => { event.preventDefault(); resolve(null); };
      worker.postMessage(buffer);
    });
    signal.throwIfAborted();
    return pixels ?? readSkyLighting(buffer);
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}

// Scene-local, same-directory HDR only. No arbitrary URL or native lighting writes.
export async function loadSceneSky(modelUrl, sky, signal) {
  if (!sky || !/^[a-zA-Z0-9_-]+\.hdr$/.test(sky.file) || !/^[a-f0-9]{64}$/.test(sky.sha256)) return null;
  const url = new URL(sky.file, modelUrl);
  const options = { sha256: sky.sha256, signal, limit: 16 * 1024 * 1024 };
  let bytes;
  if (sky.sha256 === "312b1b04b7f10057a4f1418abc59d1166c8933cc93fc72051502edaf8d6b2fcd" &&
      url.pathname.endsWith("/constantinople-garrison-ktx2-v2/sky-overcast.hdr") && typeof DecompressionStream === "function") {
    // Keep the original cache key and verify the expanded HDR. Older map
    // packages may only contain the original file.
    try { bytes = await loadCachedMap(url, { ...options, download: downloadPackedSky }); }
    catch { signal.throwIfAborted(); }
  }
  bytes ??= await loadCachedMap(url, options);
  if (signal.aborted) return null;
  const dimensions = new TextDecoder().decode(bytes.subarray(0, 4096)).match(/-Y\s+(\d+)\s+\+X\s+(\d+)/);
  if (!dimensions || Number(dimensions[1]) > 2048 || Number(dimensions[2]) > 4096) throw new Error("地图天空尺寸无效");
  const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : new Uint8Array(bytes).buffer;
  const { width, height, data, reflections, type, colorSpace, flipY, magFilter, minFilter } = await decodeSky(buffer, signal);
  signal.throwIfAborted();
  if (width > 4096 || height > 2048) throw new Error("地图天空分辨率超过上限");
  const texture = new DataTexture(data, width, height, undefined, type);
  Object.assign(texture, { colorSpace, flipY, magFilter, minFilter, mapping: EquirectangularReflectionMapping, needsUpdate: true });
  texture.userData.reflections = reflections;
  return texture;
}
