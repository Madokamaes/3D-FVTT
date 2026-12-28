import { stoppedTime,clockVerified } from './abilities/time-stop.js';
import { attackTurn,poseStamp } from './basic-attack.js';
import { projectNativeSceneLights } from './scene-atmosphere.js';
// Pure read-only projection. Never serialize Actor documents or private flags.
import { expressionId } from "./expression-presets.js";
import { MODULE_ID, projectScene, finite as number, localImageUrl } from "./scene.js";
import { characterModel } from "./character-catalog.js";
import { usesSurfaceMovement, surfaceLevelForToken } from "./surface-navigation-runtime.js";
import { projectWeaponEquipment } from "./weapon-visuals.js";
import { tokenCapabilities } from "./actions.js";
import { templateFootprint } from "./templates.js";
import { projectVision, blockedVision, nativeTerrainVisible } from "./vision.js";
import { projectNativeWalk } from "./native-walk.js";
import { projectFlight } from "./flight-control.js";
import { projectCharacterPose } from "./character-pose.js";
import { combatAppliesToScene, combatantTokenIdInScene, projectCombatOrder } from "./combat-portraits.js";
import { assignedPlayerActors, isPartyToken, projectPartyBuffs } from "./party-rail.js";

const displayModes = [0, 10, 20, 30, 40, 50];
const publicDisplay = mode => mode === 30 || mode === 50;
const displayMode = mode => displayModes.includes(mode) ? mode : 0;

function projectTokenBar(doc, actor, system) {
  try {
    for (const name of ["bar1", "bar2"]) {
      const attribute = doc[name]?.attribute;
      const hp = system === "dnd5e" && attribute === "attributes.hp";
      const data = typeof doc.getBarAttribute === "function" ? doc.getBarAttribute(name)
        : hp ? actor?.system?.attributes?.hp : null;
      const { value, max } = data ?? {};
      if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) continue;
      const temp = data.temp ?? (hp ? actor?.system?.attributes?.hp?.temp : null) ?? 0;
      return { value, max, temp: Number.isFinite(temp) ? Math.max(0, temp) : 0 };
    }
  } catch { /* The native bar may be unavailable during document preparation. */ }
  return null;
}

function nativeInvisibility(doc) {
  const id = globalThis.CONFIG?.specialStatusEffects?.INVISIBLE ?? "invisible";
  try { return (doc.hasStatusEffect?.(id) ?? doc.actor?.statuses?.has?.(id)) === true; }
  catch { return false; } // Token preparation can temporarily detach a synthetic Actor.
}

function projectStatusIcons(actor, placeable, owner, game) {
  const icons = [], seen = new Set(), hiddenStatuses = new Set();
  const base = globalThis.location?.href ?? "https://fvtt.invalid/";
  const definitions = globalThis.CONFIG?.statusEffects ?? [];
  function append(source, name) {
    if (icons.length >= 12) return;
    const url = localImageUrl(source, base);
    if (!url || seen.has(url)) return;
    seen.add(url);
    const label = typeof name === "string" && name.trim() ? name.trim().slice(0, 100) : "状态效果";
    icons.push({ img: source, name: label });
  }
  try {
    if (!owner) {
      // Use the native visible sprite, without consulting its Actor effect.
      const effects = placeable?.effects;
      if (effects?.visible === true && effects.renderable !== false) {
        for (const sprite of effects.children ?? []) {
          if (sprite.visible !== true || sprite.renderable === false || sprite.alpha === 0) continue;
          const resource = sprite.texture?.baseTexture?.resource;
          append(resource?.url ?? resource?.source?.src ?? sprite.texture?.source?.resource?.src);
        }
      }
      return icons;
    }
    const effects = actor?.effects;
    for (const effect of effects?.values?.() ?? effects ?? []) {
      if (!effect || effect.disabled || effect.isSuppressed || effect.active === false) continue;
      if (effect.hidden || effect.visible === false || effect.showIcon === 0) {
        for (const id of effect.statuses ?? []) hiddenStatuses.add(id);
      } else append(effect.img ?? effect.icon, effect.name ?? effect.label);
    }
    for (const id of actor?.statuses ?? []) {
      if (hiddenStatuses.has(id)) continue;
      const definition = definitions.find?.(candidate => candidate?.id === id);
      const name = definition?.name ?? definition?.label;
      if (definition) append(definition.img ?? definition.icon, game.i18n?.localize?.(name) ?? name);
    }
  } catch { /* A deleted sprite or unprepared effect is omitted from this frame. */ }
  return icons;
}

