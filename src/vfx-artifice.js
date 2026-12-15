import * as T from 'three';
import {strokes,tau} from './vfx-traces.js';
import {assembly,relief} from './vfx-forms.js';
import {circle,embers,life,list,pool,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {wave} from './vfx-gesture.js';

// N teeth occupy the same pitch as an adjacent wheel. Each moves about its
// own axle, so the two wheels mesh instead of orbiting the caster's origin.
function wheelwork(x,y,unit){
  const {k,g,c}=x;
  const gears=assembly(put=>{
    for(let i=0;i<2;i++){
      const r=i?.221:.387,n=i?8:14;
      const p=[i?.424:-.184,i?.157:0,-.184];
      put(new T.TorusGeometry(r*.868,r*.116,6,32),p,[1,1,1],[0,0,0],i,p);
      put(new T.CylinderGeometry(.21*r,.21*r,.094,10),p,[1,1,1],[Math.PI/2,0,0],i,p);
      for(let j=0;j<n;j++){
        const a=tau*(j+.5*i)/n;
        const center=[p[0]+r*.96*Math.cos(a),p[1]+r*.96*Math.sin(a),p[2]];
        put(new T.BoxGeometry(.086,.078,.076),center,[1,1,1],[0,0,a],i,p);
      }
      for(let j=0;j<3;j++)put(new T.BoxGeometry(1.61*r,.039,.042),p,[1,1,1],[0,0,.1047+j*Math.PI/3],i,p);
    }
  });
  const clock=relief(k,g,'brass-wheels',gears,c,{
    motion:`float wake=smoothstep(.036,.536,t-i*.13);
      q-=pivot;q.xy=spin((i<.5?1.671:-2.924)*t)*q.xy;q*=wake;q+=pivot;alpha=wake;`,
    paint:`c=mix(tint*.29,hot,.12+.48*lit+.347*gleam+.21*rim+.07*hash);`
  });
  clock.position.y=y;clock.scale.setScalar(unit);clock.rotation.x=-.39;clock.material.depthWrite=true;
  life(k,clock,.021,.44,1.47,2.06);
}

function tinkering(x){
  const {k,g}=x;
  wheelwork(x,.384,1.111);
  effigy(x,'clockwork-firefly',({rod,gem,ring,ball,box})=>{
    ball([0,.964,0],[.146,.136,.337],4);
    ball([0,1.001,.266],[.187,.164,.164],5);
    ball([0,.966,-.309],[.13,.13,.193],2);
    for(let i=0;i<3;i++)ring([0,.959,-.171+i*.114],[.157,.156,.163],3);
    for(const d of [-1,1]){
      const joint=d>0?1:2,hinge=[d*.091,1.074,.069];
      ball([.084*d,1.046,.404],[.057,.064,.043],2);
      rod([.047*d,1.107,.337],[.127*d,1.224,.387],.01,.011,4);
      ball([d*.127,1.224,.387],[.027,.027,.027],4);
      for(let i=0;i<2;i++){
        const p=[d*(.457-.07*i),1.139,-.081+.237*i];
        const angle=i?-.217:.437;
        const size=[.431-.083*i,.136,.034],rot=[1.57,angle*d,.18*d];
        ball(p,size,6,joint,rot,hinge);ring(p,size,4,joint,rot,hinge);
        rod(hinge,[p[0]*1.53,1.173,p[2]],.021,.007,1,joint,hinge);
      }
    }
    gem([0,1.176,.071],[.061,.104,.066],2);
    box([0,1.11,.071],[.14,.036,.127],4);
  },{pose:`if(j>0.){q-=pivot;
      q.xy=spin((j==1.?1.:-1.)*(.22+.526*sin(21.*t)))*q.xy;q+=pivot;}
      q.y+=.317*smoothstep(.283,.856,t)+.079*sin(t*5.64);
      q.xz=spin(-.43+.583*sin(t*3.433))*q.xz;q*=.14+.86*alive;`,
    surface:'if(ink==6.){c=mix(vec3(.014,.173,.171),vec3(.674,1.,1.),.144+.47*rim+.27*shine);a=.52;}',
    unit:1.146,opaqueParts:true
  });
  shine(x,[.11,.527,.061],.976,.536);circle(x,.914,12,.29);
  embers(x,{start:.417,count:42,y:.471,up:1.81,speed:1.147,gravity:4.076,radius:.061});
  spirals(x,{r:.64,n:4,top:1.513,width:.057,span:.861,turns:1.57,close:.733,c:tones.chi});
}

function toolKit(x){
  const {k,g}=x;
  const box=k.group('toolbox',[.858,.059,.196],g);
  box.scale.setScalar(.893);
  effigy({...x,g:box},'artificers-kit',({box,rod,gem,ring,curve})=>{
    box([0,.236,0],[.834,.411,.459],3);
    for(let d of [-1,1]){
      box([.333*d,.234,0],[.063,.416,.486],4);
      box([.422*d,.243,0],[.043,.461,.51],4);
    }
    box([0,.039,0],[.906,.063,.521],4);
    gem([0,.276,.246],[.093,.107,.052],2);
    const hinge=[0,.427,-.241];
    box([0,.491,0],[.861,.111,.494],4,4,[0,0,0],hinge);
    box([0,.551,0],[.291,.081,.081],5,4,[0,0,0],hinge);
    // Hammer, dividers and open spanner unfold into a fan above the case.
    const p=[0,.247,.016];
    rod(p,[0,1.07,0],.043,.044,4,1,p);
    box([0,1.116,0],[.427,.167,.183],5,1,[0,0,0],p);
    for(const d of [-1,1]){
      rod([.164*d,.269,0],[0,1.286,0],.013,.041,4,2,p);
      box([.053*d,.916,0],[.103,.057,.053],5,2,[0,0,0],p);
    }
    ring([0,1.295,0],[.097,.097,.097],5,2,[0,0,0],p);
    rod(p,[0,.963,.012],.042,.069,5,3,p);
    for(const d of [-1,1])curve([[0,.936,.012],[.137*d,1.064,.012],[.129*d,1.193,.019]],.069,.039,5,3,p);
  },{pose:`if(j==4.){q-=pivot;q.yz=spin(-1.943*smoothstep(.012,.524,t))*q.yz;q+=pivot;}
      else if(j>0.){
        float u=smoothstep(.231,.837,t-.053*j);
        q-=pivot;q.xy=spin((2.-j)*.671*u)*q.xy;q*=u;q+=pivot;alpha=u;
      }
      else q.y*=smoothstep(.01,.26,t);`,
    surface:'if(ink==3.)c=vec3(.077,.027,.014)+hot*(.031+.12*lit+.086*hash);',opaqueParts:true});
  circle({...x,g:box},.886,12,-.21);wave({...x,g:box},{r:.844,at:.467});
  embers({...x,g:box},{y:.36,radius:.229,up:1.896,gravity:4.22,count:49,speed:.79});
  shine({...x,g:box},[0,.491,.237],.96,.577);
}

function spark(x){
  const {k,g}=x;
  const focus=k.group('moment-of-insight',[0,1.793,0],g);
  focus.userData.headOffset=.443;
  const bulb={...x,g:focus};
  effigy(bulb,'filament-lamp',({solid,ring,rod,curve})=>{
    const glass=new T.LatheGeometry([[.084,-.157],[.094,-.117],[.149,-.06],[.201,.037],[.201,.126],
      [.163,.217],[.087,.273],[.002,.291]].map(p=>new T.Vector2(...p)),24);
    solid(glass,[0,0,0],[1,1,1],6);
    for(let i=0;i<3;i++)ring([0,-.159-i*.039,0],[.099,.097,.086],4,0,[Math.PI/2,0,0]);
    rod([0,-.25,0],[0,-.127,0],.074,.087,5);
    const wire=[[-.044,-.151,.029],[-.083,.086,.029],[-.04,.053,.029],[0,.11,.029],[.047,.053,.029],[.081,.084,.029],[.041,-.159,.029]];
    curve(wire,.011,.011,2);
  },{pose:'q*=smoothstep(.1,.416,t);',surface:`if(ink==6.){
      c=mix(tint,hot,.12+.76*rim+.39*lit);a=.11+.57*rim+.54*gleam;
    }if(ink==2.)c=hot*2.13;`});
  const rays=list(11,(i,f)=>{
    const a=f*tau+.11;
    return {path:u=>[(.247+.32*u)*Math.cos(a),.034+(.27+.321*u)*Math.sin(a),.032],
      start:.376+.037*(i%2),span:.282,width:.089,tail:2.63};
  });
  strokes(k,focus,'idea-flash',tones.sun,rays);
  shine(bulb,[0,.081,-.061],1.09,.476,tones.sun);
  embers(bulb,{y:.023,count:26,up:.563,gravity:1.53,speed:.72,span:.694,radius:.14,start:.423});
  wheelwork(x,1.286,.664);pool(x,.926,.41);
}

export function artifice(x){
  switch(x.id){
    case 'magical-tinkering':tinkering(x);break;
    case 'the-right-tool-for-the-job':toolKit(x);break;
    case 'flash-of-genius':spark(x);break;
    default:return false;
  }
  return true;
}
