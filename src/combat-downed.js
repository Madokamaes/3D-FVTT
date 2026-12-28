// A downed body is not a standing enemy. It contributes no immediate
// damage, focus or objective control. The benefit of attacking it comes
// from preventing a plausible return, especially before its next turn.
export function returnValue({foes,line},u) {
  let missed=1;
  if (!u.threat.noHealing) for (const p of foes) {
    if (p===u || !p.hp || p.locked || p.threat.skip || !(p.threat.aid>0)) continue;
    const lane=line(p,u);
    if (lane.cover===Infinity || lane.distance>60+p.speed+.51) continue;
    const reach=lane.distance<=60.51?1:.48;
    missed*=1-p.threat.aid*reach*(p.wait<u.wait?1:.81);
  }
  const urgency=u.death?.stable || u.threat.noHealing?0:.05;
  const returnRisk=1-missed+missed*urgency;
  return {returnRisk,value:(.76+Math.min(.6,u.power/45))*(12+88*returnRisk)};
}

export function downedOpponents(ctx,state) {
  const {observation,self,line}=state;
  if (!observation.deathSaves) return [];
  const rows=[];
  for (const u of observation.units) {
    if (!u.reserve) continue;
    const token=ctx.canvas.tokens.get(u.id);
    const distance=line(self,u).distance;
    rows.push({token,name:token.document.name||token.document.actor.name||'敌人',distance,
      down:u.death,...returnValue(state,u),hp:0,temp:u.temp,focus:false,next:false});
  }
  return rows.sort((a,b)=>b.value*(1+b.down.failure)-a.value*(1+a.down.failure) || a.distance-b.distance);
}

// Probability of reaching three failures, not the probability of rolling
// high damage. A positive key is remaining HP including temporary HP, a nonpositive
// key is minus the failure count. All damage types on one impact are
// combined. Shared missile dice are sampled only once across all darts.
export function failureOdds(foe,curve) {
  const {first,repeat,rays,shared}=curve;
  const failure=foe.down?.failure??0,start=foe.down?(foe.temp>0?foe.temp:-failure):foe.hp;
  // The blow that first reduces a standing target to zero never counts
  // as a failure, even if most of that blow was overkill.
  const step=(k,damage)=>k>0?(k>damage?k-damage:foe.down?-failure-Number(damage>k):0):Math.max(-3,k-Number(damage>0));
  let distribution=new Map([[start,1]]);
  const rows=[];
  for (let i=1;i<=rays;i++) {
    const next=new Map();
    const add=(k,p)=>next.set(k,(next.get(k)??0)+p);
    if (shared) {
      for (const [hit,p] of first) {
        let k=start;
        for (let n=0;n<i;n++) k=step(k,hit);
        add(k,p);
      }
    } else for (const [k,p] of distribution) for (const [hit,q] of i===1?first:repeat)
      add(step(k,hit),p*q);
    distribution=next;
    let failures=0;
    for (const [k,p] of next) if (k<0) failures+=p*(-k-failure);
    const death=Math.min(1,next.get(-3)??0);
    const points=death*foe.value+failures*(1.5+4*foe.returnRisk);
    rows.push({failures,death,points,effective:0,drop:0});
  }
  return {...rows.at(-1),byShots:rows};
}

export function downedAttack(enemy,curve) {
  if (!curve?.first) return;
  const odds=failureOdds(enemy,curve);
  if (!(odds.points>0)) return;
  const {failure}=enemy.down;
  const score=odds.points+4;
  return {score,outlook:{...odds,byShots:undefined},
    factors:[{name:'阻止倒地对手被救起',value:odds.points},{name:'可直接攻击',value:4}],
    reasons:['死亡豁免失败 '+failure+'/3','本轮连续攻击致死概率约 '+Math.round(100*odds.death)+'%']};
}
