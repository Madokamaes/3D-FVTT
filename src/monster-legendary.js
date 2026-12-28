import { ATTACK_MODULE as ID, readLoadout } from './combat-loadout.js';
import { incapacitated, unseen } from './basic-attack-rules.js';
import { opposing, poseStamp, prepareAttack } from './basic-attack.js';
import { damageConfig } from './basic-attack-rolls.js';
import { canSeeToken, moveProhibited } from './combat-reach.js';
import { combatantFor, silenced, spellLimit } from './combat-resources.js';
import { isScripted } from './class-features.js';
import { abilities, consumeSpell, describeShape, modernRules, readSpell } from './spell-activity.js';
import { counterSpell } from './spell-counter.js';
import { prepareSpellDamage } from './spell-damage.js';
import { conditionData } from './spell-effects.js';
import { planSpell, spellTarget, targetingContext, targetStamp } from './spell-targets.js';
import { bodyCenter, spellBody } from './spell-volume.js';
import { measureAttackDistance } from './continuous-range.js';
import { confirmSpells, reportCast, resolveTargets } from './spell-results.js';
import { audit, changed, choose, monsterTurn, poolOf, spend } from './monster-authority.js';

const held=t=>['pending','paused'].includes(t.document.movement?.state);
const disabled=turn=>!turn || turn.current.hidden || turn.current.isDefeated || !canSeeToken(turn.source) || held(turn.source) ||
  turn.record?.pending || turn.reactionPending || incapacitated(turn.actor.statuses) ||
  !(turn.actor.system.attributes.hp?.value>0);
const statuses=new Set(['frightened','poisoned','blinded','prone','restrained','stunned','paralyzed','deafened']);
const mayFly=(ctx,turn)=>ctx.allowMovement && !moveProhibited(turn) && !turn.actor.statuses.has('prone') &&
  turn.actor.system.attributes.movement?.fly>0 && typeof turn.source.document.move==='function' &&
  turn.source.document.canUserModify?.(ctx.game.user,'update');
const flightLabel='GM 按原生路线飞行至多 40 尺，核对借机和落点';

// A distance from the dragon is measured from its occupied space. A sphere
// centred on the head of a 3x3 dragon misses creatures at its feet. Keep
// the same Levels collision, cover, saving throw and aura rules as spells.
function emanation(ctx,turn,spell) {
  const {source,scene}=turn, {grid}=scene, list=ctx.canvas.tokens.placeables;
  if (![0,1].includes(grid.type) || list.length>512) changed();
  const sourceBody=spellBody(source,grid), point=bodyCenter(sourceBody);
  const plan={...targetingContext(ctx,source,spell,point),sourceBody,point,entries:[],targets:[]};
  for (const token of list) {
    const doc=token.document;
    if (token===source || token.isPreview || !doc?.actorId || doc.parent!==scene) continue;
    const g=measureAttackDistance({actionType:'rsak'},source,token,scene);
    if (!g || !Number.isFinite(g.distance)) changed();
    if (g.distance>spell.shape.size+1e-6) continue;
    const entry=spellTarget(plan,token,spellBody(token,grid),{direct:true});
    if (!entry) continue;
    plan.entries.push(entry);
    if (!entry.reason) plan.targets.push(entry);
  }
  if (plan.targets.length>64 || new Set(plan.targets.map(e=>e.actor)).size!==plan.targets.length) changed();
  return plan;
}

