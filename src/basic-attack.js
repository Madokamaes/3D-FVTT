import { creatureType } from './combat-creature.js';
import { isDead } from './combat-death.js';
import { activeProtection } from './spell-protection.js';
import { armament } from './armament-state.js';
import { elementBurst,barbsBoon } from './combat-reaction-spells.js';
import { forceCollision,wallEffects } from './spell-barriers.js';
import { pointFear } from './abilities/directed-motion.js';
import { specialSight } from './abilities/wards.js';
import { attackPenalties, curseOn } from './abilities/next-roll.js';
import { ammoRule, arrowSpread } from './abilities/equipment.js';
import { combatAppliesToScene, combatantTokenIdInScene } from './combat-portraits.js';
import { attackConditions, attackCover, attackRange, feet, hitChance, incapacitated, unseen } from './basic-attack-rules.js';
import { ailment,illnessName } from './abilities/endurance.js';
import { measureAttackDistance } from './continuous-range.js';
import { repelled } from './class-personal-wards.js';
import { hunterBenefit } from './class-marks.js';
import { feralSenses } from './class-ranger.js';
import { witchSight } from './class-invocations.js';
import { longBuffAttack } from './class-long-buffs.js';
import { activeBuff, buffAttack } from './class-buffs.js';
import { attackFortune } from './class-fortune.js';

import { ATTACK_MODULE, offhandBlock, weaponChoices } from './combat-loadout.js';
import { combatMovementState, combatResources, hasteAttack, queuedAttack, silenced, spellRestriction } from './combat-resources.js';
import { dodging, feat, featKey, isScripted, nativePower, ongoing, trait, turningEffects, umbralSight } from './class-features.js';
import { monsterAttackConditions } from './monster-passives.js';
import { ammunitionFor, loadingCost } from './combat-ammunition.js';
import { untrainedArmor } from './combat-tests.js';
import { smiteModifier } from './class-smite-spells.js';
import { weaponEnchant } from './class-weapon-enchant.js';
import { oathAttack } from './class-oath-rules.js';
import { elusive, martialFeature, martialThreshold } from './class-martial.js';
import { armamentModifiers } from './armament-modifiers.js';
import { blindFighting } from './class-fighting-styles.js';
import { defenseStyle,styleAttack } from './class-fighting-style-attacks.js';
import { artificerCover, gauntletPulse } from './class-artificer-martial.js';
import { openingModifiers } from './martial-strike.js';
export { ATTACK_MODULE, weaponChoices } from './combat-loadout.js';
const values = list => list?.values?.() ?? [];
const fail = message => { throw new Error(message); };
const value = (game, key) => game.settings.get(ATTACK_MODULE, key);
const owned = (doc, user) => user.isGM || doc?.actor?.testUserPermission?.(user, 'OWNER') === true;
const publicToken = (token, adjudicating = false) => token?.document && !token.document.hidden && !token.document.isSecret
  && !token.isPreview && (adjudicating || token.isVisible === true && token.visible === true);

export function opposing(source, target) {
  const a = source?.document?.disposition, b = target?.document?.disposition;
  return (a === 1 && b === -1) || (a === -1 && b === 1);
}

function features(actor) {
  return new Set([...values(actor.items)].filter(i => i.type === 'feat').map(featKey));
}

function heavyPenalty(actor, item, ranged, rules) {
  if (!item.system.properties?.has('hvy')) return;
  if (rules === 'legacy' && ['tiny', 'sm'].includes(actor.system.traits?.size)) return '重型武器 · 体型过小';
  if (rules === 'modern' && actor.system.abilities?.[ranged ? 'dex' : 'str']?.value < 13)
    return ranged ? '重型武器 · 敏捷不足' : '重型武器 · 力量不足';
}

export function attackTurn({ game, canvas }, user = game?.user, {movementOnly=false,spellOnly=false} = {}) {
  const combat = game?.combat, scene = canvas?.scene, current = combat?.combatant;
  if (game?.system?.id !== 'dnd5e' || !combat?.started || !canvas?.ready || !scene || !current || !user
    || !game.ready || game.socket?.connected !== true || !combatAppliesToScene(combat, scene.id)
    || !['auto','confirm'].includes(value(game, spellOnly ? 'spatialSpells' : 'basicAttacks'))) return null;
  const id = combatantTokenIdInScene(current, { sceneId: scene.id, gm: user.isGM });
  const source = id && canvas.tokens.get(id), doc = source?.document;
  if (!doc || doc.parent !== scene || !publicToken(source, game.user.isGM) || !owned(doc, user) || !doc.actor) return null;
  // Store per-combatant, on the GM-owned Combat. Reordering initiative, changing
  // weapons, reopening 3D or selecting another token must not give a fresh action.
  return (movementOnly ? combatMovementState : combatResources)(combat, current, scene, source,game);
}

