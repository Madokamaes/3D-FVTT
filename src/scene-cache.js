import { sha256BytesAsync } from './integrity.js';

const DATABASE = 'fvtt3d-map-assets-v1';
const CAPACITY = 1024 * 1024 * 1024;
const MAX_ASSET = 256 * 1024 * 1024;
const pendingWrites = new Map();
const connections = new WeakMap();

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function database() {
  const factory = globalThis.indexedDB;
  if (!factory) return null;
  if (connections.has(factory)) return connections.get(factory);
  const invalidate = () => {
    if (connections.get(factory) === pending) connections.delete(factory);
  };
  const pending = new Promise(resolve => {
    const req = factory.open(DATABASE, 2);
    // Opening may be blocked by an older tab. A large *write* must not inherit
    // this timeout. The connection is closed if it becomes available later.
    let expired = false;
    const timeout = setTimeout(() => { expired = true; resolve(null); }, 4000);
    req.onupgradeneeded = event => {
      const db = req.result;
      const meta = db.createObjectStore('meta', { keyPath: 'key' });
      if (!event.oldVersion) {
        db.createObjectStore('assets', { keyPath: 'key' });
        return;
      }
      // The v1 asset records contain the metadata. A key-only index cursor
      // migrates those numbers without deserializing the stored Blob values.
      const assets = req.transaction.objectStore('assets');
      const cursor = assets.createIndex('migration', ['at', 'size']).openKeyCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) { assets.deleteIndex('migration'); return; }
        const [at, size] = row.key;
        meta.put({ key: row.primaryKey, at, size });
        row.continue();
      };
    };
    req.onsuccess = () => {
      clearTimeout(timeout);
      const db = req.result;
      db.onversionchange = () => { invalidate(); db.close(); };
      db.onclose = invalidate;
      if (expired) db.close();
      else resolve(db);
    };
    req.onerror = () => { clearTimeout(timeout); resolve(null); };
  }).catch(() => null).then(db => {
    if (!db) invalidate();
    return db;
  });
  connections.set(factory, pending);
  return pending;
}

export function assetCacheScope() {
  return [String(globalThis.game?.user?.id ?? 'local'), String(globalThis.game?.world?.id ?? '')];
}

async function read(key) {
  await pendingWrites.get(key);
  const db = await database();
  if (!db) return null;
  try { return await request(db.transaction('assets').objectStore('assets').get(key)); }
  catch { return null; }
}

async function touch(key) {
  const db = await database();
  if (!db) return;
  try {
    const store = db.transaction('meta', 'readwrite').objectStore('meta');
    const get = store.get(key);
    get.onsuccess = () => {
      if (get.result) store.put({ ...get.result, at: Date.now() });
    };
  } catch { /* Access time is optional. */ }
}

async function save(key, data, sha256) {
  const db = await database();
  if (!db) return false;
  try {
    const blob = data instanceof Blob ? data : new Blob([data]);
    const tx = db.transaction(['assets', 'meta'], 'readwrite');
    const assets = tx.objectStore('assets');
    const meta = tx.objectStore('meta');
    return await new Promise(resolve => {
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      const read = meta.getAll();
      read.onsuccess = () => {
        const entries = read.result.filter(row => row.key !== key).sort((a, b) => a.at - b.at);
        let total = blob.size + entries.reduce((sum, row) => sum + row.size, 0);
        for (const entry of entries) {
          if (total <= CAPACITY) break;
          assets.delete(entry.key);
          meta.delete(entry.key);
          total -= entry.size;
        }
        const info = { key, size: blob.size, byteLength: blob.size, sha256,
          verified: true, schema: 2, at: Date.now() };
        assets.put({ ...info, blob });
        meta.put(info);
      };
    });
  } catch { return false; }
}

