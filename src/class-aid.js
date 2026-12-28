import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { nativeForm } from './class-features.js';
import { activeGM, spellRestriction } from './combat-resources.js';

const seconds=8*3600, hpKey='system.attributes.hp.tempmax';
const fail=()=>{throw Error('援助术的来源、上限或当前生命已变化，请 GM 核对');};
const raw=a=>a?._source??a?.item?._source?.system?.activities?.[a.id]??a;
const standard=a=>a && !a.isRider && !a.uses?.max && !a.requiresConcentration && a.requiresSpellSlot &&
  a.consumption?.spellSlot && !resourceIndices(a).length && !a.consumption.scaling?.allowed &&
  a.activation?.type==='action' && (a.activation.value??1)===1 && !a.activation.condition &&
  a.duration?.units==='hour' && Number(a.duration.value)===8 && a.range?.units==='ft' &&
  Number(a.range.value)===30 && !a.range.special && !a.target?.template?.type &&
  a.target?.affects?.type==='creature' && Number(a.target.affects.count)===3 && !a.target.affects.special;

// The old card uses a utility + hidden healing pair. Only accept the
// audited, inactive declaration. Never use its actor-update macro or run
// the healing activity, which would grant the same HP a second time.
export function aidActivity(ctx,a) {
  const item=a?.item,s=item?.system,f=item?.flags;
  if (item?.type!=='spell' || s.identifier!=='aid' || s.source?.rules!=='2014' ||
    s.level!==2 || s.school!=='abj' || s.uses?.max || a.type!=='utility' || !standard(a) ||
    a.roll?.formula || a.formula || !['vocal','somatic','material'].every(k=>s.properties?.has(k)) ||
    f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k])) return;
  if (s.activities.size===1 && !a.effects?.length && !item.effects?.size && !isScripted(item,a)) return a;
  const h=[...s.activities.values()].find(v=>v.type==='heal'), heal=h?.healing;
  const link=a.effects?.[0],e=link && (link.effect??item.effects?.get(link._id)),c=e?.changes?.[0];
  // FVTT's schema strips both undeclared midiProperties objects when
  // loading the pack without that module. A partial or modified link fails.
  const trigger=a.midiProperties??raw(a)?.midiProperties, hidden=h?.midiProperties??raw(h)?.midiProperties;
  if (!ctx.game.modules || legacyActive(ctx.game) || ctx.game.modules.get('dae')?.active ||
    s.activities.size!==2 || !standard(h) || h.effects?.length || heal?.types?.size!==1 || !heal.types.has('healing') ||
    !heal.custom?.enabled || inertTag(heal.custom.formula)!=='4c5fc966' || heal.bonus || heal.scaling?.mode ||
    s.source.book!=='PHB' || s.source.custom!=='PHB pg. 211' || isScripted(item,a,{allowTrigger:'治疗'}) ||
    (trigger || hidden) && (trigger?.triggeredActivityId!=='治疗' || hidden?.automationOnly!==true) ||
    [h,raw(h)].some(v=>isScripted(item,{macroData:v.macroData,otherActivityId:v.otherActivityId,
      useConditionText:v.useConditionText,midiProperties:{...v.midiProperties,automationOnly:false}})) ||
    a.effects?.length!==1 || item.effects?.size!==1 || link.onSave || link.level?.min || link.level?.max ||
    !e || e.transfer || e.disabled || e.statuses?.size || isScripted(e) || e.flags?.ActiveAuras?.isAura ||
    e.flags?.dae?.macro?.command || e.flags?.dae?.specialDuration?.length || e.flags?.dae?.enableCondition ||
    e.flags?.dae?.disableCondition || e.flags?.['dfreds-convenient-effects']?.subEffects?.length ||
    e.duration?.seconds!==seconds || e.changes?.length!==1 || c.priority!==20 ||
    c.key!=='macro.actorUpdate' || c.mode!==0 || inertTag(c.value)!=='c5d17781' || typeof item.clone!=='function') return;
  const key='system.activities.'+a.id;
  const clean=item.clone({effects:[],[key+'.effects']:[],[key+'.-=midiProperties']:null,
    ['system.activities.-='+h.id]:null,'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const copy=clean.system.activities.get(a.id);
  if (copy?.item===clean && copy.actor===a.actor && !copy.effects?.length && !clean.effects?.size &&
    clean.system.activities.size===1 && standard(copy) && !isScripted(clean,copy)) return copy;
}

const issued=new WeakMap(), busy=new WeakSet();
const info=e=>e?.flags?.[ID]?.aid;
const amount=spell=>5*(spell.cost.level-1);
const grants=actor=>[...actor.effects.values()].filter(info);
export const aidIncrease=(actor,spell)=>Math.max(0,amount(spell)-(info(grants(actor)[0])?.amount??0));

// The receipt lives on the issuing GM only. An edited effect or a copied
// flag can never authorize an automatic deduction from the current HP.
function receipt(ctx,actor,e,r=issued.get(e)) {
  const c=e?.changes?.[0], a=info(e);
  if (r && r.actor===actor && actor.effects.get(e.id)===e && e.parent===actor && r.game===ctx.game &&
    r.gm===ctx.game.user && r.revision===e._stats?.modifiedTime && !e.disabled && !e.isSuppressed &&
    !e.transfer && !e.statuses?.size && !isScripted(e) && a?.cast===r.best.cast && a.amount===r.best.amount &&
    Object.keys(e.flags).every(k=>[ID,'core','dnd5e'].includes(k)) &&
    e.origin===r.best.origin && e.duration?.startTime===r.best.start && e.duration.seconds===r.best.duration &&
    e.changes?.length===1 && c.key===hpKey && c.mode===2 && Number(c.value)===a.amount) return r;
}

function health(actor) {
  const hp=actor.system.attributes?.hp;
  for (const e of actor.appliedEffects??actor.effects.values()) if (!e.disabled && !e.isSuppressed &&
    e.changes?.some(c=>c.key==='system.attributes.hp.value' || c.key===hpKey && c.mode!==2)) return;
  if (!nativeForm(actor) && Number.isSafeInteger(hp?.value) && Number.isSafeInteger(hp.effectiveMax) &&
    hp.effectiveMax===hp.max+(hp.tempmax??0) && hp.effectiveMax>0 && hp.value>=0 && hp.value<=hp.effectiveMax) return hp;
}
export function aidReason(ctx,actor) {
  const now=ctx.game.time?.worldTime, hp=health(actor);
  if (!hp || busy.has(actor) || !Number.isFinite(now) || actor.statuses?.has('dead') ||
    actor.system.attributes.death?.failure>=3 || ctx.game.combat?.turns?.some(c=>c.defeated && c.actor===actor) ||
    spellRestriction(actor,ctx.game.combat,'noHealing') ||
    (actor._source?.system?.attributes?.hp?.value??hp.value)!==hp.value) return '请核对生命状态、变形或生命上限';
  for (const e of actor.allApplicableEffects?.()??actor.effects.values()) {
    if (info(e) || e.disabled || e.isSuppressed) continue;
    if (e.sourceItem?.system?.identifier==='aid' || /^(救助术|援助术|援助術|aid)(\s|$)/i.test(e.name))
      return '已有外部援助术，请 GM 核对';
  }
  const list=grants(actor), r=receipt(ctx,actor,list[0]);
  if (list.length && (list.length!==1 || !r || now<r.best.start || now>=r.best.start+r.best.duration))
    return '援助术的旧效果或到期回执需要 GM 核对';
}

// One ADD effect per actor, with at most one live grant per slot level.
// A longer weak cast resumes when the stronger cast ends. Recasting at the
// same strength never heals. Change current HP before lowering the ceiling
// and after raising it so native prepareHitPoints cannot clamp away HP twice.
async function adjust(ctx,actor,e,list,guard) {
  const {game}=ctx, now=game.time.worldTime, before=health(actor);
  const live=list.filter(g=>g.start+g.duration>now)
    .sort((a,b)=>b.amount-a.amount || b.start+b.duration-a.start-a.duration)
    .filter((g,i,all)=>!i || g.amount!==all[i-1].amount);
  const best=live[0], delta=(best?.amount??0)-(info(e)?.amount??0);
  const previous=receipt(ctx,actor,e);
  if (!before || busy.has(actor) || before.effectiveMax+delta<=0 || e && !previous) fail();
  const max=before.effectiveMax, value=before.value, next=Math.max(0,value+delta);
  const check=(expected,ceiling)=>{
    guard();
    const hp=health(actor);
    if (!activeGM(game) || !game.socket?.connected || hp?.value!==expected || hp.effectiveMax!==ceiling) fail();
  };
  // dnd5e uses isAdvancement for maximum-HP adjustments. This is neither
  // damage nor healing, and cannot spend temporary HP or trigger a save.
  const write=()=>actor.update({'system.attributes.hp.value':next},{isAdvancement:true,dnd5e:{concentrationCheck:false}});
  check(value,max);
  busy.add(actor);
  try {
    if (e) issued.delete(e); // ambiguous acknowledgements must never retry
    if (delta<0 && next!==value) {
      await write();
      check(next,max);
      if (!receipt(ctx,actor,e,previous)) fail();
    }
    if (!best) {
      const removed=await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
      if (removed?.length!==1 || removed[0]!==e || actor.effects.has(e.id)) fail();
    } else {
      const {origin,start,duration,amount,cast}=best;
      const data={origin,changes:[{key:hpKey,mode:2,value:String(amount),priority:20}],
        duration:{startTime:start,seconds:duration},flags:{[ID]:{aid:{cast,amount}}}};
      if (e) await e.update(data);
      else [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{...data,name:'援助术',
        img:best.img,transfer:false,disabled:false,statuses:[]}]);
      if (!e?.id || grants(actor).length!==1) fail();
    }
    check(Math.min(value,next),max+delta);
    if (delta>0) {await write();check(next,max+delta);}
    if (delta<0 && actor.updateBloodied) {await actor.updateBloodied({});check(next,max+delta);}
    if (best) {
      issued.set(e,{actor,game,gm:game.user,best,live,revision:e._stats?.modifiedTime});
      if (!receipt(ctx,actor,e)) fail();
    }
    return delta;
  } finally {busy.delete(actor);}
}

