import { creatureType } from './combat-creature.js';
import { strikes } from './abilities/techniques.js';
import { battleChoices, battlePlan, payManeuver } from './class-battle-master.js';
import { duel,sneakFeature } from './class-rogue.js';
import { psionicStrikeChoice,psionicStrikePlan,psionicHit,whispersChoice,whispersPlan,spendWhispers } from './class-psionics.js';
import { addDamageRoll as damagePart } from './abilities/effects.js';
import { attackCover, feet, incapacitated } from './basic-attack-rules.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { collisionTest, opposing } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { combatStamp, hasteAttack, silenced, spellLimit, spellPayment } from './combat-resources.js';
import { monkWeapon, unarmedStrike } from './combat-series.js';
import { consumeSpell, modernRules, slotChoices, spellCost } from './spell-activity.js';
import { counterSpell } from './spell-counter.js';
import { beginFocus, concentrating, endFocus } from './spell-damage.js';
import { rollSave, savePlan } from './spell-saves.js';
import { auraAt } from './class-auras.js';
import { weaponRadiance } from './class-radiance.js';
import { pendingSmite, smiteBonus } from './class-smite-spells.js';
import { saveRolls } from './class-inspiration.js';
import { oldSmite } from './class-legacy.js';
import { hunterBenefit } from './class-marks.js';
import { lifedrinker, pactWeapon } from './class-invocations.js';
import { blessedPool,splitSmite,strikeCost } from './class-holy-strikes.js';
import { martialRiders, martialPlan, martialDamage, martialHit } from './martial-strike.js';
import { joltChoices, planJolt, payJolt, healJolt } from './class-artificer-martial.js';
import { addTechnique, dropTrait, enabledOnTurn, feat, featurePool, grantTrait, isScripted, keyOf, levelOf, matchesCost,
  ongoing, passive, spendPool, spendSlot, trait, traitsOf, wildShape, formSlots } from './class-features.js';

const note=(r,s)=>(r.notes ??=[]).push(s);
const typeOf=t=>creatureType(t.document.actor);
const monkPool=t=>featurePool(t.actor,['ki','monks-focus']);
export async function consumeAdvantage(actor,guard) {
  for (const key of ['guiding-bolt','stun-opening']) {
    const effect=ongoing(actor,key);
    if (effect) await dropTrait(effect,guard);
  }
}
const smiteSpell=actor=>[...actor.items.values()].find(i=>i.type==='spell' && keyOf(i)==='divine-smite');
const explicitSmite=i=>i?.type==='feat' && [...i.system.activities?.values?.()??[]].some(a=>a.consumption?.targets?.length);
function standardSmite(item,activity,level) {
  const parts=activity?.damage?.parts, base=parts?.[0];
  return item.system.level===1 && !item.system.uses?.max && activity?.actor===item.actor && activity.item===item &&
    !activity.activation?.condition && !activity.uses?.max && !activity.consumption?.targets?.length &&
    activity.requiresSpellSlot && activity.consumption?.spellSlot && parts?.length===1 &&
    base.types?.size===1 && base.types.has('radiant') && !base.custom?.enabled && !base.bonus &&
    base.number===2 && base.denomination===8 && (level===1 || base.scaling?.number===1 &&
      !base.scaling.formula && (!base.scaling.mode || base.scaling.mode==='whole'));
}
function hitPool(item,pool) {
  if (!matchesCost(item,pool,'free')) throw Error('追加能力的激活条件或消耗需要在角色卡确认');
  return pool;
}
const turnKey=t=>combatStamp(t.combat,t.scene);
function adjacentAlly(ctx,turn,target) {
  const test=collisionTest(ctx);
  return ctx.canvas.tokens.placeables.some(t=>{
    if (t.id===turn.source.id || t===target || t.isPreview || t.document.parent!==turn.scene || t.document.hidden ||
      t.document.isSecret || !ctx.game.user.isGM && (!t.visible || !t.isVisible) || t.document.disposition!==turn.source.document.disposition
      || !opposing(t,target) || !t.document.actor || incapacitated(t.document.actor.statuses)
      || !(t.document.actor.system.attributes.hp?.value>0)) return false;
    const g=measureAttackDistance({actionType:'mwak'},t,target,turn.scene);
    return g && g.distance*feet(turn.scene.grid.units)<=5.0001 && attackCover(g,turn.scene.grid,test)!==Infinity;
  });
}

