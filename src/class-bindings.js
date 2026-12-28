import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { classSpell, featKey, featurePool, keyOf, levelOf, matchesCost, nativeForm, usableFeature } from './class-features.js';
import { isScripted } from './combat-compat.js';
import { reactionShape } from './spell-reaction-shape.js';
import { spellReactionNote } from './combat-reaction-spells.js';

// The legacy imports do not say which spell was selected. A stored table
// is a suggestion on reload. The active GM must approve the live Documents.
// Never accept an actor flag, a translated name or a request as authority.
const approvals=new WeakMap(), busy=new WeakSet();
const mastery='spell-mastery',signature='signature-spells',primal='primal-awareness';
export const awarenessSpells=['speak-with-animals','beast-sense','speak-with-plants','locate-creature','commune-with-nature'];
const table=[
  ...[1,2].map(level=>({key:mastery,code:'m'+level,level,min:18,cls:'wizard',label:'法术精通'})),
  ...[1,2].map(n=>({key:signature,code:'s'+n,level:3,min:20,cls:'wizard',label:'招牌法术 '+n})),
  ...[6,7,8,9].map(level=>({key:'mystic-arcanum-'+level,code:'a'+level,level,min:2*level-1,cls:'warlock',label:'玄奥秘法'})),
  ...awarenessSpells.map((spell,i)=>({key:primal,code:'r'+(i+1),level:i+1,min:[3,5,9,13,17][i],cls:'ranger',spell,label:'原始意识'}))
];
const invalid=()=>{throw Error('职业法术绑定、次数或原卡已变化，请主 GM 重新核准');};
const ledger=a=>a.flags?.[ID]?.classSpells;
const serialized=a=>JSON.stringify(ledger(a));
const ready=(actor,game)=>activeGM(game) && actor.isOwner && !nativeForm(actor) && actor.items?.values;
function definitions(actor,game) {
  if (nativeForm(actor) || !actor?.items?.values) return [];
  const byKey=new Map();
  for (const item of actor.items.values()) if (item.type==='feat') {
    const key=featKey(item);
    if (!byKey.has(key)) byKey.set(key,item);
    else byKey.set(key,null);
  }
  return table.flatMap(rule=>{
    const {key,cls,min}=rule, feature=byKey.get(key);
    if (!feature || levelOf(actor,cls)<min || feature.actor!==actor || feature.dependentOrigin?.active===false ||
      !usableFeature(feature,game) || feature.effects?.size || feature.flags?.dae?.macro?.command) return [];
    const s=feature.system, u=s.uses;
    if (s.type?.value!=='class' || s.source?.rules!=='2014' || s.source.revision!==1 ||
      s.advancement?.size || s.advancement?.length || u?.autoDestroy) return [];
    if (cls==='wizard') {
      if (s.source.custom!=='PHB pg. 115' || s.activities?.size || u.max || !matchesCost(feature,null,'free',{game})) return [];
    } else {
      if (u.max!==1 || u.recovery?.length!==1 || u.recovery[0].period!=='lr' || u.recovery[0].type!=='recoverAll') return [];
      if (cls==='ranger') {
        if (s.source.custom!=='TCE' || s.activities?.size || u.spent!==0 || u.value!==1 || byKey.has('primeval-awareness')) return [];
      } else {
        const a=s.activities?.get('dnd5eactivity000'), c=a?.consumption?.targets?.[0];
        if (s.source.custom!=='PHB pg. 108' || s.activities?.size!==1 || !a || a.type!=='utility' ||
          a.activation?.type!=='special' || a.activation.condition || a.roll?.formula || a.effects?.length ||
          a.consumption?.targets?.length!==1 || c?.type!=='itemUses' || c.target || c.optional || c.scaling?.mode ||
          String(c.value)!=='1' || !matchesCost(feature,{item:feature,cost:1},'free',{game})) return [];
      }
    }
    return [{...rule,feature}];
  });
}
// A reaction is eligible only if its dedicated native trigger accepts the
// exact spell. In particular the audited Absorb Elements declaration is
// read as data, and never authorizes any other imported command.
export function wizardReaction(game,a) {
  if (a?.activation?.type!=='reaction' || a.item?.type!=='spell') return false;
  const key=keyOf(a.item);
  if (['shield','feather-fall','counterspell'].includes(key)) return !!reactionShape(game,a,key);
  return ['absorb-elements','silvery-barbs'].includes(key) && !!spellReactionNote(game,a);
}
function eligible(actor,item,rule,game) {
  if (item?.type!=='spell' || item.actor!==actor || actor.items.get(item.id)!==item || item.dependentOrigin?.active===false ||
    !keyOf(item) || item.system.level!==rule.level || !classSpell(item,rule.cls) ||
    rule.spell && rule.spell!==keyOf(item) || item.system.uses?.max ||
    item.flags?.[ID]?.combat?.require!=null || item.flags?.dnd5e?.spellLevel || item.flags?.dnd5e?.cachedFor ||
    rule.key===mastery && !(item.system.prepared>0)) return false;
  return [...item.system.activities?.values?.()??[]].some(a=>ordinary(a,game));
}
function ordinary(a,game) {
  const {item,actor}=a;
  return !!item && item.actor===actor && item.system.activities.get(a.id)===a && !a.isRider &&
    !a.dependentOrigin && !a.getLinkedActivity?.() && a.canUse && a.visible!==false &&
    !a.uses?.max && !a.consumption?.targets?.length && a.requiresSpellSlot && a.consumption?.spellSlot &&
    (wizardReaction(game,a) || !item.flags?.dae?.macro?.command && !isScripted(item,a) && !a.activation?.condition &&
    (['action','bonus'].includes(a.activation.type) && (a.activation.value??1)===1 ||
      ['minute','hour'].includes(a.activation.type) && Number.isInteger(a.activation.value) && a.activation.value>0));
}
function seenRows(actor) {
  const rows=ledger(actor)?.rows;
  return Array.isArray(rows) && rows.length<=table.length?rows:[];
}
const approved=(actor,game)=>{
  const p=approvals.get(actor);
  return p?.gm===game.user && p.data===serialized(actor)?p:null;
};
export function bindingChoices(actor,game) {
  if (!ready(actor,game)) return [];
  return definitions(actor,game).map(rule=>({...rule,items:[...actor.items.values()].filter(i=>eligible(actor,i,rule,game))}));
}

