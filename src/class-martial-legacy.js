import { inertTag,isScripted,legacyActive } from './combat-compat.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';

// Empty identifiers in the PHB feature pack. Require an actual compendium
// identity and a complete declaration. Never use an English substring (the
// old Brutal Critical card is even titled Relentless Rage in English).
const pack='Compendium.dnd5e_classpack.class-abilityphb.Item.';
const records=new Map([
  ['1dJj246jXjakEHne',['indomitable-might','野蛮人等级 18',49,'7798ded4']],
  ['O8VF5zsGJp1Jhmct',['brutal-critical','野蛮人等级 9',49,'8a52fc09']],
  ['JKLOckXaQdzMJEWL',['relentless-rage','野蛮人等级 11',49,'']],
  ['7SMeMDnJf7WuBqXU',['empty-body','武僧等级 18',79,'86bf1520']],
  ['tcuXIM5hk4cb5c03',['diamond-soul','武僧等级 14',79,'1ce4b491/890b0843']],
  ['xDQ2Q0i0kirU1QOg',['ki-empowered-strikes','武僧等级 6',79,'']],
  ['Prusg4IgGeNrNNwy',['martial-arts','武僧等级 1',78,'']],
  ['MFSL5ot6qZFel6C2',['slow-fall','武僧等级 4',78,'']],
  ['xcjshbzVaazf4ycf',['stillness-of-mind','武僧等级 7',79,'']],
  ['mu0JdF9pHdT35iQU',['blindsense','游荡者等级 14',96,'']],
  ['2fQm2YYF6F0Z11Ci',['assassinate','刺客等级 3',0,'']],
  ['n3ei5slyXAvwj4Uu',['death-strike','刺客等级 17',0,'']],
  ['JydvPtWlT45b8xp0',['perfect-self','武僧等级 20',79,'']],
  ['ItY6A8FHA5CK5oIy',['stroke-of-luck','游荡者等级 20',97,'5922ab9a']],
  ['d95UkOAuMRp6BtlO',['elusive','游荡者等级 18',96,'']],
  ['ug1Y5YXiU65DLpsB',['extra-attack','战士等级 5',72,'']],
  ['PktZBqI9Skb66n8F',['survivor','勇士等级 18',73,'59cd8f0b']],
  ['lpfarckjRfPuOodq',['superior-critical','勇士等级 15',73,'f36548c9']],
  ['xBVHiSNuo3OJrmNa',['improved-critical','勇士等级 3',0,'706a19e6']]
]);
function record(i) {
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return records.get(ref?ref.startsWith?.(pack) && ref.slice(pack.length):i?.id);
}
export const oldMartialId=i=>!i?.system?.identifier?.replace?.(/^-+$/,'') && record(i)?.[0];
const effect=e=>inertTag(JSON.stringify([[...e.statuses??[]].sort(),
  [...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)]).sort()]));
const one=(a,value,link)=>a.consumption.targets?.length===1 &&
  a.consumption.targets.every(c=>c.type==='itemUses' && !c.optional && Number(c.value)===value && !c.scaling?.mode && link(c.target));
