import { activeGM } from '../combat-resources.js';
import { feet } from '../basic-attack-rules.js';
import { planSpell } from '../spell-targets.js';
import { spellCost } from '../spell-activity.js';
import { globeBlocks,spellSuppressed } from '../spell-barriers.js';
import { reviewed } from './authored-activity.js';
import { authority,check } from './directed-cards.js';

const rules={
  'plant-growth':{level:3,school:'trs',kind:'utility',range:150,area:['radius',100]},
  snare:{level:1,book:'XGE',school:'abj',action:'minute',time:['hour',8],range:'touch',area:['radius',5],save:'dex'},
  'magic-circle':{level:3,school:'abj',action:'minute',time:['hour',1],range:10,area:['cylinder',10,1,null,5],save:'cha'}
};
const labels={'plant-growth':'植物滋长 · 战斗用法',snare:'圈套术','magic-circle':'防护法阵'};
export const modes={ward:'阻止进入，保护阵内',prison:'阻止离开，保护阵外'};

export function preparedCard(game,a) {
  const s=a?.item?.system,id=s?.identifier;
  if (!Object.hasOwn(rules,id) || !activeGM(game) || a.id!=='dnd5eactivity000' || a.item.type!=='spell' ||
    !reviewed({game},a,{...rules[id],target:''})) return;
  const plant=id==='plant-growth',circle=id==='magic-circle',props=s.properties,m=s.materials;
  if (!props.has('somatic') || props.has('vocal')===(id==='snare') || props.has('material')===plant ||
      props.has('concentration') || !!m?.consumed!==circle || Number(m?.cost)!==(circle?100:0) ||
      !plant && (!Number.isInteger(a.save.dc.value) || a.save.dc.value<1 || a.save.dc.value>60)) return;
  const title=labels[id],range=id==='snare'?5:rules[id].range;
  return {id,title,range,rounds:plant?1:10,self:true,zone:true,prepared:true,private:id==='snare',focus:false,
    points:[{name:title,range}],variants:circle?modes:undefined,
    corrected:plant?'主 GM 标出普通植物，按 5 尺格计费。结束战斗时删除本场生长区域':
      circle?'选择阻止方向及生物类型。原卡提示 100 gp 耗材，按团规不检查、不扣除':
        '主 GM 在触及范围内布下隐蔽圈套。原卡提示 25 尺线绳，按团规不检查、不扣除'};
}

export function preparedPlacement(ctx,turn,card,request,user,prior=false) {
  const a=card.activity,{item}=a,id=card.id,revision=item._stats?.modifiedTime;
  const level=prior?item.system.level:spellCost(a,request.slot,ctx.game).level;
  const f=feet(turn.scene.grid.units),dc=a.save?.dc?.value;
  const spell={id,item,activity:a,scaled:a,cost:{base:item.system.level,level},modern:false,statuses:[],
    shape:{kind:'cylinder',size:rules[id].area[1]/f,height:(id==='magic-circle'?20:1)/f,range:card.range/f},
    when:{zone:true,surface:true,placement:true}};
  const {x,y,elevation}=request.zonePoint??{};
  check([x,y,elevation].every(Number.isFinite),'请选择有效的同层地面');
  const validate=()=>{
    authority(ctx,turn,user);
    check(item===turn.actor.items.get(item.id) && a.actor===turn.actor && a.item===item &&
      revision===item._stats?.modifiedTime && preparedCard(ctx.game,a)?.id===id && a.save?.dc?.value===dc);
    const next=planSpell(ctx,turn,spell,{x,y,elevation,direction:0},{execute:true,user});
    check(!next.reason,next.reason);
    const ground={...next.point,top:next.point.elevation};
    check(!spellSuppressed(next.fields,ground) && !globeBlocks(next,ground),'落点受到反魔法场或法术防护阻挡');
    return next;
  };
  const plan=validate();
  const verify=()=>{
    const fresh=validate();
    check(fresh.point.x===plan.point.x && fresh.point.y===plan.point.y && fresh.point.elevation===plan.point.elevation);
    return fresh;
  };
  return {verify,plan,spell,dc,level,revision};
}
