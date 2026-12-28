import { weaveWard } from './class-abjuration.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, silenced, spellLimit, spellRestriction, tokenResources } from './combat-resources.js';
import { reviewed } from './abilities/authored-activity.js';
import { addDamageRoll } from './abilities/effects.js';
import { consumeSpell,reactionCost,reactionPayment } from './spell-activity.js';
import { counterSpell } from './spell-counter.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { collisionTest, combatSight, opposing, poseStamp, obscured } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { canSeeToken } from './combat-reach.js';
import { evaluate } from './basic-attack-rolls.js';
import { dropTrait, grantTrait, trait, traitsOf, turningEffects, umbralSight } from './class-features.js';
import { stopMovement } from './spell-effects.js';
import { savePlan,rollSave } from './spell-saves.js';
import { invokeWard } from './class-buffs.js';
import { installSoulCage,canKeepSoul,borrowAdvantage } from './class-soul-cage.js';
import { saveRolls } from './class-inspiration.js';
import { recordAction } from './combat-action-runtime.js';

const profiles={
  'soul-cage':{book:'XGE',level:6,school:'nec',kind:'heal',healDice:[2,8,'healing'],range:60,target:'enemy',count:1,
    time:['hour',8],action:'reaction',activationCondition:'当你看见60英尺内类人生物死去时采取',components:'vsm',
    prompt:'soul',note:'灵魂牢笼 · 60 尺内亲见类人生物死亡，核对死亡标记和反应，八小时内可用六次，拘禁时无法复活'},
  'absorb-elements':{kind:'utility',book:'XGE',school:'abj',level:1,range:'self',target:'self',time:['round',1],
    action:'reaction',activationCondition:'于你受到强酸，寒冷，火焰，电击或雷鸣伤害时进行',components:'s',
    useIf:'reaction === "isDamaged"',macro:['[postActiveEffects]ItemMacro','a1a86057'],effects:['31f424a5','bb4661c2'],prompt:'absorb',
    note:'吸收元素 · 受伤时抵抗对应元素，下回合首次近战命中追加同类伤害'},
  'silvery-barbs':{kind:'utility',book:'SCC',school:'enc',level:1,range:60,count:1,
    action:'reaction',activationCondition:'当一个于你60尺内且可见的生物成功进行一次攻击检定，属性检定，或是豁免检定时',
    components:'v',prompt:'barbs',note:'银光锐语 · 成功攻击、豁免或有明确 DC 的检定重掷 d20 取低，另一生物下次检定有优势'},
  'temporal-shunt':{book:'EGW',school:'trs',level:5,range:120,count:1,save:'wis',
    action:'reaction',activationCondition:'当你看到一个生物进行一次攻击掷骰或开始施展一个法术时使用',components:'vs',
    prompt:'shunt',note:'时流刹转 · 普通武器攻击或施法时感知豁免，失败浪费动作并暂离战场'}
};
const engines=new WeakMap(),sealed=new WeakMap(),busy=new WeakSet();
const stale=()=>{throw Error('反应法术的施法条件、费用或回执已变化，请 GM 核对');};
export function installSpellReactions(env) {
  engines.set(env.getContext().game,env);
  installSoulCage(env,react);
}
// One GM reaction decision may alter the next saving throw. Do not run
// the affected group in parallel while an actual Barbs card is present.
export function barbsSequence(ctx) {
  const c=ctx.game.combat;
  return c?.started && c.turns.some(t=>{
    const actor=t.actor??ctx.canvas.tokens.get(t.tokenId)?.document.actor;
    return actor && [...actor.items.values()].some(i=>i.type==='spell' && i.system.identifier==='silvery-barbs');
  });
}
export function spellReactionNote(game,a) {
  const item=a?.item,s=item?.system,id=s?.identifier;
  if (!Object.hasOwn(profiles,id) || item.type!=='spell' || !a.canUse || a.visible===false ||
      typeof a.consume!=='function' || item.flags?.[ID]?.combat?.require!=null || a.getLinkedActivity?.()) return;
  const p=profiles[id];
  if (!!s.properties?.has('vocal')!==p.components.includes('v') ||
      !!s.properties?.has('somatic')!==p.components.includes('s') || !!s.properties?.has('material')!==p.components.includes('m') ||
      id==='soul-cage' && a.id!=='dnd5eactivity000' ||
      !reviewed({game},a,p) || p.save && !(Number.isSafeInteger(a.save?.dc?.value) && a.save.dc.value>0)) return;
  return p.note;
}

