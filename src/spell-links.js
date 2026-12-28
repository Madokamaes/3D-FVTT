import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM,combatStamp,spellRestriction } from './combat-resources.js';
import { concentrating,endFocus,resolveDamage } from './spell-damage.js';
import { conditionOf,conditionSource,effectsOf,removeConditions } from './spell-effects.js';
import { nativeForm } from './class-features.js';
import { recordAction } from './combat-action-runtime.js';
import { combatRoll } from './combat-impact.js';
import { supported } from './class-smite-cards.js';

const owners=new WeakMap(),links=new WeakMap(),charges=new WeakMap(),spent=new WeakMap(),transfers=new WeakSet();
const elements=new Set(['acid','cold','fire','lightning','thunder']);
const stale=()=>{throw Error('法术连接的目标、专注或生命回执已变化，请 GM 核对');};
const live=(ctx,s)=>ctx.game.user===s.gm && activeGM(ctx.game) && supported(ctx) && !ctx.game.paused &&
  ctx.game.combat===s.turn.combat && s.turn.combat.started && ctx.canvas.scene===s.turn.scene &&
  ctx.canvas.tokens.get(s.turn.source.id)===s.turn.source && s.turn.source.document.actor===s.turn.actor &&
  s.turn.actor.items.get(s.item.id)===s.item && s.item._stats?.modifiedTime===s.version &&
  s.turn.actor.effects.get(s.focus.id)===s.focus && !s.focus.disabled && !s.focus.isSuppressed &&
  concentrating(s.turn.actor).includes(s.focus) && ctx.game.settings.get(ID,'spatialSpells')!=='off';
const valid=(ctx,s,p)=>{
  const {e,token,actor,version}=p;
  const r=conditionSource(e),m=conditionOf(e);
  return r?.actor===actor && r.cast===s.id && r.target===token && r.focus===s.focus &&
    ctx.canvas.tokens.get(token.id)===token && token.document.actor===actor && !token.isPreview &&
    actor.effects.get(e.id)===e && !e.disabled && !e.isSuppressed && e.parent===actor &&
    e._stats?.modifiedTime===version && m?.cast===s.id && m.combat===s.turn.combat.id &&
    e.flags?.dnd5e?.dependentOn===s.focus.uuid && e.origin===s.focus.uuid;
};

function validateTargets(ctx,cast) {
  const list=cast.plan.targets;
  if (list.length!==2 || list[0].actor===list[1].actor) stale();
  for (const {actor} of list) if (!(actor.system.attributes.hp.value>0) || nativeForm(actor) ||
      typeof actor.applyDamage!=='function' || effectsOf(actor).some(e=>e.flags?.[ID]?.bond ||
        conditionOf(e)?.essenceLink) || ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.actor===actor).length!==1)
    throw Error('精魂系结需两名存活、唯一且未系结的生物，不能同时具有守护之链');
}
export async function chooseEssence(ctx,cast) {
  validateTargets(ctx,cast);
  if (gameRules(ctx)) {cast.waived=new Set();return;}
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (ctx.offlineCombat || !dialog?.prompt) throw Error('请 GM 核对精魂系结的自愿放弃豁免');
  const label=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
  const selected=await dialog.prompt({window:{title:'精魂系结 · 请核对自愿放弃豁免的生物'},
    content:'<p>默认进行豁免。任一成功则两人均不系结。请勾选明确同意放弃者。</p>'+
      cast.plan.targets.map((e,i)=>'<label><input type="checkbox" name="yield'+i+'">'+label(e.token.document.name)+'</label>').join(''),
    rejectClose:false,ok:{label:'确认',callback:(_,b)=>[0,1].map(i=>b.form.elements['yield'+i].checked)}});
  if (!Array.isArray(selected) || selected.length!==2 || selected.some(v=>typeof v!=='boolean'))
    throw Error('未确认精魂系结，未消耗动作与环位');
  validateTargets(ctx,cast);
  cast.waived=new Set(cast.plan.targets.filter((_,i)=>selected[i]));
}
export function verifyEssence(ctx,cast) {
  if (cast.spell.id==='tether-essence' && cast.waived) validateTargets(ctx,cast);
}
export function rememberLinks(ctx,env,cast,rows) {
  const {spell,turn,focus,id}=cast;
  if (!['tether-essence','elemental-bane'].includes(spell.id) || !focus) return;
  const parts=[];
  for (const {entry:{actor,token}} of rows) {
    const e=effectsOf(actor).find(e=>conditionOf(e)?.cast===id && conditionSource(e)?.spell===spell.id);
    if (e) parts.push({actor,token,e,version:e._stats?.modifiedTime});
  }
  if (!parts.length) return;
  const {getContext,newId,post,hooks}=env;
  const s={turn,focus,id,env:{getContext,newId,post,hooks},parts,item:spell.item,version:spell.item._stats?.modifiedTime,gm:ctx.game.user};
  if (!live(ctx,s) || !parts.every(p=>valid(ctx,s,p))) stale();
  if (spell.id==='elemental-bane') {
    if (!elements.has(spell.element)) stale();
    for (const p of parts) charges.set(p.e,{s,p,type:spell.element});
    return;
  }
  if (parts.length!==2 || parts.some(p=>!conditionOf(p.e).essenceLink)) stale();
  for (const p of parts) {
    links.set(p.actor,s);
    owners.set(p.e,s);
  }
}
function pair(actor) {
  const s=links.get(actor);
  if (!s || s.ended) return;
  const ctx=s.env.getContext();
  if (!live(ctx,s) || !s.parts.every(p=>valid(ctx,s,p))) return;
  const peer=s.parts.find(p=>p.actor!==actor);
  return {s,ctx,peer};
}
async function terminate(s,guard) {
  if (s.ended) return;
  s.ended=true;
  for (const p of s.parts) {
    owners.delete(p.e);
    if (links.get(p.actor)===s) links.delete(p.actor);
  }
  guard();
  if (s.turn.actor.effects.get(s.focus.id)===s.focus) await endFocus(s.turn.actor,s.focus.id);
  for (const {e,actor} of s.parts) if (actor.effects.get(e.id)===e) await removeConditions(actor,[e],guard);
  guard();
}
export function installLinks(env) {
  const schedule=s=>{
    if (!s || s.ended || !activeGM(env.getContext().game)) return;
    env.areas.enqueue(async(ctx,c,guard)=>{
      if (c===s.turn.combat && ctx.game.user===s.gm) await terminate(s,guard);
    },s.turn.combat);
  };
  env.hooks.on('deleteActiveEffect',e=>{schedule(owners.get(e));});
  env.hooks.on('updateActiveEffect',e=>{
    if (e.disabled || e.isSuppressed) schedule(owners.get(e));
  });
  env.hooks.on('updateActor',actor=>{
    const s=links.get(actor);
    if (s && !s.receiving && actor.system.attributes.hp.value<=0) schedule(s);
  });
}

