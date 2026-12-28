import { techniques as techniqueCards } from './abilities/techniques.js';
import { ATTACK_MODULE as ID, keyOf, levelOf, traitsOf, trait, ongoing } from './combat-traits.js';
export { keyOf, levelOf, traitsOf, trait, ongoing };
import { feet, incapacitated, unseen } from './basic-attack-rules.js';
import { featureRecord } from './spell-catalog.js';
import { isScripted } from './combat-compat.js';
import { oldResourceLink, oldDeclaration, oldSorceryCost } from './class-legacy.js';
import { hasOldOath, oldOath, oathPrice } from './class-oath-cards.js';
import { legacyMartial,oldMartialId } from './class-martial-legacy.js';
export {isScripted};

// The Chinese compendium has both empty identifiers and leading dashes.
// Only an exact feat record (never arbitrary text from its description) can
// stand in for an empty identifier. Numbers always come from the live Actor.
const special = new Map([
  ['治愈之手(EGW阿斯莫) Healing Hands','healing-hands-egw'],['神圣感知 Divine Sense','divine-sense'],
  ['原初意识 Primeval Awareness','primeval-awareness'],
  ['黑暗强运 Dark One\'s Own Luck','dark-ones-own-luck'],['警觉赐福 Vigilant Blessing','vigilant-blessing'],
  ['黑夜明目 Eyes of Night','eyes-of-night'],['不屈 Indomitable','indomitable'],
  ['灵巧动作-疾走','cunning-action-dash'],['灵巧动作-撤离','cunning-action-disengage'],
  ['灵巧动作-躲藏','cunning-action-hide'],['奥术回想 Arcane Recovery','arcane-recovery'],
  ['神圣打击（战争）Divine Strike','divine-strike'],['神圣打击（风暴）Divine Strike','divine-strike'],
  ['神圣打击（诡术）Divine Strike','divine-strike'],
  ['荒野形态 Wild Shape','wild-shape'],['偷袭 Sneak Attack','sneak-attack'],['语出惊人 Cutting Words','cutting-words'],
  ['引导神力：驱散不死生物 Channel Divinity: Turn Undead','turn-undead'],
  ['自然恢复 Natural Recovery','natural-recovery'],['轻身坠 Slow Fall','slow-fall'],
  ['生命门徒 Disciple of Life','disciple-of-life'],['黑暗赐福 Dark One\'s Blessing','dark-ones-blessing'],
  ['武艺 Martial Arts','martial-arts'],['强效塑能 Empowered Evocation','empowered-evocation'],
  ['守护灵光 Aura of Protection','aura-of-protection'],['强力施法 Potent Spellcasting','potent-spellcasting'],
  ['持久狂暴 Persistent Rage','persistent-rage'],['精通至圣斩 Improved Divine Smite','improved-divine-smite'],
  ['险境感知 Danger Sense','danger-sense'],['战斗荒野形态 Combat Wild Shape','combat-wild-shape'],
  ['魔能祈唤: 斥力魔爆 Eldritch Invocations: Repelling Blast','repelling-blast'],
  ['魔能祈唤:苦痛魔爆 Eldritch Invocations: Agonizing Blast','agonizing-blast'],
  ['高效猎人防术: 反射闪避 Superior Hunter\'s Defense: Evasion','evasion'],
  ['高效猎人防术: 直觉闪避 Superior Hunter\'s Defense: Uncanny Dodge','uncanny-dodge'],
  ['神圣打击 Divine Strike','divine-strike'],
  ['气 Ki','ki'],['Ki','ki'],['气','ki'],['武僧专注','monks-focus'],['Monk’s Focus','monks-focus'],
  ['额外攻击 Extra Attack','extra-attack'],['额外攻击','extra-attack'],
  ['法术塑形 Sculpt Spells','sculpt-spells'],['塑形法术 Sculpt Spells','sculpt-spells'],
  ['强力戏法 Potent Cantrip','potent-cantrip'],['赋能塑能 Empowered Evocation','empowered-evocation'],
  ['痛苦魔爆 Agonizing Blast','agonizing-blast'],['魔能祈唤: 痛苦魔爆 Eldritch Invocations: Agonizing Blast','agonizing-blast'],
  ['斥力魔爆 Repelling Blast','repelling-blast'],['动作如潮','action-surge'],['灵巧动作 Cunning Action','cunning-action'],
  ['驱散亡灵 Turn Undead','turn-undead'],['闪避 Evasion','evasion'],['反射闪避 Evasion','evasion'],
  ['摧毁亡灵 Destroy Undead','destroy-undead'],['摧毁不死生物 Destroy Undead','destroy-undead'],
  ['Destroy Undead','destroy-undead'],['Turn Immunity','turn-immunity'],['驱散免疫 Turn Immunity','turn-immunity'],
  ['灼烧亡灵 Sear Undead','sear-undead'],['Sear Undead','sear-undead'],
  ['野性本能 Feral Instinct','feral-instinct'],['野性直觉 Feral Instinct','feral-instinct'],
  ['战地施法者 War Caster','war-caster'],['魔能祈唤: 魔能心智 Eldritch Invocations: Eldritch Mind','eldritch-mind'],
  ['圣武士的惩击','paladins-smite'],['缓落 Slow Fall','slow-fall'],['缓落术 Slow Fall','slow-fall'],
  ['灵巧动作','cunning-action'],['Cunning Action','cunning-action'],['Nimble Escape','nimble-escape'],
  ['武僧专注 Monk’s Focus','monks-focus'],['狂暴 Rage','rage'],['鲁莽攻击 Reckless Attack','reckless-attack'],
  ['回气 Second Wind','second-wind'],['动作如潮 Action Surge','action-surge'],['圣疗 Lay on Hands','lay-on-hands'],
  ['诗人激励 Bardic Inspiration','bardic-inspiration'],['疾风连击 Flurry of Blows','flurry-of-blows'],
  ['震慑拳 Stunning Strike','stunning-strike'],['巨像屠夫 Colossus Slayer','colossus-slayer'],
  ['直觉闪避 Uncanny Dodge','uncanny-dodge'],['天生魔力 Innate Sorcery','innate-sorcery'],
  ['魔力泉涌 Font of Magic','font-of-magic'],['荒野复苏 Wild Resurgence','wild-resurgence'],
  ...['Superior Inspiration','Words of Creation','Beast Spells','Archdruid','Improved Elemental Fury',
    'Divine Intervention','Blessed Healer','Supreme Healing','Preserve Life','Improved Blessed Strikes',
    'Restoring Touch','Cleansing Touch','Relentless Hunter','Precise Hunter','Foe Slayer','Favored Enemy',
    'Sorcerous Restoration','Sorcery Incarnate','Arcane Apotheosis','Magical Cunning','Eldritch Master',
    'Mystic Arcanum','Spell Mastery','Signature Spells','Perfect Focus','Perfect Self']
    .map(name=>[name,name.toLowerCase().replaceAll(' ','-')]),
  ['卓越激励 Superior Inspiration','superior-inspiration'],['创造真言 Words of Creation','words-of-creation'],
  ['兽形施法 Beast Spells','beast-spells'],['大德鲁伊 Archdruid','archdruid'],
  ['消失 Vanish','vanish'],['野性感官 Feral Senses','feral-senses'],['屠敌者 Foe Slayer','foe-slayer'],
  ['宿敌 Favored Enemy','favored-enemy'],
  ['超限导能 Overchannel','overchannel'],
  ['神佑 Divine Health','divine-health'],['奉献灵光 Aura of Devotion','aura-of-devotion'],
  ['守御灵光 Aura of Warding','aura-of-warding'],['至圣光轮 Holy Nimbus','holy-nimbus'],
  ['上古斗士 Elder Champion','elder-champion'],['复仇天使 Avenging Angel','avenging-angel'],
  ['引导神力:神圣武器 Channel Divinity: Sacred Weapon','sacred-weapon'],
  ['引导神力:仇敌誓言 Channel Divinity: Vow of Enmity','vow-of-enmity'],
  ['引导神力:破胆斥喝 Channel Divinity: Abjure Enemy','abjure-enemy'],
  ["引导神力:自然之怒 Channel Divinity: Nature's Wrath",'natures-wrath'],
  ['引导神力:驱散无信者 Channel Divinity: Turn the Faithless','turn-the-faithless'],
  ['引导神力:驱散不洁 Channel Divinity: Turn the Unholy','turn-the-unholy'],
  ['神力掌控 Harness Divine Power','harness-divine-power'],['驾驭神力 Harness Divine Power','harness-divine-power'],
  ['呢喃指引 Guiding Whispers','guiding-whispers'],['生死轮回 Circle of Mortality','circle-of-mortality'],
  ['先发激励 Superior Inspiration','superior-inspiration'],['激励之源 Font of Inspiration','font-of-inspiration'],
  ['万事通 Jack of All Trades','jack-of-all-trades'],['野兽施法 Beast Spells','beast-spells'],
  ['无踪步 Vanish','vanish'],['屠灭众敌 Foe Slayer','foe-slayer'],['勇气灵光 Aura of Courage','aura-of-courage'],
  ['神佑医者 Blessed Healer','blessed-healer'],['极效治疗 Supreme Healing','supreme-healing'],
  ['魔能掌控 Eldritch Master','eldritch-master'],['链之魔契 Pact of the Chain','pact-of-the-chain'],
  ['魔能祈唤: 饥渴魔刃 Eldritch Invocations: Thirsting Blade','thirsting-blade'],
  ['魔能祈唤: 饮命者 Eldritch Invocations: Lifedrinker','lifedrinker'],
  ['魔能祈唤:哈达之攫 Eldritch Invocations: Grasp of Hadar','grasp-of-hadar'],
  ['魔能祈唤:怠惰之枪 Eldritch Invocations: Lance of Lethargy','lance-of-lethargy'],
  ['魔能祈唤: 魔能长枪 Eldritch Invocations: Eldritch Spear','eldritch-spear'],
  ['魔能祈唤:阴影环绕 Eldritch Invocations: Shroud of Shadow','shroud-of-shadow'],
  ['魔能祈唤: 超凡跳跃 Eldritch Invocations: Otherworldly Leap','otherworldly-leap'],
  ['魔能祈唤: 卡瑟利之链 Eldritch Invocations: Chains of Carceri','chains-of-carceri'],
  ['神圣干预 Divine Intervention','divine-intervention'],['引导神力:维持生命 Channel Divinity: Preserve Life','preserve-life'],
  ['受祝福的医者 Blessed Healer','blessed-healer'],['至高治疗 Supreme Healing','supreme-healing'],
  ['净化之触 Cleansing Touch','cleansing-touch'],['术法复苏 Sorcerous Restoration','sorcerous-restoration'],
  ['魔能秘奥 Mystic Arcanum','mystic-arcanum'],['魔能大师 Eldritch Master','eldritch-master'],
  ['法术精通 Spell Mastery','spell-mastery'],['招牌法术 Signature Spells','signature-spells']
].map(([k,v])=>[k.replaceAll('：',':'),v]));
const equivalents=new Map([
  ['two-extra-attacks-11','two-extra-attacks'],['three-extra-attacks-20','three-extra-attacks'],
  ['ki-empowered-strikes','ki-empowered-strikes'],
  ['brutal-critical-1-die','brutal-critical'],['brutal-critical-2-dice','brutal-critical'],
  ['brutal-critical-3-dice','brutal-critical'],
  ['extra-attacktce','extra-attack'],
  ['channel-divinity-turn-undead','turn-undead'],['channel-divinity-divine-spark','divine-spark'],
  ['channel-divinity-preserve-life','preserve-life'],['arch-druid','archdruid'],
  ['elemental-fury-potent-spellcasting','potent-spellcasting'],['elemental-fury-primal-strike','primal-strike'],
  ['blessed-strikes-potent-spellcasting','potent-spellcasting'],['blessed-strikes-divine-strike','divine-strike'],
  ['ki-points','ki'],['focus-points','monks-focus'],['sorcery-points','font-of-magic'],
  ['metamagic','metamagic'],['quickened','quickened-spell'],['pact-magic-agonizing-blast','agonizing-blast'],
  ['natures-veil','natures-veil'],['wildshape','wild-shape'],['monk-s-focus','monks-focus'],
  ['hunters-prey-colossus-slayer','colossus-slayer'],['hunter-s-prey-colossus-slayer','colossus-slayer'],
  ['fighting-style-interception','interception'],['fighting-style-interception-tce','interception']
]);

