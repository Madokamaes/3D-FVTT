import { openingRoutine } from './encounter-roster.js';
import { ATTACK_MODULE as ID, attackBlock, attackNotes, attackTurn, bodyStamp, collisionTest, combatSight, opposing, prepareAttack, turnWeapons } from './basic-attack.js';
import { attackCover, attackRange, feet, incapacitated } from './basic-attack-rules.js';
import { loadoutStamp, readLoadout } from './combat-loadout.js';
import { checkApproach, movementGraph, planApproach, routeToPoint, routeToRange } from './combat-path.js';
import { tacticalState, actionData } from './combat-tactical-state.js';
import { landingColumn } from './combat-motion.js';
import { tacticalSearch, missionDistance, bonusPairs } from './combat-tactics-score.js';
import { readWeights } from './combat-weights.js';
import arenaWeights from '../examples/tactical-ai/weights.json' with {type:'json'};
import { blinkStrike, paidPursuit, preferContact, pursuitOptions, thornRisk } from './combat-pursuit.js';
import { downedOpponents, downedAttack } from './combat-downed.js';
import { deathState } from './combat-death.js';
import { deepen } from './combat-horizon.js';
import { rateTurn } from './combat-turn-plan.js';
import { canSeeToken, checkFear, contactBox, contactStops, crossings, moveProhibited, position, projectedToken, samePosition, threatsFor } from './combat-reach.js';
import { activeGM } from './combat-resources.js';
import { combatantTokenIdInScene } from './combat-portraits.js';
import { seriesBlock, seriesChoices } from './combat-series.js';
import { measureAttackDistance, pointDistance } from './continuous-range.js';
import { evaluatePathBudget, readTokenMovementBudget } from './movement-budget.js';
import { runPreviewSearch } from './movement-preview.js';
import { damageOutlook, decimal, fightingStyle, rateAttack } from './combat-advice-score.js';
import { defensiveCasts, markBeforeHits, spellAdvice } from './combat-spell-advice.js';
import { rateSpacing, spacing } from './combat-spell-spacing.js';
import { bonusDisengage, retreatTactic, techniqueAdvice, improveAttacks } from './combat-technique-advice.js';
import { ongoing, trait, turningEffects } from './class-features.js';
import { teleportAdvice } from './combat-teleport.js';

export const missions={pursue:'追击',guard:'守点',retreat:'撤退'};
export const defaultTacticalPolicy='horizon';
const liveWeights=Object.freeze(readWeights(arenaWeights,defaultTacticalPolicy));
export function worldNpcRank(ctx) {
  if (ctx.offlineCombat===true) return 0;
  const rank=ctx.game.settings.get(ID,'npcTacticalRank');
  return Number.isInteger(rank) && rank>=1 && rank<=5 ? rank : 0;
}
// Being on the floor and having a fly action selected are independent.
// An eligible landed flyer may take off again. GM free movement alone
// never supplies a creature with flight.
export const planFlight=(turn,selected)=>selected?.airborne===true ||
  turn?.source.document.movementAction==='fly' && selected?.actions?.canMove===true &&
    selected.actions.allowedAerialModes?.includes('fly')===true;
export function eligibleNpc(ctx,turn) {
  return !!turn && activeGM(ctx.game) && !ctx.gmVisionPreview && turn.actor.type==='npc'
    && !turn.actor.hasPlayerOwner && !turn.current.defeated && !turn.current.isDefeated && !turn.current.hidden
    && !turn.actor.statuses?.has('dead')
    && [1,-1].includes(turn.source.document.disposition) && !turn.source.document.hidden
    && !turn.source.document.isSecret && !turn.source.isPreview;
}
export function canAdvise(ctx,turn) {
  return eligibleNpc(ctx,turn) && !!canSeeToken(turn.source);
}

// Fingerprint only during planning or execution. Include changes
// that need not replace the view snapshot (doors, HP, combat flags, initiative).
export function adviceStamp(ctx,turn) {
  const stats=t=>{
    const a=t.document.actor, attr=a?.system?.attributes;
    return [bodyStamp(t),canSeeToken(t),a?._stats?.modifiedTime,attr?.hp?.value,attr?.hp?.temp,attr?.hp?.max,
      attr?.ac?.value,attr?.hp?.value===0?deathState(a):null,[...a?.statuses??[]]];
  };
  // Moving a persistent template need not update the active token or
  // the scene timer. Invalidate a suggested route if its hazards change.
  const areas=[];
  for (const [cast,r] of Object.entries(turn.combat.flags?.[ID]?.areas??{})) {
    if (r.scene!==turn.scene.id || !r.avoidEntry || r.exhausted) continue;
    const d=turn.scene.templates?.get(r.template);
    areas.push([cast,r.template,d?.x,d?.y,d?.elevation,d?.direction,d?.distance,d?.width,d?.t,d?.flags?.[ID]?.volume]);
  }
  return JSON.stringify([turn.stamp,turn.previous,turn.limit,turn.reacted,loadoutStamp(turn.actor),
    areas,
    [...turn.actor.items.values()].map(i=>[i.id,i._stats?.modifiedTime,i.system?.uses?.value]),
    Object.entries(turn.actor.system.spells??{}).map(([k,s])=>[k,s?.value]),
    [...turn.actor.concentration?.effects??[]].map(e=>e.id),ctx.game.settings.get(ID,'spatialSpells'),
    ctx.game.settings.get(ID,'manualCombatRulings'),worldNpcRank(ctx),
    ctx.game.paused,ctx.allowMovement,ctx.geometryCache?.routeRevision,ctx.geometryCache?.invalid,
    turn.source.document.movementHistory?.length,turn.scene._stats?.modifiedTime,
    turn.combat.turns.map(c=>[c.id,c.tokenId,c.hidden,c.defeated,c.isDefeated]),ctx.canvas.tokens.placeables.filter(t=>!t.isPreview).map(stats)]);
}

function enemiesOf(ctx,turn) {
  const {combat,scene,source}=turn, list=[], seen=new Set();
  let unseen=false;
  for (let n=1;n<combat.turns.length;n++) {
    const c=combat.turns[(combat.turn+n)%combat.turns.length];
    const id=combatantTokenIdInScene(c,{sceneId:scene.id,gm:true});
    const token=id && ctx.canvas.tokens.get(id);
    if (!token || seen.has(id) || c.defeated || c.isDefeated || c.hidden || !canSeeToken(token) || !opposing(source,token)) continue;
    const d=token.document, a=d.actor, hp=a?.system?.attributes?.hp;
    if (d.parent!==scene || !(hp?.value>0) || ['dead','hidden','hiding'].some(k=>a.statuses?.has(k)) ||
        ['pending','paused'].includes(d.movement?.state) ||
      d.actorLink && source.document.actorLink && d.actorId===source.document.actorId) continue;
    const range=measureAttackDistance({actionType:'rwak'},source,token,scene);
    if (!range) continue;
    if (a.statuses?.has('invisible') && combatSight(a,combat,source,ctx.game,range.distance*feet(scene.grid.units)).has('invisible')) {
      unseen=true;continue;
    }
    seen.add(id);
    list.push({token,name:d.name||a.name||'敌人',hp:hp.value+Math.max(0,hp.temp||0),temp:hp.temp||0,
      focus:a.statuses?.has('concentrating') || !!a.concentration?.effects?.size,
      distance:range.distance*feet(scene.grid.units),next:n===1 && !incapacitated(a.statuses)});
  }
  const counts=new Map();
  for (const e of list) counts.set(e.name,(counts.get(e.name)??0)+1);
  for (const e of list) if (counts.get(e.name)>1) {
    const p=position(e.token), {sceneX,sceneY}=ctx.canvas.dimensions;
    e.name+='〔列 '+(1+Math.floor((p.x-sceneX)/scene.grid.size))+'，行 '+(1+Math.floor((p.y-sceneY)/scene.grid.size))+'〕';
  }
  return {all:list.sort((a,b)=>a.distance-b.distance),unseen};
}

