import { activeGM } from '../combat-resources.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { planPush,moveBody } from '../combat-motion.js';
import { intersectsBody,planeOf } from '../spell-barriers.js';
import { concentrationOf } from '../spell-effects.js';
import { spellBody,panelRuns } from '../spell-volume.js';
import { areaEntry } from '../spell-zones.js';
import { spellTarget } from '../spell-targets.js';

const updating=new WeakSet(),pending=new WeakSet();
export function updatingPanels(doc,delta) {
  return updating.has(doc) && Object.keys(delta).every(k=>k==='flags' || k==='flags.'+ID+'.volume.panels');
}
function status(ctx,doc) {
  const combat=ctx.game.combat,scene=ctx.canvas.scene,tag=doc?.flags?.[ID]?.volume;
  const ref=combat?.flags?.[ID]?.areas?.[tag?.cast];
  if (!activeGM(ctx.game) || !combat?.started || doc?.parent!==scene || scene?.templates.get(doc.id)!==doc ||
      tag?.combat!==combat.id || !ref || ref.scene!==scene.id || ref.template!==doc.id || !tag.shape?.panels ||
      !['ice','stone'].includes(ref.barrier) || ref.plane!==planeOf(doc)) return;
  const actor=ctx.canvas.tokens.get(ref.source)?.document.actor,focus=actor?.effects?.get(ref.focus);
  if (actor?.id!==ref.actor || !focus || focus.disabled || focus.isSuppressed ||
      concentrationOf(focus)?.cast!==tag.cast || !Array.isArray(ref.panels) || ref.panels.length!==10 ||
      ref.panels.some(h=>!Number.isInteger(h) || h<0 || h>(ref.barrier==='ice'?30:180))) return;
  return {ref,combat,cast:tag.cast,ice:ref.barrier==='ice',stamp:ref.panels.join('/')};
}

// Only a GM who adjudicated the hit can enter the post-mitigation damage.
// Never accept socket input or arbitrary changes to a scene Wall document.
export async function damagePanel(env,doc,index,damage,fire=false,stamp) {
  const state=status(env.getContext(),doc);
  if (!state || pending.has(doc) || env.busy() || env.areas?.busy || stamp && state.stamp!==stamp ||
      !Number.isInteger(index) || index<0 || index>9 || !Number.isInteger(damage) || damage<=0 || damage>10000 ||
      !state.ref.panels[index]) throw Error('墙板、专注或伤害值已经变化，请重新核对');
  const {ref,combat,cast,ice}=state,next=ref.panels.slice();
  next[index]=Math.max(0,next[index]-damage*(fire && ice?2:1));
  pending.add(doc);
  try {
    await combat.setFlag(ID,'areas.'+cast+'.panels',next);
    if (status(env.getContext(),doc)?.stamp!==next.join('/')) throw Error('未确认墙板伤害，请核对生命，勿重复扣减');
    if (!next[index]) {
      const mask=next.map(h=>Number(h>0)).join('');
      updating.add(doc);
      try {await doc.update({['flags.'+ID+'.volume.panels']:mask});}
      finally {updating.delete(doc);}
      if (doc.flags[ID].volume.panels!==mask) throw Error('已登记破口，但三维显示未更新，请 GM 核对');
    }
    return next[index];
  } finally {pending.delete(doc);}
}

export function installPanelControls(env) {
  env.hooks.on('renderMeasuredTemplateConfig',(app,html)=>{
    const doc=app?.document,root=html?.querySelector?html:html?.[0];
    if (!doc || !root || !status(env.getContext(),doc) || root.querySelector('[data-fvtt3d-panels]')) return;
    const button=root.ownerDocument.createElement('button');
    button.type='button';button.dataset.fvtt3dPanels='';button.textContent='墙板生命与破口 · GM';
    button.addEventListener('click',async()=>{
      const current=status(env.getContext(),doc);
      if (!current) return;
      const {ice,ref,stamp}=current;
      const options=ref.panels.map((hp,i)=>'<option value="'+i+'"'+(!hp?' disabled':'')+'>第 '+(i+1)+' 块 · '+
        (hp?hp+' 生命':ice?'已破 · 寒气':'已破')+'</option>').join('');
      const result=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
        window:{title:ice?'冰墙术 · AC 12':'石墙术 · AC 15'},rejectClose:false,
        content:'<p>从原生射线起点沿箭头长度方向编号。请先核对命中，填写本次伤害。</p>'+
          '<select name="panel">'+options+'</select><input type="number" name="hit" min="1" max="10000" step="1" required>'+
          (ice?'<label><input type="checkbox" name="fire">纯火焰伤害，自动翻倍</label>':''),
        ok:{label:'登记伤害',callback:(_,b)=>{
          const f=b.form.elements;
          return [Number(f.panel.value),f.hit.valueAsNumber,!!f.fire?.checked];
        }}});
      if (!Array.isArray(result)) return;
      try {
        const hp=await damagePanel(env,doc,...result,stamp);
        globalThis.ui?.notifications?.info?.('第 '+(result[0]+1)+' 块墙板'+(hp?'剩余 '+hp+' 生命':ice?'已破，仅余寒气':'已破'));
      } catch(error) {env.warn(error.message);}
    });
    (root.querySelector('footer')??root).append(button);
  });
}

export async function pushFromPanels(ctx,env,cast,guard) {
  const {plan,turn,id}=cast,{volume:v,grid:g}=plan;
  const s=Math.sin(v.direction),c=Math.cos(v.direction),axis={x:-s,y:c};
  const check=()=>{
    guard();
    const ref=turn.combat.flags?.[ID]?.areas?.[id];
    if (ctx.game.combat!==turn.combat || !ref || concentrationOf(turn.actor.effects.get(ref.focus))?.cast!==id)
      throw Error('墙体来源已变化，请 GM 核对推出位置');
  };
  const targets=[];
  for (const token of ctx.canvas.tokens.placeables) {
    if (token.isPreview || token.document.parent!==turn.scene || !token.document.actor) continue;
    const body=spellBody(token,g);
    if (!intersectsBody(v,g,body)) continue;
    const side=((body.y/g.size-v.origin[2])*c-(body.x/g.size-v.origin[0])*s)*g.distance;
    const width=(Math.abs(s)*body.width+Math.abs(c)*body.depth+v.width*g.distance)/2;
    targets.push({token,side,distance:(width-side+1.5*g.distance/g.size)*feet(g.units)});
  }
  targets.sort((a,b)=>b.side-a.side);
  for (const {token,distance} of targets) {
    check();
    const end=planPush(ctx,turn.source,token,distance,false,axis);
    if (!end || !await moveBody(env,token,[end],check) || intersectsBody(v,g,spellBody(token,g)))
      throw Error('受阻，未能完整推出墙体，请 GM 核对人物占位');
  }
}

// Only the breached portions retain cold air. Intact sections remain solid.
export function iceEntry(cast,token,movement) {
  const {plan,turn,id}=cast;
  for (const volume of panelRuns(plan.volume,turn.combat.flags[ID].areas[id].panels,true)) {
    const part={...plan,volume};
    const body=areaEntry(part,token,movement);
    if (body) return spellTarget(part,token,body);
  }
}
