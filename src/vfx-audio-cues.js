import { COMBAT_NATURE_AUDIO_FILES, COMBAT_NATURE_SOUND_PROFILES, resolveCombatNatureVfxAudioCues } from './spell-fx-audio-v041.js';
import {FAB_AUDIO_FILES,FAB_SOUND_PROFILES} from './vfx-fab-audio.js';
import { UTILITY_AUDIO_FILES, UTILITY_SOUND_PROFILES, resolveUtilityVfxAudioCues } from './vfx-utility-audio.js';
import { WARD_SUPPORT_AUDIO_FILES, WARD_SUPPORT_SOUND_PROFILES, resolveWardSupportVfxAudioCues } from './vfx-ward-support-audio.js';
import { SUMMONING_AUDIO_FILES, SUMMONING_SOUND_PROFILES, resolveSummoningVfxAudioCues } from './vfx-summoning-audio.js';
import { MENTAL_AUDIO_FILES, MENTAL_SOUND_PROFILES, resolveMentalVfxAudioCues } from './vfx-mental-audio.js';
import { DIVINATION_AUDIO_FILES, DIVINATION_SOUND_PROFILES, resolveDivinationVfxAudioCues } from './vfx-divination-audio.js';
import { CONTROL_AUDIO_FILES, CONTROL_SOUND_PROFILES, resolveControlVfxAudioCues } from './vfx-control-audio.js';
import { ILLUSION_AUDIO_FILES, ILLUSION_SOUND_PROFILES, resolveIllusionVfxAudioCues } from './vfx-illusion-audio.js';
import { FORCE_PSYCHIC_AUDIO_FILES, FORCE_PSYCHIC_SOUND_PROFILES, resolveForcePsychicVfxAudioCues } from './vfx-force-psychic-audio.js';
import { ELEMENTAL_AUDIO_FILES, ELEMENTAL_SOUND_PROFILES, resolveElementalVfxAudioCues } from './vfx-elemental-audio.js';
import { OFFENSIVE_AUDIO_FILES, OFFENSIVE_SOUND_PROFILES, resolveOffensiveVfxAudioCues } from './vfx-offensive-audio.js';
import { SUPPORT_AUDIO_FILES, SUPPORT_SOUND_PROFILES, resolveSupportVfxAudioCues } from './vfx-support-audio.js';
import { vfxTiming } from './vfx-timing.js';
import { AREA_AUDIO_FILES, AREA_SOUND_PROFILES, resolveAreaVfxAudioCues } from './vfx-area-audio.js';
import { AUTHORED_AUDIO_FILES, AUTHORED_SOUND_PROFILES, resolveAuthoredVfxAudioCues } from './vfx-authored-audio.js';
import { DEFENSIVE_AUDIO_FILES, DEFENSIVE_SOUND_PROFILES, resolveDefensiveVfxAudioCues } from './vfx-defensive-audio.js';

const names = Object.freeze([
  "lightning-cast", "lightning-hit", "ice-cast", "ice-hit", "fire-cast", "fire-hit", "acid-cast", "acid-hit",
  "poison-cast", "poison-hit", "wind-cast", "wind-hit", "thunder-cast", "thunder-hit", "force-cast", "force-hit",
  "psychic-cast", "psychic-hit", "holy-cast", "smite-hit", "heal", "twilight", "necrotic-cast", "feign-death", "fear",
  "shield", "protection", "bless", "portal-cast", "portal-hit", "summon", "book-pages", "book-ink", "knife-hit",
  "claw-hit", "mark", "rope", "arcane-cast", "arcane-hit", "cloud-rumble"
]);
export const VFX_AUDIO_FILES = Object.freeze({
  ...FAB_AUDIO_FILES,
  ...Object.fromEntries(names.map(name => [`vfx-${name}`, `vfx-${name}.wav`])),
  ...AUTHORED_AUDIO_FILES, ...DEFENSIVE_AUDIO_FILES, ...AREA_AUDIO_FILES, ...SUPPORT_AUDIO_FILES, ...OFFENSIVE_AUDIO_FILES, ...ELEMENTAL_AUDIO_FILES, ...FORCE_PSYCHIC_AUDIO_FILES, ...ILLUSION_AUDIO_FILES, ...CONTROL_AUDIO_FILES, ...DIVINATION_AUDIO_FILES, ...MENTAL_AUDIO_FILES, ...SUMMONING_AUDIO_FILES, ...WARD_SUPPORT_AUDIO_FILES, ...UTILITY_AUDIO_FILES, ...COMBAT_NATURE_AUDIO_FILES
});
const polishedGains = Object.freeze({ 'lightning-hit': .76, 'ice-hit': .74, 'smite-hit': .78,
  'portal-hit': .62, 'heal': .52, 'twilight': .5 });
