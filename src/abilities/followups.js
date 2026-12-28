import { inertTag,isScripted,legacyActive } from '../combat-compat.js';

// Original linked activities never own a second payment. Their dormant
// formulae are checked here, then omitted entirely from the roll copy.
const attacks={
  'witch-bolt':{level:1,range:30,die:12,count:1,bonus:'1d6',type:'lightning',effect:'d08749ad',
    channel:{title:'维持巫术箭',dice:1,die:12,type:'lightning',range:30},
    decision:'旧卡初次命中额外填了 1d6。按正文只投每环 1d12，后续每回合用动作维持 1d12。全掩护、超距或改用其他动作时中断。'},
  'acid-arrow':{level:2,range:90,die:4,count:4,bonus:'',type:'acid',effect:'9d50e651',
    delayed:{dice:2,die:4,type:'acid',upcast:true},halfMiss:true,
    decision:'旧卡把后续伤害填成初次伤害的一半。按正文未命中只受初次一半，命中后下回合结束再受 2d4，两段每升一环各加 1d4。'}
};
export const followup=id=>Object.hasOwn(attacks,id)?attacks[id]:null;
export function followupActivity(ctx,a) {
  const i=a.item,s=i.system,r=followup(s.identifier), ch=!!r?.channel;
  const b=[...s.activities.values()].find(v=>v!==a);
  if (!r || s.level!==r.level || s.source?.book!=='PHB' || s.source.rules!=='2014' || s.activities.size!==2 ||
    s.school!=='evo' || s.uses?.max || a.type!=='attack' || a.actionType!=='rsak' || a.attack?.flat ||
    a.attack?.bonus || a.attack?.ability || b?.type!=='damage' || b.effects?.length || i.flags?.dae?.macro?.command ||
    legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active || isScripted(i,a,{allowTrigger:ch?undefined:'伤害'}) ||
    i.flags?.warpgate || i.flags?.['advanced-macros'] ||
    ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>i.flags?.['midi-qol']?.[k])) return;
  for (const v of [a,b]) {
    const d=v.damage?.parts?.[0],t=v.target?.affects;
    if (v.item!==i || v.actor!==i.actor || v.activation.type!=='action' || (v.activation.value??1)!==1 ||
      v.activation.condition || v.range.units!=='ft' || Number(v.range.value)!==r.range || v.range.special ||
      v.target.template?.type || t?.type!=='creature' || t.choice || t.special || Number(t.count)!==1 ||
      !!v.requiresConcentration!==ch || v.duration.units!==(ch?'minute':'inst') || ch && Number(v.duration.value)!==1 ||
      !v.requiresSpellSlot || !v.consumption.spellSlot || v.uses?.max || v.consumption.targets?.length ||
      v.consumption.scaling?.allowed || v.roll?.formula || v.formula || v.isRider || v.dependentOrigin ||
      v.damage?.parts?.length!==1 || !d || Number(d.denomination)!==r.die || d.scaling?.formula ||
      (v===b && ch ? d.scaling?.number || d.types?.size || d.number!==1 :
        d.types?.size!==1 || !d.types.has(r.type) || d.scaling?.number!==1 || d.scaling.mode!=='whole' ||
        d.number!==(v===a?r.count:2)) || (d.bonus||'')!==(v===a?r.bonus:'') ||
      (v===b && !ch ? !d.custom?.enabled || d.custom.formula!=='(4d4)/2' : d.custom?.enabled)) return;
    for (const raw of [v,v._source??i._source?.system?.activities?.[v.id]??v]) {
      const m=raw.midiProperties;
      if (raw.macroData?.command || raw.useConditionText || raw.effectConditionText || raw.isOverTimeFlag ||
        raw.otherActivityId && raw.otherActivityId!=='none' || m?.triggeredActivityConditionText && (ch || v!==a ||
          m.triggeredActivityConditionText!=='workflow.hitTargets.size ==== 0') || m?.ignoreTraits?.length ||
        m?.useCondition || m?.effectCondition || m?.otherActivityId && m.otherActivityId!=='none' ||
        m && (!!m.automationOnly!==(v===b && !ch) || m.triggeredActivityId!==(v===a && !ch?'伤害':'none'))) return;
    }
  }
  const [l,...more]=a.effects??[],e=i.effects.get(l?._id);
  if (!e || more.length || i.effects.size!==1 || l.onSave || l.level?.min || l.level?.max || e.transfer ||
    e.disabled || isScripted(e) || e.flags?.dae?.macro?.command || e.flags?.dae?.enableCondition ||
    e.flags?.dae?.disableCondition || e.flags?.ActiveAuras?.isAura ||
    inertTag(JSON.stringify([[...e.statuses??[]].sort(),[...e.changes??[]].map(c=>[c.key,c.mode,String(c.value)]).sort()]))!==r.effect) return;
  const path='system.activities.'+a.id+'.';
  const clean=i.clone({effects:[],['system.activities.-='+b.id]:null,[path+'effects']:[],
    [path+'midiProperties.triggeredActivityId']:'none',[path+'midiProperties.triggeredActivityConditionText']:'',[path+'damage.parts']:[{
      number:r.count,denomination:r.die,types:[r.type],bonus:'',scaling:{mode:'whole',number:1}}]},{keepId:true});
  const copy=clean.system.activities.get(a.id);
  if (copy?.item===clean && copy.actor===a.actor && clean.system.activities.size===1 &&
      !clean.effects.size && !copy.effects?.length && !isScripted(clean,copy)) return copy;
}