// Legendary actions have their own timing and cost. Preserve the real
// prepared SaveActivity for its DC and damage builders. Only self-centred,
// one-shot effects are supported, with no nested consumption or scripts.
function readBurst(ctx,turn,item,a) {
  const id=item.system.identifier;
  if (ctx.game.settings.get(ID,'spatialSpells')==='off' ||
    id!=='wing-buffet' && item.flags?.[ID]?.combat?.legendary!=='burst' ||
    a.type!=='save' || a.range?.units!=='self' || a.target?.affects?.special!=='-self' ||
    !['creature','enemy'].includes(a.target.affects.type) || a.target.affects.choice ||
    a.requiresConcentration || a.save?.ability?.size!==1) return;
  const ability=[...a.save.ability][0], dc=a.save.dc?.value, onSave=a.damage?.onSave;
  if (!Object.hasOwn(abilities,ability) || !Number.isInteger(dc) || dc<1 || dc>40 ||
    !['none','half','full'].includes(onSave) || !a.damage.parts?.length || a.damage.parts.some(p=>p.types?.size!==1)) return;
  const conditions=[];
  for (const link of a.effects??[]) {
    const e=link.effect??item.effects?.get(link._id);
    if (!e || e.transfer || e.changes?.length || link.onSave || !e.statuses?.size || link.level?.min || link.level?.max) return;
    for (const status of e.statuses) {
      if (!statuses.has(status)) return;
      conditions.push({status,onSave:false});
    }
  }
  const rounds=a.duration?.units==='round'?Number(a.duration.value):0;
  if (!['inst','round'].includes(a.duration?.units) || !Number.isInteger(rounds) || rounds<0 || rounds>10 ||
    !rounds && conditions.some(s=>s.status!=='prone') || rounds && !conditions.length) return;
  const when={rounds,initial:true};
  const shape=describeShape(a,turn.scene.grid,id,when,false);
  if (shape.kind!=='sphere' || !shape.self) return;
  const spell={item,activity:a,scaled:a,id,modern:modernRules(ctx.game,item),shape,when,save:{ability,dc,onSave},
    magical:item.flags?.[ID]?.combat?.magical===true,statuses:conditions,damage:true,cost:{level:0,base:0}};
  const plan=emanation(ctx,turn,spell);
  if (plan.reason || !plan.targets.length || plan.targets.some(e=>held(e.token) ||
    e.actor===turn.actor || !e.actor.rollSavingThrow || !e.actor.applyDamage)) return;
  const safe=plan.targets.every(e=>{
    const current=combatantFor(ctx,e.token);
    return current && !current.hidden && !current.defeated && !current.isDefeated && opposing(turn.source,e.token) &&
      canSeeToken(e.token) && !unseen(e.actor.statuses) && e.actor.system.attributes.hp?.value>0;
  });
  const useful=plan.targets.filter(({actor})=>a.damage.parts.some(p=>!actor.system.traits?.di?.value?.has([...p.types][0])) ||
    conditions.some(c=>!actor.statuses.has(c.status) && !actor.system.traits?.ci?.value?.has(c.status))).length;
  return {spell,plan,safe:safe && !!useful,score:useful};
}

