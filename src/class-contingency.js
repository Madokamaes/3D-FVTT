import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { spellCost, consumeSpell } from './spell-activity.js';
import { recordAction } from './combat-action-runtime.js';
import { dropTrait } from './class-features.js';
import { checkBuff, applyBuff } from './class-buffs.js';
import { buffCard } from './class-buff-cards.js';
import { isScripted } from './combat-compat.js';

const pending=new Map();
const eligible=new Set(['mirror-image','fire-shield','blink','darkvision']);
const stale=()=>{throw Error('触发术或随因法术状态改变，请 GM 核对两项法术的环位');};
const mark=e=>e.flags?.[ID]?.contingency;
const live=(ctx,p)=>p && activeGM(ctx.game) && ctx.game.user===p.gm && p.actor.effects.get(p.e.id)===p.e &&
  p.e.parent===p.actor && !p.e.disabled && !p.e.isSuppressed && p.e.origin===p.item.uuid &&
  mark(p.e)===p.cast && p.revision===p.e._stats?.modifiedTime;

// The user can select only an index into known, prepared one-action spells.
// No arbitrary condition, effect, item uuid or macro is accepted.
export function contingencyList(game,actor) {
  const list=new Map(),variants={};
  for (const item of actor.items.values()) {
    if (item.type!=='spell' || !eligible.has(item.system.identifier) || item.flags?.[ID]?.combat?.require!=null) continue;
    try {
      const a=item.system.activities.values().next().value, card=buffCard(game,a);
      if (!card?.buff || card.focus || card.bonus || card.rounds!==1 || a.activation.type!=='action' ||
        !a.canUse || a.visible===false || typeof a.consume!=='function' || isScripted(item,a)) continue;
      const cost=spellCost(a,undefined,game);
      if (!cost.slot || cost.resource || cost.level>5) continue;
      for (const [variant,label] of Object.entries(card.variants??{'':''})) for (const half of [false,true]) {
        const key=item.id+'-'+variant+'-'+Number(half);
        variants[key]=[card.title,label,cost.level+' 环',half?'首次受伤后生命不超过一半':'首次受到伤害'].filter(Boolean).join(' · ');
        list.set(key,{spell:{item,id:card.id,cost,activity:a},card:{...card,activity:a},variant,half,
          label:variants[key],revision:item._stats?.modifiedTime});
      }
    } catch { /* Unprepared or unpayable spells are not choices. */ }
  }
  return {list,variants};
}
export function canArm(ctx,turn,card) {
  if (!card.list.size) throw Error('须另有已准备的镜影术、火焰护盾、闪现术或黑暗视觉，并有五环以内可用环位');
  const current=[...turn.actor.effects.values()].filter(mark);
  if (current.length && (current.length!==1 || activeGM(ctx.game) && !live(ctx,pending.get(current[0]))))
    throw Error('请先核对原触发术');
  return current[0];
}
export function armTrigger(ctx,turn,card,variant,user) {
  const {game}=ctx, held=card.list.get(variant), previous=canArm(ctx,turn,card);
  if (!held || user!==game.user || !activeGM(game)) throw Error('请由主 GM 核对随因法术与两项法术的环位');
  const verify=()=>{
    const fresh=contingencyList(game,turn.actor).list.get(variant);
    if (!fresh || held.spell.item!==fresh.spell.item || held.revision!==fresh.revision ||
      fresh.spell.cost.slot!==held.spell.cost.slot || fresh.spell.cost.value!==held.spell.cost.value ||
      fresh.spell.cost.level!==held.spell.cost.level || canArm(ctx,turn,card)!==previous) stale();
  };
  return {
    approve:()=>globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({window:{title:'触发术 · 核对条件与随因法术'},
      content:'<p>'+held.label+'。请确认触发条件和随因法术。会花费两个环位，替换现有触发术，十天内条件首次满足即生效。按团规不检查或扣除材料与金钱。原卡的雕像离身规则由 GM 裁定。</p>',
      defaultYes:false,rejectClose:false}),
    verify,async pay(guard) {
      guard();verify();
      await consumeSpell(held.spell,{game,check:guard});guard();
    },
    async grant(cast,guard) {
      const {actor,source,combat}=turn, {item}=cast.spell;
      guard();
      if (previous) {
        if (!live(ctx,pending.get(previous))) stale();
        await dropTrait(previous,guard);
      }
      const startTime=game.time.worldTime;
      const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'触发术 · '+held.label,origin:item.uuid,img:item.img,
        disabled:false,transfer:false,changes:[],statuses:[],duration:{startTime,seconds:864000},
        flags:{[ID]:{contingency:cast.id}}}]);
      guard();if (!e) stale();
      const p={e,item,held,actor,source,combat,cast:cast.id,expires:startTime+864000,gm:game.user,revision:e._stats?.modifiedTime};
      if (!live(ctx,p)) stale();
      pending.set(e,p);
      return {hits:[],audit:['触发术和随因法术已扣环位',held.label,'触发后不再扣费']};
    }
  };
}

export function installTriggers(env) {
  const {getContext,hooks,areas,warn}=env;
  hooks.on('deleteActiveEffect',e=>{pending.delete(e);});
  hooks.on('canvasTearDown',()=>{
    if (pending.size) warn('换场后请在角色卡核对触发术条件和期限。');
    pending.clear();
  });
  hooks.on('updateWorldTime',()=>{
    if (!pending.size) return;
    const ctx=getContext();
    for (const [e,p] of pending) if (ctx.game.time.worldTime>=p.expires && live(ctx,p))
      areas.enqueue(async(liveCtx,c,guard)=>{if (live(liveCtx,p)) await dropTrait(e,guard);},p.combat);
  });
  hooks.on('dnd5e.applyDamage',(actor,amount)=>{
    if (!pending.size || !(amount>0)) return;
    const ctx=getContext(),hp=actor.system.attributes.hp;
    for (const [e,p] of pending) {
      if (p.actor!==actor || p.triggered || !live(ctx,p) || ctx.game.time.worldTime>=p.expires ||
        p.held.half && 2*hp.value>(hp.effectiveMax??hp.max)) continue;
      p.triggered=true;
      areas.enqueue(async(now,c,guard)=>{
        guard();
        const {held,source}=p, turn=tokenResources(now,source);
        if (!live(now,p)) return;
        if (!turn || now.canvas.tokens.get(source.id)!==source || turn.actor!==actor ||
          now.game.settings.get(ID,'spatialSpells')==='off' || actor.items.get(held.spell.item.id)!==held.spell.item ||
          held.revision!==held.spell.item._stats?.modifiedTime || !buffCard(now.game,held.spell.activity))
          return warn('触发术条件已满足，随因法术或场景已改变，请手动结算，勿重复扣费。');
        await dropTrait(e,guard);
        try {
          checkBuff(now,turn,held.card,source,held.variant);
          const result={hits:[],rolls:[],audit:['触发术生效 · '+held.label]};
          const row=await applyBuff(now,env,{...held,turn,id:p.cast},source,guard,result);
          result.hits.push({token:source,row});
          await recordAction(now,env,turn,{rollMode:'gmroll'},{title:'触发术',item:p.item},result,env.newId());
        } catch {warn('触发术已触发，请核对随因法术和同名效果，不再扣环位。');}
      },ctx.game.combat??p.combat);
    }
  });
}
