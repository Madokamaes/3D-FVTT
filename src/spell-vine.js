import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { collisionTest,obscured,poseStamp } from './basic-attack.js';
import { spellBody,bodyCenter,collisionPoint } from './spell-volume.js';
import { pointDistance } from './continuous-range.js';
import { feet } from './basic-attack-rules.js';
import { projectedToken } from './combat-reach.js';
import { planPush,moveBody } from './combat-motion.js';
import { activeGM } from './combat-resources.js';
import { grantTrait,ongoing,trait } from './class-features.js';
import { concentrating } from './spell-damage.js';
import { savePlan,rollSave } from './spell-saves.js';
import { saveRolls } from './class-inspiration.js';
import { supported } from './class-smite-cards.js';
import { breakVeil } from './class-psionics.js';

const key='grasping-vine',sources=new WeakMap();
const check=v=>{if (!v) throw Error('请核对藤蔓的施法来源、站位、30 尺距离和视线');};
function vine(ctx,turn) {
  const {actor,source,combat}=turn, e=ongoing(actor,key),m=trait(e);
  if (!e || !supported(ctx) || m.combat!==combat.id || m.source!==source.id || !ctx.allowMovement ||
      ctx.game.settings.get(ID,'spatialSpells')==='off' || combat.round>m.start+m.rounds ||
      combat.round===m.start+m.rounds && combat.turn>=combat.turns.indexOf(turn.current)) return;
  const item=actor.items.get(m.item), focus=actor.effects.get(m.focus);
  if (!item || !focus || !concentrating(actor).includes(focus) || item.system.identifier!==key ||
      item.actor!==actor || focus.origin!==item.uuid || focus.isSuppressed || focus.disabled ||
      e.origin!==focus.uuid || e.flags?.dnd5e?.dependentOn!==focus.uuid ||
      focus.flags?.[ID]?.concentration?.cast!==m.cast) return;
  const r=sources.get(e);
  if (ctx.game.user.isGM && (!activeGM(ctx.game) || !r || ctx.game.user!==r.gm || r.actor!==actor ||
      r.item!==item || r.combat!==combat || r.focus!==focus || r.revision!==e._stats?.modifiedTime ||
      r.version!==item._stats?.modifiedTime || r.stamp!==JSON.stringify(m))) return;
  return {e,m,item};
}
export function vineChoices(ctx,turn) {
  const live=vine(ctx,turn);
  return live?[{key:'vine-pull',title:'擒抱藤 · 抽拉',item:live.item,price:'bonus',target:'enemy',
    detail:'藤蔓周围 30 尺内的可见生物 · 敏捷失败时向藤蔓拉近至多 20 尺',vine:live,
    disabled:turn.bonus?'已使用附赠动作':''}]:[];
}
function read(ctx,turn,target,point) {
  const {grid}=turn.scene,b=spellBody(target,grid),s=spellBody(turn.source,grid);
  const test=collisionTest(ctx);
  check(point.elevation===b.elevation && pointDistance(b,point,grid)*feet(grid.units)<=30.0001 &&
    !turn.actor.statuses.has('blinded') && !obscured(turn.scene,b,target.document.actor.statuses) &&
    !obscured(turn.scene,s,turn.actor.statuses) && test(collisionPoint(bodyCenter(s)),collisionPoint(bodyCenter(b)))===false &&
    test(collisionPoint(point),collisionPoint(bodyCenter(b)))===false);
  return planPush(ctx,projectedToken(turn.source,point),target,20,true,{x:b.x-point.x,y:b.y-point.y});
}
export async function plantVine(ctx,cast,row,env) {
  const {turn,spell,id,focus}=cast;
  if (!row || row.needsReview || !focus || !cast.travel?.[0].vine || !concentrating(turn.actor).includes(focus)) return;
  const point=cast.travel[0].point, {item}=spell,actor=turn.actor;
  const e=await grantTrait(turn,actor,key,'擒抱藤',{item,rounds:spell.when.rounds,focus,
    data:{point,dc:spell.save.dc,item:item.id,cast:id}},env.check);
  check(e);
  sources.set(e,{gm:ctx.game.user,actor,combat:turn.combat,item,focus,version:item._stats?.modifiedTime,
    revision:e._stats?.modifiedTime,stamp:JSON.stringify(trait(e))});
  check(vine(ctx,turn)?.e===e);
  if (row.save?.success===false) {
    const dest=read(ctx,turn,row.entry.token,point);
    (row.effects??=[]).push(await env.forceStep(row.entry,dest)?'已拉向藤蔓':'藤蔓受阻或目标已在中心');
  }
  (row.effects??=[]).push('后续可用附赠动作指使藤蔓');
}
export function planVine(ctx,turn,action,target) {
  const {m,e,item}=action.vine,actor=target.document.actor;
  read(ctx,turn,target,m.point);
  const plan=savePlan(actor,{item,magical:true,statuses:[],save:{ability:'dex',dc:m.dc,onSave:'none'}},
    0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  return {action,target,patch:{bonus:true},async run(env,guard) {
    const pose=poseStamp(target);
    const verify=()=>{
      guard();
      check(vine(ctx,turn)?.e===e && ctx.canvas.tokens.get(target.id)===target &&
        actor===target.document.actor && pose===poseStamp(target));
    };
    const save=await rollSave(actor,plan,ctx,verify);
    verify();
    const row={save};
    if (!save.success) {
      const dest=read(ctx,turn,target,m.point);
      const moved=dest && await moveBody(env,target,[dest],verify);
      row.effects=[moved?'已拉向藤蔓':'藤蔓受阻或目标已在中心'];
      if (moved) env.gravity.queue(target);
    }
    await breakVeil(turn.actor,guard);
    return {hits:[{token:target,row}],rolls:saveRolls(save)};
  }};
}
