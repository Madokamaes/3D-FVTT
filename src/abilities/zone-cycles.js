import { gameRules } from '../combat-rulings.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { combatRoll } from '../combat-impact.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { collisionPoint } from '../spell-volume.js';
import { terrainData } from '../spell-zones.js';
import { poseStamp } from '../basic-attack.js';

const stale=()=>{throw Error('轮次、区域或目标已变化，请 GM 复核');};
const painting=new WeakSet();
export function stormUpdate(doc,delta) {
  return painting.has(doc) && (delta['flags.'+ID+'.obscures']===true || delta.flags?.[ID]?.obscures===true) &&
    Object.keys(delta).every(k=>k==='flags' || k==='flags.'+ID+'.obscures');
}
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// The GM makes environment-dependent decisions locally. An action or the
// public combat ledger never carries recipient names, tokens or choices.
export async function chooseBodies(ctx,title,help,targets,limit,guard) {
  if (!targets.length) return [];
  const poses=targets.map(e=>poseStamp(e.token));
  const fields=targets.map(({token:t},i)=>'<label><input type="checkbox" name="target" value="'+i+'">'+
    escape(t.document.name??'人物')+'（'+(i+1)+'）</label>').join('<br>');
  const selected=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title},rejectClose:false,content:'<p>'+help+'</p><div>'+fields+'</div>',
    ok:{label:'按所选目标结算',callback:(_,b)=>Array.from(b.form.querySelectorAll('input[name=target]:checked'),e=>Number(e.value))}});
  guard();
  if (!Array.isArray(selected) || selected.length>limit || new Set(selected).size!==selected.length ||
      !selected.every(i=>Number.isInteger(i) && i>=0 && i<targets.length)) throw Error(title+' · 没有确认有效选择');
  return selected.map(i=>{
    const entry=targets[i];
    guard(entry);
    if (poses[i]!==poseStamp(entry.token) || ctx.canvas.tokens.get(entry.token.id)!==entry.token) stale();
    return entry;
  });
}

async function terrain(ctx,cast,guard,enabled) {
  const {turn:{scene,combat},id,spell}=cast,ref=combat.flags[ID].areas[id];
  if (!!ref.terrain===enabled) return;
  guard();
  const doc=scene.templates.get(ref.template);
  if (!doc || doc.flags[ID]?.volume?.cast!==id) stale();
  if (!enabled) {
    const region=scene.regions.get(ref.terrain),tag=region?.flags?.[ID]?.spellTerrain;
    if (tag?.cast!==id || tag.combat!==combat.id || tag.template!==doc.id) stale();
    await region.delete();
    guard();
    await combat.unsetFlag(ID,'areas.'+id+'.terrain');
    return;
  }
  const data=terrainData(cast,doc.id);
  const [r]=await scene.createEmbeddedDocuments('Region',[data]);
  try {
    guard();
    if (!r?.id || r.flags[ID]?.spellTerrain?.cast!==id || scene.regions.get(r.id)!==r) stale();
    if (spell.when.storm) {
      painting.add(doc);
      try {await doc.update({['flags.'+ID+'.obscures']:true});}
      finally {painting.delete(doc);}
      if (!doc.flags[ID]?.obscures) stale();
    }
    guard();
    await combat.setFlag(ID,'areas.'+id,{...ref,terrain:r.id,...(spell.when.storm?{tempest:true,opaque:true}:{})});
    if (combat.flags[ID].areas[id].terrain!==r.id) stale();
  } catch(error) {
    if (r?.flags?.[ID]?.spellTerrain?.cast===id && combat.flags[ID].areas[id]?.terrain!==r.id) await r.delete();
    throw error;
  }
}

