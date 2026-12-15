import { AnimationClip, PropertyBinding, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import { flightPerformance } from "./runtime-data.js";
import { FLIGHT_SPEED, LIFT_SPEED } from "./board-scale.js";

// Match the actual bind pose before the first idle frame. A character's
// display name or a generic "pelvis" alone does not identify a performance.
export function loadFlightClips(root) {
  const bone = name => root.getObjectByName(name);
  const rig = Math.abs(bone("Pelvis")?.position.y - .903) < 1e-4 &&
    bone("Astrolabe")?.parent?.name === "WristR" && bone("AsterTieL")?.isBone ? "rosarium" : null;
  if (!rig) return null;
  const nodes = new Set();
  root.traverse(node => {
    if (node.isBone || node.name === "DouliPivot" || node.userData?.fvttWeaponProp==="staff") nodes.add(node.name);
  });
  return flightPerformance[rig].load().then(data => {
    if (!data) return;
    const result = new Map();
    for (const [name, [frames, entries]] of Object.entries(data)) {
      const tracks = [];
      for (const [key, packed] of Object.entries(entries)) {
        const split = key.lastIndexOf("."), property = key.slice(split);
        const node = PropertyBinding.sanitizeNodeName(key.slice(0,split));
        if (!nodes.has(node)) continue; // Hair and hat rigs are optional.
        const rotation = property === ".quaternion", width = rotation ? 4 : 3;
        const times = [], values = [];
        for (let i = 0; i < packed.length;) {
          times.push(packed[i++] / 60);
          const norm = rotation ? Math.hypot(packed[i],packed[i+1],packed[i+2],packed[i+3]) : 10000;
          for (let j = 0; j < width; j++) values.push(packed[i++] / norm);
        }
        const Track = rotation ? QuaternionKeyframeTrack : VectorKeyframeTrack;
        tracks.push(new Track(node + property, times, values));
      }
      result.set(name, new AnimationClip("flight-" + name, frames/60, tracks));
    }
    return result;
  });
}

const damp = (from,to,dt,rate) => from + (to-from)*(1-Math.exp(-rate*dt));
const clamp = v => Math.max(-1, Math.min(1,v));

// For other humanoids, bend the knees and raise the gaze in character space,
// independent of the ax(es) chosen by each rig. Restore before the next mixer
// sample so that an interrupted pose can never accumulate a rotation.
function legPose(model, yaw) {
  const joints = [], axis = new Vector3(), rotation = new Quaternion();
  const right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  model.traverse(node => {
    if (!node.isBone) return;
    const name = node.name.toLowerCase().replace(/^mixamorig|^def-|_cr/g,"").replace(/_/g,"");
    let angle;
    if (/^(?:thighl|leftupleg)$/.test(name)) angle = -.48;
    if (/^(?:thighr|rightupleg)$/.test(name)) angle = -.16;
    if (/^(?:calfl|shinl|leftleg)$/.test(name)) angle = .72;
    if (/^(?:calfr|shinr|rightleg)$/.test(name)) angle = .38;
    const head = /^(?:head|spine006)$/.test(name);
    if (head) angle = -.36;
    if (angle) joints.push({node, angle, head, saved:node.quaternion.clone()});
  });
  let applied = false;
  return {
    apply(blend, speed) {
      for (const {node,angle,head,saved} of joints) {
        saved.copy(node.quaternion);
        rotation.identity();
        for (let p=node.parent; p && p!==model; p=p.parent) rotation.premultiply(p.quaternion);
        axis.copy(right).applyQuaternion(rotation.invert());
        const weight = head ? speed : 1 - .38 * speed;
        node.quaternion.premultiply(rotation.setFromAxisAngle(axis, angle*weight*blend));
      }
      applied = true;
    },
    reset() {
      if (applied) for (const {node,saved} of joints) node.quaternion.copy(saved);
      applied = false;
    }
  };
}

export function clearFlightPose(item) {
  const f = item.flight;
  if (!f) return;
  f.legs?.reset();
  f.pose?.setFlight?.(0,0,0);
  item.animator?.setFlight?.(null);
  item.flight = null;
}

// Velocity is sampled AFTER the local display or an accepted native movement
// has advanced. The mixer, wind and wake all see the same turn and stop.
export function updateFlightPose(item, pose, airborne, dt) {
  const p = item.group.position, animator = item.animator;
  let f = item.flight;
  if (pose?.blocksActions || item.poseState?.down || !item.group.visible) {
    clearFlightPose(item);
    return;
  }
  if (!f && !airborne) return;
  if (!f) f = item.flight = {
    position:p.clone(), heading:item.facing, elapsed:0, speed:0, rise:0, turn:0,
    cruise:0, weight:0, phase:item.spawnedAirborne ? "hover" : "ascend", age:0, flying:true
  };
  item.spawnedAirborne = false;
  const x = p.x-f.position.x, y = p.y-f.position.y, z = p.z-f.position.z;
  const h = Math.hypot(x,z), delta = Math.hypot(h,y);
  f.jumped = delta > .45 + 2*FLIGHT_SPEED*dt;
  const valid = !f.jumped && dt > 0 && dt < .25;
  const speed = valid ? Math.min(1,h/(dt*FLIGHT_SPEED)) : 0;
  const rise = valid ? clamp(y/(dt*LIFT_SPEED)) : 0;
  let bank = 0;
  if (valid && h > 1e-5) {
    const heading = Math.atan2(x,z);
    if (!animator?.isActing) item.facing = heading;
    const current = item.model ? item.model.rotation.y - item.idleYaw + item.group.rotation.y : f.heading;
    if (Number.isFinite(current)) bank = clamp(Math.sin(heading-current)*1.65)*speed;
    f.heading = heading;
  }
  f.position.copy(p);
  f.elapsed += dt;
  f.age += dt;
  f.speed = damp(f.speed, speed, dt, speed > f.speed ? 13 : 9);
  f.rise = damp(f.rise,rise,dt,11);
  f.turn = damp(f.turn,bank,dt,Math.abs(bank)>.1 ? 13 : 6);
  f.intensity = Math.min(1,Math.hypot(f.speed, f.rise*.66));
  const change = phase => { f.phase=phase; f.age=0; };
  if (airborne !== f.flying) { f.flying=airborne; change(airborne ? "ascend" : "land"); }
  if (!airborne) {
    if (f.age > .42 || item.travelMoving || item.nativeWalk?.active) { clearFlightPose(item); return; }
  } else if (f.speed > .34 && f.phase !== "cruise") change("cruise");
  else if (f.speed < .2 && f.phase === "cruise") change("brake");
  else if (f.phase === "ascend" && f.age > .47 || f.phase === "brake" && f.age > .41) change("hover");
  animator?.setFlight?.(f.phase);
  const free = !animator?.isActing;
  f.weight = damp(f.weight, airborne ? 1 : 0,dt,10);
  f.cruise = damp(f.cruise, free ? f.speed : 0,dt,12);
  const authored = animator?.hasFlightClips;
  const pitch = (authored ? .055 : .59)*f.cruise - f.rise*(.10+.28*f.cruise);
  const lift = authored ? 0 : .046 + .025*Math.sin(f.elapsed*3.6);
  f.pose = pose;
  pose?.setFlight?.(pitch*f.weight,-f.turn*.66*f.weight,lift*f.weight,item.idleYaw);
  if (free && item.model && !authored) f.legs ??= legPose(item.model,item.idleYaw);
}
