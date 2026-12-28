import { supportedMajor } from './runtime-version.js';
import { pointDistance } from './continuous-range.js';
import { feet } from './basic-attack-rules.js';
import { describeShape, directedArea } from './spell-activity.js';
import { keyOf } from './class-features.js';
import { VOLUME_FLAG, activityVolumeProfile, nativeTemplateVolume, tokenIntersectsVolume,
  volumeColumnInterval } from './template-volume.js';
import { templateVolumesEnabled } from './template-volume-settings.js';

// Never consult an unloaded module's stale window global. The native
// pipeline is also used when Midi is installed but disabled on this client.
function midiFor(ctx) {
  const mod=ctx.game?.modules?.get?.('midi-qol');
  if (!mod?.active || !supportedMajor(mod.version,13)) return;
  try {if (ctx.game.settings.get('midi-qol','EnableWorkflow')===false) return;}
  catch {return;}
  return ctx.MidiQOL??globalThis.MidiQOL;
}
export function usesMidiTargets(ctx,activity) {
  const midi=midiFor(ctx);
  return typeof midi?.computeTargetsFromTemplates==='function' && !!(activity?.midiProperties ||
    activity?.uuid && midi.Workflow?.getWorkflowByActivityUuid?.(activity.uuid)?.activity===activity);
}
// Aimed activities install their own placement callback on this exact scaled
// clone. Don't also start an ordinary sheet placement session for that clone.
const aimed=new WeakSet();
export function claimAimedTemplate(activity) {
  aimed.add(activity);
  return ()=>aimed.delete(activity);
}
const configFor = ctx => ctx.CONFIG ?? globalThis.CONFIG;
const enabled = ctx => templateVolumesEnabled(ctx.game);
// V2 areas are paid, GM-owned spatial casts. A refresh must never send
// them back into Midi's independent targeting or confirmation workflow.
const tagged = doc => doc?.flags?.[VOLUME_FLAG]?.volume?.version === 1;
const author = doc => typeof doc?.author === 'string' ? doc.author : doc?.author?.id ?? doc?.user?.id ?? doc?.user;
const ready = ctx => ctx.game?.ready === true && ctx.game.socket?.connected === true && ctx.canvas?.ready === true;
const actorOwned = (actor, ctx) => ctx.game.user?.isGM === true || actor?.testUserPermission?.(ctx.game.user, 'OWNER') === true;

export function volumeRuntimeSupport(ctx) {
  const game = ctx.game;
  if (!supportedMajor(game?.version, 13) || game?.system?.id !== 'dnd5e' || !supportedMajor(game.system.version, 5))
    return { supported: false, reason: '三维法术范围目前适配 FVTT 13、D&D5e 5。' };
  if (game.modules?.get?.('levels')?.active !== true || !supportedMajor(game.modules.get('levels').version, 6)
    || typeof configFor(ctx)?.Levels?.API?.testCollision !== 'function')
    return { supported: false, reason: '三维法术范围需要已适配的 Levels 6 提供楼板、墙和门的遮挡检查。' };
  if (game.modules?.get('wall-height')?.active !== true)
    return { supported: false, reason: '三维法术范围需要启用 Wall Height 提供棋子的原生规则高度。' };
  if (['levelsvolumetrictemplates', 'walledtemplates'].some(id => game.modules?.get(id)?.active))
    return { supported: false, reason: '已有其他范围判定模块启用，请使用该模块的范围规则，避免两套自动选目标同时运行。' };
  return { supported: true, reason: null };
}

