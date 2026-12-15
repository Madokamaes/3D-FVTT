import { refreshStaticBounds } from "./static-bounds.js";
import { DoubleSide, MeshStandardMaterial } from "three";
import { Course } from "./land-walls.js";

const { PI, cos, sin }=Math;
const lime=[1.91,1.77,1.46], red=[.943,.439,.268], gray=[.96,1.02,1.034];
const shadow=[.029,.021,.016], amber=[.268,.126,.039], wood=[.095,.046,.021];


// The authored exporter writes 4 walls + lid per box and 3/4/3/4 vertices
// per hip. Check the seams before changing the pitch. The terrace, eaves and
// all wall corners stay at their surveyed heights, including roofs on slopes.
async function districtColors(root,signal) {
  const front=root.getObjectByName("HouseFronts")?.geometry?.attributes;
  if (front?.color && front.position.count%20===0) {
    const {color,position:p}=front;
    for (let i=0;i<p.count;i+=20) {
      const x=p.getX(i),z=p.getZ(i);
      const warm=sin(.138*x+.079*z)*.16+.119*sin(i*17);
      const v=.823+.134*sin(x*3.13+z*2.679);
      for (let k=i;k<i+20;k++) {
        const f=v*((k-i)%4<2 ? .81 : 1);
        color.setXYZ(k,Math.min(1,color.getX(k)*f*(1+warm)),color.getY(k)*f,Math.min(1,color.getZ(k)*f*(1-warm*.8)));
      }
    }
    color.needsUpdate=true;
    await new Promise(resolve=>setTimeout(resolve,0));
    signal?.throwIfAborted();
  }
  const g=root.getObjectByName("Terracotta")?.geometry;
  if (!g?.attributes.color) return;
  const {position:p,color}=g.attributes;
  const same=(a,b)=>p.getX(a)===p.getX(b) && p.getZ(a)===p.getZ(b) && p.getY(a)===p.getY(b);
  const ridge=[2,5,6,9,12,13];
  for (let i=0;i+13<p.count;) {
    if (!same(i,i+11)||!same(i+1,i+3)||!same(i+4,i+7)||!same(i+8,i+10)
      ||!same(i+2,i+6)||!same(i+2,i+12)||!same(i+5,i+9)||!same(i+5,i+13)) { i++; continue; }
    const x=p.getX(i),z=p.getZ(i),h=p.getY(i+2)-p.getY(i);
    const variation=sin(x*7.04+z*3.93), district=cos(x*.172-z*.098);
    if (h>.12 && h<3.8) {
      const y=p.getY(i)+h*(1.04+.29*variation+.11*district);
      for (const k of ridge) p.setY(i+k,y);
    }
    const v=.854+.16*variation;
    for (let j=i;j<i+14;j++) color.setXYZ(j,Math.min(1,color.getX(j)*v*(1+.19*district)),color.getY(j)*v,color.getZ(j)*v*(1-.27*district));
    i+=14;
  }
  p.needsUpdate=color.needsUpdate=true;
  await new Promise(resolve=>setTimeout(resolve,0));
  signal?.throwIfAborted();
  g.computeVertexNormals(); refreshStaticBounds(g);
}

// Reuse the peninsula's cutout atlas and crown wind shader. Two bent
// crossed cards per crown keep the established silhouettes at this distance.
function hillsideTree(b,x,y,z,h,seed) {
  const base=seed>0 ? .5 : 0, width=h*(.314+.083*sin(seed*31));
  const color=[.891,1.084,.738];
  for (const a of [seed,seed+PI/2]) {
    const at=(s,f)=>[x+width*s*cos(a)+.13*sin(PI*f),y-.32+h*f,z+width*s*sin(a)+.173*sin(PI*f)];
    for (const [v,t] of [[0,.58],[.58,1]]) {
      const row=f=>base+.498-f*.496;
      b.face([at(-1,v),at(1,v),at(1,t),at(-1,t)],color,
        [[.502,row(v)],[.998,row(v)],[.998,row(t)],[.502,row(t)]]);
    }
  }
}

