import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { cleanWeaponSource } from './class-weapon-enchant-card.js';
import { supported } from './class-smite-cards.js';
import { cleanActivity, target } from './abilities/authored-activity.js';

export const bladeCantrips=new Set(['booming-blade','booming-bladetce','green-flame-blade','green-flame-bladetce']);

// The old attack on Shadow Blade is the conjured sword's stat block.
// The other four activities contain just one of the two damage lines.
export function bladeActivity(ctx,a) {
  const i=a.item,s=i.system,k=s.identifier,shadow=k==='shadow-blade',fire=k.startsWith('green-flame-');
  const tce=k.endsWith('tce'),book=shadow?'XGE':tce?'TCE':'SCAG';
  const props=shadow?['vocal','somatic','concentration']:tce?['somatic','material']:['vocal','somatic','material'];
  if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      !shadow && !bladeCantrips.has(k) || i.type!=='spell' || !cleanWeaponSource(i) || s.source?.book!==book ||
      s.source.rules!=='2014' || s.source.custom!==book || s.school!==(shadow?'ill':'evo') ||
      s.level!==(shadow?2:0) || s.method!=='spell' || s.ability || s.uses?.max || s.uses?.autoDestroy ||
      i.effects?.size || i.flags?.dnd5e?.cachedFor || !props.every(p=>s.properties.has(p)) ||
      [...s.properties].some(p=>p!=='mgc' && !props.includes(p)) || s.materials?.consumed || s.materials?.cost ||
      s.activities?.size!==1 || a.id!=='dnd5eactivity000' || s.activities.get(a.id)!==a ||
      !!a.requiresConcentration!==shadow || !!a.requiresSpellSlot!==shadow ||
      a.activation?.type!==(shadow?'bonus':'action') || (a.activation.value??1)!==1 || a.activation.condition ||
      a.range?.units!==(shadow?'self':'ft') || Number(a.range.value||0)!==(shadow?0:5) || a.range.special ||
      a.duration?.units!==(shadow?'minute':fire?'inst':'round') || Number(a.duration.value||0)!==Number(!fire) ||
      (a.target?.affects?.type||'')!==(tce?'':'self') || a.target.affects.special || a.target.affects.choice ||
      a.target.affects.count || (a.target.template?.type||'')!==(tce?'radius':'') || a.target.template?.size ||
      a.actionType!==(shadow?'mwak':undefined) && (shadow || a.actionType)) return;
  for (const v of [a,a._source??i._source?.system?.activities?.[a.id]??a]) {
    const m=v.midiProperties, p=v.damage?.parts?.[0];
    if (!cleanWeaponSource(v) || v.type!==(shadow?'attack':'damage') || !v.consumption?.spellSlot ||
        v.consumption.targets?.length || v.consumption.scaling?.allowed || v.uses?.max || v.uses?.autoDestroy ||
        v.effects?.length || v.isRider || v.dependentOrigin || v.roll?.formula || v.formula ||
        v.isOverTimeFlag || v.macroData?.command || v.useConditionText || v.effectConditionText ||
        m?.triggeredActivityConditionText || m?.triggeredActivityId && m.triggeredActivityId!=='none' ||
        m?.otherActivityId && m.otherActivityId!=='none' || m?.automationOnly || m?.useCondition || m?.effectCondition ||
        shadow && (v.attack?.ability || v.attack?.bonus || v.attack?.flat || v.attack?.critical?.threshold ||
          v.attack?.type?.classification!=='weapon' || v.attack.type.value!=='melee') ||
        v.damage?.parts?.length!==1 || v.damage.critical?.bonus || p.bonus || p.scaling?.formula ||
        [...p.types].join()!==(shadow?'psychic':fire?'fire':'thunder') ||
        (shadow?p.scaling?.mode || p.scaling?.number:p.scaling?.mode!=='whole' || p.scaling.number!==1) ||
        (fire?!p.custom?.enabled || p.custom.formula!=='@mod' || p.number || p.denomination:
          p.custom?.enabled || p.number!==(shadow?2:1) || Number(p.denomination)!==8)) return;
  }
  const t=shadow?target('self',0):target('enemy',1);
  return cleanActivity(a,{type:'utility',target:t,'-=attack':null,'-=damage':null,'-=midiProperties':null},
    {'system.target':t});
}
