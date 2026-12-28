import { importConstantinople } from "./sophia-import.js";
import { installSceneLauncher } from "./scene-launcher.js";
import { installInitiative } from './initiative.js';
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
import { registerTemplateVolumeSettings, templateVolumesEnabled } from './template-volume-settings.js';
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
  combatAutomation: game.system?.id==='dnd5e' ? {
    ready:!!native?.attacks, worldRules:game.settings.get('dnd5e','rulesVersion'),
    legacyMidiActive:game.modules.get('midi-qol')?.active===true,
    templateVolumes:templateVolumesEnabled(game)?nativeEntry?.volumeRuntimeSupport?.(getContext())??null:false,
    ...Object.fromEntries(['basicAttacks','spatialSpells','manualCombatRulings','nativeCombatRolls','nativeEconomy','npcAutomation',
      'npcTacticalRank','npcAutoReactions','npcSpendReactions','autoClearTargets','combatAmmunition'].map(key=>[key,game.settings.get(ID,key)]))
  } : null,
  entryMillisecondsSinceNavigation: entryTimes(),
  entryDurationsMs: entryDurations(),
  frame: getView()?.frameMetrics?.report() ?? null,
  city: getView()?.cityReport?.() ?? null,
  graphicsPreset: getView()?.quality ?? null,
  entryPreparation: getView()?.entryMetrics ?? null,
  movement: actions?.movementDiagnostics() ?? null
});
const skyAppearance = () => {
  return { weather: game.settings.get(ID, "skyWeather"), timeOfDay: game.settings.get(ID, "skyTime"),
    stars: game.settings.get(ID, "skyStars") !== false };
};
const getContext = () => ({ game, canvas, surfaceNavigationSupported: surfaceNavigationSupport?.supported, targetSelector: ui.BG3HOTBAR?.targetSelectorManager, targetPolicy,
  attacks: native?.attacks, geometryCache: currentGeometry?.(game, canvas),
  visionReader, gmVisionPreview: game.settings.get(ID, "gmVisionPreview") === true,
  autoClearTargets: game.settings.get(ID, "autoClearTargets") !== false,
  combatMovementLimit: game.settings.get(ID, "combatMovementLimit") ?? "clamp",
  allowMovement: game.settings.get(ID, "allowMovement") === true });
