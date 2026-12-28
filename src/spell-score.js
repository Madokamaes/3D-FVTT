import {visualIds} from './abilities/visuals.js';
import {themedIds} from './spell-themes.js';
import {spellLibrary} from './spell-library.js';
import {featureArt} from './class-performances.js';
// One authored clip per cast, irrespective of how many visible recipients
// share it. The lists are also used by the offline local preview.
export const restorativeScores=visualIds('restorative');
export const targetedScores=visualIds('targeted');
export const areaScores=visualIds('area');
export const spellScores=Object.freeze([...restorativeScores,...targetedScores,...areaScores,...themedIds,...spellLibrary.keys(),
  ...featureArt.keys(),'eldritch-blast-2','eldritch-blast-3','eldritch-blast-4','lightning-arrows-drawn',
  'agathys-rebuke','guardian-tree','guardian-bark']);
