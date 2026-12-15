import { supportedMajor } from './runtime-version.js';
import { pointDistance } from './continuous-range.js';
import { readSurfaceNavigation, nativeSurfacePosition, surfaceSupport, surfaceHeightEqual } from './surface-navigation.js';
import { localNativeUseEvent } from './native-point-targeting.js';
import { createMistyStepNotice } from './misty-step-picker.js';

const ID = 'fvtt-browser-3d';
const fail = message => { throw new Error(message); };
const finite = values => values.every(Number.isFinite);
const values = collection => Array.from(collection?.values?.() ?? collection ?? []);
export const isMistyStep = activity => activity?.item?.type === 'spell'
  && activity.item.system?.identifier === 'misty-step';

// Read actual owned documents, never a projected visual snapshot. Existing
// automation remains authoritative; the built-in standard path needs no opt-in.
export function mistyStepUnsupported(activity) {
  if (!isMistyStep(activity)) return '此助手仅支持标准迷踪步。';
  const item = activity.item, actor = activity.actor ?? item.actor;
  if (item.system.level !== 2 || activity.type !== 'utility') return '此迷踪步不是标准二环 utility 活动，请交给 GM 处理。';
  if (!actor || item.isOwner !== true) return '无法读取施法者的完整活动权限。';
  if (activity.range?.units !== 'self' || !['', 'self', undefined].includes(activity.target?.affects?.type)
    || activity.target?.template?.type) return '此迷踪步使用了自定义目标或范围，请交给 GM 处理。';
  if (values(item.system.activities).length !== 1 || values(item.effects).length) return '此物品包含额外活动或效果，保留原有自动化。';
  for (const doc of [item, actor]) {
    const flags = doc.flags;
    if (flags === null || (flags !== undefined && typeof flags !== 'object')) return '无法核对现有宏，已保留原有流程。';
    const midi = flags?.['midi-qol'];
    if (midi?.onUseMacroName?.trim?.() || values(midi?.onUseMacroParts?.items).length
      || flags?.itemacro?.macro?.command || flags?.['advanced-macros'] || flags?.warpgate) return '此角色或物品已有宏，迷踪步助手不会重复执行传送。';
  }
  if (activity.macroData?.command?.trim?.() || activity.midiProperties?.triggeredActivityId
    || activity.midiProperties?.otherActivityId || values(activity.getOnUseMacros?.()?.items).length)
    return '此活动已有宏或后续活动，迷踪步助手不会重复执行传送。';
  return null;
}

const combatKey = game => {
  const c = game.combat;
  return c ? `${c.id}/${c.round}/${c.turn}/${c.started}` : '';
};
const position = token => ({ x: token.x, y: token.y, elevation: token.elevation, width: token.width, height: token.height });
const samePosition = (token, origin) => Object.keys(origin).every(key => token[key] === origin[key]);

function ready(context, token) {
  const { game, canvas } = context;
  if (game?.ready !== true || game.socket?.connected !== true || canvas?.ready !== true || !game.user)
    fail('连接或原生场景未就绪。');
  if (game.paused && !game.user.isGM) fail('游戏已暂停。');
  if (token?.parent !== canvas.scene || canvas.scene.tokens?.get?.(token.id) !== token) fail('施法棋子或场景已改变。');
  if (token.isOwner !== true || token.actor?.testUserPermission?.(game.user, 'OWNER') !== true
    || token.canUserModify?.(game.user, 'update') !== true) fail('已失去施法棋子的移动权限。');
  if (token.rendered !== true || !token.object || token.object.isPreview || typeof token.move !== 'function') fail('原生棋子尚未准备好。');
  if (![0, 1].includes(canvas.scene.grid?.type) || !Number.isFinite(canvas.scene.grid?.size)) fail('迷踪步助手目前支持方格和无网格场景。');
  if (['dead', 'unconscious', 'incapacitated'].some(s => token.actor.statuses?.has?.(s))) fail('施法者当前状态不允许继续传送。');
}

