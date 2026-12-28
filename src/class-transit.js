import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { reviewed } from './abilities/authored-activity.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { obscured, poseStamp } from './basic-attack.js';
import { checkFear, position } from './combat-reach.js';
import { pointDistance } from './continuous-range.js';
import { landingPosition, landingTurn } from './native-point-targeting.js';
import { validateMistyStepDestination } from './misty-step.js';
import { readTokenMovementBudget } from './movement-budget.js';
import { cageTransit } from './abilities/forcecage.js';
import { grantTrait } from './class-features.js';

const cards={
  'tree-stride':{level:5,range:'self',target:'self',time:['minute',1],focus:true,effects:['d08749ad'],title:'树行术'},
  'arcane-gate':{level:6,range:500,target:'space',count:2,area:['wall',5,2,1,10],time:['minute',10],focus:true,title:'奥术门',
    points:[{name:'近端传送门',range:10},{name:'远端传送门',range:500}]},
  gate:{level:9,range:60,target:'space',count:20,time:['minute',1],focus:true,title:'异界之门',
    points:[{name:'异界之门',range:60}],variants:{5:'直径 5 尺',10:'直径 10 尺',15:'直径 15 尺',20:'直径 20 尺'}},
  'plane-shift':{kind:'save',save:'cha',level:7,range:'touch',count:8,title:'位面转移'}
};
const sources=new Map();
const check=(ok,why='请主 GM 核对传送权限、专注和落点')=>{if (!ok) throw Error(why);};
const center=doc=>({...doc.getCenterPoint(),elevation:doc.elevation});
const distance=(scene,p,q)=>pointDistance(p,q,scene.grid)*feet(scene.grid.units);
const ask=(title,text)=>globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window:{title},content:'<p>'+text+'</p>',defaultYes:false,rejectClose:false});
const directions=(d,title)=>globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
  window:{title},rejectClose:false,
  content:'<p>按二维地图向右为 0°，顺时针增大。请核对地面、净空与正面。当前场景公开显示圆形门位，遮挡与通行由 GM 判断。</p>'+
    d.map((v,i)=>'<label>'+(i?'远端':'近端')+'正面 <input name="side'+i+'" type="number" value="'+v+'" min="0" max="359" step="1"></label>').join(''),
  ok:{label:'确认朝向',callback:(_,b)=>d.map((_,i)=>b.form.elements['side'+i].valueAsNumber)}});
const angles=d=>Array.isArray(d) && d.length===2 && d.every(n=>Number.isInteger(n) && n>=0 && n<360);

export function transitCard(game,a) {
  const id=a.item.system.identifier;
  if (!Object.hasOwn(cards,id) || !activeGM(game)) return;
  const c=cards[id], plane=id==='plane-shift';
  if (!reviewed({game},a,{school:'con',kind:'utility',...c})) return;
  return {id,title:c.title,rounds:1,range:plane?5:0,duration:c.time?.[1]*10,transit:true,self:!plane,multi:plane,
    focus:c.focus,points:c.points,variants:c.variants,limit:plane?()=>9:undefined,
    corrected:plane?'主 GM 核实牵手的施法者与自愿同伴。仅标记本战离场，敌对分支用原生角色卡':
      id==='tree-stride'?'每轮一次，由 GM 核对活树、体型、同种、入口和可见出口':'主 GM 指定空地并核对朝向，跨位面由 GM 裁定'};
}

