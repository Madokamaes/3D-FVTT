import { creatureType } from './combat-creature.js';
import { activeGM } from './combat-resources.js';
import { grantTrait, dropTrait, ongoing, trait } from './class-features.js';
import { awarenessSpells } from './class-bindings.js';
import { concentrating } from './spell-damage.js';
import { isScripted } from './combat-compat.js';

const sense='beast-sense', perceive='through-beast', records=new WeakMap();
const titles=['动物交谈','野兽知觉','植物交谈','生物定位术','问道自然'];
const pages=[277,234,277,256,224];
const decisions=[
  '十分钟内可以理解野兽并用语言交流。见闻与能否说服由 GM 裁定',
  '触碰一只自愿野兽。保持专注期间可用动作切换感官，视野和听觉内容由 GM 转述',
  '十分钟内可与 30 尺内的植物交流。地形、枝蔓与受困生物请 GM 核对',
  '专注期间请 GM 核对熟悉的生物、千尺范围、原本形态与流水阻挡。只转述方位及移动方向',
  'GM 核对自然环境。地表三英里、天然地下区域三百尺，最多三类信息。建筑覆盖区域无效'
];
export function awarenessCard(a) {
  const s=a.item.system,id=s.identifier,i=awarenessSpells.indexOf(id);
  if (i<0) return;
  const focus=i===1 || i===3, long=i===4;
  if (s.source?.rules!=='2014' || s.source.custom!=='PHB pg. '+pages[i] || s.source.revision!==1 ||
    a.id!=='dnd5eactivity000' || a.type!=='utility' || s.level!==i+1 || s.uses?.max || a.uses?.max ||
    a.activation.type!==(long?'minute':'action') || (a.activation.value??1)!==1 || a.range.units!==(i===1?'touch':'self') ||
    !!a.requiresConcentration!==focus || a.effects?.length || a.item.effects?.size || a.roll?.formula ||
    s.materials?.consumed || s.materials?.cost || a.consumption?.scaling?.allowed ||
    s.duration.units!==(long?'inst':focus?'hour':'minute') || !long && Number(s.duration.value)!==(focus?1:10)) return;
  const other=s.activities.get('dnd5eactivity100');
  if (id===sense) {
    // The second save is unrelated to the willing beast described in this printing.
    if (s.activities.size!==2 || !other || other.type!=='save' || isScripted(a.item,other) ||
      other.consumption?.targets?.length || other.effects?.length || other.uses?.max) return;
  } else if (s.activities.size!==1) return;
  return {id,title:titles[i],awareness:true,corrected:decisions[i],self:id!==sense,range:id===sense?5:0,
    rounds:long?10:1,duration:long?0:focus?600:100,focus};
}
export function awareTarget(turn,card,token) {
  if (card.id!==sense) return;
  const actor=token.document.actor;
  if (token===turn.source || actor===turn.actor || creatureType(actor)!=='beast' ||
    !(actor.system.attributes.hp.value>0)) throw Error('请选择五尺内另一只自愿且存活的野兽');
}
export async function grantAwareness(ctx,cast,token,guard,result) {
  const {turn,spell,focus,card}=cast, {actor,source}=turn;
  result.audit.push(card.corrected);
  if (!card.duration) return result;
  const e=await grantTrait(turn,actor,card.id,card.title,{item:spell.item,rounds:card.duration,focus,
    data:{target:token.id}},guard);
  if (!e) throw Error('未确认感知法术效果');
  if (card.id===sense) records.set(e,{target:token,animal:token.document.actor,gm:ctx.game.user,focus,source,
    actor,combat:turn.combat,item:spell.item,version:spell.item._stats?.modifiedTime,revision:e._stats?.modifiedTime});
  result.hits.push({token:source,row:{effects:[card.title+' · '+(card.duration===100?'十分钟':'专注一小时')]}});
  return result;
}
function proof(ctx,turn,e) {
  const r=e && records.get(e);
  if (!r || r.gm!==ctx.game.user || !activeGM(ctx.game) || r.source!==turn.source || r.actor!==turn.actor ||
    r.combat!==turn.combat || r.item!==r.actor.items.get(r.item.id) || r.item._stats?.modifiedTime!==r.version ||
    r.actor.effects.get(e.id)!==e || e._stats?.modifiedTime!==r.revision || r.focus.id!==trait(e).focus ||
    !concentrating(r.actor).includes(r.focus) || r.focus.disabled || r.focus.isSuppressed) return;
  return r;
}
export function beastChoice(ctx,turn) {
  const e=ongoing(turn.actor,sense), m=trait(e);
  if (!m || m.combat!==turn.combat.id || m.source!==turn.source.id ||
    activeGM(ctx.game) && !proof(ctx,turn,e)) return [];
  const back=!!ongoing(turn.actor,perceive);
  return [{key:perceive,title:back?'野兽知觉 · 恢复本体感官':'野兽知觉 · 切换至野兽感官',
    receipt:e.id,price:'action',target:'self',disabled:turn.action?'动作已用':'',
    detail:'由 GM 转述野兽感知的内容，不改变原生玩家视野'}];
}
export function planPerception(ctx,turn,action) {
  const {actor,source}=turn,e=ongoing(actor,sense),current=ongoing(actor,perceive);
  return {action,target:source,patch:{action:'other'},async run(env,guard){
    const r=proof(ctx,turn,e);
    if (!r || e.id!==action.receipt || ongoing(actor,perceive)!==current) throw Error('野兽知觉来源已变化');
    if (current) {
      if (r.current!==current) throw Error('请在角色卡核对已有感官状态');
      await dropTrait(current,guard);r.current=null;
    } else {
      if (ctx.canvas.tokens.get(r.target.id)!==r.target || r.target.document.actor!==r.animal ||
        r.animal.statuses.has('dead') || creatureType(r.animal)!=='beast') throw Error('请 GM 核对野兽当前状态');
      const statuses=['blinded','deafened'].filter(k=>!actor.system.traits?.ci?.value?.has(k));
      r.current=await grantTrait(turn,actor,perceive,'野兽知觉 · 本体感官受限',{item:r.item,
        focus:r.focus,rounds:trait(e).start+600-turn.combat.round,statuses},guard);
      if (!r.current) throw Error('未确认野兽知觉感官状态');
    }
    return {hits:[{token:source,row:{effects:[action.title]}}],rolls:[]};
  }};
}
