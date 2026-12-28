import { attackBlock, attackTurn, poseStamp, prepareAttack, turnWeapons } from './basic-attack.js';
import { incapacitated, unseen } from './basic-attack-rules.js';
import { damageConfig } from './basic-attack-rolls.js';
import { checkRecipient, techniqueChoices, planTechnique } from './class-actions.js';
import { feat, featurePool, levelOf, ongoing, trait, dieSize } from './class-features.js';
import { classSpell } from './class-magic.js';
import { saveRecipients, sparkFormula, sparkType } from './class-divinity.js';
import { riderChoices, riderPlan, weaponRiders } from './class-strike.js';
import { saveAura } from './class-auras.js';
import { criticalChance, damageOutlook, expectedRolls, previewDice, decimal } from './combat-advice-score.js';
import { combatantTokenIdInScene } from './combat-portraits.js';
import { canSeeToken, moveProhibited, projectedToken } from './combat-reach.js';
import { activeGM } from './combat-resources.js';
import { blockedRecovery, deathState } from './combat-death.js';
import { tactics, planTactic } from './combat-tactics.js';
import { slotChoices } from './spell-activity.js';
import { concentrating } from './spell-damage.js';
import { savePlan } from './spell-saves.js';
import { planPush } from './combat-motion.js';
import { missionDistance } from './combat-tactics-score.js';

// GM-local tie breaker, applied only after the owner, reaction availability
// and delegation policy have admitted each offer. Never send the odds or
// the attack margin through a player decision packet.
export function reactionPriority({kind,turn,margin=0}) {
  if (kind==='shield') return 100;
  if (kind==='deflect') return 60+Math.min(20,levelOf(turn.actor,'monk'));
  if (kind==='dodge') return 55;
  if (kind==='intercept') return 44;
  if (kind==='cutting') return 80*(1-Math.max(0,margin)/dieSize(levelOf(turn.actor,'bard')));
  return 1;
}

function current(ctx,turn) {
  if (!turn || turn.actor.type!=='npc' || turn.actor.hasPlayerOwner || !activeGM(ctx.game) ||
    ctx.game.paused || ctx.gmVisionPreview || ctx.attacks?.busy ||
    ctx.targetPolicy?.busy || ctx.targetSelector?.isActive || turn.current.hidden || turn.current.defeated ||
    turn.record?.pending || turn.reactionPending || !canSeeToken(turn.source) ||
    !(turn.actor.system.attributes.hp?.value>0) || incapacitated(turn.actor.statuses) ||
    ['pending','paused'].includes(turn.source.document.movement?.state)) return false;
  const live=attackTurn(ctx);
  return live?.stamp===turn.stamp && live.actor===turn.actor && live.source===turn.source &&
    live.previous?.id===turn.previous?.id && live.current===turn.current;
}

function preview(ctx,turn,action,target=turn.source,options={},tactic=false) {
  const kind=tactic?'tactic':'technique';
  const intent={kind,turn:turn.stamp,previous:turn.previous?.id??'',actor:poseStamp(turn.source),
    key:action.key,item:action.item?.id??action.receipt??'',target:target.id,position:poseStamp(target),...options};
  const plan=(tactic?planTactic:planTechnique)(ctx,turn,intent,ctx.game.user);
  if (plan.target!==target || plan.action.item!==action.item) throw Error('目标或能力已改变');
  // planLong sets "other" while preparing, then applies spellPayment when
  // the cast finishes. Verify the committed receipt, including bonus casts.
  const patch=action.long?.buff && action.long.finish?
    (action.long.bonus?{bonus:true,bonusSpell:true}:{action:'spell'}):plan.patch;
  return {kind,intent,patch,key:[action.key,intent.item,target.id,options.slot,options.value].join('/'),
    title:action.title+(target===turn.source?'':' → '+target.document.name)};
}

export function retreatTactic(ctx,turn,key) {
  const a=tactics(ctx,turn).find(row=>row.key===key && !row.disabled && row.target==='self');
  if (a) return {...preview(ctx,turn,a,turn.source,{},true),score:100,reasons:[a.title]};
}

export function bonusDisengage(ctx,turn) {
  if (!current(ctx,turn) || turn.bonus || !ctx.allowMovement || moveProhibited(turn) ||
    turn.action==='disengage' || turn.record?.techniques?.includes('disengage') ||
    turn.actor.statuses.has('disengaging') || turn.actor.statuses.has('disengage')) return;
  const actions=techniqueChoices(ctx,turn);
  for (const key of ['cunning-action-disengage','monk-disengage','wind-disengage']) {
    const a=actions.find(a=>a.key===key && !a.disabled);
    if (!a) continue;
    try {
      const {intent,patch}=preview(ctx,turn,a);
      if (patch.bonus && patch.techniques?.includes('disengage')) return intent;
    } catch { /* No alternative may silently spend the main action here. */ }
  }
}

