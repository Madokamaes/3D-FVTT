import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { activeGM } from './combat-resources.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { nativeForm } from './class-features.js';

const key='warding-bond', name='守护之链', role=e=>e?.flags?.[ID]?.bond;
const partners=new WeakMap(), owners=new WeakMap(), pending=new WeakMap(), transfers=new WeakSet();
const stale=()=>{throw Error('守护之链的来源、目标或伤害回执已变化，请 GM 核对双方，不要重复扣血');};
const ready=game=>activeGM(game) && game.user.active && game.socket?.connected &&
  game.modules && !legacyActive(game) && !['dae','ActiveAuras','active-auras'].some(k=>game.modules.get(k)?.active);

export function bondCard(a,e) {
  const {system:s,flags:f}=a.item;
  return s.identifier===key && s.source.book==='PHB' && !s.uses?.max && !a.uses?.max &&
    a.requiresSpellSlot && a.consumption?.spellSlot && !a.consumption.targets?.length &&
    !a.consumption.scaling?.allowed && !a.target.affects.choice && a.target.affects.type==='creature' &&
    !a.damage?.parts?.length && !a.macroData?.command && !a.effectConditionText && !a.isOverTimeFlag &&
    !f?.warpgate && !f?.['advanced-macros'] &&
    !['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k]) &&
    !e.transfer && !e.disabled && !e.isSuppressed && !isScripted(e) && !e.statuses?.size && !e.changes?.length &&
    !e.duration?.seconds && !e.duration?.turns && !e.duration?.rounds &&
    !Object.keys(e.flags??{}).some(k=>!['core','dnd5e'].includes(k));
}

const near=(a,b,scene,limit=60)=>{
  const gap=measureAttackDistance({actionType:limit===5?'msak':'rsak'},a,b,scene);
  return !!gap && gap.distance*feet(scene.grid.units)<=limit+.0001;
};
const unique=(ctx,token,actor)=>token?.document.parent===ctx.canvas.scene &&
  ctx.canvas.tokens.get(token.id)===token && token.document.actor===actor &&
  ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.actor===actor).length===1;
const authorized=(ctx,r)=>ctx.game===r.game && r.gm===ctx.game.user && ready(ctx.game) &&
  ctx.canvas?.ready && ctx.canvas.scene===r.scene;
const enabled=(ctx,r)=>authorized(ctx,r) && !r.ending && r.start<=ctx.game.time.worldTime &&
  ctx.game.time.worldTime<r.expires && r.caster.system.attributes.hp.value>0 &&
  !r.caster.statuses.has('dead') && unique(ctx,r.source,r.caster) && unique(ctx,r.target,r.actor) &&
  near(r.source,r.target,r.scene);

