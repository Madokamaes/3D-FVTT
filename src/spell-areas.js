import { opposing } from './basic-attack.js';
import { gameRules } from './combat-rulings.js';
import { flightFloor } from './flight-control.js';
import { leftStoppedTime } from './abilities/time-stop.js';
import { finishTimeMove } from './spell-time.js';
import { zoneBudget,zoneCost } from './abilities/fixed-zones.js';
import { spellRule, zoneReceipt } from './abilities/spells.js';
import { matureStone,ailment,confusionTurn,illnessDamage } from './abilities/endurance.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, combatStamp, tokenResources } from './combat-resources.js';
import { feet,incapacitated, unseen } from './basic-attack-rules.js';
import { readSpell } from './spell-activity.js';
import { replacingTemp } from './class-heroism.js';
import { commandTurn } from './spell-command.js';
import { noteRestriction } from './combat-turn-choice.js';
import { transition } from './combat-handoff.js';
import { areaData, areaEntry, sphereEntry, movingZoneEntry, terrainData, terrainShape, thornTravel, clearRubble } from './spell-zones.js';
import { areaPoint } from './template-volume.js';
import { planeOf,wallShape,shellSweeps,intersectsBody } from './spell-barriers.js';
import { afterPulse,driftPoint,pulseDamage,pulsePhase,pulseTarget,shakeFocus } from './abilities/zone-pulses.js';
import { pullWhirlpool } from './abilities/whirlpool.js';
import { acidTurn } from './abilities/zone-afflictions.js';
import { offerHealing } from './abilities/mobile-zones.js';
import { chooseBodies,cyclePhase,cycleDamage,shiftMischief,stormUpdate } from './abilities/zone-cycles.js';
import { violetTurn,prismPass } from './abilities/prismatic.js';
import { realitySaveGuard,realityTurn } from './abilities/reality-break.js';
import { clearGrowth } from './abilities/plant-growth.js';
import { snareSaveGuard } from './abilities/snare.js';
import { installPrismControls } from './abilities/prism-controls.js';
import { longZoneSpell } from './abilities/long-zone-profiles.js';
import { advanceWave,lowerWave,resizingWave } from './abilities/tsunami.js';
import { seesPointFear } from './abilities/directed-motion.js';
import { afterCapture,captureEntry,captureSaves,endWater,escapeWater,rise } from './abilities/capturing-zones.js';
import { installPanelControls,updatingPanels,pushFromPanels,iceEntry } from './abilities/wall-panels.js';
import { hiddenToken, spellTarget, targetingContext } from './spell-targets.js';
import { bodyCenter, spellBody } from './spell-volume.js';
import { concentrating, endFocus, prepareSpellDamage } from './spell-damage.js';
import { applyConditions, conditionData, conditionSource, conditionOf, concentrationOf, effectsOf, removeConditions, repeatSave } from './spell-effects.js';
import { confirmSpells, reportCast, resolveTargets } from './spell-results.js';
import { installProtectionExpiry } from './spell-protection.js';
import { installInvisibility } from './spell-invisibility.js';
import { escapePanic } from './abilities/turn-effects.js';
import { canSeeFear,finishDelayed,checkChannels,recurringDamage,illusionTurn,triggerIllusion } from './abilities/turn-effects.js';

const areas = combat => Object.entries(combat?.flags?.[ID]?.areas ?? {});
const stamp = (combat,round,turn) => combat.id + '/' + round + '/' + turn;
const current = c => stamp(c,c.round,c.turn);
const zombieDue=(ctx,c)=>ctx.offlineCombat===true && ctx.canvas.tokens.placeables.some(t=>
  effectsOf(t.document.actor).some(e=>{
    const death=e.flags?.[ID]?.spellDeath;
    return death?.pendingZombie && death.combat===c.id && death.source===c.combatant?.tokenId &&
      death.round+1===c.round && !e.disabled && !e.isSuppressed && t.document.actor.statuses?.has('dead');
  }));
const changed = () => { throw Error('战斗、区域或专注已经变化'); };
const marked = (ctx,c) => areas(c).length || ctx.canvas?.tokens?.placeables?.some(t =>
  effectsOf(t.document.actor).some(e=>(concentrationOf(e) ?? conditionOf(e))?.combat===c.id || e.flags?.[ID]?.ailment?.ability==='int'));
function terrainOf(scene,combat,id,ref) {
  const ids=ref.terrain?[ref.terrain,...(ref.layers??[])]:[];
  return ids.map(key=>scene.regions.get(key)).filter(region=>{
    const tag=region?.flags?.[ID]?.spellTerrain;
    return tag?.cast===id && tag.combat===combat.id && tag.template===ref.template;
  });
}
const ended = (info, combat) => {
  const index = combat.turns.findIndex(c=>c.tokenId===(info.endAt??info.source));
  return !combat.started || index<0 || combat.round>info.round+info.rounds ||
    combat.round===info.round+info.rounds && (info.untilEnd?combat.turn>index:combat.turn>=index);
};

