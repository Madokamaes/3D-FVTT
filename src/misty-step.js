import { supportedMajor } from './runtime-version.js';
import { pointDistance } from './continuous-range.js';
import { readSurfaceNavigation, nativeSurfacePosition, surfaceSupport, surfaceHeightEqual } from './surface-navigation.js';
import { landingPosition, samePosition, landingTurn, landingView, localLandingView } from './native-point-targeting.js';
import { createMistyStepNotice } from './misty-step-picker.js';
import { legacyStep } from './combat-profile.js';
import { cageTransit } from './abilities/forcecage.js';

const ID = 'fvtt-browser-3d';
const fail = message => { throw new Error(message); };
const finite = values => values.every(Number.isFinite);
const values = collection => Array.from(collection?.values?.() ?? collection ?? []);
const misty = { name: '迷踪步', level: 2, feet: 30, meters: 9 };
const far = { name: '渺远步', level: 5, feet: 60, meters: 18 };
function stepRule(activity) {
  const item = activity?.item;
  if (item?.type !== 'spell') return null;
  if (item.system?.identifier === 'misty-step') return misty;
  if (item.system?.identifier === 'far-step') return far;
  return null;
}

// The usage activity may be a scaled clone. Check the owned spell and
// the prepared pact pool, whose level isn't encoded in its field name.
function validSlot(activity,slot) {
  const actor=activity.actor??activity.item.actor;
  const base=(actor?.items?.get?.(activity.item.id)??activity.item).system.level;
  const level=slot==='pact'?actor?.system?.spells?.pact?.level:Number(slot.at(-1));
  return Number.isInteger(level) && level>=base && level<=(slot==='pact'?5:9);
}

export function checkTeleportSlot(activity,usage,onNotice) {
  const slot=usage?.spell?.slot;
  if (!activity.requiresSpellSlot || !activity.consumption?.spellSlot || usage.consume===false || usage.consume?.spellSlot===false
    || !/^(spell[1-9]|pact)$/.test(slot??'') || validSlot(activity,slot)) return;
  onNotice('所选法术位环阶不足或无法核实，已在扣费前取消传送。');
  return false;
}

// D&D5e 5.2.5 writes the actual slot delta to the usage card. Its native
// refund removes that flag. A successful card with consumption unchecked
// must not mint a free transport. Innate/at-will uses do not spend a slot.
export function nativeTeleportPaid(activity,message,usage,results) {
  if (usage?.consume===false || usage?.cause || usage?.create===false) return false;
  if (!activity.requiresSpellSlot || !activity.consumption?.spellSlot) return true;
  const changes=message?.flags?.dnd5e?.use?.consumed?.actor;
  if (!Array.isArray(changes) || usage?.consume?.spellSlot===false) return false;
  return changes.some(({keyPath,delta})=>{
    const slot=/^system\.spells\.(spell[1-9]|pact)\.value$/.exec(keyPath)?.[1];
    if (!slot || delta!==-1 || usage?.spell?.slot && usage.spell.slot!==slot || !validSlot(activity,slot)) return false;
    if (!results) return true;
    const applied=results.updates?.actor;
    const value=applied?.[keyPath]??applied?.system?.spells?.[slot]?.value;
    return Number.isSafeInteger(value) && value>=0 && activity.actor.system.spells?.[slot]?.value===value;
  });
}

