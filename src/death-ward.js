import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { nativeForm } from './class-features.js';
import { activeGM } from './combat-resources.js';

const seconds=8*3600;
const fail=()=>{throw Error('防死结界的来源、时效或消耗回执未确认，请 GM 核对');};
const active=e=>!e.disabled && !e.isSuppressed;
const issued=new WeakMap(), deleting=new WeakSet();
const wards=actor=>[...(actor.allApplicableEffects?.()??actor.effects?.values?.()??[])].filter(e=>active(e) &&
  (e.flags?.[ID]?.deathWard || e.sourceItem?.system?.identifier==='death-ward' ||
    /death[ -]?ward|防死结界|防死結界|免死结界|死亡防护/i.test(e.name) ||
    e.changes?.some(c=>/death[ -]?ward/i.test(c.key))));

// PHB 2014 p.230. The audited legacy pack has a zero-HP DAE script and
// 288000 seconds on its effect. Never run it or copy that incorrect timer.
export function deathWardActivity(ctx,a) {
  const item=a?.item,s=item?.system,flags=item?.flags, target=a?.target?.affects;
  if (item?.type!=='spell' || s.identifier!=='death-ward' || s.source?.rules!=='2014' ||
    s.level!==4 || s.school!=='abj' || s.activities.size!==1 || s.uses?.max || a.uses?.max ||
    a.type!=='utility' || a.isRider || a.roll?.formula || a.requiresConcentration || !a.requiresSpellSlot ||
    !a.consumption?.spellSlot || resourceIndices(a).length || a.consumption.scaling?.allowed ||
    a.activation?.type!=='action' || (a.activation.value??1)!==1 || a.activation.condition ||
    a.duration?.units!=='hour' || Number(a.duration.value)!==8 || a.range?.units!=='touch' || a.range.special ||
    target?.type!=='creature' || Number(target.count)!==1 || target.special || a.target.template?.type ||
    !s.properties?.has('vocal') || !s.properties.has('somatic') ||
    isScripted(item,a) || flags?.['advanced-macros'] || flags?.warpgate ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>flags?.['midi-qol']?.[k])) return null;
  const macro=flags?.dae?.macro?.command;
  if (!item.effects?.size && !a.effects?.length && !macro) return a;
  const [link,...others]=a.effects??[], e=link && (link.effect??item.effects.get(link._id));
  if (!ctx?.game?.modules || legacyActive(ctx.game) || !e || others.length || item.effects.size!==1 ||
    link.onSave || link.level?.min || link.level?.max || e.disabled || e.transfer || e.statuses?.size ||
    e.flags?.ActiveAuras?.isAura || isScripted(e) || e.flags?.dae?.macro?.command ||
    inertTag(macro)!=='cdf95fd0' || e.duration?.seconds!==288000 ||
    JSON.stringify(e.flags?.dae?.specialDuration)!=='["zeroHP","newDay"]' ||
    e.changes?.length!==1 || e.changes[0].key!=='macro.itemMacro' || e.changes[0].mode!==0 ||
    e.changes[0].value!=='' || typeof item.clone!=='function') return null;
  const clone=item.clone({'flags.-=dae':null,'flags.-=midi-qol':null,'flags.-=midiProperties':null,
    effects:[],['system.activities.'+a.id+'.effects']:[]},{keepId:true});
  const copy=clone.system.activities.get(a.id);
  return copy?.item===clone && copy.actor===a.actor && !clone.effects.size && !copy.effects?.length &&
    !isScripted(clone,copy) ? copy : null;
}

// Flags on a player's Actor are not proof of casting. Only the original
// GM's live receipt can authorize deletion. An unfamiliar or edited effect
// stays in place for adjudication, including after a client reload.
function receipt(actor,e,ctx) {
  const r=issued.get(e);
  if (!r || r.actor!==actor || e.parent!==actor || actor.effects.get(e.id)!==e ||
    ctx && r.game!==ctx.game || r.gm!==r.game.user || !activeGM(r.game) ||
    e.flags?.[ID]?.deathWard!==r.cast || e.origin!==r.origin || e.transfer || e.changes?.length ||
    e.statuses?.size || isScripted(e) || e._stats?.modifiedTime!==r.revision ||
    Object.keys(e.flags??{}).some(k=>![ID,'core','dnd5e'].includes(k)) ||
    e.duration?.startTime!==r.start || e.duration.seconds!==r.duration ||
    !Number.isFinite(r.game.time.worldTime) || r.game.time.worldTime<r.start) return;
  return r;
}
export const knownDeathWard=(actor,e)=>!!receipt(actor,e);
function expired(actor,e,ctx) {
  const r=receipt(actor,e,ctx);
  return !!r && !r.pending && r.game.time.worldTime>=r.start+r.duration;
}

