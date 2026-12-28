import { incapacitated } from './basic-attack-rules.js';
import { restFeature, standaloneRest } from './class-rest-features.js';
import { combatRoll, healActor } from './combat-impact.js';
import { canSeeToken } from './combat-reach.js';
import { silenced, spellRestriction } from './combat-resources.js';
import { levelOf, nativeForm } from './class-features.js';

const id='slIogwldvla8LbZZ';
function original(item,game) {
  const s=item.system, a=s.activities?.get?.('dnd5eactivity000'), h=a?.healing;
  return restFeature(game,item,id,'PHB pg. 54','吟游诗人等级 2') && !s.identifier &&
    !s.uses?.max && s.activities?.size===1 && a?.item===item && a.actor===item.actor &&
    a.type==='heal' && a.activation?.type==='special' && !a.activation.condition && !a.requirements &&
    !a.consumption?.targets?.length && !a.consumption?.scaling?.allowed && !a.uses?.max &&
    !a.requiresConcentration && !a.requiresSpellSlot && !a.getLinkedActivity?.() && !a.effects?.length &&
    !a.range?.units && !a.duration?.units && !a.target?.template?.type && !a.target?.affects?.type &&
    h?.custom?.enabled && h.custom.formula==='1@scale.bard.song-of-rest' &&
    !h.number && !h.denomination && !h.bonus && [...(h.types??[])].join()==='healing';
}
const present=(game,a)=>a && !nativeForm(a) && !incapacitated(a.statuses) &&
  !silenced(a) && a.system.attributes?.hp?.value>0 && !['banished','sealed'].some(k=>spellRestriction(a,game.combat,k));
function performers({canvas,game,CONFIG},actor) {
  const tokens=canvas?.tokens;
  if (!canvas?.ready || !tokens?.placeables || !standaloneRest(game) || !actor.isOwner || !present(game,actor) ||
      actor.statuses.has('deafened') || spellRestriction(actor,game.combat,'noHealing')) return [];
  // Never look up a bard on an unobserved sheet or infer one from a name.
  const visible=tokens.placeables.filter(t=>canSeeToken(t) && t.document.parent===canvas.scene &&
    tokens.get(t.id)===t && [1,-1].includes(t.document.disposition) && (game.user.isGM ||
      t.document.actor?.testUserPermission?.(game.user,'OBSERVER')===true));
  const unique=a=>visible.filter(t=>t.document.actor===a).length===1;
  if (!unique(actor)) return [];
  const listener=visible.find(t=>t.document.actor===actor).document;
  const out=[];
  for (const t of visible) {
    const source=t.document, bard=source.actor;
    if (source.disposition!==listener.disposition || !unique(bard) || !present(game,bard) ||
        spellRestriction(bard,game.combat,'noSpeak')) continue;
    const level=levelOf(bard,'bard');
    if (level<2) continue;
    const songs=[...bard.items.values()].filter(i=>i.actor===bard && original(i,game));
    if (songs.length!==1) continue;
    // PHB requires hearing. Even an unobstructed line requires explicit
    // confirmation that a performance actually took place.
    if (source!==listener) {
      const sound=(CONFIG??globalThis.CONFIG)?.Canvas?.polygonBackends?.sound;
      try {
        if (sound?.testCollision?.(source.getCenterPoint(),listener.getCenterPoint(),{type:'sound',mode:'any'})!==false)
          continue;
      } catch {continue;}
    }
    out.push({listener,source,item:songs[0],level,sides:level>=17?12:level>=13?10:level>=9?8:6});
  }
  return out;
}

const escape=s=>String(s).replace(/[<>&"@\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
const choose=(actor,list)=>globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
  window:{title:'短休 · 休憩曲'},rejectClose:false,
  content:'<p>仅在 '+escape(actor.name)+' 确实听见本次演奏，且尚未结算休憩曲时选择一位演奏者。每次短休只恢复一次。</p>'+
    '<label>演奏者<select name="performer"><option>不结算</option>'+
    list.map(r=>'<option>'+escape(r.source.name)+' · 1d'+r.sides+'</option>').join('')+'</select></label>',
  ok:{label:'确认',callback:(_,button)=>button.form.elements.performer.selectedIndex-1}
});

