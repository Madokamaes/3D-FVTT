import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { attackCover, feet } from './basic-attack-rules.js';
import { collisionTest, obscured, poseStamp } from './basic-attack.js';
import { combatantFor } from './combat-resources.js';
import { measureAttackDistance } from './continuous-range.js';
import { weaponEnchant } from './class-weapon-enchant.js';
import { dropTrait, trait, traitsOf } from './class-features.js';
import { smiteDC } from './class-smite-cards.js';
import { combatRoll } from './combat-impact.js';
import { savePlan, rollSave } from './spell-saves.js';
import { saveRolls } from './class-inspiration.js';
import { resolveDamage, endFocus } from './spell-damage.js';
import { confirmSpells } from './spell-results.js';
import { rewardDefeat } from './class-defeat.js';
import { weaponCondition } from './weapon-spell-effects.js';

const valid=v=>{if (!v) throw Error('神圣武器、持有者或爆发目标已变化，请重新选择');};

// The burst originates at the actual recipient of the enchantment. Its
// owner chooses visible targets. Never infer a weapon from the request.
export function holyChoice(ctx,turn) {
  const {actor,source,scene,combat}=turn;
  const focus=[...actor.concentration?.effects??[]].find(e=>e.flags?.[ID]?.concentration?.source===source.id);
  if (!focus) return;
  const item=[...actor.items.values()].find(i=>i.uuid===focus.origin && i.system.identifier==='holy-weapon');
  const dc=item && smiteDC(item);
  if (!dc) return;
  for (const holder of ctx.canvas.tokens.placeables) {
    const owner=holder.document.actor;
    if (!owner || holder.document.hidden || holder.document.isSecret || holder.document.disposition===-2 ||
        !ctx.game.user.isGM && (!holder.isVisible || !holder.visible)) continue;
    const e=traitsOf(owner).find(e=>{
      const m=trait(e);
      return m.key==='holy-weapon' && m.focus===focus.id && m.source===source.id;
    });
    if (!e) continue;
    const eligible=()=>weaponEnchant(ctx,{actor:owner,source:holder,combat},owner.items.get(trait(e).weapon))?.effect===e;
    if (!eligible()) continue;
    const origin=poseStamp(holder);
    return {key:'holy-burst',title:'神圣武器 · 解散爆发',price:'bonus',target:'enemy',item,holyFocus:focus,e,dc,
      detail:'结束专注 · 持有者周围 30 尺 · 体质豁免 · 4d8 光耀，失败时目盲',disabled:turn.bonus?'附赠动作已用':'',
      checkReach(token) {
        const hit=measureAttackDistance({actionType:'rsak'},holder,token,scene);
        const sight=measureAttackDistance({actionType:'rsak'},source,token,scene);
        valid(eligible() && origin===poseStamp(holder) && combatantFor(ctx,token) && hit && sight &&
          hit.distance*feet(scene.grid.units)<=30.0001 && !actor.statuses.has('blinded') &&
          !obscured(scene,sight.origin,actor.statuses) && !obscured(scene,sight.dest,token.document.actor.statuses) &&
          [sight,hit].every(g=>attackCover(g,scene.grid,collisionTest(ctx))!==Infinity));
      }};
  }
}

export function holyPlan(ctx,turn,action,request,target,validate) {
  const {item,holyFocus:focus,e,dc}=action, ids=request.allies;
  valid(Array.isArray(ids) && ids.length>0 && ids.length<=64 && ids[0].token===target.id &&
    ids.every(i=>typeof i?.token==='string') && new Set(ids.map(i=>i.token)).size===ids.length);
  const entries=ids.map(({token:id,position})=>{
    const token=ctx.canvas.tokens.get(id);
    validate(token);
    valid(poseStamp(token)===position);
    const actor=token.document.actor;
    const plan=savePlan(actor,{item,statuses:[{status:'blinded'}],save:{ability:'con',dc,onSave:'half'}},
      0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    return {token,actor,position,plan};
  });
  valid(new Set(entries.map(t=>t.actor)).size===entries.length);
  return async(env,guard,rolls,hits)=>{
    const check=entry=>{
      guard();
      if (entry) valid(ctx.canvas.tokens.get(entry.token.id)===entry.token && entry.token.document.actor===entry.actor &&
        poseStamp(entry.token)===entry.position && !entry.token.document.hidden && !entry.token.document.isSecret);
    };
    for (const entry of entries) {check(entry);validate(entry.token);}
    await endFocus(turn.actor,focus.id);
    await dropTrait(e,guard);
    const roll=await combatRoll(ctx,'4d8','radiant'), n=roll.total;
    rolls.push(roll);
    const affected=[];
    for (const entry of entries) {
      check(entry);
      const save=await rollSave(entry.actor,entry.plan,ctx,()=>check(entry));
      rolls.push(...saveRolls(save));
      valid(typeof save.success==='boolean');
      affected.push({entry,save,multiplier:save.success?0.5:1});
    }
    const apply=ctx.game.settings.get(ID,'basicAttacks')!=='confirm' || await (env.approve??confirmSpells)(n,affected);
    const cast=env.newId();
    for (const {entry,save,multiplier} of affected) {
      const {actor,token}=entry, row={save,effects:[]};
      check(entry);
      if (apply) {
        row.damage=[{type:'radiant',value:n,properties:new Set(['mgc'])}];row.total=n;
        await resolveDamage(ctx,env.hooks,actor,row,guard,multiplier);
        rolls.push(...row.focusRolls??[]);
        if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,request,guard);
      } else row.effects.push('GM 未应用伤害');
      if (save.success===false && !row.dropped && !actor.statuses.has('dead')) {
        const applied=await weaponCondition(ctx,turn,token,{p:{blind:true,title:'神圣武器 · 目盲'},item,cast,
          start:turn.combat.round,rounds:10,dc},guard);
        row.effects.push(applied?'目盲 · 回合末再豁免':'免疫目盲');
      }
      hits.push({token,row});
    }
  };
}
