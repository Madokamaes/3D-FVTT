import { ward } from './abilities/wards.js';
import { saveProfile } from './abilities/save-spells.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { resourceIndices } from './combat-payments.js';

// Shared adapter for legacy exports that already have a corresponding rule.
// Only inert, recognized layouts are replaced. Never evaluate a stored macro,
// apply a foreign effect, or let a clone own slots, uses or concentration.
const cards={
  'fog-cloud':{level:1,range:120,area:'sphere',size:20,utility:true,hour:true,effect:'d08749ad',macro:'134120c5'},
  'hold-monster':{level:5,range:90,save:'wis',minute:true,effect:'8d5fca3a',enabled:'!(["undead"].includes(details.race)) || !(["undead"].includes(details.type.value))',condition:"!['undead'].includes(typeOrRace)"},
  'hideous-laughter':{level:1,range:30,save:'wis',minute:true,missingLinks:true},
  'hypnotic-pattern':{level:3,range:120,save:'wis',area:'cube',size:30,minute:true,effect:'4200e53b'},
  bane:{level:1,range:30,save:'cha',minute:true,effect:'c47659b3'},
  entangle:{level:1,range:90,area:'square',size:20,minute:true,effect:'773e8112',save:'',correctSave:'str'},
  'gravity-sinkhole':{book:'EGW',level:4,range:120,area:'sphere',size:20,save:'con',damage:'5d10 force',scale:1,effect:'d08749ad',macro:'65e0a2d7',post:true},
  'sapping-sting':{book:'EGW',level:0,range:30,save:'con',damage:'1d4 necrotic',scale:1,effect:'f8a27d92',onSave:'none'},
  'aganazzars-scorcher':{book:'XGE',level:2,range:30,area:'wall',size:30,save:'dex',damage:'3d8 fire',scale:1,line:true},
  'power-word-kill':{level:9,range:60,utility:true,effect:'94e8912c',enabled:'attributes.hp.value <= 100'},
  'power-word-stun':{level:8,range:60,save:'str',correctSave:'con',effect:'0e61528b',enabled:'attributes.hp.value<=150',
    decision:'律令震慑的旧卡误填力量豁免。按 2014 版先检查当前生命是否不超过 150 点，震慑后在目标回合末进行体质豁免。'},
  disintegrate:{level:6,range:60,save:'dex',damage:'10d6+40 force',scale:3,correctOnSave:'none',
    decision:'解离术旧卡写为成功减半。按 2014 版敏捷豁免成功不受伤害，失败受 10d6+40 力场伤害，每升一环增加 3d6。'},
  blight:{level:4,range:30,save:'con',damage:'8d12 necrotic',scale:1,correctDice:[8,8,0],
    decision:'枯萎术旧卡写为 8d12。按 2014 版使用 8d8 黯蚀伤害，每升一环增加 1d8。植物生物劣势且取最大伤害。'},
  'finger-of-death':{level:7,range:60,save:'con',damage:'14d8+60 necrotic',correctDice:[7,8,30],
    decision:'死亡一指旧卡写为 14d8+60。按 2014 版使用 7d8+30 黯蚀伤害，体质豁免成功减半。'}
};
const fixes=new WeakMap();
export const cardDecision=activity=>fixes.get(activity);
const tag=e=>inertTag(JSON.stringify([[...e.statuses??[]].sort(),
  [...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)]).sort()]));
