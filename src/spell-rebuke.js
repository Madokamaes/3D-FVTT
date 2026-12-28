import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID, collisionTest, combatSight, obscured, opposing, poseStamp } from './basic-attack.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { activeGM, silenced, spellLimit, tokenResources } from './combat-resources.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { measureAttackDistance } from './continuous-range.js';
import { umbralSight, turningEffects } from './class-features.js';
import { consumeSpell, scaledSpell, spellCost } from './spell-activity.js';
import { counterSpell } from './spell-counter.js';
import { prepareSpellDamage, resolveDamage, rollSpellDamage } from './spell-damage.js';
import { rollSave, saveMultiplier, savePlan } from './spell-saves.js';
import { rewardDefeat } from './class-defeat.js';
import { confirmSpells, reportCast } from './spell-results.js';
import { canSeeToken } from './combat-reach.js';

const trigger='Which you take in response to being damaged by a creature within 60 feet of you that you can see';
const id='hellish-rebuke';

// The audited 2014 pack has exactly one inert legacy trigger. Match it
// literally in both raw and prepared data. Never evaluate or copy it.
export function rebukeShape(game,a) {
  const item=a?.item,s=item?.system,flags=item?.flags,d=a?.damage?.parts?.[0];
  if (item?.type!=='spell' || s.identifier!==id || s.source?.rules!=='2014' || s.school!=='evo' ||
      s.level!==1 || s.activities?.size!==1 || item.effects?.size || s.uses?.max || a.uses?.max ||
      !s.properties?.has('vocal') || !s.properties.has('somatic') || s.properties.has('material') ||
      !a.canUse || a.visible===false || a.type!=='save' ||
      a.isRider || a.dependentOrigin || a.requiresConcentration || a.duration?.units!=='inst' ||
      a.activation?.type!=='reaction' || (a.activation.value??1)!==1 ||
      a.activation.condition && a.activation.condition!==trigger ||
      a.range?.units!=='ft' || Number(a.range.value)!==60 || a.range.special ||
      a.target?.affects?.type!=='creature' || Number(a.target.affects.count)!==1 ||
      a.target.affects.special || a.target.template?.type || a.effects?.length || a.effects?.size ||
      !a.requiresSpellSlot || !a.consumption?.spellSlot || resourceIndices(a).length ||
      a.consumption.scaling?.allowed || typeof a.consume!=='function' || a.getLinkedActivity?.() ||
      a.save?.ability?.size!==1 || !a.save.ability.has('dex') || a.save.dc?.calculation!=='spellcasting' ||
      a.save.dc.formula || a.damage?.onSave!=='half' || a.damage.parts?.length!==1 ||
      d?.types?.size!==1 || !d.types.has('fire') || d.number!==2 || Number(d.denomination)!==10 ||
      d.custom?.enabled || d.bonus || d.scaling?.mode!=='whole' || d.scaling.number!==1 || d.scaling.formula ||
      flags?.dae?.macro?.command || flags?.['advanced-macros'] || flags?.warpgate || flags?.[ID]?.combat?.require!=null ||
      flags?.midiProperties?.ignoreTotalCover || flags?.midiProperties?.autoFailFriendly || flags?.midiProperties?.autoSaveFriendly ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>flags?.['midi-qol']?.[k]) ||
      legacyActive(game) || isScripted(item)) return;
  for (const raw of [a,a._source,item._source?.system?.activities?.[a.id]]) {
    if (!raw) continue;
    if (raw.useConditionText && raw.useConditionText!=="reaction === 'isDamaged'" ||
        raw.effectConditionText || raw.macroData?.command || raw.isOverTimeFlag ||
        raw.midiProperties?.triggeredActivityConditionText || raw.midiProperties?.ignoreFullCover ||
        raw.midiProperties?.ignoreTraits?.length || Object.values(raw.ignoreTraits??{}).some(Boolean) ||
        isScripted(item,{_source:{},otherActivityId:raw.otherActivityId,midiProperties:raw.midiProperties})) return;
  }
  return a;
}

