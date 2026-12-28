import { plantSave } from './class-land-stride.js';
import { wizardCard,abjurationBonus } from './class-wizard-school.js';
import { withPortent } from './class-portent.js';
import { luckyCheck } from './class-stroke-luck.js';
import { curseOn } from './abilities/next-roll.js';
import { artificeBonus, flashBonus } from './class-artifice.js';
import { spellRestriction } from './combat-resources.js';
import { ailment,illnessName } from './abilities/endurance.js';
import { martialFeature } from './class-martial.js';
import { armament } from './armament-state.js';
import { collisionTest, combatSight, fearSources, obscured } from './basic-attack.js';
import { pointFear } from './abilities/directed-motion.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { addDieBoon } from './class-die-boons.js';
import { fortune, magicalGuidance, glibness } from './class-fortune.js';
import { stealthVeil } from './class-preparations.js';
import { hearsCountercharm } from './class-auras.js';
import { oathSave } from './class-oath-rules.js';
import { abilityAdvantage } from './class-enhance-ability.js';
import { dodging, levelOf, ongoing, passive, trait, umbralSight } from './class-features.js';
import { activeProtection } from './spell-protection.js';
import { hasteState } from './class-haste.js';
import { beaconOn } from './class-beacon.js';
import { longBuffTests } from './class-long-buffs.js';
import { barbsBoon,barbsTest } from './combat-reaction-spells.js';
import { buffTests } from './class-buffs.js';
import { wardSave } from './class-ward-auras.js';
import { fortressOn, repeatProtection } from './class-personal-wards.js';

// Use dnd5e's prepared equipment proficiency. The fallback mirrors the
// system for a raw character sheet, including individual armor training.
const armorTypes={light:'lgt',medium:'med',heavy:'hvy',shield:'shl'};
export function untrainedArmor(ctx,actor,ability,kind) {
  if (actor?.type!=='character' || kind!=='spell' && !['str','dex'].includes(ability)) return;
  const prof=actor.system.traits?.armorProf?.value;
  if (armament(ctx.game,actor,'tensers-transformation')) return;
  for (const i of actor.items?.values?.()??[]) {
    const s=i.system, type=s?.type?.value;
    if (i.type!=='equipment' || !s.equipped || !Object.hasOwn(armorTypes,type) ||
      type==='shield' && ctx.game?.settings?.get?.('dnd5e','rulesVersion')!=='legacy') continue;
    const multiplier=s.proficiencyMultiplier??s.proficient;
    if (multiplier===0 || multiplier==null && prof?.has && !prof.has(armorTypes[type]) && !prof.has(s.type.baseItem))
      return kind==='spell'?'装备未受训的护甲时不能施法':type==='shield'?'未受训的盾牌':'未受训的护甲';
  }
}

// dnd5e 5.2 stores the final mode and sometimes the underlying counts.
// A prepared zero can mean both signs are present. Keep them both so a
// third source cannot accidentally give the roll advantage again.
function nativeModes(list,adv,dis) {
  let blockAdv=false,blockDis=false,override=null;
  for (const [r,label] of list) {
    if (!r) continue;
    const counts=r.modeCounts;
    if (counts?.override!=null) override=counts.override;
    blockAdv ||= !!counts?.advantages?.suppressed;
    blockDis ||= !!counts?.disadvantages?.suppressed;
    const cancelled=r.mode===0 && counts?.override==null &&
      (counts?.advantages?.count>0 && !counts.advantages.suppressed ||
       counts?.disadvantages?.count>0 && !counts.disadvantages.suppressed);
    if (r.mode===1 || cancelled) adv.push(label);
    if (r.mode===-1 || cancelled) dis.push(label);
  }
  return {adv:blockAdv || override!=null && override!==1,dis:blockDis || override!=null && override!==-1};
}

