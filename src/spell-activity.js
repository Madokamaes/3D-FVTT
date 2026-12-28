import { gazeRules } from './abilities/eyebite.js';
import { temporarySpell } from './abilities/temporary-hp.js';
import { followup } from './abilities/followups.js';
import { linkedAttack,hitSave } from './abilities/linked-attacks.js';
import { ward as wardProfile } from './abilities/wards.js';
import { adaptCard } from './abilities/cards.js';
import { primaryZone, zoneCard } from './abilities/controlled-zones.js';
import { spiritLimit } from './abilities/mobile-zones.js';
import { spellRule, spellTiming, applySpellRule, applyHitProfile, damagePart } from './abilities/spells.js';
import { cardDecision } from './spell-card-rules.js';
import { applyRulings } from './combat-rulings.js';
import { resourceIndices } from './combat-payments.js';
import {elements as orbTypes} from './party-spells.js';
import { stoppedTime } from './abilities/time-stop.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { silenced, spellLimit } from './combat-resources.js';
import { spellShapes } from './spell-volume.js';
import { classMagic, enhancements, teamSpells, wordsOfCreation } from './class-magic.js';
import { classTechniqueItem, formSpellBlock, isScripted, keyOf, nativeForm, spendPool } from './class-features.js';
import { classPayments } from './class-casting.js';
import { bindingPayment, spendBinding } from './class-bindings.js';
import { storedPayment,spendStored } from './class-storage.js';
import { copyPayment } from './abilities/spell-copy.js';
import { spellRecord } from './spell-catalog.js';
import { activationGate } from './combat-conditions.js';
import { gearActivity, gearBlock, gearUnavailable, fixedCost, independentAttack } from './combat-equipment.js';
import { highMagicError, highMagicSpell } from './spell-high-magic.js';
import { untrainedArmor } from './combat-tests.js';
import { radiantSpells } from './class-radiance.js';
import { smiteSpells } from './class-smite-cards.js';
import { enchantments, weaponElements } from './class-weapon-enchant-card.js';
import { bladeCantrips } from './blade-card.js';
import { armaments, armamentButton } from './abilities/armaments.js';
import { shroudId, shroudElements } from './class-spirit-shroud-card.js';
import { spiritualId, scaleSpiritual } from './class-spiritual-weapon-card.js';
import { dieBoon } from './class-die-boons.js';
import { specialCantrip } from './abilities/class-cantrips.js';
import { wardName } from './class-ward-auras.js';
import { protectionKeys, protectionProfile } from './spell-protection.js';
import { breakInvisibility } from './spell-invisibility.js';
import { sustainCost, sustainSpell } from './abilities/ongoing-spells.js';
import { stockActivity } from './abilities/conjured-attacks.js';
import { inertTag, legacyActive } from './combat-compat.js';
import { guardiansAlias } from './abilities/guardians-card.js';

export const abilities = { str:'力量', dex:'敏捷', con:'体质', int:'智力', wis:'感知', cha:'魅力' };
export const shapeNames = { sphere:'球体', cone:'圆锥', cylinder:'圆柱', line:'直线', cube:'立方体', token:'单体' };
const identity=item=>keyOf(item) || spellRecord(item)?.identifier || '';
const cleanses=new Set(['lesser-restoration','dispel-magic','greater-restoration','remove-curse']);
// A damage line alone cannot represent these choices or riders. Give the
// operator a specific reason even for a partially migrated compendium card.
const adjudication=new Map([
  ['lightning-luretce','先牵引，再按实际距离判断是否受伤'],
  ['lightning-lure','先牵引，再按实际距离判断是否受伤'],
  ['x1-jims-magic-missile','需要结算多个独立攻击和失误时的反噬'],
  ['infestation','需随机判定方向、速度及可用落点'],
  ['gravity-fissure','裂隙外侧还有牵引与二次受伤区域'],
]);
// A lone attack/save line on these items is only one part of the spell.
// Never auto-apply it as the complete spell and silently discard the rest.
const specialSpells=new Set(['banishment','charm-person','charm-monster',
  'compulsion','confusion','dissonant-whispers','dominate-person',
  'dominate-monster','dominate-beast','feeblemind','befuddlement','flesh-to-stone',
  'harm','phantasmal-killer','plane-shift','polymorph',
  'raise-dead','reincarnate','resurrection','true-resurrection',
  'slow','suggestion','mass-suggestion',
  'sunbeam','tashas-hideous-laughter','telekinesis','true-polymorph','vampiric-touch','wish']);
// Both the GM picker and NPC planner start from the same prepared activities.
// Listing an activity grants no authority to use it. readSpell and spellBlock
// still validate the current actor, action, resource and automation settings.
export function* spatialActivities(actor) {
  for (const item of actor.items.values()) {
    if (!['spell','feat','equipment','weapon','consumable'].includes(item.type) || classTechniqueItem(item)) continue;
    const id=item.type==='spell' ? identity(item) : null;
    for (const activity of item.system.activities?.values?.() ?? []) {
      // Linked effects and later pulses are never a second cast button.
      if (armaments.has(id)) {
        if (activity.visible!==false && armamentButton(id,activity))
          yield {item,activity,title:[item.name,activity.name].filter(Boolean).join(' · ')};
        continue;
      }
      if (zoneCard(id) && !primaryZone(zoneCard(id),activity)) continue;
      const reviewed=spellRule(id).source??zoneCard(id);
      if (reviewed?.more?.some(step=>step.id===activity.id && (!step.kind || step.kind===activity.type)) ||
        spellRule(id).alternate?.more?.some(step=>step.id===activity.id)) continue;
      if (spellRule(id).card?.pairedSave && activity.type!=='utility' || (linkedAttack(id) || followup(id)) && activity.type!=='attack' || ['sleep','color-spray'].includes(id) && activity.type==='damage' ||
        (id==='aid' || id==='aura-of-vitality') && activity.type==='heal' ||
        id==='heroism' && activity.type!=='heal' ||
        id==='holy-weapon' && activity.type!=='enchant' ||
        smiteSpells.has(id) && activity.type!==(['ensnaring-strike','hail-of-thorns','staggering-smite'].includes(id)?'save':'damage')) continue;
      const gear=gearActivity(item,activity);
      if (!gear && !['spell','feat'].includes(item.type)) continue;
      const enchant=activity.type==='enchant' && enchantments.has(id);
      if (!enchant && !zoneCard(id)?.dust && !(reviewed?.kind==='summon' && activity.type==='summon') &&
        !['save','damage','utility','attack','heal'].includes(activity.type) || activity.visible===false
        || !['action','bonus'].includes(activity.activation?.type)
        || !gear && !enchant && !reviewed && !specialCantrip(id) && !bladeCantrips.has(id) && !independentAttack(item,activity) && !activity.target?.template?.type && !['save','heal'].includes(activity.type) &&
          (item.type!=='spell' || activity.type!=='attack' && !['magic-missile','life-transference','armor-of-agathys'].includes(id) && !smiteSpells.has(id) && !highMagicSpell(id) &&
            !(activity.type==='utility' && (enhancements.has(id) || ['invisibility','greater-invisibility','moonbeam','spirit-guardians',guardiansAlias].includes(id) ||
              cleanses.has(id) || dieBoon(id))))) continue;
      yield {item,activity,title:[item.name,item.system.activities.size>1 && activity.name].filter(Boolean).join(' · ')};
    }
  }
}
// An activity with unknown rules may need a GM decision. Running out of
// slots or charges is a normal, unambiguous reason to ignore it instead.
export class UnsupportedSpell extends Error {}
export class DepletedSpell extends Error {}
const reject = text => { throw new UnsupportedSpell(text + '，请用角色卡处理'); };
const positive = n => Number.isFinite(n) && n > 0;
export const modernRules = (game, item) => {
  const year = String(item.system.source?.rules ?? '');
  return year === '2024' || year !== '2014' && game.settings.get('dnd5e','rulesVersion') === 'modern';
};

export function slotChoices(actor, level) {
  return Object.entries(actor.system.spells ?? {}).filter(([key,slot]) =>
    (/^spell[1-9]$/.test(key) || key === 'pact') && slot?.value > 0 && Number.isInteger(slot.value))
    .map(([slot,s]) => ({ slot, value:s.value, level: slot === 'pact' ? s.level : Number(slot.slice(5)) }))
    .filter(s => Number.isInteger(s.level) && s.level >= level && s.level <= 9)
    .sort((a,b) => a.level - b.level || Number(a.slot === 'pact') - Number(b.slot === 'pact'));
}

// Reaction trigger text is descriptive on the stock spell cards. Accept
// only a complete known trigger, never a substring or a user expression.
export function reactionActivity(activity,id,modern) {
  const {item,activation,target}=activity;
  const legacyCheck=!modern && id==='counterspell' && activity.type==='utility' &&
    /^1d20\s*\+\s*@mod$/.test(activity.roll?.formula) && !activity.roll?.prompt;
  if (!activity.canUse || activity.visible===false || activation?.type!=='reaction' ||
    (activation.value??1)!==1 || typeof activity.consume!=='function' || isScripted(item,activity) || item.flags?.dae?.macro?.command ||
    activity.requiresConcentration || activity.damage?.parts?.length || activity.effects?.length ||
    activity.effects?.size || target?.template?.type || activity.range?.special || activity.roll?.formula && !legacyCheck ||
    activity.formula || item.flags?.[ID]?.combat?.require!=null) return false;
  const text=String(activation.condition??'').trim().toLowerCase().replace(/[。.]$/,'')
    .replace(/\s+/g,' ').replace(/^(?:1 reaction,? )?(?:which you take )?when /,'');
  if (!text) return !String(activation.condition??'').trim();
  if (id==='counterspell') {
    if (!modern && text==='当你看见身边 60 尺范围内一个生物施展法术时执行') return true;
    if (modern) return /^you see a creature within 60 feet of yourself casting a spell with verbal, somatic,? or material components$/.test(text);
    return /^you see a creature within 60 feet of you casting a spell$/.test(text);
  }
  if (id==='feather-fall') return modern ? /^you or a creature you can see within 60 feet of you falls$/.test(text)
    : text==='你 60 尺内有生物坠落时可用' || /^you or a creature within 60 feet of you falls$/.test(text);
  return false;
}

