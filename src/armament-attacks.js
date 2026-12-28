import { armament, updateArmament } from './armament-state.js';
import { attackBlock, prepareAttack, turnWeapons } from './basic-attack.js';
import { attackRange } from './basic-attack-rules.js';
import { attackPayment, recordFor } from './combat-resources.js';
import { dropTrait } from './class-features.js';
import { dimLight } from './class-divinity.js';

const valid=v=>{if (!v) throw Error('武器法术已过期、行动不足或攻击条件已变化');};
const shadow='shadow-blade',stone='magic-stone',flame='flame-blade',quiver='swift-quiver',wind='zephyr-strike';
const shadowDice=level=>Math.min(5,Math.floor((level+1)/2)+1);
const bowFor=turn=>turnWeapons(turn).find(w=>w.group==='ranged' && !w.offhand && !w.haste && !w.manual &&
  !w.natural && w.item.system.properties?.has('amm') && !w.item.system.properties.has('lod') &&
  ['longbow','shortbow'].includes(w.item.system.type?.baseItem||w.item.system.identifier));

export function armamentActions(ctx,turn) {
  const out=[];
  for (const k of [shadow,stone,flame,quiver,wind]) {
    const live=armament(ctx.game,turn.actor,k);
    if (!live) continue;
    const {item,m}=live;
    const add=(key,title,price,range,detail,disabled)=>{
      const conflict=price==='bonus'?turn.bonus:price==='action'?turn.action:
        price==='attack' && (turn.pactOnly || turn.used>=turn.limit || turn.action && turn.action!=='attack' || turn.record?.sequence?.length);
      out.push({key,title,item,price,target:range?'enemy':'self',range,detail,arm:live,
        disabled:disabled || (conflict?'本回合对应动作或攻击次数已用':'')});
    };
    if ((k===shadow || k===flame) && !m.thrown)
      add(k===shadow?'shadow-dismiss':'flame-dismiss',k===shadow?'放开幽影刃':'放开火焰刀','free',0,'刀身离手，保留专注');
    if (k===shadow && m.thrown) add('shadow-return','重唤幽影刃','bonus',0,'重新握持幽影刃',
      m.thrown===turn.stamp?'离手回合结束后才能重唤':'');
    else if (k===shadow) {
      const dice=shadowDice(m.level)+'d8 心灵，微光或黑暗中攻击有优势';
      add('shadow-melee','幽影刃 · 近战','attack',5,dice);
      add('shadow-throw','幽影刃 · 投掷','attack',60,'20 / 60 尺 · '+dice);
    } else if (k===flame && m.thrown) add('flame-return','重唤火焰刀','bonus',0,'在空手中重新握持火焰刀');
    else if (k===flame) add('flame-slash','火焰刀 · 近战法术攻击','action',5,(2+Math.floor(m.level/2))+'d6 火焰');
    else if (k===stone && m.left>0) add('stone-throw','魔石术 · 投出一枚','attack',60,'远程法术攻击 · 余 '+m.left+' 枚');
    else if (k===wind && !m.spent) add('zephyr-prime',m.armed?'保留西风打击':'预备西风打击','free',0,
      '本人回合下一次武器攻击优势，命中 +1d8 力场，无论命中与否本回合步行速度 +30 尺');
    else if (k===quiver && bowFor(turn)) add('swift-shot','迅捷箭袋 · '+bowFor(turn).item.name,
      m.second===turn.stamp?'free':'bonus',600,m.second===turn.stamp?'第二箭 · 本回合内使用':'连射第一箭 · 可为第二箭另选目标');
  }
  return out;
}

// Ephemeral roll configuration only. The real spell activity remains the
// native roll subject and chat reference. Never create inventory or grant
// proficiency to an actual weapon on the actor.
function conjured(turn,live,throwing) {
  const {item:source,m}=live, {actor}=turn;
  const held=m.key===shadow, sling=m.key===stone, ranged=sling || throwing;
  const stats=actor.system.abilities;
  const ability=held?(stats.dex.mod>stats.str.mod?'dex':'str'):m.ability;
  const mod=stats[ability]?.mod;
  const range={units:'ft',value:sling?60:throwing?20:5,long:ranged?60:5,reach:5};
  const type=held?'psychic':sling?'bludgeoning':'fire', parts=held?[shadowDice(m.level)+'d8',String(mod)]:
    sling?['1d6',String(mod)]:[(2+Math.floor(m.level/2))+'d6'];
  const actionType=held?throwing?'rwak':'mwak':sling?'rsak':'msak';
  return grantedAttack(turn,source,{key:m.key,range,type,parts,ability,actionType,
    properties:held?['mgc','fin','lgt','thr']:['mgc'],throwing});
}

