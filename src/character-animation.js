import { WEAPON_MOTIONS } from "./weapon-motion.js";
import { normalizeWeaponVisual, weaponClip, WEAPON_MOTION_STYLES } from './weapon-visuals.js';
import { AnimationClip, AnimationMixer, LoopOnce, LoopRepeat } from "three";

const aliases = { idle: /^(idle|standing|待机)(\b|[_ .-])/i, walk: /walk.*loop|^walk$/i,
  melee: /slash|melee|sword.*attack|攻击/i, ranged: /shoot|bow|ranged|射击/i,
  cast: /cast|spell.*shoot|施法/i, heal: /heal|cast|治疗/i };

// Animation affects the imported rig only; the FVTT Token transform stays authoritative.
export function createCharacterAnimator(root, clips = [], descriptor = {}, { onStep = () => {} } = {}) {
  let mixer;
  try {
  const wind = clips.some(clip => clip.name === "run") && clips.some(clip => clip.name === "flight-cruise");
  const run = wind && clips.find(clip => clip.name === "run");
  let running = false;
  mixer = new AnimationMixer(root);
  const fade = .18;
  const weaponRig = ['greystone','sparrow'].includes(descriptor.weaponRig);
  const defaultEquipment=normalizeWeaponVisual({weapon:descriptor.weaponRig === 'sparrow' ? 'longbow' : 'longsword',shield:descriptor.weaponRig === 'greystone'});
  let equipment=defaultEquipment, heldEquipment=defaultEquipment, actingEquipment=null;
  let equipmentKey=JSON.stringify(defaultEquipment), equipmentAllowed=true;
  const attachments=[];
  let releasedArrow=null,actionSerial=0;
  function restoreArrow(){
    if(releasedArrow)releasedArrow.visible=true;
    releasedArrow=null;
  }
  const attackVariants=new Map();
  if(weaponRig)root.traverse(node=>{if(node.userData?.fvttWeapon)attachments.push(node);});
  function showEquipment(profile) {
    restoreArrow();
    for(const node of attachments){
      const tag=node.userData.fvttWeapon, hand=node.userData.fvttHand ?? 'right';
      node.visible=tag === 'shield' ? profile.shield : hand === 'primary-left' ? tag === profile.weapon : hand === 'left' ? (profile.grip === 'offhand' ? tag === profile.weapon : tag === profile.offhand) : tag === (profile.grip === 'offhand' ? profile.offhand : profile.weapon);
    }
  }
  const findExact = (requested, advance = false) => {
    if (weaponRig) {
      const kind = WEAPON_MOTIONS.includes(requested) ? (['weapon-bow','weapon-crossbow'].includes(requested) ? 'ranged' : 'melee') : requested;
      const profile=actingEquipment ?? heldEquipment;
      const specialized=weaponRig && weaponClip(profile,kind);
      if(specialized){
        const specific=!profile.thrown && !profile.shieldBash ? specialized.replace(/^[^-]+/,profile.weapon) : specialized;
        const style=!profile.thrown && !profile.shieldBash && WEAPON_MOTION_STYLES[profile.weapon];
        const choreographed=style ? `motion-${style}-${specialized.slice(specialized.indexOf('-')+1)}` : null;
        const clip=(specific!==specialized ? clips.find(clip=>clip.name === specific) : null) ?? clips.find(clip=>clip.name === choreographed) ?? clips.find(clip=>clip.name === specialized);
        if(clip){
          if(advance && clip.name.endsWith('-attack')){
            const variants=[clip,...[2,3].map(n=>clips.find(c=>c.name===`${clip.name}-${n}`)).filter(Boolean)];
            const index=attackVariants.get(clip.name) ?? 0;attackVariants.set(clip.name,(index+1)%variants.length);
            return variants[index%variants.length];
          }
          return clip;
        }
      }
    }

    const kind = ["weapon-axe","weapon-hammer"].includes(requested) ? "weapon-heavy" : requested;
    const explicit = descriptor.clips?.[requested] ?? descriptor.clips?.[kind] ?? (kind === "idle" ? descriptor.animation : null);
    if (running && requested === "walk" && (!explicit || explicit === "walk")) return run;
    if (!wind && !down && ["idle", "walk"].includes(requested) && (!explicit || explicit === requested)) {
      const heldStaff = clips.find(clip => clip.name === `${requested}-staff`);
      if (heldStaff) return heldStaff;
    }
    if (requested === "cast" && (!explicit || explicit === "cast")) {
      const staffCast = clips.find(clip => clip.name === "cast-staff");
      if (staffCast) return staffCast;
    }
    if (explicit) return clips.find(clip => clip.name === explicit);
    return clips.find(clip => clip.name === kind) ?? clips.find(clip => aliases[kind]?.test(clip.name));
  };
  const find = (kind, advance = false) => findExact(kind, advance) ?? (WEAPON_MOTIONS.includes(kind)
    ? findExact(['weapon-bow','weapon-crossbow'].includes(kind) ? 'ranged' : 'melee') : null);
  const props = [], defaults = [];
  root.traverse?.(node => {
    if (['sword','spear','bow','staff','axe','hammer','crossbow'].includes(node.userData?.fvttWeaponProp)) props.push(node);
    if (node.userData?.fvttWeaponDefault === true) defaults.push({ node, visible: node.visible });
  });
  function legacyEquipment(nextKind, clip) {
    const specific = WEAPON_MOTIONS.includes(nextKind) && clip === findExact(nextKind);
    const category = specific ? nextKind.slice(7) : ['cast-staff','idle-staff','walk-staff'].includes(clip?.name) ? 'staff' : null;
    for (const node of props) { node.visible = node.userData.fvttWeaponProp === category; node.scale?.setScalar?.(node.visible ? 1 : 0); }
    for (const entry of defaults) entry.node.visible = specific || ['cast-staff','idle-staff','walk-staff'].includes(clip?.name) ? false : entry.visible;
  }
  let active = null, kind = "idle", moving = false, speed = 1, onceLeft = 0, disposed = false, down = false, casting = null;
  let flight = null, flightClips;
  if (wind) flightClips = new Map(clips.filter(clip => clip.name.startsWith("flight-"))
    .map(clip => [clip.name.slice(7), clip]));
  const retired = new Map(), transientClips = new Set();
  function stopRetired(action) {
    action.stop();
    const clip = action.getClip();
    if (transientClips.delete(clip)) mixer.uncacheClip(clip);
  }
  function transition(nextKind, once = false) {
    const flurry=nextKind==='flurry';
    const air = nextKind === "flight" && flightClips?.get(flight);
    const entry = air || find(flurry?'weapon-unarmed':nextKind, once) || (!once ? find("idle") : null);
    const clip = entry?.getClip?.() ?? entry;
    if (!clip || !Number.isFinite(clip.duration) || clip.duration <= 0) return false;
    let next = mixer.clipAction(clip);
    if (wind && retired.size) {
      mixer.update(0);
      for (const action of retired.keys()) {
        if (action.getEffectiveWeight() >= .005) continue;
        retired.delete(action);
        stopRetired(action);
      }
    }
    const returning = wind && !once && retired.has(next) ? next : null;
    if (returning) {
      // A short key release can return to the same gait before its fade ends.
      // Keep the outgoing sample alive. Share immutable tracks with a second
      // action so resetting the incoming one cannot snap both arms to bind.
      const copy = new AnimationClip(clip.name, clip.duration, clip.tracks);
      transientClips.add(copy);
      next = mixer.clipAction(copy);
    }
    legacyEquipment(flurry?'weapon-unarmed':nextKind, air ? findExact("idle") : entry);
    if (next === active && !once) return true;
    restoreArrow();if(once)actionSerial++;
    const prior = active;
    retired.delete(next); next.stopFading(); next.stopWarping();
    const airDuration = air && ({ascend:.62, brake:.56, land:.57})[flight];
    const single = once || !!airDuration;
    next.reset().setLoop(flurry ? LoopRepeat : single ? LoopOnce : LoopRepeat, flurry ? 2 : single ? 1 : Infinity).setEffectiveWeight(1)
      .setEffectiveTimeScale(flurry ? clip.duration/.4 : airDuration ? clip.duration/airDuration : nextKind === "walk" ? speed : 1);
    next.clampWhenFinished = single; next.play();
    if (prior && prior !== next) {
      if (wind) for (const action of retired.keys()) {
        action.setEffectiveWeight(action.getEffectiveWeight()).fadeOut(fade);
        retired.set(action, fade);
      }
      // Both gaits start at left contact. Preserve the supporting leg through a speed change.
      if (wind && kind === "walk" && nextKind === "walk")
        next.time = prior.time / prior.getClip().duration * clip.duration;
      else if (returning && !single) next.time = returning.time;
      // A sharp turn, touchdown or a cast can interrupt a blend. Start the
      // next fade from its actual contribution, not a full-strength pose.
      if (wind || air || kind === "flight") prior.setEffectiveWeight(prior.getEffectiveWeight());
      prior.crossFadeTo(next, fade, false); retired.set(prior, fade);
    }
    active = next; kind = nextKind; onceLeft = flurry ? .8 : once ? Math.min(8, clip.duration) : 0;
    return true;
  }
  function resumeLocomotion() {
    if (!down && flight && flightClips?.has(flight) && transition("flight")) return;
    if (transition(moving && find("walk") ? "walk" : "idle")) return;
    // A rig lacking the selected idle clip must not loop or freeze its old attack.
    mixer.stopAllAction();
    for (const clip of transientClips) mixer.uncacheClip(clip);
    transientClips.clear(); retired.clear(); active=null; onceLeft=0; kind="idle";
  }
  function cancelCasting(id) {
    if (!casting || casting.id !== id) return false;
    casting = null; onceLeft = 0;
    resumeLocomotion();
    return true;
  }
  function finishCasting(id) {
    if (disposed || down || !casting || casting.id !== id || casting.phase === "release") return false;
    const early = casting.phase === "windup";
    casting.phase = "release";
    if (early) {
      // Freeze the entire current blend, including an unfinished idle -> windup
      // fade. Fade those exact contributions out while an independent action
      // starts the release range. No rig tracks or native timings are changed.
      mixer.update(0);
      const outgoing = new Set([...retired.keys(), active]);
      for (const action of outgoing) {
        const weight = action.getEffectiveWeight();
        action.stopFading().setEffectiveWeight(weight);
        action.paused = true; action.fadeOut(fade); retired.set(action, fade);
      }
      const clip = active.getClip().clone(); transientClips.add(clip);
      const release = mixer.clipAction(clip);
      release.reset().setLoop(LoopOnce, 1).setEffectiveWeight(1).setEffectiveTimeScale(1);
      release.time = casting.split; release.clampWhenFinished = true;
      release.play().fadeIn(fade); active = release;
    } else {
      // The held action is already at the exact release boundary.
      active.time = casting.split; active.paused = false;
    }
    mixer.update(0);
    return true;
  }
  if (weaponRig) showEquipment(heldEquipment);
  transition("idle");
  return {
    setFlightClips(clips) {
      if (disposed) return;
      flightClips = clips;
      if (flight && !down && !casting && !onceLeft) resumeLocomotion();
    },
    setFlight(phase) {
      if (disposed || down || phase === flight) return;
      flight = phase;
      if (flight) moving = false;
      if (!casting && !onceLeft) resumeLocomotion();
    },
    get hasFlightClips() { return !!flightClips?.size; },
    setEquipment(value) {
      if(disposed || !weaponRig)return;
      if (equipmentAllowed && value?.inventoryKey != null && value.inventoryKey === equipmentKey) return;
      const next=normalizeWeaponVisual(value,defaultEquipment);
      const nextKey=value?.inventoryKey ?? JSON.stringify(next);
      const allowed=value != null;
      if(nextKey === equipmentKey && allowed === equipmentAllowed)return;
      equipment=next; equipmentKey=nextKey; equipmentAllowed=allowed;
      heldEquipment=equipment;
      // Inventory changes invalidate the held selection and any in-flight attack.
      // Ordinary identical snapshots do not override a successful weapon switch.
      actingEquipment=null;
      if(!allowed){onceLeft=0;casting=null;mixer.stopAllAction();for(const clip of transientClips)mixer.uncacheClip(clip);transientClips.clear();retired.clear();attackVariants.clear();active=null;}
      else if(!casting)onceLeft=0;
      showEquipment(heldEquipment);
      if(!casting){resumeLocomotion();if(down && active){active.paused=true;mixer.update(0);}}
    },
    get remainingToArrowRelease() {
      if(disposed||!active||!actingEquipment||actingEquipment.family!=='bow'||onceLeft<=0)return null;
      // The bundled bow attack clips release just past the midpoint.
      return Math.max(0,active.getClip().duration*.555-active.time);
    },
    beginCasting(id) {
      if (disposed || down || id == null) return false;
      if (casting?.id === id) return true;
      actingEquipment=null;if(weaponRig)showEquipment(heldEquipment);
      if (!transition("cast", true)) return false;
      moving = false; onceLeft = 0;
      casting = { id, phase: "windup", split: active.getClip().duration * .54 };
      return true;
    },
    finishCasting,
    cancelCasting,
    isCasting(id) { return casting !== null && (id === undefined || casting.id === id); },
    get castingPhase() { return casting?.phase ?? null; },
    play(name,weapon) {
      if(disposed || down || name === 'idle' || name === 'walk')return false;
      // A delayed native event cannot resurrect inventory from before a refresh
      // or permission revocation. Only the sanitized visual revision is compared.
      if(weaponRig && weapon && (!equipmentAllowed || (weapon.inventoryKey != null && weapon.inventoryKey !== equipmentKey)))return false;
      const previousActing=actingEquipment;
      // A temporary unarmed gesture must not replace the equipment used
      // by the next idle, walk or regular attack.
      actingEquipment=weaponRig ? normalizeWeaponVisual(weapon ?? (name==='weapon-unarmed'||name==='flurry'?{weapon:'unarmed'}:undefined),heldEquipment) : null;
      if(weaponRig)showEquipment(actingEquipment);
      const ok=transition(name,true);
      if(!ok){actingEquipment=previousActing;if(weaponRig)showEquipment(actingEquipment ?? heldEquipment);}
      if(ok){
        casting=null;
        if(weaponRig && weapon && !actingEquipment.shieldBash){
          // Throw/bashing flags describe the attack, not the following idle loop.
          heldEquipment=normalizeWeaponVisual({...actingEquipment,thrown:false,shieldBash:false});
        }
      }
      return ok;
    },
    setDown(value) {
      const next = value === true;
      if (disposed || next === down) return;
      down = next; moving = false; flight = null; onceLeft = 0; casting = null;
      actingEquipment=null;if(weaponRig)showEquipment(heldEquipment);
      mixer.stopAllAction();
      for (const clip of transientClips) mixer.uncacheClip(clip);
      transientClips.clear(); retired.clear(); active = null;
      transition("idle");
      // Pitching a walking or casting rig would leave it cycling while down.
      // Capture the stable first idle frame before the visual pose is lowered.
      if (active) { active.paused = down; mixer.update(0); }
    },
    setMoving(value, rate = 1, cellsPerSecond) {
      if (disposed || down) return;
      if (flight && !value) return;
      const wasRunning = running;
      if (run) {
        const pace = Number.isFinite(cellsPerSecond) ? cellsPerSecond : 2 * rate;
        running = !!value && pace > (running ? 1.55 : 1.84);
        rate = pace / (running ? 2 : 1.35);
      }
      const nextSpeed = Math.max(.55, Math.min(run ? 1.38 : 1.8, Number.isFinite(rate) ? rate : 1));
      if (!casting && !onceLeft && active && moving === !!value && running === wasRunning && (kind === "walk" || kind === "idle")) {
        if (kind === "walk" && speed !== nextSpeed) active.setEffectiveTimeScale(nextSpeed);
        speed = nextSpeed;
        return;
      }
      moving = !!value; speed = nextSpeed;
      // Stationary movement updates must never release a held cast. Genuine
      // movement cancels the pose and resumes locomotion; stale cast IDs are inert.
      if (casting) {
        if (!moving) return;
        cancelCasting(casting.id);
      }
      if (onceLeft > 0) return;
      resumeLocomotion();
      if (kind === "walk") active?.setEffectiveTimeScale(speed);
    },
    update(dt) {
      if (disposed || down || !Number.isFinite(dt) || dt < 0) return;
      const walking = kind === "walk" && moving && active, before = walking ? active.time : 0;
      if (casting) {
        const state = casting;
        if (state.phase === "windup") {
          const advance = Math.min(dt, Math.max(0, state.split - active.time));
          mixer.update(advance);
          if (active.time >= state.split - 1e-9) {
            active.time = state.split; active.paused = true; state.phase = "hold";
            mixer.update(0);
          }
          if (dt > advance) mixer.update(dt - advance);
        } else if (state.phase === "release") {
          const left = Math.max(0, active.getClip().duration - active.time);
          mixer.update(Math.min(dt, left));
          if (dt >= left) {
            casting = null;
            resumeLocomotion();
            if (dt > left) mixer.update(dt - left);
          }
        } else mixer.update(dt);
      } else mixer.update(dt);
      if(actingEquipment?.thrown && active && active.time / active.getClip().duration >= .58){
        const throwingHand=actingEquipment.grip === 'offhand' ? 'left' : 'right';
        for(const node of attachments){
          const hand=node.userData.fvttHand ?? 'right';
          if(node.userData.fvttWeapon === actingEquipment.weapon && hand === throwingHand)node.visible=false;
        }
      }
      if (walking && dt <= .2) {
        const duration = active.getClip().duration, advance = dt * speed;
        for (const phase of (wind ? [.035, .535] : [.12, .62])) {
          const until = ((phase * duration - before) % duration + duration) % duration;
          if (until > 0 && until <= advance) onStep();
        }
      }
      for (const [action, left] of retired) {
        if (left <= dt) { stopRetired(action); retired.delete(action); } else retired.set(action, left - dt);
      }
      if (onceLeft > 0 && (onceLeft -= dt) <= fade) {
        actingEquipment=null;if(weaponRig)showEquipment(heldEquipment);
        resumeLocomotion();
      }
    },
    get actionSerial(){return actionSerial;},
    get releasedArrow(){return releasedArrow;},
    // The display-only flight owns a copy of this primitive until the next
    // pose. Never hide its bow or change the shared GLB or its material.
    releaseArrow(mesh){
      if(disposed||!mesh?.visible||actingEquipment?.family!=='bow'||!attachments.includes(mesh.parent))return;
      restoreArrow();releasedArrow=mesh;mesh.visible=false;
    },
    dispose() { restoreArrow(); legacyEquipment("idle", null); disposed = true; casting = null; mixer.stopAllAction(); mixer.uncacheRoot(root); retired.clear(); transientClips.clear(); attackVariants.clear(); },
    get currentEquipment() {
      if(!weaponRig || disposed)return null;
      const {itemId,offhandItemId,inventoryKey,...visual}=actingEquipment ?? heldEquipment;
      return Object.freeze(visual);
    },
    get current() { return active?.getClip().name ?? null; },
    get isIdle() { return kind === "idle" && !down; },
    get isDown() { return down; },
    get isActing() { return casting !== null || onceLeft > 0; },
    get hasWalk() { return !!find("walk"); }
  };
  } catch(error) {
    // No controller is returned on constructor failure, so the view cannot
    // dispose it. Restore geometry here before the caller disposes the model.
    
    mixer?.stopAllAction();mixer?.uncacheRoot(root);
    throw error;
  }

}
