import { allocation } from './abilities/spells.js';
import { elderOption } from './class-oath-rules.js';
import { passive, featurePool, levelOf, matchesCost, ongoing, trait, classSpell, plainMaterial, enabledOnTurn } from './class-features.js';
export { classSpell };
import { alchemy } from './class-artifice.js';
import { damageInk } from './combat-impact.js';
import { feet } from './basic-attack-rules.js';
import { protectionKeys } from './abilities/wards.js';
import { radiantSpells, smiteSpells, enchantments, shroudId } from './abilities/weapon-buffs.js';
import { enhanceChoice } from './class-enhance-ability.js';
import { overchannel } from './class-overchannel.js';
import { blastOptions } from './class-invocations.js';

export const teamSpells=new Set(['heroism','enhance-ability','aura-of-vitality','beacon-of-hope','circle-of-power','aura-of-life','aura-of-purity',
  'intellect-fortress-tce','protection-from-evil-and-good']);
const buffs=['fly','bless','aid','death-ward','shield-of-faith','shadow-blade',...teamSpells,
  'haste','jump','longstrider',shroudId,...protectionKeys,...radiantSpells,...smiteSpells,...enchantments];
export const beneficial=new Set([...buffs,'invisibility']);
export const marks=new Set(['hunters-mark','hex']);
export const enhancements=new Set([...buffs,...marks]);
export const metamagicNames={'quickened-spell':'瞬发','distant-spell':'远程','subtle-spell':'精妙','careful-spell':'谨慎',
  'heightened-spell':'升阶','extended-spell':'延效','transmuted-spell':'转化','twinned-spell':'孪生'};
// Creature-only profiles whose supported resolution can safely run for
// two independent targets under one cast and at most one concentration.
const moreTargets=new Set(['heroism','enhance-ability','fly','longstrider','intellect-fortress-tce',
  'invisibility','command','blindness-deafness','hold-person','hold-monster','tashas-mind-whip-tce']);
const singleTarget=new Set([...moreTargets,'ray-of-frost','chill-touch','shocking-grasp','vicious-mockery',
  'toll-the-dead','sacred-flame','mind-sliver-tce','mind-sliver','guiding-bolt','inflict-wounds','ray-of-sickness',
  'healing-word','cure-wounds','shield-of-faith','haste','death-ward','protection-from-energy',
  'protection-from-evil-and-good','jump','heal','harm','dissonant-whispers','hideous-laughter','tashas-hideous-laughter']);
function twinCost(spell,modern) {
  const {id,shape,cost}=spell;
  if (shape.kind!=='token' || shape.self || spell.shots || spell.when.zone || spell.continuation ||
    spell.cost.intervention || ['class-chains-of-carceri','class-otherworldly-leap'].includes(cost.selection) ||
    !Number.isInteger(cost.level) || spell.wordsOfCreation) return;
  if (modern) {
    if (cost.level<9 && spell.count>=1 && (moreTargets.has(id) || ['jump','bane','bless'].includes(id))) return 1;
  } else if (singleTarget.has(id) && (spell.count??1)===1) return Math.max(1,cost.level);
}
const elements=['acid','cold','fire','lightning','poison','thunder'];
function modernFeature(item,worldModern) {
  const year=String(item.system.source?.rules??'');
  return year==='2024' || year!=='2014' && worldModern;
}
export function wordsOfCreation(game,actor,id) {
  if (!['power-word-heal','power-word-kill'].includes(id) || levelOf(actor,'bard')!==20) return false;
  const item=passive(actor,'words-of-creation');
  return !!item && modernFeature(item,game.settings.get('dnd5e','rulesVersion')==='modern') && matchesCost(item,null,'free');
}
export function sorceryOptions(turn,worldModern) {
  const {actor}=turn, info=trait(ongoing(actor,'innate-sorcery'));
  if (!info?.modern || info.combat!==turn.combat?.id || info.source!==turn.source?.id ||
    !passive(actor,'innate-sorcery')) return {};
  const has=(key,level)=>{
    const feature=passive(actor,key);
    return levelOf(actor,'sorcerer')>=level && feature && modernFeature(feature,worldModern) && matchesCost(feature,null,'free');
  };
  return {pair:has('sorcery-incarnate',7),free:turn.current?.id===turn.combat?.combatant?.id &&
    !enabledOnTurn(turn,'arcane-apotheosis') && has('arcane-apotheosis',20)};
}
export function potentMiss(ctx,spell) {
  if (!spell.attack || spell.item.type!=='spell' || spell.cost.level!==0) return false;
  const feature=passive(spell.item.actor,'potent-cantrip');
  if (!feature) return false;
  return levelOf(spell.item.actor,'wizard')>=3 &&
    modernFeature(feature,ctx.game.settings.get('dnd5e','rulesVersion')==='modern');
}

