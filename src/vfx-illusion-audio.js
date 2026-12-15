import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

const ids = ['darkness', 'silence', 'invisibility', 'greater-invisibility', 'blur', 'mirror-image', 'disguise-self', 'hypnotic-pattern'];
const areas = new Set(['darkness', 'silence', 'hypnotic-pattern']);
export const ILLUSION_AUDIO_SPELL_IDS = Object.freeze(ids);
const names = [...ids.map(id => `${id}-fold`), ...areas].map(name => areas.has(name) ? `${name}-area` : name);
export const ILLUSION_AUDIO_FILES = Object.freeze(Object.fromEntries(names.map(name => [`v034-${name}`, `v034/${name}.wav`])));
export const ILLUSION_SOUND_PROFILES = Object.freeze(Object.fromEntries(names.map(name => [`v034-${name}`, Object.freeze({ gain: name.startsWith('silence') ? .18 : name.endsWith('fold') ? .30 : .36, rate: 1 })])));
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
// never successful invisibility, muting, charm, a target hit or a condition cue.
export function resolveIllusionVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !ids.includes(event.spellId)
    || event.effect !== 'illusion' || event.visualVariant !== (event.spellId === 'hypnotic-pattern' ? 'rune' : 'veil')) return null;
  if (event.spatial === false || event.geometryMasked === true
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && (!key(event.lifecycle.key)
    || ![undefined, 'opening'].includes(event.lifecycle.phase))) return [];
  if (!key(event.sourceKey) || !point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.templateId != null) {
    if (!areas.has(event.spellId) || !key(event.templateId) || event.area !== true || event.motion !== null || !event.targets.length) return [];
    const position = templatePosition(event);
    return position ? [{ at: vfxTiming(event).impact, name: `v034-${event.spellId}-area`, position }] : [];
  }
  return event.motion && event.damageOnly !== true
    ? [{ at: .10, name: `v034-${event.spellId}-fold`, position: [...event.source] }] : [];
}
