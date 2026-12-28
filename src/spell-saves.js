import { withPortent } from './class-portent.js';
import { savePenalties, withSavePenalty } from './abilities/next-roll.js';
import { bonusDistribution, d20Chance, incapacitated } from './basic-attack-rules.js';
import { rescueSave } from './class-inspiration.js';
import { addDieBoon } from './class-die-boons.js';
import { fortune } from './class-fortune.js';
import { activeBuff } from './class-buffs.js';
import { barbsTest } from './combat-reaction-spells.js';
import { abilities } from './spell-activity.js';
import { passive } from './class-features.js';
import { d20Conditions, singleD20, strengthFloor, testConfig, testLabel } from './combat-tests.js';
import { legendarySave } from './monster-rules.js';
import { saveAura } from './class-auras.js';
import { artificerCover } from './class-artificer-martial.js';

export { singleD20 };

// A saving throw has no automatic 1/20. Evaluate additive bonus dice exactly,
// including their shared value after picking the better/worse d20.
export function failureChance({ dc, formula, mode, lucky, automatic }) {
  if (automatic) return 1;
  const dist = typeof formula === 'string' && bonusDistribution(formula);
  if (!dist || !Number.isFinite(dc)) return null;
  return dist.weights.reduce((sum, weight, i) => {
    const n = Math.max(0, Math.min(20, Math.ceil(dc - dist.fixed - i) - 1));
    return sum+weight*(1-d20Chance((20-n)/20,mode,lucky));
  },0);
}

export function savePlan(actor, spell, terrain, config, aura=0, game=globalThis.game) {
  const { ability, dc, onSave } = spell.save;
  const a = actor.system.abilities?.[ability], status = actor.statuses;
  if (!a) throw Error('目标缺少豁免属性');
  const dex = ability === 'dex', rule = a.save?.roll ?? {};
  const test={kind:'save',ability,magical:spell.item?.type==='spell' || spell.magical===true,
    againstStates:spell.statuses?.map(s=>s.status),
    repeatEffects:spell.repeatEffects,damageRepeat:spell.damageRepeat,fighting:spell.fighting,
    againstPoison:spell.id==='stinking-cloud' || spell.statuses?.some(s=>s.status==='poisoned'),
    turnUndead:!!spell.turnUndead,heightened:!!spell.heightenedSave,discerned:spell.discerned?.has(actor)===true};
  if (spell.item) Object.defineProperty(test,'oathItem',{value:spell.item});
  if (spell.oathDisadvantage===true) test.oathDisadvantage=true;
  const {advantage,disadvantage,automatic,mode,circle,artifice=0}=d20Conditions({game,CONFIG:config},actor,test);
  // dnd5e already includes the actor's AC cover in a Dex save.
  const native = dex ? actor.system.attributes.ac?.cover ?? 0 : 0;
  const ignoresCover = spell.id === 'sacred-flame';
  const shield=dex && activeBuff({game},actor,'fizbans-platinum-shield');
  const cover = dex ? ignoresCover ? 0 : Math.max(terrain,native,shield?2:0) : 0;
  const extra = cover - native;
  const evasion = dex && onSave === 'half' && (!!shield || !incapacitated(status) && !!passive(actor,'evasion'));
  const lucky = actor.getFlag?.('dnd5e','halflingLucky') === true;
  let formula;
  if (!rule.max && !rule.min) {
    if (Number.isFinite(a.mod) && a.saveProf && actor.getRollData && config?.Dice?.BasicRoll?.replaceFormulaData) {
      const parts = [a.mod, a.saveProf.hasProficiency ? a.saveProf.term : 0, a.bonuses?.save || 0,
        actor.system.bonuses?.abilities?.save || 0,cover+aura+artifice].map(String);
      const data = actor.getRollData({deterministic:true});
      actor.addRollExhaustion?.(parts,data);
      formula = config.Dice.BasicRoll.replaceFormulaData(parts.join('+'),data);
    } else if (Number.isFinite(a.save?.value)) formula = String(a.save.value + extra + aura+artifice);
  }
  if (formula && !automatic && savePenalties(actor,game?.combat).length) formula+=' - 1d4';
  return { ability,dc,onSave,test,automatic,advantage:!!advantage.length,disadvantage:!!disadvantage.length,
    mode,extra,cover,evasion,ignoresCover,circle:!!circle && onSave==='half',chance:failureChance({dc,formula,mode,lucky,automatic}) };
}

