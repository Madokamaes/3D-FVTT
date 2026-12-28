import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { bonusDistribution } from './basic-attack-rules.js';
import { ongoing, trait } from './class-features.js';
import { teamEnded, teamProof } from './class-heroism.js';
import { healActor } from './combat-impact.js';

const key='beacon-of-hope', witnessed=new WeakMap();

// A copied recipient flag cannot grant a roll bonus. The primary GM has
// the original transaction. Owners only trust an effect they actually saw
// created by that GM, on that actor, still backed by the same live focus.
export const beaconOn=(ctx,actor,source)=>benefitOn(ctx,actor,key,source);
export function benefitOn(ctx,actor,id,source) {
  const game=ctx?.game, c=game?.combat;
  if (!c?.started || !actor || !game.socket?.connected || !game.user?.active || !game.users?.activeGM?.active ||
    !['auto','confirm'].includes(game.settings.get(ID,'spatialSpells'))) return;
  const e=ongoing(actor,id), m=trait(e);
  if (!m || m.combat!==c.id || source && source.id!==m.target || teamEnded(e,c)) return;
  if (activeGM(game)) return teamProof(ctx,e) && e;
  const seen=witnessed.get(e);
  if (seen && seen.gm===game.users.activeGM && seen.combat===c && seen.actor===actor && actor.isOwner &&
    seen.key===id && seen.cast===m.cast && seen.target===m.target && seen.focus===m.focus && seen.origin===e.origin) return e;
}

// The native workflow still pays its own hit die, caps the healing and
// issues one native receipt. Only constrain the standard die's minimum.
export function installBeacon({hooks,getContext,warn}) {
  hooks.on('createActiveEffect',(e,options,userId)=>{
    const m=trait(e);
    if (![key,'enhance-ability','intellect-fortress-tce','protection-from-evil-and-good'].includes(m?.key)) return;
    const {game}=getContext(), gm=game.users.activeGM;
    if (!activeGM(game) && gm?.active && gm.id===userId && m.combat===game.combat?.id)
      witnessed.set(e,{gm,key:m.key,combat:game.combat,actor:e.parent,cast:m.cast,target:m.target,focus:m.focus,origin:e.origin});
  });
  hooks.on('updateActiveEffect',e=>{witnessed.delete(e);});
  hooks.on('dnd5e.preRollHitDieV2',(config,dialog,message)=>{
    const ctx=getContext(), {game}=ctx, actor=config?.subject;
    if (!actor?.isOwner || config.modifyHitPoints===false || config.modifyHitDice===false || config.workflow || ctx.gmVisionPreview ||
      !ctx.canvas?.ready || game.paused || game.system?.id!=='dnd5e' || game.system.version!=='5.2.5' ||
      game.settings.get(ID,'nativeCombatRolls')===false || !beaconOn(ctx,actor)) return;
    const [r]=config.rolls??[], sides=/^d(4|6|8|10|12|20)$/.exec(config.denomination)?.[1];
    const min=game.settings.get('dnd5e','rulesVersion')==='modern'?1:0;
    const formula='max('+min+', 1d'+sides+' + @abilities.con.mod)';
    if (!sides || config.rolls.length!==1 || r?.parts?.length!==1 || r.parts[0]!==formula ||
      message?.data?.speaker?.actor && message.data.speaker.actor!==actor.id ||
      spellRestriction(actor,game.combat,'noHealing')) {
      warn('希望信标 · 生命骰公式或禁疗状态需由 GM 核对，保留原生流程。');
      return;
    }
    r.parts[0]=formula.replace('1d'+sides,'1d'+sides+'min'+sides);
  });
}

// Read each completed roll, never maximize or re-evaluate the shared roll.
// The laboratory keeps prepared parts instead of Foundry Roll terms.
function maximum(ctx,rolls,total,modifier) {
  let result=modifier, actual=modifier, variable=false;
  for (const r of rolls) {
    if (!r._evaluated || !Number.isFinite(r.total) || r.options?.type!=='healing') return;
    const text=r.formula ?? (ctx.offlineCombat && Array.isArray(r.parts) &&
      ctx.CONFIG.Dice.BasicRoll.replaceFormulaData(r.parts.join(' + '),r.data));
    if (typeof text!=='string' || !text.trim()) return;
    const plain=text.replace(/\[[^[\]]*\]/g,'').trim();
    const dist=plain && bonusDistribution(plain);
    if (!dist || r.total<dist.fixed || r.total>dist.fixed+dist.weights.length-1) return;
    variable ||= dist.weights.length>1;
    result+=dist.fixed+dist.weights.length-1;
    actual+=r.total;
  }
  if (Math.max(0,Math.floor(actual))!==total || !Number.isSafeInteger(Math.floor(result))) return;
  return {value:Math.max(0,Math.floor(result)),variable};
}

export async function beaconHeal(ctx,actor,rolls,total,hooks,guard,modifier=0) {
  guard();
  const e=rolls.length && beaconOn(ctx,actor);
  if (!e) {
    const row=await healActor(actor,total,'healing',hooks,guard);
    if (rolls.length && activeGM(ctx.game) && ongoing(actor,key))
      row.gmNote='希望信标来源或专注未能核对，已按原骰治疗，请 GM 核对差额。';
    return row;
  }
  const check=()=>{
    guard();
    if (!activeGM(ctx.game) || beaconOn(ctx,actor)!==e) throw Error('希望信标的专注或受术者已改变');
  };
  check();
  const data=maximum(ctx,rolls,total,modifier);
  if (!data) return {effects:['希望信标 · 无法核对治疗公式，未写入生命值，请 GM 处理此目标']};
  const row=await healActor(actor,data.value,'healing',hooks,check);
  if (data.variable) row.effects=['希望信标 · 治疗取最大值 '+data.value];
  return row;
}
