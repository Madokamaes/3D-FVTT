import { spellRule, targetRestriction } from './abilities/spells.js';
import { creatureType, speciesIs } from './combat-creature.js';
import { gameRules } from './combat-rulings.js';
import { isDead } from './combat-death.js';
import { chainTarget } from './class-invocations.js';
import { fissureFringe } from './abilities/strike-motion.js';
import { sustainTarget,lightningPoint } from './abilities/ongoing-spells.js';
import { combineAreas } from './abilities/multiple-areas.js';
import { restorationTarget } from './abilities/restoration.js';
import { ATTACK_MODULE as ID, bodyStamp, poseStamp, collisionTest, combatSight, opposing, obscured, prepareAttack } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { auraAt, auraSources } from './class-auras.js';
import { marks, beneficial, teamSpells } from './class-magic.js';
import { canSeeToken } from './combat-reach.js';
import { spiritualAttack,sharedWeaponPoint } from './class-spiritual-weapon.js';
import { measureAttackDistance, pointDistance } from './continuous-range.js';
import { bodyCenter, collisionPoint, spellBody, spellVolume, volumeContact, zonePoint } from './spell-volume.js';
import { savePlan } from './spell-saves.js';
import { highTarget,thresholdTarget } from './spell-high-magic.js';
import { monsterTargetReason } from './monster-gaze.js';
import { remedyMenu, remedyTarget } from './spell-cleansing.js';
import { hasDeathWard } from './death-ward.js';
import { aidReason } from './class-aid.js';
import { boonTargetReason, dieBoon } from './class-die-boons.js';
import { hasteReason } from './class-haste.js';
import { teamReason } from './class-heroism.js';
import { commandChoices } from './spell-command.js';
import { poolReason } from './spell-sleep.js';
import { protectionReason } from './spell-protection.js';
import { spellRestriction, silenced } from './combat-resources.js';
import { readSurfaceNavigation } from './surface-navigation.js';
import { spellFloor } from './spell-aim.js';
import { wallShape,wallEffects,dividesBody,checkWall,excludingGlobes,globeBlocks,cageState,intersectsBody,shellOccupied,magicCollision,antimagicFields,spellSuppressed } from './spell-barriers.js';
import { bodyGap } from './abilities/mobile-zones.js';

const finite = n => Number.isFinite(n) && Math.abs(n) <= 1e6;
const fail = message => { throw Error(message); };
export const hiddenToken = t => t.document.hidden || t.document.isSecret || t.document.disposition === -2;
export const relation = (source,t) => t === source ? '自身' : opposing(source,t) ? '敌方'
  : source.document.disposition && source.document.disposition === t.document.disposition ? '友方' : '其他';
export const risk = entry => ['自身','友方'].includes(entry.side);

function checkedCollision(ctx) {
  const test = collisionTest(ctx);
  let budget = 8192;
  return (a,b) => {
    if (--budget < 0) fail('本次遮挡检查过多，请缩小范围');
    const result = test(a,b);
    if (typeof result === 'boolean') return result;
    if (result && [result.x,result.y,result.z].every(finite)) return true;
    fail('三维遮挡接口未就绪');
  };
}

// 2014 fireball and spreading clouds can turn a corner. Search a bounded
// fan for a clear two-leg route, never pass directly through a wall or floor.
function aroundCorner(v, grid, blocked) {
  return (a,b) => {
    if (!blocked(a,b)) return false;
    const dx = b.x-a.x, dy = b.y-a.y, d = Math.hypot(dx,dy);
    const length = Math.hypot(d/grid.size, (b.z-a.z)/grid.distance);
    const max = Math.sqrt(Math.max(0, v.radius ** 2 - length ** 2)) / 2;
    if (max < .05 || !d) return true;
    for (const fraction of [.25,.6,1]) for (const side of [-1,1]) {
      const r = side * max * fraction * grid.size / d;
      const p = {x:(a.x+b.x)/2-dy*r,y:(a.y+b.y)/2+dx*r,z:(a.z+b.z)/2};
      if (!blocked(a,p) && !blocked(p,b)) return false;
    }
    return true;
  };
}

function validTarget(spell, source, token) {
  const affects = spell.scaled.target?.affects;
  if (spell.sacrifice && source===token) return false;
  if (spell.shape.kind==='token' && spell.shape.self && source!==token) return false;
  if ((spell.blade || spell.id==='true-strike' || spell.missile || spell.attack || spell.high || marks.has(spell.id)) && !opposing(source,token)) return false;
  if (!spell.when.spirit && (spell.heal || spell.support || beneficial.has(spell.id)) && source!==token &&
    token.document.disposition!==source.document.disposition) return false;
  if (spell.when.follow && (token===source || spell.warded.includes(token.id))) return false;
  if (source === token && (spell.shape.directed && spell.shape.self || spell.id === 'entangle' && spell.modern
    || spell.when.omitCaster
    || affects?.special?.split(';').includes('-self'))) return false;
  if (affects?.type === 'enemy' && !opposing(source,token)) return false;
  if (affects?.type === 'ally' && token.document.disposition !== source.document.disposition) return false;
  return true;
}

export function contactFor(plan, body) {
  const {spell,volume,grid,blocked} = plan;
  if (spell.when.panels && !plan.breach) return intersectsBody(volume,grid,body)?{hit:true}:null;
  // Cloud templates currently affect the endpoint at body centre. Use
  // exactly the same test as obscured(), including for large bystanders.
  if (spell.when.obscures && !spellRule(spell.id).zoneCard)
    return pointDistance(plan.origin,bodyCenter(body),grid)<=spell.shape.size ? {hit:true} : null;
  if (spell.when.ground && !spell.shape.depth && Math.abs(body.elevation - volume.origin[1] * grid.distance) > .0199 * grid.distance) return null;
  if (spell.id==='silence' || spell.id==='stinking-cloud' || plan.contained) {
    // Silence requires complete containment, including every corner of a
    // large creature's occupied box, rather than contact at just one foot.
    const {distance,size}=grid, [x,y,z]=volume.origin;
    if (Math.hypot(Math.abs(body.x/size-x)+body.width/distance/2,Math.abs(body.y/size-z)+body.depth/distance/2,
      Math.max(Math.abs(body.elevation/distance-y),Math.abs(body.top/distance-y)))>volume.radius+1e-7) return null;
  }
  return volumeContact(volume, body, grid, blocked) ??
    (spell.id==='gravity-fissure' ? fissureFringe(plan,body) : null);
}