function intact(r,p) {
  const {e,actor,kind,changes,revision}=p, m=role(e);
  return actor.effects.get(e.id)===e && e.parent===actor && m?.cast===r.cast && m.kind===kind &&
    m.token===(kind==='source'?r.source:r.target).id && m.scene===r.scene.id && e.origin===r.origin &&
    !e.transfer && !e.statuses?.size && !isScripted(e) && e._stats?.modifiedTime===revision &&
    e.duration?.startTime===r.start && e.duration.seconds===r.expires-r.start &&
    e.changes?.length===changes.length && changes.every(({key,mode,value},i)=>{
      const c=e.changes[i];
      return c.key===key && c.mode===mode && c.value===value;
    });
}
function live(ctx,r) {
  return r && r.halves.length===2 && enabled(ctx,r) && partners.get(r.actor)===r &&
    partners.get(r.caster)===r && r.halves.every(p=>intact(r,p) && !p.e.disabled && !p.e.isSuppressed);
}
function orphan(actor,r) {
  return [...actor.effects.values()].some(e=>!e.disabled && !e.isSuppressed &&
    (role(e) || e.sourceItem?.system?.identifier===key) && !r?.halves.some(p=>p.e===e));
}
export function bondReason(ctx,source,target) {
  const caster=source?.document.actor, actor=target?.document.actor;
  if (!actor || !caster || caster===actor || !ready(ctx.game) || !Number.isFinite(ctx.game.time?.worldTime) ||
    !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) ||
    !unique(ctx,source,caster) || !unique(ctx,target,actor) ||
    ![1,-1].includes(source.document.disposition) || source.document.disposition!==target.document.disposition ||
    [source,target].some(t=>t.document.hidden || t.document.isSecret) || !near(source,target,ctx.canvas.scene,5) ||
    [actor,caster].some(a=>!(a.system.attributes.hp.value>0) || nativeForm(a) ||
      incapacitated(a.statuses) || a.statuses.has('dead') || typeof a.applyDamage!=='function'))
    return '守护之链需要开启三维行动结算，并触及另一名自愿且可核对的同伴';
  for (const a of [caster,actor]) {
    if ([...a.effects.values()].some(e=>e.flags?.[ID]?.spellCondition?.essenceLink))
      return '已存在精魂系结，请 GM 核对后再连接';
    const r=partners.get(a);
    if (r && !live(ctx,r) || orphan(a,r)) return '守护之链存在未确认的旧来源，请 GM 核对';
  }
  const ac=actor.system.attributes.ac, replacing=partners.get(actor)?.actor===actor;
  if (!Number.isFinite(ac?.value) || !replacing && (ac.calc==='flat'?Number(ac.flat)!==ac.value:
    !Number.isFinite(ac.bonus) || ac.min>ac.base+ac.bonus+ac.shield+ac.cover) || !actor.system.bonuses?.abilities)
    return '守护之链需要可确认的护甲与全局豁免加值';
}

// No lookup by name. Only delete the exact two documents we issued, and
// never remove a later replacement, even after a queued movement cleanup.
async function end(ctx,r,check) {
  if (r.finished) return;
  if (r.pending) return r.pending;
  r.ending=true;
  r.pending=(async()=>{
    let changed=false;
    for (const p of [...r.halves].reverse()) {
      check();
      if (!authorized(ctx,r)) stale();
      if (!p.actor.effects.has(p.e.id)) continue;
      if (!intact(r,p)) {changed=true;continue;}
      await p.actor.deleteEmbeddedDocuments('ActiveEffect',[p.e.id]);
      if (p.actor.effects.has(p.e.id)) stale();
    }
    for (const a of [r.actor,r.caster]) if (partners.get(a)===r) partners.delete(a);
    r.state.links.delete(r);
    r.finished=true;
    if (changed) stale();
  })();
  return r.pending;
}

