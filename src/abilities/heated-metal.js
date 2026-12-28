import { isScripted } from '../combat-compat.js';
import { rollSave } from '../spell-saves.js';
import { ATTACK_MODULE as ID, droppableWeapon, dropWeapon } from '../combat-loadout.js';
import { metalSuit } from '../basic-attack.js';
import { gameRules } from '../combat-rulings.js';

const weapons=new Set(('dagger sickle handaxe lighthammer mace battleaxe flail glaive greataxe greatsword halberd '+
  'longsword maul morningstar rapier scimitar shortsword trident warpick warhammer').split(' '));
function metal(item) {
  const m=item.flags?.[ID]?.combat?.metal;
  if (typeof m==='boolean') return m;
  if (item.type==='equipment' && typeof item.flags?.[ID]?.combat?.metalArmor==='boolean') return metalSuit(item);
  const material=item.system.material?.value??item.system.material;
  if (typeof material==='string' && material.trim())
    return ['metal','iron','steel','silver','mithral','adamantine','金属','铁','钢','银','秘银','精金'].includes(material.trim().toLowerCase());
  return metalSuit(item)===true || item.type==='weapon' && weapons.has(item.system.type?.baseItem);
}

const stale=()=>{throw Error('无法确认原金属装备，请 GM 核对物品与持有状态');};
const safe=item=>item?.system.equipped && ['weapon','equipment'].includes(item.type) &&
  !isScripted(item) && item.system.identified!==false && (item.system.quantity??1)===1;
const text=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function validateMetal(cast) {
  const e=cast.plan.targets[0],r=cast.metal;
  if (!r || cast.plan.targets.length!==1 || e.actor!==r.actor || e.token!==r.token ||
      !safe(r.item) || r.auto && !metal(r.item) || r.actor.items.get(r.item.id)!==r.item || r.item.actor!==r.actor ||
      r.version!==r.item._stats?.modifiedTime) stale();
}

export async function chooseMetal(ctx,cast,prior) {
  const {actor,token}=cast.plan.targets[0];
  if (prior) cast.metal=prior;
  else {
    const items=[...actor.items.values()].filter(safe);
    if (gameRules(ctx)) {
      const item=items.find(i=>i.type==='equipment' && metal(i))??items.find(i=>i.type==='weapon' && metal(i));
      if (!item) throw Error('没有可识别的金属护具或武器，未消耗动作与环位');
      cast.metal={actor,token,item,version:item._stats?.modifiedTime,auto:true};
      return validateMetal(cast);
    }
    if (!items.length || ctx.offlineCombat===true) stale();
    const key=await globalThis.foundry?.applications?.api?.DialogV2?.wait?.({
      window:{title:'灼热金属 · GM 指定装备'},rejectClose:false,
      content:'<p>请确认一件可见的人造金属装备，且当前仅携带者与它接触。共用物件和地面物件由 GM 处理。</p>',
      buttons:items.map((item,n)=>({action:'held'+n,label:text(item.name),callback:()=>'held'+n}))});
    const item=items.find((_,n)=>'held'+n===key);
    if (!item) throw Error('未指定金属装备，未消耗动作和环位');
    cast.metal={actor,token,item,version:item._stats?.modifiedTime};
  }
  validateMetal(cast);
}

// The Con save gates a forced drop, never damage. Armor cannot be removed
// in an instant. Never delete the inventory entry or create a ground item.
export async function heatedObject(ctx,cast,row,guard) {
  if (!row.amount || row.dropped || row.entry.actor.statuses.has('dead')) return false;
  const {item,actor}=cast.metal;
  const check=()=>{guard(row.entry);validateMetal(cast);};
  check();
  const result=await rollSave(actor,row.entry.save,ctx,check,{allowReview:true});
  row.save=result;
  if (result.needsReview) {row.needsReview=true;return false;}
  check();
  if (item.type==='weapon') {
    if (cast.metal.auto) {
      if (result.success || !droppableWeapon(actor,item)) return true;
      const dropped=await dropWeapon(actor,()=>guard(row.entry),item);
      if (dropped) (row.notes??=[]).push('体质豁免失败，已卸下金属武器，保留原物品');
      return !dropped;
    }
    const drop=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window:{title:'灼热金属 · 是否丢下武器'},rejectClose:false,defaultYes:false,
      content:'<p>'+text(item.name)+' · '+(result.success?'持有者可以选择丢下。':'豁免失败，能松手就必须丢下。')+
        '丢下只会解除装备，地面位置由 GM 记录。</p>',
      yes:{label:'丢下，解除装备'},no:{label:result.success?'继续持有':'无法松手'}});
    check();
    if (drop===true) {
      await item.update({'system.equipped':false});
      guard(row.entry);
      if (actor.items.get(item.id)!==item || item.system.equipped!==false) stale();
      (row.notes??=[]).push('已丢下武器，原物品保留');
      return false;
    }
    if (drop!==false) throw Error('已结算灼热伤害，请 GM 核对是否丢下武器');
  }
  return true;
}
