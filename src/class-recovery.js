import { clearWard } from './class-abjuration.js';
import { rollPortent } from './class-portent.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feat, featKey, featurePool, levelOf, matchesCost, nativeForm, spendPool, usableFeature } from './class-features.js';
import { modernRules, spatialActivities } from './spell-activity.js';
import { storeAfterRest } from './class-storage.js';
import { restBindings } from './class-bindings.js';
import { restIntervention } from './class-intervention.js';
import { restOverchannel } from './class-overchannel.js';
import { restChain } from './class-invocations.js';
import { recoverSuperiority } from './class-battle-master.js';
import { installSongRest } from './class-song-rest.js';
import { installRestFeatures } from './class-rest-features.js';

const enabled=(game,actor)=>actor?.isOwner && !nativeForm(actor) && game.user?.active && game.socket?.connected &&
  !game.paused && game.system?.id==='dnd5e' && ['auto','confirm'].includes(game.settings.get(ID,'basicAttacks')) &&
  game.settings.get(ID,'nativeEconomy')!==false;
function restorable(actor,key,updates) {
  const items=[...actor.items.values()].filter(i=>featKey(i)===key && i.system.uses?.max);
  const item=items.length===1 && items[0], u=item?.system?.uses;
  if (item && usableFeature(item) && item.dependentOrigin?.active!==false && !updates?.some(v=>v._id===item.id) &&
    Number.isSafeInteger(u.spent) && u.spent>0 && Number.isSafeInteger(u.value) && u.value>=0 &&
    u.max===u.spent+u.value) return item;
}

// dnd5e 5.2.5 invokes this once on the rolling client, including bulk
// initiative. Extend its pending update only when it did not handle the pool.
function initiativeRecovery(game,combatant,periods,results) {
  const actor=combatant?.actor;
  if (!periods?.includes('initiative') || !enabled(game,actor) || !combatant.isOwner ||
    combatant.parent!==game.combat || combatant.isDefeated || !Number.isFinite(combatant.initiative) ||
    !Array.isArray(results?.item)) return;
  function topUp(key,cls,oldLevel,newLevel,resource,amount,empty=false) {
    const feature=feat(actor,key);
    const exchange=key==='archdruid' && feature?.system.uses?.max===1 && !feature.system.activities?.size;
    if (!feature || !matchesCost(feature,exchange?{item:feature,cost:1}:null,'free') || feature.dependentOrigin?.active===false) return;
    const modern=modernRules(game,feature), threshold=modern?newLevel:oldLevel;
    if (!threshold || levelOf(actor,cls)<threshold) return;
    const item=restorable(actor,resource,results.item);
    if (!item || results.delete?.includes(item.id) || item.system.uses.recovery?.some(r=>r.period==='initiative')) return;
    if (key==='archdruid' && !modernRules(game,item)) return;
    const {value,max}=item.system.uses;
    const target=Math.min(max,typeof amount==='number'?amount:amount[Number(modern)]);
    if (value>=target || value && (empty || !modern)) return;
    results.item.push({_id:item.id,system:{uses:{spent:max-target}}});
  }
  topUp('superior-inspiration','bard',20,18,'bardic-inspiration',[1,2]);
  topUp('archdruid','druid',0,20,'wild-shape',1,true);
  topUp('perfect-self','monk',20,0,'ki',4,true);
  topUp('perfect-focus','monk',0,15,'monks-focus',4);
  recoverSuperiority(actor,game,results);
}

async function restoreInspiration(actor,result,game,allowed) {
  const font=feat(actor,'font-of-inspiration');
  if (!font || levelOf(actor,'bard')<5 || font.dependentOrigin?.active===false ||
    !matchesCost(font,null,'free',{game})) return;
  const item=restorable(actor,'bardic-inspiration',result.updateItems);
  if (!item || item.system.uses.recovery?.some(r=>r.period==='sr') || !allowed()) return;
  const max=item.system.uses.max;
  await item.update({'system.uses.spent':0});
  if (actor.items.get(item.id)!==item || item.system.uses.spent!==0 || item.system.uses.value!==max)
    throw Error('未确认激励之源恢复，请核对角色卡');
}
async function restoreSorcery(actor,result,game,allowed) {
  const item=feat(actor,'sorcerous-restoration'), level=levelOf(actor,'sorcerer');
  if (!item || !allowed()) return;
  const modern=modernRules(game,item);
  if (level<(modern?5:20)) return;
  const points=restorable(actor,'font-of-magic',result.updateItems);
  if (!points || points.system.uses.recovery?.some(r=>r.period==='sr')) return;
  let pool;
  if (modern) {
    try {pool=featurePool(actor,[],1,item);} catch {return;}
  }
  if (!matchesCost(item,pool,'free')) return;
  const {spent,max}=points.system.uses, n=Math.min(spent,modern?Math.floor(level/2):4);
  if (modern && !await globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'短休 · 术法复苏'},content:'<p>消耗一次术法复苏，恢复 '+n+' 点术法点？</p>',
    rejectClose:false,defaultYes:false,yes:{label:'恢复'},no:{label:'保留次数'}
  })) return;
  const check=()=>{
    if (!allowed() || levelOf(actor,'sorcerer')!==level || actor.items.get(item.id)!==item ||
      restorable(actor,'font-of-magic')!==points || points.system.uses.spent!==spent ||
      points.system.uses.max!==max) throw Error('术法点或角色已变化，请核对恢复记录');
  };
  if (pool) await spendPool(actor,pool,check);
  check();await points.update({'system.uses.spent':spent-n});
  if (actor.items.get(points.id)?.system.uses?.value!==max-spent+n) throw Error('未确认术法点恢复');
  globalThis.ui?.notifications?.info('术法复苏 · 恢复 '+n+' 点术法点');
}

