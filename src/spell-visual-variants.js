import { spellRecord, featureRecord } from "./spell-catalog.js";
import { classSpells } from './class-performances.js';

// Shape and element are independent. A fire ray, a wall of flame and a smite
// keep their existing element profile but no longer share one generic burst.
// These are short visual cues, never geometry, targeting or persistent rules.
export const VISUAL_VARIANT_TYPES = Object.freeze([
  "projectile", "beam", "cone", "blast", "storm", "wall", "weapon",
  "column", "contact", "tether", "aura", "orbit", "portal", "shield",
  "veil", "vortex", "rune", "vines", "swarm", "ground"
]);

// Exact identifiers come from the installed, independently copied class
// compendia and the read-only native roster. No name substring selects a shape.
const spellGroups = Object.freeze({
  projectile: "fire-bolt acid-arrow chromatic-orb guiding-bolt ice-knife magic-missile jims-magic-missile catapult ray-of-frost ray-of-sickness mind-slivertce mind-spike spray-of-cards",
  beam: "scorching-ray lightning-bolt ray-of-enfeeblement enervation raulothims-psychic-lance aganazzars-scorcher gust-of-wind",
  cone: "burning-hands cone-of-cold dragons-breath color-spray poison-spray rimes-binding-ice frost-finger fear tashas-caustic-brew-tce gust",
  blast: "fireball vitriolic-sphere thunderwave thunderclap shatter synaptic-static sword-burst sword-burst-tce earth-tremor word-of-radiance acid-splash pyrotechnics",
  storm: "dawn ice-storm sleet-storm storm-sphere snillocs-snowball-swarm sickening-radiance skywrite",
  wall: "wall-of-fire wall-of-force wall-of-light wall-of-sand wall-of-stone wall-of-water",
  weapon: "searing-smite thunderous-smite wrathful-smite branding-smite blinding-smite divine-smite spiritual-weapon holy-weapon magic-weapon elemental-weapon divine-favor green-flame-blade green-flame-bladetce booming-bladetce shadow-blade zephyr-strike cordon-of-arrows flame-arrows steel-wind-strike",
  column: "hellish-rebuke flame-strike moonbeam sacred-flame guardian-of-faith revivify raise-dead daylight continual-flame create-bonfire immolation arcane-hand",
  contact: "shocking-grasp chill-touch inflict-wounds cure-wounds lesser-restoration greater-restoration remove-curse spare-the-dying mending vampiric-touch frostbite",
  tether: "witch-bolt warding-bond life-transference tashas-mind-whip tashas-mind-whip-tce lightning-lure lightning-luretce beast-bond compelled-duel planar-binding",
  aura: "aid bless bane guidance resistance heroism aura-of-vitality aura-of-life aura-of-purity crusaders-mantle beacon-of-hope mass-healing-word mass-cure-wounds healing-word prayer-of-healing motivational-speech hallow circle-of-power protection-from-energy protection-from-evil-and-good protection-from-poison water-walk water-breathing enhance-ability freedom-of-movement longstrider expeditious-retreat haste jump feather-fall false-life goodberry sanctuary fly levitate kinetic-jaunt ashardalons-stride spider-climb skill-empowerment enlargereduce",
  orbit: "spirit-guardians spirit-shroud spirit-shroud-tce cloud-of-daggers animate-objects melfs-minute-meteors dancing-lights flaming-sphere healing-spirit tensers-floating-disk jims-glowing-coin",
  portal: "misty-step dimension-door banishment blink vortex-warp far-step teleportation-circle rope-trick secret-chest contact-other-plane infernal-calling summon-aberration-tce summon-beast-tce summon-celestial summon-celestial-tce summon-construct-tce summon-draconic-spirit summon-elemental-tce summon-fey-tce summon-greater-demon summon-lesser-demon summon-shadowspawn-tce summon-undead-tce conjure-elemental conjure-minor-elementals find-familiar find-steed phantom-steed galders-speedy-courier passwall spirit-of-death mordenkainens-faithful-hound",
  shield: "shield shield-of-faith mage-armor absorb-elements blade-ward counterspell death-ward fire-shield intellect-fortress-tce resilient-sphere stoneskin nondetection leomunds-tiny-hut mordenkainens-private-sanctum gate-seal air-bubble barkskin",
  veil: "disguise-self invisibility greater-invisibility pass-without-trace darkness blur mirror-image mislead silent-image minor-illusion major-image seeming hallucinatory-terrain arcanists-magic-aura alter-self gaseous-form polymorph meld-into-stone dream sleep catnap calm-emotions blindnessdeafness feign-death gentle-repose silence phantasmal-force phantasmal-killer distort-value cause-fear nathairs-mischief",
  vortex: "gravity-sinkhole dust-devil control-wind control-water watery-sphere warding-wind thunder-step black-tentacles arms-of-hadar dispel-magic dispel-evil-and-good",
  rune: "hunters-mark bestow-curse detect-magic detect-evil-and-good detect-poison-and-disease detect-thoughts locate-object locate-creature locate-animals-or-plants find-traps augury clairvoyance divination commune scrying arcane-eye see-invisibility darkvision identify comprehend-languages tongues legend-lore borrowed-knowledge speak-with-dead speak-with-animals geas command suggestion charm-person charm-monster hold-person hold-monster slow crown-of-madness hypnotic-pattern confusion hideous-laughter faerie-fire true-strike ceremony glyph-of-warding magic-circle zone-of-truth alarm arcane-lock knock silvery-barbs enemies-abound fast-friends incite-greed antagonize dominate-person modify-memory telepathic-bond sending message telekinesis prestidigitation thaumaturgy light purify-food-and-drink create-food-and-water create-or-destroy-water animal-friendship beast-sense control-flames elemental-bane friends illusory-script magic-mouth mage-hand warp-sense toll-the-dead tiny-servant unseen-servant creation fabricate galders-tower",
  vines: "ensnaring-strike snare entangle web maximilians-earthen-grasp earthbind",
  swarm: "insect-plague infestation hail-of-thorns cloudkill stinking-cloud fog-cloud animate-dead danse-macabre wither-and-bloom blight contagion negative-energy-flood animal-messenger flock-of-familiars",
  ground: "grease spike-growth erupting-earth mold-earth shape-water stone-shape transmute-rock tidal-wave"
});
const featureGroups = Object.freeze({
  weapon: "divine-smite smite-delusion blessed-strikes sneak-attack favored-foe dread-ambusher cats-claws",
  rune: "manifest-mind wizardly-quill master-scrivener divine-sense eyes-of-night vigilant-blessing great-weapon-master sharpshooter steady-aim primeval-awareness",
  aura: "twilight-sanctuary radiant-consumption radiant-soul aura-of-hate harness-divine-power channel-divinity",
  contact: "lay-on-hands healing-hands",
  column: "divine-intervention",
  veil: "necrotic-shroud dreadful-aspect channel-divinity-turn-undead cunning-action-hide",
  portal: "steps-of-night cunning-action-disengage",
  vortex: "cunning-action-dash arcane-recovery control-undead"
});

function collect(groups) {
  const result = {};
  for (const [variant, names] of Object.entries(groups)) {
    for (const name of new Set(names.split(/\s+/))) {
      if (Object.hasOwn(result, name)) throw new Error(`Duplicate spell visual variant: ${name}`);
      result[name] = variant;
    }
  }
  return Object.freeze(result);
}

// Spell and feature identifiers may deliberately overlap (Divine Smite).
export const SPELL_VISUAL_VARIANTS = Object.freeze({
  ...collect(spellGroups), ...Object.fromEntries(classSpells.map(s=>[s.identifier,s.variant]))
});
const featureVariants = collect(featureGroups);

export function resolveSpellVisualVariant(item, activity) {
  if (item?.type === "spell") {
    const record = spellRecord(item);
    return record ? SPELL_VISUAL_VARIANTS[record.identifier] ?? null : null;
  }
  const record = featureRecord(item,activity);
  return record ? record.variant ?? featureVariants[record.identifier] ?? null : null;
}