export async function grantAid(ctx,cast,{actor},guard) {
  const {spell,id}=cast, {item}=spell;
  const start=ctx.game.time.worldTime,duration=spell.when.rounds*6;
  guard();
  if (!activeGM(ctx.game) || !id || !item.uuid || item.actor!==cast.turn.actor || item.actor.items.get(item.id)!==item ||
    duration!==(spell.meta?.split('+').includes('extended-spell')?seconds*2:seconds) || !Number.isInteger(spell.cost.level) ||
    spell.cost.level<2 || spell.cost.level>9 || !aidActivity(ctx,item.system.activities.get(spell.activity.id)) ||
    aidReason(ctx,actor)) fail();
  const [e]=grants(actor), list=receipt(ctx,actor,e)?.live??[];
  const grant={cast:id,origin:item.uuid,img:item.img,start,duration,amount:amount(spell)};
  const delta=await adjust(ctx,actor,e,[...list,grant],guard);
  return '援助术 · '+(delta?'当前生命与上限 +'+delta:'同名不叠加')+' · '+duration/3600+' 小时';
}

export function installAidExpiry({hooks,getContext,warn},endFocus) {
  const warned=new WeakSet();
  const changed=e=>{
    if (!issued.delete(e) || !activeGM(getContext().game)) return;
    warned.add(e);
    warn('援助术已在其他入口修改或移除，请 GM 核对当前生命和上限');
  };
  hooks.on('updateActiveEffect',changed);
  hooks.on('deleteActiveEffect',changed);
  const expire=()=>{
    const {game,canvas}=getContext();
    if (!canvas?.ready || !activeGM(game) || !game.socket?.connected || !Number.isFinite(game.time.worldTime)) return;
    for (const token of canvas.tokens.placeables) {
      const actor=token.document.actor;
      if (token.isPreview || !actor || busy.has(actor)) continue;
      for (const e of grants(actor)) {
        if (game.time.worldTime<e.duration?.startTime+e.duration?.seconds || warned.has(e)) continue;
        const guard=()=>{
          if (getContext().game!==game || getContext().canvas!==canvas || !activeGM(game) || !game.socket?.connected ||
            canvas.tokens.get(token.id)!==token || token.document.actor!==actor) fail();
        };
        const run=async()=>{
          const r=receipt({game},actor,e);
          if (!r || grants(actor).length!==1 || game.time.worldTime<r.best.start+r.best.duration) fail();
          await adjust({game},actor,e,r.live,guard);
          if (actor.system.attributes.hp.value===0) for (const f of [...actor.concentration?.effects??[]]) {
            guard();await endFocus(actor,f.id);
          }
        };
        void run().catch(()=>{
          if (!warned.has(e)) warn('援助术到期，生命上限或来源需要 GM 核对');
          warned.add(e);
        });
      }
    }
  };
  for (const event of ['updateWorldTime','canvasReady','userConnected','reconnect']) hooks.on(event,expire);
}
