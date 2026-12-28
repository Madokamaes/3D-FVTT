import { feet } from '../basic-attack-rules.js';

// Only authored changes are applied. The old ActiveEffect is an identity
// check, never a list of changes to execute on the recipient.
const touch={utility:true,range:'touch',unit:'hour',duration:1};
const self={...touch,range:'self'};
const physical=['piercing','slashing','bludgeoning'];
const damage=['acid','cold','fire','force','lightning','necrotic','poison','psychic','radiant','thunder',...physical];
const add=(field,value)=>({key:'system.traits.'+field,mode:2,value});
const floor=(field,value)=>({key:'system.attributes.'+field,mode:4,value:String(value)});
function sense(key,distance) {
  return actor=>[floor('senses.'+key,distance/feet(actor.system.attributes.senses?.units||'ft'))];
}

export const wards={
  sanctuary:{utility:true,range:30,unit:'minute',duration:1,activation:'bonus',title:'庇护术',level:1,school:'abj',effect:'06b28db7',
    decision:'指定目标的攻击或有害法术需先通过感知豁免，失败按放弃该次攻击或该目标处理。需要改选目标请使用角色卡。范围伤害不受影响。',
    detail:'攻击或施放影响敌人的法术解除庇护'},
  blur:{...self,title:'朦胧术',level:2,school:'ill',unit:'minute',focus:true,effect:'b842798e',
    detail:'攻击者劣势，射程内的盲视与真实视觉除外'},
  'see-invisibility':{...self,title:'识破隐形',level:2,school:'div',
    detail:'已可见棋子之间忽略隐形修正，乙太位面由 GM 判定'},
  'true-seeing':{...touch,title:'真知术',level:6,school:'div',effect:'dccc15e2',changes:sense('truesight',120),
    detail:'真实视觉 120 尺，幻象与位面由 GM 判定'},
  darkvision:{...touch,title:'黑暗视觉',level:2,school:'trs',duration:8,effect:'9e2d33fb',changes:sense('darkvision',60),
    detail:'原生黑暗视觉至少 60 尺，不改棋子视野配置'},
  'spider-climb':{...touch,title:'蛛行术',level:2,school:'trs',focus:true,effect:'0fb503cf',
    changes:actor=>[floor('movement.climb',actor.system.attributes.movement.walk)],
    detail:'攀爬速度按施法时步行速度计算，倒悬及墙面路径由 GM 判定'},
  'mind-blank':{...touch,title:'心灵屏障',level:8,school:'abj',duration:24,effect:'784c9da1',
    changes:()=>[add('di.value','psychic'),add('ci.value','charmed')],
    detail:'免疫心灵伤害与魅惑，读心与预言由 GM 判定'},
  invulnerability:{...self,book:'XGE',title:'无敌术',level:9,school:'abj',unit:'minute',duration:10,focus:true,effect:'45a3a4cd',
    changes:()=>damage.map(type=>add('di.value',type)),detail:'免疫全部十三种标准伤害'},
  stoneskin:{...touch,title:'石肤术',level:4,school:'abj',focus:true,effect:'0b2c1224',
    changes:()=>[...physical.map(type=>add('dr.value',type)),add('dr.bypasses','mgc')],
    detail:'抵抗非魔法钝击、穿刺和挥砍伤害'}
};
export const ward=id=>Object.hasOwn(wards,id)?wards[id]:null;

export function wardReason(id,actor) {
  const {attributes,traits}=actor.system;
  // dnd5e stores one bypass set per resistance category. Merging two
  // incompatible bypasses would silently weaken an existing resistance.
  if (id==='stoneskin' && (!traits.dr?.bypasses?.has ||
      [...traits.dr.bypasses].some(k=>k!=='mgc') ||
      !traits.dr.bypasses.has('mgc') && physical.some(k=>traits.dr.value.has(k))))
    return '已有物理抗性或穿透条件，请 GM 分别核对石肤术';
  if (id==='invulnerability' && traits.di?.bypasses?.size) return '请 GM 核对原有免疫穿透条件';
  if (id==='spider-climb' && !(attributes.movement?.walk>0)) return '无法确认步行速度';
  if (['true-seeing','darkvision'].includes(id) && (!attributes.senses || !(feet(attributes.senses.units||'ft')>0)))
    return '无法核对原生感官及距离单位';
}

export function wardApplied(changes,actor) {
  return changes.every(({key,mode,value})=>{
    const field=key.split('.').reduce((o,k)=>o?.[k],actor);
    return mode===2?field?.has?.(value):field>=Number(value);
  });
}

export function specialSight(actor,distance) {
  const senses=actor?.system?.attributes?.senses;
  if (!senses || !Number.isFinite(distance)) return false;
  const unit=feet(senses.units||'ft');
  return ['blindsight','truesight'].some(key=>senses[key]>0 && senses[key]*unit>=distance);
}

export const protectionRules={
  ...wards,
  'protection-from-energy':{title:'防护能量伤害',level:3,focus:true},
  'protection-from-poison':{title:'防护毒素',level:2},
  'mage-armor':{title:'法师护甲',level:1},
  'freedom-of-movement':{title:'行动自如',level:4},
  'warding-bond':{title:'守护之链',level:2},
  barkskin:{title:'树肤术',level:2,focus:true}
};
export const protectionKeys=Object.keys(protectionRules);
