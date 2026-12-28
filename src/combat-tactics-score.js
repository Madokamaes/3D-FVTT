import { projectAction } from './combat-tactical-state.js';
import { createForecast } from './combat-forecast.js';
import { corrections } from './combat-weights.js';
import { formation } from './combat-formation.js';
import { spellPayment } from './combat-resources.js';
import { spellBlock } from './spell-activity.js';
import { feet } from './basic-attack-rules.js';

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const hp=u=>u.hp+u.temp;
const risk=(u,damage)=>clamp((damage*1.5-hp(u))/Math.max(1,damage*1.15),0,1);
const turnsAway=u=>1/(1+.13*Math.max(0,u.wait-1));
const disabled=u=>u.locked || !(u.hp>0);
const odds=(a,b,line)=>{
  if (disabled(a) || disabled(b)) return 0;
  const {distance,vertical,high,cover}=line(a,b);
  const touch=distance<=a.reach+.51 && cover!==Infinity;
  const close=a.speed>0 && (a.flying || vertical<.01) && distance<=a.speed+a.reach+.51;
  const shot=cover!==Infinity && distance<=a.range;
  if (!touch && !shot && !close) return 0;
  // A walk around cover is only an estimate, never a legal movement plan.
  const chance=clamp((21+a.bonus-b.ac+(shot && !touch?high-cover:0))/20,.05,.95);
  return chance*(a.impaired?chance:1)*(touch || shot ? 1 : cover===Infinity ? .13 : .72);
};
const priority=u=>u.power*(u.impaired ? .7 : 1)*(u.focus?1.25:1)*turnsAway(u);
function add(c,name,value) {
  if (!Number.isFinite(value) || Math.abs(value)<.1) return;
  (c.factors??=[]).push({name,value});c.score+=value;
}

export function missionDistance(m,p,grid) {
  const {point:q,radius}=m;
  return Math.max(0,Math.hypot(q.x-p.x,q.y-p.y)-radius)/grid.size+Math.abs(q.elevation-p.elevation)/grid.distance;
}

