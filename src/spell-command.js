import { creatureType } from './combat-creature.js';
import { ATTACK_MODULE as ID, dropWeapon, droppableWeapon } from './combat-loadout.js';
import { feet, incapacitated } from './basic-attack-rules.js';
import { gameRules, understands } from './combat-rulings.js';
import { groundRoute, moveBody } from './combat-motion.js';
import { moveProhibited } from './combat-reach.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { resourceIndices } from './combat-payments.js';
import { activeGM, silenced, tokenResources } from './combat-resources.js';
import { noteRestriction, restrictionProof } from './combat-turn-choice.js';
import { rollSave } from './spell-saves.js';
import { prone } from './combat-tactics.js';
import { flightFloor } from './flight-control.js';

const orders=new Map([
  ['grovel',['趴下','下一回合开始时倒地并结束回合']],
  ['halt',['立定','下一回合不得主动移动或行动，飞行时须核对最低速度']],
  ['approach',['过来','GM 按最短直接路线移近施法者，至 5 尺内结束回合']],
  ['drop',['放下','GM 核对并放下手持物，再结束回合']],
  ['flee',['走开','GM 按最快有效的安全路线远离施法者']]
]);
const automatic={
  grovel:'倒地并结束回合',halt:'停止行动和移动',approach:'沿安全直线接近，遇阻停止',
  drop:'卸下一件可缴械武器并结束回合',flee:'沿安全直线远离，遇阻停止'
};
export const commandChoices=auto=>[...orders].map(([key,[name]])=>[key,name+(auto || ['grovel','halt'].includes(key)?'':' · GM 执行')]);
const origins=new WeakMap(),processed=new WeakSet();
const legacy=new Map([['MVpbDPVaDQ5ZMxod','过来'],['tM9ydxWpUYco4P7t','放下'],
  ['tuDRALV591bJ1eon','走开'],['um47aYXwqjX6libJ','趴下'],['YsmEn3bZbXkMzOLm','立定']]);
const changed=()=>{throw Error('命令术的目标、指令或裁定已变化，请 GM 核对');};
const flags=e=>e?.flags?.[ID]?.spellCondition;
const safe=game=>game.modules && !legacyActive(game) &&
  !['dae','ActiveAuras','active-auras'].some(k=>game.modules.get(k)?.active);

