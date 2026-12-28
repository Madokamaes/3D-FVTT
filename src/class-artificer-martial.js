import { gameRules } from './combat-rulings.js';
import { activeGM, attackPayment, combatStamp, combatantFor, recordFor, spellRestriction } from './combat-resources.js';
import { attackBlock, prepareAttack, collisionTest, poseStamp, obscured } from './basic-attack.js';
import { attackCover, attackRange, feet, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { readLoadout, ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { dropTrait, feat, featurePool, grantTrait, keyOf, levelOf, matchesCost, nativeForm,
  spendPool, spendSlot, trait, traitsOf, usableFeature } from './class-features.js';
import { slotChoices } from './spell-activity.js';
import { beaconHeal } from './class-beacon.js';
import { classTempHP } from './class-inspiration.js';
import { burstTargets,resolveBurst } from './class-area-actions.js';
import { trackFormTemp } from './class-heroism.js';
import { recordAction } from './combat-action-runtime.js';
import { combatRoll } from './combat-impact.js';
import { pushAway } from './combat-tactics.js';
import { grantedAttack } from './armament-attacks.js';

const valid=(v,message='奇械师特性、装甲、资源或炮台已变化，请重新核对')=>{if (!v) throw Error(message);};
const smiths=new Set(['arcane-jolt','battle-ready','improved-defender']);
const armorers=new Set(['arcane-armor','armor-model','thunder-gauntlets','lightning-launcher','defensive-field']);
const levels={'arcane-jolt':9,'improved-defender':15,'explosive-cannon':9,'fortified-position':15};
const profiles={
  'battle-ready':[], 'improved-defender':['damage','',1,4,'force'],
  'arcane-jolt':['utility',''], 'arcane-armor':[], 'armor-model':[],
  'thunder-gauntlets':['attack','action',1,8,'thunder',5],
  'lightning-launcher':['attack','action',1,6,'lightning',90], 'defensive-field':['heal','bonus'],
  'eldritch-cannon':['utility','action',0,0,'',5], 'explosive-cannon':['save','action',3,8,'force'],
  'fortified-position':[], 'force-ballista':['attack','bonus',2,8,'force',120],
  flamethrower:['save','bonus',2,8,'fire'],protector:['heal','bonus',0,0,'',10]
};
const powers=new Set(['arcane-jolt','eldritch-cannon','defensive-field']);
const joltError='奥能摇荡需要核对物品次数 · 旧卡的 ini 应为 int，请 GM 修正后再使用';
const form=(actor,key,game)=>{
  const i=feat(actor,key), s=i?.system;
  if (!i || actor.items.get(i.id)!==i || i.actor!==actor || keyOf(i)!==key || !Object.hasOwn(profiles,key) ||
      levelOf(actor,'artificer')<(levels[key]??3) || !usableFeature(i,game) || legacyActive(game) ||
      game?.modules?.get('dae')?.active || nativeForm(actor) || s.type?.value!=='class' ||
      s.source?.rules!=='2014' || !['ERLW','TCE'].includes(s.source.book || s.source.custom) ||
      i.flags?.dae?.macro?.command || i.flags?.dnd5e?.cachedFor || isScripted(i)) return;
  const subclass=smiths.has(key)?'battle-smith':armorers.has(key)?'armorer':'artillerist';
  const sheet=actor.classes?.artificer?.subclass?.system?.identifier;
  if (sheet && sheet.replace(/^-+/,'')!==subclass) return;
  if (key==='battle-ready' && i.effects.size) {
    const e=[...i.effects.values()][0], c=e.changes?.[0];
    if (i.effects.size!==1 || e.changes?.length!==1 || c.key!=='system.traits.weaponProf.value' ||
        c.mode!==2 || c.value!=='mar' || isScripted(e) || e.flags?.dae?.macro?.command) return;
  } else if (i.effects?.size) return;
  const [kind,price,n,d,type,distance]=profiles[key], steps=s.activities;
  if (!kind) return !steps?.size && (!s.uses?.max || key==='armor-model')?i:undefined;
  const launcher=key==='lightning-launcher', a=steps?.get('dnd5eactivity000');
  if (steps?.size!==(launcher?2:1) || a?.type!==kind || a.item!==i || a.actor!==actor ||
      (a.activation?.type||'')!==price || price && (a.activation.value??1)!==1 ||
      distance && (a.range?.units!=='ft' || Number(a.range.value)!==distance) ||
      (a.roll?.formula||'')!==(key==='arcane-jolt'?'2d6':'')) return;
  for (const v of steps.values()) {
    if (v.canUse===false || v.visible===false || v.requiresConcentration || v.requiresSpellSlot ||
        v.uses?.max || v.effects?.length || v.consumption?.scaling?.allowed || v.macroData?.command ||
        v.useConditionText || v.effectConditionText || v.flags?.dae?.macro?.command || isScripted(i,v)) return;
    if (v!==a && (v.id!=='dnd5eactivity200' || v.type!=='damage' || v.consumption?.targets?.length ||
        v.damage?.parts?.length!==1 || v.damage.parts[0].number!==1 || Number(v.damage.parts[0].denomination)!==6 ||
        v.damage.parts[0].bonus || v.damage.parts[0].custom?.enabled)) return;
  }
  const cost=a.consumption?.targets??[],p=a.damage?.parts?.[0];
  if (powers.has(key)) {
    if (cost.length!==1 || cost[0].type!=='itemUses' || cost[0].target && cost[0].target!==i.id ||
        String(cost[0].value)!=='1' || cost[0].optional || cost[0].scaling?.mode ||
        s.uses?.recovery?.length!==1 || s.uses.recovery[0].period!=='lr' || s.uses.recovery[0].type!=='recoverAll') return;
  } else if (s.uses?.max || cost.length) return;
  if ((a.damage?.parts?.length??0)!==Number(!!n) || n && (p.number!==n || Number(p.denomination)!==d ||
      [...p.types].join()!==type || p.custom?.enabled || p.scaling?.number || p.scaling?.formula ||
      (p.bonus||'')!==(key==='improved-defender'?'@abilities.int.mod':''))) return;
  if (kind==='attack' && (a.attack?.flat || a.attack?.bonus || a.attack?.critical?.threshold ||
      a.actionType!==(launcher?'rwak':key==='force-ballista'?'rsak':'mwak'))) return;
  if (kind==='save' && ([...a.save.ability].join()!=='dex' || a.save.dc.calculation!=='spellcasting' ||
      a.save.dc.formula || a.damage.onSave!=='half' || a.target.template.type!==(key==='flamethrower'?'cone':'radius') ||
      Number(a.target.template.size)!==(key==='flamethrower'?15:20))) return;
  if (kind==='heal' && ([...a.healing.types].join()!=='temphp' || (key==='protector'?
      a.healing.number!==1 || Number(a.healing.denomination)!==8 || a.healing.bonus!=='@mod':
      a.healing.custom?.formula!=='@classes.artificer.levels'))) return;
  return i;
};
const magicWeapon=(w,plan)=>w.item.type==='weapon' && !w.natural &&
  (w.item.system.properties?.has('mgc') || w.item.system.magicalBonus>0 || plan?.enchant || plan?.arm?.magical);
export function battleReady(ctx,actor,w,enchanted) {
  if (!magicWeapon(w,{enchant:enchanted}) || !form(actor,'battle-ready',ctx.game)) return;
  return actor.system.abilities.int?.mod;
}
const joltMax=(actor,i)=>i && !/abilities\.ini\b/.test(String(i._source?.system?.uses?.max)) &&
  i.system.uses?.max===Math.max(1,actor.system.abilities.int?.mod);
export function joltBlock(actor,game) {
  const i=form(actor,'arcane-jolt',game);
  return i && !joltMax(actor,i)?joltError:null;
}
export function joltChoices(turn,game) {
  const i=form(turn.actor,'arcane-jolt',game);
  if (!joltMax(turn.actor,i) || !i.system.uses.value || turn.previous?.joltAt===combatStamp(turn.combat,turn.scene)) return [];
  const dice=form(turn.actor,'improved-defender',game)?'4d6':'2d6';
  return [['jolt/force','奥能摇荡 · '+dice+' 力场'],['jolt/heal','奥能摇荡 · '+dice+' 治疗']];
}
export function planJolt(ctx,turn,w,choice,plan) {
  const item=form(turn.actor,'arcane-jolt',ctx.game);
  valid(joltChoices(turn,ctx.game).some(([k])=>k===choice),joltBlock(turn.actor,ctx.game) || '奥能摇荡已用或次数不足');
  if (plan) valid(magicWeapon(w,plan),'奥能摇荡需要魔法武器攻击');
  const pool=featurePool(turn.actor,[],1,item);
  valid(matchesCost(item,pool,'free'));
  return {kind:'jolt',item,pool,heal:choice==='jolt/heal',dice:form(turn.actor,'improved-defender',ctx.game)?'4d6':'2d6'};
}

function eligiblePatient(ctx,turn,victim,t) {
  const a=t.document.actor, hp=a?.system.attributes.hp;
  if (!a || t.isPreview || t.document.hidden || t.document.isSecret || t.document.disposition!==turn.source.document.disposition ||
      !combatantFor(ctx,t) || unseen(a.statuses) || a.statuses.has('dead') || turn.actor.statuses.has('blinded') ||
      !hp || !(hp.value<(hp.effectiveMax??hp.max)) || spellRestriction(a,turn.combat,'banished')) return false;
  const g=measureAttackDistance({actionType:'rsak'},victim,t,turn.scene);
  const sight=measureAttackDistance({actionType:'rsak'},turn.source,t,turn.scene);
  return g && sight && g.distance*feet(turn.scene.grid.units)<=30.0001 && !obscured(turn.scene,sight.origin,turn.actor.statuses) &&
    !obscured(turn.scene,sight.dest,a.statuses) && attackCover(sight,turn.scene.grid,collisionTest(ctx))!==Infinity;
}

export async function payJolt(ctx,current,check) {
  const {turn,target,rider:r}=current;
  if (r.heal) {
    const list=ctx.canvas.tokens.placeables.filter(t=>eligiblePatient(ctx,turn,target,t))
      .map(t=>({token:t,actor:t.document.actor,position:poseStamp(t)}));
    const escape=s=>String(s).replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
    if (gameRules(ctx)) {
      const fraction=({actor})=>{const hp=actor.system.attributes.hp;return hp.value/(hp.effectiveMax??hp.max);};
      list.sort((a,b)=>fraction(a)-fraction(b) || a.token.id.localeCompare(b.token.id));
    }
    const pick=gameRules(ctx) || list.length===1 && list[0].token===turn.source?'0':list.length &&
      await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({window:{title:'奥能摇荡 · 核对受术者'},rejectClose:false,
        content:'<p>请按玩家选择核对可见且距命中点 30 尺内的受伤同伴。取消不花次数。</p><select name="patient">'+
          list.map((e,n)=>'<option value="'+n+'">'+escape(e.token.document.name)+'</option>').join('')+'</select>',
        ok:{label:'治疗',callback:(_,b)=>b.form.elements.patient.value}});
    if (typeof pick!=='string' || !/^\d+$/.test(pick) || !list[pick]) {r.cancelled=true;return;}
    r.patient=list[pick];
    r.verify=()=>{
      check();
      const {token,actor,position}=r.patient;
      valid(ctx.canvas.tokens.get(token.id)===token && token.document.actor===actor && poseStamp(token)===position &&
        eligiblePatient(ctx,turn,target,token));
    };
    r.verify();
  }
  const now=planJolt(ctx,turn,current.weapon,r.heal?'jolt/heal':'jolt/force',current.plan);
  valid(now.item===r.item && now.dice===r.dice);
  await spendPool(turn.actor,r.pool,check);
  r.payment={joltAt:combatStamp(turn.combat,turn.scene)};
}
export async function healJolt(ctx,current,env,check) {
  const {turn,rider:r}=current;
  if (!r.patient || !r.payment) return;
  r.verify();
  const roll=await combatRoll(ctx,r.dice,'healing');
  r.verify();
  const row=await beaconHeal(ctx,r.patient.actor,[roll],roll.total,env.hooks,check);
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'奥能摇荡 · 治疗'},
    {rolls:[roll],hits:[{token:r.patient.token,row}]},env.newId());
}