export async function shiftMischief(ctx,cast,check,move) {
  if (gameRules(ctx)) return;
  const {id,turn:{scene,combat},plan:{grid:g,origin,collision}}=cast,ref=combat.flags[ID].areas[id];
  const doc=scene.templates.get(ref.template);
  const choice=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'纳撒尔恶作剧 · 重新掷骰前移动'},rejectClose:false,
    content:'<p>取消或留零保持原位。方位角从正东顺时针计算，正南 90°。</p>'+
      '<label>方向（度）<input name="angle" type="number" min="0" max="360" value="0"></label>'+
      '<label>距离（尺）<input name="distance" type="number" min="0" max="10" value="0"></label>',
    ok:{label:'移动',callback:(_,button)=>['angle','distance'].map(k=>button.form.elements[k].valueAsNumber)}});
  if (!choice || !choice[1]) return;
  check();
  const [angle,distance]=choice;
  if (!(distance>0 && distance<=10) || !(angle>=0 && angle<=360)) stale();
  const px=distance*g.size/g.distance/feet(g.units);
  const dx=Math.trunc(px*Math.cos(angle*Math.PI/180)),dy=Math.trunc(px*Math.sin(angle*Math.PI/180));
  if (!dx && !dy) return;
  const p={x:origin.x+dx,y:origin.y+dy,elevation:origin.elevation},d=ctx.canvas.dimensions;
  const nav=readSurfaceNavigation(scene,d,ctx.geometryCache);
  const frame={sceneX:d.sceneX,sceneY:d.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  const z=spellFloor(nav,frame,p);
  if (p.x<d.sceneX || p.y<d.sceneY || p.x>=d.sceneX+d.sceneWidth || p.y>=d.sceneY+d.sceneHeight ||
      !Number.isFinite(z) || Math.abs(z-p.elevation)>.02*g.distance ||
      collision(collisionPoint(origin),collisionPoint(p))) throw Error('纳撒尔恶作剧移动路径受阻');
  await move(id,doc,{x:doc.x+dx,y:doc.y+dy,elevation:doc.elevation});
}

export async function cyclePhase(ctx,env,cast,event,guard) {
  const {spell,turn:{combat},id}=cast;
  const ref=combat.flags[ID].areas[id];
  if (spell.when.mischief) {
    const roll=await combatRoll(ctx,'1d4'),n=roll.total;
    guard();
    const label=['苹果派 · 感知豁免或魅惑','鲜花 · 敏捷豁免或目盲','痴笑 · 感知豁免或失能并沿随机方向移动','糖浆 · 困难地形'][n-1];
    if (!label) stale();
    await env.post({whisper:[ctx.game.user.id],content:'纳撒尔恶作剧 · '+label,rolls:[roll]});
    spell.when={...spell.when,rounds:1,giggle:n===3};
    await terrain(ctx,cast,guard,n===4);
    if (n===4) return false;
    spell.save={...spell.save,ability:n===2?'dex':'wis'};
    spell.statuses=[{status:['charmed','blinded','incapacitated'][n-1]}];
  } else if (spell.when.roots) {
    if (event==='roots') {
      spell.damage=false;
      spell.statuses=[{status:'restrained'}];
      cast.picker=['自然之怒 · 根须','核对地面和根须，最多指定一名在地面上的生物。',1];
    } else {
      spell.save={...spell.save,ability:'dex'};
      cast.picker=['自然之怒 · 树枝','勾选距离区域内任一树木 10 尺以内的敌人。',64];
    }
  } else if (spell.when.storm) {
    const n=combat.round-ref.round+1;
    if (n<2 || n>10) return false;
    spell.statuses=[];
    if (n===3) {
      spell.save={...spell.save,ability:'dex',onSave:'half'};
      cast.picker=['复仇风暴 · 闪电','核对云下的目标，最多六名，每名限一次。物件请单独处理。',6];
    } else spell.save=null;
    if (n>=5) await terrain(ctx,cast,guard,true);
    cast.weather=n===2?['1d6','acid']:n===3?['10d6','lightning']:n===4?['2d6','bludgeoning']:['1d6','cold'];
  }
  guard();
  return true;
}

export function cycleDamage(cast) {
  const roll=cast.damageConfig?.rolls?.[0];
  if (cast.damageConfig.rolls.length!==1 || roll?.options?.type!=='thunder' || roll.parts[0]!=='2d6') stale();
  const [part,type]=cast.weather;
  roll.parts[0]=part;
  roll.options.type=type;
  roll.options.types=[type];
}

export async function giggleDirection(ctx,row,check) {
  if (!row.entry.actor.statuses.has('incapacitated')) return;
  const die=await combatRoll(ctx,'1d8');
  check();
  (row.rolls??=[]).push(die);
  const direction=['北','东北','东','东南','南','西南','西','西北'][die.total-1];
  (row.effects??=[]).push('痴笑 · 请 GM 令其以全部移动力向'+direction+'移动');
}