export function grantedAttack(turn,source,{key,range,type,parts,ability,actionType,properties=['mgc'],throwing=false,subjectId}) {
  const {actor}=turn, mod=actor.system.abilities[ability]?.mod, prof=actor.system.attributes.prof;
  valid(Number.isSafeInteger(mod) && Number.isSafeInteger(prof));
  const subject=subjectId?source.system.activities.get(subjectId):
    [...source.system.activities.values()].find(a=>a.type==='attack')??[...source.system.activities.values()][0];
  const held=actionType.endsWith('wak'), ranged=actionType.startsWith('r');
  const item=held?{id:source.id,uuid:source.uuid,actor,name:source.name,type:'weapon',system:{
    identifier:key,type:{value:ranged && !throwing?'simpleR':'simpleM',baseItem:key},properties:new Set(properties),range,
    proficient:1,equipped:true,source:source.system.source}}:source;
  const activity={item,actor,ability,id:subject.id,uuid:subject.uuid,actionType,getActionType:()=>actionType,
    range:{...range,override:true},attack:{type:{classification:held?'weapon':'spell'}},
    getAttackData:()=>({parts:[String(mod),String(prof)],data:{}}),
    getDamageConfig:()=>({rolls:[{parts:parts.slice(),data:{},options:{type,properties,types:[type]}}]})};
  return {item,activity,subject,group:ranged?'ranged':'melee',attackMode:throwing?'thrown':'oneHanded',key,conjured:!held};
}

export function planArmament(ctx,turn,action,request,target,user) {
  const {key,arm:b,price}=action, {m,e}=b, actor=turn.actor;
  const patch=price==='bonus'?{bonus:true}:price==='action'?{action:'other'}:{};
  const dismiss=key==='shadow-dismiss'||key==='flame-dismiss';
  const simple=dismiss || key==='shadow-return' || key==='flame-return' || key==='zephyr-prime';
  let weapon;
  if (!simple) {
    if (key==='swift-shot') weapon=bowFor(turn);
    else {
      weapon=conjured(turn,b,key==='shadow-throw');
      if (m.key!==shadow) weapon.spellRange=attackRange(weapon,turn.source,target,turn.scene);
      if (m.key===shadow && dimLight(ctx,target)) weapon.shadowAdvantage=true;
    }
    valid(weapon);
    if (price==='attack') {
      const block=attackBlock(ctx,{...turn,record:{...turn.record,pending:false}},weapon);
      if (block) throw Error(block);
      Object.assign(patch,attackPayment(weapon,turn));
    }
    const preview=prepareAttack(ctx,turn,weapon,target,{user});
    if (preview.reason) throw Error(preview.reason);
    valid(key==='swift-shot'?!preview.ammo?.reason:!preview.ammo?.item);
  }
  return {action,target,patch,async run(env,guard) {
    const check=()=>{guard();valid(armament(ctx.game,actor,m.key)?.e===e);};
    const hits=[],rolls=[];
    check();
    if (simple) await updateArmament(ctx,actor,b,key==='zephyr-prime'?{armed:!m.armed}:{thrown:dismiss?turn.stamp:''},guard);
    else {
      const plan=prepareAttack(ctx,turn,weapon,target,{user,execute:true});
      valid(!plan.reason && (key==='swift-shot'?!plan.ammo?.reason:!plan.ammo?.item));
      if (key==='swift-shot') plan.ammo=null; // The quiver replaces this ordinary arrow.
      if (weapon.subject) plan.subject=weapon.subject;
      const id=recordFor(turn.combat,turn.current)?.id;
      const result=await env.strike({turn,user,target,weapon,plan},{id:env.newId(),kind:'conjured',
        resourceId:id,user:user.id,rollMode:request.rollMode},check);
      Object.assign(patch,result.payment,{attacked:true});
      if (armament(ctx.game,actor,m.key)?.e===e) {
        if (key==='shadow-throw') await updateArmament(ctx,actor,b,{thrown:turn.stamp},guard);
        if (key==='swift-shot') await updateArmament(ctx,actor,b,{second:price==='bonus'?turn.stamp:''},guard);
        if (key==='stone-throw') {
          if (m.left===1) await dropTrait(e,guard);
          else await updateArmament(ctx,actor,b,{left:m.left-1},guard);
        }
      }
    }
    hits.push({token:target,row:{effects:[action.title]}});
    return {hits,rolls};
  }};
}
