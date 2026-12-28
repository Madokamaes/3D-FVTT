import { creatureType } from './combat-creature.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { dropTrait, featurePool, formSlots, levelOf, matchesCost, passive, spendPool, spendSlot } from './class-features.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { collisionTest, poseStamp } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { slotChoices } from './spell-activity.js';
import { d20Conditions, rollCheck, testLabel } from './combat-tests.js';
import { installBeacon } from './class-beacon.js';

const check=(condition,reason)=>{if (!condition) throw Error(reason);};
const support=e=>e?.flags?.[ID]?.support;
const boons=actor=>[...(actor?.effects?.values?.() ?? [])].filter(e=>support(e));
const blessings=actor=>boons(actor).filter(e=>!e.disabled && !e.isSuppressed && support(e).key==='vigilant-blessing');
const localActors=ctx=>new Set((ctx.canvas?.tokens?.placeables ?? []).filter(t=>!t.isPreview).map(t=>t.document.actor));

// Long-lived support need not expire just because an encounter ends. Only
// update the sheet's senses, never grant Token vision or unmask the scene.
async function grant(actor,action,guard,until,changes=[]) {
  const {item,key,title}=action;
  const data={key,source:item.uuid,...(until?{until}:{})};
  guard();
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:title,img:item.img,origin:item.uuid,
    disabled:false,transfer:false,changes,...(until?{duration:{seconds:3600}}:{}),flags:{[ID]:{support:data}}}]);
  guard();
  check(e?.id && actor.effects.has(e.id),'未确认职业增益');
}
export function eyesPlan(ctx,turn,action,request,target,validate) {
  const {actor,source}=turn;
  const ids=request.allies ?? [{token:target.id,position:request.position}];
  const count=Math.max(1,actor.system.abilities.wis?.mod);
  const until=ctx.game.time.worldTime+3600;
  check(Number.isFinite(until) && Number.isSafeInteger(count) && Array.isArray(ids) && ids.length>0 &&
    ids.length<=Math.min(20,count) && ids[0]?.token===target.id,'请选择感知调整值范围内的自愿同伴');
  const seen=new Set([actor]);
  const targets=ids.map(row=>{
    const token=ctx.canvas.tokens.get(row?.token);
    validate(token);
    const a=token.document.actor, senses=a.system.attributes.senses;
    const scale=feet(senses?.units ?? turn.scene.grid.units);
    check(token!==source && !seen.has(a) && token.document.disposition===source.document.disposition &&
      row.position===poseStamp(token) && Number.isFinite(scale) && senses && Number.isFinite(senses.darkvision??0) &&
      !boons(a).some(e=>support(e).key===action.key && support(e).source===action.item.uuid),
      '共享对象重复、状态有变化或无法核对黑暗视觉');
    seen.add(a);
    return {token,actor:a,position:row.position,range:300/scale};
  });
  const slot=request.slot && slotChoices(actor,1).find(s=>s.slot===request.slot);
  if (request.slot) check(slot && formSlots(actor) && action.item.system.uses?.value===0,'仅在免费次数用尽后消耗可用环位');
  const pool=slot?null:featurePool(actor,[],1,action.item);
  check(matchesCost(action.item,pool??{item:action.item,cost:1},action.price),'请在角色卡核对共享次数与额外消耗');
  return async (guard,hits)=>{
    if (slot) await spendSlot(actor,slot,guard);
    else await spendPool(actor,pool,guard);
    for (const entry of targets) {
      const {token,actor:a,position,range}=entry;
      guard();
      check(ctx.canvas.tokens.get(token.id)===token && token.document.actor===a &&
        poseStamp(token)===position,'共享对象已变化');
      validate(token);
      await grant(a,action,guard,until,[{key:'system.attributes.senses.darkvision',mode:4,
        value:String(range),priority:40}]);
      hits.push({token,row:{effects:['黑夜明目 · 1 小时']}});
    }
  };
}

export async function blessInitiative(ctx,target,action,guard) {
  for (const actor of localActors(ctx)) for (const e of boons(actor)) {
    const data=support(e);
    if (data.key===action.key && data.source===action.item.uuid) await dropTrait(e,guard);
  }
  await grant(target.document.actor,action,guard);
}