function authority(ctx,turn,user) {
  const {game,canvas}=ctx, doc=turn.source.document;
  check(game.user===user && activeGM(game) && !game.paused && !ctx.gmVisionPreview && game.socket.connected &&
    game.combat===turn.combat && turn.scene===canvas.scene && !ctx.geometryCache?.invalid &&
    canvas.tokens.get(doc.id)===turn.source && doc.actor===turn.actor && !doc.hidden && !doc.isSecret &&
    !spellRestriction(turn.actor,turn.combat,'sealed') && !spellRestriction(turn.actor,turn.combat,'banished') &&
    ['auto','confirm'].includes(game.settings.get(ID,'spatialSpells')));
}
// Use the same visibility, prepared footprint, scene bounds, public surface
// and occupancy checks as a normal native displacement. No force option.
function location(ctx,turn,p,spec) {
  const doc=turn.source.document;
  check(ctx.allowMovement && Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.elevation));
  const ticket={token:doc,actor:turn.actor,scene:turn.scene,user:ctx.game.user.id,combat:landingTurn(ctx.game),
    origin:landingPosition(doc),rule:{name:spec.name,feet:spec.range,meters:spec.range*.3}};
  const dest=validateMistyStepDestination(ctx,ticket,p,ctx.CONFIG??globalThis.CONFIG);
  const at={...doc.getCenterPoint(dest),elevation:dest.elevation};
  check(!obscured(turn.scene,center(doc),turn.actor.statuses) && !obscured(turn.scene,at),'传送位置被遮蔽');
  return {at,dest};
}
const present=(ctx,r)=>activeGM(ctx.game) && r.gm===ctx.game.user && r.scene===ctx.canvas.scene &&
  r.combat===ctx.game.combat && r.actor.concentration.effects.has(r.focus) && !r.focus.disabled && !r.focus.isSuppressed &&
  r.actor.items.get(r.item.id)===r.item && r.item._stats?.modifiedTime===r.revision &&
  r.actor.effects.get(r.effect.id)===r.effect && !r.effect.disabled && !r.effect.isSuppressed &&
  r.combat.round<r.end && ctx.game.time.worldTime<r.until;
const currentMarker=(r,d,i)=>r.scene.templates.get(d.id)===d && d.flags?.[ID]?.portal===r.cast &&
  d.x===r.points[i].x && d.y===r.points[i].y && d.elevation===r.points[i].elevation &&
  d.distance===r.radius && d.t==='circle' && d.direction===r.directions[i];

async function depart(turn,token,item,cast,guard) {
  const actor=token.document.actor;
  guard();
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'已前往异位面 · 回归请 GM 移除此效果',
    img:item.img,origin:item.uuid,transfer:false,disabled:false,statuses:[],changes:[],
    flags:{[ID]:{planarExit:{combat:turn.combat.id,cast}}}}]);
  guard();check(e && actor.effects.get(e.id)===e && spellRestriction(actor,turn.combat,'banished'));
  return {token,row:{effects:['已在本战离场，实际目的地由 GM 处理']}};
}
export function planTransit(ctx,turn,card,request,user,entries) {
  const {game}=ctx,{scene,actor,combat}=turn,plane=card.id==='plane-shift',tree=card.id==='tree-stride';
  const verify=()=>{
    authority(ctx,turn,user);
    if (plane) {
      check(entries.some(t=>t.token===turn.source),'须选施法者本人以及至多八名可触及的自愿同伴');
      for (const t of entries) check(!incapacitated(t.a.statuses),'请确认同行意愿');
    }
    if (!card.points) return [];
    check(Array.isArray(request.points) && request.points.length===card.points.length,'请先点选开门位置');
    const points=card.points.map((spec,i)=>location(ctx,turn,request.points[i],spec).at);
    check(points.length===1 || distance(scene,...points)>0,'必须指定两个不同位置');
    return points;
  };
  const points=verify();
  let facing=points.map(()=>0);
  const approve=async()=>{
    if (points.length===2) {
      const result=await directions(facing,card.title);
      if (!angles(result)) return false;
      facing=result;return true;
    }
    return ask(card.title,plane?'请核实目标自愿并牵手成圈、传送限制和目的位面。本场只标记离场，不改其他场景。按团规不检查或扣除材料与金钱。':
    tree?'请确认树种与环境适用。每轮一次，按进出各五尺记录移动。':
    '请核对地面、开口净空、正面朝向和跨位面许可。会创建当前场景的公开圆形门位标记，真实朝向和视线由 GM 处理。按团规不检查或扣除材料与金钱。');
  };
  return {verify,approve,async run(env,cast,guard,result) {
    const {item}=cast.spell;
    guard();verify();
    if (plane) {
      for (const t of entries) result.hits.push(await depart(turn,t.token,item,cast.id,guard));
      return result;
    }
    const effect=await grantTrait(turn,actor,card.id,card.title,{item,focus:cast.focus,rounds:card.duration,
      data:{cast:cast.id,item:item.id}},guard);
    const radius=(card.id==='gate'?Number(cast.variant)/2:5)/feet(scene.grid.units);
    const r={actor,scene,combat,gm:game.user,cast:cast.id,card,item,revision:item._stats?.modifiedTime,
      effect,focus:cast.focus,end:combat.round+card.duration,until:game.time.worldTime+6*card.duration,
      points,radius,markers:[],directions:facing};
    check(present(ctx,r));sources.set(effect,r);
    if (!tree) {
      r.markers=await scene.createEmbeddedDocuments('MeasuredTemplate',points.map((p,i)=>({t:'circle',...p,
        distance:radius,direction:facing[i],fillColor:'#8574e5',borderColor:'#bfebfe',flags:{[ID]:{portal:cast.id}}})));
      guard();check(present(ctx,r) && r.markers.length===points.length && r.markers.every((d,i)=>currentMarker(r,d,i)));
    }
    result.audit.push(tree?'树行术已生效，选择树行出口以移动':'已确认 '+points.length+' 处门位，须由 GM 核实正面通行');
    return result;
  }};
}

