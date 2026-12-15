import { supportedMajor } from './runtime-version.js';
import { pointDistance } from './continuous-range.js';
import { VOLUME_FLAG, activityVolumeProfile, templateVolume, tokenIntersectsVolume, volumeColumnInterval } from './template-volume.js';
import { templateVolumesEnabled } from './template-volume-settings.js';

const midiFor = ctx => ctx.MidiQOL ?? globalThis.MidiQOL;
const configFor = ctx => ctx.CONFIG ?? globalThis.CONFIG;
const enabled = ctx => templateVolumesEnabled(ctx.game);
const tagged = doc => doc?.flags?.[VOLUME_FLAG]?.volume !== undefined;
const author = doc => typeof doc?.author === 'string' ? doc.author : doc?.author?.id ?? doc?.user?.id ?? doc?.user;
const ready = ctx => ctx.game?.ready === true && ctx.game.socket?.connected === true && ctx.canvas?.ready === true;
const actorOwned = (actor, ctx) => ctx.game.user?.isGM === true || actor?.testUserPermission?.(ctx.game.user, 'OWNER') === true;

export function volumeRuntimeSupport(ctx) {
  const game = ctx.game, midi = midiFor(ctx);
  if (!supportedMajor(game?.version, 13) || game?.system?.id !== 'dnd5e' || !supportedMajor(game.system.version, 5)
    || game.modules?.get('midi-qol')?.active !== true || !supportedMajor(game.modules.get('midi-qol').version, 13)
    || typeof midi?.computeTargetsFromTemplates !== 'function')
    return { supported: false, reason: '三维法术范围目前只适配 FVTT 13、D&D5e 5 和 Midi QOL 13。' };
  if (game.modules?.get('levels')?.active !== true || !supportedMajor(game.modules.get('levels').version, 6)
    || typeof configFor(ctx)?.Levels?.API?.testCollision !== 'function')
    return { supported: false, reason: '三维法术范围需要已适配的 Levels 6 提供楼板、墙和门的遮挡检查。' };
  if (game.modules?.get('wall-height')?.active !== true)
    return { supported: false, reason: '三维法术范围需要启用 Wall Height 提供棋子的原生规则高度。' };
  if (['levelsvolumetrictemplates', 'walledtemplates'].some(id => game.modules?.get(id)?.active))
    return { supported: false, reason: '已有其他范围判定模块启用，请使用该模块的范围规则，避免两套自动选目标同时运行。' };
  return { supported: true, reason: null };
}

// Midi's AoE workflow does not enforce template-centre range. Additional
// vertical aiming must therefore establish its own native spatial boundary.
// Unchanged native placement remains untouched, including custom range modes.
export function validateVolumeAnchor(object, activity, sourceToken, ctx, { elevation = object?.document?.elevation, force = false } = {}) {
  const d = object?.document, profile = d?.flags?.[VOLUME_FLAG]?.volume;
  const numericRange = Number.isFinite(activity?.range?.value) && activity.range.value > 0;
  if (!force && profile?.spatialElevationAdjusted !== true && !numericRange) return;
  const source = sourceToken?.document, actor = activity?.actor ?? activity?.item?.actor;
  if (!source || source.parent !== ctx.canvas?.scene || sourceToken.actor !== actor
    || !Number.isFinite(source.elevation) || !Number.isFinite(elevation)) throw new Error('无法确认空间施法锚点的原生施法者。');
  if (activity.range?.units === 'self') {
    if (elevation !== source.elevation) throw new Error('自身范围的起点高度必须保持在施法者脚底；可调整俯仰。');
    return;
  }
  if (elevation === source.elevation && !numericRange) return;
  const unit = value => ['ft','feet','foot','尺','英尺'].includes(String(value).toLowerCase()) ? 'ft'
    : ['m','meter','meters','metre','metres','米'].includes(String(value).toLowerCase()) ? 'm' : null;
  const rangeUnit = unit(activity.range?.units), sceneUnit = unit(ctx.canvas.scene.grid?.units);
  const range = activity.range?.value;
  if (elevation === source.elevation && (!rangeUnit || !sceneUnit || rangeUnit !== sceneUnit)) return;
  // Do not evaluate arbitrary range formulas or guess system-specific unit
  // conversion/bonus rules. The prepared native numeric range is required.
  if (!rangeUnit || rangeUnit !== sceneUnit || typeof range !== 'number' || !Number.isFinite(range) || range <= 0
    || !(ctx.canvas.scene.grid.size > 0) || !(ctx.canvas.scene.grid.distance > 0)) throw new Error('此活动的原生射程或单位无法核对，暂只允许原始施法高度。');
  const p = source._source ?? source, grid = ctx.canvas.scene.grid;
  const center = Number.isFinite(p.x) && Number.isFinite(p.width) && Number.isFinite(p.y) && Number.isFinite(p.height)
    ? {x:p.x+p.width*grid.size/2,y:p.y+p.height*grid.size/2} : sourceToken.center ?? source.getCenterPoint?.();
  if (![center?.x, center?.y, d.x, d.y, sourceToken.losHeight].every(Number.isFinite)) throw new Error('空间施法的起点或落点未就绪。');
  const measured = pointDistance({...center,elevation:p.elevation??source.elevation},{x:d.x,y:d.y,elevation},grid);
  if (!Number.isFinite(measured) || measured < 0 || measured > range + 1e-7) throw new Error('空间法术起点超出原生三维射程。');
  const collision = configFor(ctx)?.Levels?.API?.testCollision;
  if (typeof collision !== 'function' || collision({x:center.x,y:center.y,z:sourceToken.losHeight},
    {x:d.x,y:d.y,z:elevation}, 'collision') !== false) throw new Error('施法者与空间法术起点之间存在遮挡或无法确认通路。');
}

