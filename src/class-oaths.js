import { gameRules } from './combat-rulings.js';
import { creatureType } from './combat-creature.js';
import { activeGM, recordFor, tokenResources } from './combat-resources.js';
import { recordAction } from './combat-action-runtime.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { healActor, combatRoll } from './combat-impact.js';
import { opposing, poseStamp } from './basic-attack.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { damageConfig } from './basic-attack-rolls.js';
import { dropTrait, grantTrait, ongoing, trait, traitsOf } from './class-features.js';
import { activeOaths, oathForm, oathProof, oathReach, oathRecord } from './class-oath-rules.js';
import { oathForms } from './class-oath-cards.js';
import { protectedFromFear } from './class-auras.js';
import { repelled } from './class-personal-wards.js';
import { freeMovement } from './spell-protection.js';
import { rollSave, savePlan } from './spell-saves.js';
import { conditionSource } from './spell-effects.js';
import { saveRolls } from './class-inspiration.js';
import { resolveDamage } from './spell-damage.js';
import { planSpellAttack } from './spell-targets.js';
import { directResults } from './class-spell-results.js';
import { confirmSpells } from './spell-results.js';
import { rewardDefeat } from './class-defeat.js';

const angel='avenging-angel',dread='dread-lord',wrath='natures-wrath',abjure='abjure-enemy';
const sacred='sacred-weapon',vow='vow-of-enmity',nimbus='holy-nimbus',elder='elder-champion';
const stale=()=>{throw Error('誓言的原始活动、目标或效果已改变，请 GM 核对');};
const canFear=(ctx,source,token)=>!token.document.actor.system.traits?.ci?.value?.has('frightened') &&
  !protectedFromFear(ctx,token) && !repelled(ctx,token.document.actor,source.document.actor,'frightened',source,token);
const effect=(key,mode,value)=>({key:'system.attributes.movement.'+key,mode,value:String(value),priority:mode===5?100:40});
const checkedWeapon=(actor,id)=>{
  const i=actor.items.get(id);
  if (i?.type!=='weapon' || !i.system.equipped || i.system.quantity===0) throw Error('请选择正在持握的武器');
  return i;
};
const dcOf=actor=>{
  const a=actor.system.abilities.cha,n=a?.dc??(8+a?.mod+actor.system.attributes.prof);
  if (!Number.isSafeInteger(n) || n<=0) throw Error('请确认圣武士的魅力豁免难度');
  return n;
};
function prayer(ctx,actor,item,key,dc,ability,repeat) {
  const fear=key!==wrath;
  return savePlan(actor,{item,magical:true,statuses:[{status:fear?'frightened':'restrained'}],
    ...(repeat?{repeatEffects:[repeat]}:{}),
    oathDisadvantage:key===abjure && ['fiend','undead'].includes(creatureType(actor)),
    save:{ability,dc,onSave:'none'}},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
}
async function vines(ctx,actor,item,dc,guard,repeat) {
  const plans=['str','dex'].map(a=>prayer(ctx,actor,item,wrath,dc,a,repeat));
  const strength=actor.system.abilities.str.save?.value??actor.system.abilities.str.mod;
  const dex=actor.system.abilities.dex.save?.value??actor.system.abilities.dex.mod;
  const preferred=dex>strength?'dex':'str';
  const choice=gameRules(ctx)?preferred:await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
    window:{title:'自然之怒 · 请目标选择豁免'},rejectClose:false,
    content:'<p>由 GM 代目标确认。关闭时默认选择调整值较高的一项。</p>',
    buttons:plans.map(p=>({action:p.ability,label:p.ability==='str'?'力量':'敏捷',
      default:p.ability===preferred,callback:()=>p.ability}))
  });
  guard();
  return rollSave(actor,plans.find(p=>p.ability===(choice || preferred))??plans[0],ctx,guard);
}

