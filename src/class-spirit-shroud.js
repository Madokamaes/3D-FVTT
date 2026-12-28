import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatantFor, tokenResources } from './combat-resources.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { collisionTest, obscured, poseStamp, opposing } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { canSeeToken } from './combat-reach.js';
import { grantTrait, ongoing, trait } from './class-features.js';
import { damageInk } from './combat-impact.js';
import { supported } from './class-smite-cards.js';
import { shroudId, shroudElements } from './class-spirit-shroud-card.js';

const issued=new WeakMap();
const stale=()=>{throw Error('魂灵环绕的来源、距离或专注已改变，请 GM 核对');};
const close=(source,target,scene)=>{
  const gap=measureAttackDistance({actionType:'rsak'},source,target,scene);
  if (gap && gap.distance*feet(scene.grid.units)<=10.00001) return gap;
};
function active(ctx,turn) {
  const {combat:c,actor,source}=turn;
  if (!actor?.concentration?.effects?.size) return;
  const e=ongoing(actor,shroudId);
  const r=e && issued.get(e), m=trait(e);
  if (!r || !activeGM(ctx.game) || !supported(ctx) || !c.started || c!==ctx.game.combat || c!==r.combat ||
      r.gm!==ctx.game.user || ctx.canvas.scene!==r.scene || ctx.canvas.tokens.get(source.id)!==source ||
      source!==r.source || actor!==source.document.actor || actor!==r.item.actor ||
      !(actor.system.attributes.hp.value>0) || incapacitated(actor.statuses) ||
      combatantFor(ctx,source)!==r.caster || r.caster.defeated || e.parent!==actor || e.changes?.length ||
      e.statuses?.size || e.transfer || e._stats?.modifiedTime!==r.effectVersion || m.cast!==r.cast ||
      m.combat!==c.id || m.source!==source.id || m.element!==r.element || m.dice!==r.dice ||
      !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')) ||
      ctx.game.settings.get('dnd5e','disableConcentration')) return;
  const {item,focus}=r, f=focus.flags?.[ID]?.concentration, index=c.turns.indexOf(r.caster);
  if (actor.items.get(item.id)!==item || item.system.identifier!==shroudId || item._stats?.modifiedTime!==r.version ||
      actor.effects.get(focus.id)!==focus || !actor.concentration?.effects?.has(focus) || focus.disabled ||
      focus.isSuppressed || focus.changes?.length || focus.origin!==item.uuid || focus.id!==m.focus ||
      e.origin!==focus.uuid || e.flags?.dnd5e?.dependentOn!==focus.uuid || focus._stats?.modifiedTime!==r.revision ||
      f?.cast!==r.cast || f.source!==source.id || f.combat!==c.id || f.round!==m.start || f.rounds!==m.rounds ||
      index<0 || c.round<m.start || c.round>m.start+m.rounds || c.round===m.start+m.rounds && c.turn>=index) return;
  return r;
}

export async function grantShroud(ctx,cast,entry,check) {
  const {turn,spell,id,focus}=cast, {actor,combat,source,current,scene}=turn, {item,element}=spell;
  const dice=Math.floor((spell.cost.level-1)/2);
  check();
  if (!spell.shroud || !id || !focus || entry.token!==source || entry.actor!==actor ||
      !shroudElements.includes(element) || ![1,2,3,4].includes(dice) || focus.origin!==item.uuid ||
      focus.flags?.[ID]?.concentration?.cast!==id || !actor.concentration?.effects?.has(focus)) stale();
  const e=await grantTrait(turn,actor,shroudId,'魂灵环绕',{item,focus,rounds:spell.when.rounds,
    data:{cast:id,element,dice}},check);
  issued.set(e,{gm:ctx.game.user,combat,scene,source,caster:current,item,version:item._stats?.modifiedTime,
    focus,revision:focus._stats?.modifiedTime,cast:id,element,dice,effectVersion:e._stats?.modifiedTime});
  if (!active(ctx,turn)) stale();
  return '10 尺内攻击命中附加 '+dice+'d8 '+damageInk[element][0]+'伤害 · 受伤后无法恢复生命';
}

// Called after Shield for each attack, including spell rays. The caster
// may be acting out of turn, e.g. by making an opportunity attack.
export function addShroud(ctx,turn,target,damage) {
  const r=active(ctx,turn);
  if (!r || target===turn.source || !['character','npc'].includes(target.document.actor?.type) ||
      !close(turn.source,target,turn.scene)) return;
  const type=r.element, index=damage.rolls.length;
  damage.rolls.push({parts:[r.dice+'d8'],data:{},options:{type,types:[type],properties:['mgc']}});
  return {r,index,target,actor:target.document.actor,position:poseStamp(target),source:poseStamp(turn.source)};
}

