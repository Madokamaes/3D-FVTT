import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { conditionSource,conditionOf,concentrationOf,effectsOf,removeConditions } from '../spell-effects.js';
import { spellRule } from './spells.js';
import { activeGM } from '../combat-resources.js';
import { combatRoll } from '../combat-impact.js';
import { divineHealth } from '../class-oath-rules.js';
import { concentrating,endFocus } from '../spell-damage.js';

// The card supplies neither executable over-time instructions nor a GM
// document id. Only the GM owning the original application can progress it.
const records=new WeakMap(),persistent=new WeakMap();
const choices={wis:'失明症',str:'腐热症',cha:'烂肉症',int:'脑热症',dex:'癫痫症',con:'恶心症'};
const issue=()=>{throw Error('持续豁免来源或累计结果改变，请 GM 核对，勿重掷');};
const tag=e=>e.flags?.[ID]?.ailment;

export function recordTrial(e,kind) {
  records.set(e,{kind,passed:0,failed:0,version:e._stats?.modifiedTime});
}
export function trialGuard(ctx,token,e,guard) {
  const ref=conditionSource(e),rule=spellRule(ref?.spell),trial=records.get(e);
  if (!rule.trial && !conditionOf(e)?.trial) return;
  const kind=['prismatic-spray','prismatic-wall'].includes(ref?.spell)?'indigo':rule.trial;
  return ()=>{
    guard();
    const m=conditionOf(e),actor=token.document.actor,c=ctx.game.combat;
    if (!m || !ref || !trial || m.trial!==kind || trial.kind!==m.trial || !activeGM(ctx.game) ||
        ref.combat!==c || m.combat!==c.id || ref.cast!==m.cast || ref.target!==token || ref.actor!==actor ||
        actor.effects.get(e.id)!==e || e.disabled || e.isSuppressed || e._stats?.modifiedTime!==trial.version ||
        m.passed!==trial.passed || m.failed!==trial.failed || m.dc!==ref.dc || m.repeat!==ref.ability ||
        ref.item.actor?.items?.get(ref.item.id)!==ref.item || ref.item._stats?.modifiedTime!==ref.revision ||
        ref.focus && (ref.focus.disabled || ref.focus.isSuppressed || ref.item.actor.effects.get(ref.focus.id)!==ref.focus ||
          concentrationOf(ref.focus)?.cast!==ref.cast) || ctx.canvas.tokens.get(token.id)!==token) issue();
  };
}
export function ailment(actor,ability) {
  return [...actor?.effects?.values?.()??[]].find(e=>!e.disabled && !e.isSuppressed &&
    tag(e)?.ability===ability && Object.hasOwn(choices,ability));
}
export const illnessName=e=>choices[tag(e)?.ability];
const stones=new WeakMap();
export function maturePetrification(e,actor) {
  const r=stones.get(e);
  return r?.actor===actor && r.version===e._stats?.modifiedTime && actor.effects.get(e.id)===e &&
    !e.disabled && !e.isSuppressed && !e.transfer && e.statuses?.has('petrified');
}
export function curableIllness(e,actor) {
  const r=persistent.get(e);
  return r?.actor===actor && r.version===e._stats?.modifiedTime && r.ability===tag(e)?.ability &&
    actor.effects.get(e.id)===e && !e.disabled && !e.isSuppressed && !e.transfer;
}

async function disease(ctx,ref,check) {
  if (divineHealth(ref.actor)) return '神佑 · 免疫疾病';
  const ability=ref.disease??await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
    window:{title:'疫病术 · 已累计三次失败，请选择疾病'},rejectClose:false,
    content:'<p>将结束中毒，加入所选疾病，延续至本次疫病术的七天期限结束。</p>',
    buttons:Object.entries(choices).map(([action,label])=>({action,label,callback:()=>action}))
  });
  check();
  if (!Object.hasOwn(choices,ability)) throw Error('三次豁免已失败，疾病未指定。请 GM 手动替换中毒，勿重掷。');
  const actor=ref.actor,immunity=actor.system.traits?.ci?.value;
  if (immunity?.has('diseased') || immunity?.has('disease')) return '免疫疾病';
  const changes=ability==='cha'?Object.keys((ctx.CONFIG??globalThis.CONFIG).DND5E.damageTypes)
    .filter(type=>!['healing','temphp','mixed','none'].includes(type))
    .map(value=>({key:'system.traits.dv.value',mode:2,priority:20,value})):[];
  const duration=Math.max(0,604800-(ctx.game.time.worldTime-ref.time));
  if (!Number.isFinite(duration)) issue();
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{
    name:'疫病术 · '+choices[ability],origin:ref.item.uuid,img:ref.item.img,transfer:false,disabled:false,
    statuses:ability==='wis'?['blinded']:[],changes,duration:{startTime:ctx.game.time.worldTime,seconds:duration},
    flags:{[ID]:{ailment:{ability,cast:ref.cast}}}
  }]);
  if (!e || actor.effects.get(e.id)!==e || tag(e)?.ability!==ability || tag(e)?.cast!==ref.cast) issue();
  persistent.set(e,{actor,ability,version:e._stats?.modifiedTime});
  return choices[ability];
}