const hp=t=>t.document.actor.system.attributes.hp;
const disabled=t=>['paused','pending'].includes(t.document.movement?.state);

// An unconscious body still occupies space. Before spending an attack
// to clear it, check the centre and rim for room to stand. The normal
// pathfinder checks the actual landing after the shove resolves.
function opensLanding(state,target,end) {
  const {self,mission:{point:{x,y,elevation},radius},observation:{units,grid}}=state;
  const r=Math.floor(radius),size=grid.size;
  return [[x,y],[x-r,y],[x+r,y],[x,y-r],[x,y+r]].some(([px,py])=>
    units.every(u=>{
      const p=u===target?end:u;
      return u===self || p.elevation!==elevation ||
        px+self.width*size<=p.x || p.x+u.width*size<=px ||
        py+self.height*size<=p.y || p.y+u.height*size<=py;
    }));
}

function friends(ctx,turn) {
  const list=[], seen=new Set([turn.actor]);
  for (const c of turn.combat.turns) {
    if (c.hidden || c.defeated || c.isDefeated) continue;
    const id=combatantTokenIdInScene(c,{sceneId:turn.scene.id,gm:true});
    const token=id && ctx.canvas.tokens.get(id), d=token?.document;
    if (!canSeeToken(token) || disabled(token) || d.parent!==turn.scene || !d.actor ||
      d.disposition!==turn.source.document.disposition || seen.has(d.actor) || unseen(d.actor.statuses) ||
      deathState(d.actor).dead || !(hp(token)?.value>=0) || !(hp(token).max>0)) continue;
    seen.add(d.actor);list.push(token);
  }
  const ratio=t=>hp(t).value/hp(t).max;
  return [turn.source,...list.sort((a,b)=>ratio(a)-ratio(b)).slice(0,10)];
}

// Estimate the actual extra dice after the same native base damage, riders,
// resistances, HP cap and damage threshold. No Roll or resource is created.
function withRider(ctx,turn,c,rider) {
  const {enemy,plan,weapon}=c, target=enemy.token;
  const base=damageConfig(plan,ctx.CONFIG??globalThis.CONFIG,ctx.game.system);
  const damage={rolls:base.rolls.map(r=>({...r,parts:[...r.parts]}))}, result={};
  weaponRiders(ctx,{turn,weapon,target,plan,rider},result,damage);
  const curve=c.curve && {};
  const odds=expectedRolls(previewDice(ctx,damage.rolls,base.critical??{}),target.document.actor,enemy.hp,plan.chance,
    {critical:criticalChance(plan),curve});
  return odds && {...odds,notes:result.notes??[],...(curve?{curve}:{})};
}

// A rider changes only the first blow. A power strike may also be
// repeated, but each actual attack still gets an independent decision.
function replaceStrike(c,odds,first,repeat=c.curve?.repeat) {
  c.outlook=odds;
  if (!first || !c.curve) return;
  const {rays}=c.curve, hp=c.enemy.hp;
  Object.assign(c.curve,{first,repeat});
  if (!(rays>1) || odds.burst || !repeat) return;
  let sum=first,work=0;
  for (let i=1;i<rays;i++) {
    if ((work+=sum.size*repeat.size)>16384) return;
    const next=new Map();
    for (const [x,p] of sum) for (const [y,q] of repeat) {
      const d=Math.min(hp,x+y);
      next.set(d,(next.get(d)??0)+p*q);
    }
    sum=next;
  }
  let effective=0;
  for (const [d,p] of sum) effective+=d*p;
  c.outlook.burst={effective,drop:sum.get(hp)??0};
}

