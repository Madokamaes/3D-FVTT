import { feet } from '../basic-attack-rules.js';
import { tokenResources } from '../combat-resources.js';
import { rollCheck,testLabel } from '../combat-tests.js';
import { inspire } from '../class-inspiration.js';
import { planPush,moveBody } from '../combat-motion.js';
import { readSpell } from '../spell-activity.js';
import { conditionOf,concentrationOf,effectsOf,removeConditions } from '../spell-effects.js';
import { barriers,vortexReach,intersectsBody,spellSuppressed } from '../spell-barriers.js';
import { spellBody } from '../spell-volume.js';
import { longZoneSpell } from './long-zone-profiles.js';

// Resolve the pull once when the whirlpool is formed. A resulting confirmed
// move into its mouth goes through the normal first-entry hook, never a second
// immediate damage pass. Water surface and extent were checked before payment.
export async function pullWhirlpool(ctx,env,{turn,plan,id,focus},guard) {
  const {scene,combat,source}=turn, {grid,volume,origin,collision}=plan;
  const check=()=>{
    guard();
    if (ctx.game.combat!==combat || !combat.started || !barriers(ctx).some(w=>w.cast===id && w.kind==='vortex') ||
        turn.actor.effects.get(focus.id)!==focus || focus.disabled || focus.isSuppressed ||
        concentrationOf(focus)?.cast!==id) throw Error('操控水体的漩涡已失效');
  };
  check();
  const targets=[];
  for (const token of ctx.canvas.tokens.placeables) {
    const doc=token.document;
    if (token.isPreview || !doc?.actor || doc.parent!==scene || doc.movementAction==='fly') continue;
    const body=spellBody(token,grid),axis=vortexReach(volume,grid,body);
    if (!axis || !axis.distance) continue;
    const z=Math.min(origin.elevation,body.top);
    if (collision({x:origin.x,y:origin.y,z},{x:body.x,y:body.y,z})) continue;
    targets.push({token,axis});
  }
  if (targets.length>64) throw Error('漩涡影响的人物过多，请 GM 核对牵引');
  // Do not have a neighbour move into a square before its original occupant.
  targets.sort((a,b)=>a.axis.distance-b.axis.distance);
  for (const {token,axis} of targets) {
    check();
    const position=vortexReach(volume,grid,spellBody(token,grid));
    if (position?.x!==axis.x || position?.y!==axis.y) throw Error('牵引前人物已移动');
    const length=Math.min(10,axis.distance*grid.distance*feet(grid.units));
    const dest=planPush(ctx,source,token,length,false,axis);
    if (dest && !await moveBody(env,token,[dest],check)) throw Error('未确认漩涡牵引移动');
  }
}

function candidate(ctx,turn) {
  const {actor,source,scene,combat}=turn;
  if (!combat?.started) return;
  let result;
  for (const {kind,cast,ref,v,fields} of barriers(ctx)) {
    const wave=kind==='wave';
    if (!wave && (kind!=='vortex' || source.document.movementAction==='fly')) continue;
    const body=spellBody(source,scene.grid);
    if (spellSuppressed(fields,body) || !(wave?intersectsBody(v,scene.grid,body):vortexReach(v,scene.grid,body))) continue;
    if (result) return; // Overlapping whirlpools need an explicit GM ruling.
    const trapped=effectsOf(actor).filter(e=>{
      const tag=conditionOf(e);
      return tag?.caught && tag.combat===combat.id && tag.cast===cast && tag.focus===ref.focus &&
        tag.source===ref.source && !e.disabled && !e.isSuppressed && !e.transfer;
    });
    result={cast,ref,trapped,wave};
  }
  return result;
}

export function swimChoice(ctx,turn) {
  const choice=candidate(ctx,turn);
  if (!choice) return;
  const caught=choice.trapped.length>0;
  return {key:'swim-away',target:'self',price:caught?'action':'free',title:choice.wave?'海啸 · 游泳检定':'游离漩涡',
    disabled:turn.record?.vortexRoll===choice.cast?'本回合已尝试游离':caught && turn.action?'主动作已用':
      !turn.actor.system.skills?.ath || typeof turn.actor.rollSkill!=='function'?'未取得原生运动检定':'',
    detail:(caught?'受困 · 力量（运动）劣势':'力量（运动）')+'检定通过后，本回合可向外游动'};
}

export function planSwim(ctx,turn,action,target) {
  const initial=candidate(ctx,turn),caught=!!initial?.trapped.length;
  if (!ctx.game.user.isGM || target!==turn.source || !initial || turn.record?.vortexRoll===initial.cast ||
      (caught?turn.action || action.price!=='action':action.price!=='free')) throw Error('游离漩涡的动作条件已改变');
  const {ref,cast,trapped,wave}=initial;
  function verify() {
    const current=candidate(ctx,turn);
    const origin=ctx.canvas.tokens.get(ref.source),owner=origin && tokenResources(ctx,origin);
    const item=owner?.actor?.items.get(ref.item),focus=owner?.actor?.effects.get(ref.focus);
    if (current?.cast!==cast || owner?.actor?.id!==ref.actor || owner.combat!==turn.combat ||
        concentrationOf(focus)?.cast!==cast || focus.disabled || focus.isSuppressed ||
        item?.system.identifier!==(wave?'tsunami':'control-water') || (item._stats?.modifiedTime??null)!==ref.revision ||
        current.trapped.length!==trapped.length || trapped.some(e=>!current.trapped.includes(e) ||
          e.origin!==focus.uuid || e.changes?.length || e.statuses?.size)) throw Error('无法核对漩涡来源或受困状态');
    const activity=item.system.activities.get(ref.activity);
    if (wave) return longZoneSpell(ctx,owner,activity,ref).save.dc;
    const spell=readSpell(ctx,owner,activity,null,ref.level);
    if (!spell.when.vortex || !spell.concentration || !Number.isInteger(spell.save?.dc)) throw Error('无法核对漩涡法术难度');
    return spell.save.dc;
  }
  const dc=verify();
  const patch={...(caught?{action:'other'}:{}),vortexRoll:cast,swam:false};
  return {patch,async run(env,guard) {
    const check=()=>{
      guard();
      if (verify()!==dc) throw Error('漩涡难度已经变化');
    };
    check();
    const roll=await rollCheck(ctx,turn.actor,{ability:'str',skill:'ath',source:turn.source,target:dc,check,caught});
    check();
    const bonus=await inspire(ctx,turn.actor,roll.total,dc,check);
    check();
    const total=roll.total+(bonus?.total??0);
    patch.swam=total>=dc;
    if (caught && patch.swam) await removeConditions(turn.actor,trapped,guard);
    return {rolls:[roll,...(bonus?[bonus]:[])],hits:[{token:target,row:{
      notes:['力量（运动）'+testLabel(roll)+' '+total+' / DC '+dc],
      effects:[patch.swam?'游离成功 · 本回合可向外游动':'游离失败']}}]};
  }};
}
