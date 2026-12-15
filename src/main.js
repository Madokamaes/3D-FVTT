import { installSceneLauncher } from "./scene-launcher.js";
import { importConstantinople } from "./sophia-import.js";
import { measureAttackDistance, spatialRangeApplies, installSelectorDistance } from './continuous-range.js';
import { installMidiRangeAdapter } from "./midi-range-adapter.js";
import { installSurfaceNavigation } from "./surface-navigation-runtime.js";
import { installSurfaceConfig } from "./surface-navigation-config.js";
import { installCharacterConfig } from "./character-config.js";
import { planElevatedCombat } from "./elevated-combat.js";
import { planLevelFloors } from "./level-floors.js";
import { collectClientReport } from "./diagnostics.js";
import { entryDurations, entryTimes, markEntry } from "./entry-timing.js";
import { compileScenePackage, planSceneUpdate } from "./scene-package.js";
import { installTemplateBridge } from "./templates.js";
import { installTemplateVolumes } from './template-volume-runtime.js';
import { registerTemplateVolumeSettings } from './template-volume-settings.js';
import { installTargetLifecycle } from "./target-lifecycle.js";
import { createVisionReader } from "./vision.js";
import { createSceneRevisions } from "./scene-revisions.js";
import { parseSkyPreset, TIME_CHOICES, WEATHER_CHOICES } from "./sky-weather.js";

const ID = "fvtt-browser-3d";
let targetPolicy, actions;
let native, nativePending, runtime, opening;
const getView = () => runtime?.view;
let surfaceNavigationSupport;
let currentGeometry;
const visionReader = createVisionReader();
const inspect = () => ({
  ...collectClientReport({ game, canvas, renderer: getView()?.renderer }),
  entryMillisecondsSinceNavigation: entryTimes(),
  entryDurationsMs: entryDurations(),
  frame: getView()?.frameMetrics?.report() ?? null,
  graphicsPreset: getView()?.quality ?? null,
  entryPreparation: getView()?.entryMetrics ?? null,
  movement: actions?.movementDiagnostics() ?? null
});
const skyAppearance = () => {
  return { weather: game.settings.get(ID, "skyWeather"), timeOfDay: game.settings.get(ID, "skyTime"),
    stars: game.settings.get(ID, "skyStars") !== false };
};
const getContext = () => ({ game, canvas, surfaceNavigationSupported: surfaceNavigationSupport?.supported, targetSelector: ui.BG3HOTBAR?.targetSelectorManager, targetPolicy,
  geometryCache: currentGeometry?.(game, canvas),
  visionReader, gmVisionPreview: game.settings.get(ID, "gmVisionPreview") === true,
  autoClearTargets: game.settings.get(ID, "autoClearTargets") !== false,
  combatMovementLimit: game.settings.get(ID, "combatMovementLimit") ?? "clamp",
  allowMovement: game.settings.get(ID, "allowMovement") === true });
function getActions(entry) {
  return actions ??= entry.createActions({ getContext, externalClock: true,
    runUseActivity: (activity, doc, ...args) => runtime ? runtime.useActivity(activity, doc, args) : activity.use(...args),
    beforeUseActivity: activity => native?.beginExplicit(activity) });
}
let launcher;
const getTrigger = () => launcher?.sync();
function open() {
  if (native?.restore()) { getTrigger(); return; }
  if (!runtime?.isOpen && !opening) markEntry('open');
  if (runtime) return runtime.open();
  if (opening) return opening.promise;
  const request = {};
  opening = request;
  request.promise = Promise.all([import("./view-entry.js"), nativePending]).then(([entry]) => {
    if (opening !== request) return;
    runtime = entry.createViewRuntime({ getContext, actions: getActions(entry), inspect, skyAppearance, visionReader,
      getNative: () => native, getTrigger });
    runtime.open();
  }).catch(error => {
    if (opening !== request) return;
    console.warn(`[${ID}]`, error);
    ui.notifications.error("无法加载三维视图，请重试。");
  }).finally(() => {
    if (opening === request) { opening = null; getTrigger(); }
  });
  getTrigger();
  return request.promise;
}
function close(options) {
  opening = null;
  runtime?.close(options);
  getTrigger();
}
const discardParked = () => runtime?.discardParked();

