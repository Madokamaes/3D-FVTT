import { gameRules } from '../combat-rulings.js';
import { target,range } from './authored-activity.js';

const mark='d08749ad',minute={time:['minute',1],focus:true};
const odd={level:2,school:'ill',range:60,...minute,save:'int',ability:'int',
  more:[{id:'dnd5eactivity000',kind:'summon',profile:'nPGJu3NLeHn6eqjK'}]};
const one=(level,school,range,save,effect,more={})=>({level,school,range,save,
  count:1,effects:effect?[effect]:[],...minute,...more});
const listeners={visible:true,target:{hearing:true},immunity:'charmed',
  split:{level:2,save:'wis',count:64,fixed:true}};
export const constraintProfiles={
  earthbind:{source:one(2,'trs',300,'str','6902a120',{book:'XGE'}),visible:true,statuses:['grounded'],
    help:'力量豁免失败时飞行速度降为零 · 空中目标每轮安全下降 60 尺，落点与楼层由 GM 指定'},
  levitate:{source:one(2,'trs',60,'con',mark,{time:['minute',10]}),visible:true,willing:true,statuses:['levitating'],
    decision:'请确认受术者不超过 500 磅。悬浮时不能正常步行，GM 核对上方空间后按至多 20 尺调整高度；借固定物移动按攀爬处理。'},
  enthrall:{source:one(2,'enc',60,'wis',mark,{focus:false,count:null,onSave:'none'}),...listeners,
    fighting:true,statuses:['distracted'],help:'听众分别豁免 · 交战者优势，免疫魅惑者自动成功 · 观察讲者以外的生物时察觉劣势'},
  'enemies-abound':{source:one(3,'enc',120,'int','84acc97d',{book:'XGE'}),visible:true,statuses:['hostileToAll'],
    immunity:'frightened',damageOnly:true,onDamage:{rider:'hostileToAll',save:'int',label:'敌友难分',success:'恢复辨别能力'},
    decision:'目标免疫恐慌时自动成功。受伤可复判。受术期间按可见且在射程内的目标随机选择，借机攻击须执行，GM 核对。'},
  'phantasmal-force':{source:odd,itemChanges:{'system.ability':''},changes:{target:target()},visible:true,
    statuses:['phantasm'],target:{exclude:['undead','construct'],reason:'构装和亡灵不受幻影之力影响'},
    decision:'按角色施法属性进行智力豁免。仅受术者感知幻象，能用动作尝试调查。每个施法者回合由 GM 确认幻象是否能伤害 5 尺内的目标。'},
  'maximilians-earthen-grasp':{source:one(2,'trs','self','str',null,{book:'XGE',dice:[[2,6,'bludgeoning']]}),
    changes:{range:range(30),'damage.onSave':'none'},visible:true,statuses:['earthGrip'],
    decision:'确认目标相邻地面有可用的 5 尺空位。初次力量豁免失败才受伤并被束缚。挣脱用力量检定。手掌挤压、移位和另抓请 GM 处理。'},
  'resilient-sphere':{source:one(4,'evo',30,'dex','9ed191c9'),willing:true,maxSize:'lg',statuses:['sealed'],
    help:'大型及以下 · 自愿进入或敏捷豁免失败则隔绝内外攻击和法术 · 推球半速与外力搬运由 GM 裁定'}
};

export async function voluntaryTarget(ctx,cast) {
  const e=cast.plan.targets[0];
  if (gameRules(ctx) && e && cast.plan.targets.length===1) return e.token===cast.turn.source?e:undefined;
  if (!e || cast.plan.targets.length!==1 || ctx.offlineCombat===true) throw Error('需 GM 确认单一生物的意愿');
  const result=await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
    window:{title:'GM 核对受术者的意愿'},content:'<p>请确认目标是否愿意接受法术。非自愿目标仍会尝试豁免。</p>',
    buttons:[['save','按通常方式豁免'],['accept','自愿接受'],['cancel','取消施法']].map(([action,label])=>({action,label,callback:()=>action})),
    rejectClose:false});
  if (result==='accept') return e;
  if (result!=='save') throw Error('未确认目标意愿，未扣费');
}