// The hot path is a moving area over many characters. Cache only the
// identity lookup, never prepared resources or the contents of an Actor.
// Old compendium entries often have just a name and one activity.
const identities=new WeakMap();
export function featKey(item) {
  if (item?.type!=='feat' || !item.system) return '';
  if (oldMartialId(item)) return legacyMartial(item,globalThis.game)??'';
  const {identifier,activities}=item.system, cached=identities.get(item);
  if (cached && cached.identifier===identifier && cached.name===item.name &&
    (cached.types===null || cached.types.length===(activities?.size??0) &&
      cached.types.every(([id,type])=>activities?.get?.(id)?.type===type))) return cached.key;
  const raw=keyOf(item);
  let key=equivalents.get(raw) ?? raw.replace(/^(?:metamagic|ki|eldritch-invocations?)-+/,'');
  if (/^[6789]$/.test(raw) && item.name?.replace(/\s+/g,'')==='玄奥秘法('+raw+'环)MysticArcanum')
    key='mystic-arcanum-'+raw;
  let types=null;
  if (!key) {
    key=special.get(item.name?.trim().replaceAll('：',':').replace(/\s+/g,' '));
    if (!key) {
      types=Array.from(activities?.entries?.() ?? [],([id,a])=>[id,a.type]);
      for (const a of activities?.values?.() ?? []) {
        const found=featureRecord(item,a);
        if (found) {key=found.identifier;break;}
      }
    }
  }
  key=equivalents.get(key) ?? key ?? '';
  identities.set(item,{name:item.name,identifier,types,key});
  return key;
}

