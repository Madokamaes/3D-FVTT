// Read only the current native animation's type. Never project destination,
// pending waypoints, animation-chain coordinates, or a second movement path.
export function projectNativeWalk(document, placeable) {
  const movement = document.movement;
  if (!movement?.id || !["api", "dragging", "keyboard"].includes(movement.method)
    || movement.updateOptions?.animate === false || !placeable?.movementAnimationPromise) return null;
  const passed = movement.passed?.waypoints;
  if (!Array.isArray(passed) || !passed.length || passed.length > 128
    || passed.some(p => p.action !== "walk")) return null;
  const current = placeable.animationContexts?.get(placeable.movementAnimationName);
  if (!current || !Number.isFinite(current.duration) || current.duration <= 0
    || !("x" in (current.to ?? {}) || "y" in (current.to ?? {}))) return null;
  return { id: movement.id };
}

// Pose only: visible native positions have already been accepted by FVTT.
// These samples never move a Token, interpolate a path, or survive invisibility.
export class NativeWalkPose {
  constructor() { this.clear(); }
  clear() { this.previous = null; this.remaining = 0; this.active = false; }
  observe(position, walking, now, stairs = false) {
    if (!walking || !Number.isFinite(now) || !position?.every(Number.isFinite)) { this.clear(); return; }
    const previous = this.previous;
    this.previous = { position: [...position], id: walking.id, time: now };
    if (!previous || previous.id !== walking.id) { this.remaining = 0; this.active = false; return; }
    const seconds = (now - previous.time) / 1000;
    const dx = position[0] - previous.position[0], dz = position[2] - previous.position[2];
    const distance = Math.hypot(dx, dz);
    if (seconds <= 0) return;
    const rise=Math.abs(position[1]-previous.position[1]);
    if (seconds > .5 || rise > (stairs ? distance*.76+.025 : .01) || distance > 4) {
      this.remaining = 0; this.active = false; return;
    }
    if (distance < .00001) return; // duplicate status refreshes don't stop a step
    this.yaw = Math.atan2(dx, dz);
    this.speed = distance / seconds;
    this.remaining = .16;
    this.active = true;
  }
  update(dt) {
    if (!this.active) return null;
    this.remaining -= Math.max(0, dt);
    const done = this.remaining <= 0;
    if (done) this.active = false;
    return { yaw: this.yaw, speed: this.speed, done };
  }
}
