import {themedIds} from './spell-themes.js';
import {spellLibrary} from './spell-library.js';
import {featureArt} from './class-performances.js';
// One authored clip per cast, irrespective of how many visible recipients
// share it. The lists are also used by the offline local preview.
export const restorativeScores = Object.freeze([
  'healing-word','mass-healing-word','cure-wounds','mass-cure-wounds',
  'revivify','bless','shield-of-faith'
]);
export const targetedScores = Object.freeze([
  'fire-bolt','ray-of-frost','scorching-ray','guiding-bolt','shocking-grasp',
  'sacred-flame','inflict-wounds','toll-the-dead'
]);
export const areaScores = Object.freeze([
  'lightning-bolt','cone-of-cold','shatter','thunderwave','web',
  'ice-storm','flame-strike','spirit-guardians','moonbeam'
]);
export const spellScores=Object.freeze([...restorativeScores,...targetedScores,...areaScores,...themedIds,...spellLibrary.keys(),
  ...featureArt.keys(),'eldritch-blast-2','eldritch-blast-3','eldritch-blast-4','lightning-arrows-drawn',
  'agathys-rebuke','guardian-tree','guardian-bark']);
