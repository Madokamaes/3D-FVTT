import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { incapacitated } from './basic-attack-rules.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { grantTrait, nativeForm, ongoing, trait } from './class-features.js';
import { combatRoll, healActor } from './combat-impact.js';
import { replaceBear } from './class-die-boons.js';
import { spellRecord } from './spell-catalog.js';
import { wardName, wardTemplate, wardCard, registerWard } from './class-ward-auras.js';
import { personalWard, personalWardCard } from './class-personal-wards.js';

const hero='heroism', vitality='aura-of-vitality', beacon='beacon-of-hope';
const raw=a=>a?._source??a?.item?._source?.system?.activities?.[a.id]??a;
const focusTag=f=>f?.flags?.[ID]?.concentration;
const safeModules=game=>game.modules && !legacyActive(game) &&
  !['dae','ActiveAuras','active-auras'].some(k=>game.modules.get(k)?.active);
const fail=()=>{throw Error('无法核对支援法术的来源、专注或受术者，请 GM 核对');};
const modifier=a=>a.actor.system.abilities?.[a.spellcastingAbility || a.item.system.ability ||
  a.actor.system.attributes.spellcasting]?.mod;
const validMod=n=>Number.isSafeInteger(n) && n>=-5 && n<=10;

// Only the audited activities. A stripped system schema may omit
// both Midi declarations. Neither the child nor the old aura is executed.
function matches(a,isHero,isBeacon=false) {
  const {activation,range,duration,consumption,target}=a, area=target?.template, t=target?.affects;
  const ward=wardName(a.item.system.identifier), personal=personalWard(a.item.system.identifier);
  const bonus=!isHero && a.type==='heal';
  if (a.isRider || a.uses?.max || a.damage?.parts?.length || a.roll?.formula || a.formula ||
    activation?.type!==(bonus?'bonus':'action') || (activation.value??1)!==1 || activation.condition ||
    !a.requiresConcentration || duration?.units!==(personal?.unit??'minute') ||
    Number(duration.value)!==(personal?.duration??(ward?10:1)) ||
    !a.requiresSpellSlot || consumption?.spellSlot!==(!bonus) || consumption.targets?.length ||
    consumption.scaling?.allowed || range?.special || t?.special || t?.choice ||
    [a,raw(a)].some(v=>v.effectConditionText || v.isOverTimeFlag || v.macroData?.command ||
      v.midiProperties?.triggeredActivityConditionText)) return false;
  if (isHero || personal?.touch) return range?.units==='touch' && !area?.type && t?.type==='creature' && Number(t.count)===1;
  if (isBeacon || personal) return range?.units==='ft' && Number(range.value)===30 && !area?.type &&
    t?.type==='creature' && !t.count;
  if (ward) return range?.units==='self' && !t?.type && !t?.count && wardTemplate(a);
  return range?.units==='self' && !t?.type && !t?.count && area?.type==='radius' &&
    area.units==='ft' && Number(area.size)===30 && (area.count??1)===1;
}