// Offer the bonus separately so neither a critical hit nor a defeat
// silently chooses a victim or spends the character's bonus action.
export function turnWeapons(turn,base=weaponChoices(turn.actor)) {
  if (turn?.haste && !turn.record?.sequence?.length) {
    const first=base.filter(w=>!hasteAttack(turn,w) && hasteAttack(turn,{...w,haste:true}))
      .map(w=>({...w,haste:true,key:w.key+'/haste',label:'加速 · '+w.label}));
    if (first.length) base=[...base,...first];
  }
  const key=turn?.record?.hew;
  if (!key || turn.bonus || turn.record?.sequence?.length) return base;
  const master=feat(turn.actor,'great-weapon-master');
  if (!master || isScripted(master)) return base;
  const extra=base.filter(w=>w.group==='melee' && !w.offhand && !w.haste && !w.natural && (key==='*'||key===w.item.id))
    .map(w=>({...w,hew:true,key:w.key+'/hew',label:'乘胜追击 · '+w.item.name}));
  return [...base,...extra];
}

export function attackBlock(ctx, turn, weapon) {
  if (ctx.game.paused) return '游戏暂停中';
  if (ctx.targetPolicy?.busy || ctx.targetSelector?.isActive) return '请先完成当前动作或目标选择';
  if (!ctx.game.users?.activeGM) return '需要在线 GM 结算';
  if (ctx.game.user !== ctx.game.users.activeGM && ctx.game.settings.get('core', 'rollMode') === 'selfroll')
    return '个人暗骰请使用角色卡，单击普攻需要 GM 结算';
  if (turn.record?.pending) return '上次攻击尚未结清，请等待或由 GM 核对';
  if (turn.reactionPending) return '反应尚未结清，请等待或由 GM 核对';
  if (turn.surprised) return '受突袭，有野性直觉时可先进入狂暴';
  if (turn.commanded) return '受命令术限制，本回合禁止行动和主动移动';
  if (turn.lethargic) return '加速术结束，虚弱至本人下一回合结束';
  if (spellRestriction(turn.actor,turn.combat,'approach')) return '魅惑期间只能安全接近施法者';
  if (spellRestriction(turn.actor,turn.combat,'flee') && turn.actor.statuses.has('frightened') && !turn.action)
    return '恐惧术要求先疾走远离来源';
  if (turningEffects(turn).length) return '受驱散亡灵限制，无法主动攻击';
  const quick=hasteAttack(turn,weapon);
  if (weapon?.haste && !quick) return '加速动作不可用或不是单次武器攻击';
  if (weapon?.group==='ranged') {
    try {
      if (!quick) loadingCost(turn,weapon);
      const reason=ammunitionFor(ctx.game,turn,weapon)?.reason;
      if (reason) return reason;
    } catch (e) {return e.message;}
  }
  if (weapon?.hew) {
    if (turn.bonus || !turn.record?.hew || turn.record.hew!=='*' && turn.record.hew!==weapon.item.id)
      return '乘胜追击或附赠动作已失效';
  } else if (weapon?.offhand) {
    const error = offhandBlock(turn, weapon, ctx.game.settings.get('dnd5e', 'rulesVersion'));
    if (error) return error;
  } else if (!quick && !queuedAttack(turn,weapon)) {
    if (turn.action && turn.action !== 'attack') return '本回合已使用其他动作';
    if (turn.used >= turn.limit) return '本回合的攻击次数已用完';
    if (turn.pactOnly && weapon?.item?.id!==turn.pactOnly) return '本次额外攻击限同一契约武器';
  }
  if (turn.current.defeated || turn.actor.system?.attributes?.hp?.value <= 0 || incapacitated(turn.actor.statuses))
    return '当前人物无法行动';
  return null;
}

export function poseStamp(token) {
  const d = token.document, p = d._source ?? d;
  return [d.id, d.actorId, p.x, p.y, p.elevation, p.width, p.height, d.disposition].join('/');
}

export const bodyStamp = token => [poseStamp(token),token.document._stats?.modifiedTime].join('/');

