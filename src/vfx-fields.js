import {stormBanks} from './vfx-weatherfront.js';
import {iris} from './vfx-starlight.js';
import * as T from 'three';
import {offensiveRayAxis} from './vfx-offensive-spells.js';
import {elementalConeAxis} from './vfx-elemental-spells.js';
import {layer,animate,fade,smooth,polar,tau,ground,flare,sparks,strokes,sheets,surfaceVertex,spectrum as ink} from './vfx-traces.js';
import {plume,prisms,discharge} from './vfx-matter.js';
import {weave,guardians,moonlight} from './vfx-sanctums.js';

const electric=[0x4339ff,0xbbfaff],sonic=[0x63aece,0xffefcc],glass=[0x7244cf,0xaafdfd];

function lightning(k,axis){
  const {a,b,width}=axis,g=k.group('lightning-channel',[a[0],k.area.center.y,a[1]]);
  const l=Math.hypot(b[0]-a[0],b[1]-a[1]);
  g.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);
  const from=new T.Vector3(0,.84,0),to=new T.Vector3(l,.59,0);
  discharge(k,g,electric,from,to,.105,.27,Math.min(.94,width*.9),.156);
  discharge(k,g,ink.ice,from,to,.39,.176,Math.min(.88,width*.68),.096);
  const branches=[];
  for(let j=0;j<36;j++){
    const x=k.rng()*l,z=width*(k.rng()-.5)*.88,h=.36+k.rng()*.61;
    branches.push({path:u=>[x+.23*Math.sin(15*u+j)*u,h*(1-u)+.04,z*u],width:.018+k.rng()*.051,
      start:.18+.22*x/l+.27*k.rng(),span:.097,tail:2.16,steps:11});
  }
  strokes(k,g,'lightning-ground-forks',electric,branches);
  const footprint=ground(k,g,electric,1,t=>fade(t,.09,.29,.64,1.03)*(.55+.31*Math.cos(46*t)),`
    vec4 paint(){return vec4(mix(tint,hot,.34),(.09+.56*exp(-sq(p.y*2.9)))*(1.-smoothstep(.67,1.,abs(p.y))));}`);
  footprint.scale.set(l*.5,width*.5,1);footprint.position.x=l*.5;
  flare(k,g,electric,1.44,[0,0,0],(t,m)=>{
    m.position.set(l*smooth((t-.11)/.16),.78,0);return fade(t,.1,.16,.32,.58);
  });
  k.duration=1.41;
}

function frostFan(k,axis){
  const g=k.group('rime-front',[axis.origin[0],k.area.center.y,axis.origin[1]]);
  const {direction,length:l,angle}=axis;
  g.rotation.y=-Math.atan2(direction[1],direction[0]);
  const rays=[],spires=[];
  const n=k.economy?22:49;
  for(let i=0;i<n;i++){
    const a=(i/(n-1)-.5)*angle*.98,s=k.rng(),h=k.rng();
    rays.push({path:u=>polar(a+.013*Math.sin(u*13+i),l*u,.74+(.7*h-.51)*u+.17*Math.sin(u*7+i)),
      width:.04+.102*s,start:.08+.32*s,span:.51+.21*h,tail:.68,steps:30});
    const d=l*(.39+.57*k.rng());
    spires.push({at:polar(a,d,.035),lean:polar(a,.22+h*.49,0),width:.048+s*.128,
      height:.21+1.18*s,start:.15+.62*d/l+.08*h,span:1.59});
  }
  strokes(k,g,'rime-streams',ink.ice,rays);
  prisms(k,g,ink.ice,spires);
  const geo=sheets(5,28,22,(u,v,i)=>polar((v-.5)*angle,l*u,
    .65*(1-u)+(.04+.19*i+.24*Math.sin(v*16+i+u*6))*u));
  const flow=layer(k,g,'whiteout',geo,ink.ice,surfaceVertex,`
    varying vec3 pos;vec4 paint(){
      float u=pos.x,v=pos.y,n=texture2D(flowTex,vec2(.42*u-age*.81,v*1.18+pos.z*.38)).r;
      float front=smoothstep(.02,.39,(age-.03)*1.91-u+.24*n);
      float wave=exp(-sq((u-age*1.48+.14*n)*6.3));
      return vec4(mix(tint,hot,n),(.073+.26*smoothstep(.41,.98,n)+.41*wave)*front);
    }`);
  animate(k,flow,t=>fade(t,.03,.27,.77,1.48));
  k.duration=2.58;
}

