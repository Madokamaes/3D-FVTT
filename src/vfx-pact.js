import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,sign,tubes,turn} from './vfx-forms.js';
import {circle,embers,gauze,life,list,nFor,pool,ripple,shine,spirals,tones} from './vfx-lit.js';
import {comet,wave} from './vfx-gesture.js';
import {prisms} from './vfx-matter.js';
import {veil} from './vfx-veil.js';

function blast(x){
  const {k,g,c,i,count}=x;
  const n=[1,2,3,4].includes(k.event.beamCount)?k.event.beamCount:1;
  if(i>=n)return;
  // Budget the rays per cast, never per target. A small vertical and lateral
  // fan keeps the exact count legible from both low and overhead cameras.
  const across=new T.Vector3().subVectors(g.position,k.source);
  const origin=k.source.clone().addScaledVector(across,Math.min(.167,.33/Math.max(.01,across.length())));
  across.set(-across.z,0,across.x).normalize();
  const rays=[];
  for(let j=i;j<n;j+=count){
    const f=j-(n-1)*.5,t=.119+j*.083;
    const a=origin.clone().addScaledVector(across,-.238*f);
    const b=g.position.clone().addScaledVector(across,-.084*f);
    a.y+=.077+.226*f;b.y+=.876+.124*f;
    rays.push({a,b,j});
    flare(k,k.root,c,.82,a.toArray(),u=>fade(u,t-.098,t,t+.024,t+.209));
    const p=b.clone().sub(g.position);
    shine(x,p.toArray(),.96,t+.097);
    wave(x,{at:t+.083,h:p.y,tilt:1.31,r:.39+.057*j,span:.24});
  }
  // One camera-facing strip per ray. The hot centre, red sheath and fading
  // trail share a single axis. No decorative strands resemble extra shots.
  const directions=[],slots=[];
  const geo=sheets(rays.length,1,1,(u,v,h)=>{
    const {a,b,j}=rays[h];
    // Fade earlier rays a little later so the final arrival has one clear
    // frame of the complete volley, even at 30 Hz. The last ray is unchanged.
    directions.push(b.x-a.x,b.y-a.y,b.z-a.z,.058*(n-1-j));slots.push(j);
    return (u?b:a).toArray();
  });
  geo.setAttribute('along',new T.Float32BufferAttribute(directions,4));
  geo.setAttribute('slot',new T.Float32BufferAttribute(slots,1));
  const beam=layer(k,k.root,'eldritch-rays',geo,c,`
    attribute vec4 along; attribute float slot; varying vec4 f;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      vec2 axis=(modelViewMatrix*vec4(along.xyz,0.)).xy;
      vec2 normalRay=vec2(-axis.y,axis.x)/max(.00001,length(axis));
      float side=2.*uv.y-1.;
      mv.xy+=side*.152*normalRay;
      gl_Position=projectTrace(mv);f=vec4(side,uv.x,age-.119-slot*.083,along.w);
    }`,`varying vec4 f;
    vec4 paint(){
      float d=abs(f.x),u=f.z-.086*f.y;
      float life=smoothstep(-.012,.003,u)*(1.-smoothstep(.184,.431,u-f.w));
      float tip=exp(-sq(u*83.));
      float core=line(d,.058+.033*tip);
      float sheath=exp(-sq(d*4.46));
      float glow=exp(-sq(d*1.94));
      return vec4(mix(tint,hot,.89*core+.11*tip),life*min(1.,.89*core+.86*sheath+(.23+.36*tip)*glow));
    }`,5);
  life(k,beam,.018,.103,.43+.083*(n-1),.61+.083*(n-1));
  embers(x,{y:.83,count:36,radius:.1,start:.195+i*.083,speed:2.36,width:.022,up:1.29,gravity:5.3,span:.43});
  ripple(x,{n:11,at:.2+i*.083,h:.87,r:.86,span:.14});
}

