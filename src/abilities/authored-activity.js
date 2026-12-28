import { inertTag, isScripted, legacyActive } from '../combat-compat.js';

// Inspect prepared values, plus inert declarations that survive a module uninstall.
// A profile author must account for every activity, damage line and linked effect.
// Never call use(), consume(), or an imported script on the adapted copy.
const empty=v=>v==null || v==='';
const same=(v,expected)=>expected==null ? empty(v) : Number(v)===expected;
const fieldsMatch=(a,r)=>{
  const {range:f,target:{affects:b,template:t}={},duration:d}=a;
  const [kind,size,count=1,width,height,units='ft']=r.area??[];
  return (r.rangeFormula ? f?.units==='ft' && (a.range.override?a._source?.range:
      a.item._source?.system?.range??a.item.system.range)?.value===r.rangeFormula :
    typeof r.range==='number'?f?.units==='ft' && Number(f.value)===r.range:
    r.range==='mile'?f?.units==='mi' && Number(f.value)===1:f?.units===r.range && !f.value) &&
    !f.special && !b?.choice && (b?.special||'')===(r.special??'') &&
    (b?.type||'')===(r.target??'creature') && (r.countFormula ?
      (a.target?.override?a._source?.target:a.item.system.target)?.affects?.count===r.countFormula :
      same(b?.count,r.count)) &&
    (t?.type||'')===(kind??'') && (!kind || (typeof size==='string' ?
      (a.target?.override?a._source?.target:a.item.system.target)?.template?.size===size :
      Number(t.size)===size) && Number(t.count??1)===count &&
      same(t.width,width) && same(t.height,height) && t.units===units && !!t.contiguous===!!r.contiguous) &&
    (d?.units??'')===(r.time?.[0]??'inst') && (!r.time || same(d.value,r.time[1])) && !!a.requiresConcentration===!!r.focus;
};

function matchPart(p,line) {
  const [number,die,type,scale,bonus]=line;
  return !p.custom?.enabled && p.number===number && Number(p.denomination)===die &&
    [...p.types].join('/')===type && (p.bonus||'')===(bonus??'') && (p.scaling?.formula||'')===(scale?.formula??'') &&
    (scale==null ? !p.scaling?.number && !p.scaling?.mode : p.scaling?.mode==='whole' &&
      (p.scaling.number??0)===(scale?.formula ? 0 : scale));
}
const effectTag=e=>inertTag(JSON.stringify([[...e.statuses??[]].sort(),
  [...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)]).sort()]));
export function matchEffect(e,tag,condition='',transfer=false,aura) {
  return !!e && !e.disabled && !!e.transfer===transfer && !isScripted(e) && !e.flags?.dae?.macro?.command &&
    (e.flags?.dae?.enableCondition||'')===condition && !e.flags?.dae?.disableCondition &&
    (aura?inertTag(JSON.stringify(e.flags?.ActiveAuras))===aura:!e.flags?.ActiveAuras?.isAura) &&
    !e.flags?.ActiveAuras?.customCheck &&
    !e.flags?.['dfreds-convenient-effects']?.subEffects?.length && effectTag(e)===tag;
}
function matches(i,a,r) {
  if (!a || a.item!==i || a.actor!==i.actor || a.type!==(r.kind??'save') || a.isRider || a.dependentOrigin ||
    a.activation?.type!==(r.action??'action') || (a.activation.value??1)!==(r.actionValue??1) ||
    (a.activation.condition||'')!==(r.activationCondition??'') ||
    a.uses?.max || a.uses?.autoDestroy || a.consumption?.targets?.length || a.consumption?.scaling?.allowed ||
    !!a.requiresSpellSlot!==!!r.level || r.level && !!a.consumption?.spellSlot!==(r.slot!==false) ||
    (a.roll?.formula||'')!==(r.utilityRoll??'') || a.formula || !fieldsMatch(a,r)) return false;
  const raw=a._source??i._source?.system?.activities?.[a.id]??a;
  if (r.profile) {
    const profiles=[...a.profiles??[]],p=profiles[0];
    if (profiles.length!==1 || p.uuid!=='Compendium.dnd5e_classpack.summons.Actor.'+r.profile ||
        p.count || p.name || p.level?.min || p.level?.max || p.types?.length || p.types?.size) return false;
  }
  for (const v of [a,raw]) {
    const m=v.midiProperties;
    const over=v.overTimeProperties;
    if (v.macroData?.command || v.effectConditionText ||
      r.startSave && !v.isOverTimeFlag ||
      v.isOverTimeFlag && (!(r.endSave||r.startHeal||r.startSave) || over?.saveRemoves!==!r.startHeal ||
        over.turnChoice!==(r.startHeal || r.startSave?'start':'end') ||
        over.preRemoveConditionText || over.postRemoveConditionText) || (v.useConditionText||'')!==(r.useIf??'') ||
      v.otherActivityId && v.otherActivityId!=='none' || m?.triggeredActivityConditionText || m?.ignoreTraits?.length ||
      m?.useCondition || m?.effectCondition || m?.otherActivityId && m.otherActivityId!=='none' ||
      m && (!!m.automationOnly!==!!r.auto || (m.triggeredActivityId||'none')!==(r.trigger??'none'))) return false;
  }
  const effects=[...(a.effects??[])],damage=a.damage?.parts??[],lines=r.dice??[];
  if (effects.length!==(r.effects?.length??0) || effects.some((l,j)=>l.level?.min || l.level?.max || l.onSave ||
    !(r.orphan && l._id===r.orphan && !i.effects.get(l._id) && r.effects[j]===null) &&
      !matchEffect(i.effects.get(l._id),r.effects[j],r.condition,false,r.auras?.[l._id])) ||
    damage.length!==lines.length || damage.some((p,j)=>!matchPart(p,lines[j])) ||
    (a.damage?.critical?.bonus||'')!==(r.criticalBonus??'')) return false;
  if (a.type==='save') return [...a.save?.ability??[]].join()===r.save && a.save.dc?.calculation==='spellcasting' &&
    !a.save.dc.formula && (a.damage.onSave??'none')===(r.onSave??'half');
  if (a.type==='attack') return a.actionType===r.attack && !a.attack?.bonus && !a.attack?.flat && !a.attack?.ability &&
    !a.attack?.critical?.threshold;
  if (a.type==='heal') {
    const p=a.healing;
    if (r.healDice) return !!p && matchPart(p,r.healDice);
    if (r.startHeal) return !!p && !p.number && !p.denomination && !p.bonus && !p.scaling?.formula &&
      !p.scaling?.mode && p.scaling?.number===1 && !p.custom?.enabled && !p.custom?.formula && !p.types.size;
    return !!p && !p.number && !p.denomination && !p.bonus && !p.scaling?.formula && !p.scaling?.number &&
      !p.scaling?.mode && !!p.custom?.enabled===!!r.value && (p.custom?.formula||'')===(r.value??'') &&
      [...p.types].join()===(r.value?'healing':'');
  }
  return true;
}

