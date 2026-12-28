import { ATTACK_MODULE as ID, weaponChoices } from './combat-loadout.js';
import { grantTrait, dropTrait, traitsOf, trait } from './class-features.js';
import { classTempHP } from './class-inspiration.js';
import { trackFormTemp } from './class-heroism.js';
import { supported } from './class-smite-cards.js';
import { feet } from './basic-attack-rules.js';

const issued=new WeakMap();
const stale=()=>{throw Error('武器强化的原卡、持有者、次数或专注已变化，请 GM 核对');};
const shape=k=>['guardian-of-nature','tensers-transformation','tashas-otherworldly-guise-tce'].includes(k);
const isStick=w=>w.group==='melee' && !w.natural && !w.manual && !w.offhand &&
  ['club','quarterstaff'].includes(w.item.system.type?.baseItem || w.item.system.identifier);
const abilityFor=i=>{
  const a=i.actor,cls=i.system.sourceClass;
  return a.spellcastingClasses?.[cls]?.spellcasting?.ability || a.classes?.[cls]?.system.spellcasting?.ability ||
    ({wizard:'int',sorcerer:'cha',warlock:'cha',bard:'cha',cleric:'wis',druid:'wis',paladin:'cha',ranger:'wis',artificer:'int'})[cls] ||
    (!cls && a.system.attributes.spellcasting);
};

export function checkArmament(ctx,turn,spell) {
  const {id,item}=spell;
  if (!spell.armament && id!=='shadow-blade') return;
  if (id==='shillelagh' && new Set(weaponChoices(turn.actor).filter(isStick).map(w=>w.item)).size!==1)
    throw Error('请先装备唯一一根可用的短棒或长棍');
  if (['magic-stone','flame-blade','shillelagh','tashas-otherworldly-guise-tce','lightning-arrows'].includes(id) &&
    !Number.isSafeInteger(turn.actor.system.abilities?.[abilityFor(item)]?.mod)) throw Error('未确认本次施法属性');
  if (shape(id) && !Number.isFinite(feet(turn.scene.grid.units))) throw Error('形态速度需要已知的场景单位');
  if (id==='tensers-transformation' && turn.actor.system.attributes.hp.temp>0)
    throw Error('已有其他来源的临时生命，请先在角色卡决定是否替换');
  if (!supported(ctx)) stale();
}

// A flag can describe a preview. Only the issuing GM can use a flag to
// grant an attack, expend charges or enforce a saving-throw modifier.
export function armament(game,actor,key,combat=game?.combat) {
  if (!combat?.started || !actor || !game?.user) return;
  const effects=traitsOf(actor).filter(e=>trait(e).key===key && trait(e).combat===combat.id);
  if (effects.length!==1) return;
  const e=effects[0], m=trait(e), f=m.focus && actor.effects.get(m.focus), item=actor.items.get(m.item);
  const index=combat.turns.findIndex(t=>t.tokenId===m.source && t.actor===actor);
  const ends=m.start+m.rounds;
  if (index<0 || combat.round>ends || combat.round===ends && (m.end?combat.turn>index:combat.turn>=index) ||
      !item || item.actor!==actor || item.system.identifier!==key || item.type!=='spell' ||
      (m.focus ? !f || !actor.concentration?.effects?.has(f) || f.disabled || f.isSuppressed || f.origin!==item.uuid ||
        f.flags?.[ID]?.concentration?.cast!==m.cast || e.origin!==f.uuid || e.flags?.dnd5e?.dependentOn!==f.uuid :
        e.origin!==item.uuid)) return;
  const r=issued.get(e);
  if (game.user.isGM && (!r || game.user!==game.users.activeGM || r.gm!==game.user || !supported({game}) ||
      r.combat!==combat || game.combat!==combat || r.actor!==actor || item!==r.item || r.focus!==(f||null) ||
      e.parent!==actor || actor.effects.get(e.id)!==e || e._stats?.modifiedTime!==r.revision ||
      item._stats?.modifiedTime!==r.version || JSON.stringify(m)!==r.state ||
      game.settings.get(ID,'spatialSpells')==='off' || m.focus && game.settings.get('dnd5e','disableConcentration'))) return;
  return {e,m,item,focus:f};
}

