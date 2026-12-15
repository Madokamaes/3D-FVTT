// Eight finite invocation gestures. No target/result sounds, loops, restored
// playback or changes to legacy audio/mixer behavior. Exact projection IDs only.
const gains = Object.freeze({
  'bless-weave': .38, 'aid-brace': .40, 'guidance-turn': .36, 'heroism-unfurl': .38,
  'sanctuary-drape': .36, 'detect-fold': .36, 'haste-cuts': .38, 'bane-fray': .38
});
export const SUPPORT_AUDIO_FILES = Object.freeze(Object.fromEntries(
  Object.keys(gains).map(name => [`v030-${name}`, `v030/${name}.wav`])
));
export const SUPPORT_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  Object.entries(gains).map(([name, gain]) => [`v030-${name}`, Object.freeze({ gain, rate: 1 })])
));
const route = (effect, variant, sound) => Object.freeze({ effect, variant, sound: `v030-${sound}` });
const rules = Object.freeze({
  bless: route('bless', 'aura', 'bless-weave'),
  aid: route('heal', 'aura', 'aid-brace'),
  guidance: route('bless', 'aura', 'guidance-turn'),
  heroism: route('bless', 'aura', 'heroism-unfurl'),
  sanctuary: route('protection', 'aura', 'sanctuary-drape'),
  'detect-magic': route('divination', 'rune', 'detect-fold'),
  haste: route('bless', 'aura', 'haste-cuts'),
  bane: route('charm', 'aura', 'bane-fray')
});
export const SUPPORT_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

// null preserves the complete old path, including every force-wall cue. A
// matching usage may have no public target: only its permission-checked source
// is heard. Template stages cannot produce a second or relocated invocation.
// The bridge/view retain source visibility, background and window guards;
// this pure resolver never reads native actor/item/result/detection state.
export function resolveSupportVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (event.spatial === false || event.geometryMasked === true || event.area || event.templateId
    || ['sustain', 'ending', 'restore', 'restored', 'ended'].includes(event.lifecycle?.phase)) return [];
  if (!point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  return [{ at: .10, name: rule.sound, position: [...event.source] }];
}
