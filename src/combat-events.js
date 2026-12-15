import { groupHealing } from "./spell-themes.js";
import {bladeSpell,spellLibrary} from './spell-library.js';
import { weaponMotion } from "./weapon-motion.js";
// Observe native documents. Rule state remains native; the lifetime controller may
// delete only an exactly bound template from this client's own completed cast.
import { projectSnapshot } from "./state.js";
import { projectWeaponAttack, normalizeWeaponVisual } from "./weapon-visuals.js";
import { recognizedSpell, recognizedSpellIdentifier, recognizedFeature, featureRecord, profileForSpell } from "./spell-catalog.js";
import {featureArt} from './class-performances.js';
import { templateFootprint } from "./templates.js";
import { resolveSpellVisualVariant } from "./spell-visual-variants.js";
import { NativeSpellLifetimes, documentUserId, templateUuid } from "./spell-lifecycle.js";
import { isDimensionDoor, dimensionDoorUnsupported } from "./dimension-door.js";
import { previewHeadVisible } from "./movement-preview.js";

export const EFFECTS = Object.freeze({
  fireball: { motion: "cast", area: true },
  "magic-missile": { motion: "cast" },
  "fire-bolt": { motion: "cast" },
  "ray-of-frost": { motion: "cast" },
  "guiding-bolt": { motion: "cast" },
  "sacred-flame": { motion: "cast" },
  heal: { motion: "heal" },
  melee: { motion: "melee" },
  ranged: { motion: "ranged" },
  ...Object.fromEntries(["divine-smite", "manifest-mind", "divine-soul", "psychic", "charm", "illusion", "lightning", "cold", "acid", "poison", "necrotic", "feign-death", "shield", "protection", "bless", "divination", "teleport", "summon", "spirit-guardians", "cloud", "wall", "thunder", "fire", "arcane", "force", "fear", "mark", "twilight-sanctuary", "radiant-form", "divine-intervention", "steps-of-night", "ensnare", "thorns", "wind", "rope-trick", "shadow-veil"].map(effect => [effect, {motion: effect === "divine-smite" ? "melee" : "cast"}])),
  // The original weapon attack already owns its motion. A damage supplement,
  // Dash/Hide/Disengage or aiming cue must not invent another swing or spell.
  ...Object.fromEntries(["sneak-attack", "precision-strike", "dash", "disengage", "hide", "aim"].map(effect => [effect, {motion: null}])),
  "claw-strike": { motion: "melee" }
});
const names = new Map([
  ["fireball", "fireball"], ["火球术", "fireball"], ["火球術", "fireball"],
  ["magicmissile", "magic-missile"], ["魔法飞弹", "magic-missile"], ["魔法飛彈", "magic-missile"],
  ["firebolt", "fire-bolt"], ["火焰箭", "fire-bolt"],
  ["rayoffrost", "ray-of-frost"], ["冷冻射线", "ray-of-frost"], ["冰冻射线", "ray-of-frost"],
  ["guidingbolt", "guiding-bolt"], ["曳光弹", "guiding-bolt"],
  ["sacredflame", "sacred-flame"], ["圣火术", "sacred-flame"],
  ["curewounds", "heal"], ["healingword", "heal"], ["疗伤术", "heal"], ["治愈真言", "heal"]
]);
const normalize = value => String(value ?? "").toLowerCase().replace(/[\s_\-]/g, "");
const defensiveSelfSpells = new Set(["shield", "mage-armor", "shield-of-faith", "blade-ward", "stoneskin"]);

// Read the same prepared cantrip increase as dnd5e. This also covers innate
// NPC spells whose cantrip progression can use CR instead of character level.
// Only project the visual count, never the actor's level or private details.
function beamCount(item,actor,targets) {
  const increase=item.scalingIncrease??item.system?.scalingIncrease;
  if(Number.isInteger(increase)&&increase>=0)return Math.min(4,1+increase);
  const level=actor.system?.details?.level;
  return Number.isInteger(level)&&level>0&&level<=20
    ? 1+Number(level>=5)+Number(level>=11)+Number(level>=17)
    : Math.min(4,Math.max(1,targets.length));
}

