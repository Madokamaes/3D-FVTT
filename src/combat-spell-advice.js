import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { combatantTokenIdInScene } from './combat-portraits.js';
import { canSeeToken, projectedToken } from './combat-reach.js';
import { routeToRange } from './combat-path.js';
import { feet } from './basic-attack-rules.js';
import { bodyCenter, spellBody } from './spell-volume.js';
import { magicChoices, marks } from './class-magic.js';
import { DepletedSpell, readSpell, spatialActivities, spellBlock, spellCost, UnsupportedSpell } from './spell-activity.js';
import { aidIncrease } from './class-aid.js';
import { planSpell, spellIntent } from './spell-targets.js';
import { areaAims, castingPositions, guardianElement } from './combat-spell-aim.js';
import { castingLanes } from './combat-spell-spacing.js';
import { firingPatterns, spherePatterns } from './combat-spell-patterns.js';
import { friendlySpell, scoreSpell, splitShots } from './combat-spell-score.js';
import { ongoing } from './class-features.js';
import { spellPayment } from './combat-resources.js';
import { blockedRecovery, deathState } from './combat-death.js';
import { remedyTarget, sameRemedy } from './spell-cleansing.js';

function alliesOf(ctx,turn) {
  const list=new Set([turn.source]);
  for (const c of turn.combat.turns) {
    if (c.defeated || c.isDefeated || c.hidden) continue;
    const id=combatantTokenIdInScene(c,{sceneId:turn.scene.id,gm:true});
    const token=id && ctx.canvas.tokens.get(id), d=token?.document;
    if (d?.parent===turn.scene && d.disposition===turn.source.document.disposition && canSeeToken(token) &&
      d.actor?.system.attributes.hp?.value>=0 && !deathState(d.actor).dead &&
      !['hidden','hiding'].some(k=>d.actor.statuses?.has(k))) list.add(token);
  }
  return [...list];
}

function supportTargets(allies,spell,ctx) {
  const priority=token=>{
    const actor=token.document.actor,hp=actor.system.attributes.hp;
    if (spell.cleanse) return remedyTarget(ctx,spell,actor).remedy?.value??0;
    const maximum=hp.effectiveMax??hp.max;
    if (spell.id==='aid') return aidIncrease(actor,spell)>0 ? (hp.value===0?10:2-hp.value/maximum) : 0;
    if (spell.enhance || spell.support) return hp.value && !ongoing(actor,spell.id) ? 2-hp.value/maximum : 0;
    if (spell.heal==='temphp') return hp.value>0 ? 1/(1+(hp.temp||0)) : 0;
    return hp.value===0 ? 10+deathState(actor).failure : 1-hp.value/maximum;
  };
  return allies.map(token=>({token,value:priority(token)})).filter(e=>e.value>0)
    .sort((a,b)=>b.value-a.value).map(e=>e.token);
}

// A ready area, multi-target or high-level activity can change the entire
// turn. Don't quietly replace it with a basic attack if its rules are opaque.
function requestReview(ctx,turn,decision,{activity,item,title,info}) {
  // Optional second-phase finisher remains a manual GM decision.
  if (!activity.canUse || (activity.activation.type==='bonus' ? turn.bonus : turn.action)) return;
  const target=activity.target;
  if (!target?.template?.type && !(Number(target?.affects?.count)>1) &&
    !(item.type==='spell' && item.system.level>=3)) return;
  try { spellCost(activity,undefined,ctx.game); }
  catch(e) { if (!(e instanceof UnsupportedSpell)) return; }
  // A spell that needs manual targeting or cannot be scored is not a
  // prerequisite for another action. Keep its reason in the inventory.
  if (item.type==='spell' && gameRules(ctx)) {info.skipped=true;return;}
  info.review=true;
  // Actor resets can recreate Activity documents without changing the card.
  const stamp=JSON.stringify([activity.id,activity.type,activity.activation.type,activity.activation.value,
    activity.requiresSpellSlot,activity.consumption?.spellSlot,activity.consumption?.targets?.map(t=>[t.type,t.target,t.value]),
    target?.affects?.type,target?.affects?.count,target?.template?.type,target?.template?.size,info.reason]);
  (decision.review??=[]).push({activity,item,stamp,title,revision:item._stats?.modifiedTime});
}

function checkRecipients({spell,targets}) {
  for (const {token,actor} of targets) {
    if ((spell.heal || spell.id==='aid') && deathState(actor).dead)
      throw Error('目标已经死亡，普通治疗前请 GM 核对');
    if (!canSeeToken(token) || ['paused','pending'].includes(token.document.movement?.state) ||
      (spell.damage || spell.heal) && typeof actor.applyDamage!=='function' ||
      spell.save && typeof actor.rollSavingThrow!=='function') throw Error('受影响人物的状态或结算接口尚未确认');
  }
}

// The GM projection includes concealed and non-combatant bystanders. Reject
// incidental targets instead of relying on the visible-only UI projection.
function safePlan(ctx,turn,spell,aim,foes) {
  const {tokens,scene,dimensions}=ctx.canvas;
  if (tokens.get(turn.source.id)!==turn.source) {
    // A projected self-origin must replace the caster in every area and aura
    // query. Never leave a second body behind at the original position.
    const get=id=>id===turn.source.id?turn.source:tokens.get(id);
    const placeables=tokens.placeables.map(t=>t.id===turn.source.id?turn.source:t);
    ctx={...ctx,canvas:{scene,dimensions,ready:true,tokens:{placeables,get}}};
  }
  let plan=planSpell(ctx,turn,spell,aim,{execute:true});
  if (plan.reason) return plan;
  if (!plan.targets.length) return;
  if (!friendlySpell(spell)) {
    const others=plan.targets.filter(e=>!foes.has(e.token));
    if (others.length) {
      const protect=spell.sculpt || spell.careful && (spell.carefulModern || spell.save.onSave==='none') && spell.careful;
      if (!protect || others.length>protect || spell.save.onSave==='full' ||
        spell.statuses.some(s=>s.onSave) || others.some(e=>e.side!=='友方' || !canSeeToken(e.token)))
        throw Error('范围会波及自身、友方或其他未指定角色');
      plan=planSpell(ctx,turn,spell,{...aim,protect:others.map(e=>e.token.id)},{execute:true});
      if (plan.reason || plan.targets.some(e=>!e.protected && !foes.has(e.token))) return;
    }
  }
  checkRecipients(plan);
  return plan;
}

