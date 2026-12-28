import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { incapacitated } from './basic-attack-rules.js';
import { canSeeToken } from './combat-reach.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { sees } from './class-defense.js';
import { feat, featKey, featurePool, isScripted, keyOf, levelOf, matchesCost, nativeForm, spendPool, usableFeature } from './class-features.js';

const authorities=new WeakMap(), deciding=new WeakSet();
export function installArtifice(game,reactions) {authorities.set(game,reactions);}
const changed=()=>{throw Error('奇械师的目标、反应或职业资源已变化，请 GM 核对');};
const live=(ctx,actor)=>{
  const tokens=ctx.canvas?.tokens?.placeables?.filter(t=>canSeeToken(t) && t.document.actor===actor);
  return tokens?.length===1 ? tokens[0] : null;
};
const eligible=(turn,reactions)=>turn && !turn.reacted && !turn.reactionPending && !turn.current.hidden &&
  !turn.current.defeated && reactions.available(turn) && !incapacitated(turn.actor.statuses) &&
  turn.actor.system.attributes.hp.value>0 && !nativeForm(turn.actor);
const valid=(item)=>usableFeature(item) && !item.system.uses?.max && !item.system.activities?.size;
const hasBonus=(actor,item,pattern)=>[...(actor.appliedEffects??[]),...item.effects?.values?.()??[]]
  .some(e=>!e.disabled && !e.isSuppressed && (e.origin===item.uuid || e.parent===item) &&
    e.changes?.some(c=>pattern.test(c.key)));

// The original class pack declares the trigger in plain text on a utility.
// Recognize that declaration only. Additional costs and scripts are never inferred.
export function soul(actor) {
  if (levelOf(actor,'artificer')<20 || nativeForm(actor)) return;
  const item=feat(actor,'soul-of-artifice');
  if (!item || item.system.source?.rules==='2024' || item.system.uses?.max || item.system.uses?.autoDestroy ||
    item.flags?.[ID]?.combat?.require!=null || isScripted(item)) return;
  const aa=item.system.activities;
  if (!aa?.size) return item;
  const [a]=aa.values();
  if (aa.size===1 && a.type==='utility' && a.activation?.type==='reaction' && (a.activation.value??1)===1 &&
    (!a.activation.condition || a.activation.condition==='如果你的生命值降低到0，但没有立即死亡；解除一个注法。') &&
    !isScripted(item,a) && !a.effects?.length && !a.uses?.max && !a.consumption?.targets?.length &&
    !a.requiresConcentration && !a.isRider && !a.dependentOrigin && a.canUse!==false && a.visible!==false) return item;
}
export function artificeBonus(actor,kind,tool) {
  if (kind==='tool' && tool?.value===1 && levelOf(actor,'artificer')>=6) {
    const item=feat(actor,'tool-expertise'), prof=actor.system.attributes.prof;
    if (valid(item) && !hasBonus(actor,item,/^system\.tools\./) && Number.isInteger(prof) && prof>=2 && prof<=6)
      return prof;
  }
  if (['save','concentration','death'].includes(kind)) {
    const item=soul(actor);
    if (!item || hasBonus(actor,item,/\.save(?:\.|$)/) || /attunement/.test(actor.system.bonuses?.abilities?.save)) return 0;
    const n=[...actor.items.values()].filter(i=>i.system.attuned===true && i.system.attunement).length;
    if (n<=6 && n===actor.system.attributes.attunement?.value) return n;
  }
  return 0;
}
export function alchemy(actor) {
  if (levelOf(actor,'artificer')<5 || !valid(feat(actor,'alchemical-savant'))) return 0;
  const tools=[...actor.items.values()].some(i=>i.type==='tool' && i.system.equipped && !isScripted(i) &&
    (i.system.type?.baseItem==='alchemist' || ['alchemists-supplies','alchemist'].includes(keyOf(i))));
  return tools?Math.max(1,actor.system.abilities.int.mod):0;
}
function genius(ctx,t,target,need,reactions) {
  const actor=t.document.actor;
  if (!actor || levelOf(actor,'artificer')<7 || live(ctx,actor)!==t ||
    t!==target && (t.document.disposition!==target.document.disposition || ![1,-1].includes(t.document.disposition))) return;
  const turn=tokenResources(ctx,t), item=feat(actor,'flash-of-genius'), bonus=actor.system.abilities.int?.mod;
  if (!item || !Number.isInteger(bonus) || bonus<need || !eligible(turn,reactions) ||
    t!==target && !sees(ctx,turn,target,30)) return;
  let pool;
  try {pool=featurePool(actor,[],1,item);} catch {return;}
  if (!matchesCost(item,pool,'reaction',{game:ctx.game})) return;
  return {turn,kind:'genius',details:{item:item.id,origin:target.id},pool,bonus};
}
// Only a genuine failed roll with a known DC can open a window. Keep the
// recipient's roll, DC and attributes on the GM. Concurrent saves cannot
// reserve the same reaction or the same remaining charge twice.
export async function flashBonus(ctx,actor,roll,dc,guard) {
  const game=ctx?.game, reactions=game && authorities.get(game), need=dc-roll?.total;
  if (!reactions || !guard || !activeGM(game) || !Number.isFinite(dc) || !(need>0) || need>10 ||
    !game.combat?.started || roll._evaluated===false) return 0;
  const target=live(ctx,actor);
  if (!target) return 0;
  const choices=[];
  for (const t of ctx.canvas.tokens.placeables) {
    if (!canSeeToken(t) || deciding.has(t.document.actor)) continue;
    const offer=genius(ctx,t,target,need,reactions);
    if (offer) choices.push(offer);
  }
  if (!choices.length) return 0;
  for (const {turn} of choices) deciding.add(turn.actor);
  try {
    guard();
    const accepted=await reactions.askAll(choices);
    guard();
    for (const [i,{turn,pool,bonus}] of choices.entries()) if (accepted[i]) {
      const fresh=genius(ctx,turn.source,target,need,reactions);
      if (live(ctx,actor)!==target || fresh?.turn.stamp!==turn.stamp || fresh?.pool.item!==pool.item ||
        fresh.pool.before!==pool.before || fresh.bonus!==bonus) continue;
      await reactions.spend(turn,check=>spendPool(turn.actor,pool,()=>{guard();check();}));
      return bonus;
    }
    return 0;
  } finally {for (const {turn} of choices) deciding.delete(turn.actor);}
}

