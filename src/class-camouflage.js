import { activeGM,recordFor } from './combat-resources.js';
import { isScripted,keyOf,levelOf,nativeForm,usableFeature } from './class-features.js';
import { hideCheck } from './class-support.js';

// Combat holds only the number of actions. Location, materials and the GM
// witness never go into a public card. An old count alone grants no bonus.
const receipts=new WeakMap();
const stale=()=>{throw Error('遁术的准备、位置或动作记录已变化，请重新核对');};
const position=t=>[t.document.x,t.document.y,t.document.elevation,t.document.width,t.document.height].join('/');
function card(actor) {
  if (levelOf(actor,'ranger')<10 || nativeForm(actor)) return;
  const items=[...actor.items.values()].filter(i=>i.type==='feat' && i.name==='遁术 Hide in Plain Sight');
  if (items.length!==1) return;
  const [item]=items,s=item.system,a=s.activities?.size===1 && s.activities.get('dnd5eactivity000');
  const e=a?.effects?.length===1 && item.effects?.size===1 && item.effects.get(a.effects[0]._id);
  const c=e?.changes?.length===1 && e.changes[0];
  if (!keyOf(item) && s.type?.value==='class' && s.requirements==='游侠等级 10' &&
      s.source?.custom==='PHB pg. 92' && s.source.rules==='2014' && !s.uses?.max &&
      usableFeature(item) && item.dependentOrigin?.active!==false &&
      a?.type==='utility' && a.activation.type==='minute' && a.activation.value===1 && !a.isRider &&
      !a.consumption?.targets?.length && !a.requiresConcentration && !a.uses?.max && !a.roll?.formula &&
      c?.key==='system.skills.ste.bonuses.check' && c.mode===2 && c.value==='+10' &&
      !e.disabled && !e.transfer && !e.statuses?.size && !isScripted(e)) return item;
}
function progress(ctx,turn,item) {
  const {previous:p,source,actor,combat}=turn,n=p?.camouflage;
  if (!Number.isInteger(n) || n<1 || n>10 || n<10 && p.round!==combat.round-1) return 0;
  if (!activeGM(ctx.game)) return n;
  const g=receipts.get(source.document);
  return g && g.gm===ctx.game.user && g.combat===combat && g.actor===actor && g.item===item &&
    g.id===p.id && g.n===n && g.round===p.round && (n<10 || g.pose===position(source)) ? n:0;
}
export function camouflageChoices(ctx,turn) {
  const item=card(turn.actor);
  if (!item) return [];
  const stage=progress(ctx,turn,item),ready=stage===10;
  const base={receipt:item.id,target:'self',price:'action',camouflage:true,disabled:turn.action?'动作已用':''};
  const work={...base,key:'make-camouflage',title:'制作伪装 · '+(stage+1)+'/10',stage,
    detail:'每回合用动作准备。开始时请主 GM 确认有泥土、植物等天然材料。'};
  const list=ready?[{...base,key:'use-camouflage',stage,title:'遁术 · 躲藏',detail:'贴靠足够大的实体表面，静止隐匿 +10。移动或行动后须重做。'}]:
    stage && turn.action?[]:[work];
  if (turn.previous?.camouflage) list.push({...base,key:'restart-camouflage',stage:0,title:'重新制作伪装 · 1/10',detail:'放弃以前的准备，从头制作。'});
  if (ctx.game.user.isGM && !stage) list.push({...base,price:'free',disabled:'',key:'prior-camouflage',stage:0,
    title:'核实已完成的遁术',detail:'主 GM 核对此前已用满一分钟，且尚未移动或行动。'});
  return list;
}
const ask=content=>globalThis.foundry?.applications?.api?.DialogV2?.confirm({
  window:{title:'遁术'},content:'<p>'+content+'</p>',defaultYes:false,rejectClose:false});
export function planCamouflage(ctx,turn,action,user) {
  const {source,actor,combat}=turn,item=card(actor),{stage,key}=action;
  const prior=key==='prior-camouflage',hide=key==='use-camouflage';
  if (!item || prior && !user?.isGM || !prior && turn.action) stale();
  const patch={};
  return {target:source,action,patch,async run(env,guard) {
    const pose=position(source),r=recordFor(combat,turn.current);
    const check=()=>{
      guard();
      if (!activeGM(ctx.game) || card(actor)!==item || !r?.pending || recordFor(combat,turn.current)?.id!==r.id ||
          position(source)!==pose || stage && progress(ctx,turn,item)!==stage) stale();
    };
    check();
    const prompt=prior?'确认已经用天然材料制作了一分钟伪装，之后未移动、执行动作或反应？':
      hide?'当前位置有足够高且足够宽的实物可供贴靠躲藏吗？':!stage?'确认能取用新鲜泥土、植物或煤烟等天然材料？':null;
    if (prompt && !await ask(prompt)) {
      // A declined cover check does not spend an action or erase preparation.
      check();
      const old=progress(ctx,turn,item);
      if (old) {
        patch.camouflage=old;
        Object.assign(receipts.get(source.document),{id:r.id,round:r.round});
      }
      return {hits:[],audit:['未确认，未耗用动作']};
    }
    check();
    if (!prior) patch.action='other';
    if (hide) {
      if (!actor.system.skills?.ste || !actor.rollSkill) stale();
      const rolls=[],audit=await hideCheck(actor,rolls,check,ctx,source,true);
      check();
      receipts.delete(source.document);
      return {rolls,hits:[],audit};
    }
    const n=prior?10:stage+1;
    patch.camouflage=n;
    receipts.set(source.document,{gm:ctx.game.user,combat,actor,item,n,pose,id:r.id,round:r.round});
    return {hits:[],audit:[n===10?'完成伪装，可尝试躲藏。':'伪装准备 '+n+'/10']};
  }};
}
export function installCamouflage(hooks) {
  const moved=doc=>{if (receipts.get(doc)?.n===10) receipts.delete(doc);};
  hooks.on('moveToken',moved);
  hooks.on('updateToken',(doc,delta)=>{if (['x','y','elevation'].some(k=>k in delta)) moved(doc);});
}
