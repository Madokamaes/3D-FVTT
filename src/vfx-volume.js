import {skyfall} from './vfx-skyfall.js';
import * as T from 'three';
import {makeVfxKit} from './vfx-kernel.js';
import {fade,flare,layer,sheets,spectrum as ink,strokes,tau,animate} from './vfx-traces.js';
import {pressureShell,vapor} from './fireball.js';

const silver=[0x477bce,0xe6ffff];

// A bright leader branches at points on the actual conductor. Each return
// stroke gets a new path but keeps the same end points and cross section.
function lightning(k,v) {
  const rays=[],r=k.rng,L=v.length,w=Math.min(v.height,v.width);
  for(const [pulse,at] of [.15,.245,.46].entries()){
    const phase=r()*tau;
    const axis=u=>{
      const f=w*Math.sin(Math.PI*u)**.55;
      return [L*u,f*(.22*Math.sin(u*24+phase)+.094*Math.sin(u*97)+.041*Math.cos(u*274+phase)),
        f*(.22*Math.cos(u*31+phase)+.08*Math.cos(u*119+phase)+.03*Math.sin(u*373))];
    };
    const width=w*(pulse===1?.29:.18);
    rays.push({path:axis,start:at,span:.088,tail:2.28,width,steps:184,taper:.08},
      {path:axis,start:at,span:.093,tail:4.4,width:width*3.1,steps:184,alpha:.23,taper:.13});
    for(let i=0;i<(k.economy?13:32);i++){
      const x=r()*.89,a=r()*tau,span=.009+.079*r(),[ox,oy,oz]=axis(x);
      const y=.47*w*Math.cos(a),z=.47*w*Math.sin(a);
      rays.push({path:u=>{
        const f=u*(1-u)*w*.22;
        return [ox+L*u*Math.min(1-x,span),oy+(y-oy)*u+f*Math.sin(51*u+a),oz+(z-oz)*u+f*Math.cos(33*u)];
      },start:at+.087*x,span:.045+r()*.06,tail:2.4+r(),width:w*(.028+r()*.059),steps:22});
    }
  }
  strokes(k,k.root,'forked-return-strokes',ink.spark,rays);
  for(const [x,start] of [[0,.03],[L,.207]]) {
    flare(k,k.root,ink.spark,w*2.15,[x,0,0],t=>fade(t,start,start+.075,.31,.78));
  }
  k.duration=1.1;
}