function chaos(x){
  const {k,g,at}=x;
  const p=g.position.clone();p.y+=.84;
  const path=journey(k,p,.3,-.13);
  const orb=relief(k,k.root,'travel-core',new T.SphereGeometry(.193,32,18),x.c,{
    motion:'q*=.92+.14*sin(t*21.+position.y*26.);',
    paint:`vec3 rgb=.5+.5*cos(local.x*16.+hash*4.+local.y*11.-t*14.+vec3(0.,2.094,4.188));
      c=mix(rgb*rgb*2.2,vec3(1.),rim+.23*gleam);a=.98;`,order:5
  });
  animate(k,orb,t=>{
    orb.position.fromArray(path(Math.min(1,Math.max(0,(t-.11)/.43))));
    orb.rotation.set(t*4,t*5,t*9);
    return fade(t,.069,.16,.52,.62);
  });
  const shards=[tones.fire,tones.ice,tones.arcane,tones.lime];
  shards.forEach((c,i)=>{
    const strands=list(nFor(k,3),(m,f)=>({
      path:u=>{
        const a=tau*(u*1.49+i*.25)+f*.34,r=(.21+.147*f)*Math.sin(u*Math.PI);
        return path(u,r*Math.sin(a),r*Math.cos(a));
      },
      width:m===0?.138:.045,start:at+.068,span:.43,steps:61,tail:.75
    }));
    strokes(k,k.root,'unstable-arc',c,strands);
    flare(k,k.root,c,.88,[0,0,0],(t,m)=>{
      const u=Math.min(1,Math.max(0,(t-.108)/.43)),a=i*tau/4+u*8;
      m.position.fromArray(path(u,.149*Math.sin(a),.149*Math.cos(a)));
      return .63*fade(t,.105,.23,.51,.59);
    });
    embers({...x,c},{count:22,start:.54+.023*i,width:.028,radius:.17,y:.74,speed:2.36,up:1.7,gravity:4});
    wave(x,{at:.54+i*.045,h:.83,r:.69+.16*i,c,tilt:i*.85});
  });
  shine(x,[0,.84,0],1.95,.581);
}

function frostRebuke(x){
  const {k,g,c,at}=x;
  // The caller and recipient are the two ends of one counter-flash. Do not
  // renew the original armour or leave ice attached to the attacker.
  k.scoreId='agathys-rebuke';
  if(!x.i){
    const source=k.group('fracturing-rime',k.event.source);
    wave({...x,g:source},{at:.012,h:.84,r:.64,span:.27});
    embers({...x,g:source},{y:.91,radius:.27,count:19,up:1.47,speed:1.73,span:.35});
  }
  const end=g.position.clone();end.y+=.79;
  const p=journey(k,end,.116);
  strokes(k,k.root,'frost-return',c,list(7,(i,f)=>({
    path:u=>p(u,Math.cos(f*tau)*.32*(1.-u),Math.sin(f*tau)*.36*(1.-u)),
    start:at+.014*i,span:.202,width:i?.061:.134,tail:.38
  })));
  prisms(k,g,c,list(15,(i,f)=>({
    at:polar(f*tau,.18+.084*(i%3),.029),lean:polar(f*tau,.26+.114*(i%3),0),
    height:.37+.61*(.5+.5*Math.sin(i*3.47)),width:.08+.035*(i%3),start:at+.18+.016*(i%5),span:.81
  })));
  wave(x,{at:at+.19,h:.12,r:1.11,span:.43});
  shine(x,[0,.74,.08],1.36,at+.282);
  embers(x,{y:.67,start:at+.249,up:1.76,speed:1.58,radius:.27,gravity:4.07,count:43,span:.74});
}

function frostMail(x,tomb){
  const {k,g,c}=x;
  const geo=assembly(put=>{
    if(tomb){
      for(let i=0;i<12;i++){
        const a=i*tau/12,top=1.28+.47*Math.sin(i*4.71)+.61*(i%2);
        const origin=polar(a,.48,0);
        put(new T.OctahedronGeometry(1),polar(a,.48,top*.49),[.29,top*.59,.25],[0,-a,.16],i,origin);
      }
    }else{
      for(let j=0;j<3;j++)for(let i=0;i<10;i++){
        const a=(i+.5*(j%2))*tau/10,d=.263+.046*j;
        put(new T.OctahedronGeometry(1),polar(a,d,.68+j*.186),
          [.093,.169,.17],[0,-a,.307],i+j*10,polar(a,d,.65));
      }
      for(const d of [-1,1])for(let j=0;j<5;j++){
        const s=j/4;
        put(new T.OctahedronGeometry(1),[d*(.228+.261*s),1.24-s*.189,.071*Math.sin(j*2.9)],
          [.128,.275+.056*(j%2),.172],[0,0,-d*(.414+.68*s)],30+j,[d*.21,1.05,0]);
      }
    }
  });
  const m=relief(k,g,tomb?'levistus-glacial-prison':'agathys-ice-scales',geo,c,{
    motion:`float v=smoothstep(.027,.371,age-${tomb?'.023*i':'.009*i'});
      q=pivot+(q-pivot)*v;
      q.y-=.47*(1.-v);alpha=v;`,
    paint:`float facet=abs(fract((hash*.043+local.y+.18*local.z)*11.)-.5);
      float frost=1.-smoothstep(.0,.024,facet);
      float streak=exp(-sq(12.*(local.y-2.3*fract(t*.52))));
      c=mix(tint*.68,hot,clamp(.13+.19*lit+.52*rim+.47*gleam+.27*frost+.38*streak,0.,1.));
      a=${tomb?'.27+.39*rim':'.59+.26*rim'};`
  });
  life(k,m,.021,.38);
  spirals(x,{c:tones.silver,r:.73,top:1.67,n:6,turns:.46,span:.47});
  embers(x,{radius:.57,count:53,up:2.47,width:.024});
  prisms(k,g,c,list(19,(i,f)=>({at:polar(tau*f,.46+k.rng()*.26,.04),height:.17+k.rng()*.44,
    width:.084,start:.139+.23*k.rng(),span:1.1,lean:polar(tau*f,.171,.02)})));
  pool(x,1.28);wave(x,{r:1.31,at:.13});
}

