// Finite neutral source invocations; never detection results or target conditions.
export const DIVINATION_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "arcane-eye": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "augury": {
    "style": "oracle-invocation",
    "variant": "rune"
  },
  "beast-bond": {
    "style": "language-knowledge",
    "variant": "tether"
  },
  "beast-sense": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "borrowed-knowledge": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "clairvoyance": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "commune": {
    "style": "oracle-invocation",
    "variant": "rune"
  },
  "comprehend-languages": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "contact-other-plane": {
    "style": "oracle-invocation",
    "variant": "portal"
  },
  "detect-evil-and-good": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "detect-poison-and-disease": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "detect-thoughts": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "divination": {
    "style": "oracle-invocation",
    "variant": "rune"
  },
  "find-traps": {
    "style": "locate-search",
    "variant": "rune"
  },
  "identify": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "legend-lore": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "locate-animals-or-plants": {
    "style": "locate-search",
    "variant": "rune"
  },
  "locate-creature": {
    "style": "locate-search",
    "variant": "rune"
  },
  "locate-object": {
    "style": "locate-search",
    "variant": "rune"
  },
  "scrying": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "see-invisibility": {
    "style": "sensing-sweep",
    "variant": "rune"
  },
  "speak-with-animals": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "telepathic-bond": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "tongues": {
    "style": "language-knowledge",
    "variant": "rune"
  },
  "true-strike": {
    "style": "sensing-sweep",
    "variant": "rune"
  }
}).map(([id,row]) => [id, Object.freeze(row)])));
export const DIVINATION_AUDIO_SPELL_IDS = Object.freeze(Object.keys(DIVINATION_AUDIO_MAPPING));
const styles = ['sensing-sweep', 'locate-search', 'language-knowledge', 'oracle-invocation'];
export const DIVINATION_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v036-${style}`, `v036/${style}.wav`])));
export const DIVINATION_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v036-${style}`, Object.freeze({gain:.30, rate:1})])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveDivinationVfxAudioCues(event) {
  const row = Object.hasOwn(DIVINATION_AUDIO_MAPPING, event?.spellId) ? DIVINATION_AUDIO_MAPPING[event.spellId] : null;
  if (!row || event.effect !== 'divination' || event.visualVariant !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v036-${row.style}`, position:[...event.source]}];
}
