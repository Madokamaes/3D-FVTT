import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,tau} from './vfx-traces.js';
import {assembly,relief,sign} from './vfx-forms.js';
import {skull} from './vfx-shadows.js';
import {healingPlus} from './vfx-restoration.js';

export const heart=`
  vec2 h=vec2(q.x,p.y+.066);
  d=min(length(h-vec2(.279,.239))-.328,
    max(max(-h.y-.63+h.x*1.13,h.y-.24),h.x-.566));`;
const star=`d=min(q.x+.31*q.y-.154,q.y+.31*q.x-.154);
  d=min(d,q.x*.96+q.y*.18-.113);`;
const life=ink.healing,gold=ink.gold;
const shield=`
  float edge=max(q.x-.5,max(p.y+.22*q.x-.58,.75*q.x-.6-p.y));
  float f=min(q.x-.076, max(q.y-.074,q.x-.288));
  d=min(abs(edge)-.047,max(edge+.13,max(f,q.y-.315)));`;

// Interlocking metal links follow a three-dimensional coil. For a restoration
// the same binding breaks into free pieces, with no state written to a token.
export function chains(k,g,{breakApart=false,large=false}={}){
  const loops=large?3:2,n=k.economy?14:20;
  const geo=assembly(put=>{
    for(let j=0;j<loops;j++)for(let i=0;i<n;i++){
      const a=tau*i/n+.17*j,tilt=(j===0?1:-1);
      const r=(large?.624:.47)+.04*Math.sin(j);
      const pos=polar(a,r,.68+(j===2?.21:.32*tilt*Math.cos(a))+.04*Math.sin(a));
      const rot=new T.Quaternion().setFromEuler(new T.Euler(0,-a-Math.PI/2,0));
      const roll=new T.Quaternion().setFromEuler(new T.Euler(i%2?.79:-.74,0,-Math.atan2(tilt*.34*Math.sin(a),r),'ZYX'));
      const s=(large?1.27:1)*(20/n);
      put(new T.TorusGeometry(.081,.023,k.economy?4:6,k.economy?8:13),pos,[s*1.33,s*.79,s],rot.multiply(roll));
    }
  });
  const bind=relief(k,g,'interlocked-links',geo,breakApart?[0x535063,0xb9d7ef]:[0x6d488c,0xffd4ff],{
    motion:breakApart?`
      float u=max(0.,t-.57-.05*sin(i));
      q-=pivot;
      q.xy=spin(5.*u*sin(i))*q.xy;
      q+=pivot*(1.+2.8*u);
      q.y+=1.6*u-3.7*u*u;alpha=1.-smoothstep(.19,.62,u);
    `:`
      float u=smoothstep(.042,.56,t-.042*sin(i*.39));
      q.xz=spin((1.-u)*1.37)*q.xz*(2.-u);
      q.y+=.37*(1.-u);
      alpha=u;
    `,
    paint:'c=mix(tint*.28,hot,.23*lit+.54*shine+.62*gleam+.51*exp(-sq((t-.58)*7.)));a=.98;'});
  animate(k,bind,t=>breakApart?fade(t,.02,.23,.83,1.33):fade(t,.04,.27,2.2,2.92));
  sparks(k,g,breakApart?gold:ink.mind,{count:56,start:.51,y:.72,radius:.42,speed:1.09,span:.58,up:1.34,gravity:2.9});
}

export function dome(k,g,r,large=false){
  const color=large?[0x65411b,0xffc663]:[0x94dbea,0xfff9c9];
  const shell=new T.SphereGeometry(r,54,27,0,tau,0,Math.PI/2);
  const vault=relief(k,g,'protected-space',shell,color,{
    motion:`q.y*=${large?'1.04':'1.96'};q.y*=smoothstep(.0,.64,t);`,
    paint:`
      float u=shape.x,v=shape.y;
      float rib=pow(max(0.,cos(6.28318*u*${large?'12.':'8.'})),128.);
      float trim=line(v-.051,.007)+line(v-.076,.002);
      float trace=exp(-sq((v-fract(.45*t))*18.));
      c=mix(tint,hot,.2+.68*rim+.43*rib+.61*trim);
      a=.082+.45*rim+.26*rib+.47*trim+.12*trace*smoothstep(.67,.91,hash);`});
  animate(k,vault,t=>fade(t,.01,.43,2.29,2.83));
  ground(k,g,color,r,t=>fade(t,.01,.55,2.22,2.82),`vec4 paint(){
    float rim=exp(-sq((length(p)-.91)*42.));
    return vec4(mix(tint,hot,.51*rim),.09+.51*rim);
  }`);
}

