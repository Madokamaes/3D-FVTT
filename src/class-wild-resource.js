import { featKey, levelOf, matchesCost, nativeForm, passive, usableFeature, wildShape, formSlots } from './class-features.js';
import { isScripted, legacyActive } from './combat-compat.js';
import { modernRules } from './spell-activity.js';

const activity='97nZ9X91L0WcMRoJ';
function validTarget(a,item) {
  const targets=a?.consumption?.targets;
  if (!Array.isArray(targets) || targets.length>1) return false;
  const [t]=targets;
  return !t || t.type==='itemUses' && String(t.value)==='1' && (!t.target || t.target===item.id) &&
    !t.optional && !t.scaling?.mode && !t.scaling?.formula && !t.combatOnly;
}
const wild='OskQEW6LVtTAJKVm', shape='pORTgCToV9NLPWo1';
export function identity(i,source,id) {
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return ref?ref==='Compendium.'+source+'.Item.'+id:i?.id===id;
}
export function legacyShapeFeature(actor,i,companion) {
  const s=i?.system, flags=i?.flags, a=s?.activities?.get(companion?'dnd5eactivity000':'97nZ9X91L0WcMRoJ');
  if (!a || !identity(i,companion?'dnd5e_classpack.extra-ability':'dnd5e_classpack.class-abilityphb',companion?wild:shape) ||
      i.actor!==actor || i.dependentOrigin?.active===false || !i.uuid || i.type!=='feat' || i.canUse===false || actor.items.get(i.id)!==i ||
      i.effects?.size || s.type?.value!=='class' || s.requirements!=='德鲁伊等级 2' || s.activities.size!==1 ||
      s.source?.rules!=='2014' || s.source.revision!==1 || s.source.custom!==(companion?'TCE':'PHB pg. 66') ||
      isScripted(i,a) || flags?.dae?.macro?.command || flags?.warpgate || flags?.['advanced-macros'] ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>flags?.['midi-qol']?.[k]) ||
      a.item!==i || a.actor!==actor || a.visible===false || a.canUse===false || a.isRider || a.dependentOrigin ||
      a.getLinkedActivity?.() || a.uses?.max || a.uses?.autoDestroy || a.requiresConcentration ||
      a.activation?.type!=='action' || (a.activation.value??1)!==1 || a.activation.condition || a.effects?.length ||
      !validTarget(a,i) || companion && a.consumption.targets.length || a.consumption?.scaling?.allowed || a.requiresSpellSlot ||
      a.range?.value || a.duration?.value || a.target?.affects?.type || a.target?.template?.type || a.roll?.formula)
    return false;
  if (companion) return s.identifier==='-wild-companion' && !s.uses?.max && a.type==='utility' &&
    !a.range?.units && !a.duration?.units && matchesCost(i,null,'action');
  return !s.uses?.autoDestroy && !s.identifier && a.type==='transform' && a.transform?.preset==='wildshape' &&
    !a.transform.customize && a.transform.identifier==='druid' && a.range?.units==='self' &&
    a.duration?.units==='inst' && s.uses?.recovery?.length===1 && s.uses.recovery[0].period==='sr' &&
    s.uses.recovery[0].type==='recoverAll' && !s.uses.recovery[0].formula;
}

