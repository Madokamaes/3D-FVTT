import { gameRules } from './combat-rulings.js';
import { ATTACK_MODULE as ID, turnWeapons, prepareAttack, poseStamp, opposing, collisionTest, obscured } from './basic-attack.js';
import { attackCover, feet, unseen } from './basic-attack-rules.js';
import { damageConfig } from './basic-attack-rolls.js';
import { measureAttackDistance } from './continuous-range.js';
import { activeGM, combatantFor, spellRestriction } from './combat-resources.js';
import { voluntary } from './combat-turn-choice.js';
import { addDamageRoll } from './abilities/effects.js';
import { dropTrait, grantTrait, trait, traitsOf } from './class-features.js';
import { combatRoll } from './combat-impact.js';
import { resolveDamage } from './spell-damage.js';
import { rewardDefeat } from './class-defeat.js';
import { confirmSpells } from './spell-results.js';
import { recordAction } from './combat-action-runtime.js';

const pending=new WeakMap();
const valid=v=>{if (!v) throw Error('剑术戏法的武器、角色、目标位置或攻击条件已改变');};
const escape=s=>String(s).replace(/[&<>\[\]@]/g,c=>'&#'+c.charCodeAt(0)+';');
function jumpingFlame(ctx,turn,victim,t) {
  const {source,actor,scene}=turn, a=t.document.actor;
  if (victim===t || victim.document.actor===a || !a || !opposing(source,t) || t.document.hidden || t.isPreview ||
      t.document.isSecret || t.document.disposition===-2 || actor.statuses.has('blinded') || unseen(a.statuses) ||
      a.statuses.has('dead') || spellRestriction(a,turn.combat,'banished') ||
      spellRestriction(actor,turn.combat,'control',t.id) || !combatantFor(ctx,t)) return false;
  const g=measureAttackDistance({actionType:'rsak'},victim,t,scene);
  const sight=measureAttackDistance({actionType:'rsak'},source,t,scene);
  return g && sight && g.distance*feet(scene.grid.units)<=5.0001 &&
    !obscured(scene,sight.origin,actor.statuses) && !obscured(scene,sight.dest,a.statuses) &&
    [g,sight].every(p=>attackCover(p,scene.grid,collisionTest(ctx))!==Infinity);
}

const weapons=turn=>turnWeapons(turn).filter(w=>!w.manual && !w.offhand && !w.natural && !w.hew && !w.haste &&
  w.item.type==='weapon' && w.group==='melee' && w.activity.actionType==='mwak' && w.item.system.equipped &&
  ['simpleM','martialM'].includes(w.item.system.type?.value));

