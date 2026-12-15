import { pointDistance, perimeterDistance } from './continuous-range.js';
// Dimension Door is not Misty Step: no sight, traversable path, or supporting
// floor prerequisite. Destination occupancy is adjudicated ONLY at commit by
// a GM; preview never reads walls, private surfaces, or other tokens.
// Rules: https://www.dndbeyond.com/spells/2619100-dimension-door (2024)
//        https://www.dndbeyond.com/spells/2068-dimension-door (2014)
const fail = message => { throw new Error(message); };
const finite = values => values.every(Number.isFinite);
const values = collection => Array.from(collection?.values?.() ?? collection ?? []);
const versions = new Set(['2014', '2024']);
const sizes = ['tiny', 'sm', 'med', 'lg', 'huge', 'grg'];
const combatKey = game => game.combat ? `${game.combat.id}/${game.combat.round}/${game.combat.turn}/${game.combat.started}` : '';
const position = token => Object.fromEntries(['x', 'y', 'elevation', 'width', 'height'].map(key => [key, token[key]]));
const samePosition = (token, origin) => Object.keys(origin).every(key => token[key] === origin[key]);
export const isDimensionDoor = activity => activity?.item?.type === 'spell' && activity.item.system?.identifier === 'dimension-door';
export const dimensionDoorRulesVersion = activity => versions.has(activity?.item?.system?.source?.rules) ? activity.item.system.source.rules : null;

export function dimensionDoorUnsupported(activity) {
  if (!isDimensionDoor(activity)) return '此助手仅支持任意门。';
  const item = activity.item, actor = activity.actor ?? item.actor;
  // The actual imported spell has a damage activity for FAILURE. Do not reject
  // its identity or call that activity to implement a successful teleport.
  if (item.system.level !== 4 || !['utility', 'damage'].includes(activity.type)) return '此任意门不是标准四环活动，请由 GM 核对。';
  if (!actor || item.isOwner !== true) return '无法读取任意门的完整活动权限。';
  const range = activity.range;
  const nativeRange = range?.units === 'self'
    || (range?.units === 'ft' && Number(range.value) === 500)
    || (range?.units === 'm' && Number(range.value) === 150);
  if (!nativeRange || range.special?.trim?.() || activity.target?.template?.type)
    return '任意门使用自定义范围或模板，请由 GM 保留原生流程。';
  if (activity.type === 'damage') {
    const parts = values(activity.damage?.parts), part = parts[0], types = values(part?.types);
    if (parts.length !== 1 || part.number !== 4 || part.denomination !== 6 || String(part.bonus ?? '').trim()
      || part.custom?.enabled !== false || String(part.custom?.formula ?? '').trim() || part.scaling?.mode || String(part.scaling?.formula ?? '').trim() || types.length !== 1 || types[0] !== 'force')
      return '无法核对任意门的标准失败伤害活动，保留原有流程。';
  }

  if (values(item.system.activities).length !== 1 || values(item.effects).length || values(activity.effects).length) return '此任意门含额外活动或效果，保留原有自动化。';
  for (const doc of [item, actor]) {
    const flags = doc.flags;
    if (flags === null || (flags !== undefined && typeof flags !== 'object')) return '无法核对已有自动化。';
    if (flags?.['midi-qol']?.onUseMacroName?.trim?.() || values(flags?.['midi-qol']?.onUseMacroParts?.items).length
      || flags?.itemacro?.macro?.command || flags?.['advanced-macros'] || flags?.warpgate) return '已有任意门宏，保留原有自动化。';
  }
  if (activity.macroData?.command?.trim?.() || activity.midiProperties?.triggeredActivityId
    || activity.midiProperties?.otherActivityId || values(activity.getOnUseMacros?.()?.items).length) return '已有任意门后续活动，保留原有自动化。';
  return null;
}