// Tiny, hand-held cannons only. A placed cannon or Steel Defender needs
// its own Token, HP and ownership. Neither is inferred from a nearby actor.
const guns=new WeakMap(), fields=new WeakMap(), pulses=new WeakMap();
const machines={'force-ballista':'力场弩炮',flamethrower:'投火机',protector:'防御者'};
const hasTools=actor=>[...actor.items.values()].some(i=>i.type==='tool' && !i.system.container &&
  i.system.quantity>0 && !isScripted(i) && ['smith','carpenter','smiths-tools','carpenters-tools'].includes(i.system.type?.baseItem||keyOf(i)));
const heavyArmor=a=>[...a.items.values()].find(i=>i.type==='equipment' && i.system.equipped && i.system.type?.value==='heavy');
const hands=a=>Math.max(0,2-readLoadout(a).held.reduce((n,i)=>n+(i.system.properties?.has('two')?2:1),0)-
  Number([...a.items.values()].some(i=>i.type==='equipment' && i.system.type?.value==='shield' && i.system.equipped)));
const rods=actor=>traitsOf(actor).filter(e=>trait(e).key==='eldritch-cannon');
function liveGun(game,actor,e) {
  const m=trait(e), c=game.combat, r=guns.get(e);
  if (!c?.started || m.combat!==c.id || !Object.hasOwn(machines,m.model) || !actor.items.has(m.item) ||
      !traitsOf(actor).includes(e) || !c.turns.some(t=>t.tokenId===m.source && t.actor===actor)) return;
  if (game.user.isGM && (!r || !activeGM(game) || game.user!==r.gm || r.actor!==actor || r.combat!==c ||
      r.model!==m.model || r.item!==actor.items.get(m.item) || e.origin!==r.item.uuid || e.parent!==actor ||
      r.revision!==e._stats?.modifiedTime || r.item!==form(actor,'eldritch-cannon',game) ||
      c.round>m.start+600 || game.time?.worldTime>=r.until)) return;
  return m;
}