// Existing reaction prompts select the cheapest legal payment. Only a
// verified feature can replace a slot, and never the reaction itself.
export function reactionCost(activity,game) {
  const option=classPayments(activity,game).find(p=>p.selection==='class-spell-mastery' ||
    p.selection==='class-signature-spells');
  return spellCost(activity,option?.selection,game,!!option);
}
export const reactionPayment=(activity,cost)=>cost?.selection?
  {item:activity.item,activation:activity.activation,type:activity.type,slotless:true}:activity;
export function spellCost(activity, requested, game=globalThis.game, spatial=false,loan) {
  const { item, actor } = activity, s = item.system, spell = item.type === 'spell';
  const base = spell ? s.level : 0, needsSlot = activity.requiresSpellSlot && activity.consumption?.spellSlot;
  const unavailable=!loan && spell && (formSpellBlock(actor,item,game) || untrainedArmor({game},actor,null,'spell'));
  if (unavailable) throw Error(unavailable);
  if (!Number.isInteger(base) || base < 0 || base > 9 || item.flags?.dnd5e?.spellLevel
    || !base && needsSlot || item.flags?.dnd5e?.cachedFor || activity.getLinkedActivity?.()) reject('特殊施法来源');
  const prepares=s.canPrepare ?? !['innate','atwill','ritual'].includes(s.method);
  const stored=spatial && needsSlot && spell && storedPayment(activity,loan);
  if (loan && (!stored || requested!=='class-storage')) throw Error('交接凭据或储法次数已失效');
  const unprepared=spell && base && prepares && !(s.prepared > 0);
  const copy=spatial && requested==='class-wish' && copyPayment(game,activity);
  if (requested==='class-wish' && !copy) throw Error('没有可用的祈愿术或不能复制此活动');
  const bound=spatial && needsSlot && !copy && (unprepared || ['minute','hour'].includes(activity.activation?.type)) &&
    bindingPayment(activity,game);
  if (unprepared && !stored && !copy && !bound) throw Error('尚未准备这项法术');
  const payment=fixedCost(activity);
  if (!payment) reject('需要核对特殊资源');
  if (payment.resource && nativeForm(actor)) reject('变形还原时无法确认次数或充能回写');
  if (payment.resource && (!Number.isSafeInteger(payment.uses) || payment.uses<0)) reject('无法确认剩余次数或充能');
  if (payment.resource && payment.uses<payment.units) throw new DepletedSpell('剩余使用次数或充能不足');
  if (base && !needsSlot && !payment.resource && !['atwill','innate'].includes(s.method)) reject('无法确认环位消耗');
  const slots = copy?[copy]:needsSlot && !unprepared ? slotChoices(actor,base) : [];
  if (spatial && needsSlot && !payment.resource && !copy) {
    if (bound) slots.push(bound);
    else if (!unprepared) slots.push(...classPayments(activity,game));
    if (stored) slots.push(stored);
  }
  const choice = requested == null ? slots[0] : slots.find(s => (s.selection??s.slot) === requested);
  if (needsSlot && !choice) {
    const pools=Object.entries(actor.system.spells??{}).filter(([k,s])=>k==='pact'?s?.level>=base:/^spell[1-9]$/.test(k) && Number(k.slice(5))>=base);
    if (requested==null && pools.length && pools.every(([,s])=>s?.value===0))
      throw new DepletedSpell('没有对应的可用法术位');
    throw Error('没有对应的可用法术位');
  }
  if (!needsSlot && requested) throw Error('此活动不消耗法术位');
  return { base, level:base, slot:'', ...choice, slots, ...payment };
}

export async function consumeSpell({ activity, cost }, { preserveSlot = false, replace, game=globalThis.game, check } = {}) {
  const { actor, item } = activity;
  const fresh = spellCost(activity,cost.selection??cost.slot,game,!!cost.selection,cost.loan);
  if (fresh.value !== cost.value || fresh.uses !== cost.uses || fresh.level !== cost.level || fresh.index!==cost.index ||
      fresh.resource!==cost.resource || fresh.units!==cost.units || fresh.base!==cost.base ||
      fresh.slot!==cost.slot || fresh.feature!==cost.feature || fresh.storage!==cost.storage || fresh.pool?.activity!==cost.pool?.activity ||
      fresh.copy!==cost.copy || fresh.copyVersion!==cost.copyVersion ||
      fresh.binding!==cost.binding || fresh.version!==cost.version ||
      fresh.pool?.spent!==cost.pool?.spent || fresh.selection!==cost.selection || actor.items.get(item.id)!==item ||
      item.system.activities.get(activity.id)!==activity || !activity.canUse || activity.visible===false)
    throw Error('法术位或次数已变化');
  if (cost.selection && !check) throw Error('职业施法需要同一回合的消耗回执');
  if (cost.storage) return spendStored(activity,cost,check);
  const updates = await (cost.copy??activity).consume({
    consume:{ spellSlot:!!cost.slot && !preserveSlot, resources:cost.resource ? [cost.index] : [], action:false },
    spell:{slot:cost.slot}, scaling:cost.level - cost.base,
    ...(activity.requiresConcentration && !preserveSlot && !cost.copy ? { concentration:{begin:true,end:replace} } : {}),
    [ID]:{handled:true}
  },{data:{}});
  const current = actor.items.get(item.id)?.system;
  const uses = cost.resource === 'itemUses' ? current?.uses : current?.activities?.get(activity.id)?.uses;
  if (!updates || cost.slot && actor.system.spells[cost.slot]?.value !== cost.value - Number(!preserveSlot)
    || cost.resource && uses?.value !== cost.uses - cost.units) throw Error('未确认施法资源回执');
  if (cost.pool) await spendPool(actor,cost.pool,check);
  if (fresh.perSpell) await spendBinding(activity,fresh,game,check);
  // For attack spells the first actual roll still uses the prior visibility.
  if (item.type==='spell' && activity.type!=='attack') await breakInvisibility({game},actor);
}

// A prepared clone is needed for dice, DC, target size and duration that use
// @scaling. Do not mutate the embedded activity or call use() during preview.
export function scaledSpell(activity, level) {
  const item = activity.item;
  if (item.type !== 'spell' || level === item.system.level) return activity;
  if (!Number.isInteger(level) || level < item.system.level || level > 9 || typeof item.clone !== 'function')
    reject('无法核对升环数据');
  const clone = item.clone({ 'flags.dnd5e.scaling':level - item.system.level },{keepId:true});
  // Item5e.clone already runs prepareFinalAttributes for its embedded copy.
  // Running it twice can apply prepared scaling and modifiers a second time.
  const copy = clone.system.activities.get(activity.id);
  if (!copy || copy.actor!==activity.actor || copy.item!==clone || copy.type!==activity.type ||
    !copy.canUse || copy.visible===false || copy.requiresConcentration!==activity.requiresConcentration)
    reject('未取得升环后的活动');
  return copy;
}

// Only declarative statuses are imported. Never copy macros, arbitrary flag
// payloads or effect changes from one user's Item onto another Actor as GM.
const allowed = new Set(['blinded','deafened','charmed','frightened','incapacitated','paralyzed',
  'petrified','poisoned','prone','restrained','stunned','unconscious','invisible','grappled']);