export function spellTarget(plan, token, body, { strict = false, direct = false } = {}) {
  const { spell, source, grid, origin, config, collision } = plan;
  if (!validTarget(spell,source,token)) return;
  const hit = !direct ? contactFor(plan,body) : { hit:true };
  if (!hit) return;
  const actor = strict ? null : token.document.actor;
  const side = relation(source,token);
  const entry = { token, body, side, actor };
  if (spell.when.antimagic && !spellSuppressed([{grid,v:plan.volume}],body)) return;
  if (spellSuppressed(plan.fields,body)) entry.nullified=true;
  if (hit.fringe) entry.fringe=hit.fringe;
  if (globeBlocks(plan,body)) return {...entry,ineligible:true,reason:'法术无效结界保护'};
  if (!strict && spellRestriction(actor,plan.ctx.game.combat,'banished')) return {...entry,ineligible:true,reason:'目标暂离战场'};
  if (!strict && source!==token && (spellRestriction(actor,plan.ctx.game.combat,'sealed') ||
    spellRestriction(source.document.actor,plan.ctx.game.combat,'sealed'))) return {...entry,ineligible:true,reason:'行动者或目标与战场隔绝，无法施法'};
  if (hit.blocked) return { ...entry, reason:'被墙或楼板挡住' };
  if (!strict && (!actor || !['character','npc'].includes(actor.type) || spell.restoration!=='revive' && isDead(plan.ctx,actor)))
    return {...entry,ineligible:true,reason:'不是存活的生物'};
  if (!strict && spell.restoration && plan.ctx.game.user.isGM) {
    Object.assign(entry,restorationTarget(plan.ctx,spell,actor));
    if (entry.reason) return entry;
  }
  const profile=spellRule(spell.id);
  if (!strict && spell.gameRule && spell.id==='levitate' &&
      !['tiny','sm','small','med','medium'].includes(actor.system.traits?.size))
    return {...entry,reason:'战斗浮空术限中型及以下生物'};
  if (source===token && ['vortex-warp','thunder-step'].includes(spell.id))
    return {...entry,ineligible:true,reason:'不影响施法者自身'};
  if (!strict && profile.maxSize==='lg' && !['tiny','sm','med','lg','large'].includes(actor.system.traits?.size))
    return {...entry,reason:'请选择大型或更小的生物'};
  if (!strict && (profile.approach || profile.maintain || profile.control || profile.visible && !spell.continuation)) {
    const c=plan.ctx.game.combat, viewer=profile.approach?token:source, subject=profile.approach?source:token;
    if (source===token && !profile.willing || viewer.document.actor.statuses.has('blinded') ||
        unseen(combatSight(subject.document.actor,c,viewer,plan.ctx.game,
          pointDistance(bodyCenter(plan.sourceBody),bodyCenter(body),grid)*feet(grid.units))) ||
        obscured(plan.ctx.canvas.scene,body,actor.statuses) ||
        obscured(plan.ctx.canvas.scene,plan.sourceBody,source.document.actor.statuses))
      return {...entry,reason:'请指定另一名满足视线要求的目标'};
  }
  if (token!==source && direct && !spell.support && !spell.heal && !spell.enhance &&
      spellRestriction(source.document.actor,plan.ctx.game.combat,'control',token.id))
    return {...entry,reason:'不能伤害魅惑者'};
  if (!strict && profile.target?.hearing && silenced(actor)) return {...entry,reason:'沉默中听不到施法者'};
  if (!strict && spell.id==='dissonant-whispers' && silenced(actor)) return {...entry,reason:'沉默中听不到低语'};
  if (!strict && spell.id==='intellect-fortress-tce' && token!==source &&
    (source.document.actor.statuses?.has('blinded') || unseen(combatSight(actor,plan.ctx.game.combat,source,plan.ctx.game,
      pointDistance(bodyCenter(plan.sourceBody),bodyCenter(body),grid)*feet(grid.units))) ||
      obscured(plan.ctx.canvas.scene,body,actor.statuses) ||
      obscured(plan.ctx.canvas.scene,plan.sourceBody,source.document.actor.statuses)))
    return {...entry,reason:'智能壁垒需要看得见受术者'};
  if (!strict && !spell.native && (spell.id==='tashas-mind-whip-tce' || spell.command)) {
    const c=plan.ctx.game.combat;
    if (!c?.turns.some(t=>t.tokenId===token.id && !t.defeated) || c.turns.filter(t=>t.actor===actor).length!==1 ||
      source.document.actor.statuses.has('blinded') || unseen(combatSight(actor,c,source,plan.ctx.game,pointDistance(bodyCenter(plan.sourceBody),bodyCenter(body),grid)*feet(grid.units))) ||
      obscured(plan.ctx.canvas.scene,body,actor.statuses) ||
      obscured(plan.ctx.canvas.scene,plan.sourceBody,source.document.actor.statuses))
      return {...entry,reason:(spell.command?'命令术':'塔莎心灵鞭')+'需要可见且能确定下一回合的目标'};
    if (spell.command && token===source) return {...entry,reason:'命令术请选择另一名生物'};
  }
  if (!strict && !spell.native && plan.ctx.game.user.isGM && spell.item?.type==='spell' &&
      ['arms-of-hadar','synaptic-static'].includes(spell.id)) {
    const combat=plan.ctx.game.combat;
    if (spell.id==='synaptic-static') {
      const int=actor.system.abilities?.int?.value;
      if (!Number.isInteger(int)) fail('请 GM 核对智力值');
      if (int<=2) return {...entry,ineligible:true,reason:'智力不超过 2，不受影响'};
      if (spellRestriction(actor,combat,'synaptic')) fail('已有突触静止，持续时间与重叠来源请 GM 核对');
    }
    if (!combat?.turns.some(c=>c.tokenId===token.id && !c.defeated))
      fail('区域内存在无法确认后续回合的受术者，请 GM 核对');
  }
  // Outlining a creature must never reveal a secret token or provoke a
  // save on a creature the GM cannot verify as visible to this caster.
  if (spell.id==='faerie-fire' && !spell.native && !strict && (unseen(actor.statuses) ||
    token!==source && (source.document.actor.statuses?.has('blinded') ||
      obscured(plan.ctx.canvas.scene,body,actor.statuses) ||
      obscured(plan.ctx.canvas.scene,plan.sourceBody,source.document.actor.statuses) ||
      attackCover({origin:plan.sourceBody,dest:body},grid,collision)===Infinity)))
    return {...entry,ineligible:true,reason:'显形请由 GM 判定'};
  if (spell.when.targetEnd && !strict && (!plan.ctx.game.combat?.turns?.some(c=>c.tokenId===token.id && !c.defeated) ||
      plan.ctx.game.combat.turns.filter(c=>c.actor===actor).length!==1))
    fail('请 GM 核对受术者的下回合时机');
  if (spell.when.onHit && spell.id==='shocking-grasp' && !strict &&
    !plan.ctx.game.combat?.turns?.some(c=>c.tokenId===token.id && !c.defeated))
    return {...entry,reason:'电爪需核对目标下回合的开始时机'};
  if (!strict && spell.support && dieBoon(spell.id) && plan.ctx.game.user.isGM) {
    const reason=boonTargetReason(plan.ctx,actor,spell.id);
    if (reason) return {...entry,reason};
  }
  if (!strict && spell.enhance && spell.id==='fly' && (!actor.system.attributes?.movement ||
    !Number.isFinite(feet(actor.system.attributes.movement.units??grid.units)) ||
    actor.statuses?.has('unconscious') || !(actor.system.attributes.hp?.value>0)))
    return {...entry,reason:'请核对受术者的意愿、行动状态与移动单位'};
  if (!strict && spell.enhance && spell.id==='death-ward' &&
    (!(actor.system.attributes.hp?.value>0) || hasDeathWard(actor,plan.ctx)))
    return {...entry,reason:'请核对目标当前生命、死亡防护或特殊濒死效果'};
  if (!strict && spell.id==='aid' && plan.ctx.game.user.isGM) {
    const reason=aidReason(plan.ctx,actor);
    if (reason) return {...entry,reason};
  }
  if (!strict && spell.enhance && spell.id==='haste' && plan.ctx.game.user.isGM) {
    const reason=hasteReason(plan.ctx,source,token);
    if (reason) return {...entry,reason};
  }
  if (!strict && spell.enhance && teamSpells.has(spell.id) && plan.ctx.game.user.isGM) {
    const reason=teamReason(plan.ctx,spell,source,token);
    if (reason) return {...entry,reason};
  }
  if (!strict && spell.protection && plan.ctx.game.user.isGM) {
    const reason=protectionReason(plan.ctx,spell,actor,source,token);
    if (reason) return {...entry,reason};
    if (spell.id==='protection-from-poison' && actor.statuses?.has('poisoned')) {
      Object.assign(entry,remedyTarget(plan.ctx,spell,actor));
      if (entry.reason) return entry;
    }
  }
  if (!strict && spell.item?.type==='feat' && plan.ctx?.game.user.isGM) {
    const reason=monsterTargetReason(plan.ctx,source,spell,token);
    if (reason) return {...entry,reason};
  }
  if (!strict) {
    const reason=targetRestriction(spell,actor);
    if (reason) return {...entry,reason,ineligible:spell.shape.kind!=='token'};
  }
  if (spell.hpPool && !strict && plan.ctx.game.user.isGM) {
    const reason=poolReason(actor,spell);
    if (reason) return {...entry,reason,ineligible:true};
    if (!Number.isSafeInteger(actor.system.attributes.hp?.value) || actor.system.attributes.hp.value<0)
      fail('无法确认范围内的生命值，请 GM 核对睡眠术');
  }
  if (spell.id==='hypnotic-pattern' && !strict && (actor.statuses?.has('blinded') || obscured(plan.ctx.canvas.scene,body,actor.statuses)))
    return {...entry,reason:'不能看见催眠图纹'};
  if (spell.sacrifice && !strict && (actor===source.document.actor || actor.statuses?.has('dead') ||
      spellRestriction(actor,plan.ctx.game.combat,'noHealing')))
    return {...entry,reason:'生命转换需要另一名能够恢复生命的同伴'};
  if (spell.heal==='healing' && spell.item?.type==='spell' && !spell.modern && !strict &&
    ['undead','construct'].includes(creatureType(actor)))
    return { ...entry, reason:'旧版治疗不适用于亡灵或构装体' };
  if ((spell.cleanse || spell.cleansingHeal) && !strict && plan.ctx.game.user.isGM) {
    Object.assign(entry,remedyTarget(plan.ctx,spell,actor));
    if (entry.reason) return entry;
  }
  if ((spell.recovery || spell.id==='blindness-deafness' && spell.when.repeat) && !strict && plan.ctx.game.user.isGM &&
    !plan.ctx.game.combat?.turns?.some(c=>c.tokenId===token.id && !c.defeated))
    return {...entry,reason:'目标没有可确认的回合，后续复判请由 GM 处理'};
  // Calculate partial cover from the point of origin, not the caster's feet.
  // One clear ray through an occupied column overrides twelve blocked samples.
  let cover = 0;
  const from = direct ? plan.sourceBody : {...origin,top:origin.elevation};
  const walls=(spell.damage || direct || spell.save?.ability==='dex') && wallEffects(plan.ctx,from,body);
  if (walls?.water) entry.water=true;
  if (direct && token!==source || spell.save?.ability === 'dex') {
    // For a targeted spell the displayed point is the recipient, but the
    // line of effect starts at the caster. An area radiates from its origin.
    cover = Math.max(attackCover({origin:from,dest:body},grid,collision),walls.cover);
    if (cover === Infinity || direct && actor?.statuses?.has('coverTotal')) {
      if (direct) return { ...entry,reason:'全掩护' };
      cover = 5;
    }
  }
  const type=creatureType(actor);
  let disadvantage=['sunburst','sunbeam'].includes(spell.id) && !spell.modern && ['undead','ooze'].includes(type);
  if (spell.wilting && !strict) {
    if (!type) fail('请 GM 核对枯萎法术目标的生物类型');
    if (type==='construct' || type==='undead') return {...entry,reason:'对亡灵和构装体无效',ineligible:true};
    disadvantage=type==='plant';
    if (type==='elemental' && spell.wilting==='water') {
      const water=actor.flags?.[ID]?.combat?.waterElemental;
      if (typeof water==='boolean') disadvantage=water;
      else if (speciesIs(actor,'water','water-elemental','水','水元素')) disadvantage=true;
      else if (!gameRules(plan.ctx) && !speciesIs(actor,'fire','air','earth','火','风','气','土')) fail('请 GM 标明该生物是否为水元素');
    }
  }
  if (spell.id==='shatter' && spell.save && !strict && !spell.native) {
    const material=actor.flags?.[ID]?.combat?.inorganic;
    if (!spell.modern && ['construct','elemental'].includes(type) && typeof material!=='boolean' && !gameRules(plan.ctx))
      fail('粉碎音波需要核对构装体或元素的材质，请 GM 处理');
    disadvantage=spell.modern?type==='construct':typeof material==='boolean'?material:
      type==='construct' || type==='elemental' && speciesIs(actor,'earth','earth-elemental','stone','土','土元素','石元素');
  }
  if (spell.id==='negative-energy-flood' && !strict && plan.ctx.game.user.isGM) {
    if (!type) return {...entry,reason:'无法核对生物类型'};
    if (type==='undead') return {...entry,cover,branch:'negativeTemp'};
  }
  const fighting=profile.fighting && side==='敌方';
  const save = spell.save && !strict ? savePlan(actor,entry.fringe ? {...spell,save:{...spell.save,onSave:'none'}} : disadvantage || fighting?
    {...spell,heightenedSave:!!(spell.heightenedSave || disadvantage),fighting}:spell,cover,config,
    auraAt(plan.ctx,token,'aura-of-protection',plan.auras),plan.ctx.game) : null;
  return { ...entry, save, cover,...(!strict && plan.ctx.game.user.isGM?
    spell.high?highTarget(spell,actor):profile.thresholds?thresholdTarget(profile,actor):{}:{}) };
}

