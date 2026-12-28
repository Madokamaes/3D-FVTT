import { activeGM,attackPayment,recordFor } from './combat-resources.js';
import { attackBlock,prepareAttack } from './basic-attack.js';
import { readLoadout,ATTACK_MODULE as ID } from './combat-loadout.js';
import { isScripted,legacyActive } from './combat-compat.js';
import { addTechnique,dropTrait,enabledOnTurn,featurePool,grantTrait,keyOf,levelOf,matchesCost,nativeForm,ongoing,spendPool,trait,usableFeature } from './class-features.js';
import { martialCard } from './class-martial.js';
import { grantedAttack } from './armament-attacks.js';
import { selectWarp,warpMove } from './spell-warp.js';
import { combatRoll } from './combat-impact.js';
import { recordAction } from './combat-action-runtime.js';
import { rollSave,savePlan } from './spell-saves.js';
import { saveRolls } from './class-inspiration.js';
import { concentrating,endFocus,resolveDamage } from './spell-damage.js';

const main='dnd5eactivity000',off='wtxIZB5h23KYU6tJ';
const profiles={
  'psychic-blades':[3,'attack','action'], 'psionic-power':[3,'utility','special'],
  'soul-bladeshoming-strikes':[9,'utility',''], 'psychic-veil':[13,'utility','action'],
  'rend-mind':[17,'save','special'], 'psionic-strike':[3,'damage','special'],
  'soul-bladespsychic-teleportation':[9,'utility','bonus']
};
const valid=v=>{if (!v) throw Error('灵能卡、空手、攻击条件或灵能骰已变化，请核对');};
const die=n=>n>=17?12:n>=11?10:n>=5?8:6;
const locked=new WeakSet();
const charge=(a,id)=>a.consumption?.targets?.length===1 && a.consumption.targets.every(c=>
  c.type==='itemUses' && !c.optional && !c.scaling?.mode && String(c.value)==='1' && (c.target??'')===id);
const power='psionic-power',blades='psychic-blades',veil='psychic-veil',rend='rend-mind',strike='psionic-strike';
const teleport='soul-bladespsychic-teleportation';