// Only references installed on the GM-owned Combat can trigger a save or
// damage. A player-created template with identical flags has no authority.
export function installSpellAreas(env) {
  installPanelControls(env);
  installPrismControls(env);
  installProtectionExpiry(env);
  installInvisibility(env);
  const {hooks,getContext,warn,post} = env;
  hooks.on('createActiveEffect',(e,options,userId)=>{
    const info=conditionOf(e);
    if (!info?.command) return;
    const ctx=getContext(),game=ctx.game;
    if (game.user.id!==userId && game.users.activeGM?.id===userId)
      noteRestriction(ctx,game.combat,ctx.canvas?.tokens?.get(info.endAt),e,info);
  });
  const queue = [], used = new Map(), suspended = new Map(), turns = new Set(), moves = new Set(), positions = new Map();
  const selections=new Map(), travel=new Map();
  const relocating=new WeakMap();
  // Shorten from the free end of the ray. The native anchor stays fixed.
  async function shorten(cast,doc) {
    const ctx=getContext(),c=ctx.game.combat,ref=c?.flags?.[ID]?.areas?.[cast];
    if (!ready(ctx) || ref?.barrier!=='light' || !(ref.span>10) || ref.template!==doc.id ||
        relocating.has(doc) || ref.plane!==planeOf(doc) || !areaPoint(doc,ctx.canvas.scene.grid)) changed();
    const span=ref.span-10,size=span/feet(ctx.canvas.scene.grid.units);
    const pending={cast,point:{x:doc.x,y:doc.y,elevation:doc.elevation},direction:doc.direction,confirmed:false};
    const key='flags.'+ID+'.volume.shape.';
    relocating.set(doc,pending);
    try {
      await doc.update({distance:size,[key+'size']:size,[key+'span']:span});
      if (!pending.confirmed || !ready(ctx) || doc.distance!==size || doc.parent!==ctx.canvas.scene ||
          !areaPoint(doc,ctx.canvas.scene.grid) || c.flags[ID].areas?.[cast]?.span!==span+10) changed();
      await c.setFlag(ID,'areas.'+cast,{...ref,span,plane:planeOf(doc)});
      if (c.flags[ID].areas[cast].plane!==planeOf(doc) || c.flags[ID].areas[cast].span!==span) changed();
    } finally {relocating.delete(doc);}
  }
  // A manual template drag has no action receipt. Only the elected GM
  // handling this tactic may authorize a pulse from an area relocation.
  async function move(cast,doc,point,ramTarget=null) {
    if (relocating.has(doc)) changed();
    const pending={cast,point,direction:point.direction??doc.direction,confirmed:false};
    relocating.set(doc,pending);
    try {
      await doc.update(point);
      if (!pending.confirmed) throw Error('未收到模板移动回执');
      const ctx=getContext(),c=ctx.game.combat,r=c?.flags?.[ID]?.areas?.[cast];
      if (r?.plane) {
        if (!ready(ctx) || ctx.canvas.scene!==doc.parent || r.template!==doc.id ||
            !r.movable && !r.drift && !r.shell && !r.wind && !r.anti && !['tsunami','illusory-dragon'].includes(r.long?.id) ||
            !areaPoint(doc,ctx.canvas.scene.grid)) changed();
        await c.setFlag(ID,'areas.'+cast+'.plane',planeOf(doc));
        if (c.flags[ID].areas?.[cast]?.plane!==planeOf(doc)) changed();
        if (r.capture) {
          const key=current(c);
          enqueue((live,combat,check)=>pulse(live,combat,check,'birth',live.canvas.tokens.placeables,key,null,cast),c);
        }
        if (ramTarget) {
          const key=current(c);
          if (!r.triggers.includes('ram') || ctx.canvas.tokens.get(ramTarget.id)!==ramTarget) changed();
          enqueue((live,combat,check)=>pulse(live,combat,check,'ram',[ramTarget],key,null,cast),c);
        }
      }
    } finally {relocating.delete(doc);}
  }
  let running = false, sequence=0, pendingReview, settled;
  function review() {
    const ctx=getContext(), combat=ctx.game.combat;
    return pendingReview && ready(ctx) && combat?.started && combat===pendingReview.combat &&
      ctx.canvas.scene===pendingReview.scene ? pendingReview.text : null;
  }
  function flagReview(combat,scene,reason) {
    const ctx=getContext();
    if (ctx.game.combat!==combat || ctx.canvas?.scene!==scene || !combat?.started || !activeGM(ctx.game)) return;
    const text='战斗结算 #'+(++sequence)+' · '+reason;
    pendingReview={combat,scene,text};
    warn(text);
  }
  function clearReview(expected) {
    if (!expected || running || queue.length || env.busy() || review()!==expected) return false;
    pendingReview=null;
    return true;
  }
  function remember(key,turn) {
    used.set(key+'/'+turn,true);
    if (used.size>4096) used.delete(used.keys().next().value);
  }
  function ready(ctx) {
    return activeGM(ctx.game) && ctx.game.socket?.connected && ctx.canvas?.ready && ctx.game.system?.id==='dnd5e';
  }
  function enqueue(task,combat=getContext().game.combat) {
    const ctx = getContext();
    if (!combat || !ready(ctx) || !ctx.canvas.scene || combat.scene && (combat.scene.id ?? combat.scene)!==ctx.canvas.scene.id) return;
    const scene = ctx.canvas.scene;
    const check = () => {
      const now = getContext();
      if (!ready(now) || now.canvas.scene!==scene) changed();
    };
    queue.push({ctx,combat,scene,check,task});
    void flush();
  }
  function interrupted(error,combat,scene) {
    console.warn('[3DFVTT] 持续法术',error);
    flagReview(combat,scene,'未确认完成，请 GM 核对区域、生命和状态。不会重投本次效果。');
  }
  async function flush() {
    if (running) return settled;
    if (env.busy() || !queue.length) return;
    running=true;
    let finish;
    settled=new Promise(resolve=>{finish=resolve;});
    try {
      while (queue.length) {
        const {ctx,combat,scene,check,task}=queue.shift();
        try { check(); await task(ctx,combat,check); }
        catch(error) { interrupted(error,combat,scene); }
      }
    } finally { running=false;settled=null;finish(); }
  }

  // Damage to unseen occupants belongs only in GM messages. The shared
  // Combat carries a receipt ID, never a damage total or a victim ID.
  async function saveBudget(ctx,combat,id,ref,point,spent,rule,check,exempt=[]) {
    check();
    const {limit,title,perAttempt}=rule;
    const gm=[...ctx.game.users.values()].filter(u=>u.isGM).map(u=>u.id);
    const record={cast:id,template:ref.template,x:point.x,y:point.y,elevation:point.elevation,spent,exempt,...(rule.spirit?{limit}:{})};
    const receipt=await post({whisper:gm,content:title+(rule.prism?' · 已指定 '+exempt.length+' 名免疫者':
      (rule.spirit?' · 治疗次数 ':perAttempt?' · 已用弹药 ':' · 累计伤害 ')+spent+' / '+limit)+'。区域消失前请保留最新的 GM 记录。',
      flags:{[ID]:{areaBudget:record}}});
    check();
    if (!receipt?.id || !receipt.author?.isGM || receipt.flags?.[ID]?.areaBudget?.spent!==spent) changed();
    selections.set(id,receipt);
    await combat.setFlag(ID,'areas.'+id,{...ref,budget:receipt.id,exhausted:spent>=limit});
    if (combat.flags[ID].areas[id]?.budget!==receipt.id) changed();
  }

  function areaBudget(ctx,id,ref,point,limit) {
    const message=selections.get(id)??ctx.game.messages?.get(ref.budget),b=message?.flags?.[ID]?.areaBudget;
    if (!message?.author?.isGM || message.id!==ref.budget || b?.cast!==id || b.template!==ref.template ||
        (ref.spirit?b.limit!==limit:b.x!==point.x || b.y!==point.y || b.elevation!==point.elevation) ||
        !Array.isArray(b.exempt) || !Number.isSafeInteger(b.spent) || b.spent<0 || b.spent>=limit)
      throw Error('守卫位置或累计伤害回执不符，请 GM 核对');
    return b;
  }

  async function create(cast,check) {
    const {turn,focus,id,spell,plan} = cast;
    const {scene,combat,source} = turn;
    const ref = {scene:scene.id,source:source.id,actor:turn.actor.id,focus:focus?.id ?? null,
      round:combat.round,rounds:spell.when.rounds,item:spell.item.id,activity:spell.activity.id,
      triggers:['enter','start','end','occupancy','drift','detonate','ram','pull','quake','cycle','roots','birth','lift','surge','ebb'].filter(key=>spell.when[key]),
      level:spell.cost.level,revision:spell.item._stats?.modifiedTime ?? null};
    if (cast.request?.rollMode==='publicroll' && getContext().game.settings.get('core','rollMode')==='publicroll'
      && !hiddenToken(source) && !unseen(turn.actor.statuses)) ref.publicPulse=true;
    if (spell.when.occupancy) ref.occupancy=true;
    if (plan.globes?.length) ref.globeKeys=plan.globes.map(w=>w.cast);
    const profile=spellRule(spell.id);
    if (profile.prism) {
      if (getContext().canvas.tokens.placeables.some(t=>!t.isPreview && t.document.parent===scene && t.document.actor &&
          intersectsBody(plan.volume,scene.grid,spellBody(t,scene.grid)))) {
        cast.failedPrism=true;
        return;
      }
      ref.broken=0;
    }
    if (profile.movable) ref.movable=true;
    if (profile.construct) ref.fixed=true;
    if (spell.when.untilEnd) ref.untilEnd=true;
    if (spell.when.follow) {
      // No moving MeasuredTemplate and no recipient IDs on the shared Combat.
      ref.follow={size:spell.shape.size,element:spell.element};
      if (spell.warded.length) {
        const gm=[...getContext().game.users.values()].filter(u=>u.isGM).map(u=>u.id);
        const receipt=await post({whisper:gm,speaker:{scene:scene.id,token:source.id},
          content:'灵体卫士 · 已保护 '+spell.warded.length+' 名指定人物。专注期间请保留此条 GM 记录。',
          flags:{[ID]:{guardianSelection:{cast:id,warded:spell.warded}}}});
        if (!receipt?.id) changed();
        ref.follow.receipt=receipt.id;
        selections.set(id,receipt);
      }
      check();
      await combat.setFlag(ID,'areas.'+id,ref);
      check();
      if (!focus || combat.flags[ID].areas?.[id]?.focus!==focus.id) changed();
      for (const entry of plan.targets) { check(entry); await applyConditions(getContext(),cast,entry,false,check); }
      return;
    }
    const [doc] = await scene.createEmbeddedDocuments('MeasuredTemplate',[areaData(cast)]);
    const point = areaPoint(doc,scene.grid);
    ref.template=doc?.id;
    if (spell.damage || spell.statuses.length || spell.when.travel || spell.when.capture || spell.when.reverse)
      ref.avoidEntry=true;
    try {
      check();
      if (!point || doc.flags[ID].volume.cast!==id || point.elevation!==plan.point.elevation ||
        Math.hypot(point.x-plan.point.x,point.y-plan.point.y)>1e-5) changed();
      if (spell.long) {
        ref.long={...spell.long};
        ref.plane=planeOf(doc);
      }
      if (profile.zoneCard) {
        if (spell.when.barrier && point.direction!==plan.point.direction) changed();
        ref.plane=planeOf(doc);
        if (spell.when.obscures) ref.opaque=true;
        if (spell.id==='pyrotechnics' && spell.when.obscures) ref.smoke=true;
        if (spell.when.vortex) ref.vortex=true;
        if (spell.when.detonate) ref.bead=true;
        if (spell.when.spirit) ref.spirit=true;
        if (spell.when.shell) ref.shell=true;
        if (spell.when.wind) ref.wind=true;
        if (spell.when.water) ref.water=true;
        if (spell.when.capture) ref.capture=true;
        if (spell.when.reverse) ref.reverse=true;
        if (spell.when.mischief) ref.mischief=true;
        if (spell.when.gale) ref.gale=true;
        if (spell.when.antimagic) ref.anti=true;
        if (spell.when.globe) ref.globe=true;
        if (spell.when.cage) ref.cage=true;
        if (spell.when.panels) ref.panels=Array(10).fill(spell.when.barrier==='ice'?30:180);
        if (spell.gameRules && spell.when.barrier==='stone') ref.temporaryStone=true;
        if (spell.when.barrier) ref.barrier=spell.when.barrier;
        if (spell.shape.wall) ref.span=spell.shape.span;
        if (spell.when.drift) ref.drift=true;
      }
      if (spell.when.terrain) {
        const count=spell.shape.kind==='sphere'?5:1;
        const created=await scene.createEmbeddedDocuments('Region',
          Array.from({length:count},(_,i)=>terrainData(cast,doc.id,i)));
        ref.terrain=created?.[0]?.id;
        if (count>1) ref.layers=created.slice(1).map(r=>r.id);
        check();
        if (created?.length!==count || terrainOf(scene,combat,id,ref).length!==count) changed();
      }
      if (spell.spirit || profile.construct || profile.prism) await saveBudget(getContext(),combat,id,ref,point,0,spell.spirit??zoneBudget(profile,ref.level),check,cast.exemptions);
      else await combat.setFlag(ID,'areas.'+id,ref);
      if (combat.flags[ID].areas?.[id]?.template!==doc.id) changed();
    } catch(error) {
      // Do not orphan a movement surcharge when registration is vetoed.
      if (ready(getContext()) && !combat.flags[ID]?.areas?.[id]) {
        for (const region of terrainOf(scene,combat,id,ref)) await region.delete();
        if (doc?.flags?.[ID]?.volume?.cast===id) await doc.delete();
      }
      throw error;
    }
    check();
    positions.set(id,point);
    if (spell.when.vortex) enqueue((ctx,c,guard)=>pullWhirlpool(ctx,env,cast,guard),combat);
    if (spell.when.quake) enqueue((ctx,c,guard)=>shakeFocus(ctx,env,cast,guard),combat);
    if (spell.when.mischief) enqueue((ctx,c,guard)=>pulse(ctx,c,guard,'cycle',ctx.canvas.tokens.placeables,current(c),null,id),combat);
    if (spell.when.birth) enqueue((ctx,c,guard)=>pulse(ctx,c,guard,'birth',ctx.canvas.tokens.placeables,current(c),null,id),combat);
    if (spell.when.panels) enqueue((ctx,c,guard)=>pushFromPanels(ctx,env,cast,guard),combat);
    if (profile.zoneCard && spell.when.occupancy)
      await occupy(getContext(),combat,check,plan.targets.map(e=>e.token),id);
    if (spell.when.antimagic) enqueue((ctx,c,guard)=>occupy(ctx,c,guard,ctx.canvas.tokens.placeables),combat);
    if (spell.when.initial && spell.damage && spell.when.enter && !spell.when.entryAndEnd) for (const entry of plan.targets)
      remember(id+'/'+entry.token.id,current(combat));
  }

  async function cleanup(ctx,combat,check,all=false) {
    const {scene,tokens} = ctx.canvas;
    if (all || !combat.started) {
      await clearGrowth(scene,combat,check,all);
      await clearRubble(scene,combat,check,all);
    }
    const actors = new Set(tokens.placeables.filter(t=>!t.isPreview).map(t=>t.document.actor).filter(Boolean));
    const referenced = new Set();
    for (const actor of actors) for (const effect of effectsOf(actor)) {
      const tag=conditionOf(effect);
      if (tag?.combat===combat.id && !tag.currentTurn && !effect.disabled) referenced.add(tag.cast);
    }
    for (const actor of actors) {
      for (const effect of concentrating(actor)) {
        const info = concentrationOf(effect);
        if (info?.combat===combat.id && (all || ended(info,combat) || incapacitated(actor.statuses)
          || actor.system.attributes.hp?.value<=0 || info.conditional && !referenced.has(info.cast))) {
          if (!all && combat.started && !effect.disabled && !effect.isSuppressed && !incapacitated(actor.statuses) &&
            info.stone && ended(info,combat)) await matureStone(ctx,combat,effect,check);
          if (!all && combat.started && !effect.disabled && !effect.isSuppressed && !incapacitated(actor.statuses) &&
              combat.flags[ID]?.areas?.[info.cast]?.barrier==='stone' &&
              !combat.flags[ID].areas[info.cast].temporaryStone && ended(info,combat))
            flagReview(combat,scene,'石墙术专注已满。请 GM 核对永久石墙及破口，临时模板将清除。');
          check(); await endFocus(actor,effect.id);
        }
      }
    }
    for (const [id,ref] of areas(combat)) {
      if (ref.scene!==scene.id) continue;
      const actor = tokens.get(ref.source)?.document.actor;
      const doc = ref.template && scene.templates.get(ref.template), tag=doc?.flags?.[ID]?.volume;
      const owns = tag?.combat===combat.id && tag.cast===id;
      const focus = ref.focus && actor?.effects?.get(ref.focus);
      const matches=focus && concentrationOf(focus)?.cast===id && concentrationOf(focus)?.combat===combat.id;
      const terrain=terrainOf(scene,combat,id,ref);
      if (!ref.exhausted && (owns || ref.follow) && !all && actor && (!ref.actor || ref.actor===actor.id) && !ended(ref,combat) &&
        (!ref.focus || matches && !focus.disabled && !focus.isSuppressed)) {
        if (ref.terrain && terrain.length!==1+(ref.layers?.length??0)) flagReview(combat,scene,'困难地形已被移除，请 GM 核对移动消耗。');
        continue;
      }
      check();
      if (ref.bead && !ref.detonated && owns && !all && combat.started && !matches &&
          ctx.game.settings.get(ID,'spatialSpells')!=='off') {
        // Claim the one-shot detonation before any dice or HP writes.
        // Losing focus again during damage must never repeat the blast.
        await combat.setFlag(ID,'areas.'+id+'.detonated',true);
        check();
        if (!combat.flags[ID].areas[id]?.detonated) changed();
        await pulse(ctx,combat,check,'detonate',tokens.placeables,current(combat),null,id);
      }
      if (ref.water) await endWater(ctx,combat,check,id);
      if (matches && (!owns || ref.exhausted)) { await endFocus(actor,ref.focus); check(); }
      for (const region of terrain) {await region.delete();check();}
      if (owns) await doc.delete();
      check();
      if (!all) await combat.unsetFlag(ID,'areas.'+id);
      if (!all && ref.anti) enqueue((live,c,guard)=>occupy(live,c,guard,live.canvas.tokens.placeables),combat);
      suspended.delete(id);
      positions.delete(id);
      selections.delete(id);
      travel.delete(id);
    }
    for (const actor of actors) {
      const stale = effectsOf(actor).filter(effect=>{
        const info=conditionOf(effect);
        if (info?.combat!==combat.id) return false;
        // Instantaneous stuns last until a save. Removing the caster never
        // releases the target. Outside combat the GM owns further saves.
        if (info.outlasts && (all || info.feeblemind || info.aged)) return false;
        if (info.untilSave) {
          if (all && !effect.disabled) warn((info.pain?'律令痛苦':info.trial==='indigo'?'靛光':'震慑')+'仍在持续，离开战斗后请 GM 继续处理回合末'+(info.repeat==='int'?'智力':'体质')+'豁免。');
          return false;
        }
        const parent = tokens.get(info.source)?.document.actor?.effects?.get(info.focus);
        return all || ended(info,combat) || info.occupancy && !combat.flags[ID]?.areas?.[info.cast] ||
          info.focus && (!parent || parent.disabled || parent.isSuppressed ||
          concentrationOf(parent)?.cast!==info.cast || parent.uuid!==effect.flags?.dnd5e?.dependentOn);
      });
      await removeConditions(actor,stale,check);
    }
  }

  // An edited spell can invalidate its own template. Isolate the failure so it
  // cannot also suppress the next area's damage or the end-of-turn cleanup.
  async function visit(ctx,combat,check,event,only,key,apply,newMove=false) {
    if (event!=='occupancy' && ctx.game.settings.get(ID,'spatialSpells')==='off') return;
    const {scene,tokens}=ctx.canvas;
    for (const [id,ref] of areas(combat)) {
      if (ref.exhausted || only && only!==id || ref.scene!==scene.id || ref.triggers && !ref.triggers.includes(event)
        || (event==='occupancy' ? !ref.occupancy : !newMove && !['ram','detonate'].includes(event) && suspended.get(id)===key)) continue;
      check();
      const atEnd=event==='end' || event==='quake' || event==='roots' || event==='ebb';
      if (ctx.game.combat!==combat || !combat.started || !atEnd && key && current(combat)!==key) changed();
      const doc=ref.template && scene.templates.get(ref.template), source=tokens.get(ref.source);
      const turn=source && tokenResources(ctx,source), tag=doc?.flags?.[ID]?.volume;
      if (!turn || turn.combat!==combat || !ref.follow && (tag?.cast!==id || tag.combat!==combat.id)) continue;
      const focus=ref.focus && turn.actor.effects.get(ref.focus);
      if (event==='detonate') {
        if (!ref.bead || !ref.detonated || !ref.focus || focus) changed();
      } else if (ref.focus && (!focus || focus.disabled || focus.isSuppressed || concentrationOf(focus)?.cast!==id)) continue;
      try {
        const item=turn.actor.items.get(ref.item), activity=item?.system.activities.get(ref.activity);
        const point=ref.follow ? bodyCenter(spellBody(source,scene.grid)) : areaPoint(doc,scene.grid);
        if (!activity || !point || ref.actor && ref.actor!==turn.actor.id || (item._stats?.modifiedTime ?? null)!==ref.revision) changed();
        const spell=ref.long?longZoneSpell(ctx,turn,activity,ref):readSpell(ctx,turn,activity,null,ref.level);
        if (!spell.when.zone || !spell.when[event]) continue;
        if (ref.plane && ref.plane!==planeOf(doc)) changed();
        if (spell.shape.wall && !ref.long) spell.shape=wallShape(spell,ref.span,scene.grid);
        const construct=spell.spirit??zoneBudget(spellRule(spell.id),ref.level);
        const budget=construct && areaBudget(ctx,id,ref,point,construct.limit);
        // After a GM handover only a new movement with its own ID can
        // establish a fresh entry save. Per-turn damage remains suspended.
        if (newMove && suspended.get(id)===key && (spell.damage || spell.when.travel)) continue;
        if (ref.rounds!==spell.when.rounds && ref.rounds===Math.min(14400,spell.when.rounds*2))
          spell.when={...spell.when,rounds:ref.rounds};
        if (event==='enter' && only && !(spell.modern && spell.damage && !spell.when.travel)) continue;
        if (ref.follow) {
          const {size,element,receipt}=ref.follow;
          if (!spell.when.follow || !focus || spell.shape.size!==size || !spell.elements.includes(element)) changed();
          const message=receipt && (selections.get(id) ?? ctx.game.messages?.get(receipt));
          const saved=message?.flags?.[ID]?.guardianSelection;
          if (receipt && (!message?.author?.isGM || message.id!==receipt || saved?.cast!==id || !Array.isArray(saved.warded)))
            throw Error('无法读回灵体卫士的 GM 保护名单');
          spell.warded=saved?.warded ?? [];
          spell.element=element;
        } else if (spell.when.follow || Object.keys(spell.shape).some(k=>spell.shape[k]!==tag.shape[k])) changed();
        const plan=targetingContext(ctx,source,spell,point,ref.globeKeys??[]);
        if (event==='occupancy' && ['dark-star','hunger-of-hadar'].includes(spell.id)) plan.contained=true;
        const guard = entry => {
          check();
          if (combat!==ctx.game.combat || !combat.started || !atEnd && key && current(combat)!==key ||
            combat.flags[ID].areas?.[id]?.source!==ref.source ||
            turn.actor!==tokens.get(ref.source)?.document.actor || event!=='occupancy' && ctx.game.settings.get(ID,'spatialSpells')==='off' ||
            entry && entry.actor!==tokens.get(entry.token.id)?.document.actor) changed();
          if (ref.follow) return;
          if (scene.templates.get(ref.template)!==doc || combat.flags[ID].areas?.[id]?.template!==ref.template) changed();
          const live=areaPoint(doc,scene.grid);
          if (!live || live.x!==point.x || live.y!==point.y || live.elevation!==point.elevation || live.direction!==point.direction) changed();
        };
        await apply({id,turn,focus,spell,plan,budget,construct,publicPulse:ref.publicPulse===true},guard);
      } catch(error) { check(); interrupted(error,combat,scene); }
    }
  }

  // Occupancy is a current state. Unlike a hit, it can be safely reconciled
  // on reconnect. Passing straight through never leaves a lingering silence.
  function occupy(ctx,combat,check,tokens,only) {
    return visit(ctx,combat,check,'occupancy',only,null,async(cast,guard)=>{
      const {turn,plan,spell,id}=cast;
      const affected=(spell.when.follow || spell.when.wind || spell.when.antimagic) && tokens.includes(turn.source) ?
        ctx.canvas.tokens.placeables : tokens;
      for (const token of affected) {
        if (!token || token.isPreview || token.document.parent!==turn.scene || !token.document.actor) continue;
        const actor=token.document.actor, live=effectsOf(actor).filter(e=>conditionOf(e)?.cast===id);
        const entry=spellTarget(plan,token,spellBody(token,plan.grid));
        if (!entry || entry.reason || entry.nullified && spellRule(spell.id).sustainOccupants) await removeConditions(actor,live,guard);
        else if (spellRule(spell.id).sustainOccupants && !live.length && ctx.game.settings.get(ID,'spatialSpells')!=='off') {
          cast.conditions ??= await conditionData(ctx,spell);
          guard(entry);
          await applyConditions(ctx,cast,entry,false,guard);
        }
      }
    });
  }

  function pulse(ctx,combat,check,event,tokens,key,movement,only) {
    return visit(ctx,combat,check,event,only,key,async(cast,guard)=>{
      const {turn,spell,plan,focus,id}=cast, targets=[];
      if ((event==='cycle' || event==='roots') && !await cyclePhase(ctx,env,cast,event,guard)) return;
      pulsePhase(cast,event);
      const old=only && event==='enter' && positions.get(id);
      const previous=old && targetingContext(ctx,turn.source,spell,old);
      if (only && event==='enter') {
        positions.set(id,plan.origin);
        if (!previous || spell.shape.kind==='cube' && old.direction!==plan.origin.direction)
          throw Error('无法确认持续区域移动前的位置或旋转路径');
      }
      // Insect Plague has distinct creation, first entry and end-of-turn
      // saves. Grease checks each entry. Other damage zones cap per turn.
      const {construct,budget}=cast;
      const receipt=zoneReceipt(spell,key,event,movement?.id);
      if (spell.when.prism) {
        const token=tokens[0];
        if (!token?.document.actor || token===turn.source || budget.exempt.includes(token.id) || used.has(id+'/'+token.id+'/'+receipt)) return;
        remember(id+'/'+token.id,receipt);
        const outcome=await prismPass(ctx,cast,token,movement,{...env,check:guard,approve:env.approve??confirmSpells},resolveTargets);
        if (outcome.rows.length) await reportCast(ctx,cast,outcome,post,{privateOnly:true,pulse:'虹光法墙'});
        return;
      }
      const movingAura=spell.when.follow && !!movement && tokens.includes(turn.source);
      if (movingAura && !spell.modern) return;
      for (const token of movingAura ? ctx.canvas.tokens.placeables : tokens) {
        if (!token || token.isPreview || token.document.parent!==turn.scene || !token.document.actor
          || used.has(id+'/'+token.id+'/'+receipt)) continue;
        let entry;
        if (spell.when.travel) {
          if (!movement?.id || tokens.length!==1) changed();
          const path=thornTravel(plan,token,movement);
          if (!path.entry) continue;
          if (travel.get(id)?.key!==key) travel.set(id,{key,feet:new Map()});
          const remainder=travel.get(id).feet, ft=(remainder.get(token.id) ?? 0)+path.feet;
          cast.steps=Math.floor((ft+1e-7)/5);
          remainder.set(token.id,Math.max(0,ft-5*cast.steps));
          if (!cast.steps) continue;
          if (cast.steps>24) throw Error('单段穿过荆棘超过 120 尺，需 GM 核对');
          entry=path.entry;
        } else if (spell.when.barrier==='ice' && movement) entry=iceEntry(cast,token,movement);
        else if (previous) entry=movingZoneEntry(plan,previous,token);
        else if (movement && spell.shape.kind==='sphere') entry=sphereEntry(plan,token,movement,movingAura);
        else {
          const body=movement ? areaEntry(plan,token,movement) : spellBody(token,plan.grid);
          if (!body) continue;
          entry=spellTarget(plan,token,body);
        }
        if (construct && (construct.enemies && entry?.side!=='敌方' || budget.exempt.includes(token.id))) continue;
        if (entry && !entry.reason && !entry.nullified && !targets.some(t=>t.actor===entry.actor) && pulseTarget(cast,entry,event) &&
            (!spell.when.capture || captureEntry(cast,entry))) targets.push(entry);
      }
      if (!targets.length) return;
      if (targets.length>64) changed();
      if (spell.when.reverse || spell.when.water) await captureSaves(ctx,cast,targets,guard);
      if (cast.picker) {
        const [title,help,limit]=cast.picker;
        const chosen=gameRules(ctx) && (spell.when.storm || spell.when.roots)?
          targets.filter(e=>{
            const d=e.token.document;
            if (!opposing(cast.turn.source,e.token) || d.hidden || d.isSecret) return false;
            if (event!=='roots') return true;
            if (d.movementAction==='fly' || e.actor.statuses.has('restrained')) return false;
            try {return Math.abs(flightFloor(ctx,d,d)-d.elevation)<.001;}
            catch {return false;}
          }).slice(0,limit):
          await chooseBodies(ctx,title,help,targets,limit,guard);
        if (!chosen.length) return;
        targets.splice(0,targets.length,...chosen);
      }
      for (const t of targets) remember(id+'/'+t.token.id,receipt);
      if (spell.when.spirit && (targets.length!==1 || !await offerHealing(ctx,cast,targets[0],guard))) return;
      cast.conditions=await conditionData(ctx,spell);
      cast.damageConfig=prepareSpellDamage(spell,ctx);
      if (cast.weather) cycleDamage(cast);
      pulseDamage(cast,event);
      guard();
      if (focus && (!turn.actor.effects.has(focus.id) || focus.disabled)) changed();
      try {
        const outcome=await resolveTargets(ctx,cast,targets,{...env,check:guard,approve:env.approve ?? confirmSpells});
        if (outcome.rows.some(r=>r.needsReview)) throw Error('区域豁免回执不完整');
        await afterPulse(ctx,env,cast,event,outcome.rows,guard);
        if (spell.when.capture || spell.when.reverse) await afterCapture(ctx,env,cast,outcome.rows,guard);
        if (construct) {
          guard();
          const ref=combat.flags[ID].areas[id];
          const spent=budget.spent+zoneCost(construct,outcome.rows);
          if (!Number.isSafeInteger(spent) || spent<budget.spent ||
              areaBudget(ctx,id,ref,plan.origin,construct.limit).spent!==budget.spent) changed();
          if (spent!==budget.spent) await saveBudget(ctx,combat,id,ref,plan.origin,spent,construct,guard,budget.exempt);
          if (spent>=construct.limit) await cleanup(ctx,combat,check);
        }
        await reportCast(ctx,cast,outcome,post,{privateOnly:true,pulse:cast.steps ? '荆棘伤害 × '+cast.steps
          : {start:'回合开始',end:'回合结束',enter:'进入区域',detonate:'火球引爆',ram:'法球撞击',pull:'虚空牵引',quake:'地震余震',cycle:'施法者回合开始',roots:'根须束缚',birth:'建立区域',surge:'海啸推进'}[event]});
      } catch(error) {
        if (cast.outcome && ready(ctx) && !cast.audited)
          await reportCast(ctx,cast,cast.outcome,post,{interrupted:'区域结算'}).catch(()=>{});
        throw error;
      }
    },event==='enter' && !!movement?.id);
  }

  hooks.on('moveToken',(doc,movement)=>{
    const {game,canvas}=getContext();
    const mark=leftStoppedTime({game},doc,movement);
    if (mark) enqueue((ctx,c,guard)=>finishTimeMove(ctx,doc,mark,guard),game.combat);
    if (game.combat?.started && doc.parent===canvas.scene && movement?.id && movement.passed?.waypoints?.length) {
      const t=canvas.tokens.get(doc.id);
      if (t?.document===doc && effectsOf(doc.actor).some(e=>conditionOf(e)?.panic))
        enqueue((ctx,c,guard)=>escapePanic(ctx,t,guard),game.combat);
      if (t?.document===doc) for (const e of effectsOf(doc.actor)) if (conditionOf(e)?.mindCell)
        enqueue((ctx,c,guard)=>triggerIllusion(ctx,env,t,e,'move/'+movement.id,guard),game.combat);
    }
    if (game.combat?.started && doc.parent===canvas.scene && canvas.tokens.placeables.some(t=>
      effectsOf(t.document.actor).some(e=>conditionOf(e)?.channel || concentrationOf(e)?.tether)))
      enqueue((ctx,c,guard)=>checkChannels(ctx,c,guard),game.combat);
  });
  hooks.on('moveToken',(doc,movement)=>{
    const ctx=getContext(), combat=ctx.game.combat;
    if (!combat?.started || !ready(ctx) || doc.parent!==ctx.canvas.scene || !areas(combat).length
      || !movement?.passed?.waypoints?.length) return;
    const key=current(combat), token=ctx.canvas.tokens.get(doc.id);
    if (movement.id) {
      const id=combat.id+'/'+doc.id+'/'+movement.id;
      if (moves.has(id)) return;
      moves.add(id);
      if (moves.size>1024) moves.delete(moves.values().next().value);
    }
    enqueue(async(ctx,c,check)=>{
      try {
        for (const [id,ref] of areas(c)) {
          if (ref.barrier!=='gust' && !ref.shell && !ref.wind && !ref.anti || ref.scene!==doc.parent.id || ref.source!==doc.id) continue;
          const template=doc.parent.templates.get(ref.template);
          const tag=template?.flags?.[ID]?.volume;
          if (tag?.cast!==id || tag.combat!==c.id || planeOf(template)!==ref.plane ||
              concentrationOf(doc.actor?.effects.get(ref.focus))?.cast!==id) changed();
          if (ref.shell && shellSweeps(ctx,id,doc,movement)) {
            check();
            await endFocus(doc.actor,ref.focus);
            continue;
          }
          const p=bodyCenter(spellBody(token,doc.parent.grid));
          if (template.x!==Math.round(p.x) || template.y!==Math.round(p.y) || template.elevation!==p.elevation)
            await move(id,template,{x:Math.round(p.x),y:Math.round(p.y),elevation:p.elevation});
        }
        await pulse(ctx,c,check,'enter',[token],key,movement);
      }
      finally {
        const all=areas(c).some(([,r])=>r.anti && r.source===token.id);
        await occupy(ctx,c,check,all?ctx.canvas.tokens.placeables:[token]);
      }
    });
  });
  hooks.on('preUpdateMeasuredTemplate',(doc,delta)=>{
    const {game,canvas}=getContext(),tag=doc.flags?.[ID]?.volume,ref=game.combat?.flags?.[ID]?.areas?.[tag?.cast];
    if (!ref?.plane || ref.template!==doc.id || doc.parent!==canvas.scene || relocating.has(doc) || updatingPanels(doc,delta) ||
        stormUpdate(doc,delta) || resizingWave(doc,delta)) return;
    if (Object.keys(delta).some(k=>['x','y','elevation','direction','distance','width','t','hidden','flags'].includes(k.split('.')[0]))) {
      warn('该区域由施法记录维护，请通过战术动作调整方向，或先结束专注。');
      return false;
    }
  });
  hooks.on('updateMeasuredTemplate',(doc,delta)=>{
    const {game,canvas}=getContext(), meta=doc.flags?.[ID]?.volume;
    if (meta?.version!==2 || doc.parent!==canvas.scene || meta.combat!==game.combat?.id
      || !['x','y','elevation','direction','distance'].some(k=>k in delta)) return;
    const key=current(game.combat);
    const pending=relocating.get(doc);
    const authorized=!!pending && pending.cast===meta.cast && !pending.confirmed && doc.direction===pending.direction &&
      doc.x===pending.point.x && doc.y===pending.point.y && doc.elevation===pending.point.elevation;
    if (authorized) pending.confirmed=true;
    enqueue(async(ctx,c,check)=>{
      const ref=c.flags[ID]?.areas?.[meta.cast];
      if (!ref || ref.template!==doc.id || ref.scene!==canvas.scene.id) return;
      if (ref.plane) {
        if (!authorized) flagReview(c,canvas.scene,'持续区域的几何发生未授权变化，请 GM 核对或结束专注。');
        return;
      }
      if (ref.fixed) {
        flagReview(c,canvas.scene,'固定警戒区域不能移动，请 GM 还原原始位置或结束该区域。');
        return;
      }
      if (ref.movable && !authorized) {
        const point=areaPoint(doc,canvas.scene.grid);
        if (point) positions.set(meta.cast,point);
        else positions.delete(meta.cast);
        flagReview(c,canvas.scene,'区域未经战术动作移动，未自动处理本次移动伤害。请 GM 核对动作、位置和受影响人物。');
        return;
      }
      if (ref.terrain) {
        const regions=terrainOf(canvas.scene,c,meta.cast,ref), point=areaPoint(doc,canvas.scene.grid);
        if (regions.length!==1+(ref.layers?.length??0) || !point) changed();
        for (const region of regions) {
          const layer=region.flags[ID].spellTerrain.layer??0;
          await region.update(terrainShape(point,meta.shape,canvas.scene.grid,layer));
          check();
        }
      }
      await pulse(ctx,c,check,'enter',canvas.tokens.placeables,key,null,meta.cast);
      await occupy(ctx,c,check,canvas.tokens.placeables,meta.cast);
    });
  });
  hooks.on('createToken',doc=>{
    const ctx=getContext();
    if (doc.parent===ctx.canvas.scene && areas(ctx.game.combat).some(([,r])=>r.occupancy))
      enqueue((ctx,c,check)=>occupy(ctx,c,check,[ctx.canvas.tokens.get(doc.id)]));
  });
  hooks.on('combatTurnChange',(combat,previous,after)=>{
    const {prev,next}=transition(previous,after);
    const ctx=getContext();
    if (!ready(ctx) || !combat.started || ctx.game.combat!==combat || !next?.combatantId ||
      !marked(ctx,combat) && !zombieDue(ctx,combat)) return;
    const key=current(combat);
    if (turns.has(key) || prev && (next.round<prev.round || next.round===prev.round && next.turn<=prev.turn)) return;
    turns.add(key);
    if (turns.size>512) turns.delete(turns.values().next().value);
    enqueue(async(ctx,c,check)=>{
      const stampAtStart=combatStamp(c,ctx.canvas.scene);
      const guard=()=>{
        check();
        if (ctx.game.combat!==c || current(c)!==key || combatStamp(c,ctx.canvas.scene)!==stampAtStart) changed();
      };
      guard();
      const before=prev?.tokenId && ctx.canvas.tokens.get(prev.tokenId);
      if (before && prev.round>0) {
        const last=stamp(c,prev.round,prev.turn);
        await pulse(ctx,c,guard,'end',[before],last);
        for (const [id,ref] of areas(c)) if (ref.source===before.id) {
          if (ref.triggers?.includes('ebb')) await visit(ctx,c,guard,'ebb',id,last,lowerWave);
          for (const event of ['quake','roots']) if (ref.triggers?.includes(event))
            await pulse(ctx,c,guard,event,ctx.canvas.tokens.placeables,last,null,id);
        }
        await finishDelayed(ctx,env,before,prev,guard);
        await escapePanic(ctx,before,guard);
        await checkChannels(ctx,c,guard,before,prev.round);
        const groups=new Map();
        for (const e of effectsOf(before.document.actor)) {
          const info=conditionOf(e);
          if (info?.combat!==c.id || !info.repeat || info.damageOnly || e.disabled || e.isSuppressed ||
            before.document.actor.statuses?.has('dead')) continue;
          if (info.flee && canSeeFear(ctx,before,e) || info.pointFear && seesPointFear(ctx,before,info)) continue;
          if (!groups.has(info.cast)) groups.set(info.cast,[]);
          groups.get(info.cast).push(e);
        }
        for (const group of groups.values()) {
          guard();
          try {
            const verify=snareSaveGuard(ctx,group,before,realitySaveGuard(ctx,group,before,guard));
            if (!verify) continue;
            const follow=recurringDamage(ctx,env,before,group[0],guard);
            const save=await repeatSave(ctx,before,group,verify);
            if (save?.success) await escapeWater(ctx,env,before,group,guard);
            const damage=save && !save.success && !save.needsReview && follow?await follow():null;
            guard();
            if (save?.needsReview) flagReview(c,ctx.canvas.scene,'回合结束 · '+save.label+'，原状态保留');
            if (save) await post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:before.id},
              content:'回合结束 · '+save.label+(save.progress?' · '+save.progress:save.success?' · 状态解除':damage?' · '+damage.text:''),
              rolls:[save.original,save.roll,save.bonus,...damage?.rolls??[]].filter(Boolean)});
          } catch (error) { guard(); interrupted(error,c,ctx.canvas.scene); }
        }
      }
      await cleanup(ctx,c,guard);
      guard();
      if (zombieDue(ctx,c)) flagReview(c,ctx.canvas.scene,'死亡一指 · 已到施法者下回合，请 GM 处理听命僵尸起身和加入战斗。');
      try { await acidTurn(ctx,env,ctx.canvas.tokens.get(next.tokenId),guard); }
      catch (error) { guard(); interrupted(error,c,ctx.canvas.scene); }
      const active=ctx.canvas.tokens.get(next.tokenId);
      try {await realityTurn(ctx,env,active,guard);}
      catch (error) {guard();interrupted(error,c,ctx.canvas.scene);}
      try {await violetTurn(ctx,env,active,guard);}
      catch (error) {guard();interrupted(error,c,ctx.canvas.scene);}
      await illusionTurn(ctx,env,active,guard);
      await pulse(ctx,c,guard,'pull',[active],key);
      await pulse(ctx,c,guard,'start',[active],key);
      await visit(ctx,c,guard,'lift',null,key,(cast,check)=>rise(ctx,env,cast,active,check));
      for (const [id,ref] of areas(c)) if (ref.source===next.tokenId && ref.triggers?.includes('surge')) {
        await visit(ctx,c,guard,'surge',id,key,async(cast,check)=>{
          await advanceWave(ctx,env,cast,check,guard);
          await pulse(ctx,c,guard,'surge',ctx.canvas.tokens.placeables,key,null,id);
        });
      }
      for (const [id,ref] of areas(c)) if (ref.source===next.tokenId && ref.triggers?.includes('cycle')) {
        if (ref.mischief) await visit(ctx,c,guard,'cycle',id,key,(cast,check)=>shiftMischief(ctx,cast,check,move));
        await pulse(ctx,c,guard,'cycle',ctx.canvas.tokens.placeables,key,null,id);
      }
      await visit(ctx,c,guard,'drift',null,key,async(cast,check)=>{
        if (cast.turn.source.id!==next.tokenId) return;
        const ref=c.flags[ID].areas[cast.id],doc=ctx.canvas.scene.templates.get(ref.template);
        const point=await driftPoint(ctx,cast,check);
        check();
        if (!ref.drift || concentrationOf(cast.turn.actor.effects.get(ref.focus))?.cast!==cast.id) changed();
        await move(cast.id,doc,point);
      });
      await commandTurn(ctx,c,ctx.canvas.tokens.get(next.tokenId),guard,text=>flagReview(c,ctx.canvas.scene,text),env);
      await confusionTurn(ctx,c,ctx.canvas.tokens.get(next.tokenId),guard,post);
    },combat);
  });

  // Dependents also disappear if the caster voluntarily ends concentration.
  // Look up the current effect by ID before deletion; the system may already
  // have removed it through its own dependentOn registry.
  const refresh=()=>enqueue(cleanup);
  hooks.on('deleteActiveEffect',effect=>{ if (concentrationOf(effect) || conditionOf(effect)?.focus) refresh(); });
  hooks.on('updateActiveEffect',(effect,delta)=>{
    if ((concentrationOf(effect) || conditionOf(effect)?.focus) && 'disabled' in delta ||
      incapacitated(effect.parent?.statuses) && effectsOf(effect.parent).some(concentrationOf)) refresh();
  });
  hooks.on('deleteMeasuredTemplate',doc=>{ if (doc.flags?.[ID]?.volume?.version===2) refresh(); });
  hooks.on('deleteCombatant',c=>enqueue(cleanup,c.parent));
  hooks.on('deleteCombat',c=>{
    if (pendingReview?.combat===c) pendingReview=null;
    enqueue((ctx,c,check)=>cleanup(ctx,c,check,true),c);
  });
  hooks.on('deleteToken',doc=>{
    const ctx=getContext();
    if (doc.parent===ctx.canvas?.scene && ctx.game.combat && marked(ctx,ctx.game.combat)) refresh();
  });
  hooks.on('updateCombat',(c,changes)=>{ if ('round' in changes && !c.started) enqueue(cleanup,c); });
  hooks.on('createActiveEffect',effect=>{
    if (incapacitated(effect.parent?.statuses) && effectsOf(effect.parent).some(concentrationOf)) refresh();
  });
  hooks.on('dnd5e.damageActor',(actor,changes)=>{
    if (changes?.total!=null && !(changes.total<0) || replacingTemp(actor,changes)) return;
    if (actor.system?.attributes?.hp?.value<=0 && effectsOf(actor).some(concentrationOf)) refresh();
    const doom=changes?.total<0 && ailment(actor,'con');
    if (doom) enqueue((ctx,c,check)=>illnessDamage(ctx,c,actor,doom,check));
    // One repeat save per damage event. The receipt refers to the exact
    // originating cast, not an item name or a client-supplied effect flag.
    for (const effect of effectsOf(actor)) {
      const ref=conditionSource(effect);
      const trigger=spellRule(ref?.spell).onDamage;
      if (!trigger || !(trigger.rider?conditionOf(effect)?.[trigger.rider]:effect.statuses?.has(trigger.status)) ||
          ref.actor!==actor || !ref.focus || !(changes?.total<0)) continue;
      enqueue(async(ctx,c,check)=>{
        const token=ref.target,info=conditionOf(effect),owner=ref.source.document.actor;
        if (ref.combat!==c || !info || effect.disabled || effect.isSuppressed || actor.statuses.has('dead') ||
          actor.effects.get(effect.id)!==effect || owner?.effects.get(ref.focus.id)!==ref.focus) return;
        const guard=()=>{
          check();
          if (ctx.canvas.tokens.get(token.id)!==token || token.document.actor!==actor ||
              ctx.canvas.tokens.get(ref.source.id)!==ref.source || ref.item.actor!==owner ||
              info.cast!==ref.cast || info.combat!==c.id || info.focus!==ref.focus.id || effect.origin!==ref.focus.uuid ||
              info.repeat!==trigger.save || ref.item._stats?.modifiedTime!==ref.revision) changed();
        };
        guard();
        const save=await repeatSave(ctx,token,[effect],guard,true);
        if (!save || save.needsReview) return flagReview(c,ctx.canvas.scene,trigger.label+'受伤复判回执不完整，请 GM 核对。');
        await post({whisper:[ctx.game.user.id],speaker:{scene:ctx.canvas.scene.id,token:token.id},
          content:trigger.label+' · 受伤复判 · '+save.label+(save.success?' · '+trigger.success:''),
          rolls:[save.original,save.roll,save.bonus].filter(Boolean)});
      });
    }
    // Damage hooks do not identify the responsible faction. Let the
    // active GM distinguish harm by the caster's party from other damage.
    for (const effect of effectsOf(actor)) {
      const ref=conditionSource(effect);
      const label=conditionOf(effect)?.approach?'鼓动贪欲':spellRule(ref?.spell).harmEnds;
      if (!label || !ref || !(changes?.total<0)) continue;
      enqueue(async(ctx,c,check)=>{
        if (ref.combat!==c || actor.effects.get(effect.id)!==effect) return;
        const dialog=globalThis.foundry?.applications?.api?.DialogV2;
        if (!dialog) return warn(label+'受术者受伤，请 GM 核对伤害来源和持续效果。');
        const cause=ref.spell==='compelled-duel'?'施法者的同伴':'施法者或同伴';
        if (await dialog.confirm({window:{title:label+' · 受术者受伤'},rejectClose:false,defaultYes:false,
          content:'<p>这是'+cause+'造成的伤害吗？确认后解除该目标的持续效果。</p>'}))
          await removeConditions(actor,[effect],check);
      },ref.combat);
    }
    const wake=effectsOf(actor).filter(e=>conditionOf(e)?.wake || changes?.total<0 &&
      conditionOf(e)?.indifferentTo && conditionSource(e)?.spell==='calm-emotions');
    if (wake.length) enqueue((ctx,c,check)=>removeConditions(actor,wake.filter(e=>conditionOf(e)?.combat===c.id),check));
  });
  function resume() {
    const ctx=getContext(), combat=ctx.game.combat;
    if (!ready(ctx) || !combat) return;
    // No client-local receipt can prove what the previous GM already applied.
    // Do not replay the in-progress turn after reconnecting or taking over.
    for (const [id,ref] of areas(combat)) {
      suspended.set(id,current(combat));
      const point=areaPoint(ctx.canvas.scene.templates.get(ref.template),ctx.canvas.scene.grid);
      if (point) positions.set(id,point);
    }
    if (areas(combat).some(([,r])=>r.triggers?.some(t=>t!=='occupancy')))
      flagReview(combat,ctx.canvas.scene,'持续区域已恢复。本回合剩余的进出效果请 GM 核对，下回合恢复自动触发。');
    if (marked(ctx,combat)) refresh();
    if (areas(combat).some(([,r])=>r.occupancy)) enqueue((ctx,c,check)=>occupy(ctx,c,check,ctx.canvas.tokens.placeables));
  }
  let wasGM=activeGM(getContext().game);
  hooks.on('userConnected',()=>{
    const elected=activeGM(getContext().game);
    if (elected && !wasGM) resume();
    wasGM=elected;
  });
  hooks.on('canvasReady',resume);
  hooks.on('canvasTearDown',()=>{pendingReview=null;queue.length=0;used.clear();suspended.clear();turns.clear();moves.clear();positions.clear();selections.clear();travel.clear();});
  getContext().game.socket?.on?.('connect',resume);
  resume();
  return {create,move,shorten,enqueue,flush,flagReview,clearReview,get review(){return review();},get busy(){return running || !!queue.length;}};
}
