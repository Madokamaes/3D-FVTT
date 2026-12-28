import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { combatRoll, healActor } from './combat-impact.js';
import { nativeForm, dropTrait } from './class-features.js';
import { diseases, lesser } from './spell-cleansing.js';
import { recordAction } from './combat-action-runtime.js';

const tables=new Set(), grants=new Map();
const fail=()=>{throw Error('英雄宴的来源、受术者或生命回执有变化，请 GM 核对');};
const granted=(ctx,r)=>r && activeGM(ctx.game) && r.gm===ctx.game.user && r.a.effects.get(r.e.id)===r.e &&
  r.e.parent===r.a && !r.e.disabled && !r.e.isSuppressed && r.revision===r.e._stats?.modifiedTime &&
  r.e.origin===r.item.uuid && r.e.flags?.[ID]?.feast===r.cast;
export function feastOn(ctx,actor) {
  for (const e of actor?.effects?.values?.()??[]) {
    const r=grants.get(e);
    if (granted(ctx,r) && r.a===actor && ctx.game.time.worldTime<r.expires) return true;
  }
}
export function inviteFeast(ctx,cast,entries,guard) {
  const {turn,spell,id}=cast, time=ctx.game.time.worldTime;
  guard();if (!activeGM(ctx.game) || !Number.isFinite(time)) fail();
  const guests=entries.map(({a,token,validate})=>{
    validate();return {a,token};
  });
  tables.add({turn,guests,item:spell.item,cast:id,gm:ctx.game.user,revision:spell.item._stats?.modifiedTime,ready:time+3600});
  return {hits:[],audit:['已备宴 · 一小时后请主 GM 确认实际用餐者，增益未提前生效']};
}

const escape=s=>String(s).replace(/[&<>"'@\[]/g,c=>'&#'+c.charCodeAt(0)+';');
async function choose(guests) {
  const dialog=globalThis.foundry?.applications?.api?.DialogV2;
  if (!dialog?.confirm) fail();
  const selected=guests.map(()=>false);
  const ok=await dialog.confirm({window:{title:'英雄宴 · 核实用餐'},rejectClose:false,defaultYes:false,
    content:'<p>请勾选已完成一小时用餐的同伴。已有效者不重复叠加。先解除能确认来源的重伤术病害、疫病术疾病与独立中毒。其他疾病及复合状态请手动处理。</p>'+
      guests.map(({token},i)=>'<label><input type="checkbox" data-guest="'+i+'">'+escape(token.document.name)+'</label>').join('<br>'),
    render:(_,d)=>{for (const box of d.element.querySelectorAll('input[data-guest]'))
      box.onchange=()=>{selected[Number(box.dataset.guest)]=box.checked;};}});
  return ok?guests.filter((_,i)=>selected[i]):[];
}
async function serve(ctx,env,r,guard) {
  const {game,canvas}=ctx, {turn,item,cast,gm}=r, expires=r.ready+86400;
  function check() {
    guard();
    if (gm!==game.user || !activeGM(game) || turn.scene!==canvas.scene || game.time.worldTime<r.ready ||
      game.time.worldTime>=expires || turn.actor.items.get(item.id)!==item || r.revision!==item._stats?.modifiedTime) fail();
  }
  const eligible=({a,token})=>canvas.tokens.get(token.id)===token && token.document.actor===a && !nativeForm(a) &&
    !token.document.isSecret && !token.document.hidden && !a.statuses.has('dead') && a.system.attributes.hp.value>0 &&
    !spellRestriction(a,game.combat,'noHealing') && ![...a.effects.values()].some(e=>!e.disabled &&
      (e.flags?.[ID]?.feast || e.sourceItem?.system.identifier==='heroes-feast' || /英雄宴|heroes.? feast/i.test(e.name)));
  check();
  const guests=r.guests.filter(eligible);
  if (!guests.length) return env.warn('英雄宴没有可自动确认的用餐者，请 GM 核对。');
  const chosen=await choose(guests);
  if (!chosen.length) return;
  check();
  const roll=await combatRoll(ctx,'2d10','healing'), n=roll.total, hits=[];
  if (!Number.isInteger(n) || n<2 || n>20) fail();
  for (const row of chosen) {
    check();
    if (!eligible(row)) fail();
    const {a,token}=row, hp=()=>a.system.attributes.hp, cured=[];
    // Diseases such as Harm can lower the maximum. Read the prepared
    // maximum only after removing every independently verified cause.
    for (const disease of diseases(a)) {
      for (const e of disease.effects) {
        check();
        if (!eligible(row) || !diseases(a).some(d=>d.effects.includes(e))) fail();
        await dropTrait(e,check);
      }
      cured.push('解除'+disease.label);
    }
    const poison=game.combat && lesser(ctx,a,'poisoned').remedy;
    if (poison) {await dropTrait(poison.effects[0],check);cured.push('解除中毒');}
    check();if (!eligible(row) || diseases(a).length) fail();
    const max=hp().effectiveMax;
    if (!Number.isSafeInteger(max) || max<1 || max!==hp().max+(hp().tempmax??0)) fail();
    const changes=[['attributes.hp.tempmax',n],['traits.di.value','poison'],['traits.ci.value','poisoned'],
      ['traits.ci.value','frightened']].map(([key,value])=>({key:'system.'+key,value:String(value),mode:2,priority:20}));
    const [e]=await a.createEmbeddedDocuments('ActiveEffect',[{name:'英雄宴',origin:item.uuid,img:item.img,
      transfer:false,disabled:false,changes,statuses:[],duration:{startTime:r.ready,seconds:86400},flags:{[ID]:{feast:cast}}}]);
    check();if (!e || hp().effectiveMax!==max+n) fail();
    const p={e,gm,item,cast,a,n,expires,revision:e._stats?.modifiedTime};
    if (!granted(ctx,p)) fail();
    grants.set(e,p);
    const healing=await healActor(a,n,'healing',env.hooks,check);
    hits.push({token,row:{...healing,effects:[...cured,'生命上限 +'+n,'感知豁免优势，免疫毒素、中毒与恐慌']}});
  }
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'英雄宴',item},{rolls:[roll],hits},env.newId());
}

