import { gameRules } from './combat-rulings.js';
import { creatureType } from './combat-creature.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { collisionTest, obscured, opposing } from './basic-attack.js';
import { measureAttackDistance } from './continuous-range.js';
import { dropTrait, feat, featKey, featurePool, grantTrait, keyOf, levelOf, trait, traitsOf, matchesCost, nativeForm } from './class-features.js';
import { groupedSaves, rollSave, savePlan, saveMultiplier } from './spell-saves.js';
import { saveRolls } from './class-inspiration.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { combatRoll } from './combat-impact.js';
import { concentrating, endFocus, resolveDamage } from './spell-damage.js';
import { applyDirectDeath, confirmSpells } from './spell-results.js';
import { specialSurvival } from './spell-high-magic.js';
import { deathWard } from './death-ward.js';
import { controlledNpc } from './monster-passives.js';
import { modernRules } from './spell-activity.js';
import { rewardDefeat } from './class-defeat.js';
import { protectedFromFear } from './class-auras.js';
import { oathChannels } from './class-oath-cards.js';
import { oathRecord } from './class-oath-rules.js';
import { silenced, spellRestriction } from './combat-resources.js';
import { repelled } from './class-personal-wards.js';

export const channels=['divine-spark','spark-radiant','spark-necrotic','sear-undead','twilight-sanctuary','turn-undead','dreadful-aspect','control-undead','preserve-life',...oathChannels];
export const sparkType=key=>key==='spark-radiant'?'radiant':key==='spark-necrotic'?'necrotic':null;
export function sparkFormula(actor) {
  const mod=actor.system.abilities?.wis?.mod;
  if (!Number.isSafeInteger(mod)) throw Error('无法取得感知调整值');
  return (1+[7,13,18].filter(l=>levelOf(actor,'cleric')>=l).length)+'d8'+(mod>=0?'+':'')+mod;
}
// Match the class/subclass origin used by dnd5e's own feature grouping.
// A multiclass character can have two identically named Channel pools.
function origin(actor,item) {
  const flags=item.flags?.dnd5e;
  const id=String(flags?.advancementRoot??flags?.advancementOrigin??'').split('.')[0];
  const group=id && actor.items.get(id);
  if (group?.type==='class') return group.identifier || keyOf(group);
  if (group?.type==='subclass') return group.class?.identifier || group.system.classIdentifier || 'unknown';
  const cls=[item.system.sourceClass,item.system.type?.subtype].find(v=>v==='paladin' || v==='cleric');
  if (cls || item.system.source?.custom!=='TCE') return cls;
  if (item.name==='神力掌控 Harness Divine Power') return 'cleric';
  if (item.name==='驾驭神力 Harness Divine Power') return 'paladin';
}
export function channelSource(actor,key,item) {
  const pools=[...actor.items.values()].filter(i=>featKey(i)==='channel-divinity');
  const eligible=['cleric','paladin'].filter(cls=>levelOf(actor,cls)>=(cls==='cleric'?2:3));
  const desired=key==='harness-divine-power'?(origin(actor,item) || eligible.length===1 && eligible[0]):
    ['control-undead','dreadful-aspect'].includes(key) || oathChannels.includes(key)?'paladin':'cleric';
  if (!eligible.includes(desired)) return;
  const options=pools.filter(pool=>origin(actor,pool)===desired || !origin(actor,pool) && eligible.length===1);
  if (options.length===1) return options[0];
}
export function channelPool(actor,key,item) {
  const source=channelSource(actor,key,item);
  if (!source) throw Error('无法确认引导神力所属职业');
  return featurePool(actor,[],1,source);
}

// Destroy Undead modifies the same 2014 Turn Undead save. It is not an
// extra activity, a damage roll or a reason to spend another channel use.
export function destroyLimit(ctx,actor) {
  const feature=feat(actor,'destroy-undead'), level=levelOf(actor,'cleric');
  if (!feature || level<5 || modernRules(ctx.game,feature) || !matchesCost(feature,null,'free')) return;
  return level>=17?4:level>=14?3:level>=11?2:level>=8?1:.5;
}
const turnImmune=a=>!!feat(a,'turn-immunity') || a.system.traits?.ci?.value?.has('turned');
function destruction(a,limit) {
  if (!limit) return;
  const {cr}=a.system.details??{};
  if (creatureType(a)!=='undead' || !(Number.isSafeInteger(cr) && cr>=0 || [.125,.25,.5].includes(cr))) return 'review';
  if (cr>limit) return;
  if (!controlledNpc(a) || a.statuses.has('dead') || a.system.traits?.ci?.value?.has('dead') ||
    !(a.system.attributes.hp?.value>0) || nativeForm(a) || specialSurvival(a) || turnImmune(a) ||
    typeof a.createEmbeddedDocuments!=='function') return 'review';
  return 'destroy';
}
async function confirmDestruction(ctx,entries) {
  if (!entries.length || !ctx.game.user.isGM) return;
  const cls=(ctx.CONFIG??globalThis.CONFIG).ActiveEffect?.documentClass;
  const data=(await cls?.fromStatusEffect?.('dead'))?.toObject();
  if (![...data?.statuses??[]].includes('dead')) return;
  delete data._id;
  if (ctx.offlineCombat===true || gameRules(ctx) && ctx.game.settings.get(ID,'basicAttacks')==='auto') return data;
  const names=entries.map(({token})=>String(token.document.name||'NPC').replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';'));
  const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'摧毁亡灵 · GM 核对'},defaultYes:false,rejectClose:false,
    content:'<p>'+names.join('、')+' 已驱散失败。请核对挑战等级与特殊保护。防死结界可抵消本次摧毁。其余目标将标记死亡并结束专注，保留生命与临时生命。</p>',
    yes:{label:'确认摧毁'},no:{label:'仅驱散，另行裁决'}
  });
  if (ok===true) return data;
}

