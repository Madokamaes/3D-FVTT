import { creatureType } from './combat-creature.js';
import { areaPoint, VOLUME_FLAG as ID } from './template-volume.js';
import { spellBody, spellVolume, solidInterval, panelRuns } from './spell-volume.js';
import { feet } from './basic-attack-rules.js';
import { applies,circleCrosses,circleProtects,selectedTypes } from './abilities/circle-geometry.js';

const eps=1e-7;

// The only client-selected dimension is a span in feet. Ten contiguous
// 10-by-10 panels make four rectangular arrangements, all of equal area.
export function wallShape(spell,span,grid) {
  const scale=feet(grid.units),max=Math.round(spell.shape.size*scale),force=spell.when.barrier==='force';
  span??=max;
  if (!Number.isInteger(span) || span<5 || span>max || span%5 || spell.when.panels && span!==max ||
      force && ![10,20,50,100].includes(span))
    throw Error('请选择合法的直墙长度或连续面板排布');
  return {...spell.shape,size:span/scale,span,...(force?{depth:1000/span/scale}:{})};
}

// SAT on the four horizontal axes of an upright rectangular wall and an
// axis-aligned occupied box, plus their common vertical axis. Intersect
// the entire swept box, even on a diagonal or over the end of the wall.
function bodyInterval(v,grid,a,b,rx,ry,h,plane=false) {
  const {size,distance}=grid,c=Math.cos(v.direction),s=Math.sin(v.direction);
  const x=a.x/size-v.origin[0],y=a.y/size-v.origin[2],z=(a.elevation+h/2)/distance-v.origin[1];
  const dx=(b.x-a.x)/size,dy=(b.y-a.y)/size,dz=(b.elevation-a.elevation)/distance;
  // A 1/4-inch force panel placed on a grid edge may touch both adjacent
  // cells. Test actual division of the occupied box, not skin contact.
  const w=plane?0:v.width/2,l=v.length/2,half=h/distance/2;
  rx/=2*distance;ry/=2*distance;
  let low=0,high=1;
  const clip=(start,delta,bound)=>{
    bound-=eps;
    if (Math.abs(delta)<1e-10) return Math.abs(start)<bound;
    const u=(-bound-start)/delta,t=(bound-start)/delta;
    low=Math.max(low,Math.min(u,t));high=Math.min(high,Math.max(u,t));
    return high>low;
  };
  const C=Math.abs(c),S=Math.abs(s);
  if (clip(z,dz,half+v.height/2) && clip(x,dx,rx+C*l+S*w) && clip(y,dy,ry+S*l+C*w) &&
      clip(c*x+s*y,c*dx+s*dy,l+C*rx+S*ry) && clip(c*y-s*x,c*dy-s*dx,w+S*rx+C*ry)) return [low,high];
}
export const dividesBody=(v,g,b)=>!!bodyInterval(v,g,b,b,b.width,b.depth,b.top-b.elevation,true);
export const intersectsBody=(v,g,b)=>!!bodyInterval(v,g,b,b,b.width,b.depth,b.top-b.elevation);

// The solid Forcecage is a hollow box. Two occupants can interact freely
// inside it. A path is forbidden only if it crosses the shell.
export function cageState(v,g,b) {
  const c=Math.cos(v.direction),s=Math.sin(v.direction);
  const x=b.x/g.size-v.origin[0],y=b.y/g.size-v.origin[2];
  const rx=(b.width??0)/g.distance/2,ry=(b.depth??0)/g.distance/2;
  const contained=Math.abs(c*x+s*y)+Math.abs(c)*rx+Math.abs(s)*ry<=v.length/2+eps &&
    Math.abs(c*y-s*x)+Math.abs(s)*rx+Math.abs(c)*ry<=v.width/2+eps &&
    b.elevation/g.distance>=v.origin[1]-v.height/2-eps && b.top/g.distance<=v.origin[1]+v.height/2+eps;
  return contained?'in':rx && intersectsBody(v,g,b)?'cut':'out';
}

