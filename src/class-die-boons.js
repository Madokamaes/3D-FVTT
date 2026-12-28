import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { incapacitated } from './basic-attack-rules.js';
import { evaluate } from './basic-attack-rolls.js';
import { resourceIndices } from './combat-payments.js';

const names={guidance:'神导术',resistance:'提升抗性'};
export const dieBoon=id=>typeof id==='string' && Object.hasOwn(names,id);
const path=id=>'system.bonuses.abilities.'+(id==='guidance'?'check':'save');
const tag=e=>e?.flags?.[ID]?.spellCondition;
const focusTag=e=>e?.flags?.[ID]?.concentration;
const active=e=>e && !e.disabled && !e.isSuppressed;
const safe=game=>game.modules && !legacyActive(game) &&
  !['dae','ActiveAuras','active-auras'].some(k=>game.modules.get(k)?.active);
const stale=()=>{throw Error('一次性加骰或专注已经改变，请 GM 核对');};

// These 2014 cards contain an unconditional +1d4, formerly removed by DAE.
// Never apply that change to the actor. The spell's one minute, not the old
// Resistance effect's one round, determines the life of the offer.
export function dieBoonActivity(ctx,a,whispers=false) {
  const item=a.item,s=item.system,id=whispers?'guidance':s.identifier,ability=id==='guidance',f=item.flags;
  const t=a.target?.affects,link=a.effects?.[0],e=link && (link.effect??item.effects?.get(link._id));
  const c=e?.changes?.[0],dae=e?.flags?.dae;
  if (!safe(ctx.game) || item.type!=='spell' || !dieBoon(id) || s.source?.rules!=='2014' ||
      (whispers?s.identifier!=='60':s.source.book!=='PHB') || s.level!==0 || s.school!==(ability?'div':'abj') ||
      !s.properties?.has('concentration') || !s.properties.has('vocal') || !s.properties.has('somatic') ||
      s.activities.size!==1 || s.uses?.max || a.type!=='utility' || a.activation?.type!=='action' ||
      (a.activation.value??1)!==1 || a.activation.condition || a.isRider || a.uses?.max ||
      a.requiresSpellSlot || !a.requiresConcentration || resourceIndices(a).length ||
      a.consumption?.scaling?.allowed || a.range?.units!==(whispers?'ft':'touch') || a.range.special ||
      t?.type!=='creature' || Number(t.count)!==1 || t.choice || t.special || a.target.template?.type ||
      a.duration?.units!=='minute' || Number(a.duration.value)!==1 || a.roll?.formula || a.formula ||
      a.damage?.parts?.length || isScripted(item,a) || f?.dae?.macro?.command || f?.warpgate ||
      f?.['advanced-macros'] || ['itemCondition','effectCondition','reactionCondition','otherCondition']
        .some(k=>f?.['midi-qol']?.[k]) || [a,a._source].some(v=>v?.effectConditionText || v?.isOverTimeFlag ||
          v?.midiProperties?.triggeredActivityConditionText) ||
      !e || item.effects.size!==1 || a.effects.length!==1 || link.onSave || link.level?.min || link.level?.max ||
      e.disabled || e.transfer || e.statuses?.size || isScripted(e) || e.flags?.ActiveAuras?.isAura ||
      e.changes?.length!==1 || c.key!==path(id) || c.mode!==2 || c.value!=='+1d4' || c.priority!==20 ||
      dae?.macro?.command || dae?.durationExpression || dae?.enableCondition || dae?.disableCondition ||
      dae?.selfTarget || dae?.selfTargetAlways || dae?.specialDuration && !Array.isArray(dae.specialDuration) ||
      dae?.specialDuration?.some(k=>
        !(ability?['isCheck','isSkill']:['isSave']).includes(k))) return;
  const copy=item.clone({effects:[],['system.activities.'+a.id+'.effects']:[],...(whispers?{'system.identifier':id}:{}),
    'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const clean=copy.system.activities.get(a.id);
  if (clean?.item===copy && !copy.effects?.size && !clean.effects?.length && !isScripted(copy,clean)) return clean;
}

const conflict=(actor,id)=>[...(actor.appliedEffects??actor.effects.values())].some(e=>active(e) &&
  e.changes?.length===1 && e.changes[0].key===path(id) && /^\+?1d4$/i.test(String(e.changes[0].value).trim()));
const markers=(actor,id)=>[...(actor.effects?.values?.()??[])].filter(e=>active(e) && tag(e)?.dieBoon===id);
export function boonTargetReason(ctx,actor,id) {
  if (!(actor.system.attributes.hp?.value>0) || actor.statuses?.has('unconscious') ||
      ctx.game.combat.turns.filter(c=>c.actor===actor && !c.isDefeated).length!==1)
    return '请核对受术者的意愿、清醒状态和参战身份';
  if (markers(actor,id).length || conflict(actor,id)) return '已有同类一次性效果或旧卡加值，请先核对';
}

// A player-owned flag cannot authorize deleting someone else's concentration.
// Only the elected GM that actually created this pair may redeem it.
const granted=new WeakMap(),locked=new WeakSet();
export function registerBoon(effect,cast,entry) {
  if (tag(effect)?.dieBoon!==cast.spell.id || effect.changes?.length || !cast.focus) stale();
  granted.set(effect,{token:entry.token,focus:cast.focus,combat:cast.turn.combat,
    round:cast.turn.combat.round,rounds:cast.spell.when.rounds,
    source:cast.turn.source,cast:cast.id,id:cast.spell.id});
}

const query=ID+'.dieBoon';
const owner=(user,actor,scene)=>user?.active && (user.isGM ||
  user.viewedScene===scene.id && actor.testUserPermission?.(user,'OWNER')===true);
const clock=game=>game.time?.serverTime??Date.now();
const windowMs=15000;
async function prompt(ctx,p,total) {
  const {game,canvas}=ctx,token=canvas.tokens.get(p?.token),actor=token?.document.actor;
  const delay=p?.deadline-clock(game);
  const bear=p?.id==='bear' && p.offer===true && actor?.system.attributes.hp.temp===p.before &&
    (p.value==null || Number.isInteger(p.value) && p.value>=2 && p.value<=12);
  if (!actor || !owner(game.user,actor,canvas.scene) || !(delay>0 && delay<=windowMs+1000) ||
      !bear && !dieBoon(p.id) || tagFor(ctx,token)!==p.turn ||
      !p.offer && !markers(actor,p.id).some(e=>e.id===p.effect)) return false;
  const action=p.id==='guidance'?'属性检定':'豁免';
  const label=globalThis.foundry.utils.escapeHTML(String(token.document.name));
  let timer;
  try {
    const yes=await globalThis.foundry.applications.api.DialogV2.confirm({
      window:{title:bear?'熊之坚韧 · 临时生命':names[p.id]+' · '+(p.offer?'确认接受':'一次性加骰')},
      content:bear?'<p>'+label+' · 改取熊之坚韧的临时生命'+(p.value?'（'+p.value+' 点）':'')+
        '，替换现有的 '+p.before+' 点吗？法术结束时失去剩余值，15 秒内未选择视为保留原值。</p>':
        '<p>'+label+' · '+(p.offer?'愿意接受这项法术，在一次'+action+'上选择加 1d4 吗？':
        '本次'+action+(Number.isFinite(total)?'目前为 '+total:'')+'。使用 1d4 后，施法者的这项专注会结束。')+
        '</p><p>15 秒内未选择视为'+(p.offer?'拒绝。':'保留。')+'</p>',
      yes:{label:bear?'替换':p.offer?'接受':'使用 1d4'},no:{label:p.offer&&!bear?'拒绝':'保留'},defaultYes:false,rejectClose:false,
      render:(_,app)=>{timer=setTimeout(()=>app.close(),delay);}
    });
    return yes===true && clock(game)<p.deadline && tagFor(ctx,token)===p.turn;
  } finally {clearTimeout(timer);}
}
const tagFor=(ctx,token)=>{
  const combat=ctx.game.combat;
  if (combat?.started && token?.document.parent===ctx.canvas.scene)
    return [combat.id,combat.round,combat.turn,token.id].join('/');
};
export function installBoonPrompt(getContext) {
  const config=getContext().CONFIG??globalThis.CONFIG;
  if (config?.queries) config.queries[query]=packet=>prompt(getContext(),packet);
}

// Queries only return consent. Never send another token, the DC, a hidden
// roll, or a writable command. The active GM rechecks the original grant.
async function decide(ctx,token,id,effect,total,dc,offer) {
  const {game,canvas}=ctx,actor=token.document.actor;
  if (!activeGM(game) || game.paused || !game.socket?.connected) return false;
  if (actor.type==='npc' && !actor.hasPlayerOwner)
    return !effect || dc==null || total<dc && total+4>=dc;
  const owners=[...game.users.values()].filter(u=>!u.isGM && owner(u,actor,canvas.scene));
  const user=owners.find(u=>u.character?.id===actor.id)??owners[0]??game.user;
  const packet={turn:tagFor(ctx,token),token:token.id,id,effect:effect?.id,offer:!effect,deadline:clock(game)+windowMs,
    ...(id==='bear'?{before:offer.before,value:offer.visible || user===game.user?offer.value:null}:{})};
  if (!packet.turn || ctx.offlineCombat===true && user===game.user) return false;
  try {
    const yes=user===game.user ? await prompt(ctx,packet,total) : await user.query(query,packet,{timeout:windowMs});
    return yes===true && activeGM(game) && game.users.get(user.id)===user && owner(user,actor,canvas.scene) &&
      clock(game)<packet.deadline && packet.turn===tagFor(ctx,token);
  } catch {return false;}
}
export async function acceptBoon(ctx,turn,spell,entry) {
  if (!entry || entry.token!==turn.source && !await decide(ctx,entry.token,spell.id))
    throw Error('未确认受术者愿意接受法术，未消耗动作');
}
export function replaceBear(ctx,token,before,value,visible) {
  const actor=token.document.actor;
  if (actor.type==='npc' && !actor.hasPlayerOwner) return value>before;
  return decide(ctx,token,'bear',null,null,null,{before,value,visible});
}

const ready=game=>safe(game) && game.socket?.connected && !game.paused && game.combat?.started &&
  ['auto','confirm'].includes(game.settings.get(ID,'spatialSpells')) && !game.settings.get('dnd5e','disableConcentration');
const controlled=(ctx,actor,g)=>g.token.document.actor===actor && ctx.game.combat===g.combat &&
  [g.token,g.source].every(t=>ctx.canvas.tokens.get(t.id)===t && t.document.parent===ctx.canvas.scene);
function live(ctx,actor,e,id) {
  const g=granted.get(e);
  if (!g || g.id!==id || !activeGM(ctx.game) || !ready(ctx.game) || !controlled(ctx,actor,g)) return;
  const {source,focus,combat}=g,caster=source.document.actor,info=tag(e),parent=focusTag(focus);
  const at=combat.turns.findIndex(c=>c.tokenId===source.id && c.actor===caster);
  if (at<0 || !(caster?.system.attributes.hp?.value>0) || incapacitated(caster.statuses) ||
      !active(e) || actor.effects.get(e.id)!==e || e.changes?.length || info?.dieBoon!==id ||
      info.focus!==focus.id || !focus.uuid || e.flags?.dnd5e?.dependentOn!==focus.uuid ||
      !active(focus) || caster.effects.get(focus.id)!==focus || ![...caster.concentration.effects].includes(focus) ||
      ![info,parent].every(x=>x?.combat===combat.id && x.source===source.id && x.cast===g.cast &&
        x.round===g.round && x.rounds===g.rounds) ||
      combat.round<g.round || combat.round-g.round+Number(combat.turn>=at)>g.rounds ||
      markers(actor,id).length!==1 || conflict(actor,id)) return;
  return g;
}

async function redeem(ctx,actor,e,id,guard) {
  guard();
  const g=live(ctx,actor,e,id);
  if (!g) stale();
  const {focus,source}=g,caster=source.document.actor;
  // Invalidate before the first write. A delayed duplicate or an uncertain
  // acknowledgement must not authorize a second use.
  granted.delete(e);
  const removed=await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
  if (!removed?.some(d=>d.id===e.id) || actor.effects.has(e.id)) stale();
  if (!activeGM(ctx.game) || !controlled(ctx,actor,g) || source.document.actor!==caster) stale();
  if (caster.effects.get(focus.id)===focus) await caster.endConcentration(focus.id);
  if (caster.effects.has(focus.id)) stale();
  guard();
}

const warn=text=>globalThis.ui?.notifications?.warn(text);
const plus=()=>new globalThis.foundry.dice.terms.OperatorTerm({operator:'+'});
export async function addDieBoon(ctx,actor,roll,{kind,dc,check,source}) {
  const id=kind==='check'?'guidance':'resistance',e=markers(actor,id)[0];
  if (!e || locked.has(e) || !ctx?.game) return roll;
  const g=live(ctx,actor,e,id);
  if (!g || source && g.token!==source || !ctx.offlineCombat && typeof roll.constructor.fromTerms!=='function') {
    warn(names[id]+'的来源、专注或掷骰无法确认，请 GM 核对。');
    return roll;
  }
  if (kind==='concentration' && g.source.document.actor===actor && actor.concentration.effects.size===1) return roll;
  const stamp=tagFor(ctx,g.token);
  const guard=()=>{
    check?.();
    if (!stamp || stamp!==tagFor(ctx,g.token) || !activeGM(ctx.game) || !ready(ctx.game)) stale();
  };
  locked.add(e);
  try {
    guard();
    const yes=await decide(ctx,g.token,id,e,roll.total,dc);
    guard();
    if (!yes) return roll;
    await redeem(ctx,actor,e,id,guard);
    const dice=await evaluate((ctx.CONFIG??globalThis.CONFIG).Dice.BasicRoll,'boon',
      {rolls:[{parts:['1d4'],options:{},data:{}}]});
    const d=dice[0];
    if (dice.length!==1 || !Number.isInteger(d.total) || d.total<1 || d.total>4) stale();
    const options={...roll.options,configured:true,fvtt3dDie:names[id]+' +'+d.total};
    guard();
    // Combine evaluated terms without rerolling the d20 or its modifiers.
    if (ctx.offlineCombat===true && !roll.constructor.fromTerms)
      return {...roll,options,total:roll.total+d.total,faces:[...roll.faces??[],...d.faces??[]]};
    const combined=roll.constructor.fromTerms([...roll.terms,plus(),...d.terms],options);
    if (combined.total!==roll.total+d.total || !combined._evaluated) stale();
    return combined;
  } finally {locked.delete(e);}
}

const receipt='一次性加骰已确认';
export async function spendNativeBoon(ctx,user,request) {
  const token=ctx.canvas.tokens.get(request.token),turn=tokenResources(ctx,token,user),id=request.boon;
  const guard=()=>{
    if (!turn || !dieBoon(id) || !ready(ctx.game) || !activeGM(ctx.game) ||
        ctx.game.settings.get(ID,'nativeCombatRolls')===false || ctx.game.users.get(user.id)!==user ||
        !owner(user,turn.actor,ctx.canvas.scene) || turn.current.hidden || token.document.actor!==turn.actor ||
        tokenResources(ctx,token,user)?.stamp!==request.turn) stale();
  };
  guard();
  const e=turn.actor.effects.get(request.ticket);
  if (!e || locked.has(e) || granted.get(e)?.token!==token) stale();
  locked.add(e);
  try {await redeem(ctx,turn.actor,e,id,guard);return receipt;}
  finally {locked.delete(e);}
}

const offers=new WeakMap();
export function nativeBoon(ctx,turn,kind,config) {
  const id=['skill','tool','check'].includes(kind)?'guidance':
    ['save','concentration','death'].includes(kind)?'resistance':null;
  if (!id || !config.event || config.evaluate===false || config.rolls[0]?.options?.fvtt3dInternal ||
      config.hookNames.some(k=>k.toLowerCase().startsWith('initiative')) ||
      ctx.game.system.version!=='5.2.5' || !ctx.attacks?.submit) return;
  const matches=markers(turn.actor,id);
  if (matches.length!==1 || !ready(ctx.game) || conflict(turn.actor,id)) return;
  const effect=matches[0];
  if (kind==='concentration' && tag(effect).source===turn.source.id &&
      turn.actor.concentration.effects.size===1) return;
  offers.set(config,{ctx,turn,id,effect});
}

// The native hooks themselves are synchronous. Defer the choice to this
// single roll's first evaluation, after every cancellable configuration
// hook. Never change D20Roll.prototype or repeat the Actor roll method.
export function installNativeBoon(hooks) {
  hooks.on('dnd5e.postD20TestRollConfiguration',(rolls,config,dialog,message)=>{
    const offer=offers.get(config);
    if (!offer || message?.create===false || rolls?.length!==1) return;
    offers.delete(config);
    const roll=rolls[0],{ctx,turn,id,effect}=offer,{game}=ctx;
    const {D20Roll,BasicRoll}=(ctx.CONFIG??globalThis.CONFIG).Dice;
    if (roll.constructor!==D20Roll || roll._evaluated || Object.hasOwn(roll,'evaluate') ||
        !Object.isExtensible(roll) || !roll.resetFormula) return;
    const evaluate=roll.evaluate;
    let once;
    async function perform(args) {
      const token=turn.source;
      const accepted=await prompt(ctx,{turn:tagFor(ctx,token),token:token.id,id,effect:effect.id,
        offer:false,deadline:clock(game)+windowMs});
      if (accepted) {
        const d=new BasicRoll('1d4['+names[id]+']'),op=plus();
        if (turn.actor.effects.get(effect.id)!==effect || !ready(game) ||
            tokenResources(ctx,token)?.stamp!==turn.stamp ||
            await ctx.attacks.submit({kind:'dieBoon',token:token.id,ticket:effect.id,turn:turn.stamp,boon:id})!==receipt)
          stale();
        roll.terms.push(op,...d.terms);
        roll.resetFormula();
      }
      return evaluate.apply(roll,args);
    }
    Object.defineProperty(roll,'evaluate',{configurable:true,value:(...args)=>once??=perform(args)
      .catch(error=>{warn('掷骰中断，请 GM 核对一次性加骰与专注，不要重复操作。');throw error;})
      .finally(()=>{delete roll.evaluate;})});
  });
}
