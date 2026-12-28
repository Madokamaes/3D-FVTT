import { grantedAttack } from './armament-attacks.js';
import { poseStamp,prepareAttack } from './basic-attack.js';
import { incapacitated,unseen } from './basic-attack-rules.js';
import { tokenResources } from './combat-resources.js';
import { featurePool,featKey,levelOf,matchesCost,spendPool } from './class-features.js';
import { freeHand } from './combat-loadout.js';
import { monkDie } from './class-martial.js';
import { isScripted,legacyActive } from './combat-compat.js';
import { martialGear } from './combat-series.js';

const pack='Compendium.dnd5e_classpack.class-abilityphb.Item.';
const held=new WeakMap();
const original=(i,id)=>{
  const ref=i?._stats?.compendiumSource??i?._source?._stats?.compendiumSource;
  return ref?ref===pack+id:i?.id===id;
};
const safe=(i,actor)=>i && i.actor===actor && actor.items.get(i.id)===i && i.type==='feat' &&
  i.system.source?.rules==='2014' && i.canUse!==false && !i.system.uses?.autoDestroy &&
  i.flags?.['fvtt-browser-3d']?.combat?.require==null && !i.flags?.dae?.macro?.command && !i.flags?.warpgate &&
  !i.flags?.['advanced-macros'] && !isScripted(i) && !['itemCondition','reactionCondition','otherCondition','effectCondition']
    .some(k=>i.flags?.['midi-qol']?.[k]);

// A ranged spell attack, a secondary effect and a ranged-looking melee
// activity are not missiles. The modern Deflect Attacks branch is separate.
export function missileAttack(plan) {
  const {activity:a,item:i}=plan, s=i?.system;
  return !plan.deflected && !plan.arm?.lightning && !plan.spellAttack && plan.range?.ranged &&
    i?.type==='weapon' && !a?.isRider && a?.attack?.type?.classification==='weapon' &&
    a.getActionType?.(plan.attackMode)==='rwak' && (s.properties?.has('amm') || s.properties?.has('thr'));
}

export function catchMissile(ctx,o,plan,row) {
  const {actor}=o.turn, s=plan.item.system, type=s.ammunition?.type;
  if (featKey(o.item)!=='deflect-missiles' || !missileAttack(plan) || !freeHand(actor) || plan.fragments ||
      plan.ammo?.kind || !s.properties.has('amm') || !['arrow','crossbowBolt','blowgunNeedle','slingBullet'].includes(type) ||
      plan.item.actor?.items.get(plan.item.id)!==plan.item || !safe(o.item,actor)) return;
  (row.notes??=[]).push('拨挡飞弹 · 空手接住');
  if (type==='slingBullet' || row.damage[0]?.type!=='piercing') return;
  held.set(row,{turn:o.turn,item:o.item});
}
function throwing(ctx,turn,item) {
  const {actor}=turn,level=levelOf(actor,'monk');
  if (level<3 || legacyActive(ctx.game) || ctx.game.modules?.get('dae')?.active ||
      !safe(item,actor) || !original(item,'1hdifLtf7qAjBGP3') || !freeHand(actor) ||
      !matchesCost(item,null,'reaction',{game:ctx.game}) || item.system.activities.size!==1 ||
      item.system.source.custom!=='PHB pg. 78' || item.system.requirements!=='武僧等级 3' ||
      item.system.activities.get('dnd5eactivity000')?.roll?.formula!=='1d10 + @mod + @classes.monk.levels' ||
      !martialGear(actor,false) || incapacitated(actor.statuses) || !(actor.system.attributes.hp?.value>0)) return;
  const list=[...actor.items.values()].filter(i=>original(i,'KaNP1mdUfGFnnwuB')),i=list[0],s=i?.system;
  if (list.length!==1 || !safe(i,actor) || s.identifier || s.source.custom!=='PHB pg. 78' ||
      s.source.revision!==1 || s.requirements!=='武僧等级 3' || s.type?.value!=='class' || s.uses?.max ||
      i.effects.size || s.activities.size!==1) return;
  const a=s.activities.get('dnd5eactivity000'),d=a?.damage?.parts?.[0],cost=a?.consumption?.targets?.[0];
  if (a?.actor!==actor || a.item!==i || a.type!=='attack' || a.visible===false || a.canUse===false || a.isRider ||
      a.getLinkedActivity?.() || a.dependentOrigin || isScripted(i,a) || a.uses?.max || a.uses?.autoDestroy ||
      a.requiresConcentration || a.requiresSpellSlot && a.consumption?.spellSlot || a.activation?.type!=='special' ||
      (a.activation.value??1)!==1 || a.activation.condition!=='消耗1点气以该“飞弹”进行一次远程攻击。' ||
      a.range?.value!==20 || a.range.units!=='ft' || a.range.special || a.range.long || a.duration?.units ||
      a.target?.template?.type || a.target?.affects?.type || a.effects?.length || a.damage?.parts?.length!==1 ||
      !d?.custom?.enabled || d.custom.formula!=='1@scale.monk.die + @mod' || d.bonus || d.types?.size!==1 ||
      !d.types.has('piercing') || a.damage.critical?.bonus || a.attack?.ability!=='dex' || a.attack.flat ||
      a.attack.bonus || a.attack.critical?.threshold || a.attack.type?.classification!=='weapon' || a.actionType!=='rwak' ||
      a.consumption?.scaling?.allowed || a.consumption?.targets?.length!==1 || cost.type!=='itemUses' ||
      cost.optional || cost.value!=='1' || cost.scaling?.mode || cost.scaling?.formula) return;
  let pool;
  try {pool=featurePool(actor,['ki']);} catch {return;}
  if (pool.activity || !safe(pool.item,actor) || pool.before+pool.spent!==level ||
      ![pool.item.id,pack+'2N9lOBZ0UerzDM55'].includes(cost.target)) return;
  const mod=actor.system.abilities?.dex?.mod;
  if (!Number.isInteger(mod) || !Number.isInteger(actor.system.attributes.prof)) return;
  const weapon=grantedAttack(turn,i,{key:'return-missile',subjectId:a.id,range:{units:'ft',value:20,long:60},
    type:'piercing',parts:['1d'+monkDie(level,false),String(mod)],properties:[],ability:'dex',actionType:'rwak'});
  weapon.conjured=true; // An ephemeral attack, no second ammunition payment or inventory weapon riders.
  return {weapon,pool};
}

