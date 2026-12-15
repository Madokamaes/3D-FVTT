import * as T from 'three';
import {animate,fade,polar,smooth,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,tubes} from './vfx-forms.js';
import {discharge} from './vfx-matter.js';
import {arcColors,circle,current,embers,gauze,life,list,nFor,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';

function crown(x){
  const {k,g,c}=x;
  const ring=assembly(put=>{
    put(new T.TorusGeometry(.279,.041,6,36),[0,0,0],[1,1,1],[Math.PI/2,0,0],0);
    for(let i=0;i<9;i++){
      const a=tau*i/9,tip=i%3?.158:.281;
      put(new T.ConeGeometry(.088,tip,5),polar(a,.304,tip*.51),[1,1,1],[0,-a,-.32],1);
      put(new T.OctahedronGeometry(.053),polar(a,.331,.024),[1,1.35,1],[0,-a,0],2);
    }
  });
  const m=relief(k,g,'spiked-crown',ring,c,{
    motion:`q.xz=spin(.55*t)*q.xz;
      q.y+=.018*sin(t*3.)+.59*(1.-smoothstep(.066,.47,t));`,
    paint:'c=i==2.?hot:mix(tint*.64,hot,.08+shine*.57);a=.97;'
  });
  m.position.y=1.491;m.userData.headOffset=.141;
  life(k,m);shine(x,[0,1.55,.282],.76,.45);
  spirals(x,{n:3,r:.422,base:.53,top:1.06,turns:.62,up:false,start:.38});
}

function coins(x){
  const {k,g,c,hue}=x;
  const n=hue==='rose'?9:6;
  const gold=assembly(put=>{
    for(let i=0;i<n;i++){
      const p=polar(i*tau/n,.43,.53+1.06*i/n);
      put(new T.CylinderGeometry(.122,.122,.026,18),p,[1,1,1],[Math.PI/2,0,0],2*i,p);
      put(new T.TorusGeometry(.081,.009,4,16),[p[0],p[1],p[2]+.012],[1,1,1],[0,0,0],2*i+1,p);
      put(new T.BoxGeometry(.064,.064,.017),[p[0],p[1],p[2]+.012],[1,1,1],[0,0,.785],2*i+1,p);
    }
  });
  life(k,relief(k,g,'tumbling-coins',gold,tones.gold,{
    motion:`float j=floor(i/2.),u=smoothstep(.0,.46,t-j*.052);
      q-=pivot;
      q.xz=spin(j*2.+t*3.)*q.xz;n.xz=spin(j*2.+t*3.)*n.xz;
      q+=pivot;q.y+=.097*sin(5.*t+j)+.96*(1.-u);
      q.xz=spin(.99*t)*q.xz;
      alpha=u;`,
    paint:'if(mod(i,2.)==1.)c=hot;else c=mix(tint,hot,.13+gleam+.26*lit);'
  }));
  if(hue==='rose'){gauze(x,{density:.48,n:5});seal(x);}
  embers({...x,c:tones.gold},{count:26,radius:.43,up:1.59,width:.012});
}

function pulse(x){
  const {k,g,c,form}=x;
  const echo=form==='laughter',still=form==='stillness';
  const n=echo?6:still?5:4;
  const sound=assembly(put=>{
    for(let i=0;i<n;i++){
      const half=echo?.92:Math.PI;
      const p=echo?[(i%2?1:-1)*.39,1.18+.19*Math.floor(i/2),.063]:[0,0,0];
      put(new T.TorusGeometry(echo?.16:1,.018,6,echo?13:60,2*half),p,[1,1,1],
        echo?[0,0,-.5*Math.PI-half+(i%2?.58:-.58)]:[Math.PI*.5,0,0],i);
    }
  });
  const m=relief(k,g,'pulsing-voice',sound,c,{
    motion:`float p=fract(max(0.,t-.049)*${echo?'1.79':still?'.387':'.91'}+i/${n}.);
      ${echo?'q.y+=.16*sin(11.*t+floor(i/2.));q.x*=.91+p*.53;':
        `q.xz*=(.18+.81*p)*${(still?x.r:.864).toFixed(3)};q.y+=${still?'.08':'.77+.58*p'};`}
      alpha=sin(3.14159*p);`,
    paint:'a=.89;c=mix(tint,hot,.47+.34*shine);'
  });
  life(k,m);
  if(echo){m.userData.headOffset=-1.35;embers(x,{y:1.18,up:1.13,gravity:2.4,radius:.24});}
  else if(still)gauze(x,{r:x.r*.77,h:1.49,density:.43,wind:.23});
  else if(form==='decree'||form==='provocation'){
    spirals(x,{n:8,r:.61,turns:.017,up:false,span:.29,top:1.76,close:.23});
    ripple(x,{h:.31,span:.25});
  }
  seal(x);
}

function thoughts(x){
  const {k,g,c,r,form}=x;
  const staticBurst=form==='synapse';
  if(staticBurst){
    const origin=new T.Vector3(0,.95,0);
    const paths=[];
    for(let i=0;i<nFor(k,28);i++){
      const p=new T.Vector3(...polar(i*2.4,r*(.54+.4*k.rng()),.24+1.33*k.rng()));
      const mid=origin.clone().lerp(p,.59);
      mid.y+=k.rng()-.5;mid.z+=k.rng()-.5;
      const curve=new T.CatmullRomCurve3([origin,mid,p]);
      paths.push({path:u=>curve.getPoint(u).toArray(),start:.21+.29*k.rng(),span:.27,width:.111,tail:2.41});
      if(i<4)discharge(k,g,i%2?tones.spark:c,mid,p,.42+.089*i,.081,.51,.137);
    }
    strokes(k,g,'synaptic-flash',c,paths);
    shine(x,[0,1,0],1.76,.54);
    ripple(x,{r,h:1.11,n:19,span:.32,at:.34});
    pool(x);return;
  }
  const erase=form==='memory';
  const loops=tubes(3,59,5,(u,i)=>{
    const a=u*tau+i*tau/3;
    return [.39*Math.cos(a),1.28+.16*Math.sin((i+2)*a),.325*Math.sin(a),.018];
  });
  const m=relief(k,g,'thought-loops',loops,c,{
    motion:`q.xz=spin(t*${erase?'-1.32':'.82'})*q.xz;
      q.xz*=.83+.23*sin(2.5*t+i);`,
    paint:'a=.74+.14*sin(shape.x*51.-t*8.);c=mix(tint,hot,shine+.22);'
  });
  m.userData.headOffset=-1.35;
  life(k,m);
  if(erase)spirals(x,{n:5,r:.71,up:false,top:1.37,turns:.83});
  else if(!x.area&&!x.focus)current(x,{reverse:true,bend:.47,thickness:.047,count:2});
  seal(x);
}

// A straight piercing thrust, a curved barbed flight, and a cracking wave
// use different trajectories. All endpoints belong to the public event.
function nerve(x){
  const {k,g,c,form,at}=x;
  const lash=form==='lash',barbs=form==='barbs',lance=form==='lance',spike=form==='spike';
  const end=g.position.clone().add(new T.Vector3(0,1.24,0));
  const path=journey(k,end,lash?.36:barbs?.26:.021,lash?-.27:0);
  const paths=list(lash?3:barbs?6:lance?7:spike?3:5,(i,f)=>({
    path:u=>{
      const s=Math.sin(Math.PI*u);
      const d=s*(lash?.56:barbs?.63:lance?.12:.21);
      const a=f*tau+u*(lash?1.46:barbs?4.71:12.56);
      return path(u,d*Math.cos(a),lash?(.34+f*.13)*s*Math.sin(8.34*u):d*Math.sin(a));
    },
    start:at+.026*i,span:lance?.35:.431,tail:lash?1.27:.71,width:lash?.153:lance?.097:.062
  }));
  strokes(k,k.root,'mental-thrust',c,paths);
  if(!lash){
    const tip=assembly(put=>{
      for(let i=0;i<(barbs?8:spike?4:1);i++){
        const p=polar(i*2.4,barbs?.256:spike?.19:0,-.053*i);
        put(new T.OctahedronGeometry(1),p,lance?[.094,.96,.094]:[.061,barbs?.156:.347,.061],[0,0,barbs?.34:0]);
      }
    });
    const m=relief(k,k.root,'point-of-thought',tip,c,{motion:'q.xz=spin(11.*t)*q.xz;',paint:'c=mix(tint,hot,.33+.46*lit+.41*rim);'});
    const axis=end.clone().sub(k.source);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.lengthSq()?axis.normalize():new T.Vector3(0,0,1));
    animate(k,m,t=>{
      m.position.fromArray(path(smooth((t-.092)/.41)));
      return fade(t,.06,.22,.46,.71);
    });
  }
  if(lash||spike)discharge(k,g,c,new T.Vector3(-.4,1.57,.17),new T.Vector3(.31,.93,.14),.401,.061,.37,.1);
  shine(x,[0,1.24,.21],lance?1.41:1.05,.51);
  embers(x,{y:1.21,radius:.123,speed:1.17,start:.49,up:1.29,gravity:3.84,count:37,span:.7});
  if(lash||spike){
    spirals(x,{r:.451,turns:.76,n:4,top:.61,base:.89,start:.46});
    seal(x,x.mark,{at:.47});
    pool(x,.61,.47);
  }
}

