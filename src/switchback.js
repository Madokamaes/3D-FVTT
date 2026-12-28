// Coordinates are board cells at the centre of the footprint. Elevations are
// native feet. The centreline runs up +Z, across the landing, then back on -Z.
// s measures horizontal progress. It is derived from XY, never saved on a Token.
const EPS=1e-6;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Quantize the centre offset, not the final height. Even a half-cell
// Token on a 50px grid must be able to stand exactly at every slope break.
const offset=(size,grid)=>Math.ceil(size*grid/2-EPS)/grid;
const middle=(p,grid)=>[p.x+offset(p.width,grid),p.y+offset(p.height,grid)];
const fail=()=>{throw Error('楼梯需要沿梯道和平台通行，请检查入口、体型或高程');};

// An open staircase can bridge a second, walkable floor. Use the native
// elevation as part of the address, even on horizontal landings. Progress
// uses the major pixel axis of each chord, including on circular flights.
function compileFlight({id,path,lower,upper},nav){
  if(!Array.isArray(path)||path.length<3||path.length>96||lower===upper)fail();
  const nodes=[];
  let length=0;
  for(const point of path){
    if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))fail();
    const [x,z,h]=point,prev=nodes.at(-1);
    if(x<.5||z<.5||x>nav.columns-.5||z>nav.rows-.5||
      ![x,z].every(n=>Math.abs(n*nav.size-Math.round(n*nav.size))<EPS))fail();
    if(prev){
      const dx=Math.abs(x-prev.x),dz=Math.abs(z-prev.z),run=Math.max(dx,dz);
      if(run<.5||h<prev.h||h-prev.h>nav.distance*run+EPS)fail();
      length+=run;
    }
    nodes.push(Object.freeze({x,z,h,s:length}));
  }
  const floor=(id,p)=>nav.levels.find(l=>l.id===id)?.heights[Math.floor(p.z)]?.[Math.floor(p.x)];
  const low=nodes[0].h,high=nodes.at(-1).h;
  if(!(high>low)||floor(lower,nodes[0])!==low||floor(upper,nodes.at(-1))!==high||
    nodes[1].h===low||nodes.at(-2).h===high||length>512)fail();
  const cuts=Object.freeze(nodes.slice(1,-1).map(p=>p.s));
  return Object.freeze({id,lower,upper,low,high,nodes:Object.freeze(nodes),length,cuts,size:nav.size});
}

function runAt(d,s){
  const i=d.cuts.findIndex(c=>c>s+EPS);
  const j=i<0?d.nodes.length-2:i;
  return [d.nodes[j],d.nodes[j+1]];
}

function flightAt(d,x,z,p,below){
  if(!Number.isFinite(p.elevation)||p.elevation<=d.low||(!below&&p.elevation>=d.high))return;
  // Authored runs never descend. For landing, inspect the highest turn
  // first, with the same centreline and pixel tolerance as walking.
  for(let k=1;k<d.nodes.length;k++){
    const i=below?d.nodes.length-k:k;
    const a=d.nodes[i-1],b=d.nodes[i];
    if(p.elevation<a.h-EPS||(!below&&p.elevation>b.h+EPS))continue;
    const s=a.s+(Math.abs(b.x-a.x)>=Math.abs(b.z-a.z)?(x-a.x)*Math.sign(b.x-a.x):(z-a.z)*Math.sign(b.z-a.z));
    if(s<a.s-EPS||s>b.s+EPS||s<=EPS||s>=d.length-EPS)continue;
    const q=station(d,s);
    const tol=1/d.size+EPS;
    if(Math.abs(x-q.x)<tol&&Math.abs(z-q.z)<tol&&
       (below?q.elevation<=p.elevation+EPS:Math.abs(q.elevation-p.elevation)<EPS))return {d,s,...q};
  }
}

