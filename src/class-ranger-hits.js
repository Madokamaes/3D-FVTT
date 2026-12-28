import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM, spellRestriction } from './combat-resources.js';
import { armament } from './armament-state.js';
import { combatRoll } from './combat-impact.js';
import { supported } from './class-smite-cards.js';
import { collisionTest, poseStamp } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { measureAttackDistance } from './continuous-range.js';
import { recordAction } from './combat-action-runtime.js';
import { rewardDefeat } from './class-defeat.js';
import { saveRolls } from './class-inspiration.js';
import { savePlan, rollSave, saveMultiplier } from './spell-saves.js';
import { resolveDamage, rollSpellDamage, endFocus } from './spell-damage.js';
import { confirmSpells } from './spell-results.js';

const burstName=r=>r.ice?'冰刃':r.lightning?'闪电箭矢':'棘雹术';

// Evaluate on the GM at hit time, never as part of a player's preview.
export function hailTargets(ctx,r,primary) {
  const {scene,source}=r, grid=scene.grid, tokens=ctx.canvas.tokens.placeables, factor=feet(grid.units);
  if (!tokens || tokens.length>512 || !Number.isFinite(factor)) return;
  const entries=[], seen=new Set();
  try {
    // A creature may not have finished drawing on the GM's canvas. Do
    // not silently skip it when reconstructing the set of recipients.
    const drawn=new Set(tokens.map(t=>t.document));
    for (const doc of scene.tokens.values()) if (doc.actorId && (!doc.actor || !drawn.has(doc))) return;
    const collision=collisionTest(ctx);
    for (const token of tokens) {
      const d=token.document, actor=d?.actor;
      if (token.isPreview || !['character','npc'].includes(actor?.type) ||
          spellRestriction(actor,ctx.game.combat,'banished')) continue;
      const gap=measureAttackDistance({actionType:'rwak'},primary,token,scene);
      if (!gap || !Number.isFinite(gap.distance)) return;
      if (token!==primary && gap.distance*factor>(r.lightning?10:5)+.00001) continue;
      const cover=token===primary?0:attackCover(gap,grid,collision);
      if (cover===Infinity) continue;
      if (ctx.canvas.tokens.get(token.id)!==token || ['pending','paused'].includes(d.movement?.state) ||
          seen.has(actor) || typeof actor.applyDamage!=='function' || typeof actor.rollSavingThrow!=='function' ||
          !actor.system.abilities?.dex) return;
      seen.add(actor);
      const caution=token===source || source.document.disposition*d.disposition!==-1 ||
        d.hidden || d.isSecret || token.visible!==true || token.isVisible!==true || unseen(actor.statuses) ||
        scene.tokenVision && token!==primary;
      entries.push({token,actor,pose:poseStamp(token),cover,caution:!!caution});
    }
    if (entries.some(e=>e.token===primary)) return entries;
  } catch { /* Incomplete geometry must not produce a partial burst. */ }
}

async function approveArea(ctx,env,r,entries) {
  if (!entries.some(e=>e.caution) || gameRules(ctx) && ctx.game.settings.get(ID,'spatialSpells')==='auto') return true;
  if (ctx.offlineCombat===true) return await env.approve?.(null,entries.map(entry=>({entry})))===true;
  const names=entries.map(e=>String(e.token.document.name).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('@','&#64;').replaceAll('[','&#91;')+(e.caution?'（请核对）':''));
  return await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:burstName(r)+' · GM 核对范围'},
    content:'<p>包括自身、友军、中立或可见性待核对的生物。是否对以下生物进行敏捷豁免并结算 '+
      r.dice+(r.ice?'d6 寒冷':r.lightning?'d8 闪电':'d10 穿刺')+'伤害？</p><p>'+names.join('、')+'</p>',
    yes:{label:'按此范围结算'},no:{label:'交给 GM 手动结算'},defaultYes:false,rejectClose:false
  })===true;
}

