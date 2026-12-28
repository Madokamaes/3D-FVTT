import { classSpell, featKey, featurePool, keyOf, levelOf, matchesCost, nativeForm, usableFeature } from './class-features.js';
import { invocation, legacyAtWill } from './class-invocations.js';
import { bindingPayment, wizardReaction } from './class-bindings.js';

// Check both ends of the dnd5e advancement. Copying a flag to another
// spell cannot give that spell one of the wizard's or warlock's choices.
function grantedBy(feature,spell) {
  const [id,step,extra]=String(spell.flags?.dnd5e?.advancementOrigin??'').split('.');
  if (id!==feature.id || !step || extra || !spell.id) return false;
  const added=feature.system.advancement?.get?.(step)?.value?.added;
  return !!added && [added,...Object.values(added)].some(v=>v && typeof v==='object' &&
    Object.hasOwn(v,spell.id) && !!v[spell.id]);
}

// Only spatial spells and recognized wizard reactions offer these modes.
// Charged items and native at-will activities keep their own payment.
export function classPayments(activity,game) {
  const {item,actor}=activity, level=item.system.level;
  const reaction=activity.activation?.type==='reaction';
  if (item.type!=='spell' || nativeForm(actor) || !level ||
    (!['action','bonus'].includes(activity.activation?.type) && !wizardReaction(game,activity)) ||
    activity.consumption.targets?.length || item.system.uses?.max || activity.uses?.max) return [];
  const bound=bindingPayment(activity,game);
  const result=bound?[bound]:[];
  for (const feature of actor.items.values()) {
    const key=featKey(feature);
    if (reaction && !['spell-mastery','signature-spells'].includes(key)) continue;
    if (!legacyAtWill.has(key) && !['favored-enemy','divine-intervention','spell-mastery','signature-spells','mystic-arcanum',
      'mystic-arcanum-'+level,'mystic-arcanum-'+level+'th-level'].includes(key) ||
      !usableFeature(feature) || feature.dependentOrigin?.active===false) continue;
    const year=String(feature.system.source?.rules??'');
    const modern=year==='2024' || year!=='2014' && game.settings.get('dnd5e','rulesVersion')==='modern';
    const offer=(label,price,atWill=false)=>{
      let pool;
      if (!atWill) {
        try {pool=featurePool(actor,[],1,feature);} catch {return;}
        if (key!=='favored-enemy' && pool.before+pool.spent!==1) return;
      }
      if (!matchesCost(feature,pool,price)) return;
      result.push({selection:'class-'+key,slot:'',level,label,feature,pool,value:pool?.before,
        intervention:key==='divine-intervention'});
    };
    if (legacyAtWill.has(key)) {
      const rule=legacyAtWill.get(key);
      if (!modern && keyOf(item)===rule.spell && level===rule.base && activity.activation.type==='action' &&
        levelOf(actor,'warlock')>=rule.min && (classSpell(item,'warlock') || grantedBy(feature,item)) &&
        (key!=='chains-of-carceri' || invocation(game,actor,'pact-of-the-chain',3,false)))
        offer(rule.label+' · 随意施放','action',true);
    } else if (key==='favored-enemy') {
      if (modern && level===1 && keyOf(item)==='hunters-mark' && levelOf(actor,'ranger')>=1 &&
        activity.activation.type==='bonus' && activity.requiresConcentration) offer('宿敌 · 猎人印记','bonus');
    } else if (key==='divine-intervention') {
      if (modern && level<=5 && levelOf(actor,'cleric')>=10 && classSpell(item,'cleric'))
        offer('神圣干预 · 动作','action');
    } else if (grantedBy(feature,item)) {
      if (key==='spell-mastery' && level<=2 && levelOf(actor,'wizard')>=18 &&
        (!modern || activity.activation.type==='action')) offer('法术精通','free',true);
      if (key==='signature-spells' && level===3 && levelOf(actor,'wizard')===20) offer('招牌法术','free');
      if (key.startsWith('mystic-arcanum') && level>=6 && levelOf(actor,'warlock')>=2*level-1)
        offer('魔能秘奥','free');
    }
  }
  return result.filter(c=>result.filter(v=>v.selection===c.selection).length===1);
}
