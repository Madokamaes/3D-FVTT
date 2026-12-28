import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { keyOf,nativeForm } from '../class-features.js';
import { reviewed } from './authored-activity.js';

const wish={level:9,school:'con',kind:'damage',range:'self',target:'self',dice:[[1,10,'necrotic']]};
// The damage line describes a consequence of nonstandard wishes. It is
// never rolled when duplicating a spell. The source card pays the 9th slot.
export function wishActivity(game,a) {
  const i=a?.item, s=i?.system, actor=i?.actor;
  return !!actor && i.type==='spell' && keyOf(i)==='wish' && actor.items.get(i.id)===i &&
    !nativeForm(actor) && s.prepared>0 && s.properties?.has('vocal') && !i.flags?.[ID]?.combat?.require &&
    !i.flags?.dnd5e?.spellLevel && !a.getLinkedActivity?.() && a.canUse && a.visible!==false &&
    typeof a.consume==='function' && reviewed({game},a,wish);
}
export function copyPayment(game,a) {
  const {actor,item}=a, s=item.system, slot=actor.system.spells?.spell9;
  if (item.type!=='spell' || !(s.level>=1 && s.level<=8) || !Number.isInteger(slot?.value) || slot.value<1 ||
    !['action','bonus'].includes(a.activation?.type) || !a.requiresSpellSlot || !a.consumption?.spellSlot ||
    a.consumption.targets?.length || s.uses?.max || a.uses?.max || a.getLinkedActivity?.()) return;
  const sources=[];
  for (const i of actor.items.values()) if (i.type==='spell' && keyOf(i)==='wish')
    for (const cast of i.system.activities.values()) if (wishActivity(game,cast)) sources.push(cast);
  if (sources.length!==1) return;
  const [copy]=sources;
  return {label:'祈愿术 · 复制 '+s.level+' 环',selection:'class-wish',slot:'spell9',
    level:s.level,value:slot.value,feature:copy.item,copy,
    copyVersion:[copy.item.id,copy.id,copy.item._stats?.modifiedTime].join(':')};
}
export function counterSource(spell) {
  const {copy}=spell.cost;
  return copy?{...spell,activity:copy,scaled:copy,item:copy.item,cost:{...spell.cost,level:9}}:spell;
}

export async function chooseCopy(turn,activity,rows,read,block) {
  const choices=[];
  for (const option of rows) {
    if (option.item.type!=='spell' || option.item===activity.item) continue;
    try {
      const spell=read(option.activity);
      if (spell.cost.copy===activity && !block(spell)) choices.push({title:option.title,spell,activity:option.activity});
    } catch { /* An unsupported or restricted source is never an option. */ }
  }
  if (!choices.length) throw Error('当前没有可复制的法术。请核对九环法术位和角色卡上的一至八环战斗法术。');
  choices.sort((a,b)=>a.spell.cost.level-b.spell.cost.level || a.title.localeCompare(b.title,'zh'));
  let select;
  const ok=await globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'祈愿术 · 复制法术'},rejectClose:false,defaultYes:false,
    content:'<p>从角色卡选择一个可结算的一至八环法术，可选未准备项。消耗九环法术位，以原环级生效。其他祈愿请由 GM 裁定。</p><label>法术 <select class="fvtt3d-duplicate"></select></label>',
    yes:{label:'选择目标'},no:{label:'取消'},render:(_,dialog)=>{
      select=dialog.element.querySelector('.fvtt3d-duplicate');select.replaceChildren();
      for (const {spell,title} of choices) {
        const opt=select.ownerDocument.createElement('option');opt.textContent=spell.cost.level+' 环 · '+title;
        select.append(opt);
      }
    }
  });
  return ok && choices[select?.selectedIndex];
}
