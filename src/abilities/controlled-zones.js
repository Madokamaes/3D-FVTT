import { inertTag, isScripted, legacyActive } from '../combat-compat.js';
import { resourceIndices } from '../combat-payments.js';
import { weatherProfiles,pyroCard } from './weather-zones.js';
import { stormActivity } from './storm-sphere-card.js';
import { prismProfiles,sprayActivity } from './prism-cards.js';

// Only the straight, upright wall branch is offered. Keep the raw card
// dimensions separate from the rules dimensions missing on older exports.
const direct='dnd5eactivity000';
const start={start:true,enter:true};
const end={initial:true,enter:true,end:true,entryAndEnd:true};
const zone=(card,timing,extra={})=>({zoneCard:card,timing:{zone:true,...timing},...extra});
const wall=(level,size,height,width,save,dice,extra={})=>({
  level,size,range:120,kind:'wall',height,width,save,dice,...extra
});
const cloud=(level,range,save,dice,effect,extra={})=>({
  level,range,save,dice,effect,kind:'sphere',size:20,school:'con',utility:true,...extra
});
const voidZone={occupancy:true,terrain:'sphere',obscures:true};
export const zoneProfiles={
  ...weatherProfiles,
  ...prismProfiles,
  'tashas-caustic-brew-tce':{
    zoneCard:{level:1,school:'evo',book:'TCE',range:30,kind:'line',size:30,width:5,save:'dex',none:true,
      printed:[2,4,'acid',2],brew:true,
      decision:'原卡缺少范围且将强酸列作即时伤害。按自身发出长 30 尺、宽 5 尺直线，敏捷豁免失败附酸，受术者回合开始每环 2d4 强酸。可用动作洗去。'},
    timing:{initial:true},statuses:['coated']
  },
  'flaming-sphere':zone({level:2,range:60,kind:'sphere',size:2.5,rawSize:5,school:'con',save:'dex',
    primary:'8FeLgI16840MQgwt',other:[direct],dice:[2,6,'fire',1],ram:true,
    decision:'旧卡含召唤分支与空白豁免。仅建立直径 5 尺的球形区域，不召唤演员。回合末相距 5 尺内或被撞时按 2d6 火焰、每升环加 1d6，敏捷豁免成功减半。'},
    {end:true,ram:true,surface:true,entryAndEnd:true},
    {movable:true,move:{title:'炽焰法球 · 撞击',limit:30,ram:true,bonus:true}}),
  'healing-spirit':zone({level:2,range:60,kind:'cube',size:5,school:'con',book:'XGE',noMaterial:true,heal:true},
    {...start,spirit:true},{visiblePoint:true,movable:true,
      move:{title:'治疗之灵 · 移至同伴',limit:30,spirit:true,bonus:true}}),
  'sickening-radiance':zone({level:4,book:'XGE',range:120,kind:'sphere',size:30,minutes:10,noMaterial:true,
    save:'con',dice:[4,10,'radiant'],none:true,legacyHook:true,
    decision:'旧卡成功减半与正文不符。按体质豁免成功无效，失败 4d10 光耀、累积临时力竭并显形。由 GM 核对光照、高等级力竭和死亡。'},
    {...start,spreads:true,radiance:true},{statuses:['radiance']}),
  'antilife-shell':zone({level:5,range:'self',kind:'radius',size:10,school:'abj',hours:1,utility:true,
    noMaterial:true,effect:'d08749ad',noHook:true},{shell:true}),
  'globe-of-invulnerability':zone({level:6,range:'self',kind:'radius',size:10,school:'abj',utility:true,
    decision:'固定在当前中心。请核对玻璃或水晶珠材料，结算外部施放的低环法术对罩内生物的影响。物件、地形与第三方工作流由 GM 处理。'},
    {globe:true}),
  'delayed-blast-fireball':zone({level:7,range:150,kind:'sphere',size:20,save:'dex',dice:[12,6,'fire',1],
    other:['dnd5eactivity200']},{detonate:true,spreads:true}),
  'wall-of-force':zone(wall(5,100,10,1/48,null,null,{minutes:10,utility:true}),{barrier:'force'}),
  forcecage:zone({level:7,range:100,kind:'cube',rawSize:20,size:10,hours:1,save:'cha',none:true,noFocus:true,
    decision:'仅施放边长 10 尺的封闭实心箱体，不使用栅栏。原卡列出 1500 gp 红宝石尘，按团规不检查、不扣除。请核对位面与实际占位。传送离开须由当前 GM 结算魅力豁免。'},
    {cage:true},{noFocus:true}),
  'wall-of-stone':zone(wall(5,100,10,.5,'dex',null,{minutes:10}),
    {barrier:'stone',panels:true,surface:true}),
  'wall-of-ice':zone(wall(6,100,10,1,'dex',[10,6,'cold',2],{minutes:10,sized:true,rawSize:10,
    primary:'yVHdGmdKCnn3DY3D',count:10,other:[direct]}),
    {barrier:'ice',panels:true,initial:true,enter:true,entryAndEnd:true,surface:true}),
  'wind-wall':zone(wall(3,50,15,1,'str',[3,8,'bludgeoning']),{barrier:'wind',initial:true,surface:true}),
  'wall-of-sand':zone(wall(3,30,10,10,null,null,{minutes:10,book:'XGE',range:90,utility:true}),
    {barrier:'sand',surface:true,occupancy:true},{sustainOccupants:true,statuses:['blinded'],visiblePoint:true}),
  'wall-of-fire':zone(wall(4,60,20,1,'dex',[5,8,'fire',1]),{...end,barrier:'fire',surface:true}),
  'blade-barrier':zone(wall(6,100,20,5,'dex',[6,10,'slashing'],{
    minutes:10,range:90,noMaterial:true,sized:true,other:['gndI3K1GdH1dl6Ov']
  }),{...start,barrier:'blades',terrain:'blades'}),
  'wall-of-thorns':zone(wall(6,60,10,5,'dex',[7,8,'piercing',1],{
    minutes:10,school:'con',sized:true,primary:'iVzLnCJNLPa0qiHi',other:['9OHFsOBe95IOM5ZB','97SFMnguS6GjUKkp']
  }),{...end,barrier:'thorns',surface:true}),
  'gust-of-wind':zone({level:2,range:'self',kind:'line',size:60,width:10,save:'str',sized:true},
    {start:true,barrier:'gust'},{movable:true,move:{title:'转向造风术',limit:60,rotate:true,bonus:true}}),
  'black-tentacles':zone({level:4,range:90,kind:'square',size:20,save:'dex',school:'con',utility:true,
    effect:'9a2fc1b7',extra:'c8c1e3b4',dice:[3,6,'bludgeoning'],none:true},
    {...start,ground:true,terrain:'tentacles'},{visiblePoint:true,escape:true,statuses:['restrained']}),
  'control-water':zone({level:4,range:300,kind:'cube',rawSize:100,size:25,height:25,school:'trs',minutes:10,
    save:'str',dice:[2,8,'bludgeoning'],
    decision:'仅施放操控水体的漩涡。请确认所选高度是水面，水域至少 50 尺见方、深 25 尺，漩涡周围 25 尺内同层受影响者均在水中。形成时向心牵引 10 尺。其他分支、物件、岸边与不规则水域请取消并由 GM 处理。'},
    {...start,vortex:true},{statuses:['caught']}),
  cloudkill:zone(cloud(5,120,'con',[5,8,'poison',1],'ade1dbf9',{minutes:10,noMaterial:true,primary:'JGq83CrBanBEasm5'}),
    {...start,obscures:true,drift:true,surface:true,spreads:true}),
  'incendiary-cloud':zone(cloud(8,150,'dex',[10,8,'fire'],'e193dd3c',{utility:false,noMaterial:true,passive:true}),
    {...end,obscures:true,drift:true,spreads:true}),
  'maddening-darkness':zone(cloud(8,150,'wis',[8,8,'psychic'],'115d5eba',{
    minutes:10,size:60,book:'XGE',school:'evo',noSomatic:true}),{start:true,obscures:true,spreads:true}),
  'hunger-of-hadar':zone(cloud(3,150,'dex',[2,6,'acid'],'f2bec272',{
    kind:'radius',none:true,primary:'7wYqF7VRV7TcLDG9',other:['GP2NG42BCqdnx6OS','3XaNxRHsyppVfy6l']}),
    {...voidZone,start:true,end:true,entryAndEnd:true},{sustainOccupants:true,statuses:['blinded']}),
  'dark-star':zone(cloud(8,150,'con',[8,10,'force'],'59facc6f',{
    size:40,book:'EGW',school:'evo',passive:true,selfRange:true,
    decision:'暗黑星辰旧卡误填自身射程与黯蚀免疫。本次按 150 尺射程、40 尺半径、完全在区域内时免疫雷鸣处理。降零后的解离由 GM 裁定。'}),
    {...voidZone,...start},{sustainOccupants:true,silence:true,statuses:['deafened']}),
  maelstrom:zone({level:5,range:120,kind:'radius',size:30,book:'XGE',save:'str',effect:'d205c55a',
    utility:true,selfRange:true,dice:[6,6,'bludgeoning'],none:true,height:5,
    decision:'大漩涡旧卡的射程单位为自身。本次按 120 尺内可见的地面或水面、半径 30 尺、深 5 尺的漩涡处理。'},
    {start:true,surface:true,terrain:'liquid'},{visiblePoint:true}),
  'sleet-storm':zone({level:3,range:150,kind:'cylinder',size:40,height:20,school:'con',save:'dex',none:true},
    {...start,surface:true,obscures:true,terrain:'ice'},{statuses:['prone']}),
  'stinking-cloud':zone(cloud(3,90,'con',null,'7acf1d56',{utility:false,none:true}),
    {start:true,obscures:true,spreads:true})
};
export const zoneCard=id=>Object.hasOwn(zoneProfiles,id)?zoneProfiles[id].zoneCard:null;
export const primaryZone=(card,a)=>a.id===(card.primary??direct) || !!card.alternate && a.id===card.alternate;

