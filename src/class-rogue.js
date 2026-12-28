import { attackCover,feet } from './basic-attack-rules.js';
import { collisionTest } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { combatantFor,spellRestriction } from './combat-resources.js';
import { inertTag,isScripted,legacyActive } from './combat-compat.js';
import { legacyMartial } from './class-martial-legacy.js';
import { levelOf,passive,matchesCost } from './class-features.js';
import { saveRolls } from './class-inspiration.js';
import { rollSave,savePlan } from './spell-saves.js';

const identity=(i,pack,id)=>{
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return ref?ref==='Compendium.dnd5e_classpack.'+pack+'.Item.'+id:i.id===id;
};
const quiet=game=>!legacyActive(game) && !game?.modules?.get('dae')?.active;
const exact=(actor,i)=>i?.actor===actor && i.uuid && actor.items.get(i.id)===i && i.canUse!==false &&
  !i.flags?.warpgate && !i.flags?.['advanced-macros'] && !['itemCondition','otherCondition','reactionCondition',
    'effectCondition'].some(k=>i.flags?.['midi-qol']?.[k]);

// One old pack attached a dormant ItemMacro with a transferred bonus.
// Never evaluate that code or stack it with a running DAE/Midi workflow.
export function sneakFeature(actor,game) {
  const item=passive(actor,'sneak-attack');
  if (!item || !exact(actor,item) || !matchesCost(item,null,'free',{game})) return false;
  const cmd=item.flags?.dae?.macro?.command, s=item.system;
  if (!cmd && !identity(item,'class-abilityphb','AlFAC3Lz1ud2ry9T'))
    return ![...item.effects?.values?.()??[]].some(e=>isScripted(e) || e.flags?.dae?.macro?.command ||
      e.changes?.some(c=>/macro|script/i.test(c.key)));
  if (!quiet(game) || !identity(item,'class-abilityphb','AlFAC3Lz1ud2ry9T') || inertTag(cmd)!=='2d61c56d' ||
      s.identifier || s.requirements!=='游荡者等级 1' || s.source?.custom!=='PHB pg. 96' || s.source.rules!=='2014' ||
      s.type?.value!=='class' || s.activities.size!==1 || item.effects?.size!==1) return false;
  const a=s.activities.get('g2KzC71PJF5ziz4p'), p=a?.damage?.parts?.[0], e=item.effects.get('vxaxFxYqUG1saIGf');
  return a?.type==='damage' && !a.activation?.type && a.actor===actor && a.item===item && !a.getLinkedActivity?.() &&
    a.range?.units==='self' && a.duration?.units==='inst' && !a.effects?.length && !a.consumption?.targets?.length &&
    !a.consumption?.scaling?.allowed && !a.damage.critical?.bonus && a.damage.parts?.length===1 && p.custom?.enabled &&
    p.custom.formula==='@scale.rogue.sneak-attack' && !p.bonus && !p.number && !p.denomination && !p.types?.size &&
    e?.transfer && !e.disabled && !isScripted(e) && !e.flags?.dae?.macro?.command && !e.flags?.ActiveAuras?.isAura &&
    inertTag(JSON.stringify([[...e.statuses??[]],[...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)])]))==='29b405af';
}

export function duel(ctx,turn,target) {
  const {actor,source,scene,combat}=turn;
  if (levelOf(actor,'rogue')<3 || !quiet(ctx.game)) return false;
  const item=passive(actor,'rakish-audacity'), sub=actor.classes?.rogue?.subclass?.system?.identifier;
  if (!item || !exact(actor,item) || sub && sub!=='swashbuckler' ||
      !identity(item,'extra-ability','xdlaTQFWzEe9LMq6') || item.flags?.dae?.macro?.command ||
      item.system.source?.custom!=='XGE' || item.system.source.rules!=='2014' ||
      item.system.type?.value!=='class' || item.system.requirements!=='游荡剑客等级 3' ||
      item.system.activities?.size || item.effects?.size || !matchesCost(item,null,'free')) return false;
  const near=t=>measureAttackDistance({actionType:'mwak'},source,t,scene), g=near(target);
  if (!g || g.distance*feet(scene.grid.units)>5.0001 || attackCover(g,scene.grid,collisionTest(ctx))===Infinity) return false;
  for (const t of ctx.canvas.tokens.placeables) {
    if (t===target || t===source || t.isPreview || t.document.parent!==scene) continue;
    const a=t.document.actor;
    if (!a || !['character','npc'].includes(a.type) || a.statuses?.has('dead') ||
        spellRestriction(a,combat,'banished')) continue;
    // A hidden third creature still prevents a duel. Never identify it in
    // the receipt, nor use its presence to grant a bonus in a client preview.
    const d=near(t);
    if (!d || d.distance*feet(scene.grid.units)<=5.0001) return false;
  }
  return true;
}

function assassin(ctx,turn,target,key,level) {
  const {actor,combat}=turn, sub=actor.classes?.rogue?.subclass?.system?.identifier;
  if (combat.round!==1 || levelOf(actor,'rogue')<level || sub && sub!=='assassin') return;
  const item=passive(actor,key);
  if (!item || legacyMartial(item,ctx.game)!==key) return;
  const victim=combatantFor(ctx,target);
  if (!victim || victim.hidden || !Number.isFinite(victim.initiative) || !Number.isFinite(combat.combatant?.initiative) ||
      combat.turns.indexOf(victim)<=combat.turn) return;
  return item;
}
export function assassination(ctx,turn,target,defender,conditions) {
  if (!defender || !assassin(ctx,turn,target,'assassinate',3)) return;
  conditions.advantage.push('暗杀');
  if (defender.statuses?.has('surprised')) conditions.criticalOnHit=true;
}
export async function deathStrike(ctx,current,result,guard) {
  const {turn,target,weapon}=current, actor=target.document.actor;
  if (!result.hit || !result.total || weapon?.fragment || !actor.statuses?.has('surprised')) return;
  const item=assassin(ctx,turn,target,'death-strike',17);
  const dc=8+turn.actor.system.attributes.prof+turn.actor.system.abilities?.dex?.mod;
  if (!item || !Number.isInteger(dc)) return;
  const plan=savePlan(actor,{item,statuses:[],save:{ability:'con',dc,onSave:'none'}},0,
    ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  const save=await rollSave(actor,plan,ctx,guard);
  result.rolls.push(...saveRolls(save));
  (result.notes??=[]).push('致命一击 · '+save.label+(save.success?'':' · 伤害翻倍'));
  // The ordinary critical roll has already happened. Double the total,
  // including flat modifiers, without another roll or another damage event.
  if (!save.success) {
    for (const d of result.damage) d.value*=2;
    result.total*=2;
  }
}