// GM resolves weapon/grip and the optional jump before any cost, attack
// or counterspell. No hidden inventory or selectable IDs travel by socket.
export async function chooseBlade(ctx,cast,user) {
  const {turn,spell,plan}=cast,{actor}=turn, target=plan.targets[0].token;
  const fire=spell.id.startsWith('green-flame-'), level=actor.system.details.level;
  const cls=spell.item.system.sourceClass;
  const ability=actor.spellcastingClasses?.[cls]?.spellcasting?.ability || actor.classes?.[cls]?.system.spellcasting?.ability ||
    ({wizard:'int',sorcerer:'cha',warlock:'cha',bard:'cha',cleric:'wis',druid:'wis',paladin:'cha',ranger:'wis',artificer:'int'})[cls] ||
    (!cls && actor.system.attributes.spellcasting);
  const mod=actor.system.abilities?.[ability]?.mod;
  valid(Number.isSafeInteger(level) && level>0 && level<=20 && (!fire || Number.isSafeInteger(mod)) && combatantFor(ctx,target));
  const dice=Number(level>=5)+Number(level>=11)+Number(level>=17);
  const options=weapons(turn).map(w=>({w,version:w.item._stats?.modifiedTime}));
  if (!options.length) throw Error('请先装备可执行三维近战攻击的简易或军用武器');
  const others=fire?ctx.canvas.tokens.placeables.filter(t=>jumpingFlame(ctx,turn,target,t))
    .map(t=>({token:t,actor:t.document.actor,position:poseStamp(t)})):[];
  let choice=options[0], jump;
  if (gameRules(ctx)) jump=others[0];
  else if (options.length>1 || others.length) {
    const select=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
      window:{title:'GM 核对剑术戏法'},rejectClose:false,
      content:'<p>请按施法者的选择确认近战武器和握法。关闭不扣费。</p><select name="grip">'+
        options.map(({w},i)=>'<option value="'+i+'">'+escape(w.label)+'</option>').join('')+'</select>'+
        (others.length?'<p>命中后可跳至主目标周围 5 尺内的可见敌人</p><select name="jump"><option value="">不跳转</option>'+
          others.map(({token},i)=>'<option value="'+i+'">'+escape(token.document.name)+'</option>').join('')+'</select>':''),
      ok:{label:'确认',callback:(_,b)=>({grip:b.form.elements.grip.value,jump:b.form.elements.jump?.value})}
    });
    if (!select || !/^\d+$/.test(select.grip) || !options[select.grip] || select.jump && !others[select.jump])
      throw Error('未确认武器与目标，未消耗动作');
    choice=options[select.grip];jump=others[select.jump];
  }
  return {...choice,target,user,fire,jump,dice,mod};
}

export function verifyBlade(ctx,cast) {
  const {turn,blade:b}=cast, {target,jump,w,version,user,fire,dice}=b;
  valid(activeGM(ctx.game) && ['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks')) &&
    w.item._stats?.modifiedTime===version && weapons(turn).some(o=>o.key===w.key && o.item===w.item && o.activity===w.activity) &&
    (!jump || ctx.canvas.tokens.get(jump.token.id)===jump.token && jump.token.document.actor===jump.actor &&
      jump.position===poseStamp(jump.token) && jumpingFlame(ctx,turn,target,jump.token)));
  const plan=prepareAttack(ctx,turn,w,target,{execute:true,user});
  if (plan.reason) throw Error(plan.reason);
  valid(!plan.range.ranged);
  const damage=damageConfig(plan,ctx.CONFIG??globalThis.CONFIG,ctx.game.system);
  if (dice) addDamageRoll(damage,dice+'d8',fire?'fire':'thunder',{magical:true,independent:true});
  return {turn,user,target,weapon:w,plan,damage};
}

export async function secondary(ctx,turn,token,formula,type,title,env,check,request,caution=false) {
  const actor=token.document.actor, roll=await combatRoll(ctx,formula,type), n=Math.max(0,roll.total);
  const entry={actor,token},row={effects:[title]};
  const apply=!caution && ctx.game.settings.get(ID,'spatialSpells')==='auto' ||
    await (env.approve??confirmSpells)(n,[{entry,multiplier:1}]);
  check();
  if (apply) {
    row.damage=[{type,value:n,properties:new Set(['mgc'])}];row.total=n;
    await resolveDamage(ctx,env.hooks,actor,row,check,1);
    if (row.dropped) await rewardDefeat(ctx,env,turn.source,token,request,check);
  } else row.effects.push('GM 未应用伤害');
  await recordAction(ctx,env,turn,request,{title},{rolls:[roll,...row.focusRolls??[]],hits:[{token,row}]},env.newId());
}