export function reviewed(ctx,a,r) {
  const i=a.item,s=i.system,flags=i.flags??{},m=flags['midi-qol'],macro=flags.dae?.macro?.command;
  if (legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active ||
      s.source?.rules!==(r.edition??'2014') ||
      (r.customSource ? s.source.book!=null || s.source.custom!==r.customSource || s.source.revision!==1 :
        s.source.book!==(r.book??'PHB')) || s.level!==r.level ||
      s.school!==r.school || (s.ability||'')!==(r.ability??'') || s.uses?.max || s.uses?.autoDestroy ||
      s.activities.get(a.id)!==a || s.activities.size!==1+(r.more?.length??0) ||
      flags.warpgate || flags['advanced-macros'] || flags.dnd5e?.cachedFor ||
      flags.itemacro?.macro?.command || flags['item-macro']?.macro?.command || m?.onUseMacroParts?.items?.length ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>!!m?.[k]) ||
      (m?.onUseMacroName||'')!==(r.macro?.[0]??'') || (macro?inertTag(macro):'')!==(r.macro?.[1]??'') ||
      !!r.macro?.[1]!==!!macro || !matches(i,a,r)) return false;
  const linked=[...a.effects??[]];
  for (const step of r.more??[]) {
    const other=s.activities.get(step.id);
    if (other===a || !matches(i,other,{...r,...step})) return false;
    linked.push(...other.effects??[]);
  }
  // Some legacy cards keep an unlinked list of exclusive options. Match
  // the entire list and discard it with the rest of the old definitions.
  const effects=new Set(linked.map(l=>l._id).filter(id=>id!==r.orphan));
  for (const [id,tag] of Object.entries(r.options??{})) {
    if (effects.has(id) || !matchEffect(i.effects.get(id),tag,'',r.transfer===id)) return false;
    effects.add(id);
  }
  return (i.effects?.size??0)===effects.size;
}

export function cleanActivity(a,changes={},itemChanges={}) {
  const s=a.item.system,path='system.activities.'+a.id+'.';
  const patch={'flags.-=midi-qol':null,'flags.-=midiProperties':null,'flags.-=dae':null,effects:[],...itemChanges};
  for (const step of s.activities.values()) if (step!==a) patch['system.activities.-='+step.id]=null;
  for (const [key,value] of Object.entries({effects:[],...changes})) patch[path+key]=value;
  if (a.midiProperties?.triggeredActivityId && a.midiProperties.triggeredActivityId!=='none')
    patch[path+'midiProperties.triggeredActivityId']='none';
  if (a.isOverTimeFlag) patch[path+'isOverTimeFlag']=false;
  const i=a.item.clone(patch,{keepId:true}),copy=i.system.activities.get(a.id);
  if (!copy || copy.item!==i || copy.actor!==a.actor || i.system.activities.size!==1 || i.effects.size ||
      copy.effects?.length || isScripted(i,copy) || copy.type!==(changes.type??a.type))
    throw Error('法术活动副本未通过复核');
  return copy;
}

export const target=(type='creature',count=1,template={})=>({override:true,
  template:{type:'',...template},affects:{type,count:String(count||''),special:'',choice:false}});
export const range=value=>({override:true,units:typeof value==='string'?value:'ft',
  value:typeof value==='string'?'':String(value),special:''});
export const dice=(number,denomination,type,increase,bonus='')=>({number,denomination,bonus,types:[type],
  scaling:increase?{mode:'whole',number:increase}:{mode:'',number:null}});