function effectTag(e) {
  if (!e || e.transfer || e.disabled || isScripted(e) || e.flags?.dae?.macro?.command ||
      e.flags?.dae?.enableCondition || e.flags?.dae?.disableCondition || e.flags?.dae?.specialDuration?.length ||
      e.flags?.ActiveAuras?.customCheck || e.flags?.['dfreds-convenient-effects']?.subEffects?.length) return;
  return inertTag(JSON.stringify([[...e.statuses??[]].sort(),[...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)]).sort()]));
}
function clean(a,i,over) {
  const raw=a?._source??i._source?.system?.activities?.[a?.id]??a;
  // The two Hadar riders were marked automation-only by old Midi. Check
  // their exact identifiers and timings before ignoring just that flag.
  const inert=v=>over && v?.midiProperties?.automationOnly &&
    (over==='summon' || v.midiProperties.identifier===(over==='start'?'damage-at-start':'save-at-end') && v.isOverTimeFlag) ?
    {...v,midiProperties:{...v.midiProperties,automationOnly:false}}:v;
  if (!a || a.item!==i || a.actor!==i.actor || a.isRider || a.dependentOrigin || a.uses?.max ||
      !a.requiresSpellSlot || !!a.consumption?.spellSlot===(over==='summon') || a.consumption.scaling?.allowed || resourceIndices(a).length ||
      a.activation.condition || a.range.special || a.target?.affects?.special || a.target?.affects?.choice ||
      (Number(a.target?.affects?.count)>0 && !zoneCard(i.system.identifier).heal) ||
      (over==='lightning'?a.roll?.formula!=='10d6':a.roll?.formula) || a.formula ||
      isScripted({flags:{...i.flags,'midi-qol':null},_source:i._source},over?{...inert(a),_source:inert(raw)}:a)) return false;
  return [a,raw].every(v=>!v.effectConditionText && !v.midiProperties?.triggeredActivityConditionText &&
    !v.midiProperties?.ignoreTraits?.length && (!v.isOverTimeFlag || over && v.overTimeProperties?.turnChoice===over &&
      !v.overTimeProperties.saveRemoves && !v.overTimeProperties.preRemoveConditionText && !v.overTimeProperties.postRemoveConditionText));
}
const saveMatches=(a,ability)=>a.type==='save' && [...a.save?.ability??[]].join()===ability &&
  a.save?.dc?.calculation==='spellcasting' && !a.save.dc.formula;
