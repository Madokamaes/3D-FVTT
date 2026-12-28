import { reviewed, cleanActivity } from './abilities/authored-activity.js';
import { isScripted } from './combat-compat.js';

// All catalog fields below describe the *old* activity. The cast duration,
// concentration and choice presented to the GM follow the corresponding
// spell text. Never run a linked effect or an old Midi roll.
const self={kind:'utility',range:'self',target:'self',time:['minute',1]};
const touch={kind:'utility',range:'touch',count:1};
const empty='d08749ad';
const skills={acr:'体操',ani:'驯兽',arc:'奥秘',ath:'运动',dec:'欺瞒',his:'历史',ins:'洞悉',itm:'威吓',
  inv:'调查',med:'医药',nat:'自然',prc:'察觉',prf:'表演',per:'游说',rel:'宗教',slt:'巧手',ste:'隐匿',sur:'生存'};
const profiles={
  'alter-self':{...self,level:2,school:'trs',focus:true,time:['hour',1],title:'变身术 · 水生适应',
    effects:['04d0df84']},
  'gaseous-form':{...touch,level:3,school:'trs',focus:true,time:['hour',1],title:'气化形体'},
  'feign-death':{...touch,count:undefined,level:3,school:'nec',time:['hour',1],effects:['9c3cbe9d'],title:'假死术'},
  'pass-without-trace':{...self,target:'',level:2,school:'abj',area:['radius',30,0],time:['hour',1],focus:true,
    multi:true,effects:['84f00c4e'],title:'行动无踪'},
  glibness:{...self,level:8,school:'trs',time:['hour',1],effects:['5ddbeecd'],title:'花言巧语'},
  'water-walk':{kind:'utility',range:30,count:10,level:3,school:'trs',time:['hour',1],multi:true,limit:()=>10,
    title:'水上行走',variants:{surface:'水面行走',submerged:'水下目标 · 由 GM 核对上浮高度'}},
  contingency:{...self,level:6,school:'evo',time:['day',10],action:'minute',actionValue:10,
    effects:[empty],title:'触发术'},
  'draconic-transformation':{...self,level:7,school:'trs',book:'FTD',action:'bonus',focus:true,
    effects:['04346024'],title:'龙形变化'},
  'dragons-breath':{...touch,level:2,school:'trs',book:'XGE',action:'bonus',focus:true,time:['minute',1],
    variants:{acid:'强酸',cold:'冷冻',fire:'火焰',lightning:'闪电',poison:'毒素'},title:'龙息术'},
  etherealness:{kind:'utility',level:7,school:'trs',range:'self',target:'',time:['hour',8],
    effects:['835f5cb3'],title:'以太化',multi:true,limit:n=>1+(n-7)*3},
  goodberry:{kind:'utility',level:1,school:'trs',range:'touch',target:'',effects:['65094b89'],title:'神莓术'},
  catnap:{kind:'utility',level:3,school:'enc',range:30,count:3,book:'XGE',time:['minute',10],multi:true,
    limit:n=>n,title:'小憩术'},
  'prayer-of-healing':{kind:'heal',level:2,school:'evo',range:30,count:6,action:'minute',actionValue:10,
    healDice:[2,8,'healing',1,'@mod'],useIf:"!['construct', 'undead'].includes(typeOrRace)",title:'治疗祷言'},
  'skill-empowerment':{...touch,level:5,school:'trs',book:'XGE',time:['hour',1],focus:true,variants:skills,title:'技能强化'},
  'fizbans-platinum-shield':{kind:'utility',level:6,school:'abj',book:'FTD',range:60,count:1,time:['minute',1],
    action:'bonus',focus:true,effects:['41d0d435',null],orphan:'1SAsv9Or81yaeXf3',title:'费资本的白金护盾'},
  'primordial-ward':{...self,level:6,school:'abj',book:'XGE',focus:true,effects:['54f7b6ce'],title:'原初守御'},
  'gift-of-alacrity':{...touch,level:1,school:'div',book:'EGW',action:'minute',time:['hour',8],
    effects:['3285360c'],title:'先攻恩赐'},
  'fortunes-favor':{kind:'utility',level:2,school:'div',book:'EGW',action:'minute',time:['hour',1],range:60,count:1,
    utilityRoll:'1d20',effects:['e4b625a4'],title:'命运宠儿',multi:true,limit:n=>n-1},
  'mirror-image':{...self,level:2,school:'ill',utilityRoll:'1d20',effects:[empty],title:'镜影术'},
  blink:{...self,level:3,school:'trs',utilityRoll:'1d20',title:'闪现术'},
  'expeditious-retreat':{...self,level:1,school:'trs',action:'bonus',focus:true,time:['minute',10],
    effects:[empty],title:'脚底抹油'},
  'kinetic-jaunt':{...self,level:2,school:'trs',action:'bonus',focus:true,book:'SCC',
    options:{lZWkUzZnN8JTqkDT:'dd579198'},transfer:'lZWkUzZnN8JTqkDT',title:'动力短行'},
  'fire-shield':{...self,kind:'damage',level:4,school:'evo',time:['minute',10],dice:[[2,8,'fire']],
    title:'火焰护盾',variants:{warm:'温暖 · 抗冷冻、反击火焰',chill:'冻寒 · 抗火焰、反击冷冻'}},
  'shadow-of-moil':{...self,kind:'damage',level:4,school:'nec',book:'XGE',focus:true,
    dice:[[2,8,'necrotic']],macro:['[isHit]ItemMacro'],title:'莫伊之影'},
  darkvision:{...touch,level:2,school:'trs',time:['hour',8],focus:true,effects:['9e2d33fb'],title:'黑暗视觉',
    corrected:'此旧卡把黑暗视觉标为专注，按 2014 版持续八小时且无须专注'},
  'holy-aura':{kind:'utility',level:8,school:'abj',range:'self',target:'',area:['radius',30],time:['minute',1],
    focus:true,effects:['902c5b84'],more:[{id:'dnd5eactivity100',kind:'save',save:'con'}],title:'圣洁灵光'},
  enlargereduce:{kind:'save',level:2,school:'trs',range:30,count:1,save:'con',time:['minute',1],
    focus:true,effects:['d9c49efb','76442137'],more:[{id:'ql79rR3hWkkDgl46',kind:'utility'}],
    variants:{enlarge:'变巨',reduce:'缩小'},title:'变巨或缩小'},
  regenerate:{...touch,kind:'heal',level:7,school:'trs',time:['hour',1],action:'minute',healDice:[4,8,'healing',null,'15'],
    effects:['055fe974'],more:[{id:'4EXLPKPOSyfup963',auto:true,startHeal:true,healDice:null,effects:[]}],title:'再生术'},
  'heroes-feast':{kind:'utility',level:6,school:'con',range:30,target:'any',count:12,action:'minute',actionValue:10,
    effects:['cb776f4a'],title:'英雄宴'},
  'protection-from-evil-and-good':{...touch,level:1,school:'abj',time:['perm',10],action:'',
    transfer:'xj5ASCD8tUR6K1OG',options:{xj5ASCD8tUR6K1OG:empty},title:'防护善恶',
    corrected:'此旧卡缺少动作且标成永久，按 2014 版用一个动作施放，专注十分钟'}
};

