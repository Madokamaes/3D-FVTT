import {COMBAT_NATURE_LEGACY_AUDIO_IDS} from './spell-fx-audio-v041.js';
import {buildCombatNatureSpellVisual, combatNatureSpellId, combatNatureSpellRejected} from './vfx-combat-nature-spells.js';
import {buildUtilitySpellVisual, utilitySpellId, utilitySpellRejected} from './vfx-utility-spells.js';
import {buildWardSupportSpellVisual, wardSupportSpellId, wardSupportSpellRejected} from './vfx-ward-support-spells.js';
import {buildSummoningSpellVisual, summoningSpellId, summoningSpellRejected} from './vfx-summoning-spells.js';
import {buildMentalSpellVisual, mentalSpellRejected} from './vfx-mental-spells.js';
import {buildDivinationSpellVisual, divinationSpellRejected} from './vfx-divination-spells.js';
import {buildControlSpellVisual, controlSpellRejected,controlFiniteSpell,controlSpellId,CONTROL_SOURCE_IDS} from './vfx-control-spells.js';
import {buildIllusionSpellVisual, illusionSpellRejected} from './vfx-illusion-spells.js';
import {nativeFiniteSpell, nativeFiniteOpening, bindNativeFiniteVisual} from './vfx-native-finite.js';
import {makeVfxKit} from './vfx-kernel.js';
import {libraryEntry,illustrate} from './vfx-library.js';
import {classSpellArt} from './class-performances.js';
import {buildScoredSpell} from './vfx-spell-score.js';
import {buildHighlights} from './vfx-highlights.js';
import {buildForcePsychicSpellVisual, forcePsychicSpellId, forcePsychicSpellRejected} from './vfx-force-psychic-spells.js';
import {buildElementalVisual} from './vfx-elements.js';
import {buildElementalSpellVisual, elementalSpellId, elementalSpellRejected} from './vfx-elemental-spells.js';
import {buildAuthoredSpellVisual} from './vfx-authored-spells.js';
import {buildDefensiveSpellVisual} from './vfx-defensive-spells.js';
import {buildAreaSpellVisual} from './vfx-area-spells.js';
import {buildSupportSpellVisual, supportSpellId} from './vfx-support-spells.js';
import {buildOffensiveSpellVisual, offensiveSpellRejected} from './vfx-offensive-spells.js';
import {buildSignatureVisual} from './vfx-signatures.js';
import {resolveVfxAudioCues} from './vfx-audio-cues.js';
import {sustainSpellVisual} from './vfx-persistent.js';
import {buildFabLayers, fabFamily} from './vfx-fab-layers.js';
import {fabFlipbooksReady} from './vfx-fab-flipbook.js';
import {fallbackFabCues} from './vfx-fab-audio.js';