function onlyToken(ctx,actor) {
  const list=ctx.canvas?.tokens?.placeables?.filter(t=>t.document.actor===actor && !t.isPreview);
  return list?.length===1?list[0]:null;
}
function visible(ctx,t,target,max) {
  const source=t.source,actor=target?.document?.actor;
  if (!actor || t.actor.statuses.has('blinded') || !canSeeToken(target) || target.document.hidden ||
      spellRestriction(actor,t.combat,'banished')) return false;
  if (source===target) return true;
  const range=measureAttackDistance({actionType:'rsak'},source,target,t.scene),dist=range?.distance*feet(t.scene.grid.units);
  return dist<=max+1e-6 && !unseen(combatSight(actor,t.combat,source,ctx.game,dist)) &&
    !umbralSight(ctx,target,source,dist) && !obscured(t.scene,range.origin,t.actor.statuses) &&
    !obscured(t.scene,range.dest,actor.statuses) && attackCover(range,t.scene.grid,collisionTest(ctx))!==Infinity;
}
function option(ctx,id,origin,source,pending=false) {
  if (!source || !origin || source.isPreview || origin.isPreview || !activeGM(ctx.game) || ctx.game.paused || ctx.gmVisionPreview ||
      ctx.game.settings.get(ID,'spatialSpells')==='off' || ctx.canvas.tokens.get(origin.id)!==origin ||
      ctx.canvas.tokens.get(source.id)!==source) return;
  const actor=source.document.actor;
  const list=[...actor?.items?.values?.()??[]].filter(i=>i.type==='spell' && i.system.identifier===id);
  if (list.length!==1) return;
  const item=list[0],activity=item.system.activities?.values().next().value;
  const turn=tokenResources(ctx,source),p=profiles[id];
  if (!turn || turn.actor!==actor || turn.current.hidden || turn.current.defeated || !(actor.system.attributes.hp.value>0) ||
      turn.reactionBlocked || !pending && (turn.reacted || turn.reactionPending) || turn.record?.pending ||
      incapacitated(actor.statuses) || turningEffects(turn).length || p.components.includes('v') && silenced(actor) ||
      !spellReactionNote(ctx.game,activity) ||
      (id==='absorb-elements'?origin!==source:
        (id==='soul-cage'?origin===source || !canKeepSoul(actor):!opposing(source,origin)) || !visible(ctx,turn,origin,p.range))) return;
  const cost=reactionCost(activity,ctx.game);
  if (!cost.slot && !cost.selection || cost.resource || spellLimit(ctx.game,turn,activity,!!cost.slot)) return;
  const stamp=JSON.stringify([poseStamp(source),poseStamp(origin),item._stats?.modifiedTime,turn.stamp,
    cost.slot,cost.value,cost.level,cost.selection,cost.version,cost.feature?.id,activity.save?.dc?.value]);
  return {turn,spell:{item,cost,id,activity},stamp,kind:p.prompt,
    details:{item:item.id,origin:origin.id,level:cost.level,pact:cost.slot==='pact',waiver:cost.selection}};
}