// Both Colleges of Whispers and Soulknife cards may normalize to
// psychic-blades. Also keep the two independent Psi Warrior / Soulknife
// die pools separate, even in a multiclass actor.
function source(actor,game,key,fighter=false) {
  const [min,kind,price]=profiles[key],cls=fighter?'fighter':'rogue';
  if (levelOf(actor,cls)<min || nativeForm(actor) || legacyActive(game) || game.modules?.get('dae')?.active) return;
  const subclass=actor.classes?.[cls]?.subclass?.system?.identifier;
  if (subclass && subclass.replace(/^-+/,'')!==(fighter?'psi-warrior':'soulknife')) return;
  const list=[...actor.items.values()].filter(i=>i.type==='feat' && keyOf(i)===key &&
    i.system.requirements===(fighter?'灵能武士':'魂刃')+'等级 '+min);
  if (list.length!==1) return;
  const [item]=list,s=item.system,f=item.flags,acts=s.activities,a=acts?.get(main);
  if (!a || a.type!==kind || item.actor!==actor || actor.items.get(item.id)!==item || !item.uuid ||
      s.source?.rules!=='2014' || s.source.custom!=='TCE' || s.type?.value!=='class' || item.effects?.size || !s.uses ||
      s.uses?.autoDestroy || f?.[ID]?.combat?.require!=null || f?.dae?.macro?.command || f?.warpgate || f?.['advanced-macros'] ||
      ['itemCondition','effectCondition','reactionCondition','otherCondition'].some(k=>f?.['midi-qol']?.[k]) ||
      acts.size!==(key===blades?4:1) || key!==strike && !usableFeature(item,game)) return;
  for (const v of acts.values()) {
    if (isScripted(item,v) || v.actor!==actor || v.item!==item || v.isRider || v.dependentOrigin ||
      v.canUse===false || v.visible===false || v.uses?.max || v.uses?.autoDestroy || v.effects?.length ||
      v.requiresSpellSlot && v.consumption?.spellSlot || v.requiresConcentration ||
      v.getLinkedActivity?.() || v.roll?.formula || v.consumption?.scaling?.allowed ||
      (v.activation?.type||'')!==price || (v.activation?.value??1)>1 ||
      (v.activation?.condition||'')!==(key===strike?'1 灵能骰。':'') ||
      !(fighter && key===power?charge(v,''):key===strike?
        charge(v,'Compendium.dnd5e_classpack.extra-ability.Item.sE0eWBfIdzrqoNWO') || charge(v,source(actor,game,power,true)?.id):
        !v.consumption?.targets?.length)) return;
    if (key===blades) {
      const attack=[main,off].includes(v.id),p=v.damage?.parts?.[0];
      if (![main,off,'dnd5eactivity200','4xesY7PgKGPsZiLo'].includes(v.id) || v.type!==(attack?'attack':'damage') ||
        v.damage?.parts?.length!==1 || p.number!==1 || Number(p.denomination)!==(v.id==='4xesY7PgKGPsZiLo'?4:6) ||
        p.bonus!=='@mod' || p.custom?.enabled || p.scaling?.formula || p.scaling?.number ||
        [...p.types].join()!==(attack?'psychic':'') || v.range.units!=='ft' || Number(v.range.value)!==60 ||
        attack && (v.attack.flat || v.attack.bonus || v.attack.ability || v.attack.critical?.threshold || v.actionType!=='mwak')) return;
    }
  }
  if (key===rend && ([...a.save.ability].join()!=='wis' || a.save.dc.calculation!=='dex' || a.save.dc.formula || a.damage.parts.length)) return;
  if (key===strike) {
    const p=a.damage?.parts?.[0];
    if (a.range.units!=='ft' || Number(a.range.value)!==30 || a.damage?.parts?.length!==1 ||
      [...p.types].join()!=='force' || !p.custom?.enabled || p.custom.formula!=='max(@scale.psi-warrior.psionic-die+@abilities.int.mod,0)') return;
  }
  const max=key===power?2*actor.system.attributes.prof:[veil,rend].includes(key)?1:0;
  if (Number(s.uses?.max||0)!==max || max && (s.uses.recovery?.length!==1 ||
    s.uses.recovery[0].period!=='lr' || s.uses.recovery[0].type!=='recoverAll')) return;
  return item;
}
function pool(actor,game,key,cost=1,fighter=false) {
  const item=source(actor,game,key,fighter);
  if (item) try {return featurePool(actor,[],cost,item);} catch {return;}
}
function usage(actor,game,key,cost) {
  const i=source(actor,game,key);
  if (!i) return;
  return i.system.uses.value===0 && i.system.uses.spent===1 ? pool(actor,game,power,cost):pool(actor,game,key);
}
function hands(actor) {
  const {conflict,main,off}=readLoadout(actor);
  if (conflict || main?.two) return 0;
  const held=['shadow-blade','flame-blade'].map(k=>trait(ongoing(actor,k))).filter(m=>m && !m.thrown).length;
  return 2-Number(!!main)-Number(!!off)-held;
}
export function psionicActions(ctx,turn) {
  const out=[], {actor}=turn,item=source(actor,ctx.game,blades);
  if (item) {
    const bonus=enabledOnTurn(turn,blades),open=hands(actor);
    const disabled=open<(bonus?2:1)?(bonus?'需要另一只空手':'需要一只空手'):
      bonus?turn.bonus?'附赠动作已使用':'':turn.pactOnly || turn.used>=turn.limit || turn.action && turn.action!=='attack' ||
        turn.record?.sequence?.length?'攻击动作不可用':'';
    const shift=source(actor,ctx.game,teleport);
    if (shift) out.push({key:'psychic-teleport',item:shift,psi:true,target:'self',title:'心灵传送',price:'bonus',
      detail:'掷一枚灵能骰 · GM 在骰值 ×10 尺内选点 · 掷骰后取消不返还',
      disabled:turn.bonus?'已使用附赠动作':open<1?'需要一只空手':!ctx.allowMovement?'未启用移动':
        !pool(actor,ctx.game,power)?'灵能骰不足':''});
    for (const throwing of [false,true]) out.push({key:'psychic-'+(bonus?'bonus-':'')+(throwing?'throw':'melee'),
      title:'念刃 · '+(bonus?'副手':'')+(throwing?'投掷':'近战'),price:bonus?'bonus':'attack',item,
      target:'enemy',range:throwing?60:5,detail:(bonus?'1d4':'1d6')+' + 属性 · 心灵 · 攻击后立即消散',
      psi:true,bonus,throwing,disabled});
  }
  const cloak=source(actor,ctx.game,veil),hidden=ongoing(actor,veil);
  if (cloak) out.push({key:hidden?'dismiss-psychic-veil':veil,title:hidden?'解除灵能面纱':'灵能面纱',
    price:hidden?'free':'action',item:cloak,target:'self',psi:true,detail:'攻击或迫使豁免时解除隐形',
    disabled:hidden?'':turn.action?'动作已使用':!usage(actor,ctx.game,veil,1)?'需要可用次数或一枚灵能骰':''});
  for (const fighter of [false,true]) {
    const pool=source(actor,ctx.game,power,fighter),u=pool?.system.uses;
    if (!pool || !Number.isSafeInteger(u.spent) || u.spent<=0 || u.spent>u.max || u.value!==u.max-u.spent) continue;
    out.push({key:fighter?'recover-psi-fighter':'recover-psi-rogue',title:(fighter?'灵能武士':'魂刃')+' · 恢复灵能骰',
      item:pool,psi:true,recover:true,fighter,price:'bonus',target:'self',detail:'每短休或长休一次，恢复一枚',
      disabled:turn.bonus?'已使用附赠动作':pool.flags?.[ID]?.psiRest?'休息后方能再次使用':''});
  }
  return out;
}
export function installPsionicRest({hooks,getContext,warn}) {
  hooks.on('dnd5e.restCompleted',async(actor,result)=>{
    if (!actor?.isOwner || !['short','long'].includes(result?.type)) return;
    for (const fighter of [false,true]) {
      const i=source(actor,getContext().game,power,fighter);
      if (i?.flags?.[ID]?.psiRest!==true) continue;
      try {await i.update({['flags.'+ID+'.psiRest']:false});}
      catch {warn?.('未能清除灵能骰恢复记录，请 GM 核对');}
    }
  });
}
export function planPsionic(ctx,turn,action,request,target,user) {
  const {actor}=turn,{item,bonus,throwing}=action;
  if (action.recover) {
    const {spent,value,max}=item.system.uses;
    return {action,target,patch:{bonus:true},async run(env,guard) {
      guard();
      valid(source(actor,ctx.game,power,action.fighter)===item && !item.flags?.[ID]?.psiRest &&
        item.system.uses.spent===spent && item.system.uses.value===value && value+spent===max && spent>=1);
      await item.update({'system.uses.spent':spent-1,['flags.'+ID+'.psiRest']:true});
      guard();
      valid(actor.items.get(item.id)===item && item.flags?.[ID]?.psiRest===true &&
        item.system.uses.spent===spent-1 && item.system.uses.value===value+1);
      return {hits:[{token:target,row:{effects:['恢复一枚灵能骰']}}]};
    }};
  }
  if (action.key==='psychic-teleport') {
    const cost=pool(actor,ctx.game,power);
    valid(cost && !ctx.offlineCombat && ctx.allowMovement);
    return {action,target,patch:{bonus:true},async run(env,guard) {
      valid(activeGM(ctx.game) && source(actor,ctx.game,teleport)===item && source(actor,ctx.game,blades) && hands(actor)>0);
      await spendPool(actor,cost,guard);
      const roll=await combatRoll(ctx,'1d'+die(levelOf(actor,'rogue')),'psychic');
      const distance=roll.total*10;
      guard();
      let p;
      try {p=await selectWarp(ctx,env,turn,{token:target,actor},distance,action.title+' '+distance+' 尺',{paid:true});}
      catch (error) {
        guard();
        env.warn?.('心灵传送未选定合法落点，已消耗灵能骰');
        return {hits:[],rolls:[roll],audit:['心灵传送未移动，已消耗灵能骰']};
      }
      const moved=await warpMove(env,turn,p,guard);
      if (moved) env.gravity.queue(target);
      return {hits:[{token:target,row:{effects:[moved?'已传送':'未能传送']}}],rolls:[roll]};
    }};
  }
  if (action.target==='self') {
    const hidden=ongoing(actor,veil),cost=usage(actor,ctx.game,veil,1);
    valid(hidden || cost);
    return {action,target,patch:hidden?{}:{action:'other'},async run(env,guard) {
      if (hidden) await dropTrait(hidden,guard);
      else {
        await spendPool(actor,cost,guard);
        const e=await grantTrait(turn,actor,veil,action.title,{item,statuses:['invisible'],rounds:600,seconds:3600},guard);
        valid(e);
      }
      return {hits:[{token:target,row:{effects:[action.title]}}]};
    }};
  }
  const ability=actor.system.abilities.dex.mod>=actor.system.abilities.str.mod?'dex':'str';
  const weapon=grantedAttack(turn,item,{key:blades,range:{units:'ft',reach:5,value:throwing?60:5,long:throwing?60:5},
    type:'psychic',parts:[bonus?'1d4':'1d6',String(actor.system.abilities[ability].mod)],ability,
    actionType:throwing?'rwak':'mwak',properties:['mgc','fin','thr'],throwing,subjectId:bonus?off:main});
  locked.add(weapon);
  const block=attackBlock(ctx,{...turn,...bonus?{used:0}:{},record:{...turn.record,pending:false}},weapon);
  if (block) throw Error(block);
  const check=execute=>{
    valid(source(actor,ctx.game,blades)===item && hands(actor)>=(bonus?2:1));
    const plan=prepareAttack(ctx,turn,weapon,target,{user,execute});
    if (plan.reason) throw Error(plan.reason);
    valid(!plan.ammo?.item);
    plan.subject=weapon.subject;
    return plan;
  };
  check(false);
  const patch=bonus?{bonus:true}:attackPayment(weapon,turn);
  return {action,target,patch,async run(env,guard) {
    guard();
    const plan=check(true);
    const result=await env.strike({turn,user,target,weapon,plan},{id:env.newId(),kind:'conjured',
      resourceId:recordFor(turn.combat,turn.current)?.id,user:user.id,rollMode:request.rollMode},guard);
    Object.assign(patch,result.payment,{attacked:true});
    patch.techniques=[...new Set([...(patch.techniques??turn.record?.techniques??[]),blades])];
    return {hits:[{token:target,row:{effects:[action.title]}}]};
  }};
}