// Delay teardown until the native damage receipt has been relayed, even
// when the first endpoint reached zero during its own updateActor hook.
export function receivingLink(actor) {
  const s=pair(actor)?.s;
  if (!s) return;
  s.receiving=(s.receiving??0)+1;
  return async guard=>{
    s.receiving--;
    if (!s.receiving && !s.ended && s.parts.some(p=>p.actor.system.attributes.hp.value<=0))
      await terminate(s,guard);
  };
}

function elementalEffects(ctx,actor) {
  const active=[];
  for (const e of effectsOf(actor)) {
    const r=charges.get(e);
    if (r && r.p.actor===actor && live(ctx,r.s) && valid(ctx,r.s,r.p) && conditionOf(e).elementalBane) active.push(r);
  }
  return active;
}
export function baneResistance(ctx,actor) {
  const list=elementalEffects(ctx,actor);
  if (list.length) return new Set(list.map(r=>r.type));
}
export function linkTransfer(row) {return transfers.has(row);}

async function report(s,ctx,peer,row,title,rolls=[]) {
  await recordAction(ctx,s.env,s.turn,{rollMode:'gmroll'},{title},
    {rolls:[...rolls,...row.focusRolls??[]],hits:[{token:peer.token,row}]},s.env.newId());
}
function distributed(result) {
  if (result.damage.length!==result.calculated?.length) stale();
  const damage=[];
  let sum=0,assigned=0;
  for (const [i,d] of result.calculated.entries()) {
    if (d.type!==result.damage[i].type || !Number.isFinite(d.value) || d.value<0) stale();
    sum+=d.value;
    const next=Math.trunc(sum);
    if (next>assigned) damage.push({value:next-assigned,type:d.type,properties:new Set(result.damage[i].properties)});
    assigned=next;
  }
  if (assigned!==result.amount) stale();
  return damage;
}
export async function linkedDamage(ctx,hooks,actor,result,guard) {
  if (!(result.amount>0) || transfers.has(result)) return;
  const link=pair(actor);
  if (link) {
    const {s,peer}=link;
    if (s.sharing) stale();
    const row={total:result.amount,damage:distributed(result)};
    transfers.add(row);
    s.sharing=true;
    try {
      guard();
      await resolveDamage(ctx,hooks,peer.actor,row,guard);
      if (row.amount!==result.amount && !row.deathWard && !row.fortitude) stale();
      await report(s,ctx,peer,row,'精魂系结 · 共享伤害');
      if (s.parts.some(p=>p.actor.system.attributes.hp.value<=0)) await terminate(s,guard);
    } finally {s.sharing=false;}
  }
  if (!actor.system.attributes.hp.value || !result.calculated?.length) return;
  for (const r of elementalEffects(ctx,actor)) {
    const {s,p,type}=r,stamp=combatStamp(s.turn.combat,s.turn.scene);
    const used=spent.get(actor);
    if (used?.stamp===stamp || !result.calculated.some(d=>d.type===type && d.value>0)) continue;
    spent.set(actor,{stamp});
    const roll=await combatRoll(ctx,'2d6',type);
    guard();
    if (!live(ctx,s) || !valid(ctx,s,p)) stale();
    const row={total:roll.total,damage:[{value:roll.total,type,properties:new Set(['mgc'])}]};
    await resolveDamage(ctx,hooks,actor,row,guard);
    await report(s,ctx,p,row,'元素祸害 · 本回合首次附伤',[roll]);
    (result.modifiers??=[]).push('元素祸害');
    if (row.dropped) result.dropped=true;
    break;
  }
}
export async function linkedHealing(actor,amount,hooks,guard,heal) {
  if (!(amount>0)) return;
  const link=pair(actor);
  if (!link || link.s.sharing) return;
  const {s,ctx,peer}=link;
  if (s.parts.some(p=>p.actor.system.attributes.hp.value<=0) || spellRestriction(peer.actor,s.turn.combat,'noHealing')) return;
  s.sharing=true;
  try {
    guard();
    const row=await heal(peer.actor,amount,'healing',hooks,guard);
    await report(s,ctx,peer,row,'精魂系结 · 共享治疗');
  } finally {s.sharing=false;}
}
