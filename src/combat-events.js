import {castElement,partyFeatures,elements} from './party-spells.js';
import {feet,unseen} from './basic-attack-rules.js';
import { groupHealing } from "./spell-themes.js";
import {bladeSpell,spellLibrary} from './spell-library.js';
import { weaponMotion } from "./weapon-motion.js";
// Observe native documents. Rule state remains native; the lifetime controller may
// delete only an exactly bound template from this client's own completed cast.
import { projectSnapshot } from "./state.js";
import { projectWeaponAttack, projectBladeAttack, normalizeWeaponVisual } from "./weapon-visuals.js";
import { bladeCommand,bladeOf,stampBladeUse,bladeBases,observeBlade,retractBlade } from './manifested-weapon.js';
import { recognizedSpell, recognizedSpellIdentifier, recognizedFeature, featureRecord, profileForSpell } from "./spell-catalog.js";
import {featureArt} from './class-performances.js';
import { templateFootprint } from "./templates.js";
import { resolveSpellVisualVariant } from "./spell-visual-variants.js";
import { NativeSpellLifetimes, castKey, documentUserId, templateCast, templateUuid } from "./spell-lifecycle.js";
import { isDimensionDoor, dimensionDoorUnsupported } from "./dimension-door.js";
import { previewHeadVisible } from "./movement-preview.js";
import { displayVolume, spellVolume } from "./spell-volume.js";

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
  if (spellId==='flame-blade' || spellId==='shadow-blade') return attack?'melee':'cast';
  if (spellId==='shillelagh') return 'melee';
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

