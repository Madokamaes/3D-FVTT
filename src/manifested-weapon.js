import { ATTACK_MODULE as ID } from './combat-traits.js';

// Public vocabulary only. The hilt uses an ordinary weapon's existing
// stance and clip. No item is created or considered equipped by the rules.
export const bladeBases=Object.freeze({'flame-blade':'scimitar','shadow-blade':'shortsword','psychic-blades':'dagger'});
const sustained=id=>id==='flame-blade' || id==='shadow-blade';
const enabled=e=>e && !e.disabled && !e.isSuppressed && !e.transfer && !e.isExpired;
const command=Object.freeze({
  'flame-dismiss':'flame-blade','flame-return':'flame-blade','shadow-dismiss':'shadow-blade',
  'flame-slash':'flame-blade','shadow-melee':'shadow-blade','shadow-throw':'shadow-blade','shadow-return':'shadow-blade',
  'psychic-melee':'psychic-blades','psychic-throw':'psychic-blades','psychic-bonus-melee':'psychic-blades',
  'psychic-bonus-throw':'psychic-blades'
});

export function bladeCommand(key,item) {
  const blade=Object.hasOwn(command,key)?command[key]:null;
  if (!blade || item.system?.identifier!==blade || item.type!==(sustained(blade)?'spell':'feat')) return null;
  return {blade,off:key.includes('-bonus-'),thrown:key.endsWith('-throw'),forming:key.endsWith('-return')};
}
export function bladeOf(item,activity) {
  const id=item?.system?.identifier;
  if (item?.flags?.[ID]?.effect) return;
  if (item?.type==='spell' && sustained(id)) return id;
  // Whispers bards have a namesake damage rider. The Soulknife must supply
  // an actual attack or the audited pair of class activities.
  if (item?.type==='feat' && id==='psychic-blades' && (activity?.type==='attack' ||
      item.system.activities?.has?.('wtxIZB5h23KYU6tJ')) &&
      (item.actor?.classes?.rogue?.subclass?.system?.identifier==='soulknife' ||
       [...item.actor?.items?.values?.()??[]].some(i=>i.type==='subclass' && i.system?.identifier==='soulknife'))) return id;
}

// A public roll may be rendered by clients which cannot read the actor.
// Publish just the shape key on the existing native message. No card name,
// inventory, target, geometry or concentration data leaves this client.
export function stampBladeUse(ctx,message,userId) {
  const {game,canvas}=ctx, f=message?.flags?.dnd5e, speaker=message?.speaker;
  if (!f?.activity?.id || !f.item?.id || (f.messageType!=='usage' && f.roll?.type!=='attack') ||
      message.flags[ID]?.attackResult || message.blind || message.whisper?.length!==0 ||
      game?.system?.id!=='dnd5e' || !canvas?.ready || !game.socket?.connected || userId!==game.user.id ||
      (message.author?.id??message.author)!==userId || speaker?.scene!==canvas.scene?.id) return;
  const doc=canvas.scene.tokens?.get?.(speaker.token), actor=doc?.actor;
  if (!actor || doc.hidden || doc.isSecret || doc.disposition===-2 || actor.id!==speaker.actor ||
      canvas.tokens?.get?.(doc.id)?.isVisible!==true || !actor.testUserPermission?.(game.user,'OWNER') ||
      ['invisible','hidden'].some(k=>actor.statuses?.has(k))) return;
  const item=actor.items?.get(f.item.id),a=item?.system?.activities?.get(f.activity.id);
  if (a?.type!=='attack' || item.actor!==actor || (f.item.uuid && f.item.uuid!==item.uuid) ||
      (f.activity.uuid && f.activity.uuid!==a.uuid)) return;
  const blade=bladeOf(item,a);
  if (blade) message.updateSource({['flags.'+ID+'.bladeUse']:blade});
}