let loadNative, nativeEntry;
Hooks.once("init", () => {
  if (globalThis.document) launcher = installSceneLauncher({
    hooks: Hooks, doc: document,
    getState: () => native?.active ? "native" : runtime?.isOpen ? "open" : opening ? "opening" : "closed",
    activate: () => native?.active ? native.restore() : runtime?.isOpen || opening ? close() : open()
  });
  Hooks.once("canvasReady", () => markEntry('canvasReady'));
  if (game.system?.id === "dnd5e") {
    loadNative = import("./native-entry.js").then(entry => nativeEntry = entry).catch(error => {
      console.warn(`[${ID}] 原生落点助手加载失败`, error);
    });
  }
  game.settings.register(ID, "keyboardControlMode", {
    name: "三维键盘控制", scope: "client", config: true, type: String, default: "camera",
    choices: { camera: "自由镜头（WASD 平移 / QE 转视角 / 空格升高 / X 降低）", token: "传统棋子步进（WASD 移动棋子 / Shift+WASD 平移）" },
    onChange: value => getView()?.setKeyboardMode?.(value)
  });
  game.settings.register(ID, "combatMovementLimit", {
    name: "战斗移动上限", scope: "client", config: true, type: String, default: "clamp",
    choices: { clamp: "自动截停 + 三色路线与数字预警（GM 与玩家共用；按住 Shift 点击可单次超程）", warn: "仅三色路线与数字预警（不自动截停）" },
    onChange: () => getView()?.refreshMovementBudget?.()
  });
  game.settings.register(ID, "cameraFollowMovement", {
    name: "固定视角跟随人物", hint: "单选可控人物后，WASD 移动，Q/E 环绕，C 回中，Shift＋WASD 平移镜头。F 起飞或降落，只有跟随飞行中的人物时，空格上升、X 下降。", scope: "client", config: true, type: Boolean, default: false,
    onChange: value => getView()?.setCameraFollow?.(value)
  });
  registerTemplateVolumeSettings(game.settings);
  game.settings.register(ID,"gmVisionPreview",{name:"GM 三维人物视线预览",hint:"GM 选中启用视力的棋子后，预览本客户端原生视野。关闭恢复全场。玩家始终遵循原生视野。",
    scope:"client",config:true,type:Boolean,default:false});
  game.settings.register(ID, "graphicsPreset", {
    name: "三维画质", hint: "只影响此设备。重新打开三维棋盘后生效，默认高清。",
    scope: "client", config: true, type: String, default: "high",
    choices: { high: "高清 · 优先画质", balanced: "均衡 · 标准分辨率", economy: "节能 · 30 FPS" },
    onChange: value => { discardParked(); getView()?.setPreferredQuality?.(value); }
  });
  game.settings.register(ID,"soundVolume",{name:"三维音效音量",hint:"0 为静音；只影响当前客户端的三维脚步、攻击与法术音效。",
    scope:"client",config:true,type:Number,default:.6,range:{min:0,max:1,step:.05}, onChange: value => {
      discardParked();
      const audio = getView()?.audio;
      if (audio && audio.volume !== value) audio.setVolume(value);
    }});
  // Use the old client preference as the default for each independent axis.
  game.settings.register(ID, "skyPreset", { scope: "client", config: false, type: String, default: "sunny-day" });
  const legacySky = parseSkyPreset(game.settings.get(ID, "skyPreset"));
  for (const [key, field, name, hint, choices] of [
    ["skyWeather", "weather", "三维天气", "仅改变本客户端的天气和光照，可与任意时段组合。", WEATHER_CHOICES],
    ["skyTime", "timeOfDay", "三维时段", "同步昼夜开启时跟随场景暗度，关闭后恢复此时段。", TIME_CHOICES]
  ]) {
    game.settings.register(ID, key, {
      name, hint, scope: "client", config: true, type: String, default: legacySky[field], choices,
      onChange: value => {
        discardParked();
        const view = getView();
        if (view && view.manualSkyAppearance?.[field] !== value)
          view.setSkyAppearance({ ...view.manualSkyAppearance, [field]: value });
      }
    });
  }
  game.settings.register(ID, "skyStars", {
    name: "三维夜空星点", hint: "夜晚显示方向固定的清晰程序星点；云层会遮蔽星点。仅本客户端外观。",
    scope: "client", config: false, type: Boolean, default: true,
    onChange: () => { discardParked(); getView()?.setSkyAppearance?.(skyAppearance()); }
  });
  game.settings.register(ID, "ambientMotes", {
    name: "三维环境微粒", hint: "昼间微尘、营火余烬与夜萤火虫；不包含海雾与大气雾。",
    scope: "client", config: false, type: Boolean, default: true,
    onChange: value => getView()?.setAmbientMotes(value !== false)
  });
  game.settings.register(ID, "syncSceneDarkness", {
    name: "同步场景昼夜暗度",
    hint: "开启后随 FVTT 原生场景暗度平滑过渡白昼、暮光黄昏与月夜；关闭后恢复手动时段。",
    scope: "client", config: true, type: Boolean, default: false,
    onChange: value => { discardParked(); getView()?.setSyncSceneDarkness?.(value === true); }
  });
  game.settings.register(ID, "cameraOcclusionFade", {
    name: "镜头遮挡建筑淡出", hint: "城墙、屋顶或树冠挡住当前关注角色时平滑点阵淡出，便于观察与选点。",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: value => getView()?.setCameraOcclusionFade?.(value === true)
  });
  game.settings.register(ID, "allowMovement", {
    name: "允许三维移动", hint: "开启后，玩家可通过三维视图移动自己拥有的棋子。先在测试世界核实墙体与现有模组兼容性。",
    scope: "world", config: true, type: Boolean, default: false
  });
  game.settings.register(ID, "autoClearTargets", {
    name: "三维动作结算后清理目标", hint: "使用三维视图发起的 Midi 动作完整结算后清理本次目标标记；不撤销伤害。连续攻击需要保留目标时可关闭。",
    scope: "client", config: true, type: Boolean, default: true
  });
});

