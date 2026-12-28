import { healActor } from '../combat-impact.js';
import { spellRestriction } from '../combat-resources.js';
import { nativeForm, isScripted } from '../class-features.js';
import { resolveRemedy } from '../spell-cleansing.js';
import { soulBound } from '../class-soul-cage.js';
import { gameRules } from '../combat-rulings.js';
import { deathState, resetRevival, setDeathState } from '../combat-death.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';

const esc=v=>String(v).replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
const changed=()=>{throw Error('治疗对象、生命或死亡状态已经改变，请 GM 核对');};
const maximum=hp=>hp.effectiveMax??hp.max+(hp.tempmax??0);
export const originalDeath=actor=>{
  const found=[...actor.effects.values()].filter(e=>!e.disabled && !e.isSuppressed && e.statuses?.has('dead'));
  const e=found[0];
  if (found.length===1 && actor.token?.flags?.[ID]?.raisedDeath!==e.id &&
      !e.origin && !e.transfer && !e.changes?.length && e.statuses.size===1 &&
      !isScripted(e) && !e.flags?.dae?.macro?.command && !e.flags?.dnd5e?.dependentOn &&
      !Object.keys(e.flags??{}).some(k=>!['core','dnd5e'].includes(k))) return e;
};
export function restorationTarget(ctx,spell,actor) {
  const {hp,death}=actor.system.attributes,kind=spell.restoration;
  if (!hp || !Number.isSafeInteger(hp.value) || hp.value<0 || !Number.isSafeInteger(maximum(hp)) || maximum(hp)<1 ||
      spellRestriction(actor,ctx.game.combat,'noHealing') && kind!=='stable') return {reason:'无法确认生命上限或被禁止恢复'};
  if (kind==='revive') {
    if (soulBound(ctx.game,actor)) return {reason:'灵魂仍困于灵魂牢笼，解除后才能复活'};
    const effect=originalDeath(actor);
    if (nativeForm(actor) || !actor.statuses?.has('dead') || !effect || hp.value!==0)
      return {reason:'回生术需要零生命和独立死亡状态，特殊死亡来源请 GM 处理'};
    return {deathEffect:effect};
  }
  if (kind==='stable' && (gameRules(ctx) ? !deathState(actor).down || deathState(actor).stable :
      hp.value!==0 || !death || ![death.success,death.failure].every(n=>Number.isInteger(n)&&n>=0&&n<3)))
    return {reason:'请选择零生命且伤势尚未稳定的活物'};
  if (kind==='pool' && hp.value>=maximum(hp)) return {reason:'群体医疗术仅限受伤生物'};
  return {};
}

function status(entry) {
  const {hp}=entry.actor.system.attributes, d=deathState(entry.actor);
  return [maximum(hp),hp.value,d.success,d.failure,d.stable,d.dead].join('/');
}
// Shared by the preview and resolver. Rescue downed allies first.
export function poolAllocation(targets) {
  const health=targets.map(e=>e.actor.system.attributes.hp);
  const points=health.map(h=>Number(h.value===0));
  let rest=700-points.reduce((n,x)=>n+x,0);
  for (const [i,h] of health.entries()) {
    const amount=Math.min(rest,maximum(h)-h.value-points[i]);
    points[i]+=amount;rest-=amount;
  }
  return points;
}