export function compileSwitchbacks(data,nav) {
  if(data===undefined)return;
  if(!Array.isArray(data)||data.length>32)fail();
  const ids=new Set();
  return Object.freeze(data.map(d=>{
    if(!d||typeof d.id!=='string'||!/^[\w-]{1,80}$/.test(d.id)||ids.has(d.id))fail();
    ids.add(d.id);
    if(d.path!==undefined)return compileFlight(d,nav);
    const {id,x,z,run,steps,lower,upper}=d;
    if(![x,z,run,steps].every(Number.isInteger)||run<2||steps<2||steps>128||x<2||z<1
      ||x+2>nav.columns||z+run+2>nav.rows||nav.size%2)fail();
    const floor=(level,col)=>{
      const l=nav.levels.find(f=>f.id===level);
      const h=l?.heights[z-1][col];
      if(!Number.isFinite(h)||l.heights[z-1][col-1]!==h)fail();
      for(let row=z;row<z+run+2;row++)for(let c=x-2;c<x+2;c++)if(l.heights[row][c]!==null)fail();
      return h;
    };
    const low=floor(lower,x-1),high=floor(upper,x+1);
    if(!(high>low)||data.some(q=>q!==d&&Math.abs(q.x-x)<4&&q.z<z+run+2&&q.z+q.run+2>z))fail();
    const turn=z+run+Math.round(nav.size*.8)/nav.size, start=z-.5;
    const bend=turn-start, length=2*bend+2;
    return Object.freeze({id,x,z,run,steps,lower,upper,low,high,start,turn,bend,length,size:nav.size,
      cuts:[.5,run+.5,bend,bend+2,length-run-.5,length-.5]});
  }));
}

export function station(d,s) {
  if(d.nodes){
    const [a,b]=runAt(d,s),t=(s-a.s)/(b.s-a.s);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,elevation:a.h+(b.h-a.h)*t,
      levelId:s<d.length/2?d.lower:d.upper};
  }
  const t=Math.min(s,d.length-s),side=s<=d.bend?-1:s>=d.bend+2?1:s-d.bend-1;
  const h=clamp((t-.5)/d.run,0,1)/2;
  // The upper return opens into the inner half of the carpet, clear
  // of the pier immediately north of the outside lane.
  const inset=s>d.bend+2?Math.max(0,.5-t):0;
  return {x:d.x+side-inset,z:Math.min(d.turn,d.start+t),elevation:d.low+(d.high-d.low)*(s<d.bend+1?h:1-h),
    levelId:s<d.bend+1?d.lower:d.upper};
}

export function stairAt(stairs,p,below=false) {
  if(!stairs?.length||!(p.width>0&&p.height>0&&p.width<=1&&p.height<=1))return;
  const [x,z]=middle(p,stairs[0].size);
  let best;
  for(const d of stairs){
    if(d.nodes){
      const result=flightAt(d,x,z,p,below);
      if(result && !below)return result;
      if(result && (!best || result.elevation>best.elevation))best=result;
      continue;
    }
    if(z<=d.start+EPS||z>d.turn+EPS||Math.abs(x-d.x)>1.5+EPS)continue;
    const side=x<d.x?-1:1;
    const t=z-d.start;
    const s=z>=d.turn-EPS ? d.bend+clamp(x-d.x+1,0,2) : side<0?t:d.length-t;
    if(z<d.turn-EPS&&Math.abs(x-d.x-side)>.5+EPS)continue;
    const result={d,s,...station(d,s)};
    if(!below)return result;
    if(result.elevation<=p.elevation+EPS && (!best || result.elevation>best.elevation))best=result;
  }
  return best;
}

// A crossing of a slope break must include the break itself. In particular
// two nearby points on opposite runs cannot be joined through the newel.
function along(d,a,b,body,action) {
  const cuts=d.cuts.filter(t=>t>Math.min(a,b)+EPS&&t<Math.max(a,b)-EPS);
  if(a>b)cuts.reverse();
  return [...cuts,b].map(s=>stairPoint(d,s,body,action));
}
export function stairPoint(d,s,p,action) {
  let {x,z,elevation,levelId}=station(d,s);
  if(d.nodes){x=Math.round(x*d.size)/d.size;z=Math.round(z*d.size)/d.size;}
  return {x:x-offset(p.width,d.size),y:z-offset(p.height,d.size),elevation,levelId,width:p.width,height:p.height,
    stairId:d.id,action:action==='crawl'?'crawl':'walk'};
}