// UI replies express a choice, never an item, target, DC or payment.
// Nested counterspells use the ordinary reservation. A roll inside this
// reaction cannot open another copy of its own trigger.
async function react(ctx,id,origin,check,run,element,authorize) {
  const game=ctx.game,env=engines.get(game),c=game.combat;
  if (!env || !origin || !c?.started || busy.has(game) || !activeGM(game)) return;
  const {reactions}=env;
  const options=[];
  for (const entry of c.turns) try {
    if (id==='absorb-elements' && entry.tokenId!==origin.id) continue;
    const o=option(ctx,id,origin,ctx.canvas.tokens.get(entry.tokenId));
    if (!o) continue;
    if (element) o.details.element=element;
    options.push(o);
  } catch { /* Ineligible cards do not reserve resources. */ }
  if (authorize) for (let i=options.length-1;i>=0;i--) {
    const o=options[i];
    if (!await authorize(o.turn) || option(env.getContext(),id,origin,o.turn.source)?.stamp!==o.stamp)
      options.splice(i,1);
  }
  if (!options.length) return;
  const accepted=await reactions.askAll(options);
  for (const [index,o] of options.entries()) if (accepted[index]) {
    const {turn,spell}=o;
    const live=pending=>{
      check();
      const v=option(env.getContext(),id,origin,turn.source,pending);
      return v && v.turn.actor===turn.actor && v.turn.combat===c && v.stamp===o.stamp &&
        v.spell.item===spell.item && v.spell.activity===spell.activity;
    };
    if (busy.has(game) || !live(false)) continue;
    let output;
    busy.add(game);
    try {
      await reactions.spend(turn,async reserved=>{
        const guard=()=>{check();reserved();};
        const before=()=>{guard();if (!live(true)) stale();};
        before();
        const counter=await counterSpell(ctx,turn,spell,reactions,before);
        before();
        await consumeSpell(spell,{preserveSlot:counter.preserveSlot,game,check:guard});
        guard();
        if (!counter.stopped) await weaveWard(ctx,turn.actor,spell,guard);
        output=counter.stopped?{countered:true}:await run(turn,spell,guard,env);
        guard();
        return {preserveSlot:counter.preserveSlot};
      },reactionPayment(spell.activity,spell.cost));
    } finally {busy.delete(game);}
    return output;
  }
}

function mark(effect,turn,game) {
  sealed.set(effect,{gm:game.user,combat:turn.combat,
    revision:effect._stats?.modifiedTime,state:JSON.stringify(trait(effect))});
}
function issued(game,actor,key) {
  if (!game?.combat?.started || !actor) return;
  const list=traitsOf(actor).filter(e=>trait(e).key===key && trait(e).combat===game.combat.id);
  if (list.length!==1) return;
  const e=list[0],m=trait(e),r=sealed.get(e),c=game.combat;
  const last=m.start+m.rounds,index=c.turns.findIndex(t=>t.tokenId===m.source);
  if (index<0 || c.round>last || c.round===last && (m.end?c.turn>index:c.turn>=index) ||
      game.user?.isGM && (!activeGM(game) || r?.combat!==c || r.gm!==game.user || e.parent!==actor ||
        e._stats?.modifiedTime!==r.revision || r.state!==JSON.stringify(m))) return;
  return e;
}

const types={acid:'强酸',cold:'寒冷',fire:'火焰',lightning:'闪电',thunder:'雷鸣'};
export async function absorbElements(ctx,actor,row,multiplier,check) {
  await invokeWard(ctx,actor,row,multiplier,check,engines.get(ctx.game)?.reactions);
  const elements=[...new Set(row.damage.filter(d=>Object.hasOwn(types,d.type) && d.value*multiplier>=1 &&
    !actor.system.traits?.di?.value?.has(d.type)).map(d=>d.type))];
  if (!elements.length || !engines.has(ctx.game)) return;
  const origin=onlyToken(ctx,actor);
  if (!origin) return;
  let type=elements[0];
  if (elements.length>1) {
    if (![...actor.items.values()].some(i=>i.system.identifier==='absorb-elements')) return;
    const pick=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
      window:{title:'吸收元素 · 核对触发类型'},rejectClose:false,content:'<select name="element">'+
        elements.map(t=>'<option value="'+t+'">'+types[t]+'</option>').join('')+'</select>',
      ok:{label:'交给角色控制者确认',callback:(_,b)=>b.form.elements.element.value}});
    if (!elements.includes(pick)) return;
    type=pick;
  }
  const note=await react(ctx,'absorb-elements',origin,check,async(turn,spell,guard)=>{
    const index=turn.combat.turns.indexOf(turn.current),rounds=index>turn.combat.turn?0:1;
    if (index<0) stale();
    const {item,cost}=spell;
    const resistance=await grantTrait(turn,actor,'element-resistance','吸收元素 · '+types[type]+'抗性',
      {item,rounds,changes:[{key:'system.traits.dr.value',mode:2,value:type,priority:20}]},guard);
    mark(resistance,turn,ctx.game);
    const burst=await grantTrait(turn,actor,'absorb-elements','吸收元素 · 近战附伤',
      {item,rounds,end:true,data:{type,level:cost.level,item:item.id}},guard);
    mark(burst,turn,ctx.game);
    return '吸收元素 · '+types[type]+'抗性';
  },types[type]);
  if (note) (row.notes??=[]).push(note.countered?'吸收元素被反制':note);
  const effect=issued(ctx.game,actor,'element-resistance');
  if (!effect) return;
  const value=effect.changes?.[0]?.value;
  // Native D&D5e prepares this as a Set. Never halve it a second time.
  if (!actor.system.traits?.dr?.value?.has(value)) stale();
}