// Distinguish the public use of a spell from a follow-up with the same
// identifier. Never send the activity's name, text or effect list to the VFX.
function spellMode(id,activity){
  if(id==='armor-of-agathys' && activity.type==='damage')return 'frost-rebuke';
  if(id!=='guardian-of-nature')return;
  if(activity.type==='heal')return 'living-bark';
  const name=typeof activity.name==='string'?activity.name.trim().toLowerCase():'';
  if(activity.id==='fOOrgD70EwYLtca4'||name==='战争巨树'||name==='great tree')return 'great-tree';
}

function performanceMotion(spellId,featureId,attack) {
  if (featureId) return featureArt.get(featureId).motion;
  if (!attack) return undefined;
  if (spellId==='primal-savagery') return 'weapon-unarmed';
  if (spellId==='flame-blade'||spellId==='shillelagh') return 'melee';
  if (spellId==='lightning-arrows') return 'ranged';
}

export function effectFor(item, activity) {
  const override = item?.flags?.["fvtt-browser-3d"]?.effect;
  if (override === "off") return null;
  if (Object.hasOwn(EFFECTS, override ?? "")) return override;
  if (item?.type === "spell") return names.get(normalize(item.system?.identifier)) ?? names.get(normalize(item.name))
    ?? recognizedSpell(item)?.effect ?? profileForSpell(item, activity)?.effect ?? null;
  const feature = recognizedFeature(item, activity);
  if (feature && Object.hasOwn(EFFECTS, feature.effect)) return feature.effect;
  if (activity?.type === "attack") return activity.attack?.type?.value === "ranged" ? "ranged" : "melee";
  return null;
}

function authorId(doc) { return typeof doc.author === "string" ? doc.author : doc.author?.id; }
const tokenDocs = ctx => [...(ctx.canvas.scene.tokens ?? [])];
const evaluatedRoll = roll => Number.isFinite(roll?.total)
  && (roll.evaluated === true || roll._evaluated === true);
function changedMidiAttack(update) {
  return update?.flags?.["midi-qol"]?.attackRoll ?? update?.["flags.midi-qol.attackRoll"]
    ?? update?.["flags.midi-qol"]?.attackRoll;
}
function midiDamageComplete(message) {
  // Midi 13.0.51 displayDamageRolls persists total and evaluated chatRolls.
  // An unevaluated/cancelled dialog or an unrelated card update is insufficient.
  return Number.isFinite(message.flags?.["midi-qol"]?.damageTotal)
    && message.rolls?.some(evaluatedRoll) === true;
}
function changedMidiDamage(update) {
  const flags = update?.flags?.["midi-qol"] ?? update?.["flags.midi-qol"];
  return Object.hasOwn(update ?? {}, "rolls") || Number.isFinite(flags?.damageTotal)
    || Number.isFinite(update?.["flags.midi-qol.damageTotal"]);
}

