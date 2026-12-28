import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { legacyMartial } from './class-martial-legacy.js';

// Some 2014 features still carry retired module metadata. An exact tag
// identifies a declaration, never a source of behaviour. Check the native
// activity as well, then use the ordinary class rule and payment receipt.
const one=(values,want)=>Array.isArray(values) ? values.length===1 && values[0]===want :
  values?.size===1 && values.has?.(want);
const classic=i=>i.system.source?.rules==='2014' && i.system.type?.value==='class';
const singleUse=c=>c?.type==='itemUses' && !c.optional && String(c.value)==='1' && !c.scaling?.mode;
const points='Compendium.dnd5e_classpack.class-abilityphb.Item.Q3AW3csi2dBTMvPm';
const prices={'careful-spell':1,'distant-spell':1,'extended-spell':1,'empowered-spell':1,
  'quickened-spell':2,'subtle-spell':1,'heightened-spell':3,'twinned-spell':1,
  'transmuted-spell':1,'seeking-spell':2,'magical-guidance':1};
// These activities are price declarations only. The old importer stored
// one point for Twinned Spell even though its own text specifies one per
// spell level. The live spell level is resolved by classMagic, never by UI.
export function oldSorceryCost(item,key,a,pool,game) {
  if (!Object.hasOwn(prices,key) || !classic(item) || item.system.activities?.size!==1 ||
    item.system.uses?.max || item.effects?.size || a.type!=='utility' || a.activation?.type!=='special' ||
    a.uses?.max || a.effects?.length || a.roll?.formula || a.formula || a.requiresConcentration ||
    a.requiresSpellSlot || a.consumption?.scaling?.allowed || a.consumption?.targets?.length!==1 ||
    legacyActive(game) || legacyActive() || isScripted(item,a)) return false;
  const cost=a.consumption.targets[0], n=prices[key];
  const condition=key==='twinned-spell'?'等于法术环阶的术法点（戏法消耗1点）。':
    key==='magical-guidance'?'':n+' 术法点。';
  if (a.activation.condition!==condition || !['PHB pg. 102','TCE'].includes(item.system.source.custom) ||
    cost.type!=='itemUses' || String(cost.value)!==String(n) || cost.optional || cost.scaling?.mode ||
    cost.scaling?.formula || !cost.target) return false;
  const source=pool?.item??item.actor?.items?.get?.(cost.target);
  if (cost.target!==points && (source?.id!==cost.target || source.system?.identifier!=='sorcery-points')) return false;
  return !pool || source?.system?.identifier==='sorcery-points' && !pool.activity &&
    (pool.cost===n || key==='twinned-spell' && Number.isInteger(pool.cost) && pool.cost>=1 && pool.cost<=9);
}
export function oldDeclaration(item,key,game) {
  if (key==='empty-body' || key==='survivor') return legacyMartial(item,game)===key;
  if (!classic(item) || item.system.activities?.size!==1 || legacyActive(game) || legacyActive()) return false;
  const [a]=item.system.activities.values(), {activation:x,range,target,duration,healing:h}=a;
  if (oldSorceryCost(item,key,a,null,game)) return true;
  const costs=a.consumption?.targets??[], [cost]=costs, tag=inertTag(x?.condition);
  const raw=a._source??item._source?.system?.activities?.[a.id];
  const link=a.effects?.[0], effect=link?.effect??item.effects?.get?.(link?._id);
  const empty=!item.effects?.size && !a.effects?.length;
  if (key==='primeval-awareness') return empty && !item.system.uses?.max && !a.uses?.max &&
    !isScripted(item,a) && !item.flags?.dae?.macro?.command && !a.requiresConcentration &&
    !a.requiresSpellSlot && !a.roll?.formula && !a.damage?.parts?.length && item.system.source.custom==='PHB pg. 92' &&
    item.system.source.revision===1 && a.id==='dnd5eactivity000' && a.type==='utility' &&
    x?.type==='action' && (x.value??1)===1 && tag==='9f8bf278' && range?.units==='mi' && Number(range.value)===1 &&
    target.affects?.type==='self' && duration?.units==='spec' && a.consumption?.scaling?.allowed &&
    costs.length===1 && cost.type==='spellSlots' && String(cost.target)==='1' && String(cost.value)==='1' &&
    cost.scaling?.mode==='level' && !cost.scaling.formula && !cost.optional;
  const single=a.effects?.length===1 && item.effects?.size===1 && effect && !effect.transfer &&
    !link.onSave && !(effect.statuses?.size || effect.statuses?.length);
  if (a.uses?.max || a.requiresConcentration || duration?.concentration || a.damage?.parts?.length ||
    (x?.value??1)!==1 || a.requiresSpellSlot && a.consumption?.spellSlot ||
    a.consumption?.scaling?.allowed || costs.length && (costs.length!==1 || !singleUse(cost))) return false;
  if (key==='countercharm') return !isScripted(item,a) && !costs.length && !item.system.uses?.max &&
    item.system.source.custom==='PHB pg. 54' && a.type==='utility' && x?.type==='action' && tag==='f9e50dd6' &&
    !a.roll?.formula && single && !effect.changes?.length && range?.units==='self' &&
    target?.affects?.type==='ally' && target.template?.type==='radius' && target.template.units==='ft' &&
    Number(target.template.size)===30 && duration?.units==='round' && Number(duration.value)===1;
  if (key==='divine-intervention') return !isScripted(item,a) && empty && a.type==='utility' &&
    x?.type==='action' && tag==='0293610b' && !range?.units && a.roll?.formula==='1d100' &&
    cost && (!cost.target || cost.target===item.id) && item.system.uses?.max===1;
  if (key==='cleansing-touch') return !isScripted(item,a) && empty && a.type==='utility' &&
    x?.type==='action' && x.condition==='触碰的生物必须自愿。' && range?.units==='touch' &&
    target?.affects?.type==='creature' && Number(target.affects.count)===1 && !a.roll?.formula &&
    cost && (!cost.target || cost.target===item.id);
  if (key==='preserve-life') return !isScripted(item,a) && empty && a.type==='heal' &&
    x?.type==='action' && x.condition==='目标不能是不死生物或构装生物。' && range?.units==='ft' &&
    Number(range.value)===30 && !!cost?.target && h?.custom?.enabled &&
    h.custom.formula==='5* @classes.cleric.levels' && !h.bonus;
  if (key==='lay-on-hands') return !isScripted(item,a) && empty &&
    a.type==='heal' && x?.type==='action' && tag==='24fa3596' && range?.units==='touch' &&
    target?.affects?.type==='creature' && String(target.affects.count)==='1' && !target.affects.special &&
    duration?.units==='inst' && one(h?.types,'healing') && h.custom?.enabled && h.custom.formula==='1' &&
    !h.bonus && cost && (!cost.target || cost.target===item.id);
  if (key==='uncanny-dodge') {
    // The old use-condition is solely a sight / reaction gate. Retain
    // every other script check, including declarations on the raw data.
    const change=effect?.changes?.[0];
    return a.type==='utility' && x?.type==='reaction' && (!x.condition || tag==='7b86fbb4') &&
      range?.units==='self' && target?.affects?.type==='self' && !cost && !a.roll?.formula &&
      single && effect.changes?.length===1 && change.mode===2 && inertTag(change.key)==='314e546c' &&
      (!change.value || inertTag(change.value)==='18dc1b01') &&
      inertTag(a.useConditionText || raw?.useConditionText)==='cf9e5cde' &&
      [a,raw].every(s=>!s || (!s.useConditionText || inertTag(s.useConditionText)==='cf9e5cde') &&
        !isScripted(item,{macroData:s.macroData,otherActivityId:s.otherActivityId,midiProperties:s.midiProperties}));
  }
  if (key==='stunning-strike') return !isScripted(item,a) && !!cost?.target && a.type==='save' &&
    x?.type==='special' && tag==='ed12727e' && one(a.save?.ability,'con') && a.save.dc?.calculation==='wis' &&
    !a.save.dc.formula && single && !effect.changes?.length;
  if (key==='flurry-of-blows') return !isScripted(item,a) && !!cost?.target && empty && a.type==='utility' &&
    x?.type==='bonus' && tag==='6b38e10c' && range?.units==='ft' && Number(range.value)===5 && !a.roll?.formula;
  if (key==='deflect-missiles') return !isScripted(item,a) && !cost && empty && a.type==='utility' &&
    x?.type==='reaction' && tag==='6405fb1b' && range?.units==='ft' && Number(range.value)===20 &&
    inertTag(a.roll?.formula)==='576d4801';
  if (key==='cutting-words') return !isScripted(item,a) && !!cost?.target && empty && a.type==='utility' &&
    x?.type==='reaction' && tag==='42f317ca' && range?.units==='ft' && Number(range.value)===60 &&
    target?.affects?.type==='creature' && String(target.affects.count)==='1' && inertTag(a.roll?.formula)==='f30f2e45';
  const turn=key==='turn-undead';
  if (!turn && key!=='arcane-recovery') return false;
  const flags=item.flags??{}, midi=flags['midi-qol']??{};
  if (inertTag(midi.onUseMacroName)!==(turn?'07713d09':'934a06eb')) return false;
  const trigger=a.midiProperties?.triggeredActivityId??raw?.midiProperties?.triggeredActivityId;
  const allowTrigger=turn && inertTag(trigger)==='6b8b3d81'?trigger:undefined;
  if (isScripted({_source:item._source,flags:{...flags,'midi-qol':{...midi,onUseMacroName:''}}},a,{allowTrigger})) return false;
  if (!turn) return a.type==='utility' && x?.type==='special' && !x.condition && !costs.length && !a.roll?.formula &&
    empty && range?.units==='self' && target?.affects?.type==='self' &&
    Number(item.system.uses?.max)===1;
  return a.type==='save' && x?.type==='action' && tag==='b0593499' && one(a.save?.ability,'wis') &&
    a.save.dc?.calculation==='wis' && !a.save.dc.formula && duration?.units==='minute' && Number(duration.value)===1 &&
    range?.units==='ft' && Number(range.value)===30 && target?.template?.type==='sphere' &&
    target.template.units==='ft' && Number(target.template.size)===30 && target.affects?.type==='creature' &&
    inertTag(target.affects.special)==='8e229762' && !!cost?.target && !item.system.uses?.max &&
    single && !effect.changes?.length;
}