export async function rollSave(actor, plan, ctx, check, {allowReview=false}={}) {
  if (plan.ability==='dex' && !plan.ignoresCover && plan.cover<2) {
    const tokens=ctx.canvas?.tokens?.placeables?.filter(t=>t.document.actor===actor);
    if (tokens?.length===1 && artificerCover(ctx,tokens[0])) Object.assign(plan,{extra:plan.extra+2-plan.cover,cover:2});
  }
  const conditions=d20Conditions(ctx,actor,plan.test??{kind:'save',ability:plan.ability});
  if (plan.onSave==='half') plan.circle=!!conditions.circle;
  if (conditions.automatic) return legendarySave(ctx,actor,plan,{ success:false, label:abilities[plan.ability] + '豁免自动失败' },check);
  // Supply the extra cover as an additive part, not a replacement for the
  // ability, proficiency, exhaustion, effects or native cover term.
  const aura=saveAura(ctx,actor);
  const penalty=withSavePenalty(actor,ctx,check);
  const test=async n=>singleD20(await actor.rollSavingThrow({
    ability:plan.ability, target:plan.dc, ...penalty.config(testConfig(ctx,conditions,plan.extra+aura+n))
  },{configure:false},{create:false,rollMode:'selfroll'}));
  const run=async (n,initial=false)=>{
    const roll=initial?await withPortent(ctx,actor,'save',check,()=>test(n)):await test(n);
    return strengthFloor(ctx,actor,await fortune(ctx,actor,roll,check,'豁免'),plan.ability,true);
  };
  let first;
  try { first=await run(0,true); }
  catch (error) {
    if (!allowReview) throw error;
    check();
    return {needsReview:true,label:abilities[plan.ability]+'豁免 DC '+plan.dc+' 未取得结果，请 GM 核对'};
  }
  await penalty.consume();
  await conditions.silver?.(check);
  first=await addDieBoon(ctx,actor,first,{kind:'save',dc:plan.dc,check});
  const result=await rescueSave(ctx,actor,first,plan.dc,check,run);
  const {bonus,kind,original}=result;
  const roll=strengthFloor(ctx,actor,await barbsTest(ctx,actor,result.roll,bonus,plan.dc,check),plan.ability,true);
  const total=roll.total+(bonus?.total??0), success=total>=plan.dc;
  const label = [abilities[plan.ability],testLabel(roll,conditions),penalty.label,
    plan.cover ? '掩护 +' + plan.cover : '', aura && '守护灵光 +'+aura,
    original && '初次 '+original.total+' · '+kind, bonus && kind+' +'+bonus.total,
    total + ' / DC ' + plan.dc, success ? '成功' : '失败'].filter(Boolean).join(' ');
  return legendarySave(ctx,actor,plan,{roll,bonus,original,success,label},check);
}

// Native save rolls for independent Actors can run together. Keep a small
// bound and drain the batch even on cancellation. Never overlap two writes
// against the same Actor, nor race HP updates with concentration checks.
export async function groupedSaves(entries,roll,{serial=false}={}) {
  const saves=new Map(), size=!serial && new Set(entries.map(e=>e.actor)).size===entries.length?4:1;
  for (let start=0;start<entries.length;start+=size) {
    const batch=entries.slice(start,start+size);
    const results=await Promise.allSettled(batch.map(async e=>roll(e)));
    const failed=results.find(r=>r.status==='rejected');
    if (failed) throw failed.reason;
    for (const [i,r] of results.entries()) saves.set(batch[i],r.value);
  }
  return saves;
}

export function saveMultiplier(plan, success) {
  if (!plan) return 1;
  if (plan.evasion) return success ? 0 : .5;
  if (success && plan.circle && plan.onSave==='half') return 0;
  return success ? { none:0, half:.5, full:1 }[plan.onSave] : 1;
}
