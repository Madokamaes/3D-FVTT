import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { feat,levelOf,matchesCost,nativeForm } from './class-features.js';
import { isScripted,legacyActive } from './combat-compat.js';

function training(actor,game) {
  if (!actor || levelOf(actor,'monk')<2 || nativeForm(actor) || legacyActive(game) ||
      game?.modules?.get('dae')?.active) return;
  const i=feat(actor,'dedicated-weapon'),s=i?.system;
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  if (!i || (ref?ref!=='Compendium.dnd5e_classpack.extra-ability.Item.zAUzDT6vLeJjvnUT':i.id!=='zAUzDT6vLeJjvnUT') ||
      !i.uuid || i.actor!==actor || actor.items.get(i.id)!==i || i.canUse===false || s.type?.value!=='class' ||
      s.identifier!=='dedicated-weapon' || s.requirements!=='武僧等级 2' || s.source?.custom!=='TCE' ||
      s.source.rules!=='2014' || s.source.revision!==1 || s.activities?.size || i.effects?.size ||
      !matchesCost(i,null,'free',{game}) || i.flags?.dae?.macro?.command || i.flags?.warpgate ||
      i.flags?.['advanced-macros'] || ['itemCondition','effectCondition','reactionCondition','otherCondition']
        .some(k=>i.flags?.['midi-qol']?.[k])) return;
  return i;
}
function eligible(actor,w) {
  const s=w?.system, properties=s?.properties;
  return w?.actor===actor && w.type==='weapon' && w.uuid && actor.items.get(w.id)===w &&
    ['simpleM','martialM','simpleR','martialR'].includes(s.type?.value) &&
    Number.isSafeInteger(s.quantity) && s.quantity>0 && s.prof?.hasProficiency===true &&
    properties?.has && !properties.has('hvy') && !properties.has('spc') && !isScripted(w);
}
export function dedicatedWeapon(w,game=globalThis.game) {
  const actor=w?.actor;
  if (!actor || !eligible(actor,w)) return false;
  const item=training(actor,game), record=item?.flags?.[ID]?.dedicatedWeapon;
  return !!record && record.origin===item.uuid && record.weapon===w.uuid;
}
const escaped=text=>String(text).replace(/[<>&\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
const choose=rows=>globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
  window:{title:'武僧 · 专用武器'},rejectClose:false,
  content:'<p>选择休息后触碰的一件熟练武器。关闭保留原选择。</p><label>武器<select name="weaponIndex">'+
    rows.map((w,n)=>'<option value="'+n+'">'+escaped(w.name)+'</option>').join('')+'</select></label>',
  ok:{label:'设为专用武器',callback:(_,b)=>Number(b.form.elements.weaponIndex.value)}
});

// The native resting client's completion hook is the only selection
// window. No socket action or player-provided item UUID selects a weapon.
export function installDedicatedWeapon({hooks,getContext,warn},select=choose) {
  const done=new WeakSet(), latest=new WeakMap();
  hooks.on('dnd5e.restCompleted',async(actor,result)=>{
    if (!actor?.isOwner || !['short','long'].includes(result?.type) || done.has(result)) return;
    const {game}=getContext(), source=training(actor,game);
    if (!source || !game.user?.active || !game.socket?.connected ||
        !['auto','confirm'].includes(game.settings.get(ID,'basicAttacks'))) return;
    done.add(result);latest.set(source,result);
    const rows=[...actor.items.values()].filter(w=>eligible(actor,w));
    if (!rows.length) return;
    try {
      const pick=await select(rows);
      if (!Number.isInteger(pick)) return;
      const w=rows[pick];
      if (latest.get(source)!==result || getContext().game!==game || !game.socket.connected ||
          !game.user.active || !actor.isOwner || training(actor,game)!==source || !eligible(actor,w)) throw Error();
      await source.update({['flags.'+ID+'.dedicatedWeapon']:{origin:source.uuid,weapon:w.uuid}});
      if (!dedicatedWeapon(w,game)) throw Error();
    } catch {warn('休息后的专用武器未确认，请核对角色卡与熟练项');}
  });
}
