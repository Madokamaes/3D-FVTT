import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatantFor } from './combat-resources.js';
import { conditionOf, stopMovement } from './spell-effects.js';
import { concentrating, endFocus } from './spell-damage.js';

const linked=new WeakMap();
const stale=()=>{throw Error('武器法术的目标、效果或专注回执已变化，请 GM 核对');};

// A successful repeat save, a dispel or expiry releases only the matching
// spent smite. Unspent smites never rely on a marker on the caster.
export function installWeaponFocus({hooks,areas}) {
  hooks.on('deleteActiveEffect',e=>{
    const r=linked.get(e);
    if (!r) return;
    linked.delete(e);
    areas.enqueue(async(ctx,c,check)=>{
      if (!activeGM(ctx.game) || ctx.game.user!==r.gm || c!==r.combat ||
        r.actor.effects.get(r.focus.id)!==r.focus || r.focus.flags?.[ID]?.concentration?.cast!==r.cast ||
        r.focus.origin!==r.item.uuid || r.recipient.effects.has(e.id)) return;
      check();await endFocus(r.actor,r.focus.id);check();
    },r.combat);
  });
}

// The same end-of-turn save service handles both kinds of blindness.
// A Holy Weapon burst has no remaining concentration dependency.
export async function weaponCondition(ctx,turn,target,r,check) {
  const combat=turn.combat, actor=target.document.actor, victim=combatantFor(ctx,target);
  const {p,item,focus,dc}=r, index=combat.turns.indexOf(victim);
  if (index<0 || !activeGM(ctx.game) || turn.source.document.actor!==item.actor) stale();
  if (p.blind && actor.system.traits?.ci?.value?.has('blinded')) return false;
  const info={combat:combat.id,cast:r.cast,source:turn.source.id,round:r.start,rounds:r.rounds,focus:focus?.id??null};
  const changes=p.banish?stopMovement():[],statuses=p.banish?['incapacitated']:p.blind?['blinded']:[];
  if (p.stagger) Object.assign(info,{staggeringSmite:true,noReactions:true,endAt:target.id,
    round:combat.round,rounds:Number(index<=combat.turn),untilEnd:true});
  if (p.banish) info.banished=true;
  if (p.blind) Object.assign(info,{repeat:'con',dc,repeatMagic:true});
  check();
  const [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:p.title,img:item.img,
    origin:focus?.uuid??item.uuid,disabled:false,transfer:false,statuses,changes,
    flags:{[ID]:{spellCondition:info},...(focus?{dnd5e:{dependentOn:focus.uuid}}:{})}}]);
  check();
  if (!effect?.id || actor.effects.get(effect.id)!==effect || conditionOf(effect)?.cast!==r.cast ||
    effect.disabled || effect.isSuppressed || statuses.some(k=>!effect.statuses.has(k))) stale();
  if (focus) linked.set(effect,{...r,recipient:actor});
  if (p.banish) for (const f of concentrating(actor)) {check();await endFocus(actor,f.id);}
  return true;
}
