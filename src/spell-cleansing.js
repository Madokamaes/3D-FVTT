import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted } from './class-features.js';
import { inspire } from './class-inspiration.js';
import { conditionOf, conditionSource, concentrationOf, effectsOf } from './spell-effects.js';
import { rollCheck, testLabel } from './combat-tests.js';
import { magicalSleep } from './spell-sleep.js';
import { curableIllness,illnessName,maturePetrification } from './abilities/endurance.js';
import { hexSource } from './class-marks.js';
import { endFocus } from './spell-damage.js';

// The selector contains public rule names only. A client never supplies
// an ActiveEffect id, level, DC or a list of documents for the GM to delete.
export const remedies=new Map([
  ['paralyzed',['麻痹',87]],['blinded',['目盲',52]],['poisoned',['中毒',40]],['deafened',['耳聋',9]],
  ['disease',['疾病',58]]
]);
const major=new Map([['charmed',['魅惑',65]],['petrified',['石化',95]],['curse',['诅咒',62]],
  ['maxHP',['生命上限降低',60]],['exhaustion',['一层力竭',55]],['feeblemind',['弱智术',85]],['aged',['时光蹂躏（须 9 环）',85]]]);
export const remedyMenu=spell=>spell.id==='greater-restoration'?major:spell.id==='lesser-restoration'?remedies:null;
const ongoing=new Map([
  ['slow',['缓慢术',76,['slowed']]],['confusion',['困惑术',80,['confused']]],
  ['irresistible-dance',['奥图迷舞',81,['dancing']]],['ray-of-enfeeblement',['衰弱射线',52,['enfeebled']]],
  ['bestow-curse',['降咒',65,['curse']]],['compelled-duel',['强令对决',45,['duel']]],
  ['dominate-beast',['支配野兽',90,['charmed']]],['dominate-person',['支配人类',90,['charmed']]],
  ['dominate-monster',['支配怪物',90,['charmed']]],['suggestion',['暗示术',64,['charmed']]],
  ['charm-person',['魅惑人类',67,['charmed']]],['charm-monster',['魅惑怪物',67,['charmed']]],
  ['mass-suggestion',['群体暗示术',67,['charmed']]],['mental-prison',['心灵监牢',85,['mindCell']]],
  ['phantasmal-killer',['魅影杀手',74,['frightened']]],['weird',['怪影杀手',74,['frightened']]],
  ['immolation',['焚身术',71,['burning']]],['bane',['灾祸术',55,['bane']]],
  ['color-spray',['七彩喷射',49,['blinded']]],['hideous-laughter',['塔莎狂笑术',83,['incapacitated']]],
  ['sleep',['睡眠术',83,[]]],
  ['hold-person',['人类定身术',87,['paralyzed']]],['hold-monster',['怪物定身术',87,['paralyzed']]],
  ['hypnotic-pattern',['催眠图纹',83,['charmed','incapacitated']]],
  ['blindness-deafness',['目盲或耳聋',48,['blinded','deafened']]]
]);
const active=e=>!e.disabled && !e.isSuppressed;
const plain=e=>!e.transfer && e.statuses?.size===1 && !e.changes?.length && !isScripted(e) &&
  !Object.keys(e.flags??{}).some(k=>![ID,'core','dnd5e'].includes(k));
const fail=reason=>({reason});
function issued(actor,e) {
  const ref=conditionSource(e), m=conditionOf(e);
  return active(e) && !e.transfer && ref?.actor===actor && ref.cast===m?.cast && ref.combat.id===m.combat &&
    actor.effects.get(e.id)===e && e._stats?.modifiedTime===ref.version && e.origin===(ref.focus?.uuid??ref.item.uuid);
}
export function diseases(actor) {
  return effectsOf(actor).flatMap(e=>{
    if (curableIllness(e,actor)) return [{effects:[e],label:illnessName(e),status:'disease',value:58}];
    if (conditionOf(e)?.diseased && conditionSource(e)?.spell==='harm' && issued(actor,e))
      return [{effects:[e],label:'重伤术的病害',status:'disease',value:58}];
    return [];
  });
}

