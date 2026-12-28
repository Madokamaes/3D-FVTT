import { gameRules } from '../combat-rulings.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet,attackCover } from '../basic-attack-rules.js';
import { collisionTest } from '../basic-attack.js';
import { measureAttackDistance } from '../continuous-range.js';
import { activeGM,spellRestriction } from '../combat-resources.js';
import { healActor } from '../combat-impact.js';
import { collisionPoint } from '../spell-volume.js';
import { chooseMetal } from './heated-metal.js';
import { conjuredAttacks,stockRemaining } from './conjured-attacks.js';
import { gazeProfile,gazeSaved,checkGazeTarget } from './eyebite.js';
import { range,target } from './authored-activity.js';

const minute={time:['minute',1],focus:true};
const touch={level:3,school:'nec',kind:'attack',attack:'msak',range:'self',count:1,...minute,
  dice:[[3,6,'necrotic',1]],macro:['[postDamageRoll]ItemMacro','8b799222']};
const enervation={level:5,book:'XGE',school:'nec',range:60,count:1,...minute,save:'dex',dice:[[4,8,'necrotic',1]]};
export const ongoingProfiles={
  eyebite:gazeProfile,
  ...conjuredAttacks,
  'heat-metal':{source:{level:2,school:'trs',range:60,target:'object',count:1,...minute,save:'con',dice:[[2,8,'fire',1]]},
    changes:{target:target()},sustain:'再次灼热装备',sustainBonus:true,metal:true,later:true,visible:true,
    fullDamage:true,statuses:['seared'],effectRounds:1,
    help:'先指定穿戴者，GM 核对金属装备 · 先受全额火焰伤害，留在手中则攻击与检定劣势 · 后续回合附赠动作再灼热'},
  'vampiric-touch':{source:touch,changes:{range:range('touch')},sustain:'再次吸血',drain:true,
    help:'近战法术攻击 · 恢复实际黯蚀伤害的一半 · 专注期间再次使用只花动作'},
  sunbeam:{source:{level:6,school:'evo',target:'',range:'self',...minute,area:['line',60,1,5],
    save:'con',dice:[[6,8,'radiant']],effects:['3dbf4841'],more:[{id:'LmTAIS1VDRFSKrZM',time:null}]},
    statuses:['blinded'],effectRounds:1,sustain:'再次射出阳炎射线',
    help:'60 尺直线 · 亡灵和泥怪体质豁免劣势，失败目盲至施法者下回合 · 光照由 GM 处理'},
  'call-lightning':{source:{level:3,school:'con',range:120,area:['cylinder',60,1,null,5],target:'',
    save:'dex',time:['minute',10],focus:true,dice:[[3,10,'lightning',1]],more:[
      {id:'dnd5eactivity200',kind:'damage',dice:[[4,10,'',1]]}]},
    changes:{target:target('',0,{type:'sphere',size:'5',units:'ft',count:'1'})},
    sustain:'再次引雷',visiblePoint:true,storm:true,
    help:'雷云固定于初始正上方 · 点击云下可见落点，5 尺内豁免 · 既有暴雨由 GM 核准'},
  'mordenkainens-sword':{source:{level:7,school:'evo',kind:'attack',range:60,attack:'rsak',count:1,...minute,
    dice:[[3,10,'force']]},changes:{'attack.type.value':'melee'},sustain:'移动秘法剑并攻击',sustainBonus:true,projected:true,
    decision:'旧卡误填远程攻击。按正文召唤至 60 尺内，并对剑周围 5 尺内一名生物进行近战法术攻击。后续附赠动作可移动 20 尺再攻。'},
  enervation:{source:{...enervation,more:[{id:'dnd5eactivity000',kind:'damage'}]},alternate:{
    ...enervation,effects:['d08749ad'],macro:touch.macro,more:[{id:'tQNWZvNjROa3NT5n',kind:'damage',effects:[],slot:false}]},
    sustain:'继续汲取生命',tether:true,drain:true,visible:true,
    decision:'旧卡将豁免成功写成伤害减半。按正文成功只受 2d8 黯蚀，失败后维持连结。后续每回合须用动作继续，不能换人。'}
};