function knownEffect(i,a,p) {
  const [link,...others]=a.effects??[];
  if (p.missingLinks) {
    // This specific old export contains two orphaned effect references
    // and one empty placeholder. The control and repeat saves live here.
    const e=i.effects.get('GaW3obmPEzhahVJq');
    return e && i.effects.size===1 && !e.changes?.length && !e.statuses?.size && !e.disabled && !e.transfer &&
      !e.flags?.dae?.macro?.command && !e.flags?.ActiveAuras?.isAura && !isScripted(e) &&
      [...a.effects].every(l=>!l.onSave && !l.level?.min && !l.level?.max) &&
      [...a.effects].map(l=>l._id).join('/')==='j9T1W77fJiWdKl0X/AF8c5CCcPSt2QoSO/GaW3obmPEzhahVJq';
  }
  if (p.effects) {
    const links=[...a.effects??[]];
    return i.effects.size===p.effects.length && links.length===p.effects.length &&
      new Set(links.map(l=>l._id)).size===links.length && links.every((l,index)=>{
        const e=i.effects.get(l._id);
        return e && !l.onSave && !l.level?.min && !l.level?.max && !e.transfer && !e.disabled &&
          !isScripted(e) && !e.flags?.dae?.macro?.command && !e.flags?.ActiveAuras?.isAura &&
          !e.flags?.dae?.enableCondition && !e.flags?.dae?.disableCondition && tag(e)===p.effects[index];
      });
  }
  if (!p.effect) return !link && !i.effects?.size;
  const e=i.effects?.get(link?._id),dae=e?.flags?.dae;
  return e && !others.length && !link.onSave && !link.level?.min && !link.level?.max && i.effects.size===1 &&
    !e.transfer && !e.disabled && !isScripted(e) && !dae?.macro?.command && (dae?.enableCondition??'')===(p.enabled??'') && !dae?.disableCondition &&
    !e.flags?.ActiveAuras?.customCheck && (!e.flags?.ActiveAuras?.isAura || p.macro) &&
    !e.flags?.['dfreds-convenient-effects']?.subEffects?.length && tag(e)===p.effect;
}
function knownDamage(a,p) {
  const parts=a.damage?.parts??[],d=parts[0];
  if (!p.damage) return !parts.length;
  return parts.length===1 && a.damage.onSave===(p.onSave??'half') && d.types?.size===1 &&
    !d.custom?.enabled && !d.scaling?.formula && (d.scaling?.number??0)===(p.scale??0) &&
    (!p.scale || d.scaling.mode==='whole') &&
    d.number+'d'+d.denomination+(d.bonus?'+'+d.bonus:'')+' '+[...d.types][0]===p.damage;
}
function pairedSave(a,p) {
  const i=a.item,s=i.system,b=s.activities.get(p.pairedSave),d=b?.damage?.parts?.[0];
  return s.school==='trs' && a.id==='dnd5eactivity000' && b?.type==='save' && b.item===i &&
    b.actor===a.actor && b.activation?.type==='action' && (b.activation.value??1)===1 && !b.activation.condition &&
    b.range?.units==='ft' && Number(b.range.value)===p.range && !b.range.special && b.duration.units==='hour' &&
    Number(b.duration.value)===p.hours && !b.requiresConcentration && b.target?.template?.type===p.area &&
    Number(b.target.template.size)===p.size && !b.target.template.units && !b.target.affects?.special &&
    !b.isRider && !b.dependentOrigin && !b.uses?.max && !b.effects?.length && b.requiresSpellSlot &&
    b.consumption?.spellSlot && !b.consumption.targets?.length && !b.consumption.scaling?.allowed &&
    [...b.save.ability].join()==='dex' && b.save.dc.calculation==='spellcasting' && !b.save.dc.formula &&
    b.damage.onSave==='none' && b.damage.parts.length===1 && d?.number===1 && Number(d.denomination)===6 &&
    !d.custom?.enabled && !d.types?.size && !d.bonus && !d.scaling.mode && d.scaling.number===1 &&
    !d.scaling.formula && !isScripted(i,b) && !b.isOverTimeFlag && !b.midiProperties?.triggeredActivityConditionText;
}
function knownSource(a,p) {
  const i=a.item,s=i.system,t=a.target?.template,b=a.target?.affects;
  const personal=!!p.unit;
  const affects=p.space?['space']:p.special?['any']:personal?['self','creature']:['','creature'];
  const flags=i.flags??{},m=flags['midi-qol'],macro=flags.dae?.macro?.command;
  if (personal && (s.school!==p.school || a.formula || a.activation.value>1 ||
      (p.range==='self'?b?.type!=='self' || b.count:b?.type!=='creature' || Number(b.count)!==1))) return false;
  if (s.source?.book!==(p.book??'PHB') || s.source?.rules!=='2014' || s.level!==p.level ||
    (p.pairedSave?s.activities.size!==2 || !pairedSave(a,p):s.activities.size!==1) || s.uses?.max || a.uses?.max || a.dependentOrigin || a.isRider || resourceIndices(a).length ||
    !!a.requiresSpellSlot!==!!p.level || p.level && !a.consumption?.spellSlot || a.consumption?.scaling?.allowed ||
    a.activation.type!==(p.activation??'action') || a.activation.condition || a.roll?.formula ||
    a.range.special || (typeof p.range==='string'?a.range.units!==p.range:a.range.units!=='ft' || Number(a.range.value)!==p.range) ||
    !!a.requiresConcentration!==!!(p.focus||p.minute||p.hour) ||
    a.duration.units!==(p.unit??(p.hours?'hour':p.minute?'minute':p.hour?'hour':'inst')) || (personal || p.hours || a.requiresConcentration) && Number(a.duration.value)!==(p.hours??p.duration??1) ||
    (t?.type||'')!==(p.area??'') || p.area && (Number(t.size)!==p.size || (p.pairedSave?!!t.units:t.units!=='ft') || (p.width?Number(t.width)!==p.width:t.width) || t.height) ||
    (b?.special||'')!==(p.special??'') || b?.choice || (p.count?Number(b?.count)!==p.count:Number(b?.count)>1) ||
    !affects.includes(b?.type??'') ||
    a.type!==(p.utility?'utility':'save') || !p.utility &&
      ([...a.save?.ability??[]].join()!==p.save || a.save?.dc?.calculation!=='spellcasting' || (a.save.dc.formula||'')!==(p.dcFormula??'')) ||
    !knownEffect(i,a,p) || !knownDamage(a,p)) return false;
  if (flags.warpgate || flags['advanced-macros'] || m?.onUseMacroParts?.items?.length ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>!!m?.[k]) ||
    (p.passiveMacro?m?.onUseMacroName || inertTag(macro)!==p.macro:p.macro?m?.onUseMacroName!==(p.post?'[postActiveEffects]ItemMacro':'[preActiveEffects]ItemMacro')||inertTag(macro)!==p.macro:m?.onUseMacroName||macro)) return false;
  const raw=a._source??i._source?.system?.activities?.[a.id]??a;
  if ((personal || saveProfile(s.identifier)) && [a,raw].some(v=>v.effectConditionText ||
    v.isOverTimeFlag && (!p.endSave || !v.overTimeProperties?.saveRemoves || v.overTimeProperties.turnChoice!=='end' ||
      v.overTimeProperties.preRemoveConditionText || v.overTimeProperties.postRemoveConditionText) ||
    v.midiProperties?.triggeredActivityConditionText || v.midiProperties?.ignoreTraits?.length)) return false;
  if ((a.useConditionText||raw.useConditionText||'')!==(p.condition??'')) return false;
  const inert=v=>({macroData:v.macroData,otherActivityId:v.otherActivityId,midiProperties:v.midiProperties});
  return !isScripted({flags:{...flags,'midi-qol':null}},{...inert(a),_source:inert(raw)});
}

