import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM,tokenResources } from './combat-resources.js';
import { incapacitated } from './basic-attack-rules.js';
import { canSeeToken } from './combat-reach.js';
import { levelOf } from './class-features.js';
import { sees } from './class-defense.js';
import { wizardCard } from './class-wizard-school.js';

const grants=new WeakMap(),engines=new WeakMap(),busy=new WeakSet();
const path='flags.'+ID+'.arcaneWard';
const marker=item=>item?.flags?.[ID]?.arcaneWard;
const stale=()=>{throw Error('奥术守御的结界、反应或来源已变化，请 GM 核对');};
export function installAbjuration(game,reactions) {engines.set(game,reactions);}
export async function clearWard(actor,allowed) {
  const item=wizardCard(actor,'ward');
  if (!item || !allowed() || !marker(item)) return;
  grants.delete(item);
  await item.update({[path]:null});
  if (marker(item)) stale();
}
function maximum(actor) {
  const int=actor.system.abilities.int?.mod;
  // The legacy utility says @abilities.wis.mod. Its PHB text specifies INT.
  if (Number.isInteger(int) && int>=-5 && int<=10) return 2*levelOf(actor,'wizard')+int;
}
function valid(actor,item) {
  const m=marker(item);
  return m && item.system.uses.spent===1 && m.max===maximum(actor) &&
    Number.isInteger(m.hp) && m.hp>=0 && m.hp<=m.max;
}
function seal(ctx,actor,item) {
  const {max,hp}=marker(item);
  grants.set(item,{game:ctx.game,gm:ctx.game.user,actor,hp,max});
}
function live(ctx,actor) {
  const item=wizardCard(actor,'ward'),g=grants.get(item);
  if (g && g.game===ctx.game && g.actor===actor && activeGM(ctx.game) && g.gm===ctx.game.user &&
      valid(actor,item) && g.hp===marker(item).hp && g.max===marker(item).max) return item;
}
async function update(ctx,actor,item,hp,guard,create=false) {
  guard();
  if (wizardCard(actor,'ward')!==item || !activeGM(ctx.game) ||
      (create ? item.system.uses.spent || marker(item) : live(ctx,actor)!==item)) stale();
  const max=maximum(actor);
  if (!Number.isInteger(hp) || !(hp>=0 && hp<=max)) stale();
  await item.update({[path]:{max,hp},...(create?{'system.uses.spent':1}:{})});
  guard();
  if (!valid(actor,item) || marker(item).hp!==hp || wizardCard(actor,'ward')!==item || !activeGM(ctx.game)) stale();
  seal(ctx,actor,item);
}
const approve=async content=>await globalThis.foundry?.applications?.api?.DialogV2?.confirm({
  window:{title:'奥术守御'},content:'<p>'+content+'</p>',defaultYes:false,rejectClose:false});