function cageMove(ctx,doc,from,to,wall) {
  const {grid,v}=wall,body=spellBody(doc.object??ctx.canvas.tokens.get(doc.id),grid);
  const h=body.top-body.elevation;
  const center=p=>({...body,x:p.x+doc.width*grid.size/2,y:p.y+doc.height*grid.size/2,
    elevation:p.elevation??doc.elevation,top:(p.elevation??doc.elevation)+h});
  const a=center(from),b=center(to);
  const start=cageState(v,grid,a),end=cageState(v,grid,b);
  return {start,end,crossing:()=>!(start==='in' && end==='in') &&
    !!bodyInterval(v,grid,a,b,body.width,body.depth,h)};
}

const transits=new WeakMap();
export function cageExits(ctx,doc,destination,walls=barriers(ctx)) {
  const exits=[];
  for (const wall of walls) if (wall.kind==='cage') {
    const {start,end}=cageMove(ctx,doc,doc._source??doc,destination,wall);
    if (start==='cut' || end==='cut') throw Error('传送不可切入力场监牢的边界，请 GM 核对');
    if (start==='in' && end==='out') exits.push(wall);
  }
  return exits;
}
export function transitBarriers(ctx,doc,destination) {
  const walls=barriers(ctx),gates=cageExits(ctx,doc,destination,walls);
  for (const wall of walls) if (applies(wall,doc.actor)) {
    const center=centerOf(doc,wall.grid);
    if (circleCrosses(wall,center(doc._source??doc),center(destination),true)) gates.push(wall);
  }
  return gates;
}
export async function approvedTransit(doc,destination,exits,move) {
  if (transits.has(doc)) throw Error('已有一项传送正在结算');
  transits.set(doc,{...destination,casts:exits.map(w=>w.cast)});
  try { return await move(); } finally { transits.delete(doc); }
}

export function checkWall(plan,floor,dims) {
  const {volume:v,grid,spell,collision}=plan,angle=v.direction;
  const count=Math.max(1,Math.ceil(v.length*2)),elevation=plan.origin.elevation;
  const central={x:plan.origin.x,y:plan.origin.y,z:elevation+.01*grid.distance};
  for (let i=0;i<=count;i++) {
    const along=(i/count-.5)*v.length*grid.size;
    for (const k of [-.4999,.4999]) {
      const offset=k*v.width*grid.size;
      const x=central.x+along*Math.cos(angle)-offset*Math.sin(angle);
      const y=central.y+along*Math.sin(angle)+offset*Math.cos(angle);
      if (x<dims.sceneX || y<dims.sceneY || x>=dims.sceneX+dims.sceneWidth || y>=dims.sceneY+dims.sceneHeight)
        throw Error('直墙超出场景边界，请按 F 缩短或调整方向');
      if (spell.when.surface) {
        const z=floor?floor({x,y,elevation}):elevation;
        if (!Number.isFinite(z) || Math.abs(z-elevation)>.02*grid.distance)
          throw Error('直墙需要连续同高的地面或平台');
      }
      const top=elevation+(v.height-.01)*grid.distance;
      if (collision(central,{x,y,z:central.z}) || collision({x,y,z:central.z},{x,y,z:top}))
        throw Error('直墙与场景墙、门或楼板相交，请调整位置');
    }
  }
}

