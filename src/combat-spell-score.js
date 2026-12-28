import { ongoing, passive } from './class-features.js';
import { failureOdds, returnValue } from './combat-downed.js';
import { blockedRecovery, deathState } from './combat-death.js';
import { ATTACK_MODULE as ID } from './combat-traits.js';
import { obscured,turnWeapons,attackBlock } from './basic-attack.js';
import { checkRecipient } from './class-actions.js';
import { rules as smites } from './class-smite-cards.js';
import { canSeeToken } from './combat-reach.js';
import { silenced } from './combat-resources.js';
import { marks, potentMiss } from './class-magic.js';
import { aidIncrease } from './class-aid.js';
import { radiantRecipients, radiantSpells } from './class-radiance.js';
import { conditionOf, effectsOf } from './spell-effects.js';
import { protectedFromFear } from './class-auras.js';
import { saveMultiplier } from './spell-saves.js';
import { criticalChance, expectedRolls, laterAttack, previewDice } from './combat-advice-score.js';
import { spellRestriction } from './combat-resources.js';
import { prepareSpellDamage } from './spell-damage.js';
import { poolChances } from './spell-sleep.js';
import { poolAllocation } from './abilities/restoration.js';
import { automaticCommandTarget } from './spell-command.js';
import { planPush, safePushLanding } from './combat-motion.js';
import { incapacitated } from './basic-attack-rules.js';
import { armament, checkArmament } from './armament-state.js';

// Compare effects in the same points as rateAttack. Unknown effects cannot
// earn a score merely because their activity occupies a high-level slot.
const control={paralyzed:47,stunned:43,petrified:45,incapacitated:39,unconscious:38,restrained:25,banished:38,
  blinded:22,frightened:17,poisoned:15,grappled:13,prone:11,charmed:10,deafened:4,bane:18,synaptic:20,mindWhip:20};
const extended={slowed:31,faerieFire:23,coated:17,enfeebled:16,pain:27,dancing:33,
  shatteredReality:31,coinDistraction:14,levitating:13,sealed:35,duel:13,phantasm:14,
  earthGrip:23,grounded:18,feeblemind:36,aged:29,mindCell:21,burning:22};

export const friendlySpell=s=>!!(s.heal || s.support || s.enhance && !marks.has(s.id));

// A cloud deals no damage. Score the additional endpoints it will actually
// obscure, especially ranged threats. Silence suppresses verbal components
// even on a creature immune to deafness, but does not suppress innate feats.
function areaValue(turn,entry,spell,modern) {
  const {actor,body}=entry, {when}=spell;
  if (when.obscures || spell.id==='silence') {
    if (when.obscures ? obscured(turn.scene,body,actor.statuses) : silenced(actor)) return 0;
    let vocal=false, ranged=false;
    if (modern) {
      vocal=!!actor.system.attributes.spellcasting || actor.statuses.has('concentrating');
      ranged=[...actor.items.values()].some(i=>i.type==='weapon' && i.system.equipped && i.system.range?.value>=30);
      return when.obscures?(ranged || vocal?19:6):vocal?34:0;
    }
    for (const item of actor.items.values()) {
      if (item.type==='spell' && item.system.properties?.has('vocal') &&
        (item.system.canPrepare===false || item.system.prepared>0) &&
        (!item.system.uses?.max || item.system.uses.value>0)) vocal=true;
      for (const a of item.system.activities?.values?.()??[]) {
        if (a.canUse!==false && a.visible!==false && ['rwak','rsak'].includes(a.actionType)) ranged=true;
      }
      if (ranged && vocal) break;
    }
    return when.obscures ? (ranged || vocal?19:6) : vocal?34:0;
  }
  if (when.follow) return 10;
  if (when.terrain && !(actor.system.attributes.movement?.fly>0)) return when.travel?11:5;
  return 0;
}