export function installSupport({hooks,getContext,warn}) {
  installBeacon({hooks,getContext,warn});
  const guard=()=>{
    const {game}=getContext();
    check(activeGM(game) && game.socket?.connected,'增益结束时主 GM 已改变');
  };
  const locks=new WeakSet();
  const end=e=>{
    if (locks.has(e)) return;
    locks.add(e);
    void dropTrait(e,guard).catch(()=>warn('请核对职业增益是否已结束')).finally(()=>locks.delete(e));
  };
  function expire() {
    const ctx=getContext(), now=ctx.game.time?.worldTime;
    if (!activeGM(ctx.game) || !Number.isFinite(now)) return;
    for (const a of localActors(ctx)) for (const e of boons(a))
      if (support(e).key==='eyes-of-night' && support(e).until<=now) end(e);
  }
  hooks.on('updateWorldTime',expire);
  hooks.on('canvasReady',expire);
  hooks.on('userConnected',expire);
  hooks.on('dnd5e.preConfigureInitiative',(actor,config)=>{
    const ctx=getContext(), {game}=ctx, opts=config?.options;
    if (!opts || opts.fixed!=null || !actor?.isOwner || !game.user?.active || !game.socket?.connected ||
      ctx.gmVisionPreview || game.paused || game.system?.id!=='dnd5e' || game.settings.get(ID,'nativeCombatRolls')===false ||
      !['basicAttacks','spatialSpells'].some(k=>['auto','confirm'].includes(game.settings.get(ID,k)))) return;
    const signs=d20Conditions(ctx,actor,{kind:'initiative'});
    if (signs.advantage.length) opts.advantage=true;
    if (signs.disadvantage.length) opts.disadvantage=true;
    if (game.settings.get(ID,'nativeEconomy')===false) return;
    const ids=blessings(actor).map(e=>e.id);
    if (ids.length) {opts.advantage=true;opts.fvtt3dBlessings=ids;}
    const feature=passive(actor,'dread-ambusher'), bonus=actor.system.abilities?.wis?.mod;
    if (feature && levelOf(actor,'ranger')>=3 && bonus && Number.isFinite(bonus) && Array.isArray(config.parts) &&
      !/abilities\.wis\.mod/.test(actor.system.attributes?.init?.bonus ?? '') &&
      ![...(actor.appliedEffects ?? [])].some(e=>!e.disabled && !e.isSuppressed && e.origin===feature.uuid &&
        e.changes?.some(c=>c.key==='system.attributes.init.bonus'))) config.parts.push(String(bonus));
  });
  // Initiative config is also requested by the sheet, and the dialog may
  // be cancelled. Consume only on a matching published native roll.
  hooks.on('createChatMessage',(msg,options,userId)=>{
    if (!msg.flags?.core?.initiativeRoll || !msg.isContentVisible) return;
    const {game,canvas}=getContext(), sender=game.users.get(userId);
    const speaker=msg.speaker, token=canvas.tokens.get(speaker?.token), actor=token?.document.actor;
    if (!activeGM(game) || !sender?.active || (msg.author?.id??msg.author)!==userId ||
      !actor || speaker.scene!==canvas.scene.id || speaker.actor!==actor.id ||
      !sender.isGM && !actor.testUserPermission(sender,'OWNER')) return;
    const roll=msg.rolls?.[0], ids=roll?.options?.fvtt3dBlessings;
    if (!Array.isArray(ids) || !Number.isFinite(roll.total)) return;
    for (const e of blessings(actor)) if (ids.includes(e.id)) end(e);
  });
  expire();
}

// Only visible tokens enter the private GM report. Never publish names,
// positions or even a count through an effect or a player receipt.
export function senseReport(ctx,turn,ranger=false) {
  if (!activeGM(ctx.game)) return [];
  const rows=[], names={celestial:'天界生物',undead:'不死生物',fiend:'邪魔'};
  if (ranger) Object.assign(names,{aberration:'异怪',dragon:'龙类',elemental:'元素生物',fey:'精类'});
  const test=collisionTest(ctx), {source,scene}=turn;
  for (const t of ctx.canvas.tokens.placeables) {
    const doc=t.document;
    if (t===source || t.isPreview || doc.parent!==scene || doc.hidden || doc.isSecret || doc.disposition===-2 ||
      !t.visible || !t.isVisible || unseen(doc.actor?.statuses) || doc.actor?.statuses?.has('dead')) continue;
    const kind=creatureType(doc.actor);
    if (!Object.hasOwn(names,kind)) continue;
    const g=measureAttackDistance({actionType:'rsak'},source,t,scene);
    if (!g || !(g.distance*feet(scene.grid.units)<=(ranger?5280:60)) ||
        !ranger && attackCover(g,scene.grid,test)===Infinity) continue;
    rows.push(ranger?names[kind]:names[kind]+' · '+doc.name+' · '+(g.distance*feet(scene.grid.units)).toFixed(1)+' 尺');
  }
  if (ranger) return ['原初意识 · 一英里内只报是否存在。偏好地形六英里、隐藏生物和场景之外请 GM 私下核对',
    rows.length?[...new Set(rows)].join('、'):'未检测到匹配的公开生物'];
  return ['神圣感知 · 仅列公开棋子，隐藏来源、圣化与亵渎地点请 GM 私下核对',...(rows.length?rows:['未检测到匹配的公开生物'])];
}
export async function hideCheck(actor,rolls,guard,ctx,source,camouflage=false) {
  const roll=await rollCheck(ctx,actor,{skill:'ste',ability:'dex',source,check:guard,camouflage});
  guard();
  rolls.push(roll);
  return [(camouflage?'遁术 +10 · ':'')+'躲藏 · 隐匿'+testLabel(roll)+' '+roll.total+'，由 GM 根据掩护、视线和察觉裁定。'];
}