export function legacyCard(ctx,a) {
  const i=a.item,k=i.system.identifier,p=ward(k) ?? saveProfile(k)?.card ?? (Object.hasOwn(cards,k)?cards[k]:null);
  if (!p || (p.unit || saveProfile(k)) && ctx.game.modules?.get('dae')?.active || legacyActive(ctx.game) || !knownSource(a,p)) return;
  const path='system.activities.'+a.id+'.';
  const patch={'flags.-=midi-qol':null,'flags.-=midiProperties':null,'flags.-=dae':null,
    effects:[],[path+'effects']:[]};
  const construct=saveProfile(k)?.construct;
  if (construct) {
    patch[path+'type']='save';
    patch[path+'save']={ability:[construct.save],dc:{calculation:'spellcasting',formula:''}};
    patch[path+'damage']={onSave:'half',parts:[]};
  }
  if (p.pairedSave) {
    patch['system.activities.-='+p.pairedSave]=null;
    patch[path+'target']={override:true,template:{type:p.area,units:'ft',size:String(p.size),count:'1'},affects:{type:'creature',count:''}};
  }
  if (p.cylinder) patch[path+'target']={override:true,template:{type:'cylinder',units:'ft',
    size:String(p.size),height:String(p.cylinder),count:'1'},affects:{type:'creature',count:''}};
  if (p.dcFormula) patch[path+'save.dc.formula']='';
  if (p.endSave) patch[path+'isOverTimeFlag']=false;
  if (p.condition) patch[path+'useConditionText']='';
  if (p.correctSave) patch[path+'save.ability']=[p.correctSave];
  if (p.correctOnSave) patch[path+'damage.onSave']=p.correctOnSave;
  if (p.correctDice) {
    const [number,denomination,bonus]=p.correctDice,scale=p.correctScale??p.scale;
    patch[path+'damage.parts']=[{number,denomination,bonus:bonus?String(bonus):'',types:[...a.damage.parts[0].types],
      scaling:scale?{mode:'whole',number:scale}:{mode:'',number:null}}];
  }
  if (p.line) {
    patch[path+'range']={units:'self',override:true};
    patch[path+'target']={override:true,template:{type:'line',size:'30',width:'5',units:'ft',count:'1'},affects:{type:'creature',count:''}};
  }
  const clean=i.clone(patch,{keepId:true}),copy=clean.system.activities.get(a.id);
  if (!copy || copy.type!==(construct?'save':a.type) || clean.effects.size || copy.effects?.length || copy.item!==clean ||
      copy.actor!==a.actor || isScripted(clean,copy)) throw Error('旧卡活动未能安全转换，请 GM 核对');
  if (p.decision) fixes.set(copy,p.decision);
  return copy;
}
