import * as T from 'three';
import {animate,fade,layer,smooth,tau} from './vfx-traces.js';

// Original pen drawings in a 20 × 20 square. Batch the segments into one
// camera-facing mesh, with round caps and the same soft edge at any zoom.
function oval(x=10,y=10,rx=7,ry=rx,n=24){
  const a=[];
  for(let i=0;i<=n;i++)a.push(x+rx*Math.cos(tau*i/n),y+ry*Math.sin(tau*i/n));
  return a;
}
const mirror=a=>a.map((x,i)=>i%2?x:20-x);
const halves=a=>[a,mirror(a)];
const rays=(n,r,outer)=>Array.from({length:n},(_,i)=>{
  const c=Math.cos(tau*i/n),s=Math.sin(tau*i/n);
  return [10+r*c,10+r*s,10+outer*c,10+outer*s];
});
const eye=[[1,10,5,6,10,5,15,6,19,10,15,14,10,15,5,14,1,10],oval(10,10,2.8)];
const leaf=[10,16,9,9,7,5,2,3,3,8,7,10,9,10];
const sword=[3,17,16,4,18,2,17,6,7,15,5,13],guard=[3,11,9,17];
const wave=[2,10,6,10,8,5,12,15,14,10,18,10];
const forms={
  anchor:[oval(10,4,2),[10,6,10,18],[6,8,14,8],...halves([6,12,2,12,4,16,10,18])],
  antidote:[[7,2,13,2],[8,2,8,8,3,15,4,18,16,18,17,15,12,8,12,2],[6,12,14,12],[10,13,10,16]],
  balance:[[10,2,10,18],[6,18,14,18],[3,5,17,5],...halves([5,5,1,13,9,13,5,5]),...halves([2,13,5,15,8,13])],
  bell:[[10,1,10,3],...halves([10,3,7,4,5,7,5,12,2,15,10,15]),[8,17,10,18,12,17]],
  bio:[oval(10,10,1.4),...Array.from({length:3},(_,i)=>{
    const a=i*tau/3,c=Math.cos(a),s=Math.sin(a);
    return [[-2,-8],[-4,-5],[-3,-3],[0,-2],[3,-3],[4,-5],[2,-8]].flatMap(([x,y])=>[10+c*x-s*y,10+s*x+c*y]);
  })],
  blade:[sword,guard],blades:[...halves(sword),...halves(guard)],
  eye,blind:[...eye,[2,2,18,18]],
  bolt:[[12,1,3,12,10,11,8,19,17,8,10,9,12,1]],
  book:[...halves([10,6,6,4,2,4,2,16,6,16,10,18,10,6]),...halves([5,8,7,9])],
  brain:[...halves([10,4,7,2,4,4,4,6,2,8,3,12,5,13,5,16,8,18,10,16,10,4]),...halves([3,7,6,7,7,9]),...halves([5,13,7,12])],
  brand:[[10,1,17,6,15,15,10,19,5,15,3,6,10,1],[7,8,10,13,13,8,7,8]],
  candle:[[6,18,6,10,14,10,14,18],[3,18,17,18],[10,2,8,6,10,8,12,6,10,2]],
  crown:[[2,5,7,9,10,2,13,9,18,5,16,16,4,16,2,5],[5,13,15,13]],
  crystal:[[2,7,6,3,14,3,18,7,10,18,2,7,18,7],[7,7,10,18,13,7,10,3,7,7]],
  cube:[[2,6,10,2,18,6,18,14,10,18,2,14,2,6,10,10,18,6],[10,10,10,18]],
  dove:[[1,9,5,8,9,11,5,3,10,4,14,9,19,6,16,12,11,15,5,16,1,18,4,12,1,9]],
  down:[[3,5,10,12,17,5],[4,12,10,18,16,12]],
  up:[[3,10,10,3,17,10],[4,17,10,11,16,17]],
  drop:[[10,1,15,8,16,12,14,16,10,18,6,16,4,12,5,8,10,1],[7,12,8,14,10,15]],
  envelope:[[2,4,18,4,18,16,2,16,2,4,10,11,18,4]],
  face:[oval(10,10,6,8),[7,8,8,8],[12,8,13,8],[8,14,12,14]],
  feather:[[2,18,14,6],[5,15,5,10,11,4,18,2,16,9,13,12,10,12,10,15,5,15]],
  fist:[[4,9,4,4,8,4,8,2,12,2,12,4,16,4,17,8,16,13,14,17,6,17,2,11,3,8,10,8,8,12],[8,4,8,7],[12,4,12,9]],
  flame:[[10,18,5,16,3,12,5,6,8,9,11,1,16,8,17,13,15,16,10,18,8,15,11,11,13,16]],
  foot:[oval(9,7,4,5),[6,10,6,16,8,18,12,17,12,13,11,11],[5,5,12,4]],
  heart:[[10,17,2,9,2,5,5,3,8,4,10,6,12,4,15,3,18,5,18,9,10,17]],
  horn:[[2,9,6,9,16,4,16,16,6,11,2,11,2,9],[6,12,8,17,10,16,8,12]],
  key:[oval(6,6,4),[9,9,17,17],[11,12,14,9],[15,15,18,12]],
  knot:[[2,6,10,14,14,18,18,14,6,2,2,6], [2,14,14,2,18,6,6,18,2,14]],
  lock:[[4,8,16,8,16,18,4,18,4,8],[6,8,6,5,8,2,12,2,14,5,14,8],[10,12,10,14]],
  mask:[[2,4,10,6,18,4,17,12,14,16,10,18,6,16,3,12,2,4],...halves([5,9,8,10]),[8,14,12,14]],
  moon:[[12,2,7,3,3,7,3,12,6,16,11,18,16,16,18,12,14,13,10,11,8,7,9,4,12,2]],
  paw:[oval(10,13,5.2,3.9),...halves(oval(3.4,8,1,1.6)),...halves(oval(7.4,4,1.16,1.86))],
  plus:[[10,3,10,17],[3,10,17,10]],
  resize:[[3,8,3,3,8,3],[12,17,17,17,17,12],[3,3,17,17]],
  rings:[oval(6.8,10,5.2),oval(13.2,10,5.2)],
  scroll:[[4,3,16,3,18,5,16,7,14,5,14,15,12,17,3,17,2,15,4,13,12,13],[4,3,5,7,5,13],[8,7,11,7],[8,10,10,10]],
  shield:[[2,5,10,2,18,5,16,13,10,18,4,13,2,5],[6,10,9,13,14,7]],
  shout:[[2,8,5,8,10,4,10,16,5,12,2,12,2,8],[13,7,15,10,13,13],[16,4,19,10,16,16]],
  skull:[[5,13,3,11,3,7,5,4,10,2,15,4,17,7,17,11,15,13,14,17,6,17,5,13],...halves(oval(7,9,1.15)),[9,15,9,17],[11,15,11,17]],
  smile:[oval(10,10,8),...halves([5,8,7,6,9,8]),[6,12,9,15,11,15,14,12]],
  speech:[[2,4,18,4,18,14,12,14,7,18,7,14,2,14,2,4],[6,8,14,8],[6,11,11,11]],
  spiral:[Array.from({length:56},(_,i)=>[10+(.55+i*.14)*Math.cos(i*.21),10+(.55+i*.14)*Math.sin(i*.21)]).flat()],
  sprout:[...halves(leaf),[10,10,10,18]],
  star:[[10,1,12,8,19,10,12,12,10,19,8,12,1,10,8,8,10,1]],
  sun:[oval(10,10,4.38),...rays(8,6.68,8.6)],
  target:[oval(10,10,6.4),...rays(4,4,9),[10,10,10,10.2]],
  thorns:[[3,17,6,13,6,6,10,8,16,2,16,8,13,10,15,14,10,13,3,17]],
  trap:[[1,9,4,12,16,12,19,9],[2,15,6,15,10,18,14,15,18,15],[2,7,5,3,8,7,11,3,14,7,17,3]],
  web:[oval(10,10,6.4,6.4,8),oval(10,10,3,3,8),...rays(8,0,9)],
  wings:[...halves([10,12,7,7,1,4,3,10,6,11,4,12,8,15,10,15])],
  pulse:[wave]
};

