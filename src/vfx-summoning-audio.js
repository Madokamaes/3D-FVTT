// Finite neutral source invocations; never detection results or target conditions.
export const SUMMONING_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "animal-messenger": {
    "style": "service-invocation",
    "variant": "swarm"
  },
  "animate-dead": {
    "style": "summon-invocation",
    "variant": "swarm"
  },
  "animate-objects": {
    "style": "object-shaping",
    "variant": "orbit"
  },
  "arcane-hand": {
    "style": "object-shaping",
    "variant": "column"
  },
  "conjure-elemental": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "conjure-minor-elementals": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "danse-macabre": {
    "style": "summon-invocation",
    "variant": "swarm"
  },
  "find-familiar": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "find-steed": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "flock-of-familiars": {
    "style": "summon-invocation",
    "variant": "swarm"
  },
  "galders-speedy-courier": {
    "style": "service-invocation",
    "variant": "portal"
  },
  "galders-tower": {
    "style": "object-shaping",
    "variant": "rune"
  },
  "guardian-of-faith": {
    "style": "spiritual-guard-invocation",
    "variant": "column"
  },
  "infernal-calling": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "mage-hand": {
    "style": "object-shaping",
    "variant": "rune"
  },
  "mordenkainens-faithful-hound": {
    "style": "spiritual-guard-invocation",
    "variant": "portal"
  },
  "secret-chest": {
    "style": "service-invocation",
    "variant": "portal"
  },
  "spirit-of-death": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-aberration-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-beast-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-celestial": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-construct-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-draconic-spirit": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-elemental-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-fey-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-greater-demon": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-lesser-demon": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-shadowspawn-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "summon-undead-tce": {
    "style": "summon-invocation",
    "variant": "portal"
  },
  "tensers-floating-disk": {
    "style": "object-shaping",
    "variant": "orbit"
  },
  "unseen-servant": {
    "style": "service-invocation",
    "variant": "rune"
  },
  "watery-sphere": {
    "style": "object-shaping",
    "variant": "vortex"
  }
}).map(([id,row]) => [id, Object.freeze(row)])));
export const SUMMONING_AUDIO_SPELL_IDS = Object.freeze(Object.keys(SUMMONING_AUDIO_MAPPING));
const styles = ['summon-invocation', 'object-shaping', 'service-invocation', 'spiritual-guard-invocation'];
export const SUMMONING_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v038-${style}`, `v038/${style}.wav`])));
export const SUMMONING_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v038-${style}`, Object.freeze({gain:.30, rate:1})])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveSummoningVfxAudioCues(event) {
  const row = Object.hasOwn(SUMMONING_AUDIO_MAPPING, event?.spellId) ? SUMMONING_AUDIO_MAPPING[event.spellId] : null;
  if (!row || event.effect !== 'summon' || event.visualVariant !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v038-${row.style}`, position:[...event.source]}];
}
