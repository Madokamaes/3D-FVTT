import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { legacyActive } from './combat-compat.js';
import { featKey, levelOf, nativeForm, passive, usableFeature } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { directShape } from './class-shape-spells.js';
import { installOldShape,oldArchdruid } from './class-wild-resource.js';

const enabled=game=>game?.user?.active && game.socket?.connected && game.combat?.started &&
  !game.paused && !legacyActive(game) && !game.modules?.get('dae')?.active &&
  game.settings.get(ID,'nativeEconomy')!==false && ['auto','confirm'].includes(game.settings.get(ID,'basicAttacks'));

// The 2014 capstone waives only the single use of Wild Shape itself.
// Never change the underlying item, slot, action or another resource.
function unlimited(game,a,c) {
  if (a?.type!=='transform' || (a.settings?.preset??a.transform?.preset)!=='wildshape' || !enabled(game) ||
    !c?.consume?.resources || c.cause || a.transform?.customize) return;
  const actor=a.actor, item=actor?.items.get(a.item?.id), original=item?.system.activities.get(a.id);
  if (!actor?.isOwner || game.combat.combatant?.actor!==actor || nativeForm(actor) || levelOf(actor,'druid')!==20 ||
    featKey(item)!=='wild-shape' || !usableFeature(item,game) || modernRules(game,item) ||
    original?.type!=='transform' || original.transform?.customize || (original.settings?.preset??original.transform?.preset)!=='wildshape' ||
    original.canUse===false || original.visible===false || original.getLinkedActivity?.()) return;
  if (!oldArchdruid(game,actor)) return;
  for (const activity of [a,original]) {
    const [t,...extra]=activity.consumption?.targets??[];
    if (extra.length || t?.type!=='itemUses' || t.optional || t.scaling?.mode ||
      Number(t.value)!==1 || t.target && t.target!==item.id) return;
  }
  const indices=c.consume.resources;
  if (indices===true || Array.isArray(indices) && indices.length===1 && Number(indices[0])===0)
    c.consume.resources=[];
}

const kept=(form,key)=>form?.keep?.includes?.(key);
const slots=actor=>Object.entries(actor.system.spells??{}).filter(([,s])=>s.max).map(([k,s])=>[k,s.value]);
function restored(r) {
  const {host,hp,temp,values}=r;
  return (hp==null || host.system.attributes.hp.value===hp) && (temp==null || host.system.attributes.hp.temp===temp) &&
    values.every(([k,n])=>host.system.spells?.[k]?.value===n);
}

