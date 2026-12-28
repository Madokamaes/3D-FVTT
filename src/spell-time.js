import { dropTrait, trait, traitsOf } from './class-features.js';
import { newClock, stepClock, stoppedTime, clockVerified, endStoppedTime } from './abilities/time-stop.js';
import { tokenResources, resourceUpdate, recordFor, saveResources } from './combat-resources.js';
import { wallHistory } from './spell-barriers.js';
import { readTokenMovementBudget } from './movement-budget.js';

// Retain native movementHistory for undo, walls and everyone else's view.
// The marker points to the last waypoint already paid by a previous turn.
function segment(turn,m,prior=0) {
  const doc=turn.source.document;
  return {...m,historyFrom:doc.movementHistory?.length??0,wall:wallHistory(turn.combat,doc),prior};
}
function fresh(turn,id,m) {
  const blank={...turn,previous:null,record:null,used:0,action:null,bonus:false,choice:null,reacted:false};
  return resourceUpdate(blank,id,{limit:turn.previous?.limit??null,routine:turn.previous?.routine??null,
    timeStop:segment(turn,m),pending:false});
}
async function nextPersonalTurn(turn,guard) {
  for (const e of traitsOf(turn.actor)) {
    const m=trait(e);
    if (m.combat===turn.combat.id && m.source===turn.source.id && !m.end && !m.focus &&
        m.rounds===1 && ['dodge','patient-defense','steady-aim','reckless-attack','countercharm'].includes(m.key))
      await dropTrait(e,guard);
  }
}
export async function startTimeStop(ctx,turn,paid,count,guard) {
  await nextPersonalTurn(turn,guard);
  guard();
  const prior=readTokenMovementBudget(ctx,turn.source.document)?.historyCost??0;
  // Restore only the unspent part of the original turn, never the slot or
  // action used to cast the spell. Keep the latest reaction expenditure.
  const resume=(data,m)=>({...paid,id:data.id,reaction:data.reaction,reactionPending:data.reactionPending,
    timeStop:segment(turn,{...m,ended:true},prior)});
  return fresh(turn,paid.id,newClock(ctx,turn,paid.id,count,resume));
}
export function timeActions(ctx,turn) {
  const m=stoppedTime(turn.combat);
  if (!m || m.token!==turn.source.id || ctx.game.user.isGM && !clockVerified(ctx.game,turn,m)) return [];
  const mode={price:'free',target:'self',timeStop:true};
  const actions=[{...mode,key:'time-end',title:'时间停止 · 返回施法回合',detail:'放弃剩余额外回合，保留施法前未用的额度'}];
  if (m.index<m.count) actions.unshift({...mode,key:'time-next',title:'时间停止 · 进入额外回合 '+(m.index+1)+' / '+m.count,
    detail:'刷新自己的动作、附赠、反应和移动，保持原生先攻顺序'});
  return actions;
}
export function planTimeAction(ctx,turn,action) {
  const patch={};
  return {action,target:turn.source,patch,async run(env,guard) {
    guard();
    const m=stoppedTime(turn.combat),reserved=recordFor(turn.combat,turn.current);
    if (!m || !reserved?.pending || !clockVerified(ctx.game,turn,m)) throw Error('时间停止的回合未确认');
    if (action.key==='time-next') {
      await nextPersonalTurn(turn,guard);
      guard();
      Object.assign(patch,fresh(turn,reserved.id,stepClock(ctx,turn,m)));
    }
    else endStoppedTime(turn);
    return {hits:[],audit:['已结束额外回合 '+m.index+' / '+m.count]};
  }};
}
export async function finishTimeMove(ctx,doc,mark,guard) {
  const combat=ctx.game.combat,m=stoppedTime(combat);
  if (!m || m.cast!==mark.cast || m.index!==mark.index || doc!==ctx.canvas.tokens.get(m.token)?.document) return;
  const turn=tokenResources(ctx,doc.object??ctx.canvas.tokens.get(doc.id),ctx.game.user);
  if (!turn || turn.record?.pending || turn.record?.reactionPending || !turn.record?.timeStop) return;
  guard();
  await saveResources(turn,{...turn.record});
}
