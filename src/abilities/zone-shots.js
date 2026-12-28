import { cleanActivity,dice,target as creature,range } from './authored-activity.js';
import { ATTACK_MODULE as ID,poseStamp } from '../basic-attack.js';
import { feet } from '../basic-attack-rules.js';
import { recordFor } from '../combat-resources.js';
import { pointDistance } from '../continuous-range.js';
import { spellBody,bodyCenter } from '../spell-volume.js';
import { excludingGlobes,globeBlocks,planeOf,spellSuppressed } from '../spell-barriers.js';
import { endFocus,prepareSpellDamage } from '../spell-damage.js';
import { directResults } from '../class-spell-results.js';
import { conditionData } from '../spell-effects.js';
import { confirmSpells } from '../spell-results.js';
import { planSpellAttack,contactFor,targetingContext } from '../spell-targets.js';
import { visibleSpirit } from './mobile-zones.js';

export const zoneShots=new Map([
  ['storm-sphere',{bonus:true,title:'暴风法球 · 闪电',detail:'球心 60 尺内 · 球内目标具有攻击优势'}],
  ['wrath-of-nature',{bonus:true,title:'自然之怒 · 投石',detail:'从区域中心投向范围内可见敌人 · 命中后力量豁免或倒地'}],
  ['wall-of-light',{title:'光墙 · 发射光束',detail:'墙面 60 尺内可见敌人 · 无论命中与否从末端缩短 10 尺'}]
]);

export function shotChoice(turn,zone) {
  const {spell,rule,origin}=zone,grid=turn.scene.grid;
  return {key:'shoot-'+spell.id,title:rule.title,price:rule.bonus?'bonus':'action',target:'enemy',
    range:60+(spell.shape.size+pointDistance(spellBody(turn.source,grid),origin,grid))*feet(grid.units),
    disabled:rule.bonus?(turn.bonus?'附赠动作已用':''):(turn.action?'主动作已用':''),detail:rule.detail};
}

// Launch from the nearest point on the vertical wall's centre plane or
// from the exact centre of the sphere. Never accept a client-supplied ray.
function beamOrigin({volume:v,grid:g,origin:o},body) {
  const axis=Math.cos(v.direction),across=Math.sin(v.direction),mid=bodyCenter(body);
  const along=((body.x-o.x)*axis+(body.y-o.y)*across)/g.size;
  const at=Math.min(v.length/2,Math.max(-v.length/2,along))*g.size;
  return {x:o.x+axis*at,y:o.y+across*at,
    elevation:Math.max(o.elevation,Math.min(o.elevation+v.height*g.distance,mid.elevation))};
}

function shotSpell(ctx,turn,zone,target) {
  const {spell,origin,cast}=zone,{source,scene:{grid}}=turn;
  const plan=targetingContext(ctx,source,spell,origin),body=spellBody(target,grid),storm=spell.id==='storm-sphere';
  const rock=spell.id==='wrath-of-nature';
  if (!storm && !visibleSpirit(ctx,plan,target)) throw Error('区域攻击需要施法者可见的敌人');
  if (rock && !contactFor(plan,body)?.hit) throw Error('请指定自然之怒范围内的敌人');
  if (globeBlocks({globes:excludingGlobes(ctx,source,spell,turn.combat.flags[ID].areas[cast].globeKeys??[])},body))
    throw Error('法术无效结界保护目标');
  const point=storm?origin:rock?{...origin,elevation:origin.elevation+grid.distance*.01}:beamOrigin(plan,body);
  if (spellSuppressed(plan.fields,body) || spellSuppressed(plan.fields,{...point,top:point.elevation}))
    throw Error('反魔法场压制了区域攻击的起点或目标');
  if (pointDistance(point,bodyCenter(body),grid)*feet(grid.units)>60.00001) throw Error('目标距离区域发射点超过 60 尺');
  const scaled=cleanActivity(spell.scaled,{type:'attack',range:range(60),target:creature(),
    attack:{ability:'',bonus:'',flat:false,type:{value:'ranged',classification:'spell'},critical:{threshold:null}},
    'damage.parts':[storm?dice(4,6,'lightning',1):rock?dice(3,8,'bludgeoning'):dice(4,8,'radiant',1)],'damage.critical.bonus':''});
  if (scaled.actionType!=='rsak') throw Error('区域后续攻击的原生类型不符');
  const advantage=storm && !!contactFor(plan,body)?.hit;
  return {...spell,attack:true,save:null,when:{},statuses:[],scaled,continuation:true,
    ...(rock?{hitSave:spell.save,statuses:[{status:'prone'}]}:{}),
    shot:{point,advantage,cast},shape:{kind:'token',range:60/feet(grid.units)}};
}

export function planShot(ctx,turn,target,request,user,lookup) {
  const zone=lookup(), stale=()=>{throw Error('请核对区域位置、专注或攻击目标');};
  if (!zone || (zone.rule.bonus?turn.bonus:turn.action)) stale();
  const {cast,doc}=zone,actor=target.document.actor,plane=planeOf(doc);
  const spell=shotSpell(ctx,turn,zone,target);
  const attack=planSpellAttack(ctx,turn,spell,target,{execute:true,user});
  if (attack.reason) throw Error(attack.reason);
  const damageConfig=prepareSpellDamage(spell,ctx,true),patch=zone.rule.bonus?{bonus:true}:{action:'other'};
  if (spell.hitSave) {
    const [rock]=damageConfig.rolls;
    if (rock?.options?.type!=='bludgeoning' || rock.parts[0]!=='3d8') stale();
    rock.options.properties=[...rock.options.properties??[]].filter(p=>p!=='mgc');
  }
  return {patch,async run(env,guard) {
    const check=()=>{
      guard();
      const ref=turn.combat.flags[ID].areas?.[cast],item=zone.spell.item;
      if (ref?.template!==doc.id || ref.plane!==plane || planeOf(doc)!==plane ||
          turn.scene.templates.get(doc.id)!==doc || turn.actor.items.get(item.id)!==item ||
          (item._stats?.modifiedTime??null)!==ref.revision || ctx.canvas.tokens.get(target.id)!==target ||
          target.document.actor!==actor || poseStamp(turn.source)!==request.actor || poseStamp(target)!==request.position) stale();
    };
    check();
    if (lookup()?.cast!==cast) stale();
    const id=recordFor(turn.combat,turn.current).id,entry={token:target,actor};
    const shot={id,turn,spell,request:{...request,user:user.id},plan:{targets:[entry]},damageConfig,continuation:true};
    if (spell.hitSave) shot.conditions=await conditionData(ctx,spell);
    const {rows:[row]}=await directResults(ctx,shot,[entry],{...env,check,approve:env.approve??confirmSpells});
    if (!row?.complete || row.needsReview) stale();
    Object.assign(patch,shot.riderPayment,env.reactions.counterPayment?.(turn,id));
    if (typeof row.hit==='boolean' && spell.id==='wall-of-light') {
      check();
      const ref=turn.combat.flags[ID].areas[cast];
      const remaining=Math.max(0,ref.span-10);
      if (!remaining) await endFocus(turn.actor,ref.focus);
      else await env.areas.shorten(cast,doc);
      (row.effects??=[]).push('光墙剩余 '+remaining+' 尺');
    }
    return {rolls:[...row.rolls??[],...row.focusRolls??[],row.save?.original,row.save?.roll,row.save?.bonus].filter(Boolean),hits:[{token:target,row}]};
  }};
}
