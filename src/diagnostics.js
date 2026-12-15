import { BUILD_VERSION } from "./build-info.js";
import { getMidiRangeHealth } from "./midi-range-adapter.js";
// Read-only, allowlisted capability report. No document serialization, content,
// credentials, user/actor names, HP values, asset URLs or network requests.
const safe = (read, fallback = null) => { try { return read() ?? fallback; } catch { return fallback; } };
const list = collection => safe(() => [...collection.values()], safe(() => [...collection], []));
const size = collection => safe(() => collection.size ?? collection.length, 0);
const type = value => value === null ? "null" : Array.isArray(value) ? "array" : value instanceof Set ? "set" : typeof value;
const at = (object, path) => safe(() => path.split(".").reduce((value, key) => value?.[key], object));
const fields = (object, paths) => Object.fromEntries(paths.map(path => [path, type(at(object, path))]));

export function collectClientReport({ game, canvas, renderer }) {
  const scene = canvas?.scene, user = game?.user;
  const tokens = list(scene?.tokens);
  const visible = token => safe(() => {
    const object = canvas.tokens.get(token.id);
    return object?.isVisible === true && object?.visible === true;
  }, false);
  const owned = token => safe(() => token.actor?.testUserPermission(user, "OWNER") === true, false);
  const sample = tokens.find(owned) ?? tokens.find(visible);
  const ownedActor = tokens.find(owned)?.actor;
  const collections = {};
  for (const name of ["tokens", "walls", "tiles", "lights", "sounds", "templates", "drawings", "regions", "notes"]) {
    collections[name] = { availableLocally: scene?.[name] != null, count: size(scene?.[name]) };
  }
  const activeModules = list(game?.modules).filter(m => m.active === true)
    .map(m => ({ id: String(m.id), version: String(m.version ?? "unknown") })).sort((a, b) => a.id.localeCompare(b.id));
  const relevant = ["midi-qol", "dae", "levels", "wall-height", "multilevel-tokens", "autoanimations", "sequencer", "bg3-hud-core", "bg3-hud-dnd5e", "fvtt-browser-3d"];
  const modules = relevant.map(id => {
    const m = game?.modules?.get?.(id);
    return { id, installedInClientRegistry: Boolean(m), active: m?.active === true, version: m?.version ?? null };
  });
  const settingPresence = [];
  for (const [key, registration] of game?.settings?.settings ?? []) {
    const namespace = registration.namespace ?? String(key).split(".")[0];
    if (!relevant.includes(namespace)) continue;
    settingPresence.push({ key: String(key), scope: registration.scope ?? null, type: registration.type?.name ?? null });
  }
  const midiSettings = {};
  // Probe only known keys if registered; keys missing in this installed version are reported as such.
  for (const key of ["EnableWorkflow", "ConfigSettings"]) {
    const exists = game?.settings?.settings?.has?.(`midi-qol.${key}`) === true;
    if (!exists) { midiSettings[key] = { registered: false }; continue; }
    const value = safe(() => game.settings.get("midi-qol", key));
    if (key === "EnableWorkflow") midiSettings[key] = { registered: true, value: typeof value === "boolean" ? value : null };
    else midiSettings[key] = {
      registered: true,
      selected: Object.fromEntries(["autoRollAttack", "gmAutoAttack", "autoCheckHit", "autoRollDamage", "gmAutoDamage", "autoApplyDamage", "autoCheckSaves", "autoTarget", "playerRollSaves", "rollNPCSaves", "rollNPCLinkedSaves", "confirmAttackDamage"].map(k => {
        const v = value?.[k];
        return [k, typeof v === "boolean" || typeof v === "number" || (typeof v === "string" && v.length < 60) ? v : null];
      }))
    };
  }
  return {
    reportVersion: 1,
    buildVersion: BUILD_VERSION,
    midiRange: getMidiRangeHealth({ game }),
    renderer: {
      webglVersion: safe(() => (renderer.getContext?.() ?? renderer.gl).getParameter(0x1f02)),
      geometries: renderer?.info?.memory?.geometries ?? null,
      textures: renderer?.info?.memory?.textures ?? null,
      drawCalls: renderer?.info?.render?.calls ?? null,
      triangles: renderer?.info?.render?.triangles ?? null
    },
    warning: "文档在客户端存在不等于允许展示或修改；本报告不是服务器权限审计。",
    versions: { foundry: game?.version ?? game?.release?.version ?? null, system: game?.system?.id ?? null, systemVersion: game?.system?.version ?? null },
    session: { ready: game?.ready === true, connected: game?.socket?.connected ?? null, isGM: user?.isGM === true, role: user?.role ?? null, canvasReady: canvas?.ready === true },
    scene: {
      present: Boolean(scene), tokenVision: scene?.tokenVision ?? null,
      vision: { initialized: canvas?.visibility?.initialized === true,
        nativeVisibilityTest: typeof canvas?.visibility?.testVisibility === "function",
        nativeExplorationTest: typeof canvas?.fog?.isPointExplored === "function",
        fogExploration: scene?.fog?.exploration === true },
      dimensions: fields(canvas?.dimensions, ["sceneX", "sceneY", "sceneWidth", "sceneHeight"]),
      grid: { type: scene?.grid?.type ?? null, size: scene?.grid?.size ?? null, distance: scene?.grid?.distance ?? null, units: scene?.grid?.units ?? null },
      background: fields(scene?.background, ["src", "offsetX", "offsetY", "scaleX", "scaleY", "rotation"]),
      collections,
      tokenSummary: { presentLocally: tokens.length, visibleOnCanvas: tokens.filter(visible).length, ownedActors: tokens.filter(owned).length, unlinked: tokens.filter(t => t.actorLink === false).length },
      sampleTokenFields: fields(sample, ["x", "y", "elevation", "width", "height", "rotation", "hidden", "texture.src", "actorLink", "movement"]),
      sampleTokenAPIs: { move: typeof sample?.move === "function", canUserModify: typeof sample?.canUserModify === "function", permittedToUpdate: safe(() => sample?.canUserModify(user, "update"), false) },
      knownFlagPresence: Object.fromEntries(["levels", "wall-height", "multilevel-tokens", "fvtt-browser-3d"].map(ns => [ns, tokens.filter(t => t.flags?.[ns] != null).length]))
    },
    ownedActor: { present: Boolean(ownedActor), fields: fields(ownedActor, ["system.attributes.hp.value", "system.attributes.hp.max", "system.attributes.hp.temp", "system.attributes.movement", "statuses"]), itemCount: size(ownedActor?.items), effectCount: size(ownedActor?.effects) },
    combat: { present: Boolean(game?.combat), started: game?.combat?.started === true, combatantCount: size(game?.combat?.combatants) },
    chat: { presentLocally: size(game?.messages), visibleMessages: list(game?.messages).filter(m => m.visible === true).length, contentVisibleMessages: list(game?.messages).filter(m => m.isContentVisible === true).length },
    activeModules, relevantModules: modules, registeredRelevantSettings: settingPresence, midiSettings,
    missingFromCore: ["三维角色网格和骨骼", "三维地形和建筑网格", "材质/贴图与动画映射", "战斗事件到表现动作的映射", "第三方楼层语义"],
    omitted: ["账号和会话凭据", "玩家及角色名称", "角色数值和物品详情", "聊天内容和骰点", "文件路径", "完整文档和完整 flags"]
  };
}
