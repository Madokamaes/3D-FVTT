import * as T from 'three';
import {layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {journey,relief,sign,tubes} from './vfx-forms.js';
import {circle,current,embers,life,list,seal,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {healingPlus} from './vfx-restoration.js';
import {comet,wave} from './vfx-gesture.js';
import {volition} from './vfx-volition.js';

// The five lines and the notes use the same 3D arch. Notes are cut from a
// distance field in view space to keep the stems readable from overhead.
const note=`float d=length(vec2((p.x+.24)*.83,p.y+.44+(p.x+.24)*.35))-.231;
  d=min(d,max(abs(p.x)-.068,abs(p.y-.12)-.58));
  d=min(d,max(abs(p.x-.213)-.246,abs(p.y-.548+.33*p.x)-.098));`;
function music(x,chorus=false){
  const {k,g,c,at}=x;
  const from=k.source.clone(),to=g.position.clone();to.y+=1.11;
  const solo=from.distanceToSquared(to)<.28;
  const path=journey(k,to,.61,-.37);
  const point=(u,h)=>solo?polar(u*tau*1.21,.75,h+.39+1.22*u):path(u,.13*Math.sin(10*u),h);
  const staff=list(5,(i)=>({
    path:u=>point(u,(i-2)*.077),width:.021,span:.62,start:at+.04,steps:55,tail:1.23,taper:.17
  }));
  strokes(k,solo?g:k.root,'singing-staff',c,staff);
  const count=chorus?5:8;
  const geo=sheets(count,1,1,(u,v,i)=>point((i+.67)/(count+.64),.049*((i*5)%7-2)));
  const m=layer(k,solo?g:k.root,'flying-quavers',geo,c,`
    attribute float piece;varying vec2 p;varying float amp;
    void main(){
      float u=age-.045-piece*.079;
      vec4 pos=modelViewMatrix*vec4(position,1.);
      p=2.*uv-1.;
      amp=smoothstep(.0,.123,u)*(1.-smoothstep(.38,.78,u));
      pos.xy+=p*amp*${chorus?'.14':'.185'};
      pos.y+=.14*u+.033*sin(8.*u);
      gl_Position=projectTrace(pos);
    }`,`
    varying vec2 p;varying float amp;
    vec4 paint(){
      ${note}
      return vec4(mix(tint,hot,.86),amp*(1.-smoothstep(-.021,.063,d)+.24*exp(-max(.0,d)*11.)));
    }`,5);
  life(k,m,.027,.187,1.13,1.62);
  if(chorus)healingPlus(k,g,.583+.05*x.i);
  else sign(k,g,'inspiration',c,.39,1.57,note.replace('float d=','d='),{at:.56});
  shine(x,[0,1.15,0],.93,.69);
  spirals(x,{n:4,top:1.21,r:.59,start:.57,span:.61,turns:.41});
  embers(x,{start:.616,y:.68,radius:.31,gravity:.34,up:1.49});
  if(!chorus)circle({...x,at:.51},.64,5,.34,.36);
}

function lyre(x){
  const {k,g,c,r}=x;
  effigy(x,'resonating-lyre',({ball,rod,curve,ring,gem})=>{
    ball([0,.59,0],[.37,.15,.093],4);
    ball([0,.57,.087],[.095,.08,.029],3);
    ring([0,.57,.107],[.119,.092,.058],2);
    for(const d of [-1,1]){
      const a=[0,.48,0],b=[.32*d,1.337,0];
      curve([a,[.29*d,.56,0],[.46*d,.81,0],[.483*d,.999,0],[.38*d,1.171,0],b],.084,.039,4);
      gem(b,[.077,.157,.052],2);
    }
    rod([-.39,1.248,0],[.39,1.248,0],.044,.044,4);
    for(let j=-3;j<=3;j++)rod([.066*j,.624,.086],[.091*j,1.247,.047],.007,.007,2,j+5);
  },{position:[0,.32,.407],unit:1.02,pose:`
    if(j>0.)q.x+=.023*sin(86.*t+j)*sin((q.y-.624)*5.)*exp(-3.*max(.0,t-.056*j));
    q.y+=.05*sin(4.*t);q*=.57+.43*alive;`});
  for(let i=0;i<3;i++)wave(x,{at:.114+i*.221,r,span:.86,force:i===1?.56:1});
  const coil=tubes(5,78,4,(u,i)=>[...polar(tau*u,r*.79,.28+.082*i+.166*Math.sin(u*6.283*3)),.009]);
  life(k,relief(k,g,'circle-of-fifths',coil,c,{motion:'q.xz=spin(.65*age)*q.xz;q.y*=smoothstep(.016,.54,age);',paint:'a=.76;'}));
  circle(x,r,7,.24,.63);embers(x,{radius:r*.76,up:1.31,count:72});
}

function mockery(x){
  const {g,k,c}=x;
  const to=g.position.clone();to.y+=1.26;
  const path=journey(k,to,.23,.2);
  strokes(k,k.root,'barbed-laughter',c,list(3,i=>({
    path:u=>path(u,.073*(i-1),.127*(i-1)+.088*(4*Math.abs(u*6%1-.5)-1)),
    start:.059+.051*i,width:.064,span:.31,steps:36,tail:1
  })));
  sign(k,g,'taunting-mouth',c,.52,1.58,`
    d=abs(length(p)-.701)-.049;
    d=min(d,seg(vec2(q.x,p.y),vec2(.14,.13),vec2(.422,.287))-.056);
    if(p.y<-.081)d=min(d,abs(length(vec2(p.x,(p.y+.063)*1.04))-.42)-.062);
    if(p.y<-.066)d=min(d,abs(p.y+.114)-.041+.94*max(0.,q.x-.394));
    if(p.y<-.132&&length(p)<.44)d=min(d,abs(fract(p.x*5.+.5)-.5)*.2-.02);`,{at:.286,hold:.886,end:1.31});
  strokes(k,g,'taunts',c,list(12,(i,f)=>({
    path:u=>[Math.cos(tau*f)*(.36+.47*u),1.66+Math.sin(tau*f)*(.36+.47*u),.16],width:.06,
    start:.351+.049*(i%3),span:.229,tail:1.52
  })));
  shine(x,[0,1.27,.09],.85,.373);
}

function dissonance(x){
  const {k,g,c}=x;
  const to=g.position.clone();to.y+=1.18;
  for(const d of [-1,1]){
    const b=to.clone();b.z+=.26*d;
    comet(x,{end:b,at:.08+.039*d,bend:.18+d*.3,side:d*.72,width:.134,turns:.85,depth:.16,span:.48,core:true});
    const whispers=list(5,(i,f)=>({
      path:u=>[Math.sin(u*2.7)*(.29+f*.43),1.28+.52*Math.cos(u*2.7),d*(.27+.047*i)],
      start:.48+i*.052,width:.044,span:.317,tail:1.17
    }));
    strokes(k,g,'dissonance',d===1?c:tones.blood,whispers);
  }
  wave(x,{h:1.23,r:.87,at:.51,tilt:1.4});
  embers(x,{start:.53,radius:.27,y:1.2,speed:1.85,up:.07});
}

function entranced(x){
  const {k,g,c,at}=x;
  const path=current(x,{count:2,thickness:.038,at,period:.82,bend:.51,side:(x.i-1)*.18});
  flareAt(k,c,path,.436+at);
  sign(k,g,'mesmerizing-eye',c,.39,1.61,`
    vec2 a=spin(age*-2.31)*p;
    d=abs(length(vec2(p.x,1.56*p.y))-.692)-.041;
    if(length(p)<.41) d=min(d,abs(fract(5.*r-atan(a.y,a.x)/6.283)-.5)*.2-.035);
  `,{at:at+.29});
  circle(x,.61,5,.57,.22);
}

function flareAt(k,c,path,at){
  const b=k.group('resonance',path(.94));
  shine({k,g:b,c},[0,0,0],.71,at);
}

function compulsion(x){
  const {g,k,c}=x;
  current(x,{count:2,bend:.22,thickness:.045,c});
  const bands=tubes(3,48,6,(u,i)=>[...polar(tau*u,.415,.238+i*.33+.077*Math.sin(u*tau)),.027]);
  life(k,relief(k,g,'compelling-rings',bands,c,{
    motion:'q.xz=spin(2.4*age+i)*q.xz;q.xz*=1.93-.93*smoothstep(.15,.57,age-.08*i);',
    paint:'c=mix(tint,hot,.47+.34*lit);'
  }),.21,.55);
  seal(x,'foot',{at:.4,size:.33});
  // Tread in place, never predict a destination or move a token.
  for(const d of [-1,1])for(let i=0;i<2;i++)
    wave(x,{at:.21+i*.69+(d+1)*.17,h:.072,span:.53,r:.48}).position.x=d*.18;
}

export function choir(x){
  switch(x.id){
    case 'bardic-inspiration':music(x);break;
    case 'song-of-rest':music(x,true);break;
    case 'countercharm':lyre(x);break;
    case 'vicious-mockery':mockery(x);break;
    case 'dissonant-whispers':dissonance(x);break;
    case 'enthrall':entranced(x);break;
    case 'compulsion':compulsion(x);break;
    case 'dominate-beast':volition({...x,form:'puppets',mark:'paw'});break;
    default:return false;
  }
  return true;
}
