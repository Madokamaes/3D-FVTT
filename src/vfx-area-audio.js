import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

// Independent finite v0.29 arrangements; legacy recordings, gains, rates and
// the shared eight-voice playback backend are intentionally left untouched.
const gains = Object.freeze({
  'web-tension': .40, 'fog-drift': .38, 'insect-flutter': .38,
  'grease-slick': .40, 'tentacle-pull': .42, 'stinking-bubbles': .40,
  'toxic-rush': .40, 'sleet-rain': .40
});
export const AREA_AUDIO_FILES = Object.freeze(Object.fromEntries(
  Object.keys(gains).map(name => [`v029-${name}`, `v029/${name}.wav`])
));
export const AREA_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  Object.entries(gains).map(([name, gain]) => [`v029-${name}`, Object.freeze({ gain, rate: 1 })])
));
const route = (effect, variant, sound) => Object.freeze({ effect, variant, sound: `v029-${sound}` });
const rules = Object.freeze({
  web: route('summon', 'vines', 'web-tension'),
  'fog-cloud': route('cloud', 'swarm', 'fog-drift'),
  'insect-plague': route('cloud', 'swarm', 'insect-flutter'),
  grease: route('mark', 'ground', 'grease-slick'),
  'black-tentacles': route('summon', 'vortex', 'tentacle-pull'),
  'stinking-cloud': route('summon', 'swarm', 'stinking-bubbles'),
  cloudkill: route('cloud', 'swarm', 'toxic-rush'),
  'sleet-storm': route('cloud', 'storm', 'sleet-rain')
});
export const AREA_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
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
  // Concave centroids can lie outside; random bounding-box samples can miss a
  // narrow ray. Scan between vertex heights and select a real interior span.
  // This is bounded by the native area's existing 64-vertex limit.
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

// null preserves the original fallback exactly. A matching spell with no real
// public template is silent, even with selected targets or self-target flags.
// One arrival per native area; never loop, multiply by target/insect count, or
// replay a sustained/restored/ending effect. No save/damage result is inferred.
export function resolveAreaVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (event.spatial === false || event.geometryMasked === true
    || ['sustain', 'ending'].includes(event.lifecycle?.phase)) return [];
  if (!point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (typeof event.templateId !== 'string' || !event.templateId.trim()) return [];
  const destination = templatePosition(event);
  return destination ? [{ at: vfxTiming(event).impact, name: rule.sound, position: destination }] : [];
}