const ask=(ctx,title,text)=>activeGM(ctx.game) && ctx.offlineCombat!==true &&
  globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({window:{title},content:'<p>'+text+'</p>',
    defaultYes:false,rejectClose:false});
export const soulBlade=weapon=>locked.has(weapon);
export async function homingStrike(ctx,current,result,ac,guard) {
  if (!locked.has(current.weapon) || result.hit || result.attack.isFumble || result.attack.d20?.total===1) return;
  const {actor}=current.turn, item=source(actor,ctx.game,'soul-bladeshoming-strikes');
  if (!item) return;
  const n=die(levelOf(actor,'rogue')),total=result.attackTotal??result.attack.total;
  const cost=pool(actor,ctx.game,power);
  if (!cost || total+n<ac || await ask(ctx,'寻的攻击','念刃失手，是否掷 1d'+n+' 加入攻击检定？仅转为命中才扣除一枚灵能骰。')!==true) return;
  guard();
  valid(source(actor,ctx.game,'soul-bladeshoming-strikes')===item && pool(actor,ctx.game,power)?.item===cost.item);
  const roll=await combatRoll(ctx,'1d'+n,'psychic');
  guard();
  result.rolls.push(roll);
  result.attackTotal=total+roll.total;
  result.hit=result.attackTotal>=ac;
  if (result.hit) await spendPool(actor,cost,guard);
  (result.notes??=[]).push('寻的攻击 +'+roll.total+(result.hit?'':' · 未消耗'));
}