// Each branch projects one committed action and the strongest plausible
// reply for each nearby opponent, in initiative order. No calls to the
// executor, native rolls, resource updates or speculative hooks.
export function tacticalSearch(state,style,{policy,focusTarget,weights,positioning=true}) {
  const {self,mission,line,friends,foes,project,observation,danger,pathHazard}=state;
  const grid=observation.grid, factor=style.rank>=5 ? 1 : style.rank===4 ? .88 : .68;
  const coordinated=policy==='coordinated' && style.rank>=4;
  const maneuver=policy==='maneuver';
  const shelter=policy==='cover' || policy==='formation' || maneuver;
  const linePlay=policy==='line';
  const branch=policy==='forecast' || !!weights;
  const replyWeight=branch ? .23 : (['pressure','tempo'].includes(policy) || shelter || linePlay) ? .54 :
    policy==='cautious' ? 1.36 : coordinated ? .78 : 1;
  const protect=mission?.kind==='protect' || mission?.kind==='escape'?mission.tokenId:null;
  const urgent=u=>u.id===protect?3.1:u.focus?1.35:u.caster?1.16:1;
  const active=foes.filter(u=>!disabled(u)).sort((a,b)=>priority(b)*urgent(b)-priority(a)*urgent(a)).slice(0,8)
    .sort((a,b)=>a.wait-b.wait);
  const team=friends.filter(u=>u!==self && !disabled(u)).sort((a,b)=>urgent(b)-urgent(a)
    || hp(a)/a.max-hp(b)/b.max).slice(0,7);
  const targets=new Map([...friends,...foes].map(u=>[u.id,u]));
  const dangerStart=danger(self);
  const supports=new Map(),cache=new Map();
  function follow(u) {
    if (!supports.has(u)) {
      let total=0,near=0;
      for (const ally of team) {
        const p=odds(ally,u,line);
        if (!(p>0)) continue;
        total+=p*ally.power*(ally.wait<u.wait?1:.48);
        if (line(ally,u).distance<=ally.reach+.51) near++;
      }
      supports.set(u,{total,near});
    }
    return supports.get(u);
  }
  function position(mover) {
    if (cache.has(mover)) return cache.get(mover);
    let screen=0,spread=0,pressure=0,isolated=0,join=0,exposure=0,contact=0;
    const rows=[];
    for (const e of active) {
      const sight=line(e,mover);
      const near=sight.distance<=mover.reach+.51 && sight.cover!==Infinity;
      if (shelter) {
        // Remaining in sight is costly even if another ally would be a
        // slightly better target. Estimate how easily a foe can reacquire us.
        const clear=sight.cover===Infinity?0:1-Math.min(5,sight.cover)*.115;
        const step=clamp((e.speed+e.reach+5-sight.distance)/10,0,1);
        const ray=e.shooting && sight.distance<=e.range+.5?clear:0;
        const melee=e.shooting ? .35 : 1;
        exposure+=Math.max(ray,step*melee*(clear ? .98 : .3))*turnsAway(e)*(e.impaired ? .6 : 1);
        if (!mover.shooting && e.shooting)
          contact=Math.max(contact,clamp((mover.speed+mover.reach-sight.distance)/Math.max(5,mover.speed),0,1)*clear);
      }
      const victims=[];
      for (const ally of [mover,...team]) {
        const chance=odds(e,ally,line);
        if (!chance) continue;
        const intercept=ally!==mover && near && !e.shooting && line(e,ally).distance>e.reach+.51;
        const loss=chance*(Math.min(hp(ally),e.power)+risk(ally,e.power)*19)*urgent(ally);
        if (intercept && !mover.impaired) screen=Math.max(screen,Math.min(19,loss*.48));
        victims.push({ally,chance,loss:loss*(intercept ? .7 : 1)});
      }
      victims.sort((a,b)=>b.loss-a.loss);
      if (near && !e.shooting) pressure++;
      // A long charge ahead of the other melee combatants can give the
      // whole enemy line a free turn against an isolated attacker.
      if (!mover.shooting && !e.shooting && team.length) {
        const fighting=team.some(a=>line(a,e).distance<=a.reach+.51 && line(a,e).cover!==Infinity);
        if (fighting) join=Math.max(join,Math.max(0,1-(line(mover,e).distance-mover.reach)/Math.max(5,mover.speed)));
        if (!fighting && victims.length===1 && victims[0].ally===mover) isolated++;
      }
      if (victims.length) rows.push({e,victims});
    }
    if (active.some(e=>e.caster)) for (const ally of team)
      if (line(mover,ally).distance<=10.01) spread+=2.5;
    const result={rows,screen,spread,pressure,isolated,join,exposure,contact,hazard:danger(mover)};
    cache.set(mover,result);
    return result;
  }
  function replies(pos,changes) {
    const hurt=new Map();
    let loss=0,first=null;
    for (const {e,victims} of pos.rows) {
      const effect=changes.get(e.id);
      const ready=effect?(1-effect.drop)*(1-effect.control):1;
      if (ready<=0) continue;
      let best=0,target;
      for (const {ally,chance,loss:base} of victims) {
        const adjusted=hp(ally)+(changes.get(ally.id)?.heal??0)-(hurt.get(ally.id)??0);
        if (!(adjusted>0)) continue;
        const value=adjusted===hp(ally)?base:base*(Math.min(adjusted,e.power)+19*risk({hp:adjusted,temp:0},e.power))/
          Math.max(1,Math.min(hp(ally),e.power)+19*risk(ally,e.power));
        if (value>best) {best=value;target={ally,chance};}
      }
      if (!target) continue;
      const id=target.ally.id,expected=ready*target.chance*e.power;
      hurt.set(id,(hurt.get(id)??0)+expected);
      loss+=ready*best*turnsAway(e);
      first??={from:e.id,target:id,expected};
    }
    return {loss,first};
  }
  // A second evaluator interleaves both sides up to our next initiative.
  // One likely hit per actor, discounted by the probability of still
  // acting. Keep conditional HP separate from the chance of elimination.
  const order=coordinated?[...active,...team].sort((a,b)=>a.wait-b.wait):[];
  const friendsShots=new Map(team.map(a=>[a,coordinated?active.map(e=>({ally:e,chance:odds(a,e,line)}))
    .filter(v=>v.chance>0):[]]));
  function cycle(pos,changes) {
    const left=new Map(),alive=new Map(),moves=[];
    for (const [id,r] of changes) {
      const u=targets.get(id);
      if (!u) continue;
      const survival=1-r.drop;
      alive.set(id,survival);
      // The effective damage already includes lethal branches.
      left.set(id,Math.max(1,(hp(u)-r.damage)/Math.max(.001,survival)+r.heal));
    }
    let score=0;
    for (const u of order) {
      const ready=(alive.get(u.id)??1)*(1-(changes.get(u.id)?.control??0));
      if (ready<.03) continue;
      const choices=u.enemy?pos.rows.find(r=>r.e===u)?.victims:friendsShots.get(u);
      let best=0,move;
      for (const v of choices??[]) {
        const t=v.ally,id=t.id,health=left.get(id)??hp(t),up=alive.get(id)??1;
        if (up<.03) continue;
        const exposed=changes.get(id)?.control??0;
        const hit=clamp(v.chance*(1+exposed*.18),0,.95);
        const damage=Math.min(health,u.power),finish=clamp((u.power*1.45-health)/Math.max(1,u.power*.88),0,1);
        const swing=up*hit*(damage+finish*(12+priority(t)))*urgent(t);
        const value=swing+(focusTarget===id?3:0);
        if (value>best) {
          best=value;
          move={id,health,up,hit,damage,finish,swing};
        }
      }
      if (!move) continue;
      const {id,health,up,hit,damage,finish,swing}=move;
      const kill=ready*hit*finish;
      alive.set(id,up*(1-kill));
      left.set(id,Math.max(1,health-(1-finish)*ready*hit*damage/Math.max(.01,1-kill)));
      score+=(u.enemy?-1:1)*ready*turnsAway(u)*swing;
      moves.push({from:u.id,target:id,expected:up*ready*hit*damage,drop:up*kill});
    }
    return {score,moves};
  }
  const initial=position(self),base=replies(initial,new Map()),reference=cycle(initial,new Map());
  const predict=branch?createForecast(state,active,team,odds):null;
  const adjust=weights && corrections(state,active,team,weights,focusTarget);
  const formationPlan=policy==='horizon' && positioning && formation(state,style,active,team,weights);
  const runner=mission?.kind==='escape' && self.id===protect;
  const ward=mission?.kind==='protect' && self.id===protect;
  const race=mission?.kind==='capture';
  const inside=u=>missionDistance(mission,u,grid)<.001;
  // Occupation is decided by living bodies. Stuns or sleep prevent a
  // response but do not by themselves vacate the point.
  const holding=race && friends.some(a=>a!==self && inside(a) && hp(a)>a.max*.35 && a.hp>0);
  const occupied=race && foes.some(e=>e.hp>0 && inside(e));
  const held=race && friends.some(a=>a.hp>0 && inside(a));
  const endgame=race && mission.remaining===1;
  const exclusive=race && mission.radius*2<grid.size;
  const dangerCache=new Map();
  function incoming(p) {
    if (dangerCache.has(p)) return dangerCache.get(p);
    let loss=0;
    for (const e of active) {
      if (mission.remaining===1 && e.wait>=observation.turnsLeft) continue;
      const r=line(e,p),t=e.threat;
      const melee=r.distance<=e.speed+e.reach+.51 && (r.vertical<.01 || e.flying);
      const ranged=(t.cast || t.bow) && r.distance<=e.speed+e.range+.51;
      const hit=clamp((21+t.hit-p.ac)/20,.12,.95);
      const damage=Math.max(ranged && t.cast?t.magic*.78:0,melee || ranged && t.bow?t.attacks*t.damage*hit:0);
      loss+=damage*(r.cover===Infinity?.17:1)*(t.skip?.1:1);
    }
    dangerCache.set(p,loss);
    return loss;
  }
  function objective(c,p,changes) {
    if (!mission) return;
    if (policy==='horizon' && (runner || ward) && p!==self) {
      const relief=incoming(self)-incoming(p);
      add(c,'避开能威胁关键人物的射线和冲锋',clamp(relief*(ward?3:1.7),-85,90));
    }
    if (protect) {
      const impact=changes.get(protect);
      if (impact) add(c,mission.friendly?'保全关键人物':'阻止关键人物',
        mission.friendly?Math.min(72,impact.heal*2.3):Math.min(145,impact.damage*2+impact.drop*100+impact.control*44));
      const vip=targets.get(protect);
      if (policy==='horizon' && vip && !mission.friendly && p!==self && self.threat.ready &&
          line(p,vip).distance<=self.reach+.51 && line(p,vip).cover!==Infinity &&
          line(self,vip).distance>self.reach+.51)
        add(c,'贴住关键人物，保留借机攻击',mission.kind==='escape'?34:18);
      if (vip && mission.friendly && self!==vip) {
        // A bodyguard can help by stopping the attacker who can actually
        // reach the VIP. Ignore distant threats behind a solid barrier.
        for (const {e,victims} of initial.rows) {
          const threat=victims.find(v=>v.ally===vip);
          if (!threat) continue;
          const hit=changes.get(e.id);
          if (hit) add(c,'解除关键人物面前的威胁',
            Math.min(38,threat.loss)*(hit.drop+(1-hit.drop)*hit.control));
          if (p!==self && !e.shooting && line(p,e).distance<=self.reach+.51 &&
              line(p,e).cover!==Infinity && line(self,e).distance>self.reach+.51)
            add(c,'贴身拦截追兵',Math.min(21,threat.loss));
        }
      }
    }
    if (mission.kind==='capture') for (const r of changes.values()) {
      const u=targets.get(r.id);
      if (!u) continue;
      if (missionDistance(mission,u,grid)>.001) {
        if (policy==='horizon' && u.enemy && held && u.wait<observation.turnsLeft &&
            endgame && !u.locked && missionDistance(mission,u,grid)*grid.distance*feet(grid.units)<=u.speed+5) {
          // An enemy acting after the defender may dislodge them even
          // without a kill. Spend remaining attacks on that threat.
          const close=missionDistance(mission,u,grid)*grid.distance*feet(grid.units)<=10;
          add(c,'阻止仍能在本轮抢点的敌人',(close?180:110)*(r.drop+(1-r.drop)*r.control)+
            Math.min(close?70:30,r.damage*(close?4:2)));
        }
        continue;
      }
      if (policy==='horizon' && !u.enemy && !u.hp && r.heal>0)
        add(c,'救起倒地同伴参与占点',endgame?390:exclusive?165:80);
      const decisive=policy==='horizon' && endgame;
      add(c,u.enemy?'清除占点敌人':'稳住占点同伴',u.enemy?
        r.drop*(decisive?295:endgame?135:43)+(decisive?Math.min(105,r.damage*6):Math.min(21,r.damage)):
        Math.min(decisive?90:44,r.heal*(decisive?4:2)));
    }
    if (!mission.point || mission.kind==='escape' && self.id!==protect) return;
    const before=missionDistance(mission,self,grid),after=missionDistance(mission,p,grid);
    const final=mission.remaining<=1,escaping=mission.kind==='escape';
    if (policy==='horizon' && race) {
      const speed=Math.max(1,self.speed/(grid.distance*feet(grid.units)));
      const mustMove=after>speed*(mission.remaining-1);
      const relief=endgame && occupied && holding && before>.001;
      const weight=relief?10:endgame?24:mustMove?15:exclusive && !held?14:held && !occupied?9:16;
      const entry=relief?90:endgame?315:exclusive?212:holding && !occupied?45:139;
      if (endgame && before<.001 && after>.001 && !holding && foes.length>1)
        add(c,'避免最后一人离开据点',-400);
      if (c.mission && !occupied && !held && after>.001 && c.finishWithDash)
        add(c,'抢先接近无人控制的据点',exclusive?116:70);
      add(c,'按截止轮次和留守队友抢点',(before-after)*weight+
        (Number(after<.001)-Number(before<.001))*entry);
      return;
    }
    if (policy==='horizon' && escaping) {
      // An exit wins immediately. Avoid rewarding a speculative strike as
      // well when its required move would already finish the mission.
      if (after<.001) {
        add(c,'本次移动可直接完成撤离',500+(c.mission?80:0));
        return;
      }
      add(c,'缩短撤离路线',(before-after)*(final?36:25));
      return;
    }
    const value=escaping?22:final?21:9;
    add(c,escaping?'接近撤离区':'抢占任务区',(before-after)*value+
      (Number(after<.001)-Number(before<.001))*(escaping || final?240:62));
  }
  function score(c) {
    const p=project(c.destination?{points:[c.destination]}:c.route),pos=position(p);
    const changes=new Map(projectAction(c).map(r=>[r.id,r]));
    if (c.outlook?.burst && c.kind==='attack') {
      const change=changes.get(c.enemy.token.id), burst=c.outlook.burst;
      add(c,'后续连击有效伤害',factor*Math.min(57,Math.max(0,burst.effective-change.damage)*1.8));
      add(c,'连击可在本回合解决目标',factor*Math.max(0,burst.drop-change.drop)*21);
      change.drop=burst.drop;
      change.damage=burst.effective;
    }
    const answer=replies(pos,changes);
    const weight=factor*replyWeight;
    c.reply=answer.first;
    if (predict) {
      if (c.kind==='attack') {
        const swing=changes.get(c.enemy.token.id);
        if (swing && !c.outlook?.burst) swing.chance=c.plan.chance;
      }
      c.forecast=predict(p,changes);
      add(c,'后续两轮交锋',factor*clamp(c.forecast.gain*1.8,-50,55));
    }
    if (order.length) {
      const forecast=cycle(pos,changes);
      c.followUp=forecast.moves;
      add(c,'双方先攻顺序推演',factor*clamp((forecast.score-reference.score)*.88,-33,38));
    }
    add(c,'压低敌方应手损失',weight*clamp((base.loss-answer.loss)*1.38,-60,65));
    add(c,'拦截后排威胁',factor*(pos.screen-initial.screen));
    add(c,'分散站位',factor*clamp(initial.spread-pos.spread,-7,7));
    add(c,'避免包围',weight*(Math.max(0,initial.pressure-1)-Math.max(0,pos.pressure-1))*6);
    add(c,'避免孤军深入',weight*clamp(initial.isolated-pos.isolated,-2,2)*7);
    add(c,'接应近战同伴',factor*(pos.join-initial.join)*20);
    if (shelter && c.route && (!maneuver || c.kind==='position' && !mission && self.shooting)) {
      const importance=self.focus || hp(self)<self.max*.4?1.28:1;
      const retreat=c.kind==='position' && !mission;
      const scale=retreat?18:self.shooting?8:2;
      add(c,'减少敌方直接射线与接敌机会',
        factor*clamp((initial.exposure-pos.exposure)*scale*importance,-14,28));
      if (policy==='formation') {
        add(c,'争取接触远程威胁',factor*(pos.contact-initial.contact)*16);
        if (c.kind==='approach' && c.enemy) {
          const t=targets.get(c.enemy.token.id);
          if (t?.shooting && c.remainingFeet<=self.speed) add(c,'下轮有望切入后排',factor*6);
        }
      }
    }
    if (state.quiet) {
      if (self.caster) add(c,'离开沉默区再施法',17*(Number(dangerStart)-Number(pos.hazard)));
    } else if (state.thorns?.(c.route)>0) {
      const loss=state.thorns(c.route);
      add(c,'穿越荆棘的预计伤害',-loss*(2+60/Math.max(1,hp(self))));
    } else add(c,'避开持续区域',36*(Number(dangerStart)-Number(pos.hazard))-
      (!dangerStart && pathHazard(c.route)?25:0));
    if (c.route && c.route.risks.length && !c.disengage && hp(self)<self.power)
      add(c,'低生命借机风险',-17*c.route.risks.length);
    if (c.plan?.spell?.concentration && answer.first?.target===self.id)
      add(c,'新专注可能被打断',-Math.min(12,answer.first.expected*.75));
    if (c.enemy && !c.plan?.range?.ranged && c.route) {
      const target=targets.get(c.enemy.token.id);
      if (target && !disabled(target) && target.shooting && line(p,target).distance<=5.51 &&
          (policy!=='horizon' || (target.threat.bow || target.ac<18 || target.threat.area) && line(self,target).distance>5.51))
        add(c,'贴近敌方远程单位',factor*(target.focus?16:10));
    }
    for (const r of changes.values()) {
      const u=targets.get(r.id);
      if (!u) continue;
      if (!u.enemy) {
        if (r.heal && u.hp>0 && initial.rows.some(o=>o.victims[0]?.ally.id===u.id))
          add(c,'抢救敌方集火目标',Math.min(18,r.heal*1.2)*factor);
        continue;
      }
      if (disabled(u)) {
        if (active.length) {
          const wakes=u.conditions.some(k=>['unconscious','sleep','asleep'].includes(k)) ||
            u.conditions.includes('incapacitated') && u.conditions.includes('charmed');
          const penalty=wakes?34:Math.min(18,r.damage*1.4+6)*(1-.74*r.drop);
          add(c,'已有硬控，保留行动对付其他敌人',-factor*(r.control*30+(r.damage?penalty:0)));
        }
        continue;
      }
      const neutralized=r.drop+(1-r.drop)*r.control;
      add(c,'削弱敌方行动能力',factor*neutralized*priority(u)*.84);
      if (r.damage>0) add(c,'压制高威胁目标',factor*Math.min(10,priority(u)*r.damage/Math.max(hp(u),u.power))*
        (u.shooting?1.15:.8));
      const {near,total}=follow(u);
      if (maneuver && r.damage>0 && !mission) {
        // Prefer a target we can remove together in one more exchange.
        // Count only the part of the allies' pressure that can still land.
        const room=Math.max(0,hp(u)-r.damage);
        const next=Math.min(room,r.damage+total);
        const progress=clamp((r.damage+next)/hp(u),0,1);
        add(c,'集中火力尽快减员',factor*progress*16);
      }
      if (near && r.control) add(c,'近战队友可利用控制',factor*Math.min(12,6*near)*r.control);
      if (r.damage>0 && total>0 && r.drop<.85) {
        const remaining=hp(u)-r.damage;
        if (remaining>0 && remaining<=total && hp(u)>total)
          add(c,'队友可接续击倒',factor*(u.id===focusTarget?7:12));
      }
    }
    if (c.kind==='spell' && c.plan.spell.cost.slot && !c.plan.spell.heal) {
      const cost=c.plan.spell.cost;
      if (cost.level>=3 && cost.value===1 && changes.size===1 && ![...changes.values()].some(r=>r.drop>.6 || r.control>.55))
        add(c,'保留最后高环位',-factor*5);
    }
    if ((policy==='tempo' || shelter || linePlay || branch) && c.plan?.spell?.heal && !c.potential && c.rows.length===1) {
      const s=c.plan.spell,u=targets.get(c.rows[0].token.id);
      if (u && u.hp>.72*u.max && (s.cost.slot || s.cost.resource) && c.effective<Math.min(16,u.max*.2))
        add(c,'避免用有限治疗填补轻伤',-65);
    }
    objective(c,p,changes);
    if (adjust) adjust(c,p,changes,add);
    if (formationPlan) formationPlan.adjust(c,p,changes,add);
  }
  function waitForContact(approach) {
    if (formationPlan) return formationPlan.wait(approach);
    if (!(maneuver || linePlay) || mission || self.flying || !approach?.route) return false;
    const end=project(approach.route);
    // Do not spend the main action charging through the last safe gap
    // when a fresh melee foe would get the first full attack. Keep the
    // action for Dodge. A ranged foe can simply refuse to advance.
    return active.some(e=>{
      if (e.shooting || !e.speed || e.flying || line(e,end).vertical>0) return false;
      const gap=line(e,end).distance-e.reach;
      return gap>0 && gap<=self.speed+e.speed+.51 && follow(e).near===0 &&
        (e.id===approach.enemy?.token.id || line(e,end).cover!==Infinity);
    });
  }
  // Keep the main action for defense when marching to the limit would
  // hand the opponent a full attack. Require progress along a legal path,
  // and prefer a point where our archers can cover the ensuing engagement.
  function* stage(routes,choices) {
    const advance=choices.reduce((a,b)=>a.score>=b.score?a:b);
    const e=targets.get(advance.enemy?.token.id);
    if (!e || e.shooting || !waitForContact(advance) || follow(e).near ||
        line(e,self).distance<=e.speed+e.reach+.51) return;
    const rear=team.filter(a=>a.shooting),front=active.filter(t=>!t.shooting);
    const limit=line(e,project(advance.route)).distance;
    let best;
    for (const route of routes) {
      yield;
      if (route.risks.length) continue;
      const p=project(route),distance=line(e,p).distance,gain=line(e,self).distance-distance;
      if (gain<4 || distance>Math.max(limit+6,e.speed+e.reach+6) ||
          front.some(t=>line(t,p).distance<=t.speed+t.reach+.51)) continue;
      const support=rear.some(a=>line(a,p).cover!==Infinity && line(a,p).distance+5<=a.range);
      const score=14+Math.min(14,gain*.6)+(support?6:0)-(line(e,p).cover===Infinity?5:0);
      if (!best || best.score<score) best={kind:'position',route,score,title:'在接敌前停步',
        reasons:['留在敌方预计移动加触及范围外',...(support?['队友能向接敌位置提供远程支援']:[])]};
    }
    return best;
  }
  return {score,initial,base,active,position,project,waitForContact,
    stage:formationPlan?.stage || (linePlay && !mission && !style.ranged && !self.flying && !self.caster?stage:null)};
}