// Continuation is a distinct use of a paid effect. A copied flag, id, or a
// relogged GM without the original document references cannot grant it.
const issued=new WeakMap();
const stale=()=>{throw Error('持续法术的来源、位置或期限已改变，请 GM 核对原专注');};
const tag=e=>e?.flags?.[ID]?.concentration??e?.flags?.[ID]?.spellCondition;
const same=(p,q)=>['x','y','elevation'].every(k=>Number.isFinite(p?.[k]) && p[k]===q?.[k]);
export function focusMetadata(spell) {
  if (!spell.sustain) return {};
  return {sustain:spell.id,spellItem:spell.item.id,activity:spell.activity.id,level:spell.cost.level,
    ...(spell.stock?{remaining:spell.stock}:{}),
    ...(spell.cloud?{cloud:spell.cloud}:{}),...(spell.storm?{storm:true}:{}),
    ...(spell.transmute?{transmute:spell.transmute}:{}),...(spell.tether?{tether:true}:{})};
}

function verify(ctx,turn,a,e) {
  if (!a) stale();
  const m=tag(e),id=a.item.system.identifier,r=issued.get(e);
  if (!m || !m.cast || !turn.combat.started || turn.combat!==ctx.game.combat ||
      m.combat!==turn.combat.id || m.source!==turn.source.id || e.parent!==turn.actor ||
      turn.actor.effects.get(e.id)!==e || (ongoingProfiles[id]?.detached ?
        !m.starlight || e.origin!==a.item.uuid : !turn.actor.concentration?.effects?.has(e)) ||
      turn.actor.items.get(a.item.id)!==a.item || a.item.system.activities.get(a.id)!==a ||
      m.sustain!==id || m.spellItem!==a.item.id ||
      (id==='eyebite'?!a.item.system.activities.has(m.activity):m.activity!==a.id) || e.disabled || e.isSuppressed ||
      !Number.isInteger(m.level) || m.level<a.item.system.level || m.level>9 ||
      !(turn.combat.round>=m.round && turn.combat.round<m.round+m.rounds)) stale();
  if (activeGM(ctx.game) && (!r || r.gm!==ctx.game.user || r.combat!==turn.combat || r.scene!==turn.scene ||
      r.token!==turn.source || ctx.canvas.tokens.get(turn.source.id)!==turn.source || r.actor!==turn.actor ||
      r.item!==a.item || r.version!==a.item._stats?.modifiedTime || r.revision!==e._stats?.modifiedTime ||
      r.origin!==e.origin || r.data!==JSON.stringify(m))) stale();
  return r;
}
export function sustainCost(ctx,turn,a,requested,getCost) {
  const rule=ongoingProfiles[a.item.system.identifier];
  const pool=rule?.detached?turn.actor.effects.values():turn.actor.concentration?.effects??[];
  const focus=[...pool].find(e=>tag(e)?.spellItem===a.item.id);
  const continuing=typeof requested==='string' && requested.startsWith('focus/');
  if (!focus || !rule?.sustain) {
    if (continuing) stale();
    return getCost(requested);
  }
  if (requested!=null && !continuing) return getCost(requested);
  const selection='focus/'+focus.id;
  if (continuing && requested!==selection) stale();
  try {verify(ctx,turn,a,focus);} catch (err) {
    if (continuing) throw err;
    return getCost();
  }
  const m=tag(focus);
  if (rule.later && m.round===turn.combat.round) {
    if (continuing) throw Error('要到下一回合才能继续使用此效果');
    return getCost();
  }
  let slots=[];
  try {slots=getCost().slots;} catch {} // The original slot may have been the last one.
  const choice={selection,label:rule.sustain+(rule.stock?' · 余 '+m.remaining+' 枚':''),level:m.level,continued:true};
  return {...choice,focus,slot:'',base:a.item.system.level,slots:[choice,...slots]};
}

