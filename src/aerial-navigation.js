// Pure, read-only navigation. x/y and footprint are local grid cells;
// elevation/bodyHeight, wall bands, distance and budgets are native scene units.
// Callers must authorize geometry access BEFORE constructing this graph. A route
// never grants ownership, overrides collision backends, or writes a Token.

const EPS = 1e-7;
const finite = n => typeof n === 'number' && Number.isFinite(n);
const fail = message => { throw new Error(message); };
const distance = (nav,a,b) => Math.hypot((b.x-a.x)*nav.distance,(b.y-a.y)*nav.distance,b.elevation-a.elevation);
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function hull(points) {
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const lower=[],upper=[];
  for(const p of points){while(lower.length>1&&cross(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}
  for(const p of [...points].reverse()){while(upper.length>1&&cross(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}
  return lower.slice(0,-1).concat(upper.slice(0,-1));
}
export function compileAerialNavigation({bounds,distance:unit,walls=[],solids=[]}={}) {
  if(!bounds||![bounds.minX,bounds.minY,bounds.maxX,bounds.maxY,bounds.minElevation,bounds.maxElevation,unit].every(finite)
    ||unit<=0||bounds.maxX<=bounds.minX||bounds.maxY<=bounds.minY||bounds.maxElevation<=bounds.minElevation)
    fail('三维导航需要明确地图边界、上下高程和正格距');
  if(!Array.isArray(walls)||!Array.isArray(solids)||walls.length+solids.length>100000)fail('三维障碍物清单无效');
  const normalizedWalls=walls.map(w=>{
    if(!Array.isArray(w?.c)||w.c.length!==4||!w.c.every(finite)||w.c[0]===w.c[2]&&w.c[1]===w.c[3])fail('三维墙体坐标无效');
    // Unknown, absent or reversed bands are infinite, never permission to fly over.
    const known=finite(w.bottom)&&finite(w.top)&&w.top>w.bottom;
    return Object.freeze({c:Object.freeze([...w.c]),bottom:known?w.bottom:-Infinity,top:known?w.top:Infinity});
  });
  const normalizedSolids=solids.map(s=>{
    if(!s||![s.minX,s.minY,s.maxX,s.maxY,s.bottom,s.top].every(finite)||s.maxX<=s.minX||s.maxY<=s.minY||s.top<s.bottom)fail('三维实体障碍物范围无效');
    return Object.freeze({minX:s.minX,minY:s.minY,maxX:s.maxX,maxY:s.maxY,bottom:s.bottom,top:s.top});
  });
  return Object.freeze({bounds:Object.freeze({...bounds}),distance:unit,walls:Object.freeze(normalizedWalls),solids:Object.freeze(normalizedSolids)});
}
function validate(nav,start,end,options){
  if(!nav?.bounds||!start||!end||![start.x,start.y,start.elevation,start.width,start.height,start.bodyHeight,end.x,end.y,end.elevation].every(finite)
    ||start.width<=0||start.height<=0||start.bodyHeight<=0)fail('三维移动需要有效足迹与棋子规则高度');
  for(const key of ['width','height','bodyHeight'])if(end[key]!==undefined&&end[key]!==start[key])fail('三维移动不能同时改变体型');
  if(!['fly','levitate'].includes(options.action??'fly'))fail('三维导航动作无效');
  if(options.action==='levitate'&&options.externalForce!==true&&(Math.abs(start.x-end.x)>EPS||Math.abs(start.y-end.y)>EPS))fail('悬浮术本身不授予水平飞行；需要明确的外力移动');
  if(options.budget!==undefined&&options.budget!==Infinity&&(!finite(options.budget)||options.budget<0))fail('移动预算无效');
  if(options.canTraverse!==undefined&&typeof options.canTraverse!=='function')fail('原生路径校验器无效');
}
// Clip a moving origin against a convex expanded obstacle. Every inequality is
// f(origin) >= 0. Continuous clipping catches thin floors and diagonal corners.
function intersects(a,b,planes){
  let lo=0,hi=1;
  for(const [x,y,z,k] of planes){
    const p=x*a.x+y*a.y+z*a.elevation+k,q=x*b.x+y*b.y+z*b.elevation+k,d=q-p;
    if(Math.abs(d)<EPS){if(p<0)return false;continue;}
    const t=-p/d;
    if(d>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
    if(lo>hi)return false;
  }
  return hi>=0&&lo<=1;
}
// Index the original footprint-independent obstacles. Long walls go into an
// overflow list, and exceptionally large queries fall back to a bounded scan.
const indices = new WeakMap();
const cell = n => Math.floor(n / 8);
function cells(x0,y0,x1,y1,limit,visit) {
  const l=cell(x0),r=cell(x1),t=cell(y0),b=cell(y1);
  if (![l,r,t,b].every(Number.isSafeInteger) || (r-l+1)*(b-t+1)>limit) return false;
  for(let x=l;x<=r;x++) for(let y=t;y<=b;y++) visit(x+','+y);
  return true;
}
function obstacleIndex(nav) {
  const prior=indices.get(nav.walls);
  if(prior?.solids===nav.solids)return prior;
  const all=[...nav.solids,...nav.walls], bins=new Map(), overflow=[];
  for(const o of all) {
    const [x,y,u,v]=o.c ?? [o.minX,o.minY,o.maxX,o.maxY];
    if(all.length<32 || !cells(Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v),32,key=>{
      let bin=bins.get(key);
      if(!bin)bins.set(key,bin=[]);
      bin.push(o);
    }))overflow.push(o);
  }
  const index={all,bins,overflow,solids:nav.solids};
  if(Object.isFrozen(nav.walls)&&Object.isFrozen(nav.solids))indices.set(nav.walls,index);
  return index;
}
function obstaclePlanes(o, token){
  const vertical=[[0,0,1,token.bodyHeight-o.bottom-EPS],[0,0,-1,o.top-EPS]];
  if(!o.c)return [[1,0,0,token.width-o.minX-EPS],[-1,0,0,o.maxX-EPS],
    [0,1,0,token.height-o.minY-EPS],[0,-1,0,o.maxY-EPS],...vertical];
  const points=[];
  for(const [x,y] of [[o.c[0],o.c[1]],[o.c[2],o.c[3]]])
    for(const dx of [-token.width,0])for(const dy of [-token.height,0])points.push([x+dx,y+dy]);
  const polygon=hull(points),planes=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],dx=b[0]-a[0],dy=b[1]-a[1];
    planes.push([-dy,dx,0,dy*a[0]-dx*a[1]+EPS]);
  }
  if(finite(o.bottom))planes.push(vertical[0]);
  if(finite(o.top))planes.push(vertical[1]);
  return planes;
}
function checker(nav,start,options){
  const index=obstacleIndex(nav), bounds=nav.bounds;
  const footprint=[start.width,start.height,start.bodyHeight].join('/');
  if(index.footprint!==footprint) {
    index.footprint=footprint;
    index.planes=new WeakMap();
  }
  // Keep the expansion scratch local to this search even if another token
  // starts its own search while this iterator is suspended.
  const planes=index.planes, candidates=new Set();
  const pad=EPS*(2+1/Math.min(start.width,start.height));
  const maxObstacleTests=options.maxObstacleTests??2000000;
  if(!Number.isInteger(maxObstacleTests)||maxObstacleTests<1||maxObstacleTests>10000000)fail('三维碰撞查询上限无效');
  let obstacleTests=0;
  const inside=p=>p.x>=bounds.minX-EPS&&p.y>=bounds.minY-EPS&&p.x+start.width<=bounds.maxX+EPS&&p.y+start.height<=bounds.maxY+EPS
    &&p.elevation>=bounds.minElevation-EPS&&p.elevation+start.bodyHeight<=bounds.maxElevation+EPS;
  return (a,b)=>{
    if(!inside(a)||!inside(b))return false;
    let obstacles=index.all;
    if(index.bins.size){
      candidates.clear();
      if(cells(Math.min(a.x,b.x)-pad,Math.min(a.y,b.y)-pad,
        Math.max(a.x,b.x)+start.width+pad,Math.max(a.y,b.y)+start.height+pad,256,key=>{
          for(const o of index.bins.get(key)??[])candidates.add(o);
        })){
        for(const o of index.overflow)candidates.add(o);
        obstacles=candidates;
      }
    }
    for(const o of obstacles){
      if(++obstacleTests>maxObstacleTests)fail('三维碰撞查询达到上限；请缩短路径或减少障碍物');
      // A vertical move in a whole cell beside a railing can touch its
      // boundary without crossing the wall. Never relax a horizontal sweep,
      // an interior intersection, a floor, or the native collision veto.
      if(o.c && a.x===b.x && a.y===b.y){
        const [x,y,u,v]=o.c;
        if(Math.max(x,u)<=a.x || Math.min(x,u)>=a.x+start.width ||
           Math.max(y,v)<=a.y || Math.min(y,v)>=a.y+start.height)continue;
      }
      let p=planes.get(o);
      if(!p)planes.set(o,p=obstaclePlanes(o,start));
      if(intersects(a,b,p))return false;
    }
    options.check?.();
    if(options.canTraverse){try { if(options.canTraverse({...start,...a},{...start,...b})!==true)return false; }catch{return false;}}
    return true;
  };
}
function result(nav,start,path,options,visited=0){
  let cost=0,previous=start;
  for(const p of path){cost+=distance(nav,previous,p);previous=p;}
  return {path:path.map(p=>({x:p.x,y:p.y,elevation:p.elevation,action:options.action??'fly'})),distance:cost,cost,visited,metric:'euclidean-3d',action:options.action??'fly'};
}
export function planAerialSegment(nav,start,destination,options={}){
  validate(nav,start,destination,options);
  const can=checker(nav,start,options), snap=options.stopAtWall;
  // Only a live segment can pause. A* and synchronous previews still require
  // a literal true from the native checker. Never pass it a pending Promise.
  function test(point,shortening,done){
    if(!can(start,point))return done(false);
    if(!options.probeSegment)return done(true);
    const clear=options.probeSegment(start,point,shortening);
    return clear?.then ? clear.then(value=>done(value===true)) : done(clear===true);
  }
  function finish(point,truncated){
    if(distance(nav,start,point)>(options.budget??Infinity)+EPS)fail('三维路径超过移动预算');
    const route=result(nav,start,[point],options);
    if(truncated)route.truncated=true;
    return route;
  }
  // Same 12 pixel-snapped bisections as findNearestReachablePoint. Preserve
  // the last fully checked point even if the next query has to yield.
  function shorten(lo,hi,best,left){
    if(!left)return finish(best,true);
    const t=(lo+hi)/2, point=snap({...destination,x:start.x+(destination.x-start.x)*t,y:start.y+(destination.y-start.y)*t});
    return test(point,true,ok=>ok ? shorten(t,hi,point,left-1) : shorten(lo,t,best,left-1));
  }
  return test(destination,false,ok=>{
    if(ok)return finish(destination,false);
    if(!snap || start.elevation!==destination.elevation)fail('三维路径穿过障碍物或超出边界');
    const target=snap(destination);
    return test(target,true,clear=>clear ? finish(target,true) : shorten(0,1,start,12));
  });
}
export class Heap {
  data=[];
  push(v){const a=this.data;a.push(v);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p].f<=v.f)break;a[i]=a[p];i=p;}a[i]=v;}
  pop(){const a=this.data,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].f<a[c].f)c++;if(a[c].f>=last.f)break;a[i]=a[c];i=c;}a[i]=last;}return first;}
}
/** Bounded A* on a 3D lattice, with continuous full-footprint edge validation.
 * Lattice resolution can miss narrow routes; failure is conservative, not proof
 * of absolute impossibility. Native terrain/action accounting remains native. */