// The generic terrain provider flags both harmful zones and Silence.
// Only relax the AI's voluntary detour for a fully identified, public
// occupancy-only silence. Keep collisions and native zone effects intact.
function onlySilence(ctx,turn) {
  const entries=Object.values(turn.combat.flags?.[ID]?.areas??{})
    .filter(a=>a.scene===turn.scene.id && a.avoidEntry && !a.exhausted);
  return entries.length>0 && entries.every(a=>{
    const t=ctx.canvas.tokens.get(a.source);
    if (!a.publicPulse || !a.occupancy || a.triggers?.length!==1 || a.triggers[0]!=='occupancy' ||
        !canSeeToken(t) || t.document.actorId!==a.actor || t.document.actor.statuses.has('invisible')) return false;
    const item=t.document.actor.items.get(a.item);
    const activity=item?.system.activities?.get(a.activity);
    return item?.type==='spell' && item.system.identifier==='silence' && !!activity &&
      !activity.damage?.parts?.length && !activity.save?.ability?.size;
  });
}

function availableWeapons(ctx,turn,loadout,notes,decision) {
  const sequence=turn.record?.sequence, choices=turnWeapons(turn,loadout.attacks).filter(w=>!w.haste);
  const multi=seriesChoices(ctx,turn).find(c=>c.key==='multiattack');
  const saved=turn.previous?.routine;
  const ordered=keys=>keys.map(k=>choices.find(w=>w.key===k && !w.hew && !w.offhand));
  if (sequence?.length) {
    const pending=ordered(sequence);
    if (!pending[0]) { notes.add('连击装备已变化，请核对攻击序列'); return []; }
    const blocked=attackBlock(ctx,turn,pending[0]);
    if (blocked) { notes.add(blocked); return []; }
    notes.add('已排连击 · '+pending.map(w=>w?.item.name??'待核对').join(' → ')+'，仅评估下一击');
    return pending.slice(0,1);
  }
  if (multi && !multi.disabled && !attackBlock(ctx,turn)) {
    const keys=saved?.item===multi.item.id && Array.isArray(saved.keys) ? saved.keys : !saved && openingRoutine(turn,choices,multi.item) || [];
    const last=keys.length>=2 && keys.length<=8 && ordered(keys);
    const ready=last && last.every(Boolean);
    const problem=ready && seriesBlock(ctx.game,turn,choices,keys);
    if (problem) notes.add(problem+'，仅比较合法单击');
    else if (ready) {
      decision.series={item:multi.item.id,sequence:[...keys]};
      notes.add((saved?'可沿用已确认组合':'遭遇预设连击')+' · '+last.map(w=>w.item.name).join(' → ')+'，按首击选目标。修改顺序请打开「职业与战术」');
      return last.slice(0,1);
    } else {
      notes.add('多重攻击未排好，请按怪物卡指定顺序。下列仅比较单击');
      decision.unconfirmed=true;
    }
  }
  const allowed=choices.filter(w=>!attackBlock(ctx,turn,w));
  if (!allowed.length) notes.add(loadout.conflict?'请先整理装备':choices.length?
    attackBlock(ctx,turn,choices[0]) : '没有可用普攻');
  return allowed;
}

// For a pursuit longer than one turn, check the affordable prefix independently.
// Its destination can be different from the position used by planApproach.
function affordable(ctx,turn,route,safeEdge) {
  if (route.budget.clamped) {
    const {budget:b,start,movementMode,threats}=route;
    if (!b.path.length || !b.nativeEnd) return;
    const prior=b.path.slice(0,-1),last={...b.path.at(-1),...b.nativeEnd};
    const from=prior.at(-1)??start;
    const validate=points=>{
      checkApproach(ctx,turn,points,movementMode);
      const budget=evaluatePathBudget(ctx,turn.source.document,start,points,{movementMode});
      if (!budget || budget.overLimit || budget.clamped || !(budget.cost>0)) return;
      return {...route,points,budget,risks:crossings(threats,start,points)};
    };
    // Rounding a tangent to native integer pixels can put the clipped
    // segment through a corner. Revalidate nearby endpoints independently,
    // without snapping across a height transition or adding a reaction.
    let confirmed,reason;
    try { confirmed=validate([...prior,last]); } catch(e) { reason=e; }
    if (!confirmed && last.action==='walk' && !last.linkId && !last.stairId && last.elevation===from.elevation) {
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
        const p={...last,x:last.x+dx,y:last.y+dy};
        try {
          if (samePosition(from,p) || safeEdge && !safeEdge(from,p)) continue;
          const alternate=validate([...prior,p]);
          if (alternate && !alternate.risks.length) { confirmed=alternate;break; }
        } catch { /* Try another point on the accessible side. */ }
      }
    }
    if (!confirmed && reason) throw reason;
    if (!confirmed) return;
    route=confirmed;
  }
  checkFear(ctx,turn,route.start,route.points);
  return route;
}

// Share one movement graph per search. Probe the first open cells and a ring
// at the edge of the budget. No TokenDocument, cursor or preview is moved.
function* stations(ctx,turn,mode,budget,allowed,wide=false,safeEdge) {
  const flying=mode==='fly', graph=movementGraph(ctx,turn,flying,safeEdge,true);
  const {start,grid,edge}=graph, threats=threatsFor(ctx,turn), routes=[], seen=new Set();
  function visit(from,to,via=[]) {
    const p=edge(from,to);
    if (!p || !allowed(p)) return;
    const key=[p.x,p.y,p.elevation,p.levelId].join('/');
    if (seen.has(key) || pointDistance(start,p,grid)<.01) return;
    const points=[...via,p];
    const b=evaluatePathBudget(ctx,turn.source.document,start,points,{movementMode:mode});
    if (!b || !Number.isFinite(b.cost) || b.overLimit || b.clamped) return;
    try { checkFear(ctx,turn,start,points); } catch { return; }
    seen.add(key);
    routes.push({start,points,movementMode:mode,budget:b,threats,risks:crossings(threats,start,points),full:true});
  }
  for (const p of graph.adjacent(start)) {
    yield;
    if (wide || !flying || p.elevation===start.elevation) visit(start,p);
  }
  const first=routes.slice(0,8);
  if (wide && flying) for (const sign of [1,-1]) {
    const height=sign*Math.min(budget.remaining,3*grid.distance);
    yield;
    visit(start,{...start,elevation:start.elevation+height});
    for (let i=0;i<8;i++) {
      yield;
      const angle=i*Math.PI/4,r=.62*budget.remaining*grid.size/grid.distance;
      visit(start,{...start,x:start.x+r*Math.cos(angle),y:start.y+r*Math.sin(angle),elevation:start.elevation+height*.7});
    }
  }
  for (let i=0;i<12;i++) {
    yield;
    const angle=i*Math.PI/6, radius=Math.floor(budget.remaining*grid.size/grid.distance);
    visit(start,{...start,x:start.x+Math.trunc(radius*Math.cos(angle)),y:start.y+Math.trunc(radius*Math.sin(angle))});
  }
  for (const {points} of first) {
    for (const p of graph.adjacent(points[0])) {
      yield;
      if (!flying || p.elevation===start.elevation) visit(points[0],p,points);
    }
  }
  if (wide && !flying) {
    // Look past the first corner. Probe intermediate radii as well as
    // the speed limit, which often falls inside a wall or a costly region.
    for (let i=0;i<16;i++) {
      yield;
      const angle=i*Math.PI/8,r=.62*budget.remaining*grid.size/grid.distance;
      visit(start,{...start,x:start.x+r*Math.cos(angle),y:start.y+r*Math.sin(angle)});
    }
    for (const {points} of routes.filter(r=>r.points.length===2).slice(0,16)) {
      for (const p of graph.adjacent(points.at(-1))) {
        yield;
        if (!seen.has([p.x,p.y,p.elevation,p.levelId].join('/'))) visit(points.at(-1),p,points);
      }
    }
  }
  return routes;
}