function* aims(turn,ability,enemies,allies,rank,ctx) {
  const {spell}=ability;
  if (spell.shape.kind!=='token') {
    if (ability.patterns && turn.source===ability.origin) yield* ability.patterns;
    for (const aim of areaAims(turn,spell,enemies,allies,rank,ability.modern)) {
      if (ability.modern && spell.selective && spell.limitTargets && enemies.length>spell.limitTargets)
        aim.pick=enemies.slice(0,spell.limitTargets).map(e=>e.token.id);
      if (spell.heightened) {
        for (const e of enemies.slice(0,2)) yield {...aim,heightened:e.token.id};
      } else yield aim;
    }
    return;
  }
  if (spell.shape.self) {yield {target:turn.source.id,...(spell.shroud?{element:spell.elements[0]}:{})};return;}
  const targets=friendlySpell(spell) ? supportTargets(allies,spell,ctx) : enemies.map(e=>e.token);
  for (const token of targets.slice(0,rank===1?1:Math.max(spell.count??0,2+rank))) {
    if (spell.command) {
      yield {target:token.id,command:'halt'};
      if (rank>=3) yield {target:token.id,command:'grovel'};
    } else if (spell.orb || ability.modern && (spell.hitElement || spell.resistChoice) && spell.elements?.length) {
      const traits=token.document.actor.system.traits??{};
      const affinity=t=>traits.di?.value?.has(t)?-2:traits.dr?.value?.has(t)?-1:traits.dv?.value?.has(t)?1:0;
      const element=[...spell.elements].sort((a,b)=>affinity(b)-affinity(a))[0];
      yield {target:token.id,element};
    } else yield {target:token.id};
  }
}

function* assess(ctx,turn,ability,env) {
  const {spell,title,info}=ability, {style,allies,foes,focusTarget,candidates,rejected,blocked}=env;
  const enemies=spell.damage && !friendlySpell(spell) && env.down?.length && spell.id!=='harm'?
    [...env.enemies.slice(0,Math.min(3,style.rank)),...env.down.slice(0,2),...env.enemies.slice(Math.min(3,style.rank))]:env.enemies;
  if (!info.targets) info.reason='未找到可安全使用的目标或位置';
  const valid=[],volley=[],tested=new Set();
  const consider=(aim,source=turn,route,forecast)=>{
    if (route && env.field?.quiet && !spell.subtle &&
        (spell.cost.copy?.item??spell.scaled?.item??spell.item).system.properties?.has('vocal') &&
        env.field.danger(env.field.project(route))) return;
    const plan=safePlan(ctx,source,spell,aim,foes);
    if (!plan || plan.reason) {
      if (!info.targets && plan?.reason) info.reason=plan.reason;
      return plan;
    }
    if (env.field && !route && !forecast && spell.damage && spell.shape.kind!=='token' &&
        !spell.when.zone && !spell.attract && !spell.when.barrier) {
      const signature=plan.targets.map(e=>[e.token.id,e.protected,e.save?.chance,e.attack?.chance,e.branch].join(':')).join('/');
      if (tested.has(signature)) return plan;
      tested.add(signature);
    }
    let score;
    try { score=scoreSpell(ctx,source,plan,ability,{style,focusTarget,foes,route,curves:env.curves,field:env.field,successive:env.curves}); }
    catch(e) { ability.unrated=true; throw e; }
    if (!score) {
      if (!info.targets) info.reason='免疫、效果已存在或预计收益不足';
      return plan;
    }
    if (!forecast) {
      ability.covered=Math.max(ability.covered,score.rows.length);
      info.reason=null;info.targets=Math.max(info.targets??0,ability.covered);
      if (style.rank>=3 && spell.shots>1 && !route && !aim.split && score.rows[0].byShots)
        volley.push(score.rows[0]);
    }
    const intent=spellIntent(source,plan);
    const key=[intent.item,intent.activity,intent.shown.map(([id])=>id).join(','),intent.aim.command,intent.magic?.repel].join('/');
    const label=spell.command?title+(intent.aim.command==='grovel'?' · 趴下':' · 立定'):title;
    (forecast??candidates).push({kind:'spell',title:label,plan,intent,key,route,...score});
    return plan;
  };
  if (spell.shape.kind!=='token') env.areas.push({ability,consider});
  else if (env.field && spell.heal && spell.heal!=='temphp' && !spell.shape.self && spell.count>1)
    env.relief.push({ability,consider});
  else if (env.field && !spell.shape.self && !friendlySpell(spell)) env.direct.push({ability,consider});
  if (env.field && style.rank>=4 && spell.damage && spell.shape.kind==='sphere' && !spell.shape.self &&
      !spell.shape.ground && !spell.centers && !spell.selective && !spell.heightened && !spell.wave) {
    const key=[spell.shape.size,spell.shape.range,spell.sculpt,spell.careful].join('/');
    if (!env.patterns.has(key)) env.patterns.set(key,spherePatterns(turn,spell,env.enemies,allies));
    ability.origin=turn.source;
    ability.patterns=env.patterns.get(key);
  }
  for (const aim of aims(turn,ability,enemies,allies,style.rank,ctx)) {
    yield;
    try {
      const plan=consider(aim);
      if (plan && !plan.reason && spell.count>1 && !valid.includes(aim.target)) valid.push(aim.target);
      if (plan?.reason && aim.target && !spell.count && aim.target!==turn.source.id &&
        (plan.distance>spell.shape.range || plan.reason==='全掩护')) {
        const target=ctx.canvas.tokens.get(aim.target);
        if (target && !foes.get(target)?.down) blocked.push({target,consider,ability,aim});
      }
    } catch(e) {
      if (!info.targets) info.reason=e.message;
      rejected.add(title+' · '+e.message);
    }
  }
  if (volley.length>1) {
    const split=splitShots(volley,spell.shots);
    if (split) {
      yield;
      try { consider(split); }
      catch(e) { rejected.add(title+' · '+e.message); }
    }
  }
  // Every extra target is verified again as part of the combined cast. A
  // mass heal can have an additional distance limit from its primary target.
  if (valid.length && spell.id==='chain-lightning') {
    // A secondary target can be outside the caster's initial range.
    for (const {token} of enemies) if (!valid.includes(token.id)) valid.push(token.id);
  }
  if (valid.length>1) for (const target of valid.slice(0,['mass-cure-wounds','chain-lightning'].includes(spell.id)?3:1)) {
    let split=[target];
    for (const id of valid) {
      if (id===target || split.length>=spell.count) continue;
      yield;
      try {
        const attempt=[...split,id];
        const group=consider({target,split:attempt,...(spell.command?{command:'halt'}:{})});
        if (group && !group.reason) split=attempt;
      } catch { /* This recipient may not share a legal group with the others. */ }
    }
  }
}

