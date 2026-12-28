import { activeGM, spellRestriction } from './combat-resources.js';
import { poseStamp } from './basic-attack.js';
import { freeHand } from './combat-loadout.js';
import { dropTrait, grantTrait, nativeForm, ongoing, trait } from './class-features.js';
import { inscription } from './class-storage.js';
import { readSpell, spellBlock } from './spell-activity.js';
import { planSpell, spellIntent } from './spell-targets.js';
import { castSpell } from './spell-runtime.js';

// The item stays on its original sheet, stowed. A pair of inert receipts
// records physical possession, never permission to operate the other Actor.
const lent='lent-storage',held='held-storage';
const transferable=new Set(['jump','longstrider','blur','see-invisibility','false-life','spider-climb',
  'levitate','lesser-restoration','enhance-ability','invisibility','protection-from-poison','cure-wounds','catapult']);
const eligible=s=>s && transferable.has(s.activity.item.system.identifier) &&
  (s.item.type!=='weapon' || !s.item.system.equipped);
const usable=(actor,combat)=>!nativeForm(actor) && !spellRestriction(actor,combat,'gaseous') && freeHand(actor);
const unique=(c,t)=>t && c.turns.filter(x=>x.actor===t.document.actor).length===1 &&
  c.turns.some(x=>x.actor===t.document.actor && x.tokenId===t.id);
const check=v=>{if (!v) throw Error('储法物品、持有人或交接凭据已变化，请 GM 核对');};
const text=s=>String(s).replace(/[&<>"'@\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
async function confirm(ctx,content) {
  if (!activeGM(ctx.game) || ctx.offlineCombat || await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'GM 核对储法物品'},content:'<p>'+content+'</p>',defaultYes:false,rejectClose:false})!==true)
    throw Error('未确认储法物品交接或使用，未扣除次数');
}

export function storageChoices(ctx,turn) {
  const {actor,combat,source}=turn,out=[];
  const pass=ongoing(actor,lent),carry=ongoing(actor,held);
  if (pass && trait(pass).combat===combat.id && trait(pass).source===source.id)
    out.push({key:'recover-storage',price:'free',target:'self',receipt:pass.id,storage:'recover',
      title:'收回储法物品',detail:'物品实际归还后由 GM 解除交接。本人使用前请重新装备。'});
  if (carry && trait(carry).combat===combat.id && trait(carry).target===source.id)
    out.push({key:'use-storage',price:'action',target:'any',receipt:carry.id,storage:'use',
      title:'释放储法物品 · '+String(trait(carry).label??'').slice(0,90),detail:'以你为起点选一个目标。使用制作者的施法属性，由你专注。',
      disabled:turn.action?'动作已用':!usable(actor,combat)?'需要一只空手及能够操作物品的形态':''});
  if (!pass && !carry) {
    const s=inscription(actor);
    if (s && transferable.has(s.activity.item.system.identifier)) out.push({
      key:'lend-storage',price:'free',target:'ally',range:5,storage:'lend',item:s.feature,
      title:'交付储法物品',detail:s.item.name+' · '+s.activity.item.name+' · 剩余 '+s.value+' 次，须 GM 确认实物交接',
      disabled:!eligible(s)?'请先在装备栏收起这件武器':turn.record?.techniques?.includes('lend-storage')?'本回合已交付':''});
  }
  return out;
}