function ready(context, token) {
  const { game, canvas } = context;
  if (game?.ready !== true || game.socket?.connected !== true || canvas?.ready !== true || !game.user) fail('连接或原生场景未就绪。');
  if (game.paused && !game.user.isGM) fail('游戏已暂停。');
  if (token?.parent !== canvas.scene || canvas.scene.tokens?.get?.(token.id) !== token) fail('棋子或场景已改变。');
  if (token.isOwner !== true || token.actor?.testUserPermission?.(game.user, 'OWNER') !== true
    || token.canUserModify?.(game.user, 'update') !== true) fail('没有棋子的移动权限。');
  if (token.rendered !== true || !token.object || token.object.isPreview || typeof token.move !== 'function') fail('原生棋子尚未准备好。');
  if (![0, 1].includes(canvas.scene.grid?.type) || !(canvas.scene.grid?.size > 0)) fail('任意门落点助手目前支持方格和无网格场景。');
}

export function createDimensionDoorTicket(context, activity, { token = context.token ?? context.canvas?.tokens?.controlled?.[0]?.document,
  rulesVersion = dimensionDoorRulesVersion(activity), companion = null, willing = false } = {}) {
  const unsupported = dimensionDoorUnsupported(activity); if (unsupported) fail(unsupported);
  ready(context, token);
  const actor = activity.actor ?? activity.item.actor;
  if (token.actor !== actor) fail('施法棋子与任意门角色不一致。');
  if (rulesVersion !== null && !versions.has(rulesVersion)) fail('请选择 2014 或 2024 规则。');
  // Version overrides are adjudication, not an arbitrary player setting.
  const nativeVersion = dimensionDoorRulesVersion(activity);
  if (rulesVersion !== nativeVersion && context.game.user.isGM !== true) fail('规则版本需要 GM 确认。');
  if (companion) {
    if (Array.isArray(companion) || companion === token) fail('最多携带另一名自愿生物。');
    ready(context, companion);
    if (willing !== true) fail('必须明确确认同行者自愿传送。');
  }
  return { token, actor, activity, origin: position(token), scene: context.canvas.scene, user: context.game.user.id,
    combat: combatKey(context.game), rulesVersion, nativeRulesVersion: nativeVersion, companion, companionActor: companion?.actor,
    companionOrigin: companion ? position(companion) : null, willing, spent: false };
}

function current(context, ticket) {
  if (!ticket || ticket.spent) fail('本次任意门落点已处理或失效。');
  ready(context, ticket.token);
  if (context.game.user.id !== ticket.user || context.canvas.scene !== ticket.scene || combatKey(context.game) !== ticket.combat
    || ticket.token.actor !== ticket.actor || !samePosition(ticket.token, ticket.origin)) fail('施法后角色、回合或棋子位置已改变，请由 GM 核对。');
  const live = ticket.actor.items?.get?.(ticket.activity.item.id)?.system?.activities?.get?.(ticket.activity.id);
  if (live !== ticket.activity) fail('任意门活动已更改或移除。');
  const unsupported = dimensionDoorUnsupported(live); if (unsupported) fail(unsupported);
  if (dimensionDoorRulesVersion(live) !== ticket.nativeRulesVersion) fail('任意门原生规则版本已改变。');
  if (['dead', 'unconscious', 'incapacitated'].some(s => ticket.actor.statuses?.has?.(s))) fail('施法者当前状态不允许继续传送。');
  if (ticket.companion) {
    ready(context, ticket.companion);
    if (ticket.companion.actor !== ticket.companionActor || !samePosition(ticket.companion, ticket.companionOrigin)) fail('同行者的位置或角色已改变。');
    if (ticket.willing !== true) fail('同行者尚未确认自愿传送。');
  }
}

