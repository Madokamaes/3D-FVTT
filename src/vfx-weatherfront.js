import * as T from 'three';
import {fade,ground,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,turn} from './vfx-forms.js';
import {circle,embers,life,list,nFor,ripple,shine,tones} from './vfx-lit.js';
import {discharge} from './vfx-matter.js';
import {wave} from './vfx-gesture.js';
import {axisOf} from './vfx-weather.js';

export function lightning(x){
  const {k,g,r,c}=x;
  const height=x.height??Math.min(3.28,1.86+r*.32);
  // Nested slices through a moving density field. Fade the overhead bank
  // when looking down, so the visible actors below remain unobscured.
  const slices=k.economy?4:8;
  const storm=sheets(slices,18,16,(u,v,i)=>{
    const x=2*u-1,z=2*v-1,d=x*x+z*z;
    return [r*x,height+.65*(i/(slices-1)-.5)*(1-.47*d)+.089*Math.sin(5*x-7*z),r*z];
  });
  const cloud=layer(k,g,'thunderhead',storm,c,`
    attribute float piece;varying vec3 f;varying float viewY;
    void main(){
      f=vec3(uv*2.-1.,piece/${(slices-1).toFixed(1)});
      vec3 q=position;q.xz*=smoothstep(-.07,.412,age);
      q.y+=.08*sin(5.*f.x+4.*f.y+2.63*age);
      viewY=abs(normalize(cameraPosition-modelMatrix[3].xyz).y);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;varying float viewY;
    vec4 paint(){
      vec2 p=f.xy;
      float d=length(p),t=age;
      vec2 q=p*.64+vec2(.11*f.z+.066*t,.037*t-.08*f.z);
      float n=texture2D(flowTex,q).r;
      float b=texture2D(flowTex,2.37*q+vec2(.11*n,-.071*t)).r;
      float v=texture2D(flowTex,5.24*q+.19*b).r;
      float grain=.51*n+.31*b+.18*v;
      float density=grain+.42-.89*d-.61*sq(f.z-.5);
      float strike=exp(-sq((t-.47)*39.))+.73*exp(-sq((t-.609)*59.))+.52*exp(-sq((t-.73)*36.));
      float pulse=pow(max(.0,sin(t*2.64+q.x*5.1)),7.);
      float halo=exp(-d*d*10.);
      vec3 col=mix(vec3(.004,.006,.023),vec3(.286,.338,.473),clamp(.22+f.z*.51+.21*v-.53*density,0.,1.));
      col+=mix(tint,hot,grain)*(.76*strike+.16*pulse)*(.28+1.6*halo);
      float a=smoothstep(.07,.38,density)*(1.-smoothstep(.82,1.,d));
      a*=mix(1.,.16,smoothstep(.52,.91,viewY))*(1.-.39*smoothstep(.83,1.38,t));
      return vec4(col,a*${k.economy?'.57':'.34'});
    }`,2,true);
  life(k,cloud,.013,.33);
  stormBanks(k,g,r,height,c);
  const top=new T.Vector3(0,height-.05,0);
  discharge(k,g,c,top,new T.Vector3(0,.034,0),.393,.216,.62,.081);
  for(let i=0;i<3;i++){
    const p=new T.Vector3(...polar(i*2.094+.37,r*.74,.071));
    discharge(k,g,c,new T.Vector3(0,.17,0),p,.519+.019*i,.065,.21,.071);
  }
  for(let i=0;i<5;i++){
    const a=i*2.4;
    discharge(k,g,c,new T.Vector3(0,height*(.63+.05*i),0),
      new T.Vector3(...polar(a,r*(.52+.3*k.rng()),height*(.13+.41*k.rng()))),.42+.037*i,.113,.31,.033);
  }
  shine(x,[0,height-.274,0],1.46,.461);
  shine(x,[0,.22,0],2.08,.554);
  wave(x,{r:r*.98,at:.482});
  embers(x,{start:.486,radius:.13,y:.03,up:2.79,width:.017,count:77,speed:1.74,gravity:6.27});
  circle({...x,at:.43},r,0,0,.32);
  const rain=sheets(nFor(k,85),1,1,(u,v,i)=>{
    const a=i*2.4,d=r*Math.sqrt((i*.649)%1)*.82;
    const p=polar(a,d,height*.68);
    return [p[0]+.012*(v-.5)+.025*u,p[1]+.16*u,p[2]];
  });
  life(k,layer(k,g,'storm-rain',rain,c,`attribute float piece;varying float a;
    void main(){
      float s=fract(piece*.711-age*1.67);
      vec3 q=position;q.y+=${(height*.72).toFixed(4)}*(s-.938);
      a=sin(s*3.14159)*uv.x;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying float a;vec4 paint(){return vec4(hot,.49*a);}`),.32,.69);
}