function assertCurrentTicket(context, ticket) {
  const { game, canvas } = context, token = ticket.token;
  ready(context, token);
  if (game.user.id !== ticket.user || canvas.scene !== ticket.scene || combatKey(game) !== ticket.combat
    || (ticket.actor && token.actor !== ticket.actor) || !samePosition(token, ticket.origin))
    fail('施法后棋子、回合或场景已改变，请由 GM 核对本次施法。');
}

export function validateMistyStepDestination(context, ticket, point, config = globalThis.CONFIG) {
  const { game, canvas } = context, token = ticket.token;
  assertCurrentTicket(context, ticket);
  if (!finite([point?.x, point?.y])) fail('请选择地图上的有效落点。');
  const elevation = point.elevation === undefined ? token.elevation : point.elevation;
  if (!Number.isFinite(elevation) || Math.abs(elevation) > 1e6) fail('落点高程无效。');
  const pivot = token.getCenterPoint({ x: 0, y: 0 });
  const destination = { x: Math.round(point.x - pivot.x), y: Math.round(point.y - pivot.y), elevation };
  const size = canvas.scene.grid.size, dims = canvas.dimensions;
  if (!finite([destination.x, destination.y, token.elevation, token.width, token.height, dims?.sceneX, dims?.sceneY, dims?.sceneWidth, dims?.sceneHeight])
    || token.width <= 0 || token.height <= 0 || size <= 0) fail('场景坐标尚未就绪。');
  if (destination.x < dims.sceneX || destination.y < dims.sceneY
    || destination.x + token.width * size > dims.sceneX + dims.sceneWidth
    || destination.y + token.height * size > dims.sceneY + dims.sceneHeight) fail('棋子必须完整落在地图内。');
  const center = token.getCenterPoint(destination), origin = token.getCenterPoint();
  const units = String(canvas.scene.grid.units ?? '').trim().toLowerCase();
  const range = ['ft', 'feet', 'foot', '尺', '英尺'].includes(units) ? 30 : ['m', 'meter', 'meters', 'metre', 'metres', '米'].includes(units) ? 9 : null;
  if (!range) fail('无法识别场景距离单位，请由 GM 核对 30 尺范围。');
  const distance = pointDistance({...origin,elevation:token.elevation},{...center,elevation},canvas.scene.grid);
  if (!Number.isFinite(distance) || distance < 0) fail('无法确认原生测量距离。');
  if (distance > range + 1e-7) fail('落点超过迷踪步的 30 尺范围。');
  if (destination.x === token.x && destination.y === token.y && elevation === token.elevation) fail('请选择另一个未占据的位置。');
  // Use only this caster's native sight modes. Global visibility has a GM and
  // shared-vision fallback, which must not grant sight through another creature.
  const source = token.object.vision;
  if (!source || source.active !== true || source.isPreview || source.isBlinded) fail('请先选中施法棋子并开启其原生视力；视野未就绪时由 GM 核对落点。');
  // Levels' native detection-mode range uses test.elevation (point.z alone
  // is insufficient); retain caster-specific sight rather than shared vision.
  const tests = { object: null, tests: [{ point: { ...center, z: elevation }, elevation, los: new Map() }] };
  const sees = ['basicSight', 'lightPerception'].some(id => {
    const mode = token.detectionModes?.find(m => m.id === id);
    return mode && config?.Canvas?.detectionModes?.[id]?.testVisibility(source, mode, tests) === true;
  });
  if (!sees) fail('施法者必须能看见落点。');
  const layered = canvas.scene.flags?.[ID]?.surfaceNavigation?.enabled === true;
  const protectedNavigation = layered && canvas.scene.tokenVision !== false
    && (game.user.isGM !== true || context.gmVisionPreview === true);
  // Private topology is not a prerequisite for an ordinary same-level cast.
  // Do not inspect it or claim a standing-surface check. The 3D picker falls
  // back to the caster's plane and native sight remains authoritative.
  if (protectedNavigation && elevation !== token.elevation)
    fail('受视野保护的跨层落点需由 GM 核对；可以选择当前高程的可见落点。');
  if (elevation !== token.elevation || layered) {
    const levels = game.modules?.get?.('levels'), api = config?.Levels?.API;
    const eye = token.object.losHeight;
    if (levels?.active !== true || !supportedMajor(levels.version, 6) || typeof api?.testCollision !== 'function'
      || !Number.isFinite(eye) || eye < token.elevation)
      fail('三维落点需要已适配的 Levels 原生视线检查，请由 GM 核对。');
    // Feet on a floor are coplanar with that floor. A tiny unit-relative offset
    // tests the visible space immediately above it without bypassing ceilings.
    const epsilon = Math.max(1e-5, (canvas.scene.grid.distance || 5) * 1e-5);
    const hit = api.testCollision({ x: origin.x, y: origin.y, z: eye },
      { x: center.x, y: center.y, z: elevation + epsilon }, 'sight');
    if (hit !== false) fail('施法者的三维视线无法确认落点，请选择可见位置或由 GM 核对。');
  }
  if (layered && !protectedNavigation) {
    // Validate only the landing footprint, never a walking route or ladder.
    // The requested elevation must match an authored standing surface.
    try {
      const nav = readSurfaceNavigation(canvas.scene, canvas.dimensions);
      // Teleportation has no standing-origin or traversable-route prerequisite:
      // a flying caster can teleport onto a visible supported destination.
      const landing = nativeSurfacePosition(nav, { ...destination, width: token.width, height: token.height });
      const support = surfaceSupport(nav, landing);
      if (!surfaceHeightEqual(support.elevation, elevation)) throw new Error('different level');
      if (nav.version === 2 && nav.levels.some(level => level.slab || level.ceiling)) {
        const bodyHeight = token.object.losHeight - token.elevation;
        if (!Number.isFinite(bodyHeight) || bodyHeight <= 0) throw new Error('unknown body height');
        const top = elevation + bodyHeight, epsilon = 1e-7;
        // Full native rectangular footprint, including partial cells. Inspect
        // only explicitly public authored solids; openings stay open. Boundary
        // contact is allowed, but any positive-volume overlap is rejected.
        const x0 = Math.floor(landing.x + epsilon), y0 = Math.floor(landing.y + epsilon);
        const x1 = Math.ceil(landing.x + landing.width - epsilon), y1 = Math.ceil(landing.y + landing.height - epsilon);
        for (const level of nav.levels) for (const ceiling of [false, true]) {
          const solid = ceiling ? level.ceiling : level.slab;
          if (!solid) continue;
          const openings = new Set(solid.openings.map(cell => cell.join(',')));
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const floor = level.heights[y]?.[x];
            if (!Number.isFinite(floor) || openings.has(`${x},${y}`)) continue;
            const bottom = ceiling ? solid.elevation : floor - solid.thickness;
            if (elevation < bottom + solid.thickness - epsilon && top > bottom + epsilon)
              throw new Error('landing body intersects authored solid');
          }
        }
      }
    } catch { fail('此落点没有可确认的指定高程站立面或足够净空，请选择其他落点或由 GM 处理。'); }
  }
  // Native grid footprints, not mesh bounds. Displace intentionally skips
  // traversal walls/cost, but it does not enforce unoccupied destinations.
  const occupied = token.getOccupiedGridSpaceOffsets(destination);
  if (!occupied?.length || occupied.length > 1024) fail('无法核对落点占用情况。');
  const cells = new Set(occupied.map(p => `${p.i}/${p.j}`));
  for (const other of values(canvas.scene.tokens)) {
    if (other === token) continue;
    // Do not inspect private coordinates or use failed clicks as a hidden-token
    // oracle. Players check only publicly visible occupancy; the UI always
    // discloses that hidden creatures require GM adjudication.
    if (!game.user.isGM && (other.hidden === true || other.isSecret === true
      || other.object?.isVisible !== true || other.object?.visible !== true)) continue;
    // Read heights only after the visibility gate. Never guess creature height;
    // unknown native bounds remain conservative rather than allowing overlap.
    const top = other.object?.losHeight, casterTop = token.object?.losHeight;
    if ([other.elevation, top, casterTop].every(Number.isFinite)
      && top > other.elevation && casterTop > token.elevation
      && (top <= elevation || other.elevation >= elevation + casterTop - token.elevation)) continue;
    const offsets = other.getOccupiedGridSpaceOffsets();
    if (offsets.some(p => cells.has(`${p.i}/${p.j}`))) fail('此落点不可用，请选择其他位置或由 GM 核对。');
  }
  const displace = config?.Token?.movement?.actions?.displace;
  if (displace?.teleport !== true || displace.measure !== false || displace.walls !== null)
    fail('原生传送规则已改变或版本不兼容，请由 GM 处理本次落点。');
  return destination;
}

