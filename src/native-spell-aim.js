import { describeShape, modernRules } from './spell-activity.js';
import { formSpellBlock, isScripted, keyOf } from './class-features.js';
import { legacyActive } from './combat-compat.js';
import { bodyStamp, poseStamp } from './basic-attack.js';
import { planSpell, targetStamp } from './spell-targets.js';
import { previewHeadVisible } from './movement-preview.js';
import { canSeeToken } from './combat-reach.js';
import { VOLUME_FLAG } from './template-volume.js';
import { templateVolumesEnabled } from './template-volume-settings.js';
import { claimAimedTemplate, computeVolumeTargets, nativeAreaShape, nativeTargetMode, usesMidiTargets, volumeCaster,
  volumeRuntimeSupport } from './template-volume-runtime.js';

// Native settlement owns scaling, spell slots, duration, concentration and
// scripts. Never use a fabricated Combat or write a turn record in exploration.
export function nativeSpell(ctx,turn,a) {
  const item=a.item, target=a.target, id=keyOf(item), area=!!target?.template?.type;
  if (item.type!=='spell' || !a.canUse || a.visible===false || !['action','bonus'].includes(a.activation?.type)
    || !area && !['creature','creatureOrObject','enemy','ally','any','willing'].includes(target?.affects?.type)
    || a.midiProperties?.automationOnly || a._source?.midiProperties?.automationOnly || a.isRider ||
    a.getLinkedActivity?.()) return;
  if (area && (target.template.type==='emanationNoTemplate' ||
    a.range?.units==='self' && ['radius','squareRadius'].includes(target.template.type))) return;
  let shape;
  try { shape=area?nativeAreaShape(a,turn.scene.grid):describeShape(a,turn.scene.grid,id,{},true); } catch { return; }
  const when={ground:shape.ground,travel:id==='spike-growth'};
  if (area && (shape.kind==='token' || !usesMidiTargets(ctx,a) && !nativeTargetMode(a)
    || !templateVolumesEnabled(ctx.game) || !volumeRuntimeSupport(ctx).supported
    || ctx.game.settings.get('core','gridTemplates') || turn.scene.grid.type!==1)) return;
  const abilities=[...(a.save?.ability??[])], dc=a.save?.dc?.value;
  const save=a.type==='save' && abilities.length===1 && Number.isFinite(dc)
    ? {ability:abilities[0],dc,onSave:a.damage?.onSave} : null;
  const count=!area && Number(target.affects.count);
  if (count>12 || count && !Number.isInteger(count)) return;
  // A native targeting preview is still useful when an uninstalled
  // extension left automation declarations on a card. Confirm that this
  // route cannot run them before deferring to the actual native activity.
  const manual=!legacyActive(ctx.game) && (isScripted(item,a) || !!item.flags?.dae?.macro?.command ||
    [...(a.effects??[])].some(link=>{
      const e=link.effect??item.effects?.get(link._id);
      return !e || isScripted(e) || e.flags?.ActiveAuras?.isAura ||
        e.changes?.some(c=>/macro|script|^flags\.midi-qol\./i.test(c.key));
    }));
  return {native:true,activity:a,scaled:a,item,id,shape,when,save,modern:modernRules(ctx.game,item),
    ...(manual?{manual:true}:{}),
    damage:!!a.damage?.parts?.length,heal:a.type==='heal'?'healing':null,count:count>1?count:undefined,
    cost:{level:item.system.level,slots:[],slot:''}};
}

export function nativeBlock(ctx,turn,spell) {
  if (ctx.game.paused || !ctx.game.socket?.connected || !ctx.canvas.ready || !spell.activity.canUse ||
    turn.source.document.parent!==ctx.canvas.scene || !canSeeToken(turn.source) || turn.source.document.disposition===-2 ||
    !ctx.game.user.isGM && !turn.actor.testUserPermission(ctx.game.user,'OWNER')) return '施法权限或场景已变化';
  if (spell.shape.kind!=='token' && !ctx.game.user.can('TEMPLATE_CREATE')) return '没有创建范围模板的权限';
  if (spell.shape.kind!=='token' && volumeCaster(spell.activity,ctx)!==turn.source)
    return '无法确认唯一的原生施法棋子，请重新选择施法者';
  return formSpellBlock(turn.actor,spell.item,ctx.game);
}

