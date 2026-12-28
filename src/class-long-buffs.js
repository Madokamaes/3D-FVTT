import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { speechOn } from './class-heroism.js';
import { isScripted, legacyActive } from './combat-compat.js';

const receipt=new WeakMap(), granted=new WeakMap();
const changed=()=>{throw Error('预警术来源、期限或受术者已变化，请 GM 核对');};
const valid=(ctx,p)=>p && ctx.game.user===p.gm && activeGM(ctx.game) &&
  p.actor.effects.get(p.e.id)===p.e && p.e.origin===p.origin && p.e._stats?.modifiedTime===p.revision;
function foresight(ctx,actor) {
  for (const e of actor?.effects?.values?.()??[]) {
    const p=receipt.get(e);
    if (p && valid(ctx,p) && p.actor===actor && !e.disabled && !e.isSuppressed &&
      granted.get(p.caster)===p && ctx.game.time.worldTime<p.expires) return true;
  }
  return false;
}

export function longBuffCard(game,a) {
  const {item}=a, s=item.system, speech=s.identifier==='motivational-speech';
  if (!speech && s.identifier!=='foresight' || legacyActive(game) || game.modules?.get('dae')?.active ||
    s.source?.rules!=='2014' || s.source.book!==(speech?'AI':'PHB') || s.level!==(speech?3:9) ||
    a.type!==(speech?'heal':'utility') || a.activation.type!=='minute' || Number(a.activation.value)!==1 ||
    a.duration.units!=='hour' || Number(a.duration.value)!==(speech?1:8) || a.requiresConcentration ||
    !s.properties.has('vocal') || a.target?.affects?.type!=='creature' ||
    Number(a.target.affects.count)!==(speech?5:1) || a.target.template?.type ||
    (speech?a.range.units!=='ft' || Number(a.range.value)!==60:a.range.units!=='touch')) return;
  const h=a.healing;
  if (speech && (!h?.custom?.enabled || String(h.custom.formula)!=='5' || h.scaling?.mode!=='whole' ||
    String(h.scaling.formula)!=='5' || h.types?.size!==1 || !h.types.has('temphp'))) return;
  // These pack effects are old Midi flags. Reject any extra directives,
  // never transfer a card's changes, macros or conditionals to the target.
  const keys=speech?['advantage.ability.save.wis','advantage.attack.all']:
    ['advantage.attack.all','advantage.ability.all','grants.disadvantage.attack.all'];
  const effects=[...item.effects.values()];
  if (effects.length!==(speech?2:1) || effects.some((e,i)=>isScripted(e) || e.disabled || e.transfer ||
    e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.isAura || e.flags?.ActiveAuras?.customCheck ||
    e.statuses?.size && !(speech && i===1 && e.statuses.size===1 && e.statuses.has('Convenient Effect: 攻击优势')))) return;
  const changes=effects.flatMap(e=>e.changes??[]);
  if (changes.length!==keys.length || keys.some((k,i)=>changes[i].key!=='flags.midi-qol.'+k ||
    changes[i].mode!==2 || Number(changes[i].value)!==1)) return;
  return {id:s.identifier,rounds:10,range:speech?60:5,title:speech?'励志演讲':'预警术',speech};
}

export function checkForesight(ctx,caster,actor,casting) {
  const previous=granted.get(caster);
  // During the last round the temporary concentration effect can be named
  // after this spell. Only skip this cast's verified progress document.
  const progress=caster===actor && casting && caster.concentration.effects.has(casting) ? casting : null;
  if (previous && !valid(ctx,previous) || [...actor.effects.values()].some(e=>e!==previous?.e && e!==progress &&
    (e.flags?.[ID]?.foresight || /预警术|foresight/i.test(e.name)) && !e.disabled && !e.isSuppressed)) changed();
}
export async function grantForesight(ctx,turn,item,actor,guard) {
  const caster=turn.actor, previous=granted.get(caster), start=ctx.game.time.worldTime;
  guard();checkForesight(ctx,caster,actor);
  if (previous) {
    await previous.e.delete();
    guard();if (previous.actor.effects.has(previous.e.id)) changed();
  }
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'预警术',origin:item.uuid,img:item.img,
    transfer:false,disabled:false,statuses:[],changes:[],duration:{seconds:28800,startTime:start},
    flags:{[ID]:{foresight:true}}}]);
  guard();
  if (!e?.id || actor.effects.get(e.id)!==e || e.disabled || e.isSuppressed || e.origin!==item.uuid) changed();
  const p={e,actor,caster,origin:item.uuid,expires:start+28800,gm:ctx.game.user,
    revision:e._stats?.modifiedTime,combat:turn.combat};
  receipt.set(e,p);granted.set(caster,p);
  return {effects:['预警术 · 持续八小时']};
}

export function installLongBuffs({hooks,getContext,areas}) {
  hooks.on('deleteActiveEffect',e=>{
    const p=receipt.get(e);
    if (p && granted.get(p.caster)===p) granted.delete(p.caster);
  });
  function expire() {
    const ctx=getContext();
    if (!activeGM(ctx.game)) return;
    for (const token of ctx.canvas?.tokens?.placeables??[]) for (const e of token.document.actor?.effects?.values?.()??[]) {
      const p=receipt.get(e);
      if (p && !p.pending && valid(ctx,p) && ctx.game.time.worldTime>=p.expires) {
        areas.enqueue(async(live,c,guard)=>{
          guard();
          if (p.pending || !valid(live,p) || live.game.time.worldTime<p.expires) return;
          p.pending=true;
          await e.delete();guard();
          if (p.actor.effects.has(e.id)) changed();
        },p.combat);
      }
    }
  }
  hooks.on('updateWorldTime',expire);
  hooks.on('canvasReady',expire);
}

export function longBuffTests(ctx,actor,kind,ability,adv) {
  if (foresight(ctx,actor)) adv.push('预警术');
  if (kind==='save' && ability==='wis' && speechOn(ctx,actor)) adv.push('励志演讲');
}
export function longBuffAttack(ctx,actor,defender,conditions) {
  if (foresight(ctx,actor)) conditions.advantage.push('预警术');
  if (actor!==defender && foresight(ctx,defender)) conditions.disadvantage.push('对方预警术');
  const own=speechOn(ctx,actor), target=speechOn(ctx,defender);
  if (own?.ready) conditions.advantage.push('励志演讲');
  if (!own && !target) return;
  return hit=>{
    if (own) own.ready=false;
    if (target && hit && speechOn(ctx,defender)===target) target.ready=true;
  };
}
