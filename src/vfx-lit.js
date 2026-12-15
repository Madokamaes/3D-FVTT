import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,smooth,sparks,spectrum,strokes,tau,sheets} from './vfx-traces.js';
import {emblem} from './vfx-emblems.js';
import {journey,relief,turn} from './vfx-forms.js';

export const tones={
  eldritch:[0x00776b,0x8affdf],void:[0x0e041d,0xc387ff],witch:[0x520e67,0xff74d1],
  scarlet:[0xff0007,0xff7354],
  music:[0xc95d24,0xffeda6],chi:[0x008991,0xc0fff6],
  ...spectrum,bronze:[0xa55e26,0xffdf95],lime:[0x55b62a,0xe0ff97],
  sun:[0xffb630,0xfffae4],prism:[0x4465ff,0xffb4fb],rose:[0xdd225f,0xffc3dc],
  viridian:[0x00b056,0xe9ff78],oil:[0x17142a,0xbb8fff]
};
export const arcColors=[tones.fire,tones.gold,tones.lime,tones.water,tones.arcane,tones.rose];
export const list=(count,fn)=>Array.from({length:count},(_,i)=>fn(i,i/count));
export const nFor=(k,n)=>k.economy?Math.ceil(n*.56):n;
export const life=(k,m,at=.04,up=.41,hold=1.72,end=2.32,scale=1)=>
  animate(k,m,t=>scale*fade(t,at,up,hold,end));
export function seal(x,mark=x.mark,options={}){
  if(mark==='-')return;
  const {k,g,c,area,r,at}=x;
  return emblem(k,g,mark,c,{at:at+.14,head:!area,...(area?{size:Math.min(.58,r*.25),y:1.84}:{}),...options});
}

export function shine(x,where=[0,.82,0],radius=.91,at=x.at+.37,c=x.c){
  return flare(x.k,x.g,c,radius,where,t=>fade(t,at-.13,at,at+.064,at+.51));
}
export function embers(x,opts={}){
  const {k,g,c,at}=x;
  sparks(k,g,c,{count:46,start:at+.28,spread:.19,y:.32,radius:.27,up:1.63,speed:.46,span:.86,gravity:1.31,...opts});
}

const mandala=`uniform vec4 calligraphy;
vec4 paint(){
  float r=length(p),a=atan(p.y,p.x);
  float u=age-calligraphy.z;
  float reveal=smoothstep(.02,.56,u-r*.16);
  float n=texture2D(flowTex,p*.41+age*.045).r;
  float wave=exp(-sq(23.*(r-.06-u*1.42)));
  float track=line(r-.857,.007)+line(r-.931,.003);
  float lobes=calligraphy.x;
  float b=a+age*calligraphy.y;
  float spoke=pow(max(0.,cos(b*lobes)),62.);
  float teeth=spoke*smoothstep(.79,.85,r)*(1.-smoothstep(.94,.95,r));
  float fillet=lobes>0.?line(r-.763-.076*cos(b*lobes),.005):0.;
  float ink=track*.61+teeth+fillet*.58;
  float sheen=pow(max(0.,cos(b*3.)),4.)+.18;
  float edge=exp(-sq(10.*(r-.85)));
  float light=ink*(.56+sheen*.63)+edge*.38*n+.17*n*(1.-r);
  light*=reveal*mix(1.,calligraphy.w,smoothstep(.76,1.48,u));
  return vec4(mix(tint,hot,min(.96,ink*.54+sheen*.25+wave*.6)),(wave*.7+light)*(1.-smoothstep(.946,1.,r)));
}`;

// A single footprint layer. The outer edge stays fixed as its interior moves.
export function circle(x,r=x.r,lobes=8,rate=.22,level=.61){
  const {k,g,c,at}=x;
  const m=ground(k,g,c,r,t=>fade(t,at,at+.16,1.86,2.36),mandala);
  m.material.uniforms.calligraphy={value:new T.Vector4(lobes,rate,at,level)};
  return m;
}
export function pool(x,r=x.r,power=.67){
  const {k,g,c,at}=x;
  return ground(k,g,c,r,t=>power*fade(t,at,at+.29,1.63,2.29));
}

// Sweep circumferential streaks into a shape or peel them off it.
export function spirals(x,{n=7,r=x.r*.73,top=1.57,start=x.at,up=true,turns=.29,span=.51,tail=1.23,width=.092,close=.28,c=x.c,base=.035}={}){
  const {k,g}=x;
  strokes(k,g,'gathering-filaments',c,list(nFor(k,n),(i,f)=>({
    path:u=>polar(tau*(f+u*turns),r*(1.-close*u)*(.94+.083*Math.sin(4.12*u+i)),base+(up?u:1-u)*top),
    start:start+.018*i,span,width:width*(i%3?.58:1.21),tail,steps:26
  })));
}

export function ripple(x,{n=16,r=x.r,h=.16,at=x.at+.16,span=.41,c=x.c}={}){
  const {k,g}=x;
  strokes(k,g,'radial-blade-rays',c,list(nFor(k,n),(i,f)=>({
    path:u=>polar(f*tau,r*(.02+.98*u),h+.11*Math.sin(u*Math.PI)*(i%3)),
    start:at+k.rng()*.071,width:i%3?.051:.145,span,tail:1.12,steps:12
  })));
}