export function teamActivity(ctx,a) {
  const i=a.item,s=i.system,f=i.flags,isHero=s.identifier===hero,isBeacon=s.identifier===beacon;
  const ward=wardName(s.identifier), personal=personalWard(s.identifier), single=ward || isBeacon || personal;
  const level=personal?.level??(isHero?1:ward?s.identifier==='circle-of-power'?5:4:3);
  if (i.type!=='spell' || !isHero && !single && s.identifier!==vitality || !safeModules(ctx.game) ||
    s.source?.rules!=='2014' || s.source.book!==(personal?.book??'PHB') || s.school!==(isHero?'enc':single?'abj':'evo') ||
    s.level!==level || s.uses?.max ||
    s.activities.size!==(single?1:2) || typeof i.clone!=='function' || !s.properties?.has('concentration') ||
    !s.properties.has('vocal') || s.properties.has('somatic')!==(isHero || isBeacon || !!personal?.touch) ||
    s.properties.has('material')!==!!personal?.touch ||
    f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k])) return;
  const other=[...s.activities.values()].find(v=>v!==a);
  if (!matches(a,isHero,isBeacon) || !single && (!other || other.item!==i || !matches(other,isHero))) return;
  const h=isHero?a:other,u=isHero?other:a,p=h?.healing;
  if (u.type!=='utility' || !single && (h.type!=='heal' || p?.types?.size!==1 ||
    !p.types.has(isHero?'temphp':'healing') || p.bonus || h.effects?.length ||
    isScripted(i,h,{allowTrigger:isHero?'效用':undefined}))) return;
  if (isHero) {
    const trigger=h.midiProperties??raw(h).midiProperties, hidden=u.midiProperties??raw(u).midiProperties;
    if (!validMod(modifier(h)) || !p.custom?.enabled || p.custom.formula!=='@attributes.spell.mod' ||
      p.number || p.denomination || p.scaling?.formula || ![null,undefined,0,1].includes(p.scaling?.number) ||
      (trigger || hidden) && (trigger?.triggeredActivityId!=='效用' || hidden?.automationOnly!==true) ||
      [u,raw(u)].some(v=>isScripted(i,{macroData:v.macroData,otherActivityId:v.otherActivityId,
        useConditionText:v.useConditionText,midiProperties:{...v.midiProperties,automationOnly:false}}))) return;
  } else if (isScripted(i,u) || !single && (p.custom?.enabled || p.number!==2 || Number(p.denomination)!==6 ||
    p.scaling?.mode || p.scaling?.formula || !h.canUse || h.visible===false)) return;
  const link=u.effects?.[0],e=link && (link.effect??i.effects?.get(link._id)),dae=e?.flags?.dae;
  if (!e || i.effects?.size!==1 || u.effects.length!==1 || link.onSave || link.level?.min || link.level?.max ||
    e.disabled || e.transfer || e.statuses?.size || isScripted(e) || dae?.macro?.command || dae?.specialDuration?.length ||
    dae?.enableCondition || dae?.disableCondition || dae?.durationExpression || dae?.selfTarget || dae?.selfTargetAlways ||
    e.flags?.ActiveAuras?.customCheck || e.flags?.['dfreds-convenient-effects']?.subEffects?.length) return;
  const [ci,tick]=e.changes??[];
  if (personal) {
    if (!personalWardCard(s.identifier,e)) return;
  } else if (ward) {
    if (!wardCard(a,e)) return;
  } else if (isBeacon) {
    const tags=['advantage.ability.save.wis','advantage.deathSave','grants.max.damage.heal'];
    if (e.flags?.ActiveAuras?.isAura || e.duration?.seconds || e.duration?.rounds || e.duration?.turns ||
      e.changes?.length!==3 || !tags.every((k,n)=>{
        const c=e.changes[n];
        return c.key==='flags.midi-qol.'+k && c.mode===2 && c.value==='+1' && c.priority===20;
      })) return;
  } else if (isHero ? e.duration?.seconds!==60 || e.duration.turns!==10 || e.flags?.ActiveAuras?.isAura ||
    e.changes?.length!==2 || ci.key!=='system.traits.ci.value' || ci.mode!==2 || ci.value!=='frightened' ||
    tick.key!=='flags.midi-qol.OverTime' || tick.mode!==0 || inertTag(tick.value)!=='5db35944' :
    e.changes?.length!==0 || e.duration?.seconds || e.duration?.rounds || e.duration?.turns) return;
  const k='system.activities.'+a.id;
  const clean=i.clone({effects:[],[k+'.effects']:[],[k+'.-=midiProperties']:null,
    ...(other?{['system.activities.-='+other.id]:null}:{}),'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const copy=clean.system.activities.get(a.id);
  if (copy?.item===clean && copy.actor===a.actor && !copy.effects?.length && !clean.effects?.size &&
    clean.system.activities.size===1 && matches(copy,isHero,isBeacon) && !isScripted(clean,copy)) return copy;
}

const issued=new WeakMap(), pools=new WeakMap(), timed=new WeakMap();
// The concentration effect owns these temporary hit points. Replacing
// the pool releases the claim, without ending the transformation.
export function trackFormTemp(ctx,turn,e,value) {
  const {actor,combat}=turn;
  if (!usableHP(actor) || temp(actor)!==value || actor.effects.get(e.id)!==e || pools.has(actor)) fail();
  pools.set(actor,{e,value,form:{actor,combat,gm:ctx.game.user}});
}
const tempKey='system.attributes.hp.temp';
const temp=actor=>actor.system.attributes.hp.temp;
const usableHP=actor=>Number.isSafeInteger(temp(actor)) && temp(actor)>=0 &&
  (actor._source?.system?.attributes?.hp?.temp??temp(actor))===temp(actor) && !nativeForm(actor) &&
  ![...(actor.appliedEffects??actor.effects.values())].some(e=>!e.disabled && !e.isSuppressed &&
    e.changes?.some(c=>c.key===tempKey));
// Timed grants share the same native damage receipts as Heroism. A sheet
// edit or another source invalidates both the expiry claim and retaliation.
export async function grantTimedPool(ctx,cast,actor,value,hooks,guard) {
  const {turn,spell}=cast, {tempGrant:p,cost,item}=spell, speech=spell.id==='motivational-speech';
  const base=(cost.level-(speech?2:0))*5;
  const start=ctx.game.time.worldTime,seconds=spell.when.rounds*6;
  guard();
  if ((!speech && actor!==turn.actor) || !usableHP(actor) || temp(actor)!==0 || !activeGM(ctx.game) ||
    !Number.isFinite(start) || seconds!==3600 || !Number.isSafeInteger(value) ||
    value<base || value>base+(p.reflect || speech?0:3)) fail();
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:p.title,img:item.img,origin:item.uuid,
    transfer:false,disabled:false,changes:[],statuses:[],duration:{seconds,startTime:start},
    flags:{[ID]:{temporarySpell:spell.id}}}]);
  if (!e || actor.effects.get(e.id)!==e || e.disabled || e.isSuppressed) fail();
  const verify=()=>{guard();if(actor.effects.get(e.id)!==e || e.disabled || e.isSuppressed) fail();};
  verify();
  if (!usableHP(actor) || temp(actor)!==0) fail();
  const result=await healActor(actor,value,'temphp',hooks,verify);
  if (result.amount!==value || !usableHP(actor)) fail();
  timed.set(e,{actor,combat:turn.combat,gm:ctx.game.user,expires:start+seconds,revision:e._stats?.modifiedTime,
    origin:item.uuid,reflect:p.reflect,value,title:p.title,speech});
  pools.set(actor,{e,value});
  return result;
}

