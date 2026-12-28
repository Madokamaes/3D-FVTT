import { armament, updateArmament } from './armament-state.js';
import { addDamageRoll } from './abilities/effects.js';
import { dropTrait, grantTrait } from './class-features.js';
import { endFocus } from './spell-damage.js';
import { feet } from './basic-attack-rules.js';
import { damageFactors } from './combat-damage-traits.js';
import { battleReady } from './class-artificer-martial.js';
import { martialFeature } from './class-martial.js';
import { martialGear, monkWeapon, unarmedStrike } from './combat-series.js';
import { modernRules } from './spell-activity.js';

const stale=()=>{throw Error('武器强化已改变，请核对攻击回执');};
const plainBow=w=>w.group==='ranged' && w.item.system.properties?.has('amm') && !w.arrow && !w.fragment;
export function armamentModifiers(ctx,turn,weapon,target,conditions,range,enchant) {
  const {actor,combat}=turn, {item,activity}=weapon;
  if (weapon.fragment) return;
  const ready=battleReady(ctx,actor,weapon,enchant);
  const dex=actor.system.abilities?.dex?.mod-actor.system.abilities?.str?.mod;
  const arts=activity.ability==='str' && !weapon.spellRange && !weapon.offhand && Number.isInteger(dex) && dex>0 &&
    martialFeature(actor,'martial-arts','monk',1,ctx.game);
  const modern=arts && modernRules(ctx.game,arts);
  const agile=arts && (monkWeapon(item,modern) || unarmedStrike(weapon)) && martialGear(actor,modern);
  if (!actor.effects?.size && ready==null && !agile) return;
  const find=k=>armament(ctx.game,actor,k,combat);
  const trueStrike=find('true-strike'), guardian=find('guardian-of-nature')?.m.form;
  const own=turn.current===combat.combatant;
  const truth=trueStrike && trueStrike.m.target===target.id && own && combat.round===trueStrike.m.start+1;
  if (truth) conditions.advantage.push('克敌机先');
  const weaponAttack=!weapon.spellRange && item.type==='weapon';
  const beast=guardian==='beast', tree=guardian==='tree';
  const tasha=weaponAttack && find('tashas-otherworldly-guise-tce');
  const stick=weaponAttack && !range.ranged && find('shillelagh');
  const staff=stick && stick.m.weapon===item.id && ['quarterstaff','club'].includes(item.system.type?.baseItem||item.system.identifier);
  const tenser=weaponAttack && find('tensers-transformation');
  const wind=own && weaponAttack && find('zephyr-strike');
  const fire=weaponAttack && plainBow(weapon) && find('flame-arrows');
  const lightning=weaponAttack && range.ranged && find('lightning-arrows');
  const zephyr=wind && wind.m.armed && !wind.m.spent;
  let ability=activity.ability, offset=0;
  const use=staff?stick:tasha;
  if (use && ['str','dex'].includes(ability)) {
    const stats=actor.system.abilities, delta=stats[use.m.ability]?.mod-stats[ability]?.mod;
    if (Number.isInteger(delta) && delta>0) {offset=delta;ability=use.m.ability;}
  }
  if (agile && dex>offset) {offset=dex;ability='dex';}
  if (Number.isInteger(ready) && ['str','dex'].includes(activity.ability)) {
    const change=ready-actor.system.abilities[activity.ability].mod;
    if (change>offset) {offset=change;ability='int';}
  }
  if (beast && ability==='str') conditions.advantage.push('原始猛兽');
  if (tree && ['dex','wis'].includes(ability)) conditions.advantage.push('战争巨树');
  if (tenser && ['simpleM','simpleR','martialM','martialR'].includes(item.system.type?.value)) conditions.advantage.push('谭森变形术');
  if (zephyr) conditions.advantage.push('西风打击');
  if (!offset && !truth && !zephyr && !tenser && !tasha && !staff && !fire && !lightning && !beast && !tree) return;
  return {offset,ability,lightning,staff,magical:staff || !!tasha,tenser:!!tenser,fire:!!fire,zephyr,
    beast:beast && weaponAttack && !range.ranged,
    async finish(check) {
      if (truth && find('true-strike')?.e===trueStrike.e) {check();await endFocus(actor,trueStrike.focus.id);check();}
      if (zephyr && find('zephyr-strike')?.e===wind.e) {
        await updateArmament(ctx,actor,wind,{armed:false,spent:true},check);
        await grantTrait(turn,actor,'zephyr-speed','西风打击 · 加速',{item:wind.item,rounds:0,end:true,
          changes:[{key:'system.attributes.movement.walk',mode:2,priority:20,value:String(30/feet(turn.scene.grid.units))}]},check);
      }
      if (fire && find('flame-arrows')?.e===fire.e) {
        if (fire.m.left===1) {check();await endFocus(actor,fire.focus.id);await dropTrait(fire.e,check);}
        else await updateArmament(ctx,actor,fire,{left:fire.m.left-1},check);
      }
    }};
}

export function armamentDamage(data,b) {
  const base=data.rolls[0];
  if (b.lightning) {
    data.rolls=[{parts:[(b.lightning.m.level+1)+'d8'],data:{},
      options:{type:'lightning',types:['lightning'],properties:['mgc']}}];
    return;
  }
  if (b.staff) {
    if (!/^1d[468](?:\b|$)/i.test(base.parts[0])) stale();
    base.parts[0]=base.parts[0].replace(/^1d[468]/i,'1d8');
  }
  if (b.offset) base.parts.push(String(b.offset));
  if (b.magical) base.options.properties=[...new Set([...(base.options.properties??[]),'mgc'])];
  for (const [use,dice,type] of [[b.beast,'1d6','force'],[b.tenser,'2d12','force'],[b.zephyr,'1d8','force'],[b.fire,'1d6','fire']])
    if (use) addDamageRoll(data,dice,type,{magical:true,independent:true});
}

// Restrict the resistance to physical parts of weapon hits. Preserve
// stronger native immunity and never halve a native resistance twice.
export function wardDamage(ctx,actor,plan,result) {
  const blade=plan.item.type==='weapon' && armament(ctx.game,actor,'blade-ward');
  const stone=!blade && armament(ctx.game,actor,'investiture-of-stone');
  if (!blade && !stone) return;
  for (const part of result.damage) {
    if (stone && (part.properties?.has('mgc') || plan.item.type==='spell' || plan.item.system.properties?.has('mgc'))) continue;
    if (!['bludgeoning','slashing','piercing'].includes(part.type)) continue;
    const factors=damageFactors(actor,part);
    if (factors.resistance || factors.immunity) continue;
    part.value/=2;
    (result.notes??=[]).push(stone?'磐石赋权':'剑刃防护');
  }
}