export function elementBurst(ctx,turn,range) {
  if (range.ranged || turn.combat.combatant?.tokenId!==turn.source.id) return;
  const e=issued(ctx.game,turn.actor,'absorb-elements'),m=trait(e);
  if (!e || turn.combat.round!==m.start+m.rounds || !Object.hasOwn(types,m.type) ||
      !(m.level>=1 && m.level<=9) || !Number.isSafeInteger(m.level)) return;
  return {
    add(data,result){
      if (issued(ctx.game,turn.actor,'absorb-elements')!==e) stale();
      addDamageRoll(data,m.level+'d6',m.type,{magical:true,independent:true});
      (result.notes??=[]).push('吸收元素 · '+m.level+'d6 '+types[m.type]);
    },
    async finish(hit,guard){if (hit) await dropTrait(e,guard);}
  };
}

export function barbsBoon(game,actor,advantage,native=false) {
  const borrowed=!native && borrowAdvantage(game,actor,advantage);
  const e=issued(game,actor,'silvery-barbs');
  if (e) {
    advantage.push('银光锐语');
    return async guard=>{if(borrowed) await borrowed(guard);await dropTrait(e,guard);};
  }
  return borrowed || undefined;
}

async function grantBoon(ctx,turn,item,origin,guard) {
  const valid=t=>t!==origin && t.document.actor!==origin.document.actor &&
    !t.isPreview && t.document.actor && !t.document.actor.statuses?.has('dead') &&
    !issued(ctx.game,t.document.actor,'silvery-barbs') && visible(ctx,turn,t,60);
  const list=ctx.canvas.tokens.placeables.filter(valid);
  if (!list.length) return;
  const label=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
  const actorList=list.map(t=>t.document.actor),stamps=list.map(poseStamp);
  const pick=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'银光锐语 · GM 确认受鼓励者'},rejectClose:false,
    content:'<p>按施法者选择，指定另一名可见生物。一分钟内的首次攻击、检定或豁免有优势。</p>'+
      '<select name="subject"><option value="">不指定</option>'+list.map((t,i)=>'<option value="'+i+'">'+
      label(t.document.name)+'</option>').join('')+'</select>',
    ok:{label:'确认',callback:(_,b)=>b.form.elements.subject.value}});
  if (typeof pick!=='string' || !/^\d+$/.test(pick) || !list[pick]) return;
  guard();
  const t=list[pick],actor=actorList[pick];
  if (ctx.canvas.tokens.get(t.id)!==t || t.document.actor!==actor || poseStamp(t)!==stamps[pick] || !valid(t)) stale();
  const rounds=turn.combat.turns.indexOf(turn.current)>turn.combat.turn?9:10;
  const e=await grantTrait(turn,actor,'silvery-barbs','银光锐语 · 下次检定优势',{rounds,item},guard);
  mark(e,turn,ctx.game);
}

async function barbs(ctx,actor,roll,total,check,natural=roll?.d20?.total) {
  if (typeof check!=='function' || !engines.has(ctx.game) || !Number.isSafeInteger(natural) ||
      natural<1 || natural>20 || !Number.isFinite(total)) return;
  const origin=onlyToken(ctx,actor);
  const response=await react(ctx,'silvery-barbs',origin,check,async(turn,{item},guard)=>{
    const config=ctx.CONFIG??globalThis.CONFIG;
    const [die]=await evaluate(config.Dice.D20Roll,'check',{rolls:[{parts:[],data:{},options:{fvtt3dInternal:true}}]});
    guard();
    if (!Number.isSafeInteger(die.total) || die.total<1 || die.total>20 || die.d20?.total!==die.total) stale();
    await grantBoon(ctx,turn,item,origin,guard);
    const face=Math.min(natural,die.total);
    return {face,die,total:total+face-natural,label:'银光锐语 · '+natural+' 与 '+die.total+' 取 '+face};
  });
  if (!response?.countered) return response;
}

