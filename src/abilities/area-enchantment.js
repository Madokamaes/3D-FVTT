import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { activeGM } from '../combat-resources.js';
import { feet } from '../basic-attack-rules.js';
import { spellCost } from '../spell-activity.js';
import { planSpell } from '../spell-targets.js';
import { conditionOf,conditionSource,conditionData,applyConditions,effectsOf,removeConditions } from '../spell-effects.js';
import { spellSuppressed } from '../spell-barriers.js';
import { rollSave } from '../spell-saves.js';
import { saveRolls } from '../class-inspiration.js';
import { liveAura,auraTarget,auraPulse } from './aura-pulse.js';
import { attitudes,authority,check,confirm,directedCard,directedSpell } from './directed-cards.js';
import { seesPoint } from './directed-motion.js';
import { chooseBodies } from './zone-cycles.js';

const id='antipathysympathy',sessions=new WeakMap();
const center=p=>({...p.point,elevation:p.point.elevation+p.spell.shape.depth/2});
const tracked=(ctx,cast)=>sessions.get(cast.doc)?.user===ctx.game.user && activeGM(ctx.game);
const registered=turn=>!!turn.combat.flags?.[ID]?.enchantments?.[turn.actor.id] ||
  Object.values(turn.combat.flags?.[ID]?.areas??{}).some(r=>r.actor===turn.actor.id && r.long?.id===id);
const immunity=c=>({round:c.round+10,index:c.turn});

async function designate(ctx,cast,guard) {
  const all=ctx.canvas.tokens.placeables.filter(t=>t.document?.actor && t.document.parent===cast.turn.scene &&
    !t.isPreview && !t.document.actor.statuses.has('dead') && cast.turn.combat.turns.some(u=>u.tokenId===t.id))
    .map(token=>({token,actor:token.document.actor}));
  check(all.length<=64,'指定种类的参战者超过自动处理上限');
  const selected=await chooseBodies(ctx,'嫌恶术／关怀术','请主 GM 勾选符合施法时指定的智慧生物种类的全部参战者。名单仅保存在当前 GM 会话中。',all,64,guard);
  check(new Set(selected.map(e=>e.actor)).size===selected.length && selected.every(e=>e.token.document.actor===e.actor));
  return selected;
}