// Common slit-pupil motif. The iris stays legible from either camera.
export function pactEye(x,{at=x.at+.19,size=.42,y=1.61,curse=false}={}){
  return sign(x.k,x.g,'watching-eye',x.c,size,y,`
    vec2 e=p;
    e.y/=max(.016,smoothstep(${at.toFixed(3)},${(at+.28).toFixed(3)},age));
    float iris=length(e);
    d=min(abs(length(vec2(e.x,abs(e.y)+.57))-.88)-.042,abs(iris-.211)-.035);
    if(abs(e.y)<.24)d=min(d,abs(e.x)+.27*abs(e.y)-.063);
    d=max(d,abs(e.x)-.697);
    ${curse?`d=min(d,seg(q,vec2(.248,.351),vec2(.529,.656))-.049);
      d=min(d,seg(q,vec2(.529,.656),vec2(.472,.788))-.055);
      d=min(d,seg(q,vec2(.014,.41),vec2(.014,.657))-.049);`:''}
  `,{at});
}

function hex(x){
  const {k,g,c}=x,burst=x.id==='maddening-hex';
  const dest=g.position.clone();dest.y+=1.14;
  comet(x,{end:dest,side:.24,bend:.42,span:.34,width:.106,core:true});
  pactEye(x,{at:.38,curse:true,size:.52});
  const n=6;
  const hooks=tubes(n,25,6,(u,i)=>{
    const f=u*.96;
    return [...polar(tau*i/n+f*1.73,.43+.17*Math.sin(u*Math.PI)-.17*u,u*1.48),.034*(1-u*.87)];
  });
  const m=relief(k,g,'hex-claws',hooks,c,{
    motion:'alpha=smoothstep(.0,.23,t-.24-.32*uv.x);q.xz=spin(t*.47)*q.xz;',
    paint:'c=mix(tint*.16,hot,.19*lit+.68*rim+.32*gleam);a=.97;'
  });
  life(k,m,.24,.47);
  circle(x,.79,6,-.37);embers(x,{start:.39,up:1.3,radius:.36});
  if(burst){
    for(let j=0;j<3;j++)wave(x,{at:.37+.13*j,h:1.04,r:1.42,tilt:j*1.05,c:j===1?tones.blood:c});
    shine(x,[0,1.21,0],1.47,.514);
  }
}

