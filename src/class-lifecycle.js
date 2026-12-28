import { landStride,startStride } from './class-land-stride.js';
import { installCamouflage } from './class-camouflage.js';
import { incapacitated } from './basic-attack-rules.js';
import { combatStamp, recordFor, tokenResources } from './combat-resources.js';
import { concentrating, endFocus } from './spell-damage.js';
import { installAidExpiry } from './class-aid.js';
import { expireHaste, hasteEnded } from './class-haste.js';
import { heroTurn, replacingTemp, teamEnded, trackHeroism } from './class-heroism.js';
import { installWardAuras, lifeTurn } from './class-ward-auras.js';
import { installBonds } from './class-warding-bond.js';
import { teamSpells } from './class-magic.js';
import { smiteTurn } from './class-smite-spells.js';
import { installWeaponFocus } from './weapon-spell-effects.js';
import { installBoomingBlade } from './blade-strike.js';
import { installTrails,flameEnd } from './elemental-trails.js';
import { installLinks } from './spell-links.js';
import { installPsionicRest } from './class-psionics.js';
import { oldMartialId } from './class-martial-legacy.js';
import { installControl,houndTurn } from './spell-manipulation.js';
import { tenserReceipt } from './armament-state.js';
import { installArtificerMartial } from './class-artificer-martial.js';
import { shroudTurn } from './class-spirit-shroud.js';
import { transition } from './combat-handoff.js';
import { concentrationOf } from './spell-effects.js';
import { checkRecipient } from './class-actions.js';
import { dropTrait, passive, levelOf, ongoing, trait } from './class-features.js';
import { combatRoll, healActor } from './combat-impact.js';
import { recordAction } from './combat-action-runtime.js';
import { installSupport } from './class-support.js';
import { noteMarkDrop } from './class-marks.js';
import { classTempHP, saveRolls } from './class-inspiration.js';
import { installRecovery } from './class-recovery.js';
import { installLongCasting } from './class-long-casting.js';
import { installNativeForms } from './class-native-forms.js';
import { installOaths, oathTurn, repeatWrath } from './class-oaths.js';
import { installMartialRecovery, martialFeature } from './class-martial.js';
import { rollSave, savePlan } from './spell-saves.js';
import { feet } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { silenced, spellRestriction } from './combat-resources.js';

const effects=actor=>[...(actor?.effects?.values?.() ?? [])].filter(e=>trait(e));
const changed=()=>{throw Error('职业效果结算时回合已变化');};
const persistent=actor=>levelOf(actor,'barbarian')>=15 && passive(actor,'persistent-rage');
const brokenRage=(actor,info)=>actor.statuses.has('unconscious') ||
  info.modern && !persistent(actor) && incapacitated(actor.statuses) ||
  [...actor.items.values()].some(i=>i.type==='equipment' && i.system.equipped && i.system.type?.value==='heavy');