// Native target assignment does not enforce template-centre range. Additional
// vertical aiming must therefore establish its own native spatial boundary.
// Unchanged native placement remains untouched, including custom range modes.
export function validateVolumeAnchor(object, activity, sourceToken, ctx, {
  elevation=object?.document?.elevation, force=false, native=false
}={}) {
  const d = object?.document, profile = d?.flags?.[VOLUME_FLAG]?.volume;
  if (profile?.invalidOrigin) throw Error('无法确认原生施法棋子，请重新选择施法者');
  const numericRange = Number.isFinite(activity?.range?.value) && activity.range.value > 0;
  if (!force && !native && !profile?.unified && profile?.spatialElevationAdjusted !== true && !numericRange) return;
  const source = sourceToken?.document, actor = activity?.actor ?? activity?.item?.actor;
  if (!source || source.parent !== ctx.canvas?.scene || sourceToken.actor !== actor
    || !Number.isFinite(source.elevation) || !Number.isFinite(elevation)) throw new Error('无法确认空间施法锚点的原生施法者。');
  const p=source._source??source, grid=ctx.canvas.scene.grid;
  if (native && (!Number.isFinite(sourceToken.losHeight) || sourceToken.losHeight<=source.elevation ||
    profile?.anchorElevation!=null && profile.anchorElevation!==elevation)) throw Error('无法确认施法者或模板高度');
  if (profile?.unified) {
    const v=nativeTemplateVolume(object,grid);
    if (!v) throw Error('空间范围与原生模板不一致');
    const shape=nativeAreaShape(activity,grid);
    if (Object.keys(shape).some(k=>shape[k]!==profile.shape[k]) ||
      Object.keys(profile.shape).some(k=>!Object.hasOwn(shape,k)) || !shape.directed && profile.pitch!==0)
      throw Error('原生法术范围发生变化');
    const x=v.origin[0]*grid.size, y=v.origin[2]*grid.size;
    const origin={x:p.x+p.width*grid.size/2,y:p.y+p.height*grid.size/2,elevation:(source.elevation+sourceToken.losHeight)/2};
    const distance=pointDistance(origin,{x,y,elevation},grid);
    if (!Number.isFinite(distance) || distance>(shape.self?grid.distance/grid.size:shape.range)+1e-6)
      throw Error('法术落点超出三维射程');
    if (!shape.self && distance>1e-6 && configFor(ctx)?.Levels?.API?.testCollision?.(
      {x:origin.x,y:origin.y,z:origin.elevation},{x,y,z:elevation},'collision')!==false) throw Error('施法起点存在遮挡');
    return;
  }
  if (native) {
    const dimensions=ctx.canvas.dimensions??ctx.canvas.scene.dimensions;
    if (dimensions && !(d.x>=dimensions.sceneX && d.y>=dimensions.sceneY &&
      d.x<dimensions.sceneX+dimensions.sceneWidth && d.y<dimensions.sceneY+dimensions.sceneHeight))
      throw Error('模板起点在当前场景外');
    const units=activity.target?.template?.units;
    if (units && feet(units)!==feet(grid.units)) throw Error('请核对模板与场景的距离单位');
  }
  if (activity.range?.units === 'self') {
    if (elevation !== source.elevation) throw new Error('自身范围的起点高度必须保持在施法者脚底；可调整俯仰。');
    if (native && !(d.x>=p.x-0.5 && d.y>=p.y-0.5 && d.x<=p.x+p.width*grid.size+0.5 &&
      d.y<=p.y+p.height*grid.size+0.5)) throw Error('自身范围的起点必须在施法者占格内');
    return;
  }
  if (!native && elevation === source.elevation && !numericRange) return;
  const rangeUnit=feet(activity.range?.units), sceneUnit=feet(grid.units);
  const range=activity.range?.units==='touch'?5/sceneUnit:numericRange?activity.range.value*rangeUnit/sceneUnit:NaN;
  if (!native && elevation===source.elevation && !Number.isFinite(range)) return;
  // Do not evaluate arbitrary range formulas or guess system-specific unit
  // conversion/bonus rules. The prepared native numeric range is required.
  if (!Number.isFinite(range) || range<=0 || !(grid.size>0) || !(grid.distance>0))
    throw new Error('此活动的原生射程或单位无法核对，请手动选择目标。');
  const center = Number.isFinite(p.x) && Number.isFinite(p.width) && Number.isFinite(p.y) && Number.isFinite(p.height)
    ? {x:p.x+p.width*grid.size/2,y:p.y+p.height*grid.size/2} : sourceToken.center ?? source.getCenterPoint?.();
  if (![center?.x, center?.y, d.x, d.y, sourceToken.losHeight].every(Number.isFinite)) throw new Error('空间施法的起点或落点未就绪。');
  const measured = pointDistance({...center,elevation:p.elevation??source.elevation},{x:d.x,y:d.y,elevation},grid);
  if (!Number.isFinite(measured) || measured < 0 || measured > range + 1e-7) throw new Error('空间法术起点超出原生三维射程。');
  const collision = configFor(ctx)?.Levels?.API?.testCollision;
  if (typeof collision !== 'function' || collision({x:center.x,y:center.y,z:sourceToken.losHeight},
    {x:d.x,y:d.y,z:elevation}, 'collision') !== false) throw new Error('施法者与空间法术起点之间存在遮挡或无法确认通路。');
}

export function nativeAreaShape(activity,grid) {
  const id=keyOf(activity.item);
  return describeShape(activity,grid,id,{ground:['web','grease','entangle','spike-growth'].includes(id),
    travel:id==='spike-growth'},false);
}

