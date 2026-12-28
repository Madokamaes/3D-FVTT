import * as T from 'three';
import {animate,fade,ground,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,turn} from './vfx-forms.js';
import {arcColors,circle,embers,gauze,life,list,nFor,orb,pool,ripple,shine,spirals} from './vfx-lit.js';
import {combatNatureEndpoints,combatNatureTravel} from './vfx-combat-nature-spells.js';
import {axisOf} from './vfx-weather.js';
import {discharge,plume,prisms} from './vfx-matter.js';

function cards(x,frame){
  const {k,c}=x,{g,l,w}=frame;
  const geo=assembly(put=>{
    for(let i=0;i<nFor(k,32);i++){
      const dx=.46+k.rng()*.53;
      const p=[dx*l,.29+k.rng()*1.26,(k.rng()-.5)*1.83*w*dx];
      put(new T.BoxGeometry(.251,.349,.018),p,[1,1,1],[0,0,0],i*2,p);
      for(let d of [-1,1]){
        put(new T.OctahedronGeometry(1),[p[0],p[1],p[2]+d*.012],[.079,.111,.011],[0,0,0],i*2+1,p);
        put(new T.BoxGeometry(.026,.026,.027),[p[0]+d*.087,p[1]+d*.131,p[2]],[1,1,1],[0,0,.77],i*2+1,p);
      }
    }
  });
  const m=relief(k,g,'spray-of-cards',geo,c,{
    motion:`float j=floor(i*.5);
      float u=clamp((t-.033-.27*fract(.614*j))/.704,0.,1.);
      q-=pivot;
      q.xz=spin(6.*u+2.*j)*q.xz;q.xy=spin(4.6*u-j)*q.xy;
      q+=mix(vec3(.0,.88,.0),pivot,u);
      q.y+=.241*sin(3.14159*u)-.526*smoothstep(.7,1.,u);
      alpha=smoothstep(0.,.081,u)*(1.-smoothstep(.81,1.,u));`,
    paint:'c=mod(i,2.)==0.?vec3(.95,.806,.619):mod(floor(i*.5),2.)==1.?tint:vec3(.023,.019,.061);'
  });
  life(k,m,.017,.137,.9,1.19);
}

function selectedCards(x){
  const {k,c}=x;
  if(!x.i&&combatNatureTravel(k.event)){
    const from=k.group('card-source',k.source);
    const ends=combatNatureEndpoints(k);
    const paper=assembly(put=>{
      for(const [j,dest] of ends.entries()){
        const p=dest.clone().sub(k.source);p.y+=.832;
        for(let i=0;i<5;i++){
          const point=p.toArray();
          put(new T.BoxGeometry(.169,.251,.019),point,[1,1,1],[0,0,0],j*5+i,point);
        }
      }
    });
    const m=relief(k,from,'cards-travel-fan',paper,c,{
      motion:`float j=mod(i,5.),u=clamp((t-.041-.031*j)/.541,0.,1.);
        q-=pivot;q.xy=spin(7.*u+j*1.31)*q.xy;
        q+=pivot*u;q.y+=(.16+j*.109)*sin(u*3.14159);
        alpha=sin(3.14159*u);`,
      paint:'c=mod(i,2.)<1.?hot:tint;'
    });
    life(k,m,.029,.21,.661,.77);
  }
  shine(x,[0,.86,.038],.817,.632);
  embers(x,{radius:.18,y:.84,start:.57,up:.954,gravity:2.73});
  pool(x,.591,.42);
}