export function sustainSpell(ctx,turn,spell,options) {
  const rule=ongoingProfiles[spell.id];
  if (!rule?.sustain) return;
  const unit=feet(turn.scene.grid.units),focus=spell.cost.focus;
  Object.assign(spell,{sustain:rule.sustain,tether:!!rule.tether,projected:!!rule.projected,metal:!!rule.metal});
  if (rule.stock) {
    const max=stockRemaining(spell,rule);
    spell.stock=focus?tag(focus)?.remaining:max;
    if (!Number.isSafeInteger(spell.stock) || spell.stock<1 || spell.stock>max) stale();
    if (spell.centers) spell.centers={...spell.centers,limit:Math.min(spell.centers.limit,spell.stock)};
    if (rule.detached && !focus && spellRestriction(turn.actor,turn.combat,'starlight'))
      throw Error('已有环绕星光，请先用尽或结束原效果');
  }
  if (rule.projected) {
    if (spell.scaled.actionType!=='msak') stale();
    spell.travel=rule.travel??20;
    if (rule.travel) spell.sharedAnchor=true;
    if (rule.allocation?.shots) spell.crossBarrier=true;
    spell.shape={...spell.shape,range:spell.shape.range+5/unit};
  }
  if (!focus) return;
  if (options?.meta || options?.hex || options?.repel) throw Error('继续使用已有法术不能再次选择超魔');
  const proof=verify(ctx,turn,spell.activity,focus),m=tag(focus);
  Object.assign(spell,{continuation:true,replace:null,concentration:false,bonus:!!rule.sustainBonus,cardDecision:null,
    payment:{item:{type:'feat'},activation:{type:rule.sustainBonus?'bonus':'action'}},
    transmute:m.transmute,storm:!!m.storm,cloud:m.cloud,subtle:true,sculpt:null});
  if (rule.tether) {spell.save=null;spell.shape={...spell.shape,range:proof?.range??spell.shape.range};}
  if (rule.projected) {
    spell.weaponPoint=proof?.point??m.point;
    if (!same(spell.weaponPoint,spell.weaponPoint)) stale();
  }
}
export function rememberCast(ctx,cast,rows) {
  const {turn,spell,focus}=cast;
  if (!spell.sustain || !focus || turn.actor.effects.get(focus.id)!==focus) return;
  const row=rows[0];
  const r={gm:ctx.game.user,combat:turn.combat,scene:turn.scene,actor:turn.actor,token:turn.source,
    item:spell.item,version:spell.item._stats?.modifiedTime,revision:focus._stats?.modifiedTime,origin:focus.origin,
    data:JSON.stringify(tag(focus)),target:row?.entry.token,victim:row?.entry.actor,
    point:cast.weaponAnchor,metal:cast.metal,round:turn.combat.round,range:spell.shape.range};
  issued.set(focus,r);
  verify(ctx,turn,turn.actor.items.get(spell.item.id)?.system.activities.get(spell.activity.id),focus);
}
export async function refreshSustain(ctx,cast,rows,guard) {
  const {turn,spell}=cast;
  if (!spell.sustain) return;
  const rule=ongoingProfiles[spell.id];
  const focus=spell.cost.focus??cast.focus??(rule.detached?
    [...turn.actor.effects.values()].find(e=>tag(e)?.cast===cast.id && tag(e)?.starlight):null);
  if (!focus || turn.actor.effects.get(focus.id)!==focus) return;
  if (spell.id==='eyebite') for (const row of rows) if (row.save?.success) gazeSaved(focus,row.entry.actor);
  if (rule.stock) {
    const n=rule.detached?Number(!!spell.continuation):1+(cast.plan.centers?.length??0);
    const remaining=spell.stock-n;
    if (tag(focus).remaining!==spell.stock || n<0 || n>2 || remaining<0) stale();
    guard();
    if (remaining===0) {
      if (rule.detached) await turn.actor.deleteEmbeddedDocuments('ActiveEffect',[focus.id]);
      else await turn.actor.endConcentration(focus.id);
      guard();
      if (turn.actor.effects.has(focus.id)) stale();
    } else if (n) {
      const key=rule.detached?'spellCondition':'concentration';
      await focus.update({['flags.'+ID+'.'+key+'.remaining']:remaining});
      guard();
      if (tag(focus).remaining!==remaining) stale();
    }
    if (rows[0]) (rows[0].notes??=[]).push('余 '+remaining+' 枚');
    if (!remaining) return;
  }
  if (spell.tether && (rows.length!==1 || rows[0].save?.success || rows[0].entry.actor.statuses.has('dead')) ||
      spell.projected && !cast.weaponAnchor) {guard();await turn.actor.endConcentration(focus.id);return;}
  if (spell.projected) {
    guard();
    await focus.update({['flags.'+ID+'.concentration.point']:{...cast.weaponAnchor}});
    if (!same(cast.weaponAnchor,tag(focus).point)) stale();
  }
  rememberCast(ctx,{...cast,focus},rows);
}
export function sustainTarget(ctx,turn,spell,token) {
  if (!spell.continuation || !activeGM(ctx.game)) return;
  const r=verify(ctx,turn,spell.activity,spell.cost.focus);
  if (spell.id==='eyebite') return checkGazeTarget(spell,token);
  if (r.target!==token || r.victim!==token.document.actor) throw Error('只能继续作用于原受术者');
}
export async function expireTethers(ctx,combat,guard,other,endRound,except) {
  for (const t of other?[other]:ctx.canvas.tokens.placeables) for (const e of t.document.actor?.concentration?.effects??[]) {
    const m=tag(e),r=issued.get(e);
    if (except===e || !m?.tether || !r || r.token!==t || m.combat!==combat.id || r.combat!==combat) continue;
    const a=r.item.system.activities.get(m.activity);
    if (combat.round>=m.round+m.rounds || endRound!=null) continue;
    verify(ctx,{actor:r.actor,combat,source:t,scene:r.scene},a,e);
    const gap=ctx.canvas.tokens.get(r.target.id)===r.target && measureAttackDistance({actionType:'rsak'},t,r.target,r.scene);
    if (other || !gap || gap.distance>r.range+1e-6 || attackCover(gap,r.scene.grid,collisionTest(ctx))===Infinity ||
        r.victim!==r.target.document.actor || r.victim.statuses.has('dead')) {
      guard();await r.actor.endConcentration(e.id);
    }
  }
}

