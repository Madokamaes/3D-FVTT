import { inertTag,isScripted,legacyActive } from '../combat-compat.js';
import { cleanActivity,dice,target } from './authored-activity.js';

// This pre-migration card stores the area at item level and has three
// activities. The old declarations are evidence only, never cast logic.
export function stormActivity(ctx,a,effectTag) {
  const i=a.item,s=i.system,f=i.flags??{},m=f['midi-qol'],t=s.target;
  const b=s.activities.get('n8fg7h7e3jt7KKIf'),c=s.activities.get('mK0kCVqxUjiIfhLK');
  const e=i.effects.get('TRSU07bjIlEvXdDn'),trigger='效用';
  if (i.type!=='spell' || a.id!=='bsxBqmB55koA2xB3' || s.activities.get(a.id)!==a || !b || !c ||
      s.activities.size!==3 || s.level!==4 || s.school!=='evo' || s.ability || s.uses?.max || s.uses?.autoDestroy ||
      s.source?.book!=='XGE' || s.source.rules && s.source.rules!=='2014' ||
      s.source.custom!=="Elemental Evil Player's Companion pg 166" ||
      !['vocal','somatic','concentration'].every(k=>s.properties.has(k)) || s.properties.has('material') ||
      t?.type!=='sphere' || t.units!=='ft' || Number(t.value)!==20 || t.width || t.affects?.type ||
      !ctx.game.modules || legacyActive(ctx.game) || ['dae','chris-premades','ActiveAuras','autoanimations','itemacro']
        .some(k=>ctx.game.modules.get(k)?.active) || f.warpgate || f['advanced-macros'] ||
      inertTag(JSON.stringify(f['chris-premades']))!=='23248887' || inertTag(JSON.stringify(f.autoanimations?.macro))!=='f7468801' ||
      inertTag(f.dae?.macro?.command)!=='134120c5' || inertTag(JSON.stringify(m))!=='672ea4e8' ||
      m.onUseMacroName!=='[postActiveEffects]function.chrisPremades.macros.stormSphere.item' ||
      i.effects.size!==1 || effectTag(e)!=='9ee7190e' || inertTag(JSON.stringify(e.flags.ActiveAuras))!=='1a056b7c' ||
      b.type!=='utility' || b.effects.length!==1 || b.effects[0]._id!=='TRSU07bjIlEvXdDn' || b.effects[0].onSave ||
      b.effects[0].level?.min || b.effects[0].level?.max || b.damage?.parts?.length ||
      a.type!=='save' || [...a.save.ability].join()!=='str' || a.save.dc.calculation!=='spellcasting' ||
      a.save.dc.formula || a.damage.onSave!=='half' || a.effects.length || c.effects.length ||
      c.type!=='attack' || c.actionType!=='rsak' || c.attack.flat || c.attack.ability || c.attack.bonus ||
      c.attack.critical?.threshold || c.damage.critical?.bonus) return;
  for (const v of [a,b,c]) {
    const raw=v._source??i._source?.system?.activities?.[v.id]??v;
    if (v.item!==i || v.actor!==a.actor || v.isRider || v.dependentOrigin || v.uses?.max || v.uses?.autoDestroy ||
        v.activation.type!==(v===c?'bonus':'action') || (v.activation.value??1)!==1 || v.activation.condition ||
        v.range.special || (v===c?v.range.units!=='any':v.range.units!=='ft' || Number(v.range.value)!==150) ||
        v.target.template?.type || v.target.affects?.choice || v.target.affects?.special ||
        (v===c?v.target.affects?.type!=='creature' || Number(v.target.affects.count)!==1:
          v.target.affects?.type || v.target.affects?.count) || !v.requiresSpellSlot || v.consumption.spellSlot!==(v!==c) ||
        v.consumption.targets?.length || v.consumption.scaling?.allowed || !v.requiresConcentration ||
        v.duration.units!=='minute' || Number(v.duration.value)!==1 || v.roll?.formula || v.formula ||
        isScripted({flags:{...f,'midi-qol':null},_source:i._source},v,{allowTrigger:v===a?trigger:undefined}) ||
        [v,raw].some(q=>q.effectConditionText || q.isOverTimeFlag || q.midiProperties?.triggeredActivityConditionText ||
          q.midiProperties?.ignoreTraits?.length || (q.midiProperties?.triggeredActivityId||'none')!==(v===a?trigger:'none'))) return;
    if (v===b) continue;
    const p=v.damage.parts[0];
    if (v.damage.parts.length!==1 || p.number!==(v===a?2:4) || Number(p.denomination)!==6 ||
        [...p.types].join()!==(v===a?'bludgeoning':'lightning') || p.custom?.enabled || p.custom?.formula ||
        p.bonus || p.scaling?.mode!=='whole' || p.scaling.number || p.scaling.formula) return;
  }
  return cleanActivity(a,{target:target('creature',null,{type:'sphere',size:'20',count:'1',units:'ft'}),
    'damage.onSave':'none','damage.parts':[dice(2,6,'bludgeoning',1)]},
    {'flags.-=chris-premades':null,'flags.-=autoanimations':null,'system.source.rules':'2014'});
}