export function planOath(ctx,turn,action,target,request,rule) {
  const {key,item,title}=action, {actor,source}=turn, a=target.document.actor;
  if (!oathForms.has(key) && ![sacred,vow,abjure,wrath].includes(key)) return;
  const weapon=key===sacred && checkedWeapon(actor,request.slot);
  const dc=[abjure,wrath,angel].includes(key) && dcOf(actor);
  if (key===vow && (incapacitated(a.statuses) || a.system.attributes.hp.value<=0))
    throw Error('请选择尚未失能的敌人');
  if ((key===wrath || key===abjure) && typeof a.rollSavingThrow!=='function') stale();
  if (key===dread && !dreadActivity(item)) throw Error('请核对恐惧之王原卡的攻击和长休次数');
  if (ongoing(a,key) && !oathForms.has(key)) throw Error('目标已有此项能力，请核对重叠效果');
  return async (env,guard)=>{
    const row={effects:[]},result={hits:[{token:target,row}],rolls:[]};
    const options={item,rounds:rule.rounds??10,data:{target:target.id}};
    let meta={};
    if (key===angel) {
      const units=actor.system.attributes.movement?.units??turn.scene.grid.units;
      options.changes=[effect('fly',4,60/feet(units))];
      meta={seen:new WeakSet(),dc};
    }
    if (key===nimbus || key===dread || key===sacred) row.effects.push('环境光照请 GM 调整');
    if (key===dread) meta={shadows:new Set([source])};
    if (weapon) meta={weapon:checkedWeapon(actor,weapon.id)};
    if (key===abjure || key===wrath) {
      const fear=key===abjure, status=fear?'frightened':'restrained';
      if (fear?!canFear(ctx,source,target):a.system.traits?.ci?.value?.has(status) || freeMovement(ctx,a)) {
        row.effects.push('状态免疫');return result;
      }
      const save=row.save=fear?await rollSave(a,prayer(ctx,a,item,key,dc,'wis'),ctx,guard):
        await vines(ctx,a,item,dc,guard);
      result.rolls=saveRolls(save);
      guard();
      if (typeof save.success!=='boolean' || target.document.actor!==a || !oathReach(ctx,source,target,action.range)) stale();
      if (!save.success) options.statuses=[status];
      if (fear) {
        options.data.wake=true;
        if (!freeMovement(ctx,a)) options.changes=['walk','fly','swim','climb','burrow']
          .map(k=>effect(k,save.success?1:5,save.success ? .5 : 0));
        if (save.success) row.effects.push(options.changes?'速度减半':'免疫减速');
      } else {
        if (save.success) return result;
        options.rounds=Number.MAX_SAFE_INTEGER-turn.combat.round;
        meta.dc=dc;
      }
    }
    if (key===abjure && row.save.success && !options.changes) return result;
    if (key===abjure && row.save.success) options.data.slow=true;
    const name=options.data.slow?title+' · 减速':title;
    const e=await grantTrait(turn,a,key,name,options,guard);
    if (e) oathRecord(ctx,turn,item,e,meta);
    row.effects.push(e?name:'状态免疫');
    return result;
  };
}
export function oathChoices(ctx,turn) {
  const e=ongoing(turn.actor,dread),m=trait(e);
  if (!m || m.source!==turn.source.id || m.combat!==turn.combat.id ||
    activeGM(ctx.game) && !oathForm(ctx,turn.actor,dread)) return [];
  const shared={shadow:true,receipt:e.id,range:30};
  return [{...shared,key:'dread-lord-strike',title:'恐惧之王 · 幽影攻击',price:'bonus',target:'enemy',
    detail:'近战法术攻击，3d10＋魅力调整值黯蚀伤害',disabled:turn.bonus?'附赠动作已用':''},
    {...shared,key:'dread-cloak',title:'恐惧之王 · 切换幽影庇护',price:'free',target:'ally',
      detail:'选择或移除一名受庇护的同伴。自己始终受庇护'}];
}

