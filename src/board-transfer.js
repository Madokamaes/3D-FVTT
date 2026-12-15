import { downloadScene } from './scene-download.js';
import { boardTransfer } from './board-transfer-manifest.js';

// Each file independently inflates to one 4 MiB slice of the original GLB.
// Only two compressed slices and one final GLB buffer are needed at once.
export function boardDownload(hash) {
  return (url, options) => downloadAssetParts(url, { ...options, sha256: hash, priority: 'board' });
}

export async function downloadAssetParts(url, options) {
  const { sha256, priority = 'character', fetchImpl } = options;
  const legacy = sha256 === boardTransfer.sha256;
  const raw = () => downloadScene(url, options);
  if (!globalThis.DecompressionStream || !/^[a-f0-9]{64}$/.test(sha256) ||
      (!legacy && globalThis.game?.modules?.has?.('fvtt-browser-3d-transfer') === false)) return raw();
  const { signal, limit, onProgress, onRetry } = options;
  const batch = new AbortController();
  const cancel = () => batch.abort(signal?.reason);
  signal?.throwIfAborted();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const folder = new URL(legacy ? '../assets/garrison-transfer-0550/' :
      '../../fvtt-browser-3d-transfer/assets/' + sha256 + '/', import.meta.url);
    const manifest = legacy ? boardTransfer : JSON.parse(new TextDecoder().decode(await downloadScene(
      new URL('parts.json', folder), { priority, fetchImpl, signal: batch.signal, limit: 4096, chunkSize: 4096, retries: 0 })));
    const { bytes, chunkSize, parts } = manifest;
    if (manifest.sha256 !== sha256 || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > (limit ?? 256*1024*1024) ||
        chunkSize !== 4194304 || !Array.isArray(parts) || parts.length !== Math.ceil(bytes / chunkSize) ||
        !parts.every(n => Number.isSafeInteger(n) && n > 0 && n <= chunkSize + 65536)) throw Error('压缩分片清单无效');
    const output = new Uint8Array(bytes);
    const received = parts.map(() => 0);
    const total = parts.reduce((sum, length) => sum + length, 0);
    let next = 0;
    async function worker() {
      while (next < parts.length) {
        batch.signal.throwIfAborted();
        const index = next++;
        const size = parts[index];
        const path = new URL(index + '.bin', folder);
        const packed = await downloadScene(path, { signal: batch.signal, limit: size, chunkSize: size, priority, fetchImpl, retries: 1,
          onRetry, onProgress(done) {
            received[index] = done;
            onProgress?.(received.reduce((sum, value) => sum + value, 0), total);
          } });
        if (packed.byteLength !== size) throw new Error('压缩分段长度不一致');
        const start = index * chunkSize;
        const end = Math.min(output.length, start + chunkSize);
        const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
        const reader = stream.getReader();
        let offset = start;
        try {
          while (true) {
            batch.signal.throwIfAborted();
            const { value, done } = await reader.read();
            if (done) break;
            if (offset + value.length > end) throw new Error('资源分段展开超限');
            output.set(value, offset);
            offset += value.length;
          }
        } finally { void reader.cancel().catch(() => {}); }
        if (offset !== end) throw new Error('资源分段展开不完整');
      }
    }
    await Promise.all([worker(), worker()]);
    if (options.verify && !await options.verify(output)) throw new Error('分片校验不一致');
    return output;
  } catch {
    batch.abort();
    signal?.throwIfAborted();
    // An older installation or proxy may serve only the original GLB.
    return raw();
  } finally { signal?.removeEventListener('abort', cancel); }
}
