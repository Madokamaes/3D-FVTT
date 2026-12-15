import * as T from 'three';
import {animate,fade,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,surfaceVertex,tau} from './vfx-traces.js';
import {assembly,relief,sign} from './vfx-forms.js';
import {chains,heart} from './vfx-grace.js';
import {axisOf} from './vfx-weather.js';

const bronze=[0x9b561d,0xffeb94],dream=[0x302b92,0xb8dbff],rose=[0xdc3977,0xffbada];
const groundMist=`vec4 paint(){
  float r=length(p),f=texture2D(flowTex,p*.64+vec2(.045*age,.01)).r;
  float a=exp(-sq((r-.78-.057*f)*16.));
  return vec4(mix(tint,hot,.34*f),(.57*a+.23*f)*(1.-smoothstep(.86,1.,r)));
}`;
const starfield=`
  varying vec2 q;
  vec4 paint(){
    vec2 p=abs(q);
    float a=exp(-sq(p.x*16.))*exp(-p.y*3.)+exp(-sq(p.y*16.))*exp(-p.x*4.);
    return vec4(mix(tint,hot,.82),a+.64*exp(-dot(q,q)*12.));
  }`;

function sleep(k,g,r){
  sign(k,g,'crescent-moon',[0xffae49,0xffefad],Math.min(.88,.37*r),1.76,
    'd=max(length(p)-.61,.54-length(p-vec2(.255,.234)));');
  const stars=sheets(k.economy?19:39,1,1,(u,v,i)=>polar(i*2.4,r*(.22+.67*k.rng()),k.rng()));
  // Each star is a single billboard. Share a centre across its four vertices.
  const a=stars.attributes.position;
  for(let i=0;i<a.count;i+=4)for(let j=1;j<4;j++)a.setXYZ(i+j,a.getX(i),a.getY(i),a.getZ(i));
  const sky=layer(k,g,'drowsy-starlight',stars,dream,`
    attribute float piece;varying vec2 q;
    void main(){
      vec3 p=position;
      float u=.23*age+piece*2.4;p.y=.17+p.y*1.18+.17*sin(u*4.);
      p.xz=mat2(cos(u),sin(u),-sin(u),cos(u))*p.xz;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      q=uv*2.-1.;
      mv.xy+=q*(.12+.08*sin(piece+age*2.5));
      gl_Position=projectTrace(mv);
    }`,starfield);
  animate(k,sky,t=>fade(t,.02,.42,2.05,2.83));
  for(let i=0;i<2;i++){
    const z=sign(k,g,'sleep-breath',dream,.194+i*.048,1.51+.32*i,`
      d=min(max(abs(q.y-.44)-.089,q.x-.48),seg(p,vec2(.43,.43),vec2(-.43,-.43))-.085);`,{at:.16+i*.17});
    z.position.x=.69+.24*i;
  }
  ground(k,g,dream,r,t=>fade(t,.03,.53,2.19,2.86),groundMist);
}

function slow(k,g,r){
  const hub=k.group('hourglass-frame',[0,1.21,0],g);
  hub.rotation.x=-.22;hub.rotation.z=-.14;
  const frame=assembly(put=>{
    for(const s of [-1,1]){
      put(new T.CylinderGeometry(.407,.395,.062,32),[0,.584*s,0],[1,1,1]);
      put(new T.TorusGeometry(.376,.026,6,36),[0,.52*s,0],[1,1,1],[Math.PI/2,0,0]);
    }
    for(let i=0;i<4;i++)put(new T.CylinderGeometry(.024,.025,1.11,7),polar(tau*(i+.5)/4,.374,0),[1,1,1]);
  });
  const mount=relief(k,hub,'brass-timekeeper',frame,bronze,{motion:'q.y+=.06*sin(t*1.86);'});
  const glass=sheets(2,22,31,(u,v,i)=>polar(v*tau,.024+.296*Math.sin(u*1.963)**1.54,(i?1:-1)*u*.533));
  const bulbs=relief(k,hub,'hourglass-crystal',glass,ink.silver,{
    motion:'q.y+=.06*sin(t*1.86);',paint:'c=mix(tint,hot,.46+gleam*.44);a=.12+rim*.52+gleam*.27;',order:4});
  const sand=sheets(3,18,24,(u,v,i)=>i===2?polar(v*tau,.012,u*.384-.34)
    :i?polar(v*tau,.015+.276*u,u*.315):polar(v*tau,.274*u,-.345-u*.162));
  const grains=relief(k,hub,'falling-sand',sand,bronze,{motion:'q.y+=.06*sin(t*1.86);',
    paint:'c=mix(tint,hot,.41+hash*.48+.09*sin(t*22.+local.y*45.));'});
  for(const m of [mount,bulbs,grains])animate(k,m,t=>fade(t,.01,.36,2.18,2.91));
  const dial=ground(k,g,[0x7050cd,0xffdfa4],r,t=>fade(t,.01,.48,2.06,2.81),`vec4 paint(){
    float a=atan(p.y,p.x)+age*.32,r=length(p);
    float ticks=pow(.5+.5*cos(24.*a),31.)*smoothstep(.72,.74,r)*(1.-smoothstep(.87,.89,r));
    return vec4(mix(tint,hot,ticks),ticks+.45*line(r-.91,.007)+.19*(1.-smoothstep(.64,.99,r)));
  }`);
  dial.position.y=.048;
}