export function planeOf(doc) {
  const s=doc.flags[ID].volume.shape;
  return [doc.x,doc.y,doc.elevation,doc.direction,doc.distance,doc.width,s.kind,s.width,s.depth,s.height,
    s.centered,s.directed,s.vortex].join('/');
}
export function barriers(ctx,sight=false) {
  const combat=ctx?.game?.combat,scene=ctx?.canvas?.scene,out=[];
  if (!combat?.started || !scene || !combat.flags?.[ID]?.areas || ctx.game.settings?.get?.(ID,'spatialSpells')==='off') return out;
  for (const [cast,r] of Object.entries(combat.flags[ID].areas)) {
    if ((!r.barrier && !r.cage && !r.vortex && !r.shell && !r.globe && !r.wind && !r.gale && !r.anti &&
        !r.long && !(sight && r.opaque)) ||
        r.scene!==scene.id || !r.focus && !r.cage && !r.smoke && r.barrier!=='prism' &&
          !['antipathysympathy','symbol','magic-circle'].includes(r.long?.id)) continue;
    const doc=scene.templates.get(r.template),tag=doc?.flags?.[ID]?.volume;
    const point=areaPoint(doc,scene.grid);
    // Player-authored templates and orphaned metadata have no authority.
    if (!point || doc.hidden || tag.cast!==cast || tag.combat!==combat.id || r.barrier && tag.shape.kind!=='line' ||
        r.plane!==planeOf(doc)) continue;
    const v=spellVolume(tag.shape,point,scene.grid);
    if (!v || r.vortex && !v.startRadius) continue;
    if (r.long?.id==='magic-circle' && (v.kind!=='cylinder' || !selectedTypes(r.long.types) ||
        !['ward','prison'].includes(r.long.variant) || Math.abs(v.radius*scene.grid.distance*feet(scene.grid.units)-10)>eps ||
        Math.abs(v.length*scene.grid.distance*feet(scene.grid.units)-20)>eps)) continue;
    if (r.barrier==='prism' && (!Number.isInteger(r.broken) || r.broken<0 || r.broken>=7)) continue;
    const kind=r.cage?'cage':r.vortex?'vortex':r.shell?'shell':r.globe?'globe':r.wind?'windAura':r.gale?'gale':
      r.anti?'antimagic':r.long?.id==='tsunami'?'wave':r.long?.id??r.barrier??'opaque';
    for (const part of tag.shape.panels?panelRuns(v,r.panels):[v])
      out.push({v:part,kind,cast,ref:r,source:r.source,grid:scene.grid});
  }
  const fields=out.filter(w=>w.kind==='antimagic');
  if (fields.length) for (const w of out) if (w.kind!=='prism' && w.kind!=='antimagic') w.fields=fields;
  return out;
}

function crosses({v,grid:g,fields},a,b) {
  const start=[a.x/g.size,a.z/g.distance,a.y/g.size];
  const delta=[(b.x-a.x)/g.size,(b.z-a.z)/g.distance,(b.y-a.y)/g.size];
  const hit=solidInterval(v,start,delta,0,1);
  return hit && hit[1]-hit[0]>eps && (!fields || uncovered(fields,start,delta,hit).length>0);
}

// Subtract the union of the null fields from the precise ray interval.
function uncovered(fields,start,delta,interval) {
  let runs=[interval];
  for (const field of fields) {
    const gap=solidInterval(field.v,start,delta,0,1);
    if (!gap) continue;
    runs=runs.flatMap(([a,b])=>[[a,Math.min(b,gap[0])],[Math.max(a,gap[1]),b]]).filter(([a,b])=>b-a>eps);
  }
  return runs;
}

function activeContact(wall,a,b,body) {
  const {grid:g,v,fields}=wall,h=body.top-body.elevation;
  const hit=bodyInterval(v,g,a,b,body.width,body.depth,h,wall.kind==='force');
  if (!hit || !fields) return !!hit;
  const start=[a.x/g.size,(a.elevation+h/2)/g.distance,a.y/g.size];
  const d=[(b.x-a.x)/g.size,(b.elevation-a.elevation)/g.distance,(b.y-a.y)/g.size];
  return uncovered(fields,start,d,hit).length>0;
}

