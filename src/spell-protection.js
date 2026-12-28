import { ward, protectionRules as rules, wardReason, wardApplied } from './abilities/wards.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { bondCard, bondReason, grantBond } from './class-warding-bond.js';

const protection=e=>e.flags?.[ID]?.protection;
const active=e=>!e.disabled && !e.isSuppressed;
const energy='protection-from-energy', poison='protection-from-poison', armor='mage-armor';
const freedom='freedom-of-movement', terrain='system.attributes.movement.ignoredDifficultTerrain';
const bond='warding-bond';
const elements={acid:'强酸',cold:'寒冷',fire:'火焰',lightning:'闪电',thunder:'雷鸣'};
export { protectionKeys } from './abilities/wards.js';
const issued=new WeakMap(), removing=new WeakSet();
const wearingArmor=actor=>!!actor.system.attributes.ac?.equippedArmor ||
  [...actor.items.values()].some(i=>i.type==='equipment' && i.system.equipped && i.system.type?.value!=='shield' &&
    (i.system.isArmor || ['light','medium','heavy'].includes(i.system.type?.value)));

// Only fixed core changes are synthesized below. The old Energy card has
// five item effects but the activity omits its thunder link. Accept exactly
// that omission, never treat the linked effects as five simultaneous buffs.
export function protectionProfile(id,a) {
  const {item}=a,s=item.system,r=rules[id],links=[...a.effects??[]],effects=[...item.effects?.values?.()??[]];
  if (ward(id)) return s.identifier===id && !links.length && !effects.length && !isScripted(item,a) ? {protection:true}:null;
  if (!r || item.type!=='spell' || s.source?.rules!=='2014' || s.level!==r.level || s.activities.size!==1 ||
    s.school!==(id==='barkskin'?'trs':'abj') || !!a.requiresConcentration!==!!r.focus ||
    a.type!=='utility' || a.activation.type!=='action' || a.activation.condition || a.roll?.formula || a.formula ||
    a.duration?.units!=='hour' || Number(a.duration.value)!==(id===armor?8:1) ||
    a.range?.units!=='touch' || a.range.special || a.target?.template?.type || a.target?.affects?.special ||
    !['creature','willing','ally'].includes(a.target?.affects?.type) || Number(a.target.affects.count)!==1 ||
    !s.properties?.has('vocal') || !s.properties.has('somatic') ||
    s.properties.has('material')!==(id===armor || id==='barkskin' || id===freedom || id===bond) ||
    s.properties.has('concentration')!==!!r.focus || isScripted(item,a) ||
    item.flags?.dae?.macro?.command || links.some(link=>link.level?.min || link.level?.max || link.onSave)) return;
  if (id===bond) {
    if (links.length===1 && effects.length===1 && links[0]._id===(effects[0].id??effects[0]._id) &&
      bondCard(a,effects[0])) return {protection:true};
    return;
  }
  // The legacy card granted unconditional immunities. Preserve physical
  // restraints by applying the restriction only at a verified magical source.
  if (id===freedom) {
    const [e]=effects, [first,last]=e?.changes??[], dae=e?.flags?.dae;
    if (s.source.book!=='PHB' || s.uses?.max || a.uses?.max || !a.requiresSpellSlot || !a.consumption?.spellSlot ||
      a.consumption.targets?.length || a.consumption.scaling?.allowed || a.target.affects.choice ||
      a.target.affects.type!=='creature' || links.length!==1 || effects.length!==1 || !e ||
      links[0]._id!==(e.id??e._id) || !active(e) || e.transfer || isScripted(e) || e.statuses?.size ||
      e.duration?.seconds!==3600 || e.duration.rounds || e.duration.turns || e.flags?.ActiveAuras?.isAura ||
      e.flags?.ActiveAuras?.customCheck || e.flags?.['dfreds-convenient-effects']?.subEffects?.length ||
      dae?.macro?.command || dae?.specialDuration?.length || dae?.durationExpression || dae?.selfTarget ||
      dae?.selfTargetAlways || dae?.enableCondition || dae?.disableCondition ||
      e.changes?.length!==2 || ![first,last].every(c=>c.key==='system.traits.ci.value' && c.priority===20) ||
      first.mode!==0 || first.value!=='restrained' || last.mode!==2 || last.value!=='paralyzed') return;
    return {protection:true};
  }
  if (links.length || effects.length) {
    const pending=new Set(id===energy?Object.keys(elements):[id===armor?'mage':id===poison?'poison':'16']);
    const refs=new Set(links.map(l=>l._id??l.effect?.id));
    if (refs.size!==links.length || effects.length!==pending.size) return;
    for (const e of effects) {
      const c=e.changes?.[0], flags=e.flags, dae=flags?.dae;
      if (!active(e) || e.transfer || isScripted(e) || e.statuses?.size || e.changes?.length!==1 ||
        e.duration?.seconds!=null && e.duration.seconds!==Number(a.duration.value)*3600 ||
        flags?.ActiveAuras?.isAura || flags?.ActiveAuras?.customCheck || flags?.['dfreds-convenient-effects']?.subEffects?.length ||
        dae?.macro?.command || dae?.enableCondition || dae?.disableCondition || dae?.durationExpression ||
        dae?.specialDuration?.length || dae?.macroRepeat && dae.macroRepeat!=='none' ||
        !pending.delete(c.value) || !refs.delete(e.id??e._id) && !(id===energy && c.value==='thunder') ||
        (id===armor ? c.key!=='system.attributes.ac.calc' || c.mode!==5 : id==='barkskin' ?
          c.key!=='system.attributes.ac.min' || ![4,5].includes(c.mode) :
          c.key!=='system.traits.dr.value' || c.mode!==2)) return;
    }
    if (refs.size || pending.size) return;
  }
  return {protection:true,...(id===energy ?{resistChoice:true,elements:Object.keys(elements)}:{})};
}