// Public visuals are a small catalogue reference, never an Actor or Activity snapshot.
export function publicSpellVisual(item,activity) {
  if (item?.type!=='spell' || isDimensionDoor(activity)) return;
  const effect=effectFor(item,activity);
  if (!effect || !Object.hasOwn(EFFECTS,effect)) return;
  return {effect,spell:item.flags?.['fvtt-browser-3d']?.effect?null:recognizedSpellIdentifier(item,effect),
    area:!!activity?.target?.template?.type, type:activity?.type};
}
function readVisual(v) {
  if (typeof v?.effect!=='string' || !Object.hasOwn(EFFECTS,v.effect)) return;
  const item={type:'spell',system:{identifier:typeof v.spell==='string' && v.spell.length<=80?v.spell:''}};
  const spellId=recognizedSpellIdentifier(item,v.effect);
  return {effect:v.effect,spellId,item};
}
function publicUse(message,ctx,snapshot,source,doc,midiAttack) {
  const flags=message.flags.dnd5e, sender=ctx.game.users?.get?.(authorId(message));
  if (!sender?.active || (!sender.isGM && !doc.actor.testUserPermission?.(sender,'OWNER')) || doc.hidden || doc.isSecret
    || message.blind || message.whisper?.length!==0) return null;
  const receipt=message.flags['fvtt-browser-3d'],visual=receipt?.spellVisual,v=readVisual(visual);
  const blade=receipt?.bladeUse ?? (visual?.type==='attack' && v?.spellId);
  const swing=typeof blade==='string' && Object.hasOwn(bladeBases,blade);
  if (swing) {
    if (message.speaker.actor!==doc.actor.id || doc.disposition===-2 || !flags.item?.id || !flags.activity?.id) return null;
    const native=flags.roll?.type==='attack' && message.rolls?.some(evaluatedRoll);
    const midi=midiAttack && flags.messageType==='usage' && ctx.game.modules?.get?.('midi-qol')?.active &&
      evaluatedRoll(message.flags['midi-qol']?.attackRoll);
    if (!native && !midi) return null;
  } else if (flags.messageType!=='usage' || flags.originatingMessage || !v ||
    !['save','heal','utility','summon','enchant','attack','damage'].includes(visual.type)) return null;
  const spatial=snapshot.environment?.geometryAllowed===true, area=!swing && visual.area===true;
  const targets=spatial && !area && Array.isArray(flags.targets) ? flags.targets.slice(0,8).flatMap(t=>{
    const target=tokenDocs(ctx).find(d=>d.uuid && d.uuid===t?.uuid && !d.hidden && !d.isSecret);
    const seen=target && snapshot.tokens.find(t=>t.id===target.id);
    return seen?[seen]:[];
  }):[];
  if (swing) {
    const weapon=projectBladeAttack(blade,message,null), motion=weapon.thrown?'ranged':'melee';
    return {id:'message:'+(flags.originatingMessage??message.id),sceneKey:snapshot.key,sourceKey:source.key,
      source:[...source.position],weapon,motion,effect:motion,attack:true,area:false,spatial,publicVisual:true,
      targetKeys:targets.map(t=>t.key),targets:targets.map(t=>[...t.position])};
  }
  return {id:'message:'+message.id,sceneKey:snapshot.key,sourceKey:source.key,source:[...source.position],
    effect:v.effect,spellId:v.spellId,motion:v.effect==='heal'?'heal':'cast',area,spatial,publicVisual:true,
    targetKeys:targets.map(t=>t.key),targets:targets.map(t=>[...t.position]),
    activityUuid:flags.activity?.uuid,authorId:sender.id};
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

// Resolve a later swing only from the active enchantment on this exact
// equipped item or the attacker's own benefit. Do not retain a cast by time
// or resolve an origin UUID against a different actor.
function equippedMagic(actor,item){
  if(item?.type!=='weapon'||!item.system?.equipped)return;
  const active=effect=>effect&&!effect.disabled&&!effect.isSuppressed&&effect.active!==false;
  const prefix=actor.uuid+'.Item.';
  const origin=effect=>{
    if(!active(effect)||!actor.uuid||!effect.origin?.startsWith?.(prefix))return;
    const spell=actor.items.get(effect.origin.slice(prefix.length).split('.')[0]);
    if(spell?.type==='spell'&&!spell.flags?.['fvtt-browser-3d']?.effect)return spell;
  };
  for(const effect of item.effects?.values?.()??[]){
    const spell=origin(effect);
    const id=spell&&recognizedSpellIdentifier(spell,'mark');
    if(id==='magic-weapon')return {id};
    if(id!=='elemental-weapon')continue;
    const values=new Set();
    for(const change of effect.changes??[]){
      if(change.key!=='activities[attack].damage.parts'||typeof change.value!=='string'||change.value.length>2048)continue;
      try{
        const types=JSON.parse(change.value)?.types;
        if(Array.isArray(types))for(const type of types)if(elements.includes(type))values.add(type);
      }catch{ /* Unrecognised data keeps the prismatic palette. */ }
    }
    return {id,element:values.size===1?[...values][0]:undefined};
  }
  for(const effect of actor.appliedEffects??actor.effects?.values?.()??[]){
    const spell=origin(effect);
    if(spell&&recognizedSpellIdentifier(spell,'bless')==='divine-favor')return {id:'divine-favor'};
  }
}

// Only a confirmed GM attack can animate the proxy activity used by a
// conjured weapon. Casts, counterspells and tactics never replay that hit.
function bladeStrike(message,ctx,snapshot,source,doc) {
  const f=message.flags['fvtt-browser-3d']?.attackResult,blade=f?.manifest;
  if (!blade || !Object.hasOwn(bladeBases,blade) || !f.id || !f.resourceId ||
      typeof f.hit!=='boolean' || message.blind || message.speaker?.actor!==doc.actor.id ||
      authorId(message)!==ctx.game.users.activeGM?.id || !ctx.game.users.get(authorId(message))?.isGM ||
      message.whisper?.length && !message.whisper.includes(ctx.game.user.id) ||
      doc.hidden || doc.isSecret || !message.rolls?.some(evaluatedRoll)) return;
  const flags=message.flags.dnd5e;
  if (flags.roll?.type!=='attack' || !flags.item?.id || !flags.activity?.id) return;
  const weapon=projectBladeAttack(blade,message,source.equipment),thrown=weapon.thrown;
  const spatial=snapshot.environment?.geometryAllowed===true;
  const target=spatial && snapshot.tokens.find(t=>t.id===f.target);

  return {id:'message:'+message.id,sceneKey:snapshot.key,sourceKey:source.key,source:[...source.position],
    targetKeys:target?[target.key]:[],targets:target?[[...target.position]]:[],spatial,attack:true,area:false,
    weapon,effect:thrown?'ranged':'melee',motion:thrown?'ranged':'melee',
    ...(target?{companyHit:f.hit}:{}),publicVisual:!message.whisper?.length};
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
  if (!actor) return null;
  if (message.flags['fvtt-browser-3d']?.attackResult?.manifest)
    return bladeStrike(message,ctx,snapshot,source,doc)??null;
  if (ctx.game.user?.isGM !== true && actor.testUserPermission?.(ctx.game.user, "OWNER") !== true)
    return publicUse(message,ctx,snapshot,source,doc,midiAttack);
  const item = actor.items?.get(flags.item?.id);
  const activity = item?.system?.activities?.get(flags.activity?.id);
  if (!item || !activity) return null;
  const dragon = dragonPerformance(source, item, activity);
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
  const basicTarget = message.flags?.['fvtt-browser-3d']?.attackResult?.target;
  if (isAttack && basicTarget && message.author?.isGM) {
    const match = snapshot.tokens.find(t => t.id === basicTarget);
    if (match) targets.push(match);
  }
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
  const enchantment=automatic&&spatial&&isAttack&&effect==='melee'&&equippedMagic(actor,item);
  const element=spatial&&['chromatic-orb','elemental-weapon'].includes(spellId)&&castElement(activity,message.rolls);
  const motion = performanceMotion(spellId,featureId,isAttack);
  const blade=automatic && bladeOf(item,activity);
  if (blade && damageOnly) return null;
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
    ...(blade && isAttack?{motion:weapon?.thrown?'ranged':'melee',effect:weapon?.thrown?'ranged':'melee'}:{}),
    ...(spatial && isAttack && message.author?.isGM && targets[0]?.id === basicTarget && basicTarget &&
      typeof message.flags['fvtt-browser-3d'].attackResult.hit === 'boolean'
      ? {companyHit:message.flags['fvtt-browser-3d'].attackResult.hit} : {}),
    ...(spellId ? { spellId } : {}),
    ...(mode ? {spellMode:mode} : {}),
    ...(featureId ? { featureId } : {}),
    ...(element?{element}:{}),
    ...(enchantment?{enchantment}:{}),
    ...(spatial&&feature?.effect===effect&&partyFeatures.has(feature.identifier)?{partyFeature:feature.identifier}:{}),
    ...(spellId==='eldritch-blast'&&spatial ? {beamCount:beamCount(item,actor,targets)} : {}),
    ...(selfTarget ? { selfTarget: true } : {}),
    sourceKey: source.key, source: [...source.position], visualVariant: resolveSpellVisualVariant(item, activity),
    targetKeys: spatial ? targets.slice(0, 8).map(t => t.key) : [],
    targets: spatial ? targets.slice(0, 8).map(t => [...t.position]) : [],
    spatial, area: EFFECTS[effect].area === true || ["circle", "cone", "cube", "cylinder", "line", "radius", "sphere", "square", "wall"].includes(activity.target?.template?.type),
    attack: isAttack && !damageOnly, damageOnly,
    activityUuid: flags.activity?.uuid ?? activity.uuid, authorId: authorId(message)
  };
}

