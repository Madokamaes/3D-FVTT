import { installDimensionDoor } from "./dimension-door-runtime.js";
import { installMistyStep } from "./misty-step.js";
import { installBasicAttacks } from './basic-attack-runtime.js';
import { installCombatRolls } from './combat-native-rolls.js';
import { installSpellPayments } from './combat-payments.js';
export {nativeRange} from './combat-native-rolls.js';

export {installTemplateVolumes,volumeRuntimeSupport} from './template-volume-runtime.js';

const ID = "fvtt-browser-3d";
export function installNativeAssistants({ hooks, getContext, getView, onLandingPending }) {
  installSpellPayments(hooks,getContext);
  installCombatRolls({hooks,getContext,getView});
  const mistyStep = installMistyStep({hooks, getView, getContext,
    onLandingPending,
    onNotice:text=>ui.notifications.info(text),onError:error=>console.warn(`[${ID}] 迷踪步落点助手`,error)});
  const dimensionDoor = installDimensionDoor({hooks, getContext, getView,
    onLandingPending,
    onNotice:text=>ui.notifications.info(text),onError:error=>console.warn(`[${ID}] 任意门落点助手`,error)});
  return {
    attacks: installBasicAttacks({ hooks, getContext, getView,
      autoReaction:(turn,kind)=>getView()?.attackControls?.autoReaction?.(turn,kind) }),
    handlesLanding: activity => mistyStep.handles(activity) || dimensionDoor.handles(activity),
    reset() { mistyStep.reset(); dimensionDoor.reset(); }
  };
}