export const speechEligible=actor=>usableHP(actor) && temp(actor)===0;
export function speechOn(ctx,actor) {
  const pool=pools.get(actor), e=pool?.e, p=timed.get(e);
  if (p?.speech && p.gm===ctx.game.user && activeGM(ctx.game) && ctx.game.time.worldTime<p.expires &&
    p.actor===actor && actor.effects.get(e.id)===e && e.origin===p.origin && !e.disabled && !e.isSuppressed &&
    e._stats?.modifiedTime===p.revision && usableHP(actor) && temp(actor)===pool.value && pool.value>0) return p;
}

export function meleeRetaliation(ctx,actor) {
  const pool=pools.get(actor),e=pool?.e,p=timed.get(e);
  if (p?.reflect && p.gm===ctx.game.user && activeGM(ctx.game) && ctx.game.time.worldTime<p.expires &&
    p.actor===actor && actor.effects.get(e.id)===e && e.origin===p.origin && !e.disabled && !e.isSuppressed &&
    e._stats?.modifiedTime===p.revision && usableHP(actor) && temp(actor)===pool.value && pool.value>0)
    return {value:p.value,type:p.reflect,title:p.title};
}

export function teamReason(ctx,spell,source,token) {
  const actor=token.document.actor, {combat}=ctx.game;
  if (spell.id===vitality && !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')))
    return '活力灵光的附赠治疗需要开启三维行动结算';
  const same=combat?.turns.filter(c=>c.tokenId===token.id || c.actor===actor);
  const down=spell.id===beacon && actor.system.attributes?.hp?.value===0 &&
    !actor.statuses.has('dead') && !(actor.system.attributes.death?.failure>=3);
  if (same?.length!==1 || same[0].tokenId!==token.id || same[0].defeated || same[0].hidden ||
    token.document.hidden || token.document.isSecret || !down &&
      (!(actor.system.attributes?.hp?.value>0) || incapacitated(actor.statuses))) return '请核对受术者的先攻、可见性和意愿';
  if (token!==source && (![1,-1].includes(source.document.disposition) ||
    source.document.disposition!==token.document.disposition)) return '请选择自愿同伴';
  if ((spell.id===hero || spell.boost?.ability==='con') && !usableHP(actor))
    return '请 GM 核对自愿同伴或临时生命来源';
  if (spell.id===vitality && source!==token) return '活力灵光以施法者为中心';
  if (wardName(spell.id) && source!==token) return '防护灵光以施法者为中心';
  for (const e of actor.appliedEffects??actor.effects.values()) if (!e.disabled && !e.isSuppressed &&
    !focusTag(e) && (trait(e)?.key===spell.id || e.sourceItem?.system?.identifier===spell.id ||
      spellRecord({type:'spell',name:e.name})?.identifier===spell.id)) return '已有同名支援法术，不重复生效';
}

function liveFocus(combat,m) {
  const i=combat.turns.findIndex(t=>t.tokenId===m.source), caster=combat.turns[i]?.actor;
  if (!combat.started || !caster || combat.turns[i].defeated || combat.id!==m.combat || combat.round<m.start ||
    !(caster.system.attributes.hp?.value>0) || incapacitated(caster.statuses) ||
    combat.round>m.start+m.rounds || combat.round===m.start+m.rounds && combat.turn>=i) return;
  const f=caster.effects.get(m.focus),data=focusTag(f);
  if (data && !f.disabled && !f.isSuppressed && !f.changes?.length && data.combat===m.combat &&
    data.source===m.source && data.cast===m.cast && data.round===m.start && data.rounds===m.rounds &&
    caster.concentration?.effects?.has(f)) return f;
}
export function teamEnded(e,c) {
  const m=trait(e);
  return m && ([hero,vitality,beacon,'enhance-ability'].includes(m.key) || wardName(m.key) || personalWard(m.key)) &&
    (e.disabled || e.isSuppressed || !liveFocus(c,m) ||
    !c.turns.some(t=>t.tokenId===m.target && t.actor===e.parent));
}

// Neither a copied flag nor an edited effect authorizes a GM HP write.
export function teamProof(ctx,e) {
  const p=issued.get(e),m=trait(e);
  if (p && activeGM(ctx.game) && p.gm===ctx.game.user && p.combat===ctx.game.combat &&
    p.actor===e.parent && p.actor.effects.get(e.id)===e && p.cast===m?.cast && p.key===m.key &&
    (p.key!=='enhance-ability' || p.activity===m.choice) &&
    m.source===p.source && m.start===p.start && m.rounds===p.rounds && m.level===p.level &&
    p.item.id===m.item && p.item._stats?.modifiedTime===p.revision && p.item.system.identifier===p.key &&
    (p.inscriber??p.focus.parent)?.items.get(p.item.id)===p.item && p.item.system.activities.has(p.activity) &&
    !e.transfer && !e.statuses?.size && !isScripted(e) && e.changes?.length===(m.key===hero?1:0) &&
    (m.key!==hero || e.changes[0].key==='system.traits.ci.value' && e.changes[0].mode===2 && e.changes[0].value==='frightened') &&
    p.target===m.target && p.item.uuid===e.origin && p.focus.origin===e.origin &&
    p.focus===liveFocus(p.combat,m) && !e.disabled && !e.isSuppressed &&
    p.actor===(ctx.canvas?ctx.canvas.tokens.get(m.target)?.document.actor:
      p.combat.turns.find(t=>t.tokenId===m.target)?.actor) && safeModules(ctx.game)) return p;
}

export async function grantTeam(ctx,cast,entry,guard,row,hooks) {
  const {turn,spell,focus,id,request}=cast,{source,combat}=turn,{token,actor}=entry;
  const key=spell.id, isHero=key===hero, item=spell.item;
  const data={cast:id,focus:focus?.id,target:token.id,item:item.id,level:spell.cost.level,public:request.rollMode==='publicroll'};
  if (spell.boost) data.choice=spell.activity.id;
  if (!id || !focus || !activeGM(ctx.game) || focus.origin!==item.uuid || !spell.cost.slot && !spell.cost.feature ||
    teamReason(ctx,spell,source,token) || liveFocus(combat,{...data,source:source.id,combat:combat.id,
      start:combat.round,rounds:spell.when.rounds})!==focus) fail();
  const changes=isHero?[{key:'system.traits.ci.value',mode:2,value:'frightened',priority:20}]:[];
  // No dependentOn. The recipient effect is the anchor for removing only
  // unspent Heroism or Bear's Endurance HP after the native focus disappears.
  const personal=personalWard(key);
  const e=await grantTrait(turn,actor,key,spell.boost?.name || wardName(key) || personal?.name || (isHero?'英雄气概':key===beacon?'希望信标':'活力灵光'),
    {item,changes,data,rounds:spell.when.rounds},guard);
  issued.set(e,{...data,gm:ctx.game.user,combat,actor,item,activity:spell.activity.id,key,focus,
    inscriber:spell.cost.loan?.creator,
    source:source.id,start:combat.round,rounds:spell.when.rounds,revision:item._stats?.modifiedTime});
  if (!teamProof(ctx,e) || isHero && (!actor.system.traits?.ci?.value?.has('frightened') || actor.statuses.has('frightened'))) fail();
  if (wardName(key)) return registerWard(ctx,e);
  if (spell.boost) {
    const {ability,name,detail}=spell.boost;
    if (ability!=='con') return name+' · '+detail;
    const before=temp(actor),die=await combatRoll(ctx,'2d6','temphp');
    guard();
    if (!Number.isInteger(die.total) || die.total<2 || die.total>12 || temp(actor)!==before || !teamProof(ctx,e)) fail();
    row.rolls=[die];
    const replace=!before || await replaceBear(ctx,token,before,die.total,data.public);
    guard();
    if (temp(actor)!==before || !teamProof(ctx,e)) fail();
    if (replace) Object.assign(row,await take(ctx,e,die.total,hooks,guard));
    return name+' · 体质检定优势，'+(replace?'获得 '+die.total+' 点临时生命，法术结束时失去剩余值':'保留原临时生命');
  }
  if (personal) return personal.name+' · '+personal.detail;
  if (key===beacon) return '希望信标 · 感知和死亡豁免优势，治疗取最大值';
  return isHero?'英雄气概 · 免疫恐慌，自己的回合开始时获得临时生命':'活力灵光 · 职业与战术中用附赠动作治疗 30 尺内一名生物';
}

function authorize(ctx,e,guard) {
  guard();
  const p=teamProof(ctx,e);
  if (!p || p.key!==hero && p.key!=='enhance-ability' || !usableHP(p.actor) || p.actor.statuses.has('dead') ||
    ctx.game.settings.get(ID,'spatialSpells')==='off') fail();
  return p;
}
async function take(ctx,e,value,hooks,check) {
  const guard=()=>authorize(ctx,e,check);
  const p=guard(), actor=p.actor, before=temp(actor);
  let row;
  if (before<value) row=await healActor(actor,value,'temphp',hooks,guard);
  else {
    // A player may explicitly replace a larger pool with this smaller
    // one. Expiration and replacement are not damage or concentration saves.
    if (before>value) await setTemp(actor,value,guard);
    row={effects:['改取英雄气概的 '+value+' 点临时生命']};
  }
  guard();
  if (temp(actor)!==value) fail();
  pools.set(actor,{e,value});
  return row;
}

export function heroChoice(ctx,turn) {
  const e=ongoing(turn.actor,hero), m=trait(e), offer=m?.offer;
  if (!offer || m.combat!==turn.combat.id || m.target!==turn.source.id || offer.round!==turn.combat.round ||
    offer.before!==temp(turn.actor) || !validMod(offer.value) || offer.value<=0 || turn.record?.techniques?.includes('take-heroism') ||
    ctx.game.settings.get(ID,'spatialSpells')==='off' || activeGM(ctx.game) && !teamProof(ctx,e)?.offer) return;
  return {key:'take-heroism',title:'改取英雄气概',price:'free',target:'self',receipt:e.id,
    detail:'以 '+offer.value+' 点临时生命替换原有的 '+offer.before+' 点，法术结束时失去剩余值',
    async take(hooks,guard) {
      const p=authorize(ctx,e,guard), pending=p.offer;
      if (!pending || pending.round!==turn.combat.round || pending.before!==temp(turn.actor) ||
        pending.value!==offer.value || pending.before!==offer.before || !pending.before) fail();
      p.offer=null;
      return take(ctx,e,pending.value,hooks,guard);
    }};
}

export async function heroTurn(ctx,env,c,guard,record) {
  const token=ctx.canvas.tokens.get(c.combatant?.tokenId), actor=token?.document.actor;
  const e=ongoing(actor,hero), m=trait(e);
  if (!e || m.combat!==c.id || m.target!==token.id || c.combatant.defeated || actor.statuses.has('dead') ||
    ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  const p=authorize(ctx,e,guard);
  if (p.last>=c.round) return;
  const source=ctx.canvas.tokens.get(m.source), turn=source && tokenResources(ctx,source);
  const a=p.item.system.activities.get(p.activity);
  if (!turn || turn.actor!==p.focus.parent || turn.actor.items.get(p.item.id)!==p.item ||
    !a || !validMod(modifier(a)) || !actor.system.traits?.ci?.value?.has('frightened')) fail();
  const value=Math.max(0,modifier(a)),before=temp(actor);
  p.last=c.round;
  p.offer=null;
  const own=pools.get(actor)?.e===e;
  let row;
  if (before && !own && value && (actor.type==='character' || actor.hasPlayerOwner)) {
    p.offer={round:c.round,before,value};
    await e.update({['flags.'+ID+'.technique.offer']:{...p.offer}});
    authorize(ctx,e,guard);
    if (trait(e)?.offer?.round!==c.round || temp(actor)!==before) fail();
    row={effects:['保留原临时生命，本回合可在「职业与战术」改取 '+value+' 点']};
  } else if (value>before) row=await take(ctx,e,value,env.hooks,guard);
  else row={effects:['保留现有临时生命']};
  guard();
  await record(ctx,env,turn,{rollMode:p.public?'publicroll':'gmroll'},
    {title:'英雄气概 · 回合开始',key:hero,item:p.item},{hits:[{token,row}]},env.newId());
}

// Actor5e._onUpdate awaits bloodied/encumbrance before dispatching the
// damage hook. Keep this exact delta until all synchronous listeners saw it.
const changing=new WeakMap();
export function replacingTemp(actor,delta) {
  const write=changing.get(actor);
  if (!write || delta?.hp!==0 || delta.temp!==write.delta || temp(actor)!==write.value) return false;
  queueMicrotask(()=>{if (changing.get(actor)===write) changing.delete(actor);});
  return true;
}
async function setTemp(actor,value,guard) {
  guard();
  changing.set(actor,{value,delta:value-temp(actor)});
  try {
    const result=await actor.update({[tempKey]:value},{dnd5e:{concentrationCheck:false},noConcentrationCheck:true});
    guard();
    if (!result || temp(actor)!==value) fail();
  } catch(error) {changing.delete(actor);throw error;}
}

// A lower number is only an unspent remainder when the same native damage
// application actually consumed the difference. A sheet edit, rest or new
// source releases our claim, including if an old value later reappears.
export function trackHeroism({hooks,areas,getContext,warn}) {
  function release(actor,pool) {
    pools.delete(actor);
    const {e}=pool,p=timed.get(e);
    if (!p || p.gm!==getContext().game.user) return;
    areas.enqueue(async(ctx,c,check)=>{
      check();
      if (actor.effects.get(e.id)!==e || e._stats?.modifiedTime!==p.revision ||
          e.origin!==p.origin || p.gm!==ctx.game.user || !activeGM(ctx.game)) return;
      await e.delete();
    },p.combat);
  }
  hooks.on('dnd5e.preApplyDamage',(actor,amount,updates)=>{
    changing.delete(actor);
    const pool=pools.get(actor);
    if (pool) pool.damage=amount>0 && updates[tempKey]===Math.max(0,pool.value-amount)?updates[tempKey]:null;
  });
  hooks.on('updateActor',(actor,delta,options)=>{
    if (changing.has(actor) && temp(actor)!==changing.get(actor).value) changing.delete(actor);
    const pool=pools.get(actor);
    if (!pool) return;
    const n=temp(actor);
    if (n===pool.value && !options?.isRest) {
      if ((tempKey in delta || delta.system?.attributes?.hp?.temp!=null) &&
        !('system.attributes.hp.value' in delta || delta.system?.attributes?.hp?.value!=null)) release(actor,pool);
      return;
    }
    if (n>0 && n<pool.value && n===pool.damage && !options?.isRest) pool.value=n;
    else release(actor,pool);
    pool.damage=null;
  });
  hooks.on('dnd5e.applyDamage',actor=>{const pool=pools.get(actor);if (pool) pool.damage=null;});
  const expire=()=>{
    const {game,canvas}=getContext();
    if (!activeGM(game)) return;
    for (const actor of new Set((canvas?.tokens?.placeables??[]).map(t=>t.document.actor))) {
      const pool=pools.get(actor), e=pool?.e,p=timed.get(e);
      if (!p || p.gm!==game.user || !(game.time.worldTime>=p.expires)) continue;
      areas.enqueue(async(ctx,c,check)=>{
        check();
        if (pools.get(actor)!==pool || actor.effects.get(e.id)!==e || ctx.game.time.worldTime<p.expires) return;
        if (e._stats?.modifiedTime!==p.revision || !activeGM(ctx.game) || p.gm!==ctx.game.user) fail();
        await e.delete();
      },p.combat);
    }
  };
  hooks.on('updateWorldTime',expire);
  hooks.on('canvasReady',expire);
  hooks.on('deleteActiveEffect',e=>{
    const pool=pools.get(e.parent),p=issued.get(e)??timed.get(e)??(pool?.e===e && pool.form);
    if (!p && (trait(e)?.key===hero || e.flags?.[ID]?.temporarySpell) && e.parent?.system?.attributes?.hp?.temp>0 && activeGM(getContext().game))
      warn('效果已结束，未取得本次临时生命来源记录，请 GM 核对剩余值。');
    if (!p || pool?.e!==e) return;
    areas.enqueue(async(ctx,c,check)=>{
      const actor=p.actor;
      check();
      if (pools.get(actor)!==pool) return;
      if (p.gm!==ctx.game.user || !activeGM(ctx.game) || !usableHP(actor) ||
        actor.effects.has(e.id) || pool.value!==temp(actor)) fail();
      pools.delete(actor);
      await setTemp(actor,0,check);
    },p.combat);
  });
}
