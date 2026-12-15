export { createActions } from "./actions.js";
import { ThreeView } from "./view.js";
import { createController } from "./controller.js";
import { endProjectedTurn, projectSnapshot } from "./state.js";
import { showReport } from "./report-panel.js";
import { installMovementBridge } from "./movement-visuals.js";
import { installCastPhaseSync } from "./cast-phase-sync.js";
import { installCastingLifecycle } from "./casting-lifecycle.js";
import { installCombatBridge } from "./combat-events.js";

const ID = "fvtt-browser-3d";
export function createViewRuntime({ getContext, actions, inspect, skyAppearance, visionReader, getNative, getTrigger }) {
  let combatBridge;
  let castingBridge, castPhaseSync;
  const castingPresentation = {
    receiveCreate: (...args) => castPhaseSync?.receiveCreate(...args),
    receiveUpdate: (...args) => castPhaseSync?.receiveUpdate(...args),
    shouldDeferCombatMessage: message => castingBridge?.shouldDeferCombatMessage(message) === true || castPhaseSync?.shouldDeferCombatMessage(message) === true,
    decorateCombatEvent: (event,message) => {
      const local = castingBridge?.decorateCombatEvent(event,message) ?? event;
      return castPhaseSync?.decorateCombatEvent(local,message) ?? local;
    }
  };

  const controller = createController({
    read: () => projectSnapshot(getContext()),
    createView: onClose => new ThreeView({ onClose, actions, externalClock: true, getContext, onInspect: () => showReport(inspect()),
      onCombatEffectFinished:event=>combatBridge?.finished(event), onCombatSync:snapshot=>combatBridge?.sync(snapshot),
      onNativePoint: typeof getNative()?.openNativeView === "function" ? () => getNative()?.openNativeView() : undefined,
      keyboardMode: game.settings.get(ID, "keyboardControlMode") ?? "camera",
      quality: game.settings.get(ID, "graphicsPreset") ?? "high",
      onQuality: value => game.settings.set(ID, "graphicsPreset", value),
      onCameraFollow: value => game.settings.set(ID, "cameraFollowMovement", value),
      cameraFollow: game.settings.get(ID, "cameraFollowMovement") === true,
      onEndTurn: snapshot => endProjectedTurn(snapshot, getContext()),
      onCameraOcclusionFade: value => game.settings.set(ID, "cameraOcclusionFade", value),
      onSkyStars: value => game.settings.set(ID, "skyStars", value),
      sky: skyAppearance(), onWeather: value => game.settings.set(ID, "skyWeather", value),
      onTimeOfDay: value => game.settings.set(ID, "skyTime", value),
      readSceneDarkness: key => canvas.ready && canvas.scene && key === `${game.world.id}/${canvas.scene.id}`
        ? canvas.environment?.darknessLevel : undefined,
      syncSceneDarkness: game.settings.get(ID, "syncSceneDarkness") === true,
      cameraOcclusionFade: game.settings.get(ID, "cameraOcclusionFade") !== false,
      ambientMotes: game.settings.get(ID, "ambientMotes") !== false,
      onAmbientMotes: value => game.settings.set(ID, "ambientMotes", value),
      onSyncSceneDarkness: value => game.settings.set(ID, "syncSceneDarkness", value),
      soundVolume: game.settings.get(ID,"soundVolume"),onSoundVolume:value=>{void game.settings.set(ID,"soundVolume",value).catch(console.warn);},
      onVisionPreview: async value => { if (game.user.isGM) await game.settings.set(ID,"gmVisionPreview",value); } }),
    hooks: Hooks,
    onPerceptionChange: critical => visionReader.invalidate(critical),
    onState: open => {
      if (open) {
        controller.view.setKeyboardMode(game.settings.get(ID, "keyboardControlMode") ?? "camera");
        controller.view.setCameraFollow(game.settings.get(ID, "cameraFollowMovement") === true);
        controller.view.setAmbientMotes(game.settings.get(ID, "ambientMotes") !== false);
        controller.view.setSyncSceneDarkness(game.settings.get(ID, "syncSceneDarkness") === true);
        controller.view.setCameraOcclusionFade(game.settings.get(ID, "cameraOcclusionFade") !== false);
      }
      getTrigger()?.setAttribute("aria-expanded", String(open));
      combatBridge?.sync();
      castingBridge?.sync(); castPhaseSync?.sync();
      if (!open) { actions.cancelTravel(); castingBridge?.reset(); castPhaseSync?.reset(); getNative()?.reset(); visionReader.clear(); getTrigger()?.focus(); }
    },
    onError: (error, opening) => {
      console.warn(`[${ID}]`, error);
      if (opening) ui.notifications.error("三维视图无法启动：请检查浏览器 WebGL 2 与硬件加速。原有 FVTT 功能不受影响。");
    }
  });
  let receiveMove;
  installMovementBridge({hooks: { on: (_name, callback) => { receiveMove = callback; } },
    getContext,getView:()=>controller.view,
    onError:error=>console.warn(`[${ID}] 行走显示已跳过`,error)});
  if(game.system?.id === "dnd5e")castPhaseSync=installCastPhaseSync({hooks:Hooks,getContext,getView:()=>controller.view,
    onTransition:event=>combatBridge?.castPhase?.(event),onError:error=>console.warn(`[${ID}] 公开施法姿态同步已跳过`,error)});
  if(game.system?.id === "dnd5e")castingBridge=installCastingLifecycle({hooks:Hooks,getContext,getView:()=>controller.view,
    publisher:castPhaseSync?.publisher,onTransition:event=>combatBridge?.castPhase?.(event),onError:error=>console.warn(`[${ID}] 施法姿态已跳过`,error)});
  if(game.system?.id === "dnd5e")combatBridge=installCombatBridge({hooks:Hooks,getView:()=>controller.view,getContext, getCastingBridge:()=>castingPresentation,
    onError:error=>console.warn(`[${ID}] 三维视觉事件已跳过`,error),
    onNotice:text=>ui.notifications.warn(text)});
  return {
    get view() { return controller.view; },
    get isOpen() { return controller.isOpen; },
    open: controller.open,
    close: controller.close,
    discardParked: controller.discardParked,
    receiveMove,
    useActivity: (activity, doc, args) => castingBridge ? castingBridge.useActivity(activity, doc, ...args) : activity.use(...args),
    landingPending: (...args) => castingBridge?.landingPending(...args)
  };
}