// These two DMG activities both point at the same once-per-rest pool.
// Only the accepted form pays it. The original attack supplies the dice,
// never a second Activity.use or a client-selected roll formula.
function dreadActivity(item) {
  const {activities:all,uses:u,source}=item.system;
  const a=all?.get('dnd5eactivity000'), b=all?.get('dnd5eactivity300'), d=a?.damage?.parts?.[0];
  if (all?.size!==2 || !a || !b || u.max!==1 || u.recovery?.length!==1 || u.recovery[0].period!=='lr' ||
    u.recovery[0].type!=='recoverAll' || source?.rules!=='2014' || source.custom!=='DMG' || source.revision!==1 ||
    a.actionType!=='msak' || a.attack.ability!=='cha' || a.attack.flat || a.attack.bonus ||
    a.attack.critical?.threshold || a.damage.parts.length!==1 || a.damage.critical?.bonus ||
    d.number!==3 || d.denomination!==10 || d.bonus!=='@abilities.cha.mod' || d.custom?.enabled ||
    d.types.size!==1 || !d.types.has('necrotic') || b.type!=='utility' || b.roll?.formula!=='4d10') return;
  for (const x of [a,b]) {
    const c=x.consumption?.targets?.[0];
    if (x.item!==item || x.actor!==item.actor || x.dependentOrigin || x.isRider || x.uses?.max ||
      x.activation?.type!=='action' || (x.activation.value??1)!==1 || x.activation.condition ||
      x.requiresConcentration || x.requiresSpellSlot || x.effects?.length || x.consumption?.scaling?.allowed ||
      x.range.units!=='ft' || Number(x.range.value)!==30 || x.consumption.targets.length!==1 ||
      c.type!=='itemUses' || c.target || c.optional || c.scaling?.mode || String(c.value)!=='1') return;
  }
  return a;
}
export function planShadow(ctx,turn,action,target,request,user) {
  const strike=action.key==='dread-lord-strike', patch=strike?{bonus:true}:{};
  if (target===turn.source) throw Error('自己始终受幽影庇护');
  if (!activeGM(ctx.game)) return {action,target,patch,run:stale}; // Local preview only.
  const r=oathForm(ctx,turn.actor,dread),actor=target.document.actor;
  if (!r || r.source!==turn.source || request.item!==r.e.id || !oathReach(ctx,r.source,target,30)) stale();
  if (!strike) return {action,target,patch,async run(env,guard) {
    guard();
    if (oathProof(ctx,r.e)!==r || !oathReach(ctx,r.source,target,30)) stale();
    const removed=r.shadows.delete(target);
    if (!removed) r.shadows.add(target);
    return {hits:[{token:target,row:{effects:[removed?'解除幽影庇护':'幽影庇护']}}],rolls:[]};
  }};
  const scaled=dreadActivity(r.item);
  if (!scaled || turn.bonus) stale();
  const spell={item:r.item,activity:scaled,scaled,id:dread,attack:true,damage:true,continuation:true,
    cost:{level:0,base:0},when:{},statuses:[],shape:{kind:'token',range:30/feet(turn.scene.grid.units)}};
  const attack=planSpellAttack(ctx,turn,spell,target,{execute:true,user});
  if (attack.reason) throw Error(attack.reason);
  const dice=damageConfig(attack,ctx.CONFIG??globalThis.CONFIG,ctx.game.system);
  if (dice.rolls.length!==1 || dice.rolls[0].options.type!=='necrotic') stale();
  dice.rolls[0].options.properties=['mgc'];
  return {action,target,patch,async run(env,guard) {
    const check=()=>{
      guard();
      if (oathProof(ctx,r.e)!==r || target.document.actor!==actor || ctx.canvas.tokens.get(target.id)!==target ||
        poseStamp(turn.source)!==request.actor || poseStamp(target)!==request.position) stale();
    };
    check();
    const entry={token:target,actor}, id=recordFor(turn.combat,turn.current).id;
    const cast={turn,id,spell,request:{...request,user:user.id},damageConfig:dice,continuation:true,plan:{targets:[entry]}};
    const {rows:[row]}=await directResults(ctx,cast,[entry],{...env,check,approve:env.approve??confirmSpells});
    if (!row?.complete || row.needsReview) stale();
    Object.assign(patch,cast.riderPayment,env.reactions.counterPayment?.(turn,id));
    return {rolls:[...row.rolls??[],...row.focusRolls??[]],hits:[{token:target,row}]};
  }};
}