export function artificerCover(ctx,token) {
  const {game,canvas}=ctx, doc=token.document;
  if (!game?.combat?.started || !canvas?.tokens?.placeables || !doc) return 0;
  for (const t of canvas.tokens.placeables) {
    const d=t.document, actor=d.actor;
    if (!actor?.effects?.size || t.isPreview || d.disposition!==doc.disposition ||
        t!==token && (d.hidden || d.isSecret || !game.user.isGM && !(t.visible && t.isVisible)) ||
        !rods(actor).some(e=>liveGun(game,actor,e)) || !form(actor,'fortified-position',game)) continue;
    if (t===token) return 2;
    const g=measureAttackDistance({actionType:'rsak'},t,token,canvas.scene);
    if (g && g.distance*feet(canvas.scene.grid.units)<=10.0001 &&
        attackCover(g,canvas.scene.grid,collisionTest(ctx))!==Infinity) return 2;
  }
  return 0;
}
export function gauntletPulse(ctx,turn,target) {
  return traitsOf(turn.actor).some(e=>{
    const m=trait(e), r=pulses.get(e);
    return m.key==='gauntlet-pulse' && m.combat===turn.combat.id && m.source!==target.id &&
      (!ctx.game.user.isGM || r?.gm===ctx.game.user && r.combat===turn.combat && r.actor===turn.actor && r.source===m.source);
  });
}
export function artificerChoices(ctx,turn) {
  const {actor}=turn, game=ctx.game, list=[];
  if (!levelOf(actor,'artificer')) return list;
  const find=k=>form(actor,k,game);
  const add=(item,key,title,price,target,range,detail,data={})=>{
    const busy=price==='bonus'?turn.bonus:price==='action'?turn.action:
      price==='attack' && (turn.pactOnly || turn.used>=turn.limit || turn.action && turn.action!=='attack' || turn.record?.sequence?.length);
    list.push({item,key,title,price,target,range,detail,forge:true,disabled:busy?'本回合对应动作或攻击次数已用':'',...data});
  };
  const issue=joltBlock(actor,game);
  if (issue) add(find('arcane-jolt'),'jolt-error','奥能摇荡 · 需核对次数','free','self',0,issue,{disabled:issue});
  const armor=heavyArmor(actor), gun=find('eldritch-cannon'), held=rods(actor);
  if (armor && find('armor-model') && find('arcane-armor')) {
    const fist=find('thunder-gauntlets'), bolt=find('lightning-launcher'), field=find('defensive-field');
    if (fist && !bolt && hands(actor)>held.length)
      add(fist,'gauntlets','雷霆战拳','attack','enemy',5,'1d8 雷鸣 · 使目标攻击他人时具有劣势',{armor});
    if (bolt && !fist) add(bolt,'launcher','闪电发射器','attack','enemy',300,'90 / 300 尺 · 本回合首次命中额外 1d6',{armor});
    if (field && fist && !bolt && !actor.system.attributes.hp.temp && field.system.uses.value>0)
      add(field,'defensive-field','防护场','bonus','self',0,'临时生命等于奇械师等级 · 仅花费实有次数',{armor});
  }
  if (!gun || gun.system.uses.max!==1 || ![0,1].includes(gun.system.uses.value) ||
      gun.system.uses.value+gun.system.uses.spent!==1) return list;
  const dual=!!find('fortified-position'), explode=find('explosive-cannon');
  const built=dual && turn.record?.builtCannon && held.some(e=>e.id===turn.record.builtCannon);
  const slot=!gun.system.uses.value;
  if (held.length<(dual?2:1) && hands(actor)>held.length && hasTools(actor) && (!slot || slotChoices(actor,1).length))
    for (const [model,label] of Object.entries(machines)) {
      if (feat(actor,model) && !find(model)) continue;
      add(gun,'make-'+model,'制造微型'+label,built?'free':'action','self',0,
        '本人手持 · 请确认持有工具，独立摆放请走角色卡 · '+(slot?'消耗所选环位':'消耗一次职业次数'),
        {model,forgeSlot:slot,build:true});
    }
  const spent=turn.record?.gunsFired??[];
  for (const e of held) {
    const m=liveGun(game,actor,e);
    if (!m || m.source!==turn.source.id) continue;
    const label=machines[m.model]+(dual?' · '+e.id.slice(-4):''), shot=find(m.model);
    add(gun,'dismiss-'+e.id,'解散'+label,'action','self',0,'结束手持炮台',{gun:e,dismiss:true});
    if (explode) add(explode,'explode-'+e.id,'引爆'+label,'action','self',0,
      '销毁炮台 · 包括自己在内 20 尺内所有生物敏捷豁免 · 3d8 力场',{gun:e,explode:true});
    if (spent.includes(e.id) || held.length>hands(actor) || feat(actor,m.model) && !shot) continue;
    const dualShot=dual && turn.bonus && spent.length===1 && held.some(t=>t.id===spent[0]);
    const protect=m.model==='protector', fire=m.model==='flamethrower', dice=explode?3:2;
    add(shot??gun,'fire-'+e.id,'启动'+label,dualShot?'free':'bonus',protect?'ally':'enemy',protect?10:fire?15:120,
      protect?'指定 10 尺内同伴获得 1d8 + 智力调整值临时生命':fire?'朝目标 15 尺锥形 · '+dice+'d8 火焰':
        '远程法术攻击 · '+dice+'d8 力场，击退 5 尺',{gun:e,model:m.model,dice,protect});
  }
  return list;
}