export function dimLight(ctx,source) {
  const {canvas}=ctx, effects=canvas.effects, point=source.center;
  if (!effects?.testInsideLight || !point) return false;
  const p={x:point.x,y:point.y,elevation:source.document.elevation};
  if (effects.testInsideDarkness?.(p)) return true;
  return !effects.testInsideLight(p,{condition:light=>{
    if (light===canvas.environment?.globalLightSource) return light.data.bright>0;
    const {x,y,bright}=light.data;
    return bright>0 && Math.hypot(p.x-x,p.y-y)<=bright;
  }});
}

const turning={'turn-the-unholy':['fiend','undead'],'turn-the-faithless':['fey','fiend']};
export function saveRecipients(ctx,turn,target,action) {
  const {source,actor,scene}=turn, {item,key,modern}=action;
  const oath=turning[key], turnUndead=!!oath || key==='turn-undead'||key==='sear-undead', control=key==='control-undead',spark=sparkType(key);
  const stat=actor.system.abilities[(turnUndead && !oath) || spark?'wis':'cha'];
  const dc=stat?.dc ?? (8+actor.system.attributes.prof+stat?.mod);
  if (!Number.isInteger(dc)) throw Error('无法取得豁免难度');
  const entries=[], actors=new Set();
  for (const token of control || spark?[target]:ctx.canvas.tokens.placeables) {
    const a=token.document.actor;
    if (!a || token===source || token.isPreview || a.statuses.has('dead') || !['npc','character'].includes(a.type)) continue;
    if (spellRestriction(actor,turn.combat,'sealed') || spellRestriction(a,turn.combat,'sealed') ||
      spellRestriction(a,turn.combat,'banished')) continue;
    if (oath?!oath.includes(creatureType(a)):(control || turnUndead) && creatureType(a)!=='undead') continue;
    if ((!turnUndead || modern) && !opposing(source,token)) continue;
    if (modern && turnUndead && (token.document.hidden || token.document.isSecret || unseen(a.statuses))) continue;
    const g=measureAttackDistance({actionType:'rsak'},source,token,scene);
    if (!g || g.distance*feet(scene.grid.units)>30.0001 || attackCover(g,scene.grid,collisionTest(ctx))===Infinity) continue;
    const sees=!unseen(actor.statuses) && !a.statuses.has('blinded') &&
      !obscured(scene,g.origin,a.statuses) && !obscured(scene,g.dest,a.statuses);
    if (turnUndead && !modern && (key==='turn-the-faithless' || !sees) &&
        (a.statuses.has('deafened') || silenced(a) || silenced(actor) || spellRestriction(actor,turn.combat,'noSpeak')) ||
      key==='dreadful-aspect' && (!sees || token.document.hidden || token.document.isSecret || unseen(a.statuses))) continue;
    if (actors.has(a)) throw Error('出现重复的关联角色，请由 GM 指定目标');
    actors.add(a);
    const immune=turnUndead && turnImmune(a) || control && !(Number.isFinite(a.system.details?.cr) && a.system.details.cr<levelOf(actor,'paladin'));
    if (immune) {entries.push({token,actor:a,immune:true});continue;}
    if (typeof a.rollSavingThrow!=='function' || (spark || key==='sear-undead') && typeof a.applyDamage!=='function')
      throw Error('无法取得目标的原生豁免或伤害接口');
    const plan=savePlan(a,{item,magical:true,turnUndead,
      statuses:key==='dreadful-aspect' || modern && turnUndead?[{status:'frightened'}]:[],
      save:{ability:spark?'con':'wis',dc,onSave:spark?'half':'none'}},
      0,ctx.CONFIG??globalThis.CONFIG,0,ctx.game);
    entries.push({token,actor:a,plan,immune,destroy:ctx.game.user.isGM && key==='turn-undead' && !modern &&
      destruction(a,action.destroy)});
  }
  if (control && !entries.length) throw Error('请选择一名不死生物');
  return entries;
}

