import { creatureType } from './combat-creature.js';
import { benefitOn } from './class-beacon.js';
import { trait } from './class-features.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { circleImmunity } from './spell-barriers.js';

const fortress='intellect-fortress-tce', protection='protection-from-evil-and-good';
const profiles=new Map([
  [fortress,{name:'智能壁垒',book:'TCE',level:3,unit:'hour',duration:1,seconds:3600,touch:false,
    detail:'心灵伤害抗性，智力、感知与魅力豁免优势'}],
  [protection,{name:'防护善恶',book:'PHB',level:1,unit:'minute',duration:10,seconds:600,touch:true,
    detail:'六类生物攻击劣势，阻止其新魅惑与恐慌，旧状态再次豁免有优势。附身、来源不明或卡外效果请 GM 核对'}]
]);
export const personalWard=id=>profiles.get(id);

export function personalWardCard(id,e) {
  const profile=profiles.get(id);
  if (!profile || e.flags?.ActiveAuras?.isAura || e.duration?.seconds!==profile.seconds || e.duration.turns) return false;
  if (id===protection) return !e.duration.rounds && !e.changes?.length;
  // The old effect says 100 rounds but the spell and seconds both specify
  // one hour. Only recognize that exact old record, never import its changes.
  const [first,...rest]=e.changes??[];
  return e.duration.rounds===100 && first?.key==='system.traits.dr.value' && first.mode===2 &&
    first.value==='psychic' && first.priority===20 && rest.length===3 && rest.every((c,i)=>
      c.key==='flags.midi-qol.advantage.ability.save.'+['cha','int','wis'][i] &&
      c.mode===2 && c.value==='1' && c.priority===20);
}

export const fortressOn=(ctx,actor,source)=>benefitOn(ctx,actor,fortress,source);
const types=new Set(['aberration','celestial','elemental','fey','fiend','undead']);
const states=new Set(['frightened','charmed','possessed']);
export function repelled(ctx,actor,source,status,from,to) {
  if (!actor || status && !states.has(status) || !types.has(creatureType(source))) return false;
  return !!benefitOn(ctx,actor,protection) || circleImmunity(ctx,from,to,status);
}

// A repeated save is special only when the original effect actually
// belongs to the specified combatant. An old fear is never deleted on cast.
export function repeatProtection(ctx,actor,effects) {
  if (!ctx?.game?.combat?.started || !effects?.length) return false;
  return effects.some(e=>{
    const info=e.flags?.[ID]?.spellCondition??trait(e), c=ctx.game.combat;
    if (!info || info.combat!==c.id || e.parent!==actor || actor.effects.get(e.id)!==e ||
      e.disabled || e.isSuppressed || ![...e.statuses??[]].some(k=>states.has(k))) return false;
    const source=c.turns.find(t=>t.tokenId===info.source)?.actor;
    if (!source?.uuid || !e.origin?.startsWith(source.uuid+'.')) return false;
    if (trait(e) && ![...source.items.values()].some(i=>i.uuid===e.origin && i.type==='feat' &&
      i.system.identifier==='dreadful-aspect')) return false;
    return repelled(ctx,actor,source);
  });
}