// A sphere of curved panes implodes, separates at the seams and bursts out.
// The stage remains strictly inside the actual public footprint.
function shatter(k,g,r){
  const slices=k.economy?10:17,rows=7;
  const geo=sheets(rows*slices,4,3,(u,v,i)=>{
    const a=(i%slices+u)*tau/slices,band=Math.floor(i/slices);
    const b=(band+v)/rows*Math.PI;
    const t=a+.18*b+.046*Math.sin(13*b+a*3);
    return polar(t,r*.63*Math.sin(b),r*.55*Math.cos(b));
  });
  const m=layer(k,g,'shattering-resonator',geo,glass,
    `attribute float piece;varying vec3 pos;
    void main(){
      float n=fract(piece*.61803),f=max(0.,age-.43-n*.063);
      float wave=smoothstep(.0,.67,f);
      vec3 q=position*(.37+.63*smoothstep(.04,.26,age)-.24*smoothstep(.29,.43,age)+wave*(.54+n*.72));
      q.y+=.8+(n-.32)*wave*2.43-f*f*.83;
      q.xz+=vec2(cos(piece*19.),sin(piece*19.))*wave*.5;
      pos=vec3(uv,n);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,
    `varying vec3 pos;
    vec4 paint(){
      float u=min(min(pos.x,pos.y),min(1.-pos.x,1.-pos.y));
      float edge=line(u,.007),fracture=line(pos.x-pos.y+.041*sin(pos.y*16.+pos.z*12.),.004);
      float pulse=exp(-sq((age-.46)*12.));
      float shard=pow(.5+.5*cos(pos.z*14.+age*9.+pos.x),5.);
      return vec4(mix(tint,hot,.65*edge+.29*shard+.37*pulse),
        .033+.43*edge+.14*fracture+.21*pulse+.23*shard);
    }`);
  animate(k,m,t=>fade(t,.041,.19,.73,1.35));
  flare(k,g,glass,r*1.26,[0,.84,0],t=>fade(t,.36,.45,.5,.84));
  const cuts=[];
  for(let i=0;i<48;i++){
    const a=i*2.4,s=k.rng(),h=.3+1.77*k.rng();
    cuts.push({path:u=>polar(a+.018*Math.sin(u*35),r*u,.78+(h-.78)*u),width:.03+.06*s,
      start:.41+.09*s,span:.22,tail:1.56,steps:9});
  }
  strokes(k,g,'acoustic-fractures',glass,cuts);
  ground(k,g,glass,r,t=>fade(t,.31,.51,.78,1.49));
  sparks(k,g,glass,{start:.46,count:143,span:1.24,y:.75,speed:r*1.45,up:1.86,gravity:3.21});
  k.duration=1.96;
}

function thunder(k,g,r){
  // A compressed front crosses the footprint from the public caster side.
  const src=k.source,d=g.position.clone().sub(src);
  g.rotation.y=-Math.atan2(d.z,d.x);
  const geo=sheets(4,16,27,(u,v,i)=>[(.12-u*.57-.21*i)*r,
    .05+(1.51+.25*Math.cos(11*v))*Math.sin(u*2.71),r*(2*v-1)]);
  const wind=layer(k,g,'sonic-pressure-front',geo,sonic,
    `attribute float piece;varying vec3 pos;uniform float radius;
    void main(){
      vec3 q=position;
      q.x+=radius*(-1.45+3.65*smoothstep(.0,1.14,age))+.044*sin(17.*uv.y+age*12.);
      q.y*=.98-.19*piece;
      pos=vec3(uv,piece);gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,
    `varying vec3 pos;vec4 paint(){
      float u=pos.x,n=texture2D(flowTex,vec2(u*.41-age*.75,pos.y+.09*pos.z)).r;
      float ridge=exp(-sq((u-.12-.14*n)*21.))+.45*line(u-.51-.13*n,.012);
      return vec4(mix(tint,hot,.9*ridge),(.31*n+.75*ridge)*(1.-smoothstep(.42,1.,u)));
    }`);
  wind.material.uniforms.radius={value:r};
  animate(k,wind,t=>fade(t,.02,.28,.82,1.18));
  const paths=[];
  for(let j=0;j<53;j++){
    const h=k.rng(),z=(k.rng()-.5)*r*2;
    paths.push({path:u=>[(u*2-1)*r,.08+.52*h+u*u*h,z+.12*Math.sin(u*5+j)],
      start:.23+.24*h,span:.42,tail:.67,width:.034+.079*k.rng()});
  }
  strokes(k,g,'wind-shear',sonic,paths);
  ground(k,g,sonic,r,t=>fade(t,.14,.31,.66,1.16),`vec4 paint(){
    float w=p.x-(age-.48)*3.89;
    return vec4(mix(tint,hot,.61),exp(-sq(3.4*w))*.51+line(w+.22,.017)*.56);
  }`);
  k.duration=1.69;
}

export function hail(k,g,r,height=6){
  const count=k.economy?32:79;
  const shards=[],fallen=[],paths=[],spots=k.area?.sample(count)??Array.from({length:count},(_,i)=>
    new T.Vector3(...polar(i*2.4,r*.92*Math.sqrt(k.rng()),0)).add(g.position));
  stormBanks(k,g,r,height*.91,ink.ice);
  const gale=sheets(k.economy?3:6,18,18,(u,v,i)=>[(2*u-1)*r,height*(.88+i*.02),(2*v-1)*r]);
  const cloud=layer(k,g,'frost-front',gale,ink.ice,surfaceVertex,`varying vec3 pos;
    vec4 paint(){
      vec2 p=pos.xy*2.-1.;
      vec2 q=p*.62+vec2(.21*age,-.12*age)+pos.z*.079;
      float n=texture2D(flowTex,q).r+.27*texture2D(flowTex,q*3.17).r;
      return vec4(mix(vec3(.023,.041,.096),hot,n*n*.61),.25*smoothstep(.07,.61,n+.23-length(p)));
    }`,2,true);
  animate(k,cloud,t=>fade(t,0,.33,1.43,2.21));
  for(const [i,p] of spots.entries()){
    const q=p.clone().sub(g.position),s=.36+.63*k.rng(),start=.02+i/spots.length*1.56,span=.35+.13*s;
    const at=q.toArray(),lean=[-Math.min(r*.13,.64),0,Math.min(r*.09,.35)];
    shards.push({at,lean,height:Math.min(height*.21,1.55)*s,drop:height*.84,width:s*.27,start,span});
    paths.push({path:u=>[q.x+(1-u)*lean[0],q.y+height*.84*(1-u)*(.99+.44*u),q.z+(1-u)*lean[2]],
      width:.08+.11*s,start,span,tail:.42,steps:7,taper:.25});
    fallen.push({at,lean:polar(i*2.4,.08+s*.29,0),height:.31+.44*s,width:.22*s,start:start+span-.08,span:.73});
    for(let j=0;j<3;j++){
      const a=j*tau/3+i;
      paths.push({path:u=>[q.x+Math.cos(a)*u*.49,q.y+.61*s*Math.sin(u*2.3),q.z+Math.sin(a)*u*.49],
        width:.037,start:start+span-.029,span:.23,tail:.68,steps:8});
    }
  }
  prisms(k,g,ink.ice,shards,true);prisms(k,g,ink.ice,fallen);
  strokes(k,g,'slanting-hail',ink.ice,paths);
  ground(k,g,ink.ice,r,t=>fade(t,.02,.61,1.82,2.74),`vec4 paint(){
    float n=texture2D(flowTex,p*.73+vec2(-age*.15,age*.23)).r;
    return vec4(mix(tint,hot,n*.33),(.16+.38*n*n)*(1.-smoothstep(.71,1.,length(p))));
  }`);
  k.duration=2.91;
}

export function strike(k,g,r,h=7.5){
  iris(k,g,new T.Vector3(0,h*.95,0),new T.Vector3(0,1,0),r,ink.gold,.001,.19,.74,1.62);
  iris(k,g,new T.Vector3(0,.06,0),new T.Vector3(0,1,0),r,ink.gold,.3,.49,1.04,2.36);
  const heat=[0xff5a05,0xffef8a],rays=[];
  for(let j=0;j<36;j++){
    const a=j*2.4,d=r*(.09+.74*k.rng()),s=k.rng();
    rays.push({path:u=>polar(a+.12*u,d*(1-.24*u),h*.95*(1-u)+.07),
      start:.079+.17*s,span:.34,tail:.84,width:.027+.135*s,taper:.28,steps:16});
  }
  strokes(k,g,'sundering-shaft',ink.gold,rays);
  plume(k,g,heat,r*.94,h*.97,.095,1.36,true);
  plume(k,g,ink.fire,r,2.99,.43,1.64);
  flare(k,g,heat,r*1.61,[0,.52,0],t=>fade(t,.35,.46,.55,1.06));
  ground(k,g,heat,r,t=>fade(t,.24,.51,.98,2.11),`vec4 paint(){
    float r=length(p),a=atan(p.y,p.x);
    float sun=pow(.5+.5*cos(a*16.),9.)*.5+line(r-.76,.01);
    return vec4(mix(tint,hot,sun+.13),(1.-r*.59+sun)*(1.-smoothstep(.83,1.,r)));
  }`);
  sparks(k,g,ink.fire,{count:148,start:.48,span:1.72,spread:.38,y:.12,radius:r*.46,
    speed:r*.51,up:3.87,gravity:4.19,trail:.079,width:.023});
  k.duration=2.75;
}

const fields={shatter,shockwave:(k,g)=>thunder(k,g,k.area.radius),hail,strike,weave,guardians,moonlight};
export function field(k,{component,held}){
  const id=k.event.spellId;
  if(!k.area)return false;
  if(component==='ray'){
    const axis=offensiveRayAxis(k.event);if(!axis)return false;
    lightning(k,axis);return true;
  }
  if(component==='cone'){
    const axis=elementalConeAxis(k.event);if(!axis)return false;
    frostFan(k,axis);return true;
  }
  const {minX,maxX,minZ,maxZ}=k.area.bounds;
  const g=k.group('area-'+id,[(minX+maxX)/2,k.area.center.y,(minZ+maxZ)/2]);
  const r=Math.max(.1,(maxX-minX)/2,(maxZ-minZ)/2);
  if(!Object.hasOwn(fields,component))return false;
  if(held){
    k.root.userData.heldField=true;
    k.duration=3.45;
  }
  fields[component](k,g,r);
  return true;
}
