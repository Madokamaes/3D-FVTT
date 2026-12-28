import { reviewed, cleanActivity } from './abilities/authored-activity.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatStamp, recordFor } from './combat-resources.js';
import { incapacitated } from './basic-attack-rules.js';
import { nativeForm } from './class-features.js';
import { isScripted, legacyActive } from './combat-compat.js';

const rules={
  polymorph:{level:4,range:60,count:1,cr:'',types:['beast'],more:[{id:'iH30HnC3HgIxJ17J',kind:'save',save:'wis'}],
    options:{sbtw1B85pf1uq7Bw:'d08749ad'},title:'变形术'},
  'true-polymorph':{level:9,range:30,count:1,cr:'@details.level',types:[],keep:[],merge:[],
    more:[{id:'3wefNSp82CkFFFFo',kind:'save',save:'wis'}],title:'完全变形术'},
  shapechange:{level:9,range:'self',target:'self',cr:'@details.level',types:[],keep:['mental','feats','items'],
    merge:['saves','skills'],title:'形体变化'},
  'animal-shapes':{level:8,range:30,target:'willing',cr:'4',types:['beast'],sizes:['tiny','sm','med','lg'],
    keep:['mental','vision'],merge:[],hours:24,title:'动物形态'}
};
const same=(set,list)=>[...set??[]].sort().join()===list.slice().sort().join();
const bad=(msg='换形来源或队伍状态已改变，请主 GM 核对')=>{throw Error(msg);};
const direct=new WeakMap();
export const directShape=host=>direct.get(host);
const protectedPools=new WeakSet();
export const shapePool=actor=>protectedPools.has(actor) && actor.isPolymorphed;
const capFor=(card,target)=>card.id==='animal-shapes'?4:target.type==='npc'?target.system.details.cr:
  target.system.details.level/(card.mass?2:1);
function massCard(game,a,metadata) {
  if (!activeGM(game) || !reviewed({game},a,{level:9,book:'XGE',school:'trs',kind:'save',save:'wis',range:120,
    count:10,time:['hour',1],focus:true,effects:['d08749ad']})) return;
  const shape=cleanActivity(a,{type:'transform',transform:{mode:'cr',customize:true,preset:'polymorph'},
    profiles:[{_id:'massPolymorph001',types:['beast'],sizes:[],movement:[],cr:'30',level:{min:9,max:9}}],
    settings:{preset:'polymorph',keep:['hp'],merge:[],tempFormula:'@source.attributes.hp.max',transformTokens:true}});
  const cfg=shape.settings;
  if (!metadata && (!shape.canTransform || typeof shape.queryActor!=='function' || typeof cfg?.toObject!=='function' ||
      typeof globalThis.fromUuid!=='function') || !cfg?.transformTokens || !same(cfg.keep,['hp']) ||
    !same(cfg.merge,[]) || cfg.tempFormula!=='@source.attributes.hp.max' || cfg.preset!=='polymorph' ||
    shape.profiles?.length!==1 || !same(shape.profiles[0].types,['beast']) || shape.item.uuid!==a.item.uuid) return;
  return {id:'mass-polymorph',title:'群体变形术',range:120,rounds:1,focus:true,duration:600,multi:true,limit:()=>10,
    shape:true,transform:shape,mass:true};
}
export function shapeCard(game,a,metadata=false) {
  const id=a?.item?.system?.identifier;
  if (id==='mass-polymorph') return massCard(game,a,metadata);
  if (!activeGM(game) || !Object.hasOwn(rules,id) || a.type!=='transform' ||
    !metadata && (!a.canTransform || typeof a.queryActor!=='function' || typeof globalThis.fromUuid!=='function')) return;
  const r=rules[id], p=a.profiles?.[0], animal=id==='animal-shapes', preset=animal?'wildshape':'polymorph';
  if (a.profiles?.length!==1 || !p?._id || p.cr!==r.cr || p.uuid || p.level?.min || p.level?.max ||
    !same(p.types,r.types) || !same(p.sizes,r.sizes??[]) || [...p.movement??[]].length ||
    !!a.transform?.customize!==!!r.keep || a.transform?.preset!==preset ||
    !reviewed({game},a,{...r,kind:'transform',school:'trs',time:['hour',r.hours??1],focus:true})) return;
  const cfg=a.settings;
  if (r.keep && (!cfg?.transformTokens || !same(cfg.keep,r.keep) || !same(cfg.merge,r.merge) ||
    cfg.tempFormula || cfg.minimumAC || cfg.spellLists?.size || cfg.other?.size ||
    cfg.preset!==(animal?'':'polymorph'))) return;
  // Modern preset retains HP and adds a second temporary pool. Do not run
  // the old spell with the modern preset on a mixed-version character.
  if (!r.keep && (!metadata || cfg) && (!cfg?.transformTokens || [...cfg.keep??[]].length || cfg.tempFormula ||
    cfg.preset!==preset)) return;
  return {id,title:r.title,range:r.range==='self'?0:r.range,rounds:1,focus:true,duration:(r.hours??1)*600,
    shape:true,self:r.range==='self',multi:animal};
}