// A spatial cast has no dnd5e usage card or guessed template association. Only
// the live GM-authored receipt can release its exact, already adjudicated aim.
export function projectSpatialRelease(message,userId,ctx,snapshot,local) {
  const {game,canvas}=ctx, f=snapshot.coordinateFrame;
  const data=message.flags?.['fvtt-browser-3d']?.spatialRelease;
  if (!data?.id || !data.gesture || !snapshot.key || !f || !canvas.ready || game.system?.id!=='dnd5e'
    || userId!==authorId(message) || game.users.activeGM?.id!==userId || !game.users.get(userId)?.isGM
    || message.visible===false || message.isContentVisible!==true || message.speaker?.scene!==canvas.scene.id
    || message.blind || message.whisper?.length && !message.whisper.includes(game.user.id)) return;
  const release = data.item ? data : data.gesture===local?.gesture ? local : data;
  const source=snapshot.tokens.find(t=>t.id===message.speaker.token);
  if (!release || !source) return;
  const doc=canvas.scene.tokens?.get?.(source.id) ?? tokenDocs(ctx).find(t=>t.id===source.id);
  if (!doc || doc.hidden || doc.isSecret || !doc.actor || doc.actor.id!==message.speaker.actor) return;
  const owner=game.user.isGM || doc.actor.testUserPermission?.(game.user,'OWNER');
  const visual=readVisual(data.visual);
  if (!snapshot.environment?.geometryAllowed || !release.shape) {
    if (!visual) return;
    return {id:'spatial:'+data.id,sceneKey:snapshot.key,sourceKey:source.key,source:[...source.position],
      castingId:data.gesture,spatial:false,area:false,motion:'cast',effect:visual.effect,targets:[],targetKeys:[],
      ...(Object.hasOwn(bladeBases,visual.spellId)?{spellId:visual.spellId}:{})};
  }
  const item=owner && release.item ? doc.actor.items?.get(release.item) : visual?.item;
  const activity=item===visual?.item && visual ? {type:data.visual.type} : item?.system.activities?.get(release.activity);
  if (!activity || item.flags?.['fvtt-browser-3d']?.effect==='off') return;
  const transmute=elements.includes(release.transmute)
    && !item.flags?.['fvtt-browser-3d']?.effect ? release.transmute : null;
  const original=visual?.effect ?? effectFor(item,activity);
  const isOrb=recognizedSpellIdentifier(item,original)==='chromatic-orb';
  const effect=isOrb?original:transmute ?? original, {shape,point}=release;
  const event={id:'spatial:'+data.id,sceneKey:snapshot.key,sourceKey:source.key,source:[...source.position],
    castingId:data.gesture,spatial:true,area:shape?.kind!=='token',motion:'cast',effect,
    visualVariant:transmute&&!isOrb ? undefined : resolveSpellVisualVariant(item,activity),targetKeys:[],targets:[]};
  if (!event.area) {
    const ids=Array.isArray(release.targets)?release.targets:[release.target];
    if (!effect || !ids.length || ids.length>12 || !ids.includes(release.target)) return;
    const targets=ids.map(id=>snapshot.tokens.find(t=>t.id===id));
    if (targets.some(t=>!t)) return;
    const spellId=(transmute&&!isOrb)||item.flags?.['fvtt-browser-3d']?.effect?null:recognizedSpellIdentifier(item,effect);
    const chosen=isOrb&&elements.includes(release.element)&&activity.damage?.parts?.[0]?.types?.has?.(release.element);
    const element=spellId==='chromatic-orb'&&(transmute??(chosen?release.element:castElement(activity)));
    return {...event,spellId,...(element?{element}:{}),motion:effect==='heal'?'heal':'cast',
      attack:!Object.hasOwn(bladeBases,spellId) && item.type==='spell' && activity.type==='attack' && ['rsak','msak'].includes(activity.actionType),
      ...(['magic-missile','eldritch-blast','scorching-ray'].includes(spellId) && Array.isArray(release.targets)
        ? {shotSequence:true}:{}),
      ...(spellId==='eldritch-blast'?{beamCount:Math.min(4,targets.length)}:{}),
      targetKeys:targets.map(t=>t.key),targets:targets.map(t=>[...t.position])};
  }
  const solid=spellVolume(shape,point,f);
  if (!solid) return;
  const volume=displayVolume(solid,f);
  event.targets=[volume.origin];
  if (effect==='fireball' && solid.kind==='sphere')
    return {...event,templateId:event.id,radius:Math.min(20,volume.radius),spellId:'fireball'};
  const spellId=transmute || item.flags?.['fvtt-browser-3d']?.effect ? null : recognizedSpellIdentifier(item,effect);
  return {...event,effect:'spatial-volume',volume,spellId,
    element:transmute ?? activity.damage?.parts?.[0]?.types?.values?.().next().value ?? effect};
}