function hunger(x){
  const {k,g,c,r}=x;
  // A well below the tentacles, with a slow counter-rotating accretion disk.
  const well=ground(k,g,c,r,t=>fade(t,.02,.48,1.84,2.39),`
    vec4 paint(){
      float d=length(p),a=atan(p.y,p.x);
      vec2 q=vec2(d-.026*age,2.*d+.3*sin(5.*a+6.*d-age));
      float dust=texture2D(flowTex,q).r;
      float n=texture2D(flowTex,p*1.7+age*.12).r;
      float whirl=pow(.5+.5*sin(14.*d+3.*a+2.*dust+1.8*age),3.);
      float edge=exp(-sq(23.*(d-.88-.04*dust)));
      vec3 hue=mix(tint,hot,.29*whirl*dust+.86*edge+.74*smoothstep(.87,.93,n));
      return vec4(hue*mix(.13,1.,smoothstep(.08,.74,d)),.95*(1.-smoothstep(.91,.99,d)));
    }`);
  well.material.blending=T.NormalBlending;
  const n=nFor(k,13),reach=Math.min(2.1,r*.77);
  const tendrils=tubes(n,k.economy?19:39,8,(u,i)=>{
    const a=i*2.39996,rad=(.19+.57*(i%5)/5)*r;
    const height=reach*(.67+.32*Math.cos(i*7.3));
    const s=(u-.57)*5.31,p=polar(a+.16*u,rad+.19*reach*(Math.cos(s)-.22),.016+height*(.71*u+.21*Math.sin(s)+.11));
    return [...p,(.113+.044*(i%3))*Math.min(1,r)*(.99-u*.945)];
  });
  const arms=relief(k,g,'grasping-tendrils',tendrils,c,{
    motion:`float u=uv.x;
      q.x+=.19*u*sin(u*5.71-2.67*t+i);
      q.z+=.19*u*sin(u*7.+3.27*t+4.53*i);
      q.y*=smoothstep(.051,.571,t-.023*i)*(.94+.136*sin(5.*u+i+t*3.));
      q.xz=spin(.14*t)*q.xz;`,
    paint:`float cup=length(vec2(fract(shape.x*14.)-.5,abs(shape.y-.49)*4.5));
      c=mix(vec3(.008,.001,.02),hot,.13*lit+.71*rim+.52*gleam+.43*line(cup-.31,.051));
      a=.97;`
  });
  life(k,arms);arms.material.depthWrite=true;
  const maw=relief(k,g,'empty-sun',new T.SphereGeometry(.46,32,20),c,{
    motion:'q*=smoothstep(.08,.64,t)*(.97+.038*sin(t*4.));q.y+=.81;',
    paint:'c=mix(vec3(.001,.0003,.005),hot,rim*rim);a=.99;'
  });
  life(k,maw);maw.material.depthWrite=true;
  const strokesIn=list(nFor(k,23),(i,f)=>({
    path:u=>polar(tau*f+2.671*u,(.98-.79*u)*r,.023+u**3*.79),width:i%3?.044:.12,
    start:.084+.28*k.rng(),span:.66,tail:.77
  }));
  strokes(k,g,'falling-into-hadar',c,strokesIn);
  gauze(x,{r:r*.76,h:1.1,wind:-.67,n:11,density:.57,c:tones.dusk});
}

function shadow(x){
  const {k,g,c}=x;
  const rise=x.id==='shadow-of-moil';
  const m=layer(k,g,'umbral-mantle',sheets(nFor(k,16),17,4,(u,v,i)=>
    polar(i*2.4+v*.98+u*.71,(.31+.18*Math.sin(i*4.3)**2)*(1-.26*u),u*1.87+.02)),c,`
    attribute float piece;varying vec3 f;${turn}
    void main(){
      vec3 q=position;
      q.xz=spin(.64*age+.13*sin(7.*age+uv.x*8.+piece))*q.xz;
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float n=texture2D(flowTex,vec2(f.x*.66-age*.62,f.y*.34+f.z)).r;
      float flame=.42+.61*n-.7*f.x-.76*abs(f.y-.5);
      float a=smoothstep(.02,.13,flame)*(1.-smoothstep(.71,1.,f.x));
      vec3 col=mix(vec3(.003,.001,.013),hot,exp(-sq(16.*(flame-.119)))*.72);
      return vec4(col,a*${rise?'.51':'.37'}*(1.-smoothstep(.42,.79,f.x)*.53));
    }`,3,true);
  life(k,m);
  spirals(x,{up:rise,n:8,top:1.76,turns:.53,r:.61});
  if(rise)embers(x,{radius:.47,count:67,up:1.9,gravity:.1});
  pool(x,.81);
}

export function pact(x){
  switch(x.id){
    case 'eldritch-blast':blast(x);break;
    case 'chaos-bolt':chaos(x);break;
    case 'armor-of-agathys':if(x.k.event.spellMode==='frost-rebuke')frostRebuke(x);else frostMail(x,false);break;
    case 'tomb-of-levistus':frostMail(x,true);break;
    case 'hex':case 'maddening-hex':hex(x);break;
    case 'hunger-of-hadar':hunger(x);break;
    case 'shadow-of-moil':case 'one-with-shadows':shadow(x);break;
    case 'etherealness':
      veil({...x,form:'double'});
      gauze(x,{r:.64,n:6,h:1.92,open:.45,density:.42,c:tones.silver});
      for(const d of [-1,1])wave(x,{h:.87,tilt:d*.74,r:.89,c:d>0?tones.pearl:tones.wind});
      break;
    default:return false;
  }
  return true;
}