export async function channelSaves(ctx,turn,action,entries,guard,hits,rolls,publish,env) {
  const {key,title,item,modern}=action, control=key==='control-undead';
  const sear=key==='sear-undead', turnUndead=sear || key==='turn-undead' || !!turning[key],spark=sparkType(key);
  if (control) {
    for (const t of ctx.canvas.tokens.placeables) for (const e of traitsOf(t.document.actor)) {
      const m=trait(e);
      if (m.key===key && m.source===turn.source.id && m.scene===turn.scene.id) await dropTrait(e,guard);
    }
  }
  const wards=new Map(entries.filter(e=>e.destroy==='destroy').map(e=>[e,deathWard(e.actor,ctx)]));
  const saves=await groupedSaves(entries,e=>{
    guard();
    return !e.immune && rollSave(e.actor,e.plan,ctx,guard);
  },{serial:!!ctx.game.modules?.get?.('midi-qol')?.active});
  const pending=entries.filter(e=>e.destroy==='destroy' && saves.get(e)?.success===false);
  const death=await confirmDestruction(ctx,pending);
  let review=false;
  let damage,apply;
  const type=spark || 'radiant';
  if (spark || sear && entries.some(e=>saves.get(e)?.success===false)) {
    const formula=spark?sparkFormula(turn.actor):Math.max(1,turn.actor.system.abilities.wis.mod)+'d8';
    const roll=await combatRoll(ctx,formula,type);
    rolls.push(roll);
    damage=Math.max(0,roll.total);
    const affected=entries.filter(e=>!e.immune && (spark || !saves.get(e).success))
      .map(entry=>({entry,save:saves.get(entry),multiplier:saveMultiplier(entry.plan,saves.get(entry).success)}));
    apply=affected.length && (ctx.game.settings.get(ID,'basicAttacks')!=='confirm' ||
      await (env.approve??confirmSpells)(damage,affected));
  }
  for (const entry of entries) {
    const {token,actor,plan,immune}=entry;
    guard();
    if (ctx.canvas.tokens.get(token.id)!==token || token.document.actor!==actor) throw Error('引导神力的目标已变化');
    if (immune) {hits.push({token,row:{effects:['免疫']}});continue;}
    const save=saves.get(entry), row={save,effects:[]};
    rolls.push(...saveRolls(save));
    if (save.success===false && entry.destroy) {
      if (death && pending.includes(entry) && destroyLimit(ctx,turn.actor)===action.destroy &&
        destruction(actor,action.destroy)==='destroy' && deathWard(actor,ctx)===wards.get(entry)) {
        const dead=await applyDirectDeath(ctx,turn,actor,death,'摧毁亡灵','destroy-undead',turn.stamp,guard);
        row.effects.push(dead?'摧毁亡灵':'防死结界 · 抵消直接死亡');
        if (dead) {hits.push({token,row});continue;}
        // The ward negated the lethal feature. The separate failed
        // Turn Undead save still applies, without rolling or paying again.
      } else review=true;
    }
    if (turnUndead && (turnImmune(actor) || actor.statuses.has('dead'))) {
      row.effects.push('状态变化，未再处理');hits.push({token,row});continue;
    }
    // Resolve Sear Undead before applying this cast's conditions so the
    // damage can wake earlier spells without undoing this turning.
    if (spark || sear && !save.success) {
      if (apply) {
        row.damage=[{type,value:damage,properties:new Set(['mgc'])}];
        row.total=damage;
        await resolveDamage(ctx,env.hooks,actor,row,guard,saveMultiplier(plan,save.success));
        rolls.push(...row.focusRolls??[]);
        if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,{rollMode:publish?'publicroll':'gmroll'},guard);
      } else row.effects.push('GM 未应用伤害');
    }
    if (!spark && !save.success && !row.dropped) {
      // The 2014 restriction is a distinct effect, not the Frightened
      // condition. A creature immune to fear can still be turned.
      const requested=control || turnUndead && !modern?[]:turnUndead?['frightened','incapacitated']:['frightened'];
      const statuses=requested.filter(k=>!actor.system.traits?.ci?.value?.has(k) && !repelled(ctx,actor,turn.actor,k,turn.source,token) &&
        !(k==='frightened' && protectedFromFear(ctx,token)));
      const data=control?{scene:turn.scene.id}:turnUndead?{wake:true,modern}:{repeatDC:plan.dc,public:publish};
      const applied=(control || turnUndead && !modern || statuses.length) && await grantTrait(turn,actor,turnUndead?'turn-undead':key,title,{item,rounds:control?14400:10,statuses,
        data,...(control?{seconds:86400}:{})},guard);
      row.effects.push(applied?title:'免疫');
      if (applied && key==='dreadful-aspect') oathRecord(ctx,turn,item,applied);
      if (applied && statuses.includes('incapacitated')) {
        for (const e of concentrating(actor)) {guard();await endFocus(actor,e.id);}
      }
      if (applied && requested.length!==statuses.length) row.effects.push(statuses.includes('frightened')?'免疫失能':'免疫恐慌');
    }
    hits.push({token,row});
  }
  if (review) env.areas.flagReview(turn.combat,turn.scene,'摧毁亡灵 · 未确认的目标仅驱散，请核对挑战等级、特殊保护与死亡状态。已结算豁免和资源，勿重复使用。');
}
