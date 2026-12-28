import { creatureType } from './combat-creature.js';
import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM,combatStamp,silenced,spellRestriction } from './combat-resources.js';
import { dropTrait,grantTrait,isScripted,nativeForm,ongoing,trait } from './class-features.js';
import { cleanActivity } from './abilities/authored-activity.js';
import { combatRoll,healActor } from './combat-impact.js';
import { recordAction } from './combat-action-runtime.js';
import { concentrating,endFocus } from './spell-damage.js';

// Actor effects are the player-facing display and the durable resurrection
// warning. Only this GM's issued pair can grant uses or a one-roll advantage.
const keepers=new WeakMap(), victims=new WeakMap(), borrowed=new WeakMap(),direct=new WeakSet();
const key='soul-cage',borrow='borrow-experience',hours=8*3600;
const check=ok=>{if (!ok) throw Error('灵魂牢笼的来源、死亡标记或剩余次数已改变，请 GM 核实');};
const owner=e=>e?.flags?.[ID]?.soulCage, captive=e=>e?.flags?.[ID]?.soulBound;
const match=(actor,read)=>[...actor?.effects?.values?.()??[]].filter(e=>read(e));
const now=game=>game.time?.worldTime;
const clean=e=>e?.parent?.effects?.get(e.id)===e && !e.disabled && !e.isSuppressed && !e.transfer &&
  !e.changes?.length && !isScripted(e) && !e.flags?.dae?.macro?.command;
const dead=(actor,e)=>creatureType(actor)==='humanoid' &&
  (actor.system.attributes?.hp?.value===0 || direct.has(e) && actor.system.attributes?.hp?.value>0) &&
  actor.statuses?.has('dead') && clean(e) && !e.origin && e.statuses?.size===1 && e.statuses.has('dead') &&
  !e.duration?.seconds && !e.duration?.rounds && !e.duration?.turns && !e.flags?.dae?.specialDuration?.length &&
  !e.flags?.dae?.durationExpression && !e.flags?.dae?.enableCondition && !e.flags?.dae?.disableCondition &&
  !e.flags?.dnd5e?.dependentOn && !nativeForm(actor) && match(actor,x=>!x.disabled && x.statuses?.has('dead')).length===1;
const eligible=(game,r)=>activeGM(game) && game.user===r.gm && game.socket?.connected && r.game===game;
const current=(game,r)=>r && eligible(game,r) && r.start<=now(game) && now(game)<r.expires;
const confirm=(title,text)=>globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window:{title:'灵魂牢笼 · '+title},content:'<p>'+text+'</p>',defaultYes:false,rejectClose:false});
const escape=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');

export function soulBound(game,actor) {
  if (current(game,victims.get(actor))) return true;
  return match(actor,captive).some(e=>!(captive(e).expires<=now(game)));
}
export const canKeepSoul=actor=>!keepers.has(actor) && !match(actor,owner).length;
function sealed(game,r) {
  if (!current(game,r) || r.closing || game.modules?.get('midi-qol')?.active || game.modules?.get('dae')?.active) return false;
  const {actor,item,body,death,cage,soul,spent,cast,expires}=r,m=owner(cage);
  return keepers.get(actor)===r && victims.get(body)===r && dead(body,death) &&
    actor.items.get(item.id)===item && item.actor===actor && item._stats?.modifiedTime===r.version &&
    item.system.identifier===key && item.system.activities.get(r.activity.id)===r.activity &&
    clean(cage) && clean(soul) && cage.parent===actor && soul.parent===body && !cage.statuses.size && !soul.statuses.size &&
    cage.origin===item.uuid && r.revision===cage._stats?.modifiedTime && r.bound===soul._stats?.modifiedTime &&
    m?.cast===cast && m.item===item.id && m.expires===expires && m.spent===spent && captive(soul)?.expires===expires;
}

async function release(r,guard) {
  if (r.closing) return;
  r.closing=true;
  try {
    await dropTrait(r.cage,guard);
    await dropTrait(r.soul,guard);
    keepers.delete(r.actor);
    victims.delete(r.body);
    r.list.delete(r);
  } finally {r.closing=false;}
}