export function attackIntent(turn, weapon, target, plan) {
  return { turn: turn.stamp, actor: bodyStamp(turn.source), targetId: target.id, target: bodyStamp(target),
    revision: [turn.actor._stats?.modifiedTime, weapon.item._stats?.modifiedTime].join('/'),
    geometry: plan && [plan.range.distance, plan.range.normal, plan.range.max, plan.range.hit, plan.terrain,
      plan.ammo?.stamp,...(plan.deflected?['wind']:[]),...(plan.water?['water']:[]),...(plan.turbulent?['gale']:[]),
      ...(plan.circle?['circle']:[])].join('/'),
    ...(plan?.fragments?{fragments:plan.fragments.map(e=>e.stamp)}:{}),
    weapon: weapon.key, previous: turn.record?.id ?? '', used: turn.used };
}

// Sight is mutual by default. Only an endpoint inside a marked cloud or
// magical darkness matters. Time of day, the camera and explored fog do not.
export function obscured(scene, body, statuses) {
  if (['fog-cloud','darkness','heavily-obscured','heavilyobscured'].some(id => statuses?.has(id))) return true;
  for (const t of values(scene.templates)) {
    if (t.hidden || t.t !== 'circle' || !t.flags?.[ATTACK_MODULE]?.obscures || !(t.distance > 0)) continue;
    const scale = scene.grid.distance / scene.grid.size;
    const gap = Math.hypot((t.x - body.x) * scale, (t.y - body.y) * scale,
      t.elevation - (body.top + body.elevation) / 2);
    const shape=t.flags[ATTACK_MODULE].volume?.shape;
    if (shape?.kind==='cylinder') {
      const h=(body.top+body.elevation)/2-t.elevation;
      if (h>=0 && h<shape.height && Math.hypot(t.x-body.x,t.y-body.y)*scale<=t.distance) return true;
    } else if (gap <= t.distance) return true;
  }
  return false;
}

export function collisionTest(ctx) {
  const config = ctx.CONFIG ?? globalThis.CONFIG;
  const levels = ctx.game.modules?.get('levels');
  const api = config?.Levels?.API;
  if (levels?.active && /^6\./.test(levels.version) && typeof api?.testCollision === 'function'
    && ctx.game.modules.get('wall-height')?.active) return forceCollision(ctx,(a,b)=>api.testCollision(a,b,'collision'));
  fail('三维攻击需要 Levels 6 和 Wall Height 检查门、墙及楼板');
}

const metalArmor=new Set(['chainshirt','chainmail','scalemail','breastplate','halfplate','splint','splintarmor','ringmail','plate']);
export function metalSuit(item) {
  const s=item.system;
  if (item.type!=='equipment' || !s.equipped || !['light','medium','heavy'].includes(s.type?.value)) return false;
  return item.flags?.[ATTACK_MODULE]?.combat?.metalArmor??metalArmor.has(s.type.baseItem);
}
function wearsMetal(actor) {
  for (const item of values(actor.items)) if (metalSuit(item)===true) return true;
  return false;
}

// Only adjust the combat modifiers for an already-authorized token.
// Never change a token's visibility, the Actor's statuses or its lights.
export function combatSight(actor,combat,viewer,game,distance) {
  const status=actor?.statuses??new Set();
  if (!status.has('invisible')) return status;
  const detected=viewer && (activeProtection(viewer.document.actor,'see-invisibility',game) ||
    specialSight(viewer.document.actor,distance) || blindFighting(viewer.document.actor,distance,game) ||
    witchSight(game,viewer.document.actor,distance) ||
    spellRestriction(actor,combat,'mindSpike',viewer.id));
  const outlined=spellRestriction(actor,combat,'faerieFire') || spellRestriction(actor,combat,'radiance') ||
    smiteModifier(ongoing(actor,'branding-smite'),combat) && actor.system.traits?.ci?.value?.has('invisible');
  if (!detected && !outlined) return status;
  const visible=new Set(status);
  visible.delete('invisible');
  return visible;
}

function threatened(ctx, turn, collision, strict) {
  const { source, scene } = turn;
  for (const token of ctx.canvas.tokens.placeables) {
    if (!opposing(source, token) || !publicToken(token, ctx.game.user.isGM)) continue;
    const gap = measureAttackDistance({ actionType: 'mwak' }, source, token, scene);
    if (!gap || gap.distance * feet(scene.grid.units) > 5 + 1e-7) continue;
    const status = strict ? undefined : token.document.actor?.statuses;
    const distance=gap.distance*feet(scene.grid.units);
    if (unseen(combatSight(turn.actor,turn.combat,strict?null:token,ctx.game,distance)) ||
      !strict && umbralSight(ctx,source,token,distance)) continue;
    if (status && (incapacitated(status) || status.has('blinded')) || obscured(scene, gap.dest, status)) continue;
    if (attackCover({ origin: gap.dest, dest: gap.origin }, scene.grid, collision) !== Infinity) return true;
  }
  return false;
}