// Expand only choices whose cost and eligibility can be rebuilt from the
// original item. One metamagic at a time, never combine payment plans.
function alternatives(ctx,turn,spell,style,enemies,allies,modern,tactical) {
  if (spell.item.type!=='spell') return [];
  const extras=[];
  const add=(slot,meta)=>{
    try {
      const s=readSpell(ctx,turn,spell.activity,slot,undefined,{meta});
      if (!s.replace && !spellBlock(ctx,turn,s)) extras.push(s);
    } catch { /* Unavailable optional slot, feature pool or scaling. */ }
  };
  const blocked=spellBlock(ctx,turn,spell);
  if (modern && !blocked && spell.id==='eldritch-blast' && spell.repel===false && ctx.allowMovement) {
    const pushed=readSpell(ctx,turn,spell.activity,undefined,undefined,{repel:true});
    if (pushed.repel && !spellBlock(ctx,turn,pushed)) extras.push(pushed);
  }
  if (style.rank>=3 && !blocked && spell.cost.slot) {
    const recipients=friendlySpell(spell)?allies:enemies;
    const more=spell.count && spell.count<recipients.length && !['mass-cure-wounds','mass-healing-word'].includes(spell.id);
    const scales=spell.shots || spell.scaled.damage?.parts?.some(p=>p.scaling?.number>0) || spell.scaled.healing?.scaling?.number>0;
    const choice=spell.cost.slots.find(s=>s.level>spell.cost.level);
    if (choice && (more || scales)) add(choice.slot);
    if (tactical && choice && style.rank>=4 && (more || spell.shots>1 || scales && spell.damage)) {
      // Include a decisive upcast without enumerating every slot. Only
      // extra recipients or a genuine damage increase justify the probe.
      const ceiling=more && !spell.shots ? spell.cost.level+recipients.length-spell.count:
        Math.max(spell.cost.level+2,5);
      const high=spell.cost.slots.filter(s=>s.level>choice.level && s.level<=ceiling).at(-1);
      if (high) add(high.slot);
    }
    if (spell.cleanse && spell.id==='dispel-magic') {
      const enemyLevel=allies.map(t=>remedyTarget(ctx,spell,t.document.actor).remedy)
        .filter(r=>r?.dc).sort((a,b)=>b.value-a.value)[0]?.level;
      const enough=spell.cost.slots.find(s=>s.level>=enemyLevel);
      if (enough) add(enough.slot);
    }
  }
  if (style.rank<2) return extras;
  const far=enemies.some(e=>e.distance>spell.shape.range*feet(turn.scene.grid.units));
  const affinity=type=>enemies.reduce((sum,{token})=>{
    const t=token.document.actor.system.traits;
    return sum+(t?.di?.value?.has(type)?-2:t?.dr?.value?.has(type)?-1:t?.dv?.value?.has(type)?1:0);
  },0);
  let transmute;
  for (const m of magicChoices(turn,spell)) {
    if (m.to) {
      if (affinity(m.to)>affinity(transmute?.to??m.from)) transmute=m;
      continue;
    }
    if (m.key==='quickened-spell' && turn.action && !turn.bonus ||
      m.key==='subtle-spell' && blocked?.includes('沉默') ||
      !blocked && style.rank>=3 && (m.key==='careful-spell' && !spell.sculpt && allies.length>1 ||
        m.key==='distant-spell' && (far || friendlySpell(spell)) ||
        m.key==='heightened-spell' && (spell.damage || spell.statuses.length)))
      add(spell.cost.slot,m.key);
  }
  if (transmute) add(spell.cost.slot,transmute.key);
  return extras;
}