// The transformation hooks precede creation / restoration. Only a subsequent
// update to the same linked token and a real actor readback prove a change.
// Native revert can delete Actors and replace *every* linked token. Leave
// that decision with the GM, even when concentration or a form has expired.
export function installNativeForms({hooks,getContext,warn}) {
  installOldShape({hooks,getContext,warn},enabled);
  const pending=new Map(), forms=new Map(), spells=new Map();
  const current=(ctx,r)=>enabled(ctx.game) && activeGM(ctx.game) && r.gm===ctx.game.user &&
    ctx.canvas.scene===r.scene && r.doc.parent===r.scene && r.scene.tokens.get(r.doc.id)===r.doc &&
    r.doc.actorLink===true && ctx.game.actors?.get(r.host.id)===r.host;
  hooks.on('dnd5e.preActivityConsumption',(a,c)=>unlimited(getContext().game,a,c));
  hooks.on('dnd5e.postUseActivity',(a,c,result)=>{
    if (a?.type!=='transform' || a.item.type!=='spell' ||
      !['polymorph','true-polymorph','shapechange'].includes(a.item.system.identifier)) return;
    const {game}=getContext();
    if (!enabled(game) || !activeGM(game)) return;
    const focus=result?.effects?.find(e=>e.parent===a.actor && !e.disabled && !e.isSuppressed &&
      e.origin===a.item.uuid && a.actor.concentration.effects.has(e));
    if (!focus || !result.message) return;
    spells.set(focus,{focus,caster:a.actor,message:result.message});
  });
  hooks.on('dnd5e.transformActorV2',(host,source,data,settings)=>{
    const ctx=getContext(),{game,canvas}=ctx;
    const direct=directShape(host);
    if (!enabled(game) || !activeGM(game) || !settings.transformTokens || host.isToken || nativeForm(host) ||
      !['wildshape','polymorph'].includes(settings.preset) && direct?.id!=='animal-shapes' || source?.type!=='npc' ||
      data.flags?.dnd5e?.originalActor!==host.id || !data.flags.dnd5e.isPolymorphed) return;
    const wild=settings.preset==='wildshape', level=levelOf(host,'druid');
    if (wild && (level<2 || !passive(host,'wild-shape'))) return;
    const hp=data.system.attributes.hp, now=game.time.worldTime;
    let spell=direct?.source===source?direct:null;
    if (!wild && !spell) {
      const matches=[];
      for (const s of spells.values()) {
        if (s.message.flags?.dnd5e?.transform?.uuid===source.uuid && s.caster.concentration.effects.has(s.focus) &&
          !s.focus.disabled && !s.focus.isSuppressed) matches.push(s);
      }
      if (matches.length===1) spell=matches[0];
    }
    for (const token of canvas.tokens.placeables) {
      const doc=token.document;
      if (doc.actor!==host || !doc.actorLink) continue;
      pending.set(doc,{gm:game.user,scene:canvas.scene,host,doc,preset:settings.preset,wild,
        expires:wild?now+Math.floor(level/2)*3600:undefined,until:Date.now()+30000,
        hp:hp.value,temp:hp.temp??0,spell});
    }
  });
  hooks.on('updateToken',(doc,change,options,userId)=>{
    if (!('actorId' in change)) return;
    const ctx=getContext(), {game}=ctx, r=pending.get(doc)??forms.get(doc);
    if (!r) return;
    pending.delete(doc);forms.delete(doc);
    if (userId!==r.gm.id || !current(ctx,r)) return;
    const actor=doc.actor, form=nativeForm(actor);
    if (r.reverting) {
      if (actor!==r.host || doc.actorId!==r.host.id || form) return warn('形态还原的棋子与原角色不符，请 GM 核对。');
      r.returned=true;forms.set(doc,r);
      // dnd5e restores HP and slots *after* restoring linked tokens.
      if (restored(r)) forms.delete(doc);
      return;
    }
    if (r.actor || Date.now()>r.until || !actor || actor===r.host || actor.id!==doc.actorId ||
      game.actors.get(doc.actorId)!==actor || actor.flags.dnd5e?.originalActor!==r.host.id ||
      !actor.isPolymorphed || form?.preset!==r.preset) return warn('未确认原生换形结果，请 GM 核对角色与棋子关联。');
    const hp=actor.system.attributes.hp;
    if (hp.value!==r.hp || (hp.temp??0)!==r.temp) warn('换形后的生命或临时生命与原生预设不符，请 GM 核对。');
    if (r.wild && (!kept(form,'class') || !kept(form,'feats') || levelOf(actor,'druid')!==levelOf(r.host,'druid')))
      warn('荒野形态没有保留完整的德鲁伊职业资料，请 GM 核对。');
    r.actor=actor;forms.set(doc,r);
  });
  hooks.on('dnd5e.revertOriginalForm',actor=>{
    for (const r of forms.values()) if (r.actor===actor && !r.returned) {
      const form=nativeForm(actor), hp=actor.system.attributes.hp;
      r.reverting=true;
      r.hp=kept(form,'hp')?hp.value:null;
      r.temp=kept(form,'tempHP')?hp.temp:null;
      r.values=kept(form,'spells') || form?.spellLists?.length?slots(actor):[];
    }
  });
  function review(turn=false) {
    if (!forms.size) return;
    const ctx=getContext(), {game}=ctx;
    for (const [doc,r] of forms) {
      if (!current(ctx,r)) {forms.delete(doc);continue;}
      if (r.returned) {
        if (restored(r)) forms.delete(doc);
        else if (turn) {forms.delete(doc);warn('还原后未确认原生生命或法术位回写，请 GM 核对原角色。');}
        continue;
      }
      if (r.reverting || r.warned || r.actor!==doc.actor) continue;
      const hp=r.actor.system.attributes.hp, spell=r.spell, f=spell?.focus;
      const lost=f && (!spell.caster.concentration.effects.has(f) || f.disabled || f.isSuppressed);
      if (hp.value===0 || !r.wild && r.temp>0 && hp.temp===0 || lost || r.expires<=game.time.worldTime) {
        r.warned=true;
        warn('已确认的原生形态可能需要还原，请 GM 核对生命、持续时间、专注和溢出伤害。未替换或删除角色。');
      }
    }
  }
  for (const name of ['updateActor','deleteActiveEffect','updateActiveEffect','updateWorldTime']) hooks.on(name,()=>review());
  hooks.on('combatTurnChange',()=>review(true));
  hooks.on('deleteToken',doc=>{pending.delete(doc);forms.delete(doc);});
  hooks.on('deleteActiveEffect',e=>{spells.delete(e);});
  hooks.on('canvasTearDown',()=>{pending.clear();forms.clear();spells.clear();});
}