// The legacy Circle of the Moon heal points at the *compendium* Wild
// Shape rather than a spell slot. Accept that exact, unmodified activity
// only. The normal technique spends the chosen slot and rolls level d8.
export function legacyMoonHeal(game,actor,i) {
  const s=i?.system,a=s?.activities?.get('dnd5eactivity000'),h=a?.healing;
  const targets=a?.consumption?.targets, t=targets?.[0];
  if (!a || legacyActive(game) || game.modules?.get('dae')?.active ||
    !identity(i,'dnd5e_classpack.class-abilityphb','ubKkZCuWMutmjDEC') || !usableFeature(i,game) ||
    !legacyShapeFeature(actor,wildShape(actor),false) || !formSlots(actor)) return false;
  return i.actor===actor && actor.items.get(i.id)===i && i.dependentOrigin?.active!==false &&
    i.canUse!==false && !i.effects?.size && !s.identifier && s.type?.value==='class' &&
    s.source?.rules==='2014' && s.source.revision===1 && s.source.custom==='PHB pg. 66' &&
    s.requirements==='月亮结社等级 2' && s.uses?.max===2 && !s.uses.spent && !s.uses.recovery?.length &&
    !i.flags?.dae?.macro?.command && !i.flags?.warpgate && !i.flags?.['advanced-macros'] &&
    !['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>i.flags?.['midi-qol']?.[k]) &&
    s.activities.size===1 && a.type==='heal' && a.item===i && a.actor===actor && !a.getLinkedActivity?.() &&
    !a.uses?.max && !a.requiresConcentration && a.activation?.type==='bonus' && (a.activation.value??1)===1 &&
    !a.effects?.length && a.range?.units==='self' && a.duration?.units==='inst' &&
    a.target?.affects?.type==='self' && !a.target.template?.type && !a.consumption?.scaling?.allowed &&
    targets?.length===1 && t?.type==='itemUses' && String(t.value)==='1' && !t.optional &&
    !t.scaling?.mode && !t.scaling?.formula && !t.combatOnly &&
    t.target==='Compendium.dnd5e_classpack.class-abilityphb.Item.'+shape &&
    h?.number===1 && h.denomination===8 && !h.bonus && !h.custom?.enabled &&
    h.scaling?.mode==='whole' && !h.scaling.formula && h.types?.size===1 && h.types.has('healing');
}

const stale=()=>{throw Error('荒野形态次数或原卡已变化，请核对原生活动');};
export function oldArchdruid(game,actor) {
  const arch=levelOf(actor,'druid')===20 && passive(actor,'archdruid');
  return !!arch && arch.dependentOrigin?.active!==false && !modernRules(game,arch) && matchesCost(arch,null,'free',{game});
}
export function oldShapePool(game,actor) {
  if (!actor?.isOwner || nativeForm(actor) || levelOf(actor,'druid')<2 || legacyActive(game) ||
      game.modules?.get('dae')?.active) return;
  const list=[...actor.items.values()].filter(i=>featKey(i)==='wild-shape');
  const [item]=list;
  if (list.length!==1 || !legacyShapeFeature(actor,item,false) || !usableFeature(item,game)) return;
  const a=item.system.activities.get(activity), uses=item.system.uses;
  if (![1,2].includes(uses.max) || !Number.isSafeInteger(uses.spent) || uses.spent<0 || uses.spent>uses.max ||
      uses.value!==uses.max-uses.spent) return;
  return {item,a,before:2-uses.spent,spent:uses.spent,max:uses.max,
    declared:!!a.consumption.targets.length,unlimited:oldArchdruid(game,actor)};
}
function update(pool) {
  const patch={};
  if (pool.max===1) patch['system.uses.max']=2;
  if (!pool.declared) patch['system.activities.'+activity+'.consumption.targets']=[
    {type:'itemUses',target:'',value:'1',scaling:{mode:'',formula:''}}
  ];
  if (!pool.unlimited) {
    if (pool.before<1) throw Error('荒野形态次数已用完，请先完成短休或长休');
    patch['system.uses.spent']=pool.spent+1;
  }
  return patch;
}
function readback(game,actor,pool) {
  const fresh=oldShapePool(game,actor);
  if (!fresh || fresh.item!==pool.item || fresh.max!==2 || !fresh.declared ||
      fresh.spent!==pool.spent+Number(!pool.unlimited)) stale();
}
export async function payCompanion(game,actor,pool,guard) {
  guard();
  const fresh=oldShapePool(game,actor);
  if (!fresh || fresh.item!==pool.item || fresh.spent!==pool.spent || fresh.unlimited!==pool.unlimited) stale();
  const patch=update(fresh);
  if (Object.keys(patch).length) await fresh.item.update(patch);
  guard();
  readback(game,actor,fresh);
}

// dnd5e 5.2.5 calls this hook after preparing consumption and before writing
// any documents. Add one embedded Item update to that transaction only.
// Preview, cancellation and a later veto must never spend or repair a card.
export function installOldShape({hooks,getContext,warn},enabled) {
  const pending=new WeakMap();
  hooks.on('dnd5e.activityConsumption',(a,c,message,updates)=>{
    const {game}=getContext(), actor=a?.actor;
    if (a?.id!==activity || a.type!=='transform' || !enabled(game) || c?.cause ||
      !c?.consume || game.combat.combatant?.actor!==actor) return;
    const pool=oldShapePool(game,actor);
    if (!pool || pool.item.id!==a.item?.id || a.transform?.preset!=='wildshape' || a.transform.customize ||
      !validTarget(a,pool.item) || pool.declared!==!!a.consumption.targets.length) return;
    try {
      if (!Array.isArray(updates?.item) || updates.delete?.includes(pool.item.id)) stale();
      const rows=updates.item.filter(row=>row._id===pool.item.id), [row]=rows;
      const expected=update(pool);
      if (row) {
        const n=row['system.uses.spent']??row.system?.uses?.spent;
        if (rows.length!==1 || pool.unlimited || n!==pool.spent+1 || row['system.uses.max']!=null ||
          row.system?.uses?.max!=null || row.system?.activities ||
          Object.keys(row).some(k=>k.startsWith('system.activities.'))) stale();
        delete expected['system.uses.spent'];
        Object.assign(row,expected);
      } else if (Object.keys(expected).length) updates.item.push({_id:pool.item.id,...expected});
      pending.set(c,{pool,actor});
    } catch (error) {warn(error.message);return false;}
  });
  hooks.on('dnd5e.postActivityConsumption',(a,c,message)=>{
    const r=pending.get(c);
    if (!r) return;
    pending.delete(c);
    try {
      readback(getContext().game,r.actor,r.pool);
      // ActorDeltasField also records a max correction as a refundable
      // gain. A native refund should undo the cost, never the card repair.
      if (r.pool.max===1) {
        const use=message?.data?.flags?.dnd5e?.use, rows=use?.consumed?.item, id=r.pool.item.id;
        if (!Array.isArray(rows?.[id])) return;
        const index=rows[id].findIndex(d=>d?.keyPath==='system.uses.max' && d.delta===1);
        if (index<0) return;
        rows[id].splice(index,1);
        if (!rows[id].length) delete rows[id];
        if (!Object.keys(rows).length) delete use.consumed.item;
        if (!Object.keys(use.consumed).length) delete use.consumed;
      }
    }
    catch {warn('荒野形态已提交，但未确认次数。请 GM 核对角色卡和动作，勿重复使用。');}
  });
}
