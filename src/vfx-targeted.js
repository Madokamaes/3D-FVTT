import * as T from 'three';
import {clamp} from './vfx-kernel.js';
import {layer,animate,fade,smooth,polar,tau,ground,flare,sparks,strokes,spectrum as ink} from './vfx-traces.js';
import {discharge,plume,prisms} from './vfx-matter.js';

const blight=ink.death,radiance=[0xffa82d,0xfff7cf];
const starburst=`vec4 paint(){
  float r=length(p),a=atan(p.y,p.x)+age*.34;
  float spike=pow(abs(cos(4.*a)),8.)*.35+.5*pow(abs(cos(2.*a)),32.);
  float edge=line(r-.37-.13*cos(a*8.),.006);
  return vec4(mix(tint,hot,.6*edge),(spike+.24+edge*.57)*sq(max(0.,1.-r)));
}`;
function sunburst(k,g,colors,at){
  const rays=[];
  for(let i=0;i<16;i++){
    const a=i*tau/16,r=i%4===0?1.11:i%2?.43:.76;
    rays.push({path:u=>[Math.cos(a)*r*u,.85+Math.sin(a)*r*u,.13+.18*Math.sin(a)*u],
      start:at,span:.19,tail:4.1,width:i%2?.046:.11,steps:8});
  }
  strokes(k,g,'beacon-star',colors,rays);
  ground(k,g,colors,1.37,t=>fade(t,at-.08,at+.05,at+.37,at+1.04),starburst);
}

function missile(k,p,kind){
  const frost=kind==='ray-of-frost',sun=kind==='guiding-bolt';
  const colors=frost?ink.ice:sun?radiance:ink.fire;
  const impact=.682,src=k.source,to=p.clone();to.y+=.84;
  const axis=to.clone().sub(src).normalize(),side=new T.Vector3(-axis.z,0,axis.x).normalize();
  const aim=(u,h=0,w=0)=>{
    const v=src.clone().lerp(to,u).addScaledVector(side,w);
    v.y+=h+(sun?.57:frost?.055:.32)*Math.sin(u*Math.PI);
    return v.toArray();
  };
  const trails=[{path:u=>aim(u),start:.128,span:.554,tail:frost?1.01:.41,width:frost?.118:sun?.145:.209,taper:.16}];
  for(let j=0;j<(frost?3:9);j++){
    const a=tau*j/(frost?3:9),r=frost?.146:.035+.017*j;
    trails.push({path:u=>{
      const f=a+u*(frost?18:sun?4.8:12.3),s=r*Math.pow(Math.sin(u*Math.PI),.55);
      return aim(u,s*Math.cos(f),s*Math.sin(f));
    },start:.129+.004*j,span:.554,tail:frost?.94:sun?.64:.43,width:j%2?.036:.066,steps:76});
  }
  strokes(k,k.root,'radiant-travel-helix',colors,trails);
  const flight=k.group('travelling-core',src);
  k.updates.push(t=>flight.position.fromArray(aim(clamp((t-.128)/.554))));
  flare(k,flight,colors,sun?.93:.62,[0,0,0],t=>fade(t,.015,.124,impact,impact+.095));
  const site=k.group('contact-'+kind,p);
  if(frost){
    const shards=[];
    for(let i=0;i<16;i++){
      const a=i*2.4;
      shards.push({at:polar(a,.17+k.rng()*.31,.02),lean:polar(a,.17+k.rng()*.54,0),
        height:.31+k.rng()*.81,width:.052+k.rng()*.11,start:impact+i*.012,span:1.21});
    }
    prisms(k,site,colors,shards);
  }else if(sun){
    sunburst(k,site,colors,impact);
    const fan=k.group('comet-head',[0,0,0],flight);
    fan.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis);
    prisms(k,fan,colors,[{at:[0,-.49,0],height:.83,width:.124,lean:[0,0,0],start:.03,span:.75}]);
  }else{
    const flame=k.group('bolt-fire',[0,0,0],flight);
    flame.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.clone().negate());
    plume(k,flame,colors,.175,.77,.015,.74);
    plume(k,site,colors,.46,1.37,.606,.98);
  }
  flare(k,site,colors,1.13,[0,.84,.09],t=>fade(t,.622,.7,.78,1.18));
  ground(k,site,colors,1.14,t=>fade(t,.57,.69,.78,1.55));
  sparks(k,site,colors,{count:72,start:impact,span:.93,radius:.09,speed:1.48,y:.84,up:1.27,gravity:3.01,trail:.067});
}