export function installArtificerMartial(env) {
  const {hooks,areas,getContext}=env;
  const expire=()=>{
    const ctx=getContext(), c=ctx.game.combat;
    if (!activeGM(ctx.game) || !c?.started) return;
    for (const {actor} of c.turns) for (const e of traitsOf(actor)) {
      const g=guns.get(e), f=fields.get(e);
      if (g && ctx.game.time?.worldTime>=g.until || f && (heavyArmor(actor)!==f.armor || !actor.system.attributes.hp.temp))
        areas.enqueue(async(ctx,combat,check)=>{
          if ((g??f).gm===ctx.game.user && combat===c) await dropTrait(e,check);
        },c);
    }
  };
  hooks.on('updateWorldTime',expire);
  for (const k of ['updateItem','deleteItem']) hooks.on(k,i=>{if (i.type==='equipment') expire();});
}

function forgeAttack(ctx,turn,action) {
  const {actor}=turn, stats=actor.system.abilities;
  const shot=action.model==='force-ballista', bolt=action.key==='launcher';
  const ability=shot?'int':stats.int.mod>=stats[bolt?'dex':'str'].mod?'int':bolt?'dex':'str';
  const ready=bolt && turn.record?.launcherAt!==turn.stamp;
  const parts=shot?[action.dice+'d8']:[bolt?ready?'2d6':'1d6':'1d8',String(stats[ability].mod)];
  const weapon=grantedAttack(turn,action.item,{key:action.key,parts,ability,actionType:shot?'rsak':bolt?'rwak':'mwak',
    range:{units:'ft',value:bolt?90:action.range,long:action.range,reach:5},type:shot?'force':bolt?'lightning':'thunder'});
  return weapon;
}

