import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { stoppedTime,timeFrozen } from './abilities/time-stop.js';
import { incapacitated } from './basic-attack-rules.js';
import { activeGM,combatStamp,tokenResources } from './combat-resources.js';
import { canSeeToken } from './combat-reach.js';
import { sees } from './class-defense.js';
import { combatRoll } from './combat-impact.js';
import { wizardCard } from './class-wizard-school.js';

// Negative faces are already spent. The old two-charge item remains intact
// when Greater Portent adds a third die. Never accept a face from an intent.
const witnessed=new WeakMap(),prepared=new WeakMap(),busy=new WeakSet();
const key='flags.'+ID+'.portent';
const count=actor=>wizardCard(actor,'greater')?3:2;
const labels={attack:'攻击',save:'豁免',check:'属性检定'};
const invalid=()=>{throw Error('预兆的骰值、次数或可见性已变化，请 GM 核对');};
const state=item=>item.flags?.[ID]?.portent;
function read(actor,item) {
  const m=state(item);
  if (Array.isArray(m?.faces) && m.faces.length===count(actor) &&
      m.faces.every(n=>Number.isInteger(n) && Math.abs(n)>=1 && Math.abs(n)<=20) &&
      item.system.uses.spent===Math.min(2,m.faces.filter(n=>n<0).length)) return m;
}
function remember(ctx,item,m,last) {
  const g={game:ctx.game,gm:ctx.game.user,dice:m.faces.join(),last};
  witnessed.set(item,g);
  return g;
}
function stamp(ctx) {
  const combat=ctx.game.combat,m=stoppedTime(combat);
  return combatStamp(combat,ctx.canvas.scene)+(m?'/'+m.cast+'/'+m.index:'');
}
export async function rollPortent(ctx,actor,allowed) {
  const item=wizardCard(actor,'portent');
  if (!item || item.system.uses.spent || !allowed() || busy.has(item)) return;
  busy.add(item);
  try {
    const n=count(actor),faces=[];
    for (let i=0;i<n;i++) {
      const roll=await combatRoll(ctx,'1d20');
      if (!allowed() || !Number.isInteger(roll.total) || roll.total<1 || roll.total>20) invalid();
      faces.push(roll.total);
    }
    if (wizardCard(actor,'portent')!==item || count(actor)!==n || item.system.uses.spent) invalid();
    await item.update({[key]:{faces,armed:null}});
    if (!allowed() || read(actor,item)?.faces.join()!==faces.join() || state(item).armed) invalid();
    if (activeGM(ctx.game)) remember(ctx,item,state(item));
    globalThis.ui?.notifications?.info('长休预兆 · '+faces.join('、'));
    return faces;
  } finally {busy.delete(item);}
}
export function portentActions(ctx,turn) {
  const {actor}=turn,item=wizardCard(actor,'portent');
  if (!item) return [];
  const m=read(actor,item),base={price:'free',target:'self',receipt:item.id,portent:true};
  if (!m) return !state(item) && !item.system.uses.spent && activeGM(ctx.game)?
    [{...base,key:'portent-rest',title:'核实长休预兆',detail:'仅限长休后还没有投过预兆的原卡'}]:[];
  if (m.armed) return [{...base,key:'portent-clear',title:'取消预兆',detail:'解除预备并保留未使用的预知骰'}];
  const dice=m.faces.flatMap((face,i)=>face>0?[{value:'die'+i+'-'+face,face,i}]:[]);
  if (!dice.length) return [];
  return Object.entries(labels).map(([kind,title])=>({...base,target:'any',key:'portent-'+kind,dice,kind,
    title:'预兆 · '+title,detail:'从 '+dice.map(d=>d.face).join('、')+' 中预选一个，替代所选角色下一次'+title+'的 d20'}));
}
function visible(ctx,turn,target) {
  return target===turn.source || canSeeToken(target) && sees(ctx,turn,target);
}
const confirm=async content=>await globalThis.foundry?.applications?.api?.DialogV2?.confirm({
  window:{title:'核对长休预兆'},content:'<p>'+content+'</p>',defaultYes:false,rejectClose:false});
