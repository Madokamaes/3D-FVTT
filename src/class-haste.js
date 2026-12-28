import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { incapacitated } from './basic-attack-rules.js';
import { grantTrait, trait } from './class-features.js';
import { concentrating, focusTag, hasteEffect } from './haste-state.js';
import { spellRecord } from './spell-catalog.js';

const speeds=['walk','fly','swim','climb','burrow'];
const key='haste', tired='haste-lethargy';
const issued=new WeakMap();
const oldChanges=[
  ['system.attributes.ac.bonus',2,'+2'],
  ['flags.midi-qol.advantage.ability.save.dex',2,'1'],
  ['system.attributes.movement.all',0,'*2']
];

// Only the audited 2014 utility. Neither the CUSTOM movement change nor
// any third-party flags are applied. Payment still uses the original item.
export function hasteActivity(ctx,a) {
  const i=a.item,s=i.system,f=i.flags,t=a.target?.affects;
  if (i.type!=='spell' || s.identifier!==key || s.source?.rules!=='2014' || s.source.book!=='PHB' ||
    s.school!=='trs' || s.level!==3 || s.activities.size!==1 || a.type!=='utility' || a.isRider ||
    a.roll?.formula || a.formula || !['vocal','somatic','material','concentration'].every(k=>s.properties?.has(k)) ||
    !a.requiresConcentration || a.duration?.units!=='minute' || Number(a.duration.value)!==1 ||
    a.activation?.type!=='action' || (a.activation.value??1)!==1 || a.activation.condition ||
    a.range?.units!=='ft' || Number(a.range.value)!==30 || a.range.special || a.target?.template?.type ||
    !['creature','willing'].includes(t?.type) || Number(t.count)!==1 || t.special || t.choice ||
    !a.requiresSpellSlot || !a.consumption?.spellSlot || resourceIndices(a).length ||
    a.consumption.scaling?.allowed || a.uses?.max || s.uses?.max || isScripted(i,a) ||
    f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k])) return;
  if (!i.effects?.size && !a.effects?.length) return a;
  const link=a.effects?.[0],e=link && (link.effect??i.effects?.get(link._id)),dae=e?.flags?.dae;
  if (!ctx.game.modules || legacyActive(ctx.game) || ctx.game.modules.get('dae')?.active ||
    !e || i.effects.size!==1 || a.effects.length!==1 || link.onSave || link.level?.min || link.level?.max ||
    e.transfer || e.disabled || e.statuses?.size || e.duration?.seconds!==60 || e.duration.rounds || e.duration.turns ||
    isScripted(e) || dae?.macro?.command || dae?.specialDuration?.length || dae?.durationExpression ||
    dae?.enableCondition || dae?.disableCondition || dae?.selfTarget || dae?.selfTargetAlways ||
    dae?.macroRepeat && dae.macroRepeat!=='none' || e.flags?.ActiveAuras?.isAura ||
    e.changes?.length!==3 || !oldChanges.every(([key,mode,value],idx)=>{
      const c=e.changes[idx];
      return c.key===key && c.mode===mode && c.value===value && c.priority===20;
    }) || typeof i.clone!=='function') return;
  const copy=i.clone({effects:[],['system.activities.'+a.id+'.effects']:[],
    'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const clean=copy.system.activities.get(a.id);
  if (clean?.item===copy && clean.actor===a.actor && !copy.effects.size && !clean.effects?.length &&
    !isScripted(copy,clean)) return clean;
}

export function hasteReason(ctx,source,token) {
  const {combat}=ctx.game,actor=token.document.actor,attr=actor.system.attributes;
  const same=combat?.turns.filter(c=>c.tokenId===token.id || c.actor===actor);
  if (same?.length!==1 || same[0].tokenId!==token.id || same[0].defeated || same[0].hidden ||
    token.document.hidden || token.document.isSecret || !(attr.hp?.value>0) || incapacitated(actor.statuses) ||
    token!==source && (![1,-1].includes(source.document.disposition) || token.document.disposition!==source.document.disposition) ||
    !Number.isFinite(attr.ac?.value) || !Number.isFinite(attr.movement?.walk))
    return '请核对自愿目标、可见性、先攻顺序及护甲和速度';
  for (const e of actor.appliedEffects??actor.effects.values()) {
    if (e.disabled || e.isSuppressed) continue;
    if ([key,tired].includes(trait(e)?.key) || !focusTag(e) && (e.sourceItem?.system?.identifier===key ||
      spellRecord({type:'spell',name:e.name})?.identifier===key))
      return '加速术不叠加，已有加速或虚弱请由 GM 核对';
  }
}

// A recipient has exactly one effect. The caster's native concentration is
// its authority. Only the issuing GM may spend the additional action.
export function hasteState(combat,actor,tokenId,game=globalThis.game) {
  const info=hasteEffect(combat,actor,tokenId);
  if (info?.key!==key) return info?.key;
  const {effect,focus,meta}=info,proof=issued.get(effect);
  if (game?.user?.isGM===false || proof?.focus===focus && proof.gm===game?.user && proof.target===meta.target &&
    proof.combat===combat && proof.actor===actor && proof.cast===meta.cast) return key;
}

export async function grantHaste(ctx,cast,entry,guard) {
  const {turn,spell,focus,id}=cast,{combat,source}=turn,{actor,token}=entry;
  const m={target:token.id,cast:id,focus:focus?.id};
  if (!id || !focus || focus.origin!==spell.item.uuid || focus.changes?.length ||
    !ctx.game.user.isGM || ctx.game.users.activeGM!==ctx.game.user || hasteReason(ctx,source,token) ||
    concentrating(combat,{...m,source:source.id,start:combat.round,rounds:spell.when.rounds})!==focus)
    throw Error('加速术目标或原生专注已变化，请 GM 核对');
  const ac=actor.system.attributes.ac.calc==='flat'?'flat':'bonus';
  const changes=[{key:'system.attributes.ac.'+ac,mode:2,value:'2',priority:20},
    ...speeds.map(k=>({key:'system.attributes.movement.'+k,mode:1,value:'2',priority:50}))];
  // No dependentOn. Native cascade deletion would erase the timing anchor
  // before we can turn this same document into the one-turn penalty.
  const e=await grantTrait(turn,actor,key,'加速术',{item:spell.item,changes,data:m,rounds:spell.when.rounds},guard);
  issued.set(e,{focus,gm:ctx.game.user,actor,combat,target:token.id,cast:id});
  if (hasteState(combat,actor,token.id,ctx.game)!==key) throw Error('未确认加速术，请 GM 核对');
  return '加速术 · AC +2，敏捷豁免优势，速度翻倍，每回合一次加速动作';
}

export const hasteEnded=(e,c)=>trait(e)?.key===key && (e.disabled || e.isSuppressed || !concentrating(c,trait(e)));

export async function expireHaste(e,c,check,endFocus) {
  const m=trait(e),index=c.turns.findIndex(t=>t.tokenId===m.target && t.actor===e.parent);
  if (index<0 || !c.started || m.key!==key) return false;
  const proof=issued.get(e);
  // If the target has not acted, this round contains its next turn.
  // Ending during or after its turn means through the end of the next one.
  const data={...m,key:tired,start:c.round-Number(index>c.turn),source:m.target,rounds:1,end:true,focus:null};
  check();
  await e.update({name:'加速术结束 · 虚弱',disabled:false,changes:[],['flags.'+ID+'.technique']:data});
  check();
  if (trait(e)?.key!==tired || e.changes?.length) throw Error('加速术结束时间未确认，请 GM 核对');
  issued.delete(e);
  if (proof && proof.combat===c && proof.focus===concentrating(c,m)) await endFocus(proof.focus.parent,proof.focus.id);
  return true;
}