// No actor HP or GM-only effect identifiers cross the intent. Resolve the
// optional distribution before a reservation and verify the same roster again.
export async function prepareRestoration(ctx,spell,targets) {
  const before=new Map(targets.map(e=>[e,status(e)]));
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  let points;
  if (spell.restoration==='pool') {
    const missing=targets.map(e=>{const hp=e.actor.system.attributes.hp;return maximum(hp)-hp.value;});
    points=missing;
    if (gameRules(ctx)) {
      // Bring every downed recipient back first. Spend the remainder in
      // the caster's selection order without exceeding a single HP cap.
      points=poolAllocation(targets);
    } else if (missing.reduce((n,x)=>n+x,0)>700) {
      let rest=700;
      const content=targets.map((e,i)=>{
        const max=Math.min(700,missing[i]),n=Math.min(rest,max);rest-=n;
        return '<label>'+esc(e.token.document.name)+' · 缺 '+missing[i]+
          ' <input type="number" required min="0" max="'+max+'" step="1" name="part'+i+'" value="'+n+'"></label>';
      }).join('<br>');
      points=await dialog?.prompt?.({window:{title:'群体医疗术 · 总计最多 700 点'},rejectClose:false,
        content:'<p>按施法者意愿分配，填 0 的目标不受治疗或净化。</p>'+content,
        ok:{label:'确认分配',callback:(_,b)=>targets.map((_,i)=>b.form.elements['part'+i].valueAsNumber)}});
      if (!Array.isArray(points) || points.length!==targets.length ||
        points.some((n,i)=>!Number.isSafeInteger(n)||n<0||n>missing[i]) || !points.some(Boolean) ||
        points.reduce((n,x)=>n+x,0)>700) throw Error('未确认有效的治疗分配，未扣费');
    }
  }
  if (spell.restoration==='revive') {
    const name=esc(targets[0].token.document.name);
    const start=targets[0].deathEffect?.duration?.startTime,now=ctx.game.time?.worldTime;
    if (gameRules(ctx) && Number.isFinite(start) && Number.isFinite(now) && now>=start) {
      if (now-start>60) throw Error('死亡已超过一分钟，未消耗动作与环位');
      return {before,points,deathTime:start};
    }
    const yes=await dialog?.confirm?.({window:{title:'回生术 · GM 确认'},
      content:'<p>请核对 '+name+' 死亡未超过一分钟、遗体完整、并非老死且灵魂可以返回。将移除独立死亡状态，恢复 1 点生命。战斗追踪器中的战败标记请单独核实。</p>',
      defaultYes:false,rejectClose:false,yes:{label:'确认回生'},no:{label:'取消，不扣费'}});
    if (yes!==true) throw Error('GM 未批准回生，未扣费');
  }
  return {before,points};
}

export function checkRestoration(ctx,cast,e) {
  const start=cast.restoration.deathTime, now=ctx.game.time?.worldTime;
  if (start!=null && (e.deathEffect?.duration?.startTime!==start || !(now>=start && now-start<=60))) changed();
  if (cast.restoration.before.get(e)!==status(e)) changed();
  const live=restorationTarget(ctx,cast.spell,e.actor);
  if (live.reason || live.deathEffect!==e.deathEffect) changed();
}

export async function resolveRestoration(ctx,cast,targets,{check,hooks}) {
  const {spell,restoration}=cast,kind=spell.restoration;
  const rows=[];
  cast.outcome={shared:{rolls:[],total:0},rows};
  for (const [i,entry] of targets.entries()) {
    const guard=()=>check(entry),{actor}=entry,row={entry};
    guard();checkRestoration(ctx,cast,entry);
    rows.push(row);
    if (kind==='stable') {
      // Use the same reset as three successes in dnd5e 5.2.5. Never heal 1.
      if (gameRules(ctx)) await setDeathState(ctx,actor,{success:3,failure:0},guard);
      else {
        await actor.update({'system.attributes.death.success':0,'system.attributes.death.failure':0});
        guard();
        const {hp,death}=actor.system.attributes;
        if (hp.value!==0 || death.success!==0 || death.failure!==0) changed();
      }
      row.effects=['稳定伤势 · 保持零生命'];
    } else {
      if (kind==='revive') {
        const e=entry.deathEffect;
        await resetRevival(ctx,actor,guard);
        if (originalDeath(actor)!==e) changed();
        await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
        guard();
        if (actor.effects.has(e.id) || actor.statuses.has('dead') || actor.system.attributes.hp.value!==0) changed();
      }
      const hp=actor.system.attributes.hp;
      const amount=kind==='revive'?1:kind==='pool'?restoration.points[i]:maximum(hp)-hp.value;
      if (amount>0) {
        Object.assign(row,await healActor(actor,amount,'healing',hooks,guard));
        if (row.amount!==amount) changed();
      }
      if (kind==='pool' && !amount) row.effects=['未分配治疗点数'];
      else if (entry.remedy) await resolveRemedy(ctx,cast,row,check);
      if (kind==='full' && actor.statuses.has('prone')) row.gmNote='律令医疗 · 受术者可选择用反应起身。';
      if (kind==='revive') row.gmNote='回生完成。请核对战斗追踪器与零生命附带状态。';
    }
    row.complete=true;
  }
  return cast.outcome;
}