function scorching(k,list){
  const paths=[],colors=[0xff2605,0xffd451];
  const n=Math.max(3,list.length);
  // A fan of light is illustrative only. Never multiply the visual by
  // attack rolls or assume that every ray hit every target.
  for(let i=0;i<n;i++){
    const p=list[i%list.length].point,to=p.clone();
    to.y+=.86+.18*Math.sin(i*2.4);
    const dir=to.clone().sub(k.source).normalize();
    const a=i*tau/n,src=k.source.clone().addScaledVector(dir,.21);
    src.y+=.53+.47*Math.cos(a);src.z+=dir.x*Math.sin(a)*.81;src.x-=dir.z*Math.sin(a)*.81;
    const at=.277+i*.088,hit=at+.26;
    const path=u=>src.clone().lerp(to,u).toArray();
    paths.push({path,start:at,span:.26,width:.182,taper:.1,tail:1.31});
    paths.push({path:u=>k.source.clone().lerp(src,u).toArray(),start:.031,span:at-.03,width:.049,tail:.76});
    flare(k,k.root,colors,.59,src.toArray(),t=>fade(t,.051,at,at+.067,at+.32));
    flare(k,k.root,colors,.87,to.toArray(),t=>fade(t,hit-.042,hit,hit+.035,hit+.32));
  }
  strokes(k,k.root,'incinerating-fan',colors,paths);
  for(const [i,{point}] of list.entries()){
    const g=k.group('ray-debris',point);
    sparks(k,g,ink.fire,{count:72,start:.525+.088*i,spread:.19,span:.93,y:.8,speed:1.32,up:1.7,gravity:3.9});
    ground(k,g,ink.fire,.83,t=>fade(t,.41,.61+.088*i,.81+.088*i,1.62+.088*i));
  }
}

function grasp(k,p,necrotic){
  const site=k.group('grasp',p),to=p.clone();to.y+=.78;
  const paths=[],colors=necrotic?blight:[0x364fff,0xc4f8ff];
  if(!necrotic)discharge(k,k.root,colors,k.source,to,.079,.185,.48,.123);
  for(let j=0;j<17;j++){
    const a=j*2.4,d=.33+k.rng()*.28;
    const steps=necrotic?36:18;
    const path=u=>{
      const jitter=necrotic?.11*Math.sin(13*u+a):.34*Math.sin(58*u+a);
      const v=polar(a+u*(necrotic?2.45:6.72)+jitter,
        necrotic?d*(1.88-1.49*u):d*(1+.17*Math.sin(u*47+a)),
        necrotic?.08+1.17*u*u+.064*Math.sin(a+11*u):.15+1.23*u+.121*Math.cos(u*39+a));
      return v;
    };
    paths.push({path,start:.12+.021*j,span:necrotic?.67:.28,tail:necrotic?1.48:1.02,width:necrotic?.055:j%3?.055:.088,steps});
  }
  if(necrotic){
    strokes(k,site,'necrotic-black-veins',blight,paths.map(s=>({...s,width:.22})),true);
    const seed=layer(k,site,'wound-void',new T.IcosahedronGeometry(.42,3),colors,
      `varying vec3 q,v;void main(){q=position;v=normalMatrix*normal;gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));}`,
      `varying vec3 q,v;vec4 paint(){
        float n=texture2D(flowTex,q.xy*.86+age*.19).r;
        float rim=pow(1.-abs(normalize(v).z),3.);
        return vec4(mix(tint*.09,hot,rim*n),.79*smoothstep(.17,.58,n));
      }`,2,true);
    seed.position.y=.79;
    animate(k,seed,t=>{seed.scale.setScalar(.52+.63*smooth((t-.21)/.51));return fade(t,.16,.57,.94,1.42);});
  }
  strokes(k,site,necrotic?'verdigris':'grasp-arcs',colors,paths);
  sparks(k,site,colors,{count:67,start:.31,spread:.35,span:.87,y:.79,speed:1.24,up:1.05,gravity:2.7,trail:.073});
  if(!necrotic)flare(k,site,colors,1.15,[0,.84,0],t=>fade(t,.14,.25,.64,.94)*(.73+.27*Math.sin(t*66)));
  ground(k,site,colors,1.17,t=>fade(t,.14,.43,.92,1.51));
}

