import { reviewed,cleanActivity,dice } from './authored-activity.js';
import { feet } from '../basic-attack-rules.js';
import { directedSpell } from './directed-cards.js';

const cards={
  tsunami:{level:8,school:'con',range:'any',action:'minute',time:['round',6],focus:true,
    target:'',area:['wall',300],save:'str',dice:[[6,10,'bludgeoning']]},
  symbol:{level:7,school:'abj',range:'touch',action:'minute',time:['perm'],target:'',
    save:'con',dice:[[10,10,'necrotic']]}
};
const labels={death:'死亡',stun:'震慑',pain:'痛苦',fear:'恐惧'};
const condition={stun:'stunned',pain:'incapacitated',fear:'frightened'};
const waves={short:'水墙长 50 尺',medium:'水墙长 150 尺',full:'水墙长 300 尺'};
const spans={short:50,medium:150,full:300};
const check=ok=>{if (!ok) throw Error('长施法区域回执不完整，请 GM 核对');};

export function zoneCard(game,a) {
  const s=a?.item?.system,id=s?.identifier;
  if (!Object.hasOwn(cards,id) || a.item.type!=='spell' || a.id!=='dnd5eactivity000' || !reviewed({game},a,cards[id])) return;
  const wave=id==='tsunami',p=s.properties,m=s.materials;
  if (!p.has('vocal') || !p.has('somatic') || p.has('material')===wave || p.has('concentration')!==wave ||
      !!m?.consumed===wave || Number(m?.cost)!==(wave?0:1000) || !Number.isInteger(a.save?.dc?.value)) return;
  const title=wave?'海啸术':'徽记术',range=wave?0:5;
  return {id,title,rounds:10,duration:wave?6:100,focus:wave,self:true,range,zone:true,
    variants:wave?waves:labels,points:[{name:title,range}],corrected:wave?
      '主 GM 指定正前、后、左或右的空旷平地，水墙垂直于推进方向':
      '主 GM 在触及的固定地面铭刻，触发时使用 GM 私密聊天卡。按团规不检查、不扣除耗材'};
}

// Rebuild the resolution from a live owner and a GM-authored receipt. Never
// feed the minute-long activity back through the one-action cast adapter.
export function longZoneSpell(ctx,turn,a,ref) {
  if (ref.long.id==='illusory-dragon' || ref.long.id==='antipathysympathy') return directedSpell(ctx,turn,a,ref);
  const card=zoneCard(ctx.game,a),{variant,step,drop,dc}=ref.long;
  check(card && a.actor===turn.actor && a.item===turn.actor.items.get(ref.item) && card.id===ref.long.id &&
    Number.isInteger(ref.level) && ref.level>=a.item.system.level && ref.level<=9 &&
    Object.hasOwn(card.variants,variant) && Number.isInteger(dc) && dc>0 && dc<=60);
  const wave=card.focus,death=variant==='death',f=feet(turn.scene.grid.units);
  check(f>0 && (wave?Number.isInteger(step) && step>=0 && step<=5 && [step,Math.max(0,step-1)].includes(drop):
    step===0 && drop===0));
  const shape=wave?{kind:'line',centered:true,wall:true,size:spans[variant]/f,width:50/f,depth:(300-drop*50)/f}:
    {kind:'sphere',size:60/f};
  shape.range=(wave?5000:5)/f;
  const ability=wave?'str':death || variant==='pain'?'con':'wis';
  const onSave=wave && !step || death?'half':'none';
  const scaled=wave && step ? cleanActivity(a,{'damage.parts':[dice(6-step,10,'bludgeoning')],'damage.onSave':'none'}) : a;
  return {id:card.id,item:a.item,activity:a,scaled,cost:{base:a.item.system.level,level:ref.level},
    modern:false,shape,concentration:wave,save:{dc,ability,onSave},damage:wave || death,
    statuses:wave || death?[]:[{status:condition[variant]}],long:ref.long,
    when:{zone:true,surface:true,rounds:card.duration,birth:true,pointFear:variant==='fear',
      ...(wave?{surge:true,ebb:true}:{enter:true,end:true,entryAndEnd:true})}};
}
