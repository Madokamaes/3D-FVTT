import * as T from 'three';
import {animate,fade,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,sign,tubes} from './vfx-forms.js';
const grave=ink.death;
export const skull=`
  float head=length((p-vec2(0.,.15))*vec2(.91,1.02))-.501;
  float jaw=max(q.x-.345,abs(p.y+.29)-.23);
  float sockets=length((vec2(q.x,p.y)-vec2(.203,.071))*vec2(1.,1.12))-.143;
  float nose=max(q.x+.58*abs(p.y+.188)-.079,abs(p.y+.188)-.091);
  float teeth=max(.31+p.y,min(q.x-.023,abs(q.x-.169)-.023));
  d=max(min(head,jaw),-min(min(sockets,nose),teeth));`;

function hand(k,g){
  // Each knuckle has its own joint. Four articulated fingers arch over the
  // shoulders, with a shorter opposed thumb curled across the front.
  const geo=assembly(put=>{
    function bone(a,b,r,i){
      const x=new T.Vector3(...a),y=new T.Vector3(...b),dir=y.clone().sub(x);
      const len=dir.length();
      const profile=[[.88,-.5],[1.,-.45],[.64,-.34],[.48,-.09],[.43,.21],[.83,.42],[.72,.5]];
      const shaft=new T.LatheGeometry(profile.map(([w,u])=>new T.Vector2(w*r,u*len)),8);
      put(shaft,x.lerp(y,.5).toArray(),[1,1,1],
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()),i);
      put(new T.IcosahedronGeometry(1,1),a,[.99*r,.79*r,.91*r],[0,0,0],i);
    }
    for(const s of [-1,1])bone([-.41+.083*s,.026,-.38],[.08*s,.49,-.45],.092,0);
    for(let j=0;j<4;j++){
      const f=j-1.5,h=1.26-.074*Math.abs(f)+.041*j;
      const pts=[[f*.084,.48,-.46],[f*.248,h-.23,-.42],[f*.29,h+.195,-.15],
        [f*.285,h+.24,.19],[f*.237,h+.035,.41]];
      for(let i=0;i<4;i++)bone(pts[i],pts[i+1],.086-.009*i,i+1);
      const [x,y,z]=pts[4];
      put(new T.ConeGeometry(.061,.18,8),[x,y-.054,z+.043],[1,1,1],[2.63,0,0],4);
    }
    const thumb=[[-.117,.49,-.42],[-.459,.71,-.13],[-.493,.92,.28],[-.299,1.03,.49]];
    for(let i=0;i<3;i++)bone(thumb[i],thumb[i+1],.119-.019*i,i+1);
  });
  const palm=relief(k,g,'spectral-hand',geo,[0x02271e,0xb4ffca],{
    motion:`float f=smoothstep(.023,.58,t-i*.044);
      q.x+=sign(q.x)*.064*i*(1.-f);
      q.z-=.094*i*(1.-f);
      q.y*=.37+f*.63;alpha=f;`,
    paint:'c=mix(tint,hot,.11+.47*lit+.65*rim+.28*gleam+.1*hash);a=.86+.13*rim;'});
  animate(k,palm,t=>{palm.rotation.y=-.64+.87*smooth(t/.81);return fade(t,.05,.37,1.87,2.64);});
  ground(k,g,grave,1.14,t=>fade(t,.01,.39,1.62,2.51));
  sparks(k,g,grave,{count:61,radius:.42,start:.09,spread:.61,speed:.31,up:1.65,span:1.18,gravity:.11});
}