export function improveAttacks(ctx,turn,attacks,deadline) {
  if (!attacks.length || !current(ctx,turn)) return;
  const options=riderChoices(turn);
  const power=feat(turn.actor,'sharpshooter','great-weapon-master');
  if (!options.length && !power) return;
  // A bow may have ten legal firing positions against a single target.
  // Compare the best shot and the best overall route for each weapon.
  const shots=new Map();
  for (const c of attacks) if (c.curve && c.route && c.plan.range.ranged && !c.enemy.down) {
    const key=c.enemy.token.id+'/'+c.weapon.key;
    const pair=shots.get(key)??[c,c];
    if (c.plan.chance>pair[0].plan.chance) pair[0]=c;
    if (c.score>pair[1].score) pair[1]=c;
    shots.set(key,pair);
  }
  const origins=new Set([...shots.values()].flat());
  for (const c of attacks) {
    if (performance.now()>=deadline) return;
    if (c.rider || c.enemy.down || !c.outlook || !(c.plan.chance>0) || disabled(c.enemy.token)) continue;
    const target=c.enemy.token, victim=target.document.actor;
    const at=c.route?{...turn,source:projectedToken(turn.source,c.route.points.at(-1))}:turn;
    // A route is only a forecast. Its weapon, rider and target are all
    // recomputed from the real position after movement. Limit the number
    // of varied ranged origins that require expensive damage convolutions.
    if (c.route && (!c.curve || c.plan.range.ranged && !origins.has(c))) continue;
    let best;
    for (const [id,label] of options) {
      if (performance.now()>=deadline) return;
      if (id==='favored' && (concentrating(turn.actor).length || turn.actor.statuses.has('concentrating'))) continue;
      try {
        const rider=c.curve?riderPlan(ctx,at,c.weapon,id,c.plan,target):riderPlan(ctx,turn,c.weapon,id);
        let value, outlook, reason,stun;
        if (rider.kind==='stun') {
          if (incapacitated(victim.statuses) || victim.system.traits?.ci?.value?.has('stunned') ||
            typeof victim.rollSavingThrow!=='function') continue;
          const save=savePlan(victim,{item:rider.item,save:{ability:'con',dc:rider.dc,onSave:'none'}},
            0,ctx.CONFIG??globalThis.CONFIG,saveAura(ctx,victim));
          if (save.chance==null) continue;
          stun=save.chance;
          value=(c.plan.chance-c.outlook.drop)*(save.chance*(c.enemy.next?28:21)+(rider.modern?4:0))-1.5;
          reason='对方体质豁免失败率 '+decimal(save.chance*100)+'%';
        } else {
          outlook=withRider(ctx,at,c,rider);
          if (!outlook) continue;
          const gain=outlook.effective-c.outlook.effective;
          const expense=rider.pick ? (1.3*rider.pick.level+(rider.pick.value===1?2:0))*c.plan.chance+(rider.activity?2:0) : rider.pool?1:0;
          value=gain*2.5+(outlook.drop-c.outlook.drop)*24-expense;
          reason='预计多造成 '+decimal(gain)+' 点有效伤害';
        }
        if (value>0 && (!best || value>best.value)) best={id,label,reason,value,outlook,stun};
      } catch { /* Unavailable, cannot pay, or cannot prove an improvement. */ }
    }
    // The arena offers either a rider or a power strike. Compare the two
    // with crits, current advantage, resistances and the actual HP cap.
    if (power && c.curve && c.plan.chance>.35 && c.enemy.hp>6 &&
        !turn.record?.sequence?.length && performance.now()<deadline) {
      try {
        const plan=prepareAttack(ctx,at,c.weapon,target,{power:true});
        const curve={ongoing:true};
        const outlook=!plan.reason && damageOutlook(ctx,at,c.weapon,target,plan,c.enemy.hp,c.curve.rays,curve);
        if (outlook && curve.first) {
          const value=(outlook.effective-c.outlook.effective)*2.5+(outlook.drop-c.outlook.drop)*32;
          if (value>(best?.value??0)+.25) {
            c.plan=plan;
            replaceStrike(c,outlook,curve.first,curve.repeat);
            c.score+=value;
            c.factors.push({name:'强力攻击的命中与伤害取舍',value});
            c.reasons=['强力攻击 · 命中 −5，伤害 +10',...outlook.notes];
            continue;
          }
        }
      } catch { /* The unmodified attack remains available. */ }
    }
    if (!best) continue;
    c.rider=best.id;
    if (c.curve) {
      // A preceding bonus spell can spend the slot or action required
      // for a rider. Retain the verified ordinary attack for that branch.
      c.curve.plain=c.curve.first;
      if (best.stun) c.curve.stun=best.stun;
    }
    if (best.outlook) replaceStrike(c,best.outlook,best.outlook.curve?.first);
    c.score+=best.value;
    c.factors?.push({name:best.label,value:best.value});
    c.reasons.push(best.label+' · 命中后生效 · '+best.reason);
  }
}