export function activeProtection(actor,key,game) {
  const now=game?.time?.worldTime;
  if (!Number.isFinite(now)) return false;
  for (const effect of actor?.effects?.values?.()??[]) {
    const info=protection(effect);
    if (active(effect) && info?.key===key && info.cast && info.start<=now && info.expires>now && effect.origin &&
      !isScripted(effect) && !effect.transfer && !effect.statuses?.size && effect.changes?.length===(ward(key)?(ward(key).changes?.(actor).length??0):1) &&
      effect.duration?.startTime===info.start && effect.duration.seconds===info.expires-info.start) return true;
  }
  return false;
}

export function sanctuaryOn(ctx,actor) {
  if (!activeProtection(actor,'sanctuary',ctx.game)) return;
  const e=[...actor.effects.values()].find(e=>active(e) && protection(e)?.key==='sanctuary');
  const ref=issued.get(e);
  if (!ref || ref.actor!==actor || ref.game!==ctx.game || ref.gm!==ctx.game.user ||
      ref.revision!==e._stats?.modifiedTime || ref.origin!==e.origin || ref.castId!==protection(e).cast ||
      !Number.isSafeInteger(ref.dc)) throw Error('请 GM 核对庇护术原始来源和豁免难度');
  return {e,dc:ref.dc};
}

export function freeMovement(ctx,actor) {
  const {game}=ctx;
  if (!game.user?.isGM || game.users.activeGM!==game.user || !game.socket?.connected ||
    !actor?.system.attributes?.movement?.ignoredDifficultTerrain?.has?.('all') || !activeProtection(actor,freedom,game)) return false;
  return [...actor.effects.values()].some(e=>{
    const r=issued.get(e), info=protection(e), change=e.changes?.[0];
    return r?.actor===actor && r.game===game && r.gm===game.user && r.castId===info?.cast &&
      info.key===freedom && info.expires===r.expires && info.start===r.start && r.origin===e.origin &&
      r.revision===e._stats?.modifiedTime && active(e) && !isScripted(e) && !e.transfer && !e.statuses?.size &&
      e.changes?.length===1 && change.key===terrain && change.mode===2 && change.value==='all';
  });
}

export function protectionReason(ctx,spell,actor,source,target) {
  const {id,element}=spell, {attributes,traits}=actor.system;
  if (id===bond) return bondReason(ctx,source,target);
  if (!Number.isFinite(ctx.game.time?.worldTime) || actor.isPolymorphed || actor.flags?.dnd5e?.originalActor ||
    !(attributes.hp?.value>0) || actor.statuses?.has('dead') || id!==poison && actor.statuses?.has('unconscious'))
    return '请核对受术者意愿、当前形态与效果时限';
  if ([...actor.effects.values()].some(e=>active(e) &&
    (protection(e)?.key===id || e.sourceItem?.system?.identifier===id))) return '已有同名防护，请 GM 核对来源';
  if (ward(id)) return wardReason(id,actor);
  if (id===freedom) {
    if (!ctx.game.modules || legacyActive(ctx.game) || ctx.game.modules.get('dae')?.active ||
      !attributes.movement?.ignoredDifficultTerrain?.has) return '行动自如需要可核对的原生地形免除字段和独立结算';
    if (['paralyzed','restrained',ID+'-guardians',ID+'-half-speed'].some(k=>actor.statuses?.has(k)) ||
      [...actor.effects.values()].some(e=>active(e) && (e.flags?.[ID]?.spellCondition?.stop || e.flags?.[ID]?.spellCondition?.boundIce)))
      return '行动自如 · 请 GM 核对既有麻痹、束缚或减速的来源与剩余时长';
  }
  if (id===armor) {
    const ac=attributes.ac,dex=actor.system.abilities?.dex?.mod;
    if (wearingArmor(actor) || !Number.isFinite(dex) || !['flat','default'].includes(ac?.calc) ||
      (ac.base??ac.flat)>13+dex) return '法师护甲需要未着甲且护甲公式可核对的同伴';
  }
  if (id===energy && (!Object.hasOwn(elements,element) || traits.dr?.value?.has(element) ||
      traits.di?.value?.has(element))) return '请选择目标尚未抵抗或免疫的一种能量';
}