export const VFX_SOUND_PROFILES = Object.freeze({ ...Object.fromEntries(names.map(name => [`vfx-${name}`, Object.freeze({
  gain: polishedGains[name] ?? (["book-pages", "book-ink", "mark", "rope"].includes(name) ? .43 : name.endsWith("hit") ? .6 : .52),
  rate: 1
})])), ...AUTHORED_SOUND_PROFILES, ...DEFENSIVE_SOUND_PROFILES, ...AREA_SOUND_PROFILES, ...SUPPORT_SOUND_PROFILES, ...OFFENSIVE_SOUND_PROFILES, ...ELEMENTAL_SOUND_PROFILES, ...FORCE_PSYCHIC_SOUND_PROFILES, ...ILLUSION_SOUND_PROFILES, ...CONTROL_SOUND_PROFILES, ...DIVINATION_SOUND_PROFILES, ...MENTAL_SOUND_PROFILES, ...SUMMONING_SOUND_PROFILES, ...WARD_SUPPORT_SOUND_PROFILES, ...UTILITY_SOUND_PROFILES, ...COMBAT_NATURE_SOUND_PROFILES, ...FAB_SOUND_PROFILES });

const pair = (cast, hit, sourceOnly = false) => Object.freeze({ cast: cast && `vfx-${cast}`, hit: hit && `vfx-${hit}`, sourceOnly });
const profiles = Object.freeze({
  fire: pair("fire-cast", "fire-hit"), "fire-bolt": pair("fire-cast", "fire-hit"),
  lightning: pair("lightning-cast", "lightning-hit"), cold: pair("ice-cast", "ice-hit"), "ray-of-frost": pair("ice-cast", "ice-hit"),
  acid: pair("acid-cast", "acid-hit"), poison: pair("poison-cast", "poison-hit"),
  wind: pair("wind-cast", "wind-hit"), thunder: pair("thunder-cast", "thunder-hit"),
  force: pair("force-cast", "force-hit"), psychic: pair("psychic-cast", "psychic-hit"),
  arcane: pair("arcane-cast", "arcane-hit"), "magic-missile": pair("arcane-cast", "arcane-hit"),
  "divine-smite": pair("holy-cast", "smite-hit"), "divine-soul": pair("holy-cast", null),
  "radiant-form": pair("holy-cast", null), "divine-intervention": pair("holy-cast", "smite-hit"),
  "guiding-bolt": pair("holy-cast", "smite-hit"), "sacred-flame": pair("holy-cast", "smite-hit"),
  heal: pair("heal", null, true), "twilight-sanctuary": pair("twilight", null, true), "steps-of-night": pair("twilight", null, true),
  necrotic: pair("necrotic-cast", "fear"), "feign-death": pair("feign-death", null, true), fear: pair("fear", null, true),
  shield: pair("shield", null, true), protection: pair("protection", null, true), bless: pair("bless", null, true),
  divination: pair("book-ink", null, true), charm: pair("psychic-cast", null, true), illusion: pair("psychic-cast", null, true),
  teleport: pair("portal-cast", "portal-hit"), summon: pair("summon", "portal-hit"),
  "spirit-guardians": pair("holy-cast", "twilight"), cloud: pair("cloud-rumble", "cloud-rumble"),
  wall: pair("force-cast", "force-hit"), ensnare: pair("rope", "rope"), thorns: pair("rope", "claw-hit"),
  "manifest-mind": pair("book-pages", "book-ink"), "rope-trick": pair("rope", "portal-hit"),
  "sneak-attack": pair(null, "knife-hit"), "precision-strike": pair(null, "knife-hit"), "claw-strike": pair(null, "claw-hit"),
  dash: pair("wind-cast", null, true), disengage: pair("wind-hit", null, true), hide: pair("necrotic-cast", null, true),
  aim: pair("mark", null, true), mark: pair("mark", null, true), "shadow-veil": pair("necrotic-cast", null, true)
});
const point = value => Array.isArray(value) && value.length === 3 && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