const changed=()=>{throw Error('炼狱叱喝的触发、目标或消耗已变化，请 GM 核对');};
const free=t=>!t.current.hidden && !t.current.defeated && !t.current.isDefeated &&
  t.actor.system.attributes.hp?.value>0 && canSeeToken(t.source) &&
  !['pending','paused'].includes(t.source.document.movement?.state);

// Recompute from the reacting creature's position. A ruler or the original
// projectile's range bonus is not a substitute for sight and sixty feet.
function sight(ctx,source,turn) {
  const origin=tokenResources(ctx,source.source);
  if (origin?.stamp!==source.stamp || origin.actor!==source.actor || !free(origin) || !free(turn) ||
      turn.actor===source.actor || !opposing(turn.source,source.source) || incapacitated(turn.actor.statuses) ||
      turn.actor.statuses?.has('blinded') || silenced(turn.actor) || turningEffects(turn).length ||
      source.actor.statuses?.has('coverTotal')) return;
  const range=measureAttackDistance({actionType:'rsak'},turn.source,source.source,turn.scene);
  const distance=range?.distance*feet(turn.scene.grid.units);
  if (!(distance<=60+1e-6) || unseen(combatSight(source.actor,source.combat,turn.source,ctx.game,distance)) || obscured(turn.scene,range.origin,turn.actor.statuses) ||
      obscured(turn.scene,range.dest,source.actor.statuses) || umbralSight(ctx,source.source,turn.source,distance)) return;
  const cover=attackCover(range,turn.scene.grid,collisionTest(ctx));
  if (Number.isFinite(cover)) return cover;
}

function option(ctx,turn) {
  const items=[...turn.actor.items.values()].filter(i=>i.type==='spell' && i.system.identifier===id);
  if (items.length!==1) return;
  const item=items[0], activity=rebukeShape(ctx.game,item.system.activities.values().next().value);
  if (!activity || spellLimit(ctx.game,turn,activity,true)) return;
  const cost=spellCost(activity,undefined,ctx.game);
  if (!cost.slot || cost.resource) return;
  const scaled=scaledSpell(activity,cost.level),dc=scaled.save?.dc?.value;
  if (!Number.isSafeInteger(dc) || dc<=0) return;
  const spell={id,item,activity,scaled,cost,damage:true,when:{},statuses:[],
    save:{ability:'dex',dc,onSave:'half'}};
  const dice=prepareSpellDamage(spell,ctx);
  if (dice.rolls.length!==1 || dice.rolls[0].options.type!=='fire' ||
      dice.rolls[0].parts[0]!==String(1+cost.level)+'d10') return;
  const stamp=JSON.stringify([item.id,item._stats?.modifiedTime,activity.id,cost.slot,cost.value,cost.level,dc,dice.rolls[0].parts]);
  return {spell,dice,stamp};
}