export function targetingContext(ctx, source, spell, point,globeKeys) {
  const { grid } = ctx.canvas.scene;
  const volume = spellVolume(spell.shape,point,grid);
  if (spell.shape.kind !== 'token' && !volume) fail('法术体积无效');
  const collision = magicCollision(ctx,checkedCollision(ctx),spell);
  const spreads = !spell.modern && (spell.when.spreads || ['fireball','fog-cloud','darkness','insect-plague'].includes(spell.id)) && volume?.kind === 'sphere';
  return { grid, volume, origin:point, spell, source, collision, config:ctx.CONFIG ?? globalThis.CONFIG,
    globes:excludingGlobes(ctx,source,spell,globeKeys),
    fields:spell.item?.type==='spell' && !spell.when.antimagic && !spell.when.prism ? antimagicFields(ctx) : [],
    ctx,auras:spell.save?auraSources(ctx,'aura-of-protection'):[],
    blocked:spreads ? aroundCorner(volume,grid,collision) : collision };
}

export function planSpellAttack(ctx,turn,spell,target,options) {
  if (spell.spiritualWeapon || spell.projected) return spiritualAttack(ctx,turn,spell,target,options);
  const activity=spell.scaled;
  const g=measureAttackDistance(activity,turn.source,target,turn.scene), scale=feet(turn.scene.grid.units);
  if (!g || !spell.shot && g.distance>spell.shape.range+1e-6) fail('超出法术射程');
  const normal=spell.shape.range*scale;
  const spellRange={...g,distance:g.distance*scale,normal,max:normal,ranged:activity.actionType==='rsak',
    extension:0,far:false,hit:0,outside:false};
  if (spell.shot) spellRange.origin={...spell.shot.point,top:spell.shot.point.elevation,width:0,depth:0};
  const plan=prepareAttack(ctx,turn,{activity,item:activity.item,spellRange,sorcery:spell.sorcery,shot:spell.shot},target,options);
  return {...plan,spellAttack:true};
}

