import { reviewed, cleanActivity, range, target, dice } from './authored-activity.js';
import { constraintProfiles } from './constraint-spells.js';
import { controlProfiles } from './control-spells.js';
import { afflictionProfiles } from './afflictions.js';
import { ongoingProfiles } from './ongoing-spells.js';
import { strikeProfiles } from './strike-profiles.js';

const care=(level,school,value,reach='touch')=>({level,school,kind:'heal',range:reach,value,
  ...reach==='touch'?{count:1}:{target:''}});
const personal={range:'self',target:'self'};
const profiles={
  ...strikeProfiles,
  ...controlProfiles,
  ...constraintProfiles,
  'time-stop':{source:{level:9,school:'trs',kind:'utility',...personal,utilityRoll:'1d4+1'},timeStop:true,targetedEffect:true,
    help:'额外获得 1d4+1 回合 · 影响他人或离开施法处 1000 尺即结束'},
  'reality-break':{source:{level:8,book:'EGW',school:'con',range:60,count:1,time:['minute',1],focus:true,save:'wis',
        macro:['','42d460e5'],effects:['8a33fb4d'],options:{wBvjaodmGEn4HXgL:'3dbf4841',pJlnsN9U7QNOnqHv:'b51baf70',HvIPjZQqS9kbyvQs:'291b1745'}},
    statuses:['shatteredReality'],repeat:true,
    help:'感知失败无法反应，每回合开始掷 d10，结束重试感知豁免。虫洞与暗虚默认 10d12。'},
  'greater-restoration':{source:{level:5,school:'abj',kind:'utility',range:'touch',count:1},
    help:'选择一项可核对的状态、诅咒或上限降低。时光蹂躏须消耗 9 环'},
  'remove-curse':{source:{level:3,school:'abj',kind:'utility',range:'touch',count:1},
    help:'接触并移除目标身上由本模组施加的降咒与脆弱诅咒 · 受诅物品交给 GM'},
  ...afflictionProfiles,
  ...ongoingProfiles,
  'mass-heal':{source:care(9,'evo','700',60),restoration:'pool',allocation:{count:64},
    help:'Shift＋左键加选，最后左键确认 · 60 尺内分配共 700 点 · 目盲与耳聋一并解除'},
  'power-word-heal':{source:care(9,'evo','999'),restoration:'full',
    help:'恢复至生命上限，解除独立魅惑、恐慌、麻痹和震慑 · 是否起身由受术者决定'},
  revivify:{source:care(3,'nec','1'),restoration:'revive',
    help:'接触死亡不超过一分钟的同伴 · GM 核准死亡时间、死因与遗体后，恢复 1 点生命'},
  'spare-the-dying':{source:care(0,'nec'),restoration:'stable',help:'接触零生命的活物 · 稳定伤势，不恢复生命'},
  'meteor-swarm':{source:{level:9,school:'evo',range:'mile',area:['sphere',40],target:'',save:'dex',
    dice:[[20,6,'bludgeoning'],[20,6,'fire']]},changes:{range:range(5280)},visiblePoint:true,
    centers:{limit:4,exact:true},help:'Shift＋左键固定前三个落点，左键投下第四颗流星 · 重叠区域只结算一次'},
  'fire-storm':{source:{level:7,school:'evo',range:150,area:['cube',10,10],contiguous:true,target:'',
    save:'dex',dice:[[7,10,'fire']]},changes:{target:target('',0,{type:'cube',size:'10',count:'1',units:'ft'})},
    centers:{limit:10,join:true},help:'Shift＋左键逐块拼接 10 尺立方体 · 左键完成最后一块，至多十块 · 相邻整面连接'},
  'freezing-sphere':{source:{level:6,school:'evo',range:300,area:['sphere',60],target:'',save:'con',
    dice:[[10,6,'cold',1]],more:[{...personal,id:'fKnpsQHzcZVnNv2N',kind:'utility',area:null,dice:[]}]},
    help:'立即引爆 · 60 尺半径，冻结水域与受困者由 GM 裁定 · 留存球体请用原生角色卡'},
  'steel-wind-strike':{source:{level:5,book:'XGE',school:'con',kind:'attack',range:30,attack:'msak',count:5,
    dice:[[6,10,'force']]},multiple:true,allocation:{count:5},
    help:'Shift＋左键选择至多五名不同目标，各自近战法术攻击 · 结束时的可选传送由 GM 处理'},
  'produce-flame':{source:{level:0,school:'con',kind:'attack',range:30,attack:'rsak',count:1,
    time:['minute',10],dice:[[1,8,'fire',1]]},timing:{rounds:0,initial:true},help:'立即投掷火焰 · 手持照明请用原生角色卡'},
  'conjure-barrage':{source:{level:3,school:'con',range:'self',target:'',area:['cone',60],save:'dex',
    dice:[[3,8,'']]},weaponDie:3,help:'60 尺锥形 · 选择实际投掷的非魔法武器或弹药伤害类型'},
  'conjure-volley':{source:{level:5,school:'con',range:150,target:'',area:['cylinder',40,1,null,5],save:'dex',
    dice:[[8,8,'']]},weaponDie:8,changes:{target:target('',0,{type:'cylinder',size:'40',height:'20',units:'ft',count:'1'})},
    decision:'旧卡未填写伤害类型和柱高。请确认所选非魔法武器或弹药的伤害类型，按正文使用半径 40 尺、高 20 尺。'},
  'tidal-wave':{source:{level:3,book:'XGE',school:'con',range:120,area:['wall',30,1,null,null,''],target:'',
    effects:['f8a27d92'],save:'dex',dice:[[4,8,'bludgeoning']]},statuses:['prone'],
    changes:{target:target('',0,{type:'cube',size:'30',units:'ft',count:'1'})},box:[30,10,10],
    help:'30 × 10 × 10 尺 · Shift＋滚轮旋转 · 扑灭火焰与自定较小水域由 GM 处理'},
  'negative-energy-flood':{source:{level:5,book:'XGE',school:'nec',range:60,count:1,save:'con',dice:[[5,12,'necrotic']]},
    help:'亡灵不豁免，获得掷值一半的临时生命 · 其他生物受黯蚀伤害，死后转化由 GM 核对'}
};

export const fieldProfiles=profiles;
export function fieldRule(id) {return Object.hasOwn(profiles,id)?profiles[id]:null;}
export function fieldActivity(ctx,a) {
  const rule=fieldRule(a.item.system.identifier);
  if (a.item.system.identifier==='reality-break' && (a.id!=='dnd5eactivity000' ||
      !['vocal','somatic','material','concentration'].every(k=>a.item.system.properties.has(k)) ||
      a.item.system.materials?.consumed || a.item.system.materials?.cost)) return;
  if (rule?.adapt) return rule.adapt(ctx,a);
  if (!rule || !reviewed(ctx,a,rule.source) && !(rule.alternate && reviewed(ctx,a,rule.alternate))) return;
  const patch={...rule.changes};
  if (rule.weaponDie) patch['damage.parts']=[dice(rule.weaponDie,8,'piercing')];
  return cleanActivity(a,patch,rule.itemChanges);
}