export function findAerialPath(...args) {
  const search = searchAerialPath(...args);
  let step;
  do { step = search.next(); } while (!step.done);
  return step.value;
}

export function* searchAerialPath(nav,start,destination,options={}){
  validate(nav,start,destination,options);
  const can=checker(nav,start,options),budget=options.budget??Infinity;
  const step=options.step??1,zStep=options.elevationStep??nav.distance,maxNodes=options.maxNodes??20000;
  if(!finite(step)||step<=0||!finite(zStep)||zStep<=0||!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>100000)fail('三维寻路采样或搜索上限无效');
  // For a fully disclosed map, search the indexed volumes first. Trying
  // native/Levels rays on all 26 neighbours can exhaust the native budget
  // before reaching even a nearby door. Check every chosen chord with the
  // real backend. An extra native obstruction falls back to the full search.
  if (options.planFirst && options.canTraverse) {
    const plan = yield* searchAerialPath(nav,start,destination,{...options,canTraverse:undefined,check:undefined});
    const path = [];
    let from = start;
    for (let i=0;i<plan.path.length;) {
      let j = Math.min(plan.path.length-1,i+12);
      while (j>=i) {
        yield;
        if (can(from,plan.path[j])) break;
        j--;
      }
      if (j<i) break;
      from = plan.path[j];
      path.push(from);
      if (j===plan.path.length-1) return result(nav,start,path,options,plan.visited);
      i=j+1;
    }
  }
  yield;
  if(distance(nav,start,destination)>budget+EPS)fail('三维路径超过移动预算');
  // The volume sweep includes both endpoints. Avoid two extra point rays
  // on a clear edge (some native backends reject zero-length rays).
  if(can(start,destination))return result(nav,start,[destination],options);
  if(!can(start,start)||!can(destination,destination))fail('三维路径端点不合法');
  if(options.action==='levitate'&&options.externalForce!==true)fail('悬浮的垂直路径受阻');
  const open=new Heap(),best=new Map(),parents=new Map(),points=new Map();
  const initial='0,0,0';best.set(initial,0);points.set(initial,start);
  open.push({key:initial,p:start,indices:[0,0,0],g:0,f:distance(nav,start,destination)});
  let visited=0;
  const enqueue=(key,p,indices,g,parent)=>{
    const h=key==='goal'?0:distance(nav,p,destination);
    if(g+h>budget+EPS||g>=(best.get(key)??Infinity)-EPS)return;
    best.set(key,g);parents.set(key,parent);points.set(key,p);open.push({key,p,indices,g,f:g+h});
  };
  while(open.data.length){
    const current=open.pop();if(current.g!==best.get(current.key))continue;
    if(current.key==='goal'){
      const path=[];let key='goal';while(key!==initial){path.push(points.get(key));key=parents.get(key);}path.reverse();
      return result(nav,start,path,options,visited);
    }
    if(++visited>maxNodes)fail('三维寻路达到搜索上限；请缩短路径或调整高度');
    yield;
    if(can(current.p,destination))enqueue('goal',destination,null,current.g+distance(nav,current.p,destination),current.key);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
      if(!x&&!y&&!z)continue;
      const indices=current.indices.map((n,i)=>n+[x,y,z][i]),key=indices.join(',');
      const p={x:start.x+indices[0]*step,y:start.y+indices[1]*step,elevation:start.elevation+indices[2]*zStep};
      const g=current.g+distance(nav,current.p,p);
      if(g>=(best.get(key)??Infinity)-EPS||g+distance(nav,p,destination)>budget+EPS)continue;
      yield;
      if(!can(current.p,p))continue;
      enqueue(key,p,indices,g,current.key);
    }
  }
  fail('在当前三维采样和移动预算内没有可通行路径');
}
