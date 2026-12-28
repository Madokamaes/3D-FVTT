import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM,combatStamp,tokenResources,spellRestriction } from './combat-resources.js';
import { collisionTest,obscured,poseStamp,opposing } from './basic-attack.js';
import { attackCover,attackConditions,feet,unseen } from './basic-attack-rules.js';
import { moveBody,planAttraction } from './combat-motion.js';
import { projectedToken,samePosition } from './combat-reach.js';
import { elusive } from './class-martial.js';
import { spellBody,bodyCenter,collisionPoint } from './spell-volume.js';
import { pointDistance,measureAttackDistance } from './continuous-range.js';
import { rollCheck } from './combat-tests.js';
import { selectWarp, requestedLanding } from './spell-warp.js';
import { gameRules } from './combat-rulings.js';
import { concentrating,resolveDamage } from './spell-damage.js';
import { dropTrait,grantTrait,ongoing,trait } from './class-features.js';
import { recordAction } from './combat-action-runtime.js';
import { rollWeapon } from './basic-attack-rolls.js';
import { supported } from './class-smite-cards.js';
import { chooseAnchor,verifyAnchor,fixAnchor,anchorActions,planAnchor,installAnchors } from './spell-object-anchor.js';

const dog='mordenkainens-faithful-hound',hand='telekinesis',object='immovable-object';
const issued=new WeakMap();
const check=(v,msg='法术持续效果、检定或场景状态已改变')=>{if (!v) throw Error(msg);};
const title=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
const casterAbility=(turn,spell)=>spell.activity.spellcastingAbility || spell.item.system.ability || turn.actor.system.attributes.spellcasting;
const gm=ctx=>activeGM(ctx.game) && !ctx.game.paused && (!ctx.offlineCombat || gameRules(ctx)) && !ctx.gmVisionPreview && supported(ctx);
const dialog=()=>globalThis.foundry?.applications?.api?.DialogV2;
const present=(ctx,t)=>t && ctx.canvas.tokens.get(t.id)===t && t.document.parent===ctx.canvas.scene && !t.isPreview &&
  t.document.actor && !t.document.actor.statuses.has('dead') && !spellRestriction(t.document.actor,ctx.game.combat,'banished');
