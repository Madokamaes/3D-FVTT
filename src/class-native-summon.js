import { spiritActivity, markStaticSpirit } from './abilities/summons.js';
import { cleanActivity } from './abilities/authored-activity.js';
import { automaticSummon, bindSummonPoint } from './summon-placement.js';
import { activeGM } from './combat-resources.js';
import { legacyActive } from './combat-compat.js';
import { attackCover, feet } from './basic-attack-rules.js';
import { collisionTest, obscured } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { conjureCard, matchesCreature, optionLabel } from './class-conjure-cards.js';
import { combatRoll } from './combat-impact.js';
import { companionActivity, companionProfile } from './class-companions.js';
import { templateCard, templateCopy, selectTemplate, preparedStats } from './class-summon-templates.js';

const permanent={
  'find-steed':[2,30,10,'T1xZTDCGuvMBSq8d','FQMFuzzSh73d0Nrd','PHO4J98zK2p4KNyc','YTpL2c3NO4sOn2UA'],
  'find-greater-steed':[4,30,10,'h052EIIUmRwJum65','tYYoifu9teGLetVI','SBCe2BSa6opTS5M4','EYiQZ3rFL25fEJY5','EIgAW1dWVPpyWLUh'],
  'animate-dead':[3,10,1,'NAISFPoNNgUCsEyW','nU8GN8La8DCt8SDb']
};
const arrivals=new Map();
export function summonProfile(game,a) {
  if (!activeGM(game) && (!a.canSummon || !a.actor?.isOwner || !game.users.activeGM?.active) ||
    a.effects?.length || a.item.effects?.size || legacyActive(game) || game.modules?.get('dae')?.active ||
    [...a.creatureSizes??[]].length) return;
  const s=a.item.system,id=s.identifier;
  const companion=companionProfile(game,a) || templateCard(game,a);
  if (companion) return activeGM(game) || automaticSummon(game,companion)?companion:undefined;
  if (a.type!=='summon') return;
  const group=conjureCard(a);
  if (group) return activeGM(game)?group:undefined;
  if (a.summon?.mode || [...a.creatureTypes??[]].length) return;
  if (spiritActivity(a)) {
    const card={id,title:a.item.name,rounds:1,summon:true,spirit:true,range:Number(a.range.value)};
    if (activeGM(game) || automaticSummon(game,card)) return card;
  }
  if (!Object.hasOwn(permanent,id)) return;
  if (!activeGM(game) && !automaticSummon(game,{id})) return;
  const [level,range,minutes,...actors]=permanent[id];
  const greater=id==='find-greater-steed';
  if (s.source?.rules!=='2014' || s.source.book!==(greater?'XGE':'PHB') || s.level!==level || a.activation.type!=='minute' ||
    Number(a.activation.value)!==minutes || a.range?.units!=='ft' || Number(a.range.value)!==range ||
    a.duration.units!=='inst' || a.requiresConcentration || a.profiles?.length!==actors.length ||
    Object.values(a.bonuses??{}).some(Boolean) ||
    a.profiles.some((p,i)=>p.count || p.cr || p.level?.min || p.level?.max ||
      p.uuid!=='Compendium.dnd5e_classpack.monsterspack.Actor.'+actors[i])) return;
  return {id,title:id==='animate-dead'?'活化死尸':greater?'寻获高等坐骑':'寻获坐骑',range,rounds:minutes*10,summon:true};
}
export function summonCard(game,a) {
  const card=summonProfile(game,a);
  if (!card) return;
  try {
    const copy=(card.template?templateCopy:companionActivity)(a,card,a.item.system.level);
    if (copy.canSummon && typeof copy.placeSummons==='function') return card;
  } catch { /* incompatible native model, leave the original card in charge */ }
}