// Only remove a single independent, declarative condition. Occupancy,
// equipment effects and competing causes of the same status need the GM.
export function lesser(ctx,actor,choice,allowed=remedies) {
  const list=effectsOf(actor).filter(active);
  const all=actor.allApplicableEffects ? [...actor.allApplicableEffects()].filter(active) : list;
  for (const [status,[label,value]] of allowed) {
    if (status==='disease' && (!choice || choice===status)) {
      const options=diseases(actor);
      if (options.length===1) return {remedy:options[0]};
    }
    if (choice && choice!==status || !actor.statuses.has(status)) continue;
    const matches=all.filter(e=>e.statuses?.has(status));
    const e=matches[0], tag=conditionOf(e);
    if (matches.length!==1 || !list.includes(e) || !plain(e) || tag?.occupancy ||
      (tag ? tag.combat!==ctx.game.combat.id || conditionSource(e)?.actor!==actor :
        e.origin || e.flags?.[ID] || e.flags?.dnd5e?.dependentOn)) continue;
    return {remedy:{effects:[e],status,label,value}};
  }
  return fail('没有可单独解除的状态，多个疾病、持续区域或复合来源请由 GM 处理');
}

// Target one identifiable ongoing magical effect on this ally. A general
// creature-wide purge could also remove buffs, items or unrelated sources.
function dispel(ctx,spell,actor) {
  const groups=new Map(), combat=ctx.game.combat;
  for (const effect of effectsOf(actor)) {
    const tag=conditionOf(effect);
    if (!active(effect) || tag?.combat!==combat.id || !ongoing.has(conditionSource(effect)?.spell)) continue;
    if (!groups.has(tag.cast)) groups.set(tag.cast,[]);
    groups.get(tag.cast).push(effect);
  }
  if (groups.size!==1) return fail('需要唯一可识别的持续控制法术，请 GM 核对来源');
  const effects=[...groups.values()][0], tag=conditionOf(effects[0]);
  const original=conditionSource(effects[0]), {item,source,focus,level}=original;
  const caster=source.document.actor, ref=concentrationOf(focus);
  const [label,value,allowed]=ongoing.get(original.spell);
  if (ctx.canvas.tokens.get(tag.source)!==source || !caster || caster.items.get(item.id)!==item ||
    item.type!=='spell' || item._stats?.modifiedTime!==original.revision || isScripted(item) ||
    !Number.isSafeInteger(level) || !(level>=item.system.level && level<=9) ||
    (tag.focus ? !ref || ref.cast!==tag.cast || ref.combat!==combat.id || !active(focus) ||
      caster.effects.get(tag.focus)!==focus : !['blindness-deafness','sleep','color-spray','charm-person',
        'charm-monster','mass-suggestion'].includes(original.spell)) ||
    effects.some(e=>{
      const m=conditionOf(e), origin=conditionSource(e);
      const ok=original.spell==='sleep'?magicalSleep(e,actor,combat):
        issued(actor,e) && (plain(e) && allowed.includes([...e.statuses][0]) ||
          allowed.some(k=>m[k]===true));
      return !ok || m.source!==tag.source ||
        origin.actor!==actor || origin.combat!==combat || origin.cast!==tag.cast ||
        origin.level!==level || origin.item!==item || m.focus!==tag.focus ||
        e.origin!==(focus?.uuid??item.uuid);
    })) return fail('无法确认控制法术的来源、效果或施放环级');
  const dc=level>spell.cost.level?10+level:0;
  const actorCasting=spell.item.actor, ability=spell.activity.spellcastingAbility || spell.item.system.ability ||
    actorCasting.system.attributes.spellcasting;
  if (dc && (!['str','dex','con','int','wis','cha'].includes(ability) || typeof actorCasting.rollAbilityCheck!=='function'))
    return fail('未取得解除魔法的施法属性检定');
  return {remedy:{effects,label,value,dc,ability,level}};
}