export function planSpell(ctx,turn,spell,aim,options={}) {
  if (spell.shape.wall) spell={...spell,shape:wallShape(spell,aim?.span,turn.scene.grid)};
  if (spell.options) {
    const option=aim?.option??Object.keys(spell.options)[0];
    if (typeof option!=='string' || !Object.hasOwn(spell.options,option)) fail('请选择合法的战斗法术效果');
    spell={...spell,option};
  }
  if (spell.weaponDie) {
    if (!spell.elements.includes(aim?.element)) fail('请选择所用武器或弹药的伤害类型');
    spell={...spell,element:aim.element};
  }
  if (spell.wave) {
    const element=aim?.element??'necrotic';
    if (!spell.elements.includes(element)) fail('请选择光耀或黯蚀');
    spell={...spell,element};
  }
  if (spell.thorn) {
    const pull=aim?.pull??0;
    if (![0,5,10].includes(pull) || pull && !ctx.allowMovement) fail('请选择可用的拉近距离');
    spell={...spell,pull};
  }
  if (spell.command) {
    if (!commandChoices().some(([key])=>key===aim?.command)) fail('请选择一道标准命令，其他词请 GM 裁定');
    spell={...spell,command:aim.command};
  }
  if (spell.sensory) {
    const sense=aim?.sense??'blinded';
    if (!['blinded','deafened'].includes(sense)) fail('请选择目盲或耳聋');
    spell={...spell,sense,statuses:[{status:sense,onSave:false}]};
  }
  const first=planSingle(ctx,turn,spell,aim,options);
  if (first.reason) return first;
  if (spell.centers) combineAreas(spell,aim,options,first,p=>planSingle(ctx,turn,spell,p,options));
  const {targets}=first;
  if ((spell.tether || spell.metal || spell.id==='eyebite') && spell.continuation) sustainTarget(ctx,turn,spell,targets[0]?.token);
  if (spell.wilting==='plant' && ctx.game.user.isGM)
    first.spell={...first.spell,maximizePlant:creatureType(targets[0].actor)==='plant'};
  if (spell.toll && ctx.game.user.isGM) {
    const hp=targets[0]?.actor?.system.attributes.hp, max=hp?.effectiveMax??(hp?.max+(hp?.tempmax??0));
    if (!Number.isFinite(hp?.value) || !(max>0)) fail('请 GM 核对目标是否已损失生命');
    // Keep target health and the die branch off player requests.
    first.spell={...first.spell,wounded:hp.value<max};
  }
  if (spell.id==='gust' && ctx.game.user.isGM && !['tiny','sm','med'].includes(targets[0].actor.system.traits?.size))
    fail('只能推开体型明确且不超过中型的生物');
  if (spell.pull && ctx.game.user.isGM && !['tiny','sm','med','lg','large'].includes(targets[0].actor.system.traits?.size))
    fail('仅能拉近体型明确且不超过大型的目标');
  if (spell.selective) {
    const pick=aim.pick;
    if (pick!=null && (!Array.isArray(pick) || pick.length>64 || pick.some(id=>typeof id!=='string' || id.length>64)
        || new Set(pick).size!==pick.length)) fail('请重新选择受影响的生物');
    for (let i=targets.length-1;i>=0;i--) {
      const e=targets[i],t=e.token;
      if (spell.bloom && aim.bloom===t.id && risk(e) && !hiddenToken(t)) {
        e.bloom=true;e.save=null;first.bloom=t.id;continue;
      }
      if (e.side!=='敌方' || pick && !pick.includes(t.id)) {
        e.reason='未指定伤害';targets.splice(i,1);continue;
      }
      const scene=turn.scene;
      if (hiddenToken(t) || unseen(combatSight(e.actor,turn.combat,turn.source,ctx.game,pointDistance(bodyCenter(first.sourceBody),bodyCenter(e.body),first.grid)*feet(first.grid.units))) ||
          ['word-of-radiance','jims-glowing-coin'].includes(spell.id) && (turn.actor.statuses?.has('blinded') ||
          obscured(scene,e.body,e.actor?.statuses) || obscured(scene,first.sourceBody,turn.actor.statuses) ||
          attackCover({origin:first.sourceBody,dest:e.body},first.grid,first.collision)===Infinity ||
          spell.id==='word-of-radiance' && !(measureAttackDistance({actionType:'rsak'},turn.source,t,scene)?.distance*feet(first.grid.units)<=5.0001))) {
        e.reason='目标不在可见施法范围';targets.splice(i,1);
      }
    }
    if (aim.bloom && !first.bloom) return {...first,reason:'请选择范围内一名可见友方或自己使用生命骰'};
    first.pick=targets.filter(e=>!e.bloom).map(e=>e.token.id);
    if (spell.limitTargets && first.pick.length>spell.limitTargets)
      return {...first,reason:'请按 Shift 减选至 '+spell.limitTargets+' 名以内'};
    if (!targets.length || pick?.length && first.pick.length!==pick.length)
      return {...first,reason:'请确认所选生物处于可见范围内'};
  }
  if (spell.shots || spell.count) {
    const ids=aim.split ?? (spell.shots ? Array(spell.shots).fill(aim.target) : [aim.target]);
    if (!Array.isArray(ids) || !ids.length || (spell.shots?ids.length!==spell.shots:ids.length>spell.count)
      || ids.length>(spell.id==='beacon-of-hope'||spell.restoration==='pool'||spellRule(spell.id).thresholds?64:12) || !ids.includes(aim.target) || ids.some(id=>typeof id!=='string' || id.length>64) ||
      !spell.shots && new Set(ids).size!==ids.length) fail('请重新分配施法目标');
    const byId=new Map([[aim.target,targets[0]]]);
    for (const id of new Set(ids)) if (id!==aim.target) {
      const other=planSingle(ctx,turn,spell,{target:id,...(spell.id==='elemental-bane'?{element:aim.element}:{})},
        options,spell.id==='chain-lightning'||spell.wordsOfCreation?targets[0]:null);
      if (other.reason) fail('已选目标不再有效，请重新分配');
      first.entries.push(other.targets[0]);targets.push(other.targets[0]);byId.set(id,other.targets[0]);
    }
    if (new Set(targets.map(e=>e.token.document.actorLink?e.token.document.actorId:e.token)).size!==targets.length)
      fail('请勿重复选择同一角色的关联棋子');
    if (options.execute && spell.twinned==='second' && targets.length!==2)
      fail('旧版孪生法术须选择两个不同的合法生物');
    if (spell.id==='tether-essence') {
      if (options.execute && targets.length!==2) fail('精魂系结需要两个不同的可见目标');
      if (targets.length===2 && !first.strict && ctx.game.user.isGM) {
        const gap=measureAttackDistance({actionType:'rsak'},targets[0].token,targets[1].token,turn.scene);
        if (!Number.isFinite(gap?.distance)) fail('精魂系结无法核实两名目标之间的距离');
        if (gap.distance*feet(first.grid.units)<=30.0001) for (const e of targets) {
          if (e.save) e.save=savePlan(e.actor,{...spell,heightenedSave:true},e.cover,first.config,
            auraAt(ctx,e.token,'aura-of-protection',first.auras),ctx.game);
        }
      }
    }
    const reach=spell.twinned==='second'?0:spell.wordsOfCreation?10:spellRule(spell.id).spacing;
    if ((!spell.modern || spell.wordsOfCreation) && reach) {
      for (let i=1;i<targets.length;i++) for (const t of targets.slice(0,i)) {
        if (pointDistance(bodyCenter(t.body),bodyCenter(targets[i].body),first.grid)*feet(first.grid.units)>reach+.0001)
          fail('每两名目标都必须相距 '+reach+' 尺以内');
      }
    }
    if (spell.id==='mass-cure-wounds') {
      const center=targets[0].body, scale=feet(first.grid.units);
      for (const e of targets.slice(1)) {
        const {x,y,elevation}=e.body;
        const dist=Math.hypot((x-center.x)*first.grid.distance/first.grid.size,
          (y-center.y)*first.grid.distance/first.grid.size,elevation-center.elevation)*scale;
        if (dist>30.0001 || attackCover({origin:center,dest:e.body},first.grid,first.collision)===Infinity)
          fail('群体疗伤术要求所有目标都在最后所选人物周围 30 尺以内且无遮挡');
      }
    }
    first.split=[...ids];
    first.sequence=ids.map(id=>byId.get(id));
    for (const e of targets) e.rays=first.sequence.filter(t=>t===e).length;
  }
  if (['class-otherworldly-leap','class-fiendish-vigor'].includes(spell.cost.selection) &&
    (targets.length!==1 || targets[0].token!==turn.source)) fail('此祈唤只能对自己施放');
  if (spell.cost.selection==='class-chains-of-carceri' && ctx.game.user.isGM && options.execute)
    chainTarget(turn,targets);
  if (spell.sharedAnchor) {
    const commonPoint=sharedWeaponPoint(ctx,turn,spell,targets,options);
    first.spell={...first.spell,commonPoint};
    for (const e of targets) {
      e.attack=planSpellAttack(ctx,turn,first.spell,e.token,options);
      if (e.attack.reason) fail(e.attack.reason);
    }
  }
  if (spell.heightened) {
    const direct=spell.shape.kind==='token';
    const chosen=direct?aim.target:aim.heightened;
    const entry=targets.find(e=>e.token.id===chosen && !e.bloom);
    if (!entry || hiddenToken(entry.token) || unseen(entry.actor?.statuses) ||
      (!direct && (turn.actor.statuses?.has('blinded') || obscured(turn.scene,entry.body,entry.actor?.statuses)
        || attackCover({origin:first.sourceBody,dest:entry.body},first.grid,first.collision)===Infinity)))
      return {...first,reason:direct?'请指定有效的升阶目标':'Shift + 左键指定范围内一名可见人物承受升阶'};
    first.heightened=chosen;
    entry.heightened=true;
    if (entry.save) entry.save=savePlan(entry.actor,{...spell,heightenedSave:true},entry.cover,first.config,
      auraAt(ctx,entry.token,'aura-of-protection',first.auras),ctx.game);
  }
  if (spell.sculpt || spell.careful) {
    const chosen=aim.protect ?? [];
    if (!Array.isArray(chosen) || chosen.length>Math.max(spell.sculpt??0,spell.careful??0) ||
      new Set(chosen).size!==chosen.length) fail('保护人数超过限制');
    for (const id of chosen) {
      const e=targets.find(e=>e.token.id===id);
      if (!e || e.bloom || e.heightened || e.token===turn.source || hiddenToken(e.token) || unseen(e.actor?.statuses)
        || turn.actor.statuses?.has('blinded') || obscured(turn.scene,e.body,e.actor?.statuses)
        || attackCover({origin:first.sourceBody,dest:e.body},first.grid,first.collision)===Infinity)
        fail('请保护可见范围内的其他人物');
      e.protected=true;
      // Each meteor keeps its own cover and save, but a protected creature
      // is protected throughout this cast, including overlapping blasts.
      for (const group of first.impacts??[]) for (const hit of group)
        if (hit.token===e.token) hit.protected=true;
    }
    first.protect=[...chosen];
  }
  return first;
}

