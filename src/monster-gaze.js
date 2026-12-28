import { gazeRule } from './abilities/monsters.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { unseen } from './basic-attack-rules.js';
import { obscured } from './basic-attack.js';
import { spellBody } from './spell-volume.js';
import { applyConditions, conditionData, effectsOf } from './spell-effects.js';
import { isScripted } from './class-features.js';
import { changed, monsterTurn } from './monster-authority.js';

const gaze=spell=>spell.item?.type==='feat' && gazeRule(spell.item.flags?.[ID]?.combat?.gaze);
const marker=e=>e.flags?.[ID]?.gazeImmunity;
const sameSource=(actor,item)=>effectsOf(actor).filter(e=>marker(e) && e.origin===item.uuid);
const active=(effect,now,duration)=>!effect.disabled && !effect.isSuppressed &&
  Number.isFinite(marker(effect)?.since) && now-marker(effect).since<duration;

// The usual direct-aim plan already checks the caster's range, visibility
// and cover. A gaze requires the recipient to see the source as well.
export function monsterTargetReason(ctx,source,spell,token) {
  const rule=gaze(spell);
  if (!rule) return;
  const duration=rule.immunity;
  const {item}=spell, now=ctx.game.time.worldTime, actor=token.document.actor;
  if (!ctx.game.user.isGM || !item.uuid || !Number.isFinite(now) || item.actor!==source.document.actor ||
    !spell.magical || spell.damage || spell.concentration || spell.shape.kind!=='token' ||
    spell.when.rounds!==rule.rounds || spell.save?.ability!==rule.save || spell.save.onSave!=='none' ||
    spell.statuses.length!==1 || spell.statuses[0].status!==rule.status || spell.statuses[0].onSave ||
    isScripted(item,spell.activity) || !monsterTurn(ctx,item.actor))
    return '凝视条件未确认，请 GM 核对';
  if (source===token || [source,token].some(t=>{
    const d=t.document, s=d.actor.statuses;
    return d.hidden || d.isSecret || d.disposition===-2 || unseen(s) || s.has('blinded') || s.has('unconscious') ||
      obscured(ctx.canvas.scene,spellBody(t,ctx.canvas.scene.grid),s);
  })) return '凝视要求彼此可见';
  if (sameSource(actor,item).some(e=>active(e,now,duration))) return '目标在 24 小时内免疫该来源的凝视';
}

export async function applyMonsterSave(ctx,cast,row,check) {
  const {spell}=cast;
  const rule=gaze(spell);
  if (!rule) return;
  const duration=rule.immunity;
  const {save,entry}=row, {token,actor}=entry, {item}=spell;
  const guard=()=>{
    check(entry);
    if (actor!==token.document.actor || cast.turn.actor.items.get(item.id)!==item ||
      monsterTargetReason(ctx,cast.turn.source,spell,token)) changed();
  };
  guard();
  if (save?.needsReview || typeof save?.success!=='boolean') changed();
  if (save.success) {
    // The marker has no changes or statuses, survives combat ending, and
    // cannot protect against a second mummy carrying the same Item ID.
    const since=ctx.game.time.worldTime;
    const data={name:'凝视免疫 · 24 小时',origin:item.uuid,disabled:false,transfer:false,
      changes:[],statuses:[],duration:{seconds:duration,startTime:since},flags:{[ID]:{gazeImmunity:{since}}}};
    let effect=sameSource(actor,item).find(e=>!e.disabled && !e.isSuppressed && !e.statuses?.size &&
      !e.changes?.length && !isScripted(e) && typeof e.update==='function');
    if (effect) await effect.update(data);
    else [effect]=await actor.createEmbeddedDocuments('ActiveEffect',[data]);
    check(entry);
    if (!effect?.id || actor.effects.get(effect.id)!==effect || effect.origin!==item.uuid ||
      marker(effect)?.since!==since || !active(effect,since,duration)) changed();
    return ['24 小时内免疫该来源的凝视'];
  }
  const total=save.roll?.total+(save.bonus?.total??0);
  if (!Number.isFinite(total)) changed();
  const statuses=[...spell.statuses];
  if (spell.save.dc-total>=rule.failureBy) statuses.push({status:rule.extra,onSave:false});
  const resolved={...spell,statuses,when:{...spell.when,untilEnd:true}};
  const conditions=await conditionData(ctx,resolved);
  guard();
  return applyConditions(ctx,{...cast,spell:resolved,conditions},entry,false,guard);
}
