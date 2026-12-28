import { feet } from './basic-attack-rules.js';
import { checkFear, crossings, projectedToken } from './combat-reach.js';
import { retreatTactic } from './combat-technique-advice.js';
import { prepareAttack } from './basic-attack.js';
import { damageOutlook } from './combat-advice-score.js';
import { movementGraph } from './combat-path.js';
import { evaluatePathBudget } from './movement-budget.js';
import { groundHazards } from './combat-motion.js';
import { solidInterval, spellBody } from './spell-volume.js';

// Spike Growth is the thin ground cylinder produced by describeShape.
// Standing still in it costs no HP. Estimate the distance on the ground,
// not the difficult-terrain cost. Only the resolver rolls actual damage.
export function thornRisk(ctx,turn) {
  const zones=groundHazards(ctx)?.filter(v=>v.kind==='cylinder' && Math.abs(v.length-.02)<1e-7);
  if (!zones?.length) return;
  const {grid}=turn.scene,{size,distance}=grid,body=spellBody(turn.source,grid);
  const cache=new WeakMap();
  return route=>{
    if (!route || route.movementMode==='fly') return 0;
    if (cache.has(route)) return cache.get(route);
    let damage=0;
    for (const zone of zones) {
      let a=route.start,inside=0;
      for (const b of route.points) {
        if (b.action!=='fly' && !b.teleport) {
          const p=[a.x/size+body.width/(2*distance),a.elevation/distance,a.y/size+body.depth/(2*distance)];
          const delta=[(b.x-a.x)/size,(b.elevation-a.elevation)/distance,(b.y-a.y)/size];
          const hit=solidInterval(zone,p,delta,0,1);
          if (hit) inside+=Math.max(0,hit[1]-hit[0])*Math.hypot(...delta);
        }
        a=b;
      }
      damage+=5*Math.floor((inside*distance*feet(grid.units)+1e-7)/5);
    }
    cache.set(route,damage);
    return damage;
  };
}

// A bonus teleport can preserve the entire Attack action. Try the real
// landing and a short walk to an already verified contact square. This
// forecast is never submitted or used to grant movement after the blink.
export function blinkStrike(ctx,turn,state,jump,approaches,paths,sequence,safeEdge,until) {
  const start=jump.destination,{source}=turn;
  if (state.danger(state.project({points:[start]}))) return;
  let graph,best;
  for (const {enemy,weapon} of approaches.slice(0,6)) {
    if (performance.now()>=until) break;
    if (weapon.offhand || weapon.haste || weapon.hew || weapon.group!=='melee') continue;
    try {
      const from=p=>({...turn,source:projectedToken(source,p),bonus:true});
      let after=from(start),plan=prepareAttack(ctx,after,weapon,enemy.token);
      if (plan.reason) {
        const path=paths.find(p=>p.enemy===enemy && !p.ranged)?.path;
        if (!path || path.movementMode!=='ground') continue;
        graph??=movementGraph(ctx,turn,false,safeEdge,true);
        const end=graph.edge(start,path.points.at(-1));
        if (!end || crossings(path.threats,start,[end]).length || state.danger(state.project({points:[end]}))) continue;
        const cost=evaluatePathBudget(ctx,source.document,start,[end],{movementMode:'ground'});
        if (!Number.isFinite(cost?.cost) || cost.overLimit || cost.clamped) continue;
        after=from(end);
        plan=prepareAttack(ctx,after,weapon,enemy.token);
      }
      if (plan.reason || !(plan.chance>0)) continue;
      let count=sequence?.length?1:turn.limit-turn.used;
      while (count<sequence?.length && sequence[count]===weapon.key) count++;
      const odds=damageOutlook(ctx,after,weapon,enemy.token,plan,enemy.hp,count,{ongoing:true});
      const hits=odds?.burst??odds;
      if (!hits?.effective) continue;
      const value=Math.min(94,6+hits.effective*2.85+hits.drop*16);
      if (!best || value>best.value) best={value,count};
    } catch { /* Unconfirmed follow-ups cannot justify buying a teleport. */ }
  }
  return best;
}

// Only the extra speed is purchased. The far point is a forecast on an
// already checked path, never a movement order. After payment the pilot
// has to find and verify a path again with the real movement allowance.
export function pursuitOptions(ctx,turn,state,paths) {
  const result=[],scale=feet(turn.scene.grid.units);
  let dash;
  for (const {enemy,path,ranged=false} of paths) {
    const b=path.budget,extra=Math.min(b.baseSpeed,b.cost-b.remaining);
    if (!b.clamped || path.risks.length || !(extra>0) ||
        state.thorns?.(path)>(state.self.hp+state.self.temp)*.4) continue;
    const closes=b.cost<=b.remaining+b.baseSpeed+1e-6;
    const p=closes?path.points.at(-1):b.segments.find(s=>Math.abs(s.totalCost-b.speed-b.baseSpeed)<1e-6)?.to;
    if (!p || !closes && (p.stairId || p.linkId || p.graded)) continue;
    const target=state.foes.find(e=>e.id===enemy.token.id);
    if (!target || target.locked || state.danger(state.project({points:[p]}))) continue;
    try { checkFear(ctx,turn,path.start,path.points); } catch { continue; }
    dash??=retreatTactic(ctx,turn,'dash');
    if (!dash) break;
    const remaining=Math.max(0,b.cost-b.remaining-extra)*scale;
    result.push({...dash,score:0,destination:p,chase:{target:target.id,extra:extra*scale,remaining,ranged},
      reasons:[ranged?'疾走绕开遮挡，寻找射击位置':'疾走接近'+enemy.name,closes?
        (ranged?'预计本轮能取得射线，支付动作后重新寻路':'预计本轮能贴身，支付动作后重新寻路'):
        '沿可走路线多推进约 '+Math.round(extra*scale)+' 尺，支付动作后重新寻路']});
  }
  return result;
}

// Apply the same progress term after the action has been paid. Otherwise
// a nearby square just outside an area can outrank the safe route that
// justified Dash. Retain ordinary scoring if new hazards or risks appear.
export function paidPursuit(state,route,enemy,remaining,ranged=false) {
  const b=route.budget,scale=feet(state.observation.grid.units);
  const extra=b.cost-Math.max(0,b.remaining-b.baseSpeed);
  if (extra<=0 || route.risks.length || state.danger(state.project(route))) return;
  return {target:enemy.token.id,extra:extra*scale,remaining:remaining*scale,ranged,paid:true};
}

// Moving by itself spends this turn's only approach in the pilot. Do not
// trade a safe, useful attack on a standing foe for a speculative follow-up.
// Urgent objectives, leaving hazards and dangerous attack routes stay open.
export function preferContact(candidates,state) {
  if (state.mission) return;
  const strike=candidates.some(c=>{
    if (c.route?.risks.length || c.disengage || state.danger(state.project(c.route))) return false;
    if (c.kind==='attack') return !c.enemy.down && c.outlook?.effective>0 && c.plan.chance>0;
    return c.kind==='spell' && c.score>0 && !c.plan.spell.bonus && !c.potential && c.rows.some(r=>
      state.foes.some(e=>e.id===r.token.id) && (r.gain>0 || r.denial>0));
  });
  if (!strike) return;
  for (let i=candidates.length-1;i>=0;i--) {
    const c=candidates[i];
    if (c.kind==='approach' || c.staging) candidates.splice(i,1);
  }
}