const liveToken=(ctx,t)=>{
  const {scene,tokens}=ctx.canvas, d=t?.document;
  return !!(t?.id && d?.parent===scene && !t.isPreview && !t.destroyed && !t._destroyed &&
    (!tokens.get || tokens.get(t.id)===t) && (!scene.tokens?.get || scene.tokens.get(t.id)===d));
};

// Token targets are broadcast by TokenLayer.setTargets. A hidden or secret
// GM-only creature cannot safely be put on a public usage card either.
const publicToken=(ctx,t)=>liveToken(ctx,t) && !t.document.hidden && !t.document.isSecret &&
  t.document.disposition!==-2 && t.visible===true && t.isVisible===true;
const matchesActor=(token,actor)=>token.actor===actor && (!token.document.actor || token.document.actor===actor);

export function volumeCaster(activity,ctx) {
  const actor=activity?.actor??activity?.item?.actor;
  if (!actor || !ready(ctx) || !actorOwned(actor,ctx) || activity?.item?.actor && activity.item.actor!==actor) return;
  const valid=t=>publicToken(ctx,t) &&
    matchesActor(t,actor) && !['pending','paused'].includes(t.document.movement?.state);
  // A synthetic actor belongs to exactly one document. For linked actors,
  // dnd5e uses controlled tokens with this Actor, then actor.getActiveTokens().
  // A list of two possible casters is not a choice of the first one's floor.
  const origin=actor.token;
  if (origin) {
    const t=origin.object??ctx.canvas.tokens.get?.(origin.id);
    if (t?.document===origin && valid(t)) return t;
    return;
  }
  const controlled=ctx.canvas.tokens.controlled??[];
  // An explicitly controlled but unavailable source must not silently move
  // the spell to another linked copy of that actor on a different floor.
  if (actor.id && controlled.some(t=>t.document?.actorId===actor.id && !valid(t))) return;
  const selected=controlled.filter(valid);
  if (selected.length>1) return;
  if (usesMidiTargets(ctx,activity)) {
    const token=midiFor(ctx).tokenForActor?.(actor);
    return valid(token) && (!selected.length || selected[0]===token) ? token : undefined;
  }
  if (selected.length===1) return selected[0];
  const candidates=actor.getActiveTokens?.()??ctx.canvas.tokens.placeables??[];
  const unique=[...new Set(candidates.filter(valid))];
  if (unique.length===1) return unique[0];
}

export function nativeTargetMode(activity) {
  const affects=activity?.target?.affects??{}, type=affects.type||'creature';
  if (!['creature','creatureOrObject','ally','enemy','any','self'].includes(type) || affects.choice ||
    affects.special && affects.special!=='-self') return null;
  const count=Number(affects.count??0);
  if (!Number.isSafeInteger(count) || count<0 || count>512) return null;
  const fromCaster=activity?.range?.units==='self' && directedArea(activity);
  return {type,count,fromCaster,ignoreSelf:fromCaster || affects.special==='-self'};
}

function nativeCandidates(ctx,options,source,allowed) {
  const list=[], side=source.document.disposition;
  if (['ally','enemy'].includes(options.type) && ![-1,1].includes(side))
    throw Error('不能自动判断中立或秘密施法者的阵营，请手选目标');
  for (const token of ctx.canvas.tokens.placeables) {
    // Do not read an unobservable Actor, effects or rules height.
    if (allowed && !allowed.has(token) || !publicToken(ctx,token)) continue;
    const doc=token.document;
    if (options.ignoreSelf && source===token || options.type==='self' && source!==token ||
      options.type==='ally' && doc.disposition!==side || options.type==='enemy' && doc.disposition!==-side) continue;
    const actor=token.actor??doc.actor;
    if (!actor || !['npc','character'].includes(actor.type) || doc.actor && doc.actor!==actor ||
      actor.statuses?.has('dead') || doc.combatant?.isDefeated || doc.combatant?.defeated) continue;
    if (['pending','paused'].includes(doc.movement?.state)) throw Error('范围中的人物仍在移动，请等移动结束');
    list.push(token);
  }
  return list;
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
  // The origin is inside the casting token. Match spell-targets.js even
  // when an imported Lightning Bolt activity has no explicit "-self".
  const fromCaster = activity?.range?.units === 'self' && directedArea(activity);
  return { mode: modes[mode], type, fromCaster,
    ignoreSelf: fromCaster || (activity?.target?.affects?.special ?? '').split(';').includes('-self') };
}

