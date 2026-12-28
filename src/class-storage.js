import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { classSpell, feat, isScripted, keyOf, ongoing, levelOf, nativeForm, usableFeature } from './class-features.js';

function storage(actor) {
  if (levelOf(actor,'artificer')<11 || nativeForm(actor)) return;
  const feature=feat(actor,'spell-storing-item'), uses=feature?.system.uses, mod=actor.system.abilities?.int?.mod;
  if (!usableFeature(feature) || feature.dependentOrigin?.active===false || feature.system.activities?.size ||
    !Number.isInteger(mod) || mod>10 || uses?.max!==1 || ![0,1].includes(uses.spent) || uses.value!==1-uses.spent ||
    !uses.recovery?.some(r=>r.period==='lr' && r.type==='recoverAll')) return;
  const modern=feature.system.source?.rules==='2024';
  return {feature,maximum:modern?3:2,cap:2*Math.max(1,mod),modern};
}
const holder=(i)=>i && !isScripted(i) && !i.system.container && (i.system.quantity??1)===1 &&
  (i.type==='weapon' && ['simpleM','simpleR','martialM','martialR'].includes(i.system.type?.value) ||
    i.type==='tool' && (i.system.type?.value==='art' || ['thief','thieves-tools'].includes(i.system.type?.baseItem)));
function storable(a,maximum) {
  const i=a?.item;
  return i?.type==='spell' && classSpell(i,'artificer') && keyOf(i) && i.actor===a.actor &&
    i.system.level>=1 && i.system.level<=maximum && !i.system.uses?.max && !i.flags?.dnd5e?.cachedFor &&
    a.requiresSpellSlot && a.consumption?.spellSlot && !a.consumption.targets?.length &&
    a.canUse && a.visible!==false && !a.dependentOrigin && !a.isRider && !a.uses?.max && !a.getLinkedActivity?.() &&
    a.activation?.type==='action' && (a.activation.value??1)===1 && !a.activation.condition && !isScripted(i,a);
}
const flag=feature=>feature.flags?.[ID]?.storedSpell;
const signature=data=>[data.item,data.spell,data.activity,data.key,data.level,data.cap,data.spent,data.version].join(':');

// Only the owner who completed the rest gets this choice. The existing
// storage survives declining a new inscription. One update replaces it.
export async function storeAfterRest(actor,activities,allowed,choose=chooseStorage) {
  const setup=storage(actor);
  if (!setup || setup.feature.system.uses.value!==1 || !allowed()) return;
  const {feature,maximum,cap}=setup, items=[...actor.items.values()].filter(holder);
  const spells=[...activities].filter(v=>storable(v.activity,maximum));
  if (!items.length || !spells.length) return;
  const previous=flag(feature), version=(Number.isSafeInteger(previous?.version)?previous.version:0)+1;
  const choice=await choose(items,spells,cap);
  if (!choice) return;
  const [object,index]=choice, item=items[object], a=spells[index]?.activity, current=storage(actor);
  if (!allowed() || current?.feature!==feature || current.cap!==cap || current.maximum!==maximum ||
    feature.system.uses.value!==1 || flag(feature)!==previous || !holder(item) || actor.items.get(item.id)!==item ||
    !storable(a,maximum) || actor.items.get(a.item.id)!==a.item || a.item.system.activities.get(a.id)!==a)
    throw Error('储法物品或目标法术已变化，未重新灌注');
  const data={item:item.id,spell:a.item.id,activity:a.id,key:keyOf(a.item),level:a.item.system.level,cap,spent:0,version};
  await feature.update({'system.uses.spent':1,['flags.'+ID+'.storedSpell']:data});
  if (feature.system.uses.spent!==1 || !flag(feature) || signature(flag(feature))!==signature(data))
    throw Error('请在角色卡确认储法物品是否更新');
  globalThis.ui?.notifications?.info('已完成储法 · 装备后在法术的消耗选项中使用，剩余 '+cap+' 次');
}
async function chooseStorage(items,spells,cap) {
  let fields;
  const ok=await globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'长休 · 储法物品'},defaultYes:false,rejectClose:false,
    content:'<p>本次灌注会替换原储法。本人装备物品后可用动作施放 '+cap+' 次，不消耗法术位。需要专注时由使用者专注。</p><div class="fvtt3d-store"></div>',
    yes:{label:'灌注'},no:{label:'保留原储法'},render:(_,dialog)=>{
      const root=dialog.element.querySelector('.fvtt3d-store'), doc=root.ownerDocument;
      root.replaceChildren();
      fields=[items.map(i=>i.name),spells.map(v=>v.item.system.level+' 环 · '+v.title)].map((rows,index)=>{
        const label=doc.createElement('label'), select=doc.createElement('select');
        for (const name of rows) {
          const opt=doc.createElement('option');
          opt.textContent=name;select.append(opt);
        }
        label.append(index?'法术':'物品',select);root.append(label);return select;
      });
    }
  });
  return ok && fields?.map(f=>f.selectedIndex);
}
export function inscription(actor) {
  const setup=storage(actor);
  if (!setup) return;
  const {feature,cap}=setup, data=flag(feature), item=actor.items.get(data?.item);
  const a=actor.items.get(data?.spell)?.system.activities?.get(data?.activity);
  if (!holder(item) || !storable(a,setup.maximum) || a.item.id!==data.spell || data.activity!==a.id ||
    data.key!==keyOf(a.item) || data.level!==a.item.system.level || !Number.isInteger(data.cap) ||
    data.cap<2 || data.cap>cap || data.cap%2 || !Number.isInteger(data.spent) || data.spent<0 ||
    data.spent>=data.cap || !Number.isSafeInteger(data.version) || data.version<1) return;
  return {feature,item,activity:a,version:data.version,stamp:signature(data),value:data.cap-data.spent};
}

export function storedPayment(a,loan) {
  const current=inscription(a.actor);
  if (current?.activity!==a) return;
  const {item,feature,stamp,value}=current;
  const lent=ongoing(a.actor,'lent-storage');
  if (loan ? !lent || !loan.valid(current,lent) : lent || !item.system.equipped) return;
  return {selection:'class-storage',slot:'',level:a.item.system.level,label:loan?'借用储法物品':'储法物品 · '+item.name,
    feature,storage:stamp,value,...(loan?{loan}:{})};
}
export async function spendStored(a,cost,check) {
  check();
  const current=storedPayment(a,cost.loan), feature=cost.feature;
  if (!current || current.feature!==feature || current.storage!==cost.storage) throw Error('储法物品已变化');
  const next={...flag(feature),spent:flag(feature).spent+1};
  await feature.update({['flags.'+ID+'.storedSpell.spent']:next.spent});
  check();
  if (a.actor.items.get(feature.id)!==feature || !flag(feature) || signature(flag(feature))!==signature(next))
    throw Error('储法次数扣除未确认，请核对角色卡');
}
