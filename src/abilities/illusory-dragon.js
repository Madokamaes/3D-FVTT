import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { pointDistance } from '../continuous-range.js';
import { rollCheck,testLabel } from '../combat-tests.js';
import { inspire } from '../class-inspiration.js';
import { spellCost } from '../spell-activity.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { spellFloor } from '../spell-aim.js';
import { zonePoint,spellBody } from '../spell-volume.js';
import { checkWall,intersectsBody,spellSuppressed,barriers } from '../spell-barriers.js';
import { planSpell,targetingContext,spellTarget } from '../spell-targets.js';
import { cleanActivity,dice } from './authored-activity.js';
import { authority,check,confirm,directedSpell,energies } from './directed-cards.js';
import { liveAura,auraTarget,auraPulse } from './aura-pulse.js';
import { seesPoint,zoneAnchor } from './directed-motion.js';
import { offensiveAction } from './pacification.js';

const id='illusory-dragon',recognized=new WeakMap();
const center=plan=>({...plan.origin,elevation:plan.origin.elevation+plan.spell.shape.depth/2});
const place={name:'巨龙终点',range:60},aim={name:'吐息方向',range:60};

function clear(ctx,turn,spell,point,from) {
  const {scene}=turn,g=scene.grid,dims=ctx.canvas.dimensions,nav=readSurfaceNavigation(scene,dims,ctx.geometryCache);
  const frame={sceneX:dims.sceneX,sceneY:dims.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  const floor=p=>spellFloor(nav,frame,p),f=feet(g.units);
  check([point?.x,point?.y,point?.elevation].every(Number.isFinite),'请在地面选择巨龙占位');
  const raw={...point,direction:0,pitch:0},end={...raw,...zonePoint(spell.shape,raw,g)};
  const distance=from?pointDistance(from,end,g)*f:0;
  check(distance<=60.0001 && (!from || Math.abs(from.elevation-end.elevation)<.001),'巨龙仅可在同高平地移动 60 尺');
  const steps=Math.max(1,Math.ceil(distance/2.5)),walls=barriers(ctx);
  let plan;
  for (let n=1;n<=steps;n++) {
    const p=from?{...end,x:from.x+(end.x-from.x)*n/steps,y:from.y+(end.y-from.y)*n/steps}:end;
    plan=targetingContext(ctx,turn.source,spell,p);
    checkWall(plan,floor,dims);
    const body={...p,top:p.elevation+spell.shape.depth,width:spell.shape.size,depth:spell.shape.width};
    check(!spellSuppressed(plan.fields,body),'反魔法场压制了巨龙占位');
    check(!ctx.canvas.tokens.placeables.some(t=>t.document.actor && t.document.parent===scene && !t.isPreview &&
      intersectsBody(plan.volume,g,spellBody(t,g))),'巨龙的占位或路径已有生物');
    check(!walls.some(w=>w.kind===id && w.source!==turn.source.id && intersectsBody(w.v,g,body)),'巨龙占位重叠');
  }
  return {...plan,point:end};
}

export function planDragon(ctx,turn,card,request,user) {
  const a=card.activity,item=a.item,level=spellCost(a,request.slot,ctx.game).level;
  const ref={long:{id,variant:request.variant,dc:a.save.dc.value},item:item.id,level};
  const spell=directedSpell(ctx,turn,a,ref),point=request.zonePoint;
  const verify=()=>{
    authority(ctx,turn,user);
    check(a.save.dc.value===ref.long.dc && directedSpell(ctx,turn,a,ref));
    const p=planSpell(ctx,turn,spell,point,{execute:true,user});
    check(!p.reason,p.reason);
    const plan=clear(ctx,turn,spell,p.point);
    check(seesPoint(ctx,turn.source,center(plan)),'请指定可见的未占据位置');
    return plan;
  };
  verify();
  return {verify,approve:()=>confirm('幻影巨龙 · '+energies[request.variant],
    '请确认巨型幻象的空地与可见性。当前敌人按几何视线作感知豁免。仅处理平地直线移动，可在终点进行一次吐息。'),
    async run(env,cast,guard,result) {
      guard();
      const plan=verify(),stage={...cast,spell,plan};
      await env.areas.create(stage,guard);
      const current=liveAura(ctx,cast.id);
      check(current);
      const at=center(plan),entries=[];
      for (const t of ctx.canvas.tokens.placeables) {
        const e=auraTarget(ctx,current,t);
        if (e?.side==='敌方' && seesPoint(ctx,t,at)) entries.push(e);
      }
      await auraPulse(ctx,env,current,entries,guard,'巨龙现身 · 感知豁免');
      await offensiveAction(ctx,turn,entries.map(e=>e.token),guard,false);
      result.audit.push('巨龙现身 · '+energies[request.variant]+'吐息。可用附赠动作移动或移动后吐息。');
      return result;
    }};
}

export function dragonActions(ctx,turn) {
  const list=[];
  if (!Object.values(turn.combat.flags?.[ID]?.areas??{}).some(r=>r.long?.id===id)) return list;
  for (const wall of barriers(ctx)) {
    if (wall.kind!==id) continue;
    const own=wall.source===turn.source.id,at=zoneAnchor(wall);
    if (spellSuppressed(wall.fields,at)) continue;
    const add=(key,title,detail,points,disabled,price='bonus')=>list.push({key,title,detail,price,target:'self',receipt:wall.cast,
      disabled,long:{follow:true,directed:true,dragon:true,points}});
    if (own) {
      const type=energies[wall.ref.long.variant],disabled=turn.bonus?'附赠动作已用':'';
      add('move-dragon','移动幻影巨龙','平地直线至多 60 尺',[place],disabled);
      add('breath-dragon','幻影巨龙 · '+type+'吐息','选择巨龙终点和吐息方向。60 尺锥形，智力豁免 7d6，成功减半',[place,aim],disabled);
    }
    const doc=turn.scene.templates.get(wall.ref.template);
    if (!own && !recognized.get(doc)?.has(turn.actor) && seesPoint(ctx,turn.source,at))
      add('study-dragon','识破幻影巨龙','智力（调查）成功后，对该巨龙吐息的豁免获得优势',undefined,
        turn.action?'动作已用':!turn.actor.system.skills?.inv || typeof turn.actor.rollSkill!=='function'?'未取得调查检定':'','action');
  }
  return list;
}

export function followDragon(ctx,turn,action,target,request,user) {
  const key=action.receipt,initial=liveAura(ctx,key),study=action.key==='study-dragon',breath=action.key==='breath-dragon';
  const verify=()=>{
    authority(ctx,turn,user);
    const live=liveAura(ctx,key);
    check(live && initial && live.doc===initial.doc && live.focus===initial.focus && target===turn.source &&
      live.spell.id===id && (study?!turn.action:!turn.bonus && turn.source===live.turn.source) &&
      !spellSuppressed(live.plan.fields,{...center(live.plan),top:center(live.plan).elevation}));
    return live;
  };
  verify();
  if (study) return {action,target,patch:{action:'other'},async run(env,guard) {
    const {doc,spell,plan}=initial,dc=spell.save.dc,actor=turn.actor;
    const live=()=>{
      guard();const current=verify();
      check(!recognized.get(doc)?.has(actor) && seesPoint(ctx,target,center(plan)) &&
        pointDistance(plan.point,current.plan.point,plan.grid)<1e-6);
    };
    live();
    const roll=await rollCheck(ctx,actor,{ability:'int',skill:'inv',target:dc,source:target,check:live});
    const bonus=await inspire(ctx,actor,roll.total,dc,live);
    live();
    const total=roll.total+(bonus?.total??0),success=total>=dc;
    if (success) {
      if (!recognized.has(doc)) recognized.set(doc,new WeakSet());
      recognized.get(doc).add(actor);
    }
    return {hits:[],rolls:[roll,bonus].filter(Boolean),audit:['调查'+testLabel(roll)+' '+total+' / DC '+dc+
      (success?'，已识破这只幻影巨龙':'，未识破')]};
  }};
  const {spell,plan,doc}=initial,g=plan.grid;
  check(request.points?.length===(breath?2:1));
  const end=clear(ctx,turn,spell,request.points[0],plan.point),at=center(end);
  const dx=end.point.x-plan.point.x,dy=end.point.y-plan.point.y;
  check(breath || dx || dy,'请移动巨龙或选择吐息');
  let blast;
  if (breath) {
    const point=request.points[1],x=point?.x-at.x,y=point?.y-at.y;
    check(Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x,y)>1,'请点选吐息方向');
    const scaled=cleanActivity(spell.activity,{'damage.parts':[dice(7,6,spell.long.variant)]});
    const s={...spell,scaled,save:{ability:'int',dc:spell.save.dc,onSave:'half'},when:{initial:true},statuses:[],
      damage:true,shape:{kind:'cone',size:60/feet(g.units),directed:true},discerned:recognized.get(doc)};
    const pointOfBreath={...at,direction:Math.atan2(y,x)*180/Math.PI,pitch:0};
    blast=targetingContext(ctx,turn.source,s,pointOfBreath);
  }
  return {action,target,patch:{bonus:true},async run(env,guard) {
    guard();const fresh=verify();
    check(pointDistance(plan.point,fresh.plan.point,g)<1e-6);
    clear(ctx,turn,spell,end.point,plan.point);
    if (dx || dy) await env.areas.move(key,doc,{x:Math.round(doc.x+dx),y:Math.round(doc.y+dy),elevation:doc.elevation});
    const live=()=>{
      guard();check(pointDistance(end.point,verify().plan.point,g)<1e-6);
    };
    live();
    if (blast) {
      const entries=[];
      for (const token of ctx.canvas.tokens.placeables) {
        if (token.isPreview || token.document.parent!==turn.scene || !token.document.actor) continue;
        const e=spellTarget(blast,token,spellBody(token,g));
        if (e && !e.reason && !e.nullified) entries.push(e);
      }
      await auraPulse(ctx,env,{...initial,spell:blast.spell,plan:blast},entries,live,'幻影巨龙 · 吐息');
      await offensiveAction(ctx,turn,entries.map(e=>e.token),guard,false);
    }
    return {hits:[],rolls:[],audit:[breath?'已喷吐'+energies[spell.long.variant]+'能量':'巨龙已移动']};
  }};
}