export function psionicStrikeChoice(turn,game) {
  const {actor}=turn;
  if (levelOf(actor,'fighter')<3 || turn.current.id!==turn.combat.combatant.id || enabledOnTurn(turn,strike)) return;
  const item=source(actor,game,strike,true);
  if (!item) return;
  const cost=pool(actor,game,power,1,true),mod=actor.system.abilities.int?.mod;
  if (cost && Number.isSafeInteger(mod))
    return {kind:strike,item,cost,formula:'1d'+die(levelOf(actor,'fighter'))+(mod<0?'':'+')+mod};
}
export function psionicStrikePlan(ctx,turn,weapon,plan) {
  const r=psionicStrikeChoice(turn,ctx.game);
  valid(r && !weapon.fragment && !weapon.conjured && weapon.item.type==='weapon' &&
    (!plan || plan.range.distance<=30.0001) && !weapon.spellRange);
  return r;
}
export async function psionicHit(ctx,current,result,guard,env) {
  const {turn,target,rider}=current, {actor}=turn,other=target.document.actor;
  if (!(result.amount>0) || !(other.system.attributes.hp.value>0)) return;
  if (rider?.kind===strike) {
    const r=psionicStrikePlan(ctx,turn,current.weapon,current.plan);
    valid(r.item===rider.item && r.cost.item===rider.cost.item && r.formula===rider.formula);
    await spendPool(actor,rider.cost,guard);
    const roll=await combatRoll(ctx,r.formula,'force');
    const total=Math.max(0,roll.total),row={total,damage:[{type:'force',value:total,properties:new Set()}]};
    if (total) await resolveDamage(ctx,env.hooks,other,row,guard);
    result.payment.techniques=[...new Set([...(result.payment.techniques??addTechnique(turn)),strike])];
    (result.notes??=[]).push('灵能打击 · '+total+' 力场');
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'灵能打击'},
      {rolls:[roll,...row.focusRolls??[]],hits:[{token:target,row}]},env.newId());
  }
  if (!locked.has(current.weapon) || !result.payment?.sneak || !result.calculated?.some(d=>d.type==='psychic' && d.value>0)) return;
  const item=source(actor,ctx.game,rend),cost=usage(actor,ctx.game,rend,3);
  if (!item || !cost || other.system.traits?.ci?.value?.has('stunned') || ongoing(other,rend) ||
      await ask(ctx,'撕裂心智','念刃已造成偷袭伤害。是否消耗'+(cost.item===item?'特性次数':'三枚灵能骰')+'，令目标进行感知豁免？')!==true) return;
  guard();
  valid(source(actor,ctx.game,rend)===item && usage(actor,ctx.game,rend,3)?.item===cost.item);
  const dc=8+actor.system.attributes.prof+actor.system.abilities.dex.mod;
  const plan=savePlan(other,{item,statuses:[{status:'stunned'}],save:{ability:'wis',dc,onSave:'none'}},
    0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
  await spendPool(actor,cost,guard);
  const save=await rollSave(other,plan,ctx,guard);
  if (!save.success) {
    const applied=await grantTrait(turn,other,rend,'撕裂心智',{item,statuses:['stunned'],rounds:10,
      data:{target:target.id,repeatDC:dc}},guard);
    if (applied) for (const e of concentrating(other)) {guard();await endFocus(other,e.id);}
  }
  (result.notes??=[]).push('撕裂心智 · '+(save.success?'豁免成功':'震慑'));
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'撕裂心智'},
    {rolls:saveRolls(save),hits:[{token:target,row:{save}}]},env.newId());
}
export async function breakVeil(actor,guard) {
  const effect=ongoing(actor,veil);
  if (effect) await dropTrait(effect,guard);
}