// Only a single-target, instantaneous attack cantrip is supported. It
// remains a real spell (silence, Counterspell and Shield all still apply).
function cantripOption(ctx,turn,item,a,cost,target,key) {
  if (ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  const matches=[...turn.actor.items.values()].filter(i=>i.type==='spell' && i.system.identifier===key);
  const magic=matches[0];
  if (matches.length!==1 || magic.system.level!==0 || magic.system.activities.size!==1 ||
    magic.system.properties?.has('vocal') && silenced(turn.actor)) return;
  const [cast]=magic.system.activities.values();
  if (cast.activation.type!=='action' || cast.type!=='attack' || cast.effects?.length ||
    cast.damage?.parts?.length!==1 || spellLimit(ctx.game,turn,cast,false)) return;
  const spell=readSpell(ctx,turn,cast);
  if (!spell.attack || !spell.damage || spell.statuses.length || spell.concentration || spell.shots ||
    spell.cost.slot || spell.cost.resource || spell.cost.level || spell.when.rounds || spell.orb) return;
  const plan=planSpell(ctx,turn,spell,{target:target.id},{execute:true});
  if (plan.reason || plan.targets.length!==1) return;
  const entry=plan.targets[0], attack=entry.attack;
  if (entry.token!==target || !Number.isFinite(attack?.chance)) return;
  const immune=entry.actor.system.traits?.di?.value?.has([...cast.damage.parts[0].types][0]);
  const label=[item.name,cost+' 点',magic.name+' → '+target.document.name].join(' · ');
  const stamp=JSON.stringify([item.id,a.id,item._stats?.modifiedTime,cost,magic.id,cast.id,magic._stats?.modifiedTime,
    targetStamp(entry),attack.ac,attack.formula,attack.conditions.mode,attack.conditions.criticalOnHit]);
  return {item,a,cost,spell,plan,target,label,stamp,safe:!immune,score:attack.chance};
}

// References must resolve to a unique prepared activity on this Actor.
// A weapon reference cannot grant a whole multiattack or a spell.
function attackOption(ctx,turn,item,a,cost,target) {
  const ref=item.flags[ID].combat, key=ref[ref.legendary];
  if (a.type!=='utility' || a.effects?.length || a.target?.affects?.type!=='self' ||
    typeof key!=='string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(key) ||
    !target || ctx.canvas.tokens.get(target.id)!==target || !opposing(turn.source,target) || held(target) || !canSeeToken(target) ||
    unseen(target.document.actor?.statuses) || !(target.document.actor?.system.attributes.hp?.value>0)) return;
  const c=combatantFor(ctx,target);
  if (!c || c.hidden || c.defeated || c.isDefeated || target.document.actor.statuses?.has('dead') ||
      Object.keys(turn.actor.classes??{}).length) return;
  if (ref.legendary==='cantrip') return cantripOption(ctx,turn,item,a,cost,target,key);
  const loadout=readLoadout(turn.actor);
  const choices=loadout.attacks.filter(w=>w.item.type==='weapon' && !w.offhand && !w.manual &&
    w.item.system.identifier===key && !isScripted(w.item,w.activity));
  if (loadout.conflict || choices.length!==1) return;
  const weapon=choices[0], plan=prepareAttack(ctx,turn,weapon,target,{execute:true});
  // A legendary shot has a separate action's Loading allowance. Inventory
  // and grip checks still apply, and the shared strike pays on a miss too.
  if (plan.reason || plan.ammo?.reason || !Number.isFinite(plan.chance)) return;
  const damage=damageConfig(plan,ctx.CONFIG??globalThis.CONFIG,ctx.game.system);
  const label=[item.name,cost+' 点',weapon.item.name+' → '+target.document.name].join(' · ');
  const stamp=JSON.stringify([item.id,a.id,item._stats?.modifiedTime,cost,weapon.key,weapon.item._stats?.modifiedTime,
    poseStamp(target),plan.ac,plan.range.distance,plan.formula,plan.conditions.mode,plan.conditions.criticalOnHit,
    plan.ammo?.stamp]);
  return {item,a,cost,label,stamp,safe:true,score:plan.chance,current:{turn,target,weapon,plan,damage}};
}

function option(ctx,turn,item,a,pool,target) {
  const cost=Number(a.activation?.value);
  if (item.type!=='feat' || item.actor!==turn.actor || a.item!==item || a.actor!==turn.actor ||
    a.activation?.type!=='legendary' || a.activation.condition || !Number.isInteger(cost) ||
    cost<1 || cost>pool.value || a.visible===false || !a.canUse || isScripted(item,a) ||
    item.system.uses?.max || a.uses?.max || a.consumption?.targets?.length ||
    a.getLinkedActivity?.() || a.requiresSpellSlot && a.consumption?.spellSlot) return;
  if (['weapon','cantrip'].includes(item.flags?.[ID]?.combat?.legendary)) return attackOption(ctx,turn,item,a,cost,target);
  const glide=item.system.identifier==='wing-glide' && a.type==='utility' && !a.effects?.length &&
    a.target?.affects?.type==='self' && mayFly(ctx,turn);
  const burst=!glide && readBurst(ctx,turn,item,a);
  if (!glide && !burst) return;
  const targets=burst?.plan?.targets??[];
  const label=[item.name,cost+' 点',glide?'暂停托管，'+flightLabel:targets.map(e=>e.token.document.name).join('、')].join(' · ');
  const stamp=JSON.stringify([item.id,a.id,item._stats?.modifiedTime,cost,targets.map(e=>[e.token.id,targetStamp(e),e.save])]);
  return {item,a,cost,glide,label,stamp,...burst};
}

export async function legendaryWindow(env,turn,guard) {
  const ctx=env.getContext(), pool=poolOf(turn.actor,'legact');
  if (!pool || disabled(turn)) return;
  const options=[];
  for (const item of turn.actor.items.values()) for (const activity of item.system.activities?.values?.()??[]) {
    if (activity.activation?.type!=='legendary') continue;
    try {
      const kind=item.flags?.[ID]?.combat?.legendary;
      if (kind==='weapon' && !env.strike || kind==='cantrip' && !env.reactions) continue;
      for (const target of ['weapon','cantrip'].includes(kind)?ctx.canvas.tokens.placeables:[null]) {
        const choice=option(ctx,turn,item,activity,pool,target);
        if (choice) options.push(choice);
        if (options.length>64) return env.areas.flagReview(turn.combat,turn.scene,'传奇动作目标过多，请 GM 在角色卡处理');
      }
    } catch { return env.areas.flagReview(turn.combat,turn.scene,'传奇动作的范围或活动无法确认，保留点数供 GM 处理'); }
  }
  if (!options.length) return;
  const {actor,source}=turn, pose=poseStamp(source);
  const check=()=>{
    guard();
    const now=monsterTurn(env.getContext(),actor);
    if (disabled(now) || now.source!==source || now.stamp!==turn.stamp || poseStamp(source)!==pose) changed();
  };
  // Never automate movement or spend points on a bystander. If there is a
  // choice, favour the widest safe hit, then the cheaper option.
  const delegated=env.autoReaction?.(turn,'legendaryAction')===true;
  const safe=options.filter(o=>o.safe).sort((x,y)=>y.score-x.score || x.cost-y.cost);
  const index=await choose(env,turn,'legendaryAction',options.map(o=>o.label),options.indexOf(safe[0]),check);
  if (index<0) return;
  const planned=options[index],{item,a,cost,glide}=planned;
  const conditions=planned.spell?await conditionData(ctx,planned.spell):[];
  // Actor.update may rebuild the entire prepared Activity collection. Bind
  // the paid use to the same item, activity ID, cost, targets and roll data
  // without carrying a stale Activity instance through the payment.
  const read=()=>{
    check();
    const current=item.system.activities.get(a.id);
    if (actor.items.get(item.id)!==item || !current) changed();
    const fresh=option(env.getContext(),turn,item,current,pool,planned.current?.target??planned.target);
    if (!fresh || fresh.stamp!==planned.stamp ||
      delegated && (!fresh.safe || env.autoReaction?.(turn,'legendaryAction')!==true)) changed();
    return fresh;
  };
  const initial=read(), id=env.newId();
  const prepared=initial.spell?prepareSpellDamage(initial.spell,ctx):null;
  await spend(turn,'legact',cost,pool,check);
  const notice=glide?' · '+flightLabel:'';
  await audit(env,turn,item.name+' · 传奇动作 −'+cost+'，剩余 '+(pool.value-cost)+notice);
  const live=read();
  if (glide) return {flight:true};
  const {plan,spell}=live;
  const poses=new Map(plan?.targets.map(e=>[e,poseStamp(e.token)])??[]);
  const verify=entry=>{
    check();
    if (entry && (ctx.canvas.tokens.get(entry.token.id)!==entry.token || entry.actor!==entry.token.document.actor ||
      held(entry.token) || poseStamp(entry.token)!==poses.get(entry))) changed();
  };
  if (live.current) {
    const {target}=live.current;
    const verifyWeapon=()=>{
      if (ctx.canvas.tokens.get(target.id)!==target || !read().current) changed();
    };
    verifyWeapon();
    await env.strike(live.current,{kind:'legendary',id,user:ctx.game.user.id,rollMode:'gmroll'},verifyWeapon);
    return;
  }
  const cast={id,turn,plan,spell,conditions,
    damageConfig:initial.spell.activity===spell.activity?prepared:prepareSpellDamage(spell,ctx),
    request:{id,user:ctx.game.user.id,rollMode:'gmroll',shown:[]}};
  try {
    for (const e of plan.targets) verify(e);
    if (live.target) {
      const preflight=()=>{
        verify(plan.targets[0]);
        if (actor.items.get(spell.item.id)!==spell.item || read().target!==live.target) changed();
      };
      preflight();
      cast.counter=await counterSpell(ctx,turn,spell,env.reactions,preflight);
      preflight();
      await consumeSpell(spell,{game:ctx.game});
      verify(plan.targets[0]);
    }
    const outcome=cast.counter?.stopped?{shared:{rolls:[]},rows:[]}:
      await resolveTargets(ctx,cast,plan.targets,{...env,check:verify,approve:env.approve??confirmSpells});
    verify();
    await reportCast(ctx,cast,outcome,env.post,{privateOnly:true,pulse:'传奇动作'});
    if (outcome.rows.some(row=>row.needsReview)) {
      env.areas.flagReview(turn.combat,turn.scene,'传奇动作有未确认的豁免，请 GM 核对');
      return;
    }
    // Normal opportunity tickets and speed budgets refer to the active
    // combatant. Never submit an out-of-turn flight as its walk or a push.
    if (spell.id==='wing-buffet' && !delegated && !env.areas.review && mayFly(env.getContext(),turn) &&
        await choose(env,turn,'flight',[flightLabel],-1,check)===0 && mayFly(env.getContext(),turn)) {
      await audit(env,turn,'振翼后飞行 · '+flightLabel+'，无需再次花费传奇动作点');
      return {flight:true};
    }
  } catch (error) {
    if (cast.outcome && !cast.audited) await reportCast(ctx,cast,cast.outcome,env.post,{interrupted:'传奇动作'}).catch(()=>{});
    throw error;
  }
}