export function installFeast(env) {
  const {hooks,areas,getContext,warn}=env;
  hooks.on('deleteActiveEffect',e=>{grants.delete(e);});
  hooks.on('canvasTearDown',()=>{
    if (tables.size || grants.size) warn('切换场景后英雄宴的用餐与期限请由 GM 核对。');
    tables.clear();grants.clear();
  });
  hooks.on('updateWorldTime',()=>{
    if (!tables.size && !grants.size) return;
    const {game}=getContext(),now=game.time.worldTime;
    if (!activeGM(game)) return;
    for (const r of tables) if (r.gm===game.user && now>=r.ready) {
      tables.delete(r);
      if (now<r.ready+86400) areas.enqueue((ctx,c,guard)=>serve(ctx,env,r,guard),r.turn.combat);
    }
    for (const [e,r] of grants) if (r.gm===game.user && now>=r.expires) {
      grants.delete(e);
      const check=()=>{if (!granted(getContext(),r) || game.time.worldTime<r.expires) fail();};
      // Losing the banquet's maximum does not deal damage. Preserve current
      // hit points up to the new maximum, including any independent Aid.
      const expire=async()=>{
        check();const hp=r.a.system.attributes.hp, max=hp.effectiveMax-r.n;
        if (!Number.isSafeInteger(max) || max<=0) fail();
        if (hp.value>max) {
          await r.a.update({'system.attributes.hp.value':max},{isAdvancement:true,dnd5e:{concentrationCheck:false}});
          check();if (r.a.system.attributes.hp.value!==max) fail();
        }
        await e.delete();
        if (r.a.effects.has(e.id) || r.a.system.attributes.hp.effectiveMax!==max) fail();
      };
      void expire().catch(()=>warn('英雄宴已到期，请核对角色的生命上限与免疫。'));
    }
  });
}
