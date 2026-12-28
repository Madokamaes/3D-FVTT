import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { ATTACK_MODULE as ID, weaponChoices, dropWeapon } from './combat-loadout.js';
import { gameRules } from './combat-rulings.js';
import { addTechnique, enabledOnTurn, featurePool, grantTrait, levelOf, spendPool } from './class-features.js';
import { combatRoll } from './combat-impact.js';
import { monkDie } from './class-martial.js';
import { fightingStyle } from './class-fighting-styles.js';
import { monkWeapon, planSeries, unarmedStrike } from './combat-series.js';
import { hasteAttack, spellRestriction } from './combat-resources.js';
import { sees } from './class-defense.js';
import { beaconHeal } from './class-beacon.js';
import { classTempHP, saveRolls } from './class-inspiration.js';
import { rollSave, savePlan } from './spell-saves.js';
import { prone } from './combat-tactics.js';

const phb='Compendium.dnd5e_classpack.class-abilityphb.Item.';
const tce='Compendium.dnd5e_classpack.extra-ability.Item.';
const superiority='etA1oLtnnD27jna2', ki='2N9lOBZ0UerzDM55', die='@scale.battle-master.superiority-die';
const maneuvers=[
  ['trip','摔绊攻击','Z9VTY08dEKHN6NSG','str','iOeNo0MQhv5b1aSs','5f657c08'],
  ['push','推撞攻击','QWzpd3YeD8yzm0uQ','str'],
  ['menace','恐吓攻击','3mh8JDnSHd0C80FD','wis','2rxOgAWHlg9OYgii','229cf7a7'],
  ['goad','挑衅攻击','o0drZbre70mQZJyw','wis','qJTL6Jiqtare01BZ','d08749ad'],
  ['distract','扰乱打击','ICU4UM2zkjZKgF8R',null,'UQ9oWSZ1333HkDcN','d08749ad'],
  ['disarm','缴械攻击','7Bxg3jMMKStcDwEg','str'],
  ['precision','精准攻击','hjCX6CUshgacy9eU'],
  ['rally','重整旗鼓','CdZjITokyfYmKkfh'],
  ['parry','格挡','YWPe5vOpsEEhdAET',null,'gcrqxTmgytxvRBak','477f6720']
];
const quiet=game=>!legacyActive(game) && !game?.modules?.get('dae')?.active;
const note=(r,text)=>(r.notes??=[]).push(text);
const identity=(i,pack,id)=>{
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return ref?ref===pack+id:i?.id===id;
};
function card(actor,pack,id,requirements,identifier='',subtype='') {
  const found=[...actor.items.values()].filter(i=>i.type==='feat' && identity(i,pack,id));
  if (found.length!==1) return;
  const [i]=found,{system:s,flags:f}=i;
  if (i.actor!==actor || !i.uuid || i.canUse===false || actor.items.get(i.id)!==i || !i.effects?.get ||
      !s.activities?.get || !s.uses || s.uses.autoDestroy || id!==superiority && s.uses.max ||
      s.type?.value!=='class' || (s.type.subtype??'')!==subtype || (s.identifier??'')!==identifier ||
      s.requirements!==requirements || s.source?.rules!=='2014' || s.source.revision!==1 ||
      s.source.custom!==(pack===phb?'PHB':'TCE') || f?.[ID]?.combat?.require!=null || isScripted(i) ||
      f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
      ['itemCondition','otherCondition','reactionCondition','effectCondition'].some(k=>f?.['midi-qol']?.[k])) return;
  return i;
}
function compatible(i,a,parry) {
  const raw=a._source??i._source?.system?.activities?.[a.id]??a;
  if (a.actor!==i.actor || a.item!==i || a.isRider || a.dependentOrigin || a.getLinkedActivity?.() ||
      a.visible===false || a.canUse===false || a.requiresConcentration || a.uses?.max || a.uses?.autoDestroy ||
      a.requiresSpellSlot && a.consumption?.spellSlot || a.consumption?.scaling?.allowed ||
      a.range?.value || a.duration?.value || a.target?.affects?.count || a.target?.template?.type ||
      raw.effectConditionText || raw.isOverTimeFlag) return false;
  if (!parry) return !isScripted(i,a);
  const predicate="reaction == 'isHit' && item.actionType?.includes('m') ";
  // The old reaction's exact inactive predicate is replaced by the GM hit
  // event. Neither predicates nor ActiveEffect changes are ever executed.
  return raw.useConditionText===predicate && (!a.useConditionText || a.useConditionText===predicate) &&
    !isScripted(i,{macroData:a.macroData,midiProperties:a.midiProperties,otherActivityId:a.otherActivityId,
      _source:{...raw,useConditionText:''}});
}
function effectOK(i,a,eid,tag) {
  if (!eid) return !i.effects.size && !a.effects?.length;
  const e=i.effects.get(eid);
  return e && i.effects.size===1 && a.effects?.length===1 && a.effects[0]._id===eid && !a.effects[0].onSave &&
    !e.transfer && !e.disabled && !isScripted(e) && !e.flags?.dae?.macro?.command &&
    !e.flags?.dae?.enableCondition && !e.flags?.dae?.disableCondition && !e.flags?.ActiveAuras?.isAura &&
    !e.flags?.ActiveAuras?.customCheck && !e.changes?.some(c=>/macro|script/i.test(c.key)) &&
    inertTag(JSON.stringify([[...e.statuses??[]],[...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)])]))===tag;
}
function custom(p,formula,type) {
  return p?.custom?.enabled && p.custom.formula===formula && !p.bonus && !p.number && !p.denomination &&
    !p.scaling?.formula && !p.scaling?.number && (!p.scaling?.mode || p.scaling.mode==='whole') &&
    (type?p.types?.size===1 && p.types.has(type):p.types?.size===0);
}
function activity(i,type,{price='special',n=1,condition='',range='',target='',duration='',roll='',link,
  parry,eid,tag}={}) {
  const a=i?.system.activities.get('dnd5eactivity000');
  if (!a || i.system.activities.size!==1 || a.type!==type || !compatible(i,a,parry) ||
      a.activation?.type!==price || (a.activation.value??1)!==n || (a.activation.condition??'')!==condition ||
      (a.range?.units??'')!==range || (a.target?.affects?.type??'')!==target ||
      (a.duration?.units??'')!==duration || (a.roll?.formula??'')!==roll ||
      !effectOK(i,a,eid,tag) || type!=='heal' && a.healing?.custom?.enabled ||
      !['damage','save'].includes(type) && a.damage?.parts?.length) return;
  const costs=a.consumption?.targets??[], c=costs[0];
  if (link ? costs.length!==1 || c.type!=='itemUses' || c.optional || c.value!=='1' ||
    c.scaling?.mode || c.scaling?.formula || !link.includes(c.target) : costs.length) return;
  return a;
}
function master(actor,game,recover=false) {
  const level=levelOf(actor,'fighter'), sub=actor.classes?.fighter?.subclass?.system?.identifier;
  // Superior Technique supplies its own die and one learned maneuver.
  // Never turn an exhausted or malformed Battle Master pool into this
  // separate grant, or infer a choice between several competing pools.
  if (!recover && level && sub!=='battle-master' && quiet(game)) {
    const style=fightingStyle(actor,'superior',game);
    if (style) {
      const feats=[...actor.items.values()].filter(i=>i.type==='feat');
      if (feats.filter(i=>i.system.type?.subtype==='maneuver').length===1 &&
          !feats.some(i=>identity(i,phb,'SU3RYIYcwg1MmRGV') || identity(i,phb,superiority) ||
            i.system.identifier==='superiority-dice')) {
        try {return {pool:featurePool(actor,[],1,style),sides:6};}
        catch {return;}
      }
    }
  }
  if (level<3 || sub && sub!=='battle-master' || !quiet(game)) return;
  const passive=(id,min)=>{
    const i=level>=min && card(actor,phb,id,'战斗大师等级 '+min);
    return i && !i.effects.size && !i.system.activities.size;
  };
  if (!passive('SU3RYIYcwg1MmRGV',3)) return;
  const i=card(actor,phb,superiority,'','superiority-dice'), uses=i?.system.uses;
  if (uses?.max!==Math.floor((level+1)/8)+4 || uses.recovery?.length!==1 || uses.recovery[0].period!=='sr' ||
    uses.recovery[0].type!=='recoverAll' || uses.recovery[0].formula ||
    !activity(i,'utility',{n:0,roll:die,link:['',i.id]})) return;
  if (recover) return uses.value===0 && uses.spent===uses.max && passive('XhIrfJzwfR4ldXHy',15) && i;
  try {
    const pool=featurePool(actor,['superiority-dice']);
    if (pool.item===i && !pool.activity) return {pool,sides:passive('MNPSY97vJ2u3g4PT',10)?level>=18?12:10:8};
  } catch { /* ambiguous, empty or unavailable pool */ }
}
// Called during the native initiative-recovery hook. Only append to its
// pending update if it has not already handled or removed this same item.
export function recoverSuperiority(actor,game,results) {
  const item=master(actor,game,true);
  if (!item || item.dependentOrigin?.active===false || results.delete?.includes(item.id) ||
      results.item.some(u=>u._id===item.id)) return;
  results.item.push({_id:item.id,system:{uses:{spent:item.system.uses.max-1}}});
}
function maneuver(actor,base,[key,title,id,ability,eid,tag]) {
  if (!base) return;
  const item=card(actor,phb,id,'战斗大师等级 3，卓越技巧，战技专家','','maneuver');
  const rally=key==='rally', parry=key==='parry', rescue=key==='precision', hit=!!ability || key==='distract';
  const a=activity(item,ability?'save':hit?'damage':rally?'heal':'utility',{
    price:rally?'bonus':'special',condition:hit?'武器攻击命中敌人时':'',range:'self',duration:'inst',
    target:parry?'self':'',roll:rescue?die:'',link:[phb+superiority,base.pool.item.id],parry,eid,tag
  });
  if (!a || hit && (a.damage?.parts?.length!==1 || !custom(a.damage.parts[0],die)) ||
      rally && !custom(a.healing,die+' + @abilities.cha.mod','temphp')) return;
  const {abilities,attributes}=actor.system;
  const dc=8+attributes.prof+Math.max(abilities?.str?.mod,abilities?.dex?.mod);
  if (ability && (!Number.isInteger(dc) || a.damage.onSave!=='full' || a.save?.ability?.size!==1 ||
      !a.save.ability.has(ability) || a.save.dc?.calculation!=='str' || a.save.dc.formula)) return;
  return {kind:'maneuver',id:'maneuver/'+key,item,key,title,dc,ability,rescue,...base};
}
function getMove(turn,game,key) {
  return maneuver(turn.actor,master(turn.actor,game),maneuvers.find(m=>m[0]===key));
}
export const parryOffer=(turn,game)=>getMove(turn,game,'parry');