export function forceCollision(ctx,base) {
  const walls=barriers(ctx).filter(r=>['force','cage','stone','ice'].includes(r.kind));
  const outside=(w,p)=>cageState(w.v,w.grid,{...p,elevation:p.z,top:p.z})==='out';
  return walls.length ? (a,b)=>walls.some(w=>crosses(w,a,b) && (w.kind!=='cage' || outside(w,a) || outside(w,b))) || base(a,b) : base;
}
export function magicCollision(ctx,base,spell) {
  if (spell.item?.type!=='spell' || spell.when?.prism) return base;
  const walls=barriers(ctx).filter(w=>w.kind==='prism' && w.ref.broken<=5);
  return walls.length?(a,b)=>walls.some(w=>crosses(w,a,b)) || base(a,b):base;
}
const middle=p=>({x:p.x,y:p.y,z:(p.elevation+p.top)/2});
function inside({grid:g,v},p) {
  return Math.hypot(p.x/g.size-v.origin[0],p.y/g.size-v.origin[2],p.z/g.distance-v.origin[1])<=v.radius+eps;
}
// An upcast low-level spell retains its original level for a globe. A
// sustained spell keeps the list of globes outside which it was cast.
export function excludingGlobes(ctx,source,spell,keys) {
  if (spell.item?.type!=='spell' || !(spell.cost?.base<9)) return [];
  return barriers(ctx).filter(w=>w.kind==='globe' && w.ref.level>spell.cost.base &&
    (keys?keys.includes(w.cast):!inside(w,middle(spellBody(source,w.grid)))));
}
export const globeBlocks=(plan,body)=>plan.globes?.some(w=>inside(w,middle(body)) && !spellSuppressed(w.fields,body));
export const antimagicFields=ctx=>barriers(ctx).filter(w=>w.kind==='antimagic');
export const spellSuppressed=(fields,body)=>fields?.some(w=>inside(w,middle(body)));
export function circleImmunity(ctx,source,target,status) {
  if (!['charmed','frightened','possessed'].includes(status) || !source || !target ||
      !ctx.game?.combat?.flags?.[ID]?.areas) return false;
  return barriers(ctx).some(w=>applies(w,source.document.actor) &&
    circleProtects(w,middle(spellBody(source,w.grid)),middle(spellBody(target,w.grid))));
}
export function transitSuppressed(ctx,doc,dest) {
  return antimagicFields(ctx).some(w=>{
    const center=centerOf(doc,w.grid);
    return inside(w,center(doc._source??doc)) || inside(w,center(dest));
  });
}
const affected=(doc,source)=>doc.id!==source && !['undead','construct'].includes(creatureType(doc.actor));
export const shellOccupied=(plan,token)=>affected(token.document,plan.source.id) &&
  inside({grid:plan.grid,v:plan.volume},middle(spellBody(token,plan.grid)));
const throughShell=(wall,a,b)=>!(inside(wall,a) && inside(wall,b)) && crosses(wall,a,b);
export function wallEffects(ctx,from,to,attacker,except) {
  let opaque=false,wind=false,cover=0,shell=false,water=false,turbulent=false,tempest=false;
  let prism=7,circle=false;
  for (const wall of barriers(ctx,true)) {
    if (except===wall.cast) continue;
    if (wall.kind==='magic-circle') {
      if (applies(wall,attacker?.actor) && circleProtects(wall,middle(from),middle(to))) circle=true;
      continue;
    }
    if (!crosses(wall,middle(from),middle(to))) continue;
    if (wall.kind==='shell' && attacker && affected(attacker,wall.source) && throughShell(wall,middle(from),middle(to))) shell=true;
    if (['fire','thorns','sand','opaque','light'].includes(wall.kind)) opaque=true;
    if (wall.kind==='water') water=true;
    if (wall.ref.tempest) tempest=true;
    if (wall.kind==='prism') {
      prism=Math.min(prism,wall.ref.broken);
      opaque=true;
    }
    if (wall.kind==='gale' || wall.kind==='windAura' && !(inside(wall,middle(from)) && inside(wall,middle(to)))) turbulent=true;
    if (wall.kind==='blades' || wall.kind==='wind') {
      // A target is behind the wall only if the sight line crosses its
      // centre plane. The barrier cannot protect against its own damage.
      const {v,grid}=wall,c=Math.cos(v.direction),s=Math.sin(v.direction);
      const side=p=>(p.y/grid.size-v.origin[2])*c-(p.x/grid.size-v.origin[0])*s;
      if (side(from)*side(to)>=-eps) continue;
      if (wall.kind==='blades') cover=5;
      else wind=true;
    }
  }
  return {opaque,wind,cover,shell,water,turbulent,tempest,prism,circle};
}

