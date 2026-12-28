import { gameRules } from './combat-rulings.js';
import { activeBuff } from './class-buffs.js';
import { dropTrait, featurePool, levelOf, matchesCost, passive, spendPool } from './class-features.js';
import { activeGM } from './combat-resources.js';
import { evaluate } from './basic-attack-rolls.js';

const busy=new WeakSet(), id='fortunes-favor';
const valid=n=>Number.isInteger(n) && n>=1 && n<=20;
const esc=s=>String(s).replace(/[&<>"'@\[]/g,c=>'&#'+c.charCodeAt(0)+';');
const fail=()=>{throw Error('命运宠儿的效果或掷骰结果未确认，请 GM 核对');};

async function extraDie(ctx,roll,kind,guard,invalid) {
  const critical=roll.d20.options??roll.options??{};
  const [die,...rest]=await evaluate((ctx.CONFIG??globalThis.CONFIG).Dice.D20Roll,kind,
    {rolls:[{parts:[],data:{},options:{fvtt3dInternal:true,criticalSuccess:critical.criticalSuccess??20,
      criticalFailure:critical.criticalFailure??1}}]});
  guard();
  if (rest.length || !valid(die?.d20?.total) || die.total!==die.d20.total || die.hasAdvantage || die.hasDisadvantage) invalid();
  return die;
}
function replaceRoll(ctx,roll,die,use,label,invalid) {
  const face=roll.d20.total,next=die.d20.total;
  const options={...roll.options,configured:true,fvtt3dDie:[roll.options?.fvtt3dDie,label].filter(Boolean).join(' · ')};
  const total=roll.total+(use?next-face:0);
  if (ctx.offlineCombat && !roll.constructor.fromTerms)
    return {...roll,...(use?die:{}),options,total,faces:[...roll.faces??[],next]};
  const result=roll.constructor.fromTerms([use?die.d20:roll.d20,...roll.terms.slice(1)],options);
  if (!result._evaluated || result.total!==total || result.d20.total!==(use?next:face)) invalid();
  return result;
}

// Magical Guidance requires a failed ability check with a known DC. The
// replacement is mandatory, even if the new die is lower.
export async function magicalGuidance(ctx,actor,roll,dc,check) {
  const key='magical-guidance',dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (!Number.isFinite(dc) || roll.total>=dc || !valid(roll.d20?.total) || !dialog?.confirm ||
    !activeGM(ctx.game) || levelOf(actor,'sorcerer')<5 || !ctx.offlineCombat &&
    (!roll.constructor.fromTerms || roll.terms?.[0]!==roll.d20)) return roll;
  const item=passive(actor,key);
  if (!item || busy.has(item) || item.dependentOrigin?.active===false) return roll;
  let pool;
  try {pool=featurePool(actor,['font-of-magic']);} catch {return roll;}
  if (!matchesCost(item,pool,'free',{game:ctx.game})) return roll;
  const invalid=()=>{throw Error('魔法指引的来源、消耗或骰面未确认，请 GM 核对');};
  const guard=()=>{
    check?.();
    if (!activeGM(ctx.game) || levelOf(actor,'sorcerer')<5 || passive(actor,key)!==item ||
      !matchesCost(item,pool,'free',{game:ctx.game})) invalid();
  };
  busy.add(item);
  try {
    guard();
    const yes=await dialog.confirm({window:{title:'魔法指引 · GM 确认'},defaultYes:false,rejectClose:false,
      content:'<p>'+esc(actor.name)+' 的属性检定未通过。原骰 '+roll.d20.total+'，总计 '+roll.total+'，难度 '+dc+
        '。是否消耗 1 术法点重掷 d20？必须采用新骰面。</p>',yes:{label:'重掷'},no:{label:'保留术法点'}});
    guard();if (!yes) return roll;
    await spendPool(actor,pool,guard);
    const die=await extraDie(ctx,roll,'guidance',guard,invalid);
    return replaceRoll(ctx,roll,die,true,'魔法指引 '+roll.d20.total+' → '+die.d20.total,invalid);
  } finally {busy.delete(item);}
}

export async function glibness(ctx,actor,ability,roll,check) {
  const face=roll.d20?.total,dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (ability!=='cha' || !valid(face) || face>=15 || !gameRules(ctx) && !dialog?.confirm) return roll;
  const r=activeBuff(ctx,actor,'glibness');
  if (!r || !ctx.offlineCombat && (!roll.constructor.fromTerms || roll.terms?.[0]!==roll.d20 ||
    !roll.d20.constructor.fromData || !roll.d20.toJSON)) return roll;
  check?.();
  const yes=gameRules(ctx) || await dialog.confirm({window:{title:'花言巧语 · GM 确认'},defaultYes:false,rejectClose:false,
    content:'<p>'+esc(actor.name)+' 的魅力检定 d20 为 '+face+'，是否将骰面替换为 15？</p>',
    yes:{label:'替换为 15'},no:{label:'保留原骰'}});
  check?.();
  if (!yes) return roll;
  const invalid=()=>{throw Error('花言巧语的原骰或效果已变化，请 GM 核对');};
  if (activeBuff(ctx,actor,r.id)!==r || roll.d20.total!==face) invalid();
  let die;
  if (ctx.offlineCombat && !roll.constructor.fromTerms) die={d20:{...roll.d20,total:15},total:15};
  else {
    const data=roll.d20.toJSON();
    const shown=data.results?.filter(v=>v.active && !v.discarded);
    if (shown?.length!==1 || shown[0].result!==face || data.faces!==20) invalid();
    die={d20:roll.d20.constructor.fromData({...data,number:1,modifiers:[],results:[{active:true,result:15}]})};
  }
  return replaceRoll(ctx,roll,die,true,'花言巧语 '+face+' → 15',invalid);
}

// Fortune's Favor replaces the primary die *after* advantage. A fresh
// native d20 keeps the other evaluated dice, modifiers and crit thresholds.
export async function fortune(ctx,actor,roll,check,kind) {
  const r=activeBuff(ctx,actor,id), dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (!r || busy.has(r.e) || !dialog?.confirm || !valid(roll.d20?.total) ||
    !ctx.offlineCombat && (!roll.constructor.fromTerms || roll.terms?.[0]!==roll.d20)) return roll;
  const face=roll.d20.total, guard=()=>{
    check?.();
    if (r.token.document.actor!==actor || ctx.canvas.tokens.get(r.token.id)!==r.token) fail();
  };
  const title='命运宠儿 · '+kind, name=esc(r.token.document.name);
  busy.add(r.e);
  try {
    guard();
    const spend=await dialog.confirm({window:{title},rejectClose:false,defaultYes:false,
      content:'<p>请核对 '+name+' 的选择。原骰为 '+face+'，是否消耗命运宠儿，再掷一颗 d20？</p>',
      yes:{label:'消耗并掷骰'},no:{label:'保留效果'}});
    guard();if (!spend) return roll;
    if (activeBuff(ctx,actor,id)!==r) fail();
    await dropTrait(r.e,guard);
    const die=await extraDie(ctx,roll,'fortune',guard,fail), next=die.d20.total;
    const use=next!==face && await dialog.confirm({window:{title},defaultYes:false,rejectClose:false,
      content:'<p>请核对 '+name+' 的选择。原骰 '+face+'，额外骰 '+next+'。</p>',
      yes:{label:'使用 '+next},no:{label:'保留 '+face}});
    guard();
    const label='命运宠儿 '+face+' 或 '+next+'，取 '+(use?next:face);
    return replaceRoll(ctx,roll,die,use,label,fail);
  } finally {busy.delete(r.e);}
}

export function attackFortune(ctx,actor,target) {
  if (!activeBuff(ctx,actor,id) && !activeBuff(ctx,target,id)) return;
  return async(roll,check)=>{
    const first=await fortune(ctx,actor,roll,check,'发动攻击');
    if (actor===target) return first;
    return fortune(ctx,target,first,check,'受到攻击');
  };
}
