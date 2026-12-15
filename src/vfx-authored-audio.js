import { vfxTiming } from './vfx-timing.js';

// This registry describes only the separately licensed v0.27 recordings. The
// original 52 files, their gains and the force-wall path are never replaced.
const sounds = Object.freeze([
  'flame-ignite', 'flame-impact', 'frost-breath', 'ice-fracture', 'metal-swarm',
  'earth-rise', 'book-pages', 'weapon-swing', 'healing-touch', 'healing-word',
  'holy-descent', 'water-rise', 'sand-flow', 'restoration', 'revival'
]);
export const AUTHORED_AUDIO_FILES = Object.freeze(Object.fromEntries(
  sounds.map(name => [`v027-${name}`, `v027/${name}.wav`])
));
const gains = Object.freeze({
  'healing-touch': .48, 'healing-word': .48, restoration: .48, revival: .48,
  'holy-descent': .5, 'metal-swarm': .5
});
export const AUTHORED_SOUND_PROFILES = Object.freeze(Object.fromEntries(
  sounds.map(name => [`v027-${name}`, Object.freeze({ gain: gains[name] ?? .52, rate: 1 })])
));

const authored = (effect, variant, target, { source = null, at = null, templateOnly = false } = {}) =>
  Object.freeze({ effect, variant, source, target, at, templateOnly });

// Identity is supplied by the existing permission-checked projection. No raw
// item name, Actor, document, arbitrary filename, or guessed element is read.
// Both family and shape must still agree with this exact, reviewed identity.
const rules = Object.freeze({
  'wall-of-fire': authored('wall', 'wall', 'flame-impact', { source: 'flame-ignite', templateOnly: true }),
  'wall-of-stone': authored('wall', 'wall', 'earth-rise', { templateOnly: true }),
  'wall-of-sand': authored('wall', 'wall', 'sand-flow', { templateOnly: true }),
  'wall-of-water': authored('wall', 'wall', 'water-rise', { templateOnly: true }),
  'wall-of-light': authored('wall', 'wall', 'holy-descent', { templateOnly: true }),

  'cure-wounds': authored('heal', 'contact', 'healing-touch', { at: .3 }),
  'healing-word': authored('heal', 'aura', 'healing-word', { at: .3 }),
  'mass-healing-word': authored('heal', 'aura', 'healing-word', { at: .3 }),
  'mass-cure-wounds': authored('heal', 'aura', 'healing-touch', { at: .3 }),
  'prayer-of-healing': authored('heal', 'aura', 'healing-word', { at: .3 }),
  'lesser-restoration': authored('heal', 'contact', 'restoration', { at: .3 }),
  'greater-restoration': authored('heal', 'contact', 'restoration', { at: .3 }),
  // The authored revival recording swells for ~.32 s and peaks at ~.44 s:
  // starting at convergence (.30) aligns its body with the visible rise (.72).
  revivify: authored('heal', 'column', 'revival', { at: .3 }),
  'raise-dead': authored('heal', 'column', 'revival', { at: .3 }),

  'fire-bolt': authored('fire-bolt', 'projectile', 'flame-impact', { source: 'flame-ignite' }),
  'scorching-ray': authored('fire', 'beam', 'flame-impact', { source: 'flame-ignite' }),
  'burning-hands': authored('fire', 'cone', 'flame-impact', { source: 'flame-ignite' }),
  'ray-of-frost': authored('ray-of-frost', 'projectile', 'ice-fracture', { source: 'frost-breath' }),
  'ice-knife': authored('cold', 'projectile', 'ice-fracture', { source: 'frost-breath' }),
  'cone-of-cold': authored('cold', 'cone', 'ice-fracture', { source: 'frost-breath' }),
  'ice-storm': authored('cold', 'storm', 'ice-fracture', { source: 'frost-breath' }),
  'sacred-flame': authored('sacred-flame', 'column', 'holy-descent'),
  'guiding-bolt': authored('guiding-bolt', 'projectile', 'holy-descent'),
  'cloud-of-daggers': authored('cloud', 'orbit', 'metal-swarm', { templateOnly: true }),
  'spiritual-weapon': authored('force', 'weapon', 'weapon-swing'),
  'illusory-script': authored('illusion', 'rune', null, { source: 'book-pages' })
});

export const AUTHORED_AUDIO_SPELL_IDS = Object.freeze(Object.keys(rules));
const point = value => Array.isArray(value) && value.length === 3
  && value.every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

function areaCenter(event) {
  const anchor = event.targets?.find(point);
  if (!anchor) return null;
  const points = event.shape?.points?.map(p => Array.isArray(p) ? p : [p?.x, p?.z]);
  if (!points || points.length < 3 || points.length > 64
    || !points.every(p => p.length === 2 && p.every(Number.isFinite))) return [...anchor];
  let signed = 0, x = 0, z = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const cross = a[0] * b[1] - b[0] * a[1];
    signed += cross; x += (a[0] + b[0]) * cross; z += (a[1] + b[1]) * cross;
  }
  if (Math.abs(signed) > 1e-8) {
    const center = [x / (3 * signed), anchor[1], z / (3 * signed)];
    if (point(center)) return center;
  }
  return [...anchor];
}

// null means "use the untouched legacy resolver"; [] means an authored event
// has no currently public place to sound. Each event has at most one opening
// and one destination, never one sound per target. No loop or timer is created.
export function resolveAuthoredVfxAudioCues(event) {
  if (typeof event?.spellId !== 'string' || !Object.hasOwn(rules, event.spellId)) return null;
  const rule = rules[event.spellId];
  if (event.effect !== rule.effect || event.visualVariant !== rule.variant) return null;
  if (!point(event.source) || !Array.isArray(event.targets) || !event.targets.every(point)) return [];
  if (event.lifecycle?.mode === 'persistent' && ['sustain', 'ending'].includes(event.lifecycle.phase)) return [];

  const cues = [];
  if (event.motion && !event.templateId && rule.source) {
    cues.push({ at: .1, name: `v027-${rule.source}`, position: [...event.source] });
  }
  const destination = event.spatial === false ? null
    : event.templateId ? areaCenter(event)
    : event.area || rule.templateOnly ? null : event.targets.find(point);
  if (destination && rule.target) {
    cues.push({ at: event.templateId ? vfxTiming(event).impact : rule.at ?? vfxTiming(event).impact,
      name: `v027-${rule.target}`, position: [...destination] });
  }
  return cues;
}