function infusions(actor) {
  if (!valid(feat(actor,'infuse-item'))) return [];
  const sources=new Set([...actor.items.values()].filter(i=>i.type==='feat' && featKey(i).startsWith('infuse-') &&
    featKey(i)!=='infuse-item' && i.uuid && usableFeature(i)).map(i=>i.uuid));
  const effects=[];
  for (const item of actor.items.values()) {
    if (!['equipment','weapon','tool'].includes(item.type) || isScripted(item)) continue;
    for (const e of item.effects?.values?.()??[]) {
      if (e.type==='enchantment' && !e.disabled && !e.isSuppressed && e.parent===item && sources.has(e.origin) &&
        !isScripted(e) && !e.changes?.some(c=>/macro|script/i.test(c.key)) && typeof e.update==='function') effects.push(e);
    }
  }
  return effects;
}
export function artificeSurvival(ctx,actor,result,guard) {
  const item=soul(actor), reactions=item && authorities.get(ctx.game);
  if (!reactions || !activeGM(ctx.game)) return;
  const hp=actor.system.attributes.hp, before=hp.value, temp=hp.temp??0, max=hp.effectiveMax??hp.max;
  if (!(before>0 && max>0)) return;
  return async(amount,updates)=>{
    const path='system.attributes.hp.value';
    if (updates[path]!==0 || amount<before+temp || amount-before-temp>=max) return;
    const source=live(ctx,actor), turn=source && tokenResources(ctx,source);
    if (!eligible(turn,reactions)) return;
    const choices=infusions(actor);
    if (!choices.length) {
      (result.modifiers??=[]).push('奇械之魂 · 未识别可解除的本人物品注法，请 GM 核对');
      return;
    }
    // Identify the actual item before the reaction, never let a network
    // payload name an effect or choose a path on another actor.
    for (const e of choices) {
      guard();
      if (!await reactions.ask(turn,'artificerSoul',{item:e.parent.id})) continue;
      guard();
      const current=actor.system.attributes.hp;
      if (current.value!==before || (current.temp??0)!==temp || (current.effectiveMax??current.max)!==max ||
        live(ctx,actor)!==source || soul(actor)!==item || !infusions(actor).includes(e)) changed();
      await reactions.spend(turn,async check=>{
        check();guard();
        if (!infusions(actor).includes(e)) changed();
        await e.update({disabled:true});
        check();guard();
        if (!e.disabled || e.parent.effects.get(e.id)!==e) changed();
      });
      updates[path]=1;
      result.fortitude=true;
      (result.modifiers??=[]).push('奇械之魂 · 解除已选注法并保留 1 点生命');
      return;
    }
  };
}