function bind(x){
  const {k,g,c,form}=x;
  const puppets=form==='puppets';
  const lines=tubes(6,24,6,(u,i)=>{
    if(puppets){
      const x=(i%2?1:-1)*(.068+.13*Math.floor(i/2));
      return [x*(.89+.19*u),.48+i*.109+u*(1.57-i*.109),Math.sin(i*5.)*.177+.05*u,.009];
    }
    return [...polar(i*tau/6+u*1.72,.87-.54*u,.013+.97*u),(1.-.89*u)*.072];
  });
  life(k,relief(k,g,'tension',lines,c,{
    motion:`q.y*=smoothstep(.0,.49,t);
      q.x+=${puppets?'.059*q.y*sin(t*4.)':'.019*sin(t*3.+i+q.y*2.)'};`,
    paint:'c=mix(tint,hot,.37+.43*lit);'
  }));
  if(puppets){
    const bar=assembly(put=>{
      put(new T.BoxGeometry(1.09,.058,.068),[0,0,0],[1,1,1]);
      put(new T.BoxGeometry(.072,.058,.67),[0,0,0],[1,1,1]);
    });
    const m=relief(k,g,'puppet-crossbar',bar,c,{motion:'q.xy=spin(.11*sin(4.*t))*q.xy;q.y+=2.057;q.x+=.12*sin(4.*t);'});
    life(k,m);
  }else{
    ripple(x,{h:.063,n:18,span:.33});
    circle(x,.96,6);
  }
  seal(x);
}

