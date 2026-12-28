import { inertTag,legacyActive } from '../combat-compat.js';
import { reviewed,cleanActivity,target,dice } from './authored-activity.js';

export const guardiansAlias='midispirit-guardians-10010';
const source={kind:'utility',level:3,school:'con',focus:true,time:['minute',10],range:'self',
  target:'self',effects:['85df9596'],auras:{kJdmHhTJH03zJxo2:'681c977e'}};

// This edition stored a second, nested script under the inactive Item Macro
// module. Inspect the entire declaration, then remove it before adaptation.
export function guardiansActivity(ctx,a) {
  const i=a.item,p=i.system.properties,flag=i.flags?.itemacro;
  if (legacyActive(ctx.game) || ['dae','itemacro','item-macro','ActiveAuras'].some(k=>ctx.game.modules?.get(k)?.active) ||
    i.type!=='spell' || i.system.identifier!==guardiansAlias || a.id!=='dnd5eactivity000' ||
    !['vocal','somatic','material','concentration'].every(k=>p.has(k)) || i.system.materials?.consumed ||
    inertTag(flag?.macro?.command)!=='edd0a570' || inertTag(JSON.stringify(flag))!=='8db5c5e3') return;
  const item=i.clone({'flags.-=itemacro':null},{keepId:true}),copy=item.system.activities.get(a.id);
  if (item.flags?.itemacro || !copy || copy.actor!==a.actor || !reviewed(ctx,copy,source)) return;
  const part={...dice(3,8,'radiant',1),types:['radiant','necrotic']};
  return cleanActivity(copy,{type:'save',target:target('creature',null,{type:'sphere',size:'15',units:'ft',count:'1'}),
    save:{ability:['wis'],dc:{calculation:'spellcasting',formula:''}},damage:{parts:[part],onSave:'half'}},
    {'system.identifier':'spirit-guardians'});
}