export async function grantBond(ctx,cast,entry,guard) {
  const {turn,spell,id}=cast, {source,actor:caster}=turn, {token:target,actor}=entry;
  const reason=bondReason(ctx,source,target);
  if (reason) throw Error(reason);
  const state=owners.get(ctx.game), start=ctx.game.time.worldTime, seconds=spell.when.rounds*6;
  if (!state || !id || !spell.cost.slot && !spell.cost.feature || cast.focus || ![3600,7200].includes(seconds) ||
    target.document.actor!==actor || source.document.actor!==caster) stale();
  const prior=new Set([partners.get(caster),partners.get(actor)].filter(Boolean));
  for (const old of prior) await end(ctx,old,guard);
  guard();
  if (bondReason(ctx,source,target) || partners.has(actor) || partners.has(caster)) stale();
  const r={state,game:ctx.game,gm:ctx.game.user,scene:turn.scene,combat:turn.combat,
    caster,source,actor,target,cast:id,start,expires:start+seconds,origin:spell.item.uuid,halves:[]};
  const ac=actor.system.attributes.ac, before=ac.value;
  const bonuses=[{key:ac.calc==='flat'?'system.attributes.ac.flat':'system.attributes.ac.bonus',mode:2,value:'1',priority:20},
    {key:'system.bonuses.abilities.save',mode:2,value:'+1',priority:20}];
  async function attach(token,actor,kind,changes) {
    guard();
    if (!enabled(ctx,r)) stale();
    const data={cast:id,kind,token:token.id,scene:r.scene.id};
    const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{
      name:name+(kind==='target'?' · 防护':' · 分担'),origin:r.origin,img:spell.item.img,
      statuses:[],changes,transfer:false,disabled:false,flags:{[ID]:{bond:data}},duration:{seconds,startTime:start}
    }]);
    if (!e?.id || actor.effects.get(e.id)!==e) stale();
    r.halves.push({actor,e,kind,changes,revision:e._stats?.modifiedTime});
  }
  try {
    await attach(source,caster,'source',[]);
    await attach(target,actor,'target',bonuses);
    guard();
    partners.set(caster,r);partners.set(actor,r);state.links.add(r);
    if (!live(ctx,r) || actor.system.attributes.ac.value!==before+1 ||
      !String(actor.system.bonuses.abilities.save).replace(/\s/g,'').endsWith('1')) stale();
  } catch (error) {
    await end(ctx,r,guard);
    throw error;
  }
  return name+' · '+(prior.size?'旧链已解除，':'')+'护甲与豁免 +1，伤害抗性并由施法者分担。超过 60 尺断开，可用动作解除。手改生命或外部伤害请 GM 核对';
}

export function dismissBond(ctx,turn) {
  const e=[...turn.actor.effects.values()].find(e=>role(e)?.kind==='source' &&
    role(e).token===turn.source.id && role(e).scene===turn.scene.id && !e.disabled && !e.isSuppressed);
  if (!e) return;
  const r=partners.get(turn.actor);
  if (activeGM(ctx.game) && (!live(ctx,r) || r.caster!==turn.actor || r.halves[0].e!==e)) return;
  return {key:'dismiss-warding-bond',title:'解除守护之链',price:'action',target:'self',receipt:e.id,
    disabled:turn.action?'动作已用':'',detail:'同时解除双方的守护之链',
    async dismiss(guard) {
      guard();
      if (!live(ctx,r) || r.caster!==turn.actor || r.halves[0].e!==e) stale();
      await end(ctx,r,guard);
      return {effects:['已解除守护之链']};
    }};
}

const calls=new WeakMap(), spent=new WeakSet();
export function bondResistance(ctx,actor) {
  const r=partners.get(actor);
  return r?.actor===actor && live(ctx,r);
}

// A browser or a chat card may call applyDamage directly. An update alone
// never authorizes a second actor's HP write. Only our own options object,
// the resulting native receipt and the GM's pending damage can do that.
export function trackBondDamage(actor,result,options) {
  const r=partners.get(actor);
  if (r?.actor!==actor || r.ending || transfers.has(result)) return;
  if (!live(r.state.getContext(),r) || pending.has(result) || spent.has(result)) stale();
  spent.add(result);
  const call={r,result};
  calls.set(options,call);
  pending.set(result,call);
}