// A short stride can round a diagonal to a tie on the wrong axis. Recover
// progress on the original chord before rounding either coordinate. Never
// project from a different storey or from outside the tread.
export function flightPixel(nav,p,body) {
  const d=nav?.stairs?.find(d=>d.id===p.stairId);
  if(!d?.nodes)return;
  const [x,z]=middle({x:(p.x-nav.x)/d.size,y:(p.y-nav.y)/d.size,
    width:body.width,height:body.height},d.size);
  for(let i=1;i<d.nodes.length;i++){
    const a=d.nodes[i-1],b=d.nodes[i];
    if(p.elevation<a.h-EPS||p.elevation>b.h+EPS)continue;
    const delta=b.h>a.h?(p.elevation-a.h)*(b.s-a.s)/(b.h-a.h):
      Math.abs(b.x-a.x)>=Math.abs(b.z-a.z)?(x-a.x)*Math.sign(b.x-a.x):(z-a.z)*Math.sign(b.z-a.z);
    if(delta<-EPS||delta>b.s-a.s+EPS)continue;
    const q=stairPoint(d,a.s+Math.round(delta*d.size)/d.size,body,p.action);
    const px=nav.x+Math.round(q.x*d.size),py=nav.y+Math.round(q.y*d.size);
    if(Math.abs(px-p.x)<=1.5+EPS&&Math.abs(py-p.y)<=1.5+EPS)
      return {...p,x:px,y:py,elevation:q.elevation,levelId:q.levelId};
  }
  fail();
}
export function stairSupport(nav,p,options) {
  const hit=stairAt(nav.stairs,p,options.below);
  if(!hit)return;
  if(p.levelId!=null&&p.levelId!==hit.levelId||(!options.placement&&
    !(Math.abs(p.elevation-hit.elevation)<EPS||options.below&&p.elevation>=hit.elevation)))fail();
  return {levelId:hit.levelId,elevation:hit.elevation,stairId:hit.d.id,cells:[[Math.floor(p.x),Math.floor(p.y)]]};
}

export function stairEdge(nav,a,b,action) {
  const first=stairAt(nav.stairs,a),last=stairAt(nav.stairs,b);
  if(!first&&!last)return;
  const d=(first??last).d;
  const progress=(p,hit)=>{
    if(hit){if(hit.d!==d)return fail();return hit.s;}
    const [x,z]=middle(p,d.size);
    if(d.nodes){
      for(const q of [d.nodes[0],d.nodes.at(-1)])
        if(Math.abs(x-q.x)<EPS&&Math.abs(z-q.z)<EPS&&Math.abs(p.elevation-q.h)<EPS)return q.s;
      fail();
    }
    if(Math.abs(z-d.start)>EPS||Math.abs(Math.abs(x-d.x)-1)>.5+EPS)fail();
    return x<d.x?0:d.length;
  };
  const s=progress(a,first),t=progress(b,last);
  if(d.cuts.some(u=>u>Math.min(s,t)+EPS&&u<Math.max(s,t)-EPS)
    ||Math.abs(station(d,s).elevation-a.elevation)>EPS)fail();
  const end=stairPoint(d,t,b,action);
  if(b.surfaceTarget&&Math.abs(b.elevation-end.elevation)>EPS)fail();
  return {...end,x:b.x,y:b.y};
}