// Actor artwork is separate from a visible Token's public texture. LIMITED is
// Foundry's native document-view permission; seeing the Token grants no access
// to its Actor portrait. Never consult a sheet, prototype or private flags.
export function projectActorPortrait(actor, user, { baseURL = globalThis.location?.href } = {}) {
  if (!actor || !user) return null;
  try {
    if (user.isGM !== true && actor.testUserPermission?.(user, "LIMITED") !== true) return null;
    const source = actor.img;
    return localImageUrl(source, baseURL ?? "https://fvtt.invalid/") ? source : null;
  } catch { return null; }
}

export function emptySnapshot(status = "请先打开一个场景") {
  return { key: null, status, tokens: [], width: 20, depth: 20, round: null, combat: null, party: { tokenKeys: [] },
    vision: blockedVision(status),
    environment: { baseElevation: 0, units: "", background: null, walls: [], warnings: [] } };
}

// Keep native turn identity private. A stale HUD button must not advance a
// new turn, even when a GM can act for both combatants.
const turns = new WeakMap();
function clockPhase(combat) {
  const m=stoppedTime(combat);
  return m ? [m.cast,m.index,m.count].join('/') : '';
}
export function endProjectedTurn(snapshot, context) {
  const { game } = context;
  const old = turns.get(snapshot?.combat), combat = game.combat;
  if (context.attacks?.blocks(game))
    throw new Error('普通攻击尚未结清，请等待或由 GM 核对次数');
  if (!old || !game.ready || game.socket?.connected !== true || old.user !== game.user
      || old.combat !== combat || old.round !== combat?.round || old.turn !== combat?.turn
      || old.combatant !== combat?.combatant || old.clock!==clockPhase(combat)) throw new Error("回合或连接已变化，请确认当前行动者");
  const latest = projectSnapshot(context);
  if (latest.key !== snapshot.key || !latest.combat?.canEndTurn || typeof combat.nextTurn !== "function")
    throw new Error("当前不能结束此回合，请确认战斗状态和权限");
  const clock=latest.combat.extraTurn;
  if (clock) {
    const turn=attackTurn(context);
    if (!turn || !context.attacks?.submit) throw new Error('请由 GM 核对时间停止的额外回合');
    const pose=poseStamp(turn.source);
    return context.attacks.submit({kind:'tactic',key:clock.index<clock.count?'time-next':'time-end',
      turn:turn.stamp,previous:turn.previous?.id??'',actor:pose,position:pose,target:turn.source.id});
  }
  return combat.nextTurn();
}