export function classSpell(item,cls) {
  if (item?.type!=='spell') return false;
  const clean=k=>String(k ?? '').trim().toLowerCase().replace(/^-+|-+$/g,'');
  const actor=item.actor, source=clean(item.system.sourceClass);
  if (source) return source===cls;
  const known=Object.keys(actor?.spellcastingClasses ?? actor?.classes ?? {});
  return known.length===1 && clean(known[0])===cls;
}
export function feat(actor,...keys) {
  for (const item of actor?.items?.values?.() ?? []) if (item.type==='feat' && keys.includes(featKey(item))) return item;
}
// A feat is an input to a specific rule, never a licence to bypass a linked
// activity. In particular a hidden rider must not enable a second free use.
export function usableFeature(item,game) {
  if (item?.type!=='feat' || item.system.uses?.autoDestroy ||
    item.flags?.[ID]?.combat?.require!=null) return false;
  const activities=item.system.activities;
  if (!activities?.size) return !isScripted(item);
  const id=featKey(item);
  if (hasOldOath(item,id)) return oldOath(item,id,game);
  let available=false;
  for (const a of activities.values()) {
    if ((isScripted(item,a) || String(a.activation?.condition??'').trim()) && !oldDeclaration(item,featKey(item),game) ||
      a.item && a.item!==item || a.actor && a.actor!==item.actor || a.isRider || a.dependentOrigin ||
      a.uses?.autoDestroy || a.otherActivityId==='' && [...activities.values()].some(b=>b!==a && b.isOtherActivityCompatible)) return false;
    for (const link of a.effects??[]) {
      const effect=link.effect??item.effects?.get?.(link._id);
      if (!effect || isScripted(effect) || effect.changes?.some(c=>/macro|script/i.test(c.key))) return false;
    }
    if (a.canUse!==false && a.visible!==false) available=true;
  }
  return available;
}
// The rules below explicitly pay the one pool they consume. Never bypass
// charges, components or additional requirements carried by a custom card.
// Compound class resources (Ki, Channel Divinity, etc.) may also contain
// independent activities, so only a compatible one can justify the choice.
export function matchesCost(item,pool,price,{channel,game}={}) {
  if (!usableFeature(item,game)) return false;
  const activities=item.system.activities;
  const key=featKey(item);
  if (hasOldOath(item,key)) return oathPrice(item,key,pool,price,pool && featKey(pool.item));
  if (key==='primeval-awareness') return !pool && price==='action' && oldDeclaration(item,key,game);
  if (oldMartialId(item)) {
    if (legacyMartial(item,game)!==key || !key) return false;
    // Both original Rage activities have empty consumption. Its single
    // short-rest use is not a charge source. Track the rising DC separately.
    if (key==='relentless-rage') return !pool && price==='free';
    if (key==='empty-body') {
      const target=activities.get('dnd5eactivity000').consumption.targets[0].target;
      return price==='action' && pool?.cost===4 && !pool.activity && featKey(pool.item)==='ki' &&
        (target===pool.item.id || target==='Compendium.dnd5e_classpack.class-abilityphb.Item.2N9lOBZ0UerzDM55');
    }
  }
  const grouped=['ki','monks-focus','channel-divinity','font-of-magic','font-of-inspiration'].includes(key);
  if (item.system.uses?.max && pool?.item!==item && !grouped) return false;
  if (!activities?.size) return true;
  return [...activities.values()].some(a=>{
    const {activation:x,consumption:c}=a;
    if (a.canUse===false || a.visible===false || a.requiresConcentration ||
      a.requiresSpellSlot && c?.spellSlot || a.uses?.max && (pool?.item!==item || pool?.activity!==a.id) ||
      x?.type && !['special','none'].includes(x.type) &&
      (x.type!==price || (x.value??1)!==1)) return false;
    const targets=c?.targets??[];
    if (!targets.length) return true;
    const [cost]=targets;
    if (!pool || targets.length!==1 || cost.optional || !/^[1-9]\d{0,2}$/.test(String(cost.value))) return false;
    if (price==='free' && oldSorceryCost(item,key,a,pool,game)) return true;
    // dnd5e's amount mode increments the initial numeric cost with each
    // scaling step. Only the one-for-one Lay on Hands pool is handled here.
    if (cost.scaling?.mode) {
      if (key!=='lay-on-hands' || cost.scaling.mode!=='amount' || Number(cost.value)!==1 ||
        cost.scaling.formula && Number(cost.scaling.formula)!==1) return false;
    } else if (Number(cost.value)!==pool.cost &&
      !(key==='lay-on-hands' && cost.type==='itemUses' && pool.item===item && oldDeclaration(item,key,game))) return false;
    if (cost.type==='activityUses') return pool.item===item && pool.activity===a.id && (!cost.target || cost.target===a.id);
    if (cost.type!=='itemUses' || pool.activity) return false;
    if ((cost.target||item.id)===pool.item.id) return true;
    const linked=key==='harness-divine-power'?channel:pool;
    return !!linked && !linked.activity && linked.cost===1 &&
      (cost.target===linked.item.id || oldResourceLink(item,key,a,cost,featKey(linked.item)));
  });
}
export function passive(actor,...keys) {
  const item=feat(actor,...keys);
  if (!usableFeature(item)) return;
  // NPC stat blocks may grant these abilities directly. A character with
  // class levels still needs the level that unlocks the relevant feature.
  const key=featKey(item);
  if (actor.type==='character') {
    if (key==='evasion' && Math.max(levelOf(actor,'monk'),levelOf(actor,'rogue'))<7 && levelOf(actor,'ranger')<15) return;
    if (key==='uncanny-dodge' && levelOf(actor,'rogue')<5 && levelOf(actor,'ranger')<15) return;
    if (key==='danger-sense' && levelOf(actor,'barbarian')<2) return;
    if (key==='potent-cantrip' && levelOf(actor,'wizard')<(item.system.source?.rules==='2014'?6:3)) return;
  }
  return item;
}