const scripted=actor=>[...actor.items?.values?.()??[]].some(i=>isScripted(i) || i.flags?.dae?.macro?.command ||
  [...i.system.activities?.values?.()??[]].some(a=>isScripted(i,a))) ||
  [...actor.effects?.values?.()??[]].some(e=>isScripted(e) || e.flags?.dae?.macro?.command ||
    e.changes?.some(c=>/macro|script/i.test(c.key)));
export function shapeRecipient(ctx,token,user) {
  const d=token.document, actor=d.actor;
  if (ctx.game.user!==user || !activeGM(ctx.game) || d.actorLink!==true || actor.isToken || !actor.isOwner ||
    ctx.game.actors?.get(actor.id)!==actor || actor.getActiveTokens?.(true)?.length!==1 || nativeForm(actor) ||
    !actor.getActiveTokens(true).includes(token) || typeof actor.transformInto!=='function' ||
    !(actor.system.attributes.hp.value>0) || incapacitated(actor.statuses) || scripted(actor))
    bad('须由主 GM 选择自愿、有生命且仅有一枚关联棋子的原角色，无脚本且未变形');
}
function checkSource(ctx,card,target,source,uuid) {
  const d=source?.system?.details, type=d?.type?.value;
  const cap=capFor(card,target), hp=source?.system?.attributes?.hp;
  if (source?.uuid!==uuid || source?.type!=='npc' || source.isToken || !source.isOwner && !source.pack ||
    !type || source===target || nativeForm(source) || scripted(source) || !(source.system.attributes?.hp?.value>0) ||
    !Number.isFinite(d.cr) || d.cr<0 || !Number.isFinite(cap) || d.cr>cap ||
    (card.id==='polymorph' || card.multi) && type!=='beast' ||
    card.id==='animal-shapes' && !rules[card.id].sizes.includes(source.system.traits?.size) ||
    card.mass && (hp.value!==hp.max || !Number.isSafeInteger(hp.max) || hp.temp || hp.tempmax || target.system.attributes.hp.temp) ||
    card.id==='shapechange' && ['construct','undead'].includes(type))
    bad('形态超出类型、体型或挑战等级限制，或含无法核对的自动化');
}

