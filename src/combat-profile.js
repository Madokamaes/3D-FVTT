import { legacyCard } from './spell-card-rules.js';
import { resourceIndices } from './combat-payments.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';

// Audited 2014 classpack variants. These tags identify inert declarations,
// never code to run. Rules, save DCs, resource checks and world writes still
// belong to the normal 3D spell pipeline. Unknown fields keep their old route.
const profiles=new Map([
  ['moonbeam',{level:2,range:120,shape:'cylinder',size:5,minutes:1,ability:'con',die:10,tag:'97bd515c'}],
  ['spirit-guardians',{level:3,range:'self',shape:'radius',size:15,minutes:10,ability:'wis',die:8,tag:'95526ef8'}],
  ['hold-person',{level:2,range:60,minutes:1,ability:'wis',tag:'a9650190'}],
  ['grease',{level:1,range:60,shape:'square',size:10,minutes:1,ability:'dex',tag:'cc380a2d'}],
  ['insect-plague',{level:5,range:300,shape:'sphere',size:20,minutes:10,ability:'con',tag:'706e0111'}],
  ['faerie-fire',{level:1,range:60,shape:'cube',size:20,minutes:1,ability:'dex'}],
  ['shocking-grasp',{level:0,range:'touch',attack:'msak',damage:'lightning'}],
  ['chill-touch',{level:0,range:120,attack:'rsak',damage:'necrotic'}],
  ['misty-step',{level:2,range:'self'}]
]);
const humanoids='["human", "humanoid"].includes(raceOrType)';
const only=(list,value)=>list?.size===1 && list.has(value);

function matches(ctx,a,id,p) {
  const item=a.item,s=item.system,flags=item.flags??{},midi=flags['midi-qol'];
  const step=id==='misty-step', guardians=id==='spirit-guardians', hold=id==='hold-person',faerie=id==='faerie-fire';
  const range=a.range, chill=id==='chill-touch', plague=id==='insect-plague';
  if (legacyActive(ctx?.game) || !ctx?.game?.modules || item.type!=='spell' || s.level!==p.level ||
      s.source?.rules!=='2014' || s.activities.size!==1 || s.uses?.max || a.uses?.max || a.isRider ||
      resourceIndices(a).length || a.consumption?.scaling?.allowed || p.level && !a.consumption?.spellSlot ||
      !!a.requiresSpellSlot!==!!p.level || a.roll?.formula ||
      a.activation?.type!==(step?'bonus':'action') || (a.activation.value??1)!==1 ||
      (a.activation.condition||'')!==(hold?humanoids:'') || (a.target?.affects?.special||'')!==(hold?humanoids:'') ||
      !!a.requiresConcentration!==!!(p.minutes && id!=='grease') ||
      (p.minutes?a.duration?.units!=='minute' || Number(a.duration.value)!==p.minutes:
        chill?a.duration?.units!=='round' || Number(a.duration.value)!==1:a.duration?.units!=='inst') ||
      range?.special || (typeof p.range==='string'?range?.units!==p.range:range?.units!=='ft' || Number(range.value)!==p.range) ||
      flags['advanced-macros'] || flags.warpgate || midi?.onUseMacroParts?.items?.length ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>!!midi?.[k]) ||
      isScripted({flags:{...flags,'midi-qol':null},_source:item._source},a)) return false;
  if (hold || faerie || p.attack ? midi?.onUseMacroName || flags.dae?.macro?.command :
      midi?.onUseMacroName!=='[preActiveEffects]ItemMacro' ||
      inertTag(flags.dae?.macro?.command)!==(step?'7bc053d2':'134120c5')) return false;
  const target=guardians?s.target:a.target,template=target?.template;
  if ((template?.type||'')!==(p.shape??'') || p.shape && (template.units!=='ft' || Number(template.size)!==p.size) ||
      guardians && (a.target?.affects?.type!=='self' || a.target?.template?.type) ||
      a.type!==(step || p.die?'utility':p.attack?'attack':'save') || !p.attack && !plague && a.damage?.parts?.length ||
      a.type==='save' && !only(a.save?.ability,p.ability)) return false;
  if (step) return a.target?.affects?.type==='space' && Number(a.target.affects.count)===30 &&
    !item.effects?.size && !a.effects?.length;
  const [link,...others]=a.effects??[],e=link && (link.effect??item.effects?.get(link._id));
  if (!e || item.effects.size!==1 || others.length || !!link.onSave!==plague || link.level?.min || link.level?.max ||
      e.transfer || e.disabled || isScripted(e) || e.flags?.dae?.macro?.command ||
      e.flags?.['dfreds-convenient-effects']?.subEffects?.length) return false;
  const duration=e.flags?.dae?.specialDuration??[];
  if (p.attack) {
    const parts=a.damage?.parts,part=parts?.[0];
    return a.actionType===p.attack && !e.flags?.ActiveAuras?.isAura && !e.changes?.length &&
      parts?.length===1 && only(part.types,p.damage) && Number(part.denomination)===8 && !part.custom?.enabled &&
      (chill?only(e.statuses,'Convenient Effect: 腐败') && !duration.length:
        !e.statuses?.size && duration.length===1 && duration[0]==='turnStart');
  }
  if (e.statuses?.size || duration.length || e.changes?.length!==(guardians || faerie?2:1)) return false;
  const [over,slow]=e.changes;
  if (plague) {
    // The legacy overtime uses d8s and disagrees with this card. Keep the
    // card's native scaling, require GM review and never run that overtime.
    const parts=a.damage?.parts,d=parts?.[0];
    if (s.source.book!=='PHB' || s.source.custom!=='PHB pg. 254' || a.save.dc?.calculation!=='spellcasting' ||
        a.save.dc.formula || over.mode!==2 || a.damage?.onSave!=='half' || parts?.length!==1 ||
        d.number!==4 || Number(d.denomination)!==10 || d.custom?.enabled || d.bonus || !only(d.types,'piercing') ||
        d.scaling?.mode!=='whole' || d.scaling.number!==1 || d.scaling.formula) return false;
  }
  if (faerie) return over.key==='flags.midi-qol.grants.advantage.attack.all' && over.value==='1' &&
    slow.key==='system.traits.ci.value' && slow.value==='invisible' && over.mode===2 && slow.mode===2;
  return over.key===(guardians?'flags.midi-qol.ActivityOverTime':'flags.midi-qol.OverTime') &&
    inertTag(over.value)===p.tag && (!guardians || slow.key==='system.attributes.movement.all' && slow.value==='*0.5');
}

