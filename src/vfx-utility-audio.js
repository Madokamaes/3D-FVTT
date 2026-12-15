// Four neutral source attempts shared deliberately by 51 exact identities.
export const UTILITY_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "alter-self": {
    "effect": "arcane",
    "variant": "veil",
    "style": "texture"
  },
  "ashardalons-stride": {
    "effect": "arcane",
    "variant": "aura",
    "style": "movement"
  },
  "banishment": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "barkskin": {
    "effect": "arcane",
    "variant": "shield",
    "style": "texture"
  },
  "blink": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "chromatic-orb": {
    "effect": "arcane",
    "variant": "projectile",
    "style": "texture"
  },
  "control-water": {
    "effect": "arcane",
    "variant": "vortex",
    "style": "texture"
  },
  "control-wind": {
    "effect": "arcane",
    "variant": "vortex",
    "style": "texture"
  },
  "create-food-and-water": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "create-or-destroy-water": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "dancing-lights": {
    "effect": "arcane",
    "variant": "orbit",
    "style": "texture"
  },
  "darkvision": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "dimension-door": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "dispel-evil-and-good": {
    "effect": "arcane",
    "variant": "vortex",
    "style": "texture"
  },
  "dispel-magic": {
    "effect": "arcane",
    "variant": "vortex",
    "style": "texture"
  },
  "dragons-breath": {
    "effect": "arcane",
    "variant": "cone",
    "style": "texture"
  },
  "earthbind": {
    "effect": "arcane",
    "variant": "vines",
    "style": "texture"
  },
  "elemental-bane": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "enlargereduce": {
    "effect": "arcane",
    "variant": "aura",
    "style": "texture"
  },
  "fabricate": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "far-step": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "goodberry": {
    "effect": "arcane",
    "variant": "aura",
    "style": "texture"
  },
  "gust": {
    "effect": "arcane",
    "variant": "cone",
    "style": "texture"
  },
  "jims-magic-missile": {
    "effect": "arcane",
    "variant": "projectile",
    "style": "texture"
  },
  "knock": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "meld-into-stone": {
    "effect": "arcane",
    "variant": "veil",
    "style": "texture"
  },
  "mending": {
    "effect": "arcane",
    "variant": "contact",
    "style": "texture"
  },
  "message": {
    "effect": "arcane",
    "variant": "rune",
    "style": "communication"
  },
  "misty-step": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "mold-earth": {
    "effect": "arcane",
    "variant": "ground",
    "style": "texture"
  },
  "pass-without-trace": {
    "effect": "shadow-veil",
    "variant": "veil",
    "style": "movement"
  },
  "passwall": {
    "effect": "arcane",
    "variant": "portal",
    "style": "spacefold"
  },
  "planar-binding": {
    "effect": "arcane",
    "variant": "tether",
    "style": "texture"
  },
  "polymorph": {
    "effect": "arcane",
    "variant": "veil",
    "style": "texture"
  },
  "prestidigitation": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "purify-food-and-drink": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "pyrotechnics": {
    "effect": "arcane",
    "variant": "blast",
    "style": "texture"
  },
  "rope-trick": {
    "effect": "rope-trick",
    "variant": "portal",
    "style": "spacefold"
  },
  "sending": {
    "effect": "arcane",
    "variant": "rune",
    "style": "communication"
  },
  "shape-water": {
    "effect": "arcane",
    "variant": "ground",
    "style": "texture"
  },
  "skill-empowerment": {
    "effect": "arcane",
    "variant": "aura",
    "style": "texture"
  },
  "skywrite": {
    "effect": "arcane",
    "variant": "storm",
    "style": "communication"
  },
  "stone-shape": {
    "effect": "arcane",
    "variant": "ground",
    "style": "texture"
  },
  "telekinesis": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "teleportation-circle": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "thaumaturgy": {
    "effect": "arcane",
    "variant": "rune",
    "style": "communication"
  },
  "thunder-step": {
    "effect": "teleport",
    "variant": "vortex",
    "style": "spacefold"
  },
  "tiny-servant": {
    "effect": "arcane",
    "variant": "rune",
    "style": "texture"
  },
  "vortex-warp": {
    "effect": "teleport",
    "variant": "portal",
    "style": "spacefold"
  },
  "water-breathing": {
    "effect": "arcane",
    "variant": "aura",
    "style": "texture"
  },
  "zephyr-strike": {
    "effect": "arcane",
    "variant": "weapon",
    "style": "movement"
  }
}).map(([id,row]) => [id,Object.freeze(row)])));
export const UTILITY_AUDIO_SPELL_IDS = Object.freeze(Object.keys(UTILITY_AUDIO_MAPPING));
const styles = ['movement', 'spacefold', 'texture', 'communication'];
export const UTILITY_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v040-${style}`, `v040/${style}.wav`])));
export const UTILITY_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v040-${style}`, Object.freeze({gain:.30, rate:1})])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveUtilityVfxAudioCues(event) {
  // Exact identity only: native rules, picker, motion and outcome remain untouched.
  const row = Object.hasOwn(UTILITY_AUDIO_MAPPING, event?.spellId) ? UTILITY_AUDIO_MAPPING[event.spellId] : null;
  if (!row || event.effect !== row.effect || event.visualVariant !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v040-${row.style}`, position:[...event.source]}];
}
