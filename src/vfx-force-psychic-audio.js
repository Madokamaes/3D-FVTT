import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

// Eight finite casting identities. Nothing here represents teleportation,
// thrown objects, a hit, damage, control, incapacitation or another rule result.
const gains = Object.freeze({
  'steel-tension': .30, 'steel-shear': .36,
  'kinetic-fold': .30, 'kinetic-release': .36,
  'blade-fold': .30, 'blade-crown': .36,
  'inward-breath': .30, 'gravity-pinch': .36,
  'sliver-fold': .28, 'sliver-edge': .34,
  'lance-tension': .28, 'lance-release': .34,
  'static-gather': .28, 'static-fray': .34,
  'whip-tension': .28, 'whip-return': .34
});
export const FORCE_PSYCHIC_AUDIO_FILES = Object.freeze(Object.fromEntries(
  Object.keys(gains).map(name => [`v033-${name}`, `v033/${name}.wav`])
));
export const FORCE_PSYCHIC_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  Object.entries(gains).map(([name, gain]) => [`v033-${name}`, Object.freeze({ gain, rate: 1 })])
));
const route = (effect, variant, cast, release) => Object.freeze({
  effect, variant, cast: `v033-${cast}`, release: `v033-${release}`
});
const rules = Object.freeze({
  'steel-wind-strike': route('force', 'weapon', 'steel-tension', 'steel-shear'),
  catapult: route('force', 'projectile', 'kinetic-fold', 'kinetic-release'),
  'sword-burst': route('force', 'blast', 'blade-fold', 'blade-crown'),
  'gravity-sinkhole': route('force', 'vortex', 'inward-breath', 'gravity-pinch'),
  'mind-slivertce': route('psychic', 'projectile', 'sliver-fold', 'sliver-edge'),
  'raulothims-psychic-lance': route('psychic', 'beam', 'lance-tension', 'lance-release'),
  'synaptic-static': route('psychic', 'blast', 'static-gather', 'static-fray'),
  'tashas-mind-whip': route('psychic', 'tether', 'whip-tension', 'whip-return')
});
export const FORCE_PSYCHIC_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const key = value => typeof value === 'string' && value.trim().length > 0;
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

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

// null preserves the entire old route. These IDs are already normalized by
// the existing catalog; no guessed spelling, raw TCE alias or name matching.
export function resolveForcePsychicVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (event.spatial === false || event.geometryMasked === true || event.lifecycle?.mode === 'persistent'
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (!key(event.sourceKey) || !point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  // The native bridge establishes evaluated attacks. Only Steel Wind Strike
  // needs this primitive flag; seven real save activities are casting attempts.
  if (event.spellId === 'steel-wind-strike' && event.attack !== true) return [];
  if (event.templateId != null) {
    if (!key(event.templateId) || event.area !== true || event.motion !== null || !event.targets.length) return [];
    const destination = templatePosition(event);
    return destination ? [{ at: vfxTiming(event).impact, name: rule.release, position: destination }] : [];
  }
  const destination = event.area ? null : event.targets.find((_, i) => i < 8
    && Array.isArray(event.targetKeys) && key(event.targetKeys[i]));
  const cues = [];
  if (event.motion && event.damageOnly !== true) cues.push({ at: .10, name: rule.cast, position: [...event.source] });
  if (destination) cues.push({ at: vfxTiming(event).impact, name: rule.release, position: [...destination] });
  return cues;
}