// dnd5e remaps Compendium sources to owned Item IDs at preparation time.
// A few older cards instead contain a retired resource path.
export function oldResourceLink(item,key,a,cost,resource) {
  if (!classic(item) || !singleUse(cost) || item.system.activities.size!==1) return false;
  if (resource==='ki' && ['flurry-of-blows','stunning-strike','patient-defense','step-of-the-wind'].includes(key))
    return inertTag(cost.target)==='82883ebd';
  if (resource==='bardic-inspiration' && key==='cutting-words') return inertTag(cost.target)==='3cd20bd9';
  if (resource!=='channel-divinity') return false;
  if (key==='preserve-life') return cost.target==='Compendium.dnd5e_classpack.class-abilityphb.Item.v8z4Z2NuBAbYnjxk' &&
    a.type==='heal' && oldDeclaration(item,key);
  if (['turn-undead','harness-divine-power'].includes(key))
    return inertTag(cost.target)==='ee45ce38' && (key==='turn-undead' ? a.type==='save' : a.type==='utility');
  return key==='twilight-sanctuary' && inertTag(cost.target)==='22513a4a' && a.type==='heal' &&
    a.range?.units==='self' && a.target?.template?.type==='radius' && Number(a.target.template.size)===30 &&
    a.duration?.units==='minute' && Number(a.duration.value)===1 && one(a.healing?.types,'temphp') &&
    a.healing.number===1 && Number(a.healing.denomination)===6 && inertTag(a.healing.bonus)==='5ebc7b12';
}