// A held key follows the bend. A new key or reversal resolves against the
// current run, so letting go on the landing never stores a hidden direction.
export function stairStride(nav,from,to,held) {
  if(!nav.stairs?.length||from.width>1||from.height>1)return;
  const [x,z]=middle(from,nav.size),[u,v]=middle(to,nav.size),dx=u-x,dz=v-z;
  let hit=stairAt(nav.stairs,from);
  // Only mount from the floor side of a mouth, never by passing under it.
  // Stop at the exact centre first, so a turn is an actual native waypoint.
  if(!hit)for(const d of nav.stairs){
    if(!d.nodes)continue;
    const sign=from.elevation===d.low?1:from.elevation===d.high?-1:0;
    if(!sign)continue;
    const a=d.nodes.at(sign>0?0:-1),b=d.nodes.at(sign>0?1:-2);
    const r=Math.hypot(b.x-a.x,b.z-a.z),fx=(b.x-a.x)/r,fz=(b.z-a.z)/r,ahead=(x-a.x)*fx+(z-a.z)*fz;
    if(ahead>EPS||ahead+dx*fx+dz*fz<=EPS||Math.abs((x-a.x)*fz-(z-a.z)*fx)>.7)continue;
    if(Math.abs(x-a.x)+Math.abs(z-a.z)>EPS)
      return {...stairPoint(d,a.s,from,'walk'),surfaceTarget:true,stairHeading:sign};
    hit={d,s:a.s};
    break;
  }
  if(!hit&&dz>0)for(const d of nav.stairs){
    if(d.nodes)continue;
    const side=from.elevation===d.low?-1:from.elevation===d.high?1:0;
    if(!side||z>d.start+EPS||v<=d.start+EPS||Math.abs(x-d.x-side)>.85||Math.abs(u-d.x-side)>.98)continue;
    hit={d,s:side<0?0:d.length};break;
  }
  if(!hit)return;
  const {d,s}=hit;
  if(d.nodes){
    const dot=([a,b])=>((b.x-a.x)*dx+(b.z-a.z)*dz)/(b.s-a.s);
    const up=dot(runAt(d,s)),down=-dot(runAt(d,s-1/d.size));
    const sign=held===1||held===-1?held:up>0&&up>=down?1:down>0?-1:0;
    if(!sign)fail();
    const t=clamp(Math.round((s+sign*Math.max(Math.abs(dx),Math.abs(dz)))*d.size)/d.size,0,d.length);
    return {...stairPoint(d,t,from,'walk'),surfaceTarget:true,stairHeading:sign,stairExit:t===0||t===d.length};
  }
  const onTurn=s>=d.bend-EPS&&s<=d.bend+2+EPS;
  const sign=held || Math.sign(onTurn&&dx ? dx : (s<=d.bend+1?dz:-dz));
  if(!sign)fail();
  const amount=Math.max(Math.abs(dx),Math.abs(dz))-(s===0||s===d.length?d.start-z:0);
  const t=clamp(s+sign*amount,0,d.length);
  return {...stairPoint(d,t,from,'walk'),surfaceTarget:true,stairHeading:sign,stairExit:t===0||t===d.length};
}

function distance(nav,prev,route){
  let cost=0;
  for(const p of route){
    cost+=Math.hypot((p.x-prev.x)*nav.distance,(p.y-prev.y)*nav.distance,p.elevation-prev.elevation);
    prev=p;
  }
  return cost;
}