// dnd5e 5.2.5 rolls each hit die before finalizing the short rest. Tie
// the rolls, the aggregate negative HD delta and the actual HP gain to
// one native configuration on the initiating client. No socket requests.
export function installSongRest({hooks,getContext,warn},enabled,select=choose) {
  let pending=new WeakMap();
  const clear=actor=>{pending.delete(actor);};
  hooks.on('canvasTearDown',()=>{pending=new WeakMap();});
  hooks.on('dnd5e.preLongRest',clear);
  hooks.on('dnd5e.preShortRest',(actor,config)=>{
    clear(actor);
    const ctx=getContext(), {game}=ctx;
    if (config?.type!=='short' || !enabled(game,actor)) return;
    const {hp,hd}=actor.system.attributes;
    if (!Number.isSafeInteger(hd?.value) || hd.value<=0 || !Number.isSafeInteger(hp?.value) ||
        !Number.isSafeInteger(hp.effectiveMax) || hp.value>=hp.effectiveMax) return;
    const list=performers(ctx,actor);
    if (list.length) pending.set(actor,{config,game,user:game.user,list,cap:hp.effectiveMax,
      hp:hp.value,hd:hd.value,restored:0,spent:0});
  });
  hooks.on('dnd5e.postRollHitDie',(rolls,{subject:a}={})=>{
    const r=pending.get(a);
    if (!r) return;
    const roll=rolls?.[0], dice=roll?.dice, {hp,hd}=a.system.attributes;
    const minimum=r.game.settings.get('dnd5e','rulesVersion')==='modern'?1:0;
    if (rolls?.length!==1 || !roll?._evaluated || !Number.isSafeInteger(roll.total) || roll.total<0 ||
        dice?.length!==1 || dice[0].number!==1 || !Number.isSafeInteger(dice[0].total) ||
        roll.total!==Math.max(minimum,dice[0].total+a.system.abilities.con.mod) || hp.effectiveMax!==r.cap ||
        hd?.value!==r.hd-r.spent-1 || hp.value!==Math.min(r.cap,r.hp+r.restored+roll.total)) return clear(a);
    r.spent++;r.restored=hp.value-r.hp;
  });
  return async (actor,result,config)=>{
    const r=pending.get(actor);
    if (!r || config!==r.config || r.completed) return;
    r.completed=true;
    if (result?.type!=='short' || config.type!==result.type || !r.spent || !r.restored || r.hp+r.restored>=r.cap ||
        result.dhd!==-r.spent || result.dhp!==r.restored ||
        result.deltas?.hitDice!==result.dhd || result.deltas?.hitPoints!==result.dhp) return clear(actor);
    const same=p=>performers(getContext(),actor).some(q=>
      p.listener===q.listener && p.source===q.source && p.item===q.item && p.level===q.level);
    const current=()=>{
      const {game}=getContext(), {hp,hd}=actor.system.attributes;
      return pending.get(actor)===r && game===r.game && game.user===r.user && enabled(game,actor) &&
        hd?.value===r.hd-r.spent && hp.effectiveMax===r.cap;
    };
    const before=()=>current() && actor.system.attributes.hp.value===r.hp+r.restored;
    try {
      if (!before()) return;
      const list=r.list.filter(same);
      if (!list.length) return;
      const index=await select(actor,list);
      if (!Number.isInteger(index) || index<0) return;
      const p=list[index];
      if (!p || !before() || !same(p)) throw Error();
      const roll=await combatRoll(getContext(),'1d'+p.sides,'healing');
      if (!Number.isInteger(roll.total) || roll.total<1 || roll.total>p.sides || !before()) throw Error();
      const row=await healActor(actor,roll.total,'healing',hooks,()=>{
        if (!current() || !same(p)) throw Error();
      });
      globalThis.ui?.notifications?.info?.('休憩曲 · 1d'+p.sides+' 掷出 '+roll.total+'，恢复 '+row.amount+' 点生命');
    } catch {warn('休憩曲未获完整回执，请核对生命值，不要重复结算');}
    finally {if (pending.get(actor)===r) clear(actor);}
  };
}