function siphon(k,g,close){
  const target=g.position.clone();target.y+=.83;
  const path=journey(k,k.source,.19,0,target);
  const color=close?ink.blood:grave;
  const strands=sheets(close?5:9,44,4,(u,v,i)=>{
    const d=Math.sin(u*Math.PI)*(.07+.029*i),a=u*(close?5:10)+i*2.4;
    return path(u,d*Math.cos(a),d*Math.sin(a)+(v-.5)*.086);
  });
  const veins=layer(k,k.root,'flow-to-caster',strands,color,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 q=position;
      q.y+=sin(uv.x*3.14159)*.091*sin(10.*uv.x-5.*age+piece);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;vec4 paint(){
      float x=abs(f.y-.5)*2.;
      float pulse=exp(-sq((fract(f.x-age*1.43+f.z*.32)-.5)*11.));
      float head=smoothstep(.0,.12,age*2.35-f.x);
      return vec4(mix(tint*.12,hot,exp(-sq(4.*x))*(.28+.74*pulse)),head*(1.-x*x)*(.66+.34*pulse));
    }`,3,true);
  animate(k,veins,t=>fade(t,.04,.34,1.87,2.62));
  const threads=[];
  for(let i=0;i<9;i++){
    const a=i*2.4;
    threads.push({path:u=>path(u,.32*Math.cos(a+4.*u)*(1-u),.47*Math.sin(a+4.*u)*(1-u)),width:.067,
      start:.063+i*.044,span:.51,tail:.61});
  }
  strokes(k,k.root,'siphoned-spirit',grave,threads);
  if(close){
    const fangs=tubes(2,12,10,(u,j)=>[(j===1?1:-1)*(.19-.1*u*u),1.79-.33*u,.11+.09*u*u,.081*(1-u)+.002]);
    const bite=relief(k,g,'twin-fangs',fangs,[0x9d1030,0xffeee0],{paint:'c=mix(hot,tint,.76*smoothstep(.49,.98,shape.x)+.17*rim);'});
    animate(k,bite,t=>{bite.position.y=.39-.41*smooth(t/.38);return fade(t,.01,.19,.58,1.06);});
  }
  ground(k,g,grave,.99,t=>fade(t,.01,.28,1.59,2.53));
}

function rot(k,g){
  const cracks=[];
  for(let j=0;j<24;j++){
    const a=j*2.41,h=k.rng()*.71+.62,r=.29+.79*k.rng();
    cracks.push({path:u=>polar(a+.17*Math.sin(u*35+j),r*(1.-u),.04+u*u*h),
      start:.03+.21*k.rng(),span:.53,tail:1.48,width:.105,steps:32});
  }
  strokes(k,g,'charred-root',grave,cracks.map(p=>({...p,width:.233})),true);
  strokes(k,g,'draining-rot',grave,cracks);
  const leaves=sheets(59,7,3,(u,v,i)=>{
    const a=i*2.397,b=Math.sin(u*Math.PI)*(v-.5)*.17;
    return polar(a+b,.17+u*.24,.19+u*.14+(i%15)*.083);
  });
  const m=relief(k,g,'withered-husks',leaves,grave,{
    motion:`float u=clamp((t-.193-.005*i)*.86,0.,1.);
      q.xz=spin(u*(1.61+cos(i)))*q.xz*(1.+2.*u);
      q.y+=u*.61-u*u*1.91;
      alpha=smoothstep(.03,.24,u)*smoothstep(.0,.13,q.y);`,
    paint:`c=mix(hot*(.29+.47*shine),vec3(.018,.013,.01),smoothstep(.44,1.33,t));`});
  animate(k,m,t=>fade(t,.18,.45,1.27,1.76));
  ground(k,g,grave,1.38,t=>fade(t,.03,.36,.68,1.43));
}

function tentacles(k,{g,r},burst){
  const count=burst?10:k.economy?8:14;
  const starts=burst?null:k.area.sample(count).map(p=>p.clone().sub(g.position));
  if(starts&&!starts.length)return;
  const arms=tubes(burst?count:starts.length,k.economy?21:38,7,(u,i)=>{
    const a=i*2.4;
    if(burst)return [...polar(a+.18*Math.sin(u*5.1+i),r*(.1+.87*u),
      .18+.59*Math.sin(u*3.8)+.62*u+.23*Math.cos(a*2.+u*9.)),.18*(1-u)+.016];
    const p=starts[i],clear=k.area.clearance(p.x+g.position.x,p.z+g.position.z);
    const w=(.24+.27*Math.sin(u*3.6))*Math.min(1,clear*1.26),turn=a+u*5.96;
    return [p.x+w*Math.cos(turn),.044+(1.35+.54*Math.sin(i*5.))*u+.29*Math.sin(u*3.41),
      p.z+w*Math.sin(turn),.176*Math.pow(1-u,.82)+.015];
  });
  const hue=burst?grave:[0x0f0b21,0x9776e6];
  const m=relief(k,g,'grasping-tentacles',arms,hue,{
    motion:`float u=uv.x;
      float f=smoothstep(.013,.48,t-.15*u-.064*sin(i));
      q.y*=f;
      q.x+=.157*u*sin(t*4.+i+8.*u);q.z+=.178*u*cos(3.*t+i+u*5.3);
      ${burst?'q.xz*=f*(1.-smoothstep(.72,1.43,t));':''}
      alpha=smoothstep(.0,.2,f);`,
    paint:`float ridges=.5+.5*sin(97.*shape.x+shape.y*6.283);
      float sucker=smoothstep(.63,.96,ridges)*exp(-sq((shape.y-.56)*13.));
      c=mix(tint*.15,hot,.032*lit+.31*rim+.116*gleam+.031*hash+.37*sucker);
      a=.99;`});
  animate(k,m,t=>burst?fade(t,.033,.36,.79,1.37):fade(t,.044,.48,2.07,2.88));
  ground(k,g,hue,r*1.19,t=>fade(t,.02,.29,burst?.83:1.73,burst?1.51:2.63),`vec4 paint(){
    float r=length(p),n=texture2D(flowTex,p*.81+age*.09).r;
    return vec4(mix(tint,hot,.38*n),.53*exp(-sq((r+.16*n-.76)*6.)));
  }`);
}

export function shadows(k,frame){
  const id=k.event.spellId,{g}=frame;
  if(id==='chill-touch')hand(k,g);
  else if(id==='vampiric-touch'||id==='enervation')siphon(k,g,id==='vampiric-touch');
  else if(id==='blight')rot(k,g);
  else if(id==='black-tentacles'||id==='arms-of-hadar')tentacles(k,frame,id==='arms-of-hadar');
  else if(id==='hunters-mark'){
    sign(k,g,'quarry',ink.gold,.345,1.52,`
      d=min(abs(r-.48)-.054,max(min(q.x,q.y)-.051,abs(max(q.x,q.y)-.53)-.263));
      d=min(d,r-.089);`);
    const tracks=[];
    for(let i=0;i<4;i++)tracks.push({path:u=>polar(tau*(i+.1)/4,1.21-.83*u,.071),width:.13,start:.05,span:.33,tail:1.64});
    strokes(k,g,'tracking-lock',ink.gold,tracks);
    ground(k,g,ink.gold,.81,t=>.56*fade(t,.01,.43,1.69,2.34));
  }else if(id==='bestow-curse'){
    sign(k,g,'curse-skull',grave,.461,1.57,skull);
    const ooze=tubes(5,30,6,(u,j)=>[...polar(j*tau/5+u*4.,.42-.165*u,.061+u*1.17),.041*(1.-u)+.012]);
    const m=relief(k,g,'creeping-bonds',ooze,grave,{
      motion:'q.y*=smoothstep(.06,.68,t);',
      paint:'c=mix(tint*.08,hot,.43*rim+.29*sq(sin(shape.x*9.-t*3.)));'});
    animate(k,m,t=>fade(t,.04,.41,1.97,2.64));
  }else if(id==='ray-of-enfeeblement'){
    const p=g.position.clone();p.y+=.94;
    const path=journey(k,p);
    const cords=[{path:u=>path(u),width:.21,start:.057,span:.421,tail:1.45}];
    strokes(k,k.root,'weakening-ray',grave,cords.map(a=>({...a,width:.32})),true);
    strokes(k,k.root,'weakening-light',grave,cords);
    sign(k,g,'waning-strength',grave,.39,1.54,`
      d=min(seg(vec2(q.x,p.y),vec2(.51,.48),vec2(0.,.02)),
        seg(vec2(q.x,p.y),vec2(.51,-.051),vec2(0.,-.51)))-.091;`,{at:.42});
    sparks(k,g,grave,{start:.45,radius:.38,y:1.31,up:-.46,speed:.32,span:1.34,gravity:1.22,trail:.16});
  }
}
