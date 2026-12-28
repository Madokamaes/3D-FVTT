import { gameRules } from './combat-rulings.js';
import { addDamageRoll } from './abilities/effects.js';
import { ATTACK_MODULE as ID, weaponChoices } from './combat-loadout.js';
import { activeGM, combatantFor } from './combat-resources.js';
import { incapacitated } from './basic-attack-rules.js';
import { grantTrait, trait, traitsOf } from './class-features.js';
import { damageInk } from './combat-impact.js';
import { isScripted } from './combat-compat.js';
import { supported } from './class-smite-cards.js';
import { enchantments, weaponElements } from './class-weapon-enchant-card.js';

const issued=new WeakMap();
const stale=()=>{throw Error('附魔的来源、专注或选定的非魔法武器已改变');};
const title=(rank,element)=>rank===0?'神圣武器 · 命中追加 2d8 光耀':element?'元素武器 · 命中 +'+rank+'，'+rank+'d4 '+damageInk[element][0]:
  '魔化武器 · 命中与伤害 +'+rank;
const rankFor=(level,energy)=>Math.min(3,Math.floor((level-Number(energy))/2));
const weaponKey=s=>JSON.stringify([s.identifier,s.type?.value,s.type?.baseItem,[...s.activities.keys()].sort()]);
function ordinary(actor,item,holy=false) {
  const s=item?.system;
  if (item?.type!=='weapon' || actor.items.get(item.id)!==item || item.actor!==actor ||
      !['simpleM','simpleR','martialM','martialR'].includes(s.type?.value) ||
      !s.equipped || s.container || s.quantity!==1 || s.identified===false || s.attunement || s.attuned ||
      !holy && (s.magicalBonus || s.properties?.has('mgc')) || s.properties?.has('pact') ||
      item.flags?.dnd5e?.pactWeapon || item.flags?.[ID]?.pactWeapon || item.effects?.size || isScripted(item)) return false;
  const raw=item._source?.system;
  return !raw || raw.equipped && raw.quantity===1 && (holy || !raw.magicalBonus) &&
    ![...raw.properties??[]].some(p=>!holy && p==='mgc' || p==='pact') && !item._source.effects?.length;
}

function candidates(ctx,turn,spell,entry) {
  const {token,actor}=entry;
  if (!activeGM(ctx.game) || !supported(ctx) || !enchantments.has(spell.id) ||
      spell.item.actor!==turn.actor || !combatantFor(ctx,token) || token.document.actor!==actor ||
      turn.combat.turns.filter(c=>c.actor===actor).length!==1 ||
      token.document.disposition!==turn.source.document.disposition || !(actor.system.attributes.hp.value>0) ||
      token.document.hidden || token.document.isSecret || token.document.disposition===-2) return [];
  const occupied=new Set(traitsOf(actor).map(trait).filter(t=>enchantments.has(t.key)).map(t=>t.weapon));
  return [...new Set(weaponChoices(actor).filter(w=>!w.manual && !w.natural && !occupied.has(w.item.id) &&
    ordinary(actor,w.item,spell.id==='holy-weapon') && (!spell.activity.canEnchant || spell.activity.canEnchant(w.item)===true)).map(w=>w.item))];
}

// The GM may see an ally's inventory. The casting player sends neither
// another actor's weapon ID nor a client-selected bonus.
const escape=s=>String(s).replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
export async function chooseEnchant(ctx,turn,spell,entry,user) {
  const choices=candidates(ctx,turn,spell,entry).map(item=>({item,version:item._stats?.modifiedTime}));
  if (!choices.length) throw Error('请选自己或同阵营参战者已装备的单件'+(spell.id==='holy-weapon'?'':'非魔法')+'武器，已附魔、隐藏或特殊武器请 GM 核对');
  if (gameRules(ctx) || choices.length===1 && (user.isGM || turn.source===entry.token)) return choices[0];
  const index=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'GM 核对附魔武器'},
    content:'<p>'+escape(entry.token.document.name)+' · '+title(spell.id==='holy-weapon'?0:rankFor(spell.cost.level,!!spell.element),spell.element)+
      '</p><p>请确认持有者同意。关闭或取消不消耗动作与环位。</p><select name="weapon"><option value="">请选择装备</option>'+
      choices.map(({item},i)=>'<option value="'+i+'">'+escape(item.name)+' · '+escape(item.id.slice(-5))+'</option>').join('')+'</select>',
    rejectClose:false,ok:{label:'确认附魔',callback:(_,button)=>button.form.elements.weapon.value}
  });
  if (typeof index!=='string' || !/^\d+$/.test(index) || !choices[Number(index)]) throw Error('未确认附魔武器，未施法');
  return choices[Number(index)];
}

export function verifyEnchant(ctx,cast) {
  const {turn,spell,plan,enchant}=cast, entry=plan.targets[0];
  if (plan.targets.length!==1 || !enchant || enchant.item._stats?.modifiedTime!==enchant.version ||
      !candidates(ctx,turn,spell,entry).includes(enchant.item)) stale();
}