// A sequence and Action Surge only make sense if at least one real attack
// can be made after payment. Check the projected budget without saving it.
function nextStrike(ctx,turn,weapons,enemies) {
  let best;
  for (const weapon of weapons) for (const enemy of enemies) {
    if (weapon.manual || weapon.offhand || weapon.hew || disabled(enemy.token)) continue;
    try {
      const plan=prepareAttack(ctx,turn,weapon,enemy.token);
      if (plan.reason || !(plan.chance>0)) continue;
      const odds=damageOutlook(ctx,turn,weapon,enemy.token,plan,enemy.hp);
      if (odds?.effective>0 && (!best || odds.effective>best.odds.effective)) best={weapon,enemy,odds};
    } catch { /* No speculative sequence for an unsupported attack. */ }
  }
  return best;
}

const actionCost={action:'动作',bonus:'附赠动作',free:'自由操作',attack:'一次攻击',move:'移动力'};
export function techniqueAdvice(ctx,turn,{style,task,all,enemies,candidates,decision,rejected,budget,stay,mobile,focusTarget,modern,search,state,rated=false,pursuing=false,shoveRoutes=[],deadline=Infinity}) {
  if (!current(ctx,turn) || !all.length) return;
  const {actor,source,record}=turn, self=hp(source), retreat=task==='retreat';
  const attacks=candidates.filter(c=>c.kind==='attack' && c.outlook && c.plan.chance>0);
  if (!retreat && !rated) improveAttacks(ctx,turn,attacks,deadline);
  const top=list=>list.reduce((best,c)=>!best || best.score<c.score?c:best,null);
  const strike=top(attacks), now=top(candidates.filter(c=>c.kind==='attack'||c.kind==='spell'));
  const best=top(candidates), pressure=all.filter(e=>e.distance<=10 && !incapacitated(e.token.document.actor.statuses)).length;
  const threatened=pressure>0, danger=self.value/self.max<=.4, ally=friends(ctx,turn);
  const queue=!!record?.sequence?.length;
  const safe=modern && !queue && !decision.unconfirmed && !decision.incomplete && !decision.review?.length &&
    !decision.timedOut && !decision.conflict;
  const running=safe && !retreat && state?.mission?.kind==='escape' && state.mission.tokenId===source.id;
  const advancing=safe && !retreat && !stay && !turn.choice && mobile && best?.route && !best.route.risks.length;
  const contest=state?.mission?.kind==='capture' && safe && !retreat && rated;
  const vacant=contest && !state.observation.units.some(u=>u.hp>0 &&
    missionDistance(state.mission,u,state.observation.grid)<.001);
  const rush=contest && (vacant || state.mission.remaining===1) && best?.mission && best.finishWithDash;
  const sprint=(running || rush) &&
    advancing && !turn.action && !record?.mobility &&
    missionDistance(state.mission,state.project(best.route),state.observation.grid)>.001;
  const add=(a,score,reason,target,options,tactic=false)=>{
    if (a.disabled || !Number.isFinite(score) || !(score>0) || performance.now()>=deadline) return;
    try {
      const entry=preview(ctx,turn,a,target,options,tactic);
      candidates.push({...entry,score,reasons:[actionCost[a.price],reason].filter(Boolean)});
      decision.hasAbility=true;
      decision.exhausted=false;
    } catch(e) {
      if (a.target==='self') rejected.add(a.title+' · '+e.message);
    }
  };
  for (const a of tactics(ctx,turn)) {
    if (performance.now()>=deadline) return;
    if (a.disabled) continue;
    const offer=(score,reason,target=source)=>add(a,score,reason,target,{},true);
    if (modern && !queue) {
      if (a.key==='leave-dancing' || a.key==='leave-earthGrip' || a.key==='leave-phantasm')
        offer(now?28:68,'尝试解除持续控制');
      if (!retreat && ['shoot-storm-sphere','shoot-wrath-of-nature','shoot-wall-of-light'].includes(a.key))
        for (const e of enemies) if (!disabled(e.token))
          offer(45+Number(e.hp<=12)*12+Number(e.token.id===focusTarget)*8,'利用已生效的区域发动攻击',e.token);
      if (a.key==='dash' && !pursuing && advancing && !record?.mobility && !turn.action &&
          (sprint || best.kind==='approach' && !now && !threatened && task==='pursue' &&
            best.remaining>budget.baseSpeed && !style.ranged && !search?.waitForContact(best)))
        offer(Math.max(19,best.score+2),'用动作换取移动力，重新核对全程路径');
      if (['break-ice','end-ensnare','escape-tentacles-dex','escape-whirlwind-dex','end-wrath','wash-acid','end-burning'].includes(a.key))
        offer(!now?68:danger?47:20,'解除自身控制或持续伤害');
      if (['break-ally-ice','end-ally-ensnare','escape-ally-void','wash-ally-acid','end-ally-burning'].includes(a.key))
        for (const t of ally.slice(1)) if (hp(t).value>0) offer(hp(t).value<hp(t).max*.45?62:36,'帮助同伴摆脱持续效果',t);
      if (a.key==='spiritual-weapon-strike' && !retreat)
        for (const e of enemies) if (!disabled(e.token)) {
          const replacement=top(candidates.filter(c=>c.plan?.spell?.spiritualWeapon && !c.route && c.rows[0]?.token===e.token));
          offer(Math.max(42+(e.hp<=10?15:0)+(e.next?5:0),(replacement?.score??0)+6),'沿用已召唤武器，不消耗新环位',e.token);
        }
      if (a.key==='knockdown' && !retreat && search && turn.limit-turn.used>=2 && !danger)
        for (const e of enemies) {
          if (e.distance>5.51 || e.hp<20 || disabled(e.token) || incapacitated(e.token.document.actor.statuses) ||
              e.token.document.actor.system.traits?.ci?.value?.has('prone')) continue;
          const foe=state.foes.find(u=>u.id===e.token.id);
          if (!foe || foe.flying) continue;
          const helping=state.friends.filter(u=>u!==state.self && !u.locked && u.wait<foe.wait &&
            !u.shooting && state.line(u,foe).distance<=u.reach+.51).length;
          if (helping) offer(43+helping*12,'让先于目标行动的近战同伴利用倒地优势',e.token);
        }
      if (a.key==='push' && !retreat && safe && search && state.mission?.point) {
        const m=state.mission,g=state.observation.grid;
        const obstacles=vacant && m.radius*2<g.size && m.remaining<=2 ?
          state.observation.units.filter(u=>u.reserve && missionDistance(m,u,g)<.6)
            .map(u=>({token:ctx.canvas.tokens.get(u.id),distance:state.line(state.self,u).distance})) : [];
        for (const e of enemies.concat(obstacles)) {
          const t=state.observation.units.find(u=>u.id===e.token.id);
          if (!t || t.flying || disabled(e.token)) continue;
          const before=missionDistance(m,t,g);
          // An opponent just outside a very narrow circle can block the
          // whole landing. A shove may create the only legal entry.
          const blocking=vacant && before>.001 && before<.6 && m.radius*2<g.size &&
            t.elevation===m.point.elevation;
          if (m.kind==='capture'?before>.001 && !blocking:m.tokenId!==t.id || before>2) continue;
          const late=contest && m.remaining<=2;
          const final=m.remaining===1 && (t.wait>=state.observation.turnsLeft || !t.speed);
          const priority=late?(final?345:m.remaining===1?225:103):final?195:m.remaining<=2?79:38;
          const clears=from=>{
            try {
              checkRecipient(ctx,{...turn,source:from},e.token,a,ctx.game.user);
              const end=planPush(ctx,from,e.token,5);
              return end && missionDistance(m,end,g)>before+(late?.001:.1) &&
                (!t.reserve || opensLanding(state,t,end));
            } catch {return false;}
          };
          if (e.distance<=5.51 && clears(source)) {
            offer(priority,blocking || t.reserve?'推开挡住据点的敌人':m.kind==='capture'?'把对手推出争夺区':'阻止对手进入撤离区',e.token);
          } else if (late && !turn.choice && mobile && !stay) {
            // Move first, then re-plan. A projected shove never consumes an
            // attack or assumes the defender will fail the contest.
            let pick,cost=Infinity;
            for (const route of shoveRoutes) {
              if (performance.now()>=deadline) break;
              const price=route.budget.cost+route.risks.length*40;
              if (price>=cost || route.risks.length && !final ||
                  missionDistance(m,state.self,g)<=.001 && missionDistance(m,state.project(route),g)>.001 ||
                  state.line(state.project(route),t).distance>5.51) continue;
              if (clears(projectedToken(source,route.points.at(-1)))) {pick=route;cost=price;}
            }
            if (pick) candidates.push({kind:'position',route:pick,score:priority-8-24*pick.risks.length,
              title:'迂回至推撞位置',reasons:['靠近占点者，并保留一次攻击尝试将其推出']});
          }
        }
      }
    }
    if (a.key==='stand' && mobile) {
      const takeoff=rated && best?.route?.movementMode==='fly';
      offer(takeoff?Math.max(190,best.score+5):190,takeoff?'起身后再选择飞行路线':'解除倒地带来的攻击劣势和移动惩罚');
    }
    if (a.key==='escape-spell' && (retreat || !now || now.plan?.conditions?.mode<0))
      offer(now?32:84,'解除束缚后重新规划行动');
    if (a.key==='shake-awake' && !retreat) for (const t of ally.slice(1))
      if (incapacitated(t.document.actor.statuses) && hp(t).value>0) offer(93,'让同伴恢复行动',t);
    if (['move-moonbeam','move-cloud-of-daggers'].includes(a.key) && !retreat) for (const e of enemies)
      if (!disabled(e.token)) offer(44+Number(e.next)*4+Number(e.token.id===focusTarget)*4,'沿用现有专注 · '+a.title,e.token);
    if (a.key==='dodge' && !queue && !now && !best?.chase && !retreat && !decision.unconfirmed) {
      if (safe && !best?.route && !turn.action)
        offer(13,'没有合法的进攻机会，闪避并等待队友');
      else if (decision.depleted && !best?.route && !decision.review?.length)
        offer(14,'法术位或充能已耗尽，闪避等待支援');
      else if (!best?.route && decision.hasAttack && actor.statuses.has('frightened'))
        offer(18,'恐慌中没有合法的进攻路线，先防御');
      else if (task==='guard' && (stay || !best?.route) || threatened && !mobile && decision.hasAttack)
        offer(14,'当前无可用攻击，降低受击风险');
    }
  }
  if (queue) return;
  const setup=Math.max(65,(now?.score??0)+5);
  const canMove=mobile && !stay && budget?.remaining>0;
  const closing=canMove && (best?.chase || best?.kind==='approach' && !best.route.risks?.length) && task==='pursue';
  const kite=rated && ctx.allowMovement && !stay && budget?.baseSpeed>0 && task==='pursue' && style.ranged && !state.mission && safe && !turn.choice &&
    !turn.bonus && !record?.mobility && turn.action==='attack' && turn.used>=turn.limit &&
    !moveProhibited(turn) && !threatened && state.foes.some(e=>!e.locked && !e.threat.bow && !e.threat.skip &&
      state.line(state.self,e).distance<e.speed+e.reach+Math.max(0,15-(budget?.remaining??0)));
  const actions=techniqueChoices(ctx,turn);
  for (const a of actions) {
    if (performance.now()>=deadline) return;
    const {key}=a;
    if (a.disabled || a.cancel) continue;
    if (key==='indomitable' || key==='dark-ones-own-luck') {
      add(a,setup+30,'失败后才消耗次数');continue;
    }
    if (key==='cunning-action-dash' || key==='monk-dash' || key==='step-of-the-wind' || modern && key==='spell-dash') {
      if (kite && key==='cunning-action-dash') add(a,Math.max(25,(best?.score??0)+3),'射击后用附赠疾走拉开距离');
      else if (sprint || closing || retreat && canMove && best?.kind==='retreat' && !best.route.risks.length)
        add(a,sprint || best?.chase?best.score+6:key==='step-of-the-wind'?42:54,'增加移动力后重新规划路线');
      continue;
    }
    if (key==='second-wind' && !blockedRecovery(actor,turn.combat) &&
        self.value<self.max && (danger || self.max-self.value>=levelOf(actor,'fighter')+5))
      add(a,danger?124:48,'已损失 '+(self.max-self.value)+' 点生命');
    if (['lay-on-hands','healing-hands-egw','divine-spark','potion','combat-wild-shape','aura-of-vitality'].includes(key)) {
      for (const t of a.target==='self'?[source]:ally) {
        const h=hp(t), max=h.effectiveMax??h.max, missing=max-h.value, ratio=h.value/max;
        if (!(missing>0) || (key!=='aura-of-vitality' && ratio>.55) || retreat && t!==source ||
          typeof t.document.actor.applyDamage!=='function' || blockedRecovery(t.document.actor,turn.combat)) continue;
        let value;
        if (key==='lay-on-hands') {
          try {
            const pool=featurePool(actor,[],1,a.item).before;
            // A full action is expensive. Do not spend it topping up to
            // the exact threshold that requests another heal next turn.
            const active=rated && h.value>0 && a.price==='action';
            const keep=active && ally.length>1 && pool>1?1:0;
            const amount=Math.max(1,Math.ceil(max*(active?.88:.55))-h.value);
            value=Math.min(100,missing,pool-keep,amount);
          }
          catch {continue;}
        }
        const slot=key==='combat-wild-shape'?slotChoices(actor,1)[0]?.slot:null;
        const urgency=h.value===0?155+deathState(t.document.actor).failure*16:
          ratio<=.25?103:ratio<=.4?65:ratio<=.55?36:Math.min(24,missing*3);
        const impact=rated && value && h.value>0 && a.price==='action'?Math.min(1,value/Math.max(8,max*.2)):1;
        add(a,urgency*impact+(a.price==='bonus'?9:0)-(key==='potion'?7:0),
          (h.value===0?'救起倒地同伴':'生命 '+h.value+' / '+h.max)+(value?' · 分配 '+value+' 点':''),
          t,value?{value}:slot?{slot}:{});
      }
    }
    if (key==='maintain-rage' && !turn.used && !strike && trait(ongoing(actor,'rage')).start<turn.cycle &&
      !record?.techniques?.includes('maintain-rage')) add(a,38,'本回合没有可确认的攻击');
    if (key==='patient-defense' && threatened && (danger || retreat || pressure>=2 && !strike))
      add(a,danger?86:44,'附近有 '+pressure+' 名敌人');
    if (retreat) continue;
    if (modern && a.arm) {
      if (key==='zephyr-prime' && !a.arm.m.armed && strike && now===strike) add(a,setup,'预备下一击的命中优势与附伤');
      if (key==='shadow-return' || key==='flame-return') add(a,37,'在专注期间重新握持刀刃');
      if (a.target==='enemy') for (const e of enemies) {
        if (disabled(e.token) || key==='shadow-throw' && e.distance<=5.51) continue;
        const score=key==='shadow-melee'?58:key==='stone-throw'?39:key==='flame-slash'?53:46;
        add(a,score+(e.hp<=12?13:0)+(e.token.id===focusTarget?8:0),'使用现有强化武器',e.token);
      }
    }
    if (modern && a.long?.buff && a.long.finish && a.long.rounds===1) {
      const id=a.long.id;
      if (id==='mirror-image' || id==='shadow-of-moil' || id==='fire-shield') {
        if (threatened || danger || !now && all[0].distance<45)
          add(a,(id==='mirror-image'?43:49)+(danger?10:0)+Math.min(14,pressure*5),
            '降低接战时的受击风险',source,id==='fire-shield'?{variant:'warm'}:{});
      }
      if (id==='fizbans-platinum-shield') for (const t of ally) {
        const h=hp(t);
        if (h.value>0 && h.value/h.max<.6) add(a,44+(1-h.value/h.max)*32,'保护受伤同伴',t);
      }
      if (id==='holy-aura') {
        const recipients=ally.filter(t=>{
          if (!(hp(t).value>0)) return false;
          try {checkRecipient(ctx,turn,t,a,ctx.game.user); return true;} catch {return false;}
        });
        if (recipients.length>=2) add(a,24+22*recipients.length,'保护灵光范围内的同伴',recipients[0],
          {allies:recipients.map(t=>({token:t.id,position:poseStamp(t)}))});
      }
      if (id==='primordial-ward' && state?.foes.some(u=>u.caster)) add(a,danger?51:24,'防备敌方施法者的元素伤害');
      if (id==='kinetic-jaunt' && (best?.route?.risks.length || threatened && style.ranged))
        add(a,setup,'降低移动时的借机风险');
      if (id==='expeditious-retreat' && (closing || running && advancing && !best.mission)) add(a,38,'通过附赠动作扩大移动范围');
    }
    if (key==='rage' && !concentrating(actor).length && !actor.statuses.has('concentrating') &&
      strike?.plan.activity.ability==='str' && (a.modern || !strike.plan.range.ranged) && now===strike)
      add(a,setup+8,'力量攻击可获得伤害加值与物理抗性');
    if (key==='reckless-attack' && strike && now===strike && strike.plan.activity.ability==='str' &&
      (!strike.plan.range.ranged || a.modern) && !strike.plan.conditions.advantage.length &&
      (!danger && pressure<3 || ongoing(actor,'rage') || strike.enemy.next && strike.outlook.drop>.25))
      add(a,setup,'提高首次力量攻击命中机会，敌人攻击也获得优势');
    if (key==='action-surge' && !record?.sequence?.length) {
      const fresh={...turn,action:null,used:0};
      const next=nextStrike(ctx,fresh,turnWeapons(fresh).filter(w=>!w.haste && !attackBlock(ctx,fresh,w)),enemies);
      if (next && (next.enemy.hp>5 || next.enemy.next || danger))
        add(a,62,'还有可攻击目标 · '+next.enemy.name);
    }
    if (key==='flurry-of-blows' || key==='martial-arts') {
      if (!turn.action || turn.action==='attack' && turn.used<turn.limit) continue;
      const next=nextStrike(ctx,turn,a.choices,enemies);
      if (!next) continue;
      const more=next.enemy.hp>next.odds.effective*1.5 || all.length>1;
      if (key==='flurry-of-blows' && !more && actions.some(b=>b.key==='martial-arts' && !b.disabled)) continue;
      add(a,34+a.count*10,'可近身攻击 '+next.enemy.name+' · '+a.detail,source,
        {sequence:Array(a.count).fill(next.weapon.key)});
    }
    if (key==='bardic-inspiration') for (const t of ally.slice(1)) {
      if (hp(t).value<=0 || incapacitated(t.document.actor.statuses)) continue;
      const c=turn.combat.turns.find(c=>c.tokenId===t.id);
      const wait=(turn.combat.turns.indexOf(c)-turn.combat.turn+turn.combat.turns.length)%turn.combat.turns.length;
      add(a,49+8/(wait||1),'同伴可在攻击或豁免失败时使用一次激励',t);
    }
    if (key==='innate-sorcery' && now?.kind==='spell' && !now.plan.spell.bonus &&
      (now.plan.spell.attack || now.plan.spell.save) && classSpell(now.plan.spell.item,'sorcerer'))
      add(a,setup,'强化即将使用的术士法术');
    if (key==='natures-veil' && !actor.statuses.has('invisible') && (danger || strike && !strike.plan.conditions.advantage.length))
      add(a,setup,'隐形后重新判断攻击机会');
    if (key==='tireless' && !self.temp && !now && (threatened || closing)) add(a,35,'接战前取得临时生命');
    if (key==='move-hex' || key==='move-hunters-mark') for (const e of enemies) {
      if (disabled(e.token)) continue;
      const preferred=e===strike?.enemy || e.token.id===focusTarget;
      add(a,preferred?setup:39,'沿用已有专注，转移到存活敌人',e.token);
    }
    if (sparkType(key)) for (const e of enemies) {
      if (disabled(e.token) || e.distance>30.0001) continue;
      try {
        const [recipient]=saveRecipients(ctx,turn,e.token,a);
        if (!recipient) continue;
        const {actor:victim,plan}=recipient;
        const dice=previewDice(ctx,[{parts:[sparkFormula(actor)],data:{},options:{type:sparkType(key),properties:['mgc']}}]);
        const odds=expectedRolls(dice,victim,e.hp,plan.chance,{miss:.5});
        if (odds?.effective>0) add(a,20+2.5*odds.effective+odds.drop*24+(e.next && style.rank>=3?3:0),
          '体质豁免 DC '+plan.dc+' · 预计伤害 '+decimal(odds.effective)+' · 引导神力 1 次',e.token);
      } catch(e) { rejected.add(a.title+' · '+e.message); }
    }
    if (key==='turn-undead' || key==='dreadful-aspect' || key==='sear-undead') {
      try {
        const targets=saveRecipients(ctx,turn,source,a);
        if (!targets.length || targets.some(({token,actor})=>!all.some(e=>e.token===token) ||
          disabled(token) || typeof actor.rollSavingThrow!=='function')) continue;
        const affected=targets.filter(t=>!t.immune), sear=key==='sear-undead';
        if (!affected.length || affected.some(t=>t.destroy==='review')) continue;
        const destroy=affected.filter(t=>t.destroy==='destroy').length;
        const useful=affected.filter(({actor})=>key==='turn-undead' && !a.modern ? !ongoing(actor,key) :
          !actor.system.traits?.ci?.value?.has('frightened') && !actor.statuses.has('frightened') && !incapacitated(actor.statuses));
        if (sear || destroy || useful.length>=2 || !now && useful.length)
          add(a,25+25*useful.length+(sear?13*affected.length:0)+33*destroy,
            '范围内 '+affected.length+' 名敌人可受影响'+(destroy?'，其中 '+destroy+' 名驱散失败时可摧毁':''));
      } catch(e) { rejected.add(a.title+' · '+e.message); }
    }
    if (key==='twilight-sanctuary') {
      const nearby=ally.filter(t=>{
        try {checkRecipient(ctx,turn,t,{target:'ally',range:30},ctx.game.user);} catch {return false;}
        return hp(t).value>0 && !hp(t).temp;
      });
      if (rated && nearby.length && levelOf(actor,'cleric')>=2 && (nearby.length>=2 || state.friends.length===1)) {
        const amount=levelOf(actor,'cleric')+3.5;
        const expected=amount*(nearby.length+1);
        add(a,Math.min(158,32+expected*3.2),'回合末为附近 '+nearby.length+' 名成员补充临时生命，可持续多轮');
      } else if (nearby.length>=2 && (threatened || all[0].distance<=30)) add(a,31+24*nearby.length,
        '回合末可为范围内 '+nearby.length+' 名同伴提供临时生命');
    }
  }
}