export async function resolveBlade(ctx,cast,env,check) {
  const {turn,spell,id,request,blade:b}=cast, {fire,jump,dice,mod,target,w,version}=b, entry=cast.plan.targets[0];
  const current=verifyBlade(ctx,cast);
  const result=await env.strike(current,{...request,id:env.newId(),kind:'blade',resourceId:id},()=>{
    check(entry);
    valid(turn.actor.items.get(w.item.id)===w.item && version===w.item._stats?.modifiedTime);
  });
  cast.riderPayment={...result.payment,attacked:true};
  const effects=[result.hit?'近战武器命中':'未命中，未触发附加效果'];
  if (result.hit && fire && jump) {
    const verify=()=>{
      check(entry);
      valid(ctx.canvas.tokens.get(jump.token.id)===jump.token && jump.token.document.actor===jump.actor &&
        jump.position===poseStamp(jump.token) && jumpingFlame(ctx,turn,target,jump.token));
    };
    verify();
    await secondary(ctx,turn,jump.token,dice?dice+'d8'+(mod>=0?'+':'')+mod:String(Math.max(0,mod)),
      'fire','翠炎剑 · 跳跃火焰',env,verify,request);
    effects.push('已结算跳跃火焰');
  }
  if (result.hit && !fire && !result.dropped && !entry.actor.statuses.has('dead')) {
    check(entry);
    const actor=entry.actor,threshold=spell.id.endsWith('tce')?5:0;
    for (const old of traitsOf(actor)) if (trait(old).key==='booming-blade' && pending.has(old)) await dropTrait(old,()=>check(entry));
    const e=await grantTrait(turn,actor,'booming-blade','轰雷剑 · 自愿移动'+(threshold?' 5 尺':'')+'时触发',
      {item:spell.item,data:{target:target.id,cast:id}},()=>check(entry));
    pending.set(e,{turn,target,actor,gm:ctx.game.user,threshold,dice:dice+1,moved:0,seen:new Set(),
      revision:e._stats?.modifiedTime,cast:id,round:turn.combat.round,request:{rollMode:request.rollMode}});
    effects.push('轰雷剑待触发');
  }
  return cast.outcome={shared:{rolls:[],total:0},rows:[{entry,effects,complete:true}]};
}

export function installBoomingBlade(env) {
  env.hooks.on('moveToken',(doc,movement)=>{
    const ctx=env.getContext(), combat=ctx.game.combat;
    if (!combat?.started || !activeGM(ctx.game) || !movement?.id || doc.parent!==ctx.canvas.scene ||
        !doc.actor || !movement.origin || !movement.passed?.waypoints?.length) return;
    for (const e of traitsOf(doc.actor)) {
      const r=pending.get(e);
      if (!r || r.target.document!==doc || r.gm!==ctx.game.user || combat!==r.turn.combat || r.seen.has(movement.id)) continue;
      const grid=doc.parent.grid, scale=grid.distance/grid.size;
      let a=movement.origin;
      r.seen.add(movement.id);
      for (const p of movement.passed.waypoints) {
        if (p.intermediate) continue;
        const length=Math.hypot((p.x-a.x)*scale,(p.y-a.y)*scale,p.elevation-a.elevation)*feet(grid.units);
        if (Number.isFinite(length) && voluntary(p) && ['walk','fly','swim','climb','crawl','burrow'].includes(p.action??'walk'))
          r.moved+=length;
        a=p;
      }
      if (!r.moved || r.moved+1e-6<r.threshold) continue;
      pending.delete(e);
      env.areas.enqueue(async(ctx,c,check)=>{
        const {turn,target,actor}=r, index=c.turns.indexOf(turn.current);
        if (c!==turn.combat || index<0 || c.round>r.round+1 || c.round===r.round+1 && c.turn>=index ||
            actor.effects.get(e.id)!==e || e._stats?.modifiedTime!==r.revision || !traitsOf(actor).includes(e) ||
            trait(e).cast!==r.cast || ctx.canvas.tokens.get(target.id)!==target || target.document.actor!==actor ||
            ctx.canvas.tokens.get(turn.source.id)!==turn.source || turn.source.document.actor!==turn.actor ||
            !combatantFor(ctx,target) || actor.statuses.has('dead') || spellRestriction(actor,c,'banished') ||
            !['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells'))) return;
        await dropTrait(e,check);
        await secondary(ctx,turn,target,r.dice+'d8','thunder','轰雷剑 · 移动雷鸣',env,check,r.request);
      },combat);
    }
  });
}
