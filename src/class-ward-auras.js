import { creatureType } from './combat-creature.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { inertTag, isScripted, legacyActive } from './combat-compat.js';
import { activeGM, spellRestriction, tokenResources } from './combat-resources.js';
import { combatAppliesToScene } from './combat-portraits.js';
import { collisionTest } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { trait } from './class-features.js';
import { teamEnded, teamProof } from './class-heroism.js';
import { healActor } from './combat-impact.js';
import { fortressOn } from './class-personal-wards.js';
import { bondResistance } from './class-warding-bond.js';

const power='circle-of-power', life='aura-of-life', purity='aura-of-purity';
const names=new Map([[power,'原力法阵'],[life,'生命灵光'],[purity,'净化灵光']]);
export const wardName=key=>names.get(key);
const conditions=new Set(['blinded','charmed','deafened','frightened','paralyzed','poisoned','stunned']);
const disease=status=>status==='disease' || status==='diseased';

// One old card stored the radius without the template type. Its prepared
// template may omit size. Check the item's source, never infer it by name.
export function wardTemplate(a) {
  const t=a.target?.template, circle=a.item.system.identifier===power;
  const size=t?.size || (circle && a.item._source?.system?.target?.template?.size);
  return t?.units==='ft' && Number(size)===30 && (circle?!t.type:t.type==='radius') &&
    (!t.count || Number(t.count)===1) && !t.contiguous && !a.target.override;
}

export function wardCard(a,e) {
  const key=a.item.system.identifier, [first,last]=e.changes??[], old=e.flags?.ActiveAuras;
  if (!wardName(key) || a.type!=='utility' || e.changes?.length!==2 ||
    e.duration?.seconds || e.duration?.rounds || e.duration?.turns ||
    !first || !last || first.priority!==20 || last.priority!==20 || last.mode!==2 ||
    old && (old.ignoreSelf || old.alignment || old.type || old.statuses?.length || old.wallsBlock!=='system' ||
      old.isAura!==(key!==life) || old.aura!==(key===life?'None':key===power?'Allies':'All') ||
      (old.radius??'')!==(key===power?'30':''))) return false;
  if (key===power) return first.mode===2 && first.key==='flags.midi-qol.magicResistance.all' &&
    first.value==='+1' && last.key==='flags.midi-qol.semiSuperSaver.all' && inertTag(last.value)==='a6091c3c';
  if (last.key!=='system.traits.dr.value') return false;
  return key===life ? first.mode===0 && first.key==='flags.midi-qol.OverTime' &&
    inertTag(first.value)==='16783129' && last.value==='necrotic' :
    first.mode===2 && first.key==='system.traits.ci.value' && first.value==='diseased' && last.value==='poison';
}

// Keep a local receipt only on the caster. Walking in or out of the field
// never edits another actor or grants a persistent bonus to their sheet.
const fields=new WeakMap();
function remember(ctx,e) {
  const {game}=ctx, m=trait(e), state=fields.get(game);
  if (!state || !wardName(m?.key) || m.combat!==game.combat?.id || m.source!==m.target) return;
  state.receipts.set(e,{caster:e.parent,combat:game.combat,gm:game.users.activeGM,origin:e.origin,
    key:m.key,cast:m.cast,source:m.source,focus:m.focus});
}
export function registerWard(ctx,e) {
  remember(ctx,e);
  const key=trait(e).key;
  if (!fields.get(ctx.game)?.receipts.has(e)) throw Error('未取得灵光回执，请 GM 核对');
  const detail=key===power?'友方对法术和魔法效应的豁免具有优势，成功减半改为免伤':
    key===life?'非敌对生物抗黯蚀，活体在回合开始时从 0 生命恢复 1 点。请 GM 核对手改生命上限及复合效果':
    '非敌对生物抗毒素、防疾病，对七种指定状态的豁免具有优势。请 GM 核对复合疾病';
  return names.get(key)+' · 以施法者为中心，半径 30 尺 · '+detail+'。无来源的原生卡请 GM 核对';
}

