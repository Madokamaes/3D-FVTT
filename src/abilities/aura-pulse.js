import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { auraAt } from '../class-auras.js';
import { tokenResources,spellRestriction } from '../combat-resources.js';
import { spellBody } from '../spell-volume.js';
import { concentrationOf,conditionData } from '../spell-effects.js';
import { targetingContext,relation } from '../spell-targets.js';
import { spellSuppressed,globeBlocks,planeOf } from '../spell-barriers.js';
import { areaPoint } from '../template-volume.js';
import { savePlan } from '../spell-saves.js';
import { prepareSpellDamage } from '../spell-damage.js';
import { resolveTargets,reportCast,confirmSpells } from '../spell-results.js';
import { directedSpell,authority,check } from './directed-cards.js';

export function liveAura(ctx,id) {
  const c=ctx.game.combat,scene=ctx.canvas.scene,r=c?.flags?.[ID]?.areas?.[id];
  if (!c?.started || !r || r.scene!==scene?.id || !['antipathysympathy','illusory-dragon'].includes(r.long?.id)) return;
  const doc=scene.templates.get(r.template),source=ctx.canvas.tokens.get(r.source);
  const turn=source && tokenResources(ctx,source),item=turn?.actor.items.get(r.item),a=item?.system.activities.get(r.activity);
  if (!a || turn.actor.id!==r.actor || turn.combat!==c || (item._stats?.modifiedTime??null)!==r.revision ||
    !doc || doc.hidden || doc.flags?.[ID]?.volume?.cast!==id || doc.flags[ID].volume.combat!==c.id || planeOf(doc)!==r.plane) return;
  const spell=directedSpell(ctx,turn,a,r),point=areaPoint(doc,scene.grid),focus=turn.actor.effects.get(r.focus);
  if (!point || Object.keys(spell.shape).some(k=>spell.shape[k]!==doc.flags[ID].volume.shape[k]) ||
      spell.concentration && (!focus || concentrationOf(focus)?.cast!==id || focus.disabled || focus.isSuppressed)) return;
  const plan=targetingContext(ctx,source,spell,point,r.globeKeys??[]);
  return {id,doc,ref:r,turn,spell,focus,plan:{...plan,point}};
}

export function auraTarget(ctx,cast,token) {
  const {turn,spell,plan}=cast;
  const actor=token.document.actor;
  if (token.isPreview || token.document.parent!==turn.scene || !['npc','character'].includes(actor?.type) ||
      actor.statuses.has('dead') || spellRestriction(actor,turn.combat,'banished') || spellRestriction(actor,turn.combat,'sealed')) return;
  const body=spellBody(token,plan.grid);
  if (spellSuppressed(plan.fields,body) || globeBlocks(plan,body)) return;
  const save=savePlan(actor,spell,0,plan.config,auraAt(ctx,token,'aura-of-protection',plan.auras),ctx.game);
  return {token,actor,body,side:relation(turn.source,token),save};
}

export async function auraPulse(ctx,env,cast,entries,guard,title) {
  check(entries.length<=64 && new Set(entries.map(e=>e.actor)).size===entries.length,'影响人数超过 64 人或含重复角色');
  if (!entries.length) return [];
  const spell=cast.spell;
  const checkLive=entry=>{
    guard();authority(ctx,cast.turn);
    if (entry) check(ctx.canvas.tokens.get(entry.token.id)===entry.token && entry.actor===entry.token.document.actor);
  };
  const current={...cast,plan:{...cast.plan,targets:entries},conditions:await conditionData(ctx,spell),
    damageConfig:prepareSpellDamage(spell,ctx)};
  const outcome=await resolveTargets(ctx,current,entries,{...env,check:checkLive,approve:env.approve??confirmSpells});
  await reportCast(ctx,current,outcome,env.post,{privateOnly:true,pulse:title});
  check(!outcome.rows.some(r=>r.needsReview),'区域豁免回执未确认，须主 GM 核对');
  return outcome.rows;
}