// A limited offline-only alternative to Dodge. Aim at the last public
// cast, even if that square has since become empty. No direct target,
// selective spells, persistent areas or collateral damage to bystanders.
function lastCastOption(view,turn,entry,s) {
  const {shape}=s;
  if (!s.damage || !s.save || s.concentration || s.replace || s.cardDecision || s.when.zone ||
      s.when.barrier || s.selective || s.centers || s.bonus || s.attack || s.attract || s.sacrifice ||
      !['sphere','line','cone'].includes(shape.kind) || spellBlock(view.ctx,turn,s)) return;
  const {grid}=turn.scene,from=bodyCenter(spellBody(turn.source,grid)),p=view.point;
  const dx=p.x-from.x,dy=p.y-from.y,d=Math.hypot(dx,dy)*grid.distance/grid.size;
  const distance=Math.hypot(d,p.elevation-from.elevation);
  const width=shape.kind==='sphere'?2*shape.size:shape.kind==='cone'?Math.min(shape.size,d):shape.width;
  if (!width || width<view.remaining*1.15 ||
      shape.self && distance+.4*view.remaining>shape.size) return;
  const aim=shape.directed?{...p,direction:Math.atan2(dy,dx)*180/Math.PI,
    pitch:Math.atan2(p.elevation-from.elevation,d)*180/Math.PI}:{...p};
  const tries=[aim];
  // A bodyguard may stand close to the public position. Find an empty
  // centre that still covers it, favouring the direction away from us.
  if (shape.kind==='sphere' && !shape.self && !shape.directed) {
    const r=shape.size*.86*grid.size/grid.distance;
    for (const step of [0,1,-1,2,-2,3,-3,4]) {
      const a=Math.atan2(dy,dx)+step*Math.PI/4;
      tries.push({...p,x:p.x+r*Math.cos(a),y:p.y+r*Math.sin(a)});
    }
  }
  for (const at of tries) {
    let plan;
    try {plan=planSpell(view.ctx,turn,s,at,{execute:true});} catch {continue;}
    if (plan.reason || plan.targets.length) continue;
    const intent=spellIntent(turn,plan);
    return {kind:'spell',plan,intent,title:entry.title,key:entry.activity.id,lastCast:true,rows:[],
      score:30+Math.min(20,width*feet(grid.units)*.5)-(at===aim?0:4),
      reasons:['尝试覆盖敌人消失前的施法位置，可能落空']};
  }
}

// Losing sight of the last opponent does not make a downed ally or a
// defensive spell disappear. The normal GM policy only uses friendly casts.
export function* defensiveCasts(ctx,turn,style,until) {
  const candidates=[];
  if (!['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'))) return candidates;
  const allies=alliesOf(ctx,turn).filter(t=>t===turn.source || !t.document.actor.statuses.has('invisible'));
  const view=ctx.offlineCombat && !turn.action && ctx.lastCastView?.(ctx,turn);
  const env={style,allies,foes:new Map(),enemies:[],candidates,rejected:new Set(),blocked:[]};
  let probes=0;
  for (const entry of spatialActivities(turn.actor)) {
    if (performance.now()>=until || ++probes>64) break;
    yield;
    try {
      const s=readSpell(ctx,turn,entry.activity);
      if (view && s.damage) {
        const option=lastCastOption(view,turn,entry,s);
        if (option) candidates.push(option);
        continue;
      }
      if (s.shape.kind!=='token' || s.damage || !friendlySpell(s) || s.replace || s.cardDecision ||
          s.sacrifice || s.enchant || s.cleanse || spellBlock(ctx,turn,s)) continue;
      if (s.id==='see-invisibility' || s.id==='true-seeing') {
        const plan=safePlan(ctx,turn,s,{target:turn.source.id},env.foes);
        if (plan && !plan.reason && plan.targets.length===1 && plan.targets[0].token===turn.source) {
          const intent=spellIntent(turn,plan);
          candidates.push({kind:'spell',plan,intent,title:entry.title,key:entry.activity.id,score:113,
            rows:[{token:turn.source,name:turn.source.document.name}],reasons:['恢复识破隐形的能力']});
        }
      } else if (s.heal || ['aid','shield-of-faith','mage-armor','death-ward'].includes(s.id)) {
        if (!supportTargets(allies,s,ctx).length) continue;
        yield* assess(ctx,turn,{...entry,spell:s,modern:true,covered:0,info:{},formulas:new Map()},env);
      }
    } catch { /* An unavailable defense never permits guessing a target. */ }
  }
  return candidates.filter(c=>c.score>0 && (c.lastCast || c.plan.targets.length && c.plan.targets.every(e=>allies.includes(e.token))));
}

// Reorder a legal pair, never manufacture an attack or spend it during
// planning. The pilot plans again after payment, movement and reactions.
export function markBeforeHits(turn,candidates,foes,followups,ctx) {
  if (turn.action || turn.bonus || turn.actor.concentration?.effects?.size) return;
  if (followups && (turn.choice || turn.record?.sequence?.length)) return;
  const hits=new Map();
  for (const c of candidates) {
    if (c.route && (!followups || c.disengage || c.route.risks.length)) continue;
    const weapon=c.kind==='attack', s=c.kind==='spell' && c.plan.spell;
    if (weapon ? c.weapon.offhand || c.weapon.hew : !s?.attack || s.cost.level || s.bonus || s.concentration || c.rows.length!==1)
      continue;
    const n=weapon ? turn.limit : s.shots, chance=weapon?c.plan.chance:c.rows[0].chance;
    const token=weapon?c.enemy.token:c.rows[0].token, hp=foes.get(token)?.hp;
    const gain=weapon ? c.outlook?.burst?.effective??c.outlook?.effective*n : c.effective;
    if (!(n>=2 && chance>=.35 && gain>0 && (followups?hp>Math.max(6,gain*.62):hp>gain+3.5*n && hp>=22))) continue;
    if (!hits.has(token)) hits.set(token,[]);
    hits.get(token).push({action:c,weapon,score:c.score,chance,n});
  }
  for (const c of candidates) {
    if (c.kind!=='spell' || c.route || !marks.has(c.plan.spell.id)) continue;
    const s=c.plan.spell,{id,modern}=s;
    if (followups && !s.bonus) continue;
    let best=c.score,next;
    for (const hit of hits.get(c.rows[0].token)??[]) {
      if (id==='hunters-mark' && !modern && !hit.weapon) continue;
      if (followups && !hit.weapon) {
        const paid=spellPayment(turn,s.payment??s.activity,!!s.cost.slot);
        if (spellBlock(ctx,{...turn,...paid,record:{...turn.record,...paid}},hit.action.plan.spell)) continue;
      }
      const score=hit.score+Math.min(20,hit.chance*hit.n*(followups?9:5));
      if (score>best) {best=score;next=hit.action;}
    }
    if (best>c.score) {
      if (followups) {
        followups.set(c,next);
        c.nextAction={kind:next.kind,ability:next.plan.spell?.id??next.weapon.key,targets:[c.rows[0].token.id]};
      }
      c.factors.push({name:'先标记再连续攻击',value:best-c.score});
      c.score=best;
    }
  }
}

