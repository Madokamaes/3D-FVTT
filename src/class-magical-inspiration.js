import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { combatRoll } from './combat-impact.js';
import { grantTrait,dropTrait,levelOf,ongoing,passive,trait } from './class-features.js';

// One original Bardic Inspiration die. The chosen beneficiary is private
// to the elected GM. Only a GM who witnessed this grant can spend it.
const grants=new WeakMap();
function feature(actor) {
  const item=passive(actor,'magical-inspiration'),s=item?.system;
  return levelOf(actor,'bard')>=2 && s?.source?.rules==='2014' &&
    (s.source.book==='TCE' || s.source.custom==='TCE') && !s.activities.size &&
    !s.uses?.max && !item.effects?.size && item;
}
export async function giveInspiration(ctx,turn,recipient,action,size,guard) {
  const {item,modern,title}=action,magic=!modern && feature(turn.actor);
  const effect=await grantTrait(turn,recipient,'bardic-inspiration',title,{item,rounds:modern?600:100,
    data:{die:size,...(magic?{magical:true}:{})}},guard);
  if (magic && effect) grants.set(effect,{game:ctx.game,gm:ctx.game.user,actor:turn.actor,
    source:turn.source,magic,combat:turn.combat,size,recipient,item});
}
function live(ctx,turn,e) {
  const g=grants.get(e),m=trait(e);
  return g && g.game===ctx.game && g.combat===ctx.game.combat && g.combat===turn.combat &&
    g.gm===ctx.game.user && g.gm===ctx.game.users.activeGM && g.recipient===turn.actor &&
    g.source.document.actor===g.actor && g.magic===feature(g.actor) && g.actor.items.get(g.item.id)===g.item &&
    e.origin===g.item.uuid && m?.source===g.source.id && m.combat===turn.combat.id && m.die===g.size &&
    m.magical && !m.armed && !e.isExpired && ongoing(turn.actor,'bardic-inspiration')===e ? g : null;
}
export function magicSong(ctx,turn) {
  const die=ongoing(turn.actor,'bardic-inspiration'),m=trait(die);
  if (!m?.magical || m.combat!==turn.combat.id || m.armed || ![6,8,10,12].includes(m.die)) return;
  const remove=m.armedMagic===true;
  if (ctx.game.user.isGM && !remove && !live(ctx,turn,die)) return;
  return {key:remove?'keep-magic-song':'magic-song',title:remove?'取消魔法激励':'预备魔法激励',
    price:'free',target:remove?'self':'any',receipt:die.id,song:true,remove,
    detail:remove?'保留原有激励骰':'先选一名生物。下次施法伤害或治疗该生物时加 1d'+m.die+'，只用一次'};
}
export function planSong(ctx,turn,action,target) {
  const die=ongoing(turn.actor,'bardic-inspiration'),actor=target.document.actor;
  return {target,action,patch:{},async run(env,guard) {
    guard();
    const grant=live(ctx,turn,die);
    if (!die || die.id!==action.receipt || !grant && !action.remove ||
        !!trait(die).armedMagic!==action.remove) throw Error('请核对激励骰的来源与目标');
    await die.update({['flags.'+ID+'.technique.armedMagic']:!action.remove});
    guard();
    if (trait(die).armedMagic!==!action.remove || target.document.actor!==actor ||
        !action.remove && live(ctx,turn,die)!==grant) throw Error('未能确认魔法激励的选择');
    if (grant) grant.target=action.remove?null:{actor,token:target};
    return {hits:[]};
  }};
}
export async function songBonus(ctx,cast,row,guard,healing=false) {
  const {spell,turn}=cast;
  if (!cast.request || spell.item.type!=='spell' || spell.continuation || cast.exercise || spell.sacrifice ||
      !healing && (!row.multiplier || !row.damage?.length)) return 0;
  const die=ongoing(turn.actor,'bardic-inspiration');
  if (!trait(die)?.armedMagic) return 0;
  const g=live(ctx,turn,die);
  if (!g?.target || g.target.token!==row.entry.token || g.target.actor!==row.entry.actor ||
      row.entry.token.document.actor!==g.target.actor || g.busy) return 0;
  g.busy=true;
  try {
    guard();
    const roll=await combatRoll(ctx,'1d'+g.size,healing?'healing':row.damage[0].type);
    guard();
    if (live(ctx,turn,die)!==g || !trait(die).armedMagic || row.entry.token.document.actor!==g.target.actor ||
        !Number.isInteger(roll.total) || roll.total<1 || roll.total>g.size) throw Error('激励骰或目标已变化');
    await dropTrait(die,guard);
    grants.delete(die);
    row.rolls=[...(row.rolls??[]),roll];
    row.gmNote=[row.gmNote,'魔法激励 · '+row.entry.token.document.name+' +'+roll.total].filter(Boolean).join(' · ');
    if (!healing) {
      // Never mutate shared area damage, a repeated dart or a roll used
      // for a different creature. The bonus shares the first damage type.
      const [first,...rest]=row.damage;
      row.damage=[{...first,value:first.value+roll.total},...rest];
      row.total+=roll.total;
    }
    return roll.total;
  } finally {g.busy=false;}
}
