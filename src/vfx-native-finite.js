import {combatNatureSpellId, combatNatureContinuous, bindCombatNatureNativeVisual} from './vfx-combat-nature-spells.js';
import {utilitySpellId, utilityTemplateStage, utilityResidue, bindUtilityNativeVisual} from './vfx-utility-spells.js';
import {wardSupportSpellId, wardSupportContinuous, bindWardSupportNativeVisual} from './vfx-ward-support-spells.js';
import {summoningFiniteSpell, summoningTemplateStage, summoningResidue, bindSummoningNativeVisual} from './vfx-summoning-spells.js';
import {mentalFiniteSpell, mentalTemplateStage, bindMentalTemplateStage} from './vfx-mental-spells.js';
import {divinationFiniteSpell, divinationTemplateStage, bindDivinationTemplateStage} from './vfx-divination-spells.js';
import {controlFiniteSpell} from './vfx-control-spells.js';
import {illusionFiniteSpell} from './vfx-illusion-spells.js';
import {elementalSpellId} from './vfx-elemental-spells.js';
import {forcePsychicSpellId} from './vfx-force-psychic-spells.js';
import {offensiveSpellId} from './vfx-offensive-spells.js';
import {persistentVisualKey,sustainSpellVisual} from './vfx-persistent.js';

function attackOnly(event){
  const id=offensiveSpellId(event);
  return !!id&&!['witch-bolt','vampiric-touch','chill-touch'].includes(id);
}
// Only these exact authored attempts have no persistent target-state body.
export const nativeFiniteSpell = event => !!(attackOnly(event) || combatNatureSpellId(event) || utilitySpellId(event) || wardSupportSpellId(event) || summoningFiniteSpell(event) || mentalFiniteSpell(event) || divinationFiniteSpell(event) || controlFiniteSpell(event) || elementalSpellId(event) || forcePsychicSpellId(event) || illusionFiniteSpell(event));
export const nativeFiniteOpening = event => nativeFiniteSpell(event) && !!persistentVisualKey(event)
  && (event.lifecycle.phase === undefined || event.lifecycle.phase === 'opening' || ((combatNatureContinuous(event) || utilityTemplateStage(event) || utilityResidue(event) || wardSupportContinuous(event) || summoningTemplateStage(event) || summoningResidue(event) || divinationTemplateStage(event) || mentalTemplateStage(event)) && event.lifecycle.phase === 'sustain'));

// Keep native ownership in CombatEffects; only the local drawing/audio input
// is projected to an ordinary finite attempt. No geometry or clock is rebuilt
// when adopting an already playing attempt after late native confirmation.
export function bindNativeFiniteVisual(visual, event, {age = 0} = {}) {
  // A linked duration can own a successful cast or its cleanup template
  // without making the projectile, impact or untargeted attempt a condition.
  const shot=event.attack&&(event.spellId==='lightning-arrows' || (!event.selfTarget&&event.targetKeys?.length
    && ['shillelagh','produce-flame'].includes(event.spellId)));
  if (elementalSpellId(event) || forcePsychicSpellId(event) || controlFiniteSpell(event) || attackOnly(event)
      || event.spellId==='eldritch-blast' || shot || ['frost-rebuke','living-bark'].includes(event.spellMode)) {
    if (!persistentVisualKey(event) || ![undefined,'opening'].includes(event.lifecycle.phase)) return null;
    return finiteAttempt(visual,age);
  }
  // Without a public footprint or recipient the caster still owns one
  // release. Do not convert that spark into a persistent area or condition.
  if (visual?.root.userData.sourceOnly) {
    if (!persistentVisualKey(event) || ![undefined,'opening'].includes(event.lifecycle.phase)) return null;
    return finiteAttempt(visual,age);
  }
  // An instantaneous composition (for example a single pressure wave) may
  // have no body left at the native handoff. Finish that opening once. An
  // update or reconnection can never recreate the spent impact.
  if (visual?.root.userData.librarySpell) {
    const body = sustainSpellVisual(visual, event, {age});
    if (body || !persistentVisualKey(event) || ![undefined,'opening'].includes(event.lifecycle.phase)) return body;
    return finiteAttempt(visual, age);
  }
  if (visual?.root.userData.heldField && nativeFiniteOpening(event))
    return sustainSpellVisual(visual,event,{age});
  if (combatNatureContinuous(event)) return bindCombatNatureNativeVisual(visual,event,{age});
  if (utilityTemplateStage(event) || utilityResidue(event)) return bindUtilityNativeVisual(visual,event,{age});
  if (wardSupportContinuous(event)) return bindWardSupportNativeVisual(visual,event,{age});
  if (summoningTemplateStage(event) || summoningResidue(event)) return bindSummoningNativeVisual(visual,event,{age});
  if (mentalTemplateStage(event)) return bindMentalTemplateStage(visual,event,{age});
  if (divinationTemplateStage(event)) return bindDivinationTemplateStage(visual,event,{age});
  return nativeFiniteOpening(event) ? finiteAttempt(visual,age) : null;
}

function finiteAttempt(visual,age) {
  if (!visual || visual.end || !Number.isFinite(visual.duration)
    || !Number.isFinite(age) || age < 0 || age >= visual.duration) return null;
  let finished = false, disposed = false;
  return {
    root: visual.root, duration: visual.duration, cues: visual.cues,
    get phase() { return finished ? 'ending' : 'opening'; },
    get finished() { return finished; },
    update(time) {
      if (disposed || finished || !Number.isFinite(time) || time < 0) return;
      visual.update(time);
      if (time >= visual.duration) { finished = true; visual.root.visible = false; }
    },
    // Native cancellation/expiry can cut an attempt short. Immediate local
    // finish avoids inventing an outro or advancing to an unplayed impact cue.
    end() {
      if (disposed || finished) return false;
      finished = true; visual.root.visible = false; return true;
    },
    dispose() { if (disposed) return; disposed = true; visual.dispose(); }
  };
}
