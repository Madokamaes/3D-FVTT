import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

const routes = Object.freeze({
  sleep: ['charm', 'veil', 'sleep-fold'], slow: ['arcane', 'rune', 'slow-ticks'],
  'charm-person': ['charm', 'rune', 'charm-person-cross'], 'charm-monster': ['charm', 'rune', 'charm-monster-fold'],
  confusion: ['charm', 'rune', 'confusion-offset'], 'calm-emotions': ['charm', 'veil', 'calm-emotions-flow'],
  fear: ['fear', 'cone', 'fear-shear'], 'cause-fear': ['fear', 'veil', 'cause-fear-kink']
});
const areas = new Set(['sleep', 'slow', 'confusion', 'calm-emotions', 'fear']);
export const CONTROL_AUDIO_SPELL_IDS = Object.freeze(Object.keys(routes));
const names = [...Object.values(routes).map(row => row[2]), ...[...areas].map(id => `${id}-area`)];
export const CONTROL_AUDIO_FILES = Object.freeze(Object.fromEntries(names.map(name => [`v035-${name}`, `v035/${name}.wav`])));
export const CONTROL_SOUND_PROFILES = Object.freeze(Object.fromEntries(names.map(name => [`v035-${name}`, Object.freeze({ gain: name.endsWith('-area') ? .36 : .30, rate: 1 })])));
const key = value => typeof value === 'string' && value.trim().length > 0;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

// A public template anchor is not always an interior centre. Prefer the actual
// area centroid, then a checked interior span. Never infer a hidden endpoint,
// thrown object's origin, template type, direction or rule radius from an ID.
function templatePosition(event) {
  const area = nativeVfxArea(event);
  if (!area) return null;
  if (!event.shape) return area.center.toArray();
  let signed = 0, x = 0, z = 0;
  for (let i = 0; i < area.points.length; i++) {
    const a = area.points[i], b = area.points[(i + 1) % area.points.length];
    const cross = a[0] * b[1] - b[0] * a[1];
    signed += cross; x += (a[0] + b[0]) * cross; z += (a[1] + b[1]) * cross;
  }
  const center = [x / (3 * signed), area.center.y, z / (3 * signed)];
  if (point(center) && area.contains(center[0], center[2])) return center;
  const heights = [...new Set(area.points.map(p => p[1]))].sort((a, b) => a - b);
  let best = null, width = 0;
  for (let k = 1; k < heights.length; k++) {
    const height = (heights[k - 1] + heights[k]) / 2, crossings = [];
    for (let i = 0; i < area.points.length; i++) {
      const a = area.points[i], b = area.points[(i + 1) % area.points.length];
      if ((a[1] > height) !== (b[1] > height))
        crossings.push(a[0] + (b[0] - a[0]) * (height - a[1]) / (b[1] - a[1]));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const span = crossings[i] - crossings[i - 1], mid = (crossings[i] + crossings[i - 1]) / 2;
      if (span > width && area.contains(mid, height)) {
        width = span; best = [mid, area.center.y, height];
      }
    }
  }
  return point(best) ? best : null;
}

// Exact ID/effect/variant only. These are attempts and public area openings,
// never successful sleep, calm, charm, a target hit or a condition cue.
export function resolveControlVfxAudioCues(event) {
  const route = typeof event?.spellId === 'string' && Object.hasOwn(routes, event.spellId) ? routes[event.spellId] : null;
  if (!route || event.effect !== route[0] || event.visualVariant !== route[1]) return null;
  if (event.spatial === false || event.geometryMasked === true
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && (!key(event.lifecycle.key)
    || ![undefined, 'opening'].includes(event.lifecycle.phase))) return [];
  if (!key(event.sourceKey) || !point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.templateId != null) {
    if (!areas.has(event.spellId) || !key(event.templateId) || event.area !== true || event.motion !== null || !event.targets.length) return [];
    const position = templatePosition(event);
    return position ? [{ at: vfxTiming(event).impact, name: `v035-${event.spellId}-area`, position }] : [];
  }
  return event.motion && event.damageOnly !== true
    ? [{ at: .10, name: `v035-${route[2]}`, position: [...event.source] }] : [];
}