export function projectCombatMessage(message, ctx, snapshot = projectSnapshot(ctx), { midiAttack = false, midiDamage = false } = {}) {
  if (!ctx.canvas?.ready || !snapshot.key || ctx.game.system?.id !== "dnd5e"
    || !message?.id || message.visible === false || message.isContentVisible !== true) return null;
  const flags = message.flags?.dnd5e;
  if (!flags || message.speaker?.scene !== ctx.canvas.scene.id) return null;
  const source = snapshot.tokens.find(t => t.id === message.speaker.token);
  if (!source) return null; // Never guess which duplicate linked Token acted.
  const doc = tokenDocs(ctx).find(t => t.id === source.id);
  const actor = doc?.actor;
  // Visible Token and public chat do not authorize reading a private Actor's items.
  if (!actor || (ctx.game.user?.isGM !== true && actor.testUserPermission?.(ctx.game.user, "OWNER") !== true)) return null;
  const item = actor.items?.get(flags.item?.id);
  const activity = item?.system?.activities?.get(flags.activity?.id);
  if (!item || !activity) return null;
  const effect = effectFor(item, activity);
  if (!effect) return null;
  // The imported damage activity represents a failed landing. Neither that
  // roll nor the earlier usage card proves that a doorway actually opened.
  if (isDimensionDoor(activity) && !item.flags?.["fvtt-browser-3d"]?.effect && !dimensionDoorUnsupported(activity)) return null;
  const isAttack = activity.type === "attack";
  const damageOnly = activity.type === "damage" || effect === "divine-smite";
  if (damageOnly) {
    const nativeDamage = flags.roll?.type === "damage" && message.rolls?.some(evaluatedRoll);
    const midiRoll = midiDamage && ctx.game.modules?.get("midi-qol")?.active === true && midiDamageComplete(message);
    if (!nativeDamage && !midiRoll) return null;
  } else if (isAttack) {
    // A cancelled attack dialog creates no attack roll. Damage rolls do not replay it.
    const nativeAttack = flags.roll?.type === "attack" && message.rolls?.some(evaluatedRoll);
    const midiRoll = midiAttack && ctx.game.modules?.get("midi-qol")?.active === true
      && evaluatedRoll(message.flags?.["midi-qol"]?.attackRoll);
    if (!nativeAttack && !midiRoll) return null;
  } else if (flags.messageType !== "usage") return null;
  const targets = [];
  for (const target of flags.targets ?? []) {
    if (typeof target.uuid !== "string") continue;
    const matches = tokenDocs(ctx).filter(t => t.uuid === target.uuid || t.actor?.uuid === target.uuid);
    if (matches.length !== 1) continue; // Native flags identify Actors, not always Tokens.
    const projected = snapshot.tokens.find(t => t.id === matches[0].id);
    if (projected && !targets.some(t => t.key === projected.key)) targets.push(projected);
  }
  const spatial = snapshot.environment?.geometryAllowed === true;
  // 身份只在现有消息/物品权限检查通过后读取。显式效果覆盖（包括同族覆盖）
  // 继续使用旧表现，避免重新套用该法术的专属语义；空配置视为没有覆盖。
  const override = item.flags?.["fvtt-browser-3d"]?.effect;
  const automatic = override == null || override === "";
  const spellId = automatic ? recognizedSpellIdentifier(item, effect) : null;
  const mode=spatial&&spellMode(spellId,activity);
  const feature = automatic ? featureRecord(item, activity) : null;
  const featureId = feature?.effect===effect && featureArt.has(feature.identifier) ? feature.identifier : null;
  const motion = performanceMotion(spellId,featureId,isAttack);
  // Prepared native target data, after the same Actor/message permissions.
  // A self-origin range is not enough: it can describe an area aimed elsewhere.
  const selfTarget = spatial && (defensiveSelfSpells.has(spellId) && activity.type === "utility"
    || spellLibrary.has(spellId) && !bladeSpell(spellId) && !targets.length)
    && !activity.target?.template?.type && activity.target?.affects?.type === "self";
  const weapon = isAttack && !damageOnly ? projectWeaponAttack(item,message,source.equipment)
    ?? (effect === 'claw-strike' ? normalizeWeaponVisual({weapon:'natural'}) : null) : null;
  return {
    id: `message:${flags.originatingMessage ?? message.id}`, sceneKey: snapshot.key,
    effect: weapon?.thrown && ['melee','ranged'].includes(effect) ? 'ranged' : effect,
    motion: motion!==undefined ? motion : weapon?.thrown ? 'ranged' : bladeSpell(spellId) && (isAttack || damageOnly) ? 'melee'
      : damageOnly ? EFFECTS[effect].motion : weaponMotion(item, activity, EFFECTS[effect].motion),
    ...(weapon ? {weapon} : {}),
    ...(spellId ? { spellId } : {}),
    ...(mode ? {spellMode:mode} : {}),
    ...(featureId ? { featureId } : {}),
    ...(spellId==='eldritch-blast'&&spatial ? {beamCount:beamCount(item,actor,targets)} : {}),
    ...(selfTarget ? { selfTarget: true } : {}),
    sourceKey: source.key, source: [...source.position], visualVariant: resolveSpellVisualVariant(item, activity),
    targetKeys: spatial ? targets.slice(0, 8).map(t => t.key) : [],
    targets: spatial ? targets.slice(0, 8).map(t => [...t.position]) : [],
    spatial, area: EFFECTS[effect].area === true || ["circle", "cone", "cube", "cylinder", "line", "radius", "sphere", "square", "wall"].includes(activity.target?.template?.type),
    attack: isAttack && !damageOnly, damageOnly,
    activityUuid: flags.activity?.uuid, authorId: authorId(message)
  };
}

