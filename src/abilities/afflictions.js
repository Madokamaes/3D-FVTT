import { target } from './authored-activity.js';

// Independent of the UI and the damage roller. A source profile identifies
// what the old card actually contains. The other fields describe when an
// effect starts, which roll can remove it and what to do at combat end.
const instant=rounds=>({rounds,initial:true,instant:true});
const one=(level,school,range,save,effects,extra={})=>({level,school,range,save,effects,count:1,...extra});
const minute={time:['minute',1],focus:true};
const maxHP='system.attributes.hp.tempmax';
const move=mode=>'system.attributes.movement.'+mode;
const effect=(key,mode,value,priority=50)=>({key,mode,value:String(value),priority});
export const afflictionProfiles={
  'divine-word':{source:one(7,'evo',30,'cha',['0ebbe8d4','ebc8395d'],{action:'bonus',count:null}),
    visible:true,target:{hearing:true},split:{level:7,save:'cha',count:64,fixed:true},
    statuses:['deafened','blinded','stunned'],timing:instant(600),
    thresholds:[{hp:20,branch:'kill'},{hp:30,branch:'stun',rounds:600,count:3},
      {hp:40,branch:'blind',rounds:100,count:2},{hp:50,branch:'deafen',rounds:10,count:1}],
    help:'Shift＋左键指定听得到的目标 · 魅力豁免失败按当前生命分别结算 · 异界遣返请 GM 裁定'},
  harm:{source:one(6,'nec',60,'con',['d08749ad'],{dice:[[14,6,'necrotic']]}),
    visible:true,statuses:['diseased'],timing:instant(600),minimumHP:1,
    help:'伤害至少保留 1 点生命 · 体质豁免失败按实受伤害降低生命上限，可提前治疗疾病'},
  feeblemind:{source:one(8,'enc',150,'int',['64238570'],{dice:[[4,6,'psychic']]}),
    visible:true,statuses:['feeblemind'],timing:instant(432000),fullDamage:true,
    help:'4d6 心灵伤害 · 智力豁免失败使智力和魅力降至 1，不能施法或激活魔法物品 · 每 30 天复判由 GM 处理'},
  'time-ravage':{source:one(9,'nec',90,'con',['319bda37'],{book:'EGW',target:'',count:null,dice:[[12,10,'necrotic']]}),
    changes:{target:target()},statuses:['aged'],timing:instant(432000),
    help:'体质豁免失败会衰老，步速减半且攻击、检定和豁免劣势 · 30 天寿命与老死由 GM 跟踪'},
  'irresistible-dance':{source:one(6,'enc',30,'wis',['fa82e290'],minute),visible:true,
    statuses:['dancing'],saveLater:true,
    help:'魅惑免疫者不受影响 · 原地跳舞，攻击和敏捷豁免劣势，受到攻击时对方优势 · 用动作进行感知豁免'},
  'power-word-pain':{source:one(7,'enc',60,'con',['4ad70288'],{book:'XGE',
    condition:'attributes.hp.value <= 100 && !(traits.ci.value.has("charmed"))'}),
    visible:true,statuses:['pain'],saveLater:true,timing:{initial:true,untilSave:true},
    help:'100 点生命以内且不免疫魅惑 · 施法前体质豁免，失败浪费法术 · 回合末豁免成功解除'},
  maze:{source:one(8,'con',60,null,['bf99323c'],{kind:'utility',time:['minute',10],focus:true}),
    visible:true,statuses:['maze'],targetedEffect:true,
    help:'直接暂离 · 受术者可用动作尝试 DC 20 智力检定逃离 · 回到原位，如原位被占由 GM 指定落点'}
};

export const afflictions={
  starlight:{name:'众星冠冕 · 环绕星光',changes:()=>[]},
  earthGrip:{name:'大地之攫 · 束缚',status:'restrained',escape:{title:'挣脱土手',check:'str',detail:'用力量检定挣脱土手'},changes:()=>[]},
  grounded:{name:'缚地术 · 飞行速度为零',changes:()=>[effect(move('fly'),5,0,100)]},
  seared:{name:'灼热金属 · 攻击和属性检定劣势',changes:()=>[]},
  levitating:{name:'浮空术 · 悬浮',changes:()=>['walk','swim','burrow'].map(k=>effect(move(k),5,0,100))},
  sealed:{name:'弹力法球 · 隔绝球内外',changes:()=>[]},
  distracted:{name:'注目术 · 察觉其他生物劣势',changes:()=>[]},
  hostileToAll:{name:'敌友难分 · 随机选取可见目标',changes:()=>[]},
  phantasm:{name:'幻影之力 · 可用动作调查',escape:{title:'调查幻象',check:'int',skill:'inv',detail:'用智力（调查）检定识破幻象'},changes:()=>[]},
  diseased:{name:'重伤术 · 疾病',outlasts:true,changes:({loss})=>[effect(maxHP,2,-loss,20)]},
  feeblemind:{name:'弱智术 · 智力和魅力降至 1',outlasts:true,permanent:true,
    changes:()=>['int','cha'].map(k=>effect('system.abilities.'+k+'.value',5,1,100))},
  aged:{name:'时光蹂躏 · 衰老',outlasts:true,permanent:true,changes:()=>[effect(move('walk'),1,.5,50)]},
  dancing:{name:'奥图迷舞 · 原地跳舞',charm:true,escape:{title:'挣脱迷舞',save:'wis'},
    changes:()=>['walk','swim','fly','climb','burrow'].map(k=>effect(move(k),5,0,100))},
  maze:{name:'迷宫术 · 暂离战场',escape:{title:'逃出迷宫',check:'int',dc:20},banish:true,
    changes:()=>['walk','swim','fly','climb','burrow'].map(k=>effect(move(k),5,0,100))},
  pain:{name:'律令痛苦 · 剧痛',charm:true,threshold:100,
    changes:({feet})=>['walk','swim','fly','climb','burrow'].map(k=>effect(move(k),3,10/feet,100))}
};
export const affliction=k=>Object.hasOwn(afflictions,k)?afflictions[k]:null;
export function afflictionData(rule,info,actor,unit,entry,spell) {
  const hp=actor.system.attributes.hp, q=rule.escape;
  if (rule.charm && actor.system.traits?.ci?.value?.has('charmed') || rule.threshold && hp.value>rule.threshold) return;
  const loss=info.diseased?Math.min((hp.effectiveMax??hp.max)-1,entry.ceilingLoss):0;
  if (info.diseased && (!Number.isSafeInteger(loss) || loss<1)) return;
  if (rule.banish) {info.banished=true; info.noReactions=true;}
  if (q) info.dc=q.dc??(spell.save??spell.recovery)?.dc;
  if (rule.outlasts) info.outlasts=true;
  return {...(rule.status?{statuses:[rule.status]}:{}),name:rule.name+(loss?' · 生命上限 −'+loss:''),changes:rule.changes({feet:unit,loss})};
}
