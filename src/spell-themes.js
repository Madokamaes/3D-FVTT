// Keys match the existing catalog. These groups only choose an artist's
// rendering and a one-shot cue. Native activities still supply the geometry.
const list = text => Object.freeze(text.split(' '));
export const themes=Object.freeze({
  elements: list('burning-hands hellish-rebuke aganazzars-scorcher create-bonfire flaming-sphere wall-of-fire ice-knife frostbite tidal-wave witch-bolt'),
  wilds: list('acid-arrow acid-splash poison-spray ray-of-sickness cloudkill gust-of-wind fog-cloud erupting-earth wall-of-stone spike-growth'),
  shadows: list('chill-touch vampiric-touch blight bestow-curse ray-of-enfeeblement enervation arms-of-hadar black-tentacles hunters-mark entangle'),
  grace: list('spare-the-dying prayer-of-healing aid lesser-restoration greater-restoration remove-curse guidance heroism sanctuary death-ward'),
  control: list('sleep slow hold-person hold-monster charm-person fear confusion silence hypnotic-pattern bane'),
  arcana: list('counterspell dispel-magic misty-step darkness leomunds-tiny-hut wall-of-force chromatic-orb cloud-of-daggers fly spiritual-weapon')
});
export const themedIds=Object.freeze(Object.values(themes).flat());
export const attachedIds=list('witch-bolt chill-touch vampiric-touch bestow-curse ray-of-enfeeblement enervation hunters-mark aid guidance heroism sanctuary death-ward hold-person hold-monster charm-person bane fly spiritual-weapon');
export const heldAreas=list('create-bonfire flaming-sphere wall-of-fire cloudkill gust-of-wind fog-cloud wall-of-stone spike-growth black-tentacles entangle sleep slow fear confusion silence hypnotic-pattern darkness leomunds-tiny-hut wall-of-force cloud-of-daggers');
export const groupHealing=list('mass-cure-wounds mass-healing-word prayer-of-healing');
// A creature selection cannot substitute for any of these footprints.
export const templateOnly=list('burning-hands aganazzars-scorcher wall-of-fire tidal-wave cloudkill gust-of-wind fog-cloud erupting-earth wall-of-stone spike-growth arms-of-hadar black-tentacles entangle fear silence hypnotic-pattern darkness leomunds-tiny-hut wall-of-force cloud-of-daggers');
