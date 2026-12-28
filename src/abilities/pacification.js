import { opposing } from '../basic-attack.js';
import { gameRules } from '../combat-rulings.js';
import { conditionOf,conditionSource,effectsOf,removeConditions } from '../spell-effects.js';
import { concentrating,endFocus } from '../spell-damage.js';

const esc=s=>String(s??'生物').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('[','&#91;').replaceAll('@','&#64;');
const states=['charmed','frightened'];
const active=actor=>states.filter(k=>actor.statuses.has(k)).join('/');
const stale=()=>{throw Error('安定心神的选择或状态已改变，请 GM 复核');};

// All participants, including creatures absent from the player's preview,
// are recomputed by the GM. Token names and the decisions stay on that end.
export async function chooseCalm(ctx,cast) {
  const targets=cast.plan.targets;
  if (!targets.length) throw Error('范围内没有类人生物，不扣费');
  const others=ctx.canvas.tokens.placeables.filter(t=>t.document.actor && !t.isPreview &&
    !t.document.hidden && !t.document.isSecret && !t.document.actor.statuses.has('dead'));
  const before=targets.map(e=>active(e.actor));
  if (gameRules(ctx)) {
    const source=cast.turn.source;
    return new Map(targets.map((e,i)=>{
      const hostile=opposing(source,e.token);
      const to=hostile?source:undefined;
      return [e,{before:before[i],to,actor:to?.document.actor,
        skip:!hostile && !before[i],yield:!hostile && !!before[i] &&
          (e.token===source || e.token.document.disposition===source.document.disposition && !!source.document.disposition)}];
    }));
  }
  const content=targets.map((e,i)=>{
    const options=others.map((t,j)=>t===e.token?'':'<option value="'+j+'">对 '+esc(t.document.name)+' 冷漠</option>').join('');
    return '<p>'+esc(e.token.document.name)+' <select name="mode'+i+'">'+
      (before[i]?'<option value="-1">暂缓现有魅惑或恐慌</option>':'')+options+
      '</select> <label><input type="checkbox" name="yield'+i+'">自愿失败</label></p>';
  }).join('');
  const result=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({window:{title:'安定心神 · 每名类人生物单独决定'},
    content:'<p>压制期间保留原效果和剩余时长。请确认冷漠对象原为敌对。目睹盟友受害、非自动化攻击等情况请手动结束冷漠。</p>'+content,
    rejectClose:false,ok:{label:'按所选方式结算',callback:(_,b)=>targets.map((_,i)=>({
      to:Number(b.form.elements['mode'+i].value),yield:b.form.elements['yield'+i].checked
    }))}});
  if (!Array.isArray(result) || result.length!==targets.length) throw Error('未确认安定心神选择，未消耗动作或环位');
  const map=new Map();
  for (const [i,entry] of targets.entries()) {
    const option=result[i],recipient=others[option?.to];
    if (!option || typeof option.yield!=='boolean' || !Number.isInteger(option.to) ||
      (option.to===-1?!before[i]:!recipient || recipient===entry.token)) stale();
    map.set(entry,{yield:option.yield,to:recipient,actor:recipient?.document.actor,before:before[i]});
  }
  return map;
}
export function verifyCalm(ctx,cast,entry) {
  const choice=cast.calm.get(entry),t=choice?.to;
  if (!choice || choice.before!==active(entry.actor) || t && (ctx.canvas.tokens.get(t.id)!==t ||
    t.document.actor!==choice.actor || t.document.hidden || t.document.isSecret || choice.actor.statuses.has('dead'))) stale();
  return choice;
}
export function calmData(ctx,cast,entry,info) {
  const choice=verifyCalm(ctx,cast,entry);
  if (choice.to) {
    info.indifferentTo=choice.to.id;
    return {name:'安定心神 · 冷漠'};
  }
  info.suppressed=choice.before;
  return {name:'安定心神 · 暂缓魅惑或恐慌',changes:choice.before.split('/').map(value=>({
    key:'system.traits.ci.value',mode:2,value,priority:20
  }))};
}

// Attacking a creature ends its indifference even on a miss. Multiple duels
// and sources are distinguished by actor, native focus and the local receipt.
export async function offensiveAction(ctx,turn,targets,guard,attack) {
  const c=turn.combat;
  for (const t of targets) {
    const actor=t.document.actor;
    const dropped=effectsOf(actor).filter(e=>{
      const ref=conditionSource(e),info=conditionOf(e);
      return ref?.spell==='calm-emotions' && ref.actor===actor && ref.target===t && ref.combat===c &&
        ref.cast===info?.cast && info.indifferentTo && e.origin===ref.focus?.uuid;
    });
    if (dropped.length) await removeConditions(actor,dropped,guard);
  }
  if (attack && !turn.actor.concentration?.effects?.size) return;
  for (const t of ctx.canvas.tokens.placeables) for (const e of effectsOf(t.document.actor)) {
    const m=conditionOf(e);
    if (!m?.duel || !m.focus || m.combat!==c.id || e.disabled || e.isSuppressed) continue;
    const ref=conditionSource(e);
    if (ref?.spell!=='compelled-duel' || ref.target!==t || ref.combat!==c || ref.cast!==m.cast ||
        ref.actor!==t.document.actor || ref.focus?.id!==m.focus || ref.focus.uuid!==e.origin ||
        !concentrating(ref.item.actor).includes(ref.focus)) continue;
    if (turn.source===ref.source ? targets.some(target=>target!==t && target!==turn.source) :
      !attack && targets.includes(t) && turn.source.document.disposition===ref.source.document.disposition) {
      guard();await endFocus(ref.item.actor,ref.focus.id);
    }
  }
}