// One batch of faceted crystals. Their tips fly down distinct radii of
// the cone, or in every direction from the focus of a shatter spell.
function crystals(k,g,cone) {
  const dirs=[],r=k.rng, count=k.economy?62:154;
  for(let i=0;i<count;i++){
    const a=r()*tau,x=cone?1:r()*2-1,d=cone?.49*Math.sqrt(r()):Math.sqrt(1-x*x);
    dirs.push(new T.Vector3(x,d*Math.cos(a),d*Math.sin(a)));
  }
  const axes=[];
  const geo=sheets(count,6,2,(u,v,i)=>{
    axes.push(...dirs[i].toArray());
    const dir=dirs[i].clone().normalize(),b=new T.Vector3(0,0,1).cross(dir).normalize();
    const c=dir.clone().cross(b);
    const w=v===.5?.012*(.35+.65*Math.sin(i*4.7)**2):0;
    return dir.multiplyScalar((v-.5)*(cone?.118:.17)).addScaledVector(b,w*Math.cos(u*tau))
      .addScaledVector(c,w*Math.sin(u*tau)).toArray();
  });
  geo.setAttribute('axis',new T.Float32BufferAttribute(axes,3));
  const m=layer(k,g,'splinter-front',geo,cone?ink.ice:silver,`
    attribute float piece;attribute vec3 axis;varying vec3 key;
    void main(){
      float s=fract(piece*.618),j=fract(piece*.791);
      float u=clamp((age-${cone?'.13':'.21'}-j*${cone?'.47':'.13'})/(.39+.62*s),0.,1.);
      float travel=(1.-pow(1.-u,2.))*(.46+.47*fract(piece*.317));
      float size=smoothstep(0.,.17,u)*(1.-smoothstep(.52,1.,u));
      vec3 p=position*size*(.38+1.17*s)+axis*travel;
      key=vec3(uv,size);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`
    varying vec3 key;
    vec4 paint(){
      float facet=fract(floor(key.x*6.)*.618+step(.5,key.y)*.52);
      float edge=1.-smoothstep(.01,.065,abs(fract(key.x*6.)-.5));
      return vec4(mix(tint,hot,facet*facet+.24*edge),key.z*(.23+.34*facet));
    }`,4);
  animate(k,m,t=>fade(t,.1,.19,1.04,1.62));
}

function breath(k,v,flow,cold) {
  const g=k.group('breath');
  g.scale.setScalar(v.length);
  const colors=cold?ink.ice:ink.fire;
  const jet=vapor(g,flow,k.economy,cold?'cold':'fire');
  k.updates.push(t=>{jet.uniforms.age.value=t-.09;jet.mesh.visible=t>.09&&t<1.64;});
  const paths=Array.from({length:k.economy?42:108},()=>{
    const a=k.rng()*tau,d=.49*Math.sqrt(k.rng()),s=k.rng(),bend=(s-.5)*1.43;
    return {path:u=>[u,d*u*Math.cos(a+bend*u),d*u*Math.sin(a+bend*u)],
      start:.115+.52*k.rng(),span:.32+.27*s,tail:.18+.48*s,width:.003+.012*s,steps:18};
  });
  strokes(k,g,'streamers',colors,paths);
  flare(k,g,colors,.32,[.04,0,0],t=>fade(t,0,.14,.57,1.02));
  if(cold)crystals(k,g,true);
  k.duration=1.73;
  return jet.mesh.material;
}

function shatter(k,v) {
  const g=k.group('fracture');
  g.scale.setScalar(v.radius);
  const shell=pressureShell(g,0xaceaff);
  k.updates.push(t=>shell(.04+.96*(1-(1-Math.min(1,Math.max(0,t-.19)/.32))**2),1.8*fade(t,.19,.23,.39,.8)));
  flare(k,g,silver,1.68,[0,0,0],t=>fade(t,.04,.22,.28,.69));
  // The membrane contracts first, then splits into independently rotating
  // plates. Edges follow the mesh in local space even seen from underneath.
  const panes=layer(k,g,'rupture',new T.IcosahedronGeometry(1,k.economy?1:2),
    [0x5940d8,0x83faff],`
    varying vec3 bary;varying float sheen;
    void main(){
      int corner=gl_VertexID%3;
      bary=corner==0?vec3(1,0,0):corner==1?vec3(0,1,0):vec3(0,0,1);
      float rnd=fract(float(gl_VertexID/3)*.61803);
      float t=smoothstep(.19,.71,age-.13*rnd);
      float r=.5*smoothstep(.0,.13,age)-.23*smoothstep(.11,.21,age)+t*(.31+.38*rnd);
      float a=t*(rnd-.5)*1.8;
      vec3 p=position*r;
      p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
      sheen=pow(.5+.5*cos(rnd*44.+age*13.),6.);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`
    varying vec3 bary;varying float sheen;
    vec4 paint(){
      float d=min(bary.x,min(bary.y,bary.z));
      float edge=1.-smoothstep(0.,max(.006,fwidth(d)),d);
      return vec4(mix(tint,hot,.28+.67*sheen),.034+.15*sheen+.58*edge);
    }`,3);
  animate(k,panes,t=>fade(t,.02,.115,.36,.97));
  crystals(k,g,false);
  k.duration=1.52;
  return shell.material;
}

function thunder(k,v) {
  const g=k.group('compression');
  g.scale.set(v.length,v.height,v.width);
  if(v.centered)g.position.x=-v.length/2;
  const paths=[];
  for(let i=0;i<85;i++){
    const y=k.rng()-.5,z=k.rng()-.5;
    paths.push({path:u=>[u,y*(.55+.45*u),z*(.55+.45*u)],start:.12+.17*k.rng(),
      span:.26+.19*k.rng(),tail:.43,width:.007+.014*k.rng(),steps:8});
  }
  strokes(k,g,'pressure-lines',silver,paths);
  const front=layer(k,g,'sonic-front',sheets(3,40,40,(u,v)=>[0,u-.5,v-.5]),silver,`
    attribute float piece;varying vec3 q;
    void main(){
      float t=clamp((age-.09-piece*.104)/.52,0.,1.);
      float d=length(position.yz);
      vec3 p=vec3(t+sin(3.14159*t)*(.18-.41*d),position.yz*(.52+.48*t));
      q=vec3(position.yz,t);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,`
    varying vec3 q;
    vec4 paint(){
      float n=texture2D(flowTex,q.xy*1.3-age*.31).r;
      float d=length(q.xy)+.08*(n-.5)-.415;
      float edge=exp(-abs(d)*47.);
      return vec4(mix(tint,hot,edge),sin(q.z*3.14159)*(.54*edge+.27*n)*(1.-smoothstep(.41,.5,length(q.xy))));
    }`,3);
  animate(k,front,t=>fade(t,.08,.16,.57,.83));
  k.duration=1.1;
}

export function directedBurst(event,economy,flow) {
  const stage=skyfall(event,economy);
  if(stage)return stage;
  const {volume:v,element,spellId}=event;
  const bolt=v.kind==='line'&&element==='lightning';
  const jet=v.kind==='cone'&&(element==='cold'||element==='fire');
  const wave=v.kind==='cube'&&element==='thunder';
  const fracture=v.kind==='sphere'&&element==='thunder';
  if(!bolt&&!jet&&!wave&&!fracture)return;
  const k=makeVfxKit(event,{colors:silver},{economy});
  k.root.position.fromArray(v.origin);
  k.root.rotation.set(0,-v.direction,v.pitch,'YXZ');
  const extra=bolt?lightning(k,v):jet?breath(k,v,flow,element==='cold'):wave?thunder(k,v):shatter(k,v);
  k.root.name='volume-'+(spellId??element);
  const color=bolt?0x654dff:jet&&element==='fire'?0xff651e:0x53baff;
  const reach=bolt?v.width*2:fracture?v.radius:v.length*.52;
  const lightAt=(light,t)=>{
    const u=Math.min(1,Math.max(0,(t-.11)/(bolt?.14:.53)));
    const x=fracture?0:v.length*(u-(v.centered?.5:0));
    light.position.set(x,0,0).applyQuaternion(k.root.quaternion).add(k.root.position);
    light.color.setHex(color);
    light.distance=reach*3.5;
    const pulse=bolt?fade(t,.09,.17,.25,.46)+fade(t,.44,.48,.53,.77)
      :jet?fade(t,.06,.24,.62,1.38):fade(t,.07,.22,.34,.77);
    light.intensity=Math.min(32,reach*reach*2.9)*pulse;
  };
  return {group:k.root,duration:k.duration,update:k.update,lightAt,dispose(){
    extra?.dispose();
    k.dispose();
  }};
}