export function passageChoices(ctx,turn) {
  if (!activeGM(ctx.game) || !ctx.allowMovement) return [];
  const choices=[];
  for (const r of sources.values()) {
    if (!present(ctx,r) || !r.markers.every((d,i)=>currentMarker(r,d,i))) continue;
    const tree=r.card.id==='tree-stride', exit=r.card.id==='gate';
    if (!tree && !exit && r.actor===turn.actor) choices.push({key:'rotate-arcane-gate',receipt:r.effect.id,
      target:'self',price:'bonus',title:'旋转奥术门',disabled:turn.bonus?'附赠动作已用':'',
      detail:'近端 '+r.directions[0]+'°，远端 '+r.directions[1]+'°。可调整一端或两端的方向。',
      long:{follow:true,passage:true,rotate:true,r}});
    const near=tree?-1:r.points.findIndex(p=>distance(turn.scene,p,center(turn.source.document))<=5.0001);
    if (tree?r.actor!==turn.actor || r.used===turn.combat.round:near<0) continue;
    const name=tree?'树行出口':exit?'进入异界之门':'穿过奥术门';
    choices.push({key:'cross-'+r.card.id,receipt:r.effect.id,target:'self',price:'free',title:name,
      detail:'主 GM 确认入口和通行条件 · 花费 '+(tree?10:5)+' 尺移动',
      long:{follow:true,passage:true,r,near,tree,exit,points:exit?undefined:[{name,range:tree?500:510}]}});
  }
  return choices;
}

