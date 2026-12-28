import { levelOf, matchesCost, passive } from './class-features.js';
import { creatureType, speciesIs } from './combat-creature.js';
import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatStamp } from './combat-resources.js';
import { modernRules } from './spell-activity.js';

function legacy(game,actor,key) {
  const feature=passive(actor,key);
  return feature && !modernRules(game,feature) && matchesCost(feature,null,'free',{game}) && feature;
}
export function feralSenses(game,actor) {
  return levelOf(actor,'ranger')>=18 && !!legacy(game,actor,'feral-senses');
}

// Only explicit choices on the feature count. Humanoid enemies are
// selected by species, never by the whole creature category.
function favored(feature,actor) {
  const selected=feature.flags?.[ID]?.combat?.favoredEnemies;
  if (!Array.isArray(selected) || !selected.length) return;
  const type=creatureType(actor);
  if (!type) return;
  return type==='humanoid'?speciesIs(actor,...selected.filter(k=>typeof k==='string' && k!==type)):selected.includes(type);
}
const esc=s=>String(s).replace(/[&<>"'@\[]/g,c=>'&#'+c.charCodeAt(0)+';');
export function foeSlayer(ctx,turn,target,paid) {
  const {actor,source,combat,scene}=turn,{game}=ctx;
  if (levelOf(actor,'ranger')!==20 || !activeGM(game) || combat.combatant?.id!==turn.current.id ||
    target===source || !target?.document?.actor || source.document.actor!==actor) return;
  const stamp=combatStamp(combat,scene),available=()=>turn.record?.foeSlayerAt!==stamp && paid?.foeSlayerAt!==stamp;
  if (!available()) return;
  const feature=legacy(game,actor,'foe-slayer'), enemy=legacy(game,actor,'favored-enemy');
  const mod=actor.system.abilities?.wis?.mod, dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (!feature || !enemy || !Number.isInteger(mod) || mod<=0) return;
  const auto=gameRules(ctx)?favored(enemy,target.document.actor):undefined;
  if (auto===false || !auto && !dialog?.confirm) return;
  return async(result,ac,guard)=>{
    const attack=ac!=null, total=result.attackTotal??result.attack.total;
    if (!available() || result.payment?.foeSlayerAt===stamp || attack && (result.attack.isFumble ||
      result.attack.d20?.total===1 || !Number.isFinite(ac) || total>=ac || total+mod<ac)) return;
    const label=attack?'攻击':'伤害';
    guard();
    const accept=auto || await dialog.confirm({window:{title:'屠敌者 · GM 确认宿敌'},defaultYes:false,rejectClose:false,
      content:'<p>'+esc(source.document.name)+' 攻击 '+esc(target.document.name)+'。请确认本次目标属于所选宿敌，且玩家愿意在这次'
        +label+'上加感知调整值 +'+mod+'，消耗本回合机会。</p>',
      yes:{label:'确认宿敌并用于'+label},no:{label:'保留'}});
    guard();if (!accept) return;
    if (!activeGM(game) || !available() || auto && !favored(enemy,target.document.actor) ||
      combatStamp(combat,scene)!==stamp || actor.system.abilities?.wis?.mod!==mod ||
      levelOf(actor,'ranger')!==20 || legacy(game,actor,'foe-slayer')!==feature || legacy(game,actor,'favored-enemy')!==enemy)
      throw Error('屠敌者或宿敌资格已变化，请 GM 核对');
    if (attack) {result.attackTotal=total+mod;result.hit=true;}
    else result.slayerDamage=mod;
    (result.payment??={}).foeSlayerAt=stamp;
    if (paid) paid.foeSlayerAt=stamp;
    (result.notes??=[]).push('屠敌者 · '+label+' +'+mod);
  };
}
