import { blessedCantrip } from './class-holy-strikes.js';
import { withPortent } from './class-portent.js';
import { savePlan, rollSave } from './spell-saves.js';
import { iceBurst } from './class-ranger-hits.js';
import { foeSlayer } from './class-ranger.js';
import { blastHit } from './class-invocations.js';
import { seekSpell, empowerSpell } from './class-metamagic-rolls.js';
import { maximizeAttack } from './class-overchannel.js';
import { barbsAttack } from './combat-reaction-spells.js';
import { jimsDarts,prepareBolt,finishBolt,jumpBolt,finishDarts } from './abilities/strike-projectiles.js';
import { feet } from './basic-attack-rules.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { evaluate, rollWeapon } from './basic-attack-rolls.js';
import { markedDamage, consumeAdvantage } from './class-strike.js';
import { applyMark } from './class-marks.js';
import { marks, potentMiss, teamSpells } from './class-magic.js';
import { defendHit, mitigate, protectAttack } from './class-defense.js';
import { spellRebukes } from './spell-rebuke.js';
import { songBonus } from './class-magical-inspiration.js';
import { classTempHP, inspireAttack } from './class-inspiration.js';
import { dropTrait, grantTrait, ongoing, trait } from './class-features.js';
import { beaconHeal } from './class-beacon.js';
import { rewardDefeat } from './class-defeat.js';
import { planSpellAttack } from './spell-targets.js';
import { prepareSpellDamage, resolveDamage, rollSpellDamage } from './spell-damage.js';
import { applyConditions } from './spell-effects.js';
import { drainLife } from './abilities/ongoing-spells.js';
import { grantDeathWard } from './death-ward.js';
import { grantAid } from './class-aid.js';
import { grantHaste } from './class-haste.js';
import { grantSmite, smiteSpells } from './class-smite-spells.js';
import { grantEnchant } from './class-weapon-enchant.js';
import { grantArmament } from './armament-state.js';
import { addShroud, checkShroud, grantShroud, shroudDamage } from './class-spirit-shroud.js';
import { summonWeapon } from './class-spiritual-weapon.js';
import { retaliate } from './abilities/turn-effects.js';
import { grantTeam, grantTimedPool, meleeRetaliation } from './class-heroism.js';
import { buffOnHit } from './class-buffs.js';
import { grantRadiance, radiantSpells } from './class-radiance.js';
import { grantProtection } from './spell-protection.js';
import { breakInvisibility } from './spell-invisibility.js';
import { resolveRemedy } from './spell-cleansing.js';
import { intercepted } from './abilities/interception.js';
import { isDead } from './combat-death.js';

const names={fly:'飞行术',bless:'祝福术','shield-of-faith':'虔诚护盾',longstrider:'大步奔行',jump:'跳跃术',
  'ray-of-frost':'冷冻射线','guiding-bolt':'曳光弹'};
const change=(key,value,mode=2)=>({key:'system.'+key,mode,value:String(value),priority:mode*10});

async function applyEnhancement(cast,entry,guard) {
  const {turn,spell,focus}=cast, {actor}=entry, {item,id,modern}=spell;
  if (marks.has(id)) return applyMark(turn,focus,actor,item,guard);
  const previous=ongoing(actor,id);
  if (previous) {
    if (trait(previous).source!==turn.source.id) return '同名效果不叠加';
    await dropTrait(previous,guard);
  }
  const speed=actor.system.attributes.movement;
  const unit=feet(speed?.units ?? turn.scene.grid.units);
  const changes=[],data={modern};
  if (id==='fly') {
    changes.push(change('attributes.movement.fly',60/unit,4));
    // Fly (2024) explicitly grants Hover, even when another movement
    // effect reduces the prepared Fly Speed to zero.
    if (modern) changes.push(change('attributes.movement.hover',true,4));
  }
  if (id==='longstrider') for (const key of ['walk','fly','climb','swim','burrow']) {
    if (speed[key]>0) changes.push(change('attributes.movement.'+key,10/unit));
  }
  if (id==='bless') for (const path of ['abilities.save','mwak.attack','rwak.attack','msak.attack','rsak.attack'])
    changes.push(change('bonuses.'+path,'+1d4'));
  if (id==='shield-of-faith') changes.push(change(actor.system.attributes.ac.calc==='flat'?'attributes.ac.flat':'attributes.ac.bonus',2));
  if (id==='ray-of-frost') for (const key of ['walk','fly','climb','swim','burrow']) {
    if (speed[key]>0) changes.push(change('attributes.movement.'+key,-Math.min(speed[key],10/unit)));
  }
  const effect=await grantTrait(turn,actor,id,names[id],{item,rounds:spell.when.rounds||1,
    end:id==='guiding-bolt',changes,data,focus},guard);
  if (!effect) return '免疫';
  return names[id];
}