function centerOf(doc,g) {
  const h=(doc.object?.losHeight-doc.elevation)/2;
  if (!Number.isFinite(h)) throw Error('无法核对防活物护罩高度');
  return p=>({x:p.x+doc.width*g.size/2,y:p.y+doc.height*g.size/2,z:(p.elevation??doc.elevation)+h});
}
export function shellSweeps(ctx,cast,doc,movement) {
  const wall=barriers(ctx).find(w=>w.cast===cast && w.kind==='shell');
  if (!wall) throw Error('无法核对防活物护罩');
  const {grid}=wall,center=centerOf(doc,grid);
  const bodies=ctx.canvas.tokens.placeables.filter(t=>!t.isPreview && t.document.actor &&
    t.document.parent===doc.parent && affected(t.document,doc.id)).map(t=>middle(spellBody(t,grid)));
  let start=center(movement.origin);
  for (const to of movement.passed.waypoints) {
    if (to.intermediate) continue;
    const end=center(to);
    for (const p of bodies) {
      const local={...wall,v:{...wall.v,origin:[p.x/grid.size,p.z/grid.distance,p.y/grid.size]}};
      if (movement.teleport || to.teleport || to.action==='teleport') {
        if (inside(local,start)!==inside(local,end)) return true;
      } else if (throughShell(local,start,end)) return true;
    }
    start=end;
  }
  return false;
}

// Confirmed flat water only. Reach is measured horizontally from the rim
// at the creature's highest submerged point, not from the centre of a cube.
export function vortexReach(v,grid,body) {
  const top=v.origin[1],bottom=body.elevation/grid.distance,high=body.top/grid.distance;
  if (bottom>top+eps || high<=top-v.length+eps) return;
  const radius=v.startRadius+(v.radius-v.startRadius)*Math.max(0,top-high)/v.length;
  const dx=v.origin[0]*grid.size-body.x,dy=v.origin[2]*grid.size-body.y;
  const distance=Math.hypot(dx,dy)/grid.size;
  if (distance<=radius+v.startRadius+eps) return {x:dx,y:dy,distance};
}

function swimBlocked(ctx,doc,from,to,{grid,v,cast,kind,fields}) {
  const combat=ctx.game.combat,current=combat.combatant;
  const log=current?.tokenId===doc.id && combat.flags[ID].attacks?.[current.id];
  const passed=log?.token===doc.id && log.round===combat.round && log.vortexRoll===cast && log.swam && !log.pending;
  const x=doc.width*grid.size/2,y=doc.height*grid.size/2;
  const elevation=from.elevation??doc.elevation,height=doc.object?.losHeight-doc.elevation;
  const body={x:from.x+x,y:from.y+y,elevation,top:elevation+height,width:doc.width*grid.distance,depth:doc.height*grid.distance};
  if (spellSuppressed(fields,body)) return false;
  if (kind==='wave') return intersectsBody(v,grid,body) && (!passed || (to.action??doc.movementAction)!=='swim');
  if (passed) return false;
  const start=vortexReach(v,grid,body);
  if (!start) return false;
  const end=Math.hypot(to.x+x-v.origin[0]*grid.size,to.y+y-v.origin[2]*grid.size)/grid.size;
  return end>start.distance+eps;
}

