import { classSpell, levelOf, matchesCost, passive } from '../class-features.js';
import { dieBoonActivity } from '../class-die-boons.js';
import { cleanActivity, reviewed } from './authored-activity.js';

// These historic imports store only a distance as the identifier. A name
// or a distance alone is never sufficient to unlock a subclass feature.
const variants={
  '60':{name:'神导术(60尺-精魂诗人)',spell:'guidance',cls:'bard',level:3,feat:'guiding-whispers'},
  '30':{name:'维生术(附赠30尺)',spell:'spare-the-dying',cls:'cleric',level:1,feat:'circle-of-mortality'}
};
export const specialCantrip=id=>Object.hasOwn(variants,id);
export function cantripActivity(ctx,a) {
  const {item,actor}=a,s=item.system,rule=variants[s.identifier];
  if (!rule || item.name!==rule.name || item.type!=='spell' || s.level!==0 ||
      s.source?.rules!=='2014' || s.source.revision!==1 || levelOf(actor,rule.cls)<rule.level ||
      s.sourceClass && !classSpell(item,rule.cls)) return;
  const feature=passive(actor,rule.feat);
  if (!feature || feature.dependentOrigin?.active===false || feature.system.source?.rules==='2024') return;
  const [own]=feature.system.activities?.values?.()??[];
  const declaration=rule.spell==='guidance' && feature.system.source?.custom==='VRGR' &&
    feature.system.activities?.size===1 && own?.type==='utility' && own.roll?.formula==='1d4' &&
    own.range?.units==='ft' && Number(own.range.value)===60 && own.target?.affects?.type==='creature' &&
    Number(own.target.affects.count)===1 && matchesCost(feature,null,'action',{game:ctx.game});
  if (!declaration && !matchesCost(feature,null,'free',{game:ctx.game})) return;
  if (rule.spell==='guidance') {
    if (s.source.book!=null || s.source.custom || s.properties?.size!==3 ||
      a.range?.units!=='ft' || Number(a.range.value)!==60 || s.activities?.get?.(a.id)!==a ||
      a.dependentOrigin || s.uses?.autoDestroy || a.uses?.autoDestroy) return;
    return dieBoonActivity(ctx,a,true);
  }
  if (s.properties?.size!==3 || !['vocal','somatic','mgc'].every(k=>s.properties.has(k)) ||
    !reviewed(ctx,a,{kind:'heal',level:0,school:'nec',range:30,count:1,action:'bonus'})) return;
  return cleanActivity(a,{}, {'system.identifier':rule.spell});
}
