import { ammoRule } from './abilities/equipment.js';
import { ATTACK_MODULE as ID, readLoadout } from './combat-loadout.js';
import { feat, isScripted } from './class-features.js';

const crossbows=new Set(['handcrossbow','lightcrossbow','heavycrossbow']);
const base=s=>s.type?.baseItem || s.identifier;
const proficient=s=>s.prof?.hasProficiency===true || s.proficient===1;

// Loading limits one specific weapon in one Attack action. Extra Attack is
// part of that action. Offhand and Action Surge each start a separate one.
export function loadingCost(turn,w) {
  const s=w?.item?.system;
  if (!s?.properties?.has?.('lod') || w.offhand || w.hew || w.group!=='ranged') return;
  const talent=crossbows.has(base(s))?feat(turn.actor,'crossbow-expert'):
    s.properties.has('fir') || ['pistol','musket'].includes(base(s))?feat(turn.actor,'gunner'):null;
  if (talent && proficient(s) && !isScripted(talent)) return;
  const loaded=turn.record?.loaded??[];
  if (!Array.isArray(loaded) || loaded.includes(w.item.id)) throw Error('装填 · 同一动作内这件武器只能发射一次');
  return {loaded:[...loaded,w.item.id]};
}

function plain(item,special=false) {
  const s=item.system,d=s.damage?.base;
  return item.type==='consumable' && s.type?.value==='ammo' && !s.activities?.size && !item.effects?.size &&
    !isScripted(item) && !item.flags?.dae?.macro?.command && !s.uses?.max && (!special || !s.uses?.autoDestroy) &&
    !s.properties?.size && !s.magicalBonus && !s.magicAvailable && !s.damage?.replace &&
    !d?.formula && !d?.number && !d?.bonus && !d?.custom?.enabled;
}

const specialKind=i=>i?.flags?.[ID]?.combat?.ammunition;
const usesStock=rule=>rule==='available' || rule==='required';
const emptyStock='可用弹药已耗尽';
const stockWarning='缺少可用的原生弹药，特殊箭请在三维武器菜单中选用';

function nativeStacks(rule,list) {
  const tracked=usesStock(rule);
  const other=list.filter(o=>o.value && o.item && !specialKind(o.item) && (tracked || !plain(o.item)));
  const usable=other.filter(o=>!o.disabled && o.item.system.quantity>0);
  const blocked=tracked && (rule==='required' || other.length>0) && !usable.length;
  return {tracked,other,usable,blocked};
}

// Check before native use and again on the final dialog selection.
// Never recheck stock when accepting the paid receipt:
// dnd5e may have spent the last piece by the time the GM receives it.
export function nativeAmmoBlock(game,a,mode,roll) {
  const s=a.item?.system;
  if (a.type!=='attack' || !s?.properties?.has?.('amm') ||
      mode?.startsWith?.('thrown') && s.properties.has('thr')) return;
  const rule=game.settings.get(ID,'combatAmmunition');
  if (!roll && !usesStock(rule)) return;
  const {blocked,tracked,other,usable}=nativeStacks(rule,s.ammunitionOptions??[]);
  if (blocked) return stockWarning;
  if (!roll) return;
  const selected=roll.options?.ammunition;
  if (selected ? !usable.some(o=>o.value===selected) : tracked && other.length) return stockWarning;
}

// Only explicitly chosen local ammunition augments a weapon. Never infer
// ammunition from names such as "火焰箭", which is also a spell.
export function arrowChoices(turn,weapons) {
  if (!turn || turn.record?.sequence?.length) return weapons;
  const extra=[];
  for (const w of weapons) {
    if (w.group!=='ranged' || w.offhand || w.hew || w.manual || !w.item.system.properties?.has('amm')) continue;
    for (const {item} of w.item.system.ammunitionOptions??[]) {
      const kind=specialKind(item);
      const payload=ammoRule(kind);
      if (!payload || w.haste && payload.spread || !plain(item,true) || !Number.isSafeInteger(item.system.quantity) ||
          item.system.quantity<0 || item!==turn.actor.items.get(item.id)) continue;
      extra.push({...w,arrow:item,kind,key:w.key+'/ammo/'+item.id,
        label:(w.haste?'加速 · ':'')+w.item.name+' · '+payload.name+' ×'+item.system.quantity});
    }
  }
  return extra.length?[...weapons,...extra]:weapons;
}