const scriptedEffect=(e,ordinary=false,turnEnd=false)=>{
  const flags=e?.flags, dae=flags?.dae, aura=flags?.ActiveAuras;
  return isScripted(e) || e?.disabled || aura?.isAura || aura?.customCheck ||
    dae?.specialDuration?.length && !(turnEnd && dae.specialDuration.length===1 && dae.specialDuration[0]==='turnEnd') &&
      !(ordinary && dae.specialDuration.length===2 &&
      dae.specialDuration.includes('1Attack') && dae.specialDuration.includes('1Spell')) ||
    dae?.enableCondition || dae?.disableCondition || dae?.durationExpression || dae?.macro?.command ||
    ordinary && (dae?.disableIncapacitated || dae?.selfTarget || dae?.selfTargetAlways || dae?.dontApply) ||
    dae?.macroRepeat && dae.macroRepeat!=='none';
};
// Some old compendium effects duplicate a native status under a CE name.
// Recognize only the two static attack modifiers derived from that status.
function matchesAttackFlags(e,keys) {
  return e.changes?.length===2 && keys.every(key=>e.changes.some(c=>
    c.key==='flags.midi-qol.'+key+'.attack.all' && c.mode===0 && c.value==='1'));
}
function cosmeticStatus(a,id,e,statuses) {
  const silence=id==='silence', ordinary=id==='invisibility', sense=id==='blindness-deafness';
  const ce=e?.flags?.['dfreds-convenient-effects'];
  if (!silence && !ordinary && !sense && id!=='greater-invisibility' || !ce) return;
  if (a.item.type!=='spell' || a.item.system.source?.rules!=='2014' || !ce.isConvenient || ce.isDynamic ||
    ce.nestedEffects?.length || e.transfer || scriptedEffect(e,ordinary)) reject('请核对旧版状态效果');
  if (sense) {
    const blind=statuses.includes('blinded'), label=blind?'Convenient Effect: Blinded':'Convenient Effect: Deafened';
    if (ce.subEffects?.length || statuses.length!==2 || !statuses.includes(label) ||
        (blind ? !matchesAttackFlags(e,['disadvantage','grants.advantage']) :
          !statuses.includes('deafened') || e.changes?.length)) reject('请核对目盲或耳聋的效果');
    statuses.splice(statuses.indexOf(label),1);
    return true;
  }
  if (e.changes?.length || statuses.length!==(ordinary?1:2) || !statuses.includes(silence?'deafened':'invisible'))
    reject('隐形或沉默还包含额外状态');
  const label=silence?'Convenient Effect: Silence':'Convenient Effect: Greater Invisibility';
  if (!ordinary && !statuses.includes(label)) reject('无法确认旧版状态来源');
  if (ce.subEffects?.length) {
    const [sub]=ce.subEffects, flags=sub?.flags?.['dfreds-convenient-effects'];
    if (silence || ce.subEffects.length!==1 || !flags?.isConvenient || flags.isDynamic ||
      flags.nestedEffects?.length || flags.subEffects?.length || sub.transfer || scriptedEffect(sub) ||
      sub.statuses?.length!==2 || !sub.statuses.includes('invisible') || !sub.statuses.includes('Convenient Effect: Invisible') ||
      !matchesAttackFlags(sub,['advantage','grants.disadvantage'])) reject('隐形术含其他关联效果');
  }
  if (!ordinary) statuses.splice(statuses.indexOf(label),1);
}
function readStatuses(a, level, id) {
  const out = [];
  for (const link of a.effects ?? []) {
    if (level < (link.level?.min ?? 0) || link.level?.max && level > link.level.max) continue;
    const effect = link.effect ?? a.item.effects?.get(link._id);
    const statuses = [...(effect?.statuses ?? [])];
    const cosmetic=cosmeticStatus(a,id,effect,statuses);
    if (!effect || effect.transfer || effect.changes?.length && !cosmetic ||
      scriptedEffect(effect,id==='invisibility' && a.item.type==='spell') ||
      !statuses.length || statuses.some(s => !allowed.has(s)))
      reject('该效果包含特殊修正或脚本');
    for (const status of statuses) out.push({status, onSave:!!link.onSave});
  }
  const fixed=spellRule(id).statuses;
  if (fixed && out.some(s=>s.onSave || !fixed.includes(s.status))) reject('法术状态与规则不符');
  for (const status of fixed ?? []) if (!out.some(s=>s.status===status)) out.push({status,onSave:false});
  return out;
}

// The old Arms effect is an empty turn marker. Synaptic Static uses an
// obsolete "All-Attacks" field and an inactive end-turn instruction. Read
// only these exact declarations. Neither the fields nor macros are copied.
function burstRider(id,a,shape,cost,when,save,grid) {
  const {item}=a,s=item.system, mind=id==='synaptic-static',parts=a.damage?.parts;
  const links=[...a.effects??[]],link=links[0],e=link?.effect??item.effects?.get(link?._id);
  const unit=feet(grid.units),radius=shape.size*unit;
  if (item.type!=='spell' || s.source?.rules!=='2014' || s.activities.size!==1 || a.activation.type!=='action' ||
    !s.properties.has('vocal') || !s.properties.has('somatic') || a.range?.special || a.target?.affects?.special ||
    !['','creature','any'].includes(a.target?.affects?.type??'') || a.requiresConcentration || when.rounds ||
    save?.onSave!=='half' || shape.kind!=='sphere' || parts?.length!==1 ||
    (mind ? s.source.book!=='XGE' || s.school!=='enc' || cost.base!==5 || save.ability!=='int' || Math.abs(radius-20)>.001 ||
      Math.abs(shape.range*unit-120)>.001 || !damagePart(parts[0],8,6,'psychic') :
      s.source.book!=='PHB' || s.school!=='con' || cost.base!==1 || save.ability!=='str' || !shape.self || Math.abs(radius-10)>.001 ||
      !damagePart(parts[0],2,6,'necrotic',1))) reject('请核对旧版爆发法术的范围、伤害和豁免');
  if (links.length || item.effects?.size) {
    if (links.length!==1 || item.effects.size!==1 || !e || link.onSave || link.level?.min || link.level?.max ||
        e.transfer || e.statuses?.size || scriptedEffect(e) || e.flags?.['dfreds-convenient-effects']?.subEffects?.length ||
        e.duration?.seconds || e.duration?.rounds || (mind ? e.duration?.turns : e.duration?.turns!==1))
      reject('需要核对禁反应或思维混乱效果的来源和时限');
    const keys=['system.bonuses.All-Attacks','system.bonuses.abilities.check','system.attributes.concentration.bonuses.save'];
    if (mind ? e.changes?.length!==4 || !keys.every(k=>e.changes.some(c=>c.key===k && c.mode===2 && c.value==='-1d6')) ||
      !e.changes.some(c=>c.key==='flags.midi-qol.OverTime' && c.mode===2 && inertTag(c.value)==='c86d9164') :
      e.changes?.length) reject('禁反应或思维混乱效果含其他修改');
  }
  when.rounds=mind?10:1;
  when.repeat=mind;
  if (!mind) when.omitCaster=true;
  return [{status:mind?'synaptic':'noReactions',onSave:false}];
}

function mindWhipRider(ctx,a,shape,cost,when,save,grid) {
  const {item}=a,s=item.system,part=a.damage?.parts?.[0];
  const links=[...a.effects??[]],link=links[0],e=link?.effect??item.effects?.get(link?._id);
  if (item.type!=='spell' || s.source?.rules!=='2014' || s.source.book!=='TCE' || s.school!=='enc' ||
    s.activities.size!==1 || cost.base!==2 || !cost.slot || cost.resource || !s.properties?.has('vocal') ||
    a.activation.type!=='action' || a.requiresConcentration || a.duration?.units!=='round' || when.rounds!==1 ||
    a.target.affects?.type!=='creature' || Number(a.target.affects.count)!==1 || a.target.affects.special ||
    a.range?.special || shape.kind!=='token' || Math.abs(shape.range*feet(grid.units)-90)>.001 ||
    save?.ability!=='int' || save.onSave!=='half' || a.damage.parts.length!==1 ||
    part.number!==3 || Number(part.denomination)!==6 || !part.types?.has('psychic') || part.types.size!==1 ||
    part.bonus || part.custom?.enabled || part.scaling?.number || part.scaling?.formula ||
    (links.length || item.effects.size) && (legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active ||
      links.length!==1 || item.effects.size!==1 || !e || link.onSave || link.level?.min || link.level?.max ||
      e.transfer || e.statuses?.size || e.changes?.length || e.duration?.seconds || e.duration?.rounds || e.duration?.turns ||
      e.flags?.['dfreds-convenient-effects']?.subEffects?.length || scriptedEffect(e,false,true)))
    reject('请核对塔莎心灵鞭的智力豁免、单轮限制与附加效果');
  return [{status:'mindWhip',onSave:false}];
}

function timing(id, modern, duration) {
  const durationScale = { turn:1, round:1, minute:10, hour:600, day:14400 };
  const rounds = (duration?.value ?? 1) * (durationScale[duration?.units] ?? 0);
  if (duration?.units && !['inst','instant'].includes(duration.units) && !(rounds > 0 && Number.isSafeInteger(rounds)))
    reject('无法确认持续时间');
  return spellTiming(id,modern,rounds);
}

export function directedArea(a, kind = a.target?.template?.type) {
  return kind === 'cone' || kind === 'line' || a.range?.units === 'self' && (kind === 'cube'
    || kind === 'cylinder' && a.item?.flags?.[ID]?.directionalCylinder === true);
}