export async function resolveHail(ctx,env,r,turn,primary,guard) {
  const {game,canvas}=ctx, policy=game.settings.get(ID,'spatialSpells'), config=ctx.CONFIG??globalThis.CONFIG;
  const title=burstName(r);
  const manual=()=>env.areas.flagReview(turn.combat,turn.scene,title+'已触发，范围或受术者未确认。请 GM 手动核对本次豁免与伤害。');
  const entries=r.burst;
  const recipients=new Map(entries?.map(e=>[e.token,e]));
  const check=()=>{
    guard();
    if (!activeGM(game) || r.gm!==game.user || !supported(ctx) || game.settings.get(ID,'spatialSpells')!==policy ||
        !['auto','confirm'].includes(policy) || turn.actor.items.get(r.item.id)!==r.item ||
        r.item._stats?.modifiedTime!==r.version || entries?.some(e=>canvas.tokens.get(e.token.id)!==e.token ||
          e.token.document.actor!==e.actor || poseStamp(e.token)!==e.pose ||
          ['pending','paused'].includes(e.token.document.movement?.state)))
      throw Error(title+'结算中断，请 GM 核对已进行的豁免和伤害');
  };
  const sameArea=()=>{
    const live=hailTargets(ctx,r,primary);
    return live && live.length===recipients.size && live.every(l=>{
      const e=recipients.get(l.token);
      return e && l.pose===e.pose && l.actor===e.actor && l.cover===e.cover && (e.caution || !l.caution);
    });
  };
  if (!sameArea()) return manual();
  check();
  // The weapon could have killed the primary. Its space still fixes the
  // centre of the burst, even if it is no longer a valid damage recipient.
  const dead=new Set(entries.filter(e=>e.actor.statuses.has('dead')));
  const list=entries.filter(e=>!dead.has(e) && (!r.lightning || e.token!==primary))
    .sort((a,b)=>(a.token===r.source)-(b.token===r.source));
  if (!list.length) return;
  const approved=await approveArea(ctx,env,r,list);
  check();
  if (!approved || !sameArea() || entries.some(e=>dead.has(e)!==e.actor.statuses.has('dead'))) return manual();
  const spell={item:r.item,save:{ability:'dex',dc:r.dc,onSave:r.ice?'none':'half'}};
  for (const e of list) e.plan=savePlan(e.actor,spell,e.cover,config,0,game);
  const type=r.ice?'cold':r.lightning?'lightning':'piercing';
  const options={type,types:[type],properties:['mgc']};
  const damage=await rollSpellDamage({rolls:[{parts:[r.dice+(r.ice?'d6':r.lightning?'d8':'d10')],data:{},options}],isCritical:false,
    critical:{allow:false},hookNames:['damage']},config);
  const rolls=[...damage.rolls], rows=[], hits=[];
  check();
  for (const entry of list) {
    const {actor,plan}=entry;
    const save=await rollSave(actor,plan,ctx,check);
    check();
    rolls.push(...saveRolls(save));
    rows.push({entry,save,multiplier:saveMultiplier(plan,save.success)});
  }
  const apply=policy==='auto' || await (env.approve??confirmSpells)(damage.total,rows);
  check();
  if (!sameArea()) throw Error(title+'范围在豁免后已改变，请 GM 核对');
  for (const {entry,save,multiplier} of rows) {
    const {token,actor}=entry, row={save,total:damage.total,
      damage:damage.damage.map(d=>({...d,properties:new Set(d.properties)}))};
    if (apply) {
      await resolveDamage(ctx,env.hooks,actor,row,check,multiplier);
      check();
      if (row.dropped) await rewardDefeat(ctx,env,r.source,token,{rollMode:'gmroll'},check);
      check();
      rolls.push(...row.focusRolls??[]);
    } else row.effects=['GM 未应用伤害'];
    hits.push({token,row});
  }
  await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:title+(r.lightning?' · 周围 10 尺':' · 周围 5 尺')},
    {rolls,hits,audit:['共享伤害 '+damage.total]},env.newId());
  guard();
}

export async function iceBurst(ctx,env,cast,target,guard) {
  const {turn,spell}=cast,item=spell.item;
  const r={source:turn.source,scene:turn.scene,gm:ctx.game.user,item,version:item._stats?.modifiedTime,
    ice:true,dice:spell.cost.level+1,dc:spell.iceDC};
  r.burst=hailTargets(ctx,r,target);
  await resolveHail(ctx,env,r,turn,target,guard);
}

// The primary hit replaced its weapon damage before the normal critical
// roll. A miss still has a separate half-damage line, without hit riders.
export async function resolveLightning(ctx,env,current,result,guard) {
  const {turn,plan,target}=current,b=plan.arm?.lightning;
  if (!b) return;
  guard();
  if (armament(ctx.game,turn.actor,'lightning-arrows')?.e!==b.e) throw Error('闪电箭矢专注已变化');
  const {m,item}=b, stat=turn.actor.system.abilities[m.ability];
  const r={source:turn.source,scene:turn.scene,gm:ctx.game.user,item,version:item._stats?.modifiedTime,
    lightning:true,dice:m.level-1,dc:stat.dc??8+stat.mod+turn.actor.system.attributes.prof};
  r.burst=hailTargets(ctx,r,target);
  await endFocus(turn.actor,b.focus.id);
  guard();
  if (!result.hit && !result.deflected && !result.redirected) {
    const roll=await combatRoll(ctx,(m.level+1)+'d8','lightning');
    const row={total:roll.total,damage:[{type:'lightning',value:roll.total,properties:new Set(['mgc'])}]};
    const apply=ctx.game.settings.get(ID,'spatialSpells')==='auto' ||
      await (env.approve??confirmSpells)(roll.total,[{entry:{token:target},multiplier:.5}]);
    guard();
    if (apply) {
      await resolveDamage(ctx,env.hooks,target.document.actor,row,guard,.5);
      if (row.dropped) await rewardDefeat(ctx,env,turn.source,target,{rollMode:'gmroll'},guard);
    } else row.effects=['GM 未应用伤害'];
    await recordAction(ctx,env,turn,{rollMode:'gmroll'},{title:'闪电箭矢 · 未命中减半'},
      {rolls:[roll,...row.focusRolls??[]],hits:[{token:target,row}]},env.newId());
  }
  if (!result.deflected) await resolveHail(ctx,env,r,turn,target,guard);
}