function purify(k,g,id){
  const curse=id==='remove-curse',greater=id==='greater-restoration';
  const color=greater?gold:life;
  if(curse){
    const icon=sign(k,g,'lifted-curse',ink.death,.42,1.54,skull,{at:.03,hold:.521,end:.85});
    k.updates.push(t=>icon.scale.multiplyScalar(1-smooth((t-.58)/.26)));
    const cut=[-1,1].map(s=>({path:u=>[s*(u-.5)*1.05,1.32+.83*u,.12],width:.158,start:.421,span:.251,tail:1.81}));
    strokes(k,g,'sever-hex',gold,cut);
    sparks(k,g,gold,{start:.59,y:1.74,speed:1.31,up:.93,gravity:2.91,span:1.2,count:81});
  }else if(greater)chains(k,g,{breakApart:true});
  else{
    const motes=assembly(put=>{
      for(let j=0;j<17;j++)put(new T.IcosahedronGeometry(.04+.03*k.rng(),1),polar(j*2.41,.43,.19+k.rng()*.91),[1,1,1]);
    });
    const m=relief(k,g,'dissolving-impurities',motes,ink.poison,{
      motion:'float u=smoothstep(.32,.99,t-.068*cos(i));q.y+=u*.72;q.xz*=1.+u;alpha=1.-u;',
      paint:'c=mix(tint*.46,hot,.22+.49*rim);'});
    animate(k,m,t=>fade(t,.02,.21,.64,1.05));
  }
  // A single upward rinse, ending with white pinpoints.
  const sweep=layer(k,g,'cleansing-current',sheets(1,54,7,(u,v)=>polar(u*tau,.48+.07*v,.08+v*.64)),
    color,`varying vec2 f;
    void main(){
      vec3 q=position;
      q.y+=1.73*smoothstep(.14,1.39,age)-.39;
      q.xz*=1.-.64*smoothstep(.92,1.37,age);
      f=uv;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec2 f;
    vec4 paint(){
      float w=texture2D(flowTex,f*vec2(2.9,.4)+vec2(0.,-age)).r;
      float tip=exp(-sq((f.y-.83+w*.085)*14.));
      return vec4(mix(tint,hot,tip),tip*.49+.55*w*pow(f.y,2.));
    }`);
  animate(k,sweep,t=>fade(t,.14,.46,1.04,1.38));
  flare(k,g,color,greater?1.71:1.01,[0,.93,0],t=>fade(t,.3,.69,.77,1.23));
  sparks(k,g,color,{start:.49,radius:.41,speed:.26,up:2.08,gravity:.21,count:greater?92:49,span:1.12});
}

function prayer(k,g){
  const threads=[];
  for(let i=0;i<9;i++){
    const a=i*2.4;
    threads.push({path:u=>polar(a,.11+.29*u,2.41-u*2.27),start:.08+i*.033,span:.58,tail:1.01,width:i%2?.066:.038});
  }
  strokes(k,g,'prayer-rays',[0xffcf68,0xfefff6],threads);
  healingPlus(k,g,.54);
  flare(k,g,life,.86,[0,.47,0],t=>fade(t,.38,.69,.86,1.29));
  sparks(k,g,life,{count:44,start:.53,radius:.21,speed:.44,up:1.64,gravity:.69,span:1.16});
}