async function digest(bytes, signal) {
  try {
    if (globalThis.crypto?.subtle) {
      const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch { /* An unavailable Web Crypto implementation falls back to HTTP-safe SHA. */ }
  return sha256BytesAsync(bytes, signal);
}

function storeVerified(key, data, sha256, signal, onCacheStatus) {
  const write = pendingWrites.get(key) ?? save(key, data, sha256);
  pendingWrites.set(key, write);
  onCacheStatus('pending');
  void write.then(stored => {
    if (pendingWrites.get(key) === write) pendingWrites.delete(key);
    if (!signal?.aborted) onCacheStatus(stored ? 'stored' : 'unavailable');
  }).catch(() => {});
}

export async function cachedAsset(url, { sha256, version = sha256, expectedSize,
  scope = assetCacheScope(), acceptLegacy = false, signal, onStatus = () => {},
  onCacheStatus = () => {}, onCacheRead, onVerifiedBlob, download, limit = MAX_ASSET, ...options }) {
  const legacyKey = JSON.stringify([String(url), version, scope[0]]);
  const key = scope[1] ? JSON.stringify([String(url), version, ...scope]) : legacyKey;
  signal?.throwIfAborted();
  onStatus('正在读取本地缓存…');
  let hitKey = key;
  let hit = await read(key);
  if (!hit && acceptLegacy && key !== legacyKey) {
    hitKey = legacyKey;
    hit = await read(legacyKey);
  }
  signal?.throwIfAborted();
  const length = hit?.schema === 2 ? hit.byteLength : hit?.size;
  if (hit?.blob && length === hit.blob.size && length <= limit &&
      (expectedSize === undefined || length === expectedSize)) {
    const verified = hit.schema === 2 && hit.verified === true &&
      /^[a-f0-9]{64}$/.test(hit.sha256 ?? '') && (!sha256 || sha256 === hit.sha256);
    // Revalidate legacy entries once, then write verified metadata for this scope.
    const legacyHash = hit.schema === undefined ? sha256 ?? hit.sha256 : null;
    try {
      if (verified || /^[a-f0-9]{64}$/.test(legacyHash ?? '')) {
        const bytes = new Uint8Array(await hit.blob.arrayBuffer());
        signal?.throwIfAborted();
        if (!verified) onStatus('正在校验本地缓存…');
        const actual = verified ? hit.sha256 : await digest(bytes, signal);
        if (actual === (sha256 ?? hit.sha256)) {
          signal?.throwIfAborted();
          if (!verified || hitKey !== key) storeVerified(key, hit.blob, actual, signal, onCacheStatus);
          else { void touch(key); onCacheStatus('stored'); }
          onVerifiedBlob?.(hit.blob);
          onCacheRead?.(true);
          return bytes;
        }
      }
    } catch { signal?.throwIfAborted(); }
  }

  onCacheRead?.(false);
  onStatus('正在下载地图资源…');
  let verifiedBytes;
  const verify = async candidate => {
    if (!(candidate instanceof Uint8Array) || candidate.length > limit ||
        (expectedSize !== undefined && expectedSize !== candidate.length)) return false;
    if (!sha256 || await digest(candidate, signal) !== sha256) return false;
    signal?.throwIfAborted();
    verifiedBytes = candidate;
    return true;
  };
  const bytes = await download(url, { signal, limit, ...options, verify });
  signal?.throwIfAborted();
  if (!(bytes instanceof Uint8Array) || bytes.length > limit ||
      (expectedSize !== undefined && bytes.length !== expectedSize)) {
    throw new Error('资源大小与版本不一致，请重试');
  }
  onStatus('正在校验下载文件…');
  const actual = bytes === verifiedBytes ? sha256 : await digest(bytes, signal);
  signal?.throwIfAborted();
  if (sha256 && actual !== sha256) throw new Error('场景文件与布局版本不一致，请重试');

  // Only complete, verified bytes enter storage. Parsing can begin while the
  // browser writes the Blob. Same-page reads wait for this key's pending write.
  storeVerified(key, bytes, actual, signal, onCacheStatus);
  return bytes;
}

export async function cachedScene(url, options) {
  if (!/^[a-f0-9]{64}$/.test(options.sha256 ?? '')) throw new Error('地图缺少有效的 SHA-256');
  const priority = /\/peninsula\.glb(?:[?#]|$)/.test(String(url)) ? 'environment' : 'board';
  return cachedAsset(url, { priority, ...options, acceptLegacy: true });
}