export function maySummon(game,turn,user,auto) {
  return user===game.user && activeGM(game) || auto && !user?.isGM && user?.active &&
    user.can?.('TOKEN_CREATE') && game.settings.get('dnd5e','allowSummoning')===true &&
    turn.actor.testUserPermission?.(user,'OWNER') && user.viewedScene===turn.scene.id;
}
export function prepareSummon(ctx,turn,card,activity,profileId,user,level,variant) {
  const {game,canvas}=ctx, caster=turn.actor, scene=turn.scene;
  const auto=automaticSummon(game,card);
  const permitted=()=>maySummon(game,turn,user,auto);
  if (!permitted() || !summonCard(game,card.activity) ||
    activity.actor!==caster || activity.item.uuid!==card.activity.item.uuid || activity.id!==card.activity.id)
    throw Error('须由主 GM 在当前场景核实并放置召唤物');
  const scaled=activity;
  activity=auto?cleanActivity(scaled):(card.template?templateCopy:companionActivity)(scaled,card,level);
  if (!activity.canSummon || typeof activity.placeSummons!=='function' || activity.relevantLevel!=null && activity.relevantLevel!==level)
    throw Error('原生召唤权限或环阶未确认');
  const options=card.options?.filter(o=>!(o.min>level || o.max<level) && activity.availableProfiles?.some(p=>p._id===o.id));
  const find=id=>activity.availableProfiles?.find(p=>p._id===id && activity.profiles.includes(p));
  const choice=options?.find(o=>o.id===profileId), profile=find(profileId);
  if (auto && (!profile || !card.activity.profiles.some(p=>p._id===profileId && p.uuid===profile.uuid)))
    throw Error('原生召唤形态已变化，请重新选择');
  if (card.random?options?.length!==3:!profile || options && !choice) throw Error('请选择此环阶可用的原生召唤形态');
  const steed=['find-steed','find-greater-steed'].includes(card.id);
  const hasFamiliar=[...arrivals.values()].some(r=>r.caster===caster && r.familiar);
  const familiarOrigins=card.familiar && new Set([activity.item.uuid,...[...caster.items.values()]
    .filter(i=>i.type==='spell' && i.system.identifier==='find-familiar' ||
      i.type==='feat' && i.system.identifier==='-wild-companion').map(i=>i.uuid)]);
  if (hasFamiliar && (card.familiar || choice?.owned===false) ||
    card.familiar && canvas.tokens.placeables.some(t=>familiarOrigins.has(t.document.actor?.flags?.dnd5e?.summon?.origin)))
    throw Error('已确认有一只魔宠，请选已有魔宠或核对原生契约');
  const mounts=steed && [...caster.items.values()].filter(i=>i.type==='spell' &&
    ['find-steed','find-greater-steed'].includes(i.system.identifier));
  if (steed && ([...arrivals.values()].some(r=>r.caster===caster && r.steed) ||
    canvas.tokens.placeables.some(t=>mounts.some(i=>t.document.actor?.flags?.dnd5e?.summon?.origin===i.uuid))))
    throw Error('已有本次坐骑契约的棋子，请 GM 核对后再召唤');
  const parts=profile?.uuid?.split('.')??[];
  const name=game.packs?.get(parts.slice(1,3).join('.'))?.index?.get(parts.at(-1))?.name;
  const label=String(card.random?'随机':choice?optionLabel(choice,level):name||profile.name||parts.at(-1))
    .replace(/[<>&\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
  const prompt=card.prompt || (steed?'请核对没有其他契约坐骑，并在放置后核对坐骑种类、智力和语言。':
    card.spirit?'核对形态和可见的空地。专注结束、生命归零或到期后再确认退场。':
    '仅唤起一具。请核对 10 尺内小型或中型类人生物的遗体与僵尸、遗骨与骷髅对应。原遗体和命令另行管理。');
  let template,automatic;
  const approve=async()=>{
    if (!activeGM(game) || !permitted()) return false;
    if (auto) {
      automatic=await bindSummonPoint(ctx,turn,card,activity,profile);
      if (card.spirit) markStaticSpirit(activity);
      return true;
    }
    if (card.template) {
      template=await selectTemplate(game,card,choice,level);
      if (!template) return false;
      activity=templateCopy(scaled,card,level,template);
      const p=find(profileId);
      return activity.canSummon && typeof activity.placeSummons==='function' &&
        p?.uuid===template.actor.uuid && p.count===String(template.count) && template.valid();
    }
    return ctx.offlineCombat || await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'确认原生召唤'},content:'<p>形态 '+label+'。'+prompt+'</p><p>系统可能导入资料包角色。确认施法后，取消原生放置不会返还环位。</p>',
    defaultYes:false,rejectClose:false,yes:{label:'确认并施法'},no:{label:'取消，不扣环位'}
    });
  };
  const verify=()=>{
    if (!activeGM(game) || !permitted() || auto!==automaticSummon(game,card) || auto && !automatic ||
        card.template && !template?.valid()) throw Error('召唤权限或模板已变化，请核对后重试');
    automatic?.check();
  };
  return {approve,verify,async place(env,guard,cast,result) {
    let selected=choice;
    if (card.random) {
      const roll=await combatRoll(ctx,'1d6');guard();
      if (!Number.isInteger(roll.total) || roll.total<1 || roll.total>6) throw Error('未确认召唤数量骰');
      selected=options[Math.floor((roll.total-1)/2)];
      profileId=selected.id;
      result.rolls.push(roll);result.audit.push(optionLabel(selected,level));
      globalThis.ui?.notifications?.info?.('次级恶魔 · '+optionLabel(selected,level));
    }
    const chosen=find(profileId), limit=template?.count??selected?.count(level)??1, {hooks}=env;
    const expected=selected && {...selected,maxCR:selected.limit?.(level)};
    if (!chosen || !Number.isInteger(limit) || limit<1 || limit>32) throw Error('召唤数量或形态已变化');
    const type=card.id==='conjure-fey'?'fey':variant;
    const placement={profile:profileId,...(type?{creatureType:type}:{})};
    const existing=card.wild && new Set(scene.tokens.keys());
    let seen=0, reason, received;
    const present=()=>!cast.focus || caster.concentration.effects.has(cast.focus) &&
      !cast.focus.disabled && !cast.focus.isSuppressed;
    const pre=hooks.on('dnd5e.preSummonToken',(a,p,data,o)=>{
      if (o!==placement) return;
      try {
        guard();verify();
        automatic?.verify(data);
        if (seen>=limit || a!==activity || p!==chosen || canvas.scene!==scene || !activeGM(game) || !present() ||
          template && data.actor!==template.actor ||
          data.actor?.prototypeToken?.actorLink!==false || data.actor.type!=='npc' || !matchesCreature(data.actor,expected) ||
          data.tokenUpdates?.actorLink || data.placement?.actorLink) throw Error();
        const original=data.actor.prototypeToken, point={width:original.width,height:original.height,
          elevation:turn.source.document.elevation,...data.placement};
        const g=measureAttackDistance({actionType:'rsak'},turn.source,{document:{parent:scene,_source:point}},scene);
        if (!g || g.distance*feet(scene.grid.units)>card.range+.0001 ||
          attackCover(g,scene.grid,collisionTest(ctx))===Infinity || (card.spirit || card.visible) &&
          (caster.statuses.has('blinded') || obscured(scene,g.origin,caster.statuses) || obscured(scene,g.dest))) throw Error();
        seen++;
      } catch {
        reason='放置被拒绝，请核对生物类型、挑战等级、距离、遮挡、数量及非关联棋子设置';
        return false;
      }
    });
    const post=hooks.on('dnd5e.postSummon',(a,p,docs,o)=>{
      if (o===placement && a===activity && chosen===p && docs.length===seen) received=docs.slice();
    });
    let docs;
    try {guard();docs=await activity.placeSummons(placement);guard();}
    finally {hooks.off('dnd5e.preSummonToken',pre);hooks.off('dnd5e.postSummon',post);}
    if (!docs || docs.length!==limit || !present() || new Set(docs.map(d=>d.id)).size!==limit || docs.some((doc,i)=>{
      const actor=doc?.actor, m=actor?.flags?.dnd5e?.summon;
      return received?.[i]!==doc || automatic && !automatic.matches(doc) || existing && existing.has(doc.id) ||
        scene.tokens.get(doc.id)!==doc || doc.parent!==scene || doc.actorLink!==false ||
        !actor?.isToken || !matchesCreature(actor,expected) || type && actor.system.details?.type?.value!==type ||
        template && (doc.actorId!==template.actor.id || !preparedStats(actor,selected,level)) ||
        m?.origin!==activity.item.uuid || m.activity!==activity.id ||
        m.profile!==profileId || !(actor.system.attributes?.hp?.value>0);
    })) {
      env.warn((reason||'未收到可核对的独立召唤棋子')+'，施法已结算，请勿重复施法。');
      return '召唤物未确认，请 GM 核对原生放置';
    }
    if (automatic?.claim) {guard();await automatic.claim();guard();}
    if (!card.spirit) for (const doc of docs) arrivals.set(doc,{caster,actor:doc.actor,scene,steed,gm:game.user,familiar:card.familiar,
      wild:card.wild && card.familiar && type==='fey' && {origin:activity.item.uuid,activity:activity.id,profile:profileId},
      focus:cast.focus,expires:game.time.worldTime+(card.duration?card.duration*6:86400)});
    return '原生召唤已确认 · '+docs.length+' 枚 · '+docs[0].name+' · 生命 '+docs[0].actor.system.attributes.hp.value+
      (card.wild?' · 精类 · '+card.duration/600+' 小时':cast.focus?' · 维持专注':steed || card.familiar?' · 持续契约':' · 控制 24 小时');
  }};
}

