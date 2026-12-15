import { nativeVfxArea } from './vfx-kernel.js';
import { vfxTiming } from './vfx-timing.js';

// The eight v0.28 files are separate arrangements of archived licensed inputs.
// Keep every v0.27/legacy filename, gain and rate in its existing registry.
const gains = Object.freeze({
  'shield-flash': .46, 'armor-weave': .44, 'sphere-close': .42,
  'faith-answer': .46, 'blade-parry': .48, 'stone-grain': .45,
  'tidal-crash': .50, 'earth-burst': .50
});
export const DEFENSIVE_AUDIO_FILES = Object.freeze(Object.fromEntries(
  Object.keys(gains).map(name => [`v028-${name}`, `v028/${name}.wav`])
));
export const DEFENSIVE_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  Object.entries(gains).map(([name, gain]) => [`v028-${name}`, Object.freeze({ gain, rate: 1 })])
));
const route = (effect, variant, sound, at, self = false) =>
  Object.freeze({ effect, variant, sound: `v028-${sound}`, at, self });
const rules = Object.freeze({
  shield: route('shield', 'shield', 'shield-flash', .10, true),
  'mage-armor': route('shield', 'shield', 'armor-weave', .25, true),
  'resilient-sphere': route('shield', 'shield', 'sphere-close', .30),
  'shield-of-faith': route('shield', 'shield', 'faith-answer', .22, true),
  'blade-ward': route('protection', 'shield', 'blade-parry', .18, true),
  stoneskin: route('protection', 'shield', 'stone-grain', .25, true),
  'tidal-wave': route('force', 'ground', 'tidal-crash', null),
  'erupting-earth': route('force', 'ground', 'earth-burst', null)
});
export const DEFENSIVE_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

function templatePosition(event) {
  // Same real shape/radius validation as the visual; malformed templates never
  // become an invented area cue. A concave polygon's centroid may be outside.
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
  const sample = area.sample(1)[0];
  return sample?.toArray() ?? [area.points[0][0], area.center.y, area.points[0][1]];
}

// null hands off to the untouched legacy resolver. [] is a reviewed spell with
// no currently public recipient or a silent lifecycle phase. Exact identity is
// supplied by the permission-checked projection; manual overrides omit spellId.
// One finite invocation cue, never per-target, looping, or replayed on restore.
export function resolveDefensiveVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (!point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.spatial === false || ['sustain', 'ending'].includes(event.lifecycle?.phase)) return [];
  let destination;
  if (event.templateId) destination = templatePosition(event);
  else if (event.area || rule.variant === 'ground') return [];
  // Prepared native self-target evidence wins over stale selected enemies.
  // A sphere never treats that flag alone as evidence of a recipient/capture.
  else if (rule.self && event.selfTarget === true) destination = event.source;
  else destination = event.targets[0];
  if (!destination) return [];
  return [{ at: event.templateId ? vfxTiming(event).impact : rule.at,
    name: rule.sound, position: [...destination] }];
}
