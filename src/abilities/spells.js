import { saveProfiles } from './save-spells.js';
import { creatureType } from '../combat-creature.js';
import { understands } from '../combat-rulings.js';
import { ATTACK_MODULE as ID } from '../combat-traits.js';
import { fieldProfiles } from './field-spells.js';
import { zoneProfiles } from './controlled-zones.js';

// Authored rules only. Never merge item flags into a template. Activity data
// supplies the actual DC, dice, cost and duration after the card has passed
// its source checks. Return fresh timing objects for per-cast metamagic.
const zone = options => ({zone:true,...options});
const entering = zone({enter:true, start:true, end:false});
const crossing = zone({enter:true, start:false, end:true});
const beam = {movable:true,legacy:{...entering,initial:false},modern:{...crossing,initial:true}};
const cloud = {sphere:true,area:'sphere',timing:zone({obscures:true})};
const control = (status,level) => ({
  statuses:[status],repeat:true,split:{level,save:'wis',concentration:true},spacing:30
});
const perSlot={count:1,upcast:1};
const massHeal={allocation:{count:6,requires:'heal'},multiple:true,massHeal:true};
const rules = {
  ...zoneProfiles,
  ...saveProfiles,
  ...fieldProfiles,
  'magic-missile':{multiple:true,allocation:{shots:3,base:1,upcast:1,requires:'missile'}},
  'scorching-ray':{multiple:true,allocation:{shots:3,base:2,upcast:1,requires:'attack'}},
  'eldritch-blast':{multiple:true,allocation:{shots:1,thresholds:[5,11,17],requires:'attack'}},
  'mass-healing-word':massHeal,'mass-cure-wounds':massHeal,
  bless:{multiple:true,allocation:{count:3,base:1,upcast:1}},
  aid:{multiple:true,allocation:{count:3}},
  heroism:{multiple:true,allocation:{...perSlot,base:1}},
  'enhance-ability':{multiple:true,allocation:{...perSlot,base:2}},
  'beacon-of-hope':{allocation:{count:64}},
  fly:{multiple:true,allocation:perSlot},
  longstrider:{multiple:true,allocation:perSlot},
  'intellect-fortress-tce':{allocation:perSlot,spacing:30},
  jump:{multiple:true,allocation:{...perSlot,modernOnly:true}},
  invisibility:{multiple:true,allocation:{...perSlot,base:2,requires:'support'}},
  'shocking-grasp':{onHit:{attack:'msak',range:'touch',type:'lightning',die:8,
    cardRounds:0,rounds:1,statuses:['noReactions']}},
  'chill-touch':{onHit:{attack:'rsak',range:120,type:'necrotic',die:8,
    cardRounds:1,rounds:1,statuses:['noHealing','chillTouch']}},
  fireball:{sphere:true},'circle-of-death':{sphere:true},
  compulsion:{immunity:'charmed'},
  'fog-cloud':cloud, darkness:cloud,
  silence:{sustainOccupants:true,silence:true,sphere:true,area:'sphere',statuses:['deafened'],timing:zone({initial:true,occupancy:true})},
  'spirit-guardians':{sustainOccupants:true,sphere:true,legacy:{...entering,follow:true,occupancy:true},modern:{...crossing,follow:true,occupancy:true}},
  'insect-plague':{sphere:true,timing:zone({initial:true,enter:true,end:true,terrain:'swarm',lightlyObscured:true,entryAndEnd:true})},
  'spike-growth':{timing:zone({ground:true,enter:true,travel:true,terrain:'plants'})},
  moonbeam:{...beam,move:{title:'移动月华之光',limit:60},area:'cylinder',save:'con',damage:true},
  'cloud-of-daggers':{...beam,move:{title:'传送匕首之云',limit:30,teleport:true},area:'cube',save:null,damage:true},
  grease:{perMovement:true,save:'dex',noFocus:true,statuses:['prone'],timing:zone({initial:true,enter:true,end:true,ground:true,terrain:'liquid'})},
  entangle:{save:'str',statuses:['restrained'],escape:true,timing:zone({initial:true,ground:true,terrain:'plants'})},
  web:{depth:5,statuses:['restrained'],escape:true,timing:zone({start:true,enter:true,ground:true,terrain:'web',occupancy:true})},
  'ice-storm':{noFocus:true,timing:zone({rounds:1,initial:true,terrain:'ice',untilEnd:true,surface:true})},
  'erupting-earth':{depth:'size',timing:{initial:true,terrain:'rubble',ground:true}},
  sunburst:{sphere:true,save:'con',damage:true,statuses:['blinded'],timing:{rounds:10,initial:true,repeat:true}},
  'sapping-sting':{statuses:['prone']},
  'greater-invisibility':{statuses:['invisible']},
  'hold-person':{...control('paralyzed',2),target:{only:'humanoid',reason:'仅适用于类人生物'}},
  'hold-monster':{...control('paralyzed',5),target:{except:'undead',legacy:true,reason:'旧版怪物定身术对亡灵无效'}},
  'hideous-laughter':{
    statuses:['prone','incapacitated'],repeat:true,
    onDamage:{status:'incapacitated',save:'wis',advantage:true,label:'狂笑术',success:'失能解除，倒地保留'},
    requires:{level:1,shape:'token',range:30,rounds:10,focus:true,save:'wis',noDamage:true},
    target:{minInt:5,living:true,reason:'智力为 4 或更低，不受狂笑术影响'},error:'狂笑术需要旧版单目标、感知豁免和一分钟专注'
  },
  'hypnotic-pattern':{save:'wis',focus:true,damage:false,statuses:['charmed','incapacitated'],wake:true},
  sleep:{wake:true},
  command:{spacing:30,split:{level:1,save:'wis'}},
  'blindness-deafness':{repeat:true,split:{level:2,save:'con'}},
  bane:{split:{level:1,save:'cha',concentration:true,count:3}},
  'acid-splash':{spacing:5,split:{level:0,save:'dex',damage:true,count:2,fixed:true}},
  'chain-lightning':{split:{level:6,save:'dex',damage:true,count:4}},
  'tashas-mind-whip-tce':{spacing:30,split:{level:2,save:'int',damage:true}},
  thunderwave:{movement:{direction:'away',feet:10,save:'con'}},
  'gravity-sinkhole':{sphere:true,
    requires:{level:4,book:'EGW',shape:'sphere',range:120,size:20,save:'con',dice:[5,10,'force',1]},
    traits:{attract:true},movement:{direction:'center',save:'con'},error:'引力裂沟的范围、豁免或伤害不符'
  },
  blight:{
    requires:{level:4,shape:'token',range:30,save:'con',action:true,dice:[8,8,'necrotic',1]},
    traits:{wilting:'plant'},error:'枯萎法术的范围、伤害或生物类型需核对'
  },
  'abi-dalzims-horrid-wilting':{
    requires:{level:8,shape:'cube',size:30,range:150,save:'con',action:true,dice:[12,8,'necrotic']},
    traits:{wilting:'water'},error:'枯萎法术的范围、伤害或生物类型需核对'
  },
  'life-transference':{conversion:{type:'necrotic',multiply:2,unreduced:true},traits:{sacrifice:true,support:true}}
};

