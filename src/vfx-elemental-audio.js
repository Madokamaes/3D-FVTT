import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

// Six exact identities. A cue is only a finite presentation of an attempt,
// never proof of a hit, poison, damage, forced movement or broken scenery.
const gains = Object.freeze({
  'wet-crown': .40, 'liquid-thread': .38, 'vapor-pulse': .38,
  'sickness-fray': .36, 'pressure-front': .40, 'resonant-crack': .38,
  'arrow-whip': .34, 'ray-wisp': .32
});
// Safe tail excerpts: the source-only gesture must not replay a full release.
// Uses the existing backend offset/duration and its 8ms/20ms playback fades.
const sourceSlices = Object.freeze({
  'wet-crown': Object.freeze({ offset: .32, duration: .12 }),
  'vapor-pulse': Object.freeze({ offset: .31, duration: .12 }),
  'pressure-front': Object.freeze({ offset: .37, duration: .12 }),
  'resonant-crack': Object.freeze({ offset: .34, duration: .12 })
});
export const ELEMENTAL_AUDIO_FILES = Object.freeze({
  ...Object.fromEntries(Object.keys(gains).map(name => [`v032-${name}`, `v032/${name}.wav`])),
  ...Object.fromEntries(Object.keys(sourceSlices).map(name => [`v032-${name}-source`, `v032/${name}.wav`]))
});
export const ELEMENTAL_SOUND_PROFILES = Object.freeze({
  ...Object.fromEntries(Object.entries(gains).map(([name, gain]) => [`v032-${name}`, Object.freeze({ gain, rate: 1 })])),
  ...Object.fromEntries(Object.entries(sourceSlices).map(([name, slice]) => [`v032-${name}-source`, Object.freeze({ gain: .20, rate: 1, ...slice })]))
});
const route = (effect, variant, release, cast = null) => Object.freeze({
  effect, variant, release: `v032-${release}`, cast: `v032-${cast ?? `${release}-source`}`
});
const rules = Object.freeze({
  'acid-splash': route('acid', 'blast', 'wet-crown'),
  'acid-arrow': route('acid', 'projectile', 'liquid-thread', 'arrow-whip'),
  'poison-spray': route('poison', 'cone', 'vapor-pulse'),
  'ray-of-sickness': route('poison', 'projectile', 'sickness-fray', 'ray-wisp'),
  thunderwave: route('thunder', 'blast', 'pressure-front'),
  shatter: route('thunder', 'blast', 'resonant-crack')
});
export const ELEMENTAL_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const key = value => typeof value === 'string' && value.trim().length > 0;
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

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
  // Concave centroid may be outside. Find a deterministic actual interior span,
  // bounded by the existing 64-vertex rule; never assume radius or beam axis.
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

// null means complete legacy fallback, including BOTH protected ice identities.
// Only primitive projected keys and public points are used. No native documents,
// private outcome fields, loops, timers, target multiplication or backend changes.
export function resolveElementalVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (event.spatial === false || event.geometryMasked === true || event.lifecycle?.mode === 'persistent'
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (!key(event.sourceKey) || !point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.templateId != null) {
    if (!key(event.templateId) || event.area !== true || event.motion !== null || !event.targets.length) return [];
    const destination = templatePosition(event);
    return destination ? [{ at: vfxTiming(event).impact, name: rule.release, position: destination }] : [];
  }
  const destination = event.area ? null : event.targets.find((_, i) => i < 8 && Array.isArray(event.targetKeys) && key(event.targetKeys[i]));
  const auxiliary = event.damageOnly === true || (rule.variant === 'projectile' && event.attack !== true);
  const cast = event.motion && !auxiliary;
  const cues = [];
  // Projectile launch cues are independent of their small local release. Four
  // non-projectiles only need a source tail when no public endpoint is known.
  if (cast && (rule.variant === 'projectile' || !destination))
    cues.push({ at: .10, name: rule.cast, position: [...event.source] });
  if (destination) cues.push({ at: vfxTiming(event).impact, name: rule.release, position: [...destination] });
  return cues;
}