export function* spellAdvice(ctx,turn,env) {
  if (!['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'))) return;
  const {style,notes,rejected,decision,all}=env;
  const foes=new Map(all.map(e=>[e.token,e])), allies=alliesOf(ctx,turn), blocked=[];
  for (const d of env.down??[]) foes.set(d.token,d);
  const available=[], skills=new Set(), areas=[], catalog=[];
  let total=0, manual=0, depleted=0;
  for (const entry of spatialActivities(turn.actor)) {
    yield;
    const {activity,title}=entry;
    if (++total>128) {notes.add('活动过多，仅核对前 128 项空间能力');break;}
    const info={title,action:activity.activation.type==='bonus'?'附赠动作':'动作'};
    catalog.push(info);
    try {
      const spell=readSpell(ctx,turn,activity);
      if (spell.command && !(env.modern && spell.autoCommand)) throw new UnsupportedSpell('命令术需要选择命令词，请手动施放');
      if (spell.blade || spell.when.terrain==='rubble' && !(env.modern && spell.gameRules) || spell.metal ||
          ['vortex-warp','scatter','thunder-step','grasping-vine','mordenkainens-faithful-hound',
            'immovable-object','tether-essence','calm-emotions'].includes(spell.id) ||
          ['telekinesis','bestow-curse'].includes(spell.id) && !(env.modern && spell.options))
        throw new UnsupportedSpell('需要指定武器、地形、落点或法术分支，请手动施放');
      if (spell.sacrifice) throw new UnsupportedSpell('生命转换会伤及施法者，须由本人决定');
      if (spell.enchant || !env.modern && (spell.shroud || spell.spiritualWeapon)) throw new UnsupportedSpell('需选择具体武器、强化属性或受影响的生物，请手动施放');
      if (spell.cardDecision) throw new UnsupportedSpell('旧卡数据有冲突，请 GM 确认规则后施放');
      if (spell.legacyConflict) throw new UnsupportedSpell('疫病虫群的旧持续伤害与卡面冲突，请 GM 核对');
      const {cost}=spell;
      info.cost=[cost.slot && (cost.slot==='pact'?'契约 ':'')+cost.level+' 环 · 余 '+cost.value,
        cost.resource && (cost.units>1?'消耗 '+cost.units+' 充能，余 '+cost.uses:'余 '+cost.uses+' 次'),
        spell.concentration && '需专注'].filter(Boolean).join(' · ');
      if (spell.replace) throw Error('保留现有专注，换专注请手动处理');
      const reason=spellBlock(ctx,turn,spell);
      const variants=alternatives(ctx,turn,spell,style,env.enemies,allies,env.modern,!!env.field);
      if (!reason) variants.unshift(spell);
      if (!variants.length) {info.reason=reason;continue;}
      if (spell.when.follow && !guardianElement(turn,spell))
        throw new UnsupportedSpell('灵体卫士伤害类型未确认，请 GM 核对阵营');
      if (!spell.support && spell.statuses.some(s=>s.status==='invisible')) throw new UnsupportedSpell('隐形效果需 GM 判断');
      const kind=spell.cleanse?'解除控制':spell.id==='power-word-kill'?'生命阈值':spell.heal?'治疗':friendlySpell(spell)?'强化':marks.has(spell.id)?'标记':spell.when.zone?'持续区域':spell.statuses.length?'控制':
        spell.shape.kind!=='token'?'范围伤害':'单体伤害';
      info.kind=kind;
      skills.add(kind);
      if (friendlySpell(spell) && !supportTargets(allies,spell,ctx).length) {
        info.reason='没有需要该效果的友方';
        continue;
      }
      info.reason='本轮搜索未展开';
      for (const variant of variants) {
        const title=[entry.title,variant.repel && '斥力',variant.metaLabel,variant.cost.level>cost.level && variant.cost.level+' 环'].filter(Boolean).join(' · ');
        available.push({...entry,title,spell:variant,kind,info,modern:env.modern,covered:0,formulas:new Map()});
      }
    } catch(e) {
      if (e instanceof DepletedSpell) depleted++;
      else manual++;
      info.reason=e.message;
      if (e instanceof UnsupportedSpell) requestReview(ctx,turn,decision,{...entry,info});
      rejected.add(title+' · '+e.message);
    }
  }
  if (!total) return;
  decision.abilities=catalog;
  if (depleted) notes.add(depleted+' 项能力的法术位或充能已耗尽');
  if (depleted===total && !decision.hasAttack) decision.depleted=true;
  if (!decision.hasAttack && !available.length) {
    const reason=catalog.find(a=>a.reason);
    if (reason) decision.error=reason.title+' · '+reason.reason;
    if (turn.bonus && !manual && !turn.record?.sequence?.length) decision.exhausted=true;
  }
  if (manual) notes.add(manual+' 项空间能力不可自动使用或需手动核对');
  if (skills.size) {
    if (!style.melee && !style.ranged) style.role=skills.has('治疗') || skills.has('解除控制')?'治疗支援':'施法与特殊能力';
    style.traits.push(...skills);
  }
  if (!available.length) return;
  decision.hasAbility=true;
  const shared={...env,foes,allies,blocked,areas,direct:[],relief:[],patterns:new Map()};
  // Give each effect category a turn before testing more placements of the
  // same ability. The number of exact 3D projections is bounded per decision.
  const groups=new Map(), queue=[];
  for (const a of available) {
    if (!groups.has(a.kind)) groups.set(a.kind,[]);
    groups.get(a.kind).push(a);
  }
  for (const items of groups.values()) items.sort((a,b)=>Number(!!a.spell.cost.slot)-Number(!!b.spell.cost.slot)
    || b.spell.cost.level-a.spell.cost.level);
  const limit=Math.min(available.length,4+style.rank*(env.modern?5:3));
  for (let i=0;queue.length<limit;i++)
    for (const items of groups.values()) if (items[i] && queue.length<limit) queue.push(assess(ctx,turn,items[i],shared));
  if (limit<available.length) notes.add('按效果类别选出 '+limit+' / '+available.length+' 项能力进行比较');
  let probes=0;
  const until=env.until??Infinity;
  const quota=16+style.rank*(env.modern?28:16);
  while (queue.length && performance.now()<until) {
    // A blocked high-level caster can exhaust the usual quota on invalid
    // origins. Spend spare time finishing that search before giving up.
    if (probes>=quota && (!env.curves || probes>=quota*4 ||
        env.candidates.some(c=>c.kind==='attack' || c.kind==='spell'))) break;
    yield;
    const next=queue.shift();
    try {
      if (!next.next().done) {queue.push(next);probes++;}
    } catch(e) {rejected.add(e.message);}
  }
  if (queue.length) {
    decision.timedOut=true;
    notes.add('已达到本轮施法搜索上限，只比较已核对的落点');
  }
  if (env.field && style.rank>=4 && !turn.choice) {
    try { yield* firingPatterns(turn,shared,until); }
    catch(e) { rejected.add('搜索直线和锥形施法位置 · '+e.message); }
  }
  if (env.routeFor) yield* movedSpells(ctx,turn,shared,until);
  if (skills.has('标记') && !env.modern) markBeforeHits(turn,env.candidates,foes);
  for (const a of available) if (a.unrated && !a.info.targets && !a.info.review && !a.info.skipped) requestReview(ctx,turn,decision,a);
}

