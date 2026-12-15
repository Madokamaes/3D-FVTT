import { fabFamily } from './vfx-fab-layers.js';

export const FAB_AUDIO_FILES=Object.freeze({
  'fab-fire':'fab/fire-release.wav','fab-lightning-charge':'fab/lightning-charge.wav','fab-lightning':'fab/lightning-release.wav',
  'fab-ice-charge':'fab/ice-charge.wav','fab-ice':'fab/ice-release.wav','fab-holy':'fab/holy-invoke.wav',
  'fab-heal':'fab/healing-bloom.wav','fab-wind':'fab/ethereal-wind.wav','fab-shadow':'fab/ethereal-wind.wav',
  'fab-ward':'fab/holy-invoke.wav','fab-portal':'fab/ethereal-wind.wav','fab-arcane':'fab/ice-charge.wav',
  'fab-psychic':'fab/lightning-charge.wav','fab-illusion':'fab/ethereal-wind.wav','fab-nature':'fab/healing-bloom.wav',
  'fab-acid':'fab/fire-release.wav','fab-poison':'fab/ethereal-wind.wav','fab-thunder':'fab/lightning-release.wav',
  'fab-summon':'fab/holy-invoke.wav','fab-divination':'fab/ice-charge.wav'
});
const voices={
  'fab-ward':{gain:.65,rate:.86,duration:.95},'fab-portal':{gain:.73,rate:.66,duration:.9},
  'fab-arcane':{gain:.73,rate:.86,duration:.65},'fab-psychic':{gain:.65,rate:.72,duration:.6},
  'fab-illusion':{gain:.59,rate:1.28,duration:.65},'fab-nature':{gain:.65,rate:1.14,duration:.9},
  'fab-acid':{gain:.53,rate:1.65,duration:.45},'fab-poison':{gain:.60,rate:.86,duration:.8},
  'fab-thunder':{gain:.68,rate:.66,duration:1.1},'fab-summon':{gain:.67,rate:.72,duration:1},
  'fab-divination':{gain:.53,rate:1.24,duration:.55}
};
export const FAB_SOUND_PROFILES=Object.freeze(Object.fromEntries(Object.keys(FAB_AUDIO_FILES).map(name=>[name,Object.freeze({
  gain:name==='fab-fire'||name==='fab-lightning'?.83:name==='fab-shadow'?.62:.75,rate:name==='fab-shadow'?.78:1,...voices[name]
})])));
const pairs={fire:['fab-wind','fab-fire'],lightning:['fab-lightning-charge','fab-lightning'],ice:['fab-ice-charge','fab-ice'],
  holy:['fab-holy','fab-holy'],heal:['fab-heal','fab-heal'],ward:['fab-ward','fab-ward'],
  arcane:['fab-arcane','fab-ice'],shadow:['fab-shadow','fab-shadow'],portal:['fab-portal','fab-portal'],
  acid:['fab-acid','fab-acid'],poison:['fab-poison','fab-poison'],psychic:['fab-psychic','fab-psychic'],
  charm:['fab-illusion','fab-illusion'],illusion:['fab-illusion','fab-illusion'],divination:['fab-divination','fab-divination'],
  summon:['fab-summon','fab-summon'],nature:['fab-nature','fab-nature'],wind:['fab-wind','fab-wind'],
  thunder:['fab-wind','fab-thunder'],cloud:['fab-wind','fab-wind']};

export function fallbackFabCues(event, cues, area) {
  if (cues.length) return cues;
  const pair = pairs[fabFamily(event)];
  if (!pair) return cues;
  if (event.templateId && area) return [{ at: .1, name: pair[1], position: area.center.toArray() }];
  if (!event.templateId && event.motion) return [{ at: .1, name: pair[0], position: [...event.source] }];
  return cues;
}