const empty = Object.freeze({});
export const mobileSpells=new Map(Object.entries(rules).filter(([,r])=>r.move).map(([id,r])=>[id,r.move]));
export const spellRule = id => Object.hasOwn(rules,id) ? rules[id] : empty;

export function spellTiming(id,modern,rounds) {
  const rule=spellRule(id);
  const timing=rule.timing ?? (modern ? rule.modern : rule.legacy);
  return timing ? {rounds,...timing} : {rounds,initial:true,repeat:!!rule.repeat,wake:!!rule.wake};
}

export function damagePart(p,n,die,type,scale=0) {
  return Number(p?.number)===n && Number(p.denomination)===die && !p.bonus && !p.custom?.enabled &&
    p.types?.size===1 && p.types.has(type) && !p.scaling?.formula &&
    (scale ? p.scaling?.mode==='whole' && Number(p.scaling.number)===scale : !p.scaling?.mode && !p.scaling?.number);
}

// These legacy profiles deliberately validate unscaled dice, not the dice
// from the temporary upcast activity. Nonstandard cards remain manual.
export function applySpellRule(base,activity,unit,reject) {
  const {id,modern,cost,shape,save,when,scaled:a,statuses,damage}=base;
  const {requires:r,traits,error}=spellRule(id);
  if (r && (modern || cost.base!==r.level || shape.kind!==r.shape ||
      !(Math.abs(shape.range*unit-r.range)<=.001) || r.size && !(Math.abs(shape.size*unit-r.size)<=.001) ||
      r.book && activity.item.system.source?.book!==r.book || r.action && a.activation.type!=='action' ||
      (r.rounds ? when.rounds!==r.rounds : when.rounds) || !!a.requiresConcentration!==!!r.focus ||
      save?.ability!==r.save || r.noDamage && damage ||
      r.dice && (save.onSave!=='half' || statuses.length || a.damage?.parts?.length!==1 ||
        !damagePart(activity.damage?.parts?.[0],...r.dice)))) reject(error);
  if (traits) Object.assign(base,traits);
}

