export { smiteSpells, smiteActivity } from './class-smite-cards.js';
import { rules, smiteDC, supported } from './class-smite-cards.js';
import { hailTargets, resolveHail } from './class-ranger-hits.js';
import { isScripted } from './combat-compat.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatantFor, tokenResources } from './combat-resources.js';
import { incapacitated } from './basic-attack-rules.js';
import { poseStamp } from './basic-attack.js';
import { dropTrait, grantTrait, trait, traitsOf } from './class-features.js';
import { saveRolls } from './class-inspiration.js';
import { protectedFromFear } from './class-auras.js';
import { repelled } from './class-personal-wards.js';
import { freeMovement } from './spell-protection.js';
import { rewardDefeat } from './class-defeat.js';
import { recordAction } from './combat-action-runtime.js';
import { rollSave, savePlan } from './spell-saves.js';
import { endFocus, resolveDamage, rollSpellDamage } from './spell-damage.js';
import { confirmSpells } from './spell-results.js';
import { prone, pushAway } from './combat-tactics.js';
import { position, samePosition } from './combat-reach.js';
import { planPush } from './combat-motion.js';
import { weaponCondition } from './weapon-spell-effects.js';

// Authority belongs to a particular GM's confirmed cast. Persisted flags
// alone cannot arm a hit, cause periodic damage or end a different focus.
const issued=new WeakMap(), strikes=new WeakMap(), ongoing=new WeakMap();
const stale=()=>{throw Error('命中法术的来源、专注或受术者已改变，请 GM 核对，勿重复结算');};
const qualifies=(p,action)=>action==='mwak'?p.ranger!=='hail':action==='rwak' && (!!p.ranger || p.banish || p.type==='radiant' && !p.blind);
const valid=(ctx,r)=>{
  const {combat:c,actor,source,focus,item}=r, m=focus.flags?.[ID]?.concentration;
  const i=c.turns.indexOf(r.caster);
  return activeGM(ctx.game) && ctx.game.user===r.gm && ctx.game.combat===c && c.started &&
    ctx.canvas.scene===r.scene && supported(ctx) && ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')) &&
    !ctx.game.settings.get('dnd5e','disableConcentration') && i>=0 && !r.caster.defeated &&
    ctx.canvas.tokens.get(source.id)===source && source.document.actor===actor &&
    combatantFor(ctx,source)===r.caster && actor.items.get(item.id)===item && item._stats?.modifiedTime===r.version &&
    item.actor===actor && item.system.identifier===r.key && item.system.activities.has(r.p.id) &&
    actor.system.attributes.hp.value>0 && !incapacitated(actor.statuses) && actor.effects.get(focus.id)===focus &&
    actor.concentration?.effects?.has(focus) && !focus.disabled && !focus.isSuppressed && !focus.changes?.length &&
    focus.origin===item.uuid && focus._stats?.modifiedTime===r.revision && m?.cast===r.cast &&
    m.source===source.id && m.combat===c.id && m.round===r.start && m.rounds===r.rounds &&
    c.round>=r.start && (c.round<r.start+r.rounds || c.round===r.start+r.rounds && c.turn<i);
};

export function grantSmite(ctx,cast,entry,guard) {
  guard();
  const {turn,spell,id,focus}=cast, {combat,actor,source,scene,current}=turn, {item,cost}=spell;
  const p=rules.get(spell.id), dc=smiteDC(item);
  if (!p || !id || !focus || !dc || issued.has(focus) || entry.token!==source || entry.actor!==actor ||
    !cost.slot && !cost.feature || !Number.isInteger(cost.level) || cost.level<item.system.level || cost.level>9 ||
    spell.when.rounds!==(spell.meta?.split('+').includes('extended-spell')?20:10) || item.system.identifier!==spell.id ||
    spell.activity.id!==p.id || spell.scaled.type!=='utility' || !spell.shape.self) stale();
  const r={ctx,gm:ctx.game.user,combat,actor,source,scene,caster:current,item,version:item._stats?.modifiedTime,
    focus,cast:id,start:combat.round,rounds:spell.when.rounds,revision:focus._stats?.modifiedTime,
    key:spell.id,p,dc,dice:p.save || p.banish?p.dice:p.ranger==='hail'?Math.min(6,cost.level):cost.level,
    public:cast.request?.rollMode==='publicroll'};
  if (!valid(ctx,r)) stale();
  issued.set(focus,r);
  if (p.ranger==='ensnare') return p.title+' · 下次武器命中进行力量豁免，受困期间回合开始受到 '+r.dice+'d6 穿刺伤害';
  if (p.ranger==='hail') return p.title+' · 下次远程武器命中，目标及 5 尺内所有生物敏捷豁免 · '+r.dice+'d10 穿刺，成功减半';
  return p.title+' · 下一次'+(qualifies(p,'rwak')?'':'近战')+'武器命中 +'+r.dice+'d'+(p.die??6)+
    (p.type==='fire'?'，后续灼烧固定 1d6':'');
}