export function wallPathBlocked(ctx,doc,from,to,teleport=false,walls=barriers(ctx)) {
  for (const wall of walls) {
    if (wall.kind==='magic-circle') {
      if (!applies(wall,doc.actor) || to.action==='fvtt3d-force') continue;
      const transit=teleport || to.teleport || ['teleport','displace','blink'].includes(to.action);
      const center=centerOf(doc,wall.grid),pass=transits.get(doc);
      if (circleCrosses(wall,center(from),center(to),transit) &&
          !(transit && pass?.casts.includes(wall.cast) && pass.x===to.x && pass.y===to.y && pass.elevation===to.elevation))
        return true;
      continue;
    }
    if (wall.kind==='cage') {
      const {start,end,crossing}=cageMove(ctx,doc,from,to,wall);
      if (teleport || to.teleport || ['teleport','displace'].includes(to.action)) {
        const pass=transits.get(doc);
        if (start==='cut' || end==='cut' || start==='in' && end==='out' &&
            !(pass?.casts.includes(wall.cast) && pass.x===to.x && pass.y===to.y && pass.elevation===to.elevation)) return true;
      } else if (crossing()) return true;
      continue;
    }
    if (wall.kind==='shell' && affected(doc,wall.source) && !teleport && !to.teleport &&
        !['displace','teleport'].includes(to.action)) {
      const center=centerOf(doc,wall.grid);
      if (throughShell(wall,center(from),center(to))) return true;
      continue;
    }
    if (wall.kind==='vortex' || wall.kind==='wave') {
      const action=to.action??doc.movementAction;
      const conscious=wall.kind==='wave'?!['fvtt3d-force','teleport','displace'].includes(action):['swim','walk'].includes(action);
      if (!teleport && !to.teleport && conscious &&
          swimBlocked(ctx,doc,from,to,wall)) return true;
      continue;
    }
    const physical=wall.kind==='stone' || wall.kind==='ice' || wall.kind==='illusory-dragon';
    if (wall.kind!=='force' && !physical && !(wall.kind==='wind' && (to.action??doc.movementAction)==='fly' &&
      ['sm','tiny'].includes(doc.actor?.system?.traits?.size))) continue;
    const {grid,v}=wall,t=doc.object??ctx.canvas.tokens.get(doc.id),body=spellBody(t,grid);
    const center=p=>({x:p.x+doc.width*grid.size/2,y:p.y+doc.height*grid.size/2,elevation:p.elevation??doc.elevation});
    const a=center(from),b=center(to);
    if (teleport || to.teleport || ['teleport','displace'].includes(to.action)) {
      if ((wall.kind==='force' || physical) && activeContact(wall,b,b,body)) return true;
      continue;
    }
    if (physical && to.action==='fvtt3d-force' && bodyInterval(v,grid,a,a,body.width,body.depth,body.top-body.elevation))
      continue;
    if (activeContact(wall,a,b,body)) {
      if (wall.kind==='wind' && bodyInterval(v,grid,a,a,body.width,body.depth,body.top-body.elevation)) {
        const side=p=>(p.y/grid.size-v.origin[2])*Math.cos(v.direction)-(p.x/grid.size-v.origin[0])*Math.sin(v.direction);
        if (side(a)*side(b)>=-eps) continue;
      }
      return true;
    }
  }
  return false;
}