function supportValue(ctx,turn,spell,actor,ability,foes) {
  const {hp,movement}=actor.system.attributes;
  const maximum=hp.effectiveMax??hp.max;
  if (spell.id==='aid') {
    const gain=aidIncrease(actor,spell);
    return gain>0?Math.min(28,gain*1.6)+(hp.value===0?55:hp.value<maximum*.4?8:0):0;
  }
  if (ongoing(actor,spell.id) || hp.value<=0) return 0;
  if (spell.id==='sanctuary') {
    if (actor===turn.actor && !turn.action) return 0;
    return hp.value<maximum*.25?32:hp.value<maximum*.5?16:0;
  }
  if (spell.id==='beacon-of-hope') {
    // Wisdom saves have value even at full health. Do not count hypothetical
    // healing as damage prevented or assume a new spell slot will be spent.
    return 5+Math.min(9,Math.max(0,maximum-hp.value)*.45);
  }
  if (spell.id==='heroism') {
    const a=spell.activity, caster=turn.actor.system;
    const mod=caster.abilities[a.spellcastingAbility || a.item.system.ability || caster.attributes.spellcasting]?.mod;
    return Math.max(0,(mod??0)-(hp.temp||0))*3+(actor.statuses.has('frightened')?29:0);
  }
  if (spell.id==='aura-of-vitality') {
    // Assess one legal bonus-action heal. No credit for ten hypothetical
    // rounds of future concentration or for targets outside the aura.
    if (turn.bonus || turn.choice) return 0;
    let best=0;
    for (const c of turn.combat.turns) {
      if (c.defeated || c.hidden) continue;
      const t=ctx.canvas.tokens.get(c.tokenId),d=t?.document;
      if (!d?.actor || !canSeeToken(t) || d.disposition!==turn.source.document.disposition ||
        blockedRecovery(d.actor,turn.combat) || d.actor.statuses.has('coverTotal') && t!==turn.source) continue;
      const h=d.actor.system.attributes.hp, missing=(h.effectiveMax??h.max)-h.value;
      if (!(missing>=7 || h.value===0)) continue;
      try { checkRecipient(ctx,turn,t,{key:spell.id,target:'creature',range:30},ctx.game.user); }
      catch {continue;}
      best=Math.max(best,h.value===0?86:h.value/h.max<.4?49:22);
    }
    return best;
  }
  const smite=smites.get(spell.id);
  if (smite) {
    // A later hit may put allies inside the five-foot burst. Leave Hail of
    // Thorns to explicit use until the GM can commit to a safe impact point.
    if (smite.ranger==='hail') return 0;
    if (turn.choice || !turnWeapons(turn).some(w=>!w.offhand && !w.hew &&
      (smite.ranger==='ensnare' || smite.type==='radiant' || w.group==='melee') && !attackBlock(ctx,turn,w))) return 0;
    if (smite.ranger==='ensnare') return 14+Math.min(4,spell.cost.level)*2;
    const dice=smite.save?smite.dice:spell.cost.level;
    return 9+3.5*dice+(smite.save?7:0);
  }
  // A future weapon hit is not immediate damage. Count only allies who
  // can currently benefit, without predicting their targets or future dice.
  if (radiantSpells.has(spell.id)) {
    const recipients=radiantRecipients(ctx,turn,spell.id);
    if (!recipients) return 0;
    return spell.id==='divine-favor' ? 12+Math.min(3,Math.max(0,turn.limit-turn.used))*6 : Math.min(72,recipients*16);
  }
  if (spell.id==='bless') return 14;
  if (spell.id==='greater-invisibility') return actor.statuses.has('invisible')?0:31;
  if (spell.id==='haste') return hp.value<maximum*.25?12:34;
  if (spell.id==='fly') return movement?.fly>0?0:18;
  if (spell.id==='longstrider' || spell.id==='jump') return movement?.walk>0?9:0;
  if (spell.id==='shield-of-faith') return hp.value<maximum*.6?26:15;
  if (spell.id==='death-ward') return hp.value+Number(hp.temp||0)<=maximum*.35?32:0;
  if (spell.id==='mage-armor' || spell.id==='barkskin') {
    const ac=actor.system.attributes.ac.value;
    return Math.max(0,Math.min(5,(spell.id==='barkskin'?16:13+actor.system.abilities.dex.mod)-ac))*7;
  }
  if (spell.id==='protection-from-poison') return actor.statuses.has('poisoned')?23:0;
  if (spell.id==='invisibility') return actor.statuses.has('invisible')?0:hp.value<maximum*.4?22:9;
  if (ability.modern) {
    const hurt=hp.value/maximum<.45;
    const threat=[...foes.values()].filter(e=>!incapacitated(e.token.document.actor.statuses));
    const close=threat.filter(e=>e.distance<=15).length;
    const caster=threat.some(e=>e.focus || e.token.document.actor.system.attributes.spellcasting);
    if (['magic-stone','shadow-blade','flame-blade','swift-quiver','zephyr-strike','shillelagh','tensers-transformation'].includes(spell.id)) {
      checkArmament(ctx,turn,spell);
      if (armament(ctx.game,actor,spell.id) || turn.choice) return 0;
      const distance=threat[0]?.distance??Infinity;
      if (spell.id==='shadow-blade') return !turn.action && distance<=60?distance<=5.51?51:29:0;
      if (spell.id==='flame-blade') return !turn.action && distance<=5.51?43:0;
      if (spell.id==='magic-stone') return !turn.action && distance<=60?24:0;
      const ready=turnWeapons(turn).filter(w=>!w.manual && !w.offhand && !attackBlock(ctx,turn,w));
      if (!ready.length) return 0;
      if (spell.id==='swift-quiver') return ready.some(w=>w.group==='ranged' && w.item.system.properties?.has('amm') &&
        !w.item.system.properties.has('lod') && ['longbow','shortbow'].includes(w.item.system.type?.baseItem || w.item.system.identifier))?50:0;
      if (spell.id==='zephyr-strike') return close?39:20;
      if (spell.id==='shillelagh') return close?23:0;
      if (spell.id==='tensers-transformation') return close || hurt?68:0;
    }
    if (spell.id==='crown-of-stars') return close || threat.some(e=>e.distance<=120)?45:0;
    if (spell.id==='blur') return close || hurt?39:18;
    if (spell.id==='stoneskin') return hurt?42:28;
    if (spell.id==='invulnerability') return hurt || close>1?111:62;
    if (spell.id==='mind-blank') return caster?37:0;
    if (['true-seeing','see-invisibility'].includes(spell.id))
      return threat.some(e=>e.token.document.actor.statuses.has('invisible'))?38:0;
    if (spell.id==='spider-climb') return !movement?.climb && turn.scene.flags?.['fvtt-browser-3d']?.surfaceNavigation?.enabled?16:0;
    if (spell.id==='intellect-fortress-tce') return caster?31:0;
    if (spell.id==='circle-of-power' || spell.id==='aura-of-purity' || spell.id==='aura-of-life') {
      const nearby=turn.combat.turns.filter(c=>{
        const t=!c.hidden && !c.defeated && ctx.canvas.tokens.get(c.tokenId);
        if (!canSeeToken(t) || t.document.disposition!==turn.source.document.disposition) return false;
        try {checkRecipient(ctx,turn,t,{target:'creature',range:30},ctx.game.user);return true;}
        catch {return false;}
      }).length;
      return Math.min(76,nearby*(caster?21:10));
    }
    if (['protection-from-evil-and-good','dispel-evil-and-good'].includes(spell.id))
      return threat.some(e=>['undead','fiend','fey','celestial','aberration','elemental'].includes(
        e.token.document.actor.system.details?.type?.value))?34:0;
    if (spell.shroud) return close && turnWeapons(turn).length?29:0;
    if (spell.id==='blade-ward') return close || hurt?22:0;
    if (spell.id==='resistance') return caster?16:0;
    if (spell.id==='freedom-of-movement') return actor.statuses.has('restrained') || actor.statuses.has('grappled')?37:12;
    if (['investiture-of-ice','investiture-of-stone','investiture-of-wind','investiture-of-flame'].includes(spell.id))
      return close || hurt?48:26;
  }
  throw Error('强化效果需 GM 估算');
}

