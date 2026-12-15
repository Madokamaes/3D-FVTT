import { scheduleAsset } from './asset-scheduler.js';

const runtimeRoot = typeof __FVTT_RUNTIME_ROOT__ === 'string' ? __FVTT_RUNTIME_ROOT__ : '../assets/runtime/';

function runtimeJson(name, source, parseSource = JSON.parse, priority = 'environment', restore = data => data) {
  let value, pending, retryAt = 0;
  const url = new URL(runtimeRoot + name, import.meta.url);
  function load() {
    if (value !== undefined || Date.now() < retryAt) return Promise.resolve(value);
    if (pending) return pending;
    pending = scheduleAsset(priority, undefined, async () => {
      const response = await fetch(url, { mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).then(data => value = restore(data)).catch(error => {
      retryAt = Date.now() + 5000;
      console.warn(`三维资源加载失败：${name}`, error);
    }).finally(() => { pending = null; });
    return pending;
  }
  function get() {
    if (value === undefined && url.protocol === 'file:' && globalThis.process?.getBuiltinModule) {
      // Source tests use the authoring inputs. A local build uses emitted JSON.
      const fs = globalThis.process.getBuiltinModule('fs');
      if (fs.existsSync(url)) value = restore(JSON.parse(fs.readFileSync(url, 'utf8')));
      else value = parseSource(fs.readFileSync(new URL(source, import.meta.url), 'utf8'));
    }
    return value;
  }
  return { get, load: () => get() === undefined ? load() : Promise.resolve(value) };
}

export const flightPerformance = {
  rosarium: runtimeJson('flight-rosarium.json', './data/flight-rosarium.json', JSON.parse, 'character')
};
export const meadowPlanting = runtimeJson('planting.json', './planting.json');
export const meadowSoil = runtimeJson('meadow-soil.json', './meadow-soil.json');
export const oakGrain = runtimeJson('joinery-grain.json', './joinery-grain.js',
  text => JSON.parse(text.slice(text.indexOf('=') + 1, text.lastIndexOf(';'))));

export const fabFlipbooks = runtimeJson('spell-masks.json', './data/spell-masks.json', JSON.parse, 'background');