export function magicChoices(turn,spell) {
  if (spell.item.type!=='spell' || spell.continuation || spell.cost?.storage || spell.cost?.copy) return [];
  const list=[];
  if (elderOption(turn,spell)) list.push({key:'elder-champion',title:'上古斗士 · 附赠动作',cost:0});
  for (const [key,title] of Object.entries(metamagicNames)) {
    const item=passive(turn.actor,key);
    if (!item || key==='quickened-spell' && spell.activity.activation.type!=='action' ||
      key==='distant-spell' && (spell.shape.self || spell.scaled.range?.units!=='touch' &&
        spell.shape.range*feet(turn.scene.grid.units)<5) ||
      key==='careful-spell' && (!spell.save || spell.shape.kind==='token' || spell.when.zone) ||
      key==='heightened-spell' && (!spell.save || spell.when.zone) ||
      key==='extended-spell' && (spell.when.instant || !(spell.when.rounds>=10 && spell.when.rounds<14400))) continue;
    const modern=modernFeature(item,spell.worldModern??spell.modern);
    if (levelOf(turn.actor,'sorcerer')<(modern?2:3) && !passive(turn.actor,'metamagic-adept')) continue;
    if (key==='twinned-spell') {
      const cost=twinCost(spell,modern);
      if (cost) list.push({key,title,cost,modern});
      continue;
    }
    if (key==='transmuted-spell') {
      if (!spell.damage || spell.when.zone) continue;
      const original=new Set(spell.scaled.damage.parts.flatMap(p=>[...p.types]).filter(t=>elements.includes(t)));
      if (original.size!==1) continue;
      for (const to of elements) if (!original.has(to)) list.push({key:key+'/'+to,title:title+' · '+damageInk[to][0],
        cost:1,from:[...original][0],to});
      continue;
    }
    const cost=key==='heightened-spell'?(modern?2:3):key==='quickened-spell'?2:1;
    list.push({key,title,cost,modern});
  }
  return list;
}