export async function barbsTest(ctx,actor,roll,bonus,dc,check) {
  const value=roll.total+(bonus?.total??0);
  if (!Number.isFinite(dc) || value<dc || !ctx.offlineCombat &&
      (!roll.constructor.fromTerms || roll.terms?.[0]!==roll.d20)) return roll;
  const response=await barbs(ctx,actor,roll,value,check);
  if (!response) return roll;
  const {face,die,label}=response,replace=face<roll.d20.total,total=roll.total+face-roll.d20.total;
  const options={...roll.options,configured:true,
    fvtt3dDie:[roll.options?.fvtt3dDie,label].filter(Boolean).join(' · ')};
  if (ctx.offlineCombat && !roll.constructor.fromTerms)
    return {...roll,d20:replace?die.d20:roll.d20,options,total,faces:[...roll.faces??[],die.total]};
  const changed=roll.constructor.fromTerms([replace?die.d20:roll.d20,...roll.terms.slice(1)],options);
  if (!changed._evaluated || changed.total!==total || changed.d20.total!==face) stale();
  return changed;
}

export async function barbsAttack(ctx,turn,result,plan,guard) {
  if (result.luckyHit || !result.hit) return;
  const response=await barbs(ctx,turn.actor,result.attack,result.attackTotal??result.attack.total,guard,result.natural);
  if (!response) return;
  const {face,die,total,label}=response;
  result.rolls.push(die);
  (result.notes??=[]).push(label);
  result.attackTotal=total;
  result.natural=face;
  result.hit=face!==1 && (face>=plan.roll.options.criticalSuccess || face===20 || total>=plan.ac);
  result.critical=result.hit && (face>=plan.roll.options.criticalSuccess || face===20 || plan.conditions.criticalOnHit);
  return true;
}

export async function temporalShunt(ctx,turn,guard,attack=false) {
  if (turn.source.document.actor!==turn.actor || !turn.combat?.started ||
      turn.combat.combatant?.tokenId!==turn.source.id || turn.actor.statuses.has('dead') ||
      spellRestriction(turn.actor,turn.combat,'banished')) return;
  const target=turn.source;
  const result=await react(ctx,'temporal-shunt',target,guard,async(caster,spell,check,env)=>{
    const {activity,item,cost}=spell,dc=activity.save.dc.value;
    const plan=savePlan(turn.actor,{item,save:{ability:'wis',dc,onSave:'none'}},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    const save=await rollSave(turn.actor,plan,ctx,check);
    check();
    if (!save.success) {
      const info={combat:turn.combat.id,cast:env.newId(),source:caster.source.id,endAt:target.id,
        round:turn.combat.round,rounds:1,noReactions:true,banished:true};
      const [e]=await turn.actor.createEmbeddedDocuments('ActiveEffect',[{name:'时流刹转 · 暂离战场',img:item.img,
        transfer:false,origin:item.uuid,disabled:false,changes:stopMovement(),flags:{[ID]:{spellCondition:info}}}]);
      check();
      if (turn.actor.effects.get(e?.id)!==e || !spellRestriction(turn.actor,turn.combat,'banished')) stale();
    }
    if (cost.level>5) env.warn('时流刹转升环的额外目标请由 GM 核对。触发者已结算。');
    if (attack) {
      await recordAction(ctx,env,caster,{rollMode:'gmroll'},{title:'时流刹转'},
        {rolls:saveRolls(save),hits:[{token:target,row:{save}}]},env.newId());
      return {stopped:!save.success,rolls:[],label:save.success?'时流刹转 · 豁免成功':'时流刹转 · 暂离至下回合开始'};
    }
    return {token:caster.source,level:cost.level,stopped:!save.success,rolls:saveRolls(save),
      label:'时流刹转 · '+save.label+(!save.success?' · 暂离至下回合开始':'')};
  });
  if (!result?.countered) return result;
}