// When a visible caster vanishes, break the line back to the observed
// origin. Sample nearby firing angles too. Both path generation and scoring
// use the masked board. Validate only the chosen route on the real board,
// never try alternatives to locate a concealed body.
function* findCover(ctx,turn,budget) {
  const view=ctx.lastCastView?.(ctx,turn);
  if (!view || ctx.tacticalObjective || Object.values(turn.combat.flags?.[ID]?.areas??{})
    .some(a=>a.avoidEntry && !a.exhausted && a.scene===turn.scene.id)) return;
  const {source,scene}=turn,{grid}=scene,center=view.point;
  const radius=Math.min(view.remaining*.5,grid.distance*2)*grid.size/grid.distance;
  const origins=[[0,0],[1,0],[0,1],[-1,0],[0,-1]].map(([x,y])=>({
    x:center.x+x*radius,y:center.y+y*radius,elevation:center.elevation-grid.distance/2,
    top:center.elevation+grid.distance/2
  }));
  const collision=collisionTest(view.ctx);
  function cover(token) {
    const {dest}=measureAttackDistance({actionType:'rwak'},source,token,scene);
    let score=0;
    for (const origin of origins)
      score+=Math.min(10,attackCover({origin,dest},grid,collision))*(origin===origins[0]?2:1);
    return score;
  }
  const initial=cover(source);
  if (initial===60) return;
  let best,gain=8;
  const paths=yield* stations(view.ctx,turn,'ground',budget,()=>true);
  for (const route of paths) {
    yield;
    if (route.risks.length) continue;
    const score=cover(projectedToken(source,route.points.at(-1)))-initial-4*route.budget.cost/budget.remaining;
    if (score>gain) {best=route;gain=score;}
  }
  if (!best) return;
  try {checkApproach(ctx,turn,best.points,'ground');}
  catch {return;}
  return {kind:'position',defensive:true,route:best,score:gain,reasons:['避开最后看见的施法位置，借掩体防守']};
}