function planSingle(ctx, turn, spell, aim, { execute = false, visible, user = ctx.game.user, floor } = {},arc=null) {
  const { source, scene, actor } = turn, { grid } = scene, { shape } = spell;
  const { game, canvas } = ctx;
  if (execute && !game.user.isGM || ![0,1].includes(grid.type) || canvas.tokens.placeables.length > 512)
    fail('场景或执行权限不支持本次空间判定');
  const sourceBody = arc?.body ?? spellBody(source,grid), center = bodyCenter(sourceBody);
  const direct = shape.kind === 'token';
  const target = direct && canvas.tokens.get(aim?.target);
  if (direct && (!target || target.document?.parent !== scene || target.isPreview ||
    !execute && !canSeeToken(target) || !user.isGM && hiddenToken(target))) fail('请指向可见人物');
  const dest = direct && spellBody(target,grid);
  const anchor = direct ? bodyCenter(dest) : shape.self ? center : aim;
  const point = { x:anchor?.x, y:anchor?.y, elevation:anchor?.elevation,
    direction: shape.directed || shape.wall || shape.kind === 'cube' ? aim?.direction ?? 0 : 0,
    pitch: shape.directed ? aim?.pitch ?? 0 : 0 };
  if (!Object.values(point).every(finite) || Math.abs(point.pitch)>90 || Math.abs(point.direction)>360)
    fail('无效的空间坐标或俯仰');
  if (spell.when.barrier) {
    if (point.pitch) fail('造风术只支持水平方向');
    // Revalidating an already normalized aim must be bit-exact.
    if (point.direction<0 || point.direction===360) point.direction=(point.direction+360)%360;
    if (shape.wall) point.span=shape.span;
  }
  if (spell.orb || spell.resistChoice || spell.hitElement) {
    if (!spell.elements.includes(aim?.element)) fail(spell.resistChoice?'请选择一种要抵抗的能量':
      spell.hitElement?'请选择命中后的附加伤害类型':'请选择七彩球的伤害类型');
    spell={...spell,element:aim.element};
  }
  if (spell.cleanse && remedyMenu(spell)) {
    const choice=aim?.remedy??'';
    if (choice!=='' && !remedyMenu(spell).has(choice)) fail('请选择可解除的状态');
    spell={...spell,remedyChoice:choice};
  }
  if (spell.when.follow) {
    const warded=aim?.warded ?? [], element=aim?.element ?? (spell.elements.length===1 ? spell.elements[0] : null);
    if (!Array.isArray(warded) || warded.length>64 || new Set(warded).size!==warded.length)
      fail('最多可指定 64 名不同的人物');
    for (const id of warded) {
      const t=typeof id==='string' && canvas.tokens.get(id);
      if (!t || t===source || t.isPreview || !t.document.actorId || t.document.parent!==scene || hiddenToken(t)
        || !execute && (!canSeeToken(t) || visible && !visible.has(id))) fail('请重新指定光环保护的人物');
    }
    if (!spell.elements.includes(element)) fail('请选择光耀或黯蚀伤害');
    spell={...spell,warded:[...warded].sort(),element};
  } else if (spell.when.zone || spell.native && !direct) Object.assign(point,zonePoint(shape,point,grid));
  const dims = canvas.dimensions ?? scene.dimensions;
  if (!dims || !(point.x >= dims.sceneX && point.y >= dims.sceneY &&
    point.x < dims.sceneX + dims.sceneWidth && point.y < dims.sceneY + dims.sceneHeight)) fail('起点在场景边界外');
  if (shape.ground || spell.when.surface || spell.wave) {
    if (execute) {
      const nav=readSurfaceNavigation(scene,dims,ctx.geometryCache);
      const baseElevation=scene.flags?.[ID]?.groundElevation ?? 0;
      floor=p=>spellFloor(nav,{sceneX:dims.sceneX,sceneY:dims.sceneY,size:grid.size,baseElevation},p);
    }
    const base=spell.wave?sourceBody:point;
    const h=floor?.(base) ?? (floor ? null : scene.flags?.[ID]?.groundElevation ?? 0);
    if (!finite(h) || Math.abs(h-base.elevation)>.02*grid.distance)
      fail(spell.wave?'湮灭波需要施法者击打脚下地面':'请选择有效的地面或平台');
    if (!spell.wave) point.elevation=h;
    if (spell.when.terrain==='rubble') {
      if (actor.statuses?.has('blinded') || obscured(scene,sourceBody,actor.statuses) ||
          obscured(scene,{...point,top:h})) fail('土石喷发需要看见目标地面');
      const a=point.direction*Math.PI/180, r=shape.size*grid.size/grid.distance/2;
      const blocked=checkedCollision(ctx), start={x:point.x,y:point.y,z:h+.02*grid.distance};
      for (const u of [-1,0,1]) for (const v of [-1,0,1]) {
        const x=point.x+r*(u*Math.cos(a)-v*Math.sin(a)),y=point.y+r*(u*Math.sin(a)+v*Math.cos(a));
        const z=floor?floor({x,y,elevation:h}):h;
        if (x<dims.sceneX || y<dims.sceneY || x>dims.sceneX+dims.sceneWidth || y>dims.sceneY+dims.sceneHeight ||
            !finite(z) || Math.abs(z-h)>.02*grid.distance) fail('碎石地形需要同一平面内完整的地面，跨层或边界请 GM 处理');
        if ((u || v) && blocked(start,{x,y,z:start.z})) fail('碎石地形可能跨过墙体，请 GM 确认实际区域');
      }
    }
  }
  const plan = targetingContext(ctx,source,spell,point);
  if (shape.wall || spell.when.cage) checkWall(plan,floor,dims);
  if (spell.when.follow && !spell.modern && spell.warded.length) {
    if (actor.statuses.has('blinded') || obscured(scene,sourceBody,actor.statuses))
      fail('旧版灵体卫士只能指定看得见的人物');
    for (const id of spell.warded) {
      const t=canvas.tokens.get(id), dest=spellBody(t,grid);
      if (attackCover({origin:sourceBody,dest},grid,plan.collision)===Infinity ||
        execute && (unseen(t.document.actor?.statuses) || obscured(scene,dest,t.document.actor?.statuses)))
        fail('请核对灵体卫士的可见保护名单');
    }
  }
  const distance = shape.self && !direct?0:direct && !arc ? source===target ? 0 : measureAttackDistance(spell.scaled,source,target,scene)?.distance : pointDistance(center,point,grid);
  const privacy = game.user.isGM && !execute ? 'exact' : game.settings.get(ID,'attackDisclosure');
  const strict = !execute && !['exact','band'].includes(privacy);
  const full = execute && game.user.isGM;
  const entries = [], targets = [];
  Object.assign(plan,{ point,distance,privacy,entries,targets,center,sourceBody });
  if (!finite(distance) || !(spell.projected && spell.continuation) &&
      distance > (arc?(spell.wordsOfCreation?10:30)/feet(grid.units):shape.range) + 1e-6)
    return {...plan,reason:arc?(spell.wordsOfCreation?'第二名目标不能离首个目标超过 10 尺':'闪电跳跃不能超过 30 尺'):'超出三维射程'};
  if (spell.when.drift && Math.hypot(point.x-center.x,point.y-center.y)<1e-6)
    return {...plan,reason:'请选择能确认远离施法者方向的云团中心'};
  if ((spell.attract || spellRule(spell.id).visiblePoint) && (actor.statuses.has('blinded') || obscured(scene,sourceBody,actor.statuses) ||
      wallEffects(ctx,sourceBody,{...point,top:point.elevation}).opaque ||
      obscured(scene,{...point,top:point.elevation}))) return {...plan,reason:spell.attract?'必须能看见引力中心':'必须能看见施法落点'};
  if (!shape.self && !direct && distance > 1e-6 && plan.collision(collisionPoint(center),collisionPoint(point)))
    return {...plan,reason:'施法者到起点之间有墙、门或楼板'};
  if (spell.when.placement && !direct) return plan;
  if (spell.id==='call-lightning' && !spell.native) lightningPoint(plan,center,point);
  if (direct && target!==source && !(spell.tether && spell.continuation) && (actor.statuses?.has('blinded') || obscured(scene,sourceBody,actor.statuses) || wallEffects(ctx,sourceBody,dest).opaque
    || (!strict && (unseen(combatSight(target.document.actor,turn.combat,source,game,
      arc?measureAttackDistance(spell.scaled,source,target,scene)?.distance*feet(grid.units):distance*feet(grid.units))) ||
      obscured(scene,dest,target.document.actor?.statuses)))))
    return {...plan,reason:'无法看见指定人物'};
  for (const token of direct ? [target] : canvas.tokens.placeables) {
    const doc = token.document;
    // Filter on the viewer's side before touching Actor data or losHeight.
    if (!doc || doc.parent !== scene || token.isPreview || !doc.actorId || (!full || spell.id==='faerie-fire') && (!canSeeToken(token)
      || hiddenToken(token) || visible && !visible.has(token.id))) continue;
    if (!direct) {
      const p = doc._source ?? doc;
      const limit = (shape.size + (shape.width ?? 0) + (shape.height ?? 0)) * grid.size / grid.distance;
      if (p.x > point.x+limit || p.y > point.y+limit || p.x+p.width*grid.size < point.x-limit || p.y+p.height*grid.size < point.y-limit) continue;
    }
    if (spell.when.shell || spell.when.globe) {
      if (spell.when.shell && (full || game.user.isGM) && shellOccupied(plan,token))
        fail('护罩内已有活物，请 GM 先裁定排斥位置');
      continue;
    }
    if (spell.when.cage) {
      if (cageState(plan.volume,grid,spellBody(token,grid))==='cut') fail('监牢切入已有占位，请调整位置或由 GM 处理推出');
      continue;
    }
    if (spell.when.barrier==='force') {
      if (dividesBody(plan.volume,grid,spellBody(token,grid))) fail('力场墙须避开已有占位，推向哪一侧请 GM 裁定');
      continue;
    }
    if (spell.when.dust) {
      if (intersectsBody(plan.volume,grid,spellBody(token,grid))) fail('请选择未被占据的尘卷风落点');
      continue;
    }
    if (spell.when.ram) {
      const body=spellBody(token,grid);
      if (body.elevation<point.elevation+shape.size*2 && body.top>point.elevation &&
          bodyGap(body,point,grid)<plan.volume.radius*grid.size-1e-5) fail('请选择未被占据的法球落点');
      continue;
    }
    const entry = spellTarget(plan,token,direct ? dest : spellBody(token,grid),{strict,direct});
    if (!entry) continue;
    if (spell.attack && !entry.reason) {
      entry.attack=planSpellAttack(ctx,turn,spell,token,{execute,user});
      if (entry.attack.reason) entry.reason=entry.attack.reason;
    }
    entries.push(entry);
    if (!entry.reason) targets.push(entry);
  }
  if (direct && !targets.length) return { ...plan,reason:entries[0]?.reason ?? '不是合法的施法对象' };
  if (spell.id==='faerie-fire' && !spell.native && !targets.length)
    return {...plan,reason:'请选择包含可见生物的范围，物品与显形请 GM 处理'};
  if (targets.length > 64) fail('单次影响超过 64 人，请由 GM 分批处理');
  if (new Set(targets.map(e=>e.token.document.actorLink ? e.token.document.actorId : e.token)).size !== targets.length)
    fail('范围内有同一角色的多个关联棋子，请由 GM 确认');
  return plan;
}