// A target can be inside the nominal range but behind a wall. Rank the
// reachable lanes once and try a small number of new origins. Even for
// chains, rebuild the whole recipient list after every added target.
function* spellLanes(ctx,turn,env,until) {
  const {direct,field,style,enemies,allies,rejected}=env;
  const ready=direct.filter(({ability:a})=>a.covered<Math.min(a.spell.count||1,enemies.length))
    .sort((a,b)=>(b.ability.spell.count||1)-(a.ability.spell.count||1) ||
      b.ability.spell.cost.level-a.ability.spell.cost.level);
  if (!ready.length || performance.now()>=until) return;
  const points=yield* env.stations(),lanes=[];
  const relevant=enemies.map(e=>field.foes.find(u=>u.id===e.token.id)).filter(Boolean);
  const limit=style.rank>=5?5:3;
  for (const route of points) {
    yield;
    if (performance.now()>=until) return;
    const p=field.project(route),open=[];
    for (const e of relevant) {
      const l=field.line(p,e);
      if (l.cover!==Infinity) open.push({id:e.id,d:l.distance,bias:l.high-l.cover});
    }
    if (open.length) lanes.push({route,open,exposure:field.spacing?.exposure(route)??0});
  }
  let checked=0;
  for (const {ability,consider} of ready.slice(0,limit)) {
    const {spell}=ability;
    const range=spell.shape.range*feet(turn.scene.grid.units);
    const goal=Math.min(spell.count||1,enemies.length);
    const routes=[];
    for (const {route,open,exposure} of lanes) {
      const hits=open.filter(a=>a.d<=range+.51);
      if (!hits.length) continue;
      const weight=Math.min(hits.length,goal)*15+Math.max(...hits.map(a=>a.bias))
        -route.risks.length*25-route.budget.cost/route.budget.speed*7-exposure;
      routes.push({route,hits,weight});
    }
    for (const {route,hits} of routes.sort((a,b)=>b.weight-a.weight).slice(0,4)) {
      const source=projectedToken(turn.source,route.points.at(-1)),after={...turn,source};
      for (const aim of aims(after,ability,enemies,allies,style.rank,ctx)) {
        if (!hits.some(h=>h.id===aim.target)) continue;
        if (++checked>38 || performance.now()>=until) return;
        yield;
        try {
          const first=consider(aim,after,route);
          if (!first || first.reason || !spell.count) continue;
          const split=[aim.target];
          for (const e of enemies) {
            if (e.token.id===aim.target || split.length>=spell.count) continue;
            if (++checked>38 || performance.now()>=until) return;
            yield;
            try {
              const attempt=[...split,e.token.id];
              const group=consider({...aim,split:attempt},after,route);
              if (group && !group.reason) split.push(e.token.id);
            } catch { /* An additional recipient failed the original rules. */ }
          }
        } catch(e) {rejected.add(ability.title+' · '+e.message);}
        if (ability.covered>=goal) break;
      }
      if (ability.covered>=goal) break;
    }
  }
}

