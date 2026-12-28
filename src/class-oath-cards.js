import { inertTag, isScripted, legacyActive } from './combat-compat.js';

// The 2014 import has no identifiers on these feats. Match the complete
// inert declaration before routing it to the built-in rule. Never copy
// a linked aura or run a command from the old card.
const pool='Compendium.dnd5e_classpack.class-abilityphb.Item.v8z4Z2NuBAbYnjxk';
const holy='holy-nimbus', ancient='elder-champion', angel='avenging-angel';
const specs={
  [holy]:['PHB pg. 86','9eC2Ap0pJKWlAeMF','utility','action','self',0,'29b890a1'],
  [ancient]:['PHB','RQXZ19a9W8Gj34r3','utility','action','self',0,'2466896a'],
  [angel]:['PHB','o0UE3jH8xIR8KK6z','utility','action','self',0,'65a5cf63/0f2a31b4/229cf7a7','134120c5'],
  'vow-of-enmity':['PHB',null,'utility','bonus','ft',10,'d08749ad'],
  'abjure-enemy':['PHB',null,'save','action','ft',60,'db14ccfd'],
  'natures-wrath':['PHB',null,'save','','ft',10,'47c52bf2'],
  'sacred-weapon':['PHB pg. 86','liA27eEnjEyBeMqh','enchant','action','self',0,'481175a3/c4e7ccea'],
  'turn-the-unholy':['PHB pg. 86',null,'save','action','self',30,'229cf7a7','9b73ef1b','07713d09'],
  'turn-the-faithless':['PHB',null,'save','action','self',0,'d08749ad','1bc740d4']
};
export const oathForms=new Set([holy,ancient,angel,'dread-lord']);
export const oathChannels=Object.keys(specs).filter(k=>!oathForms.has(k));
export const hasOldOath=(i,k)=>Object.hasOwn(specs,k) && i.system.source?.rules==='2014' &&
  !!i.system.activities?.size && i.system.type?.value==='class';
const effectTag=e=>inertTag(JSON.stringify([[...e.statuses??[]],
  [...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)])]));
export function oldOath(i,key,game) {
  const s=i.system, [book,id,type,action,units,range,tags,cmd='',midiName='']=specs[key];
  const flags=i.flags??{}, midi=flags['midi-qol']??{};
  if (legacyActive(game) || legacyActive() || ['dae','ActiveAuras','itemacro','item-macro','advanced-macros']
    .some(k=>game?.modules?.get?.(k)?.active || globalThis.game?.modules?.get?.(k)?.active) ||
    s.source.custom!==book || s.source.revision!==1 || s.activities.size!==1 ||
    inertTag(flags.dae?.macro?.command)!==cmd || inertTag(midi.onUseMacroName)!==midiName ||
    flags.warpgate || flags['advanced-macros'] || ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>midi[k])) return false;
  const a=s.activities.get(id??'dnd5eactivity000'), c=a?.consumption;
  if (!a || a.item!==i || a.actor!==i.actor || a.isRider || a.dependentOrigin || a.canUse===false || a.visible===false ||
    a.type!==type || (a.activation?.type??'')!==action || (a.activation?.value??1)!==1 || a.activation?.condition ||
    a.requiresConcentration || a.uses?.max || a.uses?.autoDestroy || a.requiresSpellSlot || c?.scaling?.allowed ||
    a.range?.units!==units || Number(a.range.value||0)!==range || a.roll?.formula || a.damage?.parts?.length ||
    isScripted({flags:{...flags,'midi-qol':{...midi,onUseMacroName:''}}},a)) return false;
  if (type==='save' && (a.save.dc?.calculation!=='spellcasting' || a.save.dc?.formula ||
    [...a.save.ability].sort().join()!==(key==='natures-wrath'?'dex,str':'wis'))) return false;
  const effects=[...i.effects.values()];
  const linked=key==='sacred-weapon'?effects.slice(1):effects;
  if (effects.map(effectTag).join('/')!==tags || effects.some((e,j)=>e.transfer ||
    !!e.disabled!==(key==='sacred-weapon' && j===1) || isScripted(e) ||
    e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.customCheck) ||
    a.effects?.length!==(key===angel?2:1) || a.effects.some((l,j)=>l._id!==(linked[j]?.id??linked[j]?._id) ||
      l.onSave || l.level?.min || l.level?.max)) return false;
  const costs=c?.targets??[],[cost]=costs;
  if (costs.length>1 || cost?.optional || cost?.scaling?.mode || cost?.scaling?.formula) return false;
  const u=s.uses;
  if (oathForms.has(key)) {
    if (u.max!==1 || u.recovery?.length!==1 || u.recovery[0].period!=='lr' || u.recovery[0].type!=='recoverAll') return false;
    // The importer left a blank activityUses row on Holy Nimbus. Only
    // the owning feature actually has a counter in this exact printing.
    if (key===holy) return cost?.type==='activityUses' && !cost.value && !cost.target;
    if (key===ancient) return !costs.length;
    return cost?.type==='itemUses' && !cost.target && String(cost.value)==='1';
  }
  if (key.startsWith('turn-the-')) {
    if (u.max!==1 || u.spent!==0 || Number(a.target?.template?.size)!==30) return false;
  } else if (u.max) return false;
  return cost?.type==='itemUses' && String(cost.value)==='1' && !!cost.target;
}
export function oathPrice(i,key,payment,price,channelKey) {
  if (price!==(key==='vow-of-enmity'?'bonus':'action') || payment?.cost!==1 || payment.activity) return false;
  if (oathForms.has(key)) return payment.item===i;
  const cost=i.system.activities.values().next().value.consumption.targets[0];
  return channelKey==='channel-divinity' && (cost.target===pool || cost.target===payment.item.id);
}
