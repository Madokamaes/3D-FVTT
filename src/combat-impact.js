import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { unseen } from './basic-attack-rules.js';
import { damageGuard } from './combat-compat.js';
import { applyHealing, deathContext, isDead, recoverDeath } from './combat-death.js';
import { linkedHealing } from './spell-links.js';
import { shapePool } from './class-shape-spells.js';

export const damageInk = Object.freeze({
  acid:['强酸','#b0ed54'], bludgeoning:['钝击','#ffcf9e'], cold:['寒冷','#83e6ff'],
  fire:['火焰','#ff844e'], force:['力场','#e8a0ff'], lightning:['闪电','#9caeff'],
  necrotic:['黯蚀','#c492ff'], piercing:['穿刺','#ffc0bb'], poison:['毒素','#61e095'],
  psychic:['心灵','#ff8dc2'], radiant:['光耀','#ffe580'], slashing:['挥砍','#ff6961'],
  thunder:['雷鸣','#66b7ff'], healing:['治疗','#79fca8'], temphp:['临时生命','#63e3d9'],
  mixed:['伤害','#fff7ed']
});

// dnd5e rounds the combined amount, not each part. Allocate its leftover
// units by largest remainder so a split hit never displays phantom damage.
export function damageParts(row) {
  if (!Number.isFinite(row.amount)) return [];
  if (row.healing) return [{type:row.healing,value:Math.abs(row.amount)}];
  const total=Math.max(0,Math.floor(row.amount)), map=new Map();
  for (const p of row.calculated ?? row.damage ?? []) {
    const type=Object.hasOwn(damageInk,p.type)?p.type:'mixed';
    if (Number.isFinite(p.value)) map.set(type,(map.get(type)??0)+Math.max(0,p.value));
  }
  const sum=[...map.values()].reduce((a,b)=>a+b,0);
  if (sum===0) return total ? [{type:'mixed',value:total}] : [];
  if (!row.calculated && map.size>1 && total!==sum) return [{type:'mixed',value:total}];
  const parts=[...map].map(([type,v])=>{
    const n=v*total/sum;
    return {type,value:Math.floor(n),remainder:n-Math.floor(n)};
  });
  const rest=total-parts.reduce((n,r)=>n+r.value,0);
  parts.sort((a,b)=>b.remainder-a.remainder).slice(0,rest).forEach(p=>p.value++);
  return parts.filter(p=>p.value).map(({type,value})=>({type,value}));
}
export function impactOf(token,row) {
  const state=row.shield ? '护盾术' : row.attack && !row.hit ? '未命中' : row.critical ? '重击'
    : row.save ? row.save.success ? '豁免成功' : '豁免失败' : '';
  const notes=[state,row.evasion && '闪避',...(row.modifiers ?? []),...(row.effects ?? []),
    ...(row.notes ?? []),row.focus && /失败|结束/.test(row.focus) && '专注中断'].filter(Boolean);
  if (row.amount===0 && !row.healing && !notes.length) notes.push('无伤');
  return {token:token.id,parts:damageParts(row),notes};
}
export function visibleImpact(ctx,token) {
  const doc=token?.document;
  return !ctx.canvas.scene.tokenVision && doc && !doc.hidden && !doc.isSecret && doc.disposition!==-2 && !unseen(doc.actor?.statuses);
}
export function publicImpact(ctx,token,row) {
  if (!visibleImpact(ctx,token)) return;
  const data=impactOf(token,row);
  if (ctx.game.settings.get(ID,'attackDisclosure')!=='exact')
    return {...data,parts:[],notes:data.notes.filter(s=>['重击','未命中','护盾术','豁免成功','豁免失败'].includes(s))};
  return data;
}

// An active user in the same Scene may see their own result through fog.
// The receipt contains no attacker, position, other targets, or dice. A
// failed cosmetic receipt must never leave an already paid attack pending.
export async function ownerImpacts(ctx,post,rows,{gm=false,personal=false}={}) {
  const {canvas,game}=ctx;
  if (!personal && !canvas.scene.tokenVision || !rows.length || game.users.activeGM!==game.user) return;
  const deliveries=[];
  for (const user of game.users.values()) {
    if (!user.active || (user.isGM ? !gm || user!==game.user : user.viewedScene!==canvas.scene.id)) continue;
    const impacts=rows.filter(r=>{
      const doc=canvas.tokens.get(r.token)?.document;
      return doc?.parent===canvas.scene && (user.isGM || !doc.hidden && !doc.isSecret && doc.disposition!==-2 &&
        !unseen(doc.actor?.statuses) && doc.actor?.testUserPermission?.(user,'OWNER')===true);
    });
    if (!impacts.length) continue;
    const totals=new Map();
    for (const {parts} of impacts) for (const {type,value} of parts) totals.set(type,(totals.get(type)??0)+value);
    const summary=[...totals].map(([type,value])=>damageInk[type][0]+' '+value).join(' · ');
    deliveries.push(Promise.resolve().then(()=>post({whisper:[user.id],speaker:{scene:canvas.scene.id},
      content:'三维战斗 · '+(summary || '状态已结算'),flags:{[ID]:{impacts}}})));
  }
  await Promise.allSettled(deliveries);
}

export async function healActor(actor,value,type,hooks,check) {
  if (!['healing','temphp'].includes(type) || !Number.isSafeInteger(value) || value<0 ||
    isDead(deathContext(hooks),actor) || typeof actor.applyDamage!=='function') throw Error('无法确认治疗对象或治疗量');
  const hp=actor.system.attributes.hp, field=type==='temphp'?'temp':'value', before=hp[field];
  if (type==='temphp' && shapePool(actor)) {
    check();
    return {healing:type,amount:0,total:value,effects:['群体变形术的临时生命不能替换']};
  }
  const options=damageGuard();
  let confirmed=false;
  const hook=hooks.on('dnd5e.applyDamage',(a,n,o)=>{if(a===actor && o===options && n<=0) confirmed=true;});
  try {
    check();
    await applyHealing(actor,[{value,type,properties:new Set()}],options);
    check();
    const delta=actor.system.attributes.hp[field]-before;
    if (!confirmed || !Number.isFinite(delta) || delta<0 || delta>value) throw Error('未确认原生治疗回执');
    if (type==='healing' && delta>0) {
      if (before===0) await recoverDeath(hooks,actor,check);
      await linkedHealing(actor,delta,hooks,check,healActor);
    }
    return {healing:type,amount:delta,total:value};
  } finally {hooks.off('dnd5e.applyDamage',hook);}
}

export async function combatRoll(ctx,formula,type='force') {
  const config=ctx.CONFIG ?? globalThis.CONFIG;
  const builder=config.Dice.DamageRoll;
  const data={rolls:[{parts:[formula],data:{},options:{type}}],critical:{allow:false},isCritical:false};
  const message={create:false,data:{flags:{dnd5e:{roll:{type:'damage'}}}}};
  const rolls=await builder.buildConfigure(data,{configure:false},message);
  if (rolls.length!==1 || message.create!==false) throw Error('掷骰取消');
  await builder.buildEvaluate(rolls,data,message);
  if (!rolls[0]._evaluated || !Number.isFinite(rolls[0].total)) throw Error('掷骰未确认');
  return rolls[0];
}