Hooks.once("ready", () => {
  markEntry('foundryReady');
  currentGeometry = createSceneRevisions(Hooks);
  const continuousRange = {
    applies: activity => spatialRangeApplies(activity, canvas.scene),
    measure: (activity, attacker, target) => measureAttackDistance(activity, attacker, target, canvas.scene)
  };
  Hooks.on('canvasTearDown', () => actions?.cancelTravel());
  // Match Foundry's stop-on-pause for routes not yet submitted to TokenDocument.
  Hooks.on('pauseGame', paused => { if (paused) actions?.cancelTravel(); });
  installCharacterConfig({ hooks: Hooks, getGame: () => game });
  installSurfaceConfig({ hooks: Hooks, getGame: () => game });
  const surfaceNavigation = installSurfaceNavigation({ hooks: Hooks, getContext, onNotice: text => ui.notifications.warn(text) });
  surfaceNavigationSupport = surfaceNavigation;
  if (!surfaceNavigation.supported) Hooks.on('canvasReady', canvas => {
    if (canvas.scene?.flags?.[ID]?.surfaceNavigation?.enabled === true) ui.notifications.warn(surfaceNavigation.reason);
  });
  Hooks.on("moveToken", (...args) => runtime?.receiveMove(...args));
  if(game.system?.id === "dnd5e")targetPolicy=installTargetLifecycle({hooks:Hooks,getContext,getView:()=>getView(),
    onError:error=>console.warn(`[${ID}] 目标清理已跳过`,error)});
  if(game.system?.id === "dnd5e")installTemplateBridge({hooks:Hooks,getView:()=>getView(),getContext});
  const templateVolumes=game.system?.id === 'dnd5e'
    ? installTemplateVolumes({hooks:Hooks,getContext,onNotice:text=>ui.notifications.warn(text)}) : null;
  const api = { continuousRange, templateVolumes, surfaceNavigation: { supported: surfaceNavigation.supported, reason: surfaceNavigation.reason ?? null }, open, close, inspect,
    importConstantinople: () => importConstantinople(game),
    prepareScenePackage: (pkg, options) => {
      if (!game.user?.isGM) throw new Error("仅 GM 可准备场景导入");
      return compileScenePackage(pkg, options);
    },
    previewSceneUpdate: pkg => {
      if (!game.user?.isGM || !canvas?.ready) throw new Error("需要 GM 与已加载场景");
      return planSceneUpdate(pkg, canvas.scene, canvas.dimensions);
    },
    previewElevatedCombat: profile => {
      if (!game.user?.isGM || !canvas?.ready) throw new Error("需要 GM 与已加载场景");
      return planElevatedCombat(profile, canvas.scene, { game, dimensions: canvas.dimensions });
    },
    previewLevelFloors: () => {
      if (!game.user?.isGM || !canvas?.ready) throw new Error('需要 GM 与已加载场景');
      return planLevelFloors(canvas.scene,canvas.dimensions,{game});
    }
  };
  game.modules.get(ID).api = api;
  const midiRange = installMidiRangeAdapter({
    game, canvas, hooks: Hooks,
    getScene: () => canvas.scene,
    settleMovement: async doc => {
      // Before the first 3D action there are no local trips or unconfirmed writes.
      // Ordinary 2D rolls need no view bundle. Delegate pending native moves to the same guard.
      if (!actions && !["pending", "paused"].includes(doc?.movement?.state)) return;
      return (actions ?? getActions(await import("./view-entry.js"))).settleMovement(doc);
    },
    continuousRange: api.continuousRange
  });
  const bindSelector = () => installSelectorDistance(ui.BG3HOTBAR?.targetSelectorManager,
    () => canvas.scene, () => midiRange?.checkRange ? midiRange : globalThis.MidiQOL);
  bindSelector();
  Hooks.on("bg3HudReady", bindSelector);
  const installNative = entry => {
    try {
      native = entry?.installNativeAssistants({ hooks: Hooks, getContext, getView, close,
        onLandingPending: (...args) => runtime?.landingPending(...args) });
    } catch (error) { console.warn(`[${ID}] 原生落点助手注册失败`, error); }
  };
  if (nativeEntry) installNative(nativeEntry);
  else if (loadNative) nativePending = loadNative.then(installNative);
  launcher?.start();
});