export const SPELL_PROFILES = Object.freeze({
  "fire-bolt": {colors:[0xe86923,0xffeabb],cast:"fire-cast",hit:"fire-hit",duration:2.8},
  "magic-missile": {colors:[0x7858c9,0xe6dcff],cast:"arcane-cast",hit:"arcane-hit",duration:3},
  "ray-of-frost": {colors:[0x3b9cbc,0xe0faff],cast:"frost-cast",hit:"frost-hit",duration:2.8},
  "guiding-bolt": {colors:[0xca9a39,0xfff4d9],cast:"holy-cast",hit:"holy-hit",duration:2.8},
  "sacred-flame": {colors:[0xcfad5b,0xfff4d5],cast:"holy-cast",hit:"holy-hit",duration:2.8},
  heal: {colors:[0x5eae97,0xf5e4bc],cast:"heal",duration:3.1},
  "divine-smite": { colors: [0xffbc43, 0xfff3c9], cast: "holy-cast", hit: "holy-hit", duration: 2.2 },
  "divine-soul": { colors: [0xd9b96f, 0xffffef], cast: "holy-cast", duration: 3 },
  "manifest-mind": { colors: [0x7c9aba, 0xd4e9f2], cast: "arcane-cast", duration: 3.6 },
  "twilight-sanctuary": { colors: [0x514c82, 0xb8b6eb], cast: "holy-cast", duration: 3.8 },
  "radiant-form": { colors: [0xe8be72, 0xfff8dd], cast: "holy-cast", duration: 3.2 },
  "divine-intervention": { colors: [0xc7a56f, 0xfff4cc], cast: "holy-cast", duration: 3.6 },
  "steps-of-night": { colors: [0x555180, 0xc2c8f1], cast: "holy-cast", duration: 3.1 },
  "sneak-attack": { colors: [0x6d648e, 0xd3c9e4], cast: "sword", hit: "sword", duration: 1.8 },
  "precision-strike": { colors: [0x94846f, 0xe3decc], cast: "sword", hit: "sword", duration: 1.5 },
  "claw-strike": { colors: [0x84928d, 0xdce5d7], cast: "sword", duration: 1.5 },
  dash: { colors: [0x627781, 0xc7d9dc], cast: "step", duration: 1.35 },
  disengage: { colors: [0x6e7f72, 0xd4dfc1], cast: "step", duration: 1.7 },
  hide: { colors: [0x3b404e, 0x84929f], cast: "cast", duration: 2 },
  aim: { colors: [0x8a9477, 0xdce4c4], cast: "cast", duration: 1.8 },
  ensnare: { colors: [0x547241, 0xa8ba7d], cast: "cast", duration: 2.8 },
  thorns: { colors: [0x6a7351, 0xc5c9a2], cast: "cast", duration: 2.5 },
  wind: { colors: [0x8ca5ac, 0xd2e4e7], cast: "cast", duration: 3 },
  "rope-trick": { colors: [0x8c836e, 0xd3c9ad], cast: "arcane-cast", duration: 3 },
  "shadow-veil": { colors: [0x3d4555, 0x818b9f], cast: "arcane-cast", duration: 2.7 },
  fear: { colors: [0x544160, 0xc296c5], cast: "arcane-cast", duration: 3 },
  mark: { colors: [0x933d39, 0xe8bc82], cast: "cast", duration: 3 },
  fire: { colors: [0xe77029, 0xffda88], cast: "fire-cast", hit: "fire-hit", duration: 2.8 },
  arcane: { colors: [0x8271c4, 0xd5c9fc], cast: "arcane-cast", hit: "arcane-hit", duration: 2.6 },
  force: { colors: [0x91a4cd, 0xf1e9ff], cast: "arcane-cast", hit: "arcane-hit", duration: 2.6 },
  psychic: { colors: [0x9a52d5, 0xf7b3ff], cast: "arcane-cast", hit: "arcane-hit", duration: 2.8 },
  charm: { colors: [0xe963a8, 0xffc2e4], cast: "arcane-cast", duration: 3.1 },
  illusion: { colors: [0x6467cf, 0xc6c2ff], cast: "arcane-cast", duration: 3 },
  lightning: { colors: [0x5679ee, 0xddeaff], cast: "arcane-cast", hit: "arcane-hit", duration: 2.2 },
  cold: { colors: [0x69badd, 0xddfaff], cast: "frost-cast", hit: "frost-hit", duration: 2.8 },
  acid: { colors: [0x90a52b, 0xe5f29f], cast: "cast", hit: "arcane-hit", duration: 2.8 },
  poison: { colors: [0x4b8660, 0xa7cf66], cast: "cast", duration: 3 },
  necrotic: { colors: [0x674981, 0xb2d8ba], cast: "arcane-cast", hit: "arcane-hit", duration: 3 },
  "feign-death": { colors: [0x444361, 0x9b9fc2], cast: "arcane-cast", duration: 3.3 },
  shield: { colors: [0x527db6, 0xb7eaff], cast: "arcane-cast", duration: 3 },
  protection: { colors: [0xe0c48c, 0xfaf6cf], cast: "holy-cast", duration: 3.2 },
  bless: { colors: [0xd1a358, 0xffefba], cast: "holy-cast", duration: 3 },
  divination: { colors: [0x638ba8, 0xd5e5ee], cast: "arcane-cast", duration: 3 },
  teleport: { colors: [0x6753b3, 0xcbb6ff], cast: "arcane-cast", duration: 2.8 },
  summon: { colors: [0x907fb8, 0xe7d5ff], cast: "arcane-cast", duration: 3.3 },
  "spirit-guardians": { colors: [0xc7a160, 0xfbf0ce], cast: "holy-cast", duration: 4 },
  cloud: { colors: [0x656a79, 0xacb4be], cast: "cast", duration: 4 },
  wall: { colors: [0xa1764a, 0xe1c6a3], cast: "cast", duration: 3.7 },
  thunder: { colors: [0x94a2b3, 0xe0ecfa], cast: "cast", hit: "arcane-hit", duration: 2.5 }
});