// Old Divine Smite cards have an explicit activity for each slot level.
// These targets spend normal slots only. Keep Pact and arbitrary scaling
// on the sheet rather than treating them as interchangeable.
export function oldSmite(item,pick) {
  if (!classic(item) || item.system.uses?.max || pick.slot!=='spell'+pick.level || pick.level>5) return false;
  const activities=[...item.system.activities.values()];
  const selected=activities.filter(a=>a.consumption?.targets?.some(c=>String(c.target)===String(pick.level)));
  if (selected.length!==1) return false;
  const [a]=selected, {activation:x,consumption:c,damage:d}=a, cost=c.targets[0], part=d?.parts?.[0];
  return a.type==='damage' && a.canUse!==false && a.visible!==false && x?.type==='special' && !x.condition &&
    (x.value??1)===1 && !isScripted(item,a) &&
    a.duration?.units==='inst' && ['any','touch'].includes(a.range?.units) && a.target?.affects?.type==='creature' &&
    String(a.target.affects.count)==='1' && !a.target.affects.special && !a.effects?.length && !a.uses?.max &&
    !a.requiresSpellSlot && !a.requiresConcentration && !c.scaling?.allowed && c.targets.length===1 &&
    cost.type==='spellSlots' && String(cost.value)==='1' && !cost.optional &&
    (!cost.scaling?.mode || pick.level===1 && cost.scaling.mode==='level' && !cost.scaling.formula) &&
    d?.parts?.length===1 && !d.critical?.bonus && d.critical?.allow!==false && one(part?.types,'radiant') &&
    part.number===Math.min(5,pick.level+1) && Number(part.denomination)===8 && !part.bonus && !part.custom?.enabled;
}