// Only a live legacy workflow supplies its own candidate filter. Both routes
// pass through the same geometric and visibility checks, with no roll or write.
export function computeVolumeTargets(templates, activity, sourceToken, ctx, {
  allowedTargets=null, legacy=usesMidiTargets(ctx,activity)
}={}) {
  if (Array.isArray(templates) && templates.some(t=>t?.document?.flags?.[VOLUME_FLAG]?.volume?.version===2)) return null;
  const support = volumeRuntimeSupport(ctx);
  if (!support.supported) throw new Error(support.reason);
  if (!ready(ctx) || !actorOwned(activity?.actor ?? activity?.item?.actor, ctx)) throw new Error('场景、连接或施法权限已变化。');
  const { scene } = ctx.canvas, { size, distance, type } = scene.grid ?? {};
  if (type !== 1 || !(size > 0) || !(distance > 0) || ![size, distance].every(Number.isFinite)
    || ctx.game.settings.get('core', 'gridTemplates') === true) throw new Error('三维体积目前支持方格场景中的几何范围模板。');
  if (!Array.isArray(templates) || !templates.length || templates.length > 32
    || (ctx.canvas.tokens?.placeables?.length ?? 0) > 512) throw new Error('范围或目标数量超过本次三维判定上限，请由 GM 分批处理。');
  if (!legacy) {
    const caster=volumeCaster(activity,ctx);
    if (!caster || sourceToken && sourceToken!==caster || ctx.game.user.can?.('TEMPLATE_CREATE')!==true ||
      ctx.game.paused || !Array.isArray(ctx.canvas.tokens.placeables)) throw Error('无法确认唯一的原生施法棋子或模板权限');
    sourceToken=caster;
  }
  // Reject foreign, hidden, stale or mismatched templates before making
  // collision queries or inspecting candidate actors in this scene.
  for (const object of templates) {
    const d=object?.document, flags=d?.flags?.dnd5e;
    if (!d || d.parent!==scene || author(d)!==ctx.game.user.id || d.hidden && (!legacy || !ctx.game.user.isGM))
      throw Error('法术模板已失效或不属于当前施法者。');
    if (!legacy && (flags?.origin && flags.origin!==activity.uuid || flags?.item && flags.item!==activity.item?.uuid ||
      d.id && scene.templates?.get && scene.templates.get(d.id)!==d)) throw Error('无法确认模板与施法来源');
    const profile=d.flags?.[VOLUME_FLAG]?.volume;
    if (!legacy && !profile?.unified) {
      const {type,size,width,height}=activity.target?.template??{};
      const actual=type==='cube'?d.width:d.distance;
      if (profile?.kind!==type || size!=null && actual!==size ||
        type==='line' && width!=null && d.width!==width || type==='cylinder' && height!==flags?.dimensions?.height)
        throw Error('模板的体积与原生活动不一致');
    }
  }
  for (const object of templates) validateVolumeAnchor(object, activity, sourceToken, ctx,{native:!legacy});
  const options = legacy?targetingOptions(activity,ctx):nativeTargetMode(activity);
  if (!options) return null;
  if (options.fromCaster && (!sourceToken?.id || sourceToken.document?.parent !== scene
    || sourceToken.actor !== (activity.actor ?? activity.item?.actor) || sourceToken.isPreview))
    throw Error('无法核对定向范围的施法棋子，本次范围未结算。');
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
  const eligible=legacy?null:nativeCandidates(ctx,options,sourceToken,allowedTargets);
  for (const object of templates) {
    const d = object.document;
    const volume = nativeTemplateVolume(object, { size, distance });
    if (!volume) throw new Error('法术体积参数不完整，本次范围未结算。');
    // Midi 13.0.51 regenerates cone/ray shapes before candidate selection.
    // A read-only, non-document façade supplies the tilted solid's horizontal
    // projection instead. Its circle tag only avoids that regeneration; the
    // real native template and its shape/type remain completely unchanged.
    // Native candidates already have their own eligibility checks above.
    const eligibility = volume.version===2 || volume.pitch ? {
      document: { x: d.x, y: d.y, t: 'circle' },
      shape: { contains: (x, y) => volumeColumnInterval(volume, (d.x + x) / size, (d.y + y) / size) !== null }
    } : object;
    const candidates = eligible??midiFor(ctx).computeTargetsFromTemplates([eligibility], sourceToken, options.ignoreSelf, options.type, options.mode);
    if (!Array.isArray(candidates)) throw new Error('法术体积参数不完整，本次范围未结算。');
    for (const token of candidates) {
      // Do not inspect rules height or expose an automatically targeted hidden
      // creature on a player's client, even if an extension returns it to Midi.
      if (options.fromCaster && token?.id === sourceToken.id || allowedTargets && !allowedTargets.has(token)) continue;
      if (!liveToken(ctx,token) || !ctx.game.user.isGM && !publicToken(ctx,token)) continue;
      if (tokenIntersectsVolume(volume, token, { size, distance, blocked })) targets.add(token);
    }
  }
  const count = Number(activity?.target?.affects?.count);
  if (!legacy) {
    if (options.count && targets.size>options.count) throw Error('范围超过可选人数，请从角色卡手动分配目标');
    const actors=new Set();
    for (const t of targets) {
      const a=t.actor??t.document.actor, id=a.uuid??a;
      if (actors.has(id)) throw Error('范围内有同一角色的多枚关联棋子，请 GM 核对');
      actors.add(id);
    }
  }
  return [...targets].slice(0, Number.isFinite(count) && count > 0 ? Math.floor(count) : undefined);
}