function nativeCenter(event) {
  const fallback = event.targets?.find(point);
  if (!fallback) return null;
  const points = event.shape?.points?.map(p => Array.isArray(p) ? p : [p?.x, p?.z]);
  if (!points || points.length < 3 || points.length > 64 || !points.every(p => p.length === 2 && p.every(Number.isFinite))) return [...fallback];
  let signed = 0, x = 0, z = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length], cross = a[0] * b[1] - b[0] * a[1];
    signed += cross; x += (a[0] + b[0]) * cross; z += (a[1] + b[1]) * cross;
  }
  if (Math.abs(signed) > 1e-8) {
    const center = [x / (3 * signed), fallback[1], z / (3 * signed)];
    if (point(center)) return center;
  }
  return [...fallback];
}

// One source and one destination cue per deduplicated visual event. A native
// template stage has motion=null and only one area cue. Usage before the real
// template cannot invent an early hit, even when targets are already selected.
export function resolveVfxAudioCues(event, profile = {}) {
  if (!point(event?.source)) return [];
  const wardSupport = resolveWardSupportVfxAudioCues(event);
  if (wardSupport !== null) return wardSupport;
  const summoning = resolveSummoningVfxAudioCues(event);
  if (summoning !== null) return summoning;
  const mental = resolveMentalVfxAudioCues(event);
  if (mental !== null) return mental;
  const divination = resolveDivinationVfxAudioCues(event);
  if (divination !== null) return divination;
  const control = resolveControlVfxAudioCues(event);
  if (control !== null) return control;
  const illusion = resolveIllusionVfxAudioCues(event);
  if (illusion !== null) return illusion;
  const forcePsychic = resolveForcePsychicVfxAudioCues(event);
  if (forcePsychic !== null) return forcePsychic;
  const elemental = resolveElementalVfxAudioCues(event);
  if (elemental !== null) return elemental;
  const offensive = resolveOffensiveVfxAudioCues(event);
  if (offensive !== null) return offensive;
  const support = resolveSupportVfxAudioCues(event);
  if (support !== null) return support;
  const area = resolveAreaVfxAudioCues(event);
  if (area !== null) return area;
  const authored = resolveAuthoredVfxAudioCues(event);
  if (authored !== null) return authored;
  const defensive = resolveDefensiveVfxAudioCues(event);
  if (defensive !== null) return defensive;
  const utility = resolveUtilityVfxAudioCues(event);
  if (utility !== null) return utility;
  const combatNature = resolveCombatNatureVfxAudioCues(event);
  if (combatNature !== null) return combatNature;
  // The pooled fireball and original mundane attacks retain their existing
  // runtime scheduling and recordings in CombatEffects.
  if (["fireball", "melee", "ranged"].includes(event.effect)) return [];
  const definition = profiles[event.effect] ?? { cast: profile.cast, hit: profile.hit, sourceOnly: false };
  const cues = [], source = [...event.source];
  if ((event.motion || definition.sourceOnly) && !event.templateId && definition.cast) cues.push({ at: .1, name: definition.cast, position: source });
  const destination = event.spatial === false ? null : event.templateId ? nativeCenter(event) : !event.area ? event.targets?.find(point) : null;
  const hitName = definition.hit ?? (event.templateId && definition.sourceOnly ? definition.cast : null);
  if (destination && hitName) {
    const at = vfxTiming(event).impact;
    cues.push({ at, name: hitName, position: [...destination] });
  }
  return cues;
}

