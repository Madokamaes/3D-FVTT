import { creatureType } from './combat-creature.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { dropTrait, feat, grantTrait, isScripted, levelOf, matchesCost, ongoing, passive, trait } from './class-features.js';
import { feet } from './basic-attack-rules.js';
import { activeGM, combatStamp, recordFor } from './combat-resources.js';
import { addDamageRoll } from './abilities/effects.js';
import { bloomResult } from './spell-bloom.js';
import { modernRules } from './spell-activity.js';

export function invocation(game,actor,key,min=1,modern) {
  if (levelOf(actor,'warlock')<min) return;
  const feature=passive(actor,key);
  if (!feature || feature.dependentOrigin?.active===false || !matchesCost(feature,null,'free',{game}) ||
    modern!=null && modernRules(game,feature)!==modern) return;
  return feature;
}
export const legacyAtWill=new Map([
  ['shroud-of-shadow',{spell:'invisibility',base:2,min:15,label:'暗影笼罩'}],
  ['chains-of-carceri',{spell:'hold-monster',base:5,min:15,label:'卡瑟利之链'}],
  ['otherworldly-leap',{spell:'jump',base:1,min:9,label:'异界之跃'}],
  ['fiendish-vigor',{spell:'false-life',base:1,min:2,label:'魔鬼活力'}]
]);

const chainKey='chains-of-carceri';
const marks=actor=>[...actor.effects.values()].filter(e=>e.flags?.[ID]?.chainUsed);
const identity=token=>token?.document?.actorLink?token.document.actor?.uuid:token?.document?.uuid;
export function chainTarget(turn,targets) {
  const entry=targets[0],id=identity(entry?.token);
  if (!id || targets.length!==1 || !['celestial','elemental','fiend'].includes(creatureType(entry.actor)))
    throw Error('卡瑟利之链限一名天界、元素或邪魔生物');
  if (marks(turn.actor).some(e=>e.flags[ID].chainUsed===id)) throw Error('长休前无法对同一目标再次使用卡瑟利之链');
  return id;
}
export async function recordChain(cast,guard) {
  const {turn,plan,spell}=cast,{actor}=turn,item=spell.cost.feature;
  guard();
  const id=chainTarget(turn,plan.targets);
  if (actor.items.get(item.id)!==item) throw Error('卡瑟利之链的来源已变化');
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'卡瑟利之链 · 此目标须等待长休',
    origin:item.uuid,img:item.img,disabled:false,transfer:false,statuses:[],changes:[],flags:{[ID]:{chainUsed:id}}}]);
  guard();
  if (!e || actor.effects.get(e.id)!==e || e.flags?.[ID]?.chainUsed!==id) throw Error('未确认卡瑟利之链长休记录');
}
export async function restChain(actor,allowed) {
  const item=feat(actor,chainKey);
  if (!item) return;
  for (const e of marks(actor)) if (e.origin===item.uuid && e.parent===actor && !e.transfer && !e.changes?.length && !e.statuses?.size)
    await dropTrait(e,()=>{if (!allowed()) throw Error('请在角色卡核对卡瑟利之链次数');});
}
export function witchSight(game,actor,distance) {
  return Number.isFinite(distance) && distance<=30 && !!game?.settings && !!invocation(game,actor,'witch-sight',15,true);
}
export function pactWeapon(item) {
  return item?.type==='weapon' && item.system.equipped && (item.system.properties?.has('pact') ||
    item.flags?.dnd5e?.pactWeapon===true || item.flags?.[ID]?.pactWeapon===true) && !isScripted(item);
}
export function pactAttacks(game,actor,item) {
  if (!pactWeapon(item)) return 0;
  const thirst=invocation(game,actor,'thirsting-blade',5);
  if (!thirst) return 0;
  return game?.settings && modernRules(game,thirst) && invocation(game,actor,'devouring-blade',12,true)?3:2;
}
export function lifedrinker(game,actor,item) {
  if (!pactWeapon(item) || !(invocation(game,actor,'lifedrinker',12,false))) return;
  const mod=actor.system.abilities?.cha?.mod;
  if (Number.isInteger(mod)) return Math.max(mod,1);
}