function diceMatch(a,dice,thorns=false) {
  const parts=a.damage?.parts??[];
  if (!dice) return !parts.length;
  const [number,die,type,scale=0]=dice,d=parts[0];
  return parts.length===1 && d.number===number && Number(d.denomination)===die && !d.bonus &&
    !d.custom?.enabled && d.types?.size===1 && d.types.has(type) && !d.scaling?.formula &&
    (d.scaling?.mode||'')===(scale?'whole':'') && (d.scaling?.number??0)===(thorns?0:scale);
}
function otherBranch(i,id,card,n) {
  const b=i.system.activities.get(card.other[n]),hadar=id==='hunger-of-hadar';
  if (card.sightRange) return clean(b,i,'lightning') && b.type==='utility' && !b.effects?.length &&
    b.range.units==='spec' && !b.range.value && b.activation.type==='action' && (b.activation.value??1)===1 &&
    b.requiresConcentration && b.duration.units==='minute' && Number(b.duration.value)===1 &&
    b.target?.template?.type==='radius' && b.target.template.units==='ft' && Number(b.target.template.size)===360;
  if (!clean(b,i,card.ram?'summon':hadar && (n?'end':'start')) || b.effects?.length || (b.activation.value??1)!==1) return false;
  const t=b.target?.template;
  if (id==='wall-of-ice') return saveMatches(b,'dex') && b.damage.onSave==='half' && diceMatch(b,card.dice) &&
    b.activation.type==='action' && b.range.units==='ft' && Number(b.range.value)===120 &&
    b.requiresConcentration && b.duration.units==='minute' && Number(b.duration.value)===10 &&
    t.type==='sphere' && Number(t.size)===10 && t.units==='ft' && (t.count??1)===1;
  if (card.ram || id==='delayed-blast-fireball') {
    if (b.activation.type!=='action' || b.range.units!=='ft' || Number(b.range.value)!==card.range ||
        b.duration.units!=='minute' || Number(b.duration.value)!==1 || !b.requiresConcentration ||
        t?.type!=='sphere' || t.units!=='ft' || Number(t.size)!==(card.rawSize??card.size)) return false;
    if (card.ram) return b.type==='summon' && b.midiProperties?.automationOnly &&
      inertTag(JSON.stringify([...b.profiles].map(p=>[p.uuid,p.level.min,p.level.max])))==='96a92523';
    const part=b.damage?.parts?.[0];
    return b.type==='damage' && b.damage.parts.length===1 && !part.types?.size && !part.bonus &&
      part.number===1 && Number(part.denomination)===6 && !part.custom?.enabled &&
      part.scaling?.mode==='whole' && part.scaling.number===1 && !part.scaling.formula;
  }
  if (hadar) return b.activation.type==='action' && b.range.units==='ft' && Number(b.range.value)===150 &&
    t?.type==='radius' && Number(t.size)===20 && b.requiresConcentration &&
    (n ? saveMatches(b,'dex') && b.damage.onSave==='none' && diceMatch(b,card.dice) :
      b.type==='damage' && diceMatch(b,[2,6,'cold']));
  const thorns=id==='wall-of-thorns';
  if (!saveMatches(b,'dex') || b.damage.onSave!=='half' ||
      !diceMatch(b,n?[7,8,'slashing',1]:card.dice,thorns)) return false;
  return n ? !t?.type && !b.activation.type && b.range.units==='spec' && b.duration.units==='inst' :
    b.activation.type==='action' && b.range.units==='ft' && Number(b.range.value)===card.range &&
    b.requiresConcentration && t?.units==='ft' && (thorns ? t.type==='cylinder' && Number(t.size)===10 && Number(t.height)===20 :
      t.type==='circle' && Number(t.size)===60);
}

