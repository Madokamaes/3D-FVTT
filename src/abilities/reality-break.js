import { gameRules } from '../combat-rulings.js';
import { paidEffect } from './turn-effects.js';
import { cleanActivity,dice } from './authored-activity.js';
import { activeGM,tokenResources } from '../combat-resources.js';
import { combatRoll } from '../combat-impact.js';
import { readSpell } from '../spell-activity.js';
import { antimagicFields,spellSuppressed } from '../spell-barriers.js';
import { prepareSpellDamage } from '../spell-damage.js';
import { conditionData,conditionOf,conditionSource,effectsOf } from '../spell-effects.js';
import { confirmSpells,reportCast,resolveTargets } from '../spell-results.js';
import { savePlan } from '../spell-saves.js';
import { bodyCenter,spellBody } from '../spell-volume.js';
import { selectWarp,warpMove } from '../spell-warp.js';

const id='reality-break';
const selected=k=>k==='book' || k==='card';
const branches=[
  {name:'遥远国度之瞥',type:'psychic',status:'stunned'},
  {name:'崩碎裂缝',type:'force',save:true},
  {name:'虫洞',type:'force',status:'prone',warp:true},
  {name:'暗虚之冻',type:'cold',status:'blinded'}
];

// This choice lives only in the GM's receipt for the paid cast. A combat
// request or cloned ActiveEffect can never supply a damage expression.
export async function chooseReality(ctx,spell) {
  const gm=ctx.game.user;
  const key=gameRules(ctx)?'book':activeGM(ctx.game) && !ctx.offlineCombat && await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'崩坏现实 · 主 GM 选择本次伤害骰'},rejectClose:false,
    content:'<p>本次法术持续期间，d10 掷出 6 至 10 时，虫洞和暗虚均使用下列同一种骰式。</p>'+
      '<label><input type="radio" name="dice" value="book" checked>EGW 英文规则资料 · 10d12</label>'+
      '<label><input type="radio" name="dice" value="card">当前旧卡正文 · 12d10</label>'+
      '<p>掷出 1 或 2 时为 6d12 心灵，3 至 5 时为 8d12 力场并进行敏捷豁免。不会更改原卡。</p>',
    ok:{label:'本次施法使用所选骰式',callback:(_,b)=>b.form.elements.dice.value}
  });
  if (!selected(key) || !activeGM(ctx.game) || ctx.game.user!==gm) throw Error('未确认崩坏现实的伤害骰，未消耗动作与环位');
  return Object.freeze({key,gm,activity:spell.activity.id});
}

function source(ctx,e,token) {
  const ref=paidEffect(ctx,e,token),m=conditionOf(e);
  if (!ref?.focus || ref.spell!==id || ref.reality?.gm!==ctx.game.user || !selected(ref.reality.key) ||
    ref.version!==e._stats?.modifiedTime || ref.dc!==m.dc || ref.ability!=='wis' || m.repeat!=='wis' ||
    !m.shatteredReality || !m.noReactions || m.focus!==ref.focus.id)
    throw Error('崩坏现实缺少本次主 GM 施法回执，请人工核对');
  return ref;
}

function realityActive(ctx,e,token) {
  if (conditionSource(e) && conditionSource(e).target!==token) return false;
  source(ctx,e,token);
  return !spellSuppressed(antimagicFields(ctx),spellBody(token,ctx.canvas.scene.grid));
}

export function realitySaveGuard(ctx,group,token,guard) {
  const e=group.find(effect=>conditionOf(effect)?.shatteredReality || conditionSource(effect)?.spell===id);
  if (!e) return guard;
  if (!realityActive(ctx,e,token)) return null;
  if (group.length!==1) throw Error('崩坏现实来源重复，请 GM 核对');
  return ()=>{
    guard();
    if (!realityActive(ctx,e,token)) throw Error('崩坏现实的回合末豁免条件已改变');
  };
}

async function wormhole(ctx,env,turn,entry,check) {
  try {
    const p=await selectWarp(ctx,env,turn,entry,30,'崩坏现实 · 虫洞',{fromTarget:true,distance:30,ground:true,follow:true});
    if (!await warpMove(env,turn,p,check)) return '法术屏障阻止传送';
    env.gravity.queue(entry.token);
    return '已传送';
  } catch {
    check();
    env.areas.flagReview(turn.combat,turn.scene,'崩坏现实 · 虫洞落点未确认。请 GM 核对位移，伤害和倒地另行自动结算，勿重复掷骰。');
    return '传送待核对';
  }
}

export async function realityTurn(ctx,env,token,guard) {
  const actor=token?.document?.actor;
  if (!actor || actor.statuses?.has('dead')) return;
  const active=effectsOf(actor).filter(e=>{
    const m=conditionOf(e);
    return m?.shatteredReality && m.combat===ctx.game.combat.id && !e.disabled && !e.isSuppressed && realityActive(ctx,e,token);
  });
  // Concurrent copies of the same spell do not stack.
  const e=active.reverse().sort((a,b)=>conditionOf(b).dc-conditionOf(a).dc || conditionOf(b).round-conditionOf(a).round)[0];
  if (!e) return;
  const ref=source(ctx,e,token),turn=tokenResources(ctx,ref.source),a=ref.item.system.activities.get(ref.reality.activity);
  if (!turn || !a) throw Error('崩坏现实来源已失效');
  const base=readSpell(ctx,turn,a,null,ref.level);
  const check=()=>{
    guard();
    if (base.id!==id || source(env.getContext(),e,token)!==ref) throw Error('崩坏现实来源已改变');
  };
  check();
  const die=await combatRoll(ctx,'1d10'),n=die.total;
  check();
  if (!Number.isInteger(n) || n<1 || n>10) throw Error('未确认崩坏现实的 d10');
  const branch=branches[n<=2?0:n<=5?1:n<=8?2:3],legacy=n>=6 && ref.reality.key==='card';
  const number=n<=2?6:n<=5?8:legacy?12:10,sides=legacy?10:12;
  const save=branch.save?{ability:'dex',dc:ref.dc,onSave:'half'}:null;
  const temporary=branch.status && !branch.warp;
  const scaled=cleanActivity(base.scaled,{'damage.parts':[dice(number,sides,branch.type)],
    'damage.onSave':save?'half':'none',...(save?{'save.ability':['dex']}:{})});
  const spell={...base,scaled,damage:true,save,statuses:branch.status?[{status:branch.status}]:[],
    when:temporary?{rounds:1,currentTurn:true,targetEnd:true}:{rounds:0}};
  const entry={token,actor};
  const conditions=await conditionData(ctx,spell),damageConfig=prepareSpellDamage(spell,ctx,true);
  check();
  const note=branch.warp?await wormhole(ctx,env,turn,entry,check):null;
  check();
  entry.body=spellBody(token,turn.scene.grid);
  if (save) entry.save=savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  const cast={turn,spell,focus:ref.focus,id:ref.cast,conditions,damageConfig,reality:ref.reality,
    plan:{targets:[entry],point:bodyCenter(entry.body)}};
  const outcome=await resolveTargets(ctx,cast,[entry],{...env,check,approve:env.approve??confirmSpells});
  outcome.shared.rolls.unshift(die);
  await reportCast(ctx,cast,outcome,env.post,{privateOnly:true,pulse:['d10 = '+n,branch.name,note].filter(Boolean).join(' · ')});
}
