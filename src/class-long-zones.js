import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM,tokenResources } from './combat-resources.js';
import { obscured } from './basic-attack.js';
import { spellCost } from './spell-activity.js';
import { planSpell,targetingContext } from './spell-targets.js';
import { spellBody } from './spell-volume.js';
import { wallEffects,spellSuppressed } from './spell-barriers.js';
import { zoneCard as longCard,longZoneSpell } from './abilities/long-zone-profiles.js';
import { pillarCard,planPillars } from './abilities/earth-pillars.js';
import { directedCard } from './abilities/directed-cards.js';
import { preparedCard } from './abilities/prepared-cards.js';
import { planGrowth } from './abilities/plant-growth.js';
import { planPrepared,priorActions,followPrior } from './abilities/prepared-zones.js';
import { installSnare,snareActions,followSnare } from './abilities/snare.js';
import { planCompulsion,compulsionActions,planSteering,installCompulsion } from './abilities/compulsion.js';
import { planDragon,dragonActions,followDragon } from './abilities/illusory-dragon.js';
import { planEnchantment,enchantmentActions,followEnchantment,installEnchantment } from './abilities/area-enchantment.js';

export const zoneCard=(game,a)=>activeGM(game) && (a?.item?.system?.identifier==='bones-of-the-earth'?
  pillarCard(game,a):longCard(game,a) || directedCard(game,a) || preparedCard(game,a));
export const zoneChoices=(ctx,turn)=>activeGM(ctx.game)?[
  ...compulsionActions(ctx,turn),...dragonActions(ctx,turn),...enchantmentActions(ctx,turn),
  ...priorActions(ctx,turn),...snareActions(ctx,turn)
]:[];
export function followZone(ctx,turn,action,target,request,user) {
  if (action.long.prior) return followPrior(ctx,turn,action,target,request,user);
  if (action.long.snare) return followSnare(ctx,turn,action,target,user);
  if (action.long.aura) return followEnchantment(ctx,turn,action,target,request,user);
  if (action.long.dragon) return followDragon(ctx,turn,action,target,request,user);
  return planSteering(ctx,turn,action,target,request,user);
}
const pending=new WeakMap();
const check=(ok,label='长施法位置、来源或 GM 已变化，请核对')=>{if (!ok) throw Error(label);};
const confirm=(title,content)=>globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window:{title},content:'<p>'+content+'</p>',defaultYes:false,rejectClose:false});
const authorized=(ctx,turn,user)=>activeGM(ctx.game) && ctx.game.user===user && user.isGM && !ctx.game.paused &&
  ctx.game.socket?.connected && ctx.canvas?.ready && ctx.canvas.scene===turn.scene && ctx.game.combat===turn.combat &&
  turn.combat.started && ctx.canvas.tokens.get(turn.source.id)===turn.source && turn.source.document.actor===turn.actor &&
  ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'));

function placement(ctx,turn,card,request,user,ref) {
  check(authorized(ctx,turn,user),'请主 GM 选择并确认长施法落点');
  const spell=longZoneSpell(ctx,turn,card.activity,ref);
  const {x,y,elevation}=request.zonePoint??{};
  check([x,y,elevation].every(Number.isFinite),'请重新选择地面');
  const body=spellBody(turn.source,turn.scene.grid),dx=x-body.x,dy=y-body.y;
  const point={x,y,elevation,direction:card.focus && Math.abs(dx)>1?90:0};
  const plan=planSpell(ctx,turn,spell,point,{execute:true,user});
  check(!plan.reason,plan.reason);
  if (card.focus) {
    check(ctx.allowMovement && (Math.abs(dx)<=1)!==(Math.abs(dy)<=1),'海啸需要启用移动，落点须与施法者位于同一横排或纵列');
    const dest={...plan.point,top:plan.point.elevation};
    check(!turn.actor.statuses.has('blinded') && !obscured(turn.scene,body,turn.actor.statuses) &&
      !obscured(turn.scene,dest) && !wallEffects(ctx,body,dest).opaque,'施法者必须看见海啸起点');
  }
  return {spell,plan,stamp:JSON.stringify([plan.point,plan.spell.shape,card.activity.save.dc.value])};
}

