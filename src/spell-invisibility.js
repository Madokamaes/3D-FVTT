import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted } from './combat-compat.js';

// A recipient can break only its own ordinary Invisibility. The caster's
// focus stays until spell-areas sees that the last dependent is gone.
const issued=new WeakMap();
const tag=e=>e.flags?.[ID]?.spellCondition;
const veils=actor=>[...actor?.effects?.values?.()??[]].filter(e=>tag(e)?.invisibility && !e.disabled && !e.isSuppressed);
const review='普通隐形术的来源或结束回执不明，请 GM 核对。';
export function registerInvisibility(game,actor,e) {
  const t=tag(e);
  if (t?.invisibility && t.cast && t.focus && t.combat===game.combat?.id && actor?.effects?.get(e.id)===e)
    issued.set(e,{game,gm:game.users.activeGM,actor,cast:t.cast,origin:e.origin,version:e._stats?.modifiedTime});
}

export async function breakInvisibility({game},actor,list=veils(actor)) {
  const effects=list.filter(e=>actor.effects.has(e.id));
  if (!effects.length) return;
  for (const e of effects) {
    const r=issued.get(e),t=tag(e);
    if (!r || !game?.socket?.connected || r.game!==game || !r.gm || r.gm!==game.users.activeGM ||
      r.actor!==actor || actor.effects.get(e.id)!==e || !t?.invisibility ||
      r.cast!==t.cast || t.combat!==game.combat?.id || r.version!==e._stats?.modifiedTime ||
      !r.origin || r.origin!==e.origin || e.flags.dnd5e?.dependentOn!==r.origin || e.transfer ||
      e.changes?.length || e.statuses?.size!==1 || !e.statuses.has('invisible') || isScripted(e) ||
      !game.user.isGM && (!actor.testUserPermission?.(game.user,'OWNER') || !e.canUserModify?.(game.user,'delete')))
      throw Error(review);
  }
  const ids=effects.map(e=>e.id);
  await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
  if (ids.some(id=>actor.effects.has(id))) throw Error(review);
}

// These dnd5e hooks are local to the acting client. An owner can surrender
// only a receipt issued to that Actor by the active GM in this session.
// Never infer the caster, the attack or a permission from a chat message.
export function installInvisibility({hooks,getContext,warn}) {
  const uses=new WeakMap(),attacks=new WeakMap(),casting=new WeakSet();
  hooks.on('createActiveEffect',(e,options,user)=>{
    const {game}=getContext();
    if (user && user===game.users.activeGM?.id && tag(e)?.invisibility &&
        (game.user.isGM || e.parent?.testUserPermission?.(game.user,'OWNER')))
      registerInvisibility(game,e.parent,e);
  });
  function capture(a,config,receipts,key) {
    const actor=a?.actor, {game,canvas}=getContext();
    if (!actor || !key || !game.combat?.started || !canvas?.ready || !actor.isOwner ||
      !actor.items.get(a.item?.id)?.system.activities?.has(a.id) || config?.[ID]?.handled) return;
    const list=veils(actor);
    if (!list.length) return;
    if (!a.uuid || config?.cause || config?.workflow || config?.midiOptions?.rollAs || isScripted(a.item,a) ||
        a.item.flags?.dae?.macro?.command || game.settings.get(ID,'spatialSpells')==='off') {warn(review);return;}
    const prior=receipts.get(key);
    if (prior && (prior.list.length!==list.length || list.some(e=>!prior.list.includes(e)))) {
      receipts.delete(key);warn(review);return;
    }
    receipts.set(key,{actor,game,list,uuid:a.uuid,scene:canvas.scene,combat:game.combat,user:game.user});
  }
  function finish(a,receipts,key) {
    const r=receipts.get(key);
    if (!r) return;
    receipts.delete(key);
    const ctx=getContext();
    if (r.game!==ctx.game || r.user!==ctx.game.user || r.combat!==ctx.game.combat || r.scene!==ctx.canvas?.scene ||
        r.actor!==a?.actor || !r.actor.isOwner || r.uuid!==a.uuid) {warn(review);return;}
    void breakInvisibility(ctx,r.actor,r.list).catch(()=>warn(review));
  }
  hooks.on('dnd5e.preUseActivity',(a,u)=>{
    if (a?.item?.type==='spell') capture(a,u,uses,u);
  });
  hooks.on('dnd5e.postUseActivity',(a,u,result)=>{
    if (!uses.has(u) || !result?.updates) return;
    if (u.workflow || u.cause || a.item?.type!=='spell') {warn(review);return;}
    // 5.2.5 synchronously builds the initial attack configuration after
    // postUse. Preserve its advantage, then end the already cast spell's
    // concealment even if the user cancels the follow-up roll dialog.
    if (a.type==='attack') casting.add(a);
    queueMicrotask(()=>{casting.delete(a);finish(a,uses,u);});
  });
  hooks.on('dnd5e.preRollAttackV2',(c,dialog,message)=>{
    if (message?.create!==false && !casting.has(c?.subject)) capture(c?.subject,c,attacks,c?.subject);
  });
  hooks.on('dnd5e.postRollAttack',(rolls,{subject}={})=>{
    if (rolls?.some?.(r=>r?._evaluated && Number.isFinite(r.total))) finish(subject,attacks,subject);
  });
}