export async function updateArmament(ctx,actor,b,data,check) {
  check();
  const {e,m}=b,r=issued.get(e);
  if (!r || armament(ctx.game,actor,m.key)?.e!==e) stale();
  const expected=JSON.stringify({...m,...data});
  await e.update(Object.fromEntries(Object.entries(data).map(([k,v])=>['flags.'+ID+'.technique.'+k,v])));
  check();
  if (actor.effects.get(e.id)!==e || JSON.stringify(trait(e))!==expected) stale();
  r.revision=e._stats?.modifiedTime;r.state=expected;
  if (!armament(ctx.game,actor,m.key)) stale();
}

export async function grantArmament(ctx,cast,entry,hooks,guard,row) {
  const {turn,spell,id,focus}=cast, {actor,combat}=turn, {item,cost,activity}=spell, key=spell.id;
  checkArmament(ctx,turn,spell);
  if (!id || spell.concentration && (!focus || focus.origin!==item.uuid || !actor.concentration.effects.has(focus)) ||
      entry.actor!==actor && key!=='true-strike') stale();
  const data={cast:id,item:item.id,level:cost.level,target:entry.token.id}, changes=[];
  const change=(key,value,mode=2)=>changes.push({key,mode,value:String(value),priority:20});
  const rate=n=>n/feet(turn.scene.grid.units);
  const end=key==='true-strike'||key==='blade-ward';
  const title=item.name+(activity.name?' · '+activity.name:'');
  if (key.startsWith('investiture-of-')) {
    data.form=key.slice('investiture-of-'.length);
    if (data.form==='wind') change('system.attributes.movement.fly',rate(60),4);
    if (['ice','flame'].includes(data.form)) {
      change('system.traits.di.value',data.form==='ice'?'cold':'fire');
      change('system.traits.dr.value',data.form==='ice'?'fire':'cold');
    }
  } else if (key==='ashardalons-stride') {
    for (const mode of ['walk','fly','swim','climb','burrow']) if (actor.system.attributes.movement?.[mode]>0)
      change('system.attributes.movement.'+mode,rate(20+5*(cost.level-3)));
  } else if (key==='guardian-of-nature') {
    data.form=activity.id==='p2iGjxVtqWZp0EJO'?'beast':'tree';
    if (data.form==='beast') {
      change('system.attributes.movement.walk',rate(10));
      change('system.attributes.senses.darkvision',rate(120),4);
    }
  } else if (key==='tashas-otherworldly-guise-tce') {
    const upper=activity.id==='J0kUVGrKK0tdx7Sl';
    for (const type of upper?['radiant','necrotic']:['fire','poison']) change('system.traits.di.value',type);
    change('system.traits.ci.value',upper?'charmed':'poisoned');
    change('system.attributes.movement.fly',rate(40),4);
    change('system.attributes.ac.bonus','+2');
  } else if (key==='tensers-transformation') {
    for (const a of ['str','con']) change('system.abilities.'+a+'.proficient',1,4);
    for (const k of ['weaponProf','armorProf']) change('system.traits.'+k+'.all',true,5);
  } else if (key==='shillelagh') data.weapon=weaponChoices(actor).find(isStick).item.id;
  else if (key==='magic-stone') data.left=3;
  else if (key==='flame-arrows') data.left=12+2*(cost.level-3);
  const ability=abilityFor(item);
  if (Number.isSafeInteger(actor.system.abilities?.[ability]?.mod)) data.ability=ability;
  for (const e of traitsOf(actor)) if (trait(e).key===key && issued.has(e)) await dropTrait(e,guard);
  const e=await grantTrait(turn,actor,key,title,{item,focus,rounds:spell.when.rounds,end,data,changes},guard);
  issued.set(e,{actor,gm:ctx.game.user,item,version:item._stats?.modifiedTime,combat,focus:focus||null,
    revision:e._stats?.modifiedTime,state:JSON.stringify(trait(e)),source:turn.source,scene:turn.scene});
  if (armament(ctx.game,actor,key)?.e!==e) stale();
  if (data.form==='tree' || key==='tensers-transformation') {
    Object.assign(row,await classTempHP(actor,data.form==='tree'?10:50,hooks,guard));
    if (key==='tensers-transformation') trackFormTemp(ctx,turn,e,50);
  }
  return [title,...row.effects??[],...data.left?['剩余 '+data.left+' 次']:[],
    ...['shadow-blade','magic-stone','flame-blade','swift-quiver','zephyr-strike'].includes(key)?['后续使用职业与战术']:[]];
}
export function tenserReceipt(e) {
  const r=issued.get(e);
  if (r) issued.delete(e);
  return r?.item.system.identifier==='tensers-transformation'?r:null;
}
