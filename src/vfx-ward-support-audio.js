// Neutral source attempts only. No counterspell, protection, buff, healing or success result audio.
export const WARD_SUPPORT_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "absorb-elements": {
    "effect": "protection",
    "variant": "shield",
    "style": "wardweave"
  },
  "alarm": {
    "effect": "protection",
    "variant": "rune",
    "style": "publicward"
  },
  "arcane-lock": {
    "effect": "protection",
    "variant": "rune",
    "style": "wardweave"
  },
  "aura-of-life": {
    "effect": "heal",
    "variant": "aura",
    "style": "restore"
  },
  "aura-of-purity": {
    "effect": "heal",
    "variant": "aura",
    "style": "restore"
  },
  "aura-of-vitality": {
    "effect": "heal",
    "variant": "aura",
    "style": "restore"
  },
  "beacon-of-hope": {
    "effect": "protection",
    "variant": "aura",
    "style": "wardweave"
  },
  "ceremony": {
    "effect": "bless",
    "variant": "rune",
    "style": "wardweave"
  },
  "circle-of-power": {
    "effect": "protection",
    "variant": "aura",
    "style": "publicward"
  },
  "counterspell": {
    "effect": "protection",
    "variant": "shield",
    "style": "wardweave"
  },
  "crusaders-mantle": {
    "effect": "bless",
    "variant": "aura",
    "style": "publicward"
  },
  "death-ward": {
    "effect": "protection",
    "variant": "shield",
    "style": "wardweave"
  },
  "divine-favor": {
    "effect": "bless",
    "variant": "weapon",
    "style": "reinforce"
  },
  "enhance-ability": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "expeditious-retreat": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "false-life": {
    "effect": "heal",
    "variant": "aura",
    "style": "restore"
  },
  "feather-fall": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "fire-shield": {
    "effect": "shield",
    "variant": "shield",
    "style": "wardweave"
  },
  "fly": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "freedom-of-movement": {
    "effect": "protection",
    "variant": "aura",
    "style": "reinforce"
  },
  "hallow": {
    "effect": "protection",
    "variant": "aura",
    "style": "publicward"
  },
  "healing-spirit": {
    "effect": "heal",
    "variant": "orbit",
    "style": "restore"
  },
  "intellect-fortress-tce": {
    "effect": "protection",
    "variant": "shield",
    "style": "wardweave"
  },
  "jump": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "kinetic-jaunt": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "leomunds-tiny-hut": {
    "effect": "protection",
    "variant": "shield",
    "style": "publicward"
  },
  "levitate": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "longstrider": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "magic-circle": {
    "effect": "protection",
    "variant": "rune",
    "style": "publicward"
  },
  "mordenkainens-private-sanctum": {
    "effect": "protection",
    "variant": "shield",
    "style": "publicward"
  },
  "motivational-speech": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "nondetection": {
    "effect": "protection",
    "variant": "shield",
    "style": "wardweave"
  },
  "power-word-heal": {
    "effect": "heal",
    "variant": null,
    "style": "restore"
  },
  "protection-from-energy": {
    "effect": "protection",
    "variant": "aura",
    "style": "wardweave"
  },
  "protection-from-evil-and-good": {
    "effect": "protection",
    "variant": "aura",
    "style": "wardweave"
  },
  "protection-from-poison": {
    "effect": "protection",
    "variant": "aura",
    "style": "wardweave"
  },
  "remove-curse": {
    "effect": "heal",
    "variant": "contact",
    "style": "restore"
  },
  "resistance": {
    "effect": "protection",
    "variant": "aura",
    "style": "wardweave"
  },
  "spare-the-dying": {
    "effect": "heal",
    "variant": "contact",
    "style": "restore"
  },
  "spider-climb": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  },
  "warding-bond": {
    "effect": "protection",
    "variant": "tether",
    "style": "wardweave"
  },
  "warding-wind": {
    "effect": "protection",
    "variant": "vortex",
    "style": "publicward"
  },
  "water-walk": {
    "effect": "bless",
    "variant": "aura",
    "style": "reinforce"
  }
}).map(([id,row]) => [id,Object.freeze(row)])));
export const WARD_SUPPORT_AUDIO_SPELL_IDS = Object.freeze(Object.keys(WARD_SUPPORT_AUDIO_MAPPING));
const styles = ['wardweave', 'publicward', 'reinforce', 'restore'];
export const WARD_SUPPORT_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v039-${style}`, `v039/${style}.wav`])));
export const WARD_SUPPORT_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v039-${style}`, Object.freeze({gain:.30, rate:1})])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveWardSupportVfxAudioCues(event) {
  // Gate Seal has no exported Activity and deliberately retains legacy fallback.
  const row = Object.hasOwn(WARD_SUPPORT_AUDIO_MAPPING, event?.spellId) ? WARD_SUPPORT_AUDIO_MAPPING[event.spellId] : null;
  if (!row || event.effect !== row.effect || event.visualVariant !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v039-${row.style}`, position:[...event.source]}];
}