// undefined means no active protection, null requires manual review.
export function deathWard(actor,ctx) {
  const list=wards(actor).filter(e=>!expired(actor,e,ctx));
  if (!list.length) return;
  const e=list[0], r=receipt(actor,e,ctx);
  return list.length===1 && !nativeForm(actor) && r && !r.pending ? e : null;
}
export function hasDeathWard(actor,ctx) {
  return !!nativeForm(actor) || wards(actor).some(e=>deleting.has(e) || !expired(actor,e,ctx));
}

async function remove(actor,e,guard) {
  guard();
  if (actor.effects.get(e.id)!==e) fail();
  const removed=await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
  guard();
  if (removed?.length!==1 || removed[0]!==e || actor.effects.has(e.id)) fail();
  issued.delete(e);
}

// Duration is checked at every use even when no canvas was available at
// expiry. Clean up only our own, unchanged effects on the active scene.
export function installWardExpiry({hooks,getContext,warn}) {
  const expire=()=>{
    const ctx=getContext(),{game,canvas}=ctx;
    if (!canvas?.ready || !activeGM(game) || !game.socket?.connected) return;
    for (const token of canvas.tokens.placeables) {
      const actor=token.document.actor;
      if (token.isPreview || !actor) continue;
      for (const e of actor.effects.values()) {
        if (deleting.has(e) || !expired(actor,e,ctx)) continue;
        deleting.add(e);
        void remove(actor,e,()=>{
          if (getContext().game!==game || !activeGM(game) || !game.socket?.connected) fail();
        }).catch(()=>warn('请核对防死结界是否已到期')).finally(()=>deleting.delete(e));
      }
    }
  };
  hooks.on('updateWorldTime',expire);
  hooks.on('canvasReady',expire);
}

// Reserve before the HP write. Even a concurrent hit or a missing deletion
// receipt cannot use the same effect twice. Uncertainty requires GM review.
export function reserveDeathWard(ctx,actor,e,guard) {
  guard();
  if (!e || deathWard(actor,ctx)!==e) fail();
  const r=issued.get(e);
  r.pending=true;
  return async()=>{
    guard();
    if (receipt(actor,e,ctx)!==r || !active(e) || nativeForm(actor)) fail();
    await remove(actor,e,guard);
    if (deathWard(actor,ctx)!==undefined) fail();
  };
}

export async function grantDeathWard(ctx,cast,entry,guard) {
  const {actor}=entry, {spell}=cast, item=spell.item;
  const duration=spell.when.rounds*6;
  const validate=()=>{
    guard();
    if (!activeGM(ctx.game) || !Number.isFinite(ctx.game.time.worldTime) ||
      duration!==(spell.meta?.split('+').includes('extended-spell')?seconds*2:seconds) || !item.uuid || !cast.id ||
      item.actor!==cast.turn.actor || item.actor.items.get(item.id)!==item ||
      !deathWardActivity(ctx,item.system.activities.get(spell.activity.id)) ||
      !(actor.system.attributes.hp.value>0) || actor.statuses?.has('dead') || hasDeathWard(actor,ctx)) fail();
  };
  validate();
  for (const e of wards(actor)) {
    if (!expired(actor,e,ctx)) fail();
    await remove(actor,e,guard);
    validate();
  }
  const now=ctx.game.time.worldTime;
  const [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[{
    name:'防死结界',img:item.img,origin:item.uuid,disabled:false,transfer:false,changes:[],statuses:[],
    duration:{seconds:duration,startTime:now},flags:{[ID]:{deathWard:cast.id}}
  }]);
  guard();
  if (!effect?.id || actor.effects.get(effect.id)!==effect || effect.flags?.[ID]?.deathWard!==cast.id) fail();
  issued.set(effect,{actor,cast:cast.id,origin:item.uuid,start:now,duration,game:ctx.game,gm:ctx.game.user,
    revision:effect._stats?.modifiedTime});
  if (deathWard(actor,ctx)!==effect) fail();
  return '防死结界 · '+duration/3600+' 小时';
}