function directed(x){
  const {k,c,form,hue}=x;
  const acid=form==='brew',breath=form==='breath',ice=hue==='ice',rainbow=hue==='prism';
  const frame=k.area&&axisOf(k,!acid);
  if(!frame){
    if(form==='cards'&&!k.area){selectedCards(x);return;}
    if(k.area){ripple(x,{n:19,r:x.r,h:.53});pool(x);return;}
    gauze(x,{r:.59,n:7,h:1.76,density:.78});
    if(breath)plume(k,x.g,c,.71,1.43,.23,1.51);
    else spirals(x,{r:.72,turns:.491,n:6});
    return;
  }
  const {g,l,w}=frame;
  if(form==='cards'){cards(x,frame);return;}
  const n=nFor(k,rainbow?18:27);
  const geometry=sheets(n,34,6,(u,v,i)=>{
    const roll=tau*i/n;
    const z=rainbow?(i%6)/2.73-.92:(i/(n-1)*2.-1.)*.941;
    const span=v-.5;
    const h=.82+u*(.539*Math.cos(i*2.41)+.13*Math.sin(11.*u+i));
    return [l*u,acid?h+.569*Math.sin(Math.PI*u)-.58*u+span*.27:h+span*(.31+u*.46),w*u*z+span*Math.cos(roll)*.36];
  });
  const jet=layer(k,g,'rolling-breath',geometry,c,`
    varying vec3 f; attribute float piece;
    void main(){
      f=vec3(uv,piece);
      vec3 q=position;
      q.y+=uv.x*.136*sin(uv.x*9.+piece*1.38-age*13.);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec3 f;
    vec4 paint(){
      float u=f.x,v=f.y,i=f.z;
      float a=texture2D(flowTex,vec2(u*.771-age*1.34,i*.34+v*.29)).r;
      float b=texture2D(flowTex,vec2(u*1.71-age*2.4,i*.22+v*.43+a*.39)).r;
      float w=(a+b)*.5;
      float energy=w-.39*abs(2.*v-1.);
      float tip=smoothstep(.0,.23,age*1.93-u+.44*w-.239);
      float tail=1.-smoothstep(.43,1.81,age*1.93-u-.47*w);
      float edge=sin(v*3.14159);
      vec3 body=${rainbow?'vec3(.52)+.46*cos(i*1.0472+vec3(0.,2.094,4.188))':'tint'};
      vec3 col=mix(body*.71,${rainbow?'vec3(1.)':'hot'},smoothstep(.29,.82,energy)*${rainbow?'.44':'1.'});
      return vec4(col,.88*tip*tail*edge*smoothstep(.031,.52,energy));
    }`,3,true);
  life(k,jet,.014,.18,.69,1.372,form==='glacier'?.21:ice?.64:breath?.83:.92);
  strokes(k,g,'spray-tracers',c,list(n,(i,f)=>({
    path:u=>[l*u,.81+u*((i%7)*.16-.43)-(acid?.53*u:0),w*u*(1.83*f-.921)],
    span:.491,start:.017+.24*k.rng(),width:.066,tail:.43
  })));
  if(ice){
    const tall=form==='glacier';
    prisms(k,g,c,list(tall?69:38,(_,f)=>{
      const u=.23+k.rng()*.74;
      return {at:[u*l,.024,(2.*f-1.)*w*.91*u],height:(tall?1.52:.71)*(.39+.69*k.rng()),width:(tall?.227:.107)*(.56+k.rng()*.61),
        lean:[.41*u,.0,(f-.5)*.331],start:.037+.43*u,span:tall?1.87:1.21};
    }));
  }
  if(acid||rainbow||breath){
    const m=ground(k,g,c,1.,t=>fade(t,.136,.643,1.61,2.31),`
      vec4 paint(){
        float u=p.x*.5+.5;
        float n=texture2D(flowTex,p*vec2(.671,.347)+.114*age).r;
        float v=abs(p.y);
        float glow=(1.-smoothstep(.48,.95,v))*smoothstep(.0,.22,age*1.68-u);
        vec3 pigment=${rainbow?'vec3(.51)+.43*cos(p.y*3.14+vec3(.0,2.1,4.2))':'tint'};
        return vec4(mix(pigment,hot,n*n*.54),(.19+.62*n)*glow);
      }`);
    m.position.x=l*.5;m.scale.set(l*.5,w,1);
  }
}

function weather(x){
  const {k,g,r,c,form}=x;
  const rain=form==='rain',flurry=form==='iceVolley',storm=form==='storm';
  const n=nFor(k,flurry?39:rain?142:184);
  const snow=assembly(put=>{
    for(let i=0;i<n;i++){
      const p=polar(2.399*i,r*.936*Math.sqrt(k.rng()),0);
      const size=flurry?.098+k.rng()*.107:rain||storm?.014:.024+k.rng()*.029;
      put(flurry?new T.IcosahedronGeometry(size,1):new T.OctahedronGeometry(size),p,[1,rain?9.:storm?3.4:flurry?1:1.47,1],[0,0,.23],i);
    }
  });
  life(k,relief(k,g,'weather-front',snow,c,{
    motion:`float u=${flurry?'clamp((t-.02-.43*fract(i*.518))/ .529,0.,1.)':'fract(t*(.916+.33*fract(i*.31))+i*.627)'};
      q.y+=(1.-u)*${flurry?'3.13':'2.46'};
      q.x+=(1.-u)*${flurry?'-.46':rain?'-.62':'-1.'};
      ${!flurry&&!rain?'q.xz=spin(t*.57)*q.xz;':''}
      alpha=smoothstep(.0,.17,u)*(1.-smoothstep(.91,1.,u));`,
    paint:'c=mix(tint,hot,.59+.33*lit);a=.81;'
  }),.018,.28,1.74,2.29);
  if(!rain){
    gauze(x,{r:r*.771,h:flurry?.831:1.71,n:13,density:flurry?.69:1.17,wind:1.67,slope:4.13});
    if(flurry){
      embers(x,{count:83,radius:r*.738,start:.57,spread:.353,up:1.783,speed:.729,gravity:4.73});
      ripple(x,{r,h:.21,n:26,at:.59});
    }
  }
  if(storm){
    for(let j=0;j<4;j++)discharge(k,g,c,new T.Vector3(...polar(j*1.57,r*.53,2.71)),new T.Vector3(.01,.026,0),.12+j*.21,.09,.72,.163);
    orb(x,[0,.91,0],.461,c,.173,'mist');circle(x,r,7,.79);
  }
  pool(x,r,.78);
}