// Rebuilt on both clients from the actual prepared spell and the caster.
// Only option identifiers cross the wire. Never trust a supplied cost, DC,
// action type, number of rays or spell range.
export function classMagic(ctx,turn,spell,options={}) {
  const {actor}=turn, {item,id,scaled:a,cost,when}=spell;
  if (item.type!=='spell') return spell;
  const config={...spell};
  const worldModern=ctx.game.settings.get('dnd5e','rulesVersion')==='modern';
  config.worldModern=worldModern;
  const channel=overchannel(ctx.game,actor,spell);
  if (channel) config.channelOption=channel.label;
  if (options.overchannel===true) {
    if (!channel) throw Error('此法术或职业能力无法使用超限导能');
    config.overchannel=channel;
  }
  const arch=levelOf(actor,'druid')===20 && passive(actor,'archdruid');
  if (arch && !modernFeature(arch,worldModern) && classSpell(item,'druid') && matchesCost(arch,null,'free')) {
    config.subtle=true;
    config.subtleModern=plainMaterial(item);
    config.archdruid=true;
  }
  const level=actor.system.details?.level ?? Object.values(actor.classes ?? {}).reduce((n,c)=>n+c.system.levels,0);
  if (spell.shape.kind==='token') {
    Object.assign(config,allocation(spell,level));
    if (id==='enhance-ability') config.boost=enhanceChoice(a);
  }
  if (cost.storage) {
    if (options.meta) throw Error('储法物品不能追加超魔法');
    return {...config,subtle:true,bonus:false,payment:{item:cost.feature,activation:{type:'action'},
      requiresConcentration:spell.concentration}};
  }
  if (cost.copy) {
    if (options.meta) throw Error('复制法术时不能套用目标法术的超魔法');
    if (id==='hex') {
      config.hex=options.hex??'str';
      if (!['str','dex','con','int','wis','cha'].includes(config.hex)) throw Error('请选择脆弱诅咒的属性');
    }
    return {...config,bonus:false,subtle:false,subtleModern:false,
      payment:{item:cost.feature,activation:{type:'action'},requiresConcentration:spell.concentration}};
  }
  const innate=trait(ongoing(actor,'innate-sorcery'));
  if (innate?.modern && innate.combat===turn.combat?.id && innate.source===turn.source?.id &&
    levelOf(actor,'sorcerer')>=1 && passive(actor,'innate-sorcery') && classSpell(item,'sorcerer')) {
    config.sorcery=true;
    if (spell.save) config.save={...spell.save,dc:spell.save.dc+1};
    if (spell.hitSave) config.hitSave={...spell.hitSave,dc:spell.hitSave.dc+1};
  }
  blastOptions(ctx,turn,config,options);
  const sculpt=spell.save && item.system.school==='evo' && passive(actor,'sculpt-spells');
  if (sculpt && levelOf(actor,'wizard')>=(modernFeature(sculpt,spell.worldModern??spell.modern)?6:2) &&
    !when.zone && spell.shape.kind!=='token')
    config.sculpt=cost.level+1;
  if (options.meta==='elder-champion') {
    if (!elderOption(turn,spell,ctx)) throw Error('上古斗士仅能加速当前圣武士动作法术');
    Object.assign(config,{bonus:true,meta:options.meta,metaLabel:'上古斗士 · 附赠动作'});
  } else if (options.meta) {
    const {pair,free}=sorceryOptions(turn,worldModern);
    const choices=magicChoices(turn,config);
    const ids=typeof options.meta==='string' && options.meta.length<=80 ? options.meta.split('+') : [];
    const selected=ids.map(k=>choices.find(m=>m.key===k));
    if (!ids.length || ids.length>(pair?2:1) || selected.some(m=>!m || m.key==='elder-champion') ||
      new Set(ids.map(k=>k.split('/')[0])).size!==ids.length) throw Error('没有可用的这组超魔法');
    // Recalculate both prices from the underlying card. Only the first
    // selection can be waived, and the paid total is charged exactly once.
    for (const m of selected) {
      const key=m.key.split('/')[0], feat=passive(actor,key);
      const paid=!(free && m===selected[0]);
      const pool=paid?featurePool(actor,['font-of-magic'],m.cost):null;
      if (!matchesCost(feat,pool,'free')) throw Error('该超魔法还有其他消耗或动作要求，请用角色卡处理');
    }
    const points=selected.slice(free?1:0).reduce((n,m)=>n+m.cost,0);
    if (points) config.pool=featurePool(actor,['font-of-magic'],points);
    config.apotheosis=!!free;
    config.meta=options.meta;
    config.metaLabel=selected.map(m=>m.title).join(' + ');
    for (const meta of selected) applyMeta(meta);
  }
  function applyMeta(meta) {
    if (meta.key==='twinned-spell') {
      config.twinned=meta.modern?'upcast':'second';
      config.count=(config.count??1)+1;
    }
    if (meta.to) config.transmute={from:meta.from,to:meta.to};
    if (meta.key==='heightened-spell') config.heightened=meta.modern?'all':'first';
    if (meta.key==='extended-spell') {
      config.when={...when,rounds:Math.min(14400,when.rounds*2)};
      config.extendFocus=meta.modern && spell.concentration;
    }
    if (meta.key==='quickened-spell') {
      if (spell.cost.intervention) throw Error('神圣干预需要魔法动作，不能瞬发');
      if (ctx.game.settings.get('dnd5e','rulesVersion')==='modern' && (turn.record?.leveled || turn.record?.slotTurn))
        throw Error('施放有环法术后无法再瞬发');
      config.bonus=true;
      config.quickened=true;
    }
    if (meta.key==='subtle-spell') {config.subtle=true;config.subtleModern ||= meta.modern && plainMaterial(item);}
    if (meta.key==='distant-spell') config.shape={...config.shape,range:a.range.units==='touch'?
      30/feet(turn.scene.grid.units):config.shape.range*2};
    if (meta.key==='careful-spell') {
      config.careful=Math.max(1,actor.system.abilities.cha.mod);
      config.carefulModern=meta.modern;
    }
  }
  if (id==='hex' && spell.enhance) {
    const ability=options.hex ?? 'str';
    if (!['str','dex','con','int','wis','cha'].includes(ability)) throw Error('请选择脆弱诅咒的属性');
    config.hex=ability;
  }
  if (cost.intervention) config.bonus=false;
  const type=config.bonus?'bonus':'action';
  config.payment=spell.activity.activation.type!==type ?
    {item,activation:{type},requiresConcentration:spell.concentration}:spell.activity;
  return config;
}