async function notice(ctx,env,turn,token,item,title,row,rolls=[]) {
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title,item},
    {rolls:[...rolls,...row.focusRolls??[]],hits:[{token,row}]},env.newId());
}
export async function repeatWrath(ctx,env,token,guard) {
  const a=token.document.actor;
  for (const e of traitsOf(a)) {
    if (trait(e).key!==wrath || trait(e).target!==token.id) continue;
    const r=oathProof(ctx,e), turn=r && tokenResources(ctx,r.source);
    if (!turn) continue;
    const save=await vines(ctx,a,r.item,r.dc,guard,e);
    if (save.success && r===oathProof(ctx,e)) await dropTrait(e,guard);
    await notice(ctx,env,turn,token,r.item,'自然之怒 · 回合结束豁免',{save},saveRolls(save));
  }
}
async function threat(ctx,env,r,target,guard) {
  const actor=target.document.actor, turn=tokenResources(ctx,r.source);
  if (!turn || r.seen.has(actor) || !opposing(r.source,target) || !oathReach(ctx,r.source,target,30)) return;
  r.seen.add(actor);
  const row={effects:[]};
  if (canFear(ctx,r.source,target)) {
    row.save=await rollSave(actor,prayer(ctx,actor,r.item,angel,r.dc,'wis'),ctx,guard);
    guard();
    if (row.save.success===false && oathProof(ctx,r.e)===r && target.document.actor===actor && canFear(ctx,r.source,target)) {
      const e=await grantTrait(turn,actor,'angel-fear','复仇天使 · 恐慌',{item:r.item,rounds:10,
        statuses:['frightened'],data:{wake:true,target:target.id}},guard);
      if (e) {
        oathRecord(ctx,turn,r.item,e);
        row.effects.push('恐慌 · 受到攻击时攻击者具有优势，受伤结束');
      }
    }
  } else row.effects.push('免疫恐慌');
  await notice(ctx,env,turn,target,r.item,'复仇天使 · 威胁灵光',row,row.save?saveRolls(row.save):[]);
}
function afraidOf(ctx,actor,r) {
  return actor.statuses.has('frightened') && [...actor.effects.values()].some(e=>{
    const m=trait(e)??e.flags?.[ID]?.spellCondition;
    return !e.disabled && !e.isSuppressed && e.statuses?.has('frightened') &&
      (conditionSource(e)?.source===r.source || oathProof(ctx,e)?.source===r.source) &&
      m?.source===r.source.id && m.combat===r.combat.id;
  });
}
async function auraDamage(ctx,env,r,token,guard,key) {
  const actor=token.document.actor, turn=tokenResources(ctx,r.source), holy=key===nimbus;
  if (!turn || !holy && !afraidOf(ctx,actor,r)) return;
  const type=holy?'radiant':'psychic', roll=!holy && await combatRoll(ctx,'4d10',type);
  const total=holy?10:roll.total, row={total,effects:[],damage:[{value:total,type,properties:new Set(['mgc'])}]};
  if (ctx.game.settings.get(ID,'basicAttacks')!=='confirm' ||
      await (env.approve??confirmSpells)(total,[{entry:{token,actor},multiplier:1}])) {
    guard();
    if (oathProof(ctx,r.e)!==r || token.document.actor!==actor || !oathReach(ctx,r.source,token,30) ||
      !holy && !afraidOf(ctx,actor,r)) return;
    await resolveDamage(ctx,env.hooks,actor,row,guard);
    if (row.dropped) await rewardDefeat(ctx,env,r.source,token,{rollMode:'gmroll'},guard);
  } else row.effects.push('GM 未应用伤害');
  await notice(ctx,env,turn,token,r.item,holy?'至圣光轮':'恐惧之王',row,roll?[roll]:[]);
}
export async function oathTurn(ctx,env,token,guard) {
  const actor=token?.document.actor;
  if (!actor || actor.statuses.has('dead') || !activeGM(ctx.game)) return;
  const renew=oathForm(ctx,actor,elder);
  if (renew?.source===token) {
    const hp=actor.system.attributes.hp, turn=tokenResources(ctx,token);
    if (turn && hp.value<(hp.effectiveMax??hp.max)) {
      const row=await healActor(actor,10,'healing',env.hooks,guard);
      await notice(ctx,env,turn,token,renew.item,'上古斗士 · 回复生命',row);
    }
  }
  for (const r of activeOaths(ctx,[angel,nimbus,dread])) {
    if (!opposing(r.source,token) || !oathReach(ctx,r.source,token,30)) continue;
    guard();
    const key=trait(r.e).key;
    if (key===angel) await threat(ctx,env,r,token,guard);
    else await auraDamage(ctx,env,r,token,guard,key);
  }
}
export function installOaths(env) {
  env.hooks.on('moveToken',(doc,movement)=>{
    const ctx=env.getContext(), c=ctx.game.combat;
    if (!c?.started || !activeGM(ctx.game) || !movement?.id || !movement.passed?.waypoints?.length ||
      doc.parent!==ctx.canvas.scene || !doc.actor) return;
    const target=ctx.canvas.tokens.get(doc.id);
    if (target?.document!==doc) return;
    for (const r of activeOaths(ctx,[angel])) {
      if (r.seen.has(doc.actor) || !opposing(r.source,target) || !oathReach(ctx,r.source,target,30)) continue;
      env.areas.enqueue(async(live,combat,guard)=>{
        if (c===combat && oathProof(live,r.e)===r) await threat(live,env,r,target,guard);
      },c);
    }
  });
}
