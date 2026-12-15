import { nativeVfxArea } from './vfx-kernel.js';
import { offensiveRayAxis } from './vfx-offensive-spells.js';

// Seven exact presentation identities, ten finite recordings. They describe
// attempts only, never hit/save/HP/death/connection or life-transfer results.
const gains = Object.freeze({
  'grasp-charge': .36, 'grasp-snap': .40, 'witch-gather': .36, 'witch-thread': .38,
  'bolt-inhale': .36, 'bolt-fracture': .40, 'chill-grip': .38,
  'wounds-press': .40, 'toll-knell': .38, 'vampiric-fold': .38
});
export const OFFENSIVE_AUDIO_FILES = Object.freeze(Object.fromEntries(
  Object.keys(gains).map(name => [`v031-${name}`, `v031/${name}.wav`])
));
export const OFFENSIVE_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  Object.entries(gains).map(([name, gain]) => [`v031-${name}`, Object.freeze({ gain, rate: 1 })])
));
const route = (effect, variant, cast, release, at = .30) => Object.freeze({
  effect, variant, cast: cast && `v031-${cast}`, release: `v031-${release}`, at
});
const rules = Object.freeze({
  'shocking-grasp': route('lightning', 'contact', 'grasp-charge', 'grasp-snap'),
  'witch-bolt': route('lightning', 'tether', 'witch-gather', 'witch-thread'),
  'lightning-bolt': route('lightning', 'beam', 'bolt-inhale', 'bolt-fracture'),
  'chill-touch': route('necrotic', 'contact', null, 'chill-grip'),
  'inflict-wounds': route('necrotic', 'contact', null, 'wounds-press'),
  'toll-the-dead': route('necrotic', 'rune', null, 'toll-knell', .72),
  'vampiric-touch': route('necrotic', 'contact', null, 'vampiric-fold')
});
export const OFFENSIVE_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

// null preserves the complete legacy route, including scorching-ray and force.
// The bridge already projected public endpoints and capped/deduplicated them.
// We never resolve a native actor, guess a missing point or multiply by targets.
export function resolveOffensiveVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (event.spatial === false || event.geometryMasked === true
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (!point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.templateId) {
    // Same new-only predicate as the beam renderer; polygon shape does not prove
    // a native template type. Near-square/concave/malformed footprints are silent.
    if (event.spellId !== 'lightning-bolt' || typeof event.templateId !== 'string'
      || !event.templateId.trim() || !event.targets.length) return [];
    const axis = offensiveRayAxis(event);
    if (!axis || !nativeVfxArea(event)) return [];
    return [{ at: .62, name: rule.release,
      position: [(axis.a[0] + axis.b[0]) / 2, event.targets[0][1], (axis.a[1] + axis.b[1]) / 2] }];
  }
  // Unsupported custom areas are rejected by the visual. Lightning usage can
  // charge, but its complete release waits for the actual supported template.
  if (event.area && event.spellId !== 'lightning-bolt') return [];
  const cast = event.motion && !event.damageOnly;
  if (event.spellId === 'lightning-bolt') return cast
    ? [{ at: .10, name: rule.cast, position: [...event.source] }] : [];
  const destination = event.targets.find((_, i) => i < 8 && typeof event.targetKeys?.[i] === 'string' && event.targetKeys[i]), cues = [];
  if (rule.cast && cast) cues.push({ at: .10, name: rule.cast, position: [...event.source] });
  if (destination) cues.push({ at: rule.at, name: rule.release, position: [...destination] });
  // Four necrotic identities have one main gesture, placed once. A missing
  // recipient can have neutral source casting, but damage-only cannot recast.
  else if (!rule.cast && cast) cues.push({ at: .10, name: rule.release, position: [...event.source] });
  return cues;
}