// This concerns only an already-authorized pair's roll. Never query the
// GM's combined vision or change a token's actual visibility or statuses.
export function umbralSight(ctx,ranger,observer,distance) {
  const {scene,tokens,effects,ready}=ctx?.canvas??{}, {user,combat}=ctx?.game??{};
  if (!ready || !scene?.tokenVision || ranger===observer || !Number.isFinite(distance) || distance<0) return false;
  for (const t of [ranger,observer]) {
    const d=t?.document;
    if (!d?.actor || d.parent!==scene || tokens?.get?.(t.id)!==t || t.isPreview || d.hidden || d.isSecret ||
      d.disposition===-2 || !user?.isGM && (!t.visible || !t.isVisible || !d.actor.testUserPermission?.(user,'OBSERVER'))) return false;
  }
  const actor=ranger.document.actor, {sight,actor:viewer,detectionModes}=observer.document;
  if (sight?.enabled!==true || sight.visionMode!=='darkvision' || sight.angle!==360 || viewer.statuses?.has('blinded') ||
    unseen(actor.statuses) || !passive(actor,'umbral-sight') || levelOf(actor,'ranger')<3) return false;
  const senses=viewer.system.attributes?.senses, scale=feet(scene.grid.units), unit=feet(senses?.units||scene.grid.units);
  if (!Number.isFinite(senses?.darkvision) || !Number.isFinite(sight.range) ||
    !(senses.darkvision>0 && sight.range>0 && distance<=senses.darkvision*unit && distance<=sight.range*scale) ||
    senses.special || passive(viewer,'devils-sight') ||
    ['truesight','blindsight','tremorsense'].some(k=>senses[k]>0 && senses[k]*unit>=distance) ||
    !Array.isArray(detectionModes) || detectionModes.some(m=>m.enabled && !['basicSight','lightPerception'].includes(m.id))) return false;
  for (const e of actor.effects?.values?.()??[]) {
    const effect=e.flags?.[ID]?.spellCondition;
    if (combat?.started && effect?.combat===combat.id && effect?.faerieFire && !e.disabled && !e.isSuppressed) return false;
  }
  // V13's light test includes dim and global light. Magical darkness and
  // partly lit spaces cannot establish ordinary darkvision as the only sense.
  const {x,y,width,height,elevation}=ranger.document._source??ranger.document, size=scene.grid.size;
  if (![x,y,elevation,width,height,size].every(Number.isFinite) || Math.min(width,height,size)<=0) return false;
  try {
    return [[.5,.5],[.01,.01],[.01,.99],[.99,.01],[.99,.99]].every(([dx,dy])=>{
      const p={x:x+dx*width*size,y:y+dy*height*size,elevation};
      return effects.testInsideLight(p)===false && effects.testInsideDarkness(p)===false;
    });
  } catch { return false; }
}
// A structured heal or save on one of these feats is only part of its
// resolution. The generic spell path cannot pay its pool or enforce timing.
const techniques=new Set([
  'arcane-jolt','eldritch-cannon','force-ballista','flamethrower','protector','explosive-cannon','improved-defender',
  'thunder-gauntlets','lightning-launcher','defensive-field',
  'brutal-strike','improved-brutal-strike','cunning-strike','improved-cunning-strike','devious-strikes',
  'ki-empowered-strikes','empowered-strikes','heightened-focus','survivor','deflect-energy',
  ...techniqueCards.flatMap(c=>c.sources),
  'wild-shape','destroy-undead','channel-divinity',
  'primal-strike','martial-arts','flurry-of-blows','stunning-strike','favored-foe','divine-smite',
  'eldritch-smite','dread-ambusher','cutting-words','deflect-attacks','deflect-missiles','uncanny-dodge'
]);
export const classTechniqueItem=item=>item?.type==='feat' && techniques.has(featKey(item));