export function planZone(ctx,turn,card,request,user) {
  if (card.id==='plant-growth') return planGrowth(ctx,turn,card,request,user);
  if (card.prepared) return planPrepared(ctx,turn,card,request,user);
  if (card.id==='bones-of-the-earth') return planPillars(ctx,turn,card,request,user);
  if (card.id==='compulsion') return planCompulsion(ctx,turn,card,request,user);
  if (card.id==='illusory-dragon') return planDragon(ctx,turn,card,request,user);
  if (card.id==='antipathysympathy') return planEnchantment(ctx,turn,card,request,user);
  const a=card.activity,{item}=a,ref={item:item.id,level:spellCost(a,request.slot,ctx.game).level,
    long:{id:card.id,dc:a.save.dc.value,variant:request.variant,step:0,drop:0}};
  const original=placement(ctx,turn,card,request,user,ref),revision=item._stats?.modifiedTime;
  const verify=()=>check(revision===item._stats?.modifiedTime && ref.long.variant===request.variant &&
    original.stamp===placement(ctx,turn,card,request,user,ref).stamp);
  const label=card.variants[ref.long.variant];
  return {verify,approve:()=>confirm(card.title+' · '+label,card.focus?
    '仅开阔同高地面。水墙厚 50 尺、高 300 尺，每回合沿原轴远离施法者。请确认后续推进路径。遇到阻挡、空中生物或改变方向时需人工核对。':
    '仅固定地面符文。原卡列出水银、磷及价值 1000 gp 的钻石与蛋白石粉末，按团规不检查、不扣除。触发条件和侦查由 GM 判定。仅本场战斗、当前主 GM 会话可用私密聊天卡触发。'),
    async run(env,cast,guard,result) {
      guard();verify();
      check(cast.spell.cost.level===ref.level && cast.spell.item===item && !turn.combat.flags?.[ID]?.areas?.[cast.id]);
      if (card.focus) {
        await env.areas.create({...cast,...original},guard);
        result.audit.push('海啸已建立 · '+label+'，水墙持续至多六轮');
      } else {
        // Do not expose the glyph location via shared templates or flags.
        // Store only an opaque, session-bound id in a private GM message.
        if (!pending.has(turn.combat)) pending.set(turn.combat,new Map());
        const list=pending.get(turn.combat),id=cast.id;
        check(!list.has(id));
        const record={user,turn,a,item,ref,revision,point:original.plan.point,id,label};
        list.set(id,record);
        try {
          const p=record.point;
          record.message=await env.post({whisper:[user.id],speaker:{scene:turn.scene.id,token:turn.source.id},
            content:'徽记术 · '+label+' · 坐标 '+p.x+' / '+p.y+'，高度 '+p.elevation+'。条件满足时触发。',
            flags:{[ID]:{glyph:id}}});
          guard();check(record.message?.id);
        } catch(error) {list.delete(id);throw error;}
        result.audit.push('已完成铭刻。主 GM 在条件满足时通过私密聊天卡触发');
      }
      return result;
    }};
}

export async function triggerGlyph(env,message) {
  const ctx=env.getContext(),c=ctx.game.combat,id=message?.flags?.[ID]?.glyph,list=pending.get(c),r=list?.get(id);
  check(r && r.message===message && !r.busy && !env.busy() && !env.areas.busy && authorized(ctx,r.turn,r.user),
    '该符文不可用，需核对原 GM、战斗和铭刻记录');
  r.busy=true;
  try {
    if (!await confirm('徽记术 · '+r.label,'请确认符文未解除且触发条件成立。所有在 60 尺内的生物都会受到影响，战斗中持续十分钟。恐惧符文的弃物和逃离由 GM 处理。')) return;
    const {turn:{source},ref,point,item,a}=r;
    const turn=tokenResources(ctx,source),round=c.round,index=c.turn;
    const guard=()=>{
      check(turn && authorized(env.getContext(),r.turn,r.user) && round===c.round && index===c.turn &&
        item._stats?.modifiedTime===r.revision && item.system.activities.get(a.id)===a &&
        turn.actor.items.get(item.id)===item);
    };
    guard();check(list.get(id)===r && !c.flags?.[ID]?.areas?.[id] && !env.busy() && !env.areas.busy);
    const spell=longZoneSpell(ctx,turn,a,ref),plan=targetingContext(ctx,source,spell,point);
    check(!spellSuppressed(plan.fields,{...point,top:point.elevation}),'反魔法场正在压制符文');
    list.delete(id);
    env.areas.enqueue(async()=>{
      guard();
      await env.areas.create({id,turn,spell,plan:{...plan,point}},guard);
    },c);
    return true;
  } finally {r.busy=false;}
}

export function installZones(env) {
  installSnare(env);
  installCompulsion(env);
  installEnchantment(env);
  env.hooks.on('renderChatMessageHTML',(message,root)=>{
    const id=message?.flags?.[ID]?.glyph,ctx=env.getContext();
    if (!id || !activeGM(ctx.game) || !message.author?.isGM || !message.isContentVisible ||
        !pending.get(ctx.game.combat)?.has(id) || !root?.ownerDocument || root.querySelector('[data-fvtt3d-glyph]')) return;
    const button=root.ownerDocument.createElement('button');
    button.type='button';button.dataset.fvtt3dGlyph='';button.textContent='触发符文 · GM';
    button.addEventListener('click',async()=>{
      try {if (await triggerGlyph(env,message)) button.disabled=true;}
      catch(error) {env.warn(error.message);}
    });
    (root.querySelector('.message-content')??root).append(button);
  });
  env.hooks.on('deleteCombat',c=>pending.delete(c));
  env.hooks.on('updateCombat',c=>{if (!c.started) pending.delete(c);});
}