export function installClassEffects(env) {
  installAidExpiry(env,endFocus);
  trackHeroism(env);
  installWardAuras(env);
  installBonds(env,recordAction);
  installSupport(env);
  installRecovery(env);
  installLongCasting(env);
  installNativeForms(env);
  installOaths(env);
  installMartialRecovery(env);
  installWeaponFocus(env);
  installBoomingBlade(env);
  installTrails(env);
  installLinks(env);
  installPsionicRest(env);
  installControl(env);
  installArtificerMartial(env);
  const {hooks,getContext,areas}=env;
  installCamouflage(hooks);
  const visited=new Set(), damage=new WeakMap();
  const enqueue=(task,c)=>areas.enqueue(task,c);
  const marked=(ctx,c)=>c && ctx.canvas?.tokens?.placeables?.some(t=>
    effects(t.document.actor).some(e=>trait(e).combat===c.id));
  async function cleanup(ctx,c,check,all=false,removed) {
    const tokens=ctx.canvas.tokens, actors=new Set(tokens.placeables.filter(t=>!t.isPreview).map(t=>t.document.actor));
    if (removed?.actor) actors.add(removed.actor);
    for (const actor of actors) for (const e of effects(actor)) {
      const m=trait(e);
      if (m.combat!==c.id) continue;
      if (m.key==='haste' && !all && c.started && removed?.tokenId!==m.target &&
        (hasteEnded(e,c) || removed?.tokenId===m.source) && await expireHaste(e,c,check,endFocus)) continue;
      const index=c.turns.findIndex(t=>t.tokenId===(m.endAt??m.source)), source=tokens.get(m.source)?.document.actor;
      const expires=m.start+m.rounds;
      const expired=c.round>expires || c.round===expires && (m.end?c.turn>index:c.turn>=index);
      if (all || !c.started || index<0 || !source || removed?.tokenId===m.source || teamEnded(e,c) ||
        m.endAt && removed?.tokenId===m.endAt ||
        (teamSpells.has(m.key) || ['haste','wrathful-smite','searing-smite','branding-smite','ensnaring-strike',
          'magic-weapon','elemental-weapon','holy-weapon','booming-blade','shroud-slow'].includes(m.key)) &&
        removed?.tokenId===m.target || expired ||
        m.focus && !concentrating(source).some(f=>!f.disabled && f.id===m.focus) ||
        m.key==='lands-stride' && landStride(actor)?.uuid!==e.origin ||
        m.key==='rage' && brokenRage(actor,m) ||
        m.key==='relentless-rage' && !ongoing(actor,'rage') ||
        m.key==='superior-defense' && incapacitated(actor.statuses) ||
        m.key==='sacred-weapon' && actor.statuses.has('unconscious') ||
        m.key==='vow-of-enmity' && (incapacitated(actor.statuses) || actor.system.attributes.hp.value<=0) ||
        m.key==='countercharm' && (incapacitated(actor.statuses) || silenced(actor) || spellRestriction(actor,c,'noSpeak')) ||
        m.key==='turn-undead' && m.modern && incapacitated(source.statuses) ||
        ['dodge','patient-defense'].includes(m.key) && (incapacitated(actor.statuses) ||
          actor.statuses.has('restrained') || actor.statuses.has('grappled')) ||
        m.key==='twilight-sanctuary' && incapacitated(actor.statuses))
        await dropTrait(e,check);
    }
  }
  async function endTurn(ctx,c,check,prev,token) {
    const actor=token.document.actor, rage=ongoing(actor,'rage'), m=trait(rage);
    if (!actor) return;
    await flameEnd(ctx,env,c,check,token);
    await repeatWrath(ctx,env,token,check);
    for (const fear of effects(actor)) {
      const info=trait(fear);
      if (['cunning-poison','cunning-knockout','rend-mind'].includes(info.key) && info.combat===c.id && info.target===token.id &&
        !fear.disabled && !fear.isSuppressed && Number.isSafeInteger(info.repeatDC) && info.repeatDC>0) {
        const poisoned=info.key==='cunning-poison',mind=info.key==='rend-mind';
        const plan=savePlan(actor,{item:{type:'feat'},statuses:[{status:mind?'stunned':poisoned?'poisoned':'unconscious'}],
          save:{ability:mind?'wis':'con',dc:info.repeatDC,onSave:'none'}},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
        const save=await rollSave(actor,plan,ctx,check);
        if (save.success) await dropTrait(fear,check);
        const turn=tokenResources(ctx,token);
        if (turn) await recordAction(ctx,env,turn,{rollMode:'gmroll'},
          {title:(mind?'撕裂心智':'诡诈打击 · '+(poisoned?'投毒':'击昏'))+'再次豁免'},
          {rolls:saveRolls(save),hits:[{token,row:{save}}]},env.newId());
        continue;
      }
      if (info.key!=='dreadful-aspect' || info.combat!==c.id || fear.disabled || !Number.isInteger(info.repeatDC)) continue;
      const source=ctx.canvas.tokens.get(info.source);
      if (!source) continue;
      const gap=measureAttackDistance({actionType:'rsak'},source,token,ctx.canvas.scene);
      if (!gap || gap.distance*feet(ctx.canvas.scene.grid.units)<=30.0001) continue;
      const entry=savePlan(actor,{item:{type:'feat'},magical:true,statuses:[{status:'frightened'}],repeatEffects:[fear],
        save:{ability:'wis',dc:info.repeatDC,onSave:'none'}},
        0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
      const save=await rollSave(actor,entry,ctx,check);
      if (save.success) await dropTrait(fear,check);
      const turn=tokenResources(ctx,token);
      if (turn) await recordAction(ctx,env,turn,{rollMode:info.public?'publicroll':'gmroll'},
        {title:'恐怖显现 · 再次豁免'},{rolls:saveRolls(save),hits:[{token,row:{save}}]},env.newId());
    }
    if (m?.combat===c.id && !persistent(actor)) {
      const saved=recordFor(c,c.turns.find(t=>t.id===prev.combatantId)??{});
      const attacked=saved?.round===prev.round && (saved.attacked || saved.used>0 || saved.hasted==='attack' || saved.techniques?.includes('maintain-rage'));
      if (!attacked && (m.modern?prev.round>m.start:damage.get(rage)!==prev.round)) await dropTrait(rage,check);
    }
    for (const current of c.turns) {
      const id=recordFor(c,current)?.sanctuary;
      if (!id) continue;
      const source=ctx.canvas.tokens.get(current.tokenId);
      const turn=source && tokenResources(ctx,source);
      if (!turn || current.defeated || incapacitated(turn.actor.statuses)) continue;
      const e=ongoing(turn.actor,'twilight-sanctuary'), info=trait(e);
      if (!e || e.id!==id || info.source!==source.id || info.combat!==c.id || c.round>info.start+info.rounds) continue;
      try {checkRecipient(ctx,turn,token,{target:'ally',range:30},ctx.game.user);} catch {continue;}
      const level=levelOf(turn.actor,'cleric');
      const item=passive(turn.actor,'twilight-sanctuary');
      if (level<2 || !item) continue;
      check();
      const roll=await combatRoll(ctx,'1d6+'+level,'temphp');
      const row=await classTempHP(actor,Math.max(0,roll.total),hooks,check);
      check();
      await recordAction(ctx,env,turn,{rollMode:info.public?'publicroll':'gmroll'},
        {title:'暮光圣域',key:'twilight-sanctuary',item},
        {rolls:[roll],hits:[{token,row}]},env.newId());
    }
  }
  hooks.on('combatTurnChange',(c,previous,after)=>{
    const {prev,next}=transition(previous,after);
    const ctx=getContext();
    const fighter=ctx.canvas?.tokens?.get?.(next?.tokenId)?.document.actor;
    const survivor=martialFeature(fighter,'survivor','fighter',18,ctx.game);
    if (!c.started || ctx.game.combat!==c || !next?.combatantId || !survivor && !landStride(fighter) && !marked(ctx,c) ||
      prev && (next.round<prev.round || next.round===prev.round && next.turn<=prev.turn)) return;
    const key=combatStamp(c,ctx.canvas.scene);
    if (visited.has(key)) return;
    visited.add(key);if (visited.size>512) visited.delete(visited.values().next().value);
    enqueue(async(ctx,c,check)=>{
      const guard=()=>{
        check();
        if (ctx.game.combat!==c || combatStamp(c,ctx.canvas.scene)!==key) changed();
      };
      guard();
      const token=prev?.tokenId && ctx.canvas.tokens.get(prev.tokenId);
      if (token && prev.round>0) await endTurn(ctx,c,guard,prev,token);
      await cleanup(ctx,c,guard);
      await startStride(ctx,ctx.canvas.tokens.get(next.tokenId),guard);
      await oathTurn(ctx,env,ctx.canvas.tokens.get(next.tokenId),guard);
      if (survivor) {
        const token=ctx.canvas.tokens.get(next.tokenId), turn=token && tokenResources(ctx,token);
        const hp=fighter.system.attributes.hp, n=5+fighter.system.abilities?.con?.mod;
        const max=hp?.effectiveMax??hp?.max;
        const wounded=oldMartialId(survivor)?hp?.value*2<max:hp?.value*2<=max;
        if (turn?.actor===fighter && !turn.current.defeated && !fighter.statuses.has('dead') &&
          hp?.value>0 && wounded && Number.isSafeInteger(n) && n>0 &&
          martialFeature(fighter,'survivor','fighter',18,ctx.game)===survivor) {
          const row=await healActor(fighter,n,'healing',hooks,guard);
          await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'生还者',item:survivor},{rolls:[],hits:[{token,row}]},env.newId());
        }
      }
      await lifeTurn(ctx,env,c,guard,recordAction);
      await heroTurn(ctx,env,c,guard,recordAction);
      await smiteTurn(ctx,env,c,guard);
      await shroudTurn(ctx,env,c,guard,recordAction);
      await houndTurn(ctx,env,c,guard);
    },c);
  });
  hooks.on('dnd5e.damageActor',(actor,delta)=>{
    if (delta && !(delta.total<0) || replacingTemp(actor,delta)) return;
    const ctx=getContext(), c=ctx.game.combat;
    if (!c?.started) return;
    if (delta?.hp<0) noteMarkDrop(ctx,actor);
    const rage=ongoing(actor,'rage');
    if (rage) {
      const idx=c.turns.findIndex(t=>t.tokenId===trait(rage).source);
      damage.set(rage,c.round+Number(idx<c.turn));
    }
    const wake=effects(actor).filter(e=>trait(e).combat===c.id && trait(e).wake);
    if (wake.length) enqueue(async(ctx,c,check)=>{for (const e of wake) await dropTrait(e,check);},c);
  });
  const refresh=()=>{
    const ctx=getContext(), c=ctx.game.combat;
    if (marked(ctx,c)) enqueue(cleanup,c);
  };
  hooks.on('deleteActiveEffect',e=>{if (concentrationOf(e)) refresh();});
  hooks.on('deleteActiveEffect',e=>{
    const r=tenserReceipt(e);
    if (!r) return;
    const {actor,source,scene,combat}=r;
    enqueue(async(ctx,c,check)=>{
      if (r.gm!==ctx.game.user || c!==combat || ctx.canvas.tokens.get(source.id)!==source ||
          source.document.actor!==actor || actor.effects.has(e.id) || actor.statuses.has('dead')) return;
      check();
      const plan=savePlan(actor,{item:r.item,save:{ability:'con',dc:15,onSave:'none'}},0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
      const save=await rollSave(actor,plan,ctx,check);
      check();
      const row={save,effects:[]};
      if (!save.success && !actor.system.traits?.ci?.value?.has('exhaustion')) {
        const before=actor.system.attributes.exhaustion;
        if (Number.isInteger(before) && before>=0 && before<5) {
          await actor.update({'system.attributes.exhaustion':before+1});
          check();
          if (actor.system.attributes.exhaustion!==before+1) changed();
          row.effects.push('力竭 +1');
        } else areas.flagReview(c,scene,'谭森变形术结束时豁免失败，力竭数值或致死上限需要 GM 处理。');
      }
      await recordAction(ctx,env,{source,scene,actor,combat},{rollMode:'gmroll'},{title:'谭森变形术结束'},
        {rolls:saveRolls(save),hits:[{token:source,row}]},env.newId());
    },combat);
  });
  hooks.on('updateActiveEffect',(e,delta)=>{
    if ((concentrationOf(e) || trait(e)?.key==='haste' || teamSpells.has(trait(e)?.key)) && 'disabled' in delta ||
      ongoing(e.parent,'countercharm') && (incapacitated(e.parent.statuses) || silenced(e.parent))) refresh();
  });
  hooks.on('createActiveEffect',e=>{
    const s=e.parent?.statuses;
    if (incapacitated(s) || s?.has('restrained') || s?.has('grappled') ||
      ongoing(e.parent,'countercharm') && (silenced(e.parent) || trait(e)?.key==='gaseous-form')) refresh();
  });
  const altered=i=>{if (i.actor && ongoing(i.actor,'lands-stride') && ['class','feat','subclass'].includes(i.type)) refresh();};
  hooks.on('deleteItem',altered);
  hooks.on('updateItem',(i,changes)=>{
    if (changes.system?.equipped && i.system.type?.value==='heavy') refresh();
    else altered(i);
  });
  hooks.on('deleteCombatant',d=>enqueue((ctx,c,check)=>cleanup(ctx,c,check,false,d),d.parent));
  hooks.on('deleteCombat',c=>enqueue((ctx,c,check)=>cleanup(ctx,c,check,true),c));
  hooks.on('updateCombat',(c,d)=>{if ('round' in d && !c.started) enqueue(cleanup,c);});
  for (const name of ['canvasReady','userConnected','reconnect']) hooks.on(name,refresh);
  refresh();
}