// dnd5e 5.2.5 copies features to a temporary Actor, but reverting a form
// writes back neither their uses nor effects. Slots return only with a kept
// spell list. Never follow originalActor to spend another document's pool.
export const nativeForm=actor=>actor?.isPolymorphed || actor?.flags?.dnd5e?.isPolymorphed ||
  actor?.flags?.dnd5e?.originalActor ? actor.flags?.dnd5e?.transformOptions??{} : null;
export function wildShape(actor) {
  const form=nativeForm(actor);
  return form?.preset==='wildshape' && ['class','feats','mental'].every(k=>form.keep?.includes?.(k)) &&
    levelOf(actor,'druid')>=2 && passive(actor,'wild-shape');
}
export function formSlots(actor) {
  const form=nativeForm(actor);
  return !form || !!(wildShape(actor) && (form.keep.includes('spells') || form.spellLists?.length));
}
export function plainMaterial(item) {
  const s=item.system;
  return !s.properties?.has('material') || s.materials?.cost===0 && s.materials.consumed===false;
}
export function formSpellBlock(actor,item,game) {
  const form=nativeForm(actor);
  if (!form || item?.type!=='spell') return;
  const shape=wildShape(actor);
  const modern=i=>i?.system.source?.rules==='2024' || i?.system.source?.rules!=='2014' &&
    game?.settings?.get?.('dnd5e','rulesVersion')==='modern';
  if (shape && formSlots(actor) && levelOf(actor,'druid')>=18) {
    const beast=passive(actor,'beast-spells'), arch=passive(actor,'archdruid');
    if (beast && matchesCost(beast,null,'free') && modern(beast)===modern(shape)) {
      if (modern(beast) && plainMaterial(item)) return;
      if (!modern(beast) && classSpell(item,'druid') && (!item.system.properties?.has('material') ||
        levelOf(actor,'druid')===20 && arch && !modern(arch) && matchesCost(arch,null,'free') && plainMaterial(item))) return;
    }
  }
  if (shape && modern(shape) && levelOf(actor,'druid')>=3 && form.spellLists?.includes?.('subclass:moon') &&
    [...actor.items.values()].some(i=>i.type==='subclass' && keyOf(i)==='moon' && i.system.classIdentifier==='druid' && modern(i))) {
    const registry=(game?.dnd5e??globalThis.dnd5e)?.registry?.spellLists;
    if (registry?.forType?.('subclass:moon')?.identifiers?.has(item.system.identifier)) return;
  }
  return '变形中未确认兽形施法资格、法术列表或还原时的环位回写，请用角色卡核对';
}
// The native activity can itself apply -5/+10. Only the originating item
// counts here. A different effect modifying attack rolls isn't a duplicate.
export function nativePower(actor,item) {
  return !!item && [...(actor.appliedEffects ?? actor.effects?.values?.() ?? [])].some(e=>
    !e.disabled && !e.isSuppressed && (e.parent===item || item.uuid && e.origin===item.uuid)
    && e.changes?.some(c=>/^system\.bonuses\.[mr]wak\.(attack|damage)$/.test(c.key)));
}