function funnel(x){
  const {k,g,c,r,form}=x;
  const big=form==='cyclone';
  const geometry=sheets(11,41,7,(u,v,i)=>{
    const a=tau*i/11+u*6.41+v*.94;
    return polar(a,r*(.093+u*.824+.061*Math.sin(24.*u+i)),.026+u*(big?2.91:2.33));
  });
  const m=layer(k,g,'dust-funnel',geometry,c,`
    varying vec3 f; attribute float piece;
    ${turn}
    void main(){
      vec3 q=position;
      q.xz=spin(-age*3.87)*q.xz;
      q.x+=.18*sin(age*2.49+q.y*2.3);
      q.y*=smoothstep(.0,.44,age);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec3 f;
    vec4 paint(){
      float n=texture2D(flowTex,f.xy*vec2(.91,.287)+vec2(f.z*.54-.65*age,-.174*age)).r;
      float t=texture2D(flowTex,vec2(f.x*.71-age*.49,n*.47+f.y*.21)).r;
      float w=n*t;
      return vec4(mix(tint*.46,hot,.12+1.24*w),(.21+.89*w)*sin(f.y*3.14159)*(1.-smoothstep(.72,1.,f.x)));
    }`,2,true);
  life(k,m);
  spirals(x,{n:6,r:r*.16,turns:1.71,close:-3.72,span:.92,top:2.21});
  embers(x,{radius:r*.31,up:3.14,gravity:1.41,speed:.567,count:74});
  pool(x,r,.66);
}

export function collapse(x){
  const {k,g,r,c}=x;
  const cracks=[];
  const debris=assembly(put=>{
    for(let i=0;i<nFor(k,72);i++){
      const p=polar(2.399*i,r*(.21+.723*k.rng()),.041);
      const size=.089+.153*k.rng();
      put(new T.DodecahedronGeometry(size),p,[1.34,.67,1.03],[.41,i,.22],i);
    }
  });
  life(k,relief(k,g,'rupturing-rock',debris,c,{
    motion:`float u=clamp((t-.096-.141*fract(i*.413))/.793,0.,1.);
      q-=pivot;q.xy=spin(u*i*.11)*q.xy;q+=pivot*(1.+.073*u);
      q.y+=(.586+.619*fract(i*.542))*sin(3.14159*u)-.15*u;
      alpha=smoothstep(.0,.086,u)*(1.-smoothstep(.661,1.,u));`,
    paint:'c=mix(tint*.39,hot,.19*lit+.126*hash+.11*rim);'
  }));
  for(let i=0;i<13;i++){
    cracks.push({path:u=>polar(tau*i/13+.112*Math.sin(u*16.71+i),r*u,.037),start:.054+.081*k.rng(),span:.31,width:.096,tail:3.91,steps:9});
  }
  strokes(k,g,'fault-lines',c,cracks);
  embers(x,{start:.23,spread:.31,radius:r*.46,up:2.08,speed:r*.57,count:97,gravity:4.71});
  gauze(x,{h:.741,n:11,r:r*.73,density:.74,slope:.61});
  ripple(x,{r,at:.083,span:.351,n:13});
}