const sources=[['wizard','arcane-recovery','奥术回想'],['druid','natural-recovery','自然恢复']];
function recoveryOptions(actor,limit) {
  const choices=[];
  for (let level=1; level<=Math.min(limit,5); level++) {
    const name='spell'+level, slot=actor.system.spells?.[name];
    if (!Number.isInteger(slot?.value) || !Number.isInteger(slot?.max) || slot.value<0 || slot.max<=slot.value) continue;
    choices.push({name,level,before:slot.value,max:slot.max,count:Math.min(slot.max-slot.value,Math.floor(limit/level))});
  }
  return choices;
}
async function chooseSlots(title,limit,choices) {
  let inputs=[];
  const ok=await globalThis.foundry.applications.api.DialogV2.confirm({
    window:{title:'短休 · '+title},rejectClose:false,defaultYes:false,
    content:'<div class="fvtt3d-recovery"></div><p></p>',yes:{label:'恢复所选法术位'},no:{label:'保留次数'},
    render:(_,dialog)=>{
      const root=dialog.element.querySelector('.fvtt3d-recovery'), doc=root.ownerDocument;
      root.replaceChildren();
      const total=()=>inputs.reduce((n,el,i)=>n+choices[i].level*Number(el.value),0);
      const refresh=()=>{
        const used=total();
        root.nextElementSibling.textContent='已选 '+used+' / '+limit+' 环 · 确认将消耗一次'+title;
        inputs.forEach((input,i)=>{
          for (const opt of input.options)
            opt.disabled=used+choices[i].level*(Number(opt.value)-Number(input.value))>limit;
        });
      };
      inputs=choices.map(({level,count,before,max})=>{
        const label=doc.createElement('label'), select=doc.createElement('select');
        for (let n=0;n<=count;n++) {
          const option=doc.createElement('option');
          option.value=String(n);option.textContent='+'+n;select.append(option);
        }
        label.append(level+' 环 · 剩余 '+before+'/'+max+'　',select);
        select.onchange=refresh;root.append(label);return select;
      });
      refresh();
    }
  });
  if (ok) return inputs.map(el=>Number(el.value));
}

// restCompleted runs on the initiating client, after both rest updates have
// finished. No synthetic rest, global Actor lookup, or second GM prompt.
export function installRecovery(env,choose=chooseSlots) {
  const busy=new WeakSet(), seen=new WeakSet();
  const songRest=installSongRest(env,enabled);
  const meditate=installRestFeatures(env,enabled);
  env.hooks.on('dnd5e.combatRecovery',(combatant,periods,results)=>
    initiativeRecovery(env.getContext().game,combatant,periods,results));
  env.hooks.on('dnd5e.restCompleted',async(actor,result,config)=>{
    if (!['long','short'].includes(result?.type) || !actor?.isOwner || busy.has(actor) || seen.has(result)) return;
    const {game}=env.getContext();
    const allowed=()=>enabled(game,actor);
    if (!allowed()) return;
    seen.add(result);busy.add(actor);
    try {
      await restBindings(game,actor,result,allowed);
      await meditate(actor,result,config);
      if (result.type==='long') {
        await clearWard(actor,allowed);
        await rollPortent(env.getContext(),actor,allowed);
        await restIntervention(game,actor,allowed);
        await restOverchannel(actor,allowed);
        await restChain(actor,allowed);
        return await storeAfterRest(actor,spatialActivities(actor),allowed);
      }
      await restoreInspiration(actor,result,game,allowed);
      await restoreSorcery(actor,result,game,allowed);
      await songRest(actor,result,config);
      for (const [cls,key,title] of sources) {
        const level=levelOf(actor,cls), limit=Math.ceil(level/2), item=feat(actor,key);
        if (!item || !level || !allowed() || cls==='druid' && level<(modernRules(game,item)?6:2)) continue;
        let pool;
        try {pool=featurePool(actor,[],1,item);} catch {continue;}
        if (!matchesCost(item,pool,'free',{game})) continue;
        const choices=recoveryOptions(actor,limit);
        if (!choices.length) continue;
        const counts=await choose(title,limit,choices);
        if (!counts) continue;
        if (counts.length!==choices.length || counts.some((n,i)=>!Number.isInteger(n)||n<0||n>choices[i].count) ||
          counts.reduce((n,v,i)=>n+v*choices[i].level,0)>limit) throw Error('所选环位超出可恢复额度');
        const updates={};
        for (const [i,c] of choices.entries()) if (counts[i]) updates['system.spells.'+c.name+'.value']=c.before+counts[i];
        if (!Object.keys(updates).length) continue;
        const check=()=>{
          if (!allowed() || levelOf(actor,cls)!==level || actor.items.get(item.id)!==item || !matchesCost(item,pool,'free',{game}) ||
            !choices.every(c=>actor.system.spells[c.name]?.value===c.before && actor.system.spells[c.name]?.max===c.max))
            throw Error('角色资源已变化，请核对恢复次数与法术位');
        };
        await spendPool(actor,pool,check);
        check();await actor.update(updates);
        if (choices.some((c,i)=>actor.system.spells[c.name]?.value!==c.before+counts[i])) throw Error('未确认法术位恢复，请核对角色卡');
        globalThis.ui?.notifications?.info(title+' · '+choices.flatMap((c,i)=>counts[i]?[c.level+' 环 +'+counts[i]]:[]).join('，'));
      }
    } catch (e) {env.warn(e.message);} finally {busy.delete(actor);}
  });
}