// Floor searches are separate from the analytic staircase. This lets the
// normal A* retain all footprint checks without inventing walkable shaft cells.
export function* routeSwitchback(nav,start,end,{action='walk',canTraverse=()=>true,straightOnly=false},floor,origin) {
  const a=stairAt(nav.stairs,start), b=stairAt(nav.stairs,end);
  const target=b?.levelId??end.levelId??(end.surfaceTarget?
    nav.levels.find(l=>l.heights[Math.floor(end.y)]?.[Math.floor(end.x)]===end.elevation)?.id:origin);
  if(!a&&!b&&target===origin){
    try{return yield* floor(start,end);}
    catch(error){
      if(straightOnly||!nav.stairs.some(d=>d.nodes&&d.upper===origin))throw error;
    }
  }
  if(!a&&!b&&straightOnly)fail();
  if(start.width>1||start.height>1||start.width!==end.width||start.height!==end.height)fail();
  if(a&&b&&a.d!==b.d){
    if(straightOnly)fail();
    let best,cost=Infinity;
    for(const level of [a.d.lower,a.d.upper]){
      if(level!==b.d.lower&&level!==b.d.upper)continue;
      const exit=stairPoint(a.d,level===a.d.lower?0:a.d.length,start,action);
      const entry=stairPoint(b.d,level===b.d.lower?0:b.d.length,end,action);
      delete entry.stairId;
      try{
        const opts={action,canTraverse};
        const first=yield* routeSwitchback(nav,start,exit,opts,floor,origin);
        const middle=yield* floor(exit,entry);
        const last=yield* routeSwitchback(nav,entry,end,opts,floor,level);
        const route=[...first,...middle,...last],n=distance(nav,start,route);
        if(n<cost){cost=n;best=route;}
      }catch{/* Try the other connected floor. */}
    }
    if(!best)fail();
    return best;
  }
  if(b&&end.surfaceTarget&&Math.abs(end.elevation-b.elevation)>EPS)fail();
  let best,score=Infinity;
  // Upper islands (for example two opposing galleries) can be disconnected
  // even when they share a nominal height. Join them through their common
  // lower floor, validating both flights as well as the walk between them.
  if(!straightOnly&&(!a||!b)&&nav.stairs.some(d=>d.nodes)){
    const down=nav.stairs.filter(d=>d.nodes&&(a?d===a.d:d.upper===origin));
    const up=nav.stairs.filter(d=>d.nodes&&(b?d===b.d:d.upper===target));
    const opts={action,canTraverse};
    for(const first of down)for(const last of up){
      if(first===last||first.lower!==last.lower)continue;
      const from=stairPoint(first,0,start,action),to=stairPoint(last,0,end,action);
      delete from.stairId;delete to.stairId;
      try{
        const left=yield* routeSwitchback({...nav,stairs:[first]},start,from,opts,floor,origin);
        const right=yield* routeSwitchback({...nav,stairs:[last]},to,end,opts,floor,last.lower);
        const middle=yield* floor(from,to);
        const route=[...left,...middle,...right],n=distance(nav,start,route);
        if(n<score){score=n;best=route;}
      }catch{/* A closed or inaccessible gallery may have another exit. */}
    }
    // The direct upper landing can still be much closer than descending
    // both flights. Keep the fallback cost and compare the direct route.
  }
  for(const d of nav.stairs){
    if(a&&d!==a.d||b&&d!==b.d)continue;
    const endpoint=l=>l===d.lower?0:l===d.upper?d.length:null;
    const s=a?.s??endpoint(origin),t=b?.s??endpoint(target);
    if(s==null||t==null)continue;
    try{
      const route=[];
      const nearer=(p,s)=>{
        const q=stairPoint(d,s,p,action);
        if(d.nodes)return q;
        const lane=d.x+(s===0?-1:1);
        if(Math.abs(p.y-q.y)<EPS&&Math.abs(p.x+offset(p.width,d.size)-lane)<=.5+EPS)q.x=p.x;
        return q;
      };
      const entry=nearer(start,s),exit=nearer(end,t);
      if(!a&&(Math.abs(entry.x-start.x)>EPS||Math.abs(entry.y-start.y)>EPS)){
        const {stairId,...approach}=entry;
        route.push(...yield* floor(start,approach));
      }
      const steps=along(d,s,t,start,action);
      const final=steps.at(-1);
      if(b){final.x=end.x;final.y=end.y;}
      else final.x=exit.x;
      let prev=route.at(-1)??start;
      for(const p of steps){
        if(Math.abs(p.x-prev.x)+Math.abs(p.y-prev.y)<EPS)continue;
        stairEdge(nav,prev,p,action);
        if(!canTraverse(prev,p))fail();
        route.push(p);prev=p;
      }
      if(!b&&(Math.abs(end.x-exit.x)>EPS||Math.abs(end.y-exit.y)>EPS))
        route.push(...yield* floor(exit,{...end,levelId:target}));
      const cost=distance(nav,start,route);
      if(cost<score){score=cost;best=route;}
    }catch{/* A blocked entrance cannot be used as a shortcut. */}
  }
  if(!best)fail();
  return best;
}