export function projectEffectTemplate(template, event, ctx, snapshot = projectSnapshot(ctx)) {
  if (!event.area || !event.spatial || snapshot.key !== event.sceneKey || !snapshot.environment?.geometryAllowed
    || !template?.id || template.hidden || template.parent?.id !== ctx.canvas.scene.id
    || template.flags?.dnd5e?.origin !== event.activityUuid
    || documentUserId(template.author ?? template.user) !== event.authorId) return null;
  const f = snapshot.coordinateFrame;
  if (!f || ![template.x, template.y, template.distance].every(Number.isFinite) || template.distance <= 0) return null;
  if (event.effect === "fireball" && template.t !== "circle") return null;
  if (!["circle", "cone", "rect", "ray"].includes(template.t)) return null;
  const object = ctx.canvas.templates?.get?.(template.id) ?? template.object;
  if (object && (object.visible !== true || object.isPreview)) return null;
  const shape = object?.visible === true && !object.isPreview ? templateFootprint(object, f) : null;
  // Non-circular templates require their actual rendered PIXI shape. Never
  // invent cone/line geometry from a guessed area or direction.
  if (template.t !== "circle" && !shape) return null;
  // The template origin is not a creature. Retain only recipients that are
  // still uniquely projected on this snapshot, with their visibility keys.
  const chorus=groupHealing.includes(event.spellId);
  const recipients=chorus?[...new Set(event.targetKeys??[])].slice(0,8)
    .map(key=>snapshot.tokens.find(t=>t.key===key)).filter(Boolean):[];
  return {
    ...event, id: `${event.id}/template:${template.id}`, templateId: template.id, templateUuid: templateUuid(template),
    targets: [[(template.x - f.sceneX) / f.size,
      ((Number.isFinite(template.elevation) ? template.elevation : f.baseElevation) - f.baseElevation) / f.distance,
      (template.y - f.sceneY) / f.size]], targetKeys: recipients.map(t=>t.key),
    ...(chorus?{recipientPositions:recipients.map(t=>[...t.position])}:{}),
    radius: Math.min(20, template.distance / f.distance), shape, motion: null
  };
}

const doorClaim = message => message?.flags?.["fvtt-browser-3d"]?.dimensionDoorClaim;

// A GM claim alone never authorizes drawing the private destination request.
// Match it to the completed native caster displacement in this same view.
function doorReceipt(message, doc, move, ctx, snapshot) {
  const token = snapshot.tokens.find(t => t.id === doc.id);
  const f = snapshot.coordinateFrame, a = move?.origin, b = move?.passed?.waypoints?.at(-1);
  if (!token?.owner || !f || !snapshot.vision?.ready || snapshot.vision.withdrawing
    || doc.parent !== ctx.canvas.scene || doc !== ctx.canvas.scene.tokens.get(doc.id)
    || message.visible === false || message.isContentVisible !== true || message.flags?.dnd5e?.messageType !== "usage"
    || message.speaker?.token !== doc.id || message.speaker.scene !== doc.parent.id || message.speaker.actor !== doc.actor?.id
    || message.flags?.["fvtt-browser-3d"]?.dimensionDoorCancelled || move?.method !== "api"
    || move.constrained || move.pending?.waypoints?.length || b?.action !== "displace"
    || ![a,b].every(p => p && p.width === token.width && p.height === token.depth
      && [p.x,p.y,p.elevation].every(Number.isFinite))) return;
  const uuid = message.flags.dnd5e.activity?.uuid;
  const item = uuid && [...doc.actor.items.values()].find(i => i.system?.identifier === "dimension-door"
    && [...i.system.activities.values()].some(activity => activity.uuid === uuid));
  if (!item || item.flags?.["fvtt-browser-3d"]?.effect) return;
  const center = p => [(p.x-f.sceneX)/f.size+p.width/2, (p.elevation-f.baseElevation)/f.distance, (p.y-f.sceneY)/f.size+p.height/2];
  const source = center(a), doorExit = center(b);
  if (!doorExit.every((v,i) => Math.abs(v-token.position[i]) < .001)
    || Math.hypot(...source.map((v,i) => v-doorExit[i])) < .001) return;
  const masked = snapshot.environment.geometryMasked === true;
  if (!snapshot.environment.geometryAllowed && !masked) return;
  const visible = p => previewHeadVisible(snapshot,[p[0],p[2]]);
  const doorVisibility = [visible(source),visible(doorExit)];
  if (!doorVisibility.some(Boolean)) return;
  return { id: "door:"+message.id, sceneKey:snapshot.key, sourceKey:token.key, source, doorExit,
    spellId:"dimension-door", effect:"teleport", visualVariant:"portal", spatial:true, motion:null,
    targets:[], targetKeys:[], doorMasked:masked, doorVisibility };
}

