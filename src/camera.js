import { groundUnderCamera } from "./terrain-camera.js";
import { Vector3 } from "three";

const boardCenters = new WeakMap();
const cameraMotions = new WeakMap();
const isPoint = point => point && [point.x, point.y, point.z].every(Number.isFinite);

export function zoomCamera(camera, controls, factor) {
  if (!Number.isFinite(factor) || factor <= 0) return;
  const offset = camera.position.clone().sub(controls.target);
  const distance = offset.length();
  if (distance <= 0) return;
  const next = Math.max(controls.minDistance, Math.min(controls.maxDistance, distance * factor));
  camera.position.copy(controls.target).add(offset.multiplyScalar(next / distance));
  controls.update();
}

// Keep the board usable at the widest overview, instead of a fixed 2000-grid
// limit that can reduce a 20-ft explosion to a fraction of a pixel.
export function configureCameraRange(camera, controls, width, depth) {
  configureCameraFeel(controls);
  boardCenters.set(controls, new Vector3(width / 2, 0, depth / 2));
  const span=Math.hypot(Math.max(1,width),Math.max(1,depth));
  controls.maxDistance=Math.max(40,span*3);
  const distance=camera.position.distanceTo(controls.target);
  if(distance>controls.maxDistance)zoomCamera(camera,controls,controls.maxDistance/distance);
  updateCameraClipping(camera,controls,span);
}
export function updateCameraClipping(camera, controls, span=20, sceneryDistance=0, city=false) {
  const distance=camera.position.distanceTo(controls.target);
  // Give small offsets in distant masonry enough depth precision on the
  // peninsula without pushing the near plane through an eye-level doorway.
  const near=city ? Math.max(.10,Math.min(3.5,distance*.012,camera.position.y*.15)) : Math.max(.05,distance/1000);
  const far=Math.max(200,distance+Math.max(span*4,sceneryDistance));
  if(Math.abs(camera.near-near)>.001 || Math.abs(camera.far-far)>1){
    camera.near=near;camera.far=far;camera.updateProjectionMatrix();
  }
}

// A collision lift is temporary. Remove it before following, panning or
// orbiting again so a full revolution returns to the original pivot.
const lifts = new WeakMap();
export function releaseCameraLift(camera, controls) {
  const lift = lifts.get(controls);
  if (!lift) return;
  controls.target.y -= lift;
  camera.position.y -= lift;
  lifts.delete(controls);
}

export function constrainCameraAboveGround(camera, controls, ground = 0, board, coast) {
  releaseCameraLift(camera, controls);
  const extent = camera.near * Math.hypot(1, Math.tan(camera.fov * Math.PI / 360) / camera.zoom * Math.hypot(1, camera.aspect));
  const radius = Math.max(controls.boardOrbit ? .5 : .25, extent + .08);
  const floor = Math.max(ground, groundUnderCamera(board,camera.position,radius), groundUnderCamera(coast,camera.position,radius));
  const rise = Math.max(0, ground - controls.target.y);
  const lift = Math.max(0, floor + radius - camera.position.y - rise);
  if (rise + lift <= 0) return false;
  controls.target.y += rise + lift;
  camera.position.y += rise + lift;
  if (lift) lifts.set(controls,lift);
  return true;
}
export function configureCameraFeel(controls, boardOrbit = controls.boardOrbit === true) {
  if (boardOrbit !== !!controls.boardOrbit) {
    controls.resetOrientation?.();
    controls.minDistance = boardOrbit ? 2.8 : 1;
  }
  controls.boardOrbit = boardOrbit;
  controls.enableDamping = true;
  controls.dampingFactor = .1;
  controls.minPolarAngle = boardOrbit ? 3 * Math.PI / 180 : 0;
  controls.maxPolarAngle = boardOrbit ? 84 * Math.PI / 180 : Math.PI;
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
}

// One motion per OrbitControls so keyboard input and external focus/follow
// requests can cancel the same interpolation.
export function createCameraMotion(camera, controls) {
  if (cameraMotions.has(controls)) return cameraMotions.get(controls);
  const offset = new Vector3();
  let focus = null, followed = null, interacting = false, disposed = false;
  function translate() {
    controls.target.add(offset);
    camera.position.add(offset);
    return true;
  }
  function cancel() { focus = followed = null; }
  function start() { interacting = true; cancel(); }
  function end() { interacting = false; }
  controls.addEventListener?.("start", start);
  controls.addEventListener?.("end", end);
  const motion = {
    focusPoint(targetVec3 = boardCenters.get(controls), { duration = .32, maxDistance = Infinity } = {}) {
      if (disposed || interacting || !isPoint(targetVec3) || !Number.isFinite(duration) || duration < 0) return false;
      const point = new Vector3(targetVec3.x, Math.max(0, targetVec3.y), targetVec3.z);
      cancel();
      const distance = camera.position.distanceTo(controls.target);
      const endDistance = Math.min(distance, Math.max(controls.minDistance ?? 0, maxDistance));
      if (!duration) {
        if (distance > endDistance) camera.position.lerp(controls.target, 1 - endDistance / distance);
        offset.copy(point).sub(controls.target);
        return translate();
      }
      focus = { point, duration, elapsed: 0, endDistance };
      return true;
    },
    update(dt) {
      if (!focus || !Number.isFinite(dt) || dt <= 0) return false;
      const previous = Math.exp(-5 * focus.elapsed / focus.duration);
      focus.elapsed = Math.min(focus.duration, focus.elapsed + dt);
      const next = Math.exp(-5 * focus.elapsed / focus.duration);
      const fraction = (previous - next) / (previous - Math.exp(-5));
      const distance = camera.position.distanceTo(controls.target);
      if (distance > focus.endDistance) camera.position.lerp(controls.target, fraction * (1 - focus.endDistance / distance));
      offset.copy(focus.point).sub(controls.target).multiplyScalar(fraction);
      if (focus.elapsed === focus.duration) focus = null;
      return translate();
    },
    trackActor(position, height, dt) {
      if (focus) return true;
      if (disposed || (interacting && controls.state !== 0) || !isPoint(position)
        || !Number.isFinite(height) || !Number.isFinite(dt) || dt <= 0) return false;
      offset.copy(position);
      offset.y = Math.max(0, position.y + height);
      offset.sub(controls.target);
      const settled = offset.lengthSq() < 1e-6;
      if (!settled) offset.multiplyScalar(-Math.expm1(-12 * Math.min(dt, .1)));
      translate();
      return !settled;
    },
    followPoint(targetVec3, dt, { enabled = false } = {}) {
      if (disposed || !enabled || interacting || focus || !isPoint(targetVec3)) { followed = null; return false; }
      if (!followed) { followed = new Vector3().copy(targetVec3); return false; }
      if (!Number.isFinite(dt) || dt <= 0) return false;
      offset.copy(targetVec3).sub(followed);
      const distance = offset.length(), deadZone = .12;
      if (distance <= deadZone) return false;
      offset.multiplyScalar((1 - deadZone / distance) * -Math.expm1(-8 * Math.min(dt, .1)));
      followed.add(offset);
      return translate();
    },
    cancel,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      controls.removeEventListener?.("start", start);
      controls.removeEventListener?.("end", end);
      if (cameraMotions.get(controls) === motion) cameraMotions.delete(controls);
    }
  };
  cameraMotions.set(controls, motion);
  return motion;
}