function seesFear(ctx,actor,source) {
  const {scene,tokens}=ctx?.canvas??{}, combat=ctx?.game?.combat;
  if (!scene || !tokens?.get || !combat?.started || !actor.statuses?.has('frightened') || actor.statuses.has('blinded')) return false;
  if (!source) {
    const copies=tokens.placeables?.filter(t=>!t.isPreview && t.document.actor===actor && t.document.parent===scene);
    if (copies?.length!==1) return false;
    source=copies[0];
  }
  if (source.document?.actor!==actor || source.document.parent!==scene || tokens.get(source.id)!==source) return false;
  try {
    return pointFear(ctx,{actor,source,scene,combat}) || fearSources(ctx,{actor,source,scene,combat}).some(t=>{
      if (t.isPreview || t.document.hidden || t.document.isSecret) return false;
      const gap=measureAttackDistance({actionType:'rsak'},source,t,scene);
      return gap && !unseen(combatSight(t.document.actor,combat,source,ctx.game,gap.distance*feet(scene.grid.units))) &&
        !obscured(scene,gap.origin,actor.statuses) && !obscured(scene,gap.dest,t.document.actor?.statuses) &&
        !umbralSight(ctx,t,source,gap.distance*feet(scene.grid.units)) &&
        attackCover(gap,scene.grid,collisionTest(ctx))!==Infinity;
    });
  } catch { return false; } // A sheet roll can happen without a ready Levels scene.
}