function monk(turn,game,key) {
  const {actor}=turn, level=levelOf(actor,'monk');
  const aim=key==='focused-aim', heal=key==='quickened-healing', min=aim?5:heal?4:3;
  if (level<min || !quiet(game)) return;
  const item=card(actor,tce,aim?'1E19Tn2jHof6kqSZ':heal?'8JJgEqQGD4xj4to4':'ECu6x73eCp8IKGq7',
    '武僧等级 '+min,key,aim?'ki':'');
  if (!item) return;
  if (!heal && !aim) return activity(item,'utility',{price:'bonus',condition:'在你的回合中执行动作时花费了1点或更多的气。'}) && {item};
  let pool;
  // The historical healing link points at the right pool but declares only
  // one use. The exact 2-point activation below is required and paid once.
  try {pool=featurePool(actor,['ki'],heal?2:1);} catch {return;}
  if (pool.activity || pool.item.system.source?.rules!=='2014' || pool.before+pool.spent!==level) return;
  const link=[phb+ki,pool.item.id];
  const a=aim?activity(item,'utility',{condition:'攻击检定未命中',n:0,roll:'+ 2',link}):
    activity(item,'heal',{price:'action',condition:'2点气。',range:'self',target:'self',link});
  if (a && (!heal || custom(a.healing,'1@scale.monk.die + @prof','healing'))) return {item,pool};
}
function riders(turn,game) {
  const {actor}=turn, base=master(actor,game), picks=[];
  if (base) for (const m of maneuvers) {
    if (['rally','parry'].includes(m[0])) continue;
    const r=maneuver(actor,base,m);
    if (r) picks.push(r);
  }
  const aim=monk(turn,game,'focused-aim');
  if (aim) for (let n=1;n<=Math.min(3,aim.pool.before);n++) picks.push({
    kind:'focus',id:'focus/'+n,title:'凝神聚气',item:aim.item,rescue:true,pool:{...aim.pool,cost:n}
  });
  return picks;
}
export const battleChoices=(turn,game)=>riders(turn,game).map(r=>[r.id,r.title+' · '+(r.kind==='focus'?
  '可补中时 '+r.pool.cost+' 气 +'+r.pool.cost*2:(r.rescue?'未中可补时 +':'命中附伤 +')+'1d'+r.sides)]);