function getActions(entry) {
  return actions ??= entry.createActions({ getContext, externalClock: true,
    runUseActivity: (activity, doc, ...args) => runtime ? runtime.useActivity(activity, doc, args) : activity.use(...args) });
}
let launcher;
const getTrigger = () => launcher?.sync();
function open() {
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
    getState: () => runtime?.isOpen ? "open" : opening ? "opening" : "closed",
    activate: () => runtime?.isOpen || opening ? close() : open()
  });
  Hooks.once("canvasReady", () => markEntry('canvasReady'));
  if (game.system?.id === "dnd5e") {
    // D&D5e applies this set once after movement bonuses, including flight.
    globalThis.CONFIG?.DND5E?.conditionEffects?.halfMovement?.add(ID+'-guardians');
    globalThis.CONFIG?.DND5E?.conditionEffects?.halfMovement?.add(ID+'-stagger');
    globalThis.CONFIG?.DND5E?.conditionEffects?.halfMovement?.add(ID+'-half-speed');
    // FVTT freezes the action registry after init. "displace" is a teleport
    // without wall checks and would skip every Region on the way to landing.
    const motion=globalThis.CONFIG?.Token?.movement?.actions;
    if (motion && !Object.isFrozen(motion)) {
      motion['fvtt3d-force']={label:'受力移动',icon:'fa-solid fa-arrows-up-down-left-right',canSelect:()=>false,
        walls:'move',teleport:false,deriveTerrainDifficulty:({walk})=>walk,
        getCostFunction:()=>cost=>Number.isFinite(cost)?0:cost};
      motion['fvtt3d-leap']={label:'跳跃',icon:'fa-solid fa-person-running',canSelect:()=>false,
        walls:'move',teleport:false,deriveTerrainDifficulty:({fly})=>fly??1};
      motion['fvtt3d-vault']={...motion['fvtt3d-leap'],label:'跳跃术',
        getCostFunction:()=>cost=>Number.isFinite(cost)?0:cost};
    }
    loadNative = import("./native-entry.js").then(entry => nativeEntry = entry).catch(error => {
      console.warn(`[${ID}] 战斗与传送模块加载失败`, error);
    });

  }
  game.settings.register(ID, "keyboardControlMode", {
    name: "三维键盘控制", scope: "client", config: true, type: String, default: "camera",
    choices: { camera: "自由镜头（WASD 平移 / QE 转视角 / GM 可用空格和 X 升降）", token: "传统棋子步进（WASD 移动棋子 / Shift+WASD 平移）" },
    onChange: value => getView()?.setKeyboardMode?.(value)
  });
  game.settings.register(ID, "combatMovementLimit", {
    name: "战斗移动上限", scope: "client", config: true, type: String, default: "clamp",
    choices: { clamp: "自动截停 + 三色路线与数字预警（GM 与玩家共用；按住 Shift 点击可单次超程）", warn: "仅三色路线与数字预警（不自动截停）" },
    onChange: () => getView()?.refreshMovementBudget?.()
  });
  game.settings.register(ID, "cameraFollowMovement", {
    name: "固定视角跟随人物", hint: "每次进入三维视图时开启。WASD 行走，按住 Shift 跑步，Q/E 环绕，G 回中。F 起飞、快速降落或取消降落。飞行时空格上升、C 下降。", scope: "client", config: true, type: Boolean, default: true,
    onChange: value => getView()?.setCameraFollow?.(value)
  });
  registerTemplateVolumeSettings(game.settings);
  game.settings.register(ID,'initiativeMode',{
    name:'三维战斗 · 开始遭遇战时掷先攻',scope:'world',config:true,type:String,default:'all',
    choices:{all:'全员自动',npc:'仅 NPC 自动',manual:'手动'},
    hint:'GM 使用右侧遭遇栏开始战斗时，只补掷缺失的先攻。仅 NPC 模式下，玩家先攻未齐会等待再次点击。手动模式保留原生流程。'
  });
  game.settings.register(ID, 'basicAttacks', {
    name: '三维战斗 · 单击普攻', scope: 'world', config: true, type: String, default: 'auto',
    choices: { auto: '自动结算并应用伤害', confirm: '命中后由 GM 确认伤害', off: '关闭 · 单击只选择棋子' },
    hint: '启用武器组、行动记录、近战自动接近与反应。保留原生物品与施法流程。'
  });
  game.settings.register(ID,'combatAmmunition',{
    name:'三维战斗 · 普通弹药',scope:'world',config:true,type:String,default:'unlimited',
    choices:{unlimited:'普通弹药无限',available:'有匹配库存时扣除',required:'必须有匹配库存'},
    hint:'默认不扣普通弹药，角色卡和三维普攻都适用。火焰箭、多靶箭需在三维普攻中明确选择，命中或落空均扣一枚。'
  });
  game.settings.register(ID, 'npcAutomation', {
    name: '三维战斗 · 默认自动托管 NPC', scope: 'world', config: true, type: String, default: 'all',
    choices: { all:'敌对和友方 NPC', hostile:'仅敌对 NPC', off:'关闭默认托管 · 逐个指定' },
    hint: '主 GM 打开三维棋盘时生效。NPC 会实际移动、攻击、施法、消耗资源并结束回合。排除玩家拥有的角色、中立和隐藏棋子。',
    onChange: () => getView()?.attackControls?.sync?.()
  });
  game.settings.register(ID, 'npcTacticalRank', {
    name:'三维战斗 · 统一 NPC 战术智能',scope:'world',config:true,type:Number,default:5,
    choices:{0:'按个体选择',1:'本能',2:'基础',3:'受训',4:'精英',5:'谋略'},
    hint:'统一档位对所有可托管 NPC 的建议和自动行动生效。保留任务和守区，不修改角色卡智力。',
    onChange: () => getView()?.attackControls?.sync?.()
  });
  game.settings.register(ID, 'npcAutoReactions', {
    name:'三维战斗 · 全世界托管 NPC 自动消耗反应资源',scope:'world',config:true,type:Boolean,default:true,
    hint:'开启后，任一主 GM 托管的 NPC 都可自动消耗受支持的反应资源。仍尊重单项自动放弃。关闭后使用主 GM 的客户端设置。'
  });
  game.settings.register(ID, 'npcSpendReactions', {
    name:'三维战斗 · 托管 NPC 自动消耗反应资源',scope:'client',config:true,type:Boolean,default:false,
    hint:'仅主 GM 的托管 NPC 生效。允许自动使用护盾术、法术反制、羽落术、炼狱叱喝和语出惊人。各项已设置为自动放弃的反应仍不使用，玩家角色仍由控制者决定。'
  });
  game.settings.register(ID, 'nativeCombatRolls', {
    name:'三维战斗 · 自动判定优势与劣势',scope:'world',config:true,type:Boolean,default:true,
    hint:'战斗中原生角色卡和 HUD 的常规检定自动合并优劣势。三维棋盘上的普通武器使用同一套攻击结算。需要手选弹药或处理特殊效果时保留原生操作。关闭可恢复角色卡原有掷骰流程。'
  });
  game.settings.register(ID, 'nativeEconomy', {
    name: '三维战斗 · 角色卡与 HUD 共享行动次数', scope: 'world', config: true, type: Boolean, default: true,
    hint: '启用单击普攻时，在原生 dnd5e 活动使用后计入动作、附赠动作或反应。自定义行动经济可关闭此项。'
  });
  game.settings.register(ID, 'manualCombatRulings', {
    name: '三维战斗 · 手动裁定特殊规则', scope: 'world', config: true, type: Boolean, default: false,
    hint: '默认按角色卡和固定战斗规则结算，智力至少 5 才能理解命令。开启后恢复旧卡差异、命令理解等 GM 确认。伤害确认另行设置。'
  });
  game.settings.register(ID, 'spatialSpells', {
    name: '三维战斗 · 法术结算', scope: 'world', config: true, type: String, default: 'auto',
    choices: { auto:'自动豁免和伤害', confirm:'自动豁免，GM 确认伤害', off:'使用原生结算' },
    hint: '从 FVTT 快捷栏、动作栏或角色卡选择法术，在三维地图中瞄准。战斗外由原生流程结算，战斗内支持的法术使用当前回合的行动和反应。特殊活动保留原生流程。'
  });
  game.settings.register(ID, 'opportunityAttacks', {
    name: '三维战斗 · 借机攻击', scope: 'world', config: true, type: Boolean, default: true,
    hint: '自愿离开敌人近战范围前暂停三维移动，等待反应。传送与强制位移不触发。'
  });
  game.settings.register(ID, 'chainOffhand', {
    name: '三维战斗 · 主手后自动副手连击', scope: 'client', config: true, type: Boolean, default: false,
    hint: '同一目标仍然存活、可见、在触及范围内且双持条件满足时，自动消耗附赠动作追加一次副手攻击。'
  });
  for (const [key,label,hint] of [
    ['opportunityReaction','借机攻击','由人物的在线控制者决定，无在线控制者时交给 GM。'],
    ['shieldReaction','护盾术','只在 AC +5 能挡下这次攻击时触发。自动使用会消耗最低可用法术位。'],
    ['counterspellReaction','法术反制','同时询问 15 秒，按先攻结算。打断成功后后续人物不消耗资源。'],
    ['featherReaction','羽落术','保护本次跌落的人物。'],
    ['rebukeReaction','炼狱叱喝','受到直接伤害后对 60 尺内可见的伤害来源反击，会消耗反应和法术位。'],
    ['absorbReaction','吸收元素','受元素伤害时取得对应抗性，在下一回合首次近战命中时放出。'],
    ['barbsReaction','银光锐语','60 尺内可见敌人检定成功后令其重掷取低，可让另一生物下次检定有优势。'],
    ['shuntReaction','时流刹转','120 尺内可见敌人攻击或施法时强制其进行感知豁免。'],
    ['soulReaction','灵魂牢笼','亲见 60 尺内类人生物死亡，经 GM 核实后捕获其灵魂。'],
    ['slowFallReaction','轻身坠','花费反应，按武僧等级减免坠落伤害。'],
    ['dodgeReaction','直觉闪避','减半本次命中所受的伤害。'],
    ['parryReaction','格挡','消耗卓越骰与反应以减少近战攻击伤害。'],
    ['protectionReaction','守护','持盾时，在掷骰前使针对 5 尺内同伴的一次攻击具有劣势。'],
    ['cuttingReaction','语出惊人','与同伴的防御反应同时询问，能改变命中时才消耗激励。'],
    ['interceptReaction','拦截','持盾或武器时，保护 5 尺内的同伴。'],
    ['geniusReaction','灵光一闪','能使自己或 30 尺内可见同伴的检定或豁免成功时，消耗一次反应和一次特性。'],
    ['projectWardReaction','投射守御','消耗反应，为 30 尺内的可见同伴使用现有奥术守御结界抵挡伤害。'],
    ['artificerSoulReaction','奇械之魂','受伤降至 0 但未立即死亡时，解除列出的装备注法并改为保留 1 点生命。'],
    ['deflectReaction','拨挡','使用反应减免可拨挡的攻击伤害。']
  ]) game.settings.register(ID, key, {
    name: '三维战斗 · 我的反应 · ' + label, scope: 'client', config: true, type: String, default: 'ask', hint,
    choices: { ask: '每次询问', auto: '符合条件时自动使用', off: '自动放弃' }
  });
  game.settings.register(ID, 'attackDisclosure', {
    name: '三维战斗 · 玩家命中与豁免预览', scope: 'world', config: true, type: String, default: 'exact',
    choices: { exact: '电子游戏 · 预计命中百分比', band: '传统跑团 · 高、中、低', strict: '严格 · 隐藏防御与概率' },
    hint: '前两项允许对可见敌人按防御和状态估算。精确概率可能间接透露 AC。'
  });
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
    scope: "world", config: true, type: Boolean, default: true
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
  if (game.system?.id==='dnd5e') installInitiative(game,CONFIG.Combat?.documentClass,text=>ui.notifications.warn(text));
  if(game.system?.id === "dnd5e")targetPolicy=installTargetLifecycle({hooks:Hooks,getContext,getView:()=>getView(),
    onError:error=>console.warn(`[${ID}] 目标清理已跳过`,error)});
  if(game.system?.id === "dnd5e")installTemplateBridge({hooks:Hooks,getView:()=>getView(),getContext});
  let templateVolumes=null;
  const api = { continuousRange, get templateVolumes(){return templateVolumes;}, surfaceNavigation: { supported: surfaceNavigation.supported, reason: surfaceNavigation.reason ?? null }, open, close, inspect,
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
  if (game.modules.get('midi-qol')?.active) installMidiRangeAdapter({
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
    () => canvas.scene, () => ({checkRange:(...args)=>nativeEntry?.nativeRange(getContext(),...args)}));
  bindSelector();
  Hooks.on("bg3HudReady", bindSelector);
  const installNative = entry => {
    try {
      templateVolumes=entry?.installTemplateVolumes({hooks:Hooks,getContext,onNotice:text=>ui.notifications.warn(text)})??null;
      native = entry?.installNativeAssistants({ hooks: Hooks, getContext, getView,
        onLandingPending: (...args) => runtime?.landingPending(...args) });
    } catch (error) { console.warn(`[${ID}] 战斗与传送模块注册失败`, error); }
  };
  if (nativeEntry) installNative(nativeEntry);
  else if (loadNative) nativePending = loadNative.then(installNative);
  launcher?.start();
});