function live(ctx,turn,key) {
  const {actor,combat,source}=turn,e=ongoing(actor,key),m=trait(e);
  if (!e || !supported(ctx) || m.source!==source.id || m.combat!==combat.id || combat.round>m.start+m.rounds ||
      combat.round===m.start+m.rounds && combat.turn>=combat.turns.indexOf(turn.current) ||
      ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  const item=actor.items.get(m.item),focus=m.focus && actor.effects.get(m.focus);
  if (!item || item.type!=='spell' || item.actor!==actor || item.system.identifier!==key ||
      (m.focus?!focus || focus.origin!==item.uuid || !concentrating(actor).includes(focus) ||
        focus.disabled || focus.isSuppressed || e.origin!==focus.uuid || e.flags?.dnd5e?.dependentOn!==focus.uuid:
        e.origin!==item.uuid)) return;
  const r=issued.get(e);
  if (ctx.game.user.isGM && (!gm(ctx) || !r || r.combat!==combat || r.source!==source || r.actor!==actor ||
      r.item!==item || r.version!==item._stats?.modifiedTime || r.gm!==ctx.game.user || r.stamp!==JSON.stringify(m) ||
      r.revision!==e._stats?.modifiedTime || r.focus!==focus)) return;
  return {e,m,item,r};
}
async function register(ctx,cast,env,label,extra={}) {
  const {turn,spell,focus}=cast, {item,id}=spell;
  const e=await grantTrait(turn,turn.actor,id,label,{item,focus,rounds:spell.when.rounds,seconds:spell.when.rounds*6,
    data:{item:item.id,ability:cast.exercise.ability,cast:cast.id,...extra}},env.check);
  check(e);
  issued.set(e,{source:turn.source,actor:turn.actor,combat:turn.combat,item,version:item._stats?.modifiedTime,gm:ctx.game.user,
    revision:e._stats?.modifiedTime,stamp:JSON.stringify(trait(e)),focus:focus??undefined});
  const active=live(ctx,turn,id);
  check(active?.e===e);
  return active;
}

function eligible(ctx,turn,t) {
  const d=t.document,a=d.actor,s=turn.source;
  if (!present(ctx,t) || d.hidden || d.isSecret || t===s || !['tiny','sm','med','lg','huge'].includes(a.system.traits?.size) ||
      unseen(a.statuses) || turn.actor.statuses.has('blinded') ||
      typeof a.rollAbilityCheck!=='function' || typeof turn.actor.rollAbilityCheck!=='function') return false;
  const body=spellBody(t,turn.scene.grid),from=spellBody(s,turn.scene.grid);
  return !obscured(turn.scene,body,a.statuses) && !obscured(turn.scene,from,turn.actor.statuses) &&
    measureAttackDistance({actionType:'rsak'},s,t,turn.scene)?.distance*feet(turn.scene.grid.units)<=60.0001 &&
    collisionTest(ctx)(collisionPoint(bodyCenter(from)),collisionPoint(bodyCenter(body)))===false;
}
function path(ctx,env,t,p) {
  p.verify();
  const dest=planAttraction(ctx,t,spellBody(t,ctx.canvas.scene.grid),p.point,new Set(),env.gravity.canStay(t));
  check(dest && samePosition(dest,p.dest),'直线移动受墙、障碍或其他生物阻挡，请重新选点');
  return dest;
}
async function chooseHand(ctx,env,turn,entry,paid=false,requested) {
  check(eligible(ctx,turn,entry.token),'心灵遥控需要可见的巨型或更小生物');
  const move=gameRules(ctx)?!!requested:await dialog().confirm({window:{title:'心灵遥控 · 对抗成功时是否移动目标？'},
    content:'<p>可以只抓住生物。移动限同层直线 30 尺以内，不超出施法者 60 尺。</p>',
    yes:{label:'选择落点'},no:{label:'原地束缚'},defaultYes:false,rejectClose:false});
  if (move!==true) return;
  const p=await selectWarp(ctx,env,turn,entry,60,'心灵遥控',{distance:30,follow:paid,requested});
  path(ctx,env,entry.token,p);
  return p;
}
export async function prepareControl(ctx,env,cast) {
  const {turn,spell}=cast,id=spell.id;
  if (![dog,object,hand].includes(id)) return;
  check(gm(ctx) && (gameRules(ctx) || dialog()?.confirm) && cast.plan.targets.length===1,'需要当前 GM 核实专用法术目标');
  const entry=cast.plan.targets[0],ability=casterAbility(turn,spell);
  check(Number.isSafeInteger(turn.actor.system.abilities[ability]?.mod));
  const r=cast.exercise={entry,ability};
  if (id===hand) r.p=await chooseHand(ctx,env,turn,entry,false,requestedLanding(cast,entry));
  else if (id===dog) {
    check(!ongoing(turn.actor,id),'请先解散已存在的忠犬');
    r.p=await selectWarp(ctx,env,turn,entry,30,'摩登肯忠犬',{requested:requestedLanding(cast,entry)});
  } else r.anchor=await chooseAnchor(ctx,cast,entry);
}
export function verifyControl(ctx,env,cast) {
  if (!cast.exercise) return;
  const {turn,spell,exercise:r}=cast;
  check(gm(ctx) && r.ability===casterAbility(turn,spell));
  if (r.anchor) return verifyAnchor(ctx,r.entry,r.anchor);
  if (spell.id===dog) {check(!ongoing(turn.actor,dog));r.p.verify();return;}
  check(eligible(ctx,turn,r.entry.token));
  if (r.p) path(ctx,env,r.entry.token,r.p);
}
async function grab(ctx,env,turn,entry,control,p,guard,move) {
  const {item,m,r}=control, t=entry.token,actor=entry.actor;
  const rolls=[],effects=[],checkTarget=()=>{
    guard();
    check(live(ctx,turn,hand)?.e===control.e && t.document.actor===actor && eligible(ctx,turn,t));
  };
  checkTarget();
  const previous=r.held;
  if (previous && previous.parent!==actor) {await dropTrait(previous,checkTarget);r.held=null;}
  const a=await rollCheck(ctx,turn.actor,{ability:m.ability,source:turn.source,check:checkTarget});
  checkTarget();
  const b=await rollCheck(ctx,actor,{ability:'str',source:t,check:checkTarget});
  checkTarget();
  check(Number.isFinite(a.total) && Number.isFinite(b.total));
  rolls.push(a,b);
  if (a.total<=b.total) effects.push('力量对抗抵挡了遥控');
  else {
    if (p) {
      const dest=path(ctx,env,t,p);
      const moved=move?await move(entry,dest):await moveBody(env,t,[dest],checkTarget);
      if (moved && !move) env.gravity.queue(t);
      effects.push(moved?'已移动目标':'目标留在原处');
    }
    if (r.held) await dropTrait(r.held,guard);
    r.held=await grantTrait(turn,actor,'telekinetic-grip','心灵遥控 · 束缚',
      {item,focus:r.focus,end:true,statuses:['restrained'],data:{target:t.id}},guard);
    effects.push(r.held?'持续至施法者下回合结束':'免疫束缚');
  }
  return {rolls,effects,audit:['施法属性 '+a.total+' / 力量 '+b.total]};
}
export async function resolveControl(ctx,cast,targets,env) {
  const result=cast.outcome={shared:{rolls:[],total:0},rows:[]};
  if (!targets.length) return result;
  const {spell,turn,exercise:r}=cast,entry=r.entry;
  check(targets.length===1 && targets[0]===entry);
  env.check(entry);
  verifyControl(ctx,env,cast);
  let effects;
  if (spell.id===object) effects=await fixAnchor(ctx,cast,r.anchor,env.check);
  else if (spell.id===dog) {
    await register(ctx,cast,env,'摩登肯忠犬',{point:r.p.point,dest:r.p.dest});
    effects=['忠犬守卫固定位置'];
  } else {
    const control=await register(ctx,cast,env,'心灵遥控');
    const outcome=await grab(ctx,env,turn,entry,control,r.p,()=>env.check(entry),env.forceStep);
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'心灵遥控'},{...outcome,hits:[]},env.newId());
    effects=outcome.effects;
  }
  result.rows.push({entry,effects,total:0,damage:[],complete:true,multiplier:0});
  return result;
}
export function controlActions(ctx,turn) {
  const out=anchorActions(ctx,turn);
  for (const key of [dog,hand]) {
    const control=live(ctx,turn,key);
    if (!control) continue;
    const isDog=key===dog;
    out.push({key:isDog?'dismiss-hound':'telekinesis-grip',control,item:control.item,price:'action',
      title:isDog?'解散摩登肯忠犬':'心灵遥控 · 维持或切换目标',target:isDog?'self':'enemy',range:60,
      disabled:turn.action?'动作已使用':''});
  }
  return out;
}
export function planControl(ctx,turn,action,target) {
  if (action.anchor) return planAnchor(ctx,turn,action,target);
  const {control}=action,entry={token:target,actor:target.document.actor},pose=poseStamp(target);
  if (action.target!=='self') check(eligible(ctx,turn,target));
  return {action,target,patch:{action:'other'},async run(env,guard) {
    if (action.target==='self') {
      check(live(ctx,turn,dog)?.e===control.e);
      await dropTrait(control.e,guard);
      return {hits:[{token:target,row:{effects:['忠犬已解散']}}]};
    }
    let p;
    try {p=await chooseHand(ctx,env,turn,entry,true);}
    catch {env.warn?.('未确认落点，本轮只尝试原地束缚');}
    guard();
    check(poseStamp(target)===pose);
    const result=await grab(ctx,env,turn,entry,control,p,guard);
    return {...result,hits:[{token:target,row:{effects:result.effects}}]};
  }};
}