export async function grantEnchant(ctx,cast,entry,check) {
  check();
  verifyEnchant(ctx,cast);
  const {turn,spell,id,focus,enchant}=cast, {actor,token}=entry, {item,element}=spell;
  const holy=spell.id==='holy-weapon', rank=holy?0:rankFor(spell.cost.level,spell.id==='elemental-weapon');
  if (!id || !focus || !spell.enchant || spell.id==='elemental-weapon' && !weaponElements.includes(element) ||
      spell.id!=='elemental-weapon' && element || !holy && ![1,2,3].includes(rank) || !turn.actor.concentration?.effects?.has(focus) ||
      focus.origin!==item.uuid || focus.flags?.[ID]?.concentration?.cast!==id) stale();
  const data={cast:id,target:token.id,weapon:enchant.item.id,rank,element:element??null};
  const e=await grantTrait(turn,actor,spell.id,title(rank,element),{item,focus,rounds:spell.when.rounds,data},check);
  issued.set(e,{gm:ctx.game.user,combat:turn.combat,scene:turn.scene,source:turn.source,caster:turn.current,
    recipient:token,actor,holder:combatantFor(ctx,token),item,version:item._stats?.modifiedTime,key:weaponKey(enchant.item.system),
    focus,revision:focus._stats?.modifiedTime,weapon:enchant.item,rank,element:data.element,cast:id,
    effectRevision:e._stats?.modifiedTime});
  const live=weaponEnchant(ctx,{combat:turn.combat,actor,source:token},enchant.item);
  if (live?.effect!==e) stale();
  return live.title+' · 仅限所选武器';
}

// A visible technique can inform the owner's preview. Only the originating
// GM can apply the modifier, and only to the very same embedded Item.
export function weaponEnchant(ctx,turn,weapon) {
  if (weapon?.type!=='weapon') return;
  const {source,actor,combat:c}=turn;
  const list=traitsOf(actor).filter(e=>enchantments.has(trait(e).key) && trait(e).weapon===weapon.id);
  if (list.length!==1 || !c?.started || !ordinary(actor,weapon,trait(list[0]).key==='holy-weapon') || !supported(ctx)) return;
  const e=list[0], m=trait(e), {rank,element}=m;
  if (m.target!==source.id || m.combat!==c.id || e.transfer || e.changes?.length || e.statuses?.size ||
      (m.key==='holy-weapon'?rank!==0:![1,2,3].includes(rank)) || (m.key==='elemental-weapon'?!weaponElements.includes(element):element!==null)) return;
  if (ctx.game.user.isGM) {
    const r=issued.get(e);
    if (!r || !activeGM(ctx.game) || ctx.game.user!==r.gm || ctx.game.combat!==r.combat || c!==r.combat ||
        ctx.canvas.scene!==r.scene || ctx.canvas.tokens.get(source.id)!==r.recipient || source!==r.recipient ||
        source.document.actor!==actor || r.actor!==actor || r.holder!==combatantFor(ctx,source) ||
        e.parent!==actor || actor.effects.get(e.id)!==e || e._stats?.modifiedTime!==r.effectRevision ||
        r.weapon!==weapon || r.key!==weaponKey(weapon.system) || r.rank!==rank || r.element!==element || r.cast!==m.cast ||
        ctx.canvas.tokens.get(m.source)!==r.source || r.caster!==combatantFor(ctx,r.source) || r.caster.defeated ||
        !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')) ||
        ctx.game.settings.get('dnd5e','disableConcentration')) return;
    const {focus,item}=r, holder=r.source.document.actor, info=focus.flags?.[ID]?.concentration;
    const index=c.turns.indexOf(r.caster);
    if (holder!==item.actor || holder?.items.get(item.id)!==item || item.system.identifier!==m.key ||
        item._stats?.modifiedTime!==r.version || !(holder.system.attributes.hp.value>0) || incapacitated(holder.statuses) ||
        holder.effects.get(focus.id)!==focus || !holder.concentration?.effects?.has(focus) || focus.disabled ||
        focus.isSuppressed || focus.changes?.length || focus.origin!==item.uuid || focus.id!==m.focus ||
        e.origin!==focus.uuid || e.flags?.dnd5e?.dependentOn!==focus.uuid || focus._stats?.modifiedTime!==r.revision ||
        info?.cast!==r.cast || info.source!==m.source || info.combat!==c.id || info.round!==m.start ||
        info.rounds!==m.rounds || index<0 || c.round<m.start || c.round>m.start+m.rounds ||
        c.round===m.start+m.rounds && c.turn>=index) return;
  }
  return {effect:e,rank,element,title:title(rank,element)};
}

export function enchantDamage(data,{rank,element}) {
  for (const roll of data.rolls) {
    const properties=new Set(roll.options.properties??[]);
    properties.add('mgc');
    roll.options={...roll.options,properties:[...properties]};
  }
  if (rank===0) addDamageRoll(data,'2d8','radiant',{magical:true,independent:true});
  else if (!element) data.rolls[0].parts=[...data.rolls[0].parts,String(rank)];
  else addDamageRoll(data,rank+'d4',element,{magical:true,independent:true});
}