function controlValue(ctx,entry,spell,probability,modern) {
  const {actor}=entry, immune=actor.system.traits?.ci?.value;
  let best=0;
  const limit=modern && spell.id==='divine-word'?({kill:0,stun:3,blind:2,deafen:1}[entry.branch]??0):Infinity;
  let index=0;
  for (const {status,onSave} of spell.statuses) {
    if (++index>limit) break;
    let value=control[status] || modern && extended[status];
    if (value && modern && !control[status]) {
      if (spellRestriction(actor,ctx.game.combat,status)) continue;
      if (status==='grounded' && !(actor.system.attributes.movement?.fly>0) ||
        status==='pain' && actor.system.attributes.hp.value>100 ||
        ['pain','dancing'].includes(status) && immune?.has('charmed') ||
        status==='phantasm' && !spell.gameRules) continue;
      if (status==='feeblemind' && !actor.system.attributes.spellcasting) value=10;
    }
    if (!value || actor.statuses?.has(status) || immune?.has(status) ||
      status==='frightened' && protectedFromFear(ctx,entry.token) ||
      spell.when.wake && status==='incapacitated' && immune?.has('charmed') ||
      status==='bane' && effectsOf(actor).some(e=>!e.disabled && conditionOf(e)?.bane)) continue;
    // E.g. paralysis and incapacitation overlap. Count the strongest benefit.
    best=Math.max(best,value*(onSave?1:probability));
  }
  return best;
}

