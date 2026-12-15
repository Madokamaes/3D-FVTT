import { assetCacheScope, cachedAsset } from './scene-cache.js';
import { localModelUrl } from './scene.js';
import { scheduleAsset } from './asset-scheduler.js';


const MODEL_LIMIT = 256 * 1024 * 1024;
const active = new Map();
function sameOriginFetch(fetchImpl, url, options) {
  return fetchImpl(url, { ...options, mode: 'same-origin', credentials: 'same-origin',
    redirect: 'error', cache: options.method === 'HEAD' ? 'no-cache' : 'default' });
}

async function request(fetchImpl, url, { signal, method = 'GET', idle }, consume) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.throwIfAborted();
  signal?.addEventListener('abort', cancel, { once: true });
  let timeout;
  function progress() {
    clearTimeout(timeout);
    timeout = setTimeout(() => controller.abort(new DOMException('人物资源响应超时', 'TimeoutError')), idle);
  }
  try {
    return await scheduleAsset('character', controller.signal, async () => {
      progress();
      const response = await sameOriginFetch(fetchImpl, url, { signal: controller.signal, method });
      try { return await consume(response, progress); }
      finally { if (!response.body?.locked) void response.body?.cancel().catch(() => {}); }
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
    controller.abort();
  }
}

async function readBody(response, capacity, progress) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('人物资源响应为空');
  const bytes = new Uint8Array(capacity);
  let offset = 0;
  try {
    for (;;) {
      progress();
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, offset);
      if (offset + value.byteLength > capacity) throw new Error('人物资源大小超过预期');
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function httpVersion(headers, decodedSize) {
  const encoding = headers.get('content-encoding');
  // Fetch exposes decoded bytes. For an encoded GET, compare the decoded
  // length against the HEAD validator, not the compressed wire length.
  const length = encoding && encoding !== 'identity' ? String(decodedSize ?? '') : headers.get('content-length') ?? '';
  const size = Number(length);
  const etag = headers.get('etag');
  if (!/^\d+$/.test(length) || !Number.isSafeInteger(size) || size < 1 || size > MODEL_LIMIT ||
      !/^(?:W\/)?"[^"]+"$/.test(etag ?? '')) return null;
  const modified = etag.startsWith('W/') ? headers.get('last-modified') : null;
  if (etag.startsWith('W/') && !Number.isFinite(Date.parse(modified))) return null;
  return { size, version: JSON.stringify([etag, modified, size]) };
}

async function readCharacter(url, { signal, scope, fetchImpl, onCacheStatus }) {
  // A URL alone is not an asset version. For models without a digest, check a
  // fresh validator and require the same validator on one complete GET.
  let version;
  try {
    version = await request(fetchImpl, url.href, { signal, method: 'HEAD', idle: 5000 },
      response => response.ok ? httpVersion(response.headers) : null);
  } catch { signal.throwIfAborted(); return null; }
  if (!version) return null;
  try {
    return await cachedAsset(url.href, { version: version.version, expectedSize: version.size, scope, signal, onCacheStatus,
      download: source => request(fetchImpl, source, { signal, idle: 20000 }, async (response, progress) => {
        if (response.status !== 200 || httpVersion(response.headers, version.size)?.version !== version.version) {
          throw new Error('人物资源版本已更换');
        }
        return readBody(response, version.size, progress);
      }) });
  } catch { signal.throwIfAborted(); return null; }
}

export async function loadCachedCharacter(source, { signal, fetchImpl = globalThis.fetch?.bind(globalThis),
  base = globalThis.document?.baseURI, onCacheStatus = () => {} } = {}) {
  signal?.throwIfAborted();
  const valid = localModelUrl(source, base);
  if (!valid || typeof fetchImpl !== 'function') return null;
  const url = new URL(valid);
  url.hash = '';
  const scope = assetCacheScope();
  const key = JSON.stringify([url.href, ...scope]);
  let job = active.get(key);
  if (!job) {
    const controller = new AbortController();
    job = { controller, users: 0 };
    const reportCache = status => { if (!signal?.aborted) onCacheStatus(status); };
    job.promise = readCharacter(url, { signal: controller.signal, scope, fetchImpl, onCacheStatus: reportCache }).finally(() => {
      if (active.get(key) === job) active.delete(key);
    });
    active.set(key, job);
  }
  job.users++;
  let cancel;
  try {
    if (!signal) return await job.promise;
    const cancelled = new Promise((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
    });
    return await Promise.race([job.promise, cancelled]);
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    if (--job.users === 0 && active.get(key) === job) {
      active.delete(key);
      job.controller.abort();
    }
  }
}
