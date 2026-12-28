import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { activeGM,tokenResources } from '../combat-resources.js';
import { rollCheck,testLabel } from '../combat-tests.js';
import { inspire,saveRolls } from '../class-inspiration.js';
import { collisionTest,poseStamp } from '../basic-attack.js';
import { attackCover,feet } from '../basic-attack-rules.js';
import { position,samePosition } from '../combat-reach.js';
import { FORCE,moveBody,planLift } from '../combat-motion.js';
import { conditionOf,conditionSource,conditionData,applyConditions,removeConditions,effectsOf } from '../spell-effects.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { solidInterval,spellVolume } from '../spell-volume.js';
import { measureAttackDistance } from '../continuous-range.js';
import { antimagicFields,spellSuppressed } from '../spell-barriers.js';
import { authority,check } from './directed-cards.js';
import { seesPoint } from './directed-motion.js';
import { preparedCard } from './prepared-cards.js';
import { holdSnare,unhookSnare } from './snare-support.js';

const traps=new WeakMap(),caught=new WeakMap();
const size=actor=>['sm','med','lg'].includes(actor.system.traits?.size);
const active=(ctx,c)=>activeGM(ctx.game) && ctx.game.combat===c && c.started &&
  ctx.canvas.scene.id===(c.scene?.id??c.scene??c.sceneId) &&
  ctx.game.socket?.connected && !ctx.game.paused && ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'));
const remaining=(r,c)=>r.expires-c.round+Number(c.turn<r.index);
const known=(ctx,r)=>{
  const {spell,turn}=r;
  return r.user===ctx.game.user && ctx.canvas.tokens.get(turn.source.id)===turn.source &&
    turn.source.document.actor===turn.actor && turn.actor.items.get(spell.item.id)===spell.item &&
    spell.item._stats?.modifiedTime===r.revision && preparedCard(ctx.game,spell.activity)?.id==='snare';
};
const atFloor=(p,z,g)=>Math.abs((p.elevation??NaN)-z)<=.02*g.distance;

export async function armSnare(env,r,guard) {
  const c=r.turn.combat,p=r.point;
  if (!traps.has(c)) traps.set(c,new Map());
  const list=traps.get(c);
  check(!list.has(r.id));
  Object.assign(r,{expires:c.round+r.rounds,index:c.turn,recognized:new WeakSet([r.turn.actor])});
  const message=await env.post({whisper:[r.user.id],speaker:{scene:r.turn.scene.id,token:r.turn.source.id},
    content:'圈套术 · 中心 '+p.x+' / '+p.y+' · 高程 '+p.elevation+' · 半径 5 尺 · DC '+r.dc+' · 剩余 '+r.rounds+
      ' 轮。仅原主 GM 会话追踪。换 GM 或重连后请手动核对。'});
  guard();
  check(message?.id && known(env.getContext(),r));
  list.set(r.id,r);
}

// Test every occupied cell center of a Small, Medium or Large mover. A
// through-crossing must not miss the trap merely because both endpoints
// are clear. For a teleport only the arrival position can trigger it.
function entry(r,doc,m) {
  const g=doc.parent.grid,z=r.point.elevation;
  const v=spellVolume(r.spell.shape,r.point,g),nx=Math.ceil(doc.width),ny=Math.ceil(doc.height);
  if (!v || nx>4 || ny>4 || !nx || !ny) return;
  const columns=[];
  for (let i=0;i<nx;i++) for (let j=0;j<ny;j++)
    columns.push([(i+.5)*doc.width/nx,(j+.5)*doc.height/ny]);
  const samples=p=>columns.map(([x,y])=>[p.x/g.size+x,z/g.distance,p.y/g.size+y]);
  const inside=p=>atFloor(p,z,g) && samples(p).some(x=>solidInterval(v,x,[0,0,0],0,0));
  const end=m.passed.waypoints.at(-1);
  let from=m.origin;
  for (const to of m.passed.waypoints) {
    if (to.intermediate) continue;
    const arrived=inside(to);
    if (!inside(from)) {
      const transit=m.teleport || to.teleport || ['displace','teleport','blink'].includes(to.action);
      const delta=[(to.x-from.x)/g.size,0,(to.y-from.y)/g.size];
      const hit=!transit && atFloor(from,z,g) && atFloor(to,z,g) &&
        samples(from).some(x=>{const span=solidInterval(v,x,delta,0,1);return span && span[1]-span[0]>1e-7;});
      if (arrived || hit) return {inPlace:inside(end),end};
    }
    from=to;
  }
}