export function fearSources(ctx,turn) {
  if (!turn.actor.statuses?.has('frightened')) return [];
  const sources=new Set();
  for (const effect of turn.actor.effects?.values?.()??[]) {
    if (effect.disabled || effect.isSuppressed) continue;
    const technique=trait(effect);
    if (technique?.key==='wrathful-smite' && !smiteModifier(effect,turn.combat)) continue;
    const m=['dreadful-aspect','turn-undead','wrathful-smite','battle-menace'].includes(technique?.key)?technique:
      effect.statuses?.has('frightened') && effect.flags?.[ATTACK_MODULE]?.spellCondition;
    if (!m?.source || m.pointFear || m.combat!==turn.combat?.id) continue;
    const token=ctx.canvas.tokens.get(m.source);
    if (token && token!==turn.source && token.document.parent===turn.scene &&
      (ctx.game.user.isGM || publicToken(token,false))) sources.add(token);
  }
  return [...sources];
}

export function prepareAttack(ctx, turn, weapon, target, { execute = false, user = ctx.game.user, power = false, fragments, visible, rider, compelled = false } = {}) {
  const { source, actor, scene } = turn;
  // Compelled targets come exclusively from the active GM's effect picker.
  const forced=compelled && execute && user===ctx.game.user && user.isGM &&
    ctx.game.users.activeGM===user && weapon.group==='melee' && source!==target;
  if (!forced && !opposing(source, target) || !publicToken(target, execute && ctx.game.user.isGM) || target.document.parent !== scene
    || target.document.actorId === source.document.actorId && target.document.actorLink && source.document.actorLink)
    fail('请选择可见的敌对目标');
  if (execute && !ctx.game.user.isGM) fail('需要 GM 执行攻击');
  const { activity, attackMode, item } = weapon;
  const range = weapon.spellRange ?? attackRange(weapon, source, target, scene);
  if (spellRestriction(turn.actor,turn.combat,'gaseous')) return {range,reason:'气化形体期间不能攻击'};
  if (spellRestriction(turn.actor,turn.combat,'control',target.id)) return {range,reason:'不能攻击魅惑者'};
  if (range.outside) return { range, reason: range.ranged ? '超出最大射程' : '超出近战触及范围' };
  const collision = collisionTest(ctx);
  const privacy = user.isGM && !execute ? 'exact' : value(ctx.game, 'attackDisclosure');
  const strict = !execute && !['exact','band'].includes(privacy);
  const defender = strict ? null : target.document.actor;
  if (spellRestriction(defender,turn.combat,'banished')) return {range,reason:'目标暂离战场'};
  if (target!==turn.source && (spellRestriction(actor,turn.combat,'sealed') || spellRestriction(defender,turn.combat,'sealed')))
    return {range,reason:'行动者或目标与战场隔绝，无法攻击'};
  if (defender && isDead(ctx,defender)) return { range, reason: '目标已死亡' };
  const armor = defender?.system?.attributes?.ac;
  const defense = armor?.value;
  // dnd5e 5.2 already includes ac.cover in ac.value. Keep the better cover
  // source without stacking, and preserve a configured minimum AC.
  const nativeCover = Number.isFinite(armor?.cover) ? armor.cover : 0;
  const walls=wallEffects(ctx,range.origin,range.dest,source.document,weapon.shot?.cast);
  if (walls.tempest && range.ranged && !weapon.spellRange && item.type==='weapon')
    return {range,reason:'复仇风暴的狂风和冻雨阻止远程武器攻击'};
  if (walls.shell && !range.ranged && !weapon.spellRange && !item.system.properties?.has('rch'))
    return {range,reason:'防活物护罩阻挡普通近战触及'};
  const terrain = Math.max(walls.cover,attackCover(range, scene.grid, collision));
  const obstruction = Math.max(nativeCover, terrain,strict?0:artificerCover(ctx,target),
    !strict && activeBuff(ctx,defender,'fizbans-platinum-shield')?2:0);
  if (obstruction === Infinity || defender?.statuses?.has('coverTotal'))
    return { range, reason: '全掩护，无法攻击', blockedPath:terrain===Infinity && !defender?.statuses?.has('coverTotal') };
  if (execute && (!Number.isFinite(defense) || !Number.isFinite(defender?.system?.attributes?.hp?.value)
    || typeof defender.applyDamage !== 'function')) fail('目标无法结算普通攻击');
  const feats = features(actor);
  const sharp = range.ranged && activity.actionType === 'rwak' && feats.has('sharpshooter');
  const ignoreClose = feats.has('crossbow-expert') || feats.has('gunner')
    || (sharp && [...values(actor.items)].some(i => i.system?.identifier === 'sharpshooter' && i.system.source?.rules === '2024'));
  const cover = sharp ? 0 : obstruction;
  const base = armor?.base + armor?.shield + armor?.bonus;
  const uncovered = defense === armor?.min && Number.isFinite(base) ? base : defense - nativeCover;
  const ac = Number.isFinite(defense) ? Math.max(armor.min ?? 0, uncovered + cover + defenseStyle(ctx.game,defender)) : null;
  const inCloud = obscured(scene, range.origin, actor.statuses);
  const rules = ctx.game.settings.get('dnd5e', 'rulesVersion');
  const fog=inCloud || walls.opaque || obscured(scene, range.dest, defender?.statuses);
  const seen=combatSight(defender,turn.combat,source,ctx.game,range.distance);
  // The secondary arrows require actual sight. A GM can see the whole
  // board even when the shooter is blinded or standing inside a cloud.
  if (weapon.fragment && (fog || actor.statuses.has('blinded') || unseen(seen) ||
      !strict && umbralSight(ctx,target,source,range.distance)))
    return {range,reason:'无法看见多靶箭次目标'};
  const blindSelf=!unseen(seen) && blindFighting(actor,range.distance,ctx.game);
  const blindTarget=!strict && !actor.statuses.has('hidden') && !actor.statuses.has('hiding') &&
    blindFighting(defender,range.distance,ctx.game);
  const dark=!strict && !fog && !blindTarget && umbralSight(ctx,source,target,range.distance);
  const conditions = attackConditions(range, combatSight(actor,turn.combat,strict?null:target,ctx.game,range.distance), seen, {
    ignoreLong: sharp, ignoreClose, dodge:dodging(defender) && !dark, obscured:fog, blindSelf,blindTarget,
    feral:(fog || unseen(seen)) && feralSenses(ctx.game,actor),
    heavy: !weapon.spellRange && heavyPenalty(actor, item, range.ranged, rules),
    // Modern exhaustion is already included by getAttackData.
    exhausted: rules === 'legacy' && actor.system.attributes?.exhaustion >= 3,
    threatened: range.ranged && !ignoreClose && !inCloud && threatened(ctx, turn, collision, strict)
  });
  if (defender && !fog && !actor.statuses.has('blinded') && !unseen(seen) &&
      spellRestriction(defender,turn.combat,'faerieFire')) conditions.advantage.push('妖火显形');
  if (defender && weapon.spellRange && activity.actionType==='msak' && item.type==='spell' &&
      item.system.identifier==='shocking-grasp' && (item.system.source?.rules==='2014' ||
      !item.system.source?.rules && rules==='legacy') && wearsMetal(defender))
    conditions.advantage.push('电爪 · 对方穿着金属护甲');
  if (creatureType(actor)==='undead' && spellRestriction(actor,turn.combat,'chillTouch',target.id))
    conditions.disadvantage.push('冻寒之触 · 亡灵攻击施法者');
  if (repelled(ctx,defender,actor)) conditions.disadvantage.push('防护善恶');
  if (walls.circle) conditions.disadvantage.push('防护法阵');
  if ((walls.water || walls.turbulent) && range.ranged && !weapon.spellRange && item.type==='weapon')
    conditions.disadvantage.push(walls.water?'水墙术':'强风干扰');
  if (spellRestriction(actor,turn.combat,'aged')) conditions.disadvantage.push('时光蹂躏');
  if (spellRestriction(actor,turn.combat,'seared')) conditions.disadvantage.push('灼热金属');
  if (spellRestriction(actor,turn.combat,'sickened')) conditions.disadvantage.push('摄心目光 · 患病');
  if (spellRestriction(actor,turn.combat,'pain')) conditions.disadvantage.push('律令痛苦');
  if (spellRestriction(actor,turn.combat,'dancing')) conditions.disadvantage.push('奥图迷舞');
  if (defender!==actor && spellRestriction(defender,turn.combat,'dancing')) conditions.advantage.push('对方正在跳舞');
  if (spellRestriction(defender,turn.combat,'holyWard') &&
    ['celestial','elemental','fey','fiend','undead'].includes(creatureType(actor)))
    conditions.disadvantage.push('反制善恶');
  if (spellRestriction(actor,turn.combat,'duel') && !spellRestriction(actor,turn.combat,'duel',target.id))
    conditions.disadvantage.push('强令对决 · 攻击其他生物');
  const reckless=ongoing(actor,'reckless-attack');
  if (!actor.statuses?.has('blinded') && (pointFear(ctx,turn) || fearSources(ctx,turn).some(t=>{
    const g=measureAttackDistance({actionType:'rsak'},source,t,scene);
    return g && !unseen(combatSight(t.document.actor,turn.combat,source,ctx.game,g.distance*feet(scene.grid.units))) && !obscured(scene,g.dest,t.document.actor?.statuses) && !inCloud &&
      !umbralSight(ctx,t,source,g.distance*feet(scene.grid.units)) &&
      attackCover(g,scene.grid,collision)!==Infinity;
  }))) conditions.disadvantage.push('恐慌');
  if (reckless && activity.ability==='str' && !weapon.spellRange && (!range.ranged || reckless.flags[ATTACK_MODULE].technique.modern)
    && (reckless.flags[ATTACK_MODULE].technique.modern || turn.combat?.combatant?.id===turn.current?.id))
    conditions.advantage.push('鲁莽攻击');
  if (ongoing(defender,'reckless-attack')) conditions.advantage.push('对方鲁莽攻击');
  if (ongoing(defender,'guiding-bolt')) conditions.advantage.push('曳光弹');
  if (ongoing(defender,'stun-opening')) conditions.advantage.push('震慑拳破绽');
  monsterAttackConditions(ctx,turn,target,conditions,collision,strict);
  const training=untrainedArmor(ctx,actor,activity.ability,'attack');
  if (training) conditions.disadvantage.push(training);
  const sickness=['str','dex'].includes(activity.ability) && ailment(actor,activity.ability);
  if (sickness) conditions.disadvantage.push(illnessName(sickness));
  if (dark) conditions.advantage.push('幽域视觉');
  if (!strict && !fog && !blindSelf && umbralSight(ctx,target,source,range.distance)) conditions.disadvantage.push('对方幽域视觉');
  const detects=blindSelf || specialSight(actor,range.distance) || witchSight(ctx.game,actor,range.distance);
  if (!strict && activeProtection(defender,'blur',ctx.game) && !detects)
    conditions.disadvantage.push('朦胧术');
  if (curseOn(actor,turn.combat,'attack',target.id)) conditions.disadvantage.push('降咒');
  if (spellRestriction(actor,turn.combat,'staggeringSmite')) conditions.disadvantage.push('惊惧斩');
  const consumePenalty=attackPenalties(actor,turn.combat,activity.actionType,conditions);
  if (weapon.sorcery) conditions.advantage.push('天生魔力');
  if (weapon.shot?.advantage) conditions.advantage.push('暴风法球 · 目标在球内');
  if (weapon.shadowAdvantage) conditions.advantage.push('幽影刃 · 微光或黑暗');
  if (gauntletPulse(ctx,turn,target)) conditions.disadvantage.push('雷霆战拳 · 干扰脉冲');
  if (range.ranged && activity.actionType==='rwak' && !strict &&
      armament(ctx.game,defender,'investiture-of-wind')) conditions.disadvantage.push('清风赋权');
  if (defender && hunterBenefit(ctx,actor,'precise-hunter',null,defender)) conditions.advantage.push('精准猎手');
  const opening=openingModifiers(ctx,turn,target,defender,conditions);
  const enchant=weapon.spellRange?null:weaponEnchant(ctx,turn,item);
  const sacred=oathAttack(ctx,turn,target,conditions,!actor.statuses.has('blinded') && !detects,weapon);
  if (walls.prism<7) {
    const magic=!!(weapon.spellRange || enchant || sacred || item.system.properties?.has('mgc'));
    if (weapon.spellRange && walls.prism<=5 || range.ranged && walls.prism<=(magic?1:0))
      return {range,reason:'虹光法墙阻挡该项攻击'};
  }
  const silver=barbsBoon(ctx.game,actor,conditions.advantage,ctx.nativeRoll);
  const arm=armamentModifiers(ctx,turn,weapon,target,conditions,range,enchant);
  const speech=longBuffAttack(ctx,actor,defender,conditions);
  const mirror=buffAttack(ctx,actor,defender,conditions,range,detects,fog);
  if (elusive(ctx,defender)) conditions.advantage.length=0;
  if (typeof rider==='string' && rider.startsWith('brutal/')) {
    if (!conditions.advantage.includes('鲁莽攻击') || conditions.disadvantage.length)
      return {range,reason:'猛力打击需要可放弃的鲁莽攻击优势'};
    conditions.advantage.length=0;
    conditions.forgone=true;
  }
  conditions.mode=Number(!!conditions.advantage.length)-Number(!!conditions.disadvantage.length);
  const criticalSuccess = martialThreshold(ctx,turn,weapon);
  const config = ctx.CONFIG ?? globalThis.CONFIG;
  const elvenAccuracy = actor.getFlag('dnd5e','elvenAccuracy') === true
    && config.DND5E.characterFlags.elvenAccuracy.abilities.includes(arm?.ability??activity.ability);
  const halflingLucky = actor.getFlag('dnd5e','halflingLucky') === true;
  const { parts, data } = activity.getAttackData({ attackMode });
  if (power) {
    const key=range.ranged?'sharpshooter':'great-weapon-master', feature=feat(actor,key);
    const old=feature && (feature.system.source?.rules==='2014' || !feature.system.source?.rules && rules==='legacy');
    const proficient=item.system.prof?.hasProficiency ?? item.system.proficient;
    if (nativePower(actor,feature)) fail('角色卡已启用此专长的效果，请关闭三维强力攻击以免重复');
    if (!old || isScripted(feature) || !proficient || weapon.spellRange || weapon.natural ||
      (range.ranged ? !['simpleR','martialR'].includes(item.system.type?.value) : !item.system.properties?.has('hvy')))
      fail('强力攻击需要对应的旧版专长与熟练的远程或重型近战武器');
  }
  const roll = { data, parts: range.hit ? [...parts, String(range.hit)] : parts.slice(),
    options: { attackMode, criticalSuccess, elvenAccuracy, halflingLucky,
      advantage: conditions.mode > 0, disadvantage: conditions.mode < 0 } };
  if (power) roll.parts.push('-5');
  const style=styleAttack(ctx,actor,weapon,range,roll);
  if (opening.bonus) roll.parts.push(String(opening.bonus));
  if (arm?.offset) roll.parts.push(String(arm.offset));
  if (enchant?.rank) roll.parts.push(String(enchant.rank));
  if (sacred) roll.parts.push(String(sacred));
  const formula = config.Dice.BasicRoll.replaceFormulaData(roll.parts.join(' + '), data);
  const chance = hitChance({ formula, ac, mode: conditions.mode, criticalSuccess, halflingLucky, elvenAccuracy });
  const ammo=weapon.fragment?null:ammunitionFor(ctx.game,turn,weapon);
  const result={ range, cover, terrain, obstruction, conditions, roll, ac, chance, privacy, formula, item, activity, attackMode, power, ammo };
  // Awareness of location alone is not sight. Keep all native targeting
  // and visibility checks, and never post this local preview to chat.
  if (!execute && !strict && unseen(seen) && range.distance<=10.0001 && publicToken(target) &&
      !actor.statuses.has('deafened') && !silenced(actor) && !silenced(defender) &&
      martialFeature(actor,'blindsense','rogue',14,ctx.game,false)) result.bySound=true;
  if (arm) result.arm=arm;
  if (style) result.style=style;
  if (walls.water) result.water=true;
  if (walls.turbulent) result.turbulent=true;
  if (walls.circle) result.circle=true;
  if (arm?.lightning && weapon.arrow) result.reason='闪电箭矢与特殊弹药的组合请 GM 核对';
  if (walls.wind && range.ranged && !weapon.spellRange && item.type==='weapon' &&
      ['simpleR','martialR','simpleM','martialM'].includes(item.system.type?.value)) {
    result.deflected=true;
    result.chance=0;
  }
  if (execute && consumePenalty) result.consumePenalty=consumePenalty;
  if (execute && mirror) result.mirror=mirror;
  if (execute && !result.deflected) result.fortune=attackFortune(ctx,actor,defender);
  if (item.type==='weapon' && !weapon.natural && !weapon.spellRange && !weapon.fragment)
    result.sizeVariant=activeBuff(ctx,actor,'enlargereduce')?.variant;
  if (execute) result.burst=elementBurst(ctx,turn,range);
  if (execute) result.afterRoll=speech || arm || result.burst || silver?async(hit,guard)=>{
    guard();speech?.(hit);await opening.finish?.(hit,guard);
    await arm?.finish(guard);
    await result.burst?.finish(hit,guard);
    await silver?.(guard);
  }:opening.finish;
  if (enchant) result.enchant=enchant;
  if (sacred) result.sacred=sacred;
  if (ammoRule(ammo?.kind)?.spread) {
    const verified=execute?[]:undefined;
    result.fragments=arrowFan(ctx,turn,weapon,target,{execute,user,fragments,visible,collision,verified});
    if (execute && JSON.stringify(verified)!==JSON.stringify(fragments)) fail('多靶箭目标或位置已变化');
    if (!result.fragments.length) result.reason='多靶箭需要 '+arrowSpread.range+' 尺内还有可见敌人';
  }
  return result;
}

