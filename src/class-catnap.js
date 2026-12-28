import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { dropTrait } from './class-features.js';

const sleepers=new Map(), rested=new Map();
const stale=()=>{throw Error('小憩术或短休结果未确认，请 GM 核对');};
const own=(ctx,r)=>activeGM(ctx.game) && r.gm===ctx.game.user && r.actor.effects.get(r.e.id)===r.e &&
  r.e.parent===r.actor && r.e.origin===r.item.uuid && r.e._stats?.modifiedTime===r.revision &&
  !r.e.disabled && !r.e.isSuppressed;

export function checkNap(actor) {
  const immune=actor.system.traits?.ci?.value;
  if (['sleep','sleeping','unconscious','incapacitated'].some(k=>immune?.has(k) || actor.statuses.has(k)) ||
    !(actor.system.attributes.hp.value>0) || [...actor.effects.values()].some(e=>e.flags?.[ID]?.catnapRest) ||
    [...actor.items.values()].some(i=>i.type==='feat' && !i.system.disabled && !i.system.suppressed &&
      (['trance','constructed-resilience'].includes(i.system.identifier) ||
        i.system.identifier==='fey-ancestry' && i.system.source?.rules==='2014' || i.flags?.[ID]?.combat?.sleepImmune)))
    throw Error('请核对小憩目标的睡眠免疫、生命与长休前限制');
}
export function recordNap(r) {sleepers.set(r.e,r);}

export function napChoices(ctx,turn) {
  if (!ctx.canvas.tokens.placeables.some(t=>t!==turn.source && !t.document.hidden && !t.document.isSecret &&
    t.visible!==false && [...t.document.actor?.effects?.values?.()??[]].some(e=>e.flags?.[ID]?.casterBuff==='catnap'))) return [];
  return [{key:'wake-catnap',title:'摇醒小憩同伴',target:'ally',price:'action',range:5,
    disabled:turn.action?'动作已用':'',detail:'提前唤醒，不获得短休',long:{wake:true,follow:true}}];
}
export function wakeNap(ctx,turn,action,target) {
  const actor=target.document.actor;
  const effects=[...actor.effects.values()].filter(e=>e.flags?.[ID]?.casterBuff==='catnap');
  if (target===turn.source || effects.length!==1) throw Error('请选择正在小憩的同伴');
  return {action,target,patch:{action:'other'},async run(env,guard){
    const r=sleepers.get(effects[0]);
    if (!r || !own(ctx,r) || r.actor!==actor || r.token!==target) stale();
    r.woke=true;await dropTrait(r.e,guard);
    return {audit:['已提前唤醒，未短休'],hits:[{token:target,row:{effects:['小憩结束']}}]};
  }};
}

export async function finishNap(ctx,env,r,guard) {
  if (r.completing || sleepers.get(r.e)!==r) return;
  guard();if (!own(ctx,r)) stale();
  const {actor,item}=r, before=actor.system.attributes.hp;
  r.completing=true;
  const complete=!r.woke && before.value>0 && !actor.statuses.has('dead') && actor.statuses.has('unconscious');
  await dropTrait(r.e,guard);
  if (!complete) return;
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'已完成小憩 · 长休后恢复',origin:item.uuid,
    img:item.img,transfer:false,disabled:false,changes:[],statuses:[],flags:{[ID]:{catnapRest:true}}}]);
  guard();if (!e) stale();
  const mark={...r,e,revision:e._stats?.modifiedTime};
  if (!own(ctx,mark)) stale();
  rested.set(e,mark);
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  const name=String(r.token.document.name).replace(/[<>&@"'\[]/g,c=>'&#'+c.charCodeAt(0)+';');
  if (!actor.isOwner || !actor.shortRest || !await dialog?.confirm?.({window:{title:'小憩术 · 核对短休'},
    content:'<p>'+name+' 已完成十分钟小憩。现在结算原生短休恢复？不自动消耗生命骰，也不推进世界时间。</p>',
    defaultYes:false,rejectClose:false})) return env.warn('小憩已完成，请在原生角色卡核对短休与生命骰。');
  guard();if (!own(ctx,mark) || !(actor.system.attributes.hp.value>0) || !actor.isOwner) stale();
  let completed;
  const h=env.hooks.on('dnd5e.restCompleted',(a,result,config)=>{
    if (a===actor && result.type==='short' && config?.duration===10 && config.advanceTime===false) completed=result;
  });
  try {
    const result=await actor.shortRest({advanceTime:false,autoHD:false,newDay:false,duration:10,chat:false,dialog:false});
    guard();if (!result || completed!==result || !own(ctx,mark)) stale();
    env.warn('小憩术已确认原生短休，额外消耗生命骰请 GM 核对。');
  } finally {env.hooks.off('dnd5e.restCompleted',h);}
}

export function installCatnap(env) {
  const {hooks,areas,getContext}=env;
  hooks.on('deleteActiveEffect',e=>{sleepers.delete(e);rested.delete(e);});
  hooks.on('canvasTearDown',()=>{sleepers.clear();rested.clear();});
  hooks.on('dnd5e.damageActor',(actor,damage)=>{
    if (!(damage?.total<0)) return;
    for (const r of sleepers.values()) if (r.actor===actor && !r.woke && own(getContext(),r)) {
      r.woke=true;
      areas.enqueue((ctx,c,guard)=>finishNap(ctx,env,r,guard),r.combat);
    }
  });
  hooks.on('dnd5e.restCompleted',(actor,result)=>{
    if (result?.type!=='long') return;
    for (const [e,r] of rested) if (r.actor===actor && own(getContext(),r))
      areas.enqueue(async(ctx,c,guard)=>{if (own(ctx,r)) await dropTrait(e,guard);},r.combat);
  });
}