export function battlePlan(ctx,turn,weapon,id) {
  const r=riders(turn,ctx.game).find(r=>r.id===id);
  if (!r || weapon.fragment || weapon.conjured || weapon.item?.actor!==turn.actor ||
      !(weapon.item.type==='weapon' || unarmedStrike(weapon))) throw Error('战技、武器或可用资源已变化');
  return r;
}
async function pay(ctx,current,check) {
  const {turn,weapon,rider}=current, live=battlePlan(ctx,turn,weapon,rider.id);
  if (live.item!==rider.item || live.pool.item!==rider.pool.item || live.sides!==rider.sides ||
      live.ability && live.dc!==rider.dc) throw Error('战技来源已变化');
  await spendPool(turn.actor,rider.pool,check);
}
export async function payManeuver(ctx,current,check) {
  if (!current.rider.rescue) await pay(ctx,current,check);
}
export async function rescueManeuver(ctx,current,result,ac,check) {
  const r=current.rider, before=result.attackTotal??result.attack.total;
  if (!r?.rescue || result.hit || result.attack.d20?.total===1 || result.attack.isFumble ||
      before>=ac || before+(r.sides??r.pool.cost*2)<ac) return false;
  await pay(ctx,current,check);
  const roll=r.sides && await combatRoll(ctx,'1d'+r.sides);
  check();
  if (roll) result.rolls.push(roll);
  const n=roll?.total??r.pool.cost*2;
  result.attackTotal=before+n;
  result.hit=result.attackTotal>=ac;
  if (r.kind==='focus') r.kiPaid=true;
  note(result,r.title+' +'+n);
  return true;
}
export function rememberKi({turn,weapon,rider},result) {
  if (!(rider?.kiPaid || rider?.kind==='stun' && rider.payment) || weapon.offhand || weapon.hew ||
      turn.record?.sequence?.length || turn.current.id!==turn.combat.combatant?.id || hasteAttack(turn,weapon)) return;
  const p=result.payment??={};
  p.techniques=[...new Set([...(p.techniques??addTechnique(turn)),'ki-action'])];
}
export async function maneuverHit(ctx,current,result,guard,push) {
  const {turn,target,rider:r}=current, actor=target.document.actor;
  if (r.rescue || !(actor.system.attributes.hp.value>0) || result.amount==null) return;
  const {item,dc,ability,key,title}=r;
  if (['trip','push'].includes(key) && !['tiny','sm','med','lg'].includes(actor.system.traits?.size)) {
    note(result,'体型不符或未知，仅附加伤害');return;
  }
  const statuses=key==='menace'?['frightened']:key==='trip'?['prone']:[];
  if (ability) {
    const plan=savePlan(actor,{item,statuses:statuses.map(status=>({status})),save:{ability,dc,onSave:'none'}},
      0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    const save=await rollSave(actor,plan,ctx,guard);
    result.rolls.push(...saveRolls(save));note(result,title+' · '+save.label);
    if (save.success) return;
  }
  if (key==='trip') note(result,await prone(actor,guard));
  else if (key==='push') note(result,await push());
  else if (key==='disarm') note(result,!gameRules(ctx)?'请 GM 确认手持物并裁定掉落':
    await dropWeapon(actor,guard)?'缴械成功 · 武器已卸下，保留在物品栏':'没有可缴械的手持武器');
  else if (!await grantTrait(turn,actor,'battle-'+key,title,{item,statuses,end:key!=='distract'},guard))
    note(result,'免疫'+title);
}

export function battleActions(ctx,turn) {
  const {actor}=turn, list=[], rally=getMove(turn,ctx.game,'rally');
  if (rally && Number.isInteger(actor.system.abilities?.cha?.mod)) list.push({key:'battle-rally',battle:rally,
    item:rally.item,title:rally.title,price:'bonus',target:'ally',disabled:turn.bonus?'附赠动作已用':'',
    detail:'一名能看见你的盟友获得 1d'+rally.sides+' + 魅力调整值的临时生命'});
  const heal=monk(turn,ctx.game,'quickened-healing'), hp=actor.system.attributes.hp;
  if (heal && Number.isInteger(actor.system.attributes.prof)) list.push({key:'quickened-healing',battle:heal,
    item:heal.item,title:'加速愈合',price:'action',target:'self',detail:'2 气 · 武艺骰 + 熟练加值',
    disabled:turn.action?'动作已用':hp.value>=(hp.effectiveMax??hp.max) ||
      spellRestriction(actor,turn.combat,'noHealing')?'没有可恢复的生命':''});
  if (enabledOnTurn(turn,'ki-action') && !turn.bonus && !turn.record?.sequence?.length) {
    const strike=monk(turn,ctx.game,'ki-fueled-attack');
    if (strike) {
      const choices=weaponChoices(actor).filter(w=>!w.offhand && !w.manual && !w.arrow &&
        (unarmedStrike(w) || monkWeapon(w.item,false)));
      if (choices.length) list.push({key:'ki-fueled-attack',battle:strike,item:strike.item,title:'驭气以击',
        price:'bonus',target:'self',choices,count:1,detail:'使用武僧武器或徒手攻击一次'});
    }
  }
  return list;
}
export function planBattle(ctx,turn,action,request,target,user) {
  const {actor}=turn, {battle,key}=action, recipient=target.document.actor;
  const patch=action.price==='bonus'?{bonus:true}:{action:'other',techniques:addTechnique(turn,'ki-action')};
  if (key==='ki-fueled-attack') planSeries(turn,user,action,request,patch,ctx.game);
  const rally=key==='battle-rally';
  if (rally && (target===turn.source || actor===recipient || !sees(ctx,{...turn,source:target,actor:recipient},turn.source)))
    throw Error('请选择能看到你的另一名盟友');
  return {action,target,patch,async run(env,guard) {
    if (!battle.pool) return {rolls:[],hits:[{token:target,row:{effects:[action.title]}}]};
    await spendPool(actor,battle.pool,guard);
    const sides=rally?battle.sides:monkDie(levelOf(actor,'monk'),false);
    const mod=rally?actor.system.abilities.cha.mod:actor.system.attributes.prof;
    const roll=await combatRoll(ctx,'1d'+sides+(mod<0?'':'+')+mod,rally?'temphp':'healing');
    const points=Math.max(0,roll.total);
    const row=rally?await classTempHP(recipient,points,env.hooks,guard):
      await beaconHeal(ctx,recipient,[roll],points,env.hooks,guard);
    return {rolls:[roll],hits:[{token:target,row}]};
  }};
}