export async function shareBondDamage(ctx,hooks,actor,result,check,resolveDamage) {
  const call=pending.get(result);
  if (!call) return;
  pending.delete(result);
  if (!(result.amount>0)) return;
  const {r}=call;
  check();
  if (call.amount!==result.amount || r.actor!==actor || !live(ctx,r) ||
    !Number.isSafeInteger(result.amount) || result.calculated?.length!==result.damage.length) stale();
  // The native total truncates once, after adding all damage types. Preserve
  // that integer and the original type order even with several half points.
  let sum=0, assigned=0;
  const damage=[];
  for (const [i,part] of result.calculated.entries()) {
    const original=result.damage[i];
    if (part.type!==original.type || !Number.isFinite(part.value) || part.value<0 ||
      !Object.hasOwn((ctx.CONFIG??globalThis.CONFIG).DND5E.damageTypes,part.type) ||
      ['healing','temphp','mixed'].includes(part.type)) stale();
    sum+=part.value;
    const next=Math.trunc(sum);
    if (next>assigned) damage.push({type:part.type,value:next-assigned,properties:new Set(original.properties??[])});
    assigned=next;
  }
  if (assigned!==result.amount) stale();
  const row={total:assigned,damage};
  const guard=()=>{
    check();
    if (!authorized(ctx,r) || r.state.getContext().game!==ctx.game || r.source.document.actor!==r.caster ||
      r.target.document.actor!==actor || r.scene!==r.state.getContext().canvas.scene) stale();
  };
  transfers.add(row);
  await resolveDamage(ctx,hooks,r.caster,row,guard);
  guard();
  result.modifiers??=[];
  result.modifiers.push('守护之链已分担');
  const turn={source:r.source,actor:r.caster,scene:r.scene};
  const {record,env}=r.state;
  await record(ctx,env,turn,{rollMode:'gmroll'},{key,title:name+' · 分担 '+assigned+' 点伤害'},
    {rolls:row.focusRolls??[],hits:[{token:r.source,row}]},env.newId());
}

// A move may pass beyond sixty feet and end close again. Use completed
// waypoints only, with the same footprint/elevation calculation as spells.
function crossed(r,doc,movement) {
  const other=doc===r.source.document?r.target:r.source, raw=doc._source??doc;
  return movement?.passed?.waypoints?.some(p=>{
    const {x,y,elevation=raw.elevation,width=raw.width,height=raw.height}=p;
    if (![x,y,elevation,width,height].every(Number.isFinite)) return false;
    const moving={document:{parent:r.scene,x,y,elevation,width,height}};
    return !near(moving,other,r.scene);
  });
}

export function installBonds(env,record) {
  const {hooks,getContext,warn}=env, links=new Set(), state={env,record,getContext,links};
  const initial=getContext()?.game;
  if (initial) owners.set(initial,state);
  function update(doc,movement,deleted) {
    const ctx=getContext();
    for (const r of links) {
      if (r.ending || !authorized(ctx,r)) continue;
      const side=doc===r.source.document || doc===r.target.document;
      if (live(ctx,r) && !(side && (deleted || crossed(r,doc,movement)))) continue;
      r.ending=true;
      env.areas.enqueue((ctx,c,guard)=>end(ctx,r,guard),r.combat);
    }
  }
  hooks.on('moveToken',(doc,movement)=>update(doc,movement));
  hooks.on('updateToken',doc=>update(doc));
  hooks.on('deleteToken',doc=>update(doc,null,true));
  hooks.on('updateActor',actor=>{if (partners.get(actor)?.caster===actor) update();});
  for (const event of ['updateActiveEffect','deleteActiveEffect']) hooks.on(event,e=>{
    if (partners.has(e.parent)) update();
  });
  hooks.on('updateWorldTime',()=>{if (links.size) update();});
  for (const event of ['canvasReady','reconnect','userConnected']) hooks.on(event,()=>{
    const ctx=getContext();
    if (!ctx?.game) return;
    owners.set(ctx.game,state);
    update();
    if (activeGM(ctx.game) && ctx.canvas?.ready && ctx.canvas.tokens.placeables.some(t=>{
      const a=t.document.actor;
      return a && [...a.effects.values()].some(e=>role(e) && !partners.has(a));
    })) warn('守护之链 · 缺少原始回执，请 GM 核对双方效果、剩余时间和伤害。');
  });
  hooks.on('dnd5e.applyDamage',(actor,amount,options)=>{
    const call=calls.get(options);
    if (call && actor===call.r.actor) {
      if (call.amount==null) call.amount=amount;
      else call.amount=NaN;
    } else if (amount>0 && bondResistance(getContext(),actor))
      warn('守护之链 · 非三维结算的伤害未自动分担，请 GM 核对施法者生命及专注。');
  });
}