export function legacyStep(ctx,a) {
  return a?.item?.system?.identifier==='misty-step' && matches(ctx,a,'misty-step',profiles.get('misty-step'));
}

// Clone only to prepare geometry, save and damage data. Do not persist this
// clone, consume its resources or call use() on it. readSpell retains the
// true actor, item and activity for payment, receipts and concentration.
export function normalizedActivity(ctx,activity) {
  const item=activity.item,id=item.system.identifier,p=profiles.get(id);
  if (!p) return legacyCard(ctx,activity)??activity;
  if (id==='misty-step' || !matches(ctx,activity,id,p)) return activity;
  const path='system.activities.'+activity.id+'.';
  const patch={'flags.-=midi-qol':null,'flags.-=dae':null,'flags.-=midiProperties':null,
    effects:[],'system.activation.condition':'','system.target.affects.special':'',
    [path+'activation.condition']:'',[path+'target.affects.special']:'',[path+'effects']:[]};
  if (p.die) {
    patch[path+'type']='save';
    patch[path+'target']={override:true,template:{type:p.shape,units:'ft',size:String(p.size),count:'1',
      ...(id==='moonbeam'?{height:'40'}:{})},affects:{type:'creature',count:''}};
    patch[path+'save']={ability:[p.ability],dc:{calculation:'spellcasting',formula:''}};
    patch[path+'damage']={onSave:'half',parts:[{number:p.level,denomination:p.die,bonus:'',
      types:id==='moonbeam'?['radiant']:['radiant','necrotic'],scaling:{mode:'whole',number:1}}]};
  }
  const copy=item.clone(patch,{keepId:true});
  const a=copy.system.activities.get(activity.id);
  if (!a || a.type!==(p.attack?'attack':'save') || a.item!==copy || a.actor!==activity.actor || a.effects?.length ||
      copy.effects.size || isScripted(copy,a) || !p.attack && !only(a.save?.ability,p.ability))
    throw Error('旧卡规则副本未通过活动复核');
  return a;
}