function sneakReady(ctx,turn,target,plan) {
  return levelOf(turn.actor,'rogue') && sneakFeature(turn.actor,ctx.game) && turn.previous?.sneak!==turnKey(turn) &&
    (['simpleR','martialR'].includes(plan.item.system.type?.value) || plan.item.system.properties?.has('fin')) &&
    plan.conditions.mode>=0 && (plan.conditions.mode>0 || adjacentAlly(ctx,turn,target) || duel(ctx,turn,target));
}
export function riderChoices(turn,game) {
  const choices=[], a=turn.actor;
  if (game) for (const r of martialRiders(turn,game)) choices.push([r.id,r.title]);
  if (game) choices.push(...joltChoices(turn,game));
  if (game) choices.push(...battleChoices(turn,game));
  if (game && psionicStrikeChoice(turn,game)) choices.push(['psionic-strike','灵能打击 · 30 尺内武器造成伤害后使用']);
  const whisper=game && whispersChoice(turn,game);
  if (whisper) choices.push([whisper.kind,'低语学院 · 心灵之刃 '+whisper.dice+' 心灵 · 命中消耗一次诗人激励']);
  const divine=smiteSpell(a) ?? passive(a,'divine-smite'), pact=passive(a,'eldritch-smite');
  if (divine && !isScripted(divine) && formSlots(a)) for (const c of slotChoices(a,1)) {
    if (!explicitSmite(divine) || oldSmite(divine,c))
      choices.push(['smite/'+c.slot,'至圣斩 · '+(c.slot==='pact'?'契约 ':'')+c.level+' 环']);
  }
  if (pact && !isScripted(pact) && a.system.spells?.pact?.value && formSlots(a))
    choices.push(['eldritch/pact','魔能斩击 · 契约位']);
  if (levelOf(a,'monk')>=5 && passive(a,'stunning-strike')) choices.push(['stun','震慑拳 · 1 气']);
  const favored=passive(a,'favored-foe');
  if (favored && !isScripted(favored) && !ongoing(a,'rage') && concentrating(a).length<=1 && !pendingSmite(turn))
    choices.push(['favored','夙敌 · '+(concentrating(a).length?'命中后替换当前专注':'命中后开始专注')]);
  if (levelOf(a,'druid')>=7 && passive(a,'primal-strike') && !enabledOnTurn(turn,'primal-strike'))
    for (const [element,name] of [['cold','寒冷'],['fire','火焰'],['lightning','闪电'],['thunder','雷鸣']])
      choices.push(['primal/'+element,'原初打击 · '+name]);
  if (levelOf(a,'ranger')>=3 && passive(a,'dread-ambusher') && !enabledOnTurn(turn,'dreadful-strike') &&
    feat(a,'dread-ambusher').system.source?.rules!=='2014') choices.push(['dread','恐惧打击 · 心灵']);
  return choices;
}

