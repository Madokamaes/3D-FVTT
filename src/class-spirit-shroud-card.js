import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted } from './combat-compat.js';
import { supported } from './class-smite-cards.js';
import { cleanWeaponSource as clean } from './class-weapon-enchant-card.js';

import { shroudId, shroudElements } from './abilities/weapon-buffs.js';
export { shroudId, shroudElements };

const activityId='GA2HtHj76ohoI6JJ';
// Compare the dormant optional-roll declarations from the TCE source.
// They are not parsed as formulae or transferred to the caster.
const sources=new Map([['kjydidYoNaarZI0M','5e030c21'],['lBHWltVhN1lBQLaO','c9f56eb1'],['XWlwr9BXnrhm1gzy','4bb96adb']]);
function fields(doc,raw=false) {
  const s=doc.system,p=[...s.properties??[]], t=s.target;
  if (!clean(doc) || s.identifier!==shroudId || s.source?.rules!=='2014' || s.source.book!=='TCE' ||
      s.source.custom!=='TCE' || s.school!=='nec' || s.level!==3 || s.ability || s.uses?.max ||
      !['vocal','somatic','concentration'].every(k=>p.includes(k)) || !(p.length===3 || p.length===4 && p.includes('mgc')) ||
      s.activation?.type!=='bonus' || (s.activation.value??1)!==1 || s.activation.condition ||
      s.range?.units!=='ft' || Number(s.range.value)!==10 || s.range.special ||
      s.duration?.units!=='minute' || Number(s.duration.value)!==1 || t?.template?.type!=='radius' ||
      t.template.size || Number(t.template.count||1)!==1 || t.affects?.type || t.affects?.count ||
      t.affects?.choice || t.affects?.special) return false;
  const effects=raw?doc.effects:[...doc.effects.values()];
  if (effects?.length!==3 || new Set(effects.map(e=>e._id??e.id)).size!==3) return false;
  return effects.every(e=>clean(e) && e.type==='base' && !e.transfer && !e.disabled && !e.duration?.seconds &&
    !e.duration?.turns && !e.duration?.rounds && !e.statuses?.size && !e.statuses?.length && e.changes?.length===7 &&
    inertTag(JSON.stringify(e.changes.map(c=>[c.key,c.mode,c.value,c.priority])))===sources.get(e._id??e.id));
}
function activity(item,a,raw=false) {
  const links=a?.effects, t=a?.target;
  return clean(a) && !isScripted(item,a) && (a._id??a.id)===activityId && a.type==='utility' &&
    !a.isRider && !a.dependentOrigin && !a.activation?.override && !a.activation?.condition &&
    !a.duration?.override && (raw?a.activation?.type==='action' && a.activation.value==null &&
      a.duration?.units==='inst' && !a.duration.value && !a.duration.concentration:
      a.activation?.type==='bonus' && (a.activation.value??1)===1 && a.duration?.units==='minute' &&
      Number(a.duration.value)===1 && a.requiresConcentration && a.requiresSpellSlot) &&
    a.range?.override && a.range.units==='self' && !a.range.value && !a.range.special && (raw?t?.override:t?.override!==false) &&
    !t.template?.type && t.affects?.type==='self' && !t.affects.choice && !t.affects.special && !t.affects.count &&
    a.consumption?.spellSlot && !a.consumption.targets?.length && !a.consumption.scaling?.allowed && !a.uses?.max &&
    !a.roll?.formula && !a.roll?.prompt && !a.formula && !a.damage?.parts?.length && !a.save && !a.isOverTimeFlag &&
    !a.effectConditionText && !a.midiProperties?.triggeredActivityConditionText &&
    !a.overTimeProperties?.preRemoveConditionText && !a.overTimeProperties?.postRemoveConditionText &&
    links?.length===3 && new Set(links.map(e=>e._id)).size===3 &&
    links.every(e=>sources.has(e._id) && !e.onSave && !e.level?.min && !e.level?.max);
}
export function shroudActivity(ctx,a) {
  const item=a?.item, s=item?.system, raw=item?._source;
  if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      item?.type!=='spell' || typeof item.clone!=='function' || s.method!=='spell' || !fields(item) ||
      item.actor!==a.actor || s.activities.size!==1 || s.activities.get(activityId)!==a || !activity(item,a) ||
      a._source && !activity(item,a._source,true) ||
      raw && (!fields(raw,true) || raw.system.method && raw.system.method!==s.method ||
        raw.system.prepared!=null && raw.system.prepared!==s.prepared ||
        Object.keys(raw.system.activities??{}).length!==1 || !activity(item,raw.system.activities[activityId],true))) return;
  const path='system.activities.'+activityId+'.';
  const copy=item.clone({effects:[],'flags.-=midi-qol':null,'flags.-=midiProperties':null,
    [path+'effects']:[],[path+'-=midiProperties']:null,[path+'-=appliedEffects']:null,[path+'-=macroData']:null},
    {keepId:true});
  const clone=copy.system.activities.get(activityId);
  if (clone?.type==='utility' && clone.item===copy && clone.actor===item.actor && !copy.effects.size &&
      copy.system.activities.size===1 && !clone.effects?.length && !isScripted(copy,clone) &&
      clone.range?.units==='self' && clone.target?.affects?.type==='self' && !clone.target?.template?.type) return clone;
}