export function installMistyStep({ hooks, getContext, getView, document = globalThis.document,
  notice = createMistyStepNotice, onLandingPending = () => null, onNotice = () => {}, onError = () => {}, config = globalThis.CONFIG }) {
  const registrations = [], prepared = new WeakMap(), waiting = new Map(), completed = new WeakSet(), captured = new WeakSet(), completedIds = new Set();
  let active = null, disposed = false, generation = 0;
  const explicit = new Map();
  const listen = (name, callback) => registrations.push([name, hooks.on(name, (...args) => {
    try { callback(...args); } catch (error) { onError(error); }
  })]);
  const clear = () => { const old = active; active = null; old?.presentation?.dispose(); old?.finishCasting?.(false); };
  function capture(activity, usage) {
    if (disposed || !usage || typeof usage !== 'object' || captured.has(usage) || !isMistyStep(activity)) return;
    const authorized = explicit.delete(activity.uuid) || localNativeUseEvent({ root: { ownerDocument: document } }, usage.event);
    if (!authorized) return;
    captured.add(usage);
    // A new cast cannot leave a banked earlier teleport on this client.
    clear(); for (const ticket of waiting.values()) ticket.finishCasting?.(false); waiting.clear(); generation++;
    const context = getContext(), actor = activity.actor ?? activity.item.actor;
    const candidates = values(context.canvas?.scene?.tokens).filter(t => t.actor?.uuid === actor?.uuid);
    if (candidates.length > 64) return;
    prepared.set(usage, { generation, scene: context.canvas?.scene, user: context.game?.user?.id,
      combat: combatKey(context.game), origins: new Map(candidates.map(t => [t.id, { token: t, actor: t.actor, origin: position(t) }])) });
  }
  function offer(activity, usage, results) {
    const start = prepared.get(usage); prepared.delete(usage);
    if (disposed || !start || start.generation !== generation || !results?.message || completed.has(results.message)) return;
    const messageId = results.message.uuid ?? results.message.id;
    if (messageId && completedIds.has(messageId)) return;
    completed.add(results.message);
    if (messageId) {
      completedIds.add(messageId);
      if (completedIds.size > 256) completedIds.delete(completedIds.values().next().value);
    }
    const context = getContext(), message = results.message;
    if ((message.author?.id ?? message.user?.id ?? message.user) !== context.game?.user?.id) return;
    if (context.canvas?.scene !== start.scene || context.game.user.id !== start.user) return;
    const speaker = message.speaker;
    if (speaker?.scene !== start.scene.id || !speaker.token) { onNotice('迷踪步已施放，但无法唯一确认施法棋子；请由 GM 处理，不要重复施法。'); return; }
    const origin = start.origins.get(speaker.token);
    if (!origin || origin.token.actor?.id !== speaker.actor) return;
    const unsupported = mistyStepUnsupported(activity);
    if (unsupported) { onNotice(unsupported + ' 本次不要重复施法。'); return; }
    const ticket = { ...origin, generation: start.generation, scene: start.scene, user: start.user, combat: start.combat, activity, presentation: null, spent: false };
    ticket.finishCasting = onLandingPending(activity, usage, message);
    const workflow = usage.workflow;
    if (workflow) {
      if (workflow.token?.document !== ticket.token) { ticket.finishCasting?.(false); onNotice('迷踪步工作流的施法棋子不一致，已保留原有流程。'); return; }
      ticket.workflow = workflow;
      waiting.set(workflow, ticket);
    } else show(ticket);
  }
  function show(ticket) {
    if (disposed || ticket.generation !== generation) { ticket.finishCasting?.(false); return; }
    const context = getContext();
    try {
      ready(context, ticket.token);
      if (!samePosition(ticket.token, ticket.origin) || combatKey(context.game) !== ticket.combat) fail('施法后棋子或回合已改变，本次落点助手已停止。');
      clear(); active = ticket;
      ticket.presentation = notice({ document, getView, getContext, elevation: ticket.origin.elevation, token: ticket.token, autoStart: true,
        onPreview: point => {
          if (active !== ticket || ticket.spent || ticket.generation !== generation)
            return { ok: false, message: '本次施法落点已失效。' };
          try { return { ok: true, destination: validateMistyStepDestination(getContext(), ticket, point, config), message: '落点有效，单击确认传送。' }; }
          catch (error) { return { ok: false, message: error.message }; }
        },
        onCancel: () => { if (active === ticket) clear(); }, onError,
        onPick: async point => {
          if (active !== ticket || ticket.spent || ticket.generation !== generation) return { ok: false, message: '本次施法落点已失效。' };
          let destination;
          if (ticket.workflow && ticket.workflow.aborted !== true && ticket.workflow.itemUseComplete === true
            && typeof ticket.workflow.WorkflowState_Completed === 'function'
            && (ticket.workflow.currentAction !== ticket.workflow.WorkflowState_Completed || ticket.workflow.suspended !== true))
            return { ok: false, message: '原生工作流仍在结算，请稍后选择落点。' };
          try {
            if (ticket.workflow && (ticket.workflow.aborted === true || ticket.workflow.itemUseComplete !== true
              || typeof ticket.workflow.WorkflowState_Completed !== 'function')) fail('原生施法未完整结束或已中止，请由 GM 核对。');
            const currentActivity = ticket.token.actor?.items?.get?.(ticket.activity.item.id)?.system?.activities?.get?.(ticket.activity.id);
            if (!currentActivity) fail('施法活动已改变或移除，请由 GM 核对。');
            const unsupported = mistyStepUnsupported(currentActivity); if (unsupported) fail(unsupported);
            assertCurrentTicket(getContext(), ticket);
          } catch (error) { if (active === ticket) clear(); onNotice(error.message); return { ok: false, message: error.message }; }
          try {
            destination = validateMistyStepDestination(getContext(), ticket, point, config);
          } catch (error) { return { ok: false, message: error.message }; }
          // One submission only. A false/throw can include third-party side
          // effects: never automatically retry or offer another free teleport.
          ticket.spent = true;
          try {
            const moved = await ticket.token.move({ ...destination, action: 'displace', snapped: false, explicit: true, checkpoint: true },
              { method: 'api', autoRotate: false, showRuler: false });
            const current = getContext();
            const sameContext = !disposed && current.canvas?.scene === ticket.scene && current.game?.user?.id === ticket.user
              && current.game?.socket?.connected === true && current.canvas?.scene?.tokens?.get?.(ticket.token.id) === ticket.token;
            const arrived = sameContext && moved === true && ticket.token.x === destination.x && ticket.token.y === destination.y && ticket.token.elevation === destination.elevation;
            ticket.finishCasting?.(arrived); ticket.finishCasting = null;
            onNotice(arrived ? '迷踪步已由 FVTT 移动到落点。' : 'FVTT 未确认到达迷踪步落点，请由 GM 核对；不会自动重试或再次消耗法术位。');
          } catch (error) { onError(error); onNotice('迷踪步移动结果未确认，请由 GM 核对；不会自动重试。'); }
          finally { if (active === ticket) clear(); }
          return { ok: true, message: '本次落点操作已结束。' };
        }
      });
    } catch (error) { if (active === ticket) clear(); else ticket.finishCasting?.(false); onNotice(error.message); }
  }
  listen('dnd5e.preUseActivity', capture);
  listen('dnd5e.postUseActivity', offer);
  listen('midi-qol.postCleanup', workflow => {
    const ticket = waiting.get(workflow); waiting.delete(workflow);
    if (ticket && workflow.aborted !== true && workflow.itemUseComplete === true) show(ticket);
    else ticket?.finishCasting?.(false);
  });
  listen('midi-qol.preAbort', workflow => { waiting.get(workflow)?.finishCasting?.(false); waiting.delete(workflow); if (active?.workflow === workflow) clear(); });
  const invalidate = () => { generation++; clear(); for (const ticket of waiting.values()) ticket.finishCasting?.(false); waiting.clear(); };
  listen('canvasTearDown', invalidate);
  listen('updateCombat', () => { if (active && combatKey(getContext().game) !== active.combat) invalidate(); });
  listen('deleteCombat', invalidate);
  listen('updateToken', token => {
    if (active?.token === token && !samePosition(token, active.origin) && !active.spent) invalidate();
    for (const [workflow, ticket] of waiting) if (ticket.token === token && !samePosition(token, ticket.origin)) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  });
  listen('deleteToken', token => {
    if (active?.token === token) invalidate();
    for (const [workflow, ticket] of waiting) if (ticket.token === token) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  });
  // Midi records the native bonus action by deleting/creating an Actor effect
  // AFTER postUse and BEFORE Cleanup. Never treat every effect/actor update as
  // cancellation. Revoke only when fresh permission/state/automation checks
  // fail; native resource and bonus-action bookkeeping must keep the ticket.
  const stillValid = ticket => {
    try {
      assertCurrentTicket(getContext(), ticket);
      const activity = ticket.actor?.items?.get?.(ticket.activity.item.id)?.system?.activities?.get?.(ticket.activity.id);
      return activity && mistyStepUnsupported(activity) === null;
    } catch { return false; }
  };
  const actorChanged = actor => {
    if (active?.actor === actor && !stillValid(active)) clear();
    for (const [workflow, ticket] of waiting) if (ticket.actor === actor && !stillValid(ticket)) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  };
  listen('updateActor', actorChanged);
  listen('deleteActor', actor => {
    if (active?.actor === actor) clear();
    for (const [workflow, ticket] of waiting) if (ticket.actor === actor) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  });
  listen('updateItem', item => actorChanged(item.actor ?? item.parent));
  listen('deleteItem', item => actorChanged(item.actor ?? item.parent));
  for (const name of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect'])
    listen(name, effect => actorChanged(effect.parent?.actor ?? effect.parent));
  listen('updateUser', user => { if (user.id === getContext().game?.user?.id) invalidate(); });
  listen('pauseGame', invalidate);
  const socket = getContext().game?.socket;
  socket?.on?.('disconnect', invalidate);
  return { get active() { return Boolean(active); },
    beginExplicit(activity) {
      if (!isMistyStep(activity)) return;
      const key = activity.uuid, grant = {}; explicit.set(key, grant);
      return () => { if (explicit.get(key) === grant) explicit.delete(key); };
    },
    handles(activity) {
      try { return isMistyStep(activity) && mistyStepUnsupported(activity) === null; }
      catch { return false; }
    },
    dispose() { disposed = true; explicit.clear(); invalidate(); for (const [name, id] of registrations) hooks.off(name, id); socket?.off?.('disconnect', invalidate); }
  };
}
