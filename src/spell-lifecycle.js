import {attachedIds} from './spell-themes.js';
import {chained} from './combat-compat.js';
import {libraryIdentity,onCaster,spellLibrary} from './spell-library.js';
import {featureArt} from './class-performances.js';
import {combatNatureSpellId} from './vfx-combat-nature-spells.js';
import {utilitySpellId} from './vfx-utility-spells.js';
import {wardSupportSpellId} from './vfx-ward-support-spells.js';
import {summoningSpellId} from './vfx-summoning-spells.js';
import {mentalSpellId} from './vfx-mental-spells.js';
import {divinationSpellId} from './vfx-divination-spells.js';
// Native spell lifetime observation and narrowly scoped MeasuredTemplate cleanup.
// The only writer is the client which actually ran this exact local activity use.
// Chat broadcasts, a matching item/activity, names and time proximity never grant
// write authority. No custom socket, rule effect, concentration or flag is written.
const finite = Number.isFinite;
const values = collection => collection?.values ? [...collection.values()] : Array.isArray(collection) ? collection : [];
export const documentUserId = value => typeof value === 'string' ? value : value?.id;
export const castKey = message => message?.id ? `message:${message.flags?.dnd5e?.originatingMessage ?? message.id}` : null;
export const templateUuid = template => template?.uuid ?? (template?.parent?.id && template?.id ? `Scene.${template.parent.id}.MeasuredTemplate.${template.id}` : null);
// Public presentation edge only. A flag on a broadcast template cannot
// grant ownership, a completion signal or permission to delete a document.
export const templateCast = template => template?.flags?.['fvtt-browser-3d']?.nativeCast;
const normalizedIdentifier = item => String(item?.system?.identifier ?? '').replace(/^-/, '');
const liveView = view => view && !view.closed && !view.failed && !view.windowControls?.collapsed && globalThis.document?.hidden !== true;
const canReadActor = (actor, user) => !!actor && !!user && (user.isGM === true || actor.testUserPermission?.(user, 'OWNER') === true);
// 重新投影后身份或覆盖变化必须撤回旧表现；同一规范身份改名不会重播。
const defensiveSelfSpells = new Set(['shield', 'mage-armor', 'shield-of-faith', 'blade-ward', 'stoneskin']);
const wornSpells = new Set(['shield','mage-armor','haste','shield-of-faith','bless',...attachedIds,...spellLibrary.keys()]);
const identityAwareRoutes = new Map([
  ['charm-person',['charm','rune']], ['charm-monster',['charm','rune']], ['cause-fear',['fear','veil']],
  ['bless', ['bless', 'aura']], ['aid', ['heal', 'aura']],
  ['guidance', ['bless', 'aura']], ['heroism', ['bless', 'aura']],
  ['sanctuary', ['protection', 'aura']], ['detect-magic', ['divination', 'rune']],
  ['haste', ['bless', 'aura']], ['bane', ['charm', 'aura']],
  ['witch-bolt', ['lightning', 'tether']], ['vampiric-touch', ['necrotic', 'contact']]
]);
const hasIdentityAwareRoute = event => {
  if (libraryIdentity(event)) return true;
  const route = typeof event.spellId === 'string' && identityAwareRoutes.get(event.spellId);
  return attachedIds.includes(event.spellId) || !!combatNatureSpellId(event) || !!utilitySpellId(event) || !!wardSupportSpellId(event) || !!summoningSpellId(event) || !!mentalSpellId(event) || !!divinationSpellId(event) || !!route && event.effect === route[0] && event.visualVariant === route[1];
};
const sameAppearance = (before, after) => before.effect === after.effect
  && before.spellId === after.spellId && before.spellMode === after.spellMode && before.featureId === after.featureId && before.visualVariant === after.visualVariant
  && (!defensiveSelfSpells.has(before.spellId) || (before.selfTarget === after.selfTarget
    && before.sourceKey === after.sourceKey
    && JSON.stringify(before.targetKeys ?? []) === JSON.stringify(after.targetKeys ?? [])))
  // 显式列出的目标接触依赖公开身份；同坐标替换也要静默重建，不能保留旧目标键。
  && (!hasIdentityAwareRoute(before) || (before.sourceKey === after.sourceKey
    && JSON.stringify(before.targetKeys ?? []) === JSON.stringify(after.targetKeys ?? [])));
const lateAreaRoutes = new Map([
  ['sleep',['charm','veil']], ['slow',['arcane','rune']], ['confusion',['charm','rune']],
  ['calm-emotions',['charm','veil']], ['fear',['fear','cone']],
  ['web',['summon','vines']], ['black-tentacles',['summon','vortex']],
  ['stinking-cloud',['summon','swarm']], ['fog-cloud',['cloud','swarm']],
  ['cloudkill',['cloud','swarm']], ['insect-plague',['cloud','swarm']],
  ['grease',['mark','ground']], ['sleet-storm',['cloud','storm']],
  ['darkness',['illusion','veil']], ['silence',['illusion','veil']], ['hypnotic-pattern',['illusion','rune']]
]);

// Use prepared dnd5e duration data, never descriptions or a shared VFX profile.
export function nativeSpellDuration(activity, ctx) {
  const duration = activity?.duration;
  if (!duration || typeof duration.units !== 'string') return {mode:'unknown'};
  if (duration.units === 'inst') return {mode:'instant'};
  let data;
  try { data = duration.getEffectData?.(); } catch { return {mode:'unknown'}; }
  // This fallback matches the public scalar units; strings/formulae are not guessed.
  if (!data && finite(duration.value)) {
    const scalar = {minute:60, hour:3600, day:86400, month:2592000, year:31536000}[duration.units];
    if (scalar) data = {seconds:duration.value * scalar};
    else if (duration.units === 'round') data = {rounds:duration.value};
    else if (duration.units === 'turn') data = {turns:duration.value};
  }
  const worldTime = ctx.game.time?.worldTime;
  if (finite(data?.seconds) && data.seconds > 0 && finite(worldTime))
    return {mode:'persistent', clock:'world', start:worldTime, seconds:data.seconds};
  const combat = ctx.game.combat;
  const order = values(combat?.turns).map(turn => turn.id);
  if ((finite(data?.rounds) && data.rounds > 0 || finite(data?.turns) && data.turns > 0)
      && combat?.id && combat.started === true && finite(combat.round) && finite(combat.turn)
      && order.length && order.every(id => typeof id === 'string')) {
    return {mode:'persistent', clock:'combat', combatId:combat.id, round:combat.round, turn:combat.turn,
      rounds:data.rounds ?? 0, turns:data.turns ?? 0, order};
  }
  return {mode:'unknown'};
}