// A mass heal on just the caster can hide a reachable downed ally.
// Rank possible origins by lives reached, then rebuild the recipient list
// through the normal range, spacing, visibility and healing checks.
function* reliefLanes(ctx,turn,env,until) {
  const {field,relief}=env;
  if (!relief.length || turn.actor.statuses.has('blinded')) return;
  const injured=field.friends.filter(a=>a.hp<a.max && !a.death?.dead &&
    !blockedRecovery(ctx.canvas.tokens.get(a.id).document.actor,turn.combat))
    .sort((a,b)=>a.hp/a.max-b.hp/b.max).slice(0,8);
  if (!injured.length || injured[0].hp>injured[0].max*.5) return;
  let probes=0;
  for (const {ability,consider} of relief.slice(0,4)) {
    const {spell,covered}=ability;
    if (covered>=Math.min(injured.length,spell.count)) continue;
    const range=spell.shape.range*feet(turn.scene.grid.units);
    const lanes=[];
    for (const route of yield* env.stations()) {
      yield;
      if (performance.now()>=until) return;
      if (route.risks.length) continue;
      const p=field.project(route);
      if (field.danger(p)) continue;
      const hits=injured.filter(a=>{
        if (a===field.self) return true;
        const l=field.line(p,a);
        return l.distance<=range+.51 && l.cover!==Infinity;
      }).slice(0,spell.count);
      if (hits.length<=covered && !hits.some(a=>!a.hp && a!==field.self)) continue;
      const score=hits.reduce((n,a)=>n+(a.hp?2-a.hp/a.max:6),0)-route.budget.cost/route.budget.speed;
      lanes.push({score,route,hits});
    }
    for (const {route,hits} of lanes.sort((a,b)=>b.score-a.score).slice(0,4)) {
      const after={...turn,source:projectedToken(turn.source,route.points.at(-1))};
      for (const primary of hits.slice(0,spell.id==='mass-cure-wounds'?3:1)) {
        let split=[];
        for (const t of [primary,...hits.filter(a=>a!==primary)]) {
          if (++probes>32 || performance.now()>=until) return;
          yield;
          try {
            const attempt=[...split,t.id];
            const plan=consider({target:primary.id,split:attempt},after,route);
            if (plan && !plan.reason) split=attempt;
          } catch { /* Spacing may exclude just this recipient. */ }
          if (!split.length) break;
        }
        if (ability.covered>=Math.min(injured.length,spell.count)) break;
      }
      if (ability.covered>=Math.min(injured.length,spell.count)) break;
    }
  }
}

