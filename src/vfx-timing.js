// One timeline for visible travel, the destination burst and its audio cue.
// It describes presentation only; it never delays native damage or movement.
export function vfxTiming(event = {}) {
  const effect = event.effect, variant = event.visualVariant;
  const projectile = !event.templateId && (['projectile', 'swarm'].includes(variant)
    || ['fire-bolt', 'magic-missile'].includes(effect)
    || (!variant && ['fire', 'cold', 'acid', 'force', 'arcane'].includes(effect)));
  const impact = event.templateId ? .62 : projectile ? .78
    : ['beam', 'tether', 'contact'].includes(variant) || effect === 'ray-of-frost' ? .3
    : ['divine-smite', 'sneak-attack', 'precision-strike', 'claw-strike'].includes(effect) ? .46 : .72;
  return Object.freeze({ cast: .1, launch: .18, impact, projectile });
}