function limits(context) {
  const units = String(context.canvas.scene.grid.units ?? '').trim().toLowerCase();
  if (['ft', 'feet', 'foot', '尺', '英尺'].includes(units)) return { range: 500, adjacent: 5 };
  if (['m', 'meter', 'meters', 'metre', 'metres', '米'].includes(units)) return { range: 150, adjacent: 1.5 };
  fail('无法识别场景距离单位，请由 GM 核对 500 尺范围。');
}
function measure(context, a, b) {
  const distance = pointDistance(a,b,context.canvas.scene.grid);
  if (!Number.isFinite(distance) || distance < 0) fail('无法确认原生三维距离。');
  return distance;
}
const center = (token, p = token) => ({ ...token.getCenterPoint(p), elevation: p.elevation });
function destination(context, token, point) {
  if (!finite([point?.x, point?.y])) fail('请选择有效落点。');
  const elevation = point.elevation ?? token.elevation;
  if (!Number.isFinite(elevation) || Math.abs(elevation) > 1e6) fail('落点高程无效。');
  const pivot = token.getCenterPoint({ x: 0, y: 0 });
  const result = { x: Math.round(point.x - pivot.x), y: Math.round(point.y - pivot.y), elevation };
  const d = context.canvas.dimensions, size = context.canvas.scene.grid.size;
  if (!finite([result.x, result.y, token.width, token.height, d?.sceneX, d?.sceneY, d?.sceneWidth, d?.sceneHeight])
    || token.width <= 0 || token.height <= 0) fail('场景坐标尚未就绪。');
  if (result.x < d.sceneX || result.y < d.sceneY || result.x + token.width * size > d.sceneX + d.sceneWidth
    || result.y + token.height * size > d.sceneY + d.sceneHeight) fail('落点超出本场景；跨场景任意门需由 GM 原生处理。');
  return result;
}
function separation(context, a, pa, b, pb) {
  const grid=context.canvas.scene.grid, first=center(a,pa), second=center(b,pb);
  const scale=grid.distance/grid.size;
  const dx=Math.max(0,Math.abs(first.x-second.x)*scale-(a.width+b.width)*grid.distance/2);
  const dy=Math.max(0,Math.abs(first.y-second.y)*scale-(a.height+b.height)*grid.distance/2);
  const height = token => Number.isFinite(token.object?.losHeight) && token.object.losHeight > token.elevation
    ? token.object.losHeight-token.elevation : Math.max(token.width,token.height)*grid.distance;
  const dz=Math.max(0,pa.elevation-pb.elevation-height(b),pb.elevation-pa.elevation-height(a));
  const distance=perimeterDistance(Math.hypot(dx,dy,dz), grid);
  if (!Number.isFinite(distance)) fail('无法核对同行者距离。');
  return distance;
}

export function validateDimensionDoorDestination(context, ticket, point, { companionPoint = null, rulesVersion = ticket.rulesVersion } = {}, config = globalThis.CONFIG) {
  current(context, ticket);
  if (rulesVersion !== null && !versions.has(rulesVersion)) fail('请选择 2014 或 2024 规则。');
  if (rulesVersion !== ticket.rulesVersion && context.game.user.isGM !== true) fail('规则版本需要 GM 确认。');
  const limit = limits(context), landing = destination(context, ticket.token, point);
  const distance = measure(context, center(ticket.token, ticket.origin), center(ticket.token, landing));
  if (distance > limit.range + 1e-7) fail('落点超过任意门的 500 尺范围。');
  let companionDestination = null;
  if (ticket.companion) {
    if (separation(context, ticket.token, ticket.origin, ticket.companion, ticket.companionOrigin) > limit.adjacent + 1e-7) fail('同行者必须在施法者 5 尺内。');
    if (rulesVersion === '2014') {
      const casterSize = sizes.indexOf(ticket.actor.system?.traits?.size), companionSize = sizes.indexOf(ticket.companionActor.system?.traits?.size);
      if (casterSize < 0 || companionSize < 0) fail('无法核对 2014 版同行者体型。');
      if (companionSize > casterSize) fail('2014 版同行者体型不能大于施法者。');
    }
    if (!companionPoint) fail('请为同行者指定独立落点。');
    companionDestination = destination(context, ticket.companion, companionPoint);
    if (rulesVersion && separation(context, ticket.token, landing, ticket.companion, companionDestination) > limit.adjacent + 1e-7)
      fail(rulesVersion === '2024' ? '2024 版同行者落点必须在施法者落点 5 尺内。' : '助手仅处理 5 尺内相邻同行落点；2014 版其他落点安排请由 GM 原生处理。');
    // Overlap is visible input geometry, not secret occupancy. Keep adjudication
    // of other creatures/objects entirely outside this preview.
    const size = context.canvas.scene.grid.size;
    if (landing.elevation === companionDestination.elevation
      && landing.x < companionDestination.x + ticket.companion.width * size && landing.x + ticket.token.width * size > companionDestination.x
      && landing.y < companionDestination.y + ticket.companion.height * size && landing.y + ticket.token.height * size > companionDestination.y)
      fail('施法者与同行者需要不同落点。');
  } else if (companionPoint) fail('本次未选择同行者。');
  const displace = config?.Token?.movement?.actions?.displace;
  if (displace?.teleport !== true || displace.measure !== false || displace.walls !== null) fail('原生传送规则不兼容，请由 GM 处理。');
  return { destination: landing, companionDestination, distance, rulesVersion, requiresGM: true };
}