const escape=name=>String(name).replace(/[<>&\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
function choose(options) {
  return globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'拨挡飞弹 · GM 确认反掷'},rejectClose:false,
    content:'<p>已接住飞弹。请与玩家确认，消耗 1 点气作为同一次反应反掷。关闭则保留气。</p>'+
      '<label>反掷目标<select name="choice">'+options.map(({target,plan},n)=>
        '<option value="'+n+'">'+escape(target.document.name)+(plan.range.far?' · 远距':'')+'</option>').join('')+'</select></label>',
    ok:{label:'消耗 1 气反掷',callback:(_,b)=>Number(b.form.elements.choice.value)}
  });
}
// Only a successful GM reduction can issue this single-use continuation.
// Wait for the original ammunition write and hit receipt before rolling.
export async function returnMissile(env,row,attacker,request,guard) {
  const receipt=held.get(row);
  if (!receipt) return;
  held.delete(row);
  const ctx=env.getContext(),{turn:before,item}=receipt,turn=tokenResources(ctx,before.source);
  if (!turn?.reacted || turn.reactionPending || turn.stamp!==before.stamp || turn.actor!==before.actor ||
      row.amount!==0 || turn.source.document.hidden || turn.source.document.isSecret || unseen(turn.actor.statuses) ||
      !ctx.game.user.isGM || ctx.game.users.activeGM!==ctx.game.user) return;
  const selected=throwing(ctx,turn,item);
  if (!selected) return;
  const candidates=[],user=ctx.game.user;
  for (const target of ctx.canvas.tokens.placeables) {
    if (target===turn.source || target.document.hidden || target.document.isSecret || unseen(target.document.actor?.statuses) ||
        !(target.document.actor?.system.attributes?.hp?.value>0)) continue;
    try {
      const plan=prepareAttack(ctx,turn,selected.weapon,target,{user});
      if (!plan.reason && !plan.deflected && plan.range.distance<=60.0001)
        candidates.push({target,plan,pose:poseStamp(target)});
    } catch { /* not a legal hostile target */ }
  }
  if (!candidates.length) return;
  const from=poseStamp(turn.source);
  const choice=ctx.offlineCombat && env.autoReaction?.(turn,'returnMissile')?
    candidates.findIndex(c=>c.target===attacker):await choose(candidates);
  if (!Number.isInteger(choice) || !candidates[choice]) return;
  const {target,pose,plan:old}=candidates[choice];
  guard();
  const valid=()=>{
    const t=tokenResources(env.getContext(),turn.source);
    return t?.stamp===turn.stamp && t.actor===turn.actor && t.reacted && !t.reactionPending &&
      t.previous?.id===turn.previous?.id && poseStamp(turn.source)===from && poseStamp(target)===pose &&
      ctx.canvas.tokens.get(target.id)===target && !target.document.hidden && !target.document.isSecret &&
      !turn.source.document.hidden && !turn.source.document.isSecret;
  };
  if (!valid()) return;
  const next=throwing(ctx,turn,item);
  if (!next || next.weapon.subject!==selected.weapon.subject || next.pool.item!==selected.pool.item ||
      next.pool.before!==selected.pool.before || unseen(target.document.actor?.statuses)) return;
  const {weapon,pool}=next,plan=prepareAttack(ctx,turn,weapon,target,{user,execute:true});
  if (plan.reason || plan.deflected || plan.range.distance>60.0001 || old.formula!==plan.formula ||
      old.conditions.mode!==plan.conditions.mode || old.ac!==plan.ac) return;
  plan.subject=weapon.subject;
  const check=()=>{guard();if (!valid()) throw Error('反掷状态已变化，请核对反应和气');};
  await spendPool(turn.actor,pool,check);
  await env.strike({turn,user,target,weapon,plan},{kind:'returnMissile',id:env.newId(),user:user.id,
    rollMode:request.rollMode},check);
}
