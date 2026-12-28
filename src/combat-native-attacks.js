import { ordinary, innateStrike } from './combat-loadout.js';

// dnd5e 5.2.5 creates a usage card before the weapon dialog. Link by the
// exact Activity clone or its originating card, never the most recent actor.
// A cancelled dialog has no post hook and therefore owns no action.
export function nativeAttackReceipts({hooks,identify,validate,reserve,commit,warn}) {
  let clones=new WeakMap(), generation=0;
  const rolls=new WeakMap(), sessions=new WeakMap(), cards=new Map();
  const repeated='本次攻击已经掷出，需要再次攻击请重新使用武器';
  function defer(a,c,request,result) {
    if (c.workflow || c.hasConsumption || c.consume?.action || c.consume?.spellSlot ||
      c.consume?.resources?.length || c.concentration?.begin || c.cause || a.requiresConcentration ||
      result?.data?.flags?.dnd5e?.use?.consumed || result?.message?.flags?.dnd5e?.use?.consumed ||
      !(a.item?.type==='weapon' && ordinary(a) || innateStrike(a))) return false;
    const use=clones.get(a)??{request,actor:a.actor,config:c,generation};
    if (use.config!==c) return false;
    clones.set(a,use);
    const id=result?.message?.id;
    if (id) {
      cards.set(id,use);
      if (cards.size>256) cards.delete(cards.keys().next().value);
    }
    return true;
  }
  const originOf=m=>m?.data?.flags?.dnd5e?.originatingMessage??m?.data?.['flags.dnd5e.originatingMessage'];
  const chatOf=c=>{
    const t=c?.event?.target;
    return !t?.closest?.('.roll-link-group') && t?.closest?.('[data-message-id]')?.dataset?.messageId;
  };
  const find=(c,m)=>sessions.get(c)??clones.get(c?.subject)??cards.get(originOf(m)??chatOf(c));
  // A saved main/offhand assignment can disagree with dnd5e's last mode.
  // Offer only the legal hands before computing the automatic d20 state.
  hooks.on('dnd5e.preRollAttackV2',(c,d,m)=>{
    let use=find(c,m);
    const opts=d?.options,choices=opts?.attackModeOptions,a=c?.subject;
    // A sheet's inline roll link bypasses Activity.use. Give this click a
    // fresh receipt, never the Activity itself (which can be clicked again).
    // A stale usage card, by contrast, cannot prove its original turn.
    if (!use && c?.event?.type==='click' && m?.create!==false && !c.workflow && !c.midiOptions?.rollAs &&
        !c.cause && !a?.requiresConcentration && (a?.item?.type==='weapon' && ordinary(a) || innateStrike(a))) {
      const stale=chatOf(c);
      if (stale || !originOf(m)) {
        try {
          const request=identify(a,c,m);
          if (request) {
            if (stale) throw Error('这张攻击卡的回合已无法核对，请重新使用武器');
            use={request,actor:a.actor,config:c,generation};
          }
        } catch (e) {warn(e.message);return false;}
      }
    }
    if (!use) return;
    sessions.set(c,use);
    if (use.done) {warn(repeated);return false;}
    if (!Array.isArray(choices) || !choices.some(o=>o.value)) return;
    let reason;
    const modes=choices.filter(({value})=>{
      if (!value) return false;
      try {validate(use,c.subject,value);return true;}
      catch (e) {reason=e.message;return false;}
    });
    if (!modes.length) {warn(reason);return false;}
    opts.attackModeOptions=modes;
    if (modes.some(o=>o.value===c.attackMode)) return;
    c.attackMode=modes[0].value;
    for (const r of c.rolls??[]) if (r.options) r.options.attackMode=c.attackMode;
  });
  hooks.on('dnd5e.postAttackRollConfiguration',(dice,c,d,m)=>{
    const use=find(c,m),roll=dice?.[0];
    if (!use || !roll) return;
    if (use.generation!==generation) {warn('场景或连接已变化，请重新使用武器');return false;}
    if (use.done) {warn(repeated);return false;}
    try {
      const request=validate(use,c.subject,roll.options?.attackMode??c.attackMode,roll);
      rolls.set(roll,{use,request});
      reserve(request,c);
    } catch(e) {warn(e.message);return false;}
  });
  hooks.on('dnd5e.rollAttackV2',(dice,{subject}={})=>{
    const roll=dice?.[0], link=rolls.get(roll);
    if (!link || link.use.done || !roll._evaluated || !Number.isFinite(roll.total)) return;
    const {use,request}=link;
    if (use.generation!==generation) {warn('攻击期间连接或场景已变化，请 GM 核对掷骰、库存与行动');return;}
    if (subject?.actor!==use.actor || subject?.item?.id!==request.item || subject.id!==request.activity) return;
    use.done=true;
    commit(request,use.config);
  });
  // In-flight dialogs keep a weak link to the invalidated generation so a
  // late confirmation cannot roll as if it were an untracked native action.
  return {defer,reset(){generation++;clones=new WeakMap();cards.clear();}};
}