export function pendingSmite(turn) {
  for (const f of turn.actor.concentration?.effects??[]) {
    const r=issued.get(f);
    if (r && !r.spent && r.actor===turn.actor && r.source===turn.source && r.combat===turn.combat) return r;
  }
}

// A native receipt proves a weapon roll, but says nothing about its target,
// hit or damage. Hand the remaining spell to the GM without a second roll.
export function nativeSmite(turn,request,warn) {
  const r=pendingSmite(turn);
  if (!r) return;
  const a=turn.actor.items.get(request.item)?.system.activities?.get(request.activity);
  if (a?.type!=='attack' || !['weapon','feat'].includes(a.item.type)) return;
  const mode=typeof request.mode==='string'?request.mode:undefined;
  const action=a.getActionType?.(mode)??a.actionType;
  if (!qualifies(r.p,action)) return;
  r.spent=true;
  warn('原生武器攻击未提供命中回执，请 GM 接管'+r.p.title+'。三维已停止本次命中法术的自动结算。');
}

// Preview and real hits use the same dice. Only the GM's post-Shield
// continuation can claim a charge. An interrupted hit is never retried.
export function smiteBonus(ctx,current,result,commit) {
  const {turn,target,weapon,plan}=current, r=pendingSmite(turn);
  if (!r || plan.spellAttack || weapon?.fragment || plan.fragment || !['weapon','feat'].includes(plan.item?.type) ||
    plan.item.actor!==turn.actor || plan.activity?.item!==plan.item || !['character','npc'].includes(target.document.actor?.type)) return;
  const action=plan.activity.getActionType?.(plan.attackMode)??plan.activity.actionType;
  if (!qualifies(r.p,action) || (action==='rwak')!==plan.range.ranged) return;
  if (!valid(ctx,r)) {
    if (commit) stale();
    return;
  }
  if (commit) {
    if (!result.hit || result.shield || issued.get(r.focus)!==r) stale();
    r.spent=true;
    if (r.p.ranger==='hail') r.burst=hailTargets(ctx,r,target);
    strikes.set(result,r);
  }
  if (r.p.ranger) return {title:r.public?r.p.title:'命中法术'};
  return {formula:r.dice+'d'+(r.p.die??6),type:r.p.type,title:r.public?r.p.title:'武器附伤'};
}

export function checkSmite(ctx,result) {
  const r=strikes.get(result);
  if (r && !valid(ctx,r)) stale();
}

async function saveFor(ctx,r,actor,ability,check,ensnaringLarge=false) {
  const spell={item:r.item,statuses:r.key==='wrathful-smite'?[{status:'frightened'}]:r.p.blind?[{status:'blinded'}]:[],
    save:{ability,dc:r.dc,onSave:'none'}};
  const plan=savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  if (ensnaringLarge) plan.test.ensnaringLarge=true;
  check();
  const save=await rollSave(actor,plan,ctx,check);
  check();
  return save;
}

export function smiteProof(ctx,target,e) {
  const r=ongoing.get(e), m=trait(e);
  const status=r?.p.ranger==='ensnare'?'restrained':r?.p.save==='wis'?'frightened':null;
  if (r && valid(ctx,r) && issued.get(r.focus)===r && r.effect===e && r.target===target &&
    !e.transfer && !isScripted(e) && !e.flags?.dae?.macro?.command &&
    (status?e.statuses?.size===1 && e.statuses.has(status):!e.statuses?.size) &&
    (r.p.type==='radiant'?e.changes?.length===1 && e.changes[0].key==='system.traits.ci.value' &&
      e.changes[0].value==='invisible' && e.changes[0].mode===2:!e.changes?.length) &&
    ctx.canvas.tokens.get(target.id)===target && target.document.actor===r.recipient && e.parent===r.recipient &&
    r.recipient.effects.get(e.id)===e && !e.disabled && !e.isSuppressed && e._stats?.modifiedTime===r.effectRevision &&
    m?.target===target.id && m.source===r.source.id && m.key===r.key && m.cast===r.cast && m.focus===r.focus.id &&
    m.combat===r.combat.id && m.start===r.start && m.rounds===r.rounds && e.origin===r.focus.uuid &&
    e.flags?.dnd5e?.dependentOn===r.focus.uuid && combatantFor(ctx,target)===r.victim) return r;
}