function* movedSpells(ctx,turn,env,until) {
  const {areas,blocked,foes,style,decision,enemies,allies,candidates,task,rejected}=env;
  if (env.field && !turn.choice && style.rank>=3) {
    try {yield* reliefLanes(ctx,turn,env,until);}
    catch(e) {rejected.add('搜索群体救援位置 · '+e.message);}
    try {yield* spellLanes(ctx,turn,env,until);}
    catch(e) {rejected.add('搜索施法射线 · '+e.message);}
    const lanes=yield* castingLanes(env,turn,until);
    const hiding=candidates.find(c=>c.escape);
    if (hiding || lanes.length && turn.actor.statuses.has('invisible')) {
      // Test only the strongest covered spells plus a forced movement
      // option. Rebuild aims from the new origin, including the caster.
      const picks=[...areas,...env.direct].filter(({ability:a})=>a.covered && !a.spell.shape.self &&
        (a.spell.damage || a.spell.save)).map(row=>({...row,value:Math.max(0,...candidates.filter(c=>
          c.plan?.spell?.id===row.ability.spell.id && c.intent.slot===row.ability.spell.cost.slot).map(c=>c.score))}));
      picks.sort((a,b)=>Number(!!b.ability.spell.attract)-Number(!!a.ability.spell.attract)||b.value-a.value);
      const forecast=hiding?[]:undefined;
      let tries=0;
      for (const {route} of hiding?[hiding.escape]:lanes) {
        const source=projectedToken(turn.source,route.points.at(-1)),after={...turn,source};
        for (const {ability,consider} of picks.slice(0,5)) {
          const {spell}=ability;
          if (hiding && (spell.bonus || spell.concentration || !spell.damage ||
              spell.cost.slot===hiding.intent.slot && spell.cost.value<2)) continue;
          let n=0;
          for (const aim of aims(after,ability,enemies,allies,style.rank,ctx)) {
            if (++n>5 || ++tries>32 || performance.now()>=until) break;
            yield;
            try { consider(aim,after,hiding?undefined:route,forecast); }
            catch(e) {rejected.add(ability.title+' · '+e.message);}
          }
        }
      }
      // A forecast is never submitted. Replan after the cast, after the
      // movement, and once more on our next activation.
      if (hiding) hiding.escape.next=forecast.filter(c=>c.effective>0 && !c.potential &&
        c.rows.every(r=>foes.has(r.token) && !foes.get(r.token).down)).sort((a,b)=>b.score-a.score)[0];
    }
  }
  for (const {ability,consider} of areas.slice(0,3)) {
    const {spell}=ability;
    if (ability.covered && (!spell.shape.self || style.rank<3 || ability.covered>=enemies.length)) continue;
    if (performance.now()>=until) break;
    let routes;
    try { routes=yield* env.stations(); }
    catch(e) {
      decision.incomplete=true;
      rejected.add('无法核对移动施法位置 · '+e.message);
      break;
    }
    const choices=castingPositions(turn,spell,enemies,routes,style.rank,env.field);
    for (const {source,route,count} of choices) {
      if (performance.now()>=until) break;
      if (count<=ability.covered) continue;
      const projected={...turn,source};
      let tries=0;
      for (const aim of aims(projected,ability,enemies,allies,style.rank,ctx)) {
        if (++tries>2+style.rank || performance.now()>=until) break;
        yield;
        try {consider(aim,projected,route);}
        catch(e) {rejected.add(ability.title+' · '+e.message);}
        if (ability.covered>=count) break;
      }
    }
  }
  const grid=turn.scene.grid;
  let soughtLane=false;
  for (const {target,consider,ability,aim} of blocked.slice(0,style.rank+1)) {
    if (performance.now()>=until) {decision.timedOut=true;break;}
    const {spell}=ability;
    try {
      const touch=spell.scaled.range?.units==='touch' || spell.scaled.actionType==='msak';
      const seek=env.field && !soughtLane && !touch && foes.has(target) &&
        !candidates.some(c=>c.kind==='attack' || c.kind==='spell' && !c.plan.spell.heal || c.kind==='approach');
      if (seek) soughtLane=true;
      const path=yield* routeToRange(ctx,turn,target,spell.shape.range*feet(grid.units),
        source=>safePlan(ctx,{...turn,source},spell,aim,foes)??{reason:'无法从此处使用能力'},
        {flying:env.flying,safeEdge:env.safeEdge,maxNodes:seek?360:48+style.rank*12,exactRange:touch?undefined:spell.shape.range});
      const route=env.routeFor(path.route);
      if (!route) continue;
      if (!path.route.budget.clamped) {
        const source=projectedToken(turn.source,route.points.at(-1));
        consider(aim,{...turn,source},route);
      } else if (task==='pursue' && foes.has(target) &&
        scoreSpell(ctx,turn,path,ability,{style,focusTarget:env.focusTarget,foes,route})) {
        candidates.push({kind:'approach',enemy:foes.get(target),route,score:9-route.risks.length*5,
          reasons:['向'+ability.title+'的射程内接近']});
      }
    } catch(e) {rejected.add(ability.title+' · '+e.message);}
  }
  if (!env.field || turn.choice || style.rank<3 || !blocked.length) return;
  // A legal shot at one target may end the search before the caster
  // has seen a firing lane to another. Only fill missing alternatives,
  // without replacing an already reachable target with a longer route.
  const {field}=env;
  let points,tried=0;
  for (const {target,ability,consider,aim} of blocked) {
    if (tried>=5 || performance.now()>=until) break;
    const {spell}=ability,enemy=foes.get(target);
    const range=spell.shape.range*feet(grid.units);
    if (!enemy || range<=5 || enemy.distance>range+field.observation.economy.remaining*feet(grid.units)+.51 ||
        candidates.some(c=>c.plan?.spell?.activity===spell.activity && c.rows.some(r=>r.token===target))) continue;
    const u=field.foes.find(e=>e.id===target.id);
    if (!u) continue;
    if (!points) {
      try {points=yield* env.stations();}
      catch (e) {rejected.add('搜索受阻目标的施法位置 · '+e.message);return;}
    }
    tried++;
    let best,value=-Infinity;
    for (const route of points) {
      if (route.risks.length) continue;
      yield;
      if (performance.now()>=until) return;
      const l=field.line(field.project(route),u);
      if (l.cover===Infinity || l.distance>range+.51) continue;
      const score=l.high-l.cover-6*route.budget.cost/route.budget.speed-(field.spacing?.exposure(route)??0);
      if (score>value) {value=score;best=route;}
    }
    if (!best) continue;
    const source=projectedToken(turn.source,best.points.at(-1));
    try {consider(aim,{...turn,source},best);}
    catch (e) {rejected.add(ability.title+' · '+e.message);}
  }
}

// A proposal is never a reusable cast. Reconstruct the activity and costs,
// then compare the entire target set, pose, DC, slot and protected allies.
export function confirmedSpellIntent(ctx,turn,choice) {
  if (choice.lastCast) {
    const view=ctx.offlineCombat && ctx.lastCastView?.(ctx,turn);
    if (!view) throw Error('施法位置记录已过期');
    ctx=view.ctx;
  }
  const {intent,plan:old}=choice;
  const activity=turn.actor.items.get(intent.item)?.system?.activities?.get(intent.activity);
  const spell=readSpell(ctx,turn,activity,intent.slot,undefined,intent.magic);
  const reason=spellBlock(ctx,turn,spell);
  if (reason) throw Error(reason);
  const plan=planSpell(ctx,turn,spell,intent.aim,{execute:true});
  if (plan.reason || spell.replace || old.spell.activity!==activity || plan.spell.wounded!==old.spell.wounded ||
    spell.bonus!==old.spell.bonus || spell.concentration!==old.spell.concentration ||
    spell.heal!==old.spell.heal || spell.save?.onSave!==old.spell.save?.onSave ||
    JSON.stringify(plan.spell.statuses)!==JSON.stringify(old.spell.statuses) ||
    JSON.stringify(spellIntent(turn,plan))!==JSON.stringify(intent) ||
    plan.targets.some(e=>!old.targets.some(t=>t.token===e.token && t.actor===e.actor && t.branch===e.branch &&
      sameRemedy(t.remedy,e.remedy) &&
      t.save?.mode===e.save?.mode && t.save?.evasion===e.save?.evasion &&
      t.attack?.formula===e.attack?.formula && t.attack?.conditions?.mode===e.attack?.conditions?.mode &&
      t.save?.chance===e.save?.chance && t.attack?.chance===e.attack?.chance && t.protected===e.protected)))
    throw Error('施法目标、效果或消耗变化，请 GM 核对');
  checkRecipients(plan);
  return intent;
}