export class NativeSpellLifetimes {
  constructor({getContext, getView, projectMessage, projectTemplate, onError=()=>{}, onNotice=()=>{}, maxCasts=128}) {
    Object.assign(this,{getContext,getView,projectMessage,projectTemplate,onError,onNotice,maxCasts});
    this.casts = new Map(); this.deletedTemplates = new Set(); this.retiredKeys = new Set(); this.pendingUses = new Map(); this.localUseKeys=new Set(); this.disposed = false;
  }
  source(record, ctx, snapshot) {
    if (ctx.game.socket?.connected === false || !ctx.canvas?.ready || snapshot?.key !== record.event.sceneKey
      || ctx.canvas.scene?.id !== record.sceneId || !snapshot.tokens.some(t => t.key === record.event.sourceKey)) return null;
    const token = values(ctx.canvas.scene.tokens).find(t => t.id === record.tokenId);
    // Check access BEFORE items/effects or private actor fields are consulted.
    const actor = token?.actor;
    if (!canReadActor(actor,ctx.game.user) || actor.uuid !== record.actorUuid) return null;
    const item = actor.items?.get(record.itemId), activity = item?.system?.activities?.get(record.activityId);
    if (!item || activity?.uuid !== record.activityUuid || (record.itemUuid && item.uuid !== record.itemUuid)) return null;
    if (record.message.visible === false || record.message.isContentVisible !== true) return null;
    return {token,actor,item,activity};
  }
  notice(record, code, text) {
    if (record.notices.has(code) || !record.writer) return;
    record.notices.add(code); this.onNotice(text);
  }
  observe(message,event,ctx,snapshot,{forPlayback=true}={}) {
    const key = castKey(message);
    if (!key || !event || this.disposed || this.retiredKeys.has(key)) return null;
    let record = this.casts.get(key);
    if (record) { record.message=message; return record; }
    if (this.casts.size >= this.maxCasts) {
      // Drop only finished bookkeeping. Never silently reassign an active cast.
      for (const [id,old] of this.casts) if (old.ended && !old.deleting.size) this.casts.delete(id);
      if (this.casts.size >= this.maxCasts) {
        if (!this.capacityNotified) {this.capacityNotified=true;this.onNotice('持续效果跟踪已达安全上限；新效果仅播放短时演出，原生模板请手动清理。');}
        return null;
      }
    }
    const token = values(ctx.canvas.scene.tokens).find(t => t.id === message.speaker.token), actor=token?.actor;
    if (!canReadActor(actor,ctx.game.user)) return null;
    const item=actor.items?.get(message.flags?.dnd5e?.item?.id);
    const activity=item?.system?.activities?.get(message.flags?.dnd5e?.activity?.id);
    if (!activity || !actor.uuid) return null;
    record={key,message,event,sceneId:ctx.canvas.scene.id,tokenId:token.id,actorUuid:actor.uuid,
      itemId:item.id,itemUuid:item.uuid,activityId:activity.id,activityUuid:activity.uuid,
      authorId:documentUserId(message.author),writer:false,workflowComplete:false,
      lifetime:nativeSpellDuration(activity,ctx),concentrationId:message.flags?.dnd5e?.use?.concentrationId,
      effects:new Map(),templateDependencies:new Map(),templates:new Map(),writableTemplates:new Map(),endingAwait:new Set(),events:new Map(),finished:new Set(),discarded:new Set(),deleting:new Set(),attempted:new Set(),
      notices:new Set(),suspended:new Set(),rejectedVisuals:new Set(),ended:false,view:null};
    this.casts.set(key,record); this.readConcentration(record,actor,ctx);
    this.bindBroadcastTemplates(record,ctx,snapshot);
    // view.update synchronously calls sync before played(). An empty record at
    // that point is still needed for the following template and native result.
    if (forPlayback && liveView(this.getView())) {
      record.pendingPresentation=true;
      queueMicrotask(()=>{
        record.pendingPresentation=false;
        if (!this.disposed && this.casts.get(key)===record) this.retire(record);
      });
    }
    const delayed=this.pendingUses.get(key);
    if (delayed) {
      this.pendingUses.delete(key);
      this.nativeUse(delayed.activity,delayed.config,delayed.results,ctx,snapshot,{duration:delayed.duration});
      if (delayed.completed) this.midi(delayed.config.workflow,ctx,snapshot,{complete:true});
      if (delayed.damageComplete) this.nativeDamage(delayed.results.message,ctx,snapshot);
    }
    return record;
  }
  readConcentration(record,actor,ctx) {
    if (typeof record.concentrationId !== 'string' || !canReadActor(actor,ctx.game.user)) return;
    const effect=actor.effects?.get?.(record.concentrationId);
    if (!effect || effect.parent?.uuid !== actor.uuid || effect.flags?.dnd5e?.activity?.uuid !== record.activityUuid
      || effect.origin !== record.itemUuid || !effect.uuid) return;
    record.effects.set(effect.uuid,{effect,kind:'concentration',combatId:ctx.game.combat?.id});
  }
  // A newly applied ward can be dispelled before its spell duration elapses.
  // Bind only one unambiguous, readable recipient and an exact item/activity
  // origin. This display-only reference grants no template cleanup authority.
  wardCreated(effect,ctx,snapshot) {
    if (!snapshot.environment?.geometryAllowed) return;
    let match;
    for (const r of this.casts.values()) {
      const e=r.event;
      if (r.ended || r.ward || e.area || !(wornSpells.has(e.spellId)||featureArt.has(e.featureId)) || r.lifetime.mode==='instant'
        || !this.source(r,ctx,snapshot)) continue;
      const key=onCaster(e) ? e.sourceKey : e.targetKeys?.length===1 ? e.targetKeys[0] : null;
      const token=snapshot.tokens.find(t=>t.key===key);
      if (!token) continue;
      const actor=values(ctx.canvas.scene.tokens).find(t=>t.id===token.id)?.actor;
      if (!canReadActor(actor,ctx.game.user) || effect?.parent!==actor || !effect.id
        || actor.effects?.get?.(effect.id)!==effect || effect.disabled || effect.id===r.concentrationId) continue;
      if (!effect.origin || (effect.origin!==r.itemUuid && effect.origin!==r.activityUuid)
        || (effect.flags?.dnd5e?.activity?.uuid && effect.flags.dnd5e.activity.uuid!==r.activityUuid)) continue;
      if (match) return;
      match=r;
    }
    if (match) match.ward={effect,combatId:ctx.game.combat?.id};
  }
  decorate(event) {
    const record=this.casts.get(event.castId ?? event.id.split('/template:')[0]);
    if (!record || record.ended) return event;
    const exact=!event.templateId || record.templates.has(event.templateUuid ?? `Scene.${record.sceneId}.MeasuredTemplate.${event.templateId}`);
    // An area cast's source-only cue stays short. A sustained area needs its exact template.
    const persistent=(record.lifetime.mode==='persistent' || record.effects.size>0 || record.externalTemplate===true
      || (record.ward && !event.area && event.spellId===record.event.spellId && event.featureId===record.event.featureId))
      && exact && (!event.area || !!event.templateId);
    return {...event,castId:record.key,...(persistent?{lifecycle:{mode:'persistent',key:event.id}}:{})};
  }
  played(event) {
    const record=this.casts.get(event.castId ?? event.id.split('/template:')[0]);
    if (record) {
      // An early native binding can be observed before the held cast releases.
      // Once the actual visual starts it must await its own finish signal.
      record.pendingPresentation=false;
      record.discarded.delete(event.id);
      record.events.set(event.id,event);
      record.view=this.getView();
    }
  }
  discarded(event) {
    const record=this.casts.get(event?.castId ?? event?.id?.split('/template:')[0]);
    if (record) {
      record.pendingPresentation=false;record.events.set(event.id,event);record.discarded.add(event.id);
      record.suspended.add(event.id);record.rejectedVisuals.add(event.id);
      this.retire(record);
    }
  }
  bindTemplate(record,template,ctx,snapshot,{grant=false}={}) {
    const uuid=templateUuid(template);
    // Once locally authoritative, broadcast references cannot update either
    // the visual binding or its controlling effects. Only this same local
    // workflow may finish its native bindings, and these lock at RollComplete.
    if (record.writer && (!grant || record.authorityLocked)) return false;
    const tag=templateCast(template);
    if (!uuid || this.deletedTemplates.has(uuid) || !snapshot.environment?.geometryAllowed
      || tag!=null && ('message:'+tag!==record.key || template.flags?.dnd5e?.item!==record.itemUuid)
      || template.parent?.id!==record.sceneId || template.hidden
      || documentUserId(template.author ?? template.user)!==record.authorId
      || template.flags?.dnd5e?.origin!==record.activityUuid
      || (template.flags?.dnd5e?.item && template.flags.dnd5e.item!==record.itemUuid)) return false;
    record.templates.set(uuid,template);
    if (grant && !record.writableTemplates.has(uuid)) record.writableTemplates.set(uuid,template);
    const source=this.source(record,ctx,snapshot);
    if (!source) return false;
    // dependentOn is an exact native edge. Search ONLY the already-authorized caster's effects.
    const dependency=template.flags?.dnd5e?.dependentOn;
    if (typeof dependency==='string') {
      const effect=values(source.actor.effects).find(effect=>effect.uuid===dependency);
      if (effect?.parent?.uuid===source.actor.uuid) {
        if(!record.effects.has(dependency))record.effects.set(dependency,{effect,kind:'dependency',combatId:ctx.game.combat?.id});
        if(!record.templateDependencies.has(uuid))record.templateDependencies.set(uuid,dependency);
      }
    }
    if (record.lifetime.mode==='unknown' && !record.effects.size && normalizedIdentifier(source.item)==='manifest-mind') {
      record.externalTemplate=true;
      this.notice(record,'external-template','神识显现将随本次原生模板持续显示；此能力没有可核实的自动结束信号，收回时请在原生界面删除该模板。');
    }
    return true;
  }
  nativeUse(activity,config,results,ctx,snapshot,{duration}={}) {
    const message=results?.message,key=castKey(message);
    // dnd5e pushes each drawPreview result, which can itself be the array
    // returned by createEmbeddedDocuments. Midi flattens it only AFTER this hook.
    const templates=Array.isArray(results?.templates) ? results.templates.flat() : [];
    if (this.localUseKeys.has(key)) return this.casts.get(key)??null;
    if(documentUserId(message?.author)===ctx.game.user?.id) {
      // Provisional reader state may have ended before the real local use
      // finishes. Only a never-authorized local result may replace that state.
      const provisional=this.casts.get(key);
      if(provisional?.ended && !provisional.writer) {
        for(const event of provisional.events.values())this.getView()?.endCombatEffect?.(event.id,'native-binding-refined',{immediate:true});
        this.casts.delete(key);
      }
      this.retiredKeys.delete(key);
    }
    const record=this.casts.get(castKey(message)) ?? this.observe(message,this.projectMessage(message,ctx,snapshot,{midiAttack:true,midiDamage:true}),ctx,snapshot,{forPlayback:false});
    if (!record) {this.deferUse(activity,config,results,ctx,snapshot);return null;}
    if (activity?.uuid!==record.activityUuid || record.authorId!==ctx.game.user?.id
      || !this.source(record,ctx,snapshot)) return null;
    // This method is invoked ONLY from the local postUseActivity hook, never chat broadcasts.
    if (record.writer) return record;
    record.writer=true; record.usageMessage=message;
    // Native attacks/damage are child roll cards. Keep the evaluated card
    // for re-projection, not the usage message that preceded the roll.
    if (!record.event.attack && !record.event.damageOnly) record.message=message;
    this.localUseKeys.add(key);if(this.localUseKeys.size>512)this.localUseKeys.delete(this.localUseKeys.values().next().value);
    // A provisional broadcast association is presentation-only. The native
    // use result replaces it before any lifecycle control or delete grant.
    const exact=new Set(templates.map(templateUuid));
    for (const event of record.events.values()) if (event.templateId && !exact.has(event.templateUuid))
      this.getView()?.endCombatEffect?.(event.id,'native-binding-refined',{immediate:true});
    record.templates.clear();record.effects.clear();record.templateDependencies.clear();
    record.concentrationId=results.message.flags?.dnd5e?.use?.concentrationId;
    const next=duration ?? nativeSpellDuration(activity,ctx);
    // This local completion is an actual native-use observation. Remote chat
    // arrival time is never treated as a trustworthy spell start timestamp.
    record.lifetime=next;record.externalTemplate=false;
    record.nativeWorkflow=config?.workflow;
    const actor=this.source(record,ctx,snapshot).actor;
    this.readConcentration(record,actor,ctx);
    for (const template of templates) this.bindTemplate(record,template,ctx,snapshot,{grant:true});
    if (!config?.workflow) {
      record.authorityLocked=true;
      // A native use has no RollComplete. The local 5.2.5 result contains
      // updates and the actual placed documents. Never treat postUse as
      // confirmation of a later attack, damage roll or manual save.
      const exact=config?.create?.measuredTemplate===true && results.updates && message.flags?.dnd5e?.messageType==='usage'
        && message.flags.dnd5e.activity?.uuid===record.activityUuid && message.flags.dnd5e.item?.uuid===record.itemUuid
        && activity.actor===actor && activity.item?.uuid===record.itemUuid && !config.cause
        && !chained(activity)
        && templates.length>0 && record.writableTemplates.size===templates.length &&
        templates.every(t=>t.flags?.dnd5e?.item===record.itemUuid && ctx.canvas.scene.templates?.get?.(t.id)===t);
      record.nativeResult=!!exact;
      record.workflowComplete=!!exact && (next.mode==='persistent' || record.effects.size>0 ||
        activity.type==='utility' && !activity.effects?.length && !activity.effects?.size);
      const waitRoll=exact && !record.workflowComplete && config.subsequentActions!==false &&
        ['damage','heal'].includes(activity.type);
      record.cleanupUnsupported=!record.workflowComplete && !waitRoll;
      if (record.cleanupUnsupported && record.writableTemplates.size)
        this.notice(record,'workflow-unconfirmed','尚未取得本次法术的完整结算完成信号；三维会按原生持续时间结束，但模板将交由原生规则或手动清理。');
    }
    if (record.lifetime.mode==='unknown' && !record.effects.size && !record.externalTemplate && !record.ward)
      this.notice(record,'unknown','此能力没有可核实的原生持续时间或结束关联，暂只播放短时演出；不会自动删除未确定归属的模板。');
    if(typeof record.concentrationId==='string' && !actor.effects?.get?.(record.concentrationId))
      this.end(record,'native-concentration-ended',ctx,snapshot,{nativeDeletion:true});
    this.refreshVisuals(record,ctx,snapshot);
    this.cleanup(record,ctx,snapshot);this.retire(record);
    return record;
  }
  deferUse(activity,config,results,ctx,snapshot) {
    const message=results?.message,key=castKey(message);
    if (!key || this.retiredKeys.has(key) || this.pendingUses.has(key) || !ctx.canvas?.ready || ctx.game.socket?.connected===false
      || documentUserId(message.author)!==ctx.game.user?.id || message.visible===false || message.isContentVisible!==true
      || message.speaker?.scene!==ctx.canvas.scene?.id || !snapshot.tokens.some(t=>t.id===message.speaker.token)) return;
    const actor=values(ctx.canvas.scene.tokens).find(token=>token.id===message.speaker.token)?.actor;
    if (!canReadActor(actor,ctx.game.user)) return;
    const item=actor.items?.get(message.flags?.dnd5e?.item?.id);
    if (!actor.uuid || !item || item.system?.activities?.get(message.flags?.dnd5e?.activity?.id)?.uuid!==activity?.uuid) return;
    this.pendingUses.set(key,{activity,config:{workflow:config?.workflow,create:{measuredTemplate:config?.create?.measuredTemplate},
      subsequentActions:config?.subsequentActions,cause:!!config?.cause},results:{message,updates:!!results.updates,templates:[...(results.templates??[])]},
      duration:nativeSpellDuration(activity,ctx),actorUuid:actor.uuid,completed:false});
    while(this.pendingUses.size>this.maxCasts)this.pendingUses.delete(this.pendingUses.keys().next().value);
  }
  nativeDamage(message,ctx,snapshot) {
    const key=castKey(message), record=this.casts.get(key);
    const delayed=this.pendingUses.get(key);
    if (!record && delayed?.results.message===message && !delayed.config.workflow) delayed.damageComplete=true;
    if (!record?.nativeResult || record.usageMessage!==message || record.nativeWorkflow ||
      record.aborted || record.cleanupUnsupported || record.workflowComplete) return;
    record.workflowComplete=true;
    this.cleanup(record,ctx,snapshot);this.retire(record);
  }
  withdraw(id,ended) {
    const key='message:'+id;
    this.pendingUses.delete(key);
    this.retiredKeys.add(key);
    if(this.retiredKeys.size>512)this.retiredKeys.delete(this.retiredKeys.values().next().value);
    for(const record of this.casts.values()) if(record.key===key || record.message.id===id) {
      record.aborted=true;record.writer=false;record.ended=true;
      this.casts.delete(record.key);
      for(const event of record.events.values()) if(!ended?.has(event.id))
        this.getView()?.endCombatEffect?.(event.id,'native-card-withdrawn',{immediate:true});
    }
  }
  midi(workflow,ctx,snapshot,{complete=false}={}) {
    const key=castKey(workflow?.chatCard),record=this.casts.get(key);
    const delayed=this.pendingUses.get(key);
    if (!record && delayed && complete && delayed.config.workflow===workflow
      && workflow.actor?.uuid===delayed.actorUuid && workflow.activity?.uuid===delayed.activity.uuid
      && documentUserId(workflow.chatCard?.author)===ctx.game.user?.id) delayed.completed=true;
    // A known local workflow can finish while the canvas is elsewhere. Retain
    // only that completion fact; spatial reads and deletes still require source().
    if (complete && record?.writer && record.nativeWorkflow===workflow && !record.aborted
      && workflow.activity?.uuid===record.activityUuid && workflow.actor?.uuid===record.actorUuid
      && documentUserId(workflow.chatCard?.author)===record.authorId) record.workflowComplete=true;
    if (!record || workflow.activity?.uuid!==record.activityUuid || !this.source(record,ctx,snapshot)
      || workflow.actor?.uuid!==record.actorUuid || documentUserId(workflow.chatCard?.author)!==record.authorId) {
      if(complete && record?.writer && record.nativeWorkflow===workflow)record.authorityLocked=true;
      return null;
    }
    if (record.writer && record.nativeWorkflow!==workflow) return null;
    const refs=Array.isArray(workflow.templateUuids)?workflow.templateUuids:[];
    for (const template of values(ctx.canvas.scene.templates)) if (refs.includes(templateUuid(template))) this.bindTemplate(record,template,ctx,snapshot,{grant:record.writer && record.nativeWorkflow===workflow});
    // Midi's workflow is local, but cannot acquire writer authority absent the native use hook.
    if (complete && record.writer && record.nativeWorkflow===workflow && !record.aborted) record.workflowComplete=true;
    if(complete && record.writer && record.nativeWorkflow===workflow) {
      record.authorityLocked=true;
      if(record.effects.size && !this.controllingEffects(record).length)
        this.notice(record,'split-lifecycle','本次多个模板的原生结束来源不同，暂不批量推断结束或删除；各模板仍跟随原生删除收回。');
    }
    this.refreshVisuals(record,ctx,snapshot); this.cleanup(record,ctx,snapshot); return record;
  }
  abort(workflow) {
    const key=castKey(workflow?.chatCard),pending=this.pendingUses.get(key);
    if(pending?.config.workflow===workflow){this.pendingUses.delete(key);this.retiredKeys.add(key);}
    const record=this.casts.get(key);
    if (!record || record.nativeWorkflow!==workflow) return;
    record.aborted=true; record.writer=false; record.ended=true;
    for (const event of record.events.values()) this.getView()?.endCombatEffect?.(event.id,'workflow-aborted',{immediate:true});
  }
  bindBroadcastTemplates(record,ctx,snapshot) {
    if (record.writer) return;
    if (!this.source(record,ctx,snapshot)) return;
    const flags=record.message.flags?.['midi-qol'];
    const refs=flags?.templateUuids ?? (flags?.templateUuid?[flags.templateUuid]:[]);
    for (const template of values(ctx.canvas.scene.templates)) {
      const dependency=template.hidden ? null : template.flags?.dnd5e?.dependentOn;
      if (templateCast(template)!=null && 'message:'+templateCast(template)===record.key ||
        Array.isArray(refs) && refs.includes(templateUuid(template)) || dependency && record.effects.has(dependency))
        this.bindTemplate(record,template,ctx,snapshot);
    }
  }
  templateObserved(template,ctx,snapshot) {
    for (const record of this.casts.values()) this.bindBroadcastTemplates(record,ctx,snapshot);
  }
  chatUpdated(message,ctx,snapshot) {
    const record=this.casts.get(castKey(message)); if (!record) return;
    // A later saving throw or damage card may point back to the usage card.
    // It cannot replace the exact document that authorized the area.
    if (record.event.area && record.message.id!==message.id) return;
    record.message=message;this.bindBroadcastTemplates(record,ctx,snapshot);this.sync(ctx,snapshot);
  }
  templateRefs(key) { return [...(this.casts.get(key)?.templates.keys()??[])]; }
  // Midi may add the glyph's dependency after the template is drawn without
  // publishing template UUIDs on the card. A viewer can follow an already
  // matched glyph's own effect, never acquire a write grant from that edge.
  followGlyph(key,template,ctx,snapshot) {
    const record=this.casts.get(key), flags=template.flags?.dnd5e;
    if (!record || record.event.spellId!=='glyph-of-warding' || record.writer || record.ended ||
      !flags?.dependentOn || !record.itemUuid || flags.item!==record.itemUuid ||
      ctx.canvas.scene.templates?.get?.(template.id)!==template) return;
    const source=this.source(record,ctx,snapshot);
    if (source && values(source.actor.effects).some(effect=>effect.uuid===flags.dependentOn &&
        effect.parent===source.actor && effect.origin===record.itemUuid))
      this.bindTemplate(record,template,ctx,snapshot);
  }
  playRefreshed(record,event,view) {
    // 安全拒绝的新轮廓不代表法术结束；保留恢复标记，但相同参数不逐帧重试。
    if(view.playCombatEffect?.(event)===false) {
      record.suspended.add(event.id);record.rejectedVisuals.add(event.id);return;
    }
    record.suspended.delete(event.id);record.rejectedVisuals.delete(event.id);
  }
  refreshVisuals(record,ctx,snapshot,{resume=false}={}) {
    const view=this.getView();
    if (!liveView(view) || !this.source(record,ctx,snapshot) || record.ended) return;
    // Re-check exact binding and current visible geometry each time; cached positions are never restored.
    for (const [uuid,template] of record.templates) {
      const base=this.projectMessage(record.message,ctx,snapshot,{midiAttack:true,midiDamage:true});
      const current=ctx.canvas.scene.templates?.get?.(template.id);
      const event=base && current===template && this.projectTemplate(template,base,ctx,snapshot);
      if (!event) {
        const id=`${record.key}/template:${template.id}`;
        view.endCombatEffect?.(id,'native-visibility-withdrawn',{immediate:true});record.suspended.add(id);continue;
      }
      const decorated=this.decorate({...event,templateUuid:uuid});
      const previous=record.events.get(event.id);
      const appearanceChanged=previous && !sameAppearance(previous,decorated);
      const changed=previous && (appearanceChanged || JSON.stringify([previous.targets,previous.shape,previous.radius])!==JSON.stringify([decorated.targets,decorated.shape,decorated.radius]));
      record.events.set(event.id,decorated);
      if (decorated.lifecycle?.mode!=='persistent') {
        if(previous?.lifecycle?.mode==='persistent')view.endCombatEffect?.(event.id,'native-duration-unconfirmed');
        continue;
      }
      // Only these exact, naturally finished area cues may gain their late local binding.
      // Discarded visuals and provisional readers must not acquire a new replay path.
      const route=typeof decorated.spellId==='string' && lateAreaRoutes.get(decorated.spellId);
      const lateArea=(libraryIdentity(decorated) || route && decorated.effect===route[0] && decorated.visualVariant===route[1])
        && previous?.area===true && !previous.lifecycle && sameAppearance(previous,decorated)
        && record.finished.has(event.id) && !record.discarded.has(event.id)
        && record.writer===true && record.writableTemplates.get(uuid)===template
        && !record.aborted && !record.ended && !this.deletedTemplates.has(uuid);
      record.finished.delete(event.id);record.discarded.delete(event.id);
      const already=view.hasCombatEffect?.(event.id)===true;
      if (lateArea && !already) {
        this.playRefreshed(record,{...decorated,motion:null,lifecycle:{...decorated.lifecycle,phase:'sustain'}},view);
      } else if (already && changed) {
        if (!appearanceChanged && view.moveCombatEffect?.(decorated)) continue;
        view.endCombatEffect?.(event.id,appearanceChanged?'native-appearance-changed':'native-template-moved',{immediate:true});
        this.playRefreshed(record,{...decorated,motion:null,lifecycle:{...decorated.lifecycle,phase:'sustain'}},view);
      } else if (already) {
        view.promoteCombatEffect?.(event.id,decorated);record.suspended.delete(event.id);record.rejectedVisuals.delete(event.id);
      } else if ((resume || changed || !record.rejectedVisuals.has(event.id)) && (resume || record.suspended.has(event.id) || !previous))
        this.playRefreshed(record,{...decorated,motion:null,lifecycle:{...decorated.lifecycle,phase:resume || record.suspended.has(event.id)?'sustain':undefined}},view);
    }
    // Non-area casts can be sustained when a real native duration/effect exists.
    for (const [id,event] of record.events) if (!event.templateId && !event.area) {
      const fresh=this.projectMessage(record.message,ctx,snapshot,{midiAttack:true,midiDamage:true});
      if (!fresh || fresh.targets.length<event.targets.length) {
        view.endCombatEffect?.(id,'native-visibility-withdrawn',{immediate:true});record.suspended.add(id);continue;
      }
      // A rolled attack stays with its original public target. A replacement
      // token is not evidence that the attack hit a different creature. Only
      // the two continuous tethers have a native retargeting presentation.
      if(event.attack && hasIdentityAwareRoute(event) && event.targetKeys?.length && !['witch-bolt','vampiric-touch'].includes(event.spellId)
        && JSON.stringify(event.targetKeys)!==JSON.stringify(fresh.targetKeys)){
        view.endCombatEffect?.(id,'native-attack-target-changed',{immediate:true});
        record.suspended.add(id);continue;
      }
      const decorated=this.decorate({...fresh,motion:null}); record.events.set(id,decorated);
      if (decorated.lifecycle?.mode!=='persistent') {
        if(event.lifecycle?.mode==='persistent')view.endCombatEffect?.(id,'native-duration-unconfirmed');
        continue;
      }
      // retain 先撤回了旧目标后，仅为列出的已持续、身份确实更换的公开事件恢复来源余迹。
      // 普通预算淘汰、自然结束、取消和仅丢失目标都不通过这条路径。
      const identityRecovery = hasIdentityAwareRoute(event) && hasIdentityAwareRoute(decorated)
        && event.spellId === decorated.spellId && event.featureId === decorated.featureId && event.lifecycle?.mode === 'persistent'
        && event.sourceKey === decorated.sourceKey && event.sceneKey === snapshot.key
        && record.view === view && !record.aborted && !record.finished.has(id) && !record.discarded.has(id)
        && JSON.stringify(event.targetKeys ?? []) !== JSON.stringify(decorated.targetKeys ?? [])
        && (event.targetKeys ?? []).some(key => !snapshot.tokens.some(token => token.key === key));
      record.finished.delete(id);record.discarded.delete(id);
      const appearanceChanged=!sameAppearance(event,decorated);
      const changed=appearanceChanged || JSON.stringify([event.source,event.targets])!==JSON.stringify([decorated.source,decorated.targets]);
      if (view.hasCombatEffect?.(id)===true && changed) {
        if (!appearanceChanged && view.moveCombatEffect?.(decorated)) continue;
        view.endCombatEffect?.(id,appearanceChanged?'native-appearance-changed':'native-position-changed',{immediate:true});
        this.playRefreshed(record,{...decorated,lifecycle:{...decorated.lifecycle,phase:'sustain'}},view);
      } else if (view.hasCombatEffect?.(id)===true) {
        view.promoteCombatEffect?.(id,decorated);record.suspended.delete(id);record.rejectedVisuals.delete(id);
      } else if (identityRecovery || ((resume || changed || !record.rejectedVisuals.has(id)) && (resume || record.suspended.has(id))))
        this.playRefreshed(record,{...decorated,motion:null,lifecycle:{...decorated.lifecycle,phase:'sustain'}},view);
    }
    record.view=view;
  }
  controllingEffects(record) {
    const entries=[...record.effects.values()];
    const concentration=entries.filter(binding=>binding.kind==='concentration');
    if(concentration.length)return concentration;
    const ids=[...(record.writer?record.writableTemplates:record.templates).keys()];
    // A template's cleanup AE controls that template, not automatically every
    // sibling. Only one shared native parent may end the complete cast.
    return entries.filter(binding=>ids.length>0 && ids.every(uuid=>record.templateDependencies.get(uuid)===binding.effect.uuid));
  }
  hasExpired(record,ctx) {
    // Native controlling effects are stronger than the fallback duration.
    const bindings=this.controllingEffects(record);
    if(record.ward)bindings.push(record.ward);
    for (const {effect,combatId} of bindings) {
      if (effect.disabled===true) return true;
      const duration=effect.duration;
      if (duration?.type==='seconds' && finite(duration.remaining) && duration.remaining<=0) return true;
      if (duration?.type==='turns' && combatId && ctx.game.combat?.id===combatId
        && effect.target?.inCombat===true && finite(duration.remaining) && duration.remaining<=0) return true;
    }
    if (record.effects.size || !record.writer || (record.ward && ['seconds','turns'].includes(record.ward.effect.duration?.type))) return false;
    const duration=record.lifetime;
    if (duration.clock==='world') return finite(ctx.game.time?.worldTime) && ctx.game.time.worldTime>=duration.start+duration.seconds;
    if (duration.clock==='combat') {
      const combat=ctx.game.combat, order=values(combat?.turns).map(turn=>turn.id);
      if (combat?.id!==duration.combatId || combat.started!==true || !finite(combat.round) || !finite(combat.turn)
        || order.length!==duration.order.length || order.some((id,i)=>id!==duration.order[i])) return false;
      const passed=(combat.round-duration.round)*order.length+combat.turn-duration.turn;
      return passed>=duration.rounds*order.length+duration.turns;
    }
    return false;
  }
  end(record,reason,ctx,snapshot,{nativeDeletion=false}={}) {
    if (record.ended) return;
    record.ended=true; record.reason=reason;
    const source=this.source(record,ctx,snapshot);
    const view=this.getView();
    for (const event of record.events.values()) {
      const canShow=!!source && (!event.spatial || snapshot.environment?.geometryAllowed===true)
        && (event.targetKeys??[]).every(key=>snapshot.tokens.some(token=>token.key===key))
        && (!event.templateId || !record.templates.get(event.templateUuid)?.hidden);
      const shown=liveView(view) && canShow && view.hasCombatEffect?.(event.id)===true;
      const ending=view?.endCombatEffect?.(event.id,reason,{immediate:!canShow});
      if (shown && event.lifecycle?.mode==='persistent' && ending) record.endingAwait.add(event.id);
    }
    // dnd5e itself owns deleting a removed AE's dependents. Do not race it.
    if (nativeDeletion && ctx.game.users?.activeGM) for (const [uuid,template] of record.templates)
      if (record.effects.has(record.templateDependencies.get(uuid))) record.attempted.add(uuid);
    this.cleanup(record,ctx,snapshot);
  }
  effectDeleted(effect,ctx,snapshot) {
    for (const record of this.casts.values()) {
      // A document already held by this cast can be tombstoned by identity even
      // while its source is hidden; do not inspect unknown hidden effect fields.
      const known=record.ward?.effect===effect || this.controllingEffects(record).some(binding=>binding.effect===effect);
      if (known)
        this.end(record,'native-effect-ended',ctx,snapshot,{nativeDeletion:true});
    }
  }
  templateDeleted(template,ctx,snapshot) {
    const uuid=templateUuid(template); if (!uuid) return;
    this.deletedTemplates.add(uuid); if (this.deletedTemplates.size>512) this.deletedTemplates.delete(this.deletedTemplates.values().next().value);
    for (const record of this.casts.values()) if (record.templates.get(uuid)===template) {
      record.templates.delete(uuid);record.writableTemplates.delete(uuid);
      record.endingAwait.delete(`${record.key}/template:${template.id}`);
      this.getView()?.endCombatEffect?.(`${record.key}/template:${template.id}`,'native-template-deleted',
        {immediate:!this.source(record,ctx,snapshot) || !snapshot.environment?.geometryAllowed});
      if (!record.templates.size && (record.event.area || record.externalTemplate || record.lifetime.mode==='instant')) record.ended=true;
      this.retire(record);
    }
  }
  finished(event,ctx,snapshot) {
    const record=this.casts.get(event?.castId ?? event?.id?.split('/template:')[0]);
    if (!record) return;
    record.finished.add(event.id);record.endingAwait.delete(event.id); this.cleanup(record,ctx,snapshot);this.retire(record);
  }
  cleanup(record,ctx,snapshot) {
    if (!record.writer || this.disposed) return;
    const source=this.source(record,ctx,snapshot);
    if (!source || !snapshot.environment?.geometryAllowed
      || record.authorId!==ctx.game.user?.id || !record.workflowComplete || (!record.ended && record.lifetime.mode!=='instant')) return;
    for (const [uuid,template] of record.writableTemplates) {
      if (record.endingAwait.has(`${record.key}/template:${template.id}`)) continue;
      if (record.attempted.has(uuid) || record.deleting.has(uuid) || this.deletedTemplates.has(uuid)) continue;
      if (!record.ended && !record.finished.has(`${record.key}/template:${template.id}`)) continue;
      // A finite visual ending is not a native AE ending. Preserve this exact
      // dependency (or a whole-cast controller), without blocking free siblings.
      if (!record.ended && (this.controllingEffects(record).length
        || record.effects.has(record.templateDependencies.get(uuid)))) continue;
      // Resolve from the current native collection again. Never delete an old cached or replaced document.
      const current=ctx.canvas.scene.templates?.get?.(template.id);
      // A late or unresolved native parent cannot inherit this locked grant,
      // even after fallback expiry. Recheck only the public edge, not new AEs.
      if (!current || current!==template || templateUuid(current)!==uuid || current.parent?.id!==record.sceneId || current.hidden
        || (templateCast(current)!=null && 'message:'+templateCast(current)!==record.key)
        || (record.nativeResult && (current.flags?.dnd5e?.item!==record.itemUuid ||
          ctx.game.messages?.get?.(record.usageMessage.id)!==record.usageMessage ||
          record.usageMessage.speaker?.token!==record.tokenId || record.usageMessage.speaker.scene!==record.sceneId ||
          documentUserId(record.usageMessage.author)!==record.authorId ||
          record.usageMessage.flags?.dnd5e?.activity?.uuid!==record.activityUuid ||
          record.usageMessage.flags.dnd5e.item?.uuid!==record.itemUuid ||
          record.usageMessage.visible===false || record.usageMessage.isContentVisible!==true))
        || documentUserId(current.author ?? current.user)!==record.authorId || current.flags?.dnd5e?.origin!==record.activityUuid
        || (current.flags?.dnd5e?.item && current.flags.dnd5e.item!==record.itemUuid)
        || ((current.flags?.dnd5e?.dependentOn || record.templateDependencies.has(uuid))
          && (record.templateDependencies.get(uuid)!==current.flags?.dnd5e?.dependentOn
            || !record.effects.has(current.flags?.dnd5e?.dependentOn)))
        // Native removal may end a held controller, but a new object at that
        // same identity is not the removed AE. Never delete its template.
        || [...this.controllingEffects(record),record.effects.get(record.templateDependencies.get(uuid))].some(binding=>{
          const currentEffect=binding && source.actor.effects?.get?.(binding.effect.id);
          return currentEffect && currentEffect!==binding.effect;
        })
        || current.canUserModify?.(ctx.game.user,'delete')!==true || typeof current.delete!=='function') {
        this.notice(record,'cleanup-blocked','法术演出已结束，但本次原生模板的关联或删除权限无法复核，已保留模板；请在原生界面检查并删除。');
        continue;
      }
      record.attempted.add(uuid); record.deleting.add(uuid);
      // Prevent Midi's template-deletion handler from deleting the parent concentration AE.
      try {
        Promise.resolve(current.delete({noConcentrationCheck:true})).catch(error=>{
          this.onError(error); this.notice(record,'cleanup-failed','本次原生模板清理未确认成功，未自动重试；请在原生界面检查。');
        }).finally(()=>{record.deleting.delete(uuid);this.retire(record);});
      } catch (error) {
        record.deleting.delete(uuid); this.onError(error);
        this.notice(record,'cleanup-failed','本次原生模板清理未确认成功，未自动重试；请在原生界面检查。');
      }
    }
  }
  sync(ctx,snapshot) {
    if (this.disposed) return;
    for (const record of this.casts.values()) {
      const currentView=this.getView();
      if (record.view===currentView && typeof currentView?.hasCombatEffect==='function')
        for (const [id,event] of record.events) if (!event.lifecycle && !currentView.hasCombatEffect(id) && !record.finished.has(id)) record.discarded.add(id);
      const source=this.source(record,ctx,snapshot);
      if (!source || !liveView(this.getView())) {
        for (const event of record.events.values()) this.getView()?.endCombatEffect?.(event.id,'native-visibility-withdrawn',{immediate:true});
        record.view=null;
      }
      if (!source) continue;
      if (!record.writer && !record.ended && record.event.spellId==='glyph-of-warding' && !record.effects.size) {
        for (const event of record.events.values()) if (event.templateUuid && !record.discarded.has(event.id)) {
          const template=ctx.canvas.scene.templates?.get?.(event.templateId);
          if (template && templateUuid(template)===event.templateUuid) this.followGlyph(record.key,template,ctx,snapshot);
        }
      }
      const ward=record.ward?.effect;
      if(ward && !canReadActor(ward.parent,ctx.game.user)){
        this.getView()?.endCombatEffect?.(record.key,'native-visibility-withdrawn',{immediate:true});
        record.suspended.add(record.key);continue;
      }
      const removed=(ward && ward.parent.effects?.get?.(ward.id)!==ward)
        || this.controllingEffects(record).some(({effect})=>source.actor.effects?.get?.(effect.id)!==effect);
      if (!record.ended && removed) this.end(record,'native-effect-ended',ctx,snapshot,{nativeDeletion:true});
      else if (!record.ended && this.hasExpired(record,ctx)) this.end(record,'native-duration-ended',ctx,snapshot);
      else if (!record.ended) this.refreshVisuals(record,ctx,snapshot,{resume:record.view!==this.getView()});
      if (record.ended) {
        for (const id of record.endingAwait) if (!liveView(currentView) || currentView.hasCombatEffect?.(id)!==true) record.endingAwait.delete(id);
      }
      this.cleanup(record,ctx,snapshot);
      this.retire(record);
    }
  }
  retire(record) {
    if (record.pendingPresentation || record.deleting.size || record.endingAwait.size) return;
    const allFinished=record.events.size>0 && [...record.events.keys()].every(id=>record.finished.has(id) || record.discarded.has(id));
    const short=record.lifetime.mode!=='persistent' && !record.effects.size && !record.externalTemplate && !record.ward;
    // A use observed while 3D is closed may have no display objects at all.
    // There can never be a natural-visual-finish signal for that short cast;
    // release its bookkeeping without pretending it finished or deleting it.
    // Existing sustained casts, controlling AEs and real native endings stay.
    if (!record.events.size && short && !record.ended && !(record.writer && record.event.area &&
      (record.nativeWorkflow && !record.workflowComplete || record.nativeResult && record.writableTemplates.size) && liveView(this.getView()))) {
      this.casts.delete(record.key);this.retiredKeys.add(record.key);
      if(this.retiredKeys.size>512)this.retiredKeys.delete(this.retiredKeys.values().next().value);
      return;
    }
    const abandoned=short && record.templates.size>0 && [...record.templates.values()].every(template=>record.discarded.has(`${record.key}/template:${template.id}`));
    const handled=record.writableTemplates.size===0 || [...record.writableTemplates.keys()].every(uuid=>record.attempted.has(uuid));
    const awaitingWorkflow=record.nativeWorkflow && !record.workflowComplete && !record.aborted;
    const areaObserved=!record.event.area || [...record.events.values()].some(event=>event.templateId) || record.writer;
    if (awaitingWorkflow || (!(record.ended && (handled || record.cleanupUnsupported))
      && !(short && allFinished && areaObserved && (handled || abandoned || !record.writer || record.cleanupUnsupported || record.lifetime.mode==='unknown')))) return;
    if (abandoned && record.writer) this.notice(record,'visual-withdrawn','本次短时演出已被关闭或撤回，未当作自然播放完成；为避免误删，原生模板已保留。');
    this.casts.delete(record.key);this.retiredKeys.add(record.key);
    if (this.retiredKeys.size>512) this.retiredKeys.delete(this.retiredKeys.values().next().value);
  }
  dispose() { this.disposed=true; this.casts.clear(); this.deletedTemplates.clear(); this.retiredKeys.clear();this.pendingUses.clear();this.localUseKeys.clear(); }
}
