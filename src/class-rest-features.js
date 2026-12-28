import { legacyActive } from './combat-compat.js';
import { featKey, levelOf, matchesCost, usableFeature } from './class-features.js';

export const standaloneRest=game=>!legacyActive(game) && !['dae','rest-recovery'].some(k=>game.modules?.get(k)?.active);

export function restFeature(game,item,id,book,requirement,pack='class-abilityphb') {
  const ref=item._stats?.compendiumSource??item._source?._stats?.compendiumSource;
  if (ref?ref!=='Compendium.dnd5e_classpack.'+pack+'.Item.'+id:item.id!==id) return false;
  const {system:s,flags:f}=item;
  return item.uuid && item.actor?.items?.get(item.id)===item && item.type==='feat' && item.canUse!==false &&
    !item.dependentOrigin && s.requirements===requirement && s.type?.value==='class' && !item.effects?.size &&
    s.source?.rules==='2014' && s.source.custom===book && s.source.revision===1 &&
    !f?.dae?.macro?.command && !f?.warpgate && !f?.['advanced-macros'] &&
    !['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k]) &&
    usableFeature(item,game);
}

const id='2N9lOBZ0UerzDM55';
function missingRecovery(game,actor,result) {
  const level=levelOf(actor,'monk');
  if (level<2 || !standaloneRest(game)) return;
  const pools=[...actor.items.values()].filter(i=>['ki','monks-focus'].includes(featKey(i)));
  if (pools.length!==1) return;
  const [item]=pools, s=item.system, u=s.uses, raw=item._source?.system?.uses;
  if (item.actor!==actor || !restFeature(game,item,id,'PHB pg. 78','武僧等级 2') ||
      s.identifier || s.activities?.size ||
      raw && (raw.max!=='@classes.monk.levels' || raw.recovery?.length) ||
      u?.recovery?.length!==0 || u.max!==level || !Number.isInteger(u.spent) || u.spent<1 ||
      u.spent>level || u.value!==level-u.spent ||
      result && (!Array.isArray(result.updateItems) || result.updateItems.some(change=>change._id===item.id) ||
        result.deleteItems?.includes(item.id))) return;
  return item;
}

function tireless(game,actor) {
  if (levelOf(actor,'ranger')<10 || !standaloneRest(game)) return;
  const items=[...actor.items.values()].filter(i=>featKey(i)==='tireless');
  if (items.length!==1) return;
  const [item]=items, s=item.system, u=s.uses, a=s.activities?.get('dnd5eactivity000'), h=a?.healing;
  if (item.actor===actor && restFeature(game,item,'xFXT58CpzavsEswS','TCE','游侠等级 10','extra-ability') &&
      s.identifier==='-tireless' && u?.max===actor.system.attributes.prof && Number.isSafeInteger(u?.max) &&
      (!item._source || item._source.system?.uses?.max==='@prof') &&
      u.recovery?.length===1 && u.recovery[0].period==='lr' && u.recovery[0].type==='recoverAll' &&
      s.activities?.size===1 && a?.item===item && a.actor===actor && a.type==='heal' && a.activation?.type==='action' &&
      !a.activation.condition && !a.effects?.length && !a.getLinkedActivity?.() &&
      a.range?.units==='self' && a.target?.affects?.type==='self' && !a.target.template?.type &&
      h?.custom?.enabled && h.custom.formula==='max(1d8+@abilities.wis.mod,1)' &&
      !h.number && !h.denomination && !h.bonus && [...(h.types??[])].join()==='temphp' &&
      a.consumption?.targets?.length===1 && !a.consumption.scaling?.allowed &&
      matchesCost(item,{item,cost:1},'action',{game})) return item;
}

// Attach to the original rest update. Respect any existing delta (including
// flattened updates) and temporary exhaustion.
function recoverTireless(game,actor,result,config,record) {
  const n=record.level, patch=result.updateData;
  if (record.item!==tireless(game,actor) || config.exhaustionDelta || result.deleteItems?.includes(record.item.id) ||
      result.updateItems?.some(row=>row._id===record.item.id) ||
      result.type!=='short' || result.deltas?.exhaustion!=null || result.exhaustionDelta!=null ||
      !patch || Object.hasOwn(patch,'system.attributes.exhaustion') || patch.system?.attributes?.exhaustion!=null ||
      patch.system?.['attributes.exhaustion']!=null || patch['system.attributes']?.exhaustion!=null ||
      result.clone?.system?.attributes?.exhaustion!==n || actor.system.attributes.exhaustion!==n ||
      actor.statuses.has('dead') || actor.system.traits?.ci?.value?.has('exhaustion') ||
      ['dehydrated','malnourished'].some(k=>actor.statuses.has(k) || actor.hasConditionEffect?.(k) || result.clone.hasConditionEffect?.(k)) ||
      [...(actor.appliedEffects??actor.effects.values())].some(e=>!e.disabled && !e.isSuppressed &&
        e.changes?.some(c=>c.key==='system.attributes.exhaustion'))) return;
  patch['system.attributes.exhaustion']=n-1;
}

// The old PHB entry has an empty recovery list. A short rest alone does
// not establish 30 minutes of meditation (e.g. Catnap). Require the same
// rest result before and after its native writes, then ask the owner.
export function installRestFeatures({hooks,getContext,warn},enabled) {
  const pending=new WeakMap(), started=new WeakMap();
  const clear=a=>{pending.delete(a);started.delete(a);};
  function begin(actor,config) {
    clear(actor);
    const {game}=getContext(),level=actor?.system?.attributes?.exhaustion;
    if (!['short','long'].includes(config?.type) || !enabled(game,actor) || !standaloneRest(game)) return;
    const item=config.type==='short' && Number.isSafeInteger(level) && level>0 && level<6 && tireless(game,actor);
    const ki=missingRecovery(game,actor);
    if (item || ki) started.set(actor,{item,level,ki,spent:ki?.system.uses.spent,config,type:config.type,game,user:game.user});
  }
  hooks.on('dnd5e.preShortRest',begin);
  hooks.on('dnd5e.preLongRest',begin);
  hooks.on('dnd5e.preRestCompleted',(actor,result,config)=>{
    const record=started.get(actor);
    clear(actor);
    const {game}=getContext();
    if (!record || record.config!==config || record.game!==game || record.user!==game.user ||
        result?.type!==record.type || result.type!==config.type || !enabled(game,actor)) return;
    if (record.item) recoverTireless(game,actor,result,config,record);
    if (!record.ki || !Number.isFinite(config.duration) || config.duration<30) return;
    const item=missingRecovery(game,actor,result);
    if (record.ki!==item || record.spent!==item.system.uses.spent) return;
    pending.set(actor,{game,user:game.user,result,config,item,spent:item.system.uses.spent,
      max:item.system.uses.max,type:result.type,duration:config.duration});
  });
  return async (actor,result,config)=>{
    const p=pending.get(actor);
    if (!p || p.result!==result || p.config!==config || p.offered) return;
    p.offered=true;
    const {item,spent,max,game}=p;
    const current=()=>pending.get(actor)===p && result.type===p.type && config.type===p.type &&
      config.duration===p.duration && getContext().game===game && game.user===p.user && enabled(game,actor) &&
      missingRecovery(game,actor,result)===item && item.system.uses.spent===spent && item.system.uses.max===max;
    try {
      if (!current()) return;
      const name=String(actor.name).replace(/[<>&"@\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
      const yes=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
        window:{title:'武僧 · 冥想恢复'},defaultYes:false,rejectClose:false,
        content:'<p>'+name+' 在本次'+(p.type==='short'?'短休':'长休')+'中完成了至少 30 分钟冥想吗？确认后恢复已消耗的 '+spent+' 点气。</p>',
        yes:{label:'已冥想，恢复气'},no:{label:'不恢复'}
      });
      if (yes!==true) return;
      if (!current()) throw Error();
      await item.update({'system.uses.spent':0});
      if (actor.items.get(item.id)!==item || item.system.uses.spent!==0 || item.system.uses.value!==max) throw Error();
      globalThis.ui?.notifications?.info?.('冥想完成 · 恢复 '+spent+' 点气');
    } catch {warn('冥想或气的恢复未确认，请核对角色卡');}
    finally {if (pending.get(actor)===p) clear(actor);}
  };
}