export function grace(k,{g},key){
  const id=k.event.spellId;
  let color=gold;
  if(id==='prayer-of-healing'){
    if(key){
      g.userData.recipientKey=key;k.root.userData.trackHeads=true;
      prayer(k,g);
    }
    color=life;
  }else if(id==='spare-the-dying'){
    color=life;
    const mark=sign(k,g,'steady-beat',life,.36,1.5,heart,{at:.11,hold:1.22,end:1.77});
    k.updates.push(t=>mark.scale.multiplyScalar(1+.21*Math.exp(-(((t-.43)*17)**2))+.14*Math.exp(-(((t-.62)*19)**2))));
    const pulse=[];
    for(const at of [.29,.514])pulse.push({path:u=>polar(u*tau,.42,.14),width:.086,start:at,span:.25,tail:1.8});
    strokes(k,g,'pulse',life,pulse);
  }else if(['lesser-restoration','greater-restoration','remove-curse'].includes(id)){
    color=id==='lesser-restoration'?life:gold;purify(k,g,id);
  }else if(id==='sanctuary'){
    dome(k,g,.93);
    sign(k,g,'sanctuary-star',ink.silver,.28,1.88,star);
  }else if(id==='aid'||id==='death-ward'){
    const ward=id==='death-ward';
    const wardFace=`
      float edge=max(q.x-.58,max(p.y+.22*q.x-.64,.78*q.x-.69-p.y));
      vec2 p0=p*1.75,h=abs(p0);
      float head=length(p0-vec2(0.,.14))-.48;
      float jaw=max(h.x-.296,abs(p0.y+.31)-.221);
      float eye=length(vec2(h.x,p0.y)-vec2(.209,.10))-.147;
      d=min(abs(edge)-.045,max(min(head,jaw),-eye));
      d=min(d,seg(p,vec2(-.38,-.31),vec2(.39,.42))-.044);`;
    sign(k,g,'protective-shield',ward?ink.gold:life,.416,1.56,ward?wardFace:shield);
    if(ward){
      // Death's silhouette recedes as the protection takes its place.
      const s=sign(k,g,'warded-soul',ink.death,.43,.79,skull,{at:.019,hold:.41,end:.79});
      s.position.z=.4;
      const rails=[];
      for(let i=0;i<8;i++)rails.push({path:u=>polar(tau*i/8,.62-.21*u,.032+u*1.46),start:.169+i*.031,width:.076,span:.52,tail:.91});
      strokes(k,g,'guard-of-light',gold,rails);
    }else{
      color=life;
      const lines=[];
      for(let i=0;i<6;i++)lines.push({path:u=>polar(i*tau/6,.39,.05+u*1.31),width:.065,start:.22+i*.033,span:.61,tail:.5});
      strokes(k,g,'vitality-lift',life,lines);
    }
  }else if(id==='guidance'){
    const beacon=sign(k,g,'guiding-star',gold,.39,1.58,star);
    k.updates.push(t=>beacon.position.x=.21*(1-smooth(t/.67)));
    const mote=flare(k,g,gold,.62,[0,0,0],t=>fade(t,.02,.34,.65,1.12));
    k.updates.push(t=>mote.position.set(.43*Math.sin(t*6.7),.29+1.42*smooth(t/.73),.25));
  }else if(id==='heroism'){
    const leaves=sheets(22,10,4,(u,v,i)=>{
      const s=i<11?1:-1,f=(i%11)/10,a=f*2.29-1.34;
      const w=Math.sin(Math.PI*u)*.115*(v-.5);
      return [s*(.53*Math.cos(a)+u*.21*Math.cos(a+.72)-w*Math.sin(a)),.76+.64*Math.sin(a)+u*.21*Math.sin(a+.72)+w*Math.cos(a),.11+.046*Math.sin(3.14*u)];
    });
    const m=relief(k,g,'victory-laurel',leaves,gold,{
      motion:'float f=smoothstep(.013,.29,t-.043*mod(i,11.));q.y*=f;alpha=f;',
      paint:'c=mix(tint,hot,.43+shine*.43);'});
    animate(k,m,t=>fade(t,.01,.36,1.86,2.74));
    sign(k,g,'undaunted',gold,.339,1.51,heart);
  }
  ground(k,g,color,1.09,t=>.83*fade(t,.069,.49,1.28,2.08));
}