// Structural piers, recessed spandrels and a sheltered merchant's loggia.
// Local coordinates use metres before baking the result to the coast's grid.
function hall({stone,tile,paint},x,z,y,w,d,h,bays,color) {
  const front=z+d/2, pitch=w/bays, radius=pitch*.396, spring=y+2.28;
  const band=spring+radius+.29;
  stone.box(x,-.24,z-.39,w,band+.24,d-.78,gray);
  stone.box(x,band,z,w,y+h-band,d,color);
  stone.box(x,-.24,front-.309,w,y+.26,.747,gray);
  paint.box(x,y,front-.758,w-.1,band-y,.035,shadow);
  for (let i=0;i<=bays;i++) {
    const u=x-w/2+i*pitch;
    stone.box(u,y,front-.311,pitch*.2,2.38,.885,lime);
    stone.box(u,spring-.15,front-.295,pitch*.279,.206,1.028,red);
    stone.box(u,y,front-.298,pitch*.253,.26,.973,lime);
    if (i===bays) break;
    const cx=u+pitch*.5;
    paint.box(cx,y,front-.67,1.83,2.04,.063,wood);
    for (let k=-3;k<=3;k++) paint.box(cx+.251*k,y+.08,front-.622,.036,1.89,.049,shadow);
    for (const v of [.35,1.68,2.025]) paint.box(cx,y+v,front-.597,1.92,.081,.057,shadow);
    stone.box(cx,y+.061,front-.287,2.387,.09,.869,gray);
    paint.box(cx,y+2.439,front-.66,1.37,.481,.106,amber);
    for (let k=-2;k<=2;k++) paint.box(cx+.256*k,y+2.422,front-.575,.062,.542,.082,wood);
    for (let j=0;j<10;j++) {
      const p=(k,r,v=0)=>[cx+r*cos(k*PI/10),spring+r*sin(k*PI/10),front+v];
      const a=p(j,radius), b=p(j+1,radius), c=p(j+1,radius+.21), e=p(j,radius+.21);
      stone.face([a,b,c,e],j%3?red:lime);
      stone.face([a,b,p(j+1,radius,-.78),p(j,radius,-.78)],gray);
      stone.face([c,e,[e[0],band,front],[c[0],band,front]],color);
    }
    for (const s of [-1,1]) {
      const mid=cx+s*pitch*.185, wy=band+.425;
      paint.box(mid,wy,front+.032,.605,1.335,.096,shadow);
      paint.box(mid,wy+.67,front+.1,.641,.062,.045,amber);
      paint.box(mid,wy,front+.1,.056,1.335,.047,wood);
      stone.box(mid,wy-.139,front+.084,.899,.14,.236,lime);
    }
  }
  for (const side of [-1,1]) {
    const u=x+side*(w/2+.019);
    for (let i=-1;i<=1;i++) {
      paint.box(u,band+.398,z+i*d*.262,.07,1.43,.838,shadow);
      paint.box(u,band+.933,z+i*d*.262,.098,.082,.884,amber);
      paint.box(u,y+1.06,z+i*d*.262,.065,1.612,.572,wood);
    }
  }
  for (const v of [band,band+.22,y+h-.264]) stone.box(x,v,z,w+.316,.165,d+.375,red);
  paint.box(x,y+h-.148,z,w+.746,.154,d+.705,wood);
  const a=w/2+.539,b=d/2+.518,t=y+h, ridge=Math.max(.06,a-b*.814), rise=b*.627;
  for (const s of [-1,1]) {
    const top=[x+ridge*s,t+rise,z];
    tile.face([[x+s*a,t,z-b],[x+s*a,t,z+b],top],[.54,.319,.198],[[0,0],[b,0],[b/2,rise*.63]]);
    tile.face([[x-a,t,z+s*b],[x+a,t,z+s*b],[x+ridge,t+rise,z],[x-ridge,t+rise,z]],[.57,.361,.252],
      [[0,0],[a,0],[(a+ridge)/2,b*.53],[(a-ridge)/2,b*.53]]);
  }
  stone.box(x+w*.249,t,z-b*.398,.684,rise+.628,.71,color);
  stone.box(x+w*.249,t+rise+.498,z-b*.398,.896,.208,.923,red);
}

export async function dressHillside(root,signal,city=false) {
  const wall=root.getObjectByName("RampartStone")?.material, tiles=root.getObjectByName("Terracotta")?.material;
  const leaves=root.getObjectByName("TreeCrowns")?.material;
  if (!wall || !tiles || !leaves) return;
  await districtColors(root,signal);
  if (city) return;
  await new Promise(resolve=>setTimeout(resolve,0));
  signal?.throwIfAborted();
  function material(base,name) {
    const m=base?base.clone():new MeshStandardMaterial({roughness:.92});
    m.color.setScalar(255/96); m.vertexColors=true; m.side=DoubleSide; m.name=name;
    return new Course(m,name==="TreeCrowns" ? 192 : name==="Hillside tiles" ? 96 : 6144);
  }
  const b={stone:material(wall,"Hillside limestone"),tile:material(tiles,"Hillside tiles"),paint:material(null,"Hillside joinery"),leaves:material(leaves,"TreeCrowns")};
  hall(b,16.27,-48.67,.7,13.06,7.12,7.19,4,lime);
  hall(b,42.1,-49.96,.56,10.26,8.22,8.47,3,[1.53,1.064,.742]);
  hall(b,43,-60.15,3.32,9.23,8.75,7.32,3,lime);
  hall(b,3.67,-47.72,.54,8.86,6.72,6.87,3,[1.704,1.259,.98]);
  for (const [x,y,z,h] of [[24.47,.25,-45.66,8.2],[25.28,.49,-47.67,6.2],[8.74,.12,-45.3,6.4],
    [35.46,.28,-46.55,8.1],[34.61,.66,-48.32,10.68],[35.8,1.22,-52.31,6.42],
    [36.59,3.18,-59.91,8.74],[16.14,1.97,-55.45,9],[49.22,.21,-46.38,6.59]]) {
    hillsideTree(b.leaves,x,y,z,h,sin(x)*3);
  }
  // Steps and a retaining wall carry the uphill frontage down to grade.
  for (let j=0;j<12;j++) b.stone.box(26.74,2.72,-59.52-j*.369,3.8,1.602+j*.219,.42,gray);
  for (const s of [-1,1]) {
    b.stone.box(26.74+s*2.913,3.36,-62.51,1.95,3.654,2.61,red);
    b.stone.box(26.74+s*2.913,6.96,-62.51,2.04,.218,2.72,lime);
    hillsideTree(b.leaves,26.74+s*2.64,4.03,-60.77,5.1+s*.64,s);
  }
  for (const batch of Object.values(b)) {
    const mesh=batch.finish(root);
    mesh.geometry.scale(1/1.524,1/1.524,1/1.524);
    mesh.geometry.translate(16,0,28);
    mesh.name=batch.material.name;
  }
}

