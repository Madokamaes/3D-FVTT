import { activeGM } from './combat-resources.js';
import { featurePool, levelOf, matchesCost, passive, spendPool } from './class-features.js';
import { sorceryOptions } from './class-magic.js';
import { modernRules } from './spell-activity.js';
import { evaluate } from './basic-attack-rolls.js';

const seek='seeking-spell',empower='empowered-spell';
const esc=s=>String(s).replace(/[&<>"'@\[]/g,c=>'&#'+c.charCodeAt(0)+';');
const stale=()=>{throw Error('超魔法的施法者、费用或骰面已变化，请 GM 核对');};
function choice(ctx,cast,key) {
  const {spell,turn}=cast,{actor}=turn;
  if (spell.item.type!=='spell' || spell.continuation || spell.cost.storage || spell.cost.copy || !cast.request ||
    !activeGM(ctx.game) || cast[key] || spell.overchannel || spell.when.zone || spell.blade ||
    spell.id==='chaos-bolt' || spell.sacrifice || !spell.damage) return;
  const item=passive(actor,key);
  if (!item) return;
  const modern=modernRules(ctx.game,item);
  if (levelOf(actor,'sorcerer')<(modern?2:3) && !passive(actor,'metamagic-adept')) return;
  const n=key===seek && !modern?2:1;
  const free=!spell.apotheosis && !cast.waivedMeta && sorceryOptions(turn,spell.worldModern).free;
  let pool;
  if (!free) {
    try {pool=featurePool(actor,['font-of-magic'],n);} catch {return;}
  }
  if (!matchesCost(item,pool,'free',{game:ctx.game})) return;
  const name=esc(turn.source.document.name);
  const price=free?'奥术化身 · 免费':n+' 术法点';
  return {price,name,async pay(guard){
    guard();
    if (!activeGM(ctx.game) || cast[key] || passive(actor,key)!==item || modernRules(ctx.game,item)!==modern ||
      !matchesCost(item,pool,'free',{game:ctx.game})) stale();
    if (free) {
      if (cast.waivedMeta || !sorceryOptions(turn,spell.worldModern).free) stale();
      cast.waivedMeta=true;
      const p=cast.riderPayment??={};
      p.techniques=[...new Set([...(p.techniques??turn.record?.techniques??[]),'arcane-apotheosis'])];
    } else await spendPool(actor,pool,guard);
    guard();
    cast[key]=true;
  }};
}

// Seeking Spell replaces the active d20 only. Do not repeat advantage,
// attack bonuses, expenditure, or other attack-level hooks.
export async function seekSpell(ctx,cast,result,ac,guard) {
  const opt=choice(ctx,cast,seek),dialog=globalThis.foundry?.applications?.api?.DialogV2;
  const old=result.attack,face=old.d20?.total;
  if (!opt || !dialog?.confirm || result.hit || !Number.isInteger(face) || face<1 || face>20 ||
    !ctx.offlineCombat && (!old.constructor.fromTerms || old.terms?.[0]!==old.d20)) return;
  guard();
  const yes=await dialog.confirm({window:{title:'追踪法术 · GM 确认'},defaultYes:false,rejectClose:false,
    content:'<p>'+opt.name+' 的法术攻击未命中。原骰 '+face+'。是否使用追踪法术并采用新骰面？</p>',
    yes:{label:opt.price+' · 重掷'},no:{label:'保留资源'}});
  guard();if (!yes) return;
  await opt.pay(guard);
  const crit=old.d20.options??old.options??{};
  const [die,...rest]=await evaluate((ctx.CONFIG??globalThis.CONFIG).Dice.D20Roll,'seeking',
    {rolls:[{parts:[],data:{},options:{fvtt3dInternal:true,criticalSuccess:crit.criticalSuccess??20,
      criticalFailure:crit.criticalFailure??1}}]});
  guard();
  const next=die.d20?.total;
  if (rest.length || !Number.isInteger(next) || next<1 || next>20 || next!==die.total ||
    die.hasAdvantage || die.hasDisadvantage) stale();
  const total=old.total+next-face;
  const attack=ctx.offlineCombat && !old.constructor.fromTerms?{...die,total}:
    old.constructor.fromTerms([die.d20,...old.terms.slice(1)],{...old.options,configured:true});
  if (!attack._evaluated || attack.total!==total || attack.d20.total!==next) stale();
  result.attack=attack;result.rolls.push(attack);
  result.hit=!attack.isFumble && next!==1 && (attack.isCritical || next===20 || total>=ac);
  result.critical=result.hit && (attack.isCritical || next===20);
  (result.notes??=[]).push('追踪法术 · '+opt.price+' · '+face+' → '+next);
}

function diceOf(rolls) {
  const dice=[];
  for (const roll of rolls) {
    if (!roll?.dice?.length || roll.terms?.some(term=>term.operator && term.operator!=='+')) continue;
    for (const die of roll.dice) {
      if (!roll.terms?.includes(die) || die.modifiers?.length || ![4,6,8,10,12,20].includes(die.faces) ||
        die.number!==die.results?.length || die.results.some(r=>!r.active || !Number.isInteger(r.result) ||
          r.result<1 || r.result>die.faces || r.discarded || r.exploded)) continue;
      for (const r of die.results) dice.push({roll,sides:die.faces,face:r.result});
    }
  }
  return dice;
}

// Keep the native chat rolls intact. Apply a signed difference to the
// corresponding damage component, before resistance or a successful save.
export async function empowerSpell(ctx,cast,rolls,guard) {
  const opt=choice(ctx,cast,empower),dialog=globalThis.foundry?.applications?.api?.DialogV2;
  const limit=Math.max(1,cast.turn.actor.system.abilities?.cha?.mod);
  if (!opt || !dialog?.prompt || !Number.isInteger(limit)) return;
  const list=diceOf(rolls);
  if (!list.length || list.length>60) return;
  guard();
  const picked=await dialog.prompt({window:{title:'强效法术 · GM 确认'},rejectClose:false,
    content:'<p>'+opt.name+' · 最多选择 '+limit+' 枚伤害骰重掷，采用新结果。不选择或超量时保留原骰与资源。</p>'+
      list.map((d,i)=>'<label><input type="checkbox" name="die'+i+'">d'+d.sides+' = '+d.face+'</label>').join(' '),
    ok:{label:opt.price+' · 重掷',callback:(_,b)=>list.filter((_,i)=>b.form.elements['die'+i].checked)}});
  guard();
  if (!Array.isArray(picked) || !picked.length || picked.length>limit) return;
  if (new Set(picked).size!==picked.length || picked.some(d=>!list.includes(d)) ||
    Math.max(1,cast.turn.actor.system.abilities?.cha?.mod)!==limit) stale();
  await opt.pay(guard);
  const extra=await evaluate((ctx.CONFIG??globalThis.CONFIG).Dice.DamageRoll,'damage',{
    rolls:picked.map(d=>({parts:['1d'+d.sides],data:{},options:{type:d.roll.options.type}})),
    critical:{allow:false},isCritical:false});
  guard();
  if (extra.length!==picked.length) stale();
  const changes=new Map(),labels=[];
  for (const [i,{roll,sides,face}] of picked.entries()) {
    const value=extra[i].total;
    if (!Number.isInteger(value) || value<1 || value>sides || extra[i].options.type!==roll.options.type) stale();
    changes.set(roll,(changes.get(roll)??0)+value-face);
    labels.push('d'+sides+' '+face+' → '+value);
  }
  cast.empowerResult={rolls:extra,label:'强效法术 · '+opt.price+' · '+labels.join('，')};
  return changes;
}