export function wardChoice(ctx,turn) {
  const {actor}=turn,item=wizardCard(actor,'ward');
  if (!item || !valid(actor,item)) return;
  const {hp,max}=marker(item);
  if (activeGM(ctx.game) && !live(ctx,actor)) return {key:'review-ward',ward:true,target:'self',price:'free',
    title:'核对奥术守御',receipt:item.id,detail:'原卡记录 '+hp+'/'+max+' · 由主 GM 接续'};
  return {key:'show-ward',price:'free',target:'self',title:'奥术守御 · '+hp+'/'+max,receipt:item.id,
    disabled:'结界优先承伤，施放有环防护法术可恢复',detail:'独立于临时生命'};
}
export function planWard(ctx,turn,action,user) {
  const {actor,source}=turn,item=wizardCard(actor,'ward'),m=marker(item);
  if (!user?.isGM || action.key!=='review-ward' || !valid(actor,item)) stale();
  const {hp,max}=m;
  return {action,target:source,patch:{},async run(env,guard) {
    if (!await approve('核对上次长休和结界损耗后，接续剩余 '+hp+'/'+max+' 点守御？')) return {hits:[]};
    guard();
    if (item!==wizardCard(actor,'ward') || !valid(actor,item) || marker(item).hp!==hp ||
        marker(item).max!==max || !activeGM(ctx.game) || busy.has(item)) stale();
    seal(ctx,actor,item);
    return {hits:[],audit:['接续奥术守御 '+hp+'/'+max]};
  }};
}
export async function weaveWard(ctx,actor,spell,guard) {
  const {item:source,cost}=spell;
  if (source?.type!=='spell' || source.system.school!=='abj' || !Number.isInteger(cost?.level) ||
      cost.level<1 || cost.level>9 || spell.continuation || cost.storage || cost.copy || !activeGM(ctx.game)) return;
  const item=wizardCard(actor,'ward'),max=item && maximum(actor);
  if (!item || !(max>0) || busy.has(item)) return;
  const m=marker(item),create=!m;
  if (create ? item.system.uses.spent : live(ctx,actor)!==item || m.hp>=max) return;
  busy.add(item);
  try {
    const hp=create?max:Math.min(max,m.hp+2*cost.level);
    if (create && !await approve('消耗本次长休的创建机会，建立 '+max+' 点结界？按原卡正文使用智力调整值。')) return;
    guard();
    if (maximum(actor)!==max || actor.items.get(source.id)!==source) stale();
    await update(ctx,actor,item,hp,guard,create);
    const note='奥术守御 · '+(create?'建立':'恢复至')+' '+hp+'/'+max;
    globalThis.ui?.notifications?.info(note);
    return note;
  } finally {busy.delete(item);}
}
function ally(ctx,source,target,reactions) {
  const actor=source.document.actor,item=actor && live(ctx,actor);
  if (!item || !marker(item).hp || !canSeeToken(source) || !canSeeToken(target) || source===target ||
      source.document.disposition!==target.document.disposition || ![1,-1].includes(source.document.disposition) ||
      actor===target.document.actor || incapacitated(actor.statuses) || !(actor.system.attributes.hp.value>0)) return;
  const project=wizardCard(actor,'project'),turn=project && tokenResources(ctx,source);
  if (!turn || turn.current.defeated || turn.current.hidden || turn.reactionPending || turn.reactionBlocked ||
      turn.reacted || !reactions.available(turn) || !sees(ctx,turn,target,30)) return;
  return {turn,kind:'projectWard',item,hp:marker(item).hp,details:{item:project.id,origin:target.id}};
}
// Debit each incoming damage instance once, after the saving throw but
// before the creature's own resistances, temp HP and concentration check.
// A shared area roll is immutable. Preserve the order and all damage types.
async function debit(ctx,actor,item,parts,multiplier,amount,guard) {
  const before=marker(item).hp,spent=Math.min(before,amount);
  await update(ctx,actor,item,before-spent,guard);
  let left=spent;
  const damage=parts.map(d=>{
    const n=Math.min(left,d.value*multiplier);
    left-=n;
    return n?{...d,value:Math.max(0,d.value-n/multiplier)}:d;
  });
  return {spent,damage};
}
export async function wardDamage(ctx,actor,parts,multiplier,guard) {
  if (!activeGM(ctx.game) || !parts.length || !(multiplier>0) || !Number.isFinite(multiplier) ||
      parts.some(d=>!Number.isFinite(d.value) || d.value<0 || ['healing','temphp'].includes(d.type))) return;
  const amount=Math.floor(parts.reduce((n,d)=>n+d.value*multiplier,0));
  if (!amount) return;
  const own=live(ctx,actor);
  if (own && marker(own).hp) {
    if (busy.has(own)) stale();
    busy.add(own);
    try {return await debit(ctx,actor,own,parts,multiplier,amount,guard);}
    finally {busy.delete(own);}
  }
  const reactions=engines.get(ctx.game),tokens=ctx.canvas?.tokens?.placeables;
  if (!reactions || !ctx.game.combat?.started || !tokens) return;
  const targets=tokens.filter(t=>t.document.actor===actor);
  if (targets.length!==1 || !canSeeToken(targets[0])) return;
  const [target]=targets,choices=[];
  for (const t of tokens) {
    if (!t.document.actor?.classes?.wizard) continue;
    const offer=ally(ctx,t,target,reactions);
    if (offer && !busy.has(offer.item)) {choices.push(offer);busy.add(offer.item);}
  }
  if (!choices.length) return;
  try {
    guard();
    const answers=await reactions.askAll(choices);
    guard();
    for (const [i,{turn,item,hp}] of choices.entries()) if (answers[i]) {
      const next=ally(ctx,turn.source,target,reactions);
      if (target.document.actor!==actor || next?.turn.stamp!==turn.stamp || next.item!==item ||
          next.hp!==hp || next.details.item!==choices[i].details.item) continue;
      let paid;
      await reactions.spend(turn,async check=>{
        paid=await debit(ctx,turn.actor,item,parts,multiplier,amount,()=>{guard();check();});
      });
      return {...paid,projected:true};
    }
  } finally {for (const {item} of choices) busy.delete(item);}
}