// Use precisely the dimensions that will be written to the native document
// for preflight, including any rounding of a rotated cube's rear face.
function templateData(shape,point,grid) {
  const r=shape.centered?shape.size*grid.size/grid.distance/2:0;
  const angle=point.direction*Math.PI/180;
  return {x:Math.round(point.x-r*Math.cos(angle)),y:Math.round(point.y-r*Math.sin(angle)),
    elevation:point.elevation,direction:(point.direction+360)%360,distance:shape.size,
    ...(shape.kind==='line'?{width:shape.width}:shape.kind==='cube'?{t:'ray',width:shape.size}:{}),
    flags:{[VOLUME_FLAG]:{volume:{version:1,kind:shape.kind,unified:true,shape,
      anchorElevation:point.elevation,pitch:point.pitch}}}};
}

// The native activity may be cloned and scaled. Bind the exact
// post-scaling activity before consumption, never by item name or latest cast.
export async function useAimedActivity(view,turn,plan,invoke,{hooks=globalThis.Hooks}={}) {
  const {spell,point}=plan, {activity,shape}=spell, area=shape.kind!=='token';
  const {game,canvas}=view.getContext(), user=game.user, scene=turn.scene, token=turn.source;
  const combat=game.combat, started=combat?.started, current=combat?.combatant, round=combat?.round;
  const caster=poseStamp(token), targets=plan.targets.map(e=>[e.token,bodyStamp(e.token)]);
  const key=globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
  const legacy=usesMidiTargets(view.getContext(),activity), preselect=!area || !legacy;
  const revision=spell.item._stats?.modifiedTime;
  const allowed=new Set(targets.map(([t])=>t)), prior=[...user.targets??[]];
  const data=area && templateData(shape,point,scene.grid);
  let bound,release,used=false,applied=false,placing=false,placed=false,changed=false,wroteMarkers=false,returned=false,result;
  const markersMatch=()=>user.targets.size===allowed.size && [...allowed].every(t=>user.targets.has(t));
  const verifyTargets=(a,doc)=>{
    const ctx=view.getContext();
    if (area && (usesMidiTargets(ctx,a)!==legacy || volumeCaster(a,ctx)!==token))
      throw Error('原生施法棋子或工作流已变化，请重新瞄准');
    if (!preselect) return;
    if (changed || [...allowed].some(t=>!canSeeToken(t) || t.document.disposition===-2 ||
      t.document.parent!==scene || canvas.tokens.get(t.id)!==t))
      throw Error('原生目标已变化，请重新瞄准');
    if (!area) return;
    const document=doc??{parent:scene,author:user.id,t:shape.kind==='cone'?'cone':shape.kind==='line'?'ray':'circle',...data};
    const confirmed=computeVolumeTargets([{document}],a,token,ctx,{allowedTargets:allowed,legacy:false});
    if (!confirmed || confirmed.length!==allowed.size) throw Error('原生范围的有效目标已变化，请核对施法对象');
    return confirmed;
  };
  const valid=()=>!view.closed && !view.parked && !view.failed && !view.watchKey && !view.windowControls?.collapsed
    && game.user===user && game.combat===combat && combat?.started===started && current===combat?.combatant && round===combat?.round
    && canvas.scene===scene && canvas.tokens.get(token.id)===token && token.document.actor===turn.actor
    && canvas.tokens.controlled.length===1 && canvas.tokens.controlled[0]===token && poseStamp(token)===caster
    && !game.paused && game.socket?.connected && canvas.ready && canSeeToken(token) && token.document.disposition!==-2
    && (user.isGM || turn.actor.testUserPermission(user,'OWNER')) && (!area || user.can('TEMPLATE_CREATE'));
  const check=(a,config,final=false)=>{
    if (config?.fvtt3dAim!==key) return;
    try {
      const fresh=nativeSpell(view.getContext(),turn,a);
      if ((final?bound!==a:used) || !valid() || a.actor!==turn.actor || a.id!==activity.id || a.item.id!==spell.item.id ||
        spell.item._stats?.modifiedTime!==revision || fresh?.manual!==spell.manual ||
        formSpellBlock(turn.actor,a.item,game) ||
        turn.actor.items.get(spell.item.id)?.system.activities.get(activity.id)!==activity ||
        game.settings.get(VOLUME_FLAG,'spatialSpells')==='off' ||
        JSON.stringify(fresh?.shape)!==JSON.stringify(shape) ||
        targets.some(([t,stamp])=>canvas.tokens.get(t.id)!==t || !canSeeToken(t) || bodyStamp(t)!==stamp) ||
        preselect && !markersMatch())
        throw Error('施法者、目标或法术范围已变化，请重新瞄准');
      if (area && !config.create?.measuredTemplate) throw Error('已取消范围模板，未消耗资源');
      verifyTargets(a);
      const f=view.snapshot.coordinateFrame;
      if (area && !shape.self && !previewHeadVisible(view.snapshot,[(point.x-f.sceneX)/f.size,(point.y-f.sceneY)/f.size]))
        throw Error('施法落点已离开视野');
      const aim=area?point:{target:targets[0][0].id,split:plan.split};
      const latest=planSpell(view.getContext(),turn,fresh,aim,{
        visible:new Set(view.snapshot.tokens.map(t=>t.id)),floor:p=>view.spellFloor(p)});
      const stamps=entries=>entries.map(targetStamp).sort().join(';');
      if (latest.reason || stamps(latest.targets)!==stamps(plan.targets)) throw Error(latest.reason||'法术范围内的人物已变化，请重新瞄准');
      if (!final) {
        used=true;bound=a;
        if (area) release=claimAimedTemplate(a);
      }
    } catch (e) {globalThis.ui?.notifications?.warn(e.message);return false;}
  };
  const place=(a,templates)=>{
    if (!area || a!==bound) return;
    for (const t of templates??[]) t.drawPreview=async()=>{
      const doc=t.document;
      if (placing || !valid() || templates.length!==1 || doc.parent!==scene || doc.flags?.[VOLUME_FLAG]?.volume?.version===2 ||
        doc.flags?.dnd5e?.origin && doc.flags.dnd5e.origin!==a.uuid)
        throw Error('施法场景或模板已变化，请核对法术消耗');
      placing=true;
      const {flags,...fields}=data;
      doc.updateSource({...fields,['flags.'+VOLUME_FLAG+'.volume']:flags[VOLUME_FLAG].volume});
      const created=await scene.createEmbeddedDocuments('MeasuredTemplate',[doc.toObject()]);
      if (created?.length!==1 || !created[0]?.id) throw Error('未确认法术模板，请核对法术消耗');
      placed=true;
      if (preselect && valid() && !changed && markersMatch()) {
        try {
          const confirmed=verifyTargets(a,created[0]);
          view.getContext().targetPolicy?.templateTargets?.(a,confirmed);
        } catch { globalThis.ui?.notifications?.warn('模板已创建，目标已变化，请手动核对，勿重复施放'); }
      }
      return created;
    };
  };
  if (!valid()) throw Error('施法者发生变化，已取消');
  verifyTargets(activity);
  const before=hooks.on('dnd5e.preActivityConsumption',(a,c)=>check(a,c));
  // _prepareUsageUpdates may wait on a resource chooser after the pre-hook.
  // dnd5e calls activityConsumption immediately before applying those updates.
  const finalCheck=hooks.on('dnd5e.activityConsumption',(a,c)=>check(a,c,true));
  const paid=hooks.on('dnd5e.postActivityConsumption',(a,c)=>{
    if (a===bound && c?.fvtt3dAim===key) applied=true;
  });
  const after=hooks.on('dnd5e.createActivityTemplate',place);
  let watch;
  try {
    // dnd5e.messageFlags snapshots game.user.targets before preUseActivity.
    // On cancellation restore only a selection we still own, never a manual
    // change (including removing and then re-selecting the same token).
    if (preselect) {
      if (!markersMatch()) {
        wroteMarkers=true;
        canvas.tokens.setTargets([...allowed].map(t=>t.id));
      }
      if (!markersMatch()) throw Error('无法设置原生目标，请检查施法权限');
      watch=hooks.on('targetToken',u=>{if (u?.id===user.id) changed=true;});
    }
    result=await invoke({fvtt3dAim:key,...(area?{create:{measuredTemplate:true}}:{})});
    returned=true;
    if (result && area && !placed) globalThis.ui?.notifications?.warn('未确认范围模板，请核对聊天卡与法术消耗，勿重复施放');
    return result;
  } finally {
    release?.();
    hooks.off('dnd5e.preActivityConsumption',before);
    hooks.off('dnd5e.activityConsumption',finalCheck);
    hooks.off('dnd5e.postActivityConsumption',paid);
    hooks.off('dnd5e.createActivityTemplate',after);
    if (watch!=null) hooks.off('targetToken',watch);
    if (applied && !result) globalThis.ui?.notifications?.warn('原生消耗已处理，但施法未完整返回，请核对聊天卡，勿重复施放');
    if (wroteMarkers && !changed && !placed && !applied && !result && (!used || returned && !legacy) &&
      game.user===user && canvas.scene===scene && canvas.ready && game.socket?.connected && markersMatch())
      canvas.tokens.setTargets(prior.filter(t=>canvas.tokens.get(t.id)===t && canSeeToken(t) &&
        t.document.parent===scene && t.document.disposition!==-2).map(t=>t.id));
  }
}
