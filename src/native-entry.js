import { installDimensionDoor } from "./dimension-door-runtime.js";
import { installMistyStep } from "./misty-step.js";
import { installNativePointFallback } from "./native-point-targeting.js";

const ID = "fvtt-browser-3d";
export function installNativeAssistants({ hooks, getContext, getView, close, onLandingPending }) {
  const mistyStep = installMistyStep({hooks, getView, getContext,
    onLandingPending,
    onNotice:text=>ui.notifications.info(text),onError:error=>console.warn(`[${ID}] 迷踪步落点助手`,error)});
  const dimensionDoor = installDimensionDoor({hooks, getContext, getView,
    onLandingPending,
    onNotice:text=>ui.notifications.info(text),onError:error=>console.warn(`[${ID}] 任意门落点助手`,error)});
  const nativePointFallback = installNativePointFallback({hooks, getView, getContext,
    handledByAssistant:activity=>mistyStep?.handles(activity)||dimensionDoor?.handles(activity),
    onInvalidated:view=>{if(getView()===view)close({ retain: false });},
    onError:error=>console.warn(`[${ID}] 原生选点回退未完成`,error)});
  return {
    get active() { return nativePointFallback.active; },
    restore: () => nativePointFallback.restore(),
    reset: () => nativePointFallback.reset(),
    openNativeView: () => nativePointFallback.openNativeView(),
    beginExplicit(activity) {
      const release = mistyStep.beginExplicit(activity), releaseDoor = dimensionDoor.beginExplicit(activity);
      nativePointFallback.beginExplicit(activity);
      return () => { release?.(); releaseDoor?.(); };
    }
  };
}