export function describeShape(a, grid, id, timing, direct) {
  const target = a.target?.template, affects = a.target?.affects ?? {};
  const self = a.range?.units === 'self';
  const unit = feet(grid.units);
  const range = self ? 0 : a.range?.units === 'touch' ? 5 / unit : a.range?.value * feet(a.range?.units) / unit;
  if (!Number.isFinite(unit) || !self && !positive(range)) reject('无法确认原生射程');
  if (self && direct && (spellRule(id).timeStop || armaments.has(id) || id==='shadow-blade' || id==='mordenkainens-faithful-hound' || spellRule(id).selfEffect || wardProfile(id)?.range==='self' || a.type==='heal' || radiantSpells.has(id) || smiteSpells.has(id) || id===shroudId) && !target?.type && !affects.special &&
    ['','self','creature','ally'].includes(affects.type??'') && !(Number(affects.count)>1))
    return {kind:'token',range:0,self:true};
  if (affects.special && affects.special!=='-self' || Number(affects.count) > 1 && !direct ||
    affects.choice && target?.type && !timing.follow && !spellRule(id).massHeal ||
    !['','creature','creatureOrObject','ally','enemy','any','space'].includes(affects.type ?? '') &&
    !(direct && affects.type==='willing' && enhancements.has(id) && !['hex','hunters-mark'].includes(id)))
    reject('需要手动选择对象');
  if (!target?.type || direct && spellRule(id).massHeal) {
    if (self || a.type !== 'save' && !direct || timing.zone) reject('该活动没有可用的范围');
    return {kind:'token',range,self:false};
  }
  let kind = target.type;
  if (kind === 'radius' || kind==='emanation' && timing.follow || kind === 'circle' && spellRule(id).sphere) kind = 'sphere';
  if (kind === 'square' && timing.ground) kind = 'cube';
  if (timing.travel && ['circle','sphere'].includes(kind)) kind='cylinder';
  if (!spellShapes.includes(kind) || (target.count ?? 1) !== 1 || Number(affects.count) > 0)
    reject('特殊范围或目标数量限制');
  // XGE's 2014 Synaptic Static export omitted the sphere's unit. The
  // range and original 20-foot radius must both pass burstRider as well.
  const missingFeet=id==='synaptic-static' && !target.units && a.item.system.source?.book==='XGE' &&
    a.range?.units==='ft' && Number(target.size)===20;
  const scale = feet(missingFeet?'ft':target.units ?? grid.units) / unit;
  const size = target.size * scale, width = target.width * scale, height = timing.travel ? .02*grid.distance : target.height * scale;
  if (!positive(size) || kind === 'line' && !positive(width) || kind === 'cylinder' && !positive(height))
    reject('缺少有效体积尺寸');
  const directed = directedArea(a, kind), depth=spellRule(id).depth;
  return { kind, self, range, directed, centered:kind === 'cube' && !self, size, ground:!!timing.ground,
    ...(depth?{depth:depth==='size'?size:depth/unit}:{}),
    ...(kind === 'line' ? {width} : {}), ...(kind === 'cylinder' ? {height} : {}) };
}

