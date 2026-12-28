import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { classSpell, dropTrait, featurePool, levelOf, matchesCost, nativeForm, passive, spendPool } from './class-features.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { combatRoll } from './combat-impact.js';
import { bonusDistribution, criticalFormula } from './basic-attack-rules.js';
import { modernRules } from './spell-activity.js';
import { resolveDamage, resolveSacrifice } from './spell-damage.js';

const key='overchannel';
const attacks=new Set(['scorching-ray','chromatic-orb','guiding-bolt','inflict-wounds','ray-of-sickness']);
const prepared=new WeakMap();
const ledger=actor=>[...actor.effects.values()].filter(e=>e.flags?.[ID]?.overchannel!=null);
function uses(actor,item,e) {
  const n=e.flags[ID].overchannel;
  if (Number.isSafeInteger(n) && n>0 && n<=100 && e.parent===actor && e.origin===item.uuid &&
    !e.transfer && !e.disabled && !e.isSuppressed && !e.changes?.length && !e.statuses?.size) return n;
}

// This printing uses a one-charge native counter for the free cast. Once
// spent, only our matching ledger can establish the next backlash amount.
function oldCounter(game,feature,prior) {
  const {uses:u,source,type,activities}=feature.system;
  if (source?.rules!=='2014' || source.custom!=='PHB pg. 118' || type?.value!=='class' ||
    activities?.size || feature.effects?.size!==1 || u?.max!==1 || u.spent!==Number(prior>0) ||
    u.value!==1-u.spent || u.recovery?.length!==1 || u.recovery[0].period!=='lr' ||
    u.recovery[0].type!=='recoverAll' || legacyActive(game) || legacyActive() || game?.modules?.get?.('dae')?.active) return false;
  const [e]=feature.effects.values();
  return e.transfer && !e.disabled && !isScripted(e) && !e.statuses?.size &&
    inertTag(JSON.stringify(e.changes?.map(c=>[c.key,c.mode,String(c.value)])))==='75dce412';
}
export function overchannel(game,actor,spell) {
  const {cost,item,when}=spell;
  if (!spell.damage || spell.attack && !attacks.has(spell.id) || spell.sacrifice || spell.heal || spell.blade || !when.initial ||
    when.zone || spell.continuation || spell.concentration || cost.storage || cost.copy || cost.intervention ||
    !Number.isInteger(cost.level) || cost.level<1 || cost.level>5 || levelOf(actor,'wizard')<14 ||
    !classSpell(item,'wizard') || nativeForm(actor)) return;
  const feature=passive(actor,key);
  if (!feature || feature.dependentOrigin?.active===false) return;
  const list=ledger(actor), prior=list.length?uses(actor,feature,list[0]):0;
  if (list.length>1 || prior==null || prior>=100) return;
  let pool;
  if (!matchesCost(feature,null,'free',{game})) {
    if (!oldCounter(game,feature,prior)) return;
    if (!prior) pool=featurePool(actor,[],1,feature);
  }
  const dice=prior?(prior+1)*cost.level:0;
  return {prior,feature,mark:list[0],pool,dice,modern:modernRules(game,feature),
    label:'超限导能 · '+(dice?'反噬 '+dice+'d12':'首次无反噬')};
}
function maxima(data,config,critical) {
  let changed=false;
  const values=data.rolls.map(r=>{
    let formula=config.Dice.BasicRoll.replaceFormulaData(r.parts.join(' + '),r.data??{});
    if (critical && r.options?.allowCritical!==false)
      formula=criticalFormula(formula,{...critical,...r.options?.critical});
    const dist=bonusDistribution(formula);
    if (!dist || /-\s*\d*d\d/i.test(formula)) throw Error('超限导能无法核对伤害公式，请用原生角色卡');
    if (dist.weights.length>1) changed=true;
    return String(dist.fixed+dist.weights.length-1);
  });
  if (!changed) throw Error('超限导能没有可取最大值的伤害骰');
  return values;
}
export function maximizeSpell(data,config,settings) {
  const normal=maxima(data,config);
  if (!settings) return data.rolls.forEach((r,i)=>{r.parts=[normal[i]];});
  const critical=maxima(data,config,{multiplyNumeric:settings.get('dnd5e','criticalDamageModifiers'),
    powerfulCritical:settings.get('dnd5e','criticalDamageMaxDice'),...data.critical});
  prepared.set(data,{normal,critical});
}
// Only the underlying spell's damage is maximized. Hit riders are appended
// afterwards and still receive their normal critical hit calculation.
export function maximizeAttack(data,critical) {
  const values=prepared.get(data)?.[critical?'critical':'normal'];
  if (!values || values.length!==data.rolls.length) throw Error('未确认超限导能攻击伤害');
  data.rolls.forEach((r,i)=>{
    r.parts=[values[i]];
    r.options={...r.options,isCritical:false,allowCritical:false};
  });
}

export async function recordOverchannel(ctx,cast,check) {
  const {spell,turn:{actor}}=cast, {prior,feature,mark}=spell.overchannel;
  check();
  const live=overchannel(ctx.game,actor,spell);
  if (live?.feature!==feature || live.prior!==prior || live.mark!==mark ||
    !!live.pool!==!!spell.overchannel.pool) throw Error('超限导能的长休次数已变化');
  if (live.pool) await spendPool(actor,live.pool,check);
  const n=prior+1,name='超限导能 · 长休后已用 '+n+' 次';
  let e=mark;
  if (e) await e.update({name,['flags.'+ID+'.overchannel']:n});
  else [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name,img:feature.img,origin:feature.uuid,
    transfer:false,disabled:false,statuses:[],changes:[],flags:{[ID]:{overchannel:n}}}]);
  check();
  if (!e || actor.effects.get(e.id)!==e || uses(actor,feature,e)!==n) throw Error('未确认超限导能次数，请 GM 核对');
  cast.overchannel={n};
}
export async function overchannelCost(ctx,cast,hooks,check) {
  const {actor}=cast.turn, {dice,modern}=cast.spell.overchannel;
  if (!dice) return;
  check();
  const roll=await combatRoll(ctx,dice+'d12','necrotic'),row={rolls:[roll],total:roll.total,
    damage:[{type:'necrotic',value:roll.total,properties:new Set(['mgc'])}]};
  check();
  cast.overchannel.cost=row;
  if (modern) await resolveSacrifice(ctx,hooks,actor,row,check);
  else await resolveDamage(ctx,hooks,actor,row,check,1,'overchannel');
}
export async function restOverchannel(actor,allowed) {
  const list=ledger(actor);
  if (list.length!==1) return;
  const feature=passive(actor,key);
  if (feature && uses(actor,feature,list[0]))
    await dropTrait(list[0],()=>{if (!allowed()) throw Error('请在角色卡核对超限导能次数');});
}