// Read actual owned documents, never a projected visual snapshot. Existing
// automation remains authoritative; the built-in standard path needs no opt-in.
export function mistyStepUnsupported(activity,ctx) {
  const rule = stepRule(activity);
  if (!rule) return '无法确认标准位移法术。';
  const item = activity.item, actor = activity.actor ?? item.actor;
  if (item.system.level !== rule.level || activity.type !== 'utility') return `此${rule.name}不是标准${rule.level}环活动，请交给 GM 处理。`;
  if (!actor || item.isOwner !== true) return '无法读取施法者的完整活动权限。';
  const range = activity.range;
  const self = range?.units === 'self';
  const standard = range?.units === 'ft' && Number(range.value) === rule.feet
    || range?.units === 'm' && Number(range.value) === rule.meters;
  if ((!self && !standard) || range.special?.trim?.() || !['', 'self', 'space', undefined].includes(activity.target?.affects?.type)
    || activity.target?.template?.type) return `此${rule.name}使用了自定义目标或范围，请交给 GM 处理。`;
  if (values(item.system.activities).length !== 1 || values(item.effects).length) return '此物品包含额外活动或效果，保留原有自动化。';
  const adapted=legacyStep(ctx??{game:globalThis.game},activity);
  for (const doc of [item, actor]) {
    if (doc===item && adapted) continue;
    const flags = doc.flags;
    if (flags === null || (flags !== undefined && typeof flags !== 'object')) return '无法核对现有宏，已保留原有流程。';
    const midi = flags?.['midi-qol'];
    if (midi?.onUseMacroName?.trim?.() || values(midi?.onUseMacroParts?.items).length
      || flags?.itemacro?.macro?.command || flags?.['advanced-macros'] || flags?.warpgate) return '此角色或物品已有宏，位移助手不会重复执行传送。';
  }
  if (activity.macroData?.command?.trim?.() || [activity.midiProperties?.triggeredActivityId,
    activity.midiProperties?.otherActivityId].some(v=>v && v!=='none') || values(activity.getOnUseMacros?.()?.items).length)
    return '此活动已有宏或后续活动，位移助手不会重复执行传送。';
  return null;
}

function ready(context, token) {
  const { game, canvas } = context;
  if (game?.ready !== true || game.socket?.connected !== true || canvas?.ready !== true || !game.user)
    fail('连接或原生场景未就绪。');
  if (game.paused && !game.user.isGM) fail('游戏已暂停。');
  if (token?.parent !== canvas.scene || canvas.scene.tokens?.get?.(token.id) !== token) fail('施法棋子或场景已改变。');
  if (token.isOwner !== true || token.actor?.testUserPermission?.(game.user, 'OWNER') !== true
    || token.canUserModify?.(game.user, 'update') !== true) fail('已失去施法棋子的移动权限。');
  if (token.rendered !== true || !token.object || token.object.isPreview || typeof token.move !== 'function') fail('原生棋子尚未准备好。');
  if (![0, 1].includes(canvas.scene.grid?.type) || !Number.isFinite(canvas.scene.grid?.size)) fail('位移助手目前支持方格和无网格场景。');
  if (['dead', 'unconscious', 'incapacitated'].some(s => token.actor.statuses?.has?.(s))) fail('施法者当前状态不允许继续传送。');
}

function assertCurrentTicket(context, ticket) {
  const { game, canvas } = context, token = ticket.token;
  if (ticket.message && (game.messages && game.messages.get(ticket.message.id)!==ticket.message ||
    !nativeTeleportPaid(ticket.activity,ticket.message))) fail('本次施法记录已撤回或无法核对法术位，请由 GM 核对。');
  if (ticket.rule === far && (!ticket.focus || !ticket.actor.concentration?.effects?.has(ticket.focus)))
    fail('未确认本次渺远步的原生专注，不能继续传送。');
  ready(context, token);
  if (game.user.id !== ticket.user || canvas.scene !== ticket.scene || landingTurn(game) !== ticket.combat
    || (ticket.actor && token.actor !== ticket.actor) || !samePosition(token, ticket.origin))
    fail('施法后棋子、回合或场景已改变，请由 GM 核对本次施法。');
}