// Billows occupy several depths around the storm lip. Their edges diffuse
// into the overhead volume so shallow views cannot see a stack of slices.
export function stormBanks(k,g,r,height,c){
  const geo=sheets(k.economy?16:31,1,1,(u,v,i)=>{
    const d=.76*Math.sqrt((i*.613)%1);
    return polar(i*2.4,d*r,height-.21*d+.11*Math.sin(i*5.13));
  });
  const bank=layer(k,g,'storm-scud',geo,c,`
    attribute float piece;uniform float size;varying vec3 st;
    void main(){
      vec3 p=position;
      p.xz*=smoothstep(-.05,.46,age);
      vec4 mv=modelViewMatrix*vec4(p,1.);
      mv.xy+=(uv-.5)*vec2(size,size*.59)*(.76+.21*cos(piece*4.11+age*1.21));
      st=vec3(uv-.5,piece);gl_Position=projectTrace(mv);
    }`,`varying vec3 st;
    vec4 paint(){
      vec2 p=st.xy;
      vec2 a=p*.78+vec2(st.z*.17,.13*age);
      float n=texture2D(flowTex,a).r*.71+texture2D(flowTex,2.7*a).r*.29;
      float shade=smoothstep(.03,.51,.54+n*.47-length(p)*1.7);
      float pulse=exp(-sq((age-.467)*24.))+.73*exp(-sq((age-.616)*34.));
      vec3 col=mix(vec3(.011,.02,.052),hot*.49,n*n*(.82+p.y)+.62*pulse);
      return vec4(col,.53*shade*(1.-smoothstep(.35,.49,length(p))));
    }`,2,true);
  bank.material.uniforms.size={value:Math.min(3,r*.94)};
  life(k,bank,.01,.39);
}

function whirlpool(x){
  const {k,g,r,c}=x;
  const bottom=ground(k,g,c,r,t=>fade(t,.03,.44,1.81,2.39),`
    vec4 paint(){
      float d=length(p),a=atan(p.y,p.x),b=a+age*2.9+d*8.;
      float n=texture2D(flowTex,vec2(.7*d,.18*sin(b*3.))+.036*age).r;
      float foam=pow(max(.0,sin(b*4.+n*2.)),6.);
      vec3 col=mix(tint*.27,hot,.26*foam+.21*n+.49*exp(-sq(23.*(d-.83))));
      return vec4(col*(.039+smoothstep(.079,.61,d)),.88*(1.-smoothstep(.83,.998,d)));
    }`);
  bottom.material.blending=T.NormalBlending;
  const n=nFor(k,7);
  const water=sheets(n,k.economy?41:78,8,(u,v,i)=>{
    const a=i*tau/n+u*5.34;
    const d=r*(.104+.659*u+.197*v);
    return polar(a,d,.042+(.08+.33*u)*v+.082*Math.sin(14.*u+i)*v);
  });
  const m=layer(k,g,'spiraling-breakers',water,c,`
    attribute float piece;varying vec3 f;${turn}
    void main(){
      float t=age,u=uv.x;
      vec3 q=position;
      q.xz=spin(-t*(1.83-.73*u))*q.xz*smoothstep(-.03,.46,t-.171*u);
      q.y+=.093*uv.y*sin(t*5.+u*17.+piece);
      q.y*=smoothstep(.03,.63,t);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      vec2 q=vec2(2.1*f.x+.36*age,f.y*.47+f.z);
      float n=texture2D(flowTex,q).r;
      float foam=smoothstep(.68,1.,f.y+.24*n);
      float ripple=pow(max(0.,sin(f.y*24.+n*7.-age*4.)),5.);
      float tips=smoothstep(.0,.11,f.x)*(1.-smoothstep(.68,1.,f.x));
      vec3 col=mix(tint*.76,hot,.11+.21*ripple+.72*foam);
      return vec4(col,(.47+foam*.51+.25*n)*tips*(1.-smoothstep(.94,1.,f.y)));
    }`,2,true);
  life(k,m,.071,.39);
  const drops=assembly(put=>{
    for(let i=0;i<nFor(k,71);i++){
      const p=polar(i*2.39,(.59+.25*k.rng())*r,.11);
      put(new T.OctahedronGeometry(1),p,[.018,.054,.018],[0,i,-.53],i);
    }
  });
  life(k,relief(k,g,'circling-spray',drops,c,{
    motion:`float f=fract(t*1.4+i*.491);q.xz=spin(-2.1*t+.43*f)*q.xz;
      q.y+=.74*sin(f*3.14)*(.41+.59*fract(i*.341));alpha=sin(f*3.14);`,
    paint:'c=hot;a=.83;'
  }),.283,.62);
  wave(x,{r:r*.98,span:.89});
}

