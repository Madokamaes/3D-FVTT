import { creatureType } from './combat-creature.js';
import { validHit, hitPlan, fitsMovement } from './abilities/monsters.js';
import { convertedHealing, moveFailedSaves } from './abilities/effects.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, usableFeature, dropTrait, levelOf, ongoing, trait, matchesCost } from './class-features.js';
import { martialPreparation } from './class-martial.js';
import { artificeSurvival } from './class-artifice.js';
import { combatantFor, spellRestriction } from './combat-resources.js';
import { saveRolls } from './class-inspiration.js';
import { abilities } from './spell-activity.js';
import { applyConditions, conditionData, effectsOf } from './spell-effects.js';
import { rollSave, savePlan } from './spell-saves.js';
import { audit, changed, choose, monsterTurn, poolOf, ready, spend } from './monster-authority.js';
import { controlledNpc, monsterFeat } from './monster-passives.js';
import { installMonsterTurns } from './monster-turns.js';
import { damageParts, healActor } from './combat-impact.js';
import { position, samePosition } from './combat-reach.js';
import { planPush } from './combat-motion.js';
import { pushAway } from './combat-tactics.js';
import { deathWard, installWardExpiry, reserveDeathWard } from './death-ward.js';

// Scoped per Game (also per independent lab). No listeners on rolled attacks
// or saving throws; native card workflows stay entirely owned by the system.
const games=new WeakMap();
const hpPath='system.attributes.hp.value';
const cursed=actor=>effectsOf(actor).some(e=>!e.disabled && !e.isSuppressed && e.flags?.[ID]?.monsterCurse==='mummy-rot');

export function installMonsterRules(env) {
  const {game}=env.getContext();
  if (games.has(game)) return games.get(game);
  const state={env,resisted:new WeakMap(),hits:new WeakSet(),saving:new WeakSet()};
  games.set(game,state);
  installMonsterTurns(env);
  installWardExpiry(env);
  env.hooks.on('dnd5e.preApplyDamage',(actor,amount,updates)=>{
    if (!(amount<0) || !(updates?.[hpPath]>actor.system.attributes.hp.value)) return;
    const ctx=env.getContext();
    if (!cursed(actor) && !spellRestriction(actor,ctx.game.combat,'noHealing')) return;
    if (ready(ctx) && ctx.canvas.tokens.placeables.some(t=>!t.isPreview && t.document.actor===actor && combatantFor(ctx,t)))
      updates[hpPath]=actor.system.attributes.hp.value;
  });
  return state;
}

export async function legendarySave(ctx,actor,plan,save,check) {
  const state=ctx?.game && games.get(ctx.game);
  if (!state || !controlledNpc(actor) || save.success!==false || save.needsReview ||
    !Number.isSafeInteger(plan.dc) || plan.dc<1 || !Object.hasOwn(abilities,plan.ability)) return save;
  const key=save.roll??save;
  if (state.resisted.has(key)) return state.resisted.get(key);
  const turn=monsterTurn(ctx,actor), pool=poolOf(actor,'legres');
  if (!turn || !pool || actor.system.attributes.hp.value<=0 ||
    [...actor.items.values()].some(i=>i.system.identifier==='legendary-resistance' && !usableFeature(i))) return save;
  const {env}=state;
  const guard=()=>{
    check();
    const fresh=monsterTurn(env.getContext(),actor);
    if (fresh?.stamp!==turn.stamp || fresh.source!==turn.source || fresh.combat!==turn.combat ||
      !(actor.system.attributes.hp.value>0)) changed();
  };
  const decide=async()=>{
    if (state.saving.has(actor)) changed();
    state.saving.add(actor);
    try {
      const label=save.label+' · 消耗 1 点改为成功，现有 '+pool.value+' 点';
      const delegated=env.autoReaction?.(turn,'legendaryResistance')===true;
      if (await choose(env,turn,'legendaryResistance',[label],0,guard)<0) return save;
      if (delegated && env.autoReaction?.(turn,'legendaryResistance')!==true) return save;
      await spend(turn,'legres',1,pool,guard);
      const result={...save,success:true,legendary:true,label:save.label+' · 传奇抗力改为成功'};
      await audit(env,turn,result.label+'，剩余 '+(pool.value-1)+' 点');
      guard();
      return result;
    } finally {state.saving.delete(actor);}
  };
  const pending=decide();
  state.resisted.set(key,pending);
  return pending;
}

