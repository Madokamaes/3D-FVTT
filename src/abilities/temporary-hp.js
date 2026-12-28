import { inertTag,isScripted,legacyActive } from '../combat-compat.js';

const profiles={
  'false-life':{title:'虚假生命',school:'nec'},
  'armor-of-agathys':{title:'艾嘉西斯之铠',school:'abj',reflect:'cold'}
};
export const temporarySpell=id=>Object.hasOwn(profiles,id)?profiles[id]:null;

export function tempActivity(ctx,a) {
  const i=a.item,s=i.system,p=temporarySpell(s.identifier),t=a.target?.affects;
  if (!p || s.source?.rules!=='2014' || s.source.book!=='PHB' || s.school!==p.school || s.level!==1 ||
    s.activities.size!==1 || s.uses?.max || a.uses?.max ||
    a.activation.type!=='action' || a.activation.condition || (a.activation.value??1)!==1 ||
    a.range.units!=='self' || a.range.special || a.target.template?.type || t.special || t.choice ||
    !['self','creature'].includes(t.type) || Number(t.count)>1 || a.requiresConcentration ||
    a.duration.units!=='hour' || Number(a.duration.value)!==1 || !a.requiresSpellSlot || !a.consumption.spellSlot ||
    a.consumption.targets?.length || a.consumption.scaling?.allowed || a.roll?.formula || a.formula ||
    a.isRider || a.dependentOrigin || i.flags?.dae?.macro?.command || i.flags?.warpgate ||
    legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active) return;
  if (!p.reflect) {
    if (isScripted(i,a) || i.effects.size || a.effects?.length) return;
    const d=a.healing;
    if (!d || d.scaling?.mode!=='whole' || d.scaling.formula!=='5' || d.scaling.number || d.types?.size!==1) return;
    return a.type==='heal' && d.types.has('temphp') && d.number===1 && Number(d.denomination)===4 &&
    d.bonus==='4' && !d.custom?.enabled?a:null;
  }
  // The compendium also contains a damage-only retaliation helper with
  // this identifier. Only the parent utility card is a castable spell.
  // This export has a dangling link. Accept only its exact pair of IDs.
  const [link,...rest]=a.effects??[],m=i.flags?.['midi-qol'];
  const e=i.effects.get(link?._id)??(link?._id==='vPad04PBnFxpxzF1' && i.effects.get('Sv56tFJ439hPppNv'));
  if (a.type!=='utility' || t.type!=='self' || Number(t.count)!==1 || a.damage?.parts?.length ||
      m?.onUseMacroName!=='[isDamaged]ItemMacro' || m.onUseMacroParts?.items?.length ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>m[k]) ||
      isScripted({flags:{...i.flags,'midi-qol':null}},a) || i.effects.size!==1 || rest.length || !e ||
      link.onSave || link.level?.min || link.level?.max || e.disabled || e.transfer || isScripted(e) ||
      e.flags?.dae?.macro?.command || e.flags?.ActiveAuras?.isAura || e.flags?.dae?.enableCondition ||
      e.flags?.dae?.disableCondition || e.statuses?.size ||
      inertTag(JSON.stringify([[],e.changes.map(c=>[c.key,c.mode,String(c.value)])]))!=='23ba628b') return;
  const path='system.activities.'+a.id+'.';
  const clean=i.clone({[path+'type']:'heal',[path+'effects']:[],effects:[],
    'flags.-=midi-qol':null,'flags.-=dae':null,[path+'-=roll']:null,
    [path+'healing']:{types:['temphp'],custom:{enabled:true,formula:'5'},scaling:{mode:'whole',formula:'5'}}},{keepId:true});
  const copy=clean.system.activities.get(a.id);
  if (copy?.type==='heal' && copy.item===clean && !isScripted(clean,copy)) return copy;
}