// A subject remains susceptible after losing contact. It automatically
// resumes the existing compulsion on return unless a save ended the spell
// for it. A fresh success grants ten complete rounds of immunity.
async function reconcile(ctx,env,cast,guard,only,ending=false) {
  const {turn,doc,plan,spell}=cast,c=turn.combat,s=sessions.get(doc),point=center(plan);
  if (!tracked(ctx,cast)) return;
  const live=entry=>{
    guard();authority(ctx,turn);
    check(liveAura(ctx,cast.id)?.doc===doc && (!entry || entry.actor===entry.token.document.actor));
  };
  const initial=[];
  for (const [t,state] of s.subjects) {
    if (only && only!==t || ctx.canvas.tokens.get(t.id)!==t || t.document.actor!==state.actor || state.manual) continue;
    if (state.until && (c.round<state.until.round || c.round===state.until.round && c.turn<state.until.index)) continue;
    const entry=auraTarget(ctx,cast,t);
    if (!entry) continue;
    const {body,actor}=entry,g=plan.grid,size=spell.shape.size;
    const gap=(x,y,b)=>Math.max(0,Math.abs(x-y)*g.distance/g.size-(size+b)/2);
    const range=Math.hypot(gap(point.x,body.x,body.width),gap(point.y,body.y,body.depth),
      Math.max(0,body.elevation-point.elevation-size/2,point.elevation-size/2-body.top))*feet(g.units);
    const suppressed=spellSuppressed(plan.fields,{...point,top:point.elevation});
    const active=!suppressed && (range<=60.0001 || seesPoint(ctx,t,point));
    if (!state.affected) {
      if (active) initial.push(entry);
      continue;
    }
    live(entry);
    const marks=effectsOf(actor).filter(e=>conditionOf(e)?.cast===cast.id);
    check(marks.every(e=>conditionSource(e)?.actor===actor && conditionSource(e)?.target===t && !e.transfer));
    if (!active) {
      if (marks.length) await removeConditions(actor,marks,live);
      if (ending && !suppressed && state.tried!==c.round+'/'+c.turn) {
        state.tried=c.round+'/'+c.turn;
        const save=await rollSave(actor,entry.save,ctx,()=>live(entry));
        live(entry);
        if (save.success) {state.affected=false;state.until=immunity(c);}
        await env.post({whisper:[ctx.game.user.id],speaker:{scene:turn.scene.id,token:t.id},
          content:'离开结界 · '+save.label+(save.success?'，一分钟内免疫':'，再次接近或看见结界时恢复影响'),rolls:saveRolls(save)});
      }
    } else if (!marks.length) {
      cast.conditions??=await conditionData(ctx,spell);
      await applyConditions(ctx,cast,entry,false,live);
    }
  }
  if (!initial.length) return;
  for (const e of initial) s.subjects.get(e.token).manual=true;
  const rows=await auraPulse(ctx,env,cast,initial,live,attitudes[spell.long.variant]);
  for (const row of rows) {
    if (!row.save) continue;
    const state=s.subjects.get(row.entry.token);
    state.manual=false;state.affected=!row.save.success;
    if (row.save.success) state.until=immunity(c);
  }
}
function queue(ctx,env,only,ending=false) {
  const combat=ctx.game.combat;
  if (!activeGM(ctx.game) || !combat?.started || !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'))) return;
  for (const [key,ref] of Object.entries(combat.flags?.[ID]?.areas??{})) {
    if (ref.long?.id!==id || ref.scene!==ctx.canvas.scene?.id) continue;
    const s=sessions.get(ctx.canvas.scene.templates.get(ref.template));
    if (!s || s.user!==ctx.game.user || only && !s.subjects.has(only)) continue;
    const {round,turn}=combat;
    env.areas.enqueue(async(ctx,c,guard)=>{
      const cast=liveAura(ctx,key);
      if (!cast || !tracked(ctx,cast)) return;
      const checkLive=()=>{guard();check(ctx.game.combat===combat && c.round===round && c.turn===turn);};
      await reconcile(ctx,env,cast,checkLive,only,ending);
    },combat);
  }
}

export function installEnchantment(env) {
  const {hooks,getContext}=env;
  hooks.on('combatTurnChange',(c,prev,next)=>{
    const ctx=getContext();
    if (!c.started || !next?.tokenId || ctx.game.combat!==c) return;
    const before=prev?.tokenId && ctx.canvas.tokens.get(prev.tokenId),after=ctx.canvas.tokens.get(next.tokenId);
    if (before) queue(ctx,env,before,true);
    if (after) queue(ctx,env,after);
  });
  hooks.on('moveToken',(d,m)=>{
    const ctx=getContext(),t=ctx.canvas.tokens.get(d.id);
    if (t?.document===d && m?.id && m.passed?.waypoints?.length) queue(ctx,env,t);
  });
}

export function planEnchantment(ctx,turn,card,request,user,prior=false) {
  const a=card.activity,item=a.item,level=prior?8:spellCost(a,request.slot,ctx.game).level;
  const ref={item:item.id,level,long:{id,dc:a.save.dc.value,variant:request.variant}};
  const spell=directedSpell(ctx,turn,a,ref);
  const verify=()=>{
    authority(ctx,turn,user);
    check(!prior || !registered(turn),'该施法者已经登记过结界');
    check(ref.long.dc===a.save.dc.value && item===turn.actor.items.get(item.id) && directedCard(ctx.game,a)?.id===id);
    const plan=planSpell(ctx,turn,spell,request.zonePoint,{execute:true,user});
    check(!plan.reason,plan.reason);
    return plan;
  };
  verify();
  let selected;
  return {verify,async approve(){
    const label=attitudes[ref.long.variant],title=(prior?'登记已施放结界 · ':'完成施法 · ')+label;
    if (!await confirm(title,(prior?'仅允许主 GM 登记已经完成一小时施法、已实际扣费且尚在十天期限内的既有结界。同一施法者本场战斗仅能登记一次。':
      '本次施法耗时一小时，十天期限由 GM 维护。')+'仅处理固定 5 尺立方区域。请 GM 确认指定种类、接近与远离的安全路径。')) return false;
    selected=await designate(ctx,{turn},verify);
    return true;
  },async run(env,cast,guard,result){
    guard();const plan=verify();
    check(Array.isArray(selected) && selected.every(e=>e.token.document.actor===e.actor));
    if (prior) {
      await turn.combat.setFlag(ID,'enchantments.'+turn.actor.id,cast.id);
      guard();authority(ctx,turn,user);
      check(turn.combat.flags[ID]?.enchantments?.[turn.actor.id]===cast.id);
    }
    await env.areas.create({...cast,spell,plan},guard);
    const current=liveAura(ctx,cast.id);
    check(current);
    sessions.set(current.doc,{user,subjects:new Map(selected.map(({token,actor})=>[token,{actor}]))});
    await reconcile(ctx,env,current,guard);
    result.audit.push((prior?'主 GM 确认既有结界，未重复扣费':'已完成一小时施法')+' · '+attitudes[ref.long.variant]);
    return result;
  }};
}

export function enchantmentActions(ctx,turn) {
  const result=[];
  if (registered(turn)) {
    for (const [key,ref] of Object.entries(turn.combat.flags?.[ID]?.areas??{})) {
      if (ref.long?.id!==id || ref.source!==turn.source.id) continue;
      const session=sessions.get(turn.scene.templates.get(ref.template));
      if (session?.user!==ctx.game.user) continue;
      result.push({key:'add-enchantment-subjects',receipt:key,title:'结界 · 补充指定种类的生物',price:'free',target:'self',
        detail:'主 GM 核对后来加入战斗的同种生物。已登记成员不会重掷。',long:{directed:true,follow:true,aura:true,add:true}});
    }
    return result;
  }
  for (const item of turn.actor.items.values()) {
    if (item.type!=='spell' || item.system.identifier!==id) continue;
    const a=item.system.activities.get('dnd5eactivity000'),card=a && directedCard(ctx.game,a);
    if (!card) continue;
    for (const variant of Object.keys(attitudes)) result.push({key:'confirm-enchantment-'+variant,item,
      price:'free',target:'self',title:'GM 登记既有结界 · '+attitudes[variant],
      detail:'只登记已完成施法且已扣费的效果。每名施法者每场战斗一次，不用于新施法。',
      long:{directed:true,follow:true,aura:true,variant,card:{...card,activity:a},points:card.points}});
    break;
  }
  return result;
}

export function followEnchantment(ctx,turn,action,target,request,user) {
  authority(ctx,turn,user);
  const {add,variant,card}=action.long;
  check(target===turn.source);
  if (add) return {action,target,patch:{},async run(env,guard){
    const cast=liveAura(ctx,action.receipt);
    check(cast && tracked(ctx,cast) && cast.turn.source===turn.source);
    const verify=()=>{guard();authority(ctx,turn,user);check(liveAura(ctx,cast.id)?.doc===cast.doc);};
    const list=await designate(ctx,cast,verify),session=sessions.get(cast.doc);
    for (const {token,actor} of list) if (!session.subjects.has(token)) session.subjects.set(token,{actor});
    await reconcile(ctx,env,cast,verify);
    return {hits:[],rolls:[],audit:['主 GM 已核实结界生物种类']};
  }};
  const plan=planEnchantment(ctx,turn,card,{variant,zonePoint:request.points?.[0]},user,true);
  return {action,target,patch:{},async run(env,guard) {
    guard();const result={hits:[],rolls:[],audit:[]};
    if (!await plan.approve()) {result.audit.push('已取消登记');return result;}
    guard();return plan.run(env,{id:env.newId(),turn},guard,result);
  }};
}
