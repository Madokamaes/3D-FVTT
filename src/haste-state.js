import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { incapacitated } from './basic-attack-rules.js';

const key='haste', tired='haste-lethargy';
export const focusTag=e=>e?.flags?.[ID]?.concentration;

export function concentrating(c,m) {
  const i=c.turns.findIndex(t=>t.tokenId===m.source),caster=c.turns[i]?.actor;
  if (!caster || c.turns[i].defeated || incapacitated(caster.statuses) || !(caster.system.attributes.hp?.value>0) ||
    c.round<m.start || c.round>m.start+m.rounds || c.round===m.start+m.rounds && c.turn>=i) return;
  const f=caster.effects.get(m.focus), data=focusTag(f);
  if (f && !f.disabled && !f.isSuppressed && data?.cast===m.cast && data.combat===c.id &&
    data.source===m.source && data.round===m.start && data.rounds===m.rounds &&
    caster.concentration?.effects?.has(f)) return f;
}

// The movement budget is also bundled with the initial launcher. It may
// read native effects, but cannot issue an action or retain the GM proof.
export function hasteEffect(combat,actor,tokenId) {
  if (!combat?.started) return;
  for (const e of actor?.effects?.values?.()??[]) {
    const m=e.flags?.[ID]?.technique;
    if (!m || m.combat!==combat.id || tokenId && m.target!==tokenId) continue;
    if (m.key===tired) {
      const index=combat.turns.findIndex(t=>t.tokenId===m.target);
      if (index>=0 && (combat.round<m.start+1 || combat.round===m.start+1 && combat.turn<=index)) return {key:tired};
    } else if (m.key===key) {
      const f=concentrating(combat,m);
      if (!f || e.disabled || e.isSuppressed) return {key:tired};
      return {key,effect:e,focus:f,meta:m};
    }
  }
}