function nightmare(x){
  const {k,g,r,c,form}=x;
  const fear=form==='dread',dark=form==='blackout',black=dark||form==='hideEye';
  const eyes=assembly(put=>{
    if(black)put(new T.CylinderGeometry(.278,.278,.169,32,1,true),[0,1.256,0],[1,1,1],[0,0,.09]);
    else for(let d of [-1,1]){
      put(new T.SphereGeometry(.161,12,7),[d*.196,1.775,-.08],[1,.36,.33],[0,0,d*.32],1);
      put(new T.SphereGeometry(.033,9,6),[d*.189,1.766,-.026],[.63,1.56,.53],[0,0,0],2);
    }
  });
  const m=relief(k,g,'gaze-of-dread',eyes,c,{
    motion:`q.y+=.037*sin(2.6*t);q.xz*=2.-smoothstep(.01,.37,t);`,
    paint:'c=i==1.?vec3(1.,.044,.071):mix(vec3(.009,.007,.032),tint,.46*rim);'
  });
  m.userData.headOffset=-1.35;
  life(k,m);
  gauze(x,{r:black?.371:.664,density:black?1.19:1.34,wind:-.56,h:black?.87:2.19,bottom:black?.84:.02});
  if(!black)spirals(x,{r:r*.86,n:6,up:true,turns:.27,top:1.91,close:.39});
  if(fear||black)seal(x,x.mark,{y:black?1.73:2.03});
}

export function volition(x){
  const {form,k,g,c,hue,r,at,mark}=x;
  switch(form){
    case 'decree':case 'speech':case 'provocation':case 'laughter':case 'stillness':pulse(x);break;
    case 'crown':crown(x);break;
    case 'coins':coins(x);break;
    case 'synapse':case 'memory':case 'psyche':thoughts(x);break;
    case 'splinter':case 'lash':case 'lance':case 'barbs':case 'spike':nerve(x);break;
    case 'roots':case 'puppets':bind(x);break;
    case 'blackout':case 'dread':case 'hideEye':case 'nightmare':nightmare(x);break;
    case 'enemies':case 'duel':case 'bonds':case 'affection':{
      const rivalry=hue==='blood',group=form==='enemies'||form==='bonds';
      if((form==='duel'||form==='bonds')&&!x.area&&!x.focus)
        current(x,{bend:rivalry?-.11:.46,period:1.32,r:rivalry?.024:.09,count:2,thickness:rivalry?.102:.052});
      if(rivalry){
        const spikes=assembly(put=>{
          for(let i=0;i<8;i++)put(new T.ConeGeometry(.081,.37,4),polar(tau*i/8,.659,.22),[1,1,1],[0,-tau*i/8,.73]);
        });
        life(k,relief(k,g,'inward-spikes',spikes,c,{motion:'q.xz=spin(.38*t)*q.xz*(1.+.067*sin(6.*t));q.y*=smoothstep(0.,.26,t);'}));
        circle(x,.884,8);
      }else{
        spirals(x,{r:.58,turns:.61,n:group?3:6,top:1.52,close:.66});
        embers(x,{count:21,up:1.41,radius:.46,speed:.14,gravity:.59});
        pool(x,r*.75,.48);
      }
      seal(x,mark,{size:group?.217:.26});
      break;
    }
    case 'telekinesis':
      for(let i=0;i<3;i++)spirals(x,{n:2,top:1.53,turns:.87,start:at+i*.22,close:.049,r:.67,span:.77});
      circle(x,.86,4,-.61);seal(x);
      gauze(x,{r:.53,h:1.53,open:.21,density:.41});break;
    case 'curse':
      arcColors.forEach((c,i)=>spirals(x,{r:.51,n:1,turns:.516,up:false,close:-.31,c,start:at+i*.064,top:1.47}));
      seal(x);circle(x,r,6,-.62);break;
    case 'flood':
      current(x,{r:.21,count:6,bend:.29,thickness:.19,period:1.57});
      gauze(x,{density:1.02,h:1.91,wind:-1.4});
      ripple(x,{r:1.24,at:.43,h:.54});shine(x,[0,1,.34],1.13,.51);
      seal(x,mark,{at:.51});break;
    default:return false;
  }
  return true;
}