const classFallbacks=new Map([
  ['move-hunters-mark','mark'],['move-hex','mark'],
  ['eyes-of-night','divination'],['vigilant-blessing','bless'],['divine-sense','divination'],['healing-hands-egw','heal'],
  ['dark-ones-blessing','bless'],['indomitable','bless'],['dark-ones-own-luck','arcane'],
  ['monk-dash','dash'],['monk-disengage','disengage'],
  ['turn-undead','fear'],['control-undead','mark'],['twilight-sanctuary','twilight-sanctuary'],
  ['dreadful-aspect','fear'],['harness-divine-power','radiant-form'],
  ['steps-of-night','steps-of-night'],['lay-on-hands','heal'],['potion','heal'],['divine-spark','heal'],
  ['combat-wild-shape','heal'],['wild-resurgence','summon'],['reckless-attack','precision-strike'],
  ['innate-sorcery','arcane'],['convert-slot','arcane'],['create-slot','arcane'],
  ['cunning-action-dash','dash'],['cunning-action-disengage','disengage'],['cunning-action-hide','hide']
]);
export function projectRiders(event,message,userId,ctx) {
  const list=[], receipt=message.flags?.['fvtt-browser-3d'];
  const riders=receipt?.attackResult?.riders;
  if (event.attack && event.spatial && event.targetKeys?.length && Array.isArray(riders)
    && ctx.game.users.activeGM?.id===userId && userId===authorId(message) && ctx.game.users.get(userId)?.isGM) {
    for (const key of new Set(riders.slice(0,3))) {
      if (!['divine-smite','sneak-attack','stunning-strike','eldritch-smite'].includes(key)) continue;
      const art=featureArt.get(key);
      list.push({id:event.id+'/'+key,sceneKey:event.sceneKey,sourceKey:event.sourceKey,
        source:event.source,targets:event.targets,targetKeys:event.targetKeys,spatial:true,area:false,
        motion:null,damageOnly:true,effect:art?.effect??key,
        ...(['divine-smite','sneak-attack'].includes(key)?{visualVariant:'weapon'}:{}),...(art?{featureId:art.id}:{})});
    }
  }
  return list;
}

export function projectTechnique(message,userId,ctx,snapshot) {
  const data=message.flags['fvtt-browser-3d'].technique, {game,canvas}=ctx;
  if (!data.id || !data.item || !canvas.ready || !snapshot.environment?.geometryAllowed || !snapshot.key ||
    game.system?.id!=='dnd5e' || game.users.activeGM?.id!==userId || userId!==authorId(message) ||
    !game.users.get(userId)?.isGM || message.visible===false || message.isContentVisible!==true ||
    message.speaker?.scene!==canvas.scene.id || message.whisper?.length && !message.whisper.includes(game.user.id)) return;
  const source=snapshot.tokens.find(t=>t.id===message.speaker.token);
  const target=data.target?snapshot.tokens.find(t=>t.id===data.target):source;
  if (!source || !target) return;
  const doc=canvas.scene.tokens?.get?.(source.id) ?? tokenDocs(ctx).find(t=>t.id===source.id);
  if (!doc || doc.hidden || doc.isSecret || !doc.actor || doc.actor.id!==message.speaker.actor ||
    !game.user.isGM && !doc.actor.testUserPermission?.(game.user,'OWNER')) return;
  const item=doc.actor.items?.get(data.item);
  // The GM's receipt can arrive after the last standard potion was consumed.
  const override=item?.flags?.['fvtt-browser-3d']?.effect;
  if (!item && data.key!=='potion' || override==='off') return;
  const blade=!override && item && bladeCommand(data.key,item);
  if (blade && !blade.forming) return; // The attack roll owns the motion.
  const art=override ? null : featureArt.get(data.key);
  const effect=Object.hasOwn(EFFECTS,override ?? '') ? override : art?.effect ?? classFallbacks.get(data.key)
    ?? effectFor(item,item.system?.activities?.values?.().next().value);
  if (!effect || !Object.hasOwn(EFFECTS,effect)) return;
  const grid=canvas.scene.grid;
  const sanctuaryRadius=!override&&data.key==='twilight-sanctuary'&&!data.target
    ?30/(feet(grid?.units)*grid?.distance):0;
  return {id:'technique:'+data.id,...(Number.isFinite(sanctuaryRadius)&&sanctuaryRadius>0
    ?{sanctuaryRadius:Math.min(20,sanctuaryRadius)}:{}),sceneKey:snapshot.key,sourceKey:source.key,source:[...source.position],
    targetKeys:[target.key],targets:[[...target.position]],selfTarget:source===target,spatial:true,area:false,
    ...(!override&&data.key==='move-hunters-mark'&&data.target&&target!==source
      ?{spellId:'hunters-mark',visualVariant:'rune'}:{}),
    ...(!override&&data.key==='turn-undead'?{partyFeature:'channel-divinity-turn-undead'}:
      !override&&partyFeatures.has(data.key)?{partyFeature:data.key}:{}),
    effect,motion:art?art.motion:EFFECTS[effect].motion,...(art?{featureId:art.id}:{}),
    ...(blade?.forming?{spellId:blade.blade,motion:'cast'}:{})};
}