async function offerRebuke(env,source,target,check,lock,deferred,policy) {
  const {getContext,reactions}=env,ctx=getContext(),turn=tokenResources(ctx,target);
  if (!activeGM(ctx.game) || ctx.gmVisionPreview || !turn || turn.reacted || turn.reactionBlocked ||
      turn.reactionPending || turn.record?.pending || source.actor===turn.actor ||
      typeof source.actor.rollSavingThrow!=='function' || typeof source.actor.applyDamage!=='function') return;
  let offer,cover;
  try {
    offer=option(ctx,turn);
    if (!offer || (cover=sight(ctx,source,turn))==null) return;
  } catch { return; } // Unavailable or unverified before asking; no resource was reserved.
  const owner=reactions.controller(turn);
  const from=poseStamp(target),to=poseStamp(source.source),{item,cost,activity}=offer.spell;
  const current=()=>{
    check();
    const live=getContext(),t=tokenResources(live,target);
    if (!activeGM(live.game) || live.game.paused || !live.game.socket.connected || live.gmVisionPreview ||
        live.game.settings.get(ID,'spatialSpells')!==policy || live.game.combat!==turn.combat ||
        live.canvas.tokens.get(target.id)!==target || live.canvas.tokens.get(source.source.id)!==source.source ||
        t?.stamp!==turn.stamp || t.actor!==turn.actor || t.current!==turn.current ||
        poseStamp(target)!==from || poseStamp(source.source)!==to) changed();
    return t;
  };
  const validate=()=>{
    const t=current(),live=option(getContext(),t);
    if (reactions.controller(t)!==owner || t.reactionBlocked || sight(getContext(),source,t)!==cover ||
        live?.stamp!==offer.stamp || live.spell.item!==item) changed();
    return live;
  };
  check();
  if (!await reactions.ask(turn,'rebuke',{item:item.id,level:cost.level,pact:cost.slot==='pact',origin:source.source.id})) return;
  validate();
  await reactions.spend(turn,async reserved=>{
    const guard=()=>{reserved();current();};
    const before=()=>{reserved();validate();};
    before();
    const counters=reactions.rebukeCounters(source,lock,deferred);
    const counter=await counterSpell(ctx,turn,offer.spell,counters,before);
    reserved();
    const {spell,dice}=validate();
    const entry={actor:source.actor,token:source.source};
    const cast={id:env.newId(),turn,spell,counter,plan:{targets:[entry]}};
    const outcome={shared:{rolls:[]},rows:[]};
    await consumeSpell(spell,{game:ctx.game,preserveSlot:counter.preserveSlot});
    guard();
    if (!counter.stopped) {
      const config=ctx.CONFIG??globalThis.CONFIG;
      const plan=savePlan(source.actor,spell,cover,config,0,ctx.game);
      const save=await rollSave(source.actor,plan,ctx,guard);
      guard();
      const shared=outcome.shared=await rollSpellDamage(dice,config);
      const row={entry,save,evasion:plan.evasion,damage:shared.damage,total:shared.total,multiplier:saveMultiplier(plan,save.success)};
      outcome.rows.push(row);
      guard();
      if (!row.multiplier || policy!=='confirm' || await (env.approve??confirmSpells)(row.total,[row]))
        await resolveDamage(ctx,env.hooks,source.actor,row,guard,row.multiplier);
      if (row.dropped) await rewardDefeat(ctx,env,target,source.source,{rollMode:'gmroll'},guard);
      row.complete=true;
    }
    guard();
    await reportCast(ctx,cast,outcome,env.post,{privateOnly:true,pulse:'受伤反应 · '+cost.level+' 环'});
    guard();
    if (owner && !owner.isGM && reactions.controller(current())===owner) {
      const content='炼狱叱喝 · 已用反应 · '+cost.level+' 环 · '+(counter.stopped?'被反制':'已结算')+
        (counter.preserveSlot?'，保留法术位':'，消耗一个法术位');
      if (!(await env.post({content,whisper:[owner.id]}))?.id) changed();
    }
    return {preserveSlot:counter.preserveSlot};
  },activity);
}

const handled=new WeakSet();
export async function afterDamageRebuke(env,source,target,result,check,lock,deferred) {
  if (!(result.amount>0) || result.needsReview || handled.has(result) || !env.reactions?.ask) return;
  handled.add(result);
  const ctx=env.getContext(), policy=ctx.game.settings.get(ID,'spatialSpells');
  if (!['auto','confirm'].includes(policy)) return;
  const actor=target.document.actor;
  if (!actor || ![...actor.items.values()].some(i=>i.type==='spell' && i.system.identifier===id)) return;
  await offerRebuke(env,source,target,check,lock,deferred,policy);
}

// Initial, attributed damage only. Do not infer a caster from a persistent
// area, a native HP update or a chat card. One simultaneous volley gives
// each damaged creature a single decision, regardless of its ray count.
export async function spellRebukes(env,cast,rows) {
  if (!cast.request || cast.steps || cast.spell.when.zone || cast.spell.item.type!=='spell' ||
      cast.spell.id===id || rows.some(r=>r.needsReview)) return;
  const seen=new Set();
  for (const row of rows) {
    const {entry}=row;
    if (!row.complete || !row.damage?.length || !(row.amount>0) || seen.has(entry.actor)) continue;
    seen.add(entry.actor);
    await afterDamageRebuke(env,cast.turn,entry.token,row,()=>env.check(entry),cast.id);
  }
}