function valid(ctx,e,r) {
  const {game,canvas}=ctx, m=trait(e), c=game.combat;
  if (c!==r.combat || r.gm!==game.users.activeGM || m?.key!==r.key || m.cast!==r.cast || m.focus!==r.focus ||
    r.source!==m.source || m.source!==m.target || e.parent!==r.caster || e.origin!==r.origin ||
    r.caster.effects.get(e.id)!==e || teamEnded(e,c)) return;
  const token=canvas.tokens.get(m.source), doc=token?.document;
  if (!doc || doc.actor!==r.caster || token.isPreview || doc.parent!==canvas.scene) return;
  if (activeGM(game)) return teamProof(ctx,e) && token;
  if (!doc.hidden && !doc.isSecret && doc.disposition!==-2 && token.visible && token.isVisible &&
    !unseen(doc.actor.statuses) && !c.turns.find(t=>t.tokenId===token.id)?.hidden &&
    !legacyActive(game) && !['dae','ActiveAuras','active-auras'].some(k=>game.modules.get(k)?.active)) return token;
}

export function wardAt(context,actor,key) {
  const game=context?.game, state=fields.get(game);
  if (!state?.receipts.size || !actor || !game.combat?.started || !game.socket?.connected ||
    !game.user?.active || !game.users?.activeGM?.active || !activeGM(game) && !actor.isOwner ||
    !['auto','confirm'].includes(game.settings.get(ID,'spatialSpells'))) return;
  const ctx=state.getContext(), canvas=ctx.canvas;
  if (ctx.game!==game || !canvas?.ready || !combatAppliesToScene(game.combat,canvas.scene?.id) ||
    !canvas.tokens?.placeables || ctx.gmVisionPreview) return;
  let target;
  for (const [e,r] of state.receipts) {
    if (r.key!==key) continue;
    const token=valid(ctx,e,r);
    if (!token) continue;
    if (!target) {
      const targets=canvas.tokens.placeables.filter(t=>!t.isPreview && t.document?.actor===actor &&
        t.document.parent===canvas.scene && canvas.tokens.get(t.id)===t);
      if (targets.length!==1) return;
      target=targets[0];
    }
    if (token===target) return e;
    const from=token.document.disposition, to=target.document.disposition;
    if (![1,-1].includes(from) || from!==to && (key===power || to!==0) || actor.statuses?.has('coverTotal')) continue;
    const gap=measureAttackDistance({actionType:'rsak'},token,target,canvas.scene);
    if (gap && gap.distance*feet(canvas.scene.grid.units)<=30.0001 &&
      attackCover(gap,canvas.scene.grid,collisionTest(ctx))!==Infinity) return e;
  }
}

export function wardSave(ctx,actor,magical,against,adv) {
  const circle=!!(magical && wardAt(ctx,actor,power));
  if (circle) adv.push(names.get(power));
  if (against?.some(k=>conditions.has(k)) && wardAt(ctx,actor,purity)) adv.push(names.get(purity));
  return circle;
}

// Actor5e 5.2.5 supplies unrounded parts at calculateDamage, after its
// immunity, adjustments, resistance and vulnerability. Re-sum the parts,
// not the already rounded amount. Do not modify healing or temporary HP.
function resist(ctx,actor,parts,options={}) {
  if (!Array.isArray(parts) || !(parts.amount>0) || options.ignore===true || options.only==='healing') return;
  const bound=bondResistance(ctx,actor);
  let changed=false;
  for (const d of parts) {
    const type=d.type, key=type==='poison'?purity:type==='necrotic'?life:type==='psychic'?'intellect-fortress-tce':null;
    const linked=bound && !['healing','temphp','mixed'].includes(type) &&
      Object.hasOwn((ctx.CONFIG??globalThis.CONFIG).DND5E.damageTypes,type);
    if (!key && !linked || !(d.value>0) || !d.active || d.active.resistance || d.active.immunity ||
      options.ignore?.resistance===true || options.ignore?.resistance?.has?.(type) ||
      options.downgrade===true || options.downgrade?.has?.(type) ||
      !linked && !(type==='psychic'?fortressOn(ctx,actor):wardAt(ctx,actor,key))) continue;
    d.value/=2;
    d.active.multiplier=(d.active.multiplier??1)/2;
    d.active.resistance=true;
    changed=true;
  }
  if (!changed) return;
  parts.amount=Math.trunc(parts.reduce((sum,d)=>sum+(d.type==='temphp'?0:d.value),0)) || 0;
  if (parts.amount>0 && parts.amount<actor.system.attributes.hp.dt && !options.ignore?.threshold) {
    parts.amount=0;
    for (const d of parts) {
      d.value=0;
      Object.assign(d.active,{threshold:true,multiplier:0});
    }
  }
}