export async function chooseDrink(ctx,current,result,damage,guard) {
  const {turn,weapon}=current,{actor}=turn;
  if (!activeGM(ctx.game) || !pactWeapon(weapon.item)) return;
  const stamp=combatStamp(turn.combat,turn.scene),feature=invocation(ctx.game,actor,'lifedrinker',9,true);
  if (!feature || turn.previous?.drinkAt===stamp) return;
  const types={necrotic:'黯蚀',psychic:'心灵',radiant:'光耀'};
  guard();
  const type=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'饮命者 · GM 确认'},rejectClose:false,
    content:'<p>本回合一次。选择额外 1d6 伤害类型，命中后可自愿使用一枚生命骰。</p>'+
      '<select name="drink"><option value="">保留</option><option value="necrotic">黯蚀</option>'+
      '<option value="psychic">心灵</option><option value="radiant">光耀</option></select>',
    ok:{label:'确认',callback:(_,b)=>b.form.elements.drink.value}});
  guard();
  if (!Object.hasOwn(types,type)) return;
  if (!pactWeapon(weapon.item) || invocation(ctx.game,actor,'lifedrinker',9,true)!==feature ||
    stamp!==combatStamp(turn.combat,turn.scene)) throw Error('饮命者或契约武器已变化');
  addDamageRoll(damage,'1d6',type,{magical:true});
  (result.payment??={}).drinkAt=stamp;
  (result.notes??=[]).push('饮命者 · 1d6 '+types[type]);
}
export async function drinkHeal(ctx,turn,result,hooks,guard) {
  const {actor,source}=turn,mod=actor.system.abilities?.con?.mod;
  if (!result.payment?.drinkAt || !Number.isInteger(mod) || !activeGM(ctx.game) ||
      actor.system.attributes.hp.value<=0 || turn.combat.combatant?.id!==turn.current.id) return;
  const id=recordFor(turn.combat,turn.current)?.id;
  if (!id) return;
  const cast={id,spell:{bloom:{limit:1,mod,drink:true}}};
  const heal=await bloomResult(ctx,cast,{actor,token:source},{hooks,check:guard});
  if (heal.rolls?.length) {
    result.rolls.push(...heal.rolls);
    result.notes.push('饮命者 · 使用一枚生命骰'+(heal.amount!=null?'，恢复 '+heal.amount+' 点生命':'，请 GM 核对治疗'));
  }
}

export function blastOptions(ctx,turn,spell,options) {
  const {actor,scene,combat}=turn,{game}=ctx;
  if (spell.id!=='eldritch-blast' || !spell.attack || spell.cost.level!==0) return;
  const ft=feet(scene.grid.units);
  if (Math.abs(spell.shape.range*ft-120)<.001 && invocation(game,actor,'eldritch-spear',1,false))
    spell.shape={...spell.shape,range:300/ft};
  if (invocation(game,actor,'repelling-blast')) spell.repel=options.repel===true;
  if (turn.current?.id!==combat.combatant?.id) return;
  const stamp=combatStamp(combat,scene);
  for (const [key,mode] of [['grasp-of-hadar','grasp'],['lance-of-lethargy','lance']]) {
    if (invocation(game,actor,key,1,false) && turn.record?.[mode+'At']!==stamp) spell[mode]=options[mode]===true;
    else if (options[mode]===true) throw Error('本回合无法再使用此魔能祈唤');
  }
  if (spell.repel && spell.grasp) throw Error('请分别选择本次魔能爆的推拉方向');
}

export async function blastHit(ctx,cast,entry,row,guard,repel) {
  const {spell,turn}=cast,{actor}=entry;
  if (!spell.grasp && !spell.lance || !(actor.system.attributes.hp.value>0)) return;
  const stamp=combatStamp(turn.combat,turn.scene),p=cast.riderPayment??={};
  const effects=row.effects??=[];
  if (spell.lance && p.lanceAt!==stamp && turn.record?.lanceAt!==stamp) {
    const key='lance-of-lethargy',item=invocation(ctx.game,turn.actor,key,1,false),e=ongoing(actor,key);
    if (!item) throw Error('惰性魔枪已变化，请 GM 核对');
    if (!e || trait(e).source===turn.source.id) {
      if (e) await dropTrait(e,guard);
      const movement=actor.system.attributes.movement,scale=feet(movement?.units??turn.scene.grid.units);
      const changes=['walk','fly','climb','swim','burrow'].filter(k=>movement?.[k]>0)
        .map(k=>({key:'system.attributes.movement.'+k,mode:2,priority:20,value:String(-Math.min(movement[k],10/scale))}));
      if (changes.length) {
        await grantTrait(turn,actor,key,'惰性魔枪',{item,rounds:1,end:true,changes},guard);
        effects.push('惰性魔枪 · 速度降低 10 尺');p.lanceAt=stamp;
      }
    }
  }
  if (spell.grasp && p.graspAt!==stamp && turn.record?.graspAt!==stamp) {
    if (!invocation(ctx.game,turn.actor,'grasp-of-hadar',1,false)) throw Error('哈达之握已变化，请 GM 核对');
    effects.push('哈达之握 · '+await repel(entry,10,true));p.graspAt=stamp;
  }
}
