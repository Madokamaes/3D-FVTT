import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted } from './combat-compat.js';
import { supported } from './class-smite-cards.js';
import { cleanActivity, matchEffect, target } from './abilities/authored-activity.js';

import { enchantments, weaponElements } from './abilities/weapon-buffs.js';
export { enchantments, weaponElements };
const magic=['ZUvT1iprn59LGbe7','CkQkeRA7N6A3URaJ','MoFFj5RSPXs9FN6k'];
const elemental=[
  ['Dsb0MzzXxpkGsihc','osUXhtxH1xL4h5hn','Eiow8CkT2Ngd31el','mdam2epmUDTEMi8o','78Zql5RE1KLQAxoH'],
  ['AzjhlnKV5JJWKq2s','RjiIN2coYpIq8nwD','66eFLblAc8RjFtpD','UXWEahQa9xqJGI1f','QHzaiJpE9GaySpFU'],
  ['SEFSIKueJtzqDbRM','bsHNMjmdyAVfhAnz','QVLykPqhWBCpFtwl','6y2pkQzTJvZXpimJ','rbSaIcGD3zsD0iww']
];
const empty=v=>!v || v.size===0 || v.length===0;
const clean=(d,allowedRider)=>{
  const f=d?.flags, m=f?.['midi-qol'], dae=f?.dae;
  return d && !isScripted(d) && !dae?.macro?.command && !dae?.enableCondition && !dae?.disableCondition &&
    !dae?.durationExpression && !dae?.selfTarget && !dae?.selfTargetAlways && empty(dae?.specialDuration) &&
    (!dae?.macroRepeat || dae.macroRepeat==='none') && !f?.['advanced-macros'] && !f?.warpgate &&
    !f?.ActiveAuras?.isAura && !f?.ActiveAuras?.customCheck && empty(f?.['dfreds-convenient-effects']?.subEffects) &&
    ['activity','effect','item','statuses'].every(k=>empty(f?.dnd5e?.riders?.[k]) ||
      k==='activity' && allowedRider && f.dnd5e.riders.activity.length===1 && f.dnd5e.riders.activity[0]===allowedRider) &&
    !['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>m?.[k]);
};
export { clean as cleanWeaponSource };
const matches=(c,key,value,mode=2)=>c?.priority===20 && c.key===key && c.mode===mode && c.value===value;
function effect(e,rank,element) {
  if (!clean(e) || e.transfer || !empty(e.statuses) || e.duration?.turns) return false;
  const c=e.changes;
  // A fourth unlinked legacy effect would modify every weapon on the Actor.
  // Accept its known inert source only. Never create it on a recipient.
  if (!rank) return e.type==='base' && !e.disabled && e.duration?.rounds===100 && e.duration.seconds===3600 &&
    c?.length===2 && matches(c[0],'system.bonuses.weapon.attack','+1') && matches(c[1],'system.bonuses.weapon.damage','+1');
  if (e.type!=='enchantment' || !e.disabled || e.duration?.rounds || e.duration?.seconds || c?.length!==3) return false;
  if (!element) return matches(c[0],'name','+'+rank) && matches(c[1],'system.properties','mgc') &&
    matches(c[2],'system.magicalBonus',String(rank),5);
  return matches(c[0],'activities[attack].attack.bonus','+'+rank) && matches(c[2],'system.properties','mgc') &&
    matches(c[1],'activities[attack].damage.parts','{ "number": '+rank+', "denomination": 4, "types": ["'+element+'"] }');
}

function fields(doc,energy,raw) {
  const s=doc?.system, t=s?.target, props=[...s?.properties??[]];
  if (!clean(doc) || s?.identifier!==(energy?'elemental-weapon':'magic-weapon') ||
      s.source?.rules!=='2014' || s.source.book!=='PHB' || s.source.custom!==(energy?'PHB pg. 256':'PHB pg. 257') ||
      s.school!=='trs' || s.level!==(energy?3:2) || s.ability || s.uses?.max ||
      s.activation?.type!==(energy?'action':'bonus') || (s.activation.value??1)!==1 || s.activation.condition ||
      s.range?.units!=='touch' || s.range.special || s.range.value || s.duration?.units!=='hour' || Number(s.duration.value)!==1 ||
      t?.template?.type || t?.affects?.type || t?.affects?.count || t?.affects?.special || t?.affects?.choice ||
      !['vocal','somatic','concentration'].every(k=>props.includes(k)) ||
      !(raw && props.length===3 || props.length===4 && props.includes('mgc')))
    return false;
  const effects=raw?new Map(doc.effects?.map(e=>[e._id,e])):doc.effects;
  if (effects?.size!==(energy?15:4) || raw && effects.size!==doc.effects?.length) return false;
  if (energy) return elemental.every((row,i)=>row.every((id,j)=>effect(effects.get(id),i+1,weaponElements[j])));
  return effect(effects.get('utghpIeDpFSgwHdv'),0) && magic.every((id,i)=>effect(effects.get(id),i+1));
}

function activity(a,energy,raw) {
  const r=a?.restrictions, m=a?.midiProperties, target=a?.target;
  if (!clean(a) || a.type!=='enchant' || a.enchant?.self || !r || r.allowMagical!==false ||
      (r.type||'')!==(energy?'weapon':'') || !empty(r.categories) || !empty(r.properties) ||
      a.isRider || a.dependentOrigin || a.roll?.formula || a.formula || a.damage?.parts?.length || a.save ||
      a.activation?.override || a.activation?.condition || a.duration?.override || a.range?.override || target?.override ||
      a.range?.special || a.range?.value || target?.template?.type || target?.affects?.type || target?.affects?.choice ||
      target?.affects?.count || target?.affects?.special || a.uses?.max || !a.consumption?.spellSlot ||
      !empty(a.consumption.targets) || a.consumption.scaling?.allowed || a.isOverTimeFlag || a.effectConditionText ||
      a.overTimeProperties?.preRemoveConditionText || a.overTimeProperties?.postRemoveConditionText ||
      m?.triggeredActivityConditionText || a.effects?.length!==(energy?15:3) ||
      (raw ? a.activation?.type!=='action' || a.activation.value!=null || a.duration?.units!=='inst' ||
        a.duration.value || a.duration.concentration || a.range?.units && a.range.units!=='self' :
        !a.requiresConcentration || !a.requiresSpellSlot || a.activation?.type!==(energy?'action':'bonus') ||
        (a.activation.value??1)!==1 || a.range?.units!=='touch' || a.duration?.units!=='hour' || Number(a.duration.value)!==1))
    return false;
  const links=new Map(a.effects.map(e=>[e._id,e]));
  if (links.size!==a.effects.length || a.effects.some(e=>e.onSave ||
      !['activity','effect','item'].every(k=>empty(e.riders?.[k])))) return false;
  if (!energy) return magic.every(id=>links.has(id) && !links.get(id).level?.min && !links.get(id).level?.max);
  return elemental.every((row,i)=>row.every(id=>{
    const level=links.get(id)?.level;
    return level?.min===3+i*2 && level.max===[4,6,9][i];
  }));
}

// The XGE enchant links to a *free* save activity on the enchanted weapon.
// It is never an independent cast. The dormant 2d6 is corrected to the text's
// 2d8 only after the GM approves the discrepancy on the original cast.
function holyActivity(ctx,a) {
  const item=a.item,s=item.system,b=s.activities?.get('dnd5eactivity000'),link=a.effects?.[0];
  const e=item.effects?.get('QtcZNwSWtjGSZtCb'), changes=e?.changes, part=b?.damage?.parts?.[0];
  if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      item.type!=='spell' || !clean(item,b?.id) || s.source?.rules!=='2014' || s.source.book!=='XGE' ||
      s.level!==5 || s.school!=='evo' || s.ability || s.method!=='spell' || s.uses?.max ||
      !['vocal','somatic','concentration'].every(k=>s.properties?.has(k)) ||
      [...s.properties].some(k=>!['vocal','somatic','concentration','mgc'].includes(k)) ||
      s.activities.size!==2 || a.id!=='x2enhEvUgTDexdOR' || s.activities.get(a.id)!==a ||
      a.type!=='enchant' || !a.consumption?.spellSlot || a.effects?.length!==1 || link?._id!==(e?.id??e?._id) ||
      link?.riders?.activity?.length!==1 || link.riders.activity[0]!==b?.id || !empty(link.riders.effect) ||
      !empty(link.riders.item) || item.effects?.size!==3 || !clean(e) || !e.disabled || e.transfer ||
      e.type!=='enchantment' || !empty(e.statuses) || changes?.length!==2 ||
      !matches(changes[0],'activities[attack].damage.parts','{ "number": 2, "denomination": 6, "types": ["radiant"] }') ||
      !matches(changes[1],'system.properties','mgc') || b?.type!=='save' || b.consumption?.spellSlot!==false ||
      b.effects?.length!==2 || b.effects[0].onSave || !b.effects[1].onSave ||
      !matchEffect(item.effects.get(b.effects[0]._id),'bf888d17') ||
      !matchEffect(item.effects.get(b.effects[1]._id),'d08749ad') ||
      [...b.save?.ability??[]].join()!=='con' || b.save.dc?.calculation!=='spellcasting' || b.save.dc.formula ||
      b.damage.onSave!=='half' || b.damage.parts.length!==1 || part?.number!==4 || Number(part.denomination)!==8 ||
      [...part.types].join()!=='radiant' || part.custom?.enabled || part.bonus || part.scaling?.mode || part.scaling?.formula)
    return;
  for (const v of [a,b]) {
    if (v.item!==item || v.actor!==item.actor || !v.requiresConcentration || v.activation?.type!=='bonus' ||
        (v.activation.value??1)!==1 || v.activation.condition || v.range?.units!=='touch' || v.range.special ||
        v.target?.affects?.type!=='object' || Number(v.target.affects.count)!==1 || v.target.affects.special ||
        v.target.template?.type || v.duration?.units!=='hour' || Number(v.duration.value)!==1 ||
        v.uses?.max || v.consumption?.targets?.length || v.consumption?.scaling?.allowed ||
        v.roll?.formula || v.macroData?.command || v.useConditionText || v.effectConditionText ||
        v.midiProperties?.useCondition || v.midiProperties?.effectCondition || v.midiProperties?.triggeredActivityConditionText ||
        v.midiProperties?.triggeredActivityId && v.midiProperties.triggeredActivityId!=='none') return;
  }
  return cleanActivity(a,{type:'utility',target:target('ally'),'-=enchant':null,'-=restrictions':null,
    '-=midiProperties':null},{'system.target.affects.type':'ally','flags.dnd5e.-=riders':null});
}
export function enchantActivity(ctx,original) {
  const item=original?.item, s=item?.system, raw=item?._source;
  if (s?.identifier==='holy-weapon') return holyActivity(ctx,original);
  const energy=s?.identifier==='elemental-weapon', id=energy?'5Ft4dh7Qj0o40NUw':'yXCP71dXRKfcqekC';
  if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      item?.type!=='spell' || !fields(item,energy,false) || s.method!=='spell' || original.id!==id ||
      s.activities?.size!==1 || s.activities.get(id)!==original || original.actor!==item.actor ||
      isScripted(item,original) || !activity(original,energy,false) || typeof item.clone!=='function' ||
      raw && (!fields(raw,energy,true) || raw.system.method && raw.system.method!==s.method ||
        raw.system.prepared!=null && raw.system.prepared!==s.prepared ||
        Object.keys(raw.system.activities??{}).length!==1 || !Object.hasOwn(raw.system.activities,id))) return;
  for (const a of [original._source,raw?.system.activities?.[id]]) {
    if (a && (a._id!==id || isScripted(item,a) || !activity(a,energy,true))) return;
  }
  const path='system.activities.'+id+'.';
  const copy=item.clone({effects:[],'flags.-=midi-qol':null,'flags.-=midiProperties':null,
    'system.target.affects.type':'ally','system.target.affects.count':'1',
    [path+'type']:'utility',[path+'effects']:[],[path+'-=enchant']:null,[path+'-=restrictions']:null,
    [path+'-=midiProperties']:null,[path+'-=appliedEffects']:null,[path+'-=macroData']:null,
    [path+'target.affects.type']:'ally',[path+'target.affects.count']:'1'},{keepId:true});
  const a=copy.system.activities.get(id);
  if (a?.type==='utility' && a.item===copy && a.actor===item.actor && !copy.effects.size &&
      copy.system.activities.size===1 && !a.effects?.length && !isScripted(copy,a) && a.target?.affects?.type==='ally' &&
      a.range?.units==='touch' && !a.target?.template?.type && !a.roll?.formula && !a.damage?.parts?.length) return a;
}