// A non-GM can preview a visible status. Only the GM's actual issued
// recipient effect can change attack or movement adjudication.
export function smiteModifier(e,combat) {
  if (!combat?.started || trait(e)?.combat!==combat.id) return false;
  const r=ongoing.get(e);
  if (!r) return globalThis.game?.user?.isGM===false;
  return r.combat===combat && smiteProof(r.ctx,r.target,e)===r;
}

export async function finishSmite(r,guard) {
  guard();
  issued.delete(r.focus);
  await endFocus(r.actor,r.focus.id);
  guard();
  if (r.effect) await dropTrait(r.effect,guard);
}

export async function resolveSmite(ctx,current,result,env,guard,moved) {
  const r=strikes.get(result);
  if (!r) return;
  const {turn,target}=current, actor=target.document.actor, {p}=r;
  const check=()=>{guard();checkSmite(ctx,result);};
  check();
  if (p.ranger==='hail') {
    strikes.delete(result);
    // Its area has already been fixed by the hit. The caster can take
    // damage from that area without interrupting any other recipient.
    await finishSmite(r,guard);
    return resolveHail(ctx,env,r,turn,target,guard);
  }
  const row={effects:[]}, rolls=[];
  if (p.card) {
    if (result.amount==null || !combatantFor(ctx,target) || actor.statuses.has('dead')) {
      strikes.delete(result);
      env.areas.flagReview(turn.combat,turn.scene,p.title+'已命中，未确认伤害回执或目标不在有效战斗顺序内，后续与专注由 GM 核对。');
      return;
    }
    if (p.save) {
      row.save=await saveFor(ctx,r,actor,p.save,check);
      rolls.push(...saveRolls(row.save));
    }
    const affected=p.banish?actor.system.attributes.hp.value<=50:!row.save.success;
    if (affected && await weaponCondition(ctx,turn,target,r,check))
      row.effects.push(p.banish?'暂离战场 · 位面与返回落点另判':p.blind?'目盲 · 回合末可再豁免':
        '攻击和属性检定劣势，不能反应，至本人下一回合末');
    else {
      if (affected) row.effects.push('免疫目盲');
      else if (p.banish) row.effects.push('生命仍超过 50，未放逐');
      await finishSmite(r,guard);
    }
    strikes.delete(result);
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:p.title+' · 命中效果'},
      {rolls,hits:[{token:target,row}]},env.newId());
    guard();return;
  }
  let keep=false;
  if (actor.statuses.has('dead')) row.effects.push('目标已死亡');
  else if (p.ranger==='ensnare') {
    const size=actor.system.traits?.size, victim=combatantFor(ctx,target);
    if (!['tiny','sm','med','lg','huge','grg'].includes(size) || !victim ||
        traitsOf(actor).some(e=>trait(e).key===r.key)) {
      strikes.delete(result);
      env.areas.flagReview(turn.combat,turn.scene,'诱捕打击已命中，体型、战斗顺序或同时生效的藤蔓有待核对。请 GM 接管本次豁免及专注。');
      return;
    }
    const verify=()=>{
      check();
      if (size!==actor.system.traits?.size || victim!==combatantFor(ctx,target)) stale();
    };
    row.save=await saveFor(ctx,r,actor,'str',verify,['lg','huge','grg'].includes(size));
    rolls.push(...saveRolls(row.save));
    if (!row.save.success) {
      if (actor.system.traits.ci?.value?.has('restrained') || freeMovement(ctx,actor)) row.effects.push('免疫束缚');
      else keep=true;
    }
  } else if (p.save) {
    row.save=await saveFor(ctx,r,actor,p.save,check);
    rolls.push(...saveRolls(row.save));
    if (!row.save.success && p.save==='str') {
      const start=position(target);
      let expected;
      if (position(turn.source).elevation===start.elevation) {
        try {expected=planPush(ctx,turn.source,target,10);}
        catch { /* No validated native path. Keep the token in place. */ }
      }
      if (!expected) row.effects.push('受阻或不能确认 10 尺击退落点，请 GM 核对');
      else {
        const push=await pushAway(ctx,env,turn.source,target,10,check);
        if (!samePosition(position(target),start)) {
          if (!samePosition(position(target),expected) || env.getContext().canvas.tokens.get(target.id)!==target) stale();
          moved();
          result.displaced=true;
        }
        check();
        row.effects.push(push);
      }
      row.effects.push(await prone(actor,check));
      env.gravity.queue(target);
    } else if (!row.save.success) {
      if (actor.system.traits?.ci?.value?.has('frightened') || protectedFromFear(ctx,target) ||
        repelled(ctx,actor,turn.actor,'frightened',turn.source,target)) row.effects.push('免疫恐慌');
      else keep=true;
    }
  } else keep=true;
  if (keep) {
    const fear=p.save==='wis', brand=p.type==='radiant', snare=p.ranger==='ensnare';
    const status=snare?'restrained':fear?'frightened':null;
    const changes=brand?[{key:'system.traits.ci.value',mode:2,value:'invisible',priority:20}]:[];
    const data={start:r.start,target:target.id,cast:r.cast};
    const e=await grantTrait(turn,actor,r.key,p.title,{focus:r.focus,item:r.item,rounds:r.rounds,
      statuses:status?[status]:[],changes,data},check);
    if (!e || status && !actor.statuses.has(status) || brand && !actor.system.traits?.ci?.value?.has('invisible')) stale();
    Object.assign(r,{effect:e,effectRevision:e._stats?.modifiedTime,target,recipient:actor,victim:combatantFor(ctx,target),
      lastRound:r.combat.combatant?.tokenId===target.id?r.combat.round:0});
    ongoing.set(e,r);
    if (!smiteProof(ctx,target,e)) stale();
    row.effects.push(snare?'束缚 · 回合开始受到 '+r.dice+'d6 穿刺伤害，可用动作进行力量检定解救':
      fear?'恐慌 · 可用动作进行感知检定':brand?'无法隐形 · 请 GM 核对显形与 5 尺微光':
      '回合开始体质豁免 · 可用动作扑灭，环境灭火请 GM 结束专注');
    if (!r.victim && p.type==='fire') row.effects.push('未加入战斗序列，后续灼烧请 GM 核对');
  }
  check();
  strikes.delete(result);
  if (!keep) await finishSmite(r,guard);
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:p.title+' · 命中效果'},
    {rolls,hits:[{token:target,row}],audit:p.save==='str'?['请核对 300 尺内可闻的巨响']:[]},env.newId());
  guard();
}