// This importer bundled a natural weapon and an empty cast placeholder.
// Validate both before discarding them for the aquatic adaptation only.
function aquatic(game,a,r) {
  const i=a.item, acts=i.system.activities, attack=acts.get('fG2Mf3c60pWAsvHv'), other=acts.get('HwddqFazoBoknmI2');
  if (a.id!=='HqnKOJ5VL6mvBwc3' || acts.size!==3 || acts.get(a.id)!==a ||
    attack?.type!=='attack' || other?.type!=='cast' || other.spell?.uuid || other.spell?.level ||
    attack.attack?.type?.classification!=='unarmed' || attack.attack?.bonus!=='+1' ||
    attack.range?.units!=='touch' || attack.damage?.parts?.length!==1) return false;
  const part=attack.damage.parts[0];
  if (part.number!==1 || Number(part.denomination)!==6 || part.bonus!=='+1' || part.custom?.enabled ||
    part.scaling?.mode || part.types?.size || part.types?.length) return false;
  for (const x of [attack,other]) if (isScripted(i,x) || x.item!==i || x.isRider || x.dependentOrigin ||
    x.uses?.max || x.uses?.autoDestroy || x.activation?.type!=='action' || x.activation.condition ||
    x.consumption?.targets?.length || x.consumption?.scaling?.allowed || x.effects?.length || x.isOverTimeFlag) return false;
  const copy=i.clone({['system.activities.-='+attack.id]:null,['system.activities.-='+other.id]:null},{keepId:true});
  const action=copy.system.activities.get(a.id);
  return !!action && copy.actor===a.actor && copy.uuid===i.uuid && reviewed({game},action,r);
}
export function buffCard(game,activity) {
  const {item}=activity, s=item.system, id=s.identifier;
  if (!Object.hasOwn(profiles,id)) return;
  const rule=profiles[id], special=id==='protection-from-evil-and-good', dark=id==='darkvision';
  if (id==='alter-self') return aquatic(game,activity,rule)?
    {id,title:rule.title,rounds:1,range:0,self:true,focus:true,buff:true,duration:600}:undefined;
  if (id==='dragons-breath' && !game.modules?.get('itemacro')?.active && !game.modules?.get('item-macro')?.active &&
    !game.modules?.get('warpgate')?.active && !game.modules?.get('advanced-macros')?.active &&
    item.flags?.dae?.macro?.command?.length===1895 && activity.id==='byqHskM2rbIBscCu' &&
    [1,0].some(count=>reviewed({game},activity,{...rule,count:undefined,target:'',area:['cone',15,count],
      effects:['46f215bb'],macro:['[postActiveEffects]ItemMacro','4cd77f85']}))) {
    const copy=cleanActivity(activity);
    if (copy.item.uuid!==item.uuid || !copy.requiresConcentration || copy.item.flags?.dae?.macro?.command) return;
    return {id,title:rule.title,rounds:1,range:5,focus:true,bonus:true,buff:true,duration:10,variants:rule.variants,
      cleanBreath:true,corrected:'选择有嘴的自愿目标和伤害类型。原有活动及创建物品命令不会执行'};
  }
  if (id==='shadow-of-moil' && (game.modules?.get('itemacro')?.active || game.modules?.get('item-macro')?.active) ||
    rule.corrected && (s.properties.has('concentration') || s.source.custom!==(special?'PHB pg. 270':'PHB pg. 230')) ||
    !reviewed({game},activity,rule) && !(id==='pass-without-trace' &&
      reviewed({game},activity,{...rule,area:['radius',30]}))) return;
  if (id==='heroes-feast') return {id,title:rule.title,rounds:100,range:30,meal:true,multi:true};
  if (id==='contingency') return {id,title:rule.title,rounds:100,range:0,self:true,trigger:true,
    corrected:'主 GM 选择受伤触发条件与随因法术，另消耗一个五环以内的环位'};
  if (id==='goodberry') return {id,title:rule.title,rounds:1,range:0,self:true,berries:true,
    corrected:'获得 10 枚神莓，可交给同伴或用动作吃一枚。未使用的神莓在 24 小时后失效'};
  if (id==='prayer-of-healing') return {id,title:rule.title,rounds:100,range:30,prayer:true,multi:true,limit:()=>6};
  return {id,title:rule.title,rounds:rule.action==='minute'?10:1,range:id==='etherealness'?10:
    id==='holy-aura' || id==='pass-without-trace'?30:rule.range==='touch'?5:
    rule.range==='self'?0:rule.range,focus:special || !dark && !!rule.focus,bonus:rule.action==='bonus',buff:true,
    duration:rule.time[1]*(rule.time[0]==='hour'?600:10),self:rule.target==='self',multi:!!rule.multi || id==='holy-aura',
    limit:rule.limit,
    variants:rule.variants,corrected:rule.corrected};
}