// The Whispers rider names the original Inspiration compendium document.
// Spend only the single, unambiguous live pool on this same bard.
export function whispersChoice(turn,game) {
  const {actor}=turn,n=levelOf(actor,'bard'),cls=actor.classes?.bard?.subclass?.system?.identifier;
  if (n<3 || cls && cls!=='college-of-whispers' || turn.current.id!==turn.combat.combatant.id ||
      enabledOnTurn(turn,'whispers-blades') || legacyActive(game) || game.modules?.get('dae')?.active) return;
  const options=[...actor.items.values()].filter(i=>i.type==='feat' && keyOf(i)===blades &&
    i.system.requirements==='低语学院等级 3');
  if (options.length!==1) return;
  const [item]=options,s=item.system,a=s.activities?.get(main),p=a?.damage?.parts?.[0];
  if (!a || s.source?.rules!=='2014' || s.source.custom!=='XGE' || s.type?.value!=='class' || item.effects?.size ||
      s.uses?.max || !martialCard(actor,item,game) || a.type!=='damage' || a.activation?.type!=='special' ||
      a.requiresSpellSlot && a.consumption?.spellSlot || a.requiresConcentration ||
      a.activation.value || a.activation.condition || a.uses?.max || a.consumption?.scaling?.allowed ||
      a.damage?.parts?.length!==1 || a.damage.critical?.bonus || !p?.custom?.enabled ||
      p.custom.formula!=='@scale.college-of-whispers-psychic-blades' || p.number || p.denomination || p.bonus ||
      p.scaling?.number || p.scaling?.formula || [...p.types].join()!=='psychic') return;
  let cost;
  try {cost=featurePool(actor,['bardic-inspiration']);} catch {return;}
  if (cost.activity || cost.item.system.source.rules!=='2014' || !matchesCost(cost.item,cost,'bonus',{game}) ||
    !(charge(a,cost.item.id) || charge(a,'Compendium.dnd5e_classpack.class-abilityphb.Item.FSr7TfaoWRPpUtkD'))) return;
  return {kind:'whispers-blades',item,cost,dice:(n>=15?8:n>=10?5:n>=5?3:2)+'d6'};
}
export function whispersPlan(ctx,turn,weapon) {
  const r=whispersChoice(turn,ctx.game);
  valid(r && !weapon.fragment && !weapon.conjured && weapon.item.type==='weapon' &&
    !weapon.spellRange && weapon.item.actor===turn.actor);
  return r;
}
export async function spendWhispers(ctx,current,guard) {
  const {turn,weapon,rider}=current,r=whispersPlan(ctx,turn,weapon);
  valid(r.item===rider.item && r.dice===rider.dice && r.cost.item===rider.cost.item);
  await spendPool(turn.actor,rider.cost,guard);
}
