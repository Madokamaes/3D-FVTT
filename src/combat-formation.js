import { feet } from './basic-attack-rules.js';

// Evaluate movement relative to what both teams can do before the next
// activation. A clear firing lane, a charge and walking around a wall are
// different threats. These estimates never confer a hit or change cover.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const hp=u=>u.hp+u.temp;
const canShoot=u=>u.threat.bow || u.caster && u.ac<18 || u.threat.area;
const fragile=u=>u.focus || hp(u)<u.max*.43 || u.ac<15;

// Two targets relative to a visible caster, in feet. Approximate a 100 x 5
// line and an ordinary body with 2 ft of clearance. Each bearing gives a
// rectangle of possible origins in coordinates along/across the line.
// The nearest point estimates the movement needed before casting.
function firingStep(ax,ay,bx,by) {
  const dx=bx-ax,dy=by-ay,length=Math.sqrt(dx*dx+dy*dy);
  if (length<.001) return 0;
  if (length>105) return Infinity;
  const along=(ax*dx+ay*dy)/length,side=(ay*dx-ax*dy)/length;
  const spread=Math.min(1,9/length);
  let best=Infinity;
  for (let i=-2;i<=2;i++) {
    const s=spread*i/2,c=Math.sqrt(1-s*s);
    const x=along*c+side*s,y=side*c-along*s;
    const off=Math.max(0,Math.max(Math.abs(y),Math.abs(y-length*s))-4.5);
    const forward=Math.max(0,x+length*c-102,-x-2);
    const backward=Math.max(0,-x-102,x+length*c-2);
    const step=Math.min(forward,backward);
    best=Math.min(best,step*step+off*off);
  }
  return Math.sqrt(best);
}