export function readSpell(ctx, turn, original, slot, storedLevel, options, loan) {
  const {actor,scene}=turn, source=original?.item;
  if (!source?.system || source.actor!==actor || original.actor!==actor || !original.canUse ||
    original.visible===false || typeof original.consume!=='function') reject('当前活动不可自动使用');
  const keyOfSource=source.type==='spell'?identity(source):null;
  const ward=keyOfSource==='death-ward', aid=keyOfSource==='aid';
  const team=teamSpells.has(keyOfSource);
  const activity=source.type==='spell'?adaptCard(keyOfSource,team,ctx,original,reject):original;
  const item=activity?.item, s=item?.system;
  if (activity!==original && (!item || item.type!==source.type || item.id!==source.id ||
    activity.id!==original.id || s?.level!==source.system.level || activity.activation?.type!==original.activation?.type ||
    activity.requiresConcentration!==original.requiresConcentration || activity.requiresSpellSlot!==original.requiresSpellSlot))
    reject('无法核对原生活动与适配副本的来源、动作或费用');
  const gear=gearActivity(item,activity);
  if (!s || item.actor !== actor || activity.actor !== actor || !gear && !['spell','feat'].includes(item.type)
    || !['action','bonus'].includes(activity.activation?.type) || (activity.activation.value ?? 1) !== 1
    || !activity.canUse || activity.visible === false || typeof activity.consume !== 'function'
    || !activationGate(ctx,turn,activity))
    reject('当前活动不可自动使用');
  if (classTechniqueItem(item)) reject('这项能力须通过职业与战术结算');
  if (gear) {
    const unavailable=gearUnavailable(item);
    if (unavailable) throw Error(unavailable);
    const block=gearBlock(item,activity);
    if (block) reject(block);
  }
  const key = gear ? 'equipment-activity' : identity(item);
  const id = key==='blindnessdeafness'?'blindness-deafness':key;
  if (item.type==='spell' && adjudication.has(id) && !spellRule(id).source) reject(adjudication.get(id));
  if (item.type==='spell' && !id && activity.type==='heal' && activity.range?.units==='self')
    reject('未标明法术来源的自身治疗可能需要特定职业形态');
  if (item.type==='spell' && specialSpells.has(id) && !spellRule(id).source) reject('这项法术还有特殊目标、位移或后续规则');
  const trigger=activity.midiProperties?.triggeredActivityId??activity._source?.midiProperties?.triggeredActivityId;
  const guiding=id==='guiding-bolt' && activity.type==='attack' && trigger==='效用';
  if (isScripted(item,activity,{allowTrigger:guiding?'效用':undefined}) || item.flags?.dae?.macro?.command)
    reject('包含关联活动、额外条件或宏');
  // A previously paid GM-owned area never checks for a second slot.
  const cost = storedLevel!=null ? {base:s.level ?? 0,level:storedLevel} :
    spellRule(id).sustain ? sustainCost(ctx,turn,original,slot,value=>spellCost(original,value,ctx.game,true)) :
    spellCost(original,slot,ctx.game,true,loan);
  const a = keyOfSource===spiritualId?scaleSpiritual(activity,cost.level):
    scaledSpell(stockActivity(activity,spellRule(id),cost),cost.level);
  const modern = modernRules(ctx.game,item);
  // Fixed implementations such as Bless do not copy source changes. Even
  // those must not bypass scripted or linked effect behaviour.
  for (const link of a.effects??[]) {
    const effect=link.effect ?? item.effects?.get(link._id);
    if (!effect || isScripted(effect) || effect.changes?.some(c=>/macro|script/i.test(c.key)))
      reject('活动含脚本效果或失效的效果引用');
  }
  const rule=spellRule(id), when=timing(id,modern,a.duration);
  if (rule.zoneCard?.pyro && a.type==='save') Object.assign(when,{zone:false,initial:true,rounds:1,untilEnd:true,obscures:false,spreads:false});
  if (rule.durations) when.rounds=rule.durations[Math.min(cost.level-cost.base,rule.durations.length-1)];
  if (rule.source && (item.type!=='spell' || original===activity || s.identifier!==id)) reject('未确认法术来源');
  if (rule.zoneCard && (modern || item.type!=='spell' || original===activity || s.identifier!==id))
    reject('未核对持续区域的原生活动');
  if (rule.card && (item.type!=='spell' || original===activity || modern || s.identifier!==id)) reject('未核对旧版豁免活动');
  const attack=(gear || item.type==='spell' || independentAttack(item,a)) && a.type==='attack' && ['rsak','msak'].includes(a.actionType)
    && typeof a.getAttackData==='function';
  const missile=item.type==='spell' && id==='magic-missile' && a.type==='damage';
  const armament=item.type==='spell' && armaments.get(id);
  const enhance=item.type==='spell' && (armament || enhancements.has(id)) && (a.type==='utility' || id==='heroism' && a.type==='heal');
  const protective=item.type==='spell' && protectionKeys.includes(id);
  const protection=protective && protectionProfile(id,a);
  if (protective && (!protection || wardProfile(id) && (original===activity || modern))) reject('请核对防护法术的旧版来源、持续时间与效果');
  const boon=item.type==='spell' && dieBoon(id);
  const support=item.type==='spell' && a.type==='utility' && (rule.selfEffect || boon || ['invisibility','greater-invisibility'].includes(id));
  const cleanse=item.type==='spell' && cleanses.has(id);
  const split=item.type==='spell' && a.type==='save' && rule.split;
  const heal=rule.restoration?'healing':!enhance && a.type==='heal' && a.healing?.types?.size===1 ? [...a.healing.types][0] : null;
  if (heal && item.type!=='spell' && (a.effects?.length || a.effects?.size || a.target?.affects?.special || a.damage?.parts?.length))
    reject('治疗能力还包含额外条件或效果');
  const high=item.type==='spell' && highMagicSpell(id);
  const sacrifice=item.type==='spell' && !!rule.traits?.sacrifice;
  const blade=item.type==='spell' && bladeCantrips.has(id);
  const direct=!!(blade || sacrifice || heal && !when.spirit || missile || attack || enhance || support || split || high || cleanse || rule.targetedEffect);
  const shape = sacrifice ? {kind:'token',range:30/feet(scene.grid.units),self:false} : team && (id==='aura-of-vitality' || wardName(id)) ? {kind:'token',range:0,self:true} : describeShape(a,scene.grid,id,when,direct);
  if (id==='vortex-warp') shape.range=(90+30*(cost.level-2))/feet(scene.grid.units);
  if (direct && (shape.kind!=='token' || !split && Number(a.target?.affects?.count)>1 && !rule.multiple))
    reject('特殊的多目标活动');
  if (id==='enhance-ability' && (!enhance || modern || cost.base!==2 || !cost.slot && !cost.storage ||
      cost.level<2 || cost.level>9 || when.rounds!==600 || a.range?.units!=='touch'))
    reject('强化属性需要二环起、接触、一小时专注的旧版活动');
  if (heal && (!['healing','temphp'].includes(heal) || typeof a.getDamageConfig!=='function')) reject('治疗类型未确认');
  if ((enhance || support) && (!when.rounds || !protection && !armament && !rule.detached && !['jump','longstrider','death-ward','aid'].includes(id) && !a.requiresConcentration))
    reject('未确认强化效果的持续时间或专注');
  if (aid && (!enhance || modern || cost.base!==2 || !cost.slot || when.rounds!==4800 ||
    a.range?.units!=='ft' || Number(a.range.value)!==30 || Number(a.target?.affects?.count)!==3))
    reject('援助术需要核对二环起、三十尺内至多三人和八小时的条件');
  if (ward && (!enhance || modern || cost.base!==4 || when.rounds!==4800 || a.requiresConcentration ||
    a.activation.type!=='action' || a.range?.units!=='touch' || a.range?.special || a.target?.affects?.special ||
    !['','creature','ally'].includes(a.target?.affects?.type??'') || a.effects?.length || a.effects?.size ||
    a.roll?.formula || a.formula)) reject('死亡防护需要核对旧版单体触及、八小时和非专注条件');
  if (enhance && id==='fly' && (cost.base!==3 || a.activation.type!=='action' || a.range?.units!=='touch' ||
    when.rounds!==100 || a.roll?.formula || a.formula || Number(a.target?.affects?.count)>1+cost.level-cost.base ||
    !['','creature','ally','willing'].includes(a.target?.affects?.type??'') ||
    [...a.effects??[]].some(link=>{
      const effect=link.effect??item.effects?.get(link._id);
      return effect?.transfer || effect?.statuses?.size || scriptedEffect(effect) || effect?.changes?.some(c=>
        !(c.key==='system.attributes.movement.fly' && [2,4,5].includes(c.mode) && /^\+?60$/.test(c.value) ||
          modern && c.key==='system.attributes.movement.hover' && [4,5].includes(c.mode) && String(c.value)==='true'));
    }))) reject('请核对飞行术的触及范围、受术者、时长和附加效果');
  if (rule.zoneCard?.kind==='wall') Object.assign(shape,{wall:true,directed:false,centered:true,
    ground:!!when.surface,depth:rule.zoneCard.height/feet(scene.grid.units)});
  if (when.vortex) shape.vortex=true;
  if (when.spirit || when.cage || when.gale || when.dust) shape.depth=shape.size;
  if (when.panels) shape.panels=true;
  if (when.ram) shape.ball=true;
  if (when.zone && (!when.rounds || shape.directed && when.barrier!=='gust' || rule.area && shape.kind!==rule.area ||
    when.ground && shape.kind!==(when.travel?'cylinder':'cube'))) reject('持续区域的形状或时长不符');
  const spray=item.type==='spell' && id==='color-spray' && keyOfSource===id && activity!==original;
  const sleep=item.type==='spell' && id==='sleep' && keyOfSource===id && activity!==original;
  if (!direct && !(when.spirit && heal==='healing') && a.type !== 'save' && !(a.type === 'damage' && shape.kind !== 'token')
    && !(a.type === 'utility' && (when.obscures || rule.construct || rule.zoneCard || id==='silence' || sleep || spray))) reject('不是豁免、范围伤害或受支持的区域');
  if ((when.terrain || when.storm || when.mischief) && (!scene.regions || !(ctx.CONFIG ?? globalThis.CONFIG).RegionBehavior?.dataModels?.['dnd5e.difficultTerrain']))
    reject('缺少 dnd5e 困难地形区域');
  let save;
  if (a.type === 'save') {
    const ids = [...(a.save?.ability ?? [])], dc = a.save?.dc?.value, onSave = a.damage?.onSave ?? 'none';
    if (ids.length !== 1 || !Object.hasOwn(abilities,ids[0]) || !Number.isInteger(dc) || dc < 1
      || !['none','half','full'].includes(onSave)) reject('无法唯一确定豁免属性、DC 或减伤');
    save = { ability:ids[0], dc, onSave };
  }
  // These effects are implemented below from fixed rules. Never import
  // untrusted ActiveEffect changes, scripts or automatic linked uses.
  const burst=id==='arms-of-hadar' || id==='synaptic-static';
  const whip=id==='tashas-mind-whip-tce';
  const command=id==='command' && item.type==='spell';
  if (command) {
    if (modern || !split || cost.base!==1 || !cost.slot || !save || when.rounds!==1 || a.requiresConcentration ||
        Math.abs(shape.range*feet(scene.grid.units)-60)>.001) reject('命令术需核对一环起、60 尺和一轮时长');
    save.onSave='none';
  }
  const statuses = boon || command ? [{status:id}] : spray ? [{status:'blinded'}] : sleep ? [{status:'unconscious'},{status:'prone'}] :
    whip ? mindWhipRider(ctx,activity,shape,cost,when,save,scene.grid) :
    burst ? burstRider(id,activity,shape,cost,when,save,scene.grid) :
    enhance || attack && (rule.release || ['guiding-bolt','ray-of-frost'].includes(id))
    || id==='thunderwave' && save?.ability==='con' ? [] : readStatuses(a,cost.level,id);
  if (id==='eyebite') gazeRules(original,when,statuses);
  if (rule.construct) {
    const dc=save?.dc;
    if (!Number.isSafeInteger(dc) || dc<1) reject('无法确认守卫豁免 DC');
    save={ability:rule.construct.save,dc,onSave:rule.construct.onSave??'half'};
  }
  if (rule.curse) {
    if (cost.level>4) reject('高环降咒的专注和跨战斗持续时间请用角色卡处理');
    if (cost.level===4) when.rounds=100;
  }
  if (rule.zoneCard?.pyro && save) statuses.push({status:'blinded'});
  const damage = !!rule.construct || a.damage?.parts?.length > 0;
  const cleansingHeal=item.type==='spell' && id==='heal';
  if (cleansingHeal || when.terrain==='rubble') {
    const unit=feet(scene.grid.units);
    if (item.type!=='spell' || s.source?.rules!=='2014' || s.activities.size!==1 || when.rounds ||
        a.activation.type!=='action' || a.range?.special || a.target.affects?.special || a.requiresConcentration ||
        !s.properties?.has('vocal') || !s.properties.has('somatic') || !cost.slot ||
        cost.base!==(cleansingHeal?6:3) || Math.abs(shape.range*unit-(cleansingHeal?60:120))>.001 ||
        statuses.length || a.effects?.length || a.effects?.size)
      reject('请核对旧版医疗术或土石喷发的成分、环位与附加效果');
    if (cleansingHeal) {
      const h=activity.healing,e=item.effects?.values().next().value,change=e?.changes?.[0];
      if (s.source.book!=='PHB' || s.school!=='evo' || heal!=='healing' || shape.kind!=='token' ||
          a.target.affects?.type!=='creature' || Number(a.target.affects.count)!==1 ||
          !h?.custom?.enabled || h.custom.formula!=='70' || h.bonus || h.number || h.denomination ||
          h.scaling?.mode!=='whole' || h.scaling.number || h.scaling.formula!=='10' ||
          e && (item.effects.size!==1 || !e.transfer || scriptedEffect(e) || e.statuses?.size ||
            e.changes?.length!==1 || change.key!=='' || change.mode!==2 || change.value!==''))
        reject('医疗术需确认固定治疗量及可解除的状态');
    } else if (s.source.book!=='XGE' || s.school!=='trs' || shape.kind!=='cube' || !shape.centered ||
        Math.abs(shape.size*unit-20)>.001 || !s.properties.has('material') || save?.ability!=='dex' ||
        save.onSave!=='half' || item.effects?.size || activity.damage?.parts?.length!==1 ||
        !damagePart(activity.damage.parts[0],3,12,'bludgeoning',1) || !scene.createEmbeddedDocuments)
      reject('土石喷发需确认立方体、敏捷豁免和永久碎石地形');
  }
  const toll=id==='toll-the-dead', thorn=id==='thorn-whip', wave=id==='destructive-wave';
  const sword=['sword-burst','sword-burst-tce'].includes(id),clap=id==='thunderclap';
  if (item.type==='spell' && (toll || thorn || wave || sword || clap)) {
    const parts=activity.damage?.parts, unit=feet(scene.grid.units),source=s.source;
    if (source?.rules!=='2014' || when.rounds || a.requiresConcentration || statuses.length ||
        a.activation.type!=='action' || a.range?.special || a.target.affects?.special || item.effects?.size ||
        s.properties?.has('vocal')!==(toll || thorn || wave || sword) || s.properties.has('somatic')!==(toll || thorn || clap) ||
        s.properties.has('material')!==thorn ||
        s.activities.size!==(toll?2:1) || cost.base!==(wave?5:0) || parts?.length!==(wave?2:1) ||
        !thorn && save?.onSave!==(wave?'half':'none')) reject('请核对旧版法术的伤害、时限与费用');
    if (toll) {
      const other=[...s.activities.values()].find(b=>b.id!==activity.id),p=other?.damage?.parts?.[0];
      if (source.book!=='XGE' || s.school!=='nec' || save.ability!=='wis' || shape.kind!=='token' ||
        Math.abs(shape.range*unit-60)>.001 || !damagePart(parts[0],1,8,'necrotic',1) ||
        other?.type!=='damage' || other.damage.parts.length!==1 || other.effects?.length || isScripted(item,other) ||
        resourceIndices(other).length || other.activation?.condition || p.custom?.enabled || p.bonus ||
        Number(p.number)!==1 || Number(p.denomination)!==12 || p.types?.size && !p.types.has('necrotic') ||
        p.types?.size>1 || p.scaling?.mode!=='whole' || Number(p.scaling.number)!==1 || p.scaling.formula)
        reject('亡者丧钟需要核对两种伤害骰与感知豁免');
    } else if (thorn) {
      if (source.book!=='PHB' || s.school!=='trs' || !attack || a.actionType!=='msak' ||
        shape.kind!=='token' || Math.abs(shape.range*unit-30)>.001 ||
        !damagePart(parts[0],1,6,'piercing',1)) reject('请核对荆棘之鞭的近战攻击和射程');
    } else if (wave) {
      if (source.book!=='PHB' || s.school!=='evo' || !shape.self || shape.kind!=='sphere' || Math.abs(shape.size*unit-30)>.001 ||
        save.ability!=='con' || !damagePart(parts[0],5,6,'necrotic') || !damagePart(parts[1],5,6,'thunder'))
        reject('请核对湮灭波的两种伤害、范围与体质豁免');
      statuses.push({status:'prone',onSave:false});
    } else {
      const size=shape.size*unit;
      if (shape.kind!=='sphere' || save.ability!==(clap?'con':'dex') || s.school!==(clap?'evo':'con') ||
        (clap?source.book!=='XGE':!['SCAG','TCE'].includes(source.book)) ||
        !damagePart(parts[0],1,6,clap?'thunder':'force',1) ||
        !(shape.self && Math.abs(size-5)<.001 || sword && Math.abs(size-6)<.001 &&
          (source.book==='SCAG' && shape.self || source.book==='TCE' && Math.abs(shape.range*unit-5)<.001)))
        reject('请核对施法者身边五尺的爆发范围');
      shape.self=true;shape.range=0;shape.size=5/unit;
      when.omitCaster=true;
    }
  }
  const radiance=id==='word-of-radiance',bloom=id==='wither-and-bloom';
  if (radiance || bloom) {
    const scale=feet(scene.grid.units),ft=shape.size*scale,part=activity.damage?.parts?.[0];
    if (item.type!=='spell' || s.source?.rules!=='2014' || a.activation.type!=='action' || statuses.length ||
        save?.ability!=='con' || shape.kind!=='sphere' || a.requiresConcentration || when.zone ||
        activity.damage?.parts?.length!==1 || Number(part.denomination)!==6 || part.custom?.enabled ||
        part.types?.size!==1 || (bloom ? cost.base!==2 || !part.types.has('necrotic') || save.onSave!=='half' ||
          Math.abs(ft-10)>.001 || Math.abs(shape.range*scale-60)>.001 || part.number!==2 :
          cost.base!==0 || !shape.self || !part.types.has('radiant') || save.onSave!=='none' ||
          Math.abs(ft-5)>.001 && !(Math.abs(ft-6)<.001 && s.source.book==='XGE')))
      reject('请核对选择性范围、来源与伤害设置');
    if (radiance) shape.size=5/scale;
  }
  if (id==='insect-plague') {
    const unit=feet(scene.grid.units), part=activity.damage?.parts?.[0];
    if (item.type!=='spell' || s.source?.rules!=='2014' || cost.base!==5 || !original.requiresSpellSlot ||
      !original.consumption?.spellSlot || resourceIndices(original).length || !a.requiresConcentration ||
      a.activation.type!=='action' || when.rounds!==100 || shape.kind!=='sphere' ||
      !(Math.abs(shape.size*unit-20)<.001 && Math.abs(shape.range*unit-300)<.001) ||
      a.range?.special || a.target?.affects?.special || !['','any','creature'].includes(a.target?.affects?.type??'') ||
      save?.ability!=='con' || save.onSave!=='half' || statuses.length || a.effects?.length || a.effects?.size ||
      item.flags?.dae?.macro?.command || item.effects?.size || !damage || a.damage.parts.length!==1 ||
      Number(part?.number)!==4 || Number(part.denomination)!==10 || part.custom?.enabled || part.bonus ||
      part.types?.size!==1 || !part.types.has('piercing') || part.scaling?.mode!=='whole' ||
      Number(part.scaling?.number)!==1 || part.scaling?.formula)
      reject('请核对昆虫疫群的旧版范围、专注、环位、体质豁免与 4d10 穿刺伤害');
  }
  if (item.type==='spell' && (id==='silence' || id==='greater-invisibility') &&
    (a.type!=='utility' || a.activation.type!=='action' || a.roll?.formula || a.formula || a.range?.special ||
      (id==='silence' ? cost.base!==2 || when.rounds!==100 || Math.abs(shape.range*feet(scene.grid.units)-120)>.001 ||
        Math.abs(shape.size*feet(scene.grid.units)-20)>.001 : cost.base!==4 || when.rounds!==10 || a.range?.units!=='touch')))
    reject('请核对沉默术或高等隐形术的范围、时长与附加效果');
  if (cleanse) {
    const lesser=id==='lesser-restoration';
    if (a.type!=='utility' || statuses.length || damage || a.requiresConcentration || when.rounds ||
      item.system.activities.size!==1 || cost.base!==(lesser?2:id==='greater-restoration'?5:3) ||
      a.activation.type!==(lesser && modern?'bonus':'action') ||
      (id!=='dispel-magic' ? a.range?.units!=='touch' : !(Math.abs(shape.range*feet(scene.grid.units)-120)<.001)) ||
      a.roll?.formula || a.formula || a.target?.affects?.special || !s.properties?.has('vocal') ||
      !s.properties.has('somatic')) reject('请核对解除法术的动作、成分、距离与附加效果');
  }
  if ((attack || missile || heal) && statuses.length && !rule.attackOnly && !rule.hitConditions || (support || enhance || heal) && damage)
    reject('还需核对直接命中后的附加效果');
  const after=followup(id);
  if (after) {
    if (!attack || modern || activity===original || statuses.length || after.delayed && when.rounds ||
        after.channel && when.rounds!==10) reject('持续攻击的主活动与期限不符');
    if (after.delayed) Object.assign(when,{rounds:1,targetEnd:true});
    statuses.push({status:after.channel?'channel':'deferredDamage'});
  }
  const secondary=hitSave(activity);
  if (secondary) {
    const profile=linkedAttack(id);
    if (!profile || !attack || modern || statuses.length || when.rounds) reject('无法核对命中后的豁免');
    when.rounds=profile.rounds;
    when.untilEnd=profile.untilEnd;
    statuses.push({status:profile.status});
  }
  if (item.type==='spell' && rule.onHit)
    applyHitProfile(rule.onHit,a,attack,shape,when,statuses,cost.base,feet(scene.grid.units),reject);
  if (item.type==='spell' && id==='faerie-fire') {
    const unit=feet(scene.grid.units);
    if (s.source?.rules!=='2014' || a.activation.type!=='action' || a.range?.special || a.target?.affects?.special ||
      statuses.length || a.effects?.length || a.effects?.size || a.roll?.formula || a.formula ||
      cost.base!==1 || when.rounds!==10 || !a.requiresConcentration || save?.ability!=='dex' ||
      damage || !(Math.abs(shape.range*unit-60)<.001) || shape.kind!=='cube' || !(Math.abs(shape.size*unit-20)<.001) ||
      !['','creature','creatureOrObject','any'].includes(a.target?.affects?.type??''))
      reject('请核对旧版法术的命中、豁免、附加效果和结束时机');
    // The outline has no half-damage branch, even on old cards marked half.
    save.onSave='none';
    statuses.push({status:'faerieFire'});
  }
  const sensory=split && id==='blindness-deafness' && statuses.length===2;
  if (item.type==='spell' && (id==='invisibility' || id==='blindness-deafness')) {
    const veil=id==='invisibility', count=Number(a.target?.affects?.count);
    if (a.activation.type!=='action' || a.range?.special || a.target?.affects?.special ||
      a.roll?.formula || a.formula || cost.base!==2 || damage || a.requiresConcentration!==veil ||
      statuses.some(e=>e.onSave) || when.rounds!==(veil?600:10) ||
      (veil || sensory || key==='blindnessdeafness') && (s.source?.rules!=='2014' ||
        s.activities.size!==1 || item.effects?.size!==statuses.length || [...a.effects??[]].length!==statuses.length ||
        [...a.effects??[]].some(l=>l.level?.min || l.level?.max) ||
        [...item.effects.values()].some(e=>e.duration?.seconds!=null && e.duration.seconds!==when.rounds*6) ||
        !(count>=1 && count<=cost.level-1) || !s.properties?.has('vocal') ||
        s.school!==(veil?'ill':'nec') || a.target.affects.type!=='creature') ||
      (veil ? !support || a.range?.units!=='touch' || !s.properties.has('somatic') ||
        !s.properties.has('material') || statuses.length!==1 || statuses[0].status!=='invisible' :
        !split || Math.abs(shape.range*feet(scene.grid.units)-(modern?120:30))>.001 ||
        sensory && !['blinded','deafened'].every(status=>statuses.some(e=>e.status===status))))
      reject('请核对隐形术或目盲与耳聋的范围、时长和状态');
    if (sensory) statuses.splice(0,2,{status:'blinded',onSave:false});
    if (!veil) save.onSave='none';
  }
  if (split && !whip && (cost.base!==split.level || damage!==!!split.damage ||
    save.ability!==split.save || split.concentration && !a.requiresConcentration ||
    id==='blindness-deafness' && (statuses.length!==1 || !['blinded','deafened'].includes(statuses[0].status)) ||
    id==='chain-lightning' && (save.onSave!=='half' || statuses.length))) reject('多目标法术、豁免或状态与规则不符');
  if (split && id==='acid-splash' && (modern || when.rounds || save.onSave!=='none' || statuses.length ||
    a.requiresConcentration || a.damage.parts.length!==1 || a.damage.parts[0].types?.size!==1 ||
    !a.damage.parts[0].types.has('acid') || Number(a.damage.parts[0].denomination)!==6 ||
    Math.abs(shape.range*feet(scene.grid.units)-60)>.001))
    reject('酸液飞溅需核对旧版单体或相邻双目标、敏捷豁免和伤害');
  if (split && id==='bane') {
    if (statuses.length) reject('灾祸术含额外状态');
    statuses.push({status:'bane'});
  }
  if (item.type==='spell' && when.zone && !rule.noFocus && !a.requiresConcentration)
    reject('持续区域缺少专注要求');
  if (id==='ice-storm' && (shape.kind!=='cylinder' || a.requiresConcentration || !damage ||
    save?.ability!=='dex' || save.onSave!=='half' || statuses.length))
    reject('请核对冰风暴的范围、伤害与豁免');
  // An empty height is prepared as the system's default five feet. The
  // legacy Ice Storm column is 40 feet tall. Only the floor becomes ice.
  if (id==='ice-storm' && s.source?.rules==='2014' && s.source.book==='PHB' && cost.base===4 &&
      !s.target?.template?.height && !original.target?.override && activity.damage.parts.length===2 &&
      damagePart(activity.damage.parts[0],2,8,'bludgeoning',1) && damagePart({...activity.damage.parts[1],scaling:{}},4,6,'cold') &&
      !activity.damage.parts[1].scaling?.mode && !activity.damage.parts[1].scaling?.number &&
      ['', '1d8'].includes(activity.damage.parts[1].scaling?.formula??'') &&
      Math.abs(shape.size*feet(scene.grid.units)-20)<.001 && Math.abs(shape.range*feet(scene.grid.units)-300)<.001)
    shape.height=40/feet(scene.grid.units);
  if (when.obscures && !rule.zoneCard && (save || damage || statuses.length) ||
    Object.hasOwn(rule,'save') && (rule.save===null ? !!save : save?.ability!==rule.save) ||
    rule.focus && !a.requiresConcentration || rule.damage!=null && damage!==rule.damage) reject('法术触发条件或持续效果不符');
  if (when.travel && (shape.self || !damage || save || !a.requiresConcentration || statuses.length ||
    a.damage.parts.length!==1 || !a.damage.parts[0].types?.has('piercing'))) reject('请核对荆棘丛生的地面伤害活动');
  const orb=attack && id==='chromatic-orb' && a.damage?.parts?.length===1 &&
    a.damage.parts[0].types?.size>1 && [...a.damage.parts[0].types].every(type=>orbTypes.includes(type));
  if (item.type==='spell' && id==='chromatic-orb' && (modern || !orb || cost.base!==1 || a.actionType!=='rsak' ||
    a.damage.parts[0].types.size!==orbTypes.length || when.rounds || a.requiresConcentration || statuses.length))
    reject('繁彩球需核对旧版单次攻击和六种伤害类型，新版弹射请由 GM 判定');
  const elements = when.follow || orb ? [...(a.damage?.parts?.[0]?.types ?? [])] : null;
  if (when.follow && (!a.requiresConcentration || !shape.self || shape.kind!=='sphere' || save?.ability!=='wis' ||
    !damage || a.damage.parts.length!==1 || !elements.length || elements.some(t=>!['radiant','necrotic'].includes(t)) ||
    statuses.length || !(ctx.CONFIG ?? globalThis.CONFIG).DND5E.conditionEffects?.halfMovement?.has(ID+'-guardians')))
    reject('请核对灵体卫士的光环、伤害类型与移动效果');
  if (statuses.some(r=>r.status==='halfSpeed' || r.status==='slowed') && !(ctx.CONFIG??globalThis.CONFIG).DND5E.conditionEffects?.halfMovement?.has(ID+'-half-speed'))
    reject('系统速度减半状态未就绪');
  if (id==='silence' && (save || damage || statuses.length!==1 || statuses[0].status!=='deafened') ||
    id==='web' && (!save || save.ability!=='dex' || statuses.length!==1 || statuses[0].status!=='restrained'))
    reject('请核对持续状态和豁免设置');
  if (damage && !rule.construct && (typeof a.getDamageConfig !== 'function' || !when.follow && !orb && a.damage.parts.some(p => p.types?.size !== 1)))
    reject('伤害类型有待选择');
  const temp=item.type==='spell' && temporarySpell(id);
  if (temp && (heal!=='temphp' || modern || !shape.self || when.rounds!==600 ||
      !Number.isFinite(ctx.game.time?.worldTime) || actor.system.attributes.hp.temp>0 || nativeForm(actor)))
    reject('已有临时生命或形态、期限不明，请在角色卡决定是否替换');
  if (rule.timeStop && (!shape.self || when.rounds || a.requiresConcentration || modern || attack || damage || save ||
      !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) || stoppedTime(turn.combat) ||
      !(feet(scene.grid.units)>0 && scene.grid.size>0 && scene.grid.distance>0)))
    reject('时间停止需要已启用的战术操作、可换算的格距且没有正在进行的额外回合');
  if (!rule.timeStop && !high && !cleanse && !blade && ((attack || missile) && !damage && !rule.attackOnly || !damage && !statuses.length && !when.obscures && !heal && !enhance && !rule.zoneCard && !rule.moveOnly
    || !when.zone && when.rounds && id!=='grasping-vine' && !rule.manipulation && !rule.sustain && !statuses.length && !enhance && !temp && !(attack && ['guiding-bolt','ray-of-frost',spiritualId].includes(id))
    || statuses.some(e => !when.rounds && !when.untilSave && e.status !== 'prone'))) reject('需要手动执行后续效果');
  const caster=cost.loan?.holder??actor;
  if (a.requiresConcentration && (ctx.game.settings.get('dnd5e','disableConcentration')
    || !caster.system.attributes?.concentration?.limit || !when.rounds)) reject('专注未就绪');
  const effects = [...(caster.concentration?.effects ?? [])];
  const replace = a.requiresConcentration && effects.length >= caster.system.attributes.concentration.limit ? effects[0]?.id : null;
  if (replace && effects.length !== 1) reject('请选择要结束的专注');
  const base={ item:source, activity:original, scaled:a, id, modern, shape, when, save, damage, statuses, cost, replace, elements, orb,
    magical:item.type==='spell' || (item.type==='feat' || !!gear) && item.flags?.[ID]?.combat?.magical===true,
    attack,missile,heal,enhance,concentration:!!a.requiresConcentration, bonus:a.activation.type === 'bonus' };
  if (item.type==='spell') applySpellRule(base,activity,feet(scene.grid.units),reject);
  if (armament) {
    if (!enhance || activity===original || modern || damage || save || statuses.length ||
        !shape.self!==(id==='true-strike') || !when.rounds || base.concentration!==armament.components.includes('c') ||
        armament.level && !cost.slot) reject('请核对旧版武器强化活动与费用');
    base.armament=true;
    if (id==='true-strike') when.untilEnd=true;
    if (armament.decision) base.cardDecision=armament.decision;
  }
  if (id==='confusion' && rule.source) shape.size=(cost.level-2)*5/feet(scene.grid.units);
  if (blade || id==='shadow-blade') {
    if (activity===original || modern || damage || statuses.length || save || (blade?
        cost.level!==0 || shape.self || shape.range*feet(scene.grid.units)!==5 || base.concentration :
        !enhance || !base.concentration || !shape.self || !cost.slot || when.rounds!==10))
      reject('请核对武器法术和原生费用');
    if (blade) {
      base.blade=true;
      base.cardDecision='这张旧卡只列出部分伤害。将用装备中的近战武器进行一次攻击，命中后结算法术附伤。';
    }
  }
  if (rule.attackOnly) {
    if (!attack || damage || !statuses.length) reject('未确认无伤害攻击的命中效果');
    when.onHit=true;
    base.attackOnly=true;
  }
  if (rule.recovery) {
    const stats=actor.system.attributes;
    const ability=a.spellcastingAbility || s.ability || stats.spellcasting;
    const dc=actor.system.abilities?.[ability]?.dc ?? stats.spell?.dc ?? stats.spelldc ?? (8+stats.prof+actor.system.abilities?.[ability]?.mod);
    if (!Number.isSafeInteger(dc) || dc<1) reject('无法核对持续效果的豁免难度');
    base.recovery={ability:rule.recovery,dc};
  }
  if (rule.restoration) {
    base.restoration=rule.restoration;
    base.cleansingHeal=['pool','full'].includes(rule.restoration);
  }
  if (rule.centers) base.centers=rule.centers;
  if (rule.limitTargets) Object.assign(base,{selective:true,limitTargets:rule.limitTargets});
  if (rule.box) {
    const [size,width,height]=rule.box.map(n=>n/feet(scene.grid.units));
    Object.assign(shape,{kind:'cube',centered:true,size,width,height});
  }
  if (rule.weaponDie) Object.assign(base,{weaponDie:true,elements:['piercing','slashing','bludgeoning']});
  if (rule.decision) base.cardDecision=rule.decision;
  if (id==='elemental-bane' && item.type==='spell')
    Object.assign(base,{elements:['acid','cold','fire','lightning','thunder'],hitElement:true});
  if (['jims-magic-missile','x1-jims-magic-missile'].includes(id) && item.type==='spell') {
    if (!attack) reject('请核对吉姆的魔法飞弹的攻击活动');
    base.cardDecision='每枚飞弹分别进行远程法术攻击。任一攻击天然 1，全部飞弹落空并反噬。';
  }
  if (id==='ice-knife' && item.type==='spell') {
    base.iceDC=source.system.activities.get('uMKeS04QogHhGnPM')?.save?.dc?.value;
    if (!Number.isSafeInteger(base.iceDC) || base.iceDC<1 || !attack)
      reject('请核对冰刃的施法豁免难度');
  }
  if (sacrifice) {
    if (modern || s.source?.book!=='XGE' || s.activities.size!==1 || item.effects.size || a.effects?.length ||
        a.type!=='damage' || a.activation.type!=='action' || cost.base!==3 || when.rounds || a.requiresConcentration ||
        a.target.template?.type || a.target.affects?.special || !['self','creature','ally'].includes(a.target.affects?.type) ||
        a.range?.special || a.range.units!=='ft' || Number(a.range.value)!==30 ||
        a.damage.parts.length!==1 || !damagePart(activity.damage.parts[0],4,8,'necrotic',1))
      reject('生命转换需确认 2014 版黯蚀自伤和 30 尺内的另一名受术者');
  }
  if (cardDecision(activity)) base.cardDecision=cardDecision(activity);
  if (id==='blinding-smite') base.cardDecision='请核对致盲斩旧卡的关联豁免。按近战武器命中追加 3d8 光耀，体质豁免失败时目盲，回合末可再豁免。';
  if (id==='banishing-smite') base.cardDecision='放逐斩旧卡的触发条件与升环字段有歧义。按固定 5d10 力场、攻击后生命不超过 50 时暂离战场处理。请确认位面归属和返回位置，异界归返另判。';
  if (id==='holy-weapon') base.cardDecision='神圣武器原附魔写作 2d6。按正文每次武器命中追加 2d8 光耀，爆发为 4d8 光耀。照明由 GM 核对。';
  if (rule.zoneCard?.decision) base.cardDecision=rule.zoneCard.decision;
  if (when.spirit) base.spirit=spiritLimit(base,actor);
  if (when.panels) base.cardDecision=when.barrier==='stone'?
    '仅处理 10 块长高各 10 尺、厚 6 英寸的直墙。请确认有石质支撑且不会围困生物。每块 AC 15，180 生命。专注满 10 分钟后永久墙体须 GM 接管。':
    '仅处理 10 块长高各 10 尺的直墙。切入人物时推向墙的标记侧。每块 AC 12，30 生命，火焰易伤。破口仍有寒气。';
  if (id==='wall-of-thorns' && cost.level>6)
    base.cardDecision='棘墙术的旧卡没有填写升环骰数。按 2014 版每升一环，建立时穿刺和持续挥砍各增加 1d8。';
  base.worldModern=ctx.game.settings.get('dnd5e','rulesVersion')==='modern';
  if (enchantments.has(id)) {
    if (!enhance || activity===original || modern || !cost.slot || when.rounds!==600 || !a.requiresConcentration ||
        shape.self || a.range?.units!=='touch' || save || damage || statuses.length) reject('无法确认一小时的单件武器附魔');
    base.enchant=true;
    if (id==='elemental-weapon') Object.assign(base,{elements:weaponElements,hitElement:true});
  }
  if (id===shroudId) {
    if (!enhance || activity===original || modern || !cost.slot || when.rounds!==10 || !a.requiresConcentration ||
        !shape.self || save || damage || statuses.length) reject('无法确认魂灵环绕的自身强化与专注');
    Object.assign(base,{shroud:true,elements:shroudElements,hitElement:true});
  }
  if (id==='fog-cloud' && when.obscures && !modern && activity!==original) shape.size*=cost.level;
  if (sleep) {
    if (!cost.slot || cost.base!==1 || modern || a.type!=='utility' || when.rounds!==10 || a.requiresConcentration ||
        save || damage || shape.kind!=='sphere' || Math.abs(shape.size*feet(scene.grid.units)-20)>.001 ||
        Math.abs(shape.range*feet(scene.grid.units)-90)>.001) reject('睡眠术的环位、范围或持续时间有变');
    base.hpPool={n:5+2*(cost.level-1),sides:8};
  } else if (spray) {
    if (!cost.slot || cost.base!==1 || modern || when.rounds!==1 || save || damage ||
        shape.kind!=='cone' || !shape.self || Math.abs(shape.size*feet(scene.grid.units)-15)>.001)
      reject('请核对七彩喷射的锥形区域与生命值池');
    base.hpPool={n:6+2*(cost.level-1),sides:10};
    when.untilEnd=true;
  }
  if (radiance || bloom) base.selective=true;
  if (wave && item.type==='spell') Object.assign(base,{wave:true,selective:true,elements:['necrotic','radiant']});
  if (thorn && item.type==='spell') base.thorn=true;
  if (toll && item.type==='spell') base.toll=true;
  if (cleansingHeal) base.cleansingHeal=true;
  if (bloom) {
    const mod=a.getRollData?.()?.mod;
    if (!Number.isSafeInteger(mod) || Math.abs(mod)>30) reject('无法核对施法属性调整值');
    base.bloom={limit:cost.level-1,mod};
  }
  if (temp) base.tempGrant=temp;
  if (after) Object.assign(base,{after,cardDecision:after.decision});
  if (secondary) base.hitSave=secondary;
  if (protection) Object.assign(base,protection);
  if (protection && id==='sanctuary') {
    const stats=actor.system.attributes;
    const ability=a.spellcastingAbility||s.ability||stats.spellcasting;
    base.wardDC=actor.system.abilities?.[ability]?.dc??stats.spell?.dc??stats.spelldc??
      (8+stats.prof+actor.system.abilities?.[ability]?.mod);
    if (!Number.isSafeInteger(base.wardDC) || base.wardDC<1) reject('无法核对庇护术难度');
  }
  if (sensory) base.sensory=true;
  if (command) base.command=true;
  if (id==='insect-plague' && activity!==original) base.legacyConflict=true;
  if (support || cleanse) base.support=true;
  if (cleanse) base.cleanse=true;
  if (split) {
    base.count=(split.count??1)+(split.fixed?0:cost.level-cost.base);
    if (Number(a.target?.affects?.count)>base.count) reject('目标数量与施法环级不符');
  }
  if (high) {
    const reason=highMagicError(base);
    if (reason) reject(reason);
    base.high=true;
  }
  if (id===spiritualId) {
    if (activity===original || modern || cost.base!==2 || !cost.slot && storedLevel==null || !base.bonus ||
        !attack || a.actionType!=='msak' || base.concentration || when.rounds!==10 || statuses.length ||
        shape.kind!=='token' || Math.abs(shape.range*feet(scene.grid.units)-60)>.001)
      reject('请核对 2014 版灵体武器的环位、动作、攻击、距离和持续时间');
    base.spiritualWeapon=true;
    if (cost.level>2) base.cardDecision='灵体武器旧卡设置为每升一环增加 1d8，按 2014 版正文每升两环增加 1d8。本次为 '+
      Math.floor(cost.level/2)+'d8 + 施法属性调整值。';
  }
  const spell=classMagic(ctx,turn,base,options);
  if (rule.sustain) sustainSpell(ctx,turn,spell,options);
  if (rule.fullDamage && spell.save) spell.save={...spell.save,onSave:'full'};
  if (spell.tether && spell.save) spell.save={...spell.save,onSave:'full'};
  if (wordsOfCreation(ctx.game,actor,id) && item.type==='spell') {
    spell.count=2;
    spell.wordsOfCreation=true;
  }
  if (spell.spiritualWeapon) spell.shape={...spell.shape,range:spell.shape.range+5/feet(scene.grid.units)};
  if ((burst || whip) && spell.meta?.split('+').includes('extended-spell')) reject('这项法术不能延效');
  if (when.untilSave) spell.recovery=spell.save;
  if (rule.saveLater || high && id==='power-word-stun') {
    if (spell.heightened) reject('升阶针对的首次豁免在后续回合');
    spell.recovery=spell.save;
    spell.save=null;
    if (high) spell.statuses=[{status:'stunned'}];
  }
  return applyRulings(ctx,spell);
}