function matchesPrimary(a,p,id) {
  const t=a.target?.template,affects=a.target?.affects;
  if (!t || Number(t.count??1)!==(p.count??1)) return false;
  if (p.dust) return a.type==='summon' && !t.type && !t.size && !affects?.type && !a.effects.length &&
    !a.summon?.mode && !a.summon?.identifier && a.profiles?.length===1 &&
    a.profiles[0].uuid==='Compendium.dnd5e_classpack.monsterspack.Actor.BXIr2v67pAg3A49z';
  if (p.pyro) return pyroCard(a.item,clean);
  if (p.heal) return a.type==='heal' && !t.type && t.units==='ft' && !t.size && affects?.type==='space' &&
    Number(affects.count)===5 && diceMatch({damage:{parts:[a.healing]}},[1,6,'healing',1]);
  if (!['','creature'].includes(affects?.type??'') || t.type!==p.kind ||
      (p.brew ? t.units || t.size || Number(t.width)!==5 || t.height :
        (p.missingUnits?!!t.units:t.units!=='ft') || Number(t.size)!==(p.rawSize??p.size) ||
        (p.sized ? Number(t.width)!==p.width || (Number(t.height)||0)!==(p.height??0) : t.width ||
          t.height && !(p.kind==='cylinder' && Number(t.height)===5)))) return false;
  if (p.ram) return a.type==='save' && !a.save?.ability?.size && a.save?.dc?.calculation==='initial' &&
    !a.save.dc.formula && !a.damage?.onSave && !a.damage?.parts?.length;
  if (p.untyped) {
    const d=a.damage?.parts?.[0];
    return saveMatches(a,'dex') && a.damage.onSave==='half' && a.damage.parts.length===1 &&
      d.number===10 && Number(d.denomination)===6 && !d.types?.size && !d.bonus && !d.custom?.enabled &&
      !d.custom?.formula && !d.scaling?.mode && !d.scaling?.number && !d.scaling?.formula;
  }
  return (p.utility ? a.type==='utility' : saveMatches(a,p.save) && a.damage?.onSave==='half') &&
    diceMatch(a,p.utility?null:p.printed??p.dice,id==='wall-of-thorns');
}