export function planStorage(ctx,turn,action,request,target,user,verify) {
  const {actor,source,combat}=turn,recipient=target.document.actor;
  if (action.storage==='use') return {action,target,castStorage:async(env,guard)=>{
    guard();
    const carry=ongoing(actor,held),m=trait(carry);
    check(activeGM(ctx.game) && carry?.id===action.receipt && m.combat===combat.id && m.target===source.id);
    // Only the active GM can look up the giver. No item ID or fee supplied
    // by the borrower participates in the lookup.
    const giver=ctx.canvas.tokens.get(m.source),creator=giver?.document.actor;
    const pass=ongoing(creator,lent),p=trait(pass);
    check(creator && creator!==actor && pass && pass.id===m.pair && p.target===source.id && p.source===giver.id);
    const current=inscription(creator);
    const loan={creator,holder:actor,valid(s,e) {
      return activeGM(ctx.game) && combat===ctx.game.combat && e===pass && trait(e).combat===combat.id &&
        ctx.canvas.tokens.get(m.source)===giver && unique(combat,giver) && unique(combat,source) &&
        giver.document.actor===creator && source.document.actor===actor && usable(actor,combat) &&
        ongoing(actor,held)===carry && trait(carry).pair===pass.id && trait(carry).target===source.id &&
        eligible(s) && s.stamp===current.stamp && s.item===current.item && s.feature===current.feature &&
        pass.origin===s.feature.uuid && s.version===p.version && s.version===m.version;
    }};
    const borrow=(live,t)=>{
      const s=inscription(creator);
      check(live.game===ctx.game && t.actor===actor && t.source===source && eligible(s) && loan.valid(s,pass));
      const spell=readSpell(live,{...t,actor:creator},s.activity,'class-storage',undefined,undefined,loan);
      check(spell.cost.loan===loan && spell.shape.kind==='token' && !spell.when.zone && !spell.continuation);
      return spell;
    };
    const spell=borrow(ctx,turn),reason=spellBlock(ctx,turn,spell);
    if (reason) throw Error(reason);
    const plan=planSpell(ctx,turn,spell,{target:target.id},{execute:true,user});
    if (plan.reason) throw Error(plan.reason);
    check(plan.targets.length===1 && plan.targets[0].token===target);
    const intent={...spellIntent(turn,plan),user:user.id,rollMode:'gmroll'};
    await confirm(ctx,text(source.document.name)+' 确实持有 '+text(giver.document.name)+' 的 '+text(current.item.name)+
      '，向 '+text(target.document.name)+' 释放 '+text(spell.item.name)+'？剩余 '+current.value+' 次。'+
      (spell.replace?'会结束持有人现有的专注。':''));
    guard();verify();
    check(target.document.actor===recipient && poseStamp(target)===request.position);
    return castSpell(user,intent,env,borrow);
  }};
  if (action.storage==='recover') {
    const pass=ongoing(actor,lent),m=trait(pass);
    const ready=()=>check(pass && pass.id===action.receipt && m.combat===combat.id && m.source===source.id &&
      ongoing(actor,lent)===pass && trait(pass).target===m.target);
    return {action,target,async beforeReserve(){
      ready();
      await confirm(ctx,'确认储法物品已经实际归还？此操作只解除交接，不移动角色或更改装备。');
      return ready;
    },async run(env,guard){
      const carry=ongoing(ctx.canvas.tokens.get(m.target)?.document.actor,held);
      if (carry && trait(carry).pair===pass.id && trait(carry).source===source.id && trait(carry).combat===combat.id)
        await dropTrait(carry,guard);
      await dropTrait(pass,guard);
      return {hits:[],audit:['已收回，原物品装备状态不变']};
    }};
  }
  if (target===source || actor===recipient) throw Error('请指定接收物品的同伴');
  const s=inscription(actor);
  const ready=()=>{
    verify();
    check(eligible(s) && s.feature===action.item && inscription(actor)?.stamp===s.stamp &&
      ctx.canvas.tokens.get(target.id)===target && target.document.actor===recipient && poseStamp(target)===request.position &&
      unique(combat,source) && unique(combat,target) && !ongoing(actor,lent) && !ongoing(recipient,held) &&
      !ongoing(recipient,lent) && usable(recipient,combat));
  };
  return {action,target,patch:{techniques:[...(turn.record?.techniques??[]),'lend-storage']},async beforeReserve(){
    ready();
    await confirm(ctx,text(source.document.name)+' 将 '+text(s.item.name)+' 交给 '+text(target.document.name)+
      '，允许其使用 '+text(s.activity.item.name)+' 的剩余 '+s.value+' 次？请核对双方意愿、空手与物件互动。');
    return ready;
  },async run(env,guard){
    const data={target:target.id,endAt:target.id,version:s.version};
    const pass=await grantTrait(turn,actor,lent,'已交付储法物品',{item:s.feature,rounds:10000,data},guard);
    await grantTrait(turn,recipient,held,'携带储法物品',{rounds:10000,data:{...data,pair:pass.id,label:s.activity.item.name}},guard);
    return {hits:[],audit:['已交付 '+s.item.name+'，由制作者原卡记录剩余次数']};
  }};
}