// No target lookup for saves, no inspection of arbitrary effect scripts,
// and no arithmetic modifiers here. dnd5e supplies proficiency, the modern
// exhaustion penalty and the concentration ability's actual bonus.
export function d20Conditions(ctx,actor,{kind,ability,skill,tool,magical,turnUndead,heightened,extended,source,oathItem,oathDisadvantage,damage=false,
  damageRepeat,fighting,againstPoison,ensnaringLarge,againstStates,repeatEffects,caught,discerned}={}) {
  const system=actor?.system??{}, attr=system.attributes??{}, status=actor?.statuses;
  const active=k=>!!status?.has(k) && !system.traits?.ci?.value?.has(k);
  const adv=[],dis=[], save=kind==='save' || kind==='concentration', init=kind==='initiative';
  const check=kind==='check' || kind==='skill' || kind==='tool' || init;
  const config=(ctx?.CONFIG??globalThis.CONFIG)?.DND5E;
  const legacy=ctx?.game?.settings?.get?.('dnd5e','rulesVersion')==='legacy';
  const primary=kind==='skill'?system.skills?.[skill]:kind==='tool'?system.tools?.[tool]:null;
  if (kind==='concentration') ability??=(system.abilities?.[attr.concentration?.ability] && attr.concentration.ability)
    || config?.defaultAbilities?.concentration || 'con';
  if (init) ability??=attr.init?.ability || config?.defaultAbilities?.initiative || 'dex';
  longBuffTests(ctx,actor,kind,ability,adv);
  if (kind==='save') {
    oathSave(ctx,actor,oathItem,adv,dis);
    if (plantSave(actor,oathItem,againstStates)) adv.push('大地行者');
    if (oathItem?.type==='spell' && wizardCard(actor,'resistance')) adv.push('法术抗性');
    if (oathDisadvantage) dis.push('破胆斥喝');
  }
  if (save && discerned) adv.push('已识破幻影巨龙');
  if (kind==='save' && againstStates?.some(s=>s==='charmed' || s==='frightened') &&
    hearsCountercharm(ctx,actor)) adv.push('反迷惑');
  if ((init || skill==='prc') && spellRestriction(actor,ctx.game?.combat,'coinDistraction'))
    dis.push('吉姆的闪光钱币');
  const silver=(save || kind==='check' || kind==='skill') && barbsBoon(ctx?.game,actor,adv,ctx?.nativeRoll);
  if ((save || check || kind==='death') && spellRestriction(actor,ctx.game?.combat,'aged')) dis.push('时光蹂躏');
  if (check && spellRestriction(actor,ctx.game?.combat,'seared')) dis.push('灼热金属');
  if (check && spellRestriction(actor,ctx.game?.combat,'sickened')) dis.push('摄心目光 · 患病');
  if ((check || save && ability!=='con' || kind==='death') && spellRestriction(actor,ctx.game?.combat,'pain')) dis.push('律令痛苦');
  if (save && ability==='dex' && spellRestriction(actor,ctx.game?.combat,'dancing')) dis.push('奥图迷舞');
  if (skill==='prc' && spellRestriction(actor,ctx.game?.combat,'distracted')) {
    const selected=[...ctx.game.user.targets??[]];
    if (selected.length && selected.every(t=>!spellRestriction(actor,ctx.game.combat,'distracted',t.id)))
      dis.push('注目术 · 察觉其他目标');
  }
  if (save && ability==='con' && armament(ctx?.game,actor,'guardian-of-nature')?.m.form==='tree') adv.push('战争巨树');
  if (kind==='skill') ability??=primary?.ability || config?.skills?.[skill]?.ability || ({ath:'str',acr:'dex',ste:'dex'})[skill];
  if (kind==='tool') ability??=primary?.ability || config?.tools?.[tool]?.ability;
  buffTests(ctx,actor,kind,ability,adv,dis);
  if ((save || check) && ability && curseOn(actor,ctx.game?.combat,ability)) dis.push('降咒');
  const sick=ability && (check || save && ability!=='cha') && ailment(actor,ability);
  if (sick) dis.push(illnessName(sick));
  const stat=system.abilities?.[ability];
  const native=[];
  if (check) native.push([stat?.check?.roll,'原生属性检定']);
  if (save) native.push([stat?.save?.roll,'原生属性豁免']);
  if (primary) native.push([primary.roll,kind==='skill'?'原生技能':'原生工具']);
  if (kind==='death') native.push([attr.death?.roll,'原生死亡豁免']);
  if (init) native.push([attr.init?.roll,'原生先攻']);
  const blocked=nativeModes(native,adv,dis);
  if (caught && skill==='ath' && ability==='str') dis.push('困在漩涡');
  if ((init || skill==='ath' && ability==='str') && martialFeature(actor,'remarkable-athlete','fighter',3,ctx?.game,true))
    adv.push('卓越运动员');
  if (kind==='death' && martialFeature(actor,'survivor','fighter',18,ctx?.game,true)) adv.push('生还者');
  if (save && ctx.game?.combat && trait(ongoing(actor,'stagger-save'))?.combat===ctx.game.combat.id)
    dis.push('猛力打击 · 踉跄');
  const armor=(save || check) && untrainedArmor(ctx,actor,ability,kind);
  if (armor) dis.push(armor);
  const automatic=save && ['str','dex'].includes(ability) &&
    ['paralyzed','petrified','stunned','unconscious'].some(active);
  if (check) {
    if ([...actor.effects?.values?.()??[]].some(e=>!e.disabled && !e.isSuppressed &&
      e.flags?.[ID]?.spellCondition?.staggeringSmite && e.flags[ID].spellCondition.combat===ctx.game?.combat?.id))
      dis.push('惊惧斩');
    const boost=abilityAdvantage(ctx,actor,source,ability);
    if (boost) adv.push(boost);
    if (active('poisoned')) dis.push('中毒');
    if (active('frightened') && seesFear(ctx,actor,source)) dis.push('恐慌来源在视线内');
    if (ability && trait(ongoing(actor,'hex'))?.ability===ability) dis.push('脆弱诅咒');
    if (kind==='skill' && skill==='ste' && [...actor.items?.values?.()??[]].some(i=>i.type==='equipment' &&
      i.system.equipped && ['light','medium','heavy'].includes(i.system.type?.value) &&
      i.system.properties?.has('stealthDisadvantage'))) dis.push('盔甲妨碍隐匿');
    const proficient=s=>s?.prof?.hasProficiency ?? s?.value>=1;
    if (primary && skill && tool && proficient(system.skills?.[skill]) && proficient(system.tools?.[tool]))
      adv.push('技能和工具均熟练');
    if (init && levelOf(actor,'barbarian')>=7 && passive(actor,'feral-instinct')) adv.push('野性本能');
    if (init && !legacy) {
      if (active('invisible')) adv.push('隐形');
      if (active('surprised')) dis.push('突袭');
      if (incapacitated(status)) dis.push('失能');
    }
  }
  if ((save || check) && ability==='str' && ongoing(actor,'rage')) adv.push('狂暴');
  if (kind==='save' && ability==='str' && ensnaringLarge) adv.push('大型及以上抗拒诱捕打击');
  if ((kind==='death' || save && ability==='wis') && beaconOn(ctx,actor,source)) adv.push('希望信标');
  const circle=kind==='save' && wardSave(ctx,actor,magical,againstStates,adv);
  if (legacy && !system.traits?.ci?.value?.has('exhaustion') &&
    (check && attr.exhaustion>=1 || (save || kind==='death') && attr.exhaustion>=3)) dis.push('旧版力竭');
  if (save) {
    if (['int','wis','cha'].includes(ability) && fortressOn(ctx,actor,source)) adv.push('智能壁垒');
    if (repeatEffects && repeatProtection(ctx,actor,repeatEffects)) adv.push('防护善恶');
    if (againstPoison && activeProtection(actor,'protection-from-poison',ctx.game)) adv.push('防护毒素');
    if (ability==='dex') {
      if (hasteState(ctx?.game?.combat,actor,source?.id,ctx?.game)==='haste') adv.push('加速术');
      if (dodging(actor)) adv.push('闪避');
      const danger=passive(actor,'danger-sense');
      const year=String(danger?.system.source?.rules??'');
      if (danger && !incapacitated(status) && (year==='2024' || year!=='2014' && !legacy ||
        !active('blinded') && !active('deafened'))) adv.push('险境感知');
      if (active('restrained')) dis.push('束缚');
    }
    if (damageRepeat?.advantage) adv.push(damageRepeat.label+' · 受伤复判');
    if (fighting) adv.push('正在与施法者一方交战');
    if (magical && passive(actor,'magic-resistance')) adv.push('魔法抗性');
    if (turnUndead && passive(actor,'turn-resistance')) adv.push('驱散抗性');
    if (heightened) dis.push('法术附加劣势');
    if (kind==='concentration' && ability==='con') {
      const current=actor.concentration;
      const focus=[...current?.effects??[]].filter(e=>!e.disabled && !e.isSuppressed);
      if (extended ?? (focus.length>0 && focus.every(e=>e.flags?.[ID]?.concentration?.extended===true)))
        adv.push('延效法术');
      const caster=passive(actor,'war-caster'), mind=passive(actor,'eldritch-mind');
      const modern=i=>i.system.source?.rules==='2024' || !legacy && i.system.source?.rules!=='2014';
      // 2014 only applies to spells. Other concentration, such as Favored
      // Foe, does not qualify. A transformed actor may lack the source Item.
      const spells=(caster || mind) && focus.length && focus.every(e=>
        [...current.items??actor.items.values()].some(i=>i.type==='spell' &&
          (i.uuid && i.uuid===e.origin || i.id && i.id===e.flags?.dnd5e?.item?.id)));
      if (caster && (modern(caster) || damage && spells)) adv.push('战地施法者');
      if (mind && (modern(mind) || spells)) adv.push('魔能心智');
    }
  }
  const advantage=blocked.adv?[]:adv,disadvantage=blocked.dis?[]:dis;
  // Concentration and its underlying save are nested rolls, not a
  // combineFields operation. Their prepared signs are ORed by mergeOptions.
  if (kind==='concentration') nativeModes([[attr.concentration?.roll,'原生专注']],advantage,disadvantage);
  const artifice=artificeBonus(actor,kind,primary);
  const stealth=kind==='skill' && skill==='ste' && (ability??primary?.ability)==='dex' && stealthVeil(ctx,actor);
  return {advantage,disadvantage,mode:Number(!!advantage.length)-Number(!!disadvantage.length),automatic,
    ...(stealth?{stealth:10}:{}),
    ...(silver?{silver}:{}),
    ...(artifice?{artifice,artificeLabel:kind==='tool'?'工具专精':'奇械之魂'}:{}),
    ...(circle?{circle:true}:{})};
}