function hold(k,g,large){
  chains(k,g,{large});
  sign(k,g,'padlock',ink.mind,.367,1.53,`
    float hoop=abs(length(p-vec2(0.,.21))-.309)-.081;
    float body=max(q.x-.462,abs(p.y+.208)-.343);
    float hole=min(length(p+vec2(0.,.147))-.113,max(q.x-.053,abs(p.y+.274)-.13));
    d=min(max(hoop,.085-p.y),max(body,-hole));`,{at:.38});
  if(large){
    const spikes=assembly(put=>{
      for(let i=0;i<6;i++)put(new T.OctahedronGeometry(1),polar(i*tau/6,.8,.283),[.08,.61,.08],[0,0,.11]);
    });
    const m=relief(k,g,'monster-shackles',spikes,[0x3a1949,0xffb1f9],{
      motion:'q.y*=smoothstep(.11,.59,t);',paint:'a=step(.01,local.y);'});
    animate(k,m,t=>fade(t,.06,.43,2.06,2.81));
  }
  ground(k,g,ink.mind,large?1.34:.92,t=>fade(t,.05,.39,1.84,2.69));
}

function terror(k,g,r){
  const axis=k.area?axisOf(k,true):null;
  const parent=axis?.g??g;
  const w=axis?.w??r,l=axis?.l??r;
  const c=[0x260b30,0xe65179];
  const face=layer(k,parent,'howling-shade',new T.PlaneGeometry(2,2),c,`
    varying vec2 p;
    void main(){
      p=position.xy;
      vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
      mv.xy+=p*length(modelMatrix[0].xyz);
      gl_Position=projectTrace(mv);
    }`,`varying vec2 p;
    vec4 paint(){
      vec2 u=p;
      float n=texture2D(flowTex,p*.67+vec2(0.,age*.24)).r;
      u.x+=(n-.5)*.21*smoothstep(.13,.74,-u.y);
      float x=abs(u.x);
      float d=length(vec2(u.x*(1.-.37*u.y),u.y*.69))-.57;
      float eyes=length(vec2(x-.235,(u.y-.201-.39*(x-.21))*1.61));
      float mouth=length((u+vec2(0.,.262))*vec2(1.66,1.));
      float light=exp(-sq((eyes-.142)*19.))+.6*exp(-sq((mouth-.29)*18.));
      float glow=smoothstep(.11,.22,eyes)*smoothstep(.24,.32,mouth);
      vec3 mask=mix(tint*.09,hot,(.21+n*.51)*glow+.37*light);
      float v=1.-smoothstep(-.19,.11,d+.17*(n-.48));
      return vec4(mask,v*(.56+.47*n)*smoothstep(-.97,-.35,p.y));
    }`,4,true);
  face.position.y=1.28;
  animate(k,face,t=>{face.scale.setScalar(Math.min(.94,.46*w));return fade(t,.16,.45,1.33,2.03);});
  if(axis){
    k.updates.push(t=>{
      const u=smooth((t-.06)/.87);
      face.position.x=l*(.21+.49*u);face.scale.multiplyScalar(.47+.53*u);
    });
    const paths=[];
    for(let i=0;i<21;i++){
      const s=(i/20*2-1)*.91;
      paths.push({path:u=>[u*l,.41+.49*u*Math.sin(u*8+i)+.36*Math.sin(u*Math.PI),u*w*s],
        start:.019+.047*Math.sin(i)**2,span:.64,tail:1.37,width:.057});
    }
    strokes(k,parent,'black-shrieks',c,paths.map(a=>({...a,width:.21})),true);
    strokes(k,parent,'terror-rays',c,paths);
  }
  ground(k,g,c,r*1.27,t=>fade(t,.02,.44,1.76,2.68),groundMist);
}

