import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { recordFor, spellRestriction } from './combat-resources.js';
import { combatRoll } from './combat-impact.js';
import { beaconHeal } from './class-beacon.js';

const query=ID+'.bloomDice';
const elapsed=game=>game.time?.serverTime??Date.now();
const timeout=20000;
const known=new Set([4,6,8,10,12,20]);

// A creature can decline. This is neither a reaction nor a short rest, so
// use its real remaining dice, with the caster's modifier exactly once.
function pool(actor) {
  const hd=actor.system.attributes.hd;
  const docs=actor.type==='npc'?[actor]:hd?.classes??[];
  const result=[];
  for (const doc of docs) {
    if (doc!==actor && (doc.type!=='class' || actor.items.get(doc.id)!==doc)) continue;
    const data=doc===actor?hd:doc.system.hd;
    if (!data) continue;
    const sides=Number(String(data.denomination).replace(/^d/,''));
    const {spent,value}=data;
    if (known.has(sides) && Number.isSafeInteger(spent) && spent>=0 && Number.isSafeInteger(value) && value>0)
      result.push({doc,spent,value,sides,path:doc===actor?'system.attributes.hd.spent':'system.hd.spent'});
  }
  return result;
}
const identity=rows=>JSON.stringify(rows.map(({doc,spent,value,sides})=>[doc.id,spent,value,sides]));
function controller(game,scene,actor) {
  const players=[...game.users.values()].filter(u=>!u.isGM && u.active && u.viewedScene===scene.id &&
    actor.testUserPermission?.(u,'OWNER'));
  return players.find(u=>u.character?.id===actor.id)??players[0]??(!actor.hasPlayerOwner?game.users.activeGM:null);
}

async function offer({game,canvas},{token,cast,limit,mod,deadline,stock,drink}={}) {
  const actor=canvas.tokens.get(token)?.document.actor;
  if (!game.combat?.started || !actor || controller(game,canvas.scene,actor)!==game.user ||
      !Number.isFinite(deadline) || deadline<=elapsed(game) || !Number.isInteger(limit) || limit<1 || limit>8 ||
      !Number.isInteger(mod) || Math.abs(mod)>30) return;
  const lock=recordFor(game.combat,game.combat.combatant),pools=pool(actor);
  if (!cast || lock?.id!==cast || !lock.pending || identity(pools)!==stock) return;
  if (drink && (limit!==1 || mod!==actor.system.abilities?.con?.mod)) return;
  let timer;
  try {
    return await globalThis.foundry?.applications.api.DialogV2.prompt({
      window:{title:(drink?'饮命者':'靡叶生华')+' · 自愿使用生命骰'},
      content:'<p>最多使用 '+limit+' 枚，加'+(drink?'体质':'施法')+'调整值 '+mod+'。不消耗反应。关闭或超时保留全部生命骰。</p>'+
        pools.map(({value,sides},i)=>'<label>可用 '+value+' 枚 d'+sides+
          ' <input type="number" min="0" step="1" name="die'+i+'" max="'+Math.min(value,limit)+'" value="'+(i?0:1)+'"></label>').join(''),
      rejectClose:false,ok:{label:'确认数量',callback:(_,button)=>pools.map((_,i)=>button.form.elements['die'+i].valueAsNumber)},
      render:(_,dialog)=>{
        dialog.element.querySelector('p').prepend(actor.name+' · ');
        clearTimeout(timer);
        timer=setTimeout(()=>void dialog.close(),Math.min(timeout,deadline-elapsed(game)));
      }
    });
  } finally {clearTimeout(timer);}
}

// Only the GM's ongoing transaction can write a pool. The query itself has
// no document authority. A late reply can never spend the next cast's dice.
export function installBloom(getContext) {
  const queries=(getContext().CONFIG??globalThis.CONFIG)?.queries;
  if (queries) queries[query]=data=>offer(getContext(),data);
}

export async function bloomResult(ctx,cast,entry,{hooks,check}) {
  const {game,canvas}=ctx,{actor,token}=entry,{limit,mod,drink}=cast.spell.bloom;
  const declined=label=>({entry,effects:[label],complete:true});
  const eligible=()=>{
    const hp=actor.system.attributes.hp;
    return !actor.statuses?.has('dead') && hp.value<(hp.effectiveMax??hp.max) &&
      !spellRestriction(actor,game.combat,'noHealing');
  };
  check(entry);
  const user=controller(game,canvas.scene,actor), pools=pool(actor);
  if (!user || !pools.length || !eligible()) return declined('不满足治疗条件或没有可用生命骰');
  const stock=identity(pools),deadline=elapsed(game)+timeout;
  const data={cast:cast.id,token:token.id,limit,mod,deadline,stock,...(drink?{drink:true}:{})};
  let amounts,timer;
  try {
    const response=user===game.user?offer(ctx,data):user.query(query,data,{timeout});
    amounts=await Promise.race([response,new Promise(done=>{timer=setTimeout(done,timeout);})]);
  } catch {return declined('未收到确认，未使用生命骰');}
  finally {clearTimeout(timer);}
  check(entry);
  if (!Array.isArray(amounts) || amounts.length!==pools.length ||
      amounts.some((n,i)=>!Number.isSafeInteger(n) || n<0 || n>pools[i].value) ||
      !amounts.some(Boolean) || amounts.reduce((n,v)=>n+v,0)>limit || elapsed(game)>=deadline ||
      controller(game,canvas.scene,actor)!==user || stock!==identity(pool(actor)) || !eligible() ||
      drink && (limit!==1 || actor.system.abilities?.con?.mod!==mod))
    return declined('未使用生命骰');
  const rolls=[];
  for (const [i,{doc,sides,spent,path}] of pools.entries()) if (amounts[i]) {
    check(entry);
    const current=pool(actor).find(p=>p.doc===doc);
    if (current?.spent!==spent || current.sides!==sides || current.value<amounts[i])
      throw Error('生命骰库存已变化');
    const after=spent+amounts[i];
    const saved=await doc.update({[path]:after});
    check(entry);
    if (saved!==doc || (doc===actor?doc.system.attributes.hd:actor.items.get(doc.id)?.system.hd)?.spent!==after)
      throw Error('生命骰消耗未确认');
    rolls.push(await combatRoll(ctx,amounts[i]+'d'+sides,'healing'));
  }
  const total=Math.max(0,rolls.reduce((n,r)=>n+r.total,mod));
  const heal=await beaconHeal(ctx,actor,rolls,total,hooks,()=>check(entry),mod);
  return {entry,...heal,rolls,effects:['生命骰与'+(drink?'体质':'施法')+'调整值',...heal.effects??[]],complete:true};
}
