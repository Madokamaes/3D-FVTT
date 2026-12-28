import { gameRules } from '../combat-rulings.js';
import { feet } from '../basic-attack-rules.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { tokenResources, resourceUpdate, saveResources } from '../combat-resources.js';
import { moveBody, planPush } from '../combat-motion.js';
import { bodyCenter, collisionPoint, spellBody } from '../spell-volume.js';
import { conditionOf, effectsOf } from '../spell-effects.js';
import { concentrating, checkConcentration } from '../spell-damage.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { giggleDirection } from './zone-cycles.js';

// The earthquake checks concentration once when it appears. This is
// independent of the Dex saves on creation and every caster turn end.
export async function shakeFocus(ctx,env,cast,guard) {
  for (const {actor,token} of cast.plan.targets) {
    const focus=concentrating(actor).filter(e=>!e.disabled && !e.isSuppressed);
    if (!focus.length || ctx.canvas.tokens.get(token.id)!==token || token.document.actor!==actor) continue;
    const row={};
    await checkConcentration(ctx,actor,row,guard,focus,cast.spell.save.dc);
    if (row.focus) await env.post({whisper:[ctx.game.user.id],speaker:{scene:cast.turn.scene.id,token:token.id},
      content:'地震术 · '+row.focus,rolls:row.focusRolls??[]});
  }
}

// Rebuild each pulse from the verified card. Never change the stored template
// or the original activity to express a single end-turn or entry effect.
export function pulsePhase({spell,plan},event) {
  const {id,when}=spell;
  if (when.pull && event==='pull') {
    plan.volume={...plan.volume,radius:plan.volume.radius*6};
    spell.damage=false;
    spell.statuses=[];
  } else if (when.pull) {
    spell.escapeDC=spell.save.dc;
    spell.save=null;
  }
  if (when.barrier==='light') {
    spell.save=null;
    spell.statuses=[];
  }
  if (when.dust) {
    const margin=10/feet(plan.grid.units)/plan.grid.distance,v=plan.volume;
    plan.volume={...v,width:v.width+margin,height:v.height+margin,length:v.length+margin};
  }
  if (when.barrier==='ice') {
    plan.breach=true;
    spell.save={...spell.save,ability:'con'};
  }
  if (when.ram) plan.volume={...plan.volume,radius:plan.volume.radius+5/feet(plan.grid.units)/plan.grid.distance};
  if (when.barrier==='fire') {
    spell.save=null;
    if (event==='end') {
      const v=plan.volume,shift=5/feet(plan.grid.units)/plan.grid.distance;
      const origin=[v.origin[0]-shift*Math.sin(v.direction),v.origin[1],v.origin[2]+shift*Math.cos(v.direction)];
      plan.volume={...v,origin,width:v.width+2*shift};
    }
  }
  if (id==='hunger-of-hadar' || id==='dark-star') {
    spell.statuses=[];
    if (id==='hunger-of-hadar' && event==='start') spell.save=null;
  }
}

export function pulseTarget(cast,entry,event) {
  const {id,spell,turn}=cast,{actor}=entry;
  if (event==='surge' && actor.system.traits?.size==='grg') return false;
  if (spell.when.roots && event==='cycle' && entry.side!=='敌方') return false;
  if (spell.when.vortex && entry.token.document.movementAction==='fly') return false;
  if (spell.id==='black-tentacles' && event==='start' && effectsOf(actor).some(e=>{
    const info=conditionOf(e);
    return info?.cast===id && info.combat===turn.combat.id && info.escape===spell.id &&
      info.focus===cast.focus?.id && e.origin===cast.focus?.uuid && e.statuses?.has('restrained') &&
      !e.disabled && !e.isSuppressed;
  })) entry.save=null;
  if (spell.id==='stinking-cloud' && (actor.system.traits?.di?.value?.has('poison') ||
      actor.flags?.[ID]?.combat?.noBreath===true)) return false;
  return true;
}

export function pulseDamage(cast,event) {
  const {spell,damageConfig}=cast;
  if (spell.when.barrier==='ice') {
    const roll=damageConfig?.rolls?.[0],n=spell.cost.level-1;
    if (roll?.options.type!=='cold' || roll.parts[0]!==2*n+'d6') throw Error('冰墙术的寒气骰未确认');
    roll.parts[0]=n+'d6';
  }
  if (event==='detonate') {
    const {turn,id}=cast, c=turn.combat,ref=c.flags[ID].areas[id],first=c.turns.findIndex(t=>t.tokenId===turn.source.id);
    const charge=Math.min(ref.rounds,c.round-ref.round+Number(first<c.turn));
    const roll=damageConfig?.rolls?.[0],base=12+ref.level-7;
    if (!ref.detonated || first<0 || !Number.isInteger(charge) || charge<0 || charge>20 ||
        roll?.options?.type!=='fire' || roll.parts[0]!==base+'d6') throw Error('延迟火球的累积回合或伤害骰未确认');
    roll.parts[0]=(base+charge)+'d6';
  }
  const swap=spell.id==='wall-of-thorns'?['piercing','slashing']:
    spell.id==='hunger-of-hadar' && event==='start'?['acid','cold']:null;
  if (!swap) return;
  const o=damageConfig?.rolls[0]?.options;
  if (damageConfig?.rolls.length!==1 || o?.type!==swap[0]) throw Error('持续区域伤害类型未确认');
  o.type=swap[1];o.types=[swap[1]];
}