function knell(k,p){
  const g=k.group('death-knell',p);
  const sections=[[.039,.47],[.098,.463],[.115,.41],[.22,.373],[.25,.338],[.277,.29],[.30,.085],
    [.36,-.067],[.446,-.172],[.448,-.219],[.394,-.236],[.337,-.165],[.23,.091],[.195,.291],[.04,.367]];
  const geo=new T.LatheGeometry(sections.map(a=>new T.Vector2(...a)),k.economy?30:64);
  const bell=layer(k,g,'engraved-bell',geo,blight,
    `varying vec3 n;varying vec2 q;void main(){
      n=normalMatrix*normal;q=vec2(uv.x,position.y);gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
    `varying vec3 n;varying vec2 q;vec4 paint(){
      vec3 v=normalize(n);float a=q.x*6.283185,d=q.y;
      float rim=pow(1.-abs(v.z),2.);
      float ring=line(d+.158,.008)+line(d+.204,.015)+line(d-.28,.018)+line(d-.204,.005);
      float filigree=line(abs(d-.052)+.072*abs(sin(a*9.))-.093,.003);
      float sheen=pow(max(0.,dot(v,normalize(vec3(.46,.53,.66)))),9.);
      float strike=exp(-sq((age-.579)*6.));
      float glow=clamp((ring+filigree)*.76+rim*.5+sheen*.49+strike*.25,0.,1.);
      return vec4(mix(tint*.48,hot,glow)*1.18,.9+.10*glow);
    }`,3,true);
  animate(k,bell,t=>{
    bell.position.y=1.79+.26*(1-smooth(t/.46))+.19*smooth((t-1.02)/.77);
    bell.rotation.z=.48*Math.sin((t-.48)*11.)*(1.-smooth((t-.43)/1.03));
    bell.rotation.x=.31;
    bell.scale.setScalar(.43+.64*smooth(t/.34));
    return fade(t,.01,.27,1.16,1.95);
  });
  const rings=[];
  for(let i=0;i<6;i++)rings.push({path:u=>polar(u*tau,.41+i*.157,1.54-i*.239),
    start:.47+i*.088,span:.196,width:.073,tail:3.7,taper:0,steps:54});
  strokes(k,g,'knell-shadows',blight,rings.map(r=>({...r,width:.133})),true);
  strokes(k,g,'pealing-echo',blight,rings);
  ground(k,g,blight,1.57,t=>fade(t,.58,.91,1.14,2.04),
    `vec4 paint(){
      float r=length(p),d=r-(age-.67)*1.35;
      return vec4(mix(tint,hot,.68*line(d,.014)),(exp(-sq(d*8.))+.47*line(d+.22,.009)+.25)*(1.-smoothstep(.72,1.,r)));
    }`);
  flare(k,g,blight,.92,[0,1.48,0],t=>fade(t,.36,.52,.64,.98));
  sparks(k,g,blight,{count:49,start:.47,radius:.28,y:1.61,span:1.22,up:-.68,gravity:1.7,speed:.54});
}
export function targeted(k,list){
  const id=k.event.spellId;
  k.duration=id==='toll-the-dead'?2.58:2.29;
  if(id==='scorching-ray'){scorching(k,list);return;}
  for(const {point:p} of list){
    if(id==='inflict-wounds'||id==='shocking-grasp')grasp(k,p,id==='inflict-wounds');
    else if(id==='toll-the-dead')knell(k,p);
    else if(id==='sacred-flame'){
      const g=k.group('votive-fire',p);
      plume(k,g,[0xff8a11,0xffffbd],.53,2.54,.17,1.61);
      sunburst(k,g,radiance,.35);
      flare(k,g,radiance,1.32,[0,.31,0],t=>fade(t,.14,.35,.71,1.17));
      sparks(k,g,radiance,{count:86,start:.25,spread:.61,radius:.3,speed:.53,span:1.39,up:2.58,gravity:.31});
    }else missile(k,p,id);
  }
}
