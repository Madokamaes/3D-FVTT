import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { resourceIndices } from './combat-payments.js';
import { benefitOn } from './class-beacon.js';
import { trait } from './class-features.js';
import { incapacitated } from './basic-attack-rules.js';

// PHB 2014. The eagle in this six-activity card incorrectly points to Dex.
// Match the exact activity/effect pairs before discarding all legacy data.
const choices=new Map([
  ['MZjYZlPE6ErJXyMU',['iUf6mWTs4VBAez1k','str','牛之悍力','力量检定优势，负重翻倍由 GM 核对']],
  ['suC4xmkTkviqp2SY',['t8DRRrfphESUxv1R','dex','猫之优雅','敏捷检定优势，非失能时免除 20 尺内的坠落伤害']],
  ['oh5MLkR10QWZigw3',['ig9phcfBKqzFcu02','cha','鹰之威仪','魅力检定优势']],
  ['H526ujoh7oIBBMI0',['znCGI4xvOkOSPNQ7','int','狐之狡黠','智力检定优势']],
  ['z5aUCOlPFgeZojoy',['AEwTsjWWJUHcvvAM','wis','枭之睿智','感知检定优势']],
  ['E3vLZKpAREMP2KUx',['d2aHZDpgqauFo95P','con','熊之坚韧','体质检定优势，2d6 临时生命持续至法术结束']]
]);
export function enhanceChoice(activity) {
  const record=choices.get(activity?.id);
  if (!record) return;
  const [,ability,name,detail]=record;
  return {ability,name,detail};
}

function known(a) {
  const choice=choices.get(a.id);
  if (!choice) return false;
  const [effectId,ability,name]=choice,isBear=ability==='con',item=a.item;
  const t=a.target?.affects,link=a.effects?.[0],e=link && (link.effect??item.effects.get(link._id)),dae=e?.flags?.dae;
  const [first,second]=e?.changes??[];
  if (a.type!=='utility' || !a.name?.startsWith(name) || a.activation?.type!=='action' ||
      (a.activation.value??1)!==1 || a.activation.condition || a.isRider || a.uses?.max ||
      !a.requiresSpellSlot || !a.requiresConcentration || !a.consumption?.spellSlot || resourceIndices(a).length ||
      a.consumption.scaling?.allowed || a.range?.units!=='touch' || a.range.special ||
      t?.type!=='creature' || t.choice || t.special || a.target.template?.type || a.target.override ||
      a.duration?.units!=='hour' || Number(a.duration.value)!==1 || a.roll?.formula || a.formula ||
      a.damage?.parts?.length || isScripted(item,a) || [a,a._source].some(v=>
        v?.effectConditionText || v?.isOverTimeFlag || v?.midiProperties?.triggeredActivityConditionText) ||
      !e || e!==item.effects.get(effectId) || !e.name?.startsWith(name) || a.effects.length!==1 ||
      link.onSave || link.level?.min || link.level?.max || e.disabled || e.transfer || e.statuses?.size ||
      isScripted(e) || e.flags?.ActiveAuras?.isAura || e.flags?.ActiveAuras?.customCheck ||
      dae?.macro?.command || dae?.durationExpression || dae?.enableCondition || dae?.disableCondition ||
      dae?.selfTarget || dae?.selfTargetAlways || dae?.specialDuration?.length ||
      e.changes?.length!==(isBear?2:1) || first?.mode!==2 || first.priority!==20 ||
      first.value!==(isBear?'+1':'') ||
      ![ability,ability==='cha'?'dex':ability].some(k=>first.key==='flags.midi-qol.advantage.ability.check.'+k))
    return false;
  return !isBear || second?.key==='macro.actorUpdate' && second.mode===0 && second.priority===20 &&
    inertTag(second.value)==='cf1bef54';
}

export function enhanceActivity(ctx,a) {
  const i=a.item,s=i.system,f=i.flags,modules=ctx.game.modules;
  const count=i._source?.system?.target?.affects?.count??s.target?.affects?.count;
  if (!modules || legacyActive(ctx.game) || ['dae','ActiveAuras','active-auras'].some(k=>modules.get(k)?.active) ||
      i.type!=='spell' || s.identifier!=='enhance-ability' || s.source?.rules!=='2014' || s.source.book!=='PHB' ||
      s.level!==2 || s.school!=='trs' || s.uses?.max || !s.properties?.has('concentration') ||
      !s.properties.has('vocal') || !s.properties.has('somatic') || count!=='@item.level-1' ||
      s.activities.size!==6 || i.effects?.size!==6 || s.activities.get(a.id)!==a ||
      f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k]) ||
      ![...s.activities.values()].every(other=>other.item===i && known(other))) return;
  const k='system.activities.'+a.id;
  const edits={effects:[],[k+'.effects']:[],[k+'.-=midiProperties']:null,
    'flags.-=midi-qol':null,'flags.-=midiProperties':null};
  for (const other of s.activities.values()) if (other!==a) edits['system.activities.-='+other.id]=null;
  const copy=i.clone(edits,{keepId:true}),clean=copy.system.activities.get(a.id);
  if (clean?.item===copy && copy.system.activities.size===1 && !copy.effects.size &&
      !clean.effects.length && !isScripted(copy,clean)) return clean;
}

export function abilityAdvantage(ctx,actor,source,ability) {
  if (!ability) return;
  const info=trait(benefitOn(ctx,actor,'enhance-ability',source));
  const boost=enhanceChoice({id:info?.choice});
  if (boost?.ability===ability) return boost.name;
}
export const catLanding=(ctx,t,ft)=>ft<=20+1e-6 && t.document.actor.system.attributes.hp.value>0 &&
  !incapacitated(t.document.actor.statuses) && !!abilityAdvantage(ctx,t.document.actor,t,'dex');