// Scatter in the gaps between the authored lots. The hill has already been
// blended to the playable streets, so sample its final triangles directly.
export async function dressSkyline(root,signal) {
  const land=root.getObjectByName("PeninsulaGround").geometry, p=land.attributes.position;
  const color=land.attributes.color;
  const crowns=root.getObjectByName("TreeCrowns").material.clone();
  crowns.vertexColors=true; crowns.side=DoubleSide; crowns.color.setScalar(255/96);
  const leaves=new Course(crowns,32000);
  const masonry=new Course(new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.89}),34000);
  masonry.material.color.setScalar(255/96);
  masonry.material.name="Hillside silhouettes";
  let seed=1531;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const near=(x,z)=>Math.max(-36-x,x-108,-140-z,z);
  const key=(x,z)=>Math.floor(x/3)+1024*Math.floor(z/3);
  const occupied=new Set();
  const fronts=root.getObjectByName("HouseFronts").geometry.attributes.position;
  for(let i=0;i+19<fronts.count;i+=20) {
    let x=0,z=0,h=-Infinity;
    for(let j=i;j<i+20;j++){
      x+=fronts.getX(j)/20; z+=fronts.getZ(j)/20; h=Math.max(h,fronts.getY(j));
      occupied.add(key(fronts.getX(j),fronts.getZ(j)));
    }
    const d=near(x,z);
    occupied.add(key(x,z));
    if(d>6 && d<72 && z<0 && h-fronts.getY(i)>1.8) {
      // Project the fitted facade outline down to a stone retaining course.
      for(let k=i;k<i+16;k+=4){
        const foot=(j,delta)=>[fronts.getX(j),fronts.getY(j)+delta,fronts.getZ(j)];
        masonry.face([foot(k,-3.2),foot(k+1,-3.2),foot(k+1,0),foot(k,0)],[.32,.27,.21]);
      }
    }
    if(d<10 || d>225 || z>1 || rand()>.47)continue;
    const t=.46+rand()*1.14, u=x+rand()-.5, v=z+rand()-.5;
    masonry.box(u,h-.76,v,.46,t+1.1,.43,[.43,.26,.164]);
    masonry.box(u,h+t+.26,v,.64,.16,.59,[.19,.12,.083]);
    masonry.box(u,h+t+.42,v,.43,.12,.41,[.045,.036,.031]);
  }
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=p.getY(i);
    if(h<-.8 || near(x,z)<3 || z>4) continue;
    const green=.5+.24*sin(.087*x+.173*z)+.18*cos(.23*x-.062*z)+.08*sin(x*.63+z*.32);
    const shade=.88+.1*sin(x*.44+z*.23);
    color.setXYZ(i,color.getX(i)*shade*(.76-.44*green),
      color.getY(i)*shade*(.83-.16*green),color.getZ(i)*shade*(.78-.14*green));
  }
  color.needsUpdate=true;
  await new Promise(resolve=>setTimeout(resolve,0)); signal?.throwIfAborted();
  const idx=land.index, points=new Set();
  for(let i=0;i<idx.count;i+=3) {
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
    const x=p.getX(a),z=p.getZ(a),d=near(x,z);
    if(d>225 || z>8 || d<3)continue;
    const area=Math.abs((p.getX(b)-x)*(p.getZ(c)-z)-(p.getX(c)-x)*(p.getZ(b)-z))*.5;
    const density=.048+.027*sin(x*.13+z*.035)+.013*sin(z*.19-x*.1);
    const count=Math.min(10,Math.floor(rand()+area*density));
    for(let j=0;j<count;j++) {
      const q=Math.sqrt(rand()),w=q*rand(),sample=f=>f.call(p,a)*(1-q)+f.call(p,b)*(q-w)+f.call(p,c)*w;
      const u=sample(p.getX),v=sample(p.getZ),y=sample(p.getY);
      if(y<-.18 || v>1 || near(u,v)<6 || occupied.has(key(u,v)) || points.has(key(u,v)))continue;
      points.add(key(u,v));
      const h=3+rand()*5.8;
      if(rand()<.67) hillsideTree(leaves,u,y-.21,v,h,rand()*6-3);
      else {
        const green=[.029+rand()*.013,.049+rand()*.032,.023+rand()*.016];
        for(let k=0;k<6;k++){
          const pt=(i,t,r)=>[u+cos(i*PI/3)*r+.16*sin(t*4),y+t*h,v+sin(i*PI/3)*r];
          const layers=[[-.13,.26],[.12,.69],[.39,.89],[.67,.62],[.94,.32],[1.09,.025]];
          for(let l=0;l<5;l++){
            const [f,r]=layers[l],[g,s]=layers[l+1];
            const rgb=green.map(c=>c*(.68+.26*sin(17*k+l*73)+l*.118));
            masonry.face([pt(k,f,r),pt(k+1,f,r),pt(k+1,g,s),pt(k,g,s)],rgb);
          }
        }
      }
    }
  }
  // Read the crowns of the existing landmarks to anchor their lanterns
  // and masonry. The geometry shares the old coast transform and tide level.
  const metal=root.getObjectByName("Lead").geometry.attributes;
  const P=metal.position;
  for(const [x,z,r] of [[-14,-158,6.05],[-49,-67,3.26],[36,-295,10.82],[182,-142,3.26]]){
    let top=-Infinity;
    for(let i=0;i<P.count;i++) {
      if(Math.abs(P.getX(i)-x)<.38 && Math.abs(P.getZ(i)-z)<.38) top=Math.max(top,P.getY(i));
    }
    if(!Number.isFinite(top))continue;
    const spring=top-.67-r*.646;
    const stone=[.71,.57,.39],tile=[.135,.169,.156];
    for(let j=0;j<28;j++){
      const a=j*PI/14, u=cos(a),v=sin(a);
      const at=(t,k=1)=>[x+r*k*u*cos(t),spring+r*.646*sin(t),z+r*k*v*cos(t)];
      for(let k=0;k<6;k++) {
        const lo=k*PI/12,hi=lo+PI/12, A=at(lo,1.012),B=at(hi,1.012);
        masonry.face([A,B,[B[0]-.082*v,B[1]+.055,B[2]+.082*u],[A[0]-.082*v,A[1]+.055,A[2]+.082*u]],stone);
      }
      const q=x+u*r*.965,w=z+v*r*.965;
      masonry.box(q,spring-r*.337,w,r*.087,r*.33,r*.066,stone,-a);
      masonry.box(q,spring-.15,w,r*.107,.24,r*.285,tile,-a);
    }
    for(const sign of [-1,1]){
      const u=x+sign*r*1.27,v=z+r*1.18,base=spring-r*2.7;
      masonry.box(u,base,v,r*.41,r*2.17,r*.41,stone);
      masonry.box(u,base+r*1.94,v,r*.49,r*.108,r*.49,[.32,.19,.09]);
      for(let j=0;j<4;j++){
        const point=i=>[u+r*.38*cos(PI*.5*i+PI*.25),base+r*2.17,v+r*.38*sin(PI*.5*i+PI*.25)];
        masonry.face([point(j),point(j+1),[u,base+r*2.88,v]],tile);
      }
      for(let k=0;k<3;k++)masonry.box(u,base+r*(1.1+.34*k),v+r*.211,r*.17,r*.26,.064,shadow);
    }
  }
  // Staggered stone terraces, fitted to the actual triangulated hill surface.
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
    const h=p.getY(a), x=p.getX(a), z=p.getZ(a);
    if(h<1.9||z>0||near(x,z)<10||near(x,z)>140)continue;
    const u=p.getX(b),v=p.getZ(b),l=Math.hypot(u-x,v-z);
    if(l<2 || l>10 || Math.abs(h-p.getY(b))>.65 || h-p.getY(c)<.85 || rand()>.63)continue;
    const angle=Math.atan2(z-v,u-x);
    masonry.box((x+u)/2,h-1.65,(z+v)/2,l,2.15,.38,[.36,.31,.22],angle);
    masonry.box((x+u)/2,h+.5,(z+v)/2,l+.07,.19,.47,[.53,.43,.29],angle);
  }
  for(const b of [leaves,masonry])b.finish(root).name=b.material.name;
}