// Order a useful bonus action before the main action. A follow-up is only
// an estimate. The pilot executes exactly one step and reads the new turn.
export function bonusPairs(ctx,turn,choices,deadline,followups) {
  if (turn.action || turn.bonus || turn.choice || turn.record?.sequence?.length) return;
  const main=choices.filter(c=>c.kind==='attack' && !c.weapon.offhand && !c.weapon.hew && c.outlook ||
    c.kind==='spell' && !c.plan.spell.bonus && c.effective>0 && !c.plan.spell.heal)
    .sort((a,b)=>b.score-a.score).slice(0,8);
  for (const c of choices) {
    if (performance.now()>=deadline) return;
    const s=c.plan?.spell;
    if (followups?.has(c)) continue;
    if (!s?.bonus || c.route || c.score<20 || !s.heal && !s.damage && !s.support) continue;
    const patch=spellPayment(turn,s.payment??s.activity,!!s.cost.slot);
    const after={...turn,...patch,record:{...turn.record,...patch}};
    for (const next of main) {
      if (next.score<25) break;
      if (followups && next.disengage) continue;
      const m=next.plan.spell;
      if (m && (m.concentration && s.concentration || m.meta || s.meta ||
          m.cost.resource && s.cost.resource || m.item===s.item || spellBlock(ctx,after,m))) continue;
      if (s.damage && c.rows.some(r=>r.drop>.25 && (next.enemy?.token===r.token ||
          next.rows?.some(t=>t.token===r.token)))) continue;
      c.nextAction={kind:next.kind,ability:m?.id??next.weapon.key,targets:projectAction(next).map(r=>r.id)};
      followups?.set(c,next);
      add(c,'附赠动作后可继续进攻',Math.min(45,(next.score-20)*.78));
      break;
    }
  }
}