// The clone has no linked actions, effect payloads or macros. Payment stays
// on the original Activity. A recognized legacy tag never enables execution.
export function zoneActivity(ctx,a) {
  const i=a.item,s=i.system,id=s.identifier,profile=zoneCard(id);
  if (id==='storm-sphere') return stormActivity(ctx,a,effectTag);
  if (id==='prismatic-spray') return sprayActivity(ctx,a);
  const p=profile?.pyro && a.id===profile.alternate?{...profile,size:20,save:null,utility:true}:profile;
  const flags=i.flags??{},m=flags['midi-qol'],macro=flags.dae?.macro?.command;
  const hook=p?.legacyHook || p?.effect && !p.noHook;
  if (!p || i.type!=='spell' || !primaryZone(p,a) || !ctx.game.modules || legacyActive(ctx.game) ||
      ctx.game.modules.get('dae')?.active || s.source?.rules!=='2014' || s.source.book!==(p.book??'PHB') ||
      s.level!==p.level || s.school!==(p.school??'evo') || s.properties?.has('vocal')===!!p.noVocal ||
      s.properties.has('somatic')===!!p.noSomatic || s.properties.has('material')===!!p.noMaterial ||
      s.properties.has('concentration')===!!p.noFocus || !!a.requiresConcentration===!!p.noFocus ||
      (id==='forcecage' && (s.materials?.cost!==1500 || s.materials.consumed)) ||
      (p.instant?a.duration.units!=='inst' || a.duration.value:
        a.duration.units!==(p.hours?'hour':'minute') || Number(a.duration.value)!==(p.hours??p.minutes??1)) ||
      a.activation.type!==(p.heal?'bonus':'action') || (a.activation.value??1)!==1 ||
      s.uses?.max || !clean(a,i) || flags.warpgate || flags['advanced-macros'] || Object.keys(m?.onUseMacroParts?.items??{}).length ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>m?.[k]) ||
      (hook && !p.passive ? m?.onUseMacroName!=='[preActiveEffects]ItemMacro' : m?.onUseMacroName) ||
      (hook ? inertTag(macro)!=='134120c5' : macro) ||
      (p.sightRange?a.range.units!=='spec' || a.range.value:
        p.selfRange || p.range==='self'?a.range.units!=='self':a.range.units!=='ft' || Number(a.range.value)!==p.range) ||
      !matchesPrimary(a,p,id) ||
      s.activities.size!==1+(p.other?.length??0)+Number(!!p.alternate) || p.other?.some((_,n)=>!otherBranch(i,id,p,n))) return;
  const links=[...a.effects??[]],link=links[0];
  if (p.whirl) {
    const e=i.effects.get('6DdazXa85blLr045');
    if (links.length || i.effects.size!==1 || effectTag(e)!=='ae6f2680' ||
        inertTag(JSON.stringify(e.flags))!=='57bc9371' || ctx.game.modules.get('ActiveAuras')?.active ||
        ctx.game.modules.get('itemacro')?.active) return;
  } else if (!p.pyro && (p.effect ? links.length!==1 || link.onSave || link.level?.min || link.level?.max ||
      i.effects.size!==(p.extra?2:1) || effectTag(i.effects.get(link._id))!==p.effect ||
      p.extra && ![...i.effects.values()].some(e=>effectTag(e)===p.extra) : links.length || i.effects.size)) return;
  const path='system.activities.'+a.id+'.',kind=p.normalized??(p.kind==='wall'?'line':p.height?'cylinder':p.kind);
  const patch={'flags.-=midi-qol':null,'flags.-=midiProperties':null,'flags.-=dae':null,effects:[],[path+'effects']:[],
    [path+'target']:{override:true,template:{type:kind,units:'ft',count:'1',size:String(p.size),
      width:p.width?String(p.width):'',height:p.height?String(p.height):''},affects:{type:'creature',count:''}}};
  for (const key of p.other??[]) patch['system.activities.-='+key]=null;
  if (p.alternate) patch['system.activities.-='+(a.id===direct?p.alternate:direct)]=null;
  if (p.instant && p.minutes) patch[path+'duration']={override:true,value:String(p.minutes),units:'minute',concentration:true};
  if (p.selfRange || p.sightRange) patch[path+'range']={override:true,units:'ft',value:String(p.range)};
  if (p.brew) patch[path+'range']={override:true,units:'self',value:''};
  if (p.save) {
    patch[path+'type']='save';
    patch[path+'save']={ability:[p.save],dc:{calculation:'spellcasting',formula:''}};
    const [number,denomination,type,scale]=p.dice??[];
    patch[path+'damage']={onSave:p.none?'none':'half',parts:p.dice?[{number,denomination,types:[type],bonus:'',
      scaling:{mode:scale?'whole':'',number:scale??null,formula:''}}]:[]};
  }
  const copy=i.clone(patch,{keepId:true}),b=copy.system.activities.get(a.id);
  if (!b || b.item!==copy || b.actor!==a.actor || copy.system.activities.size!==1 || copy.effects.size ||
      b.effects?.length || isScripted(copy,b) || (p.save?!saveMatches(b,p.save):b.type!==(p.heal?'heal':'utility')) ||
      !diceMatch(b,p.dice) || b.range.units!==(p.range==='self' || p.brew?'self':'ft') ||
      p.range!=='self' && !p.brew && Number(b.range.value)!==p.range || b.target.template.type!==kind ||
      Number(b.target.template.size)!==p.size) return;
  return b;
}
