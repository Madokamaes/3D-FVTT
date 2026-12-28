// A small forward model for comparing *legal* root plans. Only the root
// has real dice distributions. Other turns use estimated intent and public
// posture. Never turn a rollout coordinate or a forecast action into an order.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const melee=1,shot=2,cast=3,disable=4,heal=5,close=6,area=7;
const actions=['','接敌攻击','射击','施法','控制','治疗','接近','范围攻击'];
const discounts=[1,.62,.38,.23];

// Counter-based draws share quantiles across competing moves and responses.
// Every complete block of eight samples visits all eight strata per event.
function draw(sample,key) {
  let h=Math.imul(key+491,0x9e3779b1)^Math.imul(1+(sample>>>3),0x85ebca77);
  h=Math.imul(h^h>>>16,0x7feb352d);
  h=Math.imul(h^h>>>15,0x846ca68b);
  h^=h>>>16;
  const cell=(h+(sample&7)*((h>>>3)|1))&7;
  return (cell+((h>>>8)+.5)/16777216)*.125;
}

function frame(n) {
  const a=new Float64Array(n*(n+9));
  const col=i=>a.subarray(n*i,n*(i+1));
  return {a,hp:col(0),stop:col(1),reaction:col(2),focus:col(3),shield:col(4),
    aid:col(5),failure:col(6),success:col(7),buffer:col(8),dist:a.subarray(9*n),
    value:0,disrupt:0,defense:0,us:0,them:0};
}

