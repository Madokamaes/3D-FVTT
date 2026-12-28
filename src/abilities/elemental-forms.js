import { reviewed, cleanActivity, range, target } from './authored-activity.js';
import { supported } from '../class-smite-cards.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';

const save=(id,area,save,dice,effects=[])=>({id,kind:'save',slot:false,time:['inst'],target:'creature',area,save,dice,effects});
const form=(key,id,effects,area,step,decision,extra={})=>['investiture-of-'+key,{
  level:6,components:'vsc',steps:[[id]],decision,elemental:true,
  source:{book:'XGE',school:'trs',kind:'damage',level:6,range:'self',focus:true,time:['minute',10],target:'self',
    effects,area,more:[step],...extra}}];

export const elementalForms=[
  form('stone','lR5FXgP35pPxQ6Ky',['61bb907a'],['radius',15],
    save('NXdNczElkmoMGfWN',['radius',15,1,5],'dex',[],['291b1745']),
    '仅抵抗非魔法攻击的钝击、穿刺和挥砍。震地限同层地面生物。穿石、地形与挤出请 GM 处理。'),
  form('ice','Jem9RlDyfMpEEUsc',['051fccee'],['sphere',10],
    save('zSfE90Z7M7OJ3UIR',['cone',15,1,5],'con',[[4,6,'cold']],['73b43aa7']),
    '自动处理免疫寒冷、火焰抗性、寒风锥和减速。周围困难地形与冰雪地形例外请 GM 处理。'),
  form('wind','xyDcyhWZkhMRo4fV',['98573355'],null,
    {...save('ywEXMNCFEzybrzbx',['cube',15,1,5],'con',[[2,10,'bludgeoning']]),target:'space',count:1,range:60},
    '飞行速度 60 尺，受到的远程武器攻击有劣势。风暴以指定生物为中心，正中央生物的推动方向请 GM 判断。'),
  form('flame','qehJUZaLxSQ2xW69',['443576a3','321490f8'],['sphere',5],
    save('dnd5eactivity000',['line',15,1,5],'dex',[[4,8,'fire']]),
    '自动处理免疫火焰、寒冷抗性、火线和附近生物灼烧。照明、非标准移动请 GM 核对。',
    {macro:['','afc80a10'],auras:{ICpBGICDvGcK3xtb:'32e5c49b'}}),
  ['ashardalons-stride',{level:3,components:'vsc',steps:[['dnd5eactivity000']],elemental:true,
    source:{book:'FTD',school:'trs',level:3,kind:'utility',action:'bonus',range:'self',focus:true,
      time:['minute',1],target:'self',effects:['a93da7d0']},
    decision:'加速、免借机攻击，按已通过的移动路径灼烧附近生物，含友军。物件、非常规移动由 GM 处理。'}]
];
export function elementalActivity(ctx,a,p) {
  const i=a.item,s=i.system;
  if (s.identifier==='ashardalons-stride' && a.id==='dnd5eactivity000' &&
    reviewed(ctx,a,{book:'FTD',school:'trs',level:3,kind:'damage',action:'bonus',range:'self',
      target:'enemy',count:5,focus:true,dice:[[1,6,'fire',1]]}))
    throw Error('烧灼是阿莎德隆奔行的移动附伤，请施放持续一分钟的本体，勿单独使用烧灼卡');
  if (!supported(ctx) || !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
      i.type!=='spell' || s.method!=='spell' || !s.properties?.has('vocal') || !s.properties.has('somatic') ||
      !s.properties.has('concentration') || s.properties.has('material') || s.materials?.consumed ||
      s.materials?.cost || !reviewed(ctx,a,p.source)) return;
  const t=target('self',0),r=range('self');
  return cleanActivity(a,{type:'utility',target:t,range:r,'-=damage':null},
    {'system.target':t,'system.range':r,'flags.dnd5e.-=riders':null});
}