// A continuous, curved, three-dimensional current between public anchors.
export function current(x,{from=x.k.source,to,bend=.18,side=0,count=3,r=.082,thickness=.068,period=1.16,c=x.c,at=x.at,reverse=false}={}){
  const {k,g}=x;
  const b=to??g.position.clone().add(new T.Vector3(0,.84,0));
  const path=reverse?journey(k,from,bend,side,b):journey(k,b,bend,side,from);
  const sheet=sheets(count,36,2,(u,v,i)=>{
    const a=tau*(i/count+1.13*u),y=r*Math.sin(Math.PI*u);
    return path(u,y*Math.cos(a),(v-.5)*thickness+y*Math.sin(a));
  });
  const m=layer(k,k.root,'sustained-current',sheet,c,`
    attribute float piece;varying vec3 f;uniform vec3 startShift,endShift;
    void main(){
      vec3 q=position+mix(startShift,endShift,uv.x);
      q.y+=.044*sin(12.*uv.x-4.*age+piece)*sin(uv.x*3.14159);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;uniform vec2 pulse;
    vec4 paint(){
      float t=age-pulse.x,x=f.x,v=abs(f.y-.5)*2.;
      float tip=t*2.24-x;
      float packet=exp(-sq((fract(x-pulse.y*t+.37*f.z)-.48)*13.));
      float a=smoothstep(.0,.11,tip)*(.28+.58*packet+.47*exp(-sq(tip*10.)));
      return vec4(mix(tint,hot,packet+.4*exp(-sq(3.*v))),a*(1.-v*v));
    }`,3);
  m.material.uniforms.pulse={value:new T.Vector2(at,period)};
  const sourceShift=new T.Vector3(),targetShift=new T.Vector3();
  m.material.uniforms.startShift={value:reverse?targetShift:sourceShift};
  m.material.uniforms.endShift={value:reverse?sourceShift:targetShift};
  if(x.key&&!x.area&&!x.focus){
    // The two ends can move independently during an interpolated walk.
    // The root may already include a rigid translation from relocate().
    const sourceAt=new T.Vector3().fromArray(k.event.source),targetAt=g.position.clone();
    const prior=k.root.userData.afterPose;
    k.root.userData.afterPose=meshes=>{
      prior?.(meshes);
      if(!meshes)return;
      const source=meshes.get(k.event.sourceKey)?.group;
      if(!source?.visible||!g.visible){m.visible=false;return;}
      sourceShift.copy(source.position).sub(k.root.position).sub(sourceAt);
      targetShift.copy(g.position).sub(targetAt);
    };
  }
  life(k,m,at,at+.12);
  return u=>{
    const p=path(u),v=reverse?1-u:u;
    p[0]+=(1-v)*sourceShift.x+v*targetShift.x;
    p[1]+=(1-v)*sourceShift.y+v*targetShift.y;
    p[2]+=(1-v)*sourceShift.z+v*targetShift.z;
    return p;
  };
}

// One batched veil made from curved ribbons, with no screen capture or
// modifications to the model, its visibility state or the board underneath.
export function gauze(x,{r=.64,h=1.6,n=9,wind=.75,slope=1.36,density=.71,c=x.c,at=x.at,bottom=.04,open=0}={}){
  const {k,g}=x;
  const count=nFor(k,n);
  const geo=sheets(count,21,5,(u,v,i)=>polar(i*tau/count+u*slope+v*8/count,
    r*(.86+.13*Math.sin(i*1.31+u*3.41)+open*u),bottom+h*u));
  const m=layer(k,g,'shifting-veil',geo,c,`
    attribute float piece;varying vec3 f;uniform vec3 flow;
    ${turn}
    void main(){
      vec3 p=position;
      float t=age-flow.x;
      p.xz=spin(flow.y*t+.12*sin(uv.x*7.+piece+t*3.))*p.xz;
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`
    varying vec3 f;uniform vec3 flow;
    vec4 paint(){
      float t=age-flow.x;
      vec2 q=f.xy;
      float a=texture2D(flowTex,vec2(.314*q.y+f.z,.51*q.x-.23*t)).r;
      float v=texture2D(flowTex,vec2(q.y*.59-.13*t,.71*q.x+a*.46)).r;
      float mask=smoothstep(.0,.33,t-q.x*.31)*smoothstep(.0,.13,q.x)*(1.-smoothstep(.67,1.,q.x));
      float fold=sin(q.y*3.14159);
      float fume=(.24+.68*a)*(.24+v*.87)*fold;
      return vec4(mix(tint,hot,v*v*.83),fume*mask*flow.z);
    }`,2,true);
  m.material.uniforms.flow={value:new T.Vector3(at,wind,density)};
  return life(k,m,at,at+.21);
}

export function orb(x,[px,py,pz],r,c=x.c,at=x.at,style='gem'){
  const m=relief(x.k,x.g,'glowing-'+style,new T.IcosahedronGeometry(1,style==='crystal'?0:2),c,{
    paint:style==='mist'?'a=.22+.56*rim+.17*hash;':'a=.95;c=mix(tint,hot,.4*rim+.37*lit+.32*hash+.29*gleam);'
  });
  m.position.set(px,py,pz);
  return animate(x.k,m,t=>{
    m.scale.setScalar(r*(.1+.9*smooth((t-at)/.3))*(.964+.036*Math.sin(4*t)));
    return fade(t,at,at+.19,1.73,2.31);
  });
}