export function installTemplateVolumes({ hooks, getContext, onNotice = () => {}, defer = queueMicrotask }) {
  const registrations = [], pending = new WeakSet(), previewErrors = new WeakMap();
  let disposed = false, generation = 0, selection = 0;
  const listen = (name, fn) => registrations.push([name, hooks.on(name, fn)]);
  const notice = error => onNotice(error?.message ?? String(error));
  const setting = ctx => !disposed && enabled(ctx);
  listen('targetToken', user => { if (user?.id===getContext().game.user?.id) selection++; });
  // dnd5e 5.2.5 places one or more AbilityTemplates sequentially, after
  // posting its card. Only the local instance's successful drawPreview()
  // resolves with newly created documents. Refreshes, saved templates,
  // interrupted placements and other users can never replace selections.
  function watchPlacement(activity,templates,caster,ctx) {
    const {scene}=ctx.canvas, {user}=ctx.game, revision=selection, ticket=generation;
    const prior=[...user.targets??[]], placed=[];
    if (!nativeTargetMode(activity) || templates.length>32 ||
      templates.some(t=>!tagged(t.document) || typeof t.drawPreview!=='function')) {
      onNotice('这个范围需要手动选择目标，请核对原生法术卡。');
      return;
    }
    for (const template of templates) {
      const original=template.drawPreview;
      template.drawPreview=async function observePlacement(...args) {
        if (template.drawPreview===observePlacement) template.drawPreview=original;
        const result=await original.apply(this,args);
        if (result?.length!==1 || templates[placed.length]!==template) return result;
        placed.push(result[0]);
        if (placed.length!==templates.length) return result;
        try {
          const current=getContext();
          if (ticket!==generation || !setting(current) || !ready(current) || current.canvas.scene!==scene ||
            current.game.user!==user || current.targetSelector?.isActive || usesMidiTargets(current,activity) ||
            selection!==revision || user.targets.size!==prior.length || prior.some(t=>!user.targets.has(t))) return result;
          const objects=placed.map(d=>{
            if (!d?.id || !tagged(d) || d.object?.document!==d) throw Error('原生模板未就绪');
            return d.object;
          });
          const targets=computeVolumeTargets(objects,activity,caster,current,{legacy:false});
          if (!targets) throw Error('范围需要手动选择目标');
          setMarkers(targets,current);
          if (user.targets.size!==targets.length || targets.some(t=>!user.targets.has(t)))
            throw Error('未能确认原生目标');
          current.targetPolicy?.templateTargets?.(activity,targets);
        } catch (error) {
          onNotice(`模板已放置，${error.message}。请手动核对目标，勿重复施放。`);
        }
        return result;
      };
    }
  }
  listen('dnd5e.createActivityTemplate', (activity, templates) => {
    const ctx = getContext();
    if (aimed.has(activity) || !setting(ctx) || !ready(ctx) || !actorOwned(activity?.actor ?? activity?.item?.actor, ctx)
      || ctx.game.user?.can?.('TEMPLATE_CREATE') !== true || !Array.isArray(templates) || !templates.length ||
      templates.some(t=>t.document?.flags?.[VOLUME_FLAG]?.volume?.version===2 ||
        t.document?.parent!==ctx.canvas.scene || author(t.document)!==ctx.game.user.id)) return;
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
      // Use the casting actor's unambiguous native token.
      // Another controlled token or Levels' last height-tool value must not
      // move the initial spell anchor to a different floor. Explicit preview
      // controls can subsequently adjust that anchor and directional pitch.
      const actor = activity.actor ?? activity.item?.actor;
      const caster = volumeCaster(activity,ctx);
      const elevation = caster?.document?.elevation;
      const originValid = caster?.actor === actor && caster?.document?.parent === ctx.canvas.scene
        && !caster.isPreview && Number.isFinite(elevation) && Math.abs(elevation) <= 1e6;
      for (const template of templates) {
        template.document.updateSource({ [`flags.${VOLUME_FLAG}.volume`]: originValid ? { ...profile, anchorElevation: elevation, pitch: 0 } : { ...profile, invalidOrigin: true },
          ...(originValid ? { elevation } : {}) });
      }
      if (!originValid) throw new Error('无法取得当前场景施法棋子的高度，三维范围未就绪，请取消本次模板。');
      if (!usesMidiTargets(ctx,activity)) watchPlacement(activity,templates,caster,ctx);
    } catch (error) { notice(error); }
  });
  // Levels 6.0.21 treats zero elevation as unset during native creation.
  // Preserve the exact explicitly tagged preview elevation, including zero.
  listen('preCreateMeasuredTemplate', (doc, data, _options, userId) => {
    const ctx = getContext();
    if ((setting(ctx) && tagged(doc) || doc?.flags?.[VOLUME_FLAG]?.volume?.version === 2 && ctx.game.user?.isGM)
      && userId === ctx.game.user?.id && doc.parent === ctx.canvas?.scene
      && author(doc) === ctx.game.user?.id && ready(ctx) && ctx.game.user?.can?.('TEMPLATE_CREATE') === true
      && Number.isFinite(data?.elevation)) doc.updateSource({ elevation: data.elevation,
        [`flags.${VOLUME_FLAG}.volume.anchorElevation`]: data.elevation });
  });
  const setMarkers = (tokens, ctx) => {
    tokens=tokens.filter(t=>publicToken(ctx,t));
    const ids = tokens.map(t => t.id);
    const current = ctx.game.user.targets ?? new Set();
    if (current.size === tokens.length && tokens.every(t => current.has(t))) return;
    ctx.canvas.tokens.setTargets(ids);
  };
  listen('refreshMeasuredTemplate', (template, flags = {}) => {
    if ((!flags.refreshPosition && !flags.refreshShape) || !tagged(template?.document) || pending.has(template)) return;
    const ctx = getContext(), scene = ctx.canvas?.scene, user = ctx.game?.user?.id, ticket = generation;
    if (!setting(ctx) || !ready(ctx) || author(template.document) !== user || !template.activity || !midiFor(ctx)) return;
    pending.add(template);
    // Run after all native refresh listeners, regardless of module load order.
    defer(() => {
      pending.delete(template);
      const current = getContext();
      if (disposed || ticket !== generation || !setting(current) || !ready(current) || current.canvas.scene !== scene
        || current.game.user.id !== user || template.destroyed || template._destroyed) return;
      try {
        const activity=template.activity;
        if (!usesMidiTargets(current,activity)) return;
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
    if (!setting(ctx) || !midiFor(ctx)) return;
    const scene = ctx.canvas?.scene, userId = ctx.game.user?.id, ticket = generation;
    try {
      const templates = workflowTemplates(workflow, ctx);
      if (!templates.some(t => tagged(t?.document))) return;
      // A GM client observing another user's workflow must not retarget it.
      if (templates.some(t => t?.document && author(t.document) !== userId)) return;
      if (!ready(ctx) || ctx.game.user.can?.('TEMPLATE_CREATE')!==true)
        throw new Error('场景、权限或连接未就绪，三维范围未结算。');
      const targets = computeVolumeTargets(templates, workflow.activity, workflow.token, ctx,
        { legacy:true, allowedTargets: filterOnly ? new Set(workflow.targets ?? []) : null });
      if (!targets) return;
      const previous = new Set(workflow.targets ?? []);
      setMarkers(targets, ctx);
      workflow.setTargets(new Set(targets));
      if ((previous.size !== targets.length || targets.some(t => !previous.has(t)))
        && typeof workflow.activity?.setupCanSeeSense === 'function') {
        return Promise.resolve(workflow.activity.setupCanSeeSense({ workflow })).then(() => {
          const current = getContext();
          if (disposed || ticket !== generation || !setting(current) || !ready(current) || !midiFor(current) || current.canvas.scene !== scene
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