export async function commitDimensionDoor(context, ticket, point, { companionPoint = null, rulesVersion = ticket.rulesVersion,
  willing = false, adjudication, getContext = () => context, doorNonce } = {}, config = globalThis.CONFIG) {
  context = getContext();
  if (context.game?.user?.isGM !== true) fail('任意门需由 GM 核对落点占用并确认，玩家预览不会探测隐藏信息。');
  if (!versions.has(rulesVersion)) fail('请先由 GM 确认 2014 或 2024 规则。');
  if (!['clear', 'blocked'].includes(adjudication)) fail('请由 GM 明确确认落点可用或传送失败。');
  if (ticket.companion && willing !== true) fail('请确认同行者仍自愿传送。');
  const intent = validateDimensionDoorDestination(context, ticket, point, { companionPoint, rulesVersion }, config);
  // A blocked result consumes this local landing ticket, never resources or HP.
  // The GM uses the native damage workflow for the rule-specific 4d6 failure.
  ticket.spent = true;
  if (adjudication === 'blocked') return { ok: false, blocked: true, moved: [], requiresNativeDamage: true,
    message: 'GM 已判定传送失败；未移动棋子。请用原生流程结算双方 4d6 力场伤害，不要重复施法。' };
  const moved = [];
  const steps = [[ticket.token, intent.destination], ...(ticket.companion ? [[ticket.companion, intent.companionDestination]] : [])];
  for (const [token, p] of steps) {
    try {
      // Recheck permissions immediately before every native write. Sequential
      // native moves preserve Foundry hooks; never bypass them via batch update.
      context = getContext();
      ready(context, token);
      const unsupported = dimensionDoorUnsupported(ticket.activity); if (unsupported) fail(unsupported);
      if (dimensionDoorRulesVersion(ticket.activity) !== ticket.nativeRulesVersion) fail('任意门原生规则版本已改变。');
      if (context.game.user.id !== ticket.user || context.game.user.isGM !== true || context.canvas.scene !== ticket.scene
        || combatKey(context.game) !== ticket.combat || token.actor !== (token === ticket.token ? ticket.actor : ticket.companionActor)
        || !samePosition(token, token === ticket.token ? ticket.origin : ticket.companionOrigin)) fail('移动期间角色、场景或位置已改变。');
      const result = await token.move({ ...p, action: 'displace', snapped: false, explicit: true, checkpoint: true },
        { method: 'api', autoRotate: false, showRuler: false,
          // Only correlate the caster's native receipt. No intent, coordinates
          // or companion identity in the presentation metadata.
          ...(token === ticket.token && doorNonce ? { fvtt3dDoor: doorNonce } : {}) });
      // A changed local position alone does not prove the native operation
      // succeeded. Recheck authority and scene after the awaited write too.
      context = getContext();
      ready(context, token);
      if (context.game.user.id !== ticket.user || context.game.user.isGM !== true || context.canvas.scene !== ticket.scene
        || combatKey(context.game) !== ticket.combat || token.actor !== (token === ticket.token ? ticket.actor : ticket.companionActor))
        fail('移动期间角色、场景或权限已改变。');
      if (result !== true || token.x !== p.x || token.y !== p.y || token.elevation !== p.elevation) fail('原生落点未确认。');
      moved.push(token.id);
    } catch (error) {
      return { ok: false, partial: moved.length > 0, uncertain: true, moved, message: `${error.message} 请由 GM 核对，助手不会自动重试或回滚。` };
    }
  }
  return { ok: true, moved, message: '任意门已由 FVTT 原生传送移动完成。' };
}
