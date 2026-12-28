import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { reviewed, cleanActivity, target, range } from './abilities/authored-activity.js';

// The 2014 pack uses a damage activity for smites and a save for ranger
// spells. Match the dormant declarations but never copy them to the
// recipient. A mismatch leaves the original card in charge.
import { rules, smiteSpells } from './abilities/weapon-buffs.js';
export { rules, smiteSpells };
const only=(v,key)=>v?.size===1 && v.has(key) || Array.isArray(v) && v.length===1 && v[0]===key;
const none=v=>!v || v==='none';
const clean=doc=>{
  const f=doc?.flags, m=f?.['midi-qol'], d=f?.dae;
  return !isScripted(doc) && !d?.macro?.command && !d?.enableCondition && !d?.disableCondition &&
    !d?.durationExpression && !d?.selfTarget && !d?.selfTargetAlways && !f?.['dfreds-convenient-effects']?.subEffects?.length &&
    none(d?.macroRepeat) && !f?.['advanced-macros'] && !f?.warpgate && !f?.ActiveAuras?.isAura &&
    !f?.ActiveAuras?.customCheck && !f?.dnd5e?.riders?.activity?.length && !f?.dnd5e?.riders?.effect?.length &&
    !['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>m?.[k]);
};
export const supported=ctx=>ctx.game.modules?.get && !legacyActive(ctx.game) &&
  !['dae','ActiveAuras'].some(k=>ctx.game.modules.get(k)?.active);

function effectMatches(e,p) {
  const c=e?.changes?.[0], time=e?.flags?.dae?.specialDuration, d=e?.duration;
  if (p.ranger==='ensnare') return e && clean(e) && !e.transfer && !e.disabled && !d?.rounds && !d?.turns &&
    !d?.seconds && !time?.length && only(e.statuses,'restrained') && e.changes?.length===1 && c.priority===20 &&
    c.key==='flags.midi-qol.OverTime' && c.mode===0 && inertTag(c.value)===p.tag;
  if (!e || !clean(e) || e.transfer || e.disabled || d?.rounds || d?.turns && !(p.save==='wis' && d.turns===10) ||
    (p.tag?d?.seconds!==60:!!d?.seconds) || (p.save==='wis'?!only(e.statuses,'frightened'):!!(e.statuses?.size || e.statuses?.length))) return false;
  if (p.save==='str') return !e.changes?.length && only(time,'isMoved');
  if (time?.length || e.changes?.length!==1 || c.priority!==20) return false;
  return p.tag?c.key==='flags.midi-qol.OverTime' && c.mode===0 && inertTag(c.value)===p.tag:
    c.key==='system.traits.ci.value' && c.mode===2 && c.value==='invisible';
}

// The legacy Ensnaring Strike activity conflates the first STR save
// with the turn-start damage. Hail has a disabled custom formula.
// Neither card's damage configuration is used to roll the weapon hit.
function rangerSave(a,p,raw) {
  const hail=p.ranger==='hail', part=a.damage?.parts?.[0];
  const template=a.target?.template;
  return only(a.save?.ability,hail?'dex':'str') && a.save.dc?.calculation==='spellcasting' &&
    !a.save.dc.formula && !a.save.dc.bonus && !(raw && a.save.dc.value) &&
    a.damage?.onSave==='half' && a.damage.critical?.allow===false && !a.damage.critical.bonus &&
    a.damage.parts?.length===1 && only(part.types,'piercing') && part.number===1 && !part.bonus &&
    Number(part.denomination)===(hail?10:6) && !part.custom?.enabled &&
    (hail?part.custom?.formula==='(min(floor((@flags.dnd5e.spellLevel)),6))d10':!part.custom?.formula) &&
    (!part.formula || part.formula===(hail?'1d10':'1d6')) &&
    part.scaling?.mode==='whole' && part.scaling.number===1 && !part.scaling.formula &&
    (hail && !raw?radius(template):!template?.type && !template?.size);
}

const radius=t=>t?.type==='radius' && t.units==='ft' && Number(t.size)===5 && Number(t.count||1)===1 &&
  !t.width && !t.height && !t.contiguous;

function activityMatches(a,p,save=false,raw=false) {
  const m=a?.midiProperties, link=a?.effects?.[0], dmg=a?.damage, part=dmg?.parts?.[0];
  if (a?.type!==(save || p.ranger?'save':'damage') || !clean(a) || a.isRider || a.roll?.formula || a.formula || a.macroData?.command ||
    a.useConditionText || a.effectConditionText || a.isOverTimeFlag || !none(a.otherActivityId) ||
    a.overTimeProperties?.preRemoveConditionText || a.overTimeProperties?.postRemoveConditionText ||
    m?.useCondition || m?.effectCondition || m?.triggeredActivityConditionText || !none(m?.otherActivityId) ||
    m && (!!m.automationOnly!==save || (p.save && !save?m.triggeredActivityId!=='豁免':!none(m.triggeredActivityId))) ||
    a.activation?.override || a.duration?.override || a.range?.override || a.target?.override || a.target?.affects?.choice ||
    raw && (a.activation?.type!=='action' || a.activation.value!=null || a.duration?.units!=='inst' ||
      a.duration.value || a.duration.concentration || a.range?.value || a.range?.units && a.range.units!=='self' ||
      a.target?.affects?.type || a.target?.affects?.count) ||
    a.activation?.condition || a.range?.special || a.target?.affects?.special || !p.ranger && a.target?.template?.type ||
    !a.consumption?.spellSlot || a.consumption.targets?.length || a.consumption.scaling?.allowed || a.uses?.max ||
    !raw && (!a.requiresConcentration || !a.requiresSpellSlot || a.activation?.type!=='bonus' ||
      (a.activation.value??1)!==1 || a.duration?.units!=='minute' || Number(a.duration.value)!==1) ||
    (!p.effect || p.save && !save ? a.effects?.length : a.effects?.length!==1 || link?._id!==p.effect || link.onSave ||
      link.level?.min || link.level?.max)) return false;
  if (p.ranger) return rangerSave(a,p,raw);
  if (save) return only(a.save?.ability,p.save) && a.save.dc?.calculation==='spellcasting' &&
    !a.save.dc.formula && !a.save.dc.bonus && !(raw && a.save.dc.value) && dmg?.onSave==='full' && !dmg.parts?.length;
  return dmg?.parts?.length===1 && dmg.critical?.allow===true && !dmg.critical.bonus &&
    part.number===p.dice && Number(part.denomination)===6 && only(part.types,p.type) &&
    !part.custom?.enabled && !part.custom?.formula && !part.bonus && !part.scaling?.formula &&
    (!part.formula || part.formula===p.dice+'d6') &&
    (part.scaling?.number??1)===1 && (p.save?!part.scaling?.mode:part.scaling?.mode==='whole');
}

function fields(s,p,raw=false) {
  const target=s?.target?.affects, hail=p.ranger==='hail', snare=p.ranger==='ensnare';
  return s?.source?.rules==='2014' && s.source.book==='PHB' &&
    s.source.custom===(hail?'PHB pg. 277':snare?'PHB':'PHB pg. 219') &&
    s.school===(p.ranger?'con':'evo') && s.level===(p.type==='radiant'?2:1) && (s.ability||'')===(snare?'str':p.save??'') &&
    s.activation?.type==='bonus' && !s.activation.condition && (s.activation.value??1)===1 &&
    s.duration?.units==='minute' && Number(s.duration.value)===1 && !s.range?.special &&
    s.range?.units===(hail?'any':p.save?'touch':'self') && (hail?radius(s.target?.template):!s.target?.template?.type) &&
    !target?.special && !target?.choice && target?.type===(p.ranger?'':p.save==='wis'?'enemy':p.type==='radiant'?'self':'creature') &&
    Number(target.count||0)===Number(p.save==='str') && !s.uses?.max &&
    s.properties && ['vocal','concentration'].every(k=>[...s.properties].includes(k)) &&
    (raw && [...s.properties].length===2 || [...s.properties].length===3 && [...s.properties].includes('mgc'));
}

// These legacy cards use STR/WIS in the item field for the *target's*
// save. Resolve the caster's spell DC separately from the native ability.
export function smiteDC(item) {
  const actor=item.actor, s=actor.system, cls=item.system.sourceClass;
  const key=actor.spellcastingClasses?.[cls]?.spellcasting?.ability || actor.classes?.[cls]?.system?.spellcasting?.ability ||
    (cls==='paladin'?'cha':['ranger','cleric'].includes(cls)?'wis':!cls && s.attributes.spellcasting);
  const stat=s.abilities?.[key], dc=stat?.dc??(8+stat?.mod+s.attributes.prof);
  if (Number.isSafeInteger(dc) && dc>0) return dc;
}

// The older two-step card overrides only the damage step to Touch. Its
// inventory index omits costs, saving ability, duration and scripts. Require
// the embedded source and verify the prepared documents as well.
function touchBlind(ctx,a,p) {
  const item=a.item,s=item.system,raw=item._source,v=raw?.system,id='hJG9oy0QGnlEo6wS';
  const save=s.activities?.get(id),hit=v?.activities?.[a.id],roll=v?.activities?.[id];
  if (!p.blind || !hit || !roll || !save || !clean(raw) || raw.type!=='spell' ||
      v.identifier!=='blinding-smite' || v.level!==3 || v.school!=='evo' || v.source?.book!=='PHB' ||
      v.source.rules!=='2014' || v.source.revision!==1 || v.source.custom!=='PHB pg. 219' ||
      v.activation?.type!=='bonus' || (v.activation.value??1)!==1 || v.activation.condition ||
      v.duration?.units!=='minute' || Number(v.duration.value)!==1 || v.range?.units!=='self' ||
      v.range.value || v.range.special || v.target?.template?.type || v.target?.affects?.type!=='self' ||
      v.target.affects.count || v.target.affects.special || v.target.affects.choice ||
      !v.properties?.includes('vocal') || !v.properties.includes('concentration') ||
      v.properties.some(k=>!['vocal','concentration','mgc'].includes(k)) ||
      v.uses?.max || v.uses?.autoDestroy || raw.effects?.length || Object.keys(v.activities).length!==2 ||
      (v.ability||'')!==(s.ability||'') || !['','con'].includes(s.ability||'') ||
      item.flags?.[ID]?.combat?.require!=null || item.actor?.items.get(item.id)!==item) return false;
  for (const [step,doc] of [[hit,a],[roll,save]]) {
    const damage=step===hit;
    if (step._id!==doc.id || step.type!==(damage?'damage':'save') || !clean(step) || step.isRider ||
        step.activation?.override || step.activation?.condition || step.duration?.override ||
        step.duration?.concentration || step.target?.override || step.target?.prompt!==true ||
        step.target.template?.contiguous || step.target.template?.units!=='ft' || step.target.template.type ||
        step.target.affects?.type || step.target.affects?.choice || step.target.affects?.count || step.target.affects?.special ||
        step.range?.override!==damage || step.range.units!==(damage?'touch':'self') || step.range.special || step.range.value ||
        step.effects?.length || step.uses?.max || step.uses?.autoDestroy || !step.consumption?.spellSlot ||
        step.consumption.targets?.length || step.consumption.scaling?.allowed || step.damage?.critical?.allow!==damage ||
        step.damage.critical.bonus || doc.damage?.critical?.allow!==damage || doc.getLinkedActivity?.() ||
        step.macroData?.command || step.useConditionText || step.effectConditionText || step.isOverTimeFlag ||
        !none(step.otherActivityId) || !none(step.midiProperties?.triggeredActivityId)) return false;
  }
  const part=hit.damage.parts?.[0],ability=[...roll.save?.ability??[]].join();
  if (hit.damage.parts?.length!==1 || part.number!==3 || Number(part.denomination)!==8 ||
      !only(part.types,'radiant') || part.bonus || part.custom?.enabled || part.custom?.formula ||
      part.scaling?.formula || part.scaling?.number || part.scaling?.mode || roll.damage.parts?.length ||
      roll.damage.onSave!=='' || !['','half'].includes(save.damage.onSave) ||
      !(ability==='con' || !ability && s.ability==='con') || roll.save?.dc?.calculation!=='spellcasting' ||
      roll.save.dc.formula || roll.save.dc.bonus || roll.save.dc.value || save.save?.dc?.bonus) return false;
  return reviewed(ctx,a,{...p.card,ability:s.ability||'',action:'bonus',range:'touch',focus:true,time:['minute',1],
    more:[{id,kind:'save',range:'self',save:ability,dice:[],onSave:save.damage.onSave,
      auto:!!roll.midiProperties?.automationOnly}]});
}

export function smiteActivity(ctx,original) {
  const item=original?.item,s=item?.system, p=rules.get(s?.identifier), raw=item?._source;
  if (p?.card) {
    if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      item.type!=='spell' || s.method!=='spell' || !smiteDC(item) || original.id!==p.id || !clean(item) ||
      s.source?.custom!=='PHB pg. 219' || !s.properties?.has('vocal') || !s.properties.has('concentration') ||
      [...s.properties].some(k=>!['vocal','concentration','mgc'].includes(k)) ||
      !reviewed(ctx,original,{...p.card,action:'bonus',range:'self',focus:true,time:['minute',1]}) && !touchBlind(ctx,original,p) ||
      [...item.effects.values()].some(e=>!clean(e))) return;
    return cleanActivity(original,{type:'utility',target:target('self',0),...(p.blind?{range:range('self')}:{}),'-=save':null,'-=damage':null,
      '-=midiProperties':null},{'system.ability':'','system.target.affects.type':'self'});
  }
  const effects=p?.effect?1:0;
  if (!p || !supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
    item.type!=='spell' || !clean(item) || !fields(s,p) ||
    !smiteDC(item) || s.method!=='spell' || original.id!==p.id || s.activities?.get(p.id)!==original ||
    s.activities.size!==(p.save?2:1) || item.effects?.size!==effects || effects && !effectMatches(item.effects.get(p.effect),p) ||
    typeof item.clone!=='function' || raw && (!clean(raw) || raw.system?.identifier!==s.identifier || !fields(raw.system,p,true) ||
      raw.system.method && raw.system.method!==s.method || raw.system.prepared!=null && raw.system.prepared!==s.prepared ||
      Object.keys(raw.system.activities??{}).length!==s.activities.size || raw.effects?.length!==effects ||
      effects && (raw.effects[0]._id!==p.effect || !effectMatches(raw.effects[0],p)))) return;
  for (const a of s.activities.values()) {
    const save=a!==original;
    if (a.item!==item || a.actor!==item.actor || raw && !Object.hasOwn(raw.system.activities,a.id) ||
      save && a.id!=='dnd5eactivity000' || !activityMatches(a,p,save) ||
      a.range?.units!==s.range.units || a.target?.affects?.type!==s.target.affects.type ||
      Number(a.target.affects.count||0)!==Number(s.target.affects.count||0)) return;
    for (const source of [a._source,raw?.system.activities?.[a.id]])
      if (source && (source._id!==a.id || !activityMatches(source,p,save,true))) return;
  }
  const path='system.activities.'+p.id+'.';
  const copy=item.clone({effects:[],'flags.-=midi-qol':null,'flags.-=midiProperties':null,
    'system.range.units':'self','system.ability':'','system.target.affects.type':'self','system.target.affects.count':'',
    ...(p.ranger?{[path+'-=save']:null,'system.target.template.type':'','system.target.template.size':'',
      'system.target.template.count':'',[path+'target.template.type']:'',[path+'target.template.size']:''}:{}),
    ...(p.save?{'system.activities.-=dnd5eactivity000':null}:{}),
    [path+'type']:'utility',[path+'effects']:[],[path+'-=damage']:null,[path+'-=midiProperties']:null,
    [path+'-=appliedEffects']:null,[path+'-=macroData']:null,[path+'range.units']:'self',
    [path+'target.affects.type']:'self',[path+'target.affects.count']:''},{keepId:true});
  const a=copy.system.activities.get(p.id);
  if (a?.type==='utility' && a.item===copy && a.actor===item.actor && !copy.effects.size &&
    copy.system.activities.size===1 && !a.effects?.length && !a.damage?.parts?.length && !isScripted(copy,a) &&
    a.range?.units==='self' && a.target?.affects?.type==='self' && !a.target?.template?.type && !a.save) return a;
}