export async function advanceTrial(ctx,e,result,check) {
  if (result.needsReview) return;
  check();
  const ref=conditionSource(e),row=records.get(e);
  const passed=row.passed+Number(result.success),failed=row.failed+Number(!result.success);
  const prefix='flags.'+ID+'.spellCondition.';
  const patch={[prefix+'passed']:passed,[prefix+'failed']:failed};
  const done=failed>=3 || passed>=3;
  const stone=failed===3 && row.kind==='stone';
  if (done) patch[prefix+'repeat']=null;
  if (stone) Object.assign(patch,{statuses:['petrified'],name:'石化术 · 石化中，持续至专注结束'});
  await e.update(patch);
  const m=conditionOf(e);
  if (ref.actor.effects.get(e.id)!==e || m?.passed!==passed || m.failed!==failed || done && m.repeat ||
      stone && !e.statuses.has('petrified')) issue();
  Object.assign(row,{passed,failed,version:e._stats?.modifiedTime});
  if (done) ref.ability=null;
  check();
  let note='累计 '+passed+' 成功、'+failed+' 失败';
  if (failed===3 && row.kind==='indigo') {
    if (ref.actor.system.traits?.ci?.value?.has('petrified')) note+=' · 免疫石化';
    else {
      await permanentStone(e,ref,'虹光',check);
      for (const f of concentrating(ref.actor)) {check();await endFocus(ref.actor,f.id);}
      note+=' · 永久石化';
    }
  } else if (failed===3 && !stone) note+=' · '+await disease(ctx,ref,check);
  if (stone) {
    note+=' · 暂时石化';
    for (const f of concentrating(ref.actor)) {check();await endFocus(ref.actor,f.id);}
  }
  if (done && !stone) {
    const guard=()=>{if (ref.actor.effects.has(e.id)) check();};
    await removeConditions(ref.actor,[e],guard);
    if (passed===3) note+=' · 已恢复';
  }
  result.progress=note;
}

async function permanentStone(e,ref,name,check) {
  check();
  const actor=ref.actor;
  const [lasting]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:name+' · 永久石化',statuses:['petrified'],
    origin:ref.item.uuid,img:e.img,changes:[],disabled:false,transfer:false,flags:{[ID]:{petrified:true}}}]);
  if (!lasting || actor.effects.get(lasting.id)!==lasting || !lasting.statuses.has('petrified')) issue();
  stones.set(lasting,{actor,version:lasting._stats?.modifiedTime});
}

// An early concentration break removes the provisional effect. Only the
// normal end of the full duration can leave a permanent petrification.
export async function matureStone(ctx,c,focus,guard) {
  for (const token of ctx.canvas.tokens.placeables) for (const e of effectsOf(token.document.actor)) {
    if (conditionSource(e)?.focus!==focus || conditionOf(e)?.trial!=='stone' || !e.statuses.has('petrified')) continue;
    const check=trialGuard(ctx,token,e,guard);
    check();
    if (records.get(e).failed!==3 || concentrationOf(focus).round+10>c.round) issue();
    await permanentStone(e,conditionSource(e),'石化术',check);
    await removeConditions(token.document.actor,[e],guard);
  }
}

export async function illnessDamage(ctx,c,actor,e,guard) {
  const doc=c.turns.find(t=>t.actor===actor);
  if (!doc || !curableIllness(e,actor) || !actor.system.attributes.hp.value || actor.system.traits?.ci?.value?.has('stunned')) return;
  const endAt=doc.tokenId,rounds=Number(c.turns.indexOf(doc)<=c.turn);
  const info={combat:c.id,source:endAt,cast:e.id,round:c.round,untilEnd:true,rounds,endAt,slimy:true};
  if (effectsOf(actor).some(x=>conditionOf(x)?.slimy && conditionOf(x).combat===c.id)) return;
  guard();
  const [stun]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'恶心症 · 震慑',disabled:false,transfer:false,
    statuses:['stunned'],origin:e.uuid,changes:[],flags:{[ID]:{spellCondition:info}}}]);
  if (!stun || actor.effects.get(stun.id)!==stun || !conditionOf(stun)?.slimy) issue();
}

// A command may require the GM to choose a legal target or a clear path.
// Do not convert a random direction into an unchecked move or NPC action.
export async function confusionTurn(ctx,c,token,guard,post) {
  if (!token || token.document.actor?.statuses?.has('dead')) return;
  const actor=token.document.actor;
  const e=effectsOf(actor).find(e=>!e.disabled && !e.isSuppressed && (
    conditionSource(e)?.spell==='confusion' && conditionSource(e).combat===c && conditionSource(e).target===token ||
    tag(e)?.ability==='int' && curableIllness(e,actor)));
  if (!e) return;
  guard();
  const die=await combatRoll(ctx,'1d10'),rolls=[die],n=die.total;
  let label=n<2?'向随机方向移动':n<=6?'本回合不移动、不采取动作':n<=8?'对触及内随机一名生物近战攻击，若没有则不行动':'本回合正常行动';
  if (n===1) {
    const direction=await combatRoll(ctx,'1d8');
    rolls.push(direction);
    label+=' · '+['北','东北','东','东南','南','西南','西','西北'][direction.total-1]+'，用尽移动后不行动';
  }
  guard();
  if (actor.effects.get(e.id)!==e || e.disabled || e.isSuppressed) issue();
  const info={combat:c.id,source:token.id,cast:e.id,round:c.round,endAt:token.id,rounds:0,untilEnd:true,
    confusion:n,noReactions:true};
  await actor.createEmbeddedDocuments('ActiveEffect',[{name:'困惑 · '+label,origin:e.uuid,statuses:[],changes:[],
    disabled:false,transfer:false,flags:{[ID]:{spellCondition:info}}}]);
  await post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:token.id},
    content:'困惑术 · '+n+' · '+label,rolls});
}
