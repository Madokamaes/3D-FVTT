import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, silenced, spellLimit, spellPayment } from './combat-resources.js';
import { isScripted,legacyActive } from './combat-compat.js';
import { feat,levelOf,nativeForm } from './class-features.js';
import { identity, legacyShapeFeature, oldShapePool, payCompanion } from './class-wild-resource.js';
import { counterSpell } from './spell-counter.js';
import { prepareSummon,summonCard,maySummon } from './class-native-summon.js';
import { gameRules } from './combat-rulings.js';

const pack='dnd5e_classpack.new-icon', familiar='daB7oGSKy1BglKlt', profile='J65fm8MnaL3Iqttr';
const actionCast=item=>({item,activation:{type:'action'}});
const original=actor=>[...actor.items.values()].find(i=>i.type==='spell' && identity(i,pack,familiar));
function candidate(ctx,turn) {
  const {game}=ctx,{actor}=turn,level=levelOf(actor,'druid');
  if (level<2 || !maySummon(game,turn,game.user,gameRules(ctx)) || turn.action || nativeForm(actor) || silenced(actor) ||
      legacyActive(game) || game.modules?.get('dae')?.active || game.settings.get(ID,'spatialSpells')==='off' ||
      !Number.isFinite(game.time?.worldTime)) return;
  const item=feat(actor,'wild-companion');
  if (!legacyShapeFeature(actor,item,true)) return;
  const pool=oldShapePool(game,actor);
  if (!pool || !pool.unlimited && pool.before<1) return;
  const owned=original(actor), collection=game.packs?.get(pack);
  if (!owned && typeof collection?.getDocument!=='function') return;
  const reason=spellLimit(game,turn,actionCast(owned??{type:'spell',system:{level:1}}),false);
  if (reason) return;
  return {item,pool,owned,collection,hours:Math.floor(level/2)};
}
export function wildCompanionChoice(ctx,turn) {
  const cast=candidate(ctx,turn);
  return cast && {key:'wild-companion',title:'荒野伙伴',item:cast.item,wild:cast,target:'self',price:'action',
    detail:(cast.pool.unlimited?'大德鲁伊 · 不限次数':'1 次荒野形态 · 余 '+cast.pool.before+'/2')+' · 精类魔宠 · '+cast.hours+' 小时 · '+
      (gameRules(ctx)?'使用原卡首个形态，在 10 尺内自动放置':'GM 核对形态后放在 10 尺内')};
}

