import { isScripted } from './combat-compat.js';
import { supported } from './class-smite-cards.js';
import { cleanWeaponSource as clean } from './class-weapon-enchant-card.js';

export const spiritualId='spiritual-weapon';
const aid='dnd5eactivity000';
const square=t=>t?.template?.type==='square' && t.template.units==='ft' && Number(t.template.size)===5 &&
  Number(t.template.count||1)===1 && !t.template.contiguous && !t.affects?.type && !t.affects?.choice && !t.affects?.special;
function fields(doc,raw=false) {
  const s=doc?.system,p=[...s?.properties??[]];
  return clean(doc) && s?.identifier===spiritualId && s.source?.rules==='2014' && s.source.book==='PHB' &&
    s.source.custom==='PHB pg. 278' && s.level===2 && s.school==='evo' && !s.ability && !s.uses?.max &&
    s.activation?.type==='bonus' && !s.activation.condition && (s.activation.value??1)===1 &&
    s.duration?.units==='minute' && Number(s.duration.value)===1 && !s.duration.concentration &&
    s.range?.units==='ft' && Number(s.range.value)===60 && !s.range.special && square(s.target) &&
    ['vocal','somatic'].every(k=>p.includes(k)) && (raw && p.length===2 || p.length===3 && p.includes('mgc'));
}
function matches(item,a,raw=false) {
  const attack=a?.attack, part=a?.damage?.parts?.[0], types=[...part?.types??[]];
  return clean(a) && !isScripted(item,a) && (a._id??a.id)===aid && a.type==='attack' && !a.isRider &&
    !a.dependentOrigin && !a.effectConditionText && !a.isOverTimeFlag && !a.midiProperties?.triggeredActivityConditionText &&
    !a.overTimeProperties?.preRemoveConditionText && !a.overTimeProperties?.postRemoveConditionText &&
    !a.activation?.override && !a.activation?.condition && !a.duration?.override && !a.duration?.concentration &&
    !a.range?.override && !a.range?.special && !a.target?.override && !a.uses?.max && !a.effects?.length &&
    !a.consumption?.targets?.length && a.consumption?.spellSlot && !a.consumption.scaling?.allowed &&
    !a.save && !a.roll?.formula && !a.formula && !a.ammunition &&
    (raw?a.activation?.type==='action' && a.activation.value==null && a.duration?.units==='inst' &&
      !a.duration.value && !a.range?.value && (!a.range?.units || a.range.units==='self') &&
      !a.target?.template?.type && !a.target?.affects?.type && !a.target?.affects?.special && !a.target?.affects?.choice:
      a.actionType==='msak' && a.activation?.type==='bonus' && (a.activation.value??1)===1 &&
      a.duration?.units==='minute' && Number(a.duration.value)===1 && a.range?.units==='ft' &&
      Number(a.range.value)===60 && square(a.target) && a.requiresSpellSlot && !a.requiresConcentration) &&
    attack?.type?.classification==='spell' && attack.type.value==='melee' && !attack.bonus && !attack.flat &&
    (!attack.ability || !raw && attack.ability==='spellcasting') && !attack.critical?.threshold &&
    a.damage?.includeBase && !a.damage.critical?.bonus && a.damage.parts.length===1 &&
    part.number===1 && Number(part.denomination)===8 && types.length===1 && types[0]==='force' &&
    part.bonus==='@mod' && !part.custom?.enabled && !part.custom?.formula && part.scaling?.mode==='whole' &&
    part.scaling.number===1 && !part.scaling.formula;
}

export function spiritualActivity(ctx,a) {
  const item=a?.item,s=item?.system,raw=item?._source;
  if (!supported(ctx) || item?.type!=='spell' || s.method!=='spell' || typeof item.clone!=='function' ||
      !fields(item) || item.effects?.size || s.activities?.size!==1 || s.activities.get(aid)!==a || item.actor!==a.actor ||
      !matches(item,a) || a._source && !matches(item,a._source,true) ||
      raw && (!fields(raw,true) || raw.effects?.length || raw.system.method && raw.system.method!==s.method ||
        raw.system.prepared!=null && raw.system.prepared!==s.prepared ||
        Object.keys(raw.system.activities??{}).length!==1 || !matches(item,raw.system.activities[aid],true))) return;
  const path='system.activities.'+aid+'.';
  const copy=item.clone({'flags.-=midi-qol':null,'flags.-=midiProperties':null,
    'system.target.template.type':'','system.target.template.size':'','system.target.template.count':'',
    'system.target.affects.type':'enemy','system.target.affects.count':'1',
    [path+'target.template.type']:'',[path+'target.template.size']:'',[path+'target.affects.type']:'enemy',
    [path+'-=midiProperties']:null,[path+'-=macroData']:null},{keepId:true});
  const clone=copy.system.activities.get(aid);
  if (clone?.type==='attack' && clone.actionType==='msak' && clone.item===copy && clone.actor===item.actor &&
      !isScripted(copy,clone) && !clone.target?.template?.type && clone.target?.affects?.type==='enemy') return clone;
}

// The old activity scales every slot. PHB 2014 increases the die count
// every two slots. Change the clone only, preserving the native @mod.
export function scaleSpiritual(a,level) {
  if (!Number.isInteger(level) || level<2 || level>9) throw Error('请核对灵体武器的施法环位');
  const copy=a.item.clone({['system.activities.'+aid+'.damage.parts']:[{number:Math.floor(level/2),denomination:8,
    bonus:'@mod',types:['force'],custom:{enabled:false,formula:''},scaling:{mode:'',number:0,formula:''}}]},
    {keepId:true});
  const scaled=copy.system.activities.get(aid);
  if (!scaled?.canUse || scaled.actor!==a.actor || scaled.damage.parts[0]?.number!==Math.floor(level/2))
    throw Error('灵体武器伤害骰未确认');
  return scaled;
}