// Return intervals in [0,1] for extra movement on the actual segment.
// Thorns cost 3 extra feet, sand 2, the gust 1 only when moving closer.
// These surcharges are distinct from ordinary difficult terrain.
export const movementWalls=ctx=>barriers(ctx).filter(w=>['gust','thorns','sand','windAura','gale'].includes(w.kind));
export function wallCosts(walls,doc,from,to,action) {
  if (!walls.length || ['fvtt3d-force','fvtt3d-vault','teleport','displace'].includes(action) || to.teleport) return [];
  const cuts=[];
  for (const {kind,grid:g,v,source,fields} of walls) {
    if ((kind==='gust' || kind==='windAura') && doc.id===source) continue;
    const start=[from.x/g.size+doc.width/2,(from.elevation??0)/g.distance,from.y/g.size+doc.height/2];
    const d=[(to.x-from.x)/g.size,((to.elevation??0)-(from.elevation??0))/g.distance,(to.y-from.y)/g.size];
    const height=((doc.object?.losHeight??doc.elevation)-doc.elevation)/g.distance;
    const add=(hit,cost)=>{
      if (!hit || hit[1]-hit[0]<=eps) return;
      const p=[start[0],start[1]+height/2,start[2]];
      for (const [l,r] of fields?uncovered(fields,p,d,hit):[hit]) cuts.push([l,r,cost]);
    };
    if (kind==='windAura') {
      const t=to.terrain,ignored=doc.actor?.system.attributes.movement?.ignoredDifficultTerrain;
      if (to.difficultTerrain || t?.difficultTerrain || t?.difficult ||
          t?.difficultTerrain==null && t?.difficulty===2 || ignored===true ||
          ['magical','all',action].some(k=>ignored?.has?.(k) || ignored?.includes?.(k))) continue;
      add(solidInterval(v,[start[0],start[1]+height/2,start[2]],d,0,1),1);
      continue;
    }
    if (kind==='gale' && d[0]*Math.cos(v.direction)+d[2]*Math.sin(v.direction)>=-eps) continue;
    let hi=1;
    if (kind==='gust') {
      const square=d.reduce((n,x)=>n+x*x,0);
      if (!square) continue;
      hi=Math.min(1,d.reduce((n,x,i)=>n+x*(v.origin[i]-start[i]-(i===1?height/2:0)),0)/square);
      if (hi<=0) continue;
    }
    const swept={...v,height:v.height+height-2*eps,origin:[v.origin[0],v.origin[1]-height/2,v.origin[2]]};
    const hit=solidInterval(swept,start,d,0,hi);
    add(hit,kind==='gust' || kind==='gale'?1:kind==='sand'?2:3);
  }
  if (!cuts.length) return cuts;
  const stops=[...new Set([0,1,...cuts.flatMap(([l,r])=>[l,r])])].sort((x,y)=>x-y);
  return stops.slice(1).map((r,i)=>{
    const l=stops[i],active=new Set(cuts.filter(([u,v])=>u<=l && v>=r).map(c=>c[2]));
    return [l,r,[...active].reduce((n,k)=>n+k,0)];
  });
}

// Remember only confirmed movement. Repricing the whole history on each
// query would refund the surcharge when the wall or the gust disappears.
const spent=new WeakMap();
export function wallHistory(combat,doc) {
  const prev=spent.get(doc);
  return prev && prev.combat===combat && prev.round===combat.round && prev.turn===combat.turn &&
    doc.movementHistory?.length ? prev.cost : 0;
}
export function trackWallMove(ctx,doc,m) {
  const c=ctx.game.combat;
  if (!c?.started || !m?.id || m.teleport || doc.parent!==ctx.canvas.scene || c.combatant?.tokenId!==doc.id) return;
  const walls=movementWalls(ctx);
  if (!walls.length) return;
  const g=doc.parent.grid,prior=wallHistory(c,doc);
  const ids=prior ? spent.get(doc).ids : new Set();
  if (ids.has(m.id)) return;
  let from=m.origin,cost=0;
  for (const to of m.passed?.waypoints??[]) {
    if (to.intermediate) continue;
    const length=Math.hypot((to.x-from.x)*g.distance/g.size,(to.y-from.y)*g.distance/g.size,
      (to.elevation??0)-(from.elevation??0));
    for (const [l,r,n] of wallCosts(walls,doc,from,to,to.action)) cost+=length*(r-l)*n;
    from=to;
  }
  if (!(cost>0 && Number.isFinite(cost))) return;
  ids.add(m.id);
  spent.set(doc,{combat:c,round:c.round,turn:c.turn,cost:prior+cost,ids});
}
