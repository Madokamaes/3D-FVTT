import { activeGM,tokenResources } from '../combat-resources.js';
import { readSpell } from '../spell-activity.js';
import { rollSave,savePlan } from '../spell-saves.js';
import { approvedTransit,transitBarriers,transitSuppressed } from '../spell-barriers.js';
import { preparedCard } from './prepared-cards.js';

// A validated, paid native landing ticket is consumed even on a failed
// escape. No stored "success" flag and no reusable teleport permission.
export async function cageTransit(getContext,doc,destination,move) {
  const ctx=getContext(),exits=transitBarriers(ctx,doc,destination);
  if (transitSuppressed(ctx,doc,destination))
    return {moved:false,denied:true,message:'反魔法场阻止这次传送，资源已消耗。'};
  if (!exits.length) return {moved:await move()};
  const {combat}=ctx.game,{actor}=doc, {x,y,elevation}=doc._source??doc;
  const {round,turn}=combat;
  const changed=()=>{throw Error('无法核对力场监牢或防护法阵的传送条件，须由当前 GM 裁定');};
  const check=()=>{
    const live=getContext(),p=doc._source??doc;
    if (!activeGM(live.game) || !live.game.socket?.connected || live.game.paused ||
        live.game.combat!==combat || !combat.started || combat.round!==round || combat.turn!==turn ||
        doc.parent!==live.canvas.scene || live.canvas.tokens.get(doc.id)?.document!==doc ||
        doc.actor!==actor || p.x!==x || p.y!==y || p.elevation!==elevation || !doc.canUserModify(live.game.user,'update')) changed();
    const current=transitBarriers(live,doc,destination);
    if (transitSuppressed(live,doc,destination) || current.length!==exits.length ||
        exits.some(w=>!current.some(q=>q.cast===w.cast && q.kind===w.kind && q.ref.plane===w.ref.plane &&
          q.ref.long?.dc===w.ref.long?.dc && q.ref.long?.variant===w.ref.long?.variant))) changed();
  };
  for (const {ref,kind} of exits) {
    check();
    const source=ctx.canvas.tokens.get(ref.source),owner=source && tokenResources(ctx,source);
    const item=owner?.actor.items.get(ref.item);
    const circle=kind==='magic-circle',label=circle?'防护法阵':'力场监牢';
    if (!item || owner.actor.id!==ref.actor || item.system.identifier!==(circle?'magic-circle':'forcecage') ||
        (item._stats?.modifiedTime??null)!==ref.revision) changed();
    const a=item.system.activities.get(ref.activity);
    if (circle && (preparedCard(ctx.game,a)?.id!==kind || ref.long.dc<1 || ref.long.dc>60)) changed();
    const spell=circle?{item,save:{ability:'cha',dc:ref.long.dc,onSave:'none'},statuses:[]}:
      readSpell(ctx,owner,a,null,ref.level);
    if (!circle && !spell.when.cage || spell.save?.ability!=='cha' || !Number.isInteger(spell.save.dc)) changed();
    const verify=()=>{
      check();
      if (owner.actor.items.get(ref.item)!==item || (item._stats?.modifiedTime??null)!==ref.revision) changed();
    };
    const plan=savePlan(actor,spell,0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    const result=await rollSave(actor,plan,ctx,verify);
    verify();
    globalThis.ui?.notifications?.info?.(label+' · '+result.label);
    if (!result.success) return {moved:false,denied:true,message:label+' · 魅力豁免失败，本次传送已消耗，人物留在原地。'};
  }
  check();
  return {moved:await approvedTransit(doc,destination,exits,move)};
}
