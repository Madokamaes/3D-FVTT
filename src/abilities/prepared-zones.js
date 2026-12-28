import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { authority,check } from './directed-cards.js';
import { seesPoint } from './directed-motion.js';
import { preparedCard,preparedPlacement,modes } from './prepared-cards.js';
import { circleTypes,selectedTypes } from './circle-geometry.js';
import { armSnare } from './snare.js';

const recordKey=id=>id==='snare'?'hidden':id;
const stamped=(turn,id)=>turn.combat.flags?.[ID]?.preparedZones?.[turn.actor.id]?.[recordKey(id)];
const preparing=turn=>[...turn.actor.effects.values()].some(e=>e.flags?.[ID]?.casting?.combat===turn.combat.id);
const drawn=(turn,id)=>id==='magic-circle' && Object.values(turn.combat.flags?.[ID]?.areas??{})
  .some(r=>r.actor===turn.actor.id && r.long?.id===id);
const eligible=(turn,id)=>!stamped(turn,id) && !drawn(turn,id) && !preparing(turn);

function checkFloor(ctx,turn,plan,circle) {
  const {point,grid:g}=plan,{scene}=turn,d=ctx.canvas.dimensions;
  const frame={sceneX:d.sceneX,sceneY:d.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  const nav=readSurfaceNavigation(scene,d,ctx.geometryCache),radius=plan.volume.radius*g.size;
  const start={x:point.x,y:point.y,z:point.elevation+.02*g.distance};
  for (let n=0;n<16;n++) {
    const x=point.x+radius*Math.cos(n*Math.PI/8),y=point.y+radius*Math.sin(n*Math.PI/8);
    const h=spellFloor(nav,frame,{x,y,elevation:point.elevation});
    check(x>=d.sceneX && y>=d.sceneY && x<d.sceneX+d.sceneWidth && y<d.sceneY+d.sceneHeight &&
      Number.isFinite(h) && Math.abs(h-point.elevation)<.02*g.distance &&
      !plan.collision(start,{x,y,z:start.z}),'请指定完整、无隔墙的同层平面');
  }
  if (circle) check(seesPoint(ctx,turn.source,point),'施法者必须能看见法阵的位置');
}

async function confirmSetup(card,variant,prior,max,dc) {
  const circle=card.id==='magic-circle';
  const renew=prior?'<p>只登记已施法一分钟、已实际消耗动作和法术位、仍在生效的原有场地。每名施法者每种法术每场战斗限登记一次。本次不再扣费。</p>'+
    '<label>剩余轮数（至多 '+max+' 轮）<input name="remaining" type="number" min="1" max="'+max+'" step="1" required></label>':'';
  const detail=circle?'<p>半径 10 尺，按正文使用 20 尺高度。'+modes[variant]+'。勾选一种或多种生物。</p>'+
    Object.entries(circleTypes).map(([type,name])=>'<label><input type="checkbox" name="'+type+'">'+name+'</label>').join(''):
    '<p>半径 5 尺，私密布设。触发前仅原主 GM 可见位置。请确认可以悬吊 3 尺。跨场景或更换 GM 需手动接管。</p>';
  return globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:(prior?'主 GM 登记既有场地 · ':'完成施法 · ')+card.title},rejectClose:false,
    content:renew+detail+'<p>请确认有效地面、DC '+dc+' 及当前战斗时限。'+
      (circle?'原卡提示 100 gp 耗材。':'原卡正文提示 25 尺线绳。')+'按团规不检查、不扣除耗材和金钱。</p>',
    ok:{label:prior?'确认此前施法记录':'确认并完成施法',callback:(_,b)=>({
      rounds:prior?b.form.elements.remaining.valueAsNumber:max,
      types:circle?Object.keys(circleTypes).filter(k=>b.form.elements[k].checked):[]
    })}
  });
}

export function planPrepared(ctx,turn,card,request,user,prior=false) {
  const {id}=card,circle=id==='magic-circle',variant=request.variant;
  check(circle?Object.hasOwn(modes,variant):id==='snare');
  const {spell,plan,dc,level,revision,verify:source}=preparedPlacement(ctx,turn,card,request,user,prior);
  const max=circle?600*(level-2):4800;
  let decision;
  const verify=()=>{
    check(!prior || eligible(turn,id),'该施法者已有本场记录或正在施法');
    checkFloor(ctx,turn,source(),circle);
    check(Number.isInteger(decision?.rounds) && decision.rounds>=1 && decision.rounds<=max &&
      (!circle || selectedTypes(decision.types)),'请确认生物种类与有效轮数');
  };
  checkFloor(ctx,turn,plan,circle);
  return {verify,async approve() {
    decision=await confirmSetup(card,variant,prior,max,dc);
    if (!decision || !Number.isInteger(decision.rounds) || decision.rounds<1 || decision.rounds>max ||
        circle && !selectedTypes(decision.types)) return false;
    verify();return true;
  },async run(env,cast,guard,result) {
    guard();verify();
    check(prior || cast.spell.item===spell.item && cast.spell.cost.level===level);
    const {types,rounds}=decision,{combat}=turn;
    if (!stamped(turn,id)) {
      await combat.setFlag(ID,'preparedZones.'+turn.actor.id+'.'+recordKey(id),cast.id);
      guard();authority(ctx,turn,user);
      check(stamped(turn,id)===cast.id);
    }
    if (circle) {
      spell.long={id,dc,variant,types};
      spell.when.rounds=rounds;
      await env.areas.create({...cast,spell,plan},guard);
      result.audit.push(modes[variant]+' · '+types.map(k=>circleTypes[k]).join('、')+' · '+rounds+' 轮');
    } else {
      await armSnare(env,{turn,user,id:cast.id,spell,point:plan.point,dc,rounds,revision},guard);
      result.audit.push('圈套已布设，位置见主 GM 私密记录');
    }
    if (prior) result.audit.push('主 GM 已确认原施法记录，未重复扣除动作与法术位');
    return result;
  }};
}

export function priorActions(ctx,turn) {
  if (preparing(turn)) return [];
  const result=[],seen=new Set();
  for (const item of turn.actor.items.values()) {
    const id=item.system.identifier;
    if (!['magic-circle','snare'].includes(id) || seen.has(id) || !eligible(turn,id)) continue;
    const a=item.system.activities.get('dnd5eactivity000'),card=preparedCard(ctx.game,a);
    if (!card || !a.canUse || a.visible===false) continue;
    seen.add(id);
    for (const variant of card.variants?Object.keys(card.variants):['snare']) {
      result.push({key:'confirm-prepared-'+variant,item,price:'free',target:'self',
        title:'GM 登记既有'+card.title+(card.variants?' · '+modes[variant]:''),
        detail:'仅登记既有且已扣费的法术。新施法请选择十轮施法入口。',
        long:{directed:true,follow:true,prior:true,private:card.private,variant,card:{...card,activity:a},points:card.points}});
    }
  }
  return result;
}

export function followPrior(ctx,turn,action,target,request,user) {
  authority(ctx,turn,user);
  const {card,variant}=action.long;
  check(target===turn.source && eligible(turn,card.id));
  const plan=planPrepared(ctx,turn,card,{variant,zonePoint:request.points?.[0]},user,true);
  return {action,target,patch:{},async run(env,guard) {
    guard();const result={hits:[],rolls:[],audit:[]};
    if (!await plan.approve()) {
      action.long.private=true;
      action.title='已取消场地登记';
      return result;
    }
    guard();return plan.run(env,{id:env.newId(),turn},guard,result);
  }};
}