// All five old effects are alternatives. In particular, their prone flag
// must never go on the recipient immediately or accompany another order.
export function commandActivity(ctx,a) {
  const i=a.item,s=i.system,t=a.target?.affects,f=i.flags;
  if (!safe(ctx.game) || i.type!=='spell' || s.identifier!=='command' || s.source?.rules!=='2014' ||
      s.source.book!=='PHB' || s.level!==1 || s.school!=='enc' || s.uses?.max || s.activities.size!==1 ||
      !s.properties?.has('vocal') || s.properties.has('concentration') || a.type!=='save' ||
      a.activation?.type!=='action' || (a.activation.value??1)!==1 || a.activation.condition || a.isRider ||
      a.uses?.max || !a.requiresSpellSlot || !a.consumption?.spellSlot || resourceIndices(a).length ||
      a.consumption.scaling?.allowed || a.requiresConcentration || a.duration?.units!=='round' ||
      Number(a.duration.value)!==1 || a.range?.units!=='ft' || Number(a.range.value)!==60 ||
      a.range.special || t?.type!=='creature' || t.special || t.choice || t.count || a.target.template?.type ||
      a.save?.dc?.calculation!=='spellcasting' || a.save.dc.formula || a.save.ability?.size!==1 ||
      !a.save.ability.has('wis') || a.damage?.parts?.length || a.roll?.formula || a.formula ||
      isScripted(i,a) || f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k]) ||
      [a,a._source].some(v=>v?.effectConditionText || v?.isOverTimeFlag || v?.midiProperties?.triggeredActivityConditionText) ||
      i.effects?.size!==5 || a.effects?.length!==5) return;
  for (const [id,name] of legacy) {
    const e=i.effects.get(id),link=a.effects.find(l=>(l.effect??i.effects.get(l._id))===e),dae=e?.flags?.dae;
    if (!link || link.onSave || link.level?.min || link.level?.max || e?.name!==name || e.disabled ||
        e.transfer || e.changes.length || e.statuses.size!==(name==='趴下'?1:0) || e.statuses.size && !e.statuses.has('prone') ||
        isScripted(e) || e.flags?.ActiveAuras?.isAura || dae?.macro?.command || dae?.enableCondition ||
        dae?.disableCondition || dae?.durationExpression || dae?.selfTarget || dae?.selfTargetAlways ||
        dae?.specialDuration?.length && !(['过来','走开'].includes(name) && dae.specialDuration.length===1 &&
          dae.specialDuration[0]==='isMoved')) return;
  }
  const copy=i.clone({effects:[],['system.activities.'+a.id+'.effects']:[],
    'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const clean=copy.system.activities.get(a.id);
  if (clean?.item===copy && !copy.effects.size && !clean.effects.length && !isScripted(copy,clean)) return clean;
}

function grounded(ctx,doc) {
  try {return Math.abs(flightFloor(ctx,doc,{x:doc.x,y:doc.y,elevation:doc.elevation})-doc.elevation)<.001;}
  catch {return false;}
}
function assessed(ctx,turn,entry,word) {
  const {actor,token}=entry, type=creatureType(actor);
  const auto=gameRules(ctx),int=actor.system.abilities?.int?.value;
  const list=a=>[...(a.system.traits?.languages?.value??[])].filter(k=>typeof k==='string').sort();
  const from=list(turn.actor),to=list(actor),common=from.filter(k=>to.includes(k));
  const language=common.length?'共同语言 '+common.join('、'):'未查到共同语言，须另有明确的理解依据';
  const old=[...actor.effects.values()].some(e=>!e.disabled && !e.isSuppressed &&
    flags(e)?.combat===turn.combat.id && flags(e)?.command);
  const reason=type==='undead'?'不死生物无效':actor.statuses.has('deafened') || silenced(actor) ||
    silenced(turn.actor)?'无法听见命令':auto && !understands(actor)?Number.isInteger(int)?
    '智力低于 5，无法理解命令':'缺少智力值，未应用命令':
    word==='grovel' && actor.system.traits?.ci?.value?.has('prone')?'免疫倒地，不能完成':
    old?'已有命令术，不叠加':auto && word==='drop' && !droppableWeapon(actor)?'没有可放下的手持武器':
    auto && !['halt','drop'].includes(word) && !grounded(ctx,token.document)?'没有安全地面，命令无效':null;
  const proof=JSON.stringify([word,type,reason,auto,auto?int:[from,to,turn.actor.system.traits?.languages?.custom,
    actor.system.traits?.languages?.custom],turn.combat.turns.map(c=>c.id)]);
  return {proof,reason,language,token};
}

export function automaticCommandTarget(ctx,turn,entry,word) {
  return gameRules(ctx) && orders.has(word) && !assessed(ctx,turn,entry,word).reason;
}

// Only a standard word comes from the client. Check every recipient again
// on the authority that will roll the save and install the restriction.
export async function approveCommand(ctx,cast) {
  const {turn,plan,spell}=cast,word=spell.command,[name,detail]=orders.get(word)??[];
  if (!name || !activeGM(ctx.game) || !!spell.autoCommand!==gameRules(ctx)) changed();
  const rows=plan.targets.map(e=>assessed(ctx,turn,e,word));
  if (spell.autoCommand) {
    cast.commandApproval=new Map(plan.targets.map((e,i)=>[e,{...rows[i],allowed:!rows[i].reason}]));
    verifyCommand(ctx,cast);
    return;
  }
  const escape=globalThis.foundry?.utils?.escapeHTML;
  if (!escape) throw Error('命令术需要在线 GM 逐个核对');
  const html=rows.map(({token,reason,language},i)=>'<p><label>'+
    (reason?'':('<input type="checkbox" value="'+i+'"> '))+escape(String(token.document.name))+
    ' · '+escape(reason??language)+'</label></p>').join('');
  const chosen=await globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'命令术 · '+name+' · GM 逐个裁定'},
    content:'<p>'+detail+'。</p><p>只勾选施法者看得见、听得见并理解同一个命令词、能够执行且不会直接受害的目标。'+
      '请核对语言、沉默、飞行、地形和特殊免疫。不会理解、命令会直接伤害或无法执行时不要勾选。</p>'+
      html+'<p>未选者不掷骰、不附加效果。确认施放仍消耗动作与环位。取消则不消耗。</p>',
    yes:{label:'按勾选施放',callback:(_event,_button,dialog)=>
      [...dialog.element.querySelectorAll('input[type="checkbox"]:checked')].map(el=>el.value)},
    no:{label:'取消施法'},rejectClose:false
  });
  if (!Array.isArray(chosen)) throw Error('GM 未确认命令术，未消耗动作和环位');
  cast.commandApproval=new Map(plan.targets.map((e,i)=>[e,{...rows[i],allowed:!rows[i].reason && chosen.includes(String(i))}]));
  verifyCommand(ctx,cast);
}

export function verifyCommand(ctx,cast) {
  if (!activeGM(ctx.game) || !safe(ctx.game)) changed();
  for (const e of cast.plan.targets)
    if (cast.commandApproval?.get(e)?.proof!==assessed(ctx,cast.turn,e,cast.spell.command).proof) changed();
}