export function lightningPoint(plan,center,point) {
  const {spell,grid}=plan,unit=feet(grid.units);
  const cloud=spell.cloud??{x:center.x,y:center.y,elevation:center.elevation+100/unit};
  const over={x:point.x,y:point.y,elevation:cloud.elevation};
  if (!same(cloud,cloud) || Math.hypot(point.x-cloud.x,point.y-cloud.y)/grid.size*grid.distance*unit>60.0001 ||
      point.elevation>=cloud.elevation || !spell.continuation && plan.collision(collisionPoint(center),collisionPoint(cloud)) ||
      plan.collision(collisionPoint(over),collisionPoint(point))) throw Error('请在原雷云正下方 60 尺内选择无遮挡的落雷点');
  plan.spell={...spell,cloud};
}
export async function prepareSustain(ctx,cast) {
  const {spell}=cast;
  if (spell.metal) {
    const prior=spell.continuation?verify(ctx,cast.turn,spell.activity,spell.cost.focus).metal:null;
    if (spell.continuation && !prior) stale();
    return chooseMetal(ctx,cast,prior);
  }
  if (!ongoingProfiles[spell.id]?.storm || spell.continuation) return;
  if (gameRules(ctx)) {
    cast.storm=cast.turn.scene.flags?.[ID]?.combat?.storm===true;
    return;
  }
  const weather=await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
    window:{title:'召雷术 · GM 确认雷云'},rejectClose:false,
    content:'<p>请确认头顶 100 尺可见，足够容纳半径 60 尺、高 10 尺的雷云，或已有可控制的暴风雨。落雷只影响 5 尺内的生物。</p>',
    buttons:[['clear','形成雷云'],['storm','已有暴风雨，增加 1d10'],['cancel','取消，不扣费']].map(([action,label])=>({action,label,callback:()=>action}))});
  if (!['clear','storm'].includes(weather)) throw Error('未确认雷云，未扣费');
  cast.storm=weather==='storm';
}
export function stormDamage(cast) {
  if (cast.storm) cast.spell.storm=true;
  if (!cast.spell.storm) return;
  const roll=cast.damageConfig?.rolls;
  if (roll?.length!==1 || !Array.isArray(roll[0].parts)) stale();
  roll[0].parts.push('1d10');
}
export async function drainLife(ctx,cast,row,hooks,guard) {
  const {actor,combat}=cast.turn;
  if (!ongoingProfiles[cast.spell.id]?.drain || !row.amount || actor.statuses.has('dead') ||
      spellRestriction(actor,combat,'noHealing')) return;
  if (!row.calculated?.length) throw Error('未确认黯蚀伤害明细，吸血量请 GM 核对');
  const necrotic=row.calculated.filter(d=>d.type==='necrotic').reduce((n,d)=>n+Math.max(0,d.value),0);
  const gain=Math.floor(Math.min(necrotic,row.amount)/2);
  if (!gain) return;
  const heal=await healActor(actor,gain,'healing',hooks,guard);
  (row.notes??=[]).push('汲取生命 +'+heal.amount);
}
