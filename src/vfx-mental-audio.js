// Neutral source attempts only. No selected illusion content or condition/result audio.
export const MENTAL_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "animal-friendship": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "antagonize": {
    "effect": "psychic",
    "variant": "rune",
    "style": "field-impulse"
  },
  "arcanists-magic-aura": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "catnap": {
    "effect": "charm",
    "variant": "veil",
    "style": "offset-cells"
  },
  "color-spray": {
    "effect": "illusion",
    "variant": "cone",
    "style": "field-impulse"
  },
  "compelled-duel": {
    "effect": "charm",
    "variant": "tether",
    "style": "convergent-nodes"
  },
  "creation": {
    "effect": "illusion",
    "variant": "rune",
    "style": "open-construction"
  },
  "crown-of-madness": {
    "effect": "charm",
    "variant": "rune",
    "style": "offset-cells"
  },
  "distort-value": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "dominate-person": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "dream": {
    "effect": "psychic",
    "variant": "veil",
    "style": "offset-cells"
  },
  "enemies-abound": {
    "effect": "charm",
    "variant": "rune",
    "style": "offset-cells"
  },
  "fast-friends": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "friends": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "gaseous-form": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "geas": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "hallucinatory-terrain": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "hideous-laughter": {
    "effect": "charm",
    "variant": "rune",
    "style": "offset-cells"
  },
  "illusory-script": {
    "effect": "illusion",
    "variant": "rune",
    "style": "open-construction",
    "preservedCue": "v027-book-pages"
  },
  "incite-greed": {
    "effect": "charm",
    "variant": "rune",
    "style": "convergent-nodes"
  },
  "jims-glowing-coin": {
    "effect": "charm",
    "variant": "orbit",
    "style": "convergent-nodes"
  },
  "magic-mouth": {
    "effect": "illusion",
    "variant": "rune",
    "style": "open-construction"
  },
  "major-image": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "mind-spike": {
    "effect": "psychic",
    "variant": "projectile",
    "style": "field-impulse"
  },
  "minor-illusion": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "mislead": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "modify-memory": {
    "effect": "charm",
    "variant": "rune",
    "style": "offset-cells"
  },
  "nathairs-mischief": {
    "effect": "illusion",
    "variant": "veil",
    "style": "field-impulse"
  },
  "phantasmal-force": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "phantasmal-killer": {
    "effect": "fear",
    "variant": "veil",
    "style": "offset-cells"
  },
  "phantom-steed": {
    "effect": "illusion",
    "variant": "portal",
    "style": "open-construction"
  },
  "seeming": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "silent-image": {
    "effect": "illusion",
    "variant": "veil",
    "style": "open-construction"
  },
  "silvery-barbs": {
    "effect": "charm",
    "variant": "rune",
    "style": "field-impulse"
  },
  "wrathful-smite": {
    "effect": "fear",
    "variant": "weapon",
    "style": "field-impulse"
  },
  "zone-of-truth": {
    "effect": "charm",
    "variant": "rune",
    "style": "field-impulse"
  }
}).map(([id,row]) => [id,Object.freeze(row)])));
export const MENTAL_AUDIO_SPELL_IDS = Object.freeze(Object.keys(MENTAL_AUDIO_MAPPING).filter(id => id !== 'illusory-script'));
const styles = ['convergent-nodes', 'offset-cells', 'open-construction', 'field-impulse'];
export const MENTAL_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v037-${style}`, `v037/${style}.wav`])));
export const MENTAL_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v037-${style}`, Object.freeze({gain:.30, rate:1})])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveMentalVfxAudioCues(event) {
  // Frozen v027 authored book-pages route remains the sole cue for this ID.
  if (event?.spellId === 'illusory-script') return null;
  const row = Object.hasOwn(MENTAL_AUDIO_MAPPING, event?.spellId) ? MENTAL_AUDIO_MAPPING[event.spellId] : null;
  if (!row || event.effect !== row.effect || event.visualVariant !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v037-${row.style}`, position:[...event.source]}];
}