export function checkShroud(ctx,turn,hit) {
  if (!hit) return;
  const {r,target,actor}=hit;
  if (active(ctx,turn)!==r || ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==actor ||
      poseStamp(target)!==hit.position || poseStamp(turn.source)!==hit.source || !close(turn.source,target,turn.scene)) stale();
}

// These two riders run to the next start of the caster's turn. Losing
// concentration prevents new triggers, without invalidating a prior hit.
const remaining=(c,caster)=>Number(c.turn>=c.turns.indexOf(caster));
export async function shroudDamage(ctx,turn,hit,result,guard,warn) {
  if (!hit || !(result.amount>0)) return;
  const {actor,r,index,target}=hit, part=result.calculated?.[index];
  if (!part || result.calculated.length!==result.damage.length || result.damage[index]?.type!==r.element ||
      part.type!==r.element || !Number.isFinite(part.value)) {
    warn('魂灵环绕的伤害分量未能单独确认，禁疗请 GM 核对。');
    return;
  }
  if (!(part.value>0) || actor.statuses.has('dead') || [...actor.effects.values()].some(e=>{
    const m=e.flags?.[ID]?.spellCondition;
    return m?.noHealing && m.cast===r.cast && !e.disabled && !e.isSuppressed;
  })) return;
  guard();
  if (ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==actor ||
      combatantFor(ctx,r.source)!==r.caster || !activeGM(ctx.game) || ctx.game.user!==r.gm) stale();
  const info={combat:r.combat.id,cast:r.cast,source:r.source.id,round:r.combat.round,
    rounds:remaining(r.combat,r.caster),noHealing:true};
  const [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'魂灵环绕 · 无法恢复生命',img:r.item.img,
    disabled:false,transfer:false,origin:r.item.uuid,statuses:[],changes:[],flags:{[ID]:{spellCondition:info}}}]);
  guard();
  if (!effect?.id || actor.effects.get(effect.id)!==effect || effect.disabled || effect.isSuppressed ||
      effect.flags?.[ID]?.spellCondition?.cast!==r.cast) stale();
}

function visible(ctx,turn,target) {
  const {actor,source,scene}=turn, other=target.document.actor, gap=close(source,target,scene);
  return gap && canSeeToken(target) && target.document.disposition!==-2 && !unseen(other.statuses) &&
    !actor.statuses.has('blinded') && !obscured(scene,gap.origin,actor.statuses) && !obscured(scene,gap.dest,other.statuses) &&
    attackCover(gap,scene.grid,collisionTest(ctx))!==Infinity;
}
const safe=s=>String(s).replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');

export async function shroudTurn(ctx,env,c,guard,record) {
  const target=ctx.canvas.tokens.get(c.combatant?.tokenId), actor=target?.document.actor;
  if (!actor || c.combatant.defeated || actor.statuses.has('dead')) return;
  for (const caster of c.turns) {
    const source=ctx.canvas.tokens.get(caster.tokenId);
    if (!source || source===target || !ongoing(source.document.actor,shroudId)) continue;
    const turn=tokenResources(ctx,source), r=turn && active(ctx,turn);
    if (!r || !visible(ctx,turn,target) || ongoing(actor,'shroud-slow')) continue;
    const stamp=poseStamp(target), from=poseStamp(source);
    const accepted=gameRules(ctx)?opposing(source,target):await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:'魂灵环绕 · GM 核对减速'},rejectClose:false,defaultYes:false,
      content:'<p>请确认 '+safe(source.document.name)+' 看得见 '+safe(target.document.name)+
        '，且希望使其速度降低 10 尺，持续至施法者下个回合开始。</p>',
      yes:{label:'确认减速'},no:{label:'不减速'}
    });
    guard();
    if (accepted!==true) continue;
    const check=()=>{
      guard();
      if (active(ctx,turn)!==r || ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==actor ||
          stamp!==poseStamp(target) || from!==poseStamp(source) || !visible(ctx,turn,target)) stale();
    };
    check();
    const speed=actor.system.attributes.movement, scale=feet(speed?.units??turn.scene.grid.units);
    if (!speed || !Number.isFinite(scale)) stale();
    const changes=['walk','fly','climb','swim','burrow'].filter(k=>speed[k]>0).map(k=>({
      key:'system.attributes.movement.'+k,mode:2,priority:20,value:String(-Math.min(speed[k],10/scale))}));
    if (!changes.length) break;
    await grantTrait(turn,actor,'shroud-slow','魂灵环绕 · 减速',{item:r.item,rounds:remaining(c,caster),changes,
      data:{cast:r.cast,target:target.id}},check);
    await record(ctx,env,turn,{rollMode:'gmroll'},{title:'魂灵环绕 · 回合开始'},
      {hits:[{token:target,row:{effects:['速度降低 10 尺，至施法者下个回合开始']}}]},env.newId());
    guard();
    break;
  }
}