async function save(actor,rows,proof) {
  if (busy.has(actor)) invalid();
  const before=ledger(actor)?.version??0;
  if (!Number.isSafeInteger(before) || before<0 || before>=Number.MAX_SAFE_INTEGER) invalid();
  const data={version:before+1,rows};
  busy.add(actor);
  try {
    await actor.update({['flags.'+ID+'.classSpells']:data});
    if (serialized(actor)!==JSON.stringify(data)) invalid();
    if (proof) approvals.set(actor,{...proof,data:serialized(actor)});
  } finally {busy.delete(actor);}
}

// Bound daily allowances belong to the fixed positions, not to spell IDs.
// Clearing a choice, deleting the spell and swapping two Signature Spells
// must not restore a spent use. Spell Mastery changes require GM review.
export async function approveBindings(game,actor,allowed,choose=dialog) {
  if (!ready(actor,game) || !allowed() || busy.has(actor)) invalid();
  const choices=bindingChoices(actor,game), prior=serialized(actor), previous=seenRows(actor);
  const rows=table.map(({code})=>previous.find(v=>v?.code===code)??{code});
  if (!choices.length) return;
  const answer=await choose(choices,rows);
  if (!answer) return;
  if (!allowed() || !ready(actor,game) || serialized(actor)!==prior || answer.length!==choices.length) invalid();
  const live=definitions(actor,game), refs=new Map(), chosen=new Set();
  for (const [j,choice] of choices.entries()) {
    const {code,feature,items,key}=choice,index=table.findIndex(t=>t.code===code);
    const row=rows[index], id=answer[j], spell=items.find(i=>i.id===id);
    const rule=live.find(r=>r.code===code && r.feature===feature);
    if (!rule || id && !spell) invalid();
    const spent=row.spent===true;
    rows[index]={code,spent,...(spent?{spentKey:row.spentKey??row.key}:{})};
    if (!spell) continue;
    if (!eligible(actor,spell,rule,game) || chosen.has(keyOf(spell))) invalid();
    if (key===signature && previous.some(v=>v?.spent && (v.spentKey??v.key)===keyOf(spell) && v.code!==code))
      throw Error('已使用的招牌法术不能换到另一个名额');
    chosen.add(keyOf(spell));
    Object.assign(rows[index],{feature:feature.id,spell:spell.id,key:keyOf(spell)});
    refs.set(code,{feature,spell,revision:spell._stats?.modifiedTime});
  }
  await save(actor,rows,{gm:game.user,refs});
  if (!allowed() || !ready(actor,game) || !approved(actor,game)) invalid();
}
async function dialog(choices,rows) {
  let fields;
  const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'主 GM · 核准旧版职业法术'},rejectClose:false,defaultYes:false,
    content:'<p>请核对角色卡、已学法术、消耗与休息记录。更换法术精通需先完成八小时研习。更改绑定不会返还次数。清空一项可解除绑定。刷新后须重新核准。</p><div class="fvtt3d-study"></div>',
    yes:{label:'已核对，确认绑定'},no:{label:'取消'},render:(_,d)=>{
      const root=d.element.querySelector('.fvtt3d-study'),doc=root.ownerDocument;
      root.replaceChildren();
      fields=choices.map(({label,level,items,code,feature,cls})=>{
        const row=rows.find(r=>r.code===code), title=doc.createElement('label'), select=doc.createElement('select');
        title.textContent=label+' · '+level+' 环'+(row.spent || cls==='warlock' && feature.system.uses.spent?' · 已用':'');
        const option=(value,text)=>{const o=doc.createElement('option');o.value=value;o.textContent=text;select.append(o);};
        option('',items.length?'未绑定':'没有符合条件的已持有法术');
        for (const i of items) option(i.id,i.name);
        if (row.feature===feature.id && items.some(i=>i.id===row.spell && keyOf(i)===row.key)) select.value=row.spell;
        title.append(select);root.append(title);return select;
      });
    }
  });
  return ok && fields?.map(s=>s.value);
}

