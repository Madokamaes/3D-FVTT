import { creatureType, speciesIs } from './combat-creature.js';
import { resourceIndices } from './combat-payments.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { combatRoll } from './combat-impact.js';
import { applyConditions, conditionOf, conditionSource } from './spell-effects.js';

const color='color-spray';
function sprayEffects(item,a) {
  if (a.effects?.length!==2 || item.effects.size!==2) return false;
  const tags=new Set(['0ebbe8d4','7b247e18']);
  for (const link of a.effects) {
    const e=item.effects.get(link._id);
    if (link.onSave || link.level?.min || link.level?.max || !e || isScripted(e) || e.disabled || e.transfer ||
        e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.isAura ||
        !tags.delete(inertTag(JSON.stringify([[...e.statuses].sort(),
          [...e.changes].map(c=>[c.key,c.mode,String(c.value)]).sort()])))) return false;
  }
  return true;
}

// The 2014 PHB card stores the HP pool as a second "damage" activity.
// It is never executed as damage or allowed to apply the legacy effect.
export function poolActivity(ctx,a) {
  const i=a.item,s=i.system, list=[...s.activities.values()],d=list.find(x=>x.type==='damage');
  const e=i.effects?.get(a.effects?.[0]?._id), die=d?.damage?.parts?.[0];
  const spray=s.identifier===color;
  if (legacyActive(ctx.game) || !spray && s.identifier!=='sleep' || s.source?.rules!=='2014' ||
      s.source.book!=='PHB' || s.level!==1 || list.length!==2 || a.type!=='utility' || !d ||
      a.activation.type!=='action' || a.requiresConcentration || !a.requiresSpellSlot ||
      (spray?a.range?.units!=='self':a.range?.units!=='ft' || Number(a.range.value)!==90) || a.range.special ||
      a.target?.template?.type!==(spray?'cone':'sphere') || a.target.template.units!=='ft' ||
      Number(a.target.template.size)!==(spray?15:20) || a.target.affects?.special || a.target.affects?.choice ||
      !['','creature'].includes(a.target.affects?.type??'') || (a.roll?.formula??'')!==(spray?'6d10':'') ||
      a.duration?.units!==(spray?'round':'minute') || Number(a.duration.value)!==1 ||
      !['vocal','somatic','material'].every(k=>s.properties?.has(k)) ||
      list.some(x=>isScripted(i,x) || resourceIndices(x).length || x.uses?.max || x.activation?.condition ||
        x.isRider || x.dependentOrigin) || i.flags?.dae?.macro?.command || s.uses?.max ||
      d.damage?.parts?.length!==1 || die?.number!==(spray?6:5) || Number(die.denomination)!==(spray?10:8) || die.bonus ||
      die.custom?.enabled || die.scaling?.mode!=='whole' || die.scaling.number!==2 || die.scaling.formula ||
      die.types?.size!==1 || !die.types.has('midi-none') || d.effects?.length ||
      (spray?!sprayEffects(i,a):i.effects.size!==1 || a.effects?.length!==1 || a.effects[0].onSave || !e || isScripted(e) ||
      e.disabled || e.transfer || e.flags?.dae || e.flags?.ActiveAuras?.isAura ||
      !e.statuses?.has('unconscious') || !e.statuses.has('prone') ||
      [...e.statuses].some(k=>!['unconscious','incapacitated','sleeping','prone','Convenient Effect: Unconscious'].includes(k)) ||
      e.changes?.some(c=>!['system.attributes.movement.all','flags.midi-qol.fail.ability.save.dex',
        'flags.midi-qol.fail.ability.save.str','flags.midi-qol.grants.advantage.attack.all',
        'flags.midi-qol.grants.critical.range','flags.midi-qol.grants.advantage.attack.mwak',
        'flags.midi-qol.grants.advantage.attack.msak','flags.midi-qol.grants.disadvantage.attack.rwak',
        'flags.midi-qol.grants.disadvantage.attack.rsak','flags.midi-qol.disadvantage.attack.all'].includes(c.key) ||
        !['1','5','0','*0.5'].includes(String(c.value)))) || typeof i.clone!=='function') return;
  const clean=i.clone({effects:[],...(spray?{['system.activities.'+a.id+'.roll.formula']:''}:{}),['system.activities.'+a.id+'.effects']:[],
    'flags.-=midi-qol':null,'flags.-=midiProperties':null},{keepId:true});
  const activity=clean.system.activities.get(a.id);
  if (activity?.item===clean && !clean.effects.size && !activity.effects?.length) return activity;
}