export function targetRestriction(spell,actor) {
  const rule=spellRule(spell.id).target;
  if (spell.gameRule && spell.id==='flesh-to-stone') {
    const inorganic=actor.flags?.[ID]?.combat?.inorganic,type=creatureType(actor);
    if (typeof inorganic==='boolean'?inorganic:!type || ['construct','undead','plant','ooze','elemental'].includes(type))
      return '石化术需要血肉生物';
  }
  if (spell.gameRule && ['suggestion','mass-suggestion'].includes(spell.id) && !understands(actor))
    return '无法理解暗示，需要智力至少 5';
  if (!rule || rule.legacy && spell.modern) return;
  const type=creatureType(actor);
  if (rule.hearing && actor.statuses?.has('deafened')) return '耳聋的目标无法听见施法者';
  if (rule.exclude && (!type || rule.exclude.includes(type))) return type?rule.reason:'无法核对目标生物类型';
  if (rule.only && rule.only!==type || rule.except && rule.except===type) return rule.reason;
  if (rule.minInt && spell.item?.type==='spell') {
    const intelligence=actor.system.abilities?.int?.value;
    if (!Number.isInteger(intelligence)) return '无法核对目标智力';
    if (intelligence<rule.minInt) return rule.reason;
    if (rule.living && actor.statuses?.has('dead')) return '目标已死亡';
  }
}

// Assignments are derived before the player divides shots. Counts are
// maxima, shots are exact and may repeat a recipient.
export function allocation(spell,characterLevel) {
  const a=spellRule(spell.id).allocation;
  if (!a || a.requires && !spell[a.requires] || a.modernOnly && !spell.modern) return;
  const extra=a.thresholds ? a.thresholds.filter(n=>characterLevel>=n).length :
    a.upcast ? a.upcast*(spell.cost.level-(a.base??spell.cost.base)) : 0;
  return a.shots ? {shots:a.shots+extra} : {count:a.count+extra};
}

export function applyHitProfile(profile,a,attack,shape,when,statuses,level,unit,reject) {
  const part=a.damage?.parts?.[0];
  const validRange=profile.range==='touch'?a.range?.units==='touch':Math.abs(shape.range*unit-profile.range)<.001;
  if (a.item.system.source?.rules!=='2014' || a.activation.type!=='action' || a.range?.special ||
      a.target?.affects?.special || statuses.length || a.effects?.length || a.effects?.size || a.roll?.formula ||
      a.formula || level!==0 || !attack || a.requiresConcentration || a.damage?.parts?.length!==1 ||
      part.denomination!==profile.die || part.custom?.enabled || part.types?.size!==1 ||
      !part.types.has(profile.type) || a.actionType!==profile.attack || !validRange || when.rounds!==profile.cardRounds)
    reject('请核对旧版法术的命中、豁免、附加效果和结束时机');
  when.rounds=profile.rounds;
  when.onHit=true;
  for (const status of profile.statuses) statuses.push({status});
}

// A zone's receipt scope is per turn, per event, or per completed movement.
// The cast and token are already part of the caller's key.
export function zoneReceipt(spell,turn,event,movementId) {
  const {when}=spell;
  if ((spell.damage || when.spirit || when.capture) && !when.travel && !when.entryAndEnd) return turn;
  const perMove=when.travel || spellRule(spell.id).perMovement;
  return turn+'/'+event+(perMove && movementId ? '/'+movementId : '');
}