export function validateMistyStepDestination(context, ticket, point, config = globalThis.CONFIG, observer=ticket.token, fromTarget=false) {
  const { game, canvas } = context, token = ticket.token;
  assertCurrentTicket(context, ticket);
  // GM-mediated transport uses the passenger's footprint but the caster's
  // own sight. Only a GM-side rule can measure range from the passenger.
  if (observer!==token) {
    if (game.user!==game.users.activeGM || !game.user.isGM) fail('只有当前 GM 可以核对其他生物的传送。');
    ready(context,observer);
  }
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
  const center = token.getCenterPoint(destination), origin = observer.getCenterPoint();
  const units = String(canvas.scene.grid.units ?? '').trim().toLowerCase();
  const rule = ticket.rule ?? misty;
  const range = ['ft', 'feet', 'foot', '尺', '英尺'].includes(units) ? rule.feet : ['m', 'meter', 'meters', 'metre', 'metres', '米'].includes(units) ? rule.meters : null;
  if (!range) fail(`无法识别场景距离单位，请由 GM 核对 ${rule.feet} 尺范围。`);
  const start=fromTarget ? token : observer;
  const distance = pointDistance({...start.getCenterPoint(),elevation:start.elevation},{...center,elevation},canvas.scene.grid);
  if (!Number.isFinite(distance) || distance < 0) fail('无法确认原生测量距离。');
  if (distance > range + 1e-7) fail(`落点超过${rule.name}的 ${rule.feet} 尺范围。`);
  if (destination.x === token.x && destination.y === token.y && elevation === token.elevation) fail('请选择另一个未占据的位置。');
  // FVTT deliberately creates no vision source on boards with Token Vision
  // switched off. On these open boards still enforce native sight walls and
  // caster blindness. Never fall back from an inactive protected sight source.
  if (canvas.scene.tokenVision === false) {
    if (['blinded', 'burrowing'].some(status => observer.actor.statuses?.has(status))
      || observer.hasStatusEffect?.(config?.specialStatusEffects?.BLIND ?? 'blinded')
      || observer.hasStatusEffect?.(config?.specialStatusEffects?.BURROW ?? 'burrowing')
      || observer.object.checkCollision?.({ ...center, elevation }, { origin, type: 'sight', mode: 'any' }) !== false)
      fail('施法者必须能看见落点。');
  } else {
    // Use only this caster's native sight modes. Global visibility has a GM and
    // shared-vision fallback, which must not grant sight through another creature.
    const source = observer.object.vision;
    if (!source || source.active !== true || source.isPreview || source.isBlinded) fail('请先选中施法棋子并开启其原生视力；视野未就绪时由 GM 核对落点。');
    // Levels' native detection-mode range uses test.elevation (point.z alone
    // is insufficient); retain caster-specific sight rather than shared vision.
    const tests = { object: null, tests: [{ point: { ...center, z: elevation }, elevation, los: new Map() }] };
    const sees = ['basicSight', 'lightPerception'].some(id => {
      const mode = observer.detectionModes?.find(m => m.id === id);
      return mode && config?.Canvas?.detectionModes?.[id]?.testVisibility(source, mode, tests) === true;
    });
    if (!sees) fail('施法者必须能看见落点。');
  }
  const layered = canvas.scene.flags?.[ID]?.surfaceNavigation?.enabled === true;
  const protectedNavigation = layered && canvas.scene.tokenVision !== false
    && (game.user.isGM !== true || context.gmVisionPreview === true);
  // Private topology is not a prerequisite for an ordinary same-level cast.
  // Do not inspect it or claim a standing-surface check. The 3D picker falls
  // back to the caster's plane and native sight remains authoritative.
  if (protectedNavigation && elevation !== token.elevation)
    fail('受视野保护的跨层落点需由 GM 核对；可以选择当前高程的可见落点。');
  if (elevation !== token.elevation || elevation!==observer.elevation || layered) {
    const levels = game.modules?.get?.('levels'), api = config?.Levels?.API;
    const eye = observer.object.losHeight;
    if (levels?.active !== true || !supportedMajor(levels.version, 6) || typeof api?.testCollision !== 'function'
      || !Number.isFinite(eye) || eye < observer.elevation)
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
  // Foundry returns [] for every gridless token. Use the actual unrounded
  // footprint on continuous boards, including fractional and large creatures.
  const gridless = canvas.scene.grid.type === 0;
  const occupied = gridless ? null : token.getOccupiedGridSpaceOffsets(destination);
  if (!gridless && (!occupied?.length || occupied.length > 1024)) fail('无法核对落点占用情况。');
  const cells = occupied && new Set(occupied.map(p => `${p.i}/${p.j}`));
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
    if (gridless) {
      if (!finite([other.x, other.y, other.width, other.height]) || other.width <= 0 || other.height <= 0)
        fail('无法核对落点占用情况。');
      if (destination.x >= other.x + other.width * size || other.x >= destination.x + token.width * size
        || destination.y >= other.y + other.height * size || other.y >= destination.y + token.height * size) continue;
    } else if (!other.getOccupiedGridSpaceOffsets().some(p => cells.has(`${p.i}/${p.j}`))) continue;
    fail('此落点不可用，请选择其他位置或由 GM 核对。');
  }
  const displace = config?.Token?.movement?.actions?.displace;
  if (displace?.teleport !== true || displace.measure !== false || displace.walls !== null)
    fail('原生传送规则已改变或版本不兼容，请由 GM 处理本次落点。');
  return destination;
}