// Secondary targets are fixed before the primary roll. A change after that
// roll may cancel a fragment but must never redirect it to a different body.
export function arrowFan(ctx,turn,weapon,primary,{execute,user,fragments,visible,collision=collisionTest(ctx),verified}) {
  if (execute && (!Array.isArray(fragments) || fragments.length>arrowSpread.limit || fragments.some(a=>
    !Array.isArray(a) || a.length!==3 || typeof a[0]!=='string' || a[0].length>64)))
    fail('多靶箭目标数据无效');
  const {canvas}=ctx, scene=turn.scene;
  const privateHP=!user.isGM && value(ctx.game,'attackDisclosure')==='strict';
  const strict=!execute && !user.isGM && !['exact','band'].includes(value(ctx.game,'attackDisclosure'));
  const list=execute?fragments.map(([id])=>canvas.tokens.get(id)):canvas.tokens.placeables;
  const seen=new Set([primary.document.actor]), eligible=[];
  const w={...weapon,arrow:null,kind:null,fragment:true};
  for (const t of list) {
    const d=t?.document,a=d?.actor;
    if (!a || seen.has(a) || d.parent!==scene || !opposing(turn.source,t) ||
        !publicToken(t,execute && ctx.game.user.isGM) || visible && !visible.has(t.id) ||
        ['pending','paused'].includes(d.movement?.state) || !strict && unseen(combatSight(a,turn.combat,turn.source,ctx.game))) continue;
    const gap=measureAttackDistance({actionType:'rwak'},primary,t,scene);
    if (!gap || gap.distance*feet(scene.grid.units)>arrowSpread.range+.00001 || attackCover(gap,scene.grid,collision)===Infinity) continue;
    // Strict previews cannot inspect HP. The GM can omit a downed secondary
    // only after verifying its original public position and line of fire.
    // Never substitute a new target, or accept a duplicate or moved token.
    if (!strict && (a.statuses?.has('dead') || a.system?.attributes?.hp?.value<=0)) {
      if (execute && privateHP && verified) {
        const range=attackRange(w,turn.source,t,scene),cover=attackCover(range,scene.grid,collision);
        if (!range.outside && Number.isFinite(cover)) {
          seen.add(a);
          verified.push([t.id,bodyStamp(t),cover]);
        }
      }
      continue;
    }
    const p=prepareAttack(ctx,turn,w,t,{execute,user});
    if (p.reason) continue;
    seen.add(a);
    verified?.push([t.id,bodyStamp(t),p.terrain]);
    eligible.push({target:t,actor:a,plan:p,weapon:w,turn,distance:gap.distance,
      stamp:[t.id,bodyStamp(t),p.terrain]});
  }
  if (execute) return eligible;
  const marked=eligible.filter(e=>user.targets?.has(e.target));
  return (marked.length?marked:eligible).sort((a,b)=>a.distance-b.distance || a.target.id.localeCompare(b.target.id)).slice(0,arrowSpread.limit);
}