// An explicit choice arms one attack. The GM validates it before a roll;
// misses and Shield never call the payment continuation.
export function riderPlan(ctx,turn,weapon,choice,plan,target) {
  if (!choice) return;
  if (typeof choice!=='string' || choice.length>80) throw Error('追加能力编号无效');
  if (choice.startsWith('jolt/')) return planJolt(ctx,turn,weapon,choice,plan);
  if (/^(maneuver|focus)\//.test(choice)) return battlePlan(ctx,turn,weapon,choice);
  if (choice==='psionic-strike') return psionicStrikePlan(ctx,turn,weapon,plan);
  if (choice==='whispers-blades') return whispersPlan(ctx,turn,weapon);
  if (/^(brutal\/|cunning\/|empowered$)/.test(choice)) {
    const pick=martialPlan(ctx,turn,weapon,choice,plan,target);
    if (pick.kind==='cunning' && target && !sneakReady(ctx,turn,target,plan)) throw Error('未满足偷袭条件');
    return pick;
  }
  const a=turn.actor, melee=weapon.group==='melee';
  if (!riderChoices(turn).some(([id])=>id===choice)) throw Error('所选追加能力或资源已变化');
  if (choice.startsWith('primal/')) {
    const item=passive(a,'primal-strike');
    if (!modernRules(ctx.game,item) || !matchesCost(item,null,'free') ||
      turn.current.id!==turn.combat.combatant.id || unarmedStrike(weapon) && !wildShape(a))
      throw Error('原初打击仅限本人回合使用武器或兽形攻击');
    return {kind:'primal',type:choice.split('/')[1]};
  }
  if (choice==='dread') {
    const item=passive(a,'dread-ambusher');
    if (!modernRules(ctx.game,item) || turn.current.id!==turn.combat.combatant.id || unarmedStrike(weapon))
      throw Error('新版恐惧打击需要本人回合的武器攻击');
    return {kind:'dread',item,pool:hitPool(item,featurePool(a,[],1,item))};
  }
  if (choice==='favored') {
    const item=feat(a,'favored-foe'), pool=featurePool(a,[],1,item);
    const scaled=[...item.system.activities.values()].find(x=>x.type==='damage' && !isScripted(item,x));
    if (!scaled || !levelOf(a,'ranger') || turn.record?.favoredAt===turnKey(turn) ||
      ctx.game.settings.get('dnd5e','disableConcentration')) throw Error('本回合不能启用夙敌');
    return {kind:'favored',pool:hitPool(item,pool),item,scaled,replace:concentrating(a)[0]?.id};
  }
  if (choice==='stun') {
    const item=feat(a,'stunning-strike'), modern=modernRules(ctx.game,item);
    const dc=8+a.system.attributes.prof+a.system.abilities?.wis?.mod;
    if ((modern?!monkWeapon(weapon.item,true) && !unarmedStrike(weapon):!melee) || !Number.isInteger(dc) ||
      modern && turn.record?.stunnedAt===turnKey(turn))
      throw Error('无法发动震慑拳');
    return {kind:'stun',pool:hitPool(item,monkPool(turn)),item,dc,modern};
  }
  const [kind,slot]=choice.split('/'), pick=slotChoices(a,1).find(c=>c.slot===slot);
  const item=kind==='smite' ? smiteSpell(a) ?? passive(a,'divine-smite') : passive(a,'eldritch-smite');
  if (!item || !pick || kind==='smite' && (!melee || item.type==='feat' &&
    (modernRules(ctx.game,item) || unarmedStrike(weapon) || levelOf(a,'paladin')<2)))
    throw Error('这次攻击不能使用该斩击');
  if (kind==='eldritch') {
    if (turn.record?.eldritchAt===turnKey(turn) || !pactWeapon(weapon.item))
      throw Error('魔能斩击要求可确认的契约武器且每回合一次');
  }
  if (item.type==='spell') {
    const activities=[...item.system.activities.values()].filter(a=>a.type==='damage' && a.activation?.type==='bonus' &&
      a.visible!==false && a.canUse && (a.activation.value??1)===1 && !a.requiresConcentration && !a.effects?.length);
    const activity=activities[0];
    if (activities.length!==1 || !modernRules(ctx.game,item) || !standardSmite(item,activity,pick.level) ||
      turn.current.id!==turn.combat.combatant.id || turn.bonus || weapon.hew || weapon.offhand || isScripted(item,activity) ||
      item.system.properties?.has('vocal') && silenced(a) || ctx.game.settings.get(ID,'spatialSpells')==='off' ||
      spellLimit(ctx.game,turn,activity,true) || typeof activity.consume!=='function')
      throw Error('缺少可用的惩击附赠动作或环位');
    return {kind,pick,item,activity,cost:spellCost(activity,slot,ctx.game)};
  }
  const explicit=kind==='smite' && explicitSmite(item);
  if (!(explicit?oldSmite(item,pick):matchesCost(item,null,'free'))) throw Error('这项斩击需要在角色卡确认消耗');
  return {kind,pick,item,explicit};
}

function strikeBonus(rule,damage,result,{level,type,stamp,paid,dice}={}) {
  const formula=dice??(typeof rule.dice==='function'?rule.dice(level):rule.dice);
  damagePart(damage,formula,type??rule.type??damage.rolls[0].options.type,rule);
  if (rule.once) (paid??result.payment)[rule.once]=stamp;
  note(result,rule.label);
}

export function markedDamage(turn,target,plan,result,damage,paid,ctx) {
  const {actor,source}=turn;
  for (const e of traitsOf(target.document.actor)) {
    const m=trait(e);
    if (m.combat!==turn.combat.id || m.source!==source.id || !['hex','hunters-mark','favored-foe'].includes(m.key)
      || !actor.effects?.has(m.focus) || m.key==='hunters-mark' && !m.modern && plan.spellAttack) continue;
    if (m.key==='favored-foe') {
      const level=levelOf(actor,'ranger'), stamp=turnKey(turn);
      if (!level || turn.combat.combatant?.id!==turn.current.id || turn.record?.favoredAt===stamp || paid?.favoredAt===stamp) continue;
      strikeBonus(strikes.favored,damage,result,{level,stamp,paid});
      continue;
    }
    if (m.key==='hex') strikeBonus(strikes.hex,damage,result);
    else {
      const slayer=ctx && hunterBenefit(ctx,actor,'foe-slayer',actor.effects.get(m.focus),target.document.actor);
      strikeBonus(strikes.hunter,damage,result,{type:m.modern?'force':undefined,dice:slayer?'1d10':'1d6'});
    }
  }
}

// Carry a verified per-turn charge to the confirmed hit only. Do not put
// a live Item in a receipt or mutate anything when computing advice.
const strikeCosts=new WeakMap();

// Called only for a confirmed hit. Additional dice join the native damage
// configuration before critical scaling, resistance and concentration.
export function weaponRiders(ctx,current,result,damage,commit=false) {
  const {turn,target,plan,rider}=current, {actor}=turn;
  result.payment??={};
  const drink=lifedrinker(ctx.game,turn.actor,current.weapon?.item);
  if (drink) {
    damagePart(damage,String(drink),'necrotic',{magical:true});
    damage.rolls.at(-1).options.allowCritical=false;
    note(result,'饮命者 +'+drink);
  }
  martialDamage(ctx,current,result,damage);
  if (rider?.kind==='maneuver' && !rider.rescue) {
    damage.rolls[0].parts.push('1d'+rider.sides);
    note(result,rider.title+' +1d'+rider.sides);
  }
  if (rider?.kind==='jolt') {
    if (!rider.heal) damagePart(damage,rider.dice,'force',{magical:true});
    note(result,rider.cancelled?'奥能摇荡未选择治疗对象，未花次数':'奥能摇荡 · '+rider.dice);
  }
  const type=damage.rolls[0].options.type;
  const bonus=smiteBonus(ctx,current,result,commit);
  if (bonus) {
    if (bonus.formula) damagePart(damage,bonus.formula,bonus.type,{magical:true});
    note(result,bonus.title);
  }
  if (!current.weapon?.fragment) for (const key of weaponRadiance(ctx,turn,plan)) {
    damagePart(damage,'1d4','radiant',{magical:true});
    note(result,turn.scene.tokenVision || plan.privacy!=='exact'?'光耀附伤':
      key==='divine-favor'?'神恩术':'圣战士披风');
  }
  if (plan.power) damage.rolls[0].parts.push('10');
  if (turn.opening && !hasteAttack(turn,current.weapon) && !current.weapon?.offhand && !current.weapon?.hew &&
    turn.record?.sequence?.[0]!==current.weapon?.key && turn.used+1===turn.limit) {
    strikeBonus(strikes.opening,damage,result);
  }
  if (!plan.range.ranged) {
    const bonus=auraAt(ctx,turn.source,'aura-of-hate');
    if (bonus) {damage.rolls[0].parts.push(String(bonus));note(result,'憎恨灵光 +'+bonus);}
  }
  const rogue=levelOf(actor,'rogue');
  if (rogue && sneakReady(ctx,turn,target,plan)) {
    const cost=rider?.kind==='cunning'?rider.cost:0, n=Math.ceil(rogue/2)-cost;
    if (n>0) strikeBonus(strikes.sneak,damage,result,{level:rogue,stamp:turnKey(turn),dice:n+'d6'});
    else result.payment.sneak=turnKey(turn);
    if (cost) note(result,rider.title);
  }
  const rage=ongoing(actor,'rage'), level=levelOf(actor,'barbarian');
  if (rage && level && plan.activity.ability==='str' && (!plan.range.ranged || trait(rage).modern)) {
    const n=level>=16?4:level>=9?3:2;
    damage.rolls[0].parts.push(String(n));note(result,'狂暴 +'+n);
    const frenzy=passive(actor,'frenzy');
    if (level>=3 && frenzy && modernRules(ctx.game,frenzy) && ongoing(actor,'reckless-attack') &&
      turn.current.id===turn.combat.combatant.id && !enabledOnTurn(turn,'frenzy')) {
      damagePart(damage,n+'d6',type);
      result.payment.techniques=addTechnique(turn,'frenzy');note(result,'狂怒');
    }
  }
  const hp=target.document.actor.system.attributes.hp;
  if (levelOf(actor,'ranger')>=3 && passive(actor,'colossus-slayer') && !unarmedStrike(current.weapon) &&
    hp?.value>0 && hp.value<(hp.effectiveMax??hp.max) && turn.previous?.colossusAt!==turnKey(turn)) {
    strikeBonus(strikes.colossus,damage,result,{stamp:turnKey(turn)});
  }
  const smite=levelOf(actor,'paladin')>=11 && passive(actor,'improved-divine-smite');
  if (!plan.range.ranged && smite) splitSmite(actor,smite,damage);
  if (levelOf(actor,'paladin')>=11 && !plan.range.ranged && (passive(actor,'radiant-strikes') ||
    !unarmedStrike(current.weapon) && smite)) {
    strikeBonus(strikes.radiant,damage,result);
  }
  const blessed=passive(actor,'blessed-strikes'),cost=blessedPool(ctx,turn,blessed);
  if (cost && !current.weapon?.conjured) {
    if (commit) strikeCosts.set(result,cost);
    strikeBonus(strikes.blessed,damage,result,{stamp:turn.cycle});
  } else if (turn.current.id===turn.combat.combatant.id && turn.record?.blessedAt!==turn.cycle) {
    const divine=passive(actor,'divine-strike'), level=levelOf(actor,'cleric');
    if (blessed && modernRules(ctx.game,blessed) && level>=7 &&
        !unarmedStrike(current.weapon) && !passive(actor,'potent-spellcasting')) {
      strikeBonus(strikes.blessed,damage,result,{stamp:turn.cycle,
        dice:level>=14 && passive(actor,'improved-blessed-strikes')?'2d8':undefined});
    } else if (level>=8 && divine) {
      const parts=[...divine.system.activities.values()].filter(a=>a.type==='damage' && !isScripted(divine,a))
        .flatMap(a=>a.damage?.parts ?? []);
      const types=parts.length===1 ? [...(parts[0].types ?? [])] : [];
      const known={'神圣打击（战争）Divine Strike':type,'神圣打击（风暴）Divine Strike':'thunder',
        '神圣打击（诡术）Divine Strike':'poison','神圣打击 Divine Strike':'radiant'};
      const element=types.length===1?types[0]:Object.hasOwn(known,divine.name) && known[divine.name];
      const cost=strikeCost(ctx,actor,divine);
      if (cost!==false && element && Object.hasOwn((ctx.CONFIG??globalThis.CONFIG).DND5E.damageTypes,element)) {
        if (cost) strikeCosts.set(result,cost);
        strikeBonus(strikes.divine,damage,result,{stamp:turn.cycle,type:element,level});
      }
    }
  }
  markedDamage(turn,target,plan,result,damage,undefined,ctx);
  if (rider?.kind==='whispers-blades') {
    damagePart(damage,rider.dice,'psychic',{magical:true});
    result.payment.techniques=[...(result.payment.techniques??addTechnique(turn)),rider.kind];
    note(result,'低语学院 · 心灵之刃 '+rider.dice);
  }
  if (rider?.kind==='favored' && !result.payment.favoredAt) {
    // During preview there is no effect yet. During execution payment has
    // already installed the mark and markedDamage has consumed its turn.
    const level=levelOf(actor,'ranger');
    strikeBonus(strikes.favored,damage,result,{stamp:turnKey(turn),level});
  }
  if (rider?.kind==='primal' || rider?.kind==='dread') {
    const primal=rider.kind==='primal';
    const dice=primal?(levelOf(actor,'druid')>=15 && passive(actor,'improved-elemental-fury')?'2d8':'1d8'):
      levelOf(actor,'ranger')>=11 && passive(actor,'stalkers-flurry')?'2d8':'2d6';
    damagePart(damage,dice,primal?rider.type:'psychic',{magical:true});
    result.payment.techniques=[...(result.payment.techniques??addTechnique(turn)),primal?'primal-strike':'dreadful-strike'];
    note(result,primal?'原初打击':'恐惧打击');
  }
  if (['smite','eldritch'].includes(rider?.kind) && !rider.stopped) {
    const divine=rider.kind==='smite';
    const d8=divine ? (rider.activity ? rider.pick.level+1 : Math.min(5,rider.pick.level+1))
      + Number(['undead','fiend'].includes(typeOf(target))) : rider.pick.level+1;
    strikeBonus(divine?strikes.divineSmite:strikes.eldritchSmite,damage,result,{level:d8});
  }
}

export async function payRider(ctx,current,result,check,reactions) {
  const {turn,rider}=current;
  if (!rider) return;
  if (['primal','brutal','cunning','empowered','psionic-strike'].includes(rider.kind)) return;
  if (rider.kind==='jolt') return payJolt(ctx,current,check);
  if (rider.kind==='maneuver' || rider.kind==='focus') return payManeuver(ctx,current,check);
  if (rider.kind==='whispers-blades') return spendWhispers(ctx,current,check);
  if (rider.kind==='dread') await spendPool(turn.actor,rider.pool,check);
  else if (rider.kind==='favored') {
    const {item,scaled,replace}=rider;
    if (concentrating(turn.actor)[0]?.id!==replace) throw Error('当前专注已变化');
    await spendPool(turn.actor,rider.pool,check);
    const focus=await beginFocus(turn,{concentration:true,scaled,replace,cost:{level:0,base:0},
      when:{rounds:10},statuses:[]},turn.stamp+'/favored',check);
    await grantTrait(turn,current.target.document.actor,'favored-foe','夙敌',{item,rounds:10,focus},check);
  } else if (rider.kind==='stun') {
    await spendPool(turn.actor,rider.pool,check);
    rider.payment={stunnedAt:turnKey(turn)};
  } else if (rider.activity) {
    const counter=await counterSpell(ctx,turn,rider,reactions,check);
    await consumeSpell(rider,{preserveSlot:counter.preserveSlot,game:ctx.game});check();
    rider.payment=spellPayment(turn,rider.activity,!counter.preserveSlot);
    rider.stopped=!!counter.stopped;
    if (rider.stopped) note(result,'至圣斩被反制');
  } else {
    if (rider.explicit && (turn.actor.items.get(rider.item.id)!==rider.item || !oldSmite(rider.item,rider.pick)))
      throw Error('至圣斩消耗已变化，请 GM 核对');
    await spendSlot(turn.actor,rider.pick,check);
    if (rider.kind==='eldritch') rider.payment={eldritchAt:turnKey(turn)};
  }
}
export async function hitEffect(ctx,current,result,check,env,moved) {
  const {turn,target,rider}=current, actor=target.document.actor;
  await martialHit(ctx,current,result,check,env,moved);
  await psionicHit(ctx,current,result,check,env);
  if (rider?.kind==='jolt' && rider.heal) await healJolt(ctx,current,env,check);
  const cost=strikeCosts.get(result);
  if (cost) {strikeCosts.delete(result);await spendPool(turn.actor,cost,check);}
  if ((result.dropped || result.critical) && !turn.bonus && !rider?.payment?.bonus &&
    turn.current.id===turn.combat.combatant.id && current.weapon?.group==='melee' &&
    !current.weapon.natural && !current.weapon.offhand && !current.weapon.hew) {
    const master=passive(turn.actor,'great-weapon-master');
    if (master) {
      result.payment.hew=modernRules(ctx.game,master) ? current.weapon.item.id : '*';
      note(result,'可用乘胜追击');
    }
  }
  if (rider?.kind!=='stun' || !(actor.system.attributes.hp.value>0)) return;
  const plan=savePlan(actor,{item:rider.item,statuses:[{status:'stunned'}],
    save:{ability:'con',dc:rider.dc,onSave:'none'}},0,ctx.CONFIG ?? globalThis.CONFIG,0,ctx.game);
  const save=await rollSave(actor,plan,ctx,check);
  result.rolls.push(...saveRolls(save));
  note(result,'震慑拳 · '+save.label);
  if (!save.success) {
    const applied=await grantTrait(turn,actor,'stunned','震慑拳',{item:rider.item,statuses:['stunned'],end:!rider.modern},check);
    if (applied) for (const e of concentrating(actor)) {check();await endFocus(actor,e.id);}
    note(result,applied?'震慑':'免疫震慑');
  } else if (rider.modern) {
    await grantTrait(turn,actor,'stun-opening','震慑拳 · 下一击优势',{item:rider.item},check);
    await grantTrait(turn,actor,'stagger','震慑拳 · 速度减半',{item:rider.item,statuses:[ID+'-stagger']},check);
    note(result,'速度减半 · 下一击优势');
  }
}

