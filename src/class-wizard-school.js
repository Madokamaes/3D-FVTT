import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, keyOf, levelOf, nativeForm, usableFeature } from './class-features.js';

// The PHB pack shipped without identifiers on these cards. Match the class,
// printing, level, source and activity shape together. No description parsing.
const div='预言学派',abj='防护学派';
const profiles={
  portent:[div,2,'预兆 Portent','special',2],
  expert:[div,6,'预言专家 Expert Divination'],
  greater:[div,14,'高等预兆 Greater Portent'],
  ward:[abj,2,'奥术守御 Arcane Ward','special',1],
  project:[abj,6,'投射守御 Projected Ward','reaction'],
  improved:[abj,10,'精通防护 Improved Abjuration'],
  resistance:[abj,14,'法术抗性 Spell Resistance']
};
export function wizardCard(actor,key) {
  const [school,level,name,activation,max=0]=profiles[key];
  if (levelOf(actor,'wizard')<level || nativeForm(actor)) return;
  let item;
  for (const i of actor.items.values()) {
    if (i.type==='subclass' && i.system.classIdentifier==='wizard' &&
        keyOf(i)!==(school===div?'school-of-divination':'school-of-abjuration')) return;
    if (i.type!=='feat' || i.name!==name) continue;
    if (item) return;
    item=i;
  }
  if (!item || item.actor && item.actor!==actor || item.dependentOrigin?.active===false ||
      item.flags?.[ID]?.combat?.require!=null || !usableFeature(item)) return;
  const {source,type,requirements,activities,uses:u}=item.system;
  if (keyOf(item) || type?.value!=='class' || requirements!==school+'等级 '+level ||
      source?.rules!=='2014' || source.custom!==(school===div?'PHB':'PHB pg. 79')) return;
  if (max) {
    if (u?.max!==max || !Number.isInteger(u.spent) || u.spent<0 || u.spent>max || u.value!==max-u.spent ||
        u.recovery?.length!==1 || u.recovery[0].period!=='lr' || u.recovery[0].type!=='recoverAll') return;
  } else if (u?.max) return;
  const effects=item.effects;
  if (key==='resistance') {
    const e=effects?.size===1 && effects.values().next().value;
    if (!e?.transfer || e.disabled || e.isSuppressed || isScripted(e) || e.statuses?.size ||
        e.changes?.length!==2 || e.changes[0].key!=='system.traits.dr.custom' || e.changes[0].value!=='spell' ||
        e.changes[1].key!=='flags.midi-qol.magicResistance.all' || e.changes[1].value!=='+1') return;
  } else if (key!=='ward' && effects?.size) return;
  if (!activation) return !activities?.size && item;
  const a=activities?.size===1 && activities.get('dnd5eactivity000');
  if (!a || a.type!=='utility' || a.activation?.type!==activation || (a.activation.value??1)!==1 ||
      a.activation.condition || a.effects?.length!==(key==='ward'?1:0) || a.requiresConcentration ||
      a.uses?.max || a.consumption?.targets?.length || a.consumption?.scaling?.allowed || a.roll?.prompt) return;
  if (key==='ward') {
    const e=effects?.size===1 && effects.get(a.effects[0]._id);
    if (!e || e.transfer || e.disabled || e.changes?.length || e.statuses?.size || isScripted(e) ||
        !/^2 \* @classes\.wizard\.levels \+ @abilities\.(wis|int)\.mod$/.test(a.roll?.formula)) return;
  } else if ((a.roll?.formula??'')!==(key==='portent'?'d20':'')) return;
  return item;
}

export function abjurationBonus(actor,ability,item) {
  if (item?.type!=='spell' || item.system.school!=='abj' ||
      !['counterspell','dispel-magic'].includes(keyOf(item)) || !wizardCard(actor,'improved')) return 0;
  const prof=actor.system.attributes.prof,check=actor.system.abilities[ability]?.checkProf;
  if (!Number.isInteger(prof) || prof<2 || prof>6) return 0;
  if (!check?.hasProficiency) return prof;
  // In particular Jack of All Trades is replaced, not added twice.
  return Number.isInteger(check.flat) && check.flat>=0 && Number(check.term)===check.flat?
    Math.max(0,prof-check.flat):0;
}

const recovered=new WeakSet();
export async function expertDivination(ctx,cast,guard) {
  const {turn,spell}=cast,{actor}=turn,{item,cost}=spell;
  if (item.type!=='spell' || item.system.school!=='div' || spell.continuation || !cost.slot ||
      cost.copy || cost.storage || !Number.isInteger(cost.level) || cost.level<2 || cost.level>9 ||
      !ctx.game.user.isGM || ctx.game.users.activeGM!==ctx.game.user || recovered.has(cast)) return;
  const expert=wizardCard(actor,'expert');
  if (!expert) return;
  const available=[];
  for (let level=1;level<cost.level && level<=5;level++) {
    const slot='spell'+level,s=actor.system.spells[slot];
    if (Number.isInteger(s?.value) && Number.isInteger(s.max) && s.value>=0 && s.value<s.max)
      available.push({slot,level,value:s.value,max:s.max});
  }
  if (!available.length || !globalThis.foundry?.applications?.api?.DialogV2?.wait) return;
  const paid=()=>actor.system.spells[cost.slot]?.value===cost.value-1;
  if (!paid()) return;
  guard();
  recovered.add(cast);
  const chosen=await globalThis.foundry.applications.api.DialogV2.wait({
    window:{title:'预言专家'},content:'<p>本次施放 '+cost.level+' 环预言法术。选择要恢复的一个低环法术位。</p>',
    buttons:[...available.map(c=>({action:c.slot,label:c.level+' 环',callback:()=>c.slot})),
      {action:'none',label:'放弃',default:true,callback:()=>null}],rejectClose:false});
  const pick=available.find(c=>c.slot===chosen);
  if (!pick) return;
  guard();
  const {slot,value,max}=pick,s=actor.system.spells[slot];
  if (actor.items.get(item.id)!==item || wizardCard(actor,'expert')!==expert || !paid() ||
      s?.value!==value || s.max!==max) throw Error('预言专家的来源或法术位已改变');
  await actor.update({['system.spells.'+slot+'.value']:value+1});
  guard();
  if (actor.system.spells[slot]?.value!==value+1) throw Error('未确认预言专家的法术位恢复');
  return '预言专家 · 恢复一个 '+pick.level+' 环法术位';
}