export const feetText = x => Number(x.toFixed(1)) + ' 尺';
export function attackNotes(plan) {
  const { range, cover, obstruction, conditions } = plan;
  const notes = [];
  if (plan.power) notes.push('强力攻击 · 命中 −5，伤害 +10');
  if (plan.deflected) notes.push('风墙偏转 · 自动未命中');
  if (plan.bySound) notes.push('听声辨位 · 已定位，仍视为看不见目标');
  if (range?.hit) notes.push(range.hit > 0 ? '高地 +' + range.hit : '低地 ' + range.hit);
  if (plan.enchant) notes.push(plan.enchant.title);
  if (plan.sacred) notes.push('神圣武器 +'+plan.sacred);
  if (cover === 2) notes.push('半掩护 AC +2');
  if (cover === 5) notes.push('四分之三掩护 AC +5');
  if (obstruction && cover === 0) notes.push('无视部分掩护');
  if (conditions) {
    const { advantage, disadvantage, mode } = conditions;
    if (conditions.forgone) notes.push('猛力打击 · 放弃优势');
    const reasons = [...advantage, ...disadvantage];
    const label = mode > 0 ? '优势' : mode < 0 ? '劣势' : reasons.length ? '优劣抵消' : '普通检定';
    notes.push(label + (reasons.length ? '（' + reasons.join('、') + '）' : ''));
    if (conditions.criticalOnHit) notes.push('命中即重击');
  }
  return notes;
}
