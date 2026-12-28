// Read-only projection used by previews and the offline document adapter.
// Live changes to HP still go through Actor5e.applyDamage and its hooks.
const physical=new Set(['slashing','piercing','bludgeoning']);
export function damageFactors(actor,{type,properties},options={}) {
  const traits=actor.system.traits??{};
  const ignored=kind=>options.ignore===true || options.ignore?.[kind]===true || options.ignore?.[kind]?.has?.(type);
  const bypass=trait=>properties && trait?.bypasses?.size && [...properties].some(v=>trait.bypasses.has(v));
  const has=k=>!!traits[k]?.value?.has?.(type) && !(physical.has(type) && bypass(traits[k]));
  const reduced=options.downgrade===true || options.downgrade?.has?.(type);
  const immune=has('di') && !ignored('immunity');
  if (immune && !reduced) return {multiplier:0,immunity:true};
  const out={multiplier:options.multiplier??1};
  const dm=traits.dm;
  if (dm?.amount?.[type] && !ignored('modification') && !bypass(dm)) {
    const amount=Number(dm.amount[type]);
    if (!Number.isFinite(amount)) throw Error('需由原生系统计算伤害修正公式');
    out.modification=true;
    out.adjust=amount;
  }
  if (!ignored('resistance') && (reduced ? immune || has('dr') && traits.di?.value?.has?.(type) : has('dr'))) {
    out.multiplier/=2;
    out.resistance=true;
  }
  if (has('dv') && !ignored('vulnerability')) {
    out.multiplier*=2;
    out.vulnerability=true;
  }
  return out;
}

export function projectedPart(value,{adjust=0,multiplier}) {
  const modified=value+adjust;
  return Math.sign(modified)===Math.sign(value)?modified*multiplier:0;
}