export function poolReason(actor,spell) {
  const {traits,attributes}=actor.system,immune=traits?.ci?.value;
  if (actor.statuses?.has('unconscious') || actor.statuses?.has('sleeping') || attributes.hp?.value===0)
    return '已昏迷或生命为零';
  if (spell.id===color) return immune?.has('blinded') || actor.statuses?.has('blinded') ? '已目盲或免疫目盲' : undefined;
  if (creatureType(actor)==='undead' || ['charmed','unconscious','sleeping','sleep'].some(k=>immune?.has(k)))
    return '睡眠术免疫';
  if (creatureType(actor)==='humanoid' && speciesIs(actor,'elf','high-elf','wood-elf','half-elf','drow','精灵','高等精灵','木精灵','半精灵','卓尔'))
    return '精灵血统免疫魔法睡眠';
  for (const i of actor.items?.values?.()??[]) {
    if (i.type!=='feat' || i.system.disabled || i.system.suppressed) continue;
    const s=i.system;
    if (s.identifier==='fey-ancestry' && s.source?.rules==='2014' ||
        ['trance','constructed-resilience'].includes(s.identifier) || i.flags?.[ID]?.combat?.sleepImmune===true)
      return '免疫魔法睡眠';
  }
}

// Only our own three-status document may be removed by a wake-up action.
// The separate Prone status persists until the creature stands up.
export function magicalSleep(e,actor,combat,verify=true) {
  const m=conditionOf(e);
  if (!m?.sleep || !m.wake || m.focus || m.combat!==combat.id || !m.cast || e.disabled || e.isSuppressed ||
      e.transfer || e.changes?.length || e.statuses?.size!==3 ||
      !['sleeping','incapacitated','unconscious'].every(k=>e.statuses.has(k))) return false;
  if (!verify) return true;
  const ref=conditionSource(e);
  return ref?.actor===actor && ref.combat===combat && ref.spell==='sleep' && ref.cast===m.cast &&
    ref.source.id===m.source && e.origin===ref.item.uuid;
}

function order(targets,spell) {
  const list=[];
  for (const entry of targets) {
    const hp=entry.actor.system.attributes.hp?.value;
    if (!Number.isSafeInteger(hp) || hp<0) throw Error('需要可确认的当前生命值');
    if (!poolReason(entry.actor,spell)) list.push({entry,hp});
  }
  return list.sort((a,b)=>a.hp-b.hp || (a.entry.token.id<b.entry.token.id?-1:1));
}

// Tail probabilities of the two HP pools. Temporary HP never counts.
// The same ascending order and immunities are used in scoring and resolution.
const chances=new Map();
export function poolChances(spell,targets) {
  const {n,sides}=spell.hpPool,key=n+'d'+sides;
  if (!chances.has(key)) {
    let p=[1];
    for (let i=0;i<n;i++) {
      const next=new Float64Array(p.length+sides);
      for (let j=0;j<p.length;j++) for (let k=1;k<=sides;k++) next[j+k]+=p[j]/sides;
      p=next;
    }
    for (let i=p.length-2;i>=0;i--) p[i]+=p[i+1];
    chances.set(key,p);
  }
  let sum=0;
  const odds=new Map(),tail=chances.get(key);
  for (const {entry,hp} of order(targets,spell)) odds.set(entry,tail[sum+=hp]??0);
  return odds;
}

export async function resolvePool(ctx,cast,targets,check) {
  const {spell}=cast,{n,sides}=spell.hpPool,roll=await combatRoll(ctx,n+'d'+sides,'none');
  if (!Number.isSafeInteger(roll.total) || roll.total<n || roll.total>sides*n)
    throw Error('生命值池掷骰未确认');
  const rows=[];
  cast.outcome={shared:{rolls:[roll],total:roll.total},rows};
  for (const e of targets) check(e);
  let left=roll.total;
  for (const {entry,hp} of order(targets,spell)) {
    check(entry);
    if (hp!==entry.actor.system.attributes.hp.value || poolReason(entry.actor,spell))
      throw Error('生命值池结算期间目标状态已改变，请 GM 核对');
    const row={entry};
    rows.push(row);
    if (hp>left) row.effects=['剩余点数不足'];
    else {
      left-=hp;
      row.effects=await applyConditions(ctx,cast,entry,false,()=>check(entry));
      row.gmNote='生命值池用去 '+hp+' 点，余 '+left+' 点';
    }
    row.complete=true;
  }
  return cast.outcome;
}