const valid=p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6);
const aliases={'fire-bolt':['fire','projectile'],'magic-missile':['arcane','swarm'],'ray-of-frost':['cold','beam']};
export function createSpellVisual(event,options={}){
  const profile=SPELL_PROFILES[event?.effect];
  if(!profile||!valid(event.source)||!Array.isArray(event.targets)||event.targets.some(p=>!valid(p)))return null;
  const alias=combatNatureSpellId(event)?null:aliases[event.effect];
  let projected=alias?{...event,effect:alias[0],visualVariant:event.visualVariant??alias[1]}:event;
  if(['manifest-mind','divine-intervention'].includes(event.effect)&&!event.templateId&&!event.targetKeys?.length)
    projected={...projected,targets:[]};
  const art=libraryEntry(projected);
  // Never fall through from a masked or malformed class effect to an
  // unscoped colour-family animation with different visibility rules.
  if (!art && (event.featureId!=null || classSpellArt.has(event.spellId))) return null;
  if (controlSpellRejected(projected)) return null;
  if(!art&&supportSpellId(projected)&&(projected.area||projected.templateId||projected.spatial===false||projected.geometryMasked===true))return null;
  if(!art&&(combatNatureSpellRejected(projected)||utilitySpellRejected(projected)||wardSupportSpellRejected(projected)||summoningSpellRejected(projected)||mentalSpellRejected(projected)||divinationSpellRejected(projected)||illusionSpellRejected(projected)||offensiveSpellRejected(projected)||elementalSpellRejected(projected)||forcePsychicSpellRejected(projected)))return null;
  const kit=makeVfxKit(projected,profile,options);
  kit.root.name='spell-'+event.effect;kit.root.userData.profile=event.effect;
  if(event.templateId&&!kit.area&&!combatNatureSpellId(projected)){kit.dispose();return null;}
  // No recipient has been confirmed. Preserve only the caster's unobtrusive
  // trace, never turn a missing target into a charmed or blessed caster.
  const unbound=!projected.area&&!projected.templateId&&!projected.selfTarget&&!projected.targets.length;
  const trace=unbound&&(CONTROL_SOURCE_IDS.includes(controlSpellId(projected))?buildControlSpellVisual(kit):
    supportSpellId(projected)==='bless'&&buildSupportSpellVisual(kit));
  if(trace)kit.score=projected.lifecycle?.phase==='sustain'?[]:[{name:'score-'+projected.spellId,position:projected.source,at:.015}];
  const highlight=trace||(art?illustrate(kit,art,options):buildHighlights(kit,options)||buildScoredSpell(kit));
  if(controlFiniteSpell(projected))kit.root.userData.controlMode='finite-attempt';
  if(art&&!highlight){kit.dispose();return null;}
  const handled=highlight||buildCombatNatureSpellVisual(kit)||buildUtilitySpellVisual(kit)||buildWardSupportSpellVisual(kit)||buildSummoningSpellVisual(kit)||buildMentalSpellVisual(kit)||buildDivinationSpellVisual(kit)||buildControlSpellVisual(kit)||buildIllusionSpellVisual(kit)||buildForcePsychicSpellVisual(kit)||buildElementalSpellVisual(kit)||buildOffensiveSpellVisual(kit)||buildSupportSpellVisual(kit)||buildAuthoredSpellVisual(kit)||buildDefensiveSpellVisual(kit)||buildAreaSpellVisual(kit)||buildElementalVisual(kit)||buildSignatureVisual(kit);
  if(!handled){kit.dispose();return null;}
  // Keep the original particles and geometry during the first fetch. Some
  // Fab layers replace original meshes once their flipbook is available.
  const fabEvent = { ...projected, lifecycle: null };
  if (!highlight && (fabFamily(fabEvent) || fabFamily({ ...fabEvent, spellId: null })) && fabFlipbooksReady()) buildFabLayers(kit);
  if(!kit.root.children.length&&event.motion&&!event.templateId){
    kit.cloud('source-casting-breath',kit.source,{style:projected.effect==='fire'?'flame':'energy',radius:.18,count:4,alpha:.22,start:.05,span:.8,stretch:[.7,1.2,.7]});
    kit.particles('source-casting-grains',kit.source,{count:14,size:.023,spread:.16,speed:.15,up:.18,start:.05,span:.8});
  }
  kit.duration=Math.min(4.8,Math.max(.8,kit.duration));
  kit.cues=kit.score ?? resolveVfxAudioCues({...projected,effect:event.effect},profile);
  const silent = combatNatureSpellId(projected) && (event.lifecycle?.phase === 'sustain' ||
    kit.root.userData.combatNatureMode === 'silent-native-template-stage' ||
    (event.templateId && !COMBAT_NATURE_LEGACY_AUDIO_IDS.includes(projected.spellId)));
  if (silent) kit.cues = [];
  else if (kit.root.userData.fabLayers && !kit.cues.length) {
    kit.cues = fallbackFabCues(kit.root.userData.fabExactIdentity ? projected : { ...projected, spellId: null }, kit.cues, kit.area);
  }
  if(kit.area)for(const cue of kit.cues)if(!kit.area.contains(cue.position[0],cue.position[2]))
    cue.position=(kit.area.sample(1)[0]??kit.area.center).toArray();
  kit.root.userData.visualVariant=projected.visualVariant??'default';
  kit.root.userData.duration=kit.duration;
  kit.update(0);
  return{root:kit.root,duration:kit.duration,cues:kit.cues,update:kit.update,dispose:kit.dispose};
}


// Explicitly requested by the native lifecycle bridge; profiles never decide
// whether a spell persists. Reuses the authored body and its resource budget.
export function createPersistentSpellVisual(event, options = {}) {
  const art=libraryEntry(event);
  if (!art && (combatNatureSpellRejected(event) || wardSupportSpellRejected(event) || mentalSpellRejected(event) || divinationSpellRejected(event))) return null;
  // A native duration owns withdrawal, not a guessed sustained target state.
  if (!art && nativeFiniteSpell(event)) {
    if (!nativeFiniteOpening(event)) return null;
    const visual = createSpellVisual({...event, lifecycle: (combatNatureSpellId(event) || utilitySpellId(event) || wardSupportSpellId(event) || summoningSpellId(event)) ? event.lifecycle : undefined}, options);
    const finite = bindNativeFiniteVisual(visual, event);
    if (!finite) visual?.dispose();
    return finite;
  }
  const visual = createSpellVisual(event, options);
  if (!visual) return null;
  const persistent = visual.root.userData.sourceOnly || visual.root.userData.librarySpell
    ? bindNativeFiniteVisual(visual, event) : sustainSpellVisual(visual, event);
  if (!persistent) visual.dispose();
  return persistent;
}