export async function combatAdvice(ctx,{rank=0,task='pursue',anchor,radius=2,flying=false,
  signal=new AbortController().signal,focusTarget,stay=false,budgetMs=200,policy=defaultTacticalPolicy,weights,ponder,positioning,details=false}={}) {
  const started=performance.now();
  budgetMs=Number.isFinite(budgetMs)?Math.max(10,Math.min(2000,budgetMs)):200;
  const lab=ctx.offlineCombat===true;
  // Node-count bounds replace wall time for repeatable offline rolls.
  const deadline=lab?Infinity:started+budgetMs;
  // Reserve a final slice for comparing responses, bonus actions and
  // receipt checks. A hard timeout must not look like an empty turn.
  const routeEnd=deadline-budgetMs*.20;
  const timeout=Error('本次决策已达到时间预算，仅使用已复核的方案');
  const yieldTask=lab?()=>{}:undefined;
  if (!lab) policy=defaultTacticalPolicy;
  const horizon=policy==='horizon';
  const tuning=!lab?liveWeights:horizon || policy==='adaptive'?readWeights(weights,policy):null;
  const simulation={};
  const turn=attackTurn(ctx);
  if (!canAdvise(ctx,turn) || ctx.attacks?.busy || ctx.game.paused || turn.record?.pending ||
    turn.reactionPending || !Object.hasOwn(missions,task)) throw Error('需要主 GM 在当前 NPC 的空闲回合查看');
  const {actor,source,scene}=turn, doc=source.document, grid=scene.grid, scale=feet(grid.units);
  const mode=flying?'fly':'ground', notes=new Set(), rejected=new Set(), candidates=[];
  const decision={};
  // Integer-pixel reaction stops can change a previously clear tangent.
  // Recheck the subdivided path. A flyer also needs a safe fall column.
  const checked=new WeakMap();
  let fallBoxes,safeColumn;
  function safeStops(route) {
    if (!horizon || !route?.risks?.length) return true;
    if (checked.has(route)) return checked.get(route);
    let ok=false;
    try {
      if (flying) fallBoxes??=ctx.canvas.tokens.placeables.filter(t=>t!==source && canSeeToken(t) &&
        t.document.parent===scene && t.document.actor && !t.document.actor.statuses?.has('dead'))
        .map(t=>contactBox(source,t,scene,0));
      const {points,start,movementMode}=route,split=[];
      let cursor=0;
      for (const {i,stop:p} of contactStops(route.risks,start,points)) {
        while (cursor<i) split.push(points[cursor++]);
        // A strike can strand a ground unit under a flying creature,
        // even if the intended destination clears its fall column.
        if (!flying && safeColumn && !safeColumn(projectedToken(source,p)) ||
            flying && !landingColumn(ctx,source,p,fallBoxes)) throw Error();
        if (!samePosition(split.at(-1)??start,p)) split.push(p);
      }
      split.push(...points.slice(cursor));
      if (split.length===points.length) ok=true;
      else {
        checkApproach(ctx,turn,split,movementMode);
        const cost=evaluatePathBudget(ctx,doc,start,split,{movementMode});
        ok=Number.isFinite(cost?.cost) && !cost.clamped && !cost.overLimit &&
          (!state?.safeEdge || split.every((p,i)=>state.safeEdge(split[i-1]??start,p)));
      }
    } catch { /* Uncertain stops require another path. */ }
    if (!ok) rejected.add(flying?'借机截停点无法确认安全降落或续飞':'借机截停后的分段路线无法确认');
    checked.set(route,ok);
    return ok;
  }
  const loadout=readLoadout(actor), other=loadout.slots[loadout.data.active==='melee'?'ranged':'melee'].main;
  const reserve=other && !loadout.conflict && !other.manual ? other : null;
  if (loadout.conflict) decision.conflict=true;
  const style=fightingStyle(turn,reserve?[...loadout.attacks,reserve]:loadout.attacks,worldNpcRank(ctx)||rank);
  const modern=policy!=='baseline', advanced=modern && (style.rank>=3 || !!ctx.tacticalObjective);
  const pairActions=advanced && (tuning || ['tempo','cover','formation','maneuver','line','forecast'].includes(policy));
  let state,search,branches=0;
  const budget=readTokenMovementBudget(ctx,doc,{movementMode:mode});
  const limit=style.rank>=4 ? 6 : style.rank>=3 ? 4 : 3;
  const stamp=adviceStamp(ctx,turn);
  function check() {
    signal.throwIfAborted();
    const live=attackTurn(ctx);
    if (!canAdvise(ctx,live) || live.actor!==actor || live.source!==source || ctx.attacks?.busy ||
      adviceStamp(ctx,live)!==stamp) throw Object.assign(Error('战场已变化，请重新分析'),{code:'combat-changed'});
  }
  check();
  const bounded=()=>{check();if (performance.now()>=routeEnd) throw timeout;};
  const run=(it,until=deadline)=>runPreviewSearch(it,{signal,yieldTask,check:()=>{
    bounded();if (performance.now()>=until) throw timeout;
  }});
  const cut=e=>{
    check();
    if (e!==timeout) throw e;
    decision.timedOut=true;notes.add(e.message);
  };
  function finish() {
    check();
    if (horizon) for (let i=candidates.length-1;i>=0;i--)
      if (!candidates[i].disengage && !safeStops(candidates[i].route)) candidates.splice(i,1);
    if (!lab && performance.now()>=deadline) {
      decision.timedOut=true;
      notes.add(timeout.message);
    }
    if (decision.timedOut && !candidates.some(c=>c.kind!=='hold') && !turn.commanded && !turn.lethargic)
      decision.exhausted=false;
    if (turn.choice) {
      notes.add('塔莎心灵鞭 · 本回合移动、动作、附赠动作只能选择一项');
      // A move cannot be followed by an attack or cast on this turn.
      for (let i=0;i<candidates.length;i++) {
        const c=candidates[i];
        if (!c.route) continue;
        candidates[i]={kind:c.kind==='retreat'?'retreat':c.enemy?'approach':'position',title:'移动至建议位置',enemy:c.enemy,route:c.route,
          score:Math.min(c.score,8)-c.route.risks.length*4,reasons:['本回合仅移动，不使用动作或附赠动作']};
      }
    }
    const seen=new Set();
    const ranked=candidates.sort((a,b)=>b.score-a.score).filter(c=>{
      const key=[c.kind,c.key??c.weapon?.key,c.enemy?.token.id,!!c.route].join('/');
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    const report={style,budget,notes:[...notes],rejected:[...rejected].slice(0,5),choices:lab && details?ranked:ranked.slice(0,4),
      considered:candidates.length,stamp,...decision};
    if (lab && details) {
      if (!state && Number.isFinite(scale) && [0,1].includes(grid.type))
        state=tacticalState(ctx,turn,enemiesOf(ctx,turn).all,budget,horizon);
      report.observation=state?.describe();
      if (report.observation) Object.assign(report.observation,{rank:style.rank,task,
        focusTarget:state.foes.find(e=>e.id===focusTarget)?.id??null});
      report.actions=ranked.map(actionData);
    }
    report.search={policy,branches,...state?.stats(),budgetMs,elapsedMs:performance.now()-started,
      ...(horizon?{simulation}:{}),
      timedOut:!!decision.timedOut,deterministic:lab};
    ctx.onTacticalDecision?.(report,lab?state?.observation:undefined);
    return report;
  }
  if (turn.commanded || turn.lethargic) {
    decision.exhausted=true;
    notes.add(turn.commanded?'命令术限制本回合行动与移动':'加速术结束后暂时不能行动或移动');
    return finish();
  }
  const turning=turningEffects(turn);
  if (turning.length && actor.system.attributes.hp?.value>0) {
    const keys=new Set(turning.map(e=>trait(e).source));
    const target=keys.size===1 && ctx.canvas.tokens.get([...keys][0]);
    if (!target || !canSeeToken(target) || target===source || target.document.parent!==scene ||
        !budget || !Number.isFinite(scale) || ctx.geometryCache?.invalid || !ctx.allowMovement ||
        !doc.rendered || !doc.canUserModify?.(ctx.game.user,'update'))
      throw Error('驱散来源或可移动范围不明确，请 GM 核对');
    decision.enemies=1;
    decision.turning=true;
    decision.hasAbility=true;
    const classic=turning.every(e=>!trait(e).modern) && !incapacitated(actor.statuses);
    const mobility=!moveProhibited(turn) && budget.remaining>.01;
    const distance=t=>measureAttackDistance({actionType:'rwak'},t,target,scene).distance*scale;
    const start=distance(source);
    let best;
    if (mobility) {
      const routes=await run(stations(ctx,turn,mode,budget,()=>true)).catch(e=>{cut(e);return [];});
      if (decision.timedOut) return finish();
      for (const route of routes) {
        const end=distance(projectedToken(source,route.points.at(-1)));
        if (end<=start+.01 || best && end<best.end+.01 && (end<best.end-.01 || route.risks.length>=best.route.risks.length)) continue;
        best={route,end};
      }
    }
    if (classic && !turn.action) {
      const action=retreatTactic(ctx,turn,best?'dash':mobility?'dodge':'escape-spell');
      if (action) candidates.push(action);
    }
    if (!candidates.length && best) candidates.push({kind:'retreat',route:best.route,score:best.end-start,
      reasons:['受驱散 · 远离来源 '+decimal(start)+' → '+decimal(best.end)+' 尺']});
    if (!candidates.length) {
      decision.exhausted=true;
      notes.add('受驱散 · 已无可确认的远离路线或剩余行动');
    }
    return finish();
  }
  if (incapacitated(actor.statuses) || !(actor.system.attributes.hp?.value>0)) {
    notes.add('当前人物无法行动'); return finish();
  }
  if (!Number.isFinite(scale) || ![0,1].includes(grid.type)) {
    notes.add('请先核对场景单位与网格'); return finish();
  }
  const {all,unseen}=enemiesOf(ctx,turn);
  decision.enemies=all.length;
  if (!all.length && unseen && !turn.record?.sequence?.length && !loadout.conflict && !turn.surprised) {
    // The concealed target's position cannot be used to aim or move.
    if (horizon && advanced && task!=='retreat' && !turn.choice && (!turn.action || !turn.bonus)) {
      const friendly=await run(defensiveCasts(ctx,turn,style,routeEnd)).catch(cut);
      if (friendly) for (const c of friendly) candidates.push({...c,defensive:true});
    }
    const dodge=!turn.action && retreatTactic(ctx,turn,'dodge');
    if (dodge) candidates.push({...dodge,score:28,reasons:['没有可见的攻击目标，先闪避']});
    if (lab && horizon && advanced && !candidates.length && task==='pursue' && turn.action &&
        !turn.choice && !stay && !flying && !moveProhibited(turn) && ctx.allowMovement &&
        budget?.remaining>.01 && !ctx.geometryCache?.invalid && doc.rendered && doc.canUserModify?.(ctx.game.user,'update')) {
      const cover=await run(findCover(ctx,turn,budget)).catch(cut);
      if (cover) candidates.push(cover);
    }
    if (candidates.length) {
      decision.defensiveOnly=true;
      decision.hasAbility=true;
      return finish();
    }
  }
  if (!all.length) { notes.add('当前遭遇没有可建议的存活敌对目标'); return finish(); }
  const origin=position(source), center=anchor??origin;
  const columns=new Map(),overhead=modern && ctx.canvas.tokens.placeables.filter(t=>
    t!==source && canSeeToken(t) && t.document.parent===scene && (flying || t.document.movementAction==='fly'));
  safeColumn=modern && (flying || overhead.length)?from=>{
    const p=position(from);
    const key=[p.x,p.y,p.elevation].join('/');
    if (columns.has(key)) return columns.get(key);
    const ok=!overhead.some(t=>{
      const q=position(t);
      return (q.elevation<p.elevation && flying || q.elevation>p.elevation && t.document.movementAction==='fly') &&
        q.x<p.x+p.width*grid.size && q.x+q.width*grid.size>p.x &&
        q.y<p.y+p.height*grid.size && q.y+q.height*grid.size>p.y;
    }) && (!flying || landingColumn(ctx,source,p));
    columns.set(key,ok);return ok;
  }:null;
  if (advanced || lab && details || modern && turn.combat.flags?.[ID]?.areas) {
    try {
      state=tacticalState(ctx,turn,all,budget,horizon);
      if (state && horizon && advanced) {
        if (state.safeEdge && !state.unknownHazard && onlySilence(ctx,turn)) {
          state.quiet=true;
          state.safeEdge=undefined;
        }
        if (state.safeEdge && !flying) state.thorns=thornRisk(ctx,turn);
        if (lab && ctx.observedBlink) for (const e of state.foes) {
          const round=ctx.observedBlink.get(ctx.canvas.tokens.get(e.id)?.document);
          if (round<=turn.combat.round && turn.combat.round-round<=3) e.threat.blink=true;
        }
        if (state.self.caster || state.self.conditions.includes('invisible') || style.ranged && !style.melee)
          state.spacing=spacing(state);
      }
      if (state && advanced && policy!=='greedy' && task!=='retreat' && performance.now()<deadline)
        search=tacticalSearch(state,style,{policy,focusTarget,weights:tuning,positioning:!lab || positioning!==false});
    } catch(e) { notes.add('无法估算应手，沿用单步评分 · '+e.message); }
  }
  const guardDistance=p=>pointDistance(center,p,grid)*scale;
  const allowed=p=>task!=='guard' || guardDistance(p)<=radius*grid.distance*scale+.001;
  if (!allowed(origin)) { notes.add('已离开守区，请手动归位或重新设定守点'); return finish(); }
  const urgency=e=>e.distance-(style.rank>=3 ? Math.max(0,20-e.hp)+(e.token.id===focusTarget?20:0) : 0)
    -(style.rank>=4 ? (e.focus?10:0)+(e.next?6:0) : 0);
  const enemies=[all[0],...all.slice(1).sort((a,b)=>urgency(a)-urgency(b))].slice(0,limit+1);
  const down=search && horizon?downedOpponents(ctx,state):[];
  if (enemies.length<all.length) notes.add('优先比较 '+enemies.length+' / '+all.length+' 名敌人');
  if (state?.unknownHazard) {
    notes.add('持续危险区域的位置无法确认，本次只考虑原地行动');
    decision.incomplete=true;
  }
  const mobile=!state?.unknownHazard && ctx.allowMovement && doc.rendered && doc.canUserModify?.(ctx.game.user,'update')
    && !moveProhibited(turn) && budget?.remaining>0 && !ctx.geometryCache?.invalid;
  const weapons=task==='retreat' ? [] : availableWeapons(ctx,turn,loadout,notes,decision);
  decision.hasAttack=weapons.length>0;
  const spent=!!turn.action && !turn.record?.sequence?.length && !weapons.length &&
    (turn.action!=='attack' || turn.used>=turn.limit);
  decision.exhausted=spent;
  if (reserve && task!=='retreat' && !turn.record?.sequence?.length) {
    const alternative=reserve.group==='ranged' ? all[0].distance>5 : all[0].distance<=5;
    notes.add((alternative?'可考虑切换至':'备用武器')+'「'+reserve.item.name+'」，换组后再估算命中和伤害');
  }
  if (task!=='retreat' && loadout.list.some(w=>w.manual)) notes.add('特殊武器活动请从角色卡核对');
  if (weapons.length>limit) notes.add('本轮仅展开前 '+limit+' 种可用攻击');
  const pairs=[], approaches=[], ranged=[], pursuits=[];
  const distance=(from,to)=>measureAttackDistance({actionType:'rwak'},from,to,scene).distance*scale;
  const gap=from=>Math.min(...all.map(e=>distance(from,e.token)));
  const addShot=(weapon,enemy,route)=>{
    const from=route ? projectedToken(source,route.points.at(-1)) : source;
    const projected=route ? {...turn,source:from} : turn;
    const plan=prepareAttack(ctx,projected,weapon,enemy.token);
    if (plan.reason) return plan;
    if (!Number.isFinite(plan.ac)) throw Error('无法确认 '+enemy.name+' 的 AC，请 GM 核对');
    // A confirmed sequence can contain different attacks. Only fold the
    // leading run of this exact weapon into the same-target damage curve.
    const sequence=turn.record?.sequence?.length?turn.record.sequence:decision.series?.sequence;
    let follow=search && !sequence ? turn.limit-turn.used : 1;
    if (horizon && search && sequence && !enemy.down)
      while (follow<sequence.length && sequence[follow]===weapon.key) follow++;
    const curve=horizon && search?{ongoing:true}:undefined;
    const outlook=damageOutlook(ctx,projected,weapon,enemy.token,plan,enemy.down?enemy.temp+1:enemy.hp,follow,curve);
    if (enemy.down) {
      const rating=outlook && downedAttack(enemy,curve);
      if (rating) candidates.push({kind:'attack',enemy,weapon,plan,curve,...rating});
      return plan;
    }
    if (outlook && outlook.effective===0 && plan.chance>0) {
      rejected.add(weapon.item.name+' 对 '+enemy.name+' 预计无有效伤害'); return plan;
    }
    const cover=style.rank>=3 && plan.range.ranged ?
      attackCover({origin:plan.range.dest,dest:plan.range.origin},grid,collisionTest(ctx)) : 0;
    const score=rateAttack({style,task,enemy,plan,outlook,route,cover,nearest:gap(from),focusTarget,
      guardDistance:guardDistance(position(enemy.token))});
    candidates.push({kind:'attack',enemy,weapon,plan,outlook,route,...(curve?{curve}:{}),...score,
      reasons:[...attackNotes(plan),...(outlook?.notes??[]),...(cover?['对方方向有掩护']:[])]});
    return plan;
  };
  for (const enemy of enemies) for (const weapon of weapons.slice(0,limit)) pairs.push({enemy,weapon});
  for (const enemy of down.slice(0,2)) for (const weapon of weapons.slice(0,limit)) pairs.push({enemy,weapon});
  function* stationary() {
    for (const pair of pairs) {
      yield;
      const {weapon,enemy}=pair;
      try {
        const plan=addShot(weapon,enemy);
        if (enemy.down) continue;
        if (plan.reason) rejected.add('原地对 '+enemy.name+' · '+weapon.item.name+' · '+plan.reason);
        if (plan.range.ranged) ranged.push({...pair,plan});
        else if (plan.reason) approaches.push(pair);
      } catch(e) { decision.incomplete=true; decision.error??=e.message; rejected.add(e.message); }
    }
  }
  await run(stationary()).catch(cut);
  const canSearch=!stay && mobile && (task!=='guard' || radius>0);
  const safeEdge=horizon && actor.statuses.has('frightened')?(a,b)=>{
    // Reject each illegal step during expansion. Otherwise the shortest
    // path toward the fear source can hide a legal route around its side.
    checkFear(ctx,turn,a,[b]);
    return !state?.safeEdge || state.safeEdge(a,b);
  }:modern?state?.safeEdge:undefined;
  let sampled;
  function* positions() {
    if (!sampled) sampled=yield* stations(ctx,turn,mode,budget,allowed,!!advanced,safeEdge);
    return sampled;
  }
  const mission=state?.mission;
  const heading=search && mission?.point && (mission.kind==='capture' || mission.tokenId===source.id);
  const guarded=horizon && search && mission?.friendly && mission.tokenId===source.id && task==='pursue';
  const mayWithdraw=guarded && !turn.choice && (!turn.action || turn.haste) &&
    !turn.record?.sequence?.length && !attackBlock(ctx,turn);
  if (heading && canSearch && missionDistance(mission,state.self,grid)>.001) {
    try {
      let path;
      try { path=await run(routeToPoint(ctx,turn,mission.point,mission.radius,{flying,safeEdge})); }
      catch (e) {
        check();
        // A blocked point can still have a reachable adjacent landing.
        // Reaching the correct level is worth more than waiting below it.
        if (e===timeout || !horizon || mission.kind!=='capture' || mission.radius*2>=grid.size ||
            missionDistance(mission,state.self,grid)<=1.05) throw e;
        path=await run(routeToPoint(ctx,turn,mission.point,mission.radius+grid.size,{flying,safeEdge,maxNodes:180}));
      }
      const route=affordable(ctx,turn,path,safeEdge);
      if (route?.points.length && route.points.every(allowed)) candidates.push({kind:'position',route,
        finishWithDash:path.budget.cost<=budget.remaining+budget.baseSpeed+.001,
        disengage:!!route.risks.length && mayWithdraw && (bonusDisengage(ctx,turn)||true),score:8-route.risks.length*11,
        title:mission.kind==='escape'?'赶往撤离区':'赶往争夺区',reasons:['沿可通行路线前往任务区'],mission:true});
    } catch(e) {check();if (e===timeout) cut(e);else rejected.add('任务路线 · '+e.message);}
  }
  if (task!=='retreat' && performance.now()<deadline) {
    const until=lab?Infinity:deadline-budgetMs*(pairs.length ? .45 : .23);
    await run(spellAdvice(ctx,turn,{style,all,enemies,down,focusTarget,task,decision,candidates,notes,rejected,modern,until,curves:horizon && !!search,
      flying,safeEdge,stations:positions,field:horizon && search && state,routeFor:canSearch?raw=>{
        const route=affordable(ctx,turn,raw,safeEdge);
        return route?.points.every(allowed)?route:null;
      }:null}),until).catch(cut);
    if (candidates.some(c=>c.kind==='spell')) decision.exhausted=false;
  }
  if (!mobile) {
    const note=!ctx.allowMovement?'三维移动未开启，仅评估原地行动':'本轮无可确认的移动力或移动权限';
    if (task==='retreat' && !moveProhibited(turn) && budget?.remaining!==0) {
      decision.incomplete=true;
      decision.error=note;
    }
    notes.add(note);
  }
  const chasing=horizon && search && task==='pursue' && !mission && !turn.choice && !flying &&
    !decision.conflict && !decision.unconfirmed;
  const pursuing=chasing && style.melee && !style.ranged;
  const paidDash=pursuing && turn.action==='dash' && !weapons.length;
  const firingLane=chasing && style.ranged && (!style.melee || state.self.threat.bow);
  const paidBow=firingLane && turn.action==='dash' && !weapons.length &&
    loadout.attacks.find(w=>w.group==='ranged' && !w.manual && !w.offhand);
  if (paidDash && canSearch) {
    // The action is spent. Use the equipped weapon to find genuine
    // contact (including reach and cover), never to grant another strike.
    const blade=loadout.attacks.find(w=>w.group==='melee' && !w.manual && !w.offhand);
    if (blade) for (const enemy of enemies) approaches.push({enemy,weapon:blade});
  }
  // Ladders and other indivisible links cannot be stopped halfway. There
  // may be no legal walking prefix, yet Dash can pay for the entire link.
  function pursuitRoute(enemy,path,ranged=false) {
    const route=affordable(ctx,turn,path,safeEdge);
    if (!turn.action && (ranged?firingLane:pursuing) && path.budget.clamped &&
        (route || !path.budget.path.length && path.points[0]?.linkId))
      pursuits.push({enemy,path,ranged});
    return route;
  }
  function meleeRoute(enemy,weapon,path,route) {
    if (!path.budget.clamped && !paidDash) return addShot(weapon,enemy,route);
    if (task!=='pursue') return;
    const cost=path.budget.cost*scale,remaining=Math.max(0,path.budget.cost-budget.remaining);
    const chase=paidDash && paidPursuit(state,route,enemy,remaining);
    candidates.push({kind:'approach',enemy,route,remaining,remainingFeet:remaining*scale,chase,
      score:chase?0:12-cost*.15-route.risks.length*5,
      reasons:[remaining?'本轮仅接近，还差约 '+decimal(remaining*scale)+' 尺才能出手':'疾走后压住对手，留待下轮进攻']});
    decision.exhausted=false;
  }
  if (canSearch) {
    for (const {enemy,weapon} of approaches.slice(0,limit)) {
      try {
        const hit=await planApproach(ctx,turn,weapon,enemy.token,{signal,check:bounded,flying,safeEdge,accept:safeColumn,maxNodes:(advanced?140:64)+style.rank*24});
        const route=pursuitRoute(enemy,hit.route);
        if (!route) continue;
        if (!route.points.every(allowed)) { rejected.add('接近 '+enemy.name+' 会离开守区'); continue; }
        meleeRoute(enemy,weapon,hit.route,route);
        if (hit.route.bounded) notes.add('近战路径搜索已达节点上限');
      } catch(e) {
        check();
        if (e===timeout) { decision.timedOut=true; notes.add(e.message); break; }
        rejected.add(enemy.name+' · '+e.message);
      }
    }
  }
  if (horizon && canSearch && task!=='retreat' && !turn.choice && !decision.timedOut && !decision.unconfirmed &&
      !flying && !candidates.some(c=>c.kind==='attack' || c.kind==='spell')) {
    for (const {weapon,enemy} of approaches.slice(0,2)) {
      if (performance.now()>=routeEnd) break;
      if (enemy.distance>65 || candidates.some(c=>c.enemy===enemy && c.route)) continue;
      try {
        const range=attackRange(weapon,source,enemy.token,scene);
        const path=await run(routeToRange(ctx,turn,enemy.token,range.max,from=>
          prepareAttack(ctx,{...turn,source:from},weapon,enemy.token),{flying,safeEdge,maxNodes:350,tight:true}));
        const route=pursuitRoute(enemy,path.route);
        if (!route?.points.length || !route.points.every(allowed)) continue;
        meleeRoute(enemy,weapon,path.route,route);
      } catch(e) {check();if (e===timeout) {cut(e);break;}}
    }
  }
  if (canSearch && search?.stage && task==='pursue' && !turn.action && !turn.choice &&
      candidates.length && candidates.every(c=>c.kind==='approach') && !decision.unconfirmed) {
    try {
      const cover=await run(search.stage(await run(positions()),candidates));
      if (cover) candidates.push(cover);
    } catch(e) {check();if (e===timeout) cut(e);else rejected.add('接应位置 · '+e.message);}
  }
  // In the offline arena an unattended damage zone can seal the entire
  // passage until the draw limit. Only retry after safe paths have failed.
  // Budget a hit on entry and another at turn end, without assuming a save.
  // The real move still resolves terrain, damage and interruptions.
  if (lab && canSearch && pursuing && ctx.passageRisk>0 && state.safeEdge && !search.initial.hazard &&
      state.self.hp+state.self.temp>ctx.passageRisk*2+24 && !state.self.focus &&
      !candidates.length && (!turn.action || paidDash) && !decision.incomplete && !decision.timedOut &&
      !actor.statuses.has('frightened') && !turn.record?.sequence?.length) {
    for (const {weapon,enemy} of approaches.slice(0,3)) {
      if (performance.now()>=routeEnd) break;
      try {
        const range=attackRange(weapon,source,enemy.token,scene);
        const {route:path}=await run(routeToRange(ctx,turn,enemy.token,range.max,from=>
          prepareAttack(ctx,{...turn,source:from},weapon,enemy.token),{flying:false,maxNodes:480}));
        if (path.risks.length || !state.pathHazard(path)) continue;
        const route=affordable(ctx,turn,path);
        if (!route || route.risks.length || safeColumn && !safeColumn(projectedToken(source,route.points.at(-1)))) continue;
        if (!paidDash && path.budget.clamped && path.budget.cost>budget.remaining+5/scale) {
          const dash=retreatTactic(ctx,turn,'dash');
          if (!dash) continue;
          candidates.push({...dash,score:35,reasons:['安全路线受阻，疾走缩短在持续伤害区域中的停留时间']});
        } else {
          meleeRoute(enemy,weapon,path,route);
          candidates.at(-1)?.reasons.push('无安全绕路，已预留两次区域伤害的生命余量');
        }
        decision.exhausted=false;
        break;
      } catch(e) {check();if (e===timeout) {cut(e);break;}}
    }
  }
  // Dreadful Aspect grants a fresh save only at the end of a turn more
  // than 30 ft from its source. Other fear effects have different rules.
  const fear=horizon && search && !mission && task==='pursue' && actor.statuses.has('frightened') &&
    trait(ongoing(actor,'dreadful-aspect'));
  const terror=fear && fear.combat===turn.combat.id && Number.isInteger(fear.repeatDC) &&
    all.find(e=>e.token.id===fear.source && e.distance<=30.0001);
  const recover=terror && !candidates.some(c=>c.kind==='attack' && c.outlook?.effective>0 ||
    c.kind==='spell' && c.effective>0 && !c.plan.spell.bonus);
  const canReposition=search && !turn.choice && !turn.record?.sequence?.length &&
    (heading || guarded || recover || search.initial.hazard || decision.exhausted && (!horizon || turn.action!=='dodge') && (style.ranged || state.self.caster || state.self.focus ||
      state.friends.length>1 && task==='pursue'));
  if (canSearch && (canReposition || task==='retreat' || ranged.length && (style.rank>=3 || ranged.some(r=>r.plan.reason)))) {
    try {
      const routes=await run(positions());
      const points=routes.map(route=>{
        const projected=projectedToken(source,route.points.at(-1));
        return {route,projected,nearest:gap(projected)};
      });
      if (task==='retreat') {
        const escape=bonusDisengage(ctx,turn);
        for (const {route,nearest,projected} of points) {
          const gain=nearest-all[0].distance;
          if (gain<=0) continue;
          const disengage=route.risks.length>0 && (escape || (!turn.action || turn.haste) &&
            !turn.record?.sequence?.length && !attackBlock(ctx,turn));
          const risk=disengage ? 0 : route.risks.length*15;
          candidates.push({kind:'retreat',score:gain-risk,route,disengage,
            reasons:['最近敌人距离 '+decimal(all[0].distance)+' → '+decimal(nearest)+' 尺',
              ...(disengage?[escape?'先用附赠动作撤离，再移动':'先用动作撤离，再移动']:[])]});
        }
      } else {
        const exit=canReposition && horizon && task==='pursue' && !turn.bonus &&
          points.some(p=>p.route.risks.length) && bonusDisengage(ctx,turn);
        if (canReposition) for (const {route,projected} of points) {
          const disengage=route.risks.length && (exit || mayWithdraw);
          if (route.risks.length && !heading && !disengage) continue;
          const away=recover?distance(projected,terror.token):0;
          const retry=away>30.0001;
          const gain=retry?48:recover?Math.max(0,away-terror.distance)*1.4:0;
          candidates.push({kind:'position',route,...(disengage?{disengage}:{}),
            score:gain-5-6*route.budget.cost/budget.speed-(disengage?4:18*route.risks.length),
            title:heading?'向任务区移动':gain?'拉开与恐惧来源的距离':'调整站位',
            reasons:[retry?'在 30 尺外结束回合，争取再次豁免恐怖显现':'比较移动前后受威胁程度']});
        }
        function* probe() {
          const priority=r=>r.plan.reason || r.plan.conditions?.mode<0 ? 0 : 1;
          for (const {enemy,weapon,plan} of ranged.sort((a,b)=>priority(a)-priority(b)).slice(0,limit)) {
            const options=[];
            const target=horizon && search && (plan.reason || plan.cover || plan.range.far) &&
              state.foes.find(u=>u.id===enemy.token.id);
            let approach;
            for (const {route,projected,nearest} of points) {
              yield;
              const range=attackRange(weapon,projected,enemy.token,scene);
              if (range.outside) {
                const gain=enemy.distance-range.distance-15*route.risks.length;
                if (gain>0 && (!approach || gain>approach.gain)) approach={route,range,gain};
                continue;
              }
              // A clear flank can be several steps beyond the first few
              // squares. Account for cover before shortening the list.
              const weight=Math.min(nearest,25)-route.risks.length*26-(range.far?18:0)
                +range.hit*5-route.budget.cost/budget.speed*8;
              options.push({route,range,weight});
            }
            if (!options.length && approach && task==='pursue') {
              const {route,range,gain}=approach;
              candidates.push({kind:'approach',enemy,route,score:Math.min(15,gain*.5),
                reasons:['本轮仅接近，仍超出最大射程 '+decimal(range.distance-range.max)+' 尺']});
            }
            let inspected=0;
            options.sort((a,b)=>b.weight-a.weight);
            // Retain the safe firing positions as well. A clear shot from
            // the middle of a charge lane can cost an entire next turn.
            if (target && options.length>8) {
              const rest=options.splice(6);
              for (const o of rest) {
                yield;
                const {cover}=state.line(state.project(o.route),target);
                o.weight-=Math.min(12,cover)*4;
              }
              options.push(...rest.sort((a,b)=>b.weight-a.weight));
            }
            for (const opt of options) {
              yield;
              if (inspected>=(target?10:advanced?8:4)) break;
              const shot=addShot(weapon,enemy,opt.route);
              if (!shot.reason) inspected++;
            }
          }
        }
        if (ranged.length) await run(probe());
      }
    } catch(e) { check(); if (e===timeout) cut(e); else {decision.incomplete=true; notes.add(e.message);} }
  }
  // A paid Dash leaves movement but no attack. Rebuild the route from the
  // current board. Also route around a second corner when no sampled firing
  // station has a clear line, even if the straight-line range was sufficient.
  if (modern && canSearch && task==='pursue' && (!turn.choice || horizon && ranged.length) && !decision.unconfirmed &&
      !candidates.some(c=>c.kind==='attack' || c.kind==='spell' || c.mission) &&
      (turn.action==='dash' && !(paidDash && candidates.some(c=>c.kind==='approach')) || ranged.length || flying && approaches.length)) {
    for (const enemy of enemies.slice(0,3)) {
      if (performance.now()>=deadline) break;
      const gun=ranged.find(r=>r.enemy===enemy);
      try {
        const bow=gun?.weapon||paidBow;
        const reach=bow?Math.max(5,(gun?.plan.range??attackRange(bow,source,enemy.token,scene)).normal):5;
        const path=await run(routeToRange(ctx,turn,enemy.token,reach,from=>{
          if (safeColumn && !safeColumn(from)) return {reason:'落地空间不足'};
          if (bow) return prepareAttack(ctx,{...turn,source:from},bow,enemy.token);
          return {};
        },{flying,maxNodes:bow && firingLane?540:320,safeEdge}));
        const route=gun?pursuitRoute(enemy,path.route,true):affordable(ctx,turn,path.route,safeEdge);
        if (!route?.points.length || !route.points.every(allowed)) continue;
        if (gun && !path.route.budget.clamped) addShot(gun.weapon,enemy,route);
        else {
          const remaining=Math.max(0,path.route.budget.cost-budget.remaining);
          const chase=paidBow && paidPursuit(state,route,enemy,remaining,true);
          candidates.push({kind:'approach',enemy,route,chase,score:chase?0:22-.09*path.route.budget.cost*scale-route.risks.length*14,
            reasons:[bow?'绕过遮挡以取得射线':'按剩余移动力缩短接敌距离']});
        }
        decision.exhausted=false;
      } catch(e) {check();if (e===timeout) {cut(e);break;}rejected.add(enemy.name+' · '+e.message);}
    }
  }
  // The affordable prefix of a flight can end over another creature even
  // if the final attack square is clear. Reject it *before* deciding
  // whether we need a different intermediate station.
  if (safeColumn) for (let i=candidates.length-1;i>=0;i--) {
    const c=candidates[i];
    if (c.route && !safeColumn(projectedToken(source,c.route.points.at(-1)))) candidates.splice(i,1);
  }
  // A narrow doorway can be occupied on both sides. If no complete
  // attack path exists, approach its near side instead of dodging at
  // opposite ends of the map forever. Require strictly positive progress.
  // A small self-heal can disappear during triage. Don't let its mere
  // presence suppress the only affordable step into next turn's range.
  const onlyHealing=horizon && search && !mission && !turn.action && !turn.bonus && all[0].distance>30 &&
    state.self.hp+state.self.temp>=state.self.max*.5 && candidates.every(c=>c.plan?.spell?.heal &&
      !c.route && c.rows.every(r=>r.token===source));
  if (modern && canSearch && task==='pursue' && !turn.choice && (!candidates.length || onlyHealing) &&
      !decision.incomplete && !decision.timedOut && !decision.unconfirmed && !decision.conflict &&
      (decision.hasAttack || turn.action==='dash' || onlyHealing && state.self.caster) && all[0].distance>5.51) {
    try {
      let best;
      const tiles=await run(positions());
      for (const route of tiles) {
        if (performance.now()>=routeEnd) {cut(timeout);break;}
        if (route.risks.length) continue;
        const from=projectedToken(source,route.points.at(-1));
        if (safeColumn && !safeColumn(from)) continue;
        const gain=all[0].distance-distance(from,all[0].token);
        const value=gain-route.budget.cost*scale*.08;
        if (value>1 && (!best || value>best.value)) best={route,gain,value};
      }
      if (best) {
        candidates.push({kind:'approach',route:best.route,enemy:all[0],score:Math.min(15,best.value),
          reasons:['完整路线受阻，先接近 '+decimal(best.gain)+' 尺再观察']});
        decision.exhausted=false;
      }
    } catch(e) {check();if (e===timeout) cut(e);else rejected.add('无法确认局部接近路线 · '+e.message);}
  }
  if (advanced && task!=='retreat' && !turn.choice && !turn.bonus && !turn.record?.sequence?.length &&
      performance.now()<routeEnd && candidates.some(c=>c.route?.risks.length)) {
    const exit=bonusDisengage(ctx,turn);
    if (exit) for (const c of candidates) {
      if (!c.route?.risks.length || c.weapon?.offhand || c.plan?.spell?.bonus || c.disengage) continue;
      const risk=c.factors?.find(f=>f.name==='借机风险');
      if (!risk) continue;
      c.disengage=exit;
      const value=-risk.value-5;
      c.score+=value;
      c.factors.push({name:'可先用附赠动作撤离',value});
    }
  }
  if (horizon) for (let i=candidates.length-1;i>=0;i--)
    if (!candidates[i].disengage && !safeStops(candidates[i].route)) candidates.splice(i,1);
  if (!state?.unknownHazard && performance.now()<routeEnd) {
    const closing=horizon && search && !mission && task==='pursue' && !turn.action && !turn.bonus && !turn.choice &&
      style.melee && !style.ranged && all[0].distance>10 && !decision.unconfirmed && weapons.length &&
      !candidates.some(c=>c.kind==='attack' && c.plan.chance>0 && !c.enemy.down && !c.route?.risks.length);
    // A short ranged spell should not hide a bonus teleport followed
    // by an entire attack sequence. The teleport planner still checks
    // sight, payment and landing space. Never assume the attacks succeed.
    const pool=closing?[]:candidates;
    const preview=closing?{}:decision;
    teleportAdvice(ctx,turn,{task,style,all,candidates:pool,rejected,decision:preview,
      keepDistance:horizon && !!search,
      allowed:p=>allowed(p) && (!safeColumn || safeColumn(projectedToken(source,p))),until:routeEnd});
    if (preview.timedOut) decision.timedOut=true;
    if (closing && pool.length) {
      const jump=pool[0];
      const strike=blinkStrike(ctx,turn,state,jump,approaches,pursuits,decision.series?.sequence,safeEdge,routeEnd);
      if (strike || !candidates.some(c=>c.kind==='spell')) {
        if (strike) {
          jump.score+=strike.value;
          jump.reasons.push('确认落点与接敌距离，有机会接续 '+strike.count+' 次近战攻击');
        }
        candidates.push(jump);
        decision.hasAbility=true;
        decision.exhausted=false;
      }
    }
  }
  if (pursuits.length && !turn.record?.mobility && !turn.record?.sequence?.length && !turn.haste &&
      !decision.timedOut && !decision.incomplete && !decision.review?.length && performance.now()<routeEnd &&
      !candidates.some(c=>c.kind==='attack' || c.kind==='blink' || c.kind==='spell' &&
        (!(c.plan.spell.heal || c.plan.spell.id==='aid') || state.self.hp+state.self.temp<state.self.max*.48 ||
          c.rows.some(r=>r.token.id!==source.id)))) {
    try { candidates.push(...pursuitOptions(ctx,turn,state,pursuits)); }
    catch(e) { rejected.add('疾走接敌 · '+e.message); }
  }
  if (state?.thorns) for (let i=candidates.length-1;i>=0;i--) {
    const loss=state.thorns(candidates[i].route);
    if (loss>0 && loss>=(state.self.hp+state.self.temp)*.85) {
      candidates.splice(i,1);
      rejected.add('穿越荆棘可能在行动前倒地，放弃高风险路线');
    }
  }
  const until=deadline-Math.max(5,Math.min(30,budgetMs*.105));
  const rated=!!(horizon && search && performance.now()<until);
  // A lateral step that opens a shove can score poorly as a stand-alone
  // move. Keep its checked path for the technique pass before pruning.
  const shoveRoutes=rated && mission?.kind==='capture' && mission.remaining<=2 && !turn.choice ?
    candidates.filter(c=>c.route && !c.disengage).map(c=>c.route) : [];
  if (rated && task!=='retreat') improveAttacks(ctx,turn,candidates.filter(c=>c.kind==='attack'),until);
  if (search) {
    const ordered=candidates.slice().sort((a,b)=>b.score-a.score);
    function* responses() {
      for (const choice of ordered) {
        if (performance.now()>=deadline-budgetMs*.07) throw timeout;
        try { search.score(choice);branches++; }
        catch(e) {notes.add('未能复核应手估算 · '+e.message);break;}
        yield;
      }
    }
    if (ordered.length) await runPreviewSearch(responses(),{signal,yieldTask,check}).catch(cut);
    if (rated && task==='pursue' && !turn.choice) rateTurn(state,candidates,until);
    if (horizon && task==='pursue' && !turn.choice)
      rateSpacing(state,candidates,tuning,deadline-budgetMs*.07);
    for (let i=candidates.length-1;i>=0;i--) if (candidates[i].score<=0 &&
        (candidates[i].kind==='position' && !candidates[i].staging || pairActions && candidates[i].plan?.spell?.heal ||
         horizon && mission?.kind==='capture' && (candidates[i].route || candidates[i].destination)))
      candidates.splice(i,1);
    if (candidates.some(c=>c.kind==='position')) decision.exhausted=false;
  }
  const followups=horizon?new Map():undefined;
  if (modern && candidates.some(c=>c.kind==='spell'))
    markBeforeHits(turn,candidates,new Map(all.map(e=>[e.token,e])),followups,ctx);
  if (pairActions) bonusPairs(ctx,turn,candidates,deadline,followups);
  if (rated) {
    try {
      await runPreviewSearch(deepen(ctx,turn,state,candidates,decision,followups,{
        rank:style.rank,weights:tuning,focusTarget,mode:lab?ponder:undefined,until,lab,stats:simulation
      }),{signal,yieldTask,check});
    } catch(e) {
      check();
      if (lab) throw e;
      notes.add('未能完成多步推演，保留已复核的方案');
    }
  }
  if (horizon && search && task==='pursue' && !turn.choice) preferContact(candidates,state);
  if (performance.now()<deadline) techniqueAdvice(ctx,turn,{style,task,all,enemies,candidates,decision,notes,rejected,
    budget,stay,mobile,focusTarget,modern,search,state,rated,pursuing,shoveRoutes,deadline});
  if (task==='retreat' || task==='guard' || !candidates.length) {
    if (modern && !candidates.length && !decision.incomplete && !decision.review?.length && !decision.unconfirmed &&
        !decision.timedOut && !turn.record?.sequence?.length && !loadout.conflict && !turn.surprised &&
        (spent || decision.hasAttack || decision.hasAbility || decision.depleted || moveProhibited(turn))) {
      decision.exhausted=true;
      notes.add('没有可用的合法行动，进入回合末结算');
    }
    candidates.push({kind:'hold',score:0,reasons:[task==='guard'?'留在守区内':
      task==='retreat'?'避免无收益或高风险的移动':'没有找到可确认的行动或接近路线，请 GM 判断']});
  }
  return finish();
}