export function installMistyStep({ hooks, getContext, getView, document = globalThis.document,
  notice = createMistyStepNotice, onLandingPending = () => null, onNotice = () => {}, onError = () => {}, config = globalThis.CONFIG }) {
  const registrations = [], prepared = new WeakMap(), waiting = new Map(), completed = new WeakSet(), captured = new WeakSet(), completedIds = new Set();
  let active = null, disposed = false, generation = 0, pendingActor;
  const listen = (name, callback) => registrations.push([name, hooks.on(name, (...args) => {
    try { return callback(...args); } catch (error) { onError(error); }
  })]);
  const clear = () => { const old = active; active = null; old?.presentation?.dispose(); old?.finishCasting?.(false); };
  function capture(activity, usage) {
    if (disposed || !usage || typeof usage !== 'object' || captured.has(usage)) return;
    const actor = activity?.actor ?? activity?.item?.actor;
    const rule = stepRule(activity);
    if (!rule || !actor?.uuid) {
      if (pendingActor && pendingActor === actor?.uuid) invalidate();
      return;
    }
    const view = localLandingView(getView, usage);
    if (!view) return;
    captured.add(usage);
    // A new cast cannot leave a banked earlier teleport on this client.
    invalidate();
    pendingActor = actor.uuid;
    const context = getContext();
    const candidates = values(context.canvas?.scene?.tokens).filter(t => t.actor?.uuid === actor?.uuid);
    if (candidates.length > 64) return;
    prepared.set(usage, { view, rule, uuid: activity.uuid, generation, scene: context.canvas?.scene, user: context.game?.user?.id,
      combat: landingTurn(context.game), origins: new Map(candidates.map(t => [t.id, { token: t, actor: t.actor, origin: landingPosition(t) }])) });
  }
  function offer(activity, usage, results) {
    const start = prepared.get(usage); prepared.delete(usage);
    if (disposed || !start || start.generation !== generation || !results?.message || completed.has(results.message)) return;
    if (start.uuid !== activity.uuid || start.rule !== stepRule(activity)) return;
    const messageId = results.message.uuid ?? results.message.id;
    if (!messageId || completedIds.has(messageId)) return;
    completed.add(results.message);
    completedIds.add(messageId);
    if (completedIds.size > 256) completedIds.delete(completedIds.values().next().value);
    const context = getContext(), message = results.message;
    if ((message.author?.id ?? message.user?.id ?? message.user) !== context.game?.user?.id) return;
    if (context.canvas?.scene !== start.scene || context.game.user.id !== start.user) return;
    const speaker = message.speaker, {rule} = start;
    const flags = message.flags?.dnd5e;
    if (flags?.messageType !== 'usage' || flags.activity?.uuid !== start.uuid) return;
    if (speaker?.scene !== start.scene.id || !speaker.token) { onNotice(`${rule.name}已施放，但无法唯一确认施法棋子；请由 GM 处理，不要重复施法。`); return; }
    const origin = start.origins.get(speaker.token);
    if (!origin || origin.token.actor?.id !== speaker.actor) return;
    const live = origin.actor.items?.get?.(activity.item.id)?.system?.activities?.get?.(activity.id);
    if (live?.uuid !== start.uuid || stepRule(live) !== rule) return;
    const unsupported = mistyStepUnsupported(live,getContext());
    if (unsupported) { onNotice(unsupported + ' 本次不要重复施法。'); return; }
    const focus = rule === far && results.effects?.find(e => e?.id && e.id === flags?.use?.concentrationId
      && e.getFlag?.('dnd5e', 'item')?.id === live.item.id);
    if (!nativeTeleportPaid(activity,message,usage,results)) {
      onLandingPending(activity,usage,message)?.(false);
      onNotice('未能核对本次位移的原生消耗，不会自动传送。请 GM 核对原生记录，勿重复施法。');return;
    }
    const ticket = { ...origin, rule, focus, view: start.view, generation: start.generation, scene: start.scene, user: start.user, combat: start.combat, activity, message, presentation: null, spent: false };
    ticket.finishCasting = onLandingPending(activity, usage, message);
    const workflow = usage.workflow;
    if (workflow) {
      if (workflow.token?.document !== ticket.token) { ticket.finishCasting?.(false); onNotice('位移工作流的施法棋子不一致，已保留原有流程。'); return; }
      ticket.workflow = workflow;
      waiting.set(workflow, ticket);
    } else show(ticket);
  }
  function show(ticket) {
    if (disposed || ticket.generation !== generation || ticket.view !== landingView(getView())) { ticket.finishCasting?.(false); return; }
    const context = getContext();
    try {
      assertCurrentTicket(context, ticket);
      const {name, feet} = ticket.rule;
      clear(); active = ticket;
      ticket.presentation = notice({ document, getView, getContext, spellName: name, rangeLabel: `${feet} 尺`, elevation: ticket.origin.elevation, token: ticket.token, autoStart: true,
        onPreview: point => {
          if (active !== ticket || ticket.spent || ticket.generation !== generation || ticket.view !== landingView(getView()))
            return { ok: false, message: '本次施法落点已失效。' };
          try { return { ok: true, destination: validateMistyStepDestination(getContext(), ticket, point, config), message: '落点有效，单击确认传送。' }; }
          catch (error) { return { ok: false, message: error.message }; }
        },
        onCancel: () => { if (active === ticket) clear(); }, onError,
        onPick: async point => {
          if (active !== ticket || ticket.spent || ticket.generation !== generation || ticket.view !== landingView(getView())) return { ok: false, message: '本次施法落点已失效。' };
          let destination;
          if (ticket.workflow && ticket.workflow.aborted !== true && ticket.workflow.itemUseComplete === true
            && typeof ticket.workflow.WorkflowState_Completed === 'function'
            && (ticket.workflow.currentAction !== ticket.workflow.WorkflowState_Completed || ticket.workflow.suspended !== true))
            return { ok: false, message: '原生工作流仍在结算，请稍后选择落点。' };
          try {
            if (ticket.workflow && (ticket.workflow.aborted === true || ticket.workflow.itemUseComplete !== true
              || typeof ticket.workflow.WorkflowState_Completed !== 'function')) fail('原生施法未完整结束或已中止，请由 GM 核对。');
            const currentActivity = ticket.token.actor?.items?.get?.(ticket.activity.item.id)?.system?.activities?.get?.(ticket.activity.id);
            if (stepRule(currentActivity) !== ticket.rule || currentActivity.uuid !== ticket.activity.uuid) fail('施法活动已改变或移除，请由 GM 核对。');
            const unsupported = mistyStepUnsupported(currentActivity,getContext()); if (unsupported) fail(unsupported);
            assertCurrentTicket(getContext(), ticket);
          } catch (error) { if (active === ticket) clear(); onNotice(error.message); return { ok: false, message: error.message }; }
          try {
            destination = validateMistyStepDestination(getContext(), ticket, point, config);
          } catch (error) { return { ok: false, message: error.message }; }
          // One submission only. A false/throw can include third-party side
          // effects: never automatically retry or offer another free teleport.
          ticket.spent = true;
          try {
            const transit = await cageTransit(getContext,ticket.token,destination,()=>{
              if (active!==ticket || ticket.generation!==generation) fail('传送条件已改变');
              assertCurrentTicket(getContext(),ticket);
              return ticket.token.move({ ...destination, action: 'displace', snapped: false, explicit: true, checkpoint: true },
                { method: 'api', autoRotate: false, showRuler: false });
            });
            if (transit.denied) {
              ticket.finishCasting?.(false);ticket.finishCasting=null;
              onNotice(transit.message);return {ok:true,message:transit.message};
            }
            const {moved}=transit;
            const current = getContext();
            const sameContext = !disposed && current.canvas?.scene === ticket.scene && current.game?.user?.id === ticket.user
              && current.game?.socket?.connected === true && current.canvas?.scene?.tokens?.get?.(ticket.token.id) === ticket.token;
            const committed=ticket.token._source??ticket.token;
            const arrived = sameContext && active===ticket && ticket.generation===generation && moved === true &&
              committed.x === destination.x && committed.y === destination.y && committed.elevation === destination.elevation;
            ticket.finishCasting?.(arrived); ticket.finishCasting = null;
            onNotice(arrived ? `${name}已由 FVTT 移动到落点。` : `FVTT 未确认到达${name}落点，请由 GM 核对；不会自动重试或再次消耗法术位。`);
          } catch (error) { onError(error); onNotice(`${name}移动结果未确认，请由 GM 核对；不会自动重试。`); }
          finally { if (active === ticket) clear(); }
          return { ok: true, message: '本次落点操作已结束。' };
        }
      });
    } catch (error) { if (active === ticket) clear(); else ticket.finishCasting?.(false); onNotice(error.message); }
  }
  listen('dnd5e.preUseActivity', capture);
  listen('dnd5e.preActivityConsumption', (activity,usage) => {
    const start=prepared.get(usage);
    if (disposed || start?.generation!==generation || start.uuid!==activity?.uuid || start.rule!==stepRule(activity)) return;
    const live=(activity.actor??activity.item.actor)?.items?.get(activity.item.id)?.system.activities?.get(activity.id);
    if (!live || mistyStepUnsupported(live,getContext())) return;
    if (checkTeleportSlot(activity,usage,onNotice)===false) {
      prepared.delete(usage); pendingActor=null;
      return false;
    }
  });
  listen('dnd5e.postUseActivity', offer);
  listen('midi-qol.postCleanup', workflow => {
    const ticket = waiting.get(workflow); waiting.delete(workflow);
    if (ticket && workflow.aborted !== true && workflow.itemUseComplete === true) show(ticket);
    else ticket?.finishCasting?.(false);
  });
  listen('midi-qol.preAbort', workflow => { waiting.get(workflow)?.finishCasting?.(false); waiting.delete(workflow); if (active?.workflow === workflow) clear(); });
  const invalidate = () => { pendingActor = null; generation++; clear(); for (const ticket of waiting.values()) ticket.finishCasting?.(false); waiting.clear(); };
  listen('canvasTearDown', invalidate);
  listen('updateCombat', () => { if (active && landingTurn(getContext().game) !== active.combat) invalidate(); });
  listen('deleteCombat', invalidate);
  listen('updateToken', token => {
    if (active?.token === token && !samePosition(token, active.origin) && !active.spent) invalidate();
    for (const [workflow, ticket] of waiting) if (ticket.token === token && !samePosition(token, ticket.origin)) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  });
  listen('deleteToken', token => {
    if (active?.token === token) invalidate();
    for (const [workflow, ticket] of waiting) if (ticket.token === token) { ticket.finishCasting?.(false); waiting.delete(workflow); }
  });
  function recheckMessage(message) {
    const invalid=t=>t.message.id===message.id && !nativeTeleportPaid(t.activity,message);
    if (active && invalid(active)) clear();
    for(const [workflow,t] of waiting) if(invalid(t)){t.finishCasting?.(false);waiting.delete(workflow);}
  }
  listen('updateChatMessage',recheckMessage);
  listen('deleteChatMessage',message=>{
    if (active?.message.id===message.id) clear();
    for(const [workflow,t] of waiting) if(t.message.id===message.id){t.finishCasting?.(false);waiting.delete(workflow);}
  });
  // Midi records the native bonus action by deleting/creating an Actor effect
  // AFTER postUse and BEFORE Cleanup. Never treat every effect/actor update as
  // cancellation. Revoke only when fresh permission/state/automation checks
  // fail; native resource and bonus-action bookkeeping must keep the ticket.
  const stillValid = ticket => {
    try {
      assertCurrentTicket(getContext(), ticket);
      const activity = ticket.actor?.items?.get?.(ticket.activity.item.id)?.system?.activities?.get?.(ticket.activity.id);
      return stepRule(activity) === ticket.rule && mistyStepUnsupported(activity,getContext()) === null;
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
    reset: invalidate,
    handles(activity) {
      try { return mistyStepUnsupported(activity,getContext()) === null; }
      catch { return false; }
    },
    dispose() { disposed = true; invalidate(); for (const [name, id] of registrations) hooks.off(name, id); socket?.off?.('disconnect', invalidate); }
  };
}
