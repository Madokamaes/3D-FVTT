import { saveAura } from './class-auras.js';
import { blockedRecovery, deathState, setDeathState } from './combat-death.js';
import { transition } from './combat-handoff.js';
import { healActor } from './combat-impact.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { gameRules } from './combat-rulings.js';
import { d20Conditions, singleD20, testConfig, testLabel } from './combat-tests.js';
import { audit, monsterTurn, ready } from './monster-authority.js';
import { controlledNpc } from './monster-passives.js';

const interrupted='死亡豁免未确认，请 GM 核对掷骰、生命及成功和失败次数。不会自动重投。';
const changed=()=>{throw Error(interrupted);};
const clock=participant=>participant.flags?.[ID]?.deathClock;
const eligible=ctx=>ready(ctx) && gameRules(ctx) && !ctx.gmVisionPreview;
const dying=state=>state.down && !state.stable && !state.dead;

async function rollSave(env,ctx,turn,check) {
  const {actor}=turn, before=deathState(actor);
  // 采用 dnd5e 死亡豁免相同的无属性豁免入口，只让系统负责掷骰。
  const conditions=d20Conditions(ctx,actor,{kind:'death',source:turn.source});
  const config=testConfig(ctx,conditions,saveAura(ctx,actor));
  const r=config.rolls[0], death=actor.system.attributes.death;
  if (death?.bonuses?.save) r.parts.push(death.bonuses.save);
  if (actor.getFlag('dnd5e','diamondSoul')) r.parts.push(String(actor.system.attributes.prof));
  const roll=singleD20(await actor.rollSavingThrow({...config,target:10,hookNames:['deathSave']},
    {configure:false},{create:false,rollMode:'selfroll'}));
  check();
  const face=roll.d20?.total, now=deathState(actor);
  if (!roll._evaluated || !Number.isInteger(face) || face<1 || face>20 || !dying(now) ||
      now.success!==before.success || now.failure!==before.failure) changed();
  const blocked=face===20 && blockedRecovery(actor,turn.combat);
  let result;
  if (face===20 && !blocked) {
    const healed=await healActor(actor,1,'healing',env.hooks,check);
    if (healed.amount!==1 || actor.system.attributes.hp.value!==1) changed();
    result='恢复 1 点生命';
  } else {
    const pass=face===20 || face!==1 && roll.total>=10;
    const state=await setDeathState(ctx,actor,{success:now.success+Number(pass),
      failure:now.failure+(face===1?2:Number(!pass))},check);
    result=state.dead?'死亡':state.stable?'伤势稳定':state.success+' 次成功，'+state.failure+' 次失败';
  }
  check();
  const summary=['死亡豁免',testLabel(roll,conditions),face===roll.total?face:face+'（合计 '+roll.total+'）',
    blocked && blocked+'，改记一次成功',result].filter(Boolean).join(' · ');
  await audit(env,turn,summary,[roll]);
  check();
  if (ctx.offlineCombat) ctx.onDeathSave?.(turn.source,face,before,summary);
}

export function installDeathTurns(env) {
  const {hooks,getContext,areas}=env;
  const running=new WeakSet(), seen=new WeakMap();
  // 先把待确认标记写入原生参战者。先攻重排、交接 GM 和重连都沿用同一条记录。
  function resume() {
    const ctx=getContext(), c=ctx.game.combat;
    if (!eligible(ctx) || areas.review || c.scene && (c.scene.id??c.scene)!==ctx.canvas.scene?.id) return;
    if (c.turns?.some(p=>clock(p)?.pending && !running.has(p)))
      areas.flagReview(c,ctx.canvas.scene,interrupted);
  }
  hooks.on('canvasReady',resume);
  hooks.on('userConnected',resume);
  getContext().game.socket?.on?.('connect',resume);
  resume();
  hooks.on('combatTurnChange',(combat,previous,after)=>{
    const ctx=getContext(), {prev,next}=transition(previous,after), p=combat.combatant;
    if (!eligible(ctx) || areas.review || ctx.game.combat!==combat || !next?.combatantId ||
        p?.id!==next.combatantId || p.tokenId!==next.tokenId || combat.round!==next.round ||
        combat.turn!==next.turn || next.round<1 || !prev || next.round<prev.round ||
        next.round===prev.round && next.turn<=prev.turn || p.defeated || p.isDefeated) return;
    const source=ctx.canvas.tokens.get(p.tokenId), actor=source?.document.actor;
    const {round}=next;
    if (!controlledNpc(actor) || !actor.isOwner || !dying(deathState(actor)) ||
        seen.get(p)>=round || clock(p)?.round>=round) return;
    seen.set(p,round);
    areas.enqueue(async (ctx,c,outer)=>{
      if (areas.review || clock(p)?.round>=round || !dying(deathState(actor)) ||
          ctx.offlineCombat && ctx.battleOver?.()) return;
      const id=env.newId();
      function check(pending=true) {
        outer();
        const live=getContext(), receipt=clock(p);
        if (!eligible(live) || areas.review || live.game.combat!==c || c.round!==round ||
            c.turn!==next.turn || c.combatant!==p || live.canvas.tokens.get(p.tokenId)!==source ||
            source.document.actor!==actor || !controlledNpc(actor) || !actor.isOwner ||
            Object.values(c.flags?.[ID]?.attacks??{}).some(r=>r?.pending || r?.reactionPending) ||
            pending!==null && (receipt?.id!==id || receipt.round!==round || receipt.pending!==pending)) changed();
      }
      running.add(p);
      try {
        check(null);
        const turn=monsterTurn(ctx,actor);
        if (turn?.current!==p || turn.source!==source) changed();
        if (!await p.setFlag(ID,'deathClock',{round,id,pending:true})) changed();
        check();
        if (!dying(deathState(actor)) || p.defeated || p.isDefeated) changed();
        await rollSave(env,ctx,turn,check);
        if (!await p.setFlag(ID,'deathClock',{round,id,pending:false})) changed();
        check(false);
      } catch {
        if (!areas.review) areas.flagReview(c,ctx.canvas.scene,interrupted);
      } finally {running.delete(p);}
    },combat);
  });
}