export function planPortent(ctx,turn,action,target,request) {
  const {actor,combat,source}=turn,recipient=target.document.actor;
  const item=wizardCard(actor,'portent'),m=read(actor,item),dice=m?.faces.join(),armed=m?.armed;
  const die=action.dice?.find(d=>d.value===request.slot);
  if (action.dice && (!die || !visible(ctx,turn,target))) invalid();
  return {target,action,patch:{},async run(env,guard) {
    const stable=()=>{
      guard();
      if (!activeGM(ctx.game) || wizardCard(actor,'portent')!==item || target.document.actor!==recipient ||
          read(actor,item)?.faces.join()!==dice || state(item)?.armed!==armed || busy.has(item) ||
          die && !visible(ctx,turn,target)) invalid();
    };
    stable();
    if (!m) {
      if (state(item) || !await confirm('确认此人物刚完成长休，且尚未投过任何预知骰？')) return {hits:[]};
      stable();
      const faces=await rollPortent(ctx,actor,()=>{guard();return activeGM(ctx.game);});
      return {hits:[],audit:faces?['长休预兆 '+faces.join('、')]:[]};
    }
    const map=prepared.get(combat)??new Map();
    let g=witnessed.get(item);
    if (die && (!g || g.gm!==ctx.game.user || g.game!==ctx.game || g.dice!==dice)) {
      if (!await confirm('请对照长休记录。剩余预知骰为 '+m.faces.filter(n=>n>0).join('、')+'，确认这些骰值与次数？'))
        return {hits:[],audit:['未核准预兆']};
      stable();
      g=remember(ctx,item,m,g?.last);
    }
    busy.add(item);
    try {
      await item.update({[key+'.armed']:action.kind??null});
      guard();
      if (read(actor,item)?.faces.join()!==dice || state(item).armed!==(action.kind??null)) invalid();
      if (die) {
        map.set(actor,{actor,source,item,recipient,target,g,die,kind:action.kind});
        prepared.set(combat,map);
      } else map.delete(actor);
      return {hits:[],audit:die?['预知骰 '+die.face]:[]};
    } finally {busy.delete(item);}
  }};
}
function replace(ctx,roll,face) {
  const old=roll?.d20,d=old?.total;
  if (!Number.isInteger(d) || d<1 || d>20 || !Number.isFinite(roll.total)) invalid();
  const total=roll.total+face-d;
  const options={...roll.options,configured:true,advantage:false,disadvantage:false,advantageMode:0,fvtt3dDie:'预兆 '+face};
  if (ctx.offlineCombat && !roll.constructor.fromTerms) return {...roll,d20:{...old,total:face},options,total,
    isCritical:face>=(old.options?.criticalSuccess??options.criticalSuccess??20),isFumble:face===1};
  if (!roll.constructor.fromTerms || roll.terms?.[0]!==old || !old.toJSON || !old.constructor.fromData) invalid();
  const data=old.toJSON();
  if (data.faces!==20) invalid();
  const die=old.constructor.fromData({...data,number:1,modifiers:[],results:[{active:true,result:face}]});
  const result=roll.constructor.fromTerms([die,...roll.terms.slice(1)],options);
  if (result.d20?.total!==face || result.total!==total || !result._evaluated) invalid();
  return result;
}
// Reserve before the native call, including concurrent area saves. The user
// never gets to see the result before choosing. Keep native modifier terms.
export async function withPortent(ctx,recipient,kind,guard,run) {
  const combat=ctx?.game?.combat,map=prepared.get(combat);
  if (!map?.size || !combat.started || !guard || !activeGM(ctx.game)) return run();
  for (const entry of map.values()) {
    const {actor,source,item,target,g,die}=entry;
    if (entry.kind!==kind || recipient!==entry.recipient || busy.has(item)) continue;
    const mark=stamp(ctx);
    const valid=()=>{
      const t=tokenResources(ctx,source),m=read(actor,item);
      return t && !t.current.defeated && t.actor===actor && !incapacitated(actor.statuses) &&
        !timeFrozen(ctx.game,combat,t.current) && g.last!==mark && mark===stamp(ctx) &&
        g.game===ctx.game && activeGM(ctx.game) && g.gm===ctx.game.user && g===witnessed.get(item) &&
        m?.armed===kind && m.faces.join()===g.dice && wizardCard(actor,'portent')===item &&
        map.get(actor)===entry && ctx.canvas.tokens.get(source.id)===source && ctx.canvas.tokens.get(target.id)===target &&
        target.document.actor===recipient && ctx.canvas.tokens.placeables.filter(t=>t.document.actor===recipient).length===1 &&
        visible(ctx,t,target);
    };
    if (!valid()) continue;
    busy.add(item);
    try {
      guard();
      const roll=replace(ctx,await run(),die.face);
      guard();
      if (!valid()) invalid();
      const faces=state(item).faces.slice();
      faces[die.i]=-die.face;
      await item.update({[key]:{faces,armed:null},'system.uses.spent':Math.min(2,faces.filter(n=>n<0).length)});
      guard();
      if (read(actor,item)?.faces.join()!==faces.join() || state(item).armed) invalid();
      map.delete(actor);
      remember(ctx,item,{faces},mark);
      return roll;
    } finally {busy.delete(item);}
  }
  return run();
}