function targetingOptions(activity, ctx) {
  const configured = midiFor(ctx).configSettings?.()?.autoTarget;
  const override = activity?.midiProperties?.autoTargetAction;
  const mode = !override || override === 'default' ? configured : override;
  if (mode === 'none') return null;
  const modes = { always: 'always', wallsBlock: 'always', alwaysIgnoreDefeated: 'alwaysIgnoreDefeated',
    wallsBlockIgnoreDefeated: 'alwaysIgnoreDefeated', alwaysIgnoreIncapacitated: 'alwaysIgnoreIncapacitated',
    wallsBlockIgnoreIncapacitated: 'alwaysIgnoreIncapacitated' };
  if (!modes[mode]) throw new Error('当前自动选目标方式未适配三维体积，请由 GM 检查范围设置。');
  let type = ['ally', 'enemy'].includes(activity?.target?.affects?.type) ? activity.target.affects.type : 'any';
  if (activity?.midiProperties?.autoTargetType && activity.midiProperties.autoTargetType !== 'any') type = activity.midiProperties.autoTargetType;
  return { mode: modes[mode], type, ignoreSelf: (activity?.target?.affects?.special ?? '').split(';').includes('-self') };
}

// Midi supplies creature/disposition/defeated/incapacitated/planar eligibility.
// Its 2D wall pass is replaced only for explicitly tagged volumes by the
// mandatory Levels 3D pass. No roll, save, damage or Actor write belongs here.
export function computeVolumeTargets(templates, activity, sourceToken, ctx, { allowedTargets = null } = {}) {
  const support = volumeRuntimeSupport(ctx);
  if (!support.supported) throw new Error(support.reason);
  if (!ready(ctx) || !actorOwned(activity?.actor ?? activity?.item?.actor, ctx)) throw new Error('场景、连接或施法权限已变化。');
  const { scene } = ctx.canvas, { size, distance, type } = scene.grid ?? {};
  if (type !== 1 || !(size > 0) || !(distance > 0) || ![size, distance].every(Number.isFinite)
    || ctx.game.settings.get('core', 'gridTemplates') === true) throw new Error('三维体积目前支持方格场景中的几何范围模板。');
  if (!Array.isArray(templates) || !templates.length || templates.length > 32
    || (ctx.canvas.tokens?.placeables?.length ?? 0) > 512) throw new Error('范围或目标数量超过本次三维判定上限，请由 GM 分批处理。');
  for (const object of templates) validateVolumeAnchor(object, activity, sourceToken, ctx);
  const options = targetingOptions(activity, ctx);
  if (!options) return null;
  let queries = 0;
  const targets = new Set();
  const api = configFor(ctx).Levels.API;
  const blocked = (a, b) => {
    if (++queries > 8192) throw new Error('本次三维遮挡检查过多，请缩小范围或由 GM 分批处理。');
    const hit = api.testCollision(a, b, 'collision');
    if (hit === false) return false;
    if (hit === true || (hit && typeof hit === 'object' && [hit.x, hit.y, hit.z].every(Number.isFinite))) return true;
    throw new Error('三维遮挡接口未返回有效结果，本次范围未结算。');
  };
  for (const object of templates) {
    const d = object?.document;
    if (!d || d.parent !== scene || author(d) !== ctx.game.user.id || (d.hidden && !ctx.game.user.isGM))
      throw new Error('法术模板已失效或不属于当前施法者。');
    const volume = templateVolume(object, { size, distance });
    if (!volume) throw new Error('法术体积参数不完整，本次范围未结算。');
    // Midi 13.0.51 regenerates cone/ray shapes before candidate selection.
    // A read-only, non-document façade supplies the tilted solid's horizontal
    // projection instead. Its circle tag only avoids that regeneration; the
    // real native template and its shape/type remain completely unchanged.
    // All creature, allegiance, self and status eligibility remains in Midi.
    const eligibility = volume.pitch ? {
      document: { x: d.x, y: d.y, t: 'circle' },
      shape: { contains: (x, y) => volumeColumnInterval(volume, (d.x + x) / size, (d.y + y) / size) !== null }
    } : object;
    const candidates = midiFor(ctx).computeTargetsFromTemplates([eligibility], sourceToken, options.ignoreSelf, options.type, options.mode);
    if (!Array.isArray(candidates)) throw new Error('法术体积参数不完整，本次范围未结算。');
    for (const token of candidates) {
      // Do not inspect rules height or expose an automatically targeted hidden
      // creature on a player's client, even if an extension returns it to Midi.
      if (allowedTargets && !allowedTargets.has(token)) continue;
      if (!token?.id || token.document?.parent !== scene || token.isPreview
        || (!ctx.game.user.isGM && (token.document.hidden || token.document.isSecret
          || token.visible !== true || token.isVisible !== true))) continue;
      if (tokenIntersectsVolume(volume, token, { size, distance, blocked })) targets.add(token);
    }
  }
  const count = Number(activity?.target?.affects?.count);
  return [...targets].slice(0, Number.isFinite(count) && count > 0 ? Math.floor(count) : undefined);
}

