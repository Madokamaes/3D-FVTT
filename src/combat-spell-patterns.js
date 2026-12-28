import { projectedToken } from './combat-reach.js';
import { bodyCenter, spellBody, spellVolume, volumeContact } from './spell-volume.js';

// Geometry proposes a small set of patterns. Only safePlan may accept
// one, after checking the real walls, resources and every bystander.
function patterns(turn,spell,enemies,allies) {
  const grid=turn.scene.grid,shape=spell.shape;
  const body=t=>spellBody(t,grid);
  const foes=enemies.map(e=>body(e.token)),friends=allies.map(body),sets=new Map();
  const protectedCount=spell.sculpt || spell.careful || 0;
  function offer(aim,route,exposure=0) {
    const v=spellVolume(shape,aim,grid);
    if (!v) return;
    let ids='',count=0,bonus=0,others=0;
    for (let i=0;i<foes.length;i++) if (volumeContact(v,foes[i],grid)?.hit) {
      ids+='.'+i;
      count++;
      bonus+=Number(enemies[i].focus)+Number(enemies[i].next);
    }
    if (!count) return;
    for (let i=0;i<friends.length;i++) {
      if (allies[i]===turn.source && shape.self) continue;
      if (volumeContact(v,friends[i],grid)?.hit) others++;
    }
    const price=route?1+3*route.budget.cost/route.budget.speed+18*route.risks.length:0;
    const score=count*15+bonus-price-exposure-(others>protectedCount?22:others);
    const list=sets.get(ids)??[];
    if (list.length===2 && score<=list[1].score) return;
    list.push({aim,route,count,score});
    list.sort((a,b)=>b.score-a.score);
    sets.set(ids,list.slice(0,2));
  }
  const best=()=>Array.from(sets.values()).flat().sort((a,b)=>b.score-a.score);
  return {foes,friends,offer,best,grid};
}

// In a horizontal slice, coverage changes on a target's radius circle.
// Try intersections of two such boundaries, including the exclusion
// circles of allies. A small inset survives the integer template snap.
export function spherePatterns(turn,spell,enemies,allies) {
  const {foes,friends,offer,best,grid}=patterns(turn,spell,enemies,allies);
  const {size,range}=spell.shape,scale=grid.size/grid.distance;
  const caster=bodyCenter(spellBody(turn.source,grid));
  const pad=Math.max(1.1,.015*size*scale),radius=size*scale;
  const points=foes.concat(friends,[caster]);
  const visit=(x,y,z)=>{
    x=Math.round(x);y=Math.round(y);
    if (Math.hypot(x-caster.x,y-caster.y,(z-caster.elevation)*scale)<=(range+grid.distance)*scale)
      offer({x,y,elevation:z});
  };
  for (let i=0;i<foes.length;i++) {
    const a=foes[i];
    for (let j=i+1;j<points.length;j++) {
      const b=points[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      const reach=j===points.length-1;
      const r=radius-pad,s=reach?range*scale-pad:j<foes.length?r:radius+pad;
      if (d>r+s || d<=Math.abs(r-s) || d<1) continue;
      const t=(d*d+r*r-s*s)/(2*d*d),h=Math.sqrt(Math.max(0,r*r/d/d-t*t));
      const z=j<foes.length?(a.elevation+a.top+b.elevation+b.top)/4:(a.elevation+a.top)/2;
      for (const k of [h,-h]) visit(a.x+dx*t-dy*k,a.y+dy*t+dx*k,z);
    }
  }
  return best().filter(p=>p.score>0).slice(0,4).map(p=>p.aim);
}

// Sweep the firing angles of a ray or cone from legal movement stations.
// Cell centres and vertical intervals use the same solids as the GM tool.
export function* firingPatterns(turn,env,until) {
  const {areas,enemies,allies,field}=env;
  if (enemies.length<2 || !field || !areas.length) return;
  const shapes=new Map();
  for (const a of areas) {
    const {shape:s,damage,when}=a.ability.spell;
    if (!s.self || !s.directed || !damage || when.barrier || !['line','cone'].includes(s.kind) ||
        a.ability.covered>=enemies.length) continue;
    const key=[s.kind,s.width,s.size].join('/');
    if (!shapes.has(key)) shapes.set(key,[]);
    shapes.get(key).push(a);
  }
  if (!shapes.size || performance.now()>=until) return;
  const routes=env.routeFor?[null,...(yield* env.stations())]:[null];
  for (const rows of Array.from(shapes.values()).slice(0,3)) {
    const {spell}=rows[0].ability,{shape}=spell;
    const {foes,offer,best,grid}=patterns(turn,spell,enemies,allies);
    const perPixel=grid.distance/grid.size;
    for (const route of routes) {
      if (performance.now()>=until) return;
      yield;
      if (route && (route.risks.length || field.danger(field.project(route)))) continue;
      const token=route?projectedToken(turn.source,route.points.at(-1)):turn.source;
      const origin=bodyCenter(spellBody(token,grid));
      const exposure=route && field.spacing?field.spacing.exposure(route):0;
      for (const b of foes) {
        const dx=b.x-origin.x,dy=b.y-origin.y,d=Math.hypot(dx,dy)*perPixel;
        if (d>shape.size*1.14 || !d) continue;
        const angle=Math.atan2(dy,dx);
        const arc=shape.kind==='cone'?.45:Math.asin(Math.min(1,shape.width*.48/d));
        const pitch=Math.atan2((b.elevation+b.top)/2-origin.elevation,d)*180/Math.PI;
        for (const a of [angle,angle-arc,angle+arc]) {
          const direction=a*180/Math.PI;
          offer({...origin,direction,pitch},route,exposure);
          if (Math.abs(pitch)>3) offer({...origin,direction,pitch:0},route,exposure);
        }
      }
    }
    for (const {aim,route,count} of best().slice(0,6)) {
      if (performance.now()>=until) return;
      const source=route?projectedToken(turn.source,route.points.at(-1)):turn.source;
      for (const {ability,consider} of rows) {
        if (count<Math.max(2,ability.covered)) continue;
        yield;
        try { consider(aim,{...turn,source},route); }
        catch { /* A blocked ray does not imply that another origin fails. */ }
      }
    }
  }
}