// Called after expiration cleanup and only for forward turn transitions.
export async function smiteTurn(ctx,env,c,guard) {
  const target=ctx.canvas.tokens.get(c.combatant?.tokenId), actor=target?.document.actor;
  if (!actor || c.combatant.defeated || actor.statuses.has('dead')) return;
  const policy=ctx.game.settings.get(ID,'spatialSpells');
  const effects=traitsOf(actor).filter(e=>['searing-smite','ensnaring-strike'].includes(trait(e).key) && smiteProof(ctx,target,e));
  if (new Set(effects.map(e=>trait(e).key)).size!==effects.length) {
    env.areas.flagReview(c,ctx.canvas.scene,'同一目标有多次相同命中法术，请 GM 核对最强来源和本回合持续伤害，未自动扣血。');
    return;
  }
  for (const e of effects) {
    if (actor.statuses.has('dead') || c.combatant.defeated) return;
    const r=smiteProof(ctx,target,e);
    if (!r || r.victim!==c.combatant || r.lastRound>=c.round) continue;
    const turn=tokenResources(ctx,r.source), pose=poseStamp(target);
    const check=()=>{
      guard();
      if (!turn || r!==smiteProof(ctx,target,e) || poseStamp(target)!==pose || r.victim!==c.combatant ||
        ctx.game.settings.get(ID,'spatialSpells')!==policy) stale();
    };
    check();
    r.lastRound=c.round;
    const snare=r.p.ranger==='ensnare';
    const save=snare?null:await saveFor(ctx,r,actor,'con',check), rolls=save?saveRolls(save):[], row={save};
    if (snare && (!actor.statuses.has('restrained') || actor.system.traits?.ci?.value?.has('restrained'))) {
      await finishSmite(r,guard);
      row.effects=['束缚已解除 · 专注结束'];
    } else if (save?.success) {
      await finishSmite(r,guard);
      row.effects=['火焰熄灭 · 专注结束'];
    } else {
      const type=r.p.type, options={type,types:[type],properties:['mgc']};
      const damage=await rollSpellDamage({rolls:[{parts:[(snare?r.dice:1)+'d6'],data:{},options}],isCritical:false,
        critical:{allow:false},hookNames:['damage']},ctx.CONFIG??globalThis.CONFIG);
      check();
      rolls.push(...damage.rolls);
      Object.assign(row,{damage:damage.damage,total:damage.total});
      if (policy!=='confirm' || await (env.approve??confirmSpells)(row.total,[{entry:{token:target},save,multiplier:1}])) {
        check();
        await resolveDamage(ctx,env.hooks,actor,row,check);
        check();
        if (row.dropped) await rewardDefeat(ctx,env,r.source,target,{rollMode:'gmroll'},check);
        rolls.push(...row.focusRolls??[]);
      } else row.effects=['GM 未应用伤害'];
    }
    guard();
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:r.p.title+' · 回合开始'},
      {rolls,hits:[{token:target,row}]},env.newId());
    guard();
  }
}