async function capture(ctx,env,turn,{item,activity},origin,death,guard,list) {
  const {game}=ctx,body=origin.document.actor,{actor}=turn;
  const start=now(game),cast=env.newId(),expires=start+hours;
  guard();
  check(canKeepSoul(actor) && !soulBound(game,body) && Number.isFinite(start) && dead(body,death));
  const marker={transfer:false,disabled:false,statuses:[],changes:[],duration:{seconds:hours,startTime:start}};
  const [soul]=await body.createEmbeddedDocuments('ActiveEffect',[{...marker,name:'灵魂被困 · 无法复活',
    flags:{[ID]:{soulBound:{expires}}}}]);
  guard();
  check(clean(soul) && soul.parent===body && captive(soul)?.expires===expires && canKeepSoul(actor));
  const [cage]=await actor.createEmbeddedDocuments('ActiveEffect',[{...marker,name:'灵魂牢笼 · 剩余 6 次',img:item.img,
    origin:item.uuid,flags:{[ID]:{soulCage:{item:item.id,cast,spent:0,expires}}}}]);
  guard();
  check(cage && !keepers.has(actor) && !victims.has(body));
  const r={actor,item,activity,gm:game.user,game,body,death,cage,soul,start,expires,cast,spent:0,list,
    version:item._stats?.modifiedTime,revision:cage._stats?.modifiedTime,bound:soul._stats?.modifiedTime};
  keepers.set(actor,r); victims.set(body,r); list.add(r);
  check(sealed(game,r));
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'灵魂牢笼 · 捕获灵魂'},
    {hits:[{token:origin,row:{effects:['八小时内无法复活，提前释放或用尽六次后解除']}}]},cast);
}

export function installSoulCage(env,react) {
  const {hooks,getContext}=env,list=new Set(),seen=new WeakSet();
  // A new independent native death document is the event. 0 HP, combat
  // defeat, failed saves, existing corpses and player intents are not events.
  hooks.on('createActiveEffect',(death,options,user)=>{
    if (!death?.statuses?.has('dead') || seen.has(death)) return;
    const ctx=getContext(),{game,canvas}=ctx,c=game.combat,body=death.parent;
    if (!activeGM(game) || !c?.started || !canvas?.scene || !Number.isFinite(now(game))) return;
    // Power Word Kill and Divine Word create a GM death document without
    // dealing damage. Neither an effect name nor player flags prove this.
    if (user && user===game.user.id && body?.system?.attributes?.hp?.value>0) direct.add(death);
    if (!dead(body,death) || soulBound(game,body)) return;
    seen.add(death);
    const tokens=canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.actor===body);
    if (tokens.length!==1) return;
    const origin=tokens[0],stamp=combatStamp(c,canvas.scene);
    env.areas.enqueue(async(live,combat,guard)=>{
      const valid=()=>live.game===game && game.combat===combat && combat===c && c.started &&
        combatStamp(c,live.canvas.scene)===stamp && live.canvas.tokens.get(origin.id)===origin &&
        origin.document.actor===body && !origin.document.hidden && !origin.document.isSecret && dead(body,death);
      if (!valid() || soulBound(game,body)) return;
      const verify=()=>{guard();check(valid());};
      const authorize=async turn=>valid() && !spellRestriction(body,c,'antimagic') &&
        !spellRestriction(body,c,'sealed') && !spellRestriction(turn.actor,c,'sealed') &&
        (gameRules(live) && user===game.user.id && body.system.attributes.hp.value===0 ||
        await confirm('确认刚刚死亡',(direct.has(death)?'目标仍有生命值，须确认已真正直接死亡，排除假死、暂时状态和特殊保护。':'')+
          '请确认 '+escape(turn.source.document.name)+' 亲眼看见 '+
          escape(origin.document.name)+' 刚刚死亡，灵魂尚可捕获。倒地、濒死或战败请取消。')===true) &&
        valid() && !soulBound(game,body);
      await react(live,key,origin,verify,(turn,spell,test)=>capture(live,env,turn,spell,origin,death,test,list),null,authorize);
    },c);
  });
  const expire=()=>{
    const game=getContext().game;
    for (const r of list) if (eligible(game,r) && !r.busy && now(game)>=r.expires)
      void release(r,()=>check(eligible(getContext().game,r))).catch(()=>env.warn('灵魂牢笼到期，解除状态未确认'));
  };
  hooks.on('updateWorldTime',expire);
  hooks.on('deleteActiveEffect',(e,options,user)=>{
    if (!owner(e) && !captive(e)) return;
    const r=owner(e)?keepers.get(e.parent):victims.get(e.parent);
    if (!r || r.closing || r.busy || !eligible(getContext().game,r) || e!==r.cage && e!==r.soul) return;
    if (user!==r.gm.id) {env.warn('牢笼标记被移除，需 GM 核实后解除另一端');return;}
    void release(r,()=>check(eligible(getContext().game,r))).catch(()=>env.warn('灵魂牢笼解除未确认'));
  });
}

