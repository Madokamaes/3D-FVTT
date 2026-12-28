import { isScripted,legacyActive } from './combat-compat.js';
import { levelOf, ongoing, trait } from './combat-traits.js';

// These legacy packs predate the system's fighting-style advancements.
// Match the source and its declaration. A localized name alone is inert.
const cards={
  archery:['uZjBfwzuVt0KO2iD','fr','72; 73; 91',['ZDgCN7P5zEfBq8dC','system.bonuses.rwak.attack','+2']],
  defense:['En7ex9752IkmvyKQ','frp','72; 73; 85; 91',['9GSYQ3AW6Uz3mel0','system.attributes.ac.bonus','+1']],
  dueling:['VoKRG6XqUxTz4rT3','frp','72; 73; 84; 91'],
  'two-weapon-fighting':['9U4ePVABZME8Syk9','fr','72; 73; 91'],
  'great-weapon-fighting':['bfBqO9i1IWHXezXk','fp','72; 73; 84'],
  protection:['8OGJqqmq5Vtx0QJy','fp','72; 73; 84'],
  blind:['5M9eFqLMIbkwKy0b','frp',null,['wa874yOJTDAQmPEy','system.attributes.senses.blindsight','10']],
  thrown:['nXNzOQmtv0e6egnX','fr'],
  unarmed:['B38xqQQ5E8HdqNzQ','f'],
  superior:['XDsHOwUjo6dJSK4b','f']
};
function fromPack(i,[id,,page]) {
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return ref?ref==='Compendium.dnd5e_classpack.'+(page?'class-abilityphb':'extra-ability')+'.Item.'+id:i?.id===id;
}
const scripted=i=>isScripted(i) || i.flags?.dae?.macro?.command || i.flags?.warpgate || i.flags?.['advanced-macros'] ||
  ['itemCondition','otherCondition','reactionCondition','effectCondition'].some(k=>!!i.flags?.['midi-qol']?.[k]);
function matching(actor,i,key) {
  const [,allowed,page,effect]=cards[key],s=i.system;
  if (i.actor!==actor || actor.items.get(i.id)!==i || !i.uuid || i.canUse===false || scripted(i) ||
      i.flags?.['fvtt-browser-3d']?.combat?.require!=null || s.type?.value!=='class' || s.type.subtype!=='fightingStyle' ||
      s.source?.rules!=='2014' || s.source.revision!==1 || s.source.custom!==(page?'PHB pg. '+page:'TCE') ||
      s.identifier!==(page?'-'+key:'') || s.uses?.autoDestroy || key!=='superior' && s.uses?.max ||
      !s.activities?.get || !i.effects?.get || i.effects.size!==(effect?1:0)) return false;
  if (!(levelOf(actor,'fighter')>=1 || allowed.includes('r') && levelOf(actor,'ranger')>=2 ||
      allowed.includes('p') && levelOf(actor,'paladin')>=2)) return false;
  if (effect) {
    const e=i.effects.get(effect[0]), c=e?.changes?.[0];
    if (!e || e.disabled || e.isSuppressed || !e.transfer || scripted(e) || e.statuses?.size ||
        e.flags?.dae?.enableCondition || e.flags?.dae?.disableCondition || e.flags?.ActiveAuras?.isAura ||
        e.changes?.length!==1 || c.key!==effect[1] || c.mode!==2 || c.value!==effect[2]) return false;
  }
  const list=s.activities;
  if (key==='superior') return s.uses?.max===1 && s.uses.recovery?.length===1 &&
    s.uses.recovery[0].period==='sr' && s.uses.recovery[0].type==='recoverAll' && !list.size;
  for (const v of list.values()) if (v.item!==i || v.actor!==actor || v.visible===false || v.canUse===false ||
    v.isRider || v.dependentOrigin || isScripted(i,v) || v.getLinkedActivity?.() || v.effects?.length ||
    v.roll?.formula || v.requiresConcentration || v.requiresSpellSlot && v.consumption?.spellSlot || v.uses?.max ||
    v.uses?.autoDestroy || v.consumption?.targets?.length || v.consumption?.scaling?.allowed ||
    (v.activation?.value??1)!==1 || v.target?.template?.type || v.duration?.units!=='inst' || v.range?.special) return false;
  if (key==='protection') {
    const a=list.get('dnd5eactivity000');
    return list.size===1 && a?.type==='utility' && a.activation?.type==='reaction' &&
      a.activation.condition==='Must be wearing a shield.' && a.target?.affects?.type==='creature' &&
      Number(a.target.affects.count)===1 && a.range?.value===5 && a.range.units==='ft' && !a.damage?.parts?.length;
  }
  if (key==='unarmed') return list.size===2 && [['MtGSyoHgzdhU92Oy',6],['yDTvaMbfRwbRPrO9',8]].every(([id,n])=>{
    const a=list.get(id),p=a?.damage?.parts?.[0];
    return a?.type==='attack' && a.actionType==='mwak' && a.attack?.type?.classification==='unarmed' &&
      !a.attack.flat && !a.attack.bonus && a.activation?.type==='action' && !a.activation.condition &&
      a.range?.units==='self' && a.damage?.parts?.length===1 && !p.custom?.enabled && p.number===1 &&
      Number(p.denomination)===n && p.bonus==='@mod' && p.types?.size===1 && p.types.has('bludgeoning');
  });
  return !list.size;
}
export function fightingStyle(actor,key,game=globalThis.game) {
  if (!actor?.items?.values || legacyActive(game) || game?.modules?.get?.('dae')?.active) return;
  const record=cards[key];
  let item;
  for (const i of actor.items.values()) if (i.type==='feat' && fromPack(i,record)) {
    if (item || !matching(actor,i,key)) return;
    item=i;
  }
  return item;
}
export const blindFighting=(actor,distance,game)=>distance>=0 && distance<=10.0001 && !!fightingStyle(actor,'blind',game);
export const heldBlade=(actor,key)=>{
  const m=trait(ongoing(actor,key));
  return !!m && !m.thrown;
};

export function validUnarmedStyle(a,game) {
  const i=a?.item;
  if (!fromPack(i,cards.unarmed)) return true;
  const actor=i.actor;
  if (fightingStyle(actor,'unarmed',game)!==i) return false;
  const armed=[...actor.items.values()].some(w=>w.system.equipped &&
    (w.type==='weapon' && w.system.type?.value!=='natural' || w.type==='equipment' && w.system.type?.value==='shield')) ||
    heldBlade(actor,'shadow-blade');
  return a.id===(armed?'MtGSyoHgzdhU92Oy':'yDTvaMbfRwbRPrO9');
}