export async function chooseShapes(ctx,card,entries,guard) {
  const a=card.transform??card.activity, chosen=[];
  for (const {token,a:host,validate} of entries) {
    guard();validate();
    const p=a.profiles[0];
    const uuid=await a.queryActor(card.mass?{...p,cr:String(capFor(card,host))}:p);
    if (!uuid) return;
    if (!/^(?:Compendium\.[\w-]+\.[\w-]+\.)?Actor\.[\w-]{1,64}$/.test(uuid)) bad();
    const source=await globalThis.fromUuid(uuid);
    guard();validate();checkSource(ctx,card,host,source,uuid);
    chosen.push({token,host,validate,source,uuid,revision:source._stats?.modifiedTime});
  }
  const escape=s=>String(s).replace(/[<>&@\[]/g,c=>'&#'+c.charCodeAt(0)+';');
  const labels=chosen.map(r=>escape(r.token.document.name)+' → '+escape(r.source.name)+' · 挑战等级 '+r.source.system.details.cr);
  const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:card.title+' · 确认原生换形'},content:'<p>'+labels.join('<br>')+'</p>'+
    '<p>请核对意愿、视线、变形免疫、是否见过及是否为普通形态。原生流程会创建新角色并重新关联棋子。请手动核对专注、溢出伤害和还原。被反制时不会换形。</p>',
    rejectClose:false,defaultYes:false});
  if (ok) return chosen;
}

// Token reassignment can replace the very Actor which holds the reservation.
// Defer the native operation until *after* the action and slot were recorded.
export function queueShapes(ctx,env,cast,chosen) {
  const {turn,focus,card,spell}=cast,{actor,combat,current,source,scene}=turn;
  const id=recordFor(combat,current)?.id, gm=ctx.game.user, revision=spell.item._stats?.modifiedTime;
  const verify=(live,check)=>{
    check();
    const {game,canvas}=live, paid=recordFor(combat,current);
    if (!activeGM(game) || game.user!==gm || game.combat!==combat ||
      [combatStamp(combat,scene),source.id,actor.id].join('/')!==turn.stamp ||
      !id || paid?.id!==id || paid.pending || paid.action!=='spell' || canvas.scene!==scene ||
      source.document.actor!==actor || !actor.concentration.effects.has(focus) || focus.disabled || focus.isSuppressed ||
      spell.item!==actor.items.get(spell.item.id) || spell.item._stats?.modifiedTime!==revision ||
      game.settings.get(ID,'spatialSpells')==='off' || legacyActive(game) || !shapeCard(game,card.activity)) bad();
  };
  env.areas.enqueue(async(live,c,check)=>{
    try {
      for (const r of chosen) {verify(live,check);r.validate();}
      const settings=(card.transform??card.activity).settings;
      for (const r of chosen.sort((x,y)=>Number(x.host===actor)-Number(y.host===actor))) {
        const doc=r.token.document, form=await globalThis.fromUuid(r.uuid);
        verify(live,check);r.validate();checkSource(live,card,r.host,form,r.uuid);
        const before=r.host.system.attributes.hp.value;
        if (form._stats?.modifiedTime!==r.revision) bad();
        direct.set(r.host,{source:form,focus,caster:actor,id:card.id});
        let updated;
        try {updated=await r.host.transformInto(form,settings);}
        finally {direct.delete(r.host);}
        check();
        const after=scene.tokens.get(doc.id), changed=after?.actor, flags=changed?.flags?.dnd5e;
        if (after!==doc || updated?.length!==1 || updated[0]!==doc || !after.actorLink || changed===r.host ||
          !changed?.isPolymorphed || changed!==live.game.actors.get(after.actorId) ||
          flags?.originalActor!==r.host.id || flags.transformOptions?.preset!==settings.preset ||
          !Number.isFinite(changed.system.attributes.hp.value) || card.mass && (changed.system.attributes.hp.value!==before ||
            changed.system.attributes.hp.temp!==form.system.attributes.hp.max || !same(flags.transformOptions.keep,['hp']))) bad();
        if (card.mass) protectedPools.add(changed);
        if (r.host===actor) env.warn('已确认施法者换形，请在新旧角色核对原生专注及还原时的资源。');
        else globalThis.ui?.notifications?.info?.('已确认原生换形和棋子关联。');
      }
    } catch {env.warn('换形未全部确认。施法已结算，请核对已创建的角色、棋子关联与专注，不要重复扣费。');}
  },combat);
}