// Called only after the caller established OWNER. Suppressed, expired,
// orphaned or thrown weapons may not reappear because of a matching name.
export function heldBlade(actor,game,tokenId) {
  const combat=game?.combat,found=[],seen=new Set();
  for (const e of actor?.effects?.values?.()??[]) {
    const m=e?.flags?.[ID]?.technique;
    if (!sustained(m?.key)) continue;
    seen.add(m.item);
    if (!combat?.started || m.combat!==combat.id || tokenId && m.source!==tokenId || !enabled(e)) continue;
    const item=actor.items.get(m.item),focus=actor.effects.get(m.focus);
    const end=m.start+m.rounds,at=combat.turns?.findIndex(t=>t.tokenId===m.source && t.actor===actor);
    if (!(at>=0 && end>m.start) || combat.round<m.start || combat.round>end || combat.round===end && combat.turn>=at ||
        item?.type!=='spell' || item.actor!==actor || bladeOf(item)!==m.key ||
        !enabled(focus) || !actor.concentration?.effects?.has(focus) || focus.origin!==item.uuid ||
        e.origin!==focus.uuid || e.flags.dnd5e?.dependentOn!==focus.uuid || !m.cast ||
        focus.flags?.[ID]?.concentration?.cast!==m.cast) continue;
    found.push({blade:m.key,empty:!!m.thrown,receipt:e.id});
  }
  // Native or Midi usage needs a real concentration effect with an exact
  // origin. A cast message on its own cannot persist an equipment change.
  for (const f of actor?.concentration?.effects??[]) {
    if (!enabled(f) || !f.origin || f.flags?.[ID]?.concentration) continue;
    const item=[...actor.items.values()].find(i=>i.uuid===f.origin);
    if (item?.type!=='spell' || seen.has(item.id)) continue;
    const blade=bladeOf(item);
    if (sustained(blade)) found.push({blade,receipt:f.id});
  }
  return found.length===1?found[0]:null;
}

export function bladeVisual(blade,gear,{off=false,thrown=false,empty=false}={}) {
  if (!Object.hasOwn(bladeBases,blade)) return;
  const other=off?gear?.weapon:gear?.offhand;
  const shield=!off && !!(gear?.equippedShield??gear?.shield);
  return {weapon:empty?'unarmed':bladeBases[blade],manifest:empty?null:blade,grip:off?'offhand':'one',
    offhand:shield || (off && (gear?.grip==='two' || gear?.ranged))?null:other,shield,thrown,
    inventoryKey:gear?.inventoryKey};
}

// A viewer may remember a formation they actually saw in a public, live
// GM receipt. Never rehydrate it by searching a non-owned Actor's items.
const publicHands=new WeakMap();
export function observeBlade(ctx,message,event) {
  const {game,canvas}=ctx,data=message.flags?.[ID]?.spatialRelease;
  const blade=data?.visual?.spell,combat=game.combat;
  const gm=game.users.activeGM,author=message.author?.id??message.author;
  if (!gm?.isGM || gm.id!==author || !sustained(blade) || event.spellId!==blade || !combat?.started ||
      !data.id || !message.id || event.id!=='spatial:'+data.id ||
      game.user.isGM || message.whisper?.length || message.blind || message.isContentVisible!==true ||
      message.visible===false || message.speaker?.scene!==canvas.scene.id) return;
  const doc=canvas.scene.tokens?.get?.(message.speaker.token);
  if (!doc || doc.hidden || doc.isSecret || doc.actor?.id!==message.speaker.actor) return;
  const index=combat.turns.findIndex(t=>t.tokenId===doc.id && t.actor===doc.actor);
  if (index<0) return;
  publicHands.set(doc,{actor:doc.actor,combat,blade,message,gm:game.users.activeGM,receipt:data.id,
    until:combat.round+(blade==='flame-blade'?100:10),index});
}

export function publicBlade(ctx,doc) {
  const p=publicHands.get(doc);
  if (!p) return;
  const {game}=ctx,c=p.combat;
  if (p.actor!==doc.actor || doc.hidden || doc.isSecret || !game.socket?.connected || !p.gm?.isGM ||
    p.message.speaker?.scene!==ctx.canvas.scene.id || p.message.speaker?.token!==doc.id ||
    p.message.speaker?.actor!==doc.actor?.id || (p.message.author?.id??p.message.author)!==p.gm.id ||
    !c.started || game.combat!==c || c.round>p.until || c.round===p.until && c.turn>=p.index ||
    game.users.activeGM!==p.gm || game.messages?.get(p.message.id)!==p.message ||
    p.message.visible===false || p.message.isContentVisible!==true || p.message.blind || p.message.whisper?.length ||
    p.message.flags?.[ID]?.spatialRelease?.id!==p.receipt ||
    p.message.flags?.[ID]?.spatialRelease?.visual?.spell!==p.blade) {
    publicHands.delete(doc);
    return;
  }
  return {blade:p.blade,receipt:p.receipt,empty:!!p.empty};
}

export function retractBlade(ctx,e,removed) {
  const m=e.flags?.[ID]?.technique??e.flags?.[ID]?.concentration;
  if (!m?.cast || !m.source) return;
  const doc=ctx.canvas?.scene?.tokens?.get?.(m.source),p=doc && publicHands.get(doc);
  if (!p || p.receipt!==m.cast || e.parent!==p.actor) return;
  if (removed || e.disabled || e.isSuppressed) publicHands.delete(doc);
  else if (p.blade===m.key) p.empty=!!m.thrown;
}
