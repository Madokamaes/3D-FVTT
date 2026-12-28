import { bodyCenter, spellBody } from './spell-volume.js';
import { pointDistance } from './continuous-range.js';
import { projectedToken } from './combat-reach.js';
import { unseen } from './basic-attack-rules.js';

export function guardianElement(turn,spell) {
  if (spell.elements.length===1) return spell.elements[0];
  const alignment=String(turn.actor.system.details?.alignment??'').trim().toLowerCase();
  if (/^(?:le|ne|ce)$|\bevil\b|邪恶/.test(alignment)) return 'necrotic';
  if (/^(?:lg|ng|cg|ln|tn|n|cn)$|\b(?:good|neutral)\b|善良|中立/.test(alignment)) return 'radiant';
}

// Rank a few affordable origins by possible coverage before doing any
// collision queries. An approximate count can never authorize a cast.
export function castingPositions(turn,spell,enemies,routes,rank,field) {
  const grid=turn.scene.grid, {shape}=spell;
  const centers=enemies.map(e=>bodyCenter(spellBody(e.token,grid)));
  const reach=shape.range+shape.size+grid.distance*.5;
  const choices=routes.map(route=>{
    const source=projectedToken(turn.source,route.points.at(-1));
    const from=bodyCenter(spellBody(source,grid));
    const distances=centers.map(p=>pointDistance(p,from,grid));
    const count=distances.filter(n=>n<=reach).length;
    let weight=count*15-route.risks.length*20-route.budget.cost/route.budget.speed*6;
    if (field && count) {
      const p=field.project(route);
      for (const e of field.foes) if (field.line(p,e).cover!==Infinity) weight+=5;
      if (field.spacing) weight-=field.spacing.exposure(route);
    }
    return {source,route,count,weight};
  });
  return choices.filter(r=>r.count).sort((a,b)=>b.weight-a.weight).slice(0,2+rank);
}

// Generate aims only. Coverage, height, cover and the list of recipients
// are always recomputed by planSpell using the same solid as the GM tool.
export function* areaAims(turn,spell,opponents,allies,rank,modern=false) {
  const {grid}=turn.scene, shape=spell.shape, scale=grid.distance/grid.size;
  const center=token=>bodyCenter(spellBody(token,grid)), caster=center(turn.source);
  if (spell.when.follow) {
    const warded=allies.filter(t=>t.id!==turn.source.id && !unseen(t.document.actor?.statuses)).map(t=>t.id);
    yield {warded,element:guardianElement(turn,spell)};
    return;
  }
  if (spell.wave) {
    for (const element of spell.elements) yield {element};
    return;
  }
  if (shape.self && !shape.directed) {yield {};return;}
  const points=(rank===1?opponents.slice(0,1):opponents).map(({token})=>{
    const body=spellBody(token,grid), p=bodyCenter(body);
    if (shape.ground || modern && spell.when.surface || shape.kind==='cylinder' && !shape.directed) p.elevation=body.elevation;
    return p;
  });
  const mean=group=>{
    const avg=k=>group.reduce((s,p)=>s+p[k],0)/group.length;
    return {x:avg('x'),y:avg('y'),elevation:avg('elevation')};
  };
  const seeds=[...points];
  if (rank>=2 && points.length>1) {
    seeds.unshift(mean(points));
    for (let i=0;i<points.length;i++) for (const q of points.slice(i+1))
      if (pointDistance(points[i],q,grid)<=shape.size*2) seeds.push(mean([points[i],q]));
  }
  if (shape.directed) {
    for (const p of seeds) {
      const dx=p.x-caster.x,dy=p.y-caster.y;
      const direction=Math.atan2(dy,dx)*180/Math.PI;
      const pitch=Math.atan2(p.elevation-caster.elevation,Math.hypot(dx,dy)*scale)*180/Math.PI;
      yield {...p,direction,pitch};
      if (rank>=3 && Math.abs(pitch)>2) yield {...p,direction,pitch:0};
    }
    if (rank>=3 && shape.kind==='cone') for (const p of points) {
      const dx=p.x-caster.x,dy=p.y-caster.y;
      const pitch=Math.atan2(p.elevation-caster.elevation,Math.hypot(dx,dy)*scale)*180/Math.PI;
      for (const angle of [-18,18]) yield {...p,direction:Math.atan2(dy,dx)*180/Math.PI+angle,pitch};
    }
    return;
  }
  // Shift the origin toward the far side of a victim to keep a nearby
  // ally out. Validate even a nominally safe offset against occupied boxes.
  const friends=rank>=3?allies.map(center):[];
  if (modern && spell.centers?.exact && spell.id==='meteor-swarm') {
    // Place four distinct centers on the far side of the threatened group.
    // combineAreas verifies each ray and unions recipients before scoring.
    for (const p of seeds) {
      const away=Math.atan2(p.y-caster.y,p.x-caster.x);
      for (const offset of [.85,.46,0]) {
        const centers=Array.from({length:4},(_,i)=>{
          const t=points[i%points.length];
          const r=offset*shape.size/scale, side=(i-1.5)*grid.size*.5;
          const x=offset?p.x:t.x,y=offset?p.y:t.y;
          return {x:x+r*Math.cos(away)-side*Math.sin(away),
            y:y+r*Math.sin(away)+side*Math.cos(away),elevation:p.elevation};
        });
        yield {...centers.pop(),centers};
      }
    }
    return;
  }
  for (const p of seeds) {
    yield p;
    const radius=shape.size*(shape.kind==='cube' ? .5 : 1);
    let near,nearest=radius+grid.distance;
    for (const f of friends) {
      const distance=Math.hypot(p.x-f.x,p.y-f.y)*scale;
      if (distance>0 && distance<nearest) {near=f;nearest=distance;}
    }
    if (near) {
      const factor=.85*radius/nearest;
      yield {...p,x:p.x+(p.x-near.x)*factor,y:p.y+(p.y-near.y)*factor};
    }
    // A sinkhole centred on a single target does not move it. Also try
    // the far rim, even when no ally needs to be excluded from the area.
    if (spell.attract && rank>=3 && points.includes(p)) {
      const dx=p.x-caster.x,dy=p.y-caster.y,d=Math.hypot(dx,dy);
      if (d>0) {
        const r=radius*.97/(d*scale);
        yield {...p,x:p.x+dx*r,y:p.y+dy*r};
      }
    }
  }
  if (rank>=4 && shape.kind==='cube') for (const p of points) yield {...p,direction:45};
}
