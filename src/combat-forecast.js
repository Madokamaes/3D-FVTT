// Small, isolated combat forecasts. Each actor has a fixed, stratified
// sequence for each event across all alternatives in this decision.
// Comparing like samples reduces noise without consulting any game RNG.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function createForecast(state,active,team,odds,samples=24) {
  const {self,line}=state;
  const order=[...active,...team].sort((a,b)=>a.wait-b.wait).concat(self);
  const n=order.length, index=new Map(order.map((u,i)=>[u.id,i]));
  const start=order.map(u=>u.hp+u.temp);
  const health=new Float64Array(n),stopped=new Uint8Array(n);
  // Reward retaining a combatant's next action even at low HP.
  const value=order.map(u=>(14+u.power)*(u.focus?1.25:u.caster?1.12:1));
  const weight=order.map((u,i)=>value[i]/32*(u.enemy?1:-1));
  const matrix=new Map();
  function options(mover) {
    if (matrix.has(mover)) return matrix.get(mover);
    const side=order.map(u=>u===self?mover:u);
    const rows=side.map(a=>{
      const list=[];
      for (let j=0;j<n;j++) {
        const b=side[j];
        if (a.enemy===b.enemy) continue;
        const chance=odds(a,b,line);
        if (chance>0) list.push({j,chance});
      }
      return list;
    });
    matrix.set(mover,rows);
    return rows;
  }
  // Use a different permutation of equally spaced quantiles for each
  // actor and event. Every action and the no-action reference share them.
  let cursor=147;
  const uniform=()=>((cursor=(Math.imul(cursor,1664525)+1013904223)>>>0)/4294967296);
  const stream=()=>Array.from({length:n},()=>{
    const v=Array.from({length:samples},(_,i)=>(i+.5)/samples);
    for (let i=samples-1;i>0;i--) {
      const j=Math.floor(uniform()*(i+1));
      [v[i],v[j]]=[v[j],v[i]];
    }
    return v;
  });
  const strike=stream(),control=stream(),hit=[stream(),stream()],size=[stream(),stream()];
  function run(mover,changes) {
    const rows=options(mover);
    const events=[];
    for (const [id,r] of changes) {
      const i=index.get(id);
      if (i===undefined) continue;
      const drop=clamp(r.drop,0,1);
      // Effective damage already counts kills. Only the residual
      // conditional damage belongs to outcomes where the target lives.
      const residual=clamp((r.damage-drop*start[i])/Math.max(.0001,1-drop),0,start[i]-1);
      const hitChance=clamp(Math.max(r.chance??1,drop+(1-drop)*residual/Math.max(1,start[i]-1)),drop,1);
      events.push({i,drop,damage:residual*(1-drop)/Math.max(.0001,hitChance-drop),hitChance,heal:r.heal,deny:r.control});
    }
    let total=0,selfDown=0,enemyDown=0,allyDown=0;
    for (let s=0;s<samples;s++) {
      health.set(start);
      stopped.fill(0);
      for (const {i,drop,damage,hitChance,heal,deny} of events) {
        const p=strike[i][s];
        health[i]=p<drop?0:start[i]+heal-(p<hitChance?damage:0);
        stopped[i]=Number(control[i][s]<deny);
      }
      // One full initiative cycle, then a discounted exchange. Movement
      // and closing around cover are folded into odds, never committed.
      for (let lap=0;lap<2;lap++) {
        const discount=lap===0?1:.48;
        for (let i=0;i<n;i++) {
          if (health[i]<=0 || !lap && stopped[i]) continue;
          let best=0,pick;
          const force=order[i].power;
          for (const option of rows[i]) {
            const {j,chance}=option,h=health[j];
            if (h<=0) continue;
            const finish=clamp((force*1.5-h)/force,0,1);
            const gain=chance*(Math.min(h,force)+value[j]*finish)*
              (stopped[j] && !lap ? .64 : 1)*(j>i?1.12:1);
            if (gain>best) {best=gain;pick=option;}
          }
          if (!pick || hit[lap][i][s]>=pick.chance) continue;
          const j=pick.j,damage=Math.min(health[j],force*(.5+size[lap][i][s]));
          health[j]-=damage;
          // Score the future exchange only. The immediate hit has
          // already been priced using the exact attack distribution.
          total+=discount*weight[j]*(damage+(health[j]<=0?value[j]:0));
        }
        if (!lap && health[n-1]<=0) selfDown++;
      }
      for (let i=0;i<n;i++) if (health[i]<=0) {
        if (order[i].enemy) enemyDown++; else allyDown++;
      }
    }
    return {samples,exchange:total/samples,selfDown:selfDown/samples,
      enemyDown:enemyDown/samples,allyDown:allyDown/samples};
  }
  const reference=run(self,new Map());
  return (mover,changes)=>{
    const result=run(mover,changes);
    result.gain=result.exchange-reference.exchange;
    return result;
  };
}
