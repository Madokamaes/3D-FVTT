import { creatureType } from './combat-creature.js';
import { passive, levelOf, ongoing, trait, matchesCost } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { attackCover, feet, incapacitated, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { collisionTest } from './basic-attack.js';
import { silenced, spellRestriction } from './combat-resources.js';

// A performance is audible, not a permanent modifier on the recipient.
// Roll against the current positions, not the list of allies when it began.
export function hearsCountercharm(ctx,actor) {
  const {game,canvas}=ctx, c=game?.combat, tokens=canvas?.tokens?.placeables;
  if (!c?.started || !tokens || silenced(actor) || actor.statuses?.has('deafened') ||
    spellRestriction(actor,c,'banished')) return false;
  const matches=tokens.filter(t=>!t.isPreview && t.document?.parent===canvas.scene && t.document.actor===actor);
  if (matches.length!==1) return false;
  const [target]=matches;
  for (const token of tokens) {
    const doc=token.document;
    if (!doc || token.isPreview || doc.parent!==canvas.scene || doc.disposition!==target.document.disposition ||
      !game.user?.isGM && (doc.hidden || doc.isSecret || doc.disposition===-2 || !token.visible || !token.isVisible ||
      !doc.actor?.testUserPermission?.(game.user,'OWNER'))) continue;
    const source=doc.actor, e=ongoing(source,'countercharm'), m=trait(e);
    if (!m || m.combat!==c.id || m.source!==token.id || m.modern || !m.end || m.rounds!==1 ||
      !Number.isInteger(m.start) || c.round<m.start || c.round>m.start+1 ||
      silenced(source) || incapacitated(source.statuses) || spellRestriction(source,c,'noSpeak') ||
      spellRestriction(source,c,'banished')) continue;
    const index=c.turns.findIndex(t=>t.tokenId===token.id);
    if (index<0 || c.round===m.start+1 && c.turn>index || levelOf(source,'bard')<6) continue;
    const item=passive(source,'countercharm');
    if (!item || item.uuid!==e.origin || modernRules(game,item) || !matchesCost(item,null,'action',{game})) continue;
    if (token===target) return true;
    if (spellRestriction(actor,c,'sealed') || spellRestriction(source,c,'sealed')) continue;
    const g=measureAttackDistance({actionType:'rsak'},token,target,canvas.scene), {grid}=canvas.scene;
    if (g && g.distance*feet(grid.units)<=30+1e-6 && attackCover(g,grid,collisionTest(ctx))!==Infinity) return true;
  }
  return false;
}

// Resolve from the live 3D positions. Do not add permanent bonuses to the
// recipient, stack two sources, or inspect an unseen party member's items.
export function auraSources(ctx,key) {
  const sources=[];
  for (const token of ctx?.canvas?.tokens?.placeables ?? []) {
    const doc=token.document;
    if (token.isPreview || !doc || doc.parent!==ctx.canvas.scene || !ctx.game.user?.isGM &&
      (doc.hidden || doc.isSecret || doc.disposition===-2 || !token.visible || !token.isVisible)) continue;
    const actor=doc.actor;
    if (!actor?.items?.values || actor.statuses?.has('dead') || spellRestriction(actor,ctx.game.combat,'banished') || !ctx.game.user?.isGM &&
      (!actor.testUserPermission?.(ctx.game.user,key==='aura-of-protection'?'OBSERVER':'OWNER') || unseen(actor.statuses))) continue;
    const level=levelOf(actor,'paladin'), mod=actor.system.abilities?.cha?.mod;
    if (level<(key==='aura-of-courage'?10:key==='aura-of-protection'?6:7) || !Number.isFinite(mod)) continue;
    const item=passive(actor,key);
    if (!item || item.dependentOrigin?.active===false ||
      key==='aura-of-warding' && modernRules(ctx.game,item) || key!=='aura-of-hate' && (actor.statuses?.has('unconscious') ||
      modernRules(ctx.game,item) && incapacitated(actor.statuses))) continue;
    sources.push({token,item,radius:level>=18?30:10,bonus:Math.max(1,mod)});
  }
  return sources;
}

export function auraAt(ctx,target,key,sources=auraSources(ctx,key)) {
  if (!sources.length || !target?.document.actor) return 0;
  const actor=target.document.actor, protection=key!=='aura-of-hate';
  const effects=actor.appliedEffects ?? actor.effects?.values?.() ?? [];
  let included=0;
  if (['aura-of-protection','aura-of-hate'].includes(key)) for (const e of effects) {
    if (e.disabled || e.isSuppressed) continue;
    const changes=e.changes?.filter(c=>c.key===(protection?'system.bonuses.abilities.save':'system.bonuses.mwak.damage'));
    if (!changes?.length) continue;
    const source=sources.find(({item})=>e.parent===item || item.uuid && (item.uuid===e.origin || e.origin?.startsWith(item.uuid+'.')));
    if (!source) {
      if (sources.some(({item})=>item.name && item.name===e.name)) return 0;
      continue;
    }
    // The prepared roll already contains a native transfer effect. Only
    // top up a known additive value. Leave other formulas to their author.
    const [change]=changes, text=String(change.value).replace(/\s/g,'').replace(/^\+/,'');
    if (!protection || changes.length!==1 || change.mode!==2) return 0;
    if (/^\d+$/.test(text)) included+=Number(text);
    else if (text==='@abilities.cha.mod' && source.token.document.actor===actor) included+=actor.system.abilities.cha.mod;
    else return 0;
  }
  let best=0;
  for (const {token,radius,bonus} of sources) {
    if (target!==token) {
      if (spellRestriction(actor,ctx.game.combat,'banished') || spellRestriction(actor,ctx.game.combat,'sealed') ||
        spellRestriction(token.document.actor,ctx.game.combat,'sealed')) continue;
      if (protection ? token.document.disposition!==target.document.disposition :
        !['fiend','undead'].includes(creatureType(actor))) continue;
      const {scene}=ctx.canvas;
      const g=measureAttackDistance({actionType:'rsak'},token,target,scene);
      if (!g || g.distance*feet(scene.grid.units)>radius+1e-6 ||
        attackCover(g,scene.grid,collisionTest(ctx))===Infinity) continue;
    }
    best=Math.max(best,bonus);
  }
  return best>0?Math.max(0,best-included):0;
}
export const protectedFromFear=(ctx,token)=>auraAt(ctx,token,'aura-of-courage')>0;
export const protectedFromCharm=(ctx,token)=>auraAt(ctx,token,'aura-of-devotion')>0;

export function saveAura(ctx,actor) {
  const matches=ctx?.canvas?.tokens?.placeables?.filter(t=>!t.isPreview && t.document.actor===actor);
  return matches?.length===1?auraAt(ctx,matches[0],'aura-of-protection'):0;
}

// The native concentration and death-save methods both call the regular
// saving throw. Add one named term to this roll, not a persistent effect.
export function nativeSaveAura(ctx,turn,kind,r) {
  if (!['save','concentration','death'].includes(kind) || !Array.isArray(r?.parts) ||
    r.parts.includes('@fvtt3dAura') || r.data?.fvtt3dAura!=null || r.options?.fvtt3dInternal ||
    turn?.source?.document?.actor!==turn?.actor || !turn?.actor) return;
  let bonus;
  try { bonus=auraAt(ctx,turn.source,'aura-of-protection'); }
  catch { return; } // Missing Levels geometry must not cancel a sheet roll.
  if (bonus>0) {
    (r.data??={}).fvtt3dAura=bonus;
    r.parts.push('@fvtt3dAura');
    return bonus;
  }
}