function wardEffect(ctx,e,warn) {
  const actor=e.parent;
  if (!actor?.system?.attributes?.hp || e.disabled || e.transfer || e.isSuppressed) return;
  const statuses=[...e.statuses??[]], changes=e.changes??[];
  const losses=changes.filter(c=>['system.attributes.hp.max','system.attributes.hp.tempmax'].includes(c.key) &&
    c.mode===2 && /^-\d+$/.test(c.value) && Number(c.value)<0);
  const sick=statuses.some(disease) && wardAt(ctx,actor,purity);
  const loss=losses.length && wardAt(ctx,actor,life);
  if (!sick && !loss) return;
  if (!isScripted(e) && !e.flags?.dae?.macro?.command && (sick || !statuses.length) && statuses.every(disease) &&
    (loss || !changes.length) &&
    losses.length===changes.length) {
    warn('防护灵光已拦截新增的疾病或生命上限降低效果。');
    return false;
  }
  warn('防护灵光遇到复合效果，请 GM 核对疾病或生命上限降低，其余效果仍按原生处理。');
}

export function installWardAuras({hooks,getContext,warn}) {
  const state={getContext,receipts:new Map()}, {receipts}=state;
  const bind=()=>{
    const ctx=getContext();
    if (ctx?.game && fields.get(ctx.game)!==state) fields.set(ctx.game,state);
    return ctx;
  };
  bind();
  hooks.on('createActiveEffect',(e,options,userId)=>{
    if (!wardName(trait(e)?.key)) return;
    const ctx=bind(), gm=ctx.game.users.activeGM;
    if (!activeGM(ctx.game) && gm?.active && gm.id===userId) remember(ctx,e);
  });
  hooks.on('deleteActiveEffect',e=>{receipts.delete(e);});
  hooks.on('updateActiveEffect',(e,delta,options,userId)=>{
    if (receipts.has(e) && (userId!==receipts.get(e).gm.id || e.disabled ||
      ['origin','flags','changes','statuses','transfer'].some(k=>k in delta))) receipts.delete(e);
  });
  hooks.on('deleteCombat',c=>{for (const [e,r] of receipts) if (r.combat===c) receipts.delete(e);});
  hooks.on('dnd5e.calculateDamage',(a,d,o)=>{
    if (receipts.size || d?.some?.(part=>part.type==='psychic') || bondResistance(getContext(),a))
      resist(getContext(),a,d,o);
  });
  hooks.on('preCreateActiveEffect',e=>{if (receipts.size) return wardEffect(getContext(),e,warn);});
}

const turns=new WeakMap();
export async function lifeTurn(ctx,env,c,guard,record) {
  const token=ctx.canvas.tokens.get(c.combatant?.tokenId), actor=token?.document.actor;
  if (!actor || !activeGM(ctx.game) || actor.system.attributes?.hp?.value!==0 || c.combatant.defeated ||
    actor.statuses?.has('dead') || actor.system.attributes.death?.failure>=3) return;
  const e=wardAt(ctx,actor,life), p=e && teamProof(ctx,e);
  if (!p) return;
  const type=creatureType(actor);
  if (['undead','construct'].includes(type) || spellRestriction(actor,c,'noHealing') ||
    actor.system.traits?.di?.value?.has('healing') || [...actor.effects.values()].some(t=>!t.disabled &&
      !t.isSuppressed && t.flags?.[ID]?.monsterCurse==='mummy-rot')) return;
  const source=ctx.canvas.tokens.get(p.source), turn=source && tokenResources(ctx,source);
  if (!turn || turn.actor!==e.parent || !type || type==='custom' || !(actor.system.attributes.hp.effectiveMax>0) ||
    c.turns.filter(t=>t.actor===actor).length!==1) {
    env.warn('生命灵光 · 请 GM 核对活体、生命上限及参战者，未自动恢复生命。');
    return;
  }
  const previous=turns.get(actor);
  if (previous?.combat===c && previous.round>=c.round) return;
  const check=()=>{
    guard();
    if (c.combatant?.tokenId!==token.id || ctx.canvas.tokens.get(token.id)!==token ||
      token.document.actor!==actor || wardAt(ctx,actor,life)!==e || teamProof(ctx,e)!==p)
      throw Error('生命灵光或参战者已变化，请 GM 核对恢复结果');
  };
  check();
  turns.set(actor,{combat:c,round:c.round});
  const row=await healActor(actor,1,'healing',env.hooks,check);
  if (actor.system.attributes.hp.value!==1) throw Error('生命灵光 · 未核实恢复 1 点生命，请 GM 核对');
  await record(ctx,env,turn,{rollMode:'gmroll'},{title:'生命灵光 · 回合开始',key:life,item:p.item},
    {hits:[{token,row}]},env.newId());
}