export function spellBlock(ctx, turn, spell) {
  const { game } = ctx;
  if (turn.commanded) return '命令术限制本回合行动与移动';
  if (!game.users.activeGM || game.paused || !game.socket?.connected || !ctx.canvas.ready) return '游戏暂停或 GM 未就绪';
  if (game.settings.get(ID,'spatialSpells') === 'off') return '本世界已选择原生法术结算';
  if (game.user !== game.users.activeGM && game.settings.get('core','rollMode') === 'selfroll') return '个人暗骰请使用角色卡';
  if (turn.current.defeated || incapacitated(turn.actor.statuses) || !(turn.actor.system.attributes.hp?.value > 0)) return '施法者无法行动';
  if (turn.record?.pending || turn.reactionPending || ctx.targetPolicy?.busy || ctx.targetSelector?.isActive
    || ['pending','paused'].includes(turn.source.document.movement?.state)) return '请先完成上一项操作';
  if (spell.attract && !ctx.allowMovement) return '引力裂沟需要启用原生移动';
  if ((spell.when?.barrier==='gust' || spell.when?.vortex || spell.when?.panels || spell.when?.dust || spell.when?.pull ||
      spell.when?.capture || spell.when?.reverse || spell.id==='maelstrom') && !ctx.allowMovement) return '此区域需要启用原生移动';
  if (spell.bonus ? turn.bonus : turn.action) return spell.bonus ? '附赠动作已用' : '动作已用';
  if (!spell.subtle && (spell.cost.copy?.item??spell.scaled?.item??spell.item).system.properties?.has('vocal') && silenced(turn.actor)) return '沉默中不能使用言语成分';
  return spellLimit(game,turn,spell.payment ?? spell.activity,spell.cost.slot);
}