function houndDistance(turn,point) {
  return pointDistance(spellBody(turn.source,turn.scene.grid),point,turn.scene.grid)*feet(turn.scene.grid.units);
}
function bite(ctx,turn,t,m) {
  const {scene,source}=turn;
  if (!present(ctx,t) || !opposing(source,t) || t.document.actor===turn.actor || spellRestriction(t.document.actor,turn.combat,'sealed') ||
      !['character','npc'].includes(t.document.actor.type) || !(t.document.actor.system.attributes.hp.value>0)) return;
  const token=projectedToken(source,m.dest);
  const g=measureAttackDistance({actionType:'mwak'},token,t,scene),unit=feet(scene.grid.units);
  if (!g || g.distance*unit>5.0001) return;
  const cover=attackCover(g,scene.grid,collisionTest(ctx));
  const actor=t.document.actor,ac=actor.system.attributes.ac?.value;
  if (!Number.isFinite(cover) || !Number.isSafeInteger(ac)) return;
  return {ac:ac+cover,range:{...g,distance:g.distance*unit,ranged:false}};
}
export async function houndTurn(ctx,env,c,guard) {
  const t=ctx.canvas.tokens.get(c.combatant?.tokenId);
  const turn=t && tokenResources(ctx,t),control=turn && live(ctx,turn,dog);
  if (!control || !gm(ctx)) return;
  const {m,e,item,r}=control;
  if (houndDistance(turn,m.point)>100.0001) return dropTrait(e,guard);
  const stamp=combatStamp(c,turn.scene);
  if (r.bite===stamp || !present(ctx,t)) return;
  r.bite=stamp;
  const list=ctx.canvas.tokens.placeables.filter(q=>bite(ctx,turn,q,m));
  if (!list.length) return;
  const index=gameRules(ctx)?0:await dialog()?.prompt?.({window:{title:'摩登肯忠犬 · 核对敌对、特殊视觉与啮咬目标'},
    content:'<select name="target">'+list.map((t,j)=>'<option value="'+j+'">'+labelToken(t)+'</option>').join('')+'</select>',
    rejectClose:false,ok:{label:'啮咬',callback:(_,b)=>Number(b.form.elements.target.value)}});
  guard();
  if (!Number.isSafeInteger(index) || !list[index]) {env.warn('忠犬尚未啮咬，请 GM 核对本回合');return;}
  const target=list[index],foe=target.document.actor,pose=poseStamp(target),atk=bite(ctx,turn,target,m);
  check(atk);
  const verify=()=>{
    guard();
    check(live(ctx,turn,dog)?.e===e && target.document.actor===foe && poseStamp(target)===pose &&
      houndDistance(turn,m.point)<=100.0001 && bite(ctx,turn,target,m)?.ac===atk.ac);
  };
  const senses=foe.system.attributes.senses??{},unit=feet(senses.units||'ft');
  const detects=Math.max(Number(senses.truesight||0),Number(senses.blindsight||0))*unit>=atk.range.distance;
  const conditions=attackConditions(atk.range,new Set(detects?[]:['invisible']),foe.statuses,{feral:true});
  if (elusive(ctx,foe)) conditions.advantage.length=0;
  const mode=Number(!!conditions.advantage.length)-Number(!!conditions.disadvantage.length);
  const bonus=turn.actor.system.abilities[m.ability]?.mod+turn.actor.system.attributes.prof;
  check(Number.isSafeInteger(bonus));
  const activity=item.system.activities.get('IpsVxlF6twgcgdRM');
  check(activity);
  const plan={...atk,activity,attackMode:'oneHanded',conditions,
    roll:{data:{},parts:[String(bonus)],options:{criticalSuccess:20,advantage:mode>0,disadvantage:mode<0}}};
  const damage={rolls:[{data:{},parts:['4d8'],options:{type:'piercing',properties:['mgc']}}]};
  const row=await rollWeapon(plan,damage,ctx.CONFIG??globalThis.CONFIG,verify,ctx.game.settings);
  verify();
  if (row.hit && (ctx.game.settings.get(ID,'spatialSpells')==='auto' ||
      await dialog().confirm({window:{title:'摩登肯忠犬'},content:'<p>应用 '+row.total+' 点穿刺伤害？</p>',rejectClose:false}))) {
    verify();
    await resolveDamage(ctx,env.hooks,foe,row,guard);
  }
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'摩登肯忠犬 · 啮咬'},
    {rolls:[...row.rolls,...row.focusRolls??[]],hits:[{token:target,row}],audit:[row.hit?'命中':'未命中']},env.newId());
}
const labelToken=t=>title(t.document.name);
export function installControl(env) {
  installAnchors(env);
  env.hooks.on('moveToken',(doc,movement)=>{
    const ctx=env.getContext(),c=ctx.game.combat;
    if (!c?.started || !gm(ctx) || doc.parent!==ctx.canvas.scene || !movement.origin) return;
    for (const member of c.turns) {
      const t=ctx.canvas.tokens.get(member.tokenId);
      if (!t || !ongoing(t.document.actor,dog)) continue;
      const turn=tokenResources(ctx,t),control=turn && live(ctx,turn,dog);
      if (!control) continue;
      const {e,m}=control,grid=turn.scene.grid;
      const distance=p=>pointDistance(p,m.point,grid)*feet(grid.units);
      const mover=ctx.canvas.tokens.get(doc.id);
      if (!present(ctx,mover)) continue;
      const positions=[movement.origin,...movement.passed?.waypoints??[]].map(p=>spellBody(projectedToken(mover,p),grid));
      if (doc===t.document) {
        if (positions.some(p=>distance(p)>100.0001)) env.areas.enqueue(async(liveCtx,combat,guard)=>{
          if (combat===c && live(liveCtx,turn,dog)?.e===e) await dropTrait(e,guard);
        },c);
      } else if (['sm','med','lg','huge','grg'].includes(doc.actor.system.traits?.size) &&
        positions.some((p,j)=>j && distance(p)<=30.0001 && distance(positions[j-1])>30.0001))
        env.warn('有生物进入忠犬 30 尺内，请 GM 核实口令并裁定吠叫');
    }
  });
}