// Internal rolls bypass the dialog and never create a second chat card.
// Keep the old fast-forward hint isolated to installations that use Midi.
export function testConfig(ctx,conditions,bonus=0) {
  bonus+=conditions.artifice??0;
  bonus+=conditions.stealth??0;
  return {rolls:[{parts:bonus?[String(bonus)]:[],options:{fvtt3dInternal:true,advantage:!!conditions.advantage.length,
    disadvantage:!!conditions.disadvantage.length}}],
    ...(ctx?.game?.modules?.get?.('midi-qol')?.active?{midiOptions:{fastForward:true}}:{})};
}
export function testLabel(roll,conditions) {
  const opts=roll.options??{};
  const plus=opts.advantage??conditions?.advantage.length,minus=opts.disadvantage??conditions?.disadvantage.length;
  const mode=opts.advantageMode ?? Number(!!plus)-Number(!!minus);
  const text=mode>0?'优势':mode<0?'劣势':plus && minus?'优劣抵消':'';
  return [text,conditions?.artifice && conditions.artificeLabel+' +'+conditions.artifice,opts.fvtt3dDie].filter(Boolean).join(' · ');
}
export async function rollCheck(ctx,actor,{ability,skill,source,target,check,caught,abjuration,camouflage}) {
  const conditions=d20Conditions(ctx,actor,{kind:skill?'skill':'check',ability,skill,source,caught});
  const bonus=abjurationBonus(actor,ability,abjuration);
  const config={...testConfig(ctx,conditions,bonus+(camouflage && skill==='ste' && ability==='dex'?10:0)),...(ability?{ability}:{}),...(target!=null?{target}:{})};
  const dialog={configure:false}, message={create:false,rollMode:'selfroll'};
  const roll=await withPortent(ctx,actor,'check',check,async()=>
    singleD20(await (skill?actor.rollSkill({...config,skill},dialog,message):actor.rollAbilityCheck(config,dialog,message))));
  if (bonus && roll.options) roll.options.fvtt3dDie=[roll.options.fvtt3dDie,'精通防护 +'+bonus].filter(Boolean).join(' · ');
  const chosen=await fortune(ctx,actor,roll,check,'属性检定');
  await conditions.silver?.(check??(()=>{}));
  const adjusted=await glibness(ctx,actor,ability??actor.system.skills?.[skill]?.ability,chosen,check);
  const result=await addDieBoon(ctx,actor,adjusted,{kind:'check',dc:target,source,check});
  const final=strengthFloor(ctx,actor,result,ability??actor.system.skills?.[skill]?.ability,false);
  if (!ctx.offlineCombat && (!final.constructor.fromTerms || !globalThis.foundry?.dice?.terms)) return final;
  const flash=await flashBonus(ctx,actor,final,target,check);
  const passed=flash?raiseTotal(ctx,final,final.total+flash,'灵光一闪 +'+flash):final;
  const guided=final===result?await magicalGuidance(ctx,actor,passed,target,check):passed;
  const checked=strengthFloor(ctx,actor,await barbsTest(ctx,actor,guided,null,target,check),ability??actor.system.skills?.[skill]?.ability,false);
  return luckyCheck(ctx,actor,checked,target,check);
}
// Preserve the actual d20 and all native terms. An already high result
// needs no correction. This is a floor on the total, not a minimum die.
export function strengthFloor(ctx,actor,roll,ability,save) {
  if (ability!=='str' || !martialFeature(actor,'indomitable-might','barbarian',18,ctx.game,save?true:null)) return roll;
  const score=actor.system.abilities.str?.value;
  if (!Number.isSafeInteger(score) || score>30 || !(score>roll.total)) return roll;
  return raiseTotal(ctx,roll,score,'不屈力量 '+score);
}
function raiseTotal(ctx,roll,score,label) {
  const options={...roll.options,configured:true,fvtt3dDie:[roll.options?.fvtt3dDie,label].filter(Boolean).join(' · ')};
  if (ctx.offlineCombat && !roll.constructor.fromTerms) return {...roll,total:score,options};
  if (!roll.constructor.fromTerms || !globalThis.foundry?.dice?.terms) return roll;
  const {OperatorTerm,NumericTerm}=globalThis.foundry.dice.terms;
  const result=roll.constructor.fromTerms([...roll.terms,new OperatorTerm({operator:'+'}),
    new NumericTerm({number:score-roll.total})],options);
  return result._evaluated && result.total===score?result:roll;
}
export function singleD20(rolls) {
  const roll=Array.isArray(rolls) && rolls.length===1?rolls[0]:rolls;
  if (!Number.isFinite(roll?.total) || roll._evaluated===false) throw Error('未收到唯一的原生检定结果');
  return roll;
}