export function scoreSpell(ctx,turn,plan,ability,{style,focusTarget,foes,route,curves,field,successive}) {
  const {spell,targets}=plan, {rank}=style, {cost}=spell;
  const key=spell.wounded?'wounded':spell.element??'';
  let dice=ability.formulas.get(key);
  if (!dice && (spell.damage || spell.heal) && !(ability.modern && ['full','pool'].includes(spell.restoration))) {
    const preview=data=>previewDice(ctx,data.rolls,spell.attack?(data.critical??{}):null);
    dice=preview(prepareSpellDamage(spell,ctx));
    if (spell.shots>1 && !spell.missile) ability.repeat=preview(prepareSpellDamage(spell,ctx,true));
    ability.formulas.set(key,dice);
  }
  const factors=[], rows=[];
  const add=(name,value)=>{if (Math.abs(value)>.04) factors.push({name,value});};
  let effective=0, drops=0, urgent=0, status=0, pressure=0, accuracy=0, focus=false, area=0, execution=0;
  const mark=spell.enhance && marks.has(spell.id), delayed=spell.when.zone && !spell.when.initial;
  const sleep=spell.hpPool && poolChances(spell,targets);
  const allocation=ability.modern && spell.restoration==='pool'?poolAllocation(targets):null;
  if (allocation && !spell.gameRules && targets.reduce((n,e)=>{
    const h=e.actor.system.attributes.hp;return n+(h.effectiveMax??h.max)-h.value;
  },0)>700) return;
  let displacement=0,finish=0,rescue=0;
  for (const entry of targets) {
    if (entry.protected) continue;
    const {actor,token,save}=entry, hp=actor.system.attributes.hp;
    const volley=successive && spell.shots>1 && entry.attack;
    const attack=volley && entry!==targets[0]?laterAttack(turn,entry.attack,actor,false):entry.attack;
    const subsequent=volley && entry.rays>1?laterAttack(turn,attack,actor):undefined;
    if (!Number.isFinite(hp?.value)) throw Error('目标生命值未确认');
    const chance=sleep?(sleep.get(entry)??0):save?save.chance:attack?attack.chance:1;
    if (!Number.isFinite(chance)) throw Error('无法估算命中或豁免');
    const foe=foes.get(token);
    if (ability.modern && (spell.repel || spell.id==='thunderwave') &&
        !safePushLanding(ctx,turn.source,token,10,spell.repel?entry.rays??1:1)) return;
    if (curves && spell.missile && (actor.statuses?.has('shield') ||
        [...actor.effects.values()].some(e=>!e.disabled && !e.isSuppressed && e.flags?.[ID]?.shield))) return;
    const damageChance=(cap,curve)=>{
      let miss=save?saveMultiplier(save,true):spell.attack && potentMiss(ctx,spell)? .5:0;
      if (save && !miss && !save.evasion && !save.circle && !cost.level && spell.item.type==='spell' &&
          passive(turn.actor,'potent-cantrip')) miss=.5;
      return expectedRolls(entry===targets[0]?dice:ability.repeat??dice,actor,cap,chance,
        {hit:saveMultiplier(save,false),curve,miss,critical:criticalChance(attack),
          rays:entry.rays??1,shared:spell.missile,repeat:ability.repeat,subsequent});
    };
    if (foe?.down) {
      // A control rider or overkill at zero HP earns no damage credit.
      // Resolve the *individual* successful impacts after defenses.
      if (!spell.damage || delayed || spell.id==='harm' || !dice) continue;
      const curve={};
      const hit=damageChance(foe.temp+1,curve);
      if (!hit) continue;
      const {byShots,failures,death,points}=failureOdds(foe,curve);
      if (!(points>0)) continue;
      finish+=points;
      rows.push({token,name:foe.name,chance,gain:0,drop:0,denial:0,curve,byShots,
        finisher:{failures,death,points,before:foe.down.failure}});
      continue;
    }
    let gain=0,byShots,drop=0,denial=0,curve,finisher;
    if (spell.heal) {
      const temp=spell.heal==='temphp', maximum=hp.effectiveMax??hp.max,missing=maximum-hp.value;
      if (!(maximum>0) || hp.value<0 || (temp?!hp.value:missing<=0 || blockedRecovery(actor,turn.combat))) return;
      gain=allocation?allocation[targets.indexOf(entry)]:ability.modern && spell.restoration==='full'?missing:
        expectedRolls(dice,null,temp?Number.MAX_SAFE_INTEGER:missing,1,{offset:temp?hp.temp??0:0})?.effective;
      if (!(gain>0)) return;
      if (!temp) urgent+=hp.value===0 ? (rank>=3?68:43) : hp.value/maximum<=.35 ? 22 : hp.value/maximum<=.6 ? 9 : 0;
      if (curves && !temp && !hp.value) {
        const d=deathState(actor);
        rescue+=d.stable?0:7+16*d.failure;
      }
    } else if (spell.cleanse) {
      const r=entry.remedy, mod=turn.actor.system.abilities?.[r?.ability]?.mod;
      if (!r || r.dc && !Number.isFinite(mod)) return;
      status+=r.value*(r.dc?Math.max(0,Math.min(1,(21+mod-r.dc)/20)):1);
    } else if (friendlySpell(spell)) {
      const value=supportValue(ctx,turn,spell,actor,ability,foes);
      if (!value) return;
      status+=value;
    } else if (mark) {
      if (!foe || ongoing(actor,spell.id) || !(foe.hp>0)) return;
      const damageType=spell.id==='hex'?'necrotic':spell.modern?'force':null;
      if (damageType && actor.system.traits?.di?.value?.has(damageType)) return;
      // Marking an enemy promises no hit. Prefer robust targets and an
      // unspent Attack action, without adding phantom damage to the preview.
      status+=Math.min(22,foe.hp*.65)+(!turn.action?Math.min(24,turn.limit*10):0);
      if (token.id===focusTarget) focus=true;
    } else {
      if (!foe || entry.branch==='none' || ability.modern && entry.branch==='unaffected') return;
      area+=areaValue(turn,entry,spell,ability.modern);
      if (ability.modern && spell.command) {
        if (incapacitated(actor.statuses) || !automaticCommandTarget(ctx,turn,entry,spell.command)) return;
        denial=chance;
        status+=(42+(spell.command==='grovel' && foe.distance<=10?6:0))*chance;
      }
      if (ability.modern && (spell.id==='gust-of-wind' || spell.id==='gust' || spell.repel)) {
        try {
          const end=planPush(ctx,turn.source,token,spell.repel?10:spell.id==='gust'?5:15);
          if (end) {
            const g=turn.scene.grid,d=token.document;
            const travel=Math.hypot(end.x-d.x,end.y-d.y)/g.size;
            displacement+=chance*Math.min(3,travel)*(foe.distance<=10?7:3);
          }
        } catch { /* A blocked push never earns positioning credit. */ }
      }
      if (ability.modern && spell.id==='gust-of-wind') area+=7;
      if (ability.modern && spell.id==='bestow-curse' && spell.option==='attack') status+=24*chance;
      if (ability.modern && spell.id==='telekinesis' && spell.option==='hold' && !actor.statuses.has('restrained')) status+=18;
      if (entry.branch==='kill') {
        // A direct death has tactical value but deals no damage and
        // bypasses temporary HP. Keep this separate from expected HP loss.
        const p=ability.modern?chance:1;
        execution+=p*(ability.modern && entry.deathWard?15:28+Math.min(122,(hp.value+(hp.temp??0))*1.8));
        drop=entry.deathWard?0:p;
      } else if (spell.damage) {
        const nonlethal=ability.modern && spell.id==='harm';
        if (nonlethal && foe.hp<=1) return;
        if (curves) curve={};
        const estimate=damageChance(foe.hp-Number(nonlethal),curve);
        if (!estimate) throw Error('无法估算该伤害');
        byShots=estimate.byShots;
        gain=estimate.effective;
        if (!delayed && !nonlethal) {drops+=estimate.drop;drop=estimate.drop;}
        if (drop && byShots?.at(-2)?.drop>0 && field?.observation?.deathSaves && !entry.deathWard) {
          const unit=field.foes.find(u=>u.id===token.id);
          if (unit) {
            const odds=failureOdds({hp:foe.hp,...returnValue(field,unit)},curve);
            if (odds.points>0) {
              const {failures,death,points}=odds;
              finish+=points;
              finisher={failures,death,points,before:0,afterDrop:true};
              for (const [i,b] of byShots.entries()) b.points=2.5*b.effective+24*b.drop+odds.byShots[i].points;
            }
          }
        }
        if (rank>=4 && foe.focus && gain>0) pressure+=chance*10;
        if (rank>=4 && foe.next) pressure+=drop*15;
      }
      const effect=entry.branch==='stop' ?
        (['walk','climb','fly','swim','burrow'].some(k=>actor.system.attributes.movement?.[k]>0)?14:0) :
        controlValue(ctx,entry,spell,chance,ability.modern);
      status+=effect;
      if (effect>0 && !delayed) {
        const hard=entry.branch==='stun' || spell.statuses.some(s=>control[s.status]>=38 || s.status==='sealed');
        denial=Math.max(denial,Math.min(chance,effect/(hard?39:78)));
      }
      if (rank>=4 && effect && foe.next) pressure+=effect*.35;
      if (token.id===focusTarget && (effect || gain || execution)) focus=true;
    }
    effective+=gain;
    accuracy+=subsequent?(chance+subsequent.chance*(entry.rays-1))/entry.rays:chance;
    const name=(foe?.name??token.document.name)+(spell.shots>1?' ×'+entry.rays:'');
    rows.push({token,name,chance,gain,byShots,drop,denial,branch:entry.branch,finisher,...(curve?{curve}:{})});
  }
  if (!rows.length || !(effective>0 || status>0 || area>0 || execution>0 || displacement>0 || finish>0)) return;
  add('击退与拉开距离',displacement);
  if (spell.heal) {
    // Never spend a finite slot topping up a nearly uninjured ally.
    if (!urgent && (cost.slot || cost.resource) && effective<3+cost.level) return;
    add('有效治疗',Math.min(90,effective*2.5));
    add('救援紧迫度',Math.min(96,urgent));
    add('抢在下次死亡豁免前救援',Math.min(60,rescue));
    add('支援',18);
  } else if (friendlySpell(spell)) {
    add(spell.cleanse?'解除同伴受控状态':'强化队友',status+12);
  } else if (mark) {
    add('标记后续攻击目标',status+19);
    if (focus) add('配合队友集火',8);
  } else {
    add('可施放',finish && rows.every(r=>r.finisher && !r.finisher.afterDrop)?4:rank===1?46:25);
    add('阻止倒地对手被救起',Math.min(125,finish));
    add('律令直接死亡',execution);
    if (spell.save || spell.attack) add(spell.save?'豁免失败机会':'命中把握',accuracy/rows.length*10);
    if (area) add(spell.when.obscures?'遮蔽对手视线':spell.id==='silence'?'限制言语施法':'限制区域移动',Math.min(72,area));
    if (delayed) add(spell.when.travel?'每移动 5 尺的潜在伤害':'下次触发的潜在伤害',Math.min(80,effective*1.8));
    else add('有效伤害',Math.min(110,effective*2.5));
    add('压至零血',Math.min(50,drops*(rank>=3?24:9)));
    add(delayed?'触发后限制行动':'限制行动',Math.min(85,status));
    add('打断专注或抢先压制',Math.min(26,pressure));
    if (rank>=3 && focus) add('配合队友集火',8);
  }
  if (spell.bonus) add('保留主动作',turn.action?0:5);
  if (spell.concentration) add('占用专注',-4);
  if (spell.pool) add('术法点代价',-3*spell.pool.cost);
  if (cost.slot) add('法术位代价',-cost.level*(rank>=4?3:2)-(cost.value===1?4:0));
  if (cost.resource) {
    const units=cost.units??1;
    add(units>1?'消耗充能':'有限使用次数',-(cost.uses<units*2?7:3)-Math.min(5,units-1));
  }
  if (route) {
    add('移动代价',-6*route.budget.cost/route.budget.speed);
    add('借机风险',-Math.min(3,route.risks.length)*(rank>=3?22:8));
  }
  return {rows,effective:delayed?0:effective,...(delayed?{potential:effective}:{}),factors,score:factors.reduce((n,f)=>n+f.value,0)};
}

// Keep one promising allocation per total number of shots. This takes at
// most targets × shots² comparisons, without enumerating every assignment.
// The final proposal goes back through the exact multi-target plan and score.
export function splitShots(rows,shots) {
  const best=[{score:0,split:[]}];
  for (const {token,byShots} of rows) {
    for (let n=shots;n>0;n--) for (let k=1;k<=n;k++) {
      const prev=best[n-k];
      if (!prev) continue;
      const {effective,drop,points}=byShots[k-1];
      const score=prev.score+(points??2.5*effective+24*drop);
      if (!best[n] || score>best[n].score) best[n]={score,split:prev.split.concat(Array(k).fill(token.id))};
    }
  }
  const split=best[shots]?.split;
  if (split && new Set(split).size>1) return {target:split[0],split};
}