export async function resolveCommand(ctx,cast,targets,{check,warn}) {
  const {turn,spell,id}=cast,c=turn.combat,word=spell.command,[name,detail]=orders.get(word);
  const rows=[];
  cast.outcome={shared:{total:0,rolls:[]},rows};
  verifyCommand(ctx,cast);
  for (const entry of targets) {
    const {actor,token}=entry,approval=cast.commandApproval.get(entry);
    const guard=()=>{
      check(entry);
      if (!activeGM(ctx.game) || approval.proof!==assessed(ctx,turn,entry,word).proof) changed();
    };
    guard();
    const row={entry,complete:false};rows.push(row);
    if (!approval.allowed) {
      row.gmNote=approval.reason??'GM 未确认理解、可执行及无直接伤害，此目标不受影响';
      row.complete=true;
      continue;
    }
    const save=row.save=await rollSave(actor,entry.save,ctx,guard,{allowReview:true});
    guard();
    if (save.needsReview) {row.needsReview=true;warn?.('命令术豁免未确认，请 GM 核对');continue;}
    if (save.success) {row.complete=true;continue;}
    const at=c.turns.findIndex(t=>t.tokenId===token.id && t.actor===actor);
    if (at<0) changed();
    const info={combat:c.id,cast:id,endAt:token.id,round:c.round,rounds:at>c.turn?0:1,
      untilEnd:true,command:word,...(spell.autoCommand?{autoCommand:true,source:turn.source.id}:{})};
    const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'命令术 · '+name+' · 下一回合',
      img:spell.item.img,disabled:false,transfer:false,statuses:[],changes:[],flags:{[ID]:{spellCondition:info}}}]);
    check(entry);
    if (!e?.id || actor.effects.get(e.id)!==e || flags(e)?.cast!==id || e.disabled || e.changes.length) changed();
    noteRestriction(ctx,c,token,e,info);
    if (spell.autoCommand) origins.set(e,{token:turn.source,actor:turn.actor});
    row.gmNote=name+' · '+(spell.autoCommand?automatic[word]:detail);
    row.complete=true;
  }
  return cast.outcome;
}

async function executeOrder(ctx,env,c,token,e,proof,guard) {
  const {command:word}=proof.info, actor=token.document.actor,source=origins.get(e);
  const check=()=>{
    guard();
    if (restrictionProof(c,token.document,e)!==proof || actor!==token.document.actor ||
        !activeGM(ctx.game) || !safe(ctx.game)) changed();
  };
  check();
  if (processed.has(e)) return;
  processed.add(e);
  if (word==='halt' || incapacitated(actor.statuses) || actor.system.attributes.hp.value<=0) return;
  if (word==='drop') {await dropWeapon(actor,check);return;}
  if (!grounded(ctx,token.document) || token.document.hidden) return;
  if (word==='grovel') {
    if (!actor.system.traits?.ci?.value?.has('prone') && !actor.statuses.has('prone')) await prone(actor,check);
    return;
  }
  if (!source || source.token!==ctx.canvas.tokens.get(proof.info.source) || source.token.document.actor!==source.actor ||
      source.token.document.hidden || !['approach','flee'].includes(word) || !env) return;
  const turn=tokenResources(ctx,token);
  // Ignore this order's own lock only. Don't displace a restrained or prone
  // creature, cross a gap or turn a blocked path into a teleport.
  if (!turn || turn.surprised || moveProhibited({...turn,moveLocked:false}) || actor.statuses.has('prone')) return;
  const distance=actor.system.attributes.movement?.walk*feet(turn.scene.grid.units);
  const point=groundRoute(ctx,source.token,token,distance,{pull:word==='approach',partial:true});
  if (point) await moveBody(env,token,[point],check);
}

export async function commandTurn(ctx,c,token,guard,review,env) {
  const actor=token?.document.actor;
  for (const e of actor?.effects?.values?.()??[]) {
    const m=flags(e);
    if (!m?.command || m.combat!==c.id || m.endAt!==token.id || e.disabled || e.isSuppressed ||
        m.round+m.rounds!==c.round) continue;
    const proof=restrictionProof(c,token.document,e);
    if (!proof || !activeGM(ctx.game) || !safe(ctx.game))
      return review('命令术的原始施法记录未确认，请 GM 手动处理本回合。');
    if (proof.info.autoCommand) return executeOrder(ctx,env,c,token,e,proof,guard);
    const [name,detail]=orders.get(m.command);
    if (!['halt','grovel'].includes(m.command)) return review('命令术 · '+name+' · '+detail);
    const doc=token.document;
    let ground;
    try {ground=flightFloor(ctx,doc,{x:doc.x,y:doc.y,elevation:doc.elevation});} catch {}
    if (!Number.isFinite(ground) || Math.abs(ground-doc.elevation)>.001 || doc.hidden ||
        incapacitated(actor.statuses) || actor.system.attributes.hp.value<=0 ||
        m.command==='grovel' && (actor.system.traits?.ci?.value?.has('prone') || actor.statuses.has('prone'))) {
      guard();
      await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
      guard();
      return review('命令术 · '+name+' · 核对能否执行、飞行最低速度或危险落点，未强制行动。');
    }
    if (m.command==='grovel') {
      guard();
      await prone(actor,guard);
    }
    return;
  }
}