export function emblem(k,g,mark,colors,{size=.222,y=1.64,head=true,at=.17,delay=0}={}){
  if(!forms[mark])return;
  const pos=[],uv=[],ix=[];
  const w=mark==='plus'?.222:mark==='star'||mark==='up'||mark==='down'?.124:.086;
  for(const row of forms[mark])for(let i=2;i<row.length;i+=2){
    const x=(row[i-2]-10)*.1,y=(10-row[i-1])*.1,dx=(row[i]-row[i-2])*.1,dy=(row[i-1]-row[i+1])*.1;
    const l=Math.hypot(dx,dy);
    if(l<1e-6)continue;
    const a=dx/l,b=dy/l,j=pos.length/3,r=w*2.6;
    for(const u of [-r,l+r])for(const v of [-r,r]){
      pos.push(x+a*u-b*v,y+b*u+a*v,l);
      uv.push(u,v);
    }
    ix.push(j,j+2,j+1,j+1,j+2,j+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(ix);
  const m=layer(k,g,'sign-'+mark,geo,colors,`
    varying vec3 pen;
    void main(){
      pen=vec3(uv,position.z);
      vec4 q=modelViewMatrix*vec4(0.,0.,0.,1.);
      q.xy+=position.xy*length(modelMatrix[0].xyz);
      q.y+=.08+.025*sin(2.9*age);
      gl_Position=projectTrace(q);
    }`,`varying vec3 pen;uniform float width;
    vec4 paint(){
      float d=length(vec2(pen.x-clamp(pen.x,0.,pen.z),pen.y))-width;
      float aa=min(.064,.4*fwidth(d));
      float ink=1.-smoothstep(-aa,aa+.006,d);
      float bloom=exp(-max(0.,d)*24.);
      return vec4(mix(tint,hot,.67+.055*sin(age*3.)),ink+.22*bloom*(1.-ink));
    }`,6,true);
  m.material.uniforms.width={value:w};
  if(head)m.userData.headOffset=y-1.35;
  m.position.y=y;
  animate(k,m,t=>{
    const u=t-at-delay;
    m.scale.setScalar(size*(.43+.57*smooth(u/.2)+.11*Math.exp(-(((u-.17)*13)**2))-.29*smooth((u-.56)/.46)));
    return fade(u,.0,.18,1.46,2.08);
  });
  return m;
}
