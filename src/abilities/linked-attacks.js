import { legacyActive, isScripted } from '../combat-compat.js';
import { damagePart } from './spells.js';

// The secondary Activity is data, not a second use. Only a confirmed hit
// can invoke its save. Never forward the stored trigger to dnd5e or Midi.
const rules={
  'ray-of-sickness':{level:1,school:'nec',range:60,attack:'rsak',dice:[2,8,'poison',1],
    save:'con',status:'poisoned',rounds:1,untilEnd:true}
};
export const linkedAttack=id=>Object.hasOwn(rules,id)?rules[id]:null;
const copies=new WeakMap();
export const hitSave=activity=>copies.get(activity);

export function linkedActivity(ctx,a) {
  const i=a.item,s=i.system,r=linkedAttack(s.identifier);
  if (!r || a.type!=='attack' || a.actionType!==r.attack || s.activities.size!==2 || s.uses?.max ||
    s.level!==r.level || s.source?.rules!=='2014' || s.source.book!=='PHB' || s.school!==r.school ||
    legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active || i.flags?.dae?.macro?.command ||
    i.flags?.warpgate || i.flags?.['advanced-macros'] || isScripted(i,a,{allowTrigger:'豁免'}) ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>i.flags?.['midi-qol']?.[k]) ||
    a.attack?.bonus || a.attack?.flat || a.attack?.ability || a.effects?.length || a.damage?.parts?.length!==1 ||
    !damagePart(a.damage.parts[0],...r.dice)) return;
  const b=[...s.activities.values()].find(x=>x!==a);
  if (!b || b.type!=='save' || b.damage?.parts?.length || b.save?.ability?.size!==1 ||
    !b.save.ability.has(r.save) || b.save.dc?.calculation!=='spellcasting' || b.save.dc.formula ||
    !Number.isSafeInteger(b.save.dc.value) || b.save.dc.value<1) return;
  for (const v of [a,b]) {
    const raw=v._source??i._source?.system?.activities?.[v.id]??v;
    if (v.item!==i || v.actor!==i.actor || v.activation.type!=='action' || v.activation.condition ||
      (v.activation.value??1)!==1 || v.range.units!=='ft' || Number(v.range.value)!==r.range || v.range.special ||
      v.target.template?.type || v.target.affects?.type!=='creature' || v.target.affects.choice ||
      Number(v.target.affects.count)!==1 || v.target.affects.special || v.requiresConcentration ||
      v.duration.units!=='inst' || !v.requiresSpellSlot || !v.consumption.spellSlot || v.uses?.max ||
      v.consumption.targets?.length || v.consumption.scaling?.allowed || v.roll?.formula || v.formula ||
      v.isRider || v.dependentOrigin) return;
    const props=v.midiProperties??raw.midiProperties;
    if (!props || props.ignoreTraits?.length || v.isOverTimeFlag || raw.isOverTimeFlag) return;
    for (const record of [v,raw]) {
      const m=record.midiProperties;
      if (record.macroData?.command || record.useConditionText || record.effectConditionText ||
        record.otherActivityId && record.otherActivityId!=='none' || m?.triggeredActivityConditionText ||
        m?.useCondition || m?.effectCondition || m?.otherActivityId && m.otherActivityId!=='none' ||
        m && (v===a ? m.automationOnly || m.triggeredActivityId!=='豁免' || m.triggeredActivityTargets!=='hitTargets' :
          !m.automationOnly || m.triggeredActivityId!=='none')) return;
    }
  }
  const [link,...rest]=b.effects??[],e=i.effects.get(link?._id);
  if (!e || rest.length || i.effects.size!==1 || link.onSave || link.level?.min || link.level?.max ||
    e.transfer || e.disabled || e.statuses?.size!==1 || !e.statuses.has(r.status) || e.changes?.length ||
    isScripted(e) || e.flags?.dae?.macro?.command || e.flags?.dae?.enableCondition || e.flags?.dae?.disableCondition ||
    e.flags?.ActiveAuras?.isAura || e.flags?.['dfreds-convenient-effects']?.subEffects?.length) return;
  const clean=i.clone({effects:[],['system.activities.-='+b.id]:null,
    ['system.activities.'+a.id+'.midiProperties.triggeredActivityId']:'none'},{keepId:true});
  const copy=clean.system.activities.get(a.id);
  if (!copy || copy.item!==clean || copy.actor!==a.actor || clean.effects.size || clean.system.activities.size!==1 || isScripted(clean,copy)) return;
  copies.set(copy,{ability:r.save,dc:b.save.dc.value,onSave:'none'});
  return copy;
}