// A character need not know the wizard spell. If there is no owned copy,
// prepare the exact referenced PHB item in memory with the feat as origin.
// Do not insert, prepare for casting, or consume a spell on the character.
async function source(ctx,turn,cast) {
  const {actor}=turn, {owned,collection,item}=cast;
  let spell=owned;
  if (!spell) {
    const doc=await collection.getDocument(familiar);
    const Item=(ctx.CONFIG??globalThis.CONFIG)?.Item?.documentClass;
    if (doc?.uuid!=='Compendium.'+pack+'.Item.'+familiar || doc.type!=='spell' || typeof Item!=='function') return;
    const data=doc.toObject();
    spell=new Item({...data,_id:item.id},{parent:actor});
    spell.prepareFinalAttributes?.();
    if (spell.uuid!==item.uuid || actor.items.get(item.id)!==item) return;
  }
  const activity=spell.system?.activities?.get(profile);
  if (!activity || spell.actor!==actor || spell.type!=='spell' || spell.flags?.[ID]?.combat?.require!=null ||
      activity.actor!==actor || activity.item!==spell || activity.getLinkedActivity?.() || isScripted(spell,activity) ||
      !spell.system.properties?.has('vocal') || !spell.system.properties.has('somatic') ||
      !spell.system.properties.has('material') || spell.system.identifier!=='find-familiar') return;
  const card=summonCard(ctx.game,activity);
  if (!card?.familiar || !card.variants?.fey || activity.availableProfiles?.length!==activity.profiles.length ||
      activity.profiles.some(p=>!p._id || !activity.availableProfiles.includes(p))) return;
  return {...card,activity,wild:true,duration:cast.hours*600};
}
async function choose(ctx,card,hours,unlimited) {
  const seen=new Set(), options=[];
  for (const p of card.activity.profiles) {
    if (seen.has(p.uuid)) continue;
    seen.add(p.uuid);
    const parts=p.uuid.split('.'), index=ctx.game.packs?.get(parts.slice(1,3).join('.'))?.index;
    const name=String(index?.get(parts.at(-1))?.name || p.name || '魔宠形态 '+(options.length+1))
      .replace(/[<>&\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
    options.push({id:p._id,name});
  }
  if (gameRules(ctx) || ctx.offlineCombat) return options[0]?.id;
  const pick=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:'荒野伙伴 · 主 GM 确认'},rejectClose:false,
    content:'<p>请确认没有已有魔宠，且能完成姿势成分。获得精类魔宠 '+hours+' 小时，生命归零时提前消失。'+
      '请在 10 尺内空地放置一枚独立棋子。确认后消耗动作'+(unlimited?'，大德鲁伊不限次数':'和一次荒野形态')+'，取消放置不返还。'+
      '魔宠不能攻击，传递法术、共享感官与提前遣返由 GM 管理。</p><label>外形<select name="formIndex">'+
      options.map((o,i)=>'<option value="'+i+'">'+o.name+'</option>').join('')+'</select></label>',
    ok:{label:'确认并施法',callback:(_,b)=>Number(b.form.elements.formIndex.value)}});
  return Number.isInteger(pick)?options[pick]?.id:undefined;
}
export function planWildCompanion(ctx,turn,action,user) {
  const {game}=ctx,{actor,source:target}=turn,{wild:cast}=action;
  const auto=gameRules(ctx);
  if (!activeGM(game) || !maySummon(game,turn,user,auto)) throw Error('荒野伙伴需要原生召唤权限与当前主 GM');
  const patch={};
  return {action,target,patch,async run(env,guard) {
    const result={rolls:[],hits:[],audit:[]};
    const cancel=reason=>{action.title='荒野伙伴 · 未施法';result.audit.push(reason);env.warn(reason);return result;};
    let card,summon;
    const live=()=>{
      guard();
      const c=candidate(ctx,turn);
      return gameRules(ctx)===auto && maySummon(game,turn,user,auto) && c?.item===cast.item && c.pool.item===cast.pool.item &&
        c.pool.before===cast.pool.before && c.pool.spent===cast.pool.spent && c.pool.unlimited===cast.pool.unlimited && c.owned===cast.owned &&
        c.collection===cast.collection && c.hours===cast.hours;
    };
    try {
      card=await source(ctx,turn,cast);
      if (!card || !live()) return cancel('未确认原生寻获魔宠卡、召唤权限或形态，未扣次数');
      const selected=await choose(ctx,card,cast.hours,cast.pool.unlimited);
      if (!selected || !live()) return cancel('已取消或行动状态变化，未扣次数');
      summon=prepareSummon(ctx,turn,card,card.activity,selected,user,1,'fey');
      if (auto && !await summon.approve()) return cancel('未确认召唤空地，未扣次数');
    } catch {guard();return cancel('请确认有可用的原版寻获魔宠、无已有魔宠且能召唤，未扣次数');}
    const {activity}=card, item=activity.item;
    const spell={item,activity,scaled:activity,cost:{level:1,base:1}};
    if (!live() || spellLimit(game,turn,actionCast(item),false)) return cancel('施法条件已变化，未扣次数');
    const counter=await counterSpell(ctx,turn,spell,env.reactions,guard);
    if (!live() || !summonCard(game,activity)) throw Error('施法期间来源或资源发生变化，请 GM 核对');
    summon.verify();
    await payCompanion(game,actor,cast.pool,guard);
    Object.assign(patch,spellPayment(turn,actionCast(item),false));
    for (const attempt of counter.attempts) {
      result.rolls.push(...[attempt.roll,attempt.bonus].filter(Boolean));
      result.audit.push('反制 · '+(attempt.stopped?'生效':'失败'));
    }
    if (counter.stopped) {result.audit.push('已被反制');return result;}
    guard();
    result.audit.push(await summon.place(env,guard,{turn,spell,card},result));
    return result;
  }};
}