// Undead Fortitude changes the pending 0 to 1 before the single native HP
// write. It must never create a false defeat, reward, or concentration loss.
export function monsterSurvival(ctx,actor,result,check) {
  const state=ctx?.game && games.get(ctx.game);
  const hp=actor.system.attributes.hp;
  if (!(hp.value>0)) return;
  const before=hp.value, temp=hp.temp, ward=deathWard(actor,ctx);
  // Mandatory protection resolves even on critical or radiant damage and
  // before a monster could make a save. A failed HP write never spends it.
  if (ward!==undefined) return (amount,updates)=>{
    if (!(amount>0) || updates[hpPath]!==0) return;
    check();
    const now=actor.system.attributes.hp;
    if (!ward || deathWard(actor,ctx)!==ward || now.value!==before || now.temp!==temp || amount<before+temp) {
      const message='防死结界或生命状态无法确认，请 GM 核对本次致死伤害';
      state?.env.areas?.flagReview?.(ctx.game.combat,ctx.canvas.scene,message);
      throw Error(message);
    }
    const spendWard=reserveDeathWard(ctx,actor,ward,check);
    updates[hpPath]=1;
    return async()=>{
      if (actor.system.attributes.hp.value!==1) changed();
      await spendWard();
      result.deathWard=true;
      (result.modifiers??=[]).push('防死结界 · 保留 1 点生命');
    };
  };
  const soul=state && artificeSurvival(ctx,actor,result,check);
  if (soul) return soul;
  const prepared=state && martialPreparation(ctx,actor,'relentless-rage');
  if (prepared) {
    const {item,e,modern,source}=prepared, level=levelOf(actor,'barbarian'), rage=ongoing(actor,'rage');
    const attempts=()=>item.flags?.[ID]?.rageAttempts??0;
    const count=attempts(), max=hp.effectiveMax??hp.max;
    if (level>=11 && trait(rage)?.combat===ctx.game.combat?.id && trait(rage).source===source.id &&
      matchesCost(item,null,'free') && Number.isSafeInteger(count) && count>=0 && count<100 &&
      Number.isSafeInteger(max) && max>0) return async(amount,updates)=>{
      if (!(amount>0) || updates[hpPath]!==0 || amount<before+temp || amount-before-temp>=max) return;
      const guard=()=>{
        check();
        const live=actor.system.attributes.hp;
        if (live.value!==before || live.temp!==temp || (live.effectiveMax??live.max)!==max ||
          ongoing(actor,'rage')!==rage || martialPreparation(ctx,actor,'relentless-rage')?.e!==e ||
          levelOf(actor,'barbarian')!==level || attempts()!==count || !combatantFor(ctx,source)) changed();
      };
      guard();
      const plan=savePlan(actor,{item,save:{ability:'con',dc:10+count*5,onSave:'none'}},
        0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
      const save=await rollSave(actor,plan,ctx,guard);
      guard();
      await item.update({['flags.'+ID+'.rageAttempts']:count+1});
      check();
      if (attempts()!==count+1 || actor.items.get(item.id)!==item) changed();
      await dropTrait(e,check);
      if (save.success) {
        updates[hpPath]=modern?Math.min(max,level*2):1;
        result.fortitude=true;
      }
      return async()=>{
        check();
        if (actor.system.attributes.hp.value!==updates[hpPath]) changed();
        const label='坚韧狂暴 · '+save.label+' · 生命 '+updates[hpPath];
        (result.modifiers??=[]).push('坚韧狂暴'+(save.success?'成功':'失败'));
        const {env}=state;
        const receipt=await env.post({whisper:[ctx.game.user.id],flavor:'三维战斗 · 坚韧狂暴',
          content:label,rolls:saveRolls(save),flags:{[ID]:{spellAudit:env.newId()}}});
        if (!receipt?.id) changed();
      };
    };
  }
  if (!state || result.critical || !controlledNpc(actor)) return;
  const feat=monsterFeat(actor,'undead-fortitude');
  if (!feat || creatureType(actor)!=='undead') return;
  const turn=monsterTurn(ctx,actor);
  if (!turn) return;
  return async (amount,updates,calculated)=>{
    if (!(amount>0) || updates[hpPath]!==0 || amount<before+temp ||
      calculated.some(p=>p.type==='radiant' && p.value>0)) return;
    const guard=()=>{
      check();
      const now=actor.system.attributes.hp;
      if (now.value!==before || now.temp!==temp || monsterFeat(actor,'undead-fortitude')!==feat ||
        monsterTurn(state.env.getContext(),actor)?.stamp!==turn.stamp) changed();
    };
    guard();
    const plan=savePlan(actor,{item:feat,save:{ability:'con',dc:5+amount,onSave:'none'}},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    const save=await rollSave(actor,plan,ctx,guard);
    guard();
    await audit(state.env,turn,'不死坚韧 · '+save.label+(save.success?' · 保留 1 点生命':''),saveRolls(save));
    guard();
    if (save.success) {updates[hpPath]=1;result.fortitude=true;}
  };
}

const readHit=item=>validHit(item?.flags?.[ID]?.combat?.hit);

// Rebase only after matching the projected end to the endpoint confirmed
// by the native TokenDocument. An opportunity hit invalidates the original
// route immediately, without inventing a new route or spending movement.
async function push(env,current,result,ft,guard,acceptPosition) {
  if (!acceptPosition) return '无法核对起点，请 GM 核对击退';
  guard();
  const ctx=env.getContext(),{target,turn}=current, start=position(target);
  let expected;
  try { expected=planPush(ctx,turn.source,target,ft); }
  catch { return '未确认合法击退路线，保留原位'; }
  if (!expected) return '击退受阻';
  const note=await pushAway(ctx,env,turn.source,target,ft,guard);
  if (!samePosition(position(target),start)) {
    if (!samePosition(position(target),expected) || env.getContext().canvas.tokens.get(target.id)!==target) changed();
    acceptPosition();
    result.displaced=true;
  }
  guard();
  return note;
}

export async function monsterHit(ctx,current,result,check,acceptPosition) {
  const state=ctx?.game && games.get(ctx.game);
  const {turn,plan,target}=current, item=plan.item, h=readHit(item);
  if (!state || !result.hit || result.amount==null || state.hits.has(result) || !controlledNpc(turn.actor) ||
    !h || item.type!=='weapon' || item.actor!==turn.actor || isScripted(item,plan.activity) ||
    !monsterTurn(ctx,turn.actor)) return;
  const {env}=state, actor=target.document.actor, revision=item._stats?.modifiedTime;
  // Re-preparing the attacking Actor (e.g. after life drain heals it)
  // deep-clones Document flags. Compare the whitelisted scalar rule, not
  // the old JS object, and reject changed or newly scripted weapons.
  const rule=Object.entries(h);
  if (!actor || !h.drain && (actor.statuses?.has('dead') || !h.curse && actor.system.attributes.hp.value<=0)) return;
  const guard=()=>{
    check();
    const fresh=env.getContext(), live=readHit(item), activity=item.system.activities.get(plan.activity.id);
    if (monsterTurn(fresh,turn.actor)?.stamp!==turn.stamp || turn.actor.items.get(item.id)!==item ||
      actor!==target.document.actor || fresh.canvas.tokens.get(target.id)!==target || item._stats?.modifiedTime!==revision ||
      !live || Object.keys(live).length!==rule.length || rule.some(([k,v])=>live[k]!==v) ||
      !activity || isScripted(item,activity)) changed();
  };
  guard();
  state.hits.add(result);
  const label=item.name+' → '+target.document.name+' · ';
  const {conversion,movement,spell,curse}=hitPlan(item,h);
  if (conversion) {
    const type=creatureType(actor);
    if (!type || conversion.exclude.includes(type)) return audit(env,turn,label+'无法吸取生命');
    // Native resistance, immunity, vulnerability, mitigation and rounding
    // have all been applied. Ignore the weapon and other elemental parts.
    const dealt=damageParts(result).find(p=>p.type===conversion.type)?.value??0;
    const amount=convertedHealing(conversion,dealt);
    if (!amount) return audit(env,turn,label+'没有可吸取的黯蚀伤害');
    const row=await healActor(turn.actor,amount,'healing',env.hooks,guard);
    return audit(env,turn,label+'吸取生命 · 黯蚀 '+dealt+'，实际恢复 '+row.amount);
  }
  if (curse && cursed(actor)) return audit(env,turn,label+'腐咒不叠加');
  if (movement && !fitsMovement(movement,actor.system.traits?.size))
    return audit(env,turn,label+'体型不满足击退条件');
  if (!movement && actor.system.traits?.ci?.value?.has(h.status)) return audit(env,turn,label+'免疫该状态');
  const conditions=await conditionData(ctx,spell);
  guard();
  const saving=savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  const save=await rollSave(actor,saving,ctx,guard,{allowReview:true});
  guard();
  if (save.needsReview) env.areas.flagReview(turn.combat,turn.scene,'命中附效未取得豁免结果，请 GM 核对目标状态');
  let notes=[];
  if (!save.success && !save.needsReview) {
    if (curse) {
      const [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[{
        name:'木乃伊腐咒 · 禁疗，每 24 小时核对生命上限',origin:item.uuid,disabled:false,transfer:false,
        changes:[],statuses:[],flags:{[ID]:{monsterCurse:'mummy-rot',since:ctx.game.time.worldTime}}
      }]);
      if (!effect?.id || !cursed(actor)) changed();
      notes.push('腐咒生效，无法恢复生命。每 24 小时由 GM 核对 3d6 生命上限减值，解除诅咒后移除此效果');
    } else {
      const entry={actor,token:target};
      notes=await applyConditions(ctx,{turn,spell,conditions,id:env.newId()},entry,false,guard);
      if (movement) await moveFailedSaves(movement,[{entry,save,effects:notes}],null,turn.source,{
        repel:(_,feet)=>push(env,current,result,feet,guard,acceptPosition)
      });
      if (h.status==='prone' && actor.statuses.has('prone')) env.gravity?.queue(target);
    }
  }
  guard();
  await audit(env,turn,label+[save.label,...notes].join(' · '),saveRolls(save));
}