function scripted(i,v,key) {
  if (key!=='survivor') return isScripted(i,v);
  const raw=v._source??i._source?.system?.activities?.[v.id]??v;
  const condition='attributes.hp.value < attributes.hp.max/2';
  if (raw.useConditionText!==condition || v.useConditionText && v.useConditionText!==condition ||
      !raw.isOverTimeFlag || raw.overTimeProperties?.turnChoice!=='start' ||
      raw.overTimeProperties?.preRemoveConditionText || raw.overTimeProperties?.postRemoveConditionText ||
      raw.effectConditionText || raw.midiProperties?.identifier!=='survivorhealer') return true;
  // Only inspect a projection without the exact historical predicate.
  // No text from the original feature is evaluated or copied to an actor.
  return isScripted(i,{macroData:v.macroData,otherActivityId:v.otherActivityId,midiProperties:v.midiProperties,
    _source:{...raw,useConditionText:''}});
}
export function legacyMartial(i,game) {
  const key=oldMartialId(i);
  if (!key || legacyActive(game) || game?.modules?.get('dae')?.active || !i.actor || i.canUse===false ||
      !i.system?.activities?.get || !i.effects?.get || !i.system?.uses || i.flags?.[ID]?.combat?.require!=null ||
      i.actor.items?.get(i.id)!==i || i.type!=='feat' || isScripted(i)) return;
  const [,req,page,tags]=record(i),s=i.system,f=i.flags;
  if (s.source?.custom!==(page?'PHB pg. '+page:'PHB') || s.source.rules!=='2014' ||
      s.requirements!==req || s.type?.value!=='class' || s.uses.autoDestroy || f?.dae?.macro?.command ||
      f?.warpgate || f?.['advanced-macros'] || ['itemCondition','otherCondition','reactionCondition','effectCondition']
        .some(k=>!!f?.['midi-qol']?.[k])) return;
  const effects=[...i.effects.values()];
  if (effects.map(effect).sort().join('/')!==tags || effects.some(e=>isScripted(e) ||
      e.disabled || !!e.transfer!==(key!=='empty-body') || e.flags?.dae?.macro?.command || e.flags?.dae?.enableCondition ||
      e.flags?.dae?.disableCondition || e.flags?.ActiveAuras?.isAura || e.flags?.ActiveAuras?.customCheck ||
      e.changes?.some(c=>/macro|script/i.test(c.key)))) return;
  const list=[...s.activities.values()],a=s.activities.get('dnd5eactivity000');
  for (const v of list) {
    if (v.actor!==i.actor || v.item!==i || v.isRider || v.dependentOrigin || v.getLinkedActivity?.() ||
        v.visible===false || v.canUse===false || v.requiresConcentration || v.uses?.max || v.uses?.autoDestroy ||
        v.requiresSpellSlot && v.consumption?.spellSlot ||
        v.consumption?.scaling?.allowed || v.roll?.formula || v.damage?.parts?.length || scripted(i,v,key) ||
        key!=='empty-body' && (v.effects?.length || v.activation?.condition) ||
        key!=='empty-body' && key!=='stroke-of-luck' && v.consumption?.targets?.length) return;
  }
  if (key==='stroke-of-luck') {
    if (list.length===1 && s.uses.max===1 && a?.type==='utility' && a.activation.type==='special' &&
        one(a,1,t=>!t || t===i.id)) return key;
    return;
  }
  if (key==='relentless-rage') {
    const save=s.activities.get('dnd5eactivity100');
    if (list.length===2 && a?.type==='utility' && !a.activation.type && save?.type==='save' && !save.activation.type &&
        [...save.save.ability].join()==='con' && !save.save.dc.calculation && String(save.save.dc.formula)==='10' &&
        s.uses.max===1 && s.uses.spent===0 && s.uses.recovery?.length===1 && s.uses.recovery[0].period==='sr' &&
        s.uses.recovery[0].type==='recoverAll') return key;
    return;
  }
  if (s.uses.max) return;
  if (key==='stillness-of-mind') {
    if (list.length===1 && a?.type==='utility' && a.activation.type==='action' &&
        (a.activation.value??1)===1 && a.range?.units==='self' && a.target?.affects?.type==='self' &&
        !a.duration?.units && !a.duration?.value) return key;
    return;
  }
  if (key==='death-strike') {
    if (list.length===1 && a?.type==='save' && !a.activation.type && !a.activation.value &&
        a.range?.units==='spec' && a.duration?.units==='inst' && a.target?.affects?.type==='enemy' &&
        String(a.target.affects.count)==='1' && a.save?.ability?.size===1 && a.save.ability.has('con') &&
        a.save.dc?.calculation==='dex' && !a.save.dc.formula && a.damage?.onSave==='half') return key;
    return;
  }
  if (key==='empty-body') {
    if (list.length===1 && a?.type==='utility' && a.activation.type==='action' && (a.activation.value??1)===1 &&
        a.activation.condition==='4点气（或8点气以施展星界投影）。' && a.effects?.length===1 &&
        i.effects.get(a.effects[0]._id)===effects[0] && one(a,4,t=>t===pack+'2N9lOBZ0UerzDM55' ||
          i.actor.items.get(t)?.type==='feat' && i.actor.items.get(t).system.requirements==='武僧等级 2')) return key;
    return;
  }
  if (key==='survivor') {
    const h=s.activities.get('BHEEasYteolYcsyd');
    if (list.length===1 && h?.type==='heal' && !h.activation.type && h.healing.custom?.enabled &&
        h.healing.custom.formula==='5+@abilities.con.mod' && !h.healing.bonus) return key;
    return;
  }
  return !list.length?key:undefined;
}