export function installArrivals({hooks,getContext,warn}) {
  hooks.on('deleteToken',doc=>{arrivals.delete(doc);});
  hooks.on('canvasTearDown',()=>{for (const [doc,r] of arrivals) if (!r.wild) arrivals.delete(doc);});
  function check() {
    const {game,canvas}=getContext();
    if (!activeGM(game)) return;
    let review=0;
    for (const [doc,r] of arrivals) {
      if (r.wild && r.scene!==canvas.scene && r.gm===game.user) continue;
      if (r.gm!==game.user || r.scene!==canvas.scene || doc.actor!==r.actor || r.scene.tokens.get(doc.id)!==doc) {
        if (r.wild) warn('荒野伙伴回执所属的 GM、棋子或角色已改变，请手动核对退场。');
        arrivals.delete(doc);continue;
      }
      if (r.wild) {
        if (r.retiring || !(r.actor.system.attributes.hp.value===0 || game.time.worldTime>=r.expires)) continue;
        // A document flag alone must never authorize a deletion. Only a
        // newly placed, still-identical unlinked token is eligible.
        const m=r.actor.flags?.dnd5e?.summon;
        if (doc.parent!==r.scene || doc.actorLink!==false || !r.actor.isToken ||
            r.actor.system.details?.type?.value!=='fey' || m?.origin!==r.wild.origin ||
            m.activity!==r.wild.activity || m.profile!==r.wild.profile || typeof doc.delete!=='function') {
          arrivals.delete(doc);warn('荒野伙伴来源变化，未自动删除棋子。请 GM 核对。');continue;
        }
        r.retiring=true;
        void (async()=>{
          try {
            await doc.delete();
            if (r.scene.tokens.has(doc.id)) throw Error();
          } catch {warn('荒野伙伴退场未确认，请 GM 核对棋子。');}
          finally {arrivals.delete(doc);}
        })();
        continue;
      }
      if (r.focus) {
        if (!r.caster.concentration.effects.has(r.focus) || r.focus.disabled || r.focus.isSuppressed ||
          r.actor.system.attributes.hp.value===0 || game.time.worldTime>=r.expires) {
          review++;arrivals.delete(doc);
        }
      } else if ((r.steed || r.familiar) && r.actor.system.attributes.hp.value===0) {
        if (!r.warned) warn((r.familiar?'魔宠':'契约坐骑')+'已降至零生命，请核对退场。保留原生角色和契约。');
        r.warned=true;
      } else if (!r.steed && !r.familiar && game.time.worldTime>=r.expires) {
        arrivals.delete(doc);
        warn('亡灵的 24 小时控制期限已到，请 GM 核对续控或接管。未删除棋子。');
      }
    }
    if (review) warn(review+' 枚召唤棋子的生命、专注或期限已结束。请 GM 核对失控、滞留或退场，未删除棋子。');
  }
  for (const event of ['deleteActiveEffect','updateActiveEffect']) hooks.on(event,()=>{if (arrivals.size) check();});
  hooks.on('updateWorldTime',check);
  hooks.on('canvasReady',check);
  hooks.on('updateActor',actor=>{if (actor?.isToken && arrivals.size) check();});
}