export const turningEffects=turn=>traitsOf(turn.actor).filter(e=>trait(e).key==='turn-undead' &&
  trait(e).combat===turn.combat?.id && !!trait(e).source);

export function dodging(actor) {
  const s=actor?.statuses, movement=actor?.system?.attributes?.movement;
  return !!(s?.has('dodging') || ongoing(actor,'patient-defense') || ongoing(actor,'dodge')) &&
    !incapacitated(s) && !s?.has('grappled') && !s?.has('restrained') &&
    (!movement || ['walk','swim','climb','fly','burrow'].some(k=>movement[k]>0));
}
export const enabledOnTurn=(turn,key)=>!!turn?.record?.techniques?.includes(key);
export function addTechnique(turn,...keys) {
  return [...new Set([...(turn.record?.techniques ?? []),...keys])];
}
export const dieSize=(level)=>level>=15 ? 12 : level>=10 ? 10 : level>=5 ? 8 : 6;
export function featurePool(actor, keys, cost=1, chosen) {
  if (nativeForm(actor)) throw Error('还原形态不会回写职业次数，请在原角色卡核对消耗');
  const items=chosen ? [chosen] : [...actor.items.values()].filter(i=>i.type==='feat' && keys.includes(featKey(i)));
  // Never guess which resource to charge (e.g. a multiclass Channel Divinity).
  const pools=[];
  for (const i of items) {
    if (!usableFeature(i) || i.actor && i.actor!==actor || actor.items.get(i.id)!==i) continue;
    const add=(uses,activity)=>{
      if (!Number.isSafeInteger(uses?.value) || !Number.isSafeInteger(uses?.spent) || uses.spent<0
        || !Number.isSafeInteger(uses.max) || uses.max<1 || uses.value!==uses.max-uses.spent) return;
      pools.push({item:i,activity,before:uses.value,spent:uses.spent,cost});
    };
    add(i.system.uses);
    if (!i.system.uses?.max) for (const a of i.system.activities?.values?.() ?? [])
      if (a.visible!==false && a.canUse!==false && /^[A-Za-z0-9_-]{1,64}$/.test(a.id)) add(a.uses,a.id);
  }
  if (pools.length!==1 || !Number.isSafeInteger(cost) || cost<1 || cost>pools[0].before)
    throw Error(pools.length===1 ? '职业资源不足' : '需要在角色卡确认资源来源');
  return pools[0];
}

