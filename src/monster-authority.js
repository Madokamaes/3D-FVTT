import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { controlledNpc } from './monster-passives.js';

export const changed=()=>{throw Error('怪物能力、战斗状态或回执已改变，请 GM 核对后再继续');};
export function ready(ctx) {
  const {game}=ctx;
  return activeGM(game) && game.user.active && !game.paused && game.socket?.connected && game.combat?.started &&
    ctx.canvas?.ready && game.system?.id==='dnd5e' && ['auto','confirm'].includes(game.settings.get(ID,'basicAttacks'));
}

// A linked NPC appearing on two initiative counts is ambiguous. It is never
// safe to choose the first Token, or to recover/pay the same pool twice.
export function monsterTurn(ctx,actor) {
  if (!controlledNpc(actor) || !ready(ctx)) return;
  const list=ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.actor===actor);
  if (list.length!==1) return;
  const turn=tokenResources(ctx,list[0]);
  if (turn && !turn.current.defeated && !turn.current.isDefeated && !actor.statuses?.has('dead')) return turn;
}

export const poolOf=(actor,key)=>{
  const p=actor.system.resources?.[key];
  if (Number.isSafeInteger(p?.max) && p.max>0 && Number.isSafeInteger(p.spent) && p.spent>=0 &&
    p.spent<p.max && p.value===p.max-p.spent) return {max:p.max,spent:p.spent,value:p.value};
};

export async function spend(turn,key,cost,pool,check) {
  check();
  const before=poolOf(turn.actor,key);
  if (!before || before.spent!==pool.spent || before.max!==pool.max ||
    !Number.isSafeInteger(cost) || cost<1 || cost>before.value) changed();
  await turn.actor.update({['system.resources.'+key+'.spent']:pool.spent+cost});
  check();
  const after=turn.actor.system.resources[key];
  if (after.max!==pool.max || after.spent!==pool.spent+cost || after.value!==pool.value-cost) changed();
}

// Only the elected GM gets details. Native roll cards, player receipts and
// public attack summaries never inherit monster decisions or hidden DCs.
export async function audit(env,turn,text,rolls=[]) {
  const ctx=env.getContext();
  if (!ready(ctx) || ctx.game.combat!==turn.combat || ctx.canvas.scene!==turn.scene) changed();
  const safe=String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('[','&#91;').replaceAll('@','&#64;');
  const message=await env.post({whisper:[ctx.game.user.id],flavor:'三维战斗 · 怪物能力',content:safe,rolls,
    speaker:{scene:turn.scene.id,actor:turn.actor.id,token:turn.source.id},flags:{[ID]:{spellAudit:env.newId()}}});
  if (!message?.id) changed();
}

// An automatic decision requires the same active GM delegation as the
// combat pilot. A closed dialog or unavailable interface means decline.
export async function choose(env,turn,kind,labels,automatic,check) {
  if (!labels.length) return -1;
  check();
  const flight=kind==='flight';
  if (env.autoReaction?.(turn,flight?'legendaryAction':kind)===true) return flight?-1:automatic;
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (!dialog?.confirm || env.getContext().offlineCombat) return -1;
  let selection=0, timer, expired=false, panel, countdown;
  const limit=performance.now()+12000;
  // DialogV2.wait may never get a render/close callback if a UI render is
  // interrupted. The decline deadline must also cover that case.
  const close=app=>Promise.resolve().then(()=>app?.close()).catch(()=>{});
  const timeout=new Promise(resolve=>{
    timer=setInterval(()=>{
      const left=Math.ceil((limit-performance.now())/1000);
      try {check();} catch {expired=true;}
      if (left<=0 || expired) {
        expired=true;clearInterval(timer);resolve(false);void close(panel);return;
      }
      if (countdown) countdown.textContent='剩余 '+left+' 秒，超时'+(flight?'留在原处':'保留资源');
    },200);
  });
  try {
    const reply=dialog.confirm({
      window:{title:flight?'振翼已结算 · 可选飞行':kind==='legendaryAction'?'其他生物回合结束 · 传奇动作':'豁免失败 · 传奇抗力'},
      content:'<p></p><select></select><small></small>',yes:{label:flight?'暂停托管，手动飞行':'使用'},
      no:{label:flight?'留在原处':'保留'},defaultYes:false,rejectClose:false,
      render:(_,app)=>{
        if (expired) {void close(app);return;}
        panel=app;
        const root=app.element.querySelector('.window-content')??app.element;
        const selector=root.querySelector('select');
        countdown=root.querySelector('small');
        root.querySelector('p').textContent=turn.source.document.name;
        selector.replaceChildren();
        for (const label of labels) {
          const option=root.ownerDocument.createElement('option');
          option.textContent=label;selector.append(option);
        }
        selector.onchange=()=>{selection=selector.selectedIndex;};
      }
    });
    const ok=await Promise.race([reply,timeout]);
    check();
    return ok && !expired && performance.now()<limit && labels[selection] ? selection : -1;
  } finally {clearInterval(timer);}
}