export function projectSnapshot({ game, canvas, attacks, allowMovement = false, targetSelector, targetPolicy, visionReader, gmVisionPreview = false, geometryCache }) {
  if (game.socket?.connected === false) { visionReader?.clear(); return emptySnapshot("连接已断开，等待 FVTT 重新同步"); }
  if (!canvas?.ready || !canvas.scene || !game.user) { visionReader?.clear(); return emptySnapshot(); }
  const scene = canvas.scene;
  const dimensions = canvas.dimensions ?? {};
  const gridSize = Math.max(1, number(scene.grid?.size, 100));
  const distance = Math.max(0.001, number(scene.grid?.distance, 5));
  const originX = number(dimensions.sceneX);
  const originY = number(dimensions.sceneY);
  const gm = game.user.isGM === true;
  const ctx = { game, canvas, gmVisionPreview };
  const vision = visionReader ? visionReader.read(ctx) : projectVision(ctx);
  const environment = projectScene(scene, dimensions, gm && !(gmVisionPreview && scene.tokenVision === true), vision, geometryCache, gm);
  environment.localLights = projectNativeSceneLights(ctx, environment, vision);
  const key = `${game.world?.id ?? "world"}/${scene.id}`;
  const combat = game.combat;
  const sameCombat = combat?.started === true && combatAppliesToScene(combat, scene.id);
  const activeToken = sameCombat ? combatantTokenIdInScene(combat.combatant, { sceneId: scene.id, gm }) : null;
  const tokens = [], party = { tokenKeys: [] };
  const assigned = assignedPlayerActors(game);
  for (const doc of scene.tokens ?? []) {
    const placeable = canvas.tokens?.get(doc.id);
    // Fail closed until the original canvas has established visibility.
    if (!gm && (doc.hidden || doc.isSecret === true || !placeable || placeable.isVisible !== true || placeable.visible !== true)) continue;
    if (!gm && scene.tokenVision === true && vision.mode === "blocked") continue;
    if (gm && gmVisionPreview && scene.tokenVision === true) {
      if (vision.mode !== "masked" || doc.hidden || doc.isSecret === true) continue;
      const point = { x: number(doc.x) + number(doc.width, 1) * gridSize / 2,
        y: number(doc.y) + number(doc.height, 1) * gridSize / 2, elevation: number(doc.elevation) };
      if (!nativeTerrainVisible(canvas, point)) continue;
    }
    const actor = doc.actor; // Includes synthetic Actor for unlinked tokens.
    const owner = gm || actor?.testUserPermission?.(game.user, "OWNER") === true;
    // Foundry 13 Token.#animateFrame merges intermediate 2D animation values
    // into doc.x/y/etc. _source retains the committed destination. Read only:
    // otherwise refreshToken interrupts our confirmed 3D walk on every frame.
    // Keep native display coordinates where complete geometry is not allowed.
    const movement = doc.movement;
    const streamed = movement?.updateOptions?.animation?.fvtt3dContinuous === true;
    const ownStream = streamed && owner && movement.user?.isSelf === true;
    // Core's 2D animation has zero duration on a vertical edge. Replay
    // confirmed 3D points for observers only when the route is public.
    const lastFlight = movement?.passed?.waypoints?.at(-1)?.action === 'fly';
    const airStream = streamed && lastFlight;
    const nativeContinuous = streamed && !ownStream && !(environment.geometryAllowed && airStream);
    const transform = (environment.geometryAllowed && !nativeContinuous) || ownStream ? (doc._source ?? doc) : doc;
    const width = Math.max(0.1, number(transform.width, 1));
    const depth = Math.max(0.1, number(transform.height, 1));
    const pose = projectCharacterPose(actor, { allowEffects: owner });
    const elevation = number(transform.elevation), elevationDelta = elevation - environment.baseElevation;
    const displayNameMode = displayMode(doc.displayName), displayBarsMode = displayMode(doc.displayBars);
    const actions = tokenCapabilities({ game, canvas, attacks, allowMovement }, doc);
    const token = {
      key: `${key}/${doc.id}`,
      id: doc.id,
      name: owner ? String(doc.name ?? "棋子") : "可见棋子",
      displayNameMode,
      publicName: owner || publicDisplay(displayNameMode) ? String(doc.name ?? "棋子") : "可见棋子",
      displayBarsMode,
      bar: owner || publicDisplay(displayBarsMode) ? projectTokenBar(doc, actor, game.system?.id) : null,
      statusIcons: projectStatusIcons(actor, placeable, owner, game),
      owner,
      controlled: owner && placeable?.controlled === true,
      nativeContinuous, nativeWalk: (nativeContinuous || environment.geometryMasked) && !ownStream ? projectNativeWalk(doc, placeable) : null,
      // A pure vertical edge has zero duration on the 2D canvas. In fog
      // disclose no route, only that this visible height change may blend.
      nativeLift: environment.geometryMasked && lastFlight && movement.state==='completed'
        && movement.updateOptions?.animate!==false
        && typeof movement.updateOptions?.animation?.fvtt3dAirborne==='boolean'
        && movement.origin?.x===transform.x && movement.origin?.y===transform.y,
      actions,
      airborne: !pose.down && projectFlight({...ctx,geometryCache},doc,transform,owner,actions.allowedAerialModes,movement),
      activities: [],
      hidden: doc.hidden === true,
      // Only project the native display flag after the normal visibility checks.
      invisible: nativeInvisibility(doc),
      position: [(number(transform.x) - originX) / gridSize + width / 2,
        elevationDelta / distance,
        (number(transform.y) - originY) / gridSize + depth / 2],
      width, depth,
      elevation, elevationDelta,
      surfaceMovement: owner && environment.surfaceNavigation ? usesSurfaceMovement(doc,
        { ...environment.surfaceNavigation, x: originX, y: originY, size: gridSize }) : false,
      surfaceLevelId: owner && environment.surfaceNavigation?.version === 2 ? surfaceLevelForToken(doc,
        {...environment.surfaceNavigation,x:originX,y:originY,size:gridSize}) : null,
      texture: typeof doc.texture?.src === "string" ? doc.texture.src : null,
      portrait: projectActorPortrait(actor, game.user),
      model: characterModel(game, doc),
      expression: expressionId(doc.flags?.[MODULE_ID]?.expression),
      equipment: game.system?.id === 'dnd5e' ? projectWeaponEquipment(actor,{allowed:owner,game,tokenId:doc.id}) : null,
      // Public visible status posture is a single display boolean. Private
      // effect names/origins are not projected for non-owned actors.
      pose: owner ? pose : {down:pose.down,reason:null},
      statuses: owner ? [...(actor?.statuses ?? [])].filter(s => typeof s === "string") : [],
      rotation: -number(transform.rotation) * Math.PI / 180,
      active: activeToken === doc.id,
      hp: null
    };
    if (isPartyToken(actor, token, { gm, assigned, disposition: doc.disposition })) {
      // The party rail's HP has a separate membership check from native bars.
      const hp = game.system?.id === "dnd5e" ? actor?.system?.attributes?.hp : null;
      if (hp) {
        const { value, max } = hp, temp = hp.temp ?? 0;
        // Unknown native health is not zero health. Only absent temporary HP
        // has a defined zero default; never manufacture a number or ratio.
        if ([value, max, temp].every(Number.isFinite)) token.hp = { value, max: Math.max(0, max), temp: Math.max(0, temp) };
      }
      token.buffs = projectPartyBuffs(actor, { allowed: owner });
      party.tokenKeys.push(token.key);
    }
    tokens.push(token);
  }
  const order = projectCombatOrder(combat, tokens, { sceneId: scene.id, gm });
  if (order) order.canEndTurn = sameCombat && !attacks?.blocks(game) && (gm || tokens.some(token => token.active && token.owner));
  if (order?.canEndTurn) {
    const m=stoppedTime(combat);
    if (m && tokens.some(t=>t.active)) {
      const turn=attackTurn({game,canvas});
      if (turn && !turn.commanded && !turn.lethargic && !turn.current.defeated &&
          (!gm || clockVerified(game,turn,m))) order.extraTurn={index:m.index,count:m.count};
    }
  }
  if (order?.canEndTurn) turns.set(order, { user:game.user, combat, round:combat.round, turn:combat.turn, combatant:combat.combatant, clock:clockPhase(combat) });
  return {
    key, status: gm ? "GM 视图 · 含隐藏棋子" : "玩家视图 · 跟随 FVTT 可见性",
    width: Math.max(1, number(dimensions.sceneWidth, scene.width ?? 2000) / gridSize),
    depth: Math.max(1, number(dimensions.sceneHeight, scene.height ?? 2000) / gridSize),
    round: sameCombat ? number(combat.round) : null, tokens, party, environment, vision,
    ...(environment.geometryAllowed && geometryCache ? { routeRevision: geometryCache.routeRevision } : {}),
    multiLevelNavigation: scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled === true
      && scene.flags['fvtt-browser-3d'].surfaceNavigation.version === 2,
    combat: order,
    visionPreviewAvailable: gm && scene.tokenVision === true,
    visionPreview: gm && gmVisionPreview && scene.tokenVision === true,
    coordinateFrame: {sceneX:originX,sceneY:originY,size:gridSize,distance,baseElevation:environment.baseElevation,units:environment.units},
    targetSelectorActive: targetSelector?.isActive === true,
    targetCount: game.user.targets?.size ?? 0,
    targetCleanupBusy: targetPolicy?.busy === true,
    templates: (environment.geometryAllowed || environment.geometryMasked)
      ? (canvas.templates?.placeables ?? []).filter(t=>t.visible===true&&!t.isPreview&&!t.document?.hidden)
        .map(t=>templateFootprint(t,{sceneX:originX,sceneY:originY,size:gridSize,distance,baseElevation:environment.baseElevation})).filter(Boolean) : [],
    actionHuds: [
      ["BG3 HUD", "bg3-hud-core", "bg3-hud-dnd5e"],
      ["Token Action HUD", "token-action-hud-core", "token-action-hud-dnd5e", "socketlib"]
    ].filter(([, ...ids]) => game.system?.id === "dnd5e" && ids.every(id => game.modules?.get(id)?.active === true)).map(([name]) => name)
  };
}

export function shortestAngle(current, target) {
  return current + Math.atan2(Math.sin(target - current), Math.cos(target - current));
}