// 5.2's uses.value is prepared from uses.spent. Update that one field only,
// on the identified embedded item. Never pass a requester-provided path.
export async function spendPool(actor,pool,check) {
  const {item,activity,before,spent,cost}=pool;
  const current=()=>{
    const s=actor.items.get(item.id)?.system;
    return activity?s?.activities.get(activity)?.uses:s?.uses;
  };
  check();
  const active=activity && item.system.activities.get(activity);
  if (nativeForm(actor) || current()?.value!==before || current().spent!==spent || current().max!==before+spent ||
    activity && (!active || active.canUse===false || active.visible===false) ||
    actor.items.get(item.id)!==item || !usableFeature(item)
    || !Number.isSafeInteger(cost) || cost<1 || before<cost) throw Error('职业资源已变化');
  const path=activity ? 'system.activities.'+activity+'.uses.spent' : 'system.uses.spent';
  await item.update({[path]:spent+cost});
  check();
  if (current()?.value!==before-cost || current().spent!==spent+cost) throw Error('未确认职业资源扣除');
}
export async function spendSlot(actor,choice,check) {
  check();
  const {slot,value}=choice ?? {};
  if (!formSlots(actor) || !/^(spell[1-9]|pact)$/.test(slot) || !Number.isInteger(value) || value<1 || actor.system.spells?.[slot]?.value!==value)
    throw Error('所选法术位已变化');
  await actor.update({['system.spells.'+slot+'.value']:value-1});
  check();
  if (actor.system.spells[slot]?.value!==value-1) throw Error('未确认法术位消耗');
}

export async function grantTrait(turn,actor,key,name,options,check) {
  const {item,rounds=1,statuses=[],changes=[],data={},focus,end=false}=options;
  const info={key,combat:turn.combat.id,source:turn.source.id,start:turn.combat.round,rounds,end,
    ...data,...(focus ? {focus:focus.id} : {})};
  check();
  if (statuses.some(k=>actor.system.traits?.ci?.value?.has(k))) return;
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name,img:item?.img,origin:focus?.uuid ?? item?.uuid,
    disabled:false,transfer:false,statuses,changes,...(options.seconds?{duration:{seconds:options.seconds}}:{}),flags:{[ID]:{technique:info},
      ...(focus ? {dnd5e:{dependentOn:focus.uuid}} : {})}}]);
  check();
  if (!e?.id || !actor.effects?.has(e.id)) throw Error('职业效果未确认');
  return e;
}
export async function dropTrait(effect,check) {
  check();
  const actor=effect.parent;
  if (actor?.effects?.get(effect.id)!==effect) return;
  await effect.delete();
  check();
  if (actor.effects.has(effect.id)) throw Error('效果未能移除');
}