async function spring(env,ctx,c,r,t,hit,guard) {
  const actor=t.document.actor,turn=tokenResources(ctx,r.turn.source),stamp=poseStamp(t);
  const checkLive=()=>{
    guard();
    check(active(ctx,c) && known(ctx,r) && remaining(r,c)>0 && turn && size(actor) && t.document.actor===actor &&
      ctx.canvas.tokens.get(t.id)===t && poseStamp(t)===stamp && samePosition(position(t),hit.end),
      '圈套触发后移动或来源已改变，请主 GM 核对');
  };
  checkLive();
  const spell={...r.spell,save:{ability:'dex',dc:r.dc,onSave:'none'},statuses:[{status:'prone'},{status:'restrained'}],
    when:{repeat:true,rounds:r.expires-c.round}};
  const conditions=await conditionData(ctx,spell);
  const save=await rollSave(actor,savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game),ctx,checkLive);
  checkLive();
  const notes=['圈套术触发',save.label];
  if (!save.success) {
    notes.push(...await applyConditions(ctx,{turn,id:r.id,spell,conditions},{actor,token:t},false,checkLive));
    const effect=effectsOf(actor).find(e=>conditionOf(e)?.cast===r.id && e.statuses.has('restrained'));
    if (effect) {
      Object.assign(r,{token:t,actor,effect,base:position(t)});
      caught.set(effect,r);
      traps.get(c).set(r.id,r);
      try {
        checkLive();
        check(hit.inPlace);
        r.top=planLift(ctx,t,3);
        holdSnare(t,r);
        check(await moveBody(env,t,[r.top],checkLive));
        notes.push('已悬吊 3 尺');
      } catch {
        if (!r.top || !samePosition(position(t),r.top)) unhookSnare(r);
        env.areas.flagReview(c,ctx.canvas.scene,'圈套术已结算豁免与状态。请 GM 核对首次进入的位置与 3 尺悬吊，不要重掷。');
        notes.push('悬吊位置由 GM 核对');
      }
    }
  }
  await env.post({whisper:[r.user.id],speaker:{scene:r.turn.scene.id,token:t.id},rolls:saveRolls(save),content:notes.join(' · ')});
}

export function installSnare(env) {
  const {hooks,getContext}=env;
  hooks.on('moveToken',(doc,m,op)=>{
    const ctx=getContext(),c=ctx.game.combat,list=traps.get(c);
    if (!list?.size || !active(ctx,c) || op?.isUndo || !m?.id || !m.origin || !m.passed?.waypoints?.length ||
      doc.parent!==ctx.canvas.scene || !doc.actor || !size(doc.actor) || doc.actor.statuses?.has('dead')) return;
    const t=ctx.canvas.tokens.get(doc.id);
    if (t?.document!==doc || t.isPreview) return;
    for (const [id,r] of list) {
      if (r.effect || remaining(r,c)<=0 || r.user!==ctx.game.user) continue;
      const hit=entry(r,doc,m);
      if (!hit || spellSuppressed(antimagicFields(ctx),{...r.point,top:r.point.elevation})) continue;
      // Claim the first native movement synchronously, before async saving
      // throws. A second move or an interrupted save cannot re-arm this trap.
      list.delete(id);
      if (!c.turns.some(u=>u.tokenId===doc.id && !u.defeated)) {
        env.areas.flagReview(c,doc.parent,'非参战生物进入圈套，已停止自动触发。请 GM 判定该次陷阱。');
        continue;
      }
      env.areas.enqueue((ctx,c,guard)=>spring(env,ctx,c,r,t,hit,guard),c);
    }
  });
  const release=e=>{
    const r=caught.get(e);
    if (!r) return;
    caught.delete(e);
    const c=r.turn.combat;
    traps.get(c)?.delete(r.id);
    if (!unhookSnare(r) || !samePosition(position(r.token),r.top)) return;
    if (c.started) env.gravity.queue(r.token,true);
    else env.areas.enqueue(async(ctx,c,guard)=>{
      if (ctx.game.user!==r.user || !samePosition(position(r.token),r.top)) return;
      check(await moveBody(env,r.token,[{...r.base,action:FORCE}],guard));
    },c);
  };
  hooks.on('deleteActiveEffect',release);
  hooks.on('updateActiveEffect',(e,delta)=>{if (delta.disabled) release(e);});
  hooks.on('combatTurnChange',c=>{
    const list=traps.get(c);
    if (list) for (const [id,r] of list) if (!r.effect && remaining(r,c)<=0) list.delete(id);
  });
  hooks.on('deleteCombat',c=>traps.delete(c));
  hooks.on('updateCombat',(c,delta)=>{if ('round' in delta && !c.started) traps.delete(c);});
}