const menu=[
  ['soul-life','窃取生命','bonus','恢复 2d8 生命'],
  ['soul-experience','借鉴经验','bonus','本人下回合开始前，下次攻击、属性检定或豁免有优势'],
  ['soul-query','灵魂质问','free','由 GM 核对一个问题并私答'],
  ['soul-eyes','亡者之眼','action','由 GM 核对地点并处理感官，专注至多 10 分钟'],
  ['soul-release','解除灵魂牢笼','free','GM 确认笼子已被摧毁或法术已结束']
];
const eyesBlocked=({actor,source},game)=>silenced(actor) || ongoing(actor,'rage') ||
  trait(ongoing(actor,'haste'))?.source===source.id || game.settings.get('dnd5e','disableConcentration') ||
  typeof actor.beginConcentrating!=='function' || concentrating(actor).length>1;
export function soulActions(ctx,turn) {
  const {actor}=turn,{game}=ctx,found=match(actor,owner);
  if (found.length!==1 || game.settings.get(ID,'spatialSpells')==='off') return [];
  const cage=found[0],m=owner(cage),item=actor.items.get(m.item),r=keepers.get(actor);
  if (!item || item.type!=='spell' || item.system.identifier!==key || !Number.isInteger(m.spent) ||
      m.spent<0 || m.spent>=6 || !(now(game)<m.expires) || nativeForm(actor)) return [];
  if (game.user.isGM && (!sealed(game,r) || r.cage!==cage || r.busy)) return [];
  return menu.map(([key,title,price,info])=>({key,title,price,item,target:'self',soul:cage,
    detail:'余 '+(6-m.spent)+' 次 · '+info,
    disabled:price==='bonus' && turn.bonus?'已用附赠动作':price==='action' && turn.action?'已用动作':
      key!=='soul-release' && spellRestriction(actor,turn.combat,'antimagic')?'牢笼受到反魔法场压制':
      key==='soul-experience' && ongoing(actor,borrow)?'已借鉴经验':
      key==='soul-life' && spellRestriction(actor,turn.combat,'noHealing')?'无法恢复生命':
      key==='soul-eyes' && eyesBlocked(turn,game)?'请核对说话和专注条件':''}));
}

export function borrowAdvantage(game,actor,advantage) {
  const e=ongoing(actor,borrow),m=trait(e),b=borrowed.get(e),c=game?.combat;
  if (!b || !c?.started || !activeGM(game) || b.gm!==game.user || b.combat!==c || b.actor!==actor ||
      b.revision!==e._stats?.modifiedTime || b.snapshot!==JSON.stringify(m) || !clean(e) ||
      c.round<m.start || c.round>m.start+1 ||
      c.round===m.start+1 && c.turn>=c.turns.findIndex(t=>t.tokenId===m.source)) return;
  advantage.push('借鉴经验');
  return async guard=>{
    guard();
    check(borrowed.get(e)===b && ongoing(actor,borrow)===e);
    borrowed.delete(e);
    await dropTrait(e,guard);
  };
}