// Each ray has its own to-hit roll, cover, critical hit, Shield, mitigation,
// resistance rounding and concentration. Casting, slot and counterspell are
// outside this loop. Missiles instead resolve from the shared native d4.
export async function directResults(ctx,cast,targets,env) {
  const {hooks,check,approve,reactions,repel}=env;
  const {turn,spell,plan,request}=cast, config=ctx.CONFIG ?? globalThis.CONFIG;
  const rows=[], shared={total:0,rolls:[]}, guard=()=>{check();for (const e of targets) check(e);};
  const confirm=ctx.game.settings.get(ID,'spatialSpells')==='confirm';
  cast.outcome={shared,rows};
  guard();
  if (spell.heal || spell.enhance) {
    if (spell.heal) {
      const dice=await evaluate(config.Dice.DamageRoll,'healing',cast.damageConfig);
      if (dice.some(r=>r.options.type!==spell.heal)) throw Error('治疗类型在掷骰期间变化');
      shared.rolls=dice;
      shared.total=Math.max(0,Math.floor(dice.reduce((n,r)=>n+r.total,0)));
    }
    for (const entry of targets) {
      guard();
      const row={entry};rows.push(row);
      if (spell.tempGrant) Object.assign(row,await grantTimedPool(ctx,cast,entry.actor,shared.total,hooks,guard));
      else if (spell.heal==='temphp') Object.assign(row,await classTempHP(entry.actor,shared.total,hooks,guard));
      else if (spell.heal) {
        if (spell.cleansingHeal && entry.remedy) await resolveRemedy(ctx,cast,row,guard);
        const song=await songBonus(ctx,cast,row,guard,true);
        Object.assign(row,await beaconHeal(ctx,entry.actor,[...shared.rolls,...(row.rolls??[])],shared.total+song,hooks,guard));
        if (cast.damageConfig.supremeHealing) (row.effects??=[]).push('至高治疗');
      }
      else if (spell.id==='death-ward') row.effects=[await grantDeathWard(ctx,cast,entry,guard)];
      else if (spell.id==='aid') row.effects=[await grantAid(ctx,cast,entry,guard)];
      else if (spell.id==='haste') row.effects=[await grantHaste(ctx,cast,entry,guard)];
      else if (smiteSpells.has(spell.id)) row.effects=[await grantSmite(ctx,cast,entry,guard)];
      else if (spell.enchant) row.effects=[await grantEnchant(ctx,cast,entry,guard)];
      else if (spell.armament || spell.id==='shadow-blade') row.effects=await grantArmament(ctx,cast,entry,hooks,guard,row);
      else if (spell.shroud) row.effects=[await grantShroud(ctx,cast,entry,guard)];
      else if (teamSpells.has(spell.id)) row.effects=[await grantTeam(ctx,cast,entry,guard,row,hooks)];
      else if (radiantSpells.has(spell.id)) row.effects=[grantRadiance(ctx,cast,entry)];
      else if (spell.protection) {
        if (entry.remedy) await resolveRemedy(ctx,cast,row,guard);
        (row.effects??=[]).push(await grantProtection(ctx,cast,entry,guard));
      }
      else row.effects=[await applyEnhancement(cast,entry,guard)];
      row.complete=true;
    }
    return cast.outcome;
  }
  let blocked,apply=true;
  if (spell.missile) {
    blocked=await reactions.missileShields(targets.map(e=>e.token),guard);
    guard();
    Object.assign(shared,await rollSpellDamage(cast.damageConfig,config,rolls=>empowerSpell(ctx,cast,rolls,guard)));
    const unblocked=plan.sequence.filter(e=>!e.nullified && !blocked.has(e.token));
    if (confirm && unblocked.length) apply=await approve(shared.total,unblocked.map(entry=>({entry,multiplier:1})));
  }
  const sequence=plan.sequence?.filter(e=>!e.nullified) ?? targets;
  const darts=jimsDarts(spell.id)?[]:null;
  for (const [index,entry] of sequence.entries()) {
    guard();
    const {token,actor}=entry, row={entry,index:index+1,multiplier:1};
    rows.push(row);
    // Keep the declared order. A later ray assigned to a dead target is
    // spent, never redirected to the next creature in a split volley.
    if (isDead(ctx,actor)) {row.skippedDead=true;row.complete=true;continue;}
    if (spell.missile) {
      row.shield=blocked.has(token);row.hit=!row.shield;
      row.total=row.hit?shared.total:0;row.damage=shared.damage;
      if (row.hit && apply) {
        await songBonus(ctx,cast,row,guard);
        await resolveDamage(ctx,hooks,actor,row,guard,1,undefined,0,spell.item);
      }
    } else {
      if (await intercepted(ctx,env,turn,token,guard)) {
        row.effects=['庇护术 · 本次攻击未生效'];row.complete=true;continue;
      }
      const user=ctx.game.users.get(request.user);
      let attack;
      try {attack=planSpellAttack(ctx,turn,spell,token,{execute:true,user});}
      catch(error) {
        if (!index || !spell.repel || error.message!=='超出法术射程') throw error;
        row.effects=['超出法术射程'];row.complete=true;continue;
      }
      if (attack.reason) {row.effects=[attack.reason];row.complete=true;continue;}
      if (!attack.deflected) attack.portent=run=>withPortent(ctx,turn.actor,'attack',guard,run);
      attack.rerollHit=r=>barbsAttack(ctx,turn,r,attack,guard);
      if (spell.projected) cast.weaponAnchor=attack.anchor;
      if (spell.spiritualWeapon && !cast.continuation) row.effects=[await summonWeapon(ctx,cast,attack,guard)];
      const dice=index===0 ? cast.damageConfig : prepareSpellDamage(spell,ctx,true);
      let shroud;
      attack.slayer=foeSlayer(ctx,turn,token,cast.riderPayment??={});
      const baseRolls=dice.rolls.length;
      attack.seekSpell=(r,ac,check)=>seekSpell(ctx,cast,r,ac,check);
      attack.empowerSpell=(rolls,check)=>empowerSpell(ctx,cast,rolls.slice(0,baseRolls),check);
      attack=await protectAttack(ctx,turn.source,token,attack,reactions,guard);
      const rolled=await rollWeapon(attack,dice,config,guard,ctx.game.settings,
        r=>defendHit(ctx,turn.source,token,attack,r,dice,reactions,guard),
        async (r,d)=>{
          if (spell.overchannel) maximizeAttack(d,r.critical);
          if (spell.id==='chaos-bolt') await prepareBolt(ctx,cast,row,d,r,guard);
          markedDamage(turn,token,attack,r,d,cast.riderPayment??={},ctx);
          shroud=addShroud(ctx,turn,token,d);
        },
        (r,ac)=>inspireAttack(ctx,turn,r,ac,guard));
      Object.assign(row,rolled);
      if (row.bolt) finishBolt(row);
      guard();
      await breakInvisibility(ctx,turn.actor);
      guard();
      if (attack.consumePenalty) await attack.consumePenalty(guard);
      await consumeAdvantage(actor,guard);
      await attack.afterRoll?.(row.hit,guard);
      await row.finishImage?.(guard);
      (cast.riderPayment??={}).attacked=true;
      // Once Shield and other hit checks have finished, Shocking Grasp
      // suppresses further reactions to the hit. Damage immunity never
      // changes a hit to a miss for either of these cantrips.
      if (row.hit && spell.when.onHit) row.effects=await applyConditions(ctx,cast,entry,false,guard);
      const ward=row.hit && spell.scaled.actionType==='msak' && actor!==turn.actor && meleeRetaliation(ctx,actor);
      const response=row.hit && buffOnHit(ctx,turn,token,attack.range);
      if (darts) {
        if (row.hit) darts.push({row,attack,shroud,response});
        else row.complete=true;
        continue;
      }
      if (row.hit && !spell.attackOnly && (!confirm || await approve(row.total,[row]))) {
        row.multiplier=await mitigate(ctx,turn.source,token,attack,row,reactions,guard);
        guard();
        checkShroud(ctx,turn,shroud);
        await songBonus(ctx,cast,row,guard);
        await blessedCantrip(ctx,cast,row,guard);
        await resolveDamage(ctx,hooks,actor,row,guard,row.multiplier,undefined,0,spell.item);
        if (spell.sustain) await drainLife(ctx,cast,row,hooks,guard);
        if (shroud) await shroudDamage(ctx,turn,shroud,row,guard,env.warn);
      } else if (!row.hit && !row.redirected && (spell.after?.halfMiss || potentMiss(ctx,spell))) {
        // No hit riders, forced movement or conditions on this branch.
        const base=await rollSpellDamage({...dice,isCritical:false},config);
        row.rolls.push(...base.rolls);
        row.damage=base.damage;row.total=base.total;row.multiplier=.5;
        (row.notes??=[]).push(spell.after?.halfMiss?'强酸箭 · 未命中减半':'强力戏法 · 未命中减半');
        guard();
        if (!confirm || await approve(row.total,[row]))
          await resolveDamage(ctx,hooks,actor,row,guard,.5,undefined,0,spell.item);
      }
      if (ward) await retaliate(ctx,env,turn.source,ward,guard);
      if (spell.iceDC) await iceBurst(ctx,env,cast,token,guard);
      if (response) await response(env,guard);
      if (row.hit && spell.after && actor.system.attributes.hp.value>0)
        row.effects=await applyConditions(ctx,cast,entry,false,guard);
      if (row.hit && spell.hitSave && actor.system.attributes.hp.value>0) {
        guard();
        const plan=savePlan(actor,{...spell,save:spell.hitSave},0,config,0,ctx.game);
        row.save=await rollSave(actor,plan,ctx,guard);
        guard();
        row.effects=await applyConditions(ctx,cast,entry,row.save.success,guard);
      }
      if (row.hit && actor.system.attributes.hp.value>0 && ['ray-of-frost','guiding-bolt'].includes(spell.id))
        row.effects=[await applyEnhancement(cast,entry,guard)];
      if (row.hit && spell.repel && actor.system.attributes.hp.value>0 &&
        (!spell.modern || !['huge','grg'].includes(actor.system.traits?.size)))
        (row.effects??=[]).push(await repel(entry,10));
      if (row.hit && spell.thorn && spell.pull && actor.system.attributes.hp.value>0)
        (row.effects??=[]).push(await repel(entry,spell.pull,true));
      if (row.hit && (spell.grasp || spell.lance)) await blastHit(ctx,cast,entry,row,guard,repel);
      if (row.bolt?.jump) await jumpBolt(ctx,env,cast,row,sequence,guard);
    }
    if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,request,guard);
    row.complete=true;
  }
  if (darts) await finishDarts(ctx,env,cast,darts,guard,confirm);
  await spellRebukes(env,cast,rows);
  return cast.outcome;
}
