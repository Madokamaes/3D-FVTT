import { weaponChoices } from './combat-loadout.js';
import { feat, featurePool, isScripted, keyOf, levelOf, usableFeature } from './class-features.js';
import { modernRules } from './spell-activity.js';
import { enhancedFocus } from './class-martial.js';
import { dedicatedWeapon } from './class-dedicated-weapon.js';
import { ammunitionFor, loadingCost } from './combat-ammunition.js';

export const unarmedStrike=w=>w?.natural && w.group==='melee' && !w.offhand && (
  w.innate ? w.activity.attack.type.classification==='unarmed' : ['unarmed-strike','unarmed','unarmed-attack'].includes(keyOf(w.item)) ||
  !keyOf(w.item) && ['徒手打击','徒手攻击','徒手打击 Unarmed Strike','Unarmed Strike'].includes(w.item.name));
const fullPool=actor=>featurePool(actor,['ki','monks-focus']);
export function monkWeapon(item,modern) {
  if (item?.type!=='weapon') return false;
  const {type,properties}=item.system;
  return type?.value==='simpleM' && (modern || !properties?.has('two') && !properties?.has('hvy')) ||
    type?.value==='martialM' && (modern?properties?.has('lgt'):type.baseItem==='shortsword') ||
    !modern && dedicatedWeapon(item);
}
export function martialGear(actor,modern) {
  return ![...actor.items.values()].some(i=>i.system.equipped && (i.type==='equipment' &&
    ['light','medium','heavy','shield'].includes(i.system.type?.value) ||
    i.type==='weapon' && i.system.type?.value!=='natural' && !monkWeapon(i,modern)));
}

// A card may store Multiattack as prose only. A GM specifies the attacks
// explicitly. No parsing descriptions, free-form formulas or player counts.
export function seriesChoices(ctx,turn) {
  const {actor}=turn, list=[];
  const monk=feat(actor,'flurry-of-blows') ?? feat(actor,'monks-focus','ki'), martial=feat(actor,'martial-arts');
  const multi=actor.type==='npc' && ctx.game.user.isGM && (feat(actor,'multiattack') ??
    [...actor.items.values()].find(i=>i.type==='feat' && i.system.type?.subtype==='multiattack'));
  if (!monk && !martial && !multi || turn.record?.sequence?.length) return list;
  const choices=weaponChoices(actor).filter(w=>!w.offhand && !w.manual && !w.arrow);
  const unarmed=choices.filter(unarmedStrike);
  for (const [key,item,title] of [['flurry-of-blows',monk,'疾风连击'],['martial-arts',martial,'武艺 · 附赠徒手打击']]) {
    if (!usableFeature(item) || levelOf(actor,'monk')<(key==='flurry-of-blows'?2:1)) continue;
    const modern=modernRules(ctx.game,item), flurry=key==='flurry-of-blows';
    const count=flurry ? modern && enhancedFocus(actor,ctx.game) ? 3 : 2 : 1;
    const wasAttack=turn.action==='attack' && turn.used>0;
    let disabled=turn.bonus ? '附赠动作已用' : !modern && !wasAttack ? '先完成一次攻击' :
      !unarmed.length?'需要角色卡上的徒手打击活动':'';
    if (!disabled && !flurry) {
      const prior=actor.items.get(turn.record?.qualifier);
      if (!martialGear(actor,modern) || !modern && !monkWeapon(prior,modern) && !unarmed.some(w=>w.item===prior))
        disabled='须使用武僧武器或徒手，且未穿甲持盾';
    }
    list.push({key,item,title,disabled,price:'bonus',target:'self',count,choices:unarmed,
      detail:(flurry?'1 气 · ':'')+count+' 次徒手打击，可逐击更换目标'});
  }
  if (usableFeature(multi) && !multi.system.uses?.max && !multi.flags?.dae?.macro?.command &&
    ![...(multi.system.activities?.values?.()??[])].some(a=>isScripted(multi,a) || a.consumption?.targets?.length ||
      a.type!=='utility' || a.effects?.length || a.roll?.formula || a.requiresConcentration || a.getLinkedActivity?.() ||
      a.activation?.condition || (a.activation?.value??1)!==1 || a.activation?.type && a.activation.type!=='action' || a.uses?.max)) {
    list.push({key:'multiattack',title:'多重攻击',item:multi,price:'action',target:'self',choices,
      detail:'GM 按怪物卡指定顺序，每击可以更换目标',disabled:turn.action?'动作已用':!choices.length?'没有可结算的攻击':''});
  }
  return list;
}

// Validate the entire action before reserving it. Several weapons may
// draw from the same stack. The actual strike still pays exactly one shot.
export function seriesBlock(game,turn,choices,keys) {
  if (!Array.isArray(keys) || keys.length<2 || keys.length>8) return '多重攻击顺序无效';
  const demand=new Map(), shadow={actor:turn.actor,record:{loaded:turn.record?.loaded??[]}};
  for (const key of keys) {
    const w=choices.find(c=>c.key===key && !c.offhand && !c.manual && !c.hew && !c.arrow);
    if (!w?.activity || turn.actor.items.get(w.item.id)!==w.item ||
      w.item.system.activities?.get(w.activity?.id)!==w.activity) return '连击装备或活动已变化';
    if (w.group!=='ranged') continue;
    try {
      Object.assign(shadow.record,loadingCost(shadow,w));
      const ammo=ammunitionFor(game,turn,w);
      if (ammo?.reason) return ammo.reason;
      if (!ammo?.item) continue;
      const n=(demand.get(ammo.item)??0)+1;
      if (n>ammo.quantity) return '多重攻击的剩余弹药不足';
      demand.set(ammo.item,n);
    } catch (error) { return error.message || '无法确认多重攻击的装填与弹药'; }
  }
}

export function planSeries(turn,user,action,request,patch,game=globalThis.game) {
  const multi=action.key==='multiattack', keys=request.sequence;
  if (!Array.isArray(keys) || (multi ? !user.isGM || keys.length<2 || keys.length>8 : keys.length!==action.count) ||
    keys.some(k=>!action.choices.some(w=>w.key===k))) throw Error('攻击序列或武器已变化');
  const reason=multi && seriesBlock(game,turn,action.choices,keys);
  if (reason) throw Error(reason);
  patch.sequence=[...keys];
  if (multi) {patch.action='multiattack';patch.routine={item:action.item.id,keys:[...keys]};}
  return action.key==='flurry-of-blows'?fullPool(turn.actor):null;
}