export const targetStamp = entry => [poseStamp(entry.token),entry.body.top,entry.side,entry.cover,entry.reason,entry.nullified].join('|');
export function castingGesture(sceneKey,sourceKey) {
  return {id:'spatial-'+globalThis.crypto.getRandomValues(new Uint32Array(3)).join('-'),sceneKey,sourceKey};
}
export function spellIntent(turn, plan) {
  const {spell,point,targets} = plan;
  const {item,activity,cost} = spell;
  return { kind:'spell', turn:turn.stamp, previous:turn.previous?.id ?? '', actor:bodyStamp(turn.source),
    item:item.id, activity:activity.id, slot:cost.selection??cost.slot, replace:spell.replace,
    revision:[item._stats?.modifiedTime,turn.actor._stats?.modifiedTime,cost.value,cost.uses,cost.level,cost.units,cost.resource,
      spell.save?.dc??spell.recovery?.dc??spell.hitSave?.dc??spell.wardDC,spell.save?.ability??spell.recovery?.ability??spell.hitSave?.ability,JSON.stringify(spell.shape),spell.id,spell.modern,spell.count,spell.shots,
      spell.when.rounds,spell.pool?.item?.id,spell.pool?.before,spell.pool?.cost,spell.meta,spell.hex,spell.repel,
      spell.overchannel?.prior,spell.overchannel?.feature.id,spell.overchannel?.modern,
      spell.twinned,spell.grasp,spell.lance,
      cost.selection,cost.feature?.id,cost.pool?.activity,cost.pool?.spent,spell.apotheosis,cost.storage,cost.copyVersion,
      ...(cost.binding?[cost.binding,cost.version]:[]),
      spell.legacyConflict,spell.cardDecision,spell.gameRules,spell.option,spell.command,spell.sense,spell.bloom?.mod,spell.pull,spell.wave?spell.element:null,cost.index].join('/'),
    ...(spell.meta || spell.hex || spell.repel || spell.grasp || spell.lance || spell.overchannel ?
      {magic:{meta:spell.meta,hex:spell.hex,repel:spell.repel,...(spell.overchannel?{overchannel:true}:{}),
        ...(spell.grasp?{grasp:true}:{}),...(spell.lance?{lance:true}:{})}} : {}),
    aim:spell.shape.kind === 'token' ? {target:targets[0].token.id,...(spell.orb || spell.resistChoice || spell.hitElement?{element:spell.element}:{}),
      ...(spell.option?{option:spell.option}:{}),...(spell.command?{command:spell.command}:{}),...(spell.pull?{pull:spell.pull}:{}),...(spell.sense?{sense:spell.sense}:{}),...(spell.remedyChoice?{remedy:spell.remedyChoice}:{}),...(plan.split?{split:plan.split}:{})}
      : spell.when.follow ? {warded:spell.warded,element:spell.element} :
        {...point,...(spell.option?{option:spell.option}:{}),...(spell.wave||spell.weaponDie?{element:spell.element}:{}),...(plan.centers?{centers:plan.centers}:{}),
          ...(plan.pick?{pick:plan.pick,bloom:plan.bloom}:{}),
          ...(plan.protect?{protect:plan.protect}:{}),...(plan.heightened?{heightened:plan.heightened}:{})},
    shown:targets.map(e=>[e.token.id,targetStamp(e)]).sort((a,b)=>a[0].localeCompare(b[0])) };
}