export function planArtificer(ctx,turn,action,request,user,target,recipient) {
  const {actor}=turn, {key,price,item,gun}=action;
  const patch=price==='action'?{action:'other'}:price==='bonus'?{bonus:true}:{};
  let slot,pool,list,weapon;
  if (action.forgeSlot) {
    slot=slotChoices(actor,1).find(s=>s.slot===request.slot);
    valid(slot,'请为制造选择可用环位');
  } else if (action.build || key==='defensive-field') {
    pool=featurePool(actor,[],1,item);
    valid(matchesCost(item,pool,action.build?'action':'bonus'));
  }
  if (gun && !action.explode && !action.dismiss) patch.gunsFired=[...turn.record?.gunsFired??[],gun.id];
  if (action.protect) {
    const ids=request.allies;
    valid(Array.isArray(ids) && ids.length>=1 && ids.length<=32 && ids[0]?.token===target.id);
    list=ids.map(i=>{
      const token=ctx.canvas.tokens.get(i.token);
      recipient(token);
      valid(i.position===poseStamp(token));
      return {token,actor:token.document.actor,pose:i.position};
    });
    valid(new Set(list.map(e=>e.actor)).size===list.length);
  } else if (action.explode || action.model==='flamethrower' && !action.build)
    list=burstTargets(ctx,turn,target,action);
  else if (price==='attack' || action.model==='force-ballista' && !action.build) {
    weapon=forgeAttack(ctx,turn,action);
    if (price==='attack') {
      const reason=attackBlock(ctx,{...turn,record:{...turn.record,pending:false}},weapon);
      if (reason) throw Error(reason);
      Object.assign(patch,attackPayment(weapon,turn));
    } else weapon.spellRange=attackRange(weapon,turn.source,target,turn.scene);
    const preview=prepareAttack(ctx,turn,weapon,target,{user});
    if (preview.reason) throw Error(preview.reason);
  }
  return {action,target,patch,async run(env,guard) {
    const verify=()=>{
      guard();
      valid(actor.items.get(item.id)===item && (!gun || liveGun(ctx.game,actor,gun)) &&
        (!action.armor || heavyArmor(actor)===action.armor));
    };
    verify();
    const hits=[],rolls=[];
    if (pool) await spendPool(actor,pool,verify);
    if (slot) await spendSlot(actor,slot,verify);
    if (action.build) {
      valid(hasTools(actor) && hands(actor)>rods(actor).length);
      const e=await grantTrait(turn,actor,'eldritch-cannon','手持 · '+machines[action.model],
        {item,rounds:600,seconds:3600,data:{model:action.model,item:item.id,hp:levelOf(actor,'artificer')*5}},guard);
      guns.set(e,{actor,item,model:action.model,combat:turn.combat,gm:ctx.game.user,revision:e._stats?.modifiedTime,
        until:(ctx.game.time?.worldTime??0)+3600});
      if (price==='action') patch.builtCannon=e.id;
      else patch.builtCannon=null;
    } else if (action.dismiss) await dropTrait(gun,guard);
    else if (key==='defensive-field') {
      const amount=levelOf(actor,'artificer');
      const e=await grantTrait(turn,actor,key,'防护场',{item,rounds:14400},guard);
      const row=await classTempHP(actor,amount,env.hooks,verify);
      trackFormTemp(ctx,turn,e,amount);
      fields.set(e,{gm:ctx.game.user,armor:action.armor});
      hits.push({token:turn.source,row});
    } else if (action.protect) {
      const roll=await combatRoll(ctx,'1d8+'+Math.max(1,actor.system.abilities.int.mod),'temphp');
      rolls.push(roll);
      for (const {token,actor:a,pose} of list) {
        recipient(token);
        valid(token.document.actor===a && ctx.canvas.tokens.get(token.id)===token && pose===poseStamp(token));
        hits.push({token,row:await classTempHP(a,roll.total,env.hooks,verify)});
      }
    } else if (list) await resolveBurst(ctx,turn,action,list,env,guard,request,rolls,hits);
    else if (weapon) {
      const plan=prepareAttack(ctx,turn,weapon,target,{execute:true,user});
      valid(!plan.reason);
      plan.subject=weapon.subject;
      const result=await env.strike({turn,user,target,weapon,plan},{kind:'conjured',id:env.newId(),
        resourceId:recordFor(turn.combat,turn.current).id,user:user.id,rollMode:request.rollMode},verify);
      Object.assign(patch,result.payment,{attacked:true});
      if (result.hit && key==='launcher') patch.launcherAt=turn.stamp;
      if (result.hit && !result.dropped && key==='gauntlets') {
        const e=await grantTrait(turn,target.document.actor,'gauntlet-pulse','雷霆战拳 · 干扰脉冲',{item},verify);
        pulses.set(e,{gm:ctx.game.user,combat:turn.combat,source:turn.source.id,actor:target.document.actor});
      }
      if (result.hit && !result.dropped && action.model==='force-ballista')
        hits.push({token:target,row:{effects:[await pushAway(ctx,env,turn.source,target,5,verify)]}});
    }
    if (!hits.length) hits.push({token:target,row:{effects:[action.title]}});
    return {rolls,hits};
  }};
}
