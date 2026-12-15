// Five deliberate shared source gestures; no target, rule result or loop audio.
export const COMBAT_NATURE_LEGACY_AUDIO_IDS = Object.freeze(["burning-hands", "cloud-of-daggers", "fire-bolt", "guiding-bolt", "ice-storm", "ray-of-frost", "sacred-flame"]);
export const COMBAT_NATURE_AUDIO_MAPPING = Object.freeze(Object.fromEntries(Object.entries({
  "aganazzars-scorcher": {
    "effect": "fire",
    "variant": "beam",
    "style": "air"
  },
  "arms-of-hadar": {
    "effect": "necrotic",
    "variant": "vortex",
    "style": "impulse"
  },
  "bestow-curse": {
    "effect": "necrotic",
    "variant": "rune",
    "style": "fiber"
  },
  "blight": {
    "effect": "necrotic",
    "variant": "swarm",
    "style": "fiber"
  },
  "blinding-smite": {
    "effect": "divine-smite",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "blindnessdeafness": {
    "effect": "necrotic",
    "variant": "veil",
    "style": "fiber"
  },
  "booming-bladetce": {
    "effect": "thunder",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "branding-smite": {
    "effect": "divine-smite",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "contagion": {
    "effect": "poison",
    "variant": "swarm",
    "style": "fiber"
  },
  "continual-flame": {
    "effect": "fire",
    "variant": "column",
    "style": "fiber"
  },
  "control-flames": {
    "effect": "fire",
    "variant": "rune",
    "style": "fiber"
  },
  "cordon-of-arrows": {
    "effect": "thorns",
    "variant": "weapon",
    "style": "fiber"
  },
  "create-bonfire": {
    "effect": "fire",
    "variant": "column",
    "style": "fiber"
  },
  "dawn": {
    "effect": "sacred-flame",
    "variant": "storm",
    "style": "fiber"
  },
  "daylight": {
    "effect": "sacred-flame",
    "variant": "column",
    "style": "fiber"
  },
  "dust-devil": {
    "effect": "cloud",
    "variant": "vortex",
    "style": "fiber"
  },
  "earth-tremor": {
    "effect": "force",
    "variant": "blast",
    "style": "impulse"
  },
  "elemental-weapon": {
    "effect": "mark",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "enervation": {
    "effect": "necrotic",
    "variant": "beam",
    "style": "air"
  },
  "ensnaring-strike": {
    "effect": "ensnare",
    "variant": "vines",
    "style": "fiber"
  },
  "entangle": {
    "effect": "ensnare",
    "variant": "vines",
    "style": "fiber"
  },
  "faerie-fire": {
    "effect": "mark",
    "variant": "rune",
    "style": "fiber"
  },
  "feign-death": {
    "effect": "feign-death",
    "variant": "veil",
    "style": "fiber"
  },
  "flame-arrows": {
    "effect": "fire",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "flame-strike": {
    "effect": "fire",
    "variant": "column",
    "style": "impulse"
  },
  "flaming-sphere": {
    "effect": "fire",
    "variant": "orbit",
    "style": "fiber"
  },
  "frost-finger": {
    "effect": "cold",
    "variant": "cone",
    "style": "frost"
  },
  "frostbite": {
    "effect": "cold",
    "variant": "contact",
    "style": "frost"
  },
  "gentle-repose": {
    "effect": "necrotic",
    "variant": "veil",
    "style": "fiber"
  },
  "glyph-of-warding": {
    "effect": "mark",
    "variant": "rune",
    "style": "fiber"
  },
  "green-flame-blade": {
    "effect": "fire",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "gust-of-wind": {
    "effect": "wind",
    "variant": "beam",
    "style": "air"
  },
  "hail-of-thorns": {
    "effect": "thorns",
    "variant": "swarm",
    "style": "fiber"
  },
  "hellish-rebuke": {
    "effect": "fire",
    "variant": "column",
    "style": "impulse"
  },
  "holy-weapon": {
    "effect": "mark",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "hunters-mark": {
    "effect": "mark",
    "variant": "rune",
    "style": "fiber"
  },
  "immolation": {
    "effect": "fire",
    "variant": "column",
    "style": "fiber"
  },
  "infestation": {
    "effect": "poison",
    "variant": "swarm",
    "style": "fiber"
  },
  "life-transference": {
    "effect": "necrotic",
    "variant": "tether",
    "style": "air"
  },
  "light": {
    "effect": "sacred-flame",
    "variant": "rune",
    "style": "fiber"
  },
  "lightning-lure": {
    "effect": "lightning",
    "variant": "tether",
    "style": "air"
  },
  "magic-missile": {
    "effect": "magic-missile",
    "variant": "projectile",
    "style": "frost"
  },
  "magic-weapon": {
    "effect": "mark",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "maximilians-earthen-grasp": {
    "effect": "force",
    "variant": "vines",
    "style": "fiber"
  },
  "melfs-minute-meteors": {
    "effect": "fire",
    "variant": "orbit",
    "style": "fiber"
  },
  "moonbeam": {
    "effect": "sacred-flame",
    "variant": "column",
    "style": "fiber"
  },
  "negative-energy-flood": {
    "effect": "necrotic",
    "variant": "swarm",
    "style": "impulse"
  },
  "ray-of-enfeeblement": {
    "effect": "necrotic",
    "variant": "beam",
    "style": "air"
  },
  "rimes-binding-ice": {
    "effect": "cold",
    "variant": "cone",
    "style": "frost"
  },
  "searing-smite": {
    "effect": "fire",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "shadow-blade": {
    "effect": "mark",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "sickening-radiance": {
    "effect": "sacred-flame",
    "variant": "storm",
    "style": "fiber"
  },
  "snare": {
    "effect": "ensnare",
    "variant": "vines",
    "style": "fiber"
  },
  "snillocs-snowball-swarm": {
    "effect": "cold",
    "variant": "storm",
    "style": "frost"
  },
  "speak-with-dead": {
    "effect": "necrotic",
    "variant": "rune",
    "style": "fiber"
  },
  "spike-growth": {
    "effect": "thorns",
    "variant": "ground",
    "style": "fiber"
  },
  "spirit-guardians": {
    "effect": "spirit-guardians",
    "variant": "orbit",
    "style": "fiber"
  },
  "spirit-shroud": {
    "effect": "necrotic",
    "variant": "orbit",
    "style": "fiber"
  },
  "spray-of-cards": {
    "effect": "force",
    "variant": "projectile",
    "style": "metalpaper"
  },
  "storm-sphere": {
    "effect": "force",
    "variant": "storm",
    "style": "fiber"
  },
  "sunbeam": {
    "effect": "sacred-flame",
    "variant": null,
    "style": "air"
  },
  "sunburst": {
    "effect": "sacred-flame",
    "variant": null,
    "style": "impulse"
  },
  "tashas-caustic-brew-tce": {
    "effect": "acid",
    "variant": "cone",
    "style": "air"
  },
  "thunderclap": {
    "effect": "thunder",
    "variant": "blast",
    "style": "impulse"
  },
  "thunderous-smite": {
    "effect": "thunder",
    "variant": "weapon",
    "style": "metalpaper"
  },
  "transmute-rock": {
    "effect": "force",
    "variant": "ground",
    "style": "fiber"
  },
  "vitriolic-sphere": {
    "effect": "acid",
    "variant": "blast",
    "style": "impulse"
  },
  "wither-and-bloom": {
    "effect": "necrotic",
    "variant": "swarm",
    "style": "impulse"
  },
  "word-of-radiance": {
    "effect": "sacred-flame",
    "variant": "blast",
    "style": "impulse"
  }
}).map(([id,row]) => [id,Object.freeze(row)])));
export const COMBAT_NATURE_AUDIO_SPELL_IDS = Object.freeze(Object.keys(COMBAT_NATURE_AUDIO_MAPPING));
const styles = ['air', 'frost', 'impulse', 'metalpaper', 'fiber'];
export const COMBAT_NATURE_AUDIO_FILES = Object.freeze(Object.fromEntries(styles.map(style => [`v041-${style}`, `v041/${style}.wav`])));
export const COMBAT_NATURE_SOUND_PROFILES = Object.freeze(Object.fromEntries(styles.map(style => [`v041-${style}`, Object.freeze({gain:.30, rate:1})])));
// Event-relative seconds measured from final PCM; centered 10 ms RMS peak.
export const COMBAT_NATURE_AUDIO_TIMING = Object.freeze(Object.fromEntries(Object.entries({
  "air": {
    "at": 0.1,
    "onset": 0.11238095238095239,
    "rmsPeak": 0.4478004535147392,
    "duration": 0.48
  },
  "frost": {
    "at": 0.1,
    "onset": 0.12029478458049887,
    "rmsPeak": 0.38063492063492066,
    "duration": 0.5
  },
  "impulse": {
    "at": 0.1,
    "onset": 0.10748299319727891,
    "rmsPeak": 0.1463265306122449,
    "duration": 0.46
  },
  "metalpaper": {
    "at": 0.1,
    "onset": 0.10723356009070295,
    "rmsPeak": 0.13031746031746033,
    "duration": 0.54
  },
  "fiber": {
    "at": 0.1,
    "onset": 0.10850340136054422,
    "rmsPeak": 0.16687074829931975,
    "duration": 0.64
  }
}).map(([style,row]) => [style,Object.freeze(row)])));
const key = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
export function resolveCombatNatureVfxAudioCues(event) {
  const row = Object.hasOwn(COMBAT_NATURE_AUDIO_MAPPING, event?.spellId) ? COMBAT_NATURE_AUDIO_MAPPING[event.spellId] : null;
  // Sunbeam/Sunburst genuinely omit variant in the native Activity projection.
  // A caller-supplied beam/blast override must retain fallback, not expand identity.
  if (!row || event.effect !== row.effect || (event.visualVariant ?? null) !== row.variant) return null;
  if (event.templateId != null || event.spatial === false || event.geometryMasked === true
    || event.damageOnly === true || !event.motion || !key(event.sourceKey) || !point(event.source)
    || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (![undefined, 'opening'].includes(event.lifecycle?.phase)) return [];
  if (event.lifecycle?.mode === 'persistent' && !key(event.lifecycle.key)) return [];
  return [{at:.10, name:`v041-${row.style}`, position:[...event.source]}];
}