// The victim's own editable flags never establish a paid trap or a DC.
export function snareSaveGuard(ctx,group,t,guard) {
  if (!guard) return null;
  const e=group.find(effect=>conditionOf(effect)?.snare || conditionSource(effect)?.spell==='snare');
  if (!e) return guard;
  const r=caught.get(e);
  if (r && r.token!==t) return null;
  const live=()=>{
    guard();
    const m=conditionOf(e),proof=conditionSource(e);
    check(group.length===1 && r && known(ctx,r) && r.actor===t.document.actor && r.actor.effects.get(e.id)===e &&
      m?.cast===r.id && m.snare && m.dc===r.dc && m.repeat==='dex' && m.source===r.turn.source.id &&
      proof?.target===t && proof.actor===r.actor && proof.version===e._stats?.modifiedTime && proof.item===r.spell.item &&
      e.origin===r.spell.item.uuid,'圈套术的来源或豁免难度已变更，请 GM 核对');
  };
  live();
  if (spellSuppressed(antimagicFields(ctx),{...r.point,top:r.point.elevation})) return null;
  return live;
}

function reach(ctx,turn,r) {
  const t=r.token,g=turn.scene.grid;
  if (t===turn.source || t.document.actor!==r.actor || ctx.canvas.tokens.get(t.id)!==t ||
      r.actor.effects.get(r.effect.id)!==r.effect || conditionSource(r.effect)?.target!==t ||
      r.effect.disabled || r.effect.isSuppressed) return false;
  const range=measureAttackDistance({range:{units:'touch'}},turn.source,t,turn.scene);
  return range?.distance*feet(g.units)<=5.0001 && attackCover(range,g,collisionTest(ctx))!==Infinity;
}

export function snareActions(ctx,turn) {
  const result=[];
  for (const r of traps.get(turn.combat)?.values()??[]) {
    if (!known(ctx,r) || remaining(r,turn.combat)<=0) continue;
    const rescue=!!r.effect;
    if (rescue?!reach(ctx,turn,r):r.recognized.has(turn.actor) || !seesPoint(ctx,turn.source,r.point)) continue;
    const skill=rescue?'arc':'inv';
    result.push({key:rescue?'release-snare':'find-snare',target:'self',price:'action',receipt:r.id,
      title:rescue?'解开圈套 · '+r.token.document.name:'搜寻圈套 · 主 GM',
      detail:(rescue?'智力（奥秘）解除触及内的束缚':'智力（调查）识别可见地面的隐蔽圈套')+' · DC '+r.dc,
      disabled:turn.action?'动作已用':!turn.actor.system.skills?.[skill]?'未找到技能检定':'',
      long:{directed:true,follow:true,snare:true,private:true,skill}});
  }
  return result;
}

export function followSnare(ctx,turn,action,target,user) {
  const r=traps.get(turn.combat)?.get(action.receipt),skill=action.long.skill;
  const verify=()=>{
    authority(ctx,turn,user);
    check(target===turn.source && !turn.action && r && known(ctx,r) && traps.get(turn.combat)?.get(r.id)===r &&
      remaining(r,turn.combat)>0 && (skill==='arc'?r.effect && reach(ctx,turn,r):
        !r.effect && !r.recognized.has(turn.actor) && seesPoint(ctx,turn.source,r.point)));
  };
  verify();
  return {action,target,patch:{action:'other'},async run(env,guard){
    const live=()=>{guard();verify();};
    const roll=await rollCheck(ctx,turn.actor,{ability:'int',skill,target:r.dc,source:turn.source,check:live});
    const bonus=await inspire(ctx,turn.actor,roll.total,r.dc,live);
    live();
    const total=roll.total+(bonus?.total??0),success=total>=r.dc;
    if (success) {
      if (skill==='arc') await removeConditions(r.actor,[r.effect],live);
      else r.recognized.add(turn.actor);
    }
    return {hits:[],rolls:[roll,bonus].filter(Boolean),audit:[(skill==='arc'?'奥秘':'调查')+testLabel(roll)+' '+total+
      ' / DC '+r.dc+(success?skill==='arc'?'，圈套解除':'，已识破圈套':'，未通过')]};
  }};
}