export async function afterPulse(ctx,env,cast,event,rows,guard) {
  const {spell,turn,plan}=cast;
  for (const row of rows) {
    if (row.needsReview) continue;
    const {actor,token,body}=row.entry,check=()=>guard(row.entry);
    if (spell.when.radiance && row.save?.success===false) {
      const levels=effectsOf(actor).filter(e=>conditionOf(e)?.exhaustion && !e.disabled && !e.isSuppressed).length;
      if (Math.max(levels,actor.system.attributes.exhaustion??0)>=4) {
        row.gmNote='临时力竭累积，请 GM 核对生命上限、移动能力及死亡。';
        env.areas.flagReview(turn.combat,turn.scene,row.gmNote);
      }
    }
    if ((spell.id==='dark-star' || spell.when.pull) && row.dropped) {
      row.gmNote='目标降至零生命，请 GM 核对解离与非魔法物件。伤害已结算。';
      env.areas.flagReview(turn.combat,turn.scene,row.gmNote);
    }
    if (spell.id==='sleet-storm' && event==='start') {
      const focus=concentrating(actor).filter(e=>!e.disabled && !e.isSuppressed);
      if (focus.length) await checkConcentration(ctx,actor,row,check,focus,spell.save.dc);
    }
    if (row.save?.success!==false || !(actor.system.attributes.hp?.value>0)) continue;
    if (spell.when.giggle) await giggleDirection(ctx,row,check);
    if (spell.id==='stinking-cloud') {
      check();
      const owner=tokenResources(ctx,token);
      if (!owner || owner.current!==turn.combat.combatant || owner.record?.pending)
        throw Error('无法确认臭云术的主动作回执');
      if (!owner.action) await saveResources(owner,resourceUpdate(owner,env.newId(),{action:'other'}));
      (row.effects??=[]).push('臭云术 · 本回合主动作已用');
    }
    const gust=spell.when.barrier==='gust',dust=spell.when.dust,pull=event==='pull';
    if (!gust && !dust && !pull && spell.id!=='maelstrom') continue;
    check();
    const {direction}=plan.volume,g=plan.grid,scale=feet(g.units);
    const axis=gust?{x:Math.cos(direction),y:Math.sin(direction)}:dust?{x:body.x-plan.origin.x,y:body.y-plan.origin.y}:
      {x:plan.origin.x-body.x,y:plan.origin.y-body.y};
    const distance=gust?15:dust?10:Math.min(pull?120:10,Math.hypot(axis.x,axis.y)*g.distance/g.size*scale);
    const end=planPush(ctx,turn.source,token,distance,false,axis);
    let note=gust?'沿风向受阻':'已在中心或受到阻挡';
    if (end && await moveBody(env,token,[end],check)) {
      const moved=Math.hypot(end.x+token.document.width*g.size/2-body.x,end.y+token.document.height*g.size/2-body.y);
      note=(gust || dust?'沿风向击退 ':'拉向中心 ')+Number((moved*g.distance/g.size*scale).toFixed(1))+' 尺';
      env.gravity.queue(token);
    }
    (row.effects??=[]).push(note);
  }
}

// A cloud moving over a stationary token isn't a creature entering it.
// Obstructed paths, a cliff or ambiguous direction need a GM decision.
export async function driftPoint(ctx,{turn,plan,spell},guard) {
  const {grid:g,origin,collision}=plan,center=bodyCenter(spellBody(turn.source,g));
  const {dimensions:d,scene}=ctx.canvas;
  const px=10*g.size/g.distance/feet(g.units);
  const dx=origin.x-center.x,dy=origin.y-center.y;
  const smoke=spell.id==='incendiary-cloud';
  let angle=Math.atan2(dy,dx);
  if (smoke && !gameRules(ctx) && ctx.offlineCombat!==true) {
    const lib=globalThis.foundry?.applications?.api?.DialogV2;
    const next=await lib?.prompt?.({window:{title:'焚云术 · 回合开始移动 10 尺'},rejectClose:false,
      content:'<p>请核对施法者指定的方向。向东为 0°，向南 90°，向西 180°，向北 270°。</p>'+
        '<input name="angle" type="number" min="0" max="360" value="'+Math.round((angle*180/Math.PI+360)%360)+'">',
      ok:{label:'移动',callback:(_,button)=>button.form.elements.angle.valueAsNumber}});
    if (!Number.isFinite(next) || next<0 || next>360) throw Error('焚云术移动方向未确认');
    angle=next*Math.PI/180;
  } else if (Math.hypot(dx,dy)<1e-6) throw Error('无法确认云团移动方向');
  guard();
  const point={x:Math.round(origin.x+px*Math.cos(angle)),y:Math.round(origin.y+px*Math.sin(angle)),elevation:origin.elevation};
  if (point.x<d.sceneX || point.y<d.sceneY || point.x>=d.sceneX+d.sceneWidth || point.y>=d.sceneY+d.sceneHeight ||
    collision(collisionPoint(origin),collisionPoint(point))) throw Error('云团移出场景或被阻挡');
  if (!smoke) {
    const nav=readSurfaceNavigation(scene,d,ctx.geometryCache);
    const frame={sceneX:d.sceneX,sceneY:d.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
    for (let i=1;i<=4;i++) {
      const h=spellFloor(nav,frame,{x:origin.x+(point.x-origin.x)*i/4,y:origin.y+(point.y-origin.y)*i/4,elevation:point.elevation});
      if (!Number.isFinite(h) || Math.abs(h-point.elevation)>.02*g.distance)
        throw Error('死云术途经高差，请 GM 裁决下沉或流动');
    }
  }
  return point;
}