function greater(ctx,spell,actor) {
  const all=effectsOf(actor).filter(active);
  const curses=all.filter(e=>issued(actor,e) && conditionOf(e).curse && conditionSource(e).spell==='bestow-curse' ||
    hexSource(ctx,actor,e));
  const choice=spell.id==='remove-curse'?'curse':spell.remedyChoice;
  for (const [status,[label,value]] of major) {
    if (choice && status!==choice) continue;
    let effects=[];
    if (status==='curse') {
      if (curses.length>1 && spell.id!=='remove-curse') return fail('有多项诅咒，请由 GM 指定解除其中一项');
      effects=curses;
    } else if (status==='exhaustion') {
      const n=actor.system.attributes.exhaustion;
      if (Number.isInteger(n) && n>0 && n<=6 && actor._source?.system?.attributes?.exhaustion===n &&
        !all.some(e=>e.changes?.some(c=>c.key==='system.attributes.exhaustion')))
        return {remedy:{effects:[],label,status,value,exhaustion:n}};
    } else if (status==='maxHP') {
      effects=diseases(actor).flatMap(r=>r.effects.filter(e=>conditionOf(e)?.diseased));
    } else if (status==='feeblemind' || status==='aged') {
      if (status==='aged' && spell.cost.level!==9) continue;
      effects=all.filter(e=>issued(actor,e) && conditionOf(e)[status]===true);
    } else {
      const plain=lesser(ctx,actor,status,major).remedy;
      if (plain) return {remedy:plain};
      if (status==='petrified') effects=all.filter(e=>maturePetrification(e,actor) ||
        issued(actor,e) && conditionOf(e).trial==='stone' && e.statuses.has('petrified'));
    }
    if (effects.length && (effects.length===1 || spell.id==='remove-curse'))
      return {remedy:{effects,label,status,value}};
  }
  return fail('没有可确认的对应效果。装备诅咒、叠加来源与其他自定义效果请由 GM 处理');
}
const wordRemedies=new Map([['charmed',['魅惑']],['frightened',['恐慌']],['paralyzed',['麻痹']],['stunned',['震慑']]]);
export function remedyTarget(ctx,spell,actor) {
  if (spell.cleansingHeal) {
    const word=spell.restoration==='full';
    const list=word?[]:diseases(actor);
    if (spell.id==='heal') for (const e of effectsOf(actor)) if (conditionOf(e)?.feeblemind && issued(actor,e))
      list.push({effects:[e],label:'弱智术'});
    for (const k of word?wordRemedies.keys():['blinded','deafened']) {
      if (!actor.statuses.has(k) || list.some(r=>r?.effects.some(e=>e.statuses.has(k)))) continue;
      list.push(lesser(ctx,actor,k,word?wordRemedies:remedies).remedy);
    }
    if (!word && (actor.statuses.has('disease') || actor.statuses.has('diseased')) || list.some(r=>!r) ||
        list.length && typeof actor.deleteEmbeddedDocuments!=='function')
      return fail('医疗术涉及疾病或不能单独解除的状态，请 GM 核对');
    return list.length?{remedy:{effects:list.flatMap(r=>r.effects),label:list.map(r=>r.label).join('、')}}:{};
  }
  if (!(actor.system.attributes.hp?.value>0) || typeof actor.deleteEmbeddedDocuments!=='function')
    return fail('请选择可以接受解除效果的存活同伴');
  if (spell.id==='protection-from-poison') return lesser(ctx,actor,'poisoned');
  if (spell.id==='greater-restoration' || spell.id==='remove-curse') return greater(ctx,spell,actor);
  return spell.id==='lesser-restoration'?lesser(ctx,actor,spell.remedyChoice):dispel(ctx,spell,actor);
}
export function sameRemedy(a,b) {
  return a===b || !!a && !!b && a.effects.length===b.effects.length && a.effects.every(e=>b.effects.includes(e)) &&
    a.status===b.status && a.exhaustion===b.exhaustion && a.level===b.level && a.dc===b.dc && a.ability===b.ability && a.label===b.label;
}
export async function resolveRemedy(ctx,cast,row,check) {
  const {entry}=row, {actor,remedy}=entry, {spell}=cast;
  const verify=()=>{
    check(entry);
    if (!remedy || !sameRemedy(remedy,remedyTarget(ctx,spell,actor).remedy))
      throw Error('待解除效果、来源或环级已改变');
  };
  verify();
  const {effects,label,dc,ability}=remedy;
  if (remedy.exhaustion) {
    const amount=remedy.exhaustion-1;
    await actor.update({'system.attributes.exhaustion':amount});
    check(entry);
    if (actor.system.attributes.exhaustion!==amount) throw Error('未确认力竭等级改变');
    row.effects=['减少一层力竭，剩余 '+amount];return;
  }
  if (dc) {
    const caster=cast.turn.actor;
    const roll=await rollCheck(ctx,caster,{ability,abjuration:spell.item,target:dc,source:cast.turn.source,check:verify});
    row.rolls=[roll];
    verify();
    const bonus=await inspire(ctx,caster,roll.total,dc,verify);
    if (bonus) row.rolls.push(bonus);
    const total=roll.total+(bonus?.total??0);
    row.gmNote='解除魔法 · '+remedy.level+' 环 · 属性检定'+testLabel(roll)+' '+total+' / DC '+dc;
    verify();
    if (total<dc) {row.effects=['解除失败，保留'+label];return;}
  }
  const hexes=effects.map(e=>hexSource(ctx,actor,e)).filter(Boolean);
  await actor.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));
  check(entry);
  if (effects.some(e=>actor.effects.get(e.id))) throw Error('未收到解除效果的完整回执');
  for (const focus of hexes) {await endFocus(focus.parent,focus.id);check(entry);}
  row.effects=['解除'+label];
}