export function installCombatBridge({ hooks, getView, getContext, getCastingBridge = () => null, now = () => Date.now(), onError = () => {}, onNotice = () => {} }) {
  const lifetimes = new NativeSpellLifetimes({getContext,getView,projectMessage:projectCombatMessage,projectTemplate:projectEffectTemplate,onError,onNotice});
  const waitingCasts = new Map(), castingEffects = new Map();
  const doorClaims = new Map();
  const seen = new Map(), pending = new Map(), liveCards = new Map(), liveTemplates=new Map(),consumed=new Map();
  let sceneKey, activeView;
  function prune(snapshot, view) {
    if (sceneKey !== snapshot.key || activeView !== view) {
      doorClaims.clear();
      seen.clear(); pending.clear(); liveCards.clear();liveTemplates.clear();consumed.clear(); waitingCasts.clear(); castingEffects.clear(); sceneKey = snapshot.key; activeView = view;
    }
    for (const [key, at] of seen) if (now() - at > 60000) seen.delete(key);
    for (const [key, value] of pending) if (now() - value.at > 120000) pending.delete(key);
    for (const [key, at] of liveCards) if (now() - at > 120000 && !waitingCasts.has(key)) liveCards.delete(key);
    for(const [key,value] of liveTemplates)if(now()-value.at>120000 && !waitingCasts.size)liveTemplates.delete(key);
    for(const [key,at] of consumed)if(now()-at>120000)consumed.delete(key);
    while (seen.size > 256) seen.delete(seen.keys().next().value);
    while (pending.size > 32) pending.delete(pending.keys().next().value);
    while (liveCards.size > 256) liveCards.delete(liveCards.keys().next().value);
    while(liveTemplates.size>32)liveTemplates.delete(liveTemplates.keys().next().value);
    while(consumed.size>256)consumed.delete(consumed.keys().next().value);
  }
  function resolveAreas(ctx,snapshot,view) {
    for(const [templateId,{template}] of liveTemplates){
      if(consumed.has(templateId))continue;
      const matches=[...pending.entries()].flatMap(([key,value])=>{
        // Some Midi workflows persist exact template UUIDs. Prefer those when
        // available, without requiring the optional save-to-chat-card setting.
        const fresh=projectCombatMessage(value.message,ctx,snapshot,{midiAttack:true,midiDamage:true});
        if(!fresh)return [];
        const flags=value.message.flags?.["midi-qol"];
        const precise=lifetimes.templateRefs(key);
        const refs=precise.length?precise:value.templateRefs??flags?.templateUuids??(flags?.templateUuid?[flags.templateUuid]:[]);
        const uuid=template.uuid??`Scene.${ctx.canvas.scene.id}.MeasuredTemplate.${template.id}`;
        if(Array.isArray(refs)&&refs.length&&!refs.includes(uuid))return [];
        const event=projectEffectTemplate(template,getCastingBridge()?.decorateCombatEvent?.(fresh,value.message)??fresh,ctx,snapshot);
        return event?[{key,event,exact:Array.isArray(refs)&&refs.includes(uuid)}]:[];
      });
      const exact=matches.filter(value=>value.exact),candidates=exact.length?exact:matches;
      if(candidates.length!==1)continue;
      const {key,event}=candidates[0];pending.delete(key);consumed.set(templateId,now());
      liveTemplates.delete(templateId);
      if(seen.has(event.id))continue;
      seen.set(event.id,now());view.update(snapshot);
      const decorated=lifetimes.decorate(event);
      if(view.playCombatEffect(decorated)!==false){lifetimes.played(decorated);rememberCastingEffect(decorated);}else lifetimes.discarded(decorated);
    }
  }
  const safe = fn => (...args) => { try { fn(...args); } catch (error) { onError(error); } };
  function rememberCastingEffect(event){
    if(!event.castingId)return;
    const ids=castingEffects.get(event.castingId)??new Set();ids.add(event.id);castingEffects.set(event.castingId,ids);
    while(castingEffects.size>256)castingEffects.delete(castingEffects.keys().next().value);
  }
  function playAccepted(message,event,ctx,snapshot,view){
    event=getCastingBridge()?.decorateCombatEvent?.(event,message) ?? event;
    lifetimes.observe(message,event,ctx,snapshot);
    view.update(snapshot);
    // The rolled shot can have both a unique public destination and a
    // subsequent splash template. Never choose one victim from a whole area.
    const launch=event.spellId==='lightning-arrows'&&event.attack&&event.targetKeys.length===1;
    const decorated=lifetimes.decorate(event.area&&!launch?{...event,targets:[],targetKeys:[]}:event);
    if(view.playCombatEffect(decorated)!==false){lifetimes.played(decorated);rememberCastingEffect(decorated);}else lifetimes.discarded(decorated);
    if(event.area&&event.spatial&&event.activityUuid&&event.authorId){
      pending.set(event.id,{event,message,at:now()});resolveAreas(ctx,snapshot,view);
    }
  }
  // Only cards observed live enter this bounded queue. A legitimate casting wait
  // has no artificial 30-second completion deadline; recheck all visibility and
  // ownership when its exact native lifecycle releases it.
  function deferCast(message, flags) {
    if (getCastingBridge()?.shouldDeferCombatMessage?.(message)!==true) return false;
    waitingCasts.set(message.id,{message,flags});
    while(waitingCasts.size>256)waitingCasts.delete(waitingCasts.keys().next().value);
    return true;
  }
  function castPhase({id,phase,messageIds=[]}={}) {
    const roots=new Set(Array.isArray(messageIds)?messageIds:[]);
    const ids=[...new Set([...roots,...[...waitingCasts].filter(([,value])=>roots.has(value.message.flags?.dnd5e?.originatingMessage)).map(([key])=>key)])];
    if(phase==='cancelled'||phase==='canceled') {
      const view=getView();for(const eventId of castingEffects.get(id)??[])view?.endCombatEffect?.(eventId,'cast-canceled',{immediate:true});castingEffects.delete(id);
      for(const id of ids){waitingCasts.delete(id);pending.delete(`message:${id}`);liveCards.delete(id);}
      return;
    }
    if(phase!=='released')return;
    const view=getView();
    if(!view||view.closed||view.failed||view.windowControls?.collapsed){for(const id of ids)waitingCasts.delete(id);return;}
    const ctx=getContext(),snapshot=projectSnapshot(ctx);prune(snapshot,view);
    for(const id of ids){
      const queued=waitingCasts.get(id);if(!queued)continue;
      waitingCasts.delete(id);
      if(liveCards.has(id))liveCards.set(id,now());
      const event=projectCombatMessage(queued.message,ctx,snapshot,queued.flags);
      if(!event||seen.has(event.id)||deferCast(queued.message,queued.flags))continue;
      seen.set(event.id,now());playAccepted(queued.message,event,ctx,snapshot,view);
    }
  }
  const registrations = [];
  registrations.push(["createChatMessage", hooks.on("createChatMessage", safe((message,options,userId) => {
    getCastingBridge()?.receiveCreate?.(message,options,userId);
    const view = getView();
    if (!view || view.closed || view.failed || view.windowControls?.collapsed) { pending.clear(); liveCards.clear();liveTemplates.clear(); return; }
    const ctx = getContext(), snapshot = projectSnapshot(ctx); prune(snapshot, view);
    // Ignore history/imports arriving outside the live event window.
    if (!Number.isFinite(message?.timestamp) || Math.abs(now() - message.timestamp) > 30000) return;
    if (message.id && message.isContentVisible === true && message.speaker?.scene === ctx.canvas.scene?.id
      && message.flags?.dnd5e?.messageType === "usage") liveCards.set(message.id, now());
    if(deferCast(message,{midiAttack:true,midiDamage:true}))return;
    const event = projectCombatMessage(message, ctx, snapshot, { midiAttack: true, midiDamage: true });
    if (!event || seen.has(event.id)) return;
    seen.set(event.id, now());
    playAccepted(message,event,ctx,snapshot,view);
  }))]);
  registrations.push(["updateChatMessage", hooks.on("updateChatMessage", safe((message, update, options, userId) => {
    getCastingBridge()?.receiveUpdate?.(message,update,options,userId);
    // Midi 13.0.51 persists evaluated attackRoll onto its existing usage card.
    // Only accept an explicit roll change on a card observed live in this view.
    const view = getView();
    if (!view || view.closed || view.failed || view.windowControls?.collapsed) { pending.clear(); liveCards.clear();liveTemplates.clear(); return; }
    const ctx = getContext(), snapshot = projectSnapshot(ctx); prune(snapshot, view);
    const claim = doorClaim(message);
    if (claim?.status === "claimed" && typeof claim.nonce === "string" && claim.nonce
      && claim.gm === userId && ctx.game.users?.get(userId)?.isGM && message.isContentVisible === true
      && message.speaker?.scene === ctx.canvas.scene.id && snapshot.tokens.some(t => t.id === message.speaker.token && t.owner)
      && !seen.has("door:"+message.id)) {
      doorClaims.set(claim.nonce, message);
      if (doorClaims.size > 32) doorClaims.delete(doorClaims.keys().next().value);
    }
    lifetimes.chatUpdated(message,ctx,snapshot);
    if (!liveCards.has(message?.id)) return;
    const area=pending.get(`message:${message.flags?.dnd5e?.originatingMessage??message.id}`);
    if(area){area.message=message;resolveAreas(ctx,snapshot,view);}
    const attackChanged = evaluatedRoll(changedMidiAttack(update)), damageChanged = changedMidiDamage(update);
    if (!attackChanged && !damageChanged) return;
    const event = projectCombatMessage(message, ctx, snapshot, { midiAttack: attackChanged, midiDamage: damageChanged });
    if (!event || (!event.attack && !event.damageOnly) || seen.has(event.id)) return;
    if(deferCast(message,{midiAttack:attackChanged,midiDamage:damageChanged}))return;
    // Do not let an unrelated update replay a save/utility spell's usage effect.
    seen.set(event.id, now()); liveCards.delete(message.id);
    playAccepted(message,event,ctx,snapshot,view);
  }))]);
  registrations.push(["moveToken", hooks.on("moveToken", safe((doc,move,operation,user) => {
    const nonce = operation?.fvtt3dDoor, message = doorClaims.get(nonce);
    if (!message || !user?.isGM || doorClaim(message)?.gm !== user.id || doorClaim(message)?.nonce !== nonce) return;
    doorClaims.delete(nonce);
    const view = getView(), ctx = getContext();
    if (!view || view !== activeView || view.closed || view.failed || view.parked || view.windowControls?.collapsed
      || operation.animate === false || operation.isUndo || ctx.game.messages?.get(message.id) !== message) return;
    const snapshot = projectSnapshot(ctx);
    if (snapshot.key !== sceneKey || seen.has("door:"+message.id)) return;
    const event = doorReceipt(message,doc,move,ctx,snapshot);
    if (!event) return;
    seen.set(event.id,now());
    view.update(snapshot);
    view.playCombatEffect(event);
  }))]);
  registrations.push(["createMeasuredTemplate", hooks.on("createMeasuredTemplate", safe(template => {
    const view = getView();
    if (!view || view.closed || view.failed || view.windowControls?.collapsed) { pending.clear();liveCards.clear();liveTemplates.clear(); return; }
    const ctx = getContext(), snapshot = projectSnapshot(ctx); prune(snapshot, view);
    if(!template?.id || template.hidden || template.parent?.id!==ctx.canvas.scene?.id
      ||!snapshot.environment?.geometryAllowed || consumed.has(template.id))return;
    lifetimes.templateObserved(template,ctx,snapshot);
    liveTemplates.set(template.id,{template,at:now()});resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(["deleteMeasuredTemplate",hooks.on("deleteMeasuredTemplate",safe(template=>{
    liveTemplates.delete(template.id);const ctx=getContext();lifetimes.templateDeleted(template,ctx,projectSnapshot(ctx));
  }))]);
  registrations.push(["refreshMeasuredTemplate",hooks.on("refreshMeasuredTemplate",safe(object=>{
    const view=getView();if(!view||view.closed||view.failed||view.windowControls?.collapsed)return;
    const ctx=getContext(),snapshot=projectSnapshot(ctx);prune(snapshot,view);lifetimes.sync(ctx,snapshot);
    if(object?.visible===true && liveTemplates.has(object.document?.id))resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(["midi-qol.prePreambleComplete",hooks.on("midi-qol.prePreambleComplete",safe(workflow=>{
    const view=getView();if(!view||view.closed||view.failed||view.windowControls?.collapsed)return;
    const ctx=getContext(),snapshot=projectSnapshot(ctx);prune(snapshot,view);
    lifetimes.midi(workflow,ctx,snapshot);
    const value=pending.get(`message:${workflow?.chatCard?.id}`);
    if(!value||value.event.activityUuid!==workflow?.activity?.uuid)return;
    if(Array.isArray(workflow.templateUuids))value.templateRefs=workflow.templateUuids;
    resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(["midi-qol.preAbort",hooks.on("midi-qol.preAbort",workflow=>{
    lifetimes.abort(workflow);pending.delete(`message:${workflow?.chatCard?.id}`);
  })]);
  registrations.push(["deleteChatMessage",hooks.on("deleteChatMessage",message=>{
    doorClaims.delete(doorClaim(message)?.nonce);
    pending.delete(`message:${message?.id}`);liveCards.delete(message?.id);waitingCasts.delete(message?.id);
  })]);
  registrations.push(["dnd5e.postUseActivity",hooks.on("dnd5e.postUseActivity",safe((activity,config,results)=>{
    const ctx=getContext(),snapshot=projectSnapshot(ctx);
    lifetimes.nativeUse(activity,config,results,ctx,snapshot);
    if(config?.create?.measuredTemplate===true && Array.isArray(results?.templates)&&!results.templates.length)
      pending.delete(`message:${results.message?.id}`);
    const view=getView();if(view&&!view.closed&&!view.failed)resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(["midi-qol.RollComplete",hooks.on("midi-qol.RollComplete",safe(workflow=>{
    const ctx=getContext();lifetimes.midi(workflow,ctx,projectSnapshot(ctx),{complete:true});
  }))]);
  registrations.push(["deleteActiveEffect",hooks.on("deleteActiveEffect",safe(effect=>{
    const ctx=getContext();lifetimes.effectDeleted(effect,ctx,projectSnapshot(ctx));
  }))]);
  const sync = snapshot => {
    if (!lifetimes.casts.size) return;
    const ctx = getContext();
    const projected = snapshot && snapshot === getView()?.snapshot && ctx.canvas?.ready &&
      ctx.game?.socket?.connected !== false && snapshot.key === `${ctx.game?.world?.id ?? "world"}/${ctx.canvas.scene?.id}`;
    lifetimes.sync(ctx, projected ? snapshot : projectSnapshot(ctx));
  };
  registrations.push(["createActiveEffect",hooks.on("createActiveEffect",safe(effect=>{
    if(!lifetimes.casts.size)return;
    const ctx=getContext(),snapshot=projectSnapshot(ctx);
    lifetimes.wardCreated(effect,ctx,snapshot);lifetimes.sync(ctx,snapshot);
  }))]);
  for(const name of ["updateWorldTime","updateCombat","deleteCombat","updateActiveEffect","updateMeasuredTemplate"])
    registrations.push([name,hooks.on(name,safe(() => sync()))]);
  for (const name of ["canvasTearDown", "canvasReady"]) registrations.push([name, hooks.on(name, () => { doorClaims.clear(); seen.clear(); pending.clear(); liveCards.clear();liveTemplates.clear();consumed.clear(); waitingCasts.clear(); castingEffects.clear(); getView()?.clearCombatEffects?.(); })]);
  const dispose = () => { for (const [name, id] of registrations) hooks.off(name, id); doorClaims.clear(); seen.clear(); pending.clear(); liveCards.clear();liveTemplates.clear();consumed.clear(); waitingCasts.clear(); castingEffects.clear(); lifetimes.dispose(); };
  dispose.castPhase=safe(castPhase);
  dispose.sync=safe(sync);
  dispose.finished=safe(event=>{const ctx=getContext();lifetimes.finished(event,ctx,projectSnapshot(ctx));});
  return dispose;
}