function silence(k,g,r){
  const m=relief(k,g,'silenced-air',new T.SphereGeometry(r,48,21,0,tau,0,Math.PI/2),ink.silver,
    {motion:'q.y*=.65;',paint:`
      float s=shape.y;
      float pulse=line(s-.064,.002)+line(s-.107,.002)+line(s-.159,.002);
      c=mix(tint,hot,.49+rim*.39);a=.049+rim*.41+pulse*.34;`});
  animate(k,m,t=>fade(t,.05,.55,2.21,2.88));
  sign(k,g,'muted-sound',ink.silver,.79,1.69,`
    float speaker=max(max(-.53-p.x,p.x+.053),q.y-max(.19,.56+.99*p.x));
    float crossMark=abs(abs(p.x-.36)-q.y)*.707-.057;
    d=min(speaker,max(crossMark,max(abs(p.x-.36),q.y)-.22));`);
}

function hypnotize(k,g,r){
  const geo=sheets(3,48,14,(u,v,i)=>polar(tau*u,r*v*(.81+i*.054),.23+i*.47+.18*Math.sin(u*6.28*4+v*3+i)*v));
  const pattern=layer(k,g,'weaving-colour',geo,ink.mind,surfaceVertex,`varying vec3 pos;
    vec4 paint(){
      float a=pos.x*6.283185,r=pos.y,t=age*.78+pos.z*1.02;
      float x=cos(4.*a-19.*r+t);
      float y=sin(a*6.+cos(t)*5.*r);
      float f=exp(-sq((x-.53*y)*6.));
      vec3 c=.57+.43*cos(vec3(0.,2.09,4.18)+r*8.+a*3.+t);
      return vec4(c,(.059+.52*f)*smoothstep(.04,.27,r)*(1.-smoothstep(.79,.99,r)));
    }`);
  animate(k,pattern,t=>fade(t,.02,.41,2.08,2.85));
  const disc=sign(k,g,'trance',ink.mind,.97,1.39,`
    float a=atan(p.y,p.x)+.87*age;
    d=max(abs(sin(a-11.*r))*.12-.034,r-.67);`);
  disc.position.z=.14;
}
export function mind(k,{g,r}){
  const id=k.event.spellId;
  if(id==='sleep')sleep(k,g,r);
  else if(id==='slow')slow(k,g,r);
  else if(id.startsWith('hold-'))hold(k,g,id==='hold-monster');
  else if(id==='charm-person'){
    sign(k,g,'heart',rose,.387,1.57,heart);
    for(let i=0;i<3;i++){
      const s=sign(k,g,'heart-motes',rose,.14,.36+i*.18,heart,{at:.07+.16*i,hold:.69+i*.25,end:1.23+i*.28,drift:.93,under:true});
      k.updates.push(t=>{s.position.x=.56*Math.cos(t*3.4+i*2.1);s.position.z=.47*Math.sin(t*3.4+i*2.1);});
    }
    ground(k,g,rose,1.01,t=>fade(t,.01,.51,1.67,2.36));
  }else if(id==='fear')terror(k,g,r);
  else if(id==='silence')silence(k,g,r);
  else if(id==='hypnotic-pattern')hypnotize(k,g,r);
  else if(id==='confusion'){
    for(let i=0;i<5;i++){
      const mark=sign(k,g,'bewilderment',ink.mind,.38+.12*(i%2),1.24+.34*(i%2),`
        float hook=abs(length(p-vec2(0.,.261))-.268)-.084;
        d=min(max(hook,min(-p.x,.239-p.y)),seg(p,vec2(.028,.017),vec2(.0,-.179))-.081);
        d=min(d,length(p+vec2(0.,.448))-.113);`,{at:.08+i*.043});
      const [x,,z]=polar(i*tau/5,r*.58,0);
      mark.position.x=x;mark.position.z=z;
    }
    ground(k,g,ink.mind,r*1.14,t=>fade(t,.02,.38,1.94,2.72),groundMist);
  }else if(id==='bane'){
    const c=[0x73032f,0xff5489];
    sign(k,g,'misfortune',c,.39,1.54,`
      d=min(max(q.y-.09,q.x-.34),abs(max(q.x-.48,max(p.y-.47,.67*q.x-.55-p.y)))-.052);`);
    sparks(k,g,c,{start:.183,radius:.41,y:1.42,span:1.23,speed:.27,up:-.73,gravity:1.44,trail:.17});
    ground(k,g,c,1.06,t=>fade(t,.01,.41,1.81,2.52));
  }
}
