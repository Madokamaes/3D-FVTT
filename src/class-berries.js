import { ATTACK_MODULE as ID, freeHand } from './combat-loadout.js';
import { gameRules } from './combat-rulings.js';
import { activeGM } from './combat-resources.js';
import { healActor } from './combat-impact.js';
import { dropTrait } from './class-features.js';
import { healingTarget } from './class-prepared-healing.js';

// Never run the old createItem command. Every batch is backed by a new
// receipt on the GM who actually saw the cast and each later transfer.
const batches=new Map(), data=e=>e.flags?.[ID]?.berries;
const fail=()=>{throw Error('神莓数量、持有者或时限无法确认，请 GM 核对');};
const title=n=>'神莓 × '+n;
function issued(ctx,r) {
  const d=r && data(r.e);
  return d && activeGM(ctx.game) && ctx.game.user===r.gm && r.actor.effects.get(r.e.id)===r.e &&
    r.e.parent===r.actor && !r.e.disabled && !r.e.isSuppressed && r.revision===r.e._stats?.modifiedTime &&
    r.e.origin===r.item.uuid && d.cast===r.cast && d.count===r.count && d.expires===r.expires;
}
async function create(ctx,actor,item,cast,count,expires,guard) {
  const startTime=ctx.game.time.worldTime;
  guard();if (!activeGM(ctx.game) || !(startTime<expires) || !Number.isInteger(count) || count<1 || count>10) fail();
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:title(count),img:item.img,origin:item.uuid,
    transfer:false,disabled:false,statuses:[],changes:[],duration:{startTime,seconds:expires-startTime},
    flags:{[ID]:{berries:{cast,count,expires}}}}]);
  guard();
  const r={actor,item,cast,e,count,expires,gm:ctx.game.user,revision:e?._stats?.modifiedTime,combat:ctx.game.combat};
  if (!e || !issued(ctx,r)) fail();
  batches.set(e,r);
}
export async function makeBerries(ctx,cast,guard) {
  await create(ctx,cast.turn.actor,cast.spell.item,cast.id,10,ctx.game.time.worldTime+86400,guard);
  return {audit:['获得 10 枚神莓，24 小时后失效'],hits:[{token:cast.turn.source,row:{effects:[title(10)]}}]};
}
export function berryChoices(ctx,turn) {
  const list=[];
  for (const e of turn.actor.effects.values()) {
    const d=data(e);
    if (!d || e.disabled || e.isSuppressed || !Number.isInteger(d.count) || d.count<1 || d.count>10 ||
      !(d.expires>ctx.game.time.worldTime) || activeGM(ctx.game) && !issued(ctx,batches.get(e))) continue;
    list.push({key:'eat-goodberry',title:'吃一枚神莓',price:'action',target:'self',receipt:e.id,
      disabled:turn.action?'本回合动作已用':'',long:{berries:true,e,follow:true},detail:'恢复 1 点生命 · 剩余 '+d.count+' 枚'},
    {key:'hand-goodberry',title:'交出一枚神莓',price:'free',target:'ally',range:5,receipt:e.id,
      long:{berries:true,e,follow:true,give:true},detail:(gameRules(ctx)?'双方需空手，每回合可转交一次':'由 GM 核对本轮物件互动和空手')+' · 剩余 '+d.count+' 枚'});
  }
  return list;
}
export function useBerry(ctx,turn,action,target,verify) {
  const {e,give}=action.long, actor=target.document.actor;
  if (give && actor===turn.actor) throw Error('请选择触及范围内的另一位同伴');
  if (!give) healingTarget(turn,actor);
  const auto=give && gameRules(ctx);
  if (auto && (turn.record?.techniques?.includes('hand-goodberry') || !freeHand(turn.actor) || !freeHand(actor)))
    throw Error('转交神莓需要双方各有一只空手，每回合只可转交一次');
  const patch=auto?{techniques:[...(turn.record?.techniques??[]),'hand-goodberry']}:give?{}:{action:'other'};
  return {action,target,patch,async run(env,guard) {
    const r=batches.get(e), check=()=>{
      guard();verify(target);
      if (!issued(ctx,r) || r.actor!==turn.actor || target.document.actor!==actor || ctx.game.time.worldTime>=r.expires) fail();
    };
    check();
    if (give && !auto) {
      const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({window:{title:'交出一枚神莓'},
        content:'<p>请核对可用的物件互动、空手和交接意愿。确认后只转交一枚，不会自动使用。</p>',defaultYes:false,rejectClose:false});
      check();if (!ok) return {hits:[],audit:['取消转交，未消耗神莓']};
    } else if (!give) healingTarget(turn,actor);
    batches.delete(e);
    const count=r.count-1;
    if (count) {
      await e.update({name:title(count),['flags.'+ID+'.berries.count']:count});
      guard();r.count=count;r.revision=e._stats?.modifiedTime;
      if (!issued(ctx,r)) fail();
      batches.set(e,r);
    } else await dropTrait(e,guard);
    if (give) await create(ctx,actor,r.item,r.cast,1,r.expires,guard);
    const row=give?{effects:['收到一枚神莓']}:await healActor(actor,1,'healing',env.hooks,guard);
    return {hits:[{token:target,row}],audit:['本批剩余 '+count+' 枚']};
  }};
}
export function installBerries({hooks,areas,getContext}) {
  hooks.on('deleteActiveEffect',e=>{batches.delete(e);});
  hooks.on('updateWorldTime',()=>{
    if (!batches.size) return;
    const ctx=getContext();
    for (const [e,r] of batches) if (ctx.game.time.worldTime>=r.expires && issued(ctx,r))
      areas.enqueue(async(live,c,guard)=>{
        if (issued(live,r) && live.game.time.worldTime>=r.expires) await dropTrait(e,guard);
      },r.combat);
  });
  hooks.on('canvasTearDown',()=>{batches.clear();});
}
