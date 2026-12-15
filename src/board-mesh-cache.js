import { garrisonAssets } from "./garrison-assets.js";
import { cachedAsset } from "./scene-cache.js";

const legacy = { sha256: "bbfc23feed39d50340dc8ec81753b9692e15307fa50265ef4fc31e18c8fe3060", bytes: 52256618 };

// The manifest digest is over decoded views in GLB order. Store a
// single derived Blob under the same per-world/user budget as the source GLB.
export function cachedBoardViews({ url, sha256, signal, views, decode, onStatus, onCacheRead }) {
  const board = garrisonAssets.get(sha256);
  const manifest = board?.meshCache ?? (board?.meshCache0540 && legacy);
  if (!manifest || !globalThis.indexedDB) return null;
  const { sha256: digest, bytes: size } = manifest;
  if (!Number.isSafeInteger(size) || size <= 0 || size > 256 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(digest)) return null;
  const offsets = new Map();
  let length = 0, pending;
  for (const [index, view] of views.entries()) {
    if (!view.extensions?.EXT_meshopt_compression) continue;
    offsets.set(index, length);
    length += view.byteLength;
  }
  if (length !== size) return null;
  async function expand() {
    const bytes = new Uint8Array(size);
    let yielded = performance.now();
    for (const [index, offset] of offsets) {
      signal.throwIfAborted();
      const view = views[index];
      await decode(view, bytes.subarray(offset, offset + view.byteLength));
      if (performance.now() - yielded >= 6) {
        await new Promise(resolve => setTimeout(resolve, 0));
        yielded = performance.now();
      }
    }
    return bytes;
  }
  return async index => {
    pending ??= cachedAsset(String(url) + "#meshopt-v1", {
      sha256: digest, expectedSize: size, limit: size, signal, download: expand, onCacheRead,
      onStatus: text => onStatus?.(text.includes("下载") ? "正在准备地图网格缓存…" : "正在读取和校验地图网格缓存…")
    }).catch(error => {
      signal.throwIfAborted();
      console.warn("无法复用地图网格缓存，继续从已校验 GLB 解析", error);
      return null;
    });
    const bytes = await pending;
    signal.throwIfAborted();
    const offset = offsets.get(index);
    return bytes?.slice(offset, offset + views[index].byteLength).buffer;
  };
}