function windWall(x){
  const {k,c,r}=x;
  const axis=k.area&&axisOf(k),g=axis?.g??x.g;
  const length=axis?.l??tau*r*.76,w=Math.min(axis?.w??.26,.41);
  const point=(u,y,d)=>axis?[u*length,y,d]:polar(u*tau,r*.76+d,y);
  const n=nFor(k,22);
  const bands=sheets(n,k.economy?24:52,3,(u,v,i)=>{
    const rise=i/n,turn=2.71*u+i;
    return point(u,.09+1.92*rise+Math.sin(turn*2)*.09+(v-.5)*(i%3?.059:.237),w*.71*Math.sin(3*turn));
  });
  const flow=layer(k,g,'shearing-front',bands,c,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 q=position;
      q.y+=.097*sin(age*7.+uv.x*9.+piece*.27);
      q.y*=smoothstep(.016,.541,age-.27*uv.x);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float a=fract(f.x-(.53+.27*sin(f.z*4.1))*age+.367*f.z);
      float streak=exp(-sq((a-.53)*5.4));
      float n=texture2D(flowTex,vec2(f.x-.57*age,f.y*.25+.76*f.z)).r;
      float fog=sin(f.y*3.14159)*(.11+.83*streak+.29*n);
      return vec4(mix(tint,hot,.28+.55*streak),fog*(.63+.27*n));
    }`,3);
  life(k,flow,.02,.32);
  const debris=assembly(put=>{
    for(let i=0;i<nFor(k,58);i++){
      const p=point(k.rng(),.04,w*(k.rng()-.5));
      put(new T.OctahedronGeometry(1),p,[.058,.031,.013],[0,i*3,.72],i);
    }
  });
  life(k,relief(k,g,'caught-leaves',debris,tones.leaf,{
    motion:`float f=fract(t*(.621+.13*sin(i))+i*.227);
      q-=pivot;q.xy=spin(t*9.+i)*q.xy;q+=pivot;
      q.y+=f*2.26;q.x+=.174*sin(10.*f+i);
      alpha=sin(3.14*f);`,paint:'c=mix(tint,hot,.22+.72*lit);'
  }),.121,.56);
  const lift=list(nFor(k,31),(i,f)=>({
    path:u=>point((f+.054*Math.sin(u*6.))* .9+.042,.034+2.01*u,.053*Math.sin(i+u*tau)),
    span:.413+.24*k.rng(),start:.144+k.rng()*.26,width:i%5?.048:.123,tail:1.62
  }));
  strokes(k,g,'updraft',c,lift);
}

function shock(x){
  const {k,g,c,r}=x;
  const n=nFor(k,36);
  for(let i=0;i<3;i++)wave(x,{r,at:.21+.118*i,span:.66,edge:.067,h:.052+.077*i,c:i===1?tones.dusk:c});
  const crest=sheets(2,k.economy?52:107,8,(u,v,i)=>polar(tau*u,r*(.91+.056*v),v*(.63+.17*Math.cos(39*u+i))));
  const front=layer(k,g,'pressure-wave-crest',crest,c,`
    attribute float piece;varying vec3 f;
    void main(){
      float t=clamp((age-.203-.109*piece)/.543,0.,1.);
      vec3 q=position;
      q.xz*=1.-(1.-t)*(1.-t);
      q.y*=sin(t*3.14159);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float a=texture2D(flowTex,vec2(6.*f.x,f.y*.41-age*.91)).r;
      float hit=sin(3.14159*clamp((age-.203-.109*f.z)/.543,0.,1.));
      vec3 h=f.z>.5?vec3(.45,.17,1.):hot;
      return vec4(h,hit*(.36+.73*a)*(1.-smoothstep(.14,.96,f.y)));
    }`,4);
  life(k,front,.19,.33,.743,.92);
  const shards=assembly(put=>{
    for(let i=0;i<n;i++){
      const size=k.rng()*.107+.043,pos=polar(i*tau/n,(.27+.57*k.rng())*r,.024);
      put(new T.IcosahedronGeometry(1,0),pos,[size,size*.67,size*.89],[i,i*.56,0],i);
    }
  });
  life(k,relief(k,g,'foundation-chip',shards,tones.earth,{
    motion:`float v=clamp((age-.36-.11*fract(i*.341))/.69,0.,1.);
      q-=pivot;q.xy=spin(v*7.+i)*q.xy;q+=pivot;
      q.xz*=.54+v*.691;
      q.y+=sin(v*3.14)*(.276+.752*fract(.283*i));alpha=sin(v*3.14);`
  }),.29,.44,.89,1.34);
  ripple(x,{at:.19,span:.54,r,n:34});embers(x,{start:.336,count:95,speed:r*1.36,up:2.28,gravity:5.38});
  shine(x,[0,.54,0],1.84,.274);
}

export function weatherfront(x){
  switch(x.id){
    case 'call-lightning':lightning(x);break;
    case 'wind-wall':windWall(x);break;
    case 'maelstrom':whirlpool(x);break;
    case 'destructive-wave':shock(x);break;
    default:return false;
  }
  return true;
}