export function formation(state,style,active,team,weights) {
  const {self,line,mission}=state;
  const back=style.ranged && !style.melee || canShoot(self) && (!style.melee || self.ac<18 || self.threat.bow);
  const front=!back && !self.impaired;
  const cover=new Map();
  function threat(a,b) {
    const {distance,vertical,high,cover}=line(a,b);
    const near=distance<=a.reach+.51 && cover<Infinity;
    const step=(a.flying || vertical<.01) && distance<=a.speed+a.reach+.51;
    const ray=distance<=a.range && cover<Infinity && (a.threat.bow || a.threat.cast);
    let q=near?1:step?(cover===Infinity? .14:.8):0;
    if (ray) q=Math.max(q,clamp(1+.045*high-.11*cover,.28,1.1));
    q*=(a.impaired? .55:1)*(a.threat.skip? .2:1);
    const expected=Math.min(45,Math.max(a.threat.damage*a.threat.attacks,a.threat.cast?a.threat.magic:0));
    return {near,ray,distance,clear:cover!==Infinity,risk:q*expected*clamp((21+a.bonus-b.ac)/20,.15,.9)};
  }
  const vulnerable=team.filter(a=>fragile(a) || canShoot(a));
  const targets=new Map();
  for (const e of active) {
    let support=0,engaged=0,urgency=0;
    for (const a of team) {
      const r=threat(a,e);
      support+=r.risk*(a.wait<e.wait?1:.42);
      if (r.near && !canShoot(a)) engaged++;
    }
    for (const a of vulnerable) {
      const r=threat(e,a);
      if (r.risk>0) urgency=Math.max(urgency,r.risk*(a.focus?1.3:1)*
        (e.wait<a.wait?1:.7)*(hp(a)<r.risk*1.6?1.6:1));
    }
    targets.set(e.id,{e,support,engaged,urgency});
  }
  const teamFire=team.some(a=>canShoot(a)) || back;
  const opposingFire=active.some(e=>canShoot(e) && !e.threat.skip);
  const casters=team.length?active.filter(e=>!e.threat.skip && (e.threat.area ||
    e.caster && e.ac<18 && !e.threat.bow && e.threat.tier>=3)):[];
  // Don't scatter the front line on speculation. Backliners react to a
  // public multi-target cast, without inspecting an opponent's spell list.
  const watchLines=back && casters.some(e=>e.threat.area);
  const grid=state.observation.grid,scale=feet(grid.units)*grid.distance/grid.size;
  // A 20-foot blast can cover bodies up to 40 feet apart. A line can
  // catch much more distant allies if they occupy the same firing lane.
  // Keep only the most exposed pair per enemy caster, including height.
  function overlap(p) {
    let risk=0;
    for (const e of casters) {
      const shot=line(e,p);
      if (shot.cover===Infinity || shot.distance>150) continue;
      const x=p.x-e.x,y=p.y-e.y;
      for (const a of team) {
        const other=line(e,a);
        if (other.cover===Infinity || other.distance>150) continue;
        const dx=a.x-e.x,dy=a.y-e.y;
        let beam=0;
        if (dx*x+dy*y>0 && Math.abs(p.elevation-a.elevation)<grid.distance) {
          const far=Math.max(shot.distance,other.distance);
          if (watchLines && e.threat.area) {
            const shift=firingStep(x*scale,y*scale,dx*scale,dy*scale);
            const step=e.bound?0:Math.min(e.speed,45);
            // Moving forward to hit both allies leaves less movement to retreat.
            const advance=Math.max(0,far-100);
            beam=15*clamp(1-(shift+.38*advance)/(step+1),0,1);
          } else if (far<101 && Math.abs(dx*y-dy*x)*scale/Math.max(1,Math.hypot(x,y))<5) beam=11;
        }
        const gap=Math.hypot((a.x-p.x)*scale,(a.y-p.y)*scale,(a.elevation-p.elevation)*feet(grid.units));
        const blast=gap<=40.1?8+Math.max(0,34-gap)*.43:0;
        risk=Math.max(risk,(blast+beam)*(e.threat.area?1:.72));
      }
    }
    return risk;
  }
  function footprint(p) {
    if (cover.has(p)) return cover.get(p);
    let danger=0,pin=0,block=0,together=0,gang=0,cluster=0,fire=0,connection=0;
    let gap=Infinity,buffer=65,reach=0,lane=0;
    for (const {e,support,engaged,urgency} of targets.values()) {
      const r=threat(e,p),s=threat(p,e);
      danger+=r.risk/(1+.07*e.wait);
      gap=Math.min(gap,Math.max(0,r.distance-e.reach));
      if (r.near && !canShoot(e)) gang++;
      if (s.ray) fire=Math.max(fire,s.risk);
      if (back) {
        // Judge the next *charge*, not only an adjacent attack. A fast
        // opponent with a previously observed teleport needs more space.
        const melee=e.threat.damage*e.threat.attacks;
        const chase=e.speed+e.reach+(e.threat.blink?20:0);
        if (!e.threat.bow && (!e.threat.cast || e.ac>=17 || melee>e.threat.magic)) {
          const d=r.distance-chase+(r.clear?0:12);
          buffer=Math.min(buffer,d);
          if (d<=.51) reach+=Math.min(18,melee*.55)*(r.clear?1:.35);
        }
        if (s.clear && s.distance>=5.51 && s.distance<=self.range+.51)
          lane=Math.max(lane,(e.focus?1.2:1)*clamp(s.risk/10,.45,1));
      }
      if (front && s.near) {
        if (canShoot(e)) pin=Math.max(pin,e.focus || e.threat.area?13:8);
        if (support>0) together=Math.max(together,engaged?7:4);
        if (self.threat.ready && !canShoot(e)) block=Math.max(block,Math.min(12,urgency*.85));
      }
      if (front && s.clear && (engaged || canShoot(e))) {
        connection=Math.max(connection,clamp(1-(r.distance-self.reach)/Math.max(5,self.speed),0,1));
      }
    }
    for (const ally of team) {
      const d=line(p,ally).distance;
      if (casters.length && d<=15.01) cluster+=d<=7.51?3.5:1.4;
      if (d<=5.51 && ally.threat.ready && (ally.threat.intercept || self.threat.covered)) block=Math.max(block,5);
      if (d<=5.51 && fragile(ally) && self.threat.ready && style.traits.includes('拦截')) block=Math.max(block,7);
    }
    const res={danger,pin,block,together,gang,cluster,fire,connection,gap,buffer,reach,lane};
    cover.set(p,res);
    return res;
  }
  const home=footprint(self);
  function adjust(c,p,changes,add) {
    if (c.chase) {
      const {target,remaining,extra,ranged,paid}=c.chase,t=targets.get(target);
      if (!t) return;
      const end=footprint(p),speed=Math.max(5,self.speed);
      const closes=remaining<.001,shoots=canShoot(t.e);
      const saved=Math.ceil((remaining+extra)/speed)>Math.ceil(remaining/speed);
      const exposed=end.danger>hp(self)*.56;
      const unsupported=!end.together && !t.engaged && t.support<3;
      // Compare the extra *path* distance against a normal move plus Dodge.
      // An archer can withdraw again. A fresh melee line can instead be
      // allowed to approach us, particularly if we would charge it alone.
      add(c,'疾走推进',Math.min(22,extra/speed*22)-Math.min(15,remaining*.23));
      if (saved && !closes) add(c,'提前一轮进入攻击范围',19);
      if (ranged) {
        if (closes && !home.fire && end.fire) add(c,'绕过全掩护取得射线',18);
        if (end.gang || exposed) add(c,'避免射手暴露在近战中',-25);
      } else {
        if (closes && shoots) add(c,'迫使远程对手撤离',17);
        if (closes && shoots && self.threat.ready && !exposed && t.e.speed>=self.speed)
          add(c,'贴住能持续后撤的射手，保留借机威胁',14);
        if (shoots && !closes && !exposed && t.e.speed>=self.speed && extra>speed*.6)
          add(c,'追赶能够边打边退的对手',10);
        if (t.engaged || t.urgency>5) add(c,'接应交战中的同伴',9);
        if (!opposingFire && !t.engaged && !shoots) add(c,'避免白送近战先手',-23);
      }
      if (team.length && unsupported && end.danger>home.danger+5) add(c,'脱离队友支援',-12);
      if (!paid) add(c,'疾走失去闪避保护',-Math.min(38,end.danger*(exposed?1.7:.45)));
    }
    if (!c.chase && c.kind==='approach' && !mission && front && Number.isFinite(c.remainingFeet)) {
      const gap=c.remainingFeet;
      add(c,'按实际路线缩短接敌时间',Math.max(-18,12-gap*.6));
      if (gap<.001) add(c,'本轮贴身牵制',20);
    }
    if (p!==self) {
      const end=footprint(p),hold=c.kind==='position' && !mission;
      const safety=(back?1.24:.6)*(fragile(self)?1.36:1)*(1+.75*weights.guard);
      add(c,'队形与掩护',clamp((home.danger-end.danger)*safety,-24,23));
      add(c,'牵制射手与保护后排',clamp(end.pin-home.pin+end.block-home.block,-13,16));
      add(c,'与前排合击',end.together-home.together);
      add(c,'控制交战间距',(1+.8*weights.spacing)*clamp(home.cluster-end.cluster+
        4*(Math.max(0,home.gang-1)-Math.max(0,end.gang-1)),-12,12));
      if (!mission && casters.length && !c.staging && !c.chase && !c.route?.risks.length) {
        const exposure=(home.overlap??=overlap(self))-(end.overlap??=overlap(p));
        const spread=hold?(watchLines && fragile(self)?2.55:1.45):back?.78:.32;
        add(c,'避开同时覆盖队友的爆发范围和射线',exposure*spread);
      }
      if (!mission && front) {
        // A paladin concentrating on a ward can still be the only front
        // line. Giving up contact buys little if the enemy can close again.
        const engage=hold && (!fragile(self) || style.melee && !style.ranged &&
          hp(self)>.43*self.max && end.danger>=home.danger*.6 && !state.danger(self));
        add(c,'保持近战接触',(1+.7*weights.advance)*(10*(end.connection-home.connection)+
          (engage?clamp(.78*(home.gap-end.gap),-15,10):0)));
      }
      if (hold && back && home.fire>0 && !end.fire && end.danger>.8*home.danger)
        add(c,'丢失有效射线',-7);
      if (hold && back && !home.fire && end.fire>0 && end.danger<home.danger+2) add(c,'打开下轮射线',10);
      if (hold && back && !c.staging && !state.danger(p)) {
        const margin=x=>clamp(x,-38,Math.min(32,self.range*.42));
        const safe=margin(end.buffer)-margin(home.buffer);
        const distance=clamp(.65*safe+.88*(home.reach-end.reach),-42,44);
        add(c,'避开下一轮冲锋，保持射程',distance+6*(end.lane-home.lane));
      }
    }
    for (const r of changes.values()) {
      const t=targets.get(r.id);
      if (!t) continue;
      const {e,urgency,support}=t;
      const neutral=r.drop+(1-r.drop)*r.control;
      add(c,'保护受压同伴',Math.min(17,urgency)*Math.max(neutral,Math.min(.65,r.damage/hp(e))));
      if (r.damage>0 && support>0 && r.drop<.85) {
        const p=clamp((r.damage+support)/hp(e),0,1);
        add(c,'本轮协同减员',(1+.54*weights.advance)*p*p*(1-r.drop)*13);
      }
    }
    if (c.kind==='approach' && c.enemy) {
      const t=targets.get(c.enemy.token.id);
      if (t && canShoot(t.e) && c.remainingFeet<=self.speed)
        add(c,'接近远程威胁',(1+.7*weights.advance)*(t.e.focus?12:8));
    }
  }

  function wait(approach) {
    if (!front || mission || !approach?.route || self.flying) return false;
    const p=state.project(approach.route);
    const end=footprint(p);
    if (team.length && approach.score<0 && end.danger>home.danger+4 && !end.together) return true;
    if (opposingFire) return false;
    for (const {e,engaged} of targets.values()) {
      const r=line(e,p);
      if (engaged || e.flying || r.vertical>.01 || e.threat.skip) continue;
      if (r.distance>e.reach+.51 && r.distance<=self.speed+e.speed+e.reach+.51 &&
          (teamFire || e.speed>=self.speed || fragile(self))) return true;
    }
    return false;
  }
  function* stage(routes,choices) {
    if (opposingFire && !fragile(self)) return;
    const advance=choices.reduce((a,b)=>a.score>=b.score?a:b);
    const enemy=targets.get(advance.enemy?.token.id);
    if (!enemy || !advance.route || enemy.engaged) return;
    const limit=state.project(advance.route),danger=footprint(limit).danger;
    const closest=line(limit,enemy.e).distance,initial=line(self,enemy.e).distance;
    if (initial-closest<5 || danger<=home.danger+2 && !wait(advance)) return;
    let best;
    for (const route of routes) {
      yield;
      if (route.risks.length) continue;
      const point=state.project(route),distance=line(point,enemy.e).distance,progress=initial-distance;
      if (progress<4.9 || distance>closest+Math.max(10,self.speed*.72)) continue;
      const f=footprint(point);
      if (f.danger>danger-2 || f.danger>home.danger+6) continue;
      const support=team.some(a=>!a.threat.skip && line(a,point).cover!==Infinity &&
        line(a,point).distance<=Math.max(a.range,a.speed+a.reach));
      const score=6+Math.min(12,progress*.47)+(support?4:0)-f.danger*.55;
      if (!best || best.score<score) best={kind:'position',route,score,staging:true,
        title:'在接敌前留出间距',reasons:['避开正面集火，先缩短接敌距离',...(support?['保持在队友支援范围内']:[])]};
    }
    return best;
  }
  return {adjust,wait,stage:front && !mission && !self.flying && active.length>0?stage:null};
}