function meteors(x){
  const {k,g,c}=x;
  const stones=assembly(put=>{
    for(let i=0;i<6;i++){
      const p=polar(i*tau/6,.863,1.174);
      put(new T.DodecahedronGeometry(.123),p,[1,1,1],[0,0,0],i);
      put(new T.IcosahedronGeometry(.147),p,[1,1,1],[0,0,0],i+.5);
    }
  });
  life(k,relief(k,g,'meteor-satellites',stones,c,{
    motion:'q.xz=spin(1.96*t)*q.xz*smoothstep(.0,.54,t);q.y+=.314*cos(floor(i)*1.57+t*2.4);',
    paint:'c=mix(tint*.63,hot,fract(i)>.1?.41:.18+.47*gleam);a=fract(i)>.1?.34:.94;'
  }));
  const train=sheets(6,17,3,(u,v,i)=>polar(i*tau/6-.83*u,.863,1.174+.21*(v-.5)*(1.-u)));
  const m=layer(k,g,'molten-tails',train,c,`
    varying vec2 f;attribute float piece;
    ${turn}
    void main(){
      vec3 q=position;q.xz=spin(1.96*age)*q.xz*smoothstep(.0,.54,age);
      q.y+=.314*cos(piece*1.57+age*2.4-uv.x);
      f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,'varying vec2 f;vec4 paint(){return vec4(mix(tint,hot,(1.-f.x)*.72),sin(3.14159*f.y)*(1.-f.x));}');
  life(k,m);embers(x,{radius:.49,up:2.41,gravity:1.11,speed:.66});
}

function fireworks(x){
  const {r}=x;
  for(let i=0;i<arcColors.length;i++){
    const mid=polar(i*tau/6,.497*r,.821+.94*Math.sin(i*1.271)**2);
    const b={...x,g:x.k.group('spark-fountain',mid,x.g),c:arcColors[i],at:.21+.119*i};
    shine(b,[0,0,0],1.291,b.at);
    embers(b,{y:.03,radius:.059,up:2.07,gravity:5.81,speed:1.781,spread:.086,count:46,start:b.at,trail:.127});
    ripple(b,{n:14,h:.041,r:.734,at:b.at,span:.363});
  }
}

export function tempest(x){
  const {k,g,c,r,form}=x;
  switch(form){
    case 'spray':case 'cards':case 'breath':case 'glacier':case 'brew':directed(x);break;
    case 'blizzard':case 'iceVolley':case 'rain':case 'storm':weather(x);break;
    case 'twister':case 'cyclone':funnel(x);break;
    case 'quake':collapse(x);break;
    case 'meteors':meteors(x);break;
    case 'fireworks':fireworks(x);break;
    case 'gust':
      strokes(k,k.root,'gust-of-wind',c,list(11,(i,f)=>({
        path:journey(k,g.position.clone().add(new T.Vector3(.0,.14+1.326*f,.396*Math.sin(i))),.169*Math.cos(i*1.39),.211*Math.sin(i)),
        span:.37,start:.01+.031*i,tail:.76,width:.072
      })));
      spirals(x,{r:.782,n:4,turns:.496,top:1.237,span:.396,start:.32});break;
    case 'pyre':case 'tend':
      plume(k,g,c,form==='pyre'?.837:r*.746,form==='pyre'?2.61:1.617,.07,2.226);
      embers(x,{radius:.429,count:84,speed:.74,up:3.12,gravity:.86});
      pool(x,r,.84);break;
    case 'poisonLight':case 'cloud':{
      const glow=form==='poisonLight';
      gauze(x,{r:r*.721,h:glow?2.187:1.74,wind:.398,n:17,density:glow?.623:1.37,open:.27});
      gauze(x,{r:r*.364,h:1.419,wind:-.683,n:9,density:.78});
      if(glow){
        circle(x,r,3,.641);
        const crests=assembly(put=>{
          for(let i=0;i<3;i++)put(new T.RingGeometry(.24*r,.63*r,21,3,i*tau/3-.588,1.176),[0,.058,0],[1,1,1],[-1.57,0,0],i);
        });
        life(k,relief(k,g,'radiant-sickness',crests,c,{motion:'q.xz=spin(.41*t)*q.xz;',paint:'a=.417;c=mix(tint,hot,.47+.36*hash);'}));
      }else embers(x,{count:61,width:.043,radius:r*.643,up:1.74,gravity:.74});
      pool(x,r,.864);break;
    }
    case 'acidOrb':{
      const core=orb(x,[0,.971,0],.341,c,.079);
      animate(k,core,t=>fade(t,.014,.32,.468,.526));
      for(let j=0;j<2;j++){
        const splash={...x,at:.374+.159*j};
        ripple(splash,{h:.287,r:r*(j?.73:.96),n:28,span:.379,at:splash.at});
        embers(splash,{start:splash.at,y:.466,width:.047,trail:.091,radius:.19,speed:r*1.69,up:3.01,gravity:6.67,count:67});
      }
      shine(x,[0,.653,.11],r*.638,.517);
      pool(x,r,.932);gauze(x,{r:r*.689,h:1.25,density:.694,at:.46});break;
    }
    default:return false;
  }
  return true;
}