export async function grantProtection(ctx,cast,entry,guard) {
  const {actor}=entry, {spell,turn,focus,id:castId}=cast, {id,element}=spell;
  guard();
  if (id===bond) return grantBond(ctx,cast,entry,guard);
  const reason=protectionReason(ctx,spell,actor);
  if (reason || !!focus!==!!rules[id].focus || focus && turn.actor.effects.get(focus.id)!==focus)
    throw Error(reason||'防护法术专注已改变');
  const start=ctx.game.time.worldTime, seconds=spell.when.rounds*6;
  // dnd5e's flat AC returns before its ac.min floor, cover or bonuses.
  const floor=actor.system.attributes.ac?.calc==='flat'?'system.attributes.ac.flat':'system.attributes.ac.min';
  const change=id===armor?{key:'system.attributes.ac.calc',mode:5,value:'mage'}:id==='barkskin'?
    {key:floor,mode:4,value:'16'}:
    id===freedom?{key:terrain,mode:2,value:'all'}:
    {key:'system.traits.dr.value',mode:2,value:id===poison?'poison':element};
  const profile=ward(id);
  const changes=profile?(profile.changes?.(actor)??[]):[change];
  const name=rules[id].title+(id===energy?' · '+elements[element]:'');
  const origin=focus?.uuid??spell.item.uuid;
  const flags={[ID]:{protection:{key:id,start,expires:start+seconds,cast:castId}}};
  if (focus) {
    flags.dnd5e={dependentOn:focus.uuid};
    flags[ID].spellCondition={combat:turn.combat.id,source:turn.source.id,cast:castId,focus:focus.id,
      round:turn.combat.round,rounds:spell.when.rounds};
  }
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name,img:spell.item.img,origin,flags,
    duration:{seconds,startTime:start},disabled:false,transfer:false,statuses:[],changes:changes.map(c=>({...c,priority:c.mode*10}))}]);
  guard();
  const ac=actor.system.attributes.ac;
  if (!e?.id || actor.effects.get(e.id)!==e || e.origin!==origin || protection(e)?.cast!==castId ||
    !activeProtection(actor,id,ctx.game) || (profile ? !wardApplied(changes,actor) : id===armor ? ac.calc!=='mage' : id==='barkskin' ?
      !(ac.value>=16) : id===freedom ? !actor.system.attributes.movement.ignoredDifficultTerrain.has('all') :
        !actor.system.traits.dr?.value?.has(change.value)))
    throw Error('防护效果写入回执不完整');
  issued.set(e,{actor,game:ctx.game,gm:ctx.game.user,castId,start,dc:spell.wardDC,revision:e._stats?.modifiedTime,expires:start+seconds,origin});
  if (profile) return name+' · '+profile.detail;
  if (id===freedom) return name+' · '+seconds/3600+' 小时，忽略困难地形，阻止已识别的魔法束缚、麻痹与减速。水下行动、非魔法挣脱与其他来源请 GM 核对';
  return name+' · '+seconds/3600+' 小时';
}

// The non-concentration wards outlast combat. Expire only a local GM's
// unchanged effects. Never delete a custom effect identified by name.
export function installProtectionExpiry({hooks,getContext,warn}) {
  function expire(item) {
    const {game,canvas}=getContext();
    if (!canvas?.ready || !game.socket?.connected || !game.user?.isGM || game.users.activeGM!==game.user) return;
    for (const token of canvas.tokens.placeables) {
      const actor=token.document.actor;
      if (!actor || token.isPreview || item && actor!==item.actor) continue;
      for (const e of actor.effects.values()) {
        const info=protection(e);
        if (!info || removing.has(e) || !(info.expires<=game.time.worldTime || info.key===armor && wearingArmor(actor))) continue;
        const r=issued.get(e);
        if (!r || r.actor!==actor || r.game!==game || r.castId!==info.cast || r.origin!==e.origin ||
          r.revision!==e._stats?.modifiedTime || info.expires!==r.expires || isScripted(e)) {
          if (!removing.has(e)) warn('防护效果已到期或受术者已穿甲，来源不明，请 GM 手动核对');
          removing.add(e);continue;
        }
        removing.add(e);
        void actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]).then(()=>{
          if (actor.effects.has(e.id)) throw Error();
        }).catch(()=>warn('未确认防护效果结束，请 GM 核对')).finally(()=>removing.delete(e));
      }
    }
  }
  for (const key of ['canvasReady','updateWorldTime']) hooks.on(key,()=>expire());
  for (const key of ['createItem','updateItem']) hooks.on(key,item=>{if (item.type==='equipment') expire(item);});
}