// dnd5e defaults to the last stack or, on first use, the first inventory
// row. A bare attack should never silently turn into a finite special shot.
export function nativeAmmunition(game,config,dialog) {
  const opts=dialog?.options, list=opts?.ammunitionOptions, a=config?.subject;
  if (!Array.isArray(list) || !a?.item?.system?.properties?.has?.('amm') || config.ammunition===false ||
      !game?.ready || game.system?.id!=='dnd5e' || game.settings.get(ID,'basicAttacks')==='off') return;
  const {tracked,other,usable,blocked}=nativeStacks(game.settings.get(ID,'combatAmmunition'),list);
  if (blocked && !(config.attackMode?.startsWith?.('thrown') && a.item.system.properties.has('thr'))) {
    globalThis.ui?.notifications?.warn(stockWarning);
    return false;
  }
  // The system has merged the caller's choice with last.<id>.ammunition by
  // now. Preserve an explicit native modifier (e.g. silver ammunition),
  // never the implicit first or last stack on an ordinary shot.
  const previous=a.item.getFlag?.('dnd5e','last.'+a.id+'.ammunition');
  const implicit=previous===undefined?list.find(o=>o.value)?.value:previous;
  // A choice that differs from both native defaults came from the caller.
  // Don't turn an explicit special (or exhausted) shot into a normal shot.
  const explicit=config.ammunition && config.ammunition!==implicit &&
    list.find(o=>o.value===config.ammunition)?.item;
  if (explicit && specialKind(explicit)) {
    globalThis.ui?.notifications?.warn('请在三维武器菜单中选择特殊弹药，本次未发射');
    return false;
  }
  const selected=usable.find(o=>o.value===config.ammunition);
  if (explicit && !selected && (tracked || !plain(explicit))) {
    globalThis.ui?.notifications?.warn(emptyStock);
    return false;
  }
  if (!tracked && selected && selected.value===implicit && dialog.configure===false) {
    globalThis.ui?.notifications?.warn('无法区分历史弹药与指定弹药，请打开武器选项确认');
    return false;
  }
  opts.ammunitionOptions=tracked?other:other.length?[{value:'',label:'普通弹药 · 不限'},...other]:[];
  config.ammunition=tracked?(selected??usable[0])?.value??'':
    selected && selected.value!==implicit ? selected.value : '';
  for (const r of config.rolls??[]) if (r.options) r.options.ammunition=config.ammunition;
}

export function ammunitionFor(game,turn,w) {
  const s=w?.item?.system;
  if (w?.group!=='ranged' || !s?.properties?.has?.('amm')) return;
  const rule=game.settings.get(ID,'combatAmmunition');
  if (!w.two && readLoadout(turn.actor).held.length>1) {
    const expert=crossbows.has(base(s)) && feat(turn.actor,'crossbow-expert');
    if (!expert || isScripted(expert) || (expert.system.source?.rules ?? (game.settings.get('dnd5e','rulesVersion')==='modern'?'2024':'2014'))!=='2024')
      return {reason:'单手武器装填弹药需要空出另一只手'};
  }
  if (!w.arrow && !usesStock(rule)) return;
  const options=s.ammunitionOptions?.filter(o=>w.arrow ? o.item===w.arrow && specialKind(o.item)===w.kind :
    !specialKind(o.item));
  if (w.arrow && !options?.length) return {reason:'特殊弹药已变动'};
  if (!options?.length) return rule==='required'?{reason:'没有匹配的弹药'}:undefined;
  const available=options.filter(o=>!o.disabled);
  if (!available.length) return {reason:emptyStock};
  const {item,value}=available[0],quantity=item?.system?.quantity;
  if (available.length!==1 || !item || item!==turn.actor.items.get(value) || !plain(item,!!w.arrow) ||
      !w.arrow && item.system.uses?.autoDestroy ||
      !Number.isSafeInteger(quantity) || quantity<1 || typeof item.update!=='function')
    return {manual:true,reason:'特殊弹药或多种库存，请通过角色卡选择弹药'};
  return {item,quantity,kind:w.kind,stamp:[value,w.kind,quantity,item._stats?.modifiedTime].join(':')};
}

// Only the GM's 3D strike spends a round. Native AttackActivity.rollAttack
// owns its own ammunition. Never delete an Item or retry an uncertain write.
export async function spendAmmunition(game,turn,weapon,ammo,check) {
  if (!ammo?.item) return;
  check();
  const live=ammunitionFor(game,turn,weapon);
  if (live?.item!==ammo.item || live.stamp!==ammo.stamp) throw Error('弹药库存已变动');
  const left=ammo.quantity-1;
  const saved=await ammo.item.update({'system.quantity':left});
  check();
  if (saved!==ammo.item || turn.actor.items.get(ammo.item.id)!==saved || saved.system.quantity!==left)
    throw Error('未能确认弹药扣除');
}