export function enrichSpellDamage(spell,config,repeat=false) {
  const {item,id}=spell, {actor}=item;
  const roll=config.rolls[0];
  if (!roll || item.type!=='spell' || spell.cost.storage || spell.cost.copy) return;
  if (spell.transmute) {
    const {from,to}=spell.transmute;
    let changed=false;
    for (const r of config.rolls) if (r.options?.type===from) {
      r.options={...r.options,type:to,types:[to]};
      changed=true;
    }
    if (!changed) throw Error('未能确认可转化的原始伤害类型');
  }
  const adjust=key=>actor.system.abilities?.[key]?.mod ?? 0;
  if (!repeat && !spell.cost.storage && classSpell(item,'artificer')) {
    const bonus=alchemy(actor);
    const eligible=config.rolls.find(r=>['acid','fire','necrotic','poison','healing'].includes(r.options?.type));
    if (bonus && eligible) eligible.parts.push(String(bonus));
  }
  if (id==='eldritch-blast' && passive(actor,'agonizing-blast')) roll.parts.push(String(adjust('cha')));
  const disciple=spell.heal==='healing' && passive(actor,'disciple-of-life');
  const modern=disciple && modernFeature(disciple,spell.worldModern??spell.modern);
  if (disciple && levelOf(actor,'cleric')>=(modern?3:1) && spell.cost.level>=1 && (spell.cost.slot || !modern))
    roll.parts.push(String(spell.cost.level+2));
  if (!repeat && !spell.heal && item.system.school==='evo' && levelOf(actor,'wizard')>=10 &&
    classSpell(item,'wizard') && passive(actor,'empowered-evocation'))
    roll.parts.push(String(Math.max(0,adjust('int'))));
  const potent=!spell.heal && !spell.cost.level && passive(actor,'potent-spellcasting');
  if (potent && (classSpell(item,'cleric') && levelOf(actor,'cleric')>=(modernFeature(potent,spell.worldModern??spell.modern)?7:8) ||
    classSpell(item,'druid') && levelOf(actor,'druid')>=7))
    roll.parts.push(String(adjust('wis')));
}