export function passThrough(ctx,turn,action,target,request,user) {
  const {r,near,tree,exit,points}=action.long, doc=turn.source.document;
  if (action.long.rotate) {
    const verify=()=>{
      authority(ctx,turn,user);
      check(!turn.bonus && r.actor===turn.actor && target===turn.source && present(ctx,r) && sources.get(r.effect)===r &&
        r.markers.length===2 && r.markers.every((d,i)=>currentMarker(r,d,i)) && !incapacitated(turn.actor.statuses));
    };
    verify();
    const patch={};
    return {action,patch,target,async run(env,guard){
      guard();verify();
      const next=await directions(r.directions,action.title);
      guard();verify();
      if (!angles(next) || next.every((angle,i)=>angle===r.directions[i])) return {hits:[],audit:['未变更朝向']};
      patch.bonus=true;
      for (const [i,d] of r.markers.entries()) if (next[i]!==r.directions[i]) {
        await d.update({direction:next[i]});
        guard();
        check(d.direction===next[i],'奥术门朝向未确认，请 GM 核对');
        r.directions[i]=next[i];verify();
      }
      return {hits:[],audit:['近端正面 '+next[0]+'°，远端正面 '+next[1]+'°']};
    }};
  }
  const fee=(tree?10:5)/feet(turn.scene.grid.units);
  const patch={transitCost:(turn.record?.transitCost??0)+fee};
  const verify=()=>{
    authority(ctx,turn,user);
    check(present(ctx,r) && target===turn.source && poseStamp(target)===request.actor && ctx.allowMovement &&
      !['pending','paused'].includes(doc.movement?.state) && !incapacitated(turn.actor.statuses) &&
      r.markers.every((d,i)=>currentMarker(r,d,i)) && sources.get(r.effect)===r);
    const budget=readTokenMovementBudget(ctx,doc);
    check(!turn.record?.stopped && budget?.inCombat && budget.remaining>=fee-.0001,'本回合的剩余移动力不足');
    if (!tree) check(distance(turn.scene,r.points[near],center(doc))<=5.0001,'请先靠近门位');
    else check(r.actor===turn.actor && r.used!==turn.combat.round,'本轮已经树行');
    if (exit) return;
    check(request.points?.length===1,'请先点选出口');
    const {at,dest}=location(ctx,turn,request.points[0],points[0]);
    if (!tree) check(distance(turn.scene,r.points[1-near],at)<=5.0001,'落点须在另一扇门的五尺以内');
    checkFear(ctx,turn,position(turn.source),[dest],{instant:true});
    return dest;
  };
  const destination=verify();
  return {action,patch,target,async run(env,guard) {
    guard();
    const ok=await ask(action.title,tree?'请确认进入身边同体型或更大的活树，出口是 500 尺内同种活树旁 5 尺以内。进出共花费 10 尺移动。':
      exit?'请确认从正面通过，异位面与传送限制已核实。只在本场标记离场，不写其他场景。':
      '请确认从正面 '+r.directions[near]+'° 进入，从另一侧正面 '+r.directions[1-near]+'° 走出。按跨一步扣 5 尺移动。');
    guard();verify();
    if (!ok) {delete patch.transitCost;return {hits:[],audit:['已取消通行']};}
    if (exit) return {hits:[await depart(turn,target,r.item,r.cast,guard)]};
    const transit=await cageTransit(env.getContext,doc,destination,async()=>{
      guard();
      const p=verify();
      check(p.x===destination.x && p.y===destination.y && p.elevation===destination.elevation);
      return doc.move({...destination,action:'displace',snapped:false,explicit:true,checkpoint:true},
        {method:'api',autoRotate:false,showRuler:false});
    });
    guard();
    if (tree) r.used=turn.combat.round;
    if (transit.denied) return {hits:[],audit:[transit.message]};
    const actual=position(turn.source);
    check(transit.moved===true && actual.x===destination.x && actual.y===destination.y &&
      actual.elevation===destination.elevation,'未确认原生瞬移落点，请 GM 核查移动与回合');
    return {hits:[],audit:['原生棋子已抵达 · 消耗 '+(tree?10:5)+' 尺移动']};
  }};
}

export function installTransit({hooks,getContext,areas,warn}) {
  hooks.on('deleteActiveEffect',effect=>{
    for (const [e,r] of sources) if (effect===e || effect===r.focus) {
      sources.delete(e);
      if (!r.markers.length) continue;
      areas.enqueue(async(ctx,c,guard)=>{
        for (const [i,d] of r.markers.entries()) {
          guard();
          if (!activeGM(ctx.game) || ctx.game.user!==r.gm || ctx.canvas.scene!==r.scene) break;
          if (!currentMarker(r,d,i)) {warn('传送门位置或来源改变，请 GM 核对门位标记。');continue;}
          await d.delete();guard();check(!r.scene.templates.has(d.id));
        }
      },r.combat);
    }
  });
  hooks.on('canvasTearDown',()=>{
    if (sources.size && activeGM(getContext().game)) warn('换场后请核对传送门标记、专注和剩余时限。');
    sources.clear();
  });
}
