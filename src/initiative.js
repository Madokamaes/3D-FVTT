const ID='fvtt-browser-3d';
const installed=new WeakSet(), starting=new WeakMap();

// FVTT v13's tracker calls viewed.startCombat(). combatStart itself is a
// synchronous notification, too late to wait for the initiative writes.
export function installInitiative(game, Combat, warn) {
  const proto=Combat?.prototype, start=proto?.startCombat;
  if (typeof start!=='function' || installed.has(proto)) return;
  installed.add(proto);
  proto.startCombat=function(...args) {
    if (starting.has(this)) return starting.get(this);
    const mode=game.settings.get(ID,'initiativeMode');
    if (!game.user.isGM || this.started || !['all','npc'].includes(mode) || game.combats.viewed!==this)
      return start.apply(this,args);
    const user=game.user, rows=()=>new Set([...this.combatants].map(c=>c.group?.activeCombatant ?? c));
    const original=rows();
    const valid=()=>game.user===user && user.isGM && game.socket?.connected && game.combats.viewed===this
      && game.combats.get(this.id)===this && !this.started && game.settings.get(ID,'initiativeMode')===mode;
    const run=Promise.resolve().then(async()=>{
      if (!valid()) return;
      const missing=c=>!Number.isFinite(c.initiative);
      if (!original.size) return warn('请先将参战者加入遭遇。');
      if ([...original].some(c=>missing(c) && (mode==='all'||c.isNPC))) {
        try {
          if (mode==='all') await this.rollAll();
          else await this.rollNPC();
        } catch (error) {
          console.warn('[3DFVTT] 原生先攻未完成',error);
          return warn('先攻未完成，已暂停开战。核对先攻后可再次点击开始遭遇战。');
        }
      }
      if (!valid()) return;
      const current=rows();
      if (current.size!==original.size || [...current].some(c=>!original.has(c)))
        return warn('参战名单已变化，请核对后再次开始遭遇战。');
      if ([...current].some(missing))
        return warn('仍有参战者没有先攻，请补掷后再次开始遭遇战。');
      return start.apply(this,args);
    }).finally(()=>starting.delete(this));
    starting.set(this,run);
    return run;
  };
}
