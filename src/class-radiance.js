import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID, weaponChoices } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { collisionTest } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { spellRecord } from './spell-catalog.js';

import { favor, mantle, radiantSpells } from './abilities/weapon-buffs.js';
export { radiantSpells };
const tag=e=>e?.flags?.[ID]?.concentration;
const issued=new WeakMap(), sources=new WeakMap();

// Both old cards have a broad damage bonus. Mantle even targets all
// damage types. Never project these changes onto an actor or run an aura
// module. Use the original slot and an effect-free prepared copy instead.
export function radiantActivity(ctx,a) {
  const item=a?.item,s=item?.system,id=s?.identifier,own=id===favor, f=item?.flags;
  if (item?.type!=='spell' || !radiantSpells.has(id) || s.source?.rules!=='2014' || s.school!=='evo' ||
    s.level!==(own?1:3) || s.activities.size!==1 || a.type!=='utility' || a.isRider || a.roll?.formula || a.formula ||
    !s.properties?.has('vocal') || s.properties.has('somatic')!==own || s.properties.has('material') ||
    !s.properties.has('concentration') || !a.requiresConcentration || a.duration?.units!=='minute' ||
    Number(a.duration.value)!==1 || a.activation?.type!==(own?'bonus':'action') || a.activation.condition ||
    (a.activation.value??1)!==1 || a.range?.units!=='self' || a.range.special || a.target?.template?.type ||
    !['','self'].includes(a.target?.affects?.type??'') || a.target?.affects?.special ||
    Number(a.target?.affects?.count)>1 || !a.requiresSpellSlot || !a.consumption?.spellSlot ||
    resourceIndices(a).length || a.consumption.scaling?.allowed || a.uses?.max || s.uses?.max ||
    isScripted(item,a) || f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k])) return;
  if (!item.effects?.size && !a.effects?.length) return a;
  const link=a.effects?.[0],e=link && (link.effect??item.effects?.get(link._id));
  const aura=e?.flags?.ActiveAuras, dae=e?.flags?.dae, [c,empty]=e?.changes??[];
  if (!ctx.game.modules || legacyActive(ctx.game) || ['dae','ActiveAuras'].some(k=>ctx.game.modules.get(k)?.active) ||
    !e || item.effects.size!==1 || a.effects.length!==1 || link.onSave || link.level?.min || link.level?.max ||
    e.transfer || e.disabled || e.statuses?.size || e.duration?.rounds!==10 || e.duration.seconds || e.duration.turns ||
    isScripted(e) || dae?.macro?.command || dae?.specialDuration?.length || dae?.enableCondition || dae?.disableCondition ||
    dae?.macroRepeat && dae.macroRepeat!=='none' || aura?.customCheck || aura?.statuses?.length ||
    e.changes?.length!==(own?1:2) || c.mode!==2 || c.value!=='+1d4[radiant]' ||
    c.key!==(own?'system.bonuses.weapon.damage':'system.bonuses.All-Damage') || typeof item.clone!=='function') return;
  if (own ? aura?.isAura : !aura?.isAura || aura.aura!=='Allies' || Number(aura.radius)!==30 ||
    aura.ignoreSelf || aura.hostile || aura.type || aura.alignment || empty.key!=='system.bonuses.mwak.damage' ||
    empty.mode!==2 || empty.value!=='') return;
  const copy=item.clone({effects:[],['system.activities.'+a.id+'.effects']:[],
    'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const clean=copy.system.activities.get(a.id);
  if (clean?.item===copy && clean.actor===a.actor && !copy.effects.size && !clean.effects?.length &&
    !isScripted(copy,clean)) return clean;
}

// The real concentration document is the only persistent state. A player
// cannot grant a party-wide damage bonus by authoring a lookalike flag.
export function grantRadiance(ctx,cast,entry) {
  const {spell,turn,focus,id}=cast, {actor,source,combat}=turn, m=tag(focus);
  if (!activeGM(ctx.game) || !id || entry.token!==source || entry.actor!==actor || !radiantSpells.has(spell.id) ||
    !m || m.cast!==id || m.combat!==combat.id || m.source!==source.id || m.round!==combat.round ||
    m.rounds!==(spell.meta?.split('+').includes('extended-spell')?20:10) || focus.origin!==spell.item.uuid ||
    actor.effects.get(focus.id)!==focus || !actor.concentration?.effects?.has(focus) ||
    focus.disabled || focus.isSuppressed || focus.changes?.length)
    throw Error('武器光耀附伤的专注回执未确认，请 GM 核对');
  issued.set(focus,{game:ctx.game,gm:ctx.game.user,combat,actor,item:spell.item,key:spell.id,cast:id,
    source:source.id,start:m.round,rounds:m.rounds,revision:focus._stats?.modifiedTime});
  if (!sources.has(combat)) sources.set(combat,new Set());
  sources.get(combat).add(source.id);
  return (spell.id===favor?'神恩术':'圣战士披风 · 30 尺')+' · 武器命中 +1d4 光耀';
}

const alive=t=>t?.document && !t.isPreview && !t.document.hidden && !t.document.isSecret && t.document.disposition!==-2 &&
  t.document.actor?.system?.attributes?.hp?.value>0 && !incapacitated(t.document.actor.statuses);
function reaches(ctx,source,target) {
  if (source.id===target.id) return true;
  const side=source.document.disposition, {scene}=ctx.canvas;
  if (![1,-1].includes(side) || side!==target.document.disposition || source.document.actor===target.document.actor) return false;
  try {
    const g=measureAttackDistance({actionType:'rsak'},source,target,scene);
    return g && g.distance*feet(scene.grid.units)<=30.0001 && attackCover(g,scene.grid,collisionTest(ctx))!==Infinity;
  } catch { return false; } // Unavailable aura geometry cannot cancel a committed strike.
}

function active(ctx,turn,source,focus) {
  const r=issued.get(focus), m=tag(focus), {combat}=turn;
  if (!r || r.game!==ctx.game || r.gm!==ctx.game.user || r.combat!==combat || r.source!==source.id ||
    r.actor!==source.document.actor || r.actor.effects.get(focus.id)!==focus || focus.origin!==r.item.uuid ||
    focus.disabled || focus.isSuppressed || focus.changes?.length || r.revision!==focus._stats?.modifiedTime ||
    m?.cast!==r.cast || m.combat!==combat.id || m.source!==r.source || m.round!==r.start || m.rounds!==r.rounds) return;
  const index=combat.turns.findIndex(c=>c.tokenId===source.id && !c.defeated);
  if (index>=0 && combat.round>=r.start && (combat.round<r.start+r.rounds ||
    combat.round===r.start+r.rounds && combat.turn<index)) return r;
}

function alreadyApplied(actor,r,focus) {
  for (const e of actor.appliedEffects??actor.effects.values()) {
    if (e.disabled || e.isSuppressed || !e.changes?.some(c=>/^system\.bonuses\.(?:[mr]wak\.damage|weapon\.damage|All-Damage)$/.test(c.key))) continue;
    if (e.origin===r.item.uuid || focus.uuid && (e.origin===focus.uuid || e.flags?.dnd5e?.dependentOn===focus.uuid) ||
      e.name===r.item.name || e.sourceItem?.system?.identifier===r.key ||
      spellRecord({type:'spell',name:e.name})?.identifier===r.key) return true;
  }
  return false;
}

function benefits(ctx,turn,target) {
  const keys=new Set(), {scene,tokens}=ctx.canvas;
  for (const id of sources.get(turn.combat)??[]) {
    const t=tokens.get(id);
    if (!alive(t) || t.document.parent!==scene) continue;
    for (const focus of t.document.actor.concentration?.effects??[]) {
      const r=active(ctx,turn,t,focus);
      if (!r || keys.has(r.key) || r.key===favor && t.id!==target.id ||
        !reaches(ctx,t,target) || alreadyApplied(target.document.actor,r,focus)) continue;
      keys.add(r.key);
    }
  }
  return keys;
}

export function weaponRadiance(ctx,turn,plan) {
  if (!sources.has(turn?.combat) || !activeGM(ctx.game) || !turn.combat?.started || ctx.game.combat!==turn.combat ||
    ctx.canvas.scene!==turn.scene || !alive(turn.source) || turn.source.document.actor!==turn.actor ||
    plan?.spellAttack || plan?.fragment || !['weapon','feat'].includes(plan?.activity?.item?.type) ||
    !['mwak','rwak'].includes(plan?.activity?.actionType) || plan.activity.item?.actor!==turn.actor) return [];
  return [...benefits(ctx,turn,turn.source)];
}

export function radiantRecipients(ctx,turn,id) {
  if (!radiantSpells.has(id) || !activeGM(ctx.game) || !turn.combat?.started ||
    ctx.game.combat!==turn.combat || ctx.canvas.scene!==turn.scene || !alive(turn.source) ||
    turn.source.document.actor!==turn.actor) return 0;
  const seen=new Set();
  for (const c of turn.combat.turns) {
    const own=c.tokenId===turn.source.id;
    if (!own && id===favor || c.defeated || c.hidden) continue;
    const t=own?turn.source:ctx.canvas.tokens.get(c.tokenId), actor=t?.document.actor;
    if (!actor || seen.has(actor) || !alive(t) || !own && (!t.visible || !t.isVisible || unseen(actor.statuses)) ||
      !reaches(ctx,turn.source,t) || !weaponChoices(actor).length || benefits(ctx,turn,t).has(id)) continue;
    seen.add(actor);
  }
  return seen.size;
}