export function responseModel(state,focusTarget,{depth,forks}) {
  const {units,turnsLeft,deathSaves}=state.observation,{mission}=state;
  const n=units.length,base=frame(n),frames=[frame(n),frame(n),frame(n)];
  // A rescue or interception after the last allowed initiative cannot
  // change the objective. Excluded or defeated tokens have no extra step.
  const last=mission?(mission.remaining-1)*n+units.filter(u=>u.wait<turnsLeft).length-1:Infinity;
  const end=Math.min(depth*n,last);
  const side=units.map(u=>u.enemy?1:-1),traits=units.map(u=>u.threat);
  const target=units.findIndex(u=>u.id===focusTarget);
  const intercept=traits.some(t=>t.intercept);
  const vip=units.findIndex(u=>u.id===state.mission?.tokenId);
  const worth=units.map((u,j)=>Math.min(42,12+.86*Math.max(u.power,traits[j].attacks*traits[j].damage))+
    (u.focus?5:0)+(traits[j].healer?5:0)+(j===vip?47:0));
  const ac=units.map((u,j)=>u.ac-(traits[j].shielded?5:0));
  const lanes=new Map();
  for (let i=0;i<n;i++) {
    const u=units[i],t=traits[i];
    base.hp[i]=u.hp>0?u.hp+u.temp:0;
    base.stop[i]=Number(u.locked || t.skip);
    base.reaction[i]=Number(t.ready);
    base.shield[i]=Number(t.shielded);
    base.focus[i]=Number(u.focus);
    base.aid[i]=t.aid;
    if (!u.hp && deathSaves) {
      base.failure[i]=u.death?.failure??0;
      base.success[i]=u.death?.stable?3:u.death?.success??0;
      base.buffer[i]=u.temp;
    }
    if (base.hp[i]) {if (side[i]>0) base.them++;else base.us++;}
  }
  function terrain(mover) {
    if (lanes.has(mover)) return lanes.get(mover);
    const d=new Float64Array(n*n),cover=new Float64Array(n*n),high=new Float64Array(n*n);
    const reachable=new Uint8Array(n*n);
    for (let i=0;i<n;i++) for (let j=0;j<n;j++) {
      if (i===j) continue;
      const k=i*n+j,a=i?units[i]:mover,b=j?units[j]:mover;
      const row=state.line(a,b);
      d[k]=row.distance;cover[k]=row.cover;high[k]=row.high;
      reachable[k]=Number(a.flying || row.vertical<.01);
    }
    const point=mission?.point;
    const inside=point && units.map((u,i)=>{
      const p=i?u:mover;
      return Math.abs(point.elevation-p.elevation)<1e-6 &&
        Math.hypot(point.x-p.x,point.y-p.y)<=mission.radius+1e-6;
    });
    const result={d,cover,high,reachable,inside};
    lanes.set(mover,result);
    return result;
  }
  let geo,sample,stats,discount,avoid,veil,ambush,first;
  function copy(b,a) {
    b.a.set(a.a);
    b.value=a.value;b.cycle=a.cycle;b.defense=a.defense;b.disrupt=a.disrupt;
    b.us=a.us;b.them=a.them;
  }
  function loseFocus(f,j) {
    if (!f.focus[j]) return;
    f.focus[j]=0;
    f.disrupt+=side[j];
    f.value+=side[j]*discount*10;
    // A root control spell ends immediately if the caster loses focus.
    for (let k=0;k<n;k++) if (f.stop[k]===j+2) f.stop[k]=0;
  }
  function stop(f,j,owner=-1,hard=true) {
    if (f.hp[j]<=0) return;
    f.stop[j]=owner+2;f.reaction[j]=0;
    if (hard) loseFocus(f,j);
  }
  function restore(f,j,h,temp=false) {
    const before=f.hp[j];
    if (!before && (temp || f.stop[j]<0) || !temp && traits[j].noHealing) return;
    const gain=temp?h:Math.max(0,Math.min(h,units[j].max+(before?units[j].temp:0)-before));
    if (gain<=0) return;
    if (!before) {
      if (side[j]>0) f.them++;else f.us++;
      f.stop[j]=0;f.failure[j]=0;f.success[j]=0;
      f.hp[j]=f.buffer[j];f.buffer[j]=0;
    }
    f.hp[j]+=gain;
    f.value-=side[j]*discount*(.67*gain+(!before?worth[j]:0));
  }
  // Keep death distinct from losing an action. Most of the value of
  // finishing a target comes from the rescue that now cannot happen.
  function fail(f,j,count) {
    if (f.stop[j]<0) return;
    if (f.success[j]===3) f.success[j]=0;
    f.failure[j]=Math.min(3,f.failure[j]+count);
    if (f.failure[j]===3) {
      f.stop[j]=-1;
      f.value+=side[j]*discount*5;
    }
  }
  function save(f,i,step) {
    if (!deathSaves || f.stop[i]<0 || f.success[i]===3) return;
    const face=1+Math.floor(draw(sample,10000+step*256+252)*20);
    if (face===20 && !traits[i].noHealing) restore(f,i,1);
    else if (face<10) fail(f,i,face===1?2:1);
    else if (++f.success[i]===3) f.failure[i]=0;
  }

  // Defenses spend one reaction until the defender's next initiative.
  // An observed interception does not reveal its provider. Require a
  // plausible adjacent partner and consume *their* reaction.
  function hurt(f,i,j,amount,key,attack,physical,ranged,chance,missile=false) {
    const h=f.hp[j];
    if (amount<=0 || !h && (!deathSaves || f.stop[j]<0)) return 0;
    const t=traits[j],start=amount;
    if (attack || missile) {
      const shieldRoll=draw(sample,key+1);
      const blocked=missile || shieldRoll<Math.min(.94,.25/Math.max(.1,chance));
      if (blocked && f.shield[j] && (key>=10000 || !t.shielded)) amount=0;
      else if (blocked && t.shield && f.reaction[j] && !f.shield[j] && shieldRoll<.8) {
        f.reaction[j]=0;f.shield[j]=1;amount=0;
      }
      if (amount>0 && attack && (t.covered || intercept)) for (let k=0;k<n;k++) {
        if (k===j || side[k]!==side[j] || !f.reaction[k] || f.hp[k]<=0 ||
            !(traits[k].intercept || t.covered && units[j].enemy) ||
            f.dist[j*n+k]>5.51 || geo.cover[k*n+j]===Infinity || geo.cover[k*n+i]===Infinity) continue;
        f.reaction[k]=0;
        amount=Math.max(0,amount-traits[k].tier-1-Math.floor(draw(sample,key+2)*10));
        break;
      }
      if (amount>0 && attack && f.reaction[j] && !units[j].conditions.includes('blinded')) {
        if (physical && t.deflect && (!t.missilesOnly || ranged) || !ranged && t.parry) {
          const reduction=(t.deflect?t.deflection:7)+Math.floor(draw(sample,key+3)*10)-4.5;
          amount=Math.max(0,amount-Math.max(0,reduction));f.reaction[j]=0;
        } else if (t.dodge) {amount=Math.floor(amount*.5);f.reaction[j]=0;}
      }
      f.defense+=side[j]*(Math.min(h,start)-Math.min(h,amount));
    }
    if (amount<=0) return 0;
    if (!h) {
      if (amount>f.buffer[j]) fail(f,j,1);
      f.buffer[j]=Math.max(0,f.buffer[j]-amount);
      return 0;
    }
    const loss=Math.min(h,amount);
    f.hp[j]=h-loss;
    const drop=loss===h;
    f.value+=side[j]*discount*(loss*.67+(drop?worth[j]:0));
    if (drop) {
      if (side[j]>0) f.them--;else f.us--;
      f.reaction[j]=0;f.stop[j]=0;
      loseFocus(f,j);
    } else if (f.focus[j]) {
      const dc=Math.max(10,Math.floor(amount/2));
      if (draw(sample,key+4)<clamp((dc-1-t.save)/20,0,1)) loseFocus(f,j);
    }
    return loss;
  }

  function initial(f,plan,phase=0) {
    if (!plan || !f.hp[0]) return;
    for (const j of plan.risks) if (f.reaction[j] && f.hp[j]) {
      f.reaction[j]=0;
      const p=clamp((21+traits[j].hit-units[0].ac)/20,.05,.95);
      if (draw(sample,phase+100+j)<p)
        hurt(f,j,0,traits[j].damage,phase+150+j*8,true,traits[j].physical,false,p);
      if (!f.hp[0]) return;
    }
    if (plan.concentration) f.focus[0]=1;
    for (const r of plan.rows) {
      const j=r.j,key=phase+400+j*128;
      if (r.heal) {restore(f,j,r.heal,r.temp);continue;}
      if (!f.hp[j] && (!deathSaves || f.stop[j]<0)) continue;
      const roll=draw(sample,r.shared?phase+300:key);
      const count=r.count??1;
      for (let k=0;k<count && (f.hp[j] || deathSaves && f.stop[j]>=0);k++) {
        const at=key+k*8,die=k && !r.shared?draw(sample,at):roll;
        const curve=k?r.repeat:r.dice;
        let damage=curve?curve[Math.floor(256*die)]:r.death && roll<r.death?f.hp[j]:r.gain||0;
        if (r.nonlethal) damage=Math.min(damage,f.hp[j]-1);
        const spent=hurt(f,0,j,damage,at,r.attack,r.physical,r.ranged,r.chance,r.missile);
        if (spent && r.fatal && !f.hp[j]) f.stop[j]=-1;
        if (spent && r.stun && draw(sample,at+5)<r.stun) stop(f,j);
      }
      if (r.control>0 && (r.save?1-roll:draw(sample,key+6))<r.control)
        stop(f,j,r.concentration?0:-1,!!r.hard);
    }
    let aim=plan.rows[0]?.j;
    for (let k=0;k<plan.chain.length;k++) {
      const choices=plan.chain[k];
      const r=choices.find(r=>r.j===aim && (f.hp[r.j]>0 || plan.finish && f.stop[r.j]>=0))??
        choices.find(r=>f.hp[r.j]>0);
      if (!r) break;
      aim=r.j;
      const key=phase+4000+k*8;
      hurt(f,0,aim,r.dice[Math.floor(256*draw(sample,key))],key,true,r.physical,r.ranged,r.chance);
    }
    if (plan.follow) initial(f,plan.follow,5000);
  }

  // Future movement is an estimate along a currently clear lane. Use the
  // triangle of pairwise distances to update engagement ranges against
  // everyone, not just one opponent. No inferred attack through total cover.
  function move(f,i,j,feet) {
    const d=f.dist,old=d[i*n+j];
    const x=clamp(feet,0,old-units[i].reach);
    if (!(x>.01 && old<Infinity)) return;
    for (let k=0;k<n;k++) if (k!==i && k!==j) {
      const a=d[i*n+k],b=d[j*n+k];
      if (!Number.isFinite(a+b)) continue;
      const along=clamp((a*a+old*old-b*b)/(2*old),-a,a);
      const next=Math.sqrt(Math.max(0,a*a+x*x-2*x*along));
      d[k*n+i]=d[i*n+k]=Math.max(1,next);
    }
    d[i*n+j]=d[j*n+i]=old-x;
  }

  function pressed(f,i) {
    for (let j=0;j<n;j++) if (side[i]!==side[j] && f.hp[j]>0 && !f.stop[j] &&
      f.dist[i*n+j]<=units[j].reach+.51 && geo.cover[i*n+j]!==Infinity) return true;
    return false;
  }
  function probability(f,i,j,type,crowded) {
    const t=traits[i],k=i*n+j;
    const v=type===cast || type===area || type===disable;
    const far=type!==melee;
    const bonus=(v?t.spellHit:t.hit)+(far?geo.high[k]-geo.cover[k]:0);
    let p=clamp((21+bonus-ac[j])/20,.05,.95);
    if (v) p=.47*p+.53*clamp((7+t.spellHit-traits[j].save)/20,.18,.87);
    const save=type===area || type===disable || type===cast && t.saveCast;
    if (!save && (units[i].impaired || far && crowded) || j===0 && avoid && type!==disable) p*=p;
    else if (f.stop[j]) p*=2-p;
    return p;
  }

  // Compare initiative-aware replies before exposing the roll. At a
  // branch both alternatives use the same future draws. The prior stays
  // independent of which of these draws would make a particular hit land.
  let primary,secondary,otherMass;
  function choose(f,i,crowded,afterAid=false) {
    const u=units[i],t=traits[i],move=t.stand??u.speed,against=side[i];
    primary=secondary=otherMass=0;
    let best=0,second=0;
    function offer(code,gain) {
      if (gain>best) {
        secondary=primary;second=best;primary=code;best=gain;
      } else if (gain>second) {secondary=code;second=gain;}
    }
    for (let j=0;j<n;j++) {
      const k=i*n+j,d=f.dist[k],h=f.hp[j];
      if (geo.cover[k]===Infinity || !Number.isFinite(d)) continue;
      if (against===side[j]) {
        if (f.aid[i] && !traits[j].noHealing && d<=60.51 && f.stop[j]>=0 && h<units[j].max*.68) {
          const gain=Math.min(units[j].max-h,t.healPower);
          const urgent=!h?worth[j]*(j>i || !j?1.18:.88):h<12?9:0;
          offer(heal*n+j,(gain+urgent)*(t.quickAid?1.42:1));
        }
        continue;
      }
      if (!(h>0)) {
        // A known rescue and a nearly fatal wound can justify a direct
        // follow-up. A lone distant body is never a movement objective.
        if (deathSaves && f.stop[j]>=0 && !traits[j].noHealing && f.failure[j]+t.attacks>=3 &&
            (d<=u.reach+.51 || t.bow && d<=u.range+.51)) {
          for (let k=0;k<n;k++) if (side[k]===side[j] && f.aid[k] && f.hp[k] &&
              !f.stop[k] && f.dist[k*n+j]<=60.51 && geo.cover[k*n+j]!==Infinity) {
            const type=t.bow?shot:melee;
            const p=probability(f,i,j,type,crowded);
            offer(type*n+j,worth[j]*Math.pow(p,3-f.failure[j])*.61);
            break;
          }
        }
        continue;
      }
      // No direct target before the next activation while concealment
      // holds. An area aimed at a visible neighbour can still hit us.
      if (j===0 && veil && f.focus[0]) continue;
      const jump=t.blink && draw(sample,8200+i)<.55?30:0;
      const touch=d<=u.reach+.51,within=geo.reachable[k] && d<=move+jump+u.reach+.51;
      const weight=(j===vip?2.3:1)*(f.stop[j]? .65:1)*(f.focus[j]?1.23:1)*
        (j===target && against<0?1.15:1)*(j>i || j===0?1.09:1);
      const protection=f.reaction[j] && (traits[j].dodge || traits[j].deflect || traits[j].parry)? .68:1;
      const count=t.attacks;
      if (touch || within || t.bow && d<=u.range+.51) {
        const type=t.bow && d<=u.range+.51?shot:melee;
        const p=probability(f,i,j,type,crowded);
        const raw=t.damage*count*(1-(1-protection)/count);
        const lethal=clamp((raw*1.4-h)/Math.max(2,raw),0,1);
        const payoff=Math.min(h,raw)+lethal*worth[j]+(t.stun && !f.stop[j]?5:0);
        offer(type*n+j,p*weight*payoff*(type===melee && !touch && crowded? .75:1));
      } else if (move>0 && geo.reachable[k]) {
        offer(close*n+j,weight*3/(1+(d-u.reach)/move));
      }
      if (t.cast && d<=Math.max(u.range,60)) {
        const p=probability(f,i,j,cast,crowded),raw=t.magic;
        const lethal=clamp((raw*1.45-h)/Math.max(2,raw),0,1);
        const payoff=weight*p*(Math.min(h,raw)+lethal*worth[j]);
        let splash=0;
        if (!afterAid && t.area) for (let m=0;m<n;m++) if (m!==j && f.hp[m]>0 && f.dist[j*n+m]<=15.51 &&
          geo.cover[i*n+m]!==Infinity) splash+=side[m]===side[j]?Math.min(f.hp[m],raw*.68):-raw;
        offer((splash>0?area:cast)*n+j,payoff+.58*Math.max(0,splash));
        if (!afterAid && t.disable && !f.stop[j] && !f.focus[i])
          offer(disable*n+j,weight*p*(worth[j]*.63+(f.focus[j]?8:0)));
      }
    }
    if (best>0 && second>best*.43) otherMass=.45*(second/best)**2;
  }

  function apply(f,i,code,crowded,step,afterAid=false) {
    const j=code%n,type=(code-j)/n,t=traits[i],u=units[i];
    const key=10000+step*256;
    if (type===heal) {
      f.aid[i]=0;
      restore(f,j,Math.round(t.healPower*(.65+.7*draw(sample,key+50))));
      if (t.quickAid) {
        choose(f,i,crowded,true);
        if (primary) apply(f,i,primary,crowded,step,true);
      }
      return;
    }
    if (type===melee || type===close) {
      const distance=f.dist[i*n+j];
      if (distance>u.reach+.51 && crowded) {
        for (let k=0;k<n;k++) {
          if (k===j || side[i]===side[k] || !f.reaction[k] || f.hp[k]<=0 ||
              f.dist[i*n+k]>units[k].reach+.51 || geo.cover[i*n+k]===Infinity ||
              f.dist[j*n+k]<=units[k].reach+u.reach+.51) continue;
          f.reaction[k]=0;
          const p=probability(f,k,i,melee,false);
          if (draw(sample,key+64+k*8)<p)
            hurt(f,k,i,traits[k].damage,key+64+k*8,true,traits[k].physical,false,p);
          if (!f.hp[i]) return;
        }
      }
      const jump=t.blink && type===melee && draw(sample,8200+i)<.55?30:0;
      move(f,i,j,(t.stand??u.speed)*(type===close?1.65:1)+jump);
      if (type===close) return;
    }
    const p=probability(f,i,j,type,crowded);
    if (type===disable) {
      f.focus[i]=1;
      if (draw(sample,key)<p) stop(f,j,i);
      return;
    }
    if (type===area || type===cast) {
      const amount=(afterAid?Math.min(t.magic,5+2*t.tier):t.magic)*(.5+draw(sample,key+6));
      const save=type===area || t.saveCast;
      const hit=draw(sample,key)<p;
      if (save) {
        const fraction=hit?1:type===area? .5:0;
        const dodge=type===area && traits[j].evasion? .5:0;
        hurt(f,i,j,amount*Math.max(0,fraction-dodge),key,false,false,true,p);
      } else if (hit) hurt(f,i,j,amount,key,true,false,true,p);
      if (type===area) for (let k=0;k<n;k++) if (k!==j && side[k]===side[j] && (f.hp[k]>0 || deathSaves && f.stop[k]>=0) &&
          f.dist[j*n+k]<=15.51 && geo.cover[i*n+k]!==Infinity) {
        const chance=probability(f,i,k,type,crowded);
        const mass=(draw(sample,key+64+k*8)<chance? .82:.41)-(traits[k].evasion? .41:0);
        hurt(f,i,k,amount*mass,key+64+k*8,false,false,true,chance);
      }
      return;
    }
    const finish=!f.hp[j];
    for (let hit=0;hit<t.attacks && (f.hp[j]>0 || finish && f.stop[j]>=0);hit++) {
      const at=key+hit*8;
      if (draw(sample,at)>=p) continue;
      const amount=t.damage*(.55+.9*draw(sample,at+6));
      const loss=hurt(f,i,j,amount,at,true,t.physical,type===shot,p);
      if (loss && t.stun && !hit && draw(sample,at+5)<.42) stop(f,j);
    }
  }

  function outcome(f) {
    if (vip>=0 && f.hp[vip]<=0) return side[vip];
    if (escaped) return -side[vip];
    if (!f.them || !f.us) return Number(!!f.us)-Number(!!f.them);
    if (last>end) return 0;
    if (mission.kind==='protect') return -side[vip];
    if (mission.kind==='escape') return side[vip];
    // Only existing occupants with no further initiative to move are
    // certain to stay on the point. The full planner values approaching it.
    let owner=0;
    for (let i=0;i<n;i++) if (geo.inside[i] && f.hp[i]>0 && (i===0 || units[i].wait>=turnsLeft)) {
      if (owner && owner!==side[i]) return 0;
      owner=side[i];
    }
    return mission.remaining===1?-owner:0;
  }
  let escaped;
  function visit(f,from,used,mass,level) {
    for (let step=from;step<=end && f.us && f.them && !escaped && (vip<0 || f.hp[vip]>0);step++) {
      const i=step%n;
      if (step===n) f.cycle=f.value;
      const lap=Math.floor((step-1)/n);
      discount=discounts[lap];
      if (f.hp[i]<=0) {
        save(f,i,step);
        if (f.hp[i]<=0) continue;
      }
      if (!i) avoid=veil=false;
      f.shield[i]=0;
      f.reaction[i]=1;
      if (f.stop[i]) {f.stop[i]=0;f.reaction[i]=0;continue;}
      if (step===n && ambush && f.focus[0] && ambush.rows.every(({j})=>
          f.hp[j]>0 && geo.cover[j]!==Infinity && Math.abs(f.dist[j]-geo.d[j])<.01)) {
        initial(f,ambush,6000);
        continue;
      }
      const crowded=pressed(f,i);
      choose(f,i,crowded);
      if (!primary) continue;
      const pick=primary,b=side[i]>0?1:2;
      if (first && !level && !lap && b===1) {
        const reply=i*actions.length*n+pick;
        stats.replies[reply]=(stats.replies[reply]??0)+1;
        first=false;
      }
      // At most one opposing fork and one supporting fork. Subsequent
      // actors see the resulting wounds, deaths and reaction availability.
      if (lap===0 && level<forks && !(used&b) && otherMass>0 && (b===1 || forks>1)) {
        const alt=secondary,part=otherMass,guard=avoid,hidden=veil;
        used|=b;
        const child=frames[level+1];
        copy(child,f);
        apply(child,i,alt,crowded,step);
        stats.forks++;
        visit(child,step+1,used,mass*part,level+1);
        mass*=1-part;
        discount=discounts[lap];
        avoid=guard;veil=hidden;
      }
      apply(f,i,pick,crowded,step);
      stats.steps++;
    }
    const terminal=outcome(f);
    const result=f.value+terminal*26;
    stats.total+=mass*result;
    stats.cycle+=mass*(f.cycle??result);
    stats.second+=mass*result*result;
    stats.selfDown+=mass*Number(f.hp[0]<=0);
    stats.enemyDown+=mass*(base.them-f.them);
    stats.allyDown+=mass*(base.us-f.us);
    stats.disrupt+=mass*f.disrupt;
    stats.defense+=mass*f.defense;
    stats.finish+=mass*terminal;
    stats.leaves++;
  }

  function simulate(plan,id,acc) {
    const net=acc.total,cycle=acc.cycle;
    stats=acc;sample=id;discount=1;first=true;
    geo=terrain(plan?.mover??state.self);
    const f=frames[0];
    copy(f,base);f.dist.set(geo.d);
    // Use the same latent capability for a given unit across competing
    // plans and all response branches. One forecast heal per provider.
    for (let i=0;i<n;i++) if (f.aid[i] && f.aid[i]<1)
      f.aid[i]=Number(draw(sample,9000+i)<f.aid[i]);
    avoid=!!plan?.wait;
    veil=!!plan?.veil;
    ambush=plan?.ambush;
    initial(f,plan);
    escaped=mission?.kind==='escape' && vip===0 && geo.inside[0] && f.hp[0]>0;
    stats.start+=f.value;
    visit(f,1,0,1,0);
    stats.returns[id]=.64*(stats.cycle-cycle)+.36*(stats.total-net);
    stats.samples++;
  }
  function summary(a) {
    const m=a.samples;
    const best=Object.keys(a.replies).sort((x,y)=>a.replies[y]-a.replies[x])[0];
    const j=Number(best)%n,slot=Math.floor(Number(best)/n);
    return {samples:m,depth,leaves:a.leaves,forks:a.forks,steps:a.steps,
      first:a.start/m,cycle:a.cycle/m,net:a.total/m,spread:Math.sqrt(Math.max(0,a.second/m-(a.total/m)**2)),
      enemyDown:a.enemyDown/m,allyDown:a.allyDown/m,selfDown:a.selfDown/m,
      concentration:a.disrupt/m,prevented:a.defense/m,terminal:a.finish/m,
      reply:best?{actor:units[Math.floor(slot/actions.length)].id,kind:actions[slot%actions.length],
        target:units[j].id,share:a.replies[best]/m}:null};
  }
  return {simulate,summary};
}

export const accumulator=max=>({samples:0,steps:0,forks:0,leaves:0,total:0,start:0,cycle:0,returns:new Float64Array(max),second:0,selfDown:0,
  enemyDown:0,allyDown:0,disrupt:0,defense:0,finish:0,replies:{}});