export function installTemplateVolumes({ hooks, getContext, onNotice = () => {}, defer = queueMicrotask }) {
  const registrations = [], pending = new WeakSet(), previewErrors = new WeakMap();
  let disposed = false, generation = 0;
  const listen = (name, fn) => registrations.push([name, hooks.on(name, fn)]);
  const notice = error => onNotice(error?.message ?? String(error));
  const setting = ctx => !disposed && enabled(ctx);
  listen('dnd5e.createActivityTemplate', (activity, templates) => {
    const ctx = getContext();
    if (!setting(ctx) || !ready(ctx) || !actorOwned(activity?.actor ?? activity?.item?.actor, ctx)
      || ctx.game.user?.can?.('TEMPLATE_CREATE') !== true) return;
    try {
      const support = volumeRuntimeSupport(ctx);
      if (!support.supported) throw new Error(`${support.reason} 本次仍采用原生范围规则，未启用三维目标判定。`);
      const { type, size, distance } = ctx.canvas.scene?.grid ?? {};
      if (type !== 1 || ![size, distance].every(value => Number.isFinite(value) && value > 0))
        throw new Error('三维体积目前只支持有效方格场景。本次仍采用原生范围规则，未启用三维目标判定。');
      const profile = activityVolumeProfile(activity, { coneType: ctx.game.settings.get('core', 'coneTemplateType'),
        gridTemplates: ctx.game.settings.get('core', 'gridTemplates') });
      if (!profile) {
        if (activity?.target?.template?.type) onNotice('这个范围类型暂未适配三维体积，本次仍采用原生范围规则。');
        return;
      }
      // Use the casting actor's native token, as Midi does for this activity.
      // Another controlled token or Levels' last height-tool value must not
      // move the initial spell anchor to a different floor. Explicit preview
      // controls can subsequently adjust that anchor and directional pitch.
      const actor = activity.actor ?? activity.item?.actor;
      const caster = midiFor(ctx).tokenForActor?.(actor);
      const elevation = caster?.document?.elevation;
      const originValid = caster?.actor === actor && caster?.document?.parent === ctx.canvas.scene
        && !caster.isPreview && Number.isFinite(elevation) && Math.abs(elevation) <= 1e6;
      for (const template of templates ?? []) {
        if (template.document?.parent !== ctx.canvas.scene || author(template.document) !== ctx.game.user.id) continue;
        template.document.updateSource({ [`flags.${VOLUME_FLAG}.volume`]: originValid ? { ...profile, anchorElevation: elevation, pitch: 0 } : { ...profile, invalidOrigin: true },
          ...(originValid ? { elevation } : {}) });
      }
      if (!originValid) throw new Error('无法取得当前场景施法棋子的高度，三维范围未就绪，请取消本次模板。');
    } catch (error) { notice(error); }
  });
  // Levels 6.0.21 treats zero elevation as unset during native creation.
  // Preserve the exact explicitly tagged preview elevation, including zero.
  listen('preCreateMeasuredTemplate', (doc, data, _options, userId) => {
    const ctx = getContext();
    if (setting(ctx) && tagged(doc) && userId === ctx.game.user?.id && doc.parent === ctx.canvas?.scene
      && author(doc) === ctx.game.user?.id && ready(ctx) && ctx.game.user?.can?.('TEMPLATE_CREATE') === true
      && Number.isFinite(data?.elevation)) doc.updateSource({ elevation: data.elevation,
        [`flags.${VOLUME_FLAG}.volume.anchorElevation`]: data.elevation });
  });
  const setMarkers = (tokens, ctx) => {
    const ids = tokens.map(t => t.id);
    const current = ctx.game.user.targets ?? new Set();
    if (current.size === tokens.length && tokens.every(t => current.has(t))) return;
    ctx.canvas.tokens.setTargets(ids);
  };
  listen('refreshMeasuredTemplate', (template, flags = {}) => {
    if ((!flags.refreshPosition && !flags.refreshShape) || !tagged(template?.document) || pending.has(template)) return;
    const ctx = getContext(), scene = ctx.canvas?.scene, user = ctx.game?.user?.id, ticket = generation;
    if (!setting(ctx) || !ready(ctx) || author(template.document) !== user) return;
    pending.add(template);
    // Run after all native refresh listeners, regardless of module load order.
    defer(() => {
      pending.delete(template);
      const current = getContext();
      if (disposed || ticket !== generation || !setting(current) || !ready(current) || current.canvas.scene !== scene
        || current.game.user.id !== user || template.destroyed || template._destroyed) return;
      try {
        const activity = template.activity ?? (current.fromUuidSync ?? globalThis.fromUuidSync)?.(template.document.flags?.dnd5e?.origin);
        const source = midiFor(current)?.tokenForActor?.(activity?.actor);
        const targets = computeVolumeTargets([template], activity, source, current);
        if (targets) setMarkers(targets, current);
        previewErrors.delete(template);
      } catch (error) {
        if (previewErrors.get(template) !== error.message) { previewErrors.set(template, error.message); notice(error); }
      }
    });
  });
  const workflowTemplates = (workflow, ctx) => (workflow?.templateUuids ?? []).map(uuid =>
    (ctx.fromUuidSync ?? globalThis.fromUuidSync)?.(uuid)?.object);
  const updateWorkflow = (workflow, filterOnly) => {
    const ctx = getContext();
    if (!setting(ctx)) return;
    const scene = ctx.canvas?.scene, userId = ctx.game.user?.id, ticket = generation;
    try {
      const templates = workflowTemplates(workflow, ctx);
      if (!templates.some(t => tagged(t?.document))) return;
      // A GM client observing another user's workflow must not retarget it.
      if (templates.some(t => t?.document && author(t.document) !== userId)) return;
      if (!ready(ctx)) throw new Error('场景或连接未就绪，三维范围未结算。');
      const targets = computeVolumeTargets(templates, workflow.activity, workflow.token, ctx,
        { allowedTargets: filterOnly ? new Set(workflow.targets ?? []) : null });
      if (!targets) return;
      const previous = new Set(workflow.targets ?? []);
      setMarkers(targets, ctx);
      workflow.setTargets(new Set(targets));
      if ((previous.size !== targets.length || targets.some(t => !previous.has(t)))
        && typeof workflow.activity?.setupCanSeeSense === 'function') {
        return Promise.resolve(workflow.activity.setupCanSeeSense({ workflow })).then(() => {
          const current = getContext();
          if (disposed || ticket !== generation || !setting(current) || !ready(current) || current.canvas.scene !== scene
            || current.game.user.id !== userId || !actorOwned(workflow.activity?.actor ?? workflow.activity?.item?.actor, current)) return false;
        }).catch(error => { notice(error); return false; });
      }
    } catch (error) {
      notice(error);
      return false; // Stop before saves/damage instead of silently using 2D.
    }
  };
  listen('midi-qol.preTemplatePlaced', workflow => updateWorkflow(workflow, false));
  // Preserve deliberate choices/removals in the native confirmation dialog.
  // Recheck changing walls/heights, never re-add a deselected target.
  listen('midi-qol.preValidateRoll', workflow => updateWorkflow(workflow, true));
  listen('canvasTearDown', () => { generation++; });
  return {
    get enabled() { return !disposed && enabled(getContext()); },
    get supported() { return volumeRuntimeSupport(getContext()).supported; },
    get reason() { return volumeRuntimeSupport(getContext()).reason; },
    dispose() { disposed = true; generation++; for (const [name, id] of registrations) hooks.off(name, id); }
  };
}