export function planSoul(ctx,turn,action,target) {
  const {actor}=turn,{game}=ctx,{key:mode,item,price}=action;
  const r=keepers.get(actor),spent=r?.spent;
  check(sealed(game,r) && !r.busy && r.cage===action.soul && spent<6 && item===r.item);
  const patch={};
  return {action,target,patch,async run(env,guard) {
    const verify=()=>{
      guard();
      check(sealed(game,r) && r.spent===spent && game.settings.get(ID,'spatialSpells')!=='off' &&
        (mode==='soul-release' || !spellRestriction(actor,turn.combat,'antimagic')));
    };
    verify(); check(!r.busy); r.busy=true;
    try {
      const whom=escape(r.body.name),eyes=mode==='soul-eyes',end=mode==='soul-release';
      const previous=eyes && concentrating(actor)[0];
      const message=end?'确认笼子已被摧毁或法术已解除？请核对实际操作的行动费用。':
        eyes?'请确认已说出 '+whom+' 生前见过的同位面地点。请私下裁定传感器与感官。'+
          (previous?'将结束当前专注。':''):
        mode==='soul-query'?'请核对向 '+whom+' 提出的一个问题，私下如实简答。确认后花费一次。':'';
      if (message && await confirm(action.title,message)!==true) {
        action.title+=' · 未消耗次数与动作';
        return {hits:[],audit:['未消耗次数与动作']};
      }
      verify();
      if (end) {await release(r,guard);return {hits:[],audit:['灵魂已释放']};}
      let copy;
      if (eyes) {
        copy=cleanActivity(r.activity,{duration:{override:true,concentration:true,units:'minute',value:'10'}},
          {'system.properties':[...item.system.properties,'concentration']});
        check(copy.actor===actor && copy.item.uuid===item.uuid && copy.requiresConcentration && copy.duration.concentration &&
          !eyesBlocked(turn,game) && concentrating(actor)[0]===previous);
      }
      const left=5-spent;
      await r.cage.update({['flags.'+ID+'.soulCage.spent']:spent+1,name:'灵魂牢笼 · 剩余 '+left+' 次'});
      guard(); r.revision=r.cage._stats?.modifiedTime; r.spent=spent+1;
      check(sealed(game,r));
      if (price==='bonus') patch.bonus=true;
      if (price==='action') patch.action='other';
      const result={hits:[],rolls:[],audit:[left?'灵魂牢笼剩余 '+left+' 次':'灵魂已释放']};
      if (!left) await release(r,guard);
      if (mode==='soul-life') {
        check(!spellRestriction(actor,turn.combat,'noHealing'));
        const roll=await combatRoll(ctx,'2d8','healing');
        guard();
        const row=await healActor(actor,roll.total,'healing',env.hooks,guard);
        result.rolls.push(roll);result.hits.push({token:target,row});
      } else if (mode==='soul-experience') {
        check(!ongoing(actor,borrow));
        const e=await grantTrait(turn,actor,borrow,action.title,{item},guard);
        check(e);
        borrowed.set(e,{actor,gm:game.user,combat:turn.combat,revision:e._stats?.modifiedTime,snapshot:JSON.stringify(trait(e))});
      } else if (eyes) {
        if (previous) {await endFocus(actor,previous.id);guard();}
        check(!concentrating(actor).length && !silenced(actor));
        const data={combat:turn.combat.id,cast:env.newId(),round:turn.combat.round,source:target.id,rounds:100};
        const e=await actor.beginConcentrating(copy,{name:'亡者之眼 · 专注',duration:{seconds:600,rounds:null,turns:null},
          ['flags.'+ID+'.concentration']:data});
        guard();
        check(e && concentrating(actor).includes(e) && e.origin===item.uuid && e.flags?.[ID]?.concentration?.cast===data.cast);
      }
      return result;
    } finally {r.busy=false;}
  }};
}