export function projectEffectTemplate(template, event, ctx, snapshot = projectSnapshot(ctx)) {
  if (templateCast(template)!=null && 'message:'+templateCast(template)!==event?.id) return null;
  if (!event.area || !event.spatial || snapshot.key !== event.sceneKey || !snapshot.environment?.geometryAllowed
    || !template?.id || template.hidden || template.parent?.id !== ctx.canvas.scene.id
    || template.flags?.dnd5e?.origin !== event.activityUuid
    || documentUserId(template.author ?? template.user) !== event.authorId) return null;
  const f = snapshot.coordinateFrame;
  if (!f || ![template.x, template.y, template.distance].every(Number.isFinite) || template.distance <= 0) return null;
  if (event.effect === "fireball" && template.t !== "circle") return null;
  if (!["circle", "cone", "rect", "ray"].includes(template.t)) return null;
  const object = ctx.canvas.templates?.get?.(template.id) ?? template.object;
  if (object && (object.visible !== true || object.isPreview || object.document && object.document!==template)) return null;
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
    && [...i.system.activities?.values?.()??[]].some(activity => activity.uuid === uuid));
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
  const cardsByActivity=new WeakMap(), nativeRolls=new WeakMap(), withdrawn=new Set();
  const revoke=(id,ended)=>{
    withdrawn.add(id);
    if(withdrawn.size>512)withdrawn.delete(withdrawn.values().next().value);
    lifetimes.withdraw(id,ended);
  };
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
    if (!pending.size || !liveTemplates.size || !snapshot.environment?.geometryAllowed) return;
    for(const [templateId,{template}] of liveTemplates){
      if(consumed.has(templateId))continue;
      const matches=[...pending.entries()].flatMap(([key,value])=>{
        const tag=templateCast(template);
        if (tag!=null && 'message:'+tag!==key || template.flags?.dnd5e?.origin!==value.event.activityUuid ||
          documentUserId(template.author ?? template.user)!==value.event.authorId) return [];
        // Some Midi workflows persist exact template UUIDs. Prefer those when
        // available, without requiring the optional save-to-chat-card setting.
        const fresh=projectCombatMessage(value.message,ctx,snapshot,{midiAttack:true,midiDamage:true});
        if(!fresh)return [];
        const flags=value.message.flags?.["midi-qol"];
        const precise=lifetimes.templateRefs(key);
        const refs=precise.length?precise:value.templateRefs??flags?.templateUuids??(flags?.templateUuid?[flags.templateUuid]:[]);
        const uuid=template.uuid??`Scene.${ctx.canvas.scene.id}.MeasuredTemplate.${template.id}`;
        if(Array.isArray(refs)&&refs.length&&!refs.includes(uuid))return [];
        if(tag!=null && (template.flags.dnd5e.item!==value.message.flags?.dnd5e?.item?.uuid ||
          ctx.canvas.scene.templates?.get?.(template.id)!==template))return [];
        const exact=tag!=null || Array.isArray(refs)&&refs.includes(uuid);
        // The native activity UUID can be shared by many casts. Wait for
        // the local result or an exact public edge, never pick by recency.
        if(!exact && ctx.game.modules && !ctx.game.modules.get?.('midi-qol')?.active)return [];
        const event=projectEffectTemplate(template,getCastingBridge()?.decorateCombatEvent?.(fresh,value.message)??fresh,ctx,snapshot);
        return event?[{key,event,exact}]:[];
      });
      const exact=matches.filter(value=>value.exact),candidates=exact.length?exact:matches;
      if(candidates.length!==1)continue;
      const {key,event,exact:linked}=candidates[0];
      if(!linked)pending.delete(key);
      consumed.set(templateId,now());
      liveTemplates.delete(templateId);
      if(seen.has(event.id))continue;
      seen.set(event.id,now());
      if (view.snapshot!==snapshot) view.update(snapshot);
      if (view.hasCombatEffect?.(event.id)) continue;
      if (event.spellId==='glyph-of-warding') lifetimes.followGlyph(key,template,ctx,snapshot);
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
    if (!event.weapon?.manifest) event=getCastingBridge()?.decorateCombatEvent?.(event,message) ?? event;
    const record=!event.publicVisual && lifetimes.observe(message,event,ctx,snapshot);
    if (record?.writer && !record.aborted && !record.ended && snapshot.environment?.geometryAllowed)
      admitTemplates(record,ctx);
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
      const view=getView(),ended=castingEffects.get(id);
      for(const eventId of ended??[])view?.endCombatEffect?.(eventId,'cast-canceled',{immediate:true});
      castingEffects.delete(id);
      for(const key of ids){waitingCasts.delete(key);pending.delete(`message:${key}`);liveCards.delete(key);revoke(key,ended);}
      return;
    }
    if(phase!=='released')return;
    const view=getView();
    if(!view||view.closed||view.failed||view.windowControls?.collapsed){for(const id of ids)waitingCasts.delete(id);return;}
    if (!ids.some(key=>waitingCasts.has(key))) return;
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
  registrations.push(['preCreateChatMessage',hooks.on('preCreateChatMessage',safe((message,data,options,userId)=>{
    const view=getView();
    if (view && !view.closed && !view.failed) stampBladeUse(getContext(),message,userId);
  }))]);
  function admitTemplates(record,ctx) {
    for (const template of record.writableTemplates.values())
      if (!consumed.has(template.id) && ctx.canvas.scene.templates?.get?.(template.id)===template)
        liveTemplates.set(template.id,{template,at:now()});
  }
  // 5.2.5 uses one prepared Activity clone for message creation and the
  // subsequent template preview. Publish only its already-public card ID
  // in the original create operation. No extra update, targets or geometry.
  registrations.push(['dnd5e.postCreateUsageMessage',hooks.on('dnd5e.postCreateUsageMessage',safe((activity,message)=>{
    if (activity?.target?.template?.type && message?.id) cardsByActivity.set(activity,message);
  }))]);
  registrations.push(['dnd5e.preCreateActivityTemplate',hooks.on('dnd5e.preCreateActivityTemplate',safe((activity,data)=>{
    const m=cardsByActivity.get(activity);
    if (!m) return;
    cardsByActivity.delete(activity);
    const ctx=getContext(),{game,canvas}=ctx, scene=canvas.scene, f=m.flags?.dnd5e;
    if (game.modules?.get?.('midi-qol')?.active || !canvas.ready || !game.socket?.connected ||
      !m.id || game.messages?.get?.(m.id)!==m || m.visible!==true || m.isContentVisible!==true ||
      m.blind || m.whisper?.length!==0 || m.speaker?.scene!==scene?.id || !m.speaker.token ||
      authorId(m)!==game.user.id || f?.messageType!=='usage' || f.originatingMessage ||
      !activity.uuid || f.activity?.uuid!==activity.uuid || !activity.item?.uuid || f.item?.uuid!==activity.item.uuid ||
      data?.hidden || documentUserId(data?.author??data?.user)!==game.user.id ||
      data.flags?.dnd5e?.origin!==activity.uuid || data.flags.dnd5e.item!==activity.item.uuid) return;
    const source=scene.tokens.get(m.speaker.token);
    if (!source || source.hidden || source.isSecret || source.disposition===-2 || source.actor!==activity.actor ||
      unseen(source.actor?.statuses) || canvas.tokens?.get?.(source.id)?.isVisible!==true ||
      source.actor.id!==m.speaker.actor || !source.actor.testUserPermission?.(game.user,'OWNER') ||
      source.actor.items.get(activity.item.id)?.system.activities.get(activity.id)?.uuid!==activity.uuid) return;
    (data.flags['fvtt-browser-3d']??={}).nativeCast??=m.id;
  }))]);
  registrations.push(["createChatMessage", hooks.on("createChatMessage", safe((message,options,userId) => {
    getCastingBridge()?.receiveCreate?.(message,options,userId);
    const view = getView();
    if (!view || view.closed || view.failed || view.windowControls?.collapsed) { pending.clear(); liveCards.clear();liveTemplates.clear(); return; }
    // Ignore history/imports arriving outside the live event window.
    if (!Number.isFinite(message?.timestamp) || Math.abs(now() - message.timestamp) > 30000) return;
    if (message.visible===false || message.isContentVisible!==true || withdrawn.has(message.id) ||
      withdrawn.has(message.flags?.dnd5e?.originatingMessage)) return;
    const receipt=message.flags?.['fvtt-browser-3d'];
    if ((receipt?.spellVisual || receipt?.bladeUse) && authorId(message)!==userId) return;
    // A player request, GM acknowledgement or dice-only audit has no scene
    // representation. Do not rebuild the scene and fog for each handshake.
    if (!receipt?.impacts?.length && !receipt?.spatialRelease && !receipt?.technique &&
      !message.flags?.dnd5e?.activity?.id) return;
    const ctx = getContext(), snapshot = projectSnapshot(ctx); prune(snapshot, view);
    view.attackControls?.feedback?.receive(message,userId,ctx,snapshot);
    if (receipt?.spatialRelease || receipt?.technique) {
      const event=receipt.technique?projectTechnique(message,userId,ctx,snapshot)
        :projectSpatialRelease(message,userId,ctx,snapshot,view.templatePlacement?.release);
      if (!event || seen.has(event.id)) return;
      seen.set(event.id,now());
      if (receipt.spatialRelease) observeBlade(ctx,message,event);
      view.update(receipt.spatialRelease && Object.hasOwn(bladeBases,event.spellId)?projectSnapshot(ctx):snapshot);
      view.playCombatEffect(event);
      return;
    }
    if (message.id && message.isContentVisible === true && message.speaker?.scene === ctx.canvas.scene?.id
      && message.flags?.dnd5e?.messageType === "usage") liveCards.set(message.id, now());
    if(deferCast(message,{midiAttack:true,midiDamage:true}))return;
    const event = projectCombatMessage(message, ctx, snapshot, { midiAttack: true, midiDamage: true });
    if (!event || seen.has(event.id)) return;
    seen.set(event.id, now());
    playAccepted(message,event,ctx,snapshot,view);
    for (const rider of projectRiders(event,message,userId,ctx)) view.playCombatEffect(rider);
  }))]);
  registrations.push(["updateChatMessage", hooks.on("updateChatMessage", safe((message, update, options, userId) => {
    getCastingBridge()?.receiveUpdate?.(message,update,options,userId);
    // Midi 13.0.51 persists evaluated attackRoll onto its existing usage card.
    // Only accept an explicit roll change on a card observed live in this view.
    const view = getView();
    if (!view || view.closed || view.failed || view.windowControls?.collapsed) { pending.clear(); liveCards.clear();liveTemplates.clear(); return; }
    const claim = doorClaim(message);
    if (!claim && !liveCards.has(message?.id) && !lifetimes.casts.has(castKey(message))) return;
    const ctx = getContext(), snapshot = projectSnapshot(ctx); prune(snapshot, view);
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
    if(area && area.message.id===message.id){area.message=message;resolveAreas(ctx,snapshot,view);}
    const attackChanged = evaluatedRoll(changedMidiAttack(update)), damageChanged = changedMidiDamage(update);
    if (!attackChanged && !damageChanged) return;
    if (message.flags?.['fvtt-browser-3d']?.bladeUse && authorId(message)!==userId &&
        ctx.game.users?.activeGM?.id!==userId) return;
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
      || lifetimes.deletedTemplates.has(templateUuid(template)) || withdrawn.has(templateCast(template))
      ||!snapshot.environment?.geometryAllowed || consumed.has(template.id))return;
    lifetimes.templateObserved(template,ctx,snapshot);
    liveTemplates.set(template.id,{template,at:now()});resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(["deleteMeasuredTemplate",hooks.on("deleteMeasuredTemplate",safe(template=>{
    liveTemplates.delete(template.id);
    const tag=templateCast(template),key=tag && 'message:'+tag;
    if (key && !lifetimes.casts.has(key)) {
      const id=key+'/template:'+template.id;
      if(seen.has(id))getView()?.endCombatEffect?.(id,'native-template-deleted',{immediate:true});
    }
    const ctx=getContext();lifetimes.templateDeleted(template,ctx,projectSnapshot(ctx));
  }))]);
  registrations.push(["refreshMeasuredTemplate",hooks.on("refreshMeasuredTemplate",safe(object=>{
    const view=getView();if(!view||view.closed||view.failed||view.windowControls?.collapsed)return;
    if (object?.isPreview || !object?.document?.id || object.document.hidden ||
        (!liveTemplates.has(object.document.id) && !object.document.flags?.dnd5e?.origin)) return;
    if (!lifetimes.casts.size && !liveTemplates.has(object.document.id)) return;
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
  registrations.push(["deleteChatMessage",hooks.on("deleteChatMessage",safe(message=>{
    doorClaims.delete(doorClaim(message)?.nonce);
    pending.delete(`message:${message?.id}`);liveCards.delete(message?.id);waitingCasts.delete(message?.id);
    if (!message?.id || !message.flags?.dnd5e?.activity?.id) return;
    const key='message:'+message.id;
    if(!lifetimes.casts.has(key)) for(const id of seen.keys())
      if(id===key || id.startsWith(key+'/template:'))getView()?.endCombatEffect?.(id,'native-card-withdrawn',{immediate:true});
    revoke(message.id);
    if(pending.get(castKey(message))?.message===message)pending.delete(castKey(message));
    for(const [key,{message:m}] of waitingCasts) if(m.flags?.dnd5e?.originatingMessage===message.id)waitingCasts.delete(key);
    for(const [key,{template}] of liveTemplates) if(templateCast(template)===message.id)liveTemplates.delete(key);
  }))]);
  registrations.push(["dnd5e.postUseActivity",hooks.on("dnd5e.postUseActivity",safe((activity,config,results)=>{
    cardsByActivity.delete(activity);
    if(!results?.message?.id || withdrawn.has(results.message.id)) return;
    const ctx=getContext(),snapshot=projectSnapshot(ctx);
    if(!config?.workflow && ['damage','heal'].includes(activity.type) && config?.create?.measuredTemplate)
      nativeRolls.set(activity,results.message);
    if(!config?.workflow && waitingCasts.has(results.message.id)) {
      // The casting bridge may still cancel a paid cast (no template, lost
      // landing, revoked access). Its release must precede any area body.
      lifetimes.deferUse(activity,config,results,ctx,snapshot);
      return;
    }
    const record=lifetimes.nativeUse(activity,config,results,ctx,snapshot);
    // placeables can become ready after the create hook, or during an async
    // native preview. Only re-admit the original, validated live document.
    if (record?.writer && !record.aborted && !record.ended && snapshot.environment?.geometryAllowed)
      admitTemplates(record,ctx);
    if(config?.create?.measuredTemplate===true && Array.isArray(results?.templates)&&!results.templates.length)
      pending.delete(`message:${results.message?.id}`);
    const view=getView();if(view&&!view.closed&&!view.failed)resolveAreas(ctx,snapshot,view);
  }))]);
  registrations.push(['dnd5e.rollDamage',hooks.on('dnd5e.rollDamage',safe((rolls,{subject}={})=>{
    const card=nativeRolls.get(subject);
    if(!card || !rolls?.some?.(evaluatedRoll))return;
    nativeRolls.delete(subject);
    const ctx=getContext();
    lifetimes.nativeDamage(card,ctx,projectSnapshot(ctx));
  }))]);
  registrations.push(["midi-qol.RollComplete",hooks.on("midi-qol.RollComplete",safe(workflow=>{
    const ctx=getContext();lifetimes.midi(workflow,ctx,projectSnapshot(ctx),{complete:true});
  }))]);
  registrations.push(["updateActiveEffect",hooks.on("updateActiveEffect",safe(effect=>retractBlade(getContext(),effect,false)))]);
  registrations.push(["deleteActiveEffect",hooks.on("deleteActiveEffect",safe(effect=>{
    retractBlade(getContext(),effect,true);
    if (!lifetimes.casts.size) return;
    const ctx=getContext();lifetimes.effectDeleted(effect,ctx,projectSnapshot(ctx));
  }))]);
  const sync = snapshot => {
    if (!lifetimes.casts.size && !(pending.size && liveTemplates.size)) return;
    const ctx = getContext(), view=getView();
    const projected = snapshot && snapshot === getView()?.snapshot && ctx.canvas?.ready &&
      ctx.game?.socket?.connected !== false && snapshot.key === `${ctx.game?.world?.id ?? "world"}/${ctx.canvas.scene?.id}`;
    const current=projected ? snapshot : projectSnapshot(ctx);
    if (pending.size && liveTemplates.size && view && !view.closed && !view.failed && !view.parked && !view.windowControls?.collapsed) {
      prune(current,view);
      resolveAreas(ctx,current,view);
    }
    lifetimes.sync(ctx,current);
  };
  // Three-dimensional Shield reactions consume the slot directly and never
  // post a usage card. Only the GM-authored, live effect may open the shell.
  registrations.push(["createActiveEffect",hooks.on("createActiveEffect",safe((effect,options,userId)=>{
    const flag=effect?.flags?.['fvtt-browser-3d']?.shield;
    if(!lifetimes.casts.size&&!flag)return;
    const ctx=getContext(),snapshot=projectSnapshot(ctx);
    if(lifetimes.casts.size){
      lifetimes.wardCreated(effect,ctx,snapshot);lifetimes.sync(ctx,snapshot);
    }
    if(!flag||!Number.isInteger(flag.cycle)||!effect.id||effect.disabled||effect.isSuppressed||!snapshot.key||!snapshot.environment?.geometryAllowed)return;
    const {game,canvas}=ctx,combat=game.combat,view=getView();
    if(!canvas.ready||!view||view.closed||view.failed||view.windowControls?.collapsed||game.system?.id!=='dnd5e'
      ||!userId||userId!==game.users.activeGM?.id||!game.users.get(userId)?.isGM
      ||!combat?.started||flag.combat!==combat.id||combat.scene?.id!==canvas.scene.id)return;
    const c=combat.combatants.get(flag.combatant),doc=canvas.scene.tokens.get(c?.tokenId);
    const actor=doc?.actor,token=snapshot.tokens.find(t=>t.id===doc?.id);
    if(!actor||!token||c.hidden||doc.hidden||doc.isSecret||actor!==effect.parent||actor.effects.get(effect.id)!==effect
      ||!game.user.isGM&&!actor.testUserPermission?.(game.user,'OWNER'))return;
    const item=[...actor.items.values()].find(i=>i.type==='spell'&&i.uuid===effect.origin);
    if(!item||item.flags?.['fvtt-browser-3d']?.effect||recognizedSpellIdentifier(item,'shield')!=='shield')return;
    const id='reaction:'+token.key+':'+effect.id;
    prune(snapshot,view);
    if(seen.has(id))return;
    seen.set(id,now());
    view.update(snapshot);
    view.playCombatEffect({id,sceneKey:snapshot.key,sourceKey:token.key,source:[...token.position],
      spatial:true,area:false,selfTarget:true,targets:[],targetKeys:[],effect:'shield',spellId:'shield',
      motion:null,visualVariant:'shield'});
  }))]);
  for(const name of ["updateWorldTime","updateCombat","deleteCombat","updateActiveEffect","updateMeasuredTemplate"])
    registrations.push([name,hooks.on(name,safe(() => sync()))]);
  for (const name of ["canvasTearDown", "canvasReady"]) registrations.push([name, hooks.on(name, () => { doorClaims.clear(); seen.clear(); pending.clear(); liveCards.clear();liveTemplates.clear();consumed.clear(); waitingCasts.clear(); castingEffects.clear(); getView()?.clearCombatEffects?.(); })]);
  const dispose = () => { for (const [name, id] of registrations) hooks.off(name, id); doorClaims.clear(); seen.clear(); pending.clear(); liveCards.clear();liveTemplates.clear();consumed.clear(); waitingCasts.clear(); castingEffects.clear(); lifetimes.dispose(); };
  dispose.castPhase=safe(castPhase);
  dispose.sync=safe(sync);
  dispose.finished=safe(event=>{
    if (!lifetimes.casts.has(event?.castId ?? event?.id?.split('/template:')[0])) return;
    const ctx=getContext();lifetimes.finished(event,ctx,projectSnapshot(ctx));
  });
  return dispose;
}

