import { resourceIndices } from './combat-payments.js';
import { feet } from './basic-attack-rules.js';
import { isScripted } from './combat-compat.js';
import { modernRules, reactionActivity } from './spell-activity.js';

// Use the same eligibility check in the inspector and when a trigger arrives.
// This is only the card shape. Preparation, costs, sight and the actual
// trigger are checked again by the appropriate reaction owner.
export function reactionShape(game,a,id) {
  const item=a?.item,s=item?.system;
  if (item?.type!=='spell' || s.level!==(id==='counterspell'?3:1) ||
      a.dependentOrigin || a.isRider) return;
  const {range,target,activation}=a;
  if (id==='shield') {
    if (!a.canUse || a.visible===false || a.type!=='utility' || activation?.type!=='reaction' ||
        (activation.value??1)!==1 || range?.units!=='self' || range.special || target?.template?.type ||
        target?.affects?.special || !['','self'].includes(target?.affects?.type??'') ||
        !a.requiresSpellSlot || !a.consumption?.spellSlot || resourceIndices(a).length ||
        a.requiresConcentration || a.damage?.parts?.length || a.roll?.formula || a.uses?.max ||
        s.uses?.max || typeof a.consume!=='function' || isScripted(item,a) || item.flags?.dae?.macro?.command) return;
    const text=(activation.condition??'').trim().toLowerCase().replace(/[。.]$/,'');
    if (text && text!=='当你被攻击命中或被作为魔法飞弹的目标时执行' &&
        !/^(?:1 reaction,? )?(?:which you take )?when you are hit by an attack or targeted by the magic missile spell$/.test(text)) return;
    const effects=[...a.effects??[]];
    if (!effects.length && !item.effects?.size) return {};
    const link=effects[0],e=link?.effect??item.effects?.get(link?._id),c=e?.changes?.[0];
    if (effects.length!==1 || item.effects.size!==1 || !e || e.disabled || e.transfer ||
        e.statuses?.size || link.level?.min || link.level?.max || isScripted(e) ||
        e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.isAura || e.changes?.length!==1 ||
        c.key!=='system.attributes.ac.bonus' || c.mode!==2 || Number(c.value)!==5) return;
    return {};
  }
  const modern=modernRules(game,item);
  if (!reactionActivity(a,id,modern)) return;
  const sixty=Math.abs(range?.value*feet(range?.units)-60)<.001;
  if (id==='counterspell' && ['save','utility','check'].includes(a.type) && sixty) {
    if (modern && a.save?.ability?.size && (a.save.ability.size!==1 || !a.save.ability.has('con'))) return;
    return {modern};
  }
  if (id!=='feather-fall' || a.type!=='utility') return;
  const self=range?.units==='self' || target?.affects?.type==='self';
  const count=Number(target?.affects?.count||5);
  if ((!self && !sixty) || !Number.isInteger(count) || count<1 || count>5 || target?.affects?.special ||
      !['','self','ally','creature','any'].includes(target?.affects?.type??'')) return;
  return {modern,self,count};
}