export function bindingPayment(activity,game) {
  const {item,actor}=activity;
  if (!game?.user || !actor || busy.has(actor) || !ledger(actor)) return;
  const rows=seenRows(actor), row=rows.find(v=>v?.spell===item.id);
  if (!row || row.spent!==false || row.key!==keyOf(item)) return;
  const rule=definitions(actor,game).find(r=>r.code===row.code && r.feature.id===row.feature);
  if (!rule || !eligible(actor,item,rule,game) || !ordinary(activity,game)) return;
  const {feature,cls,code,key,label,level}=rule;
  if (activeGM(game)) {
    const ref=approved(actor,game)?.refs.get(code);
    if (!ref || ref.spell!==item || ref.feature!==feature || ref.revision!==item._stats?.modifiedTime) return;
  }
  let pool;
  if (cls==='warlock') {
    try {pool=featurePool(actor,[],1,feature);} catch {return;}
    if (pool.activity || pool.before!==1 || pool.spent) return;
  }
  return {feature,pool,label,level,slot:'',selection:'class-'+key,
    binding:code,version:ledger(actor).version,value:pool?.before??1,
    perSpell:key===signature || key===primal};
}
export async function spendBinding(activity,cost,game,guard) {
  const {actor}=activity, fresh=bindingPayment(activity,game), proof=approved(actor,game);
  guard();
  if (!ready(actor,game) || !proof || !fresh?.perSpell || fresh.binding!==cost.binding ||
    fresh.version!==cost.version || fresh.feature!==cost.feature) invalid();
  const rows=seenRows(actor).map(r=>r.code===cost.binding?{...r,spent:true,spentKey:r.key}:r);
  await save(actor,rows,proof);
  guard();
  if (!approved(actor,game) || !seenRows(actor).find(r=>r.code===cost.binding)?.spent) invalid();
}
export async function restBindings(game,actor,result,allowed) {
  if (!allowed() || !actor.isOwner || !['short','long'].includes(result.type)) return;
  const refresh=r=>r?.spent===true && (r.code==='s1' || r.code==='s2' || result.type==='long' && /^r[1-5]$/.test(r.code));
  const rows=seenRows(actor);
  if (!rows.some(refresh)) return;
  // Only a rest witnessed by this GM can extend a prior approval.
  // A player-initiated rest is visible as a changed proposal for review.
  await save(actor,rows.map(r=>{
    if (!refresh(r)) return r;
    const {spentKey,...reset}=r;
    return {...reset,spent:false};
  }),activeGM(game) && approved(actor,game));
}
