import * as T from 'three';
import {polar,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {chains} from './vfx-grace.js';
import {circle,current,embers,gauze,life,list,nFor,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';

function revenant(x){
  const {k,g,c,form,r}=x;
  const speaking=form==='oracle',orbit=form==='spirits';
  const many=form==='skeletons',count=many||orbit?3:1;
  const geo=assembly(put=>{
    for(let j=0;j<count;j++){
      const id=j*10;
      const skull=(dx,y,z,sx,sy,sz,part=0)=>put(new T.SphereGeometry(1,13,9),[dx,y,z],[sx,sy,sz],[0,0,0],id+part);
      skull(0,1.32,0,.164,.173,.152);
      for(let d of [-1,1]){
        skull(.064*d,1.289,.125,.052,.055,.032,1);
        skull(.061*d,1.291,.153,.017,.012,.011,2);
        skull(.087*d,1.234,.083,.049,.041,.032);
      }
      for(let i=-2;i<=2;i++)put(new T.BoxGeometry(.028,.06,.035),[i*.031,1.182,.098-.004*i*i],[1,1,1],[0,0,0],id+3);
      skull(0,1.155,.055,.087,.035,.054,3);
      if(speaking)continue;
      put(new T.CylinderGeometry(.032,.037,.61,7),[0,.889,-.031],[1,1,1],[0,0,0],id);
      for(let i=0;i<6;i++){
        put(new T.TorusGeometry(.192,.022,5,16),[0,1.038-.057*i,0],[.96-.06*i,.72-.034*i,1],[1.43,0,0],id);
      }
      for(let d of [-1,1]){
        const arm=[.213*d,1.045,0];
        put(new T.CylinderGeometry(.04,.032,.304,7),[d*.265,.951,.086],[1,1,1],[-.78,0,d*.36],id+4,arm);
        put(new T.CylinderGeometry(.034,.031,.292,6),[d*.32,.838,.317],[1,1,1],[-1.51,0,d*.14],id+4,arm);
        for(let i=0;i<4;i++)put(new T.CylinderGeometry(.013,.007,.129,5),[d*(.28+i*.027),.808,.493],[1,1,1],[-1.37,0,0],id+4,arm);
        if(!orbit){
          put(new T.SphereGeometry(.084,7,5),[d*.082,.616,0],[1.48,.97,1],[0,0,d*.3],id);
          put(new T.CylinderGeometry(.053,.034,.318,6),[d*.115,.447,.049],[1,1,1],[-.31,0,d*.06],id);
          put(new T.CylinderGeometry(.037,.028,.266,6),[d*.135,.184,.051],[1,1,1],[.22,0,d*.09],id);
          put(new T.BoxGeometry(.11,.073,.184),[d*.139,.052,.063],[1,1,1],[0,0,0],id);
        }
      }
    }
  });
  const m=relief(k,g,'bones-from-below',geo,c,{
    motion:`float j=floor(i/10.),part=mod(i,10.);
      float w=smoothstep(.032,.83,t-.081*j);
      if(part==3.)q.y-=${speaking?'.07':'.018'}*(.5+.5*sin(t*19.));
      if(part==4.){
        q-=pivot;q.yz=spin(.92*(w-1.)+.14*sin(t*3.1+j))*q.yz;q+=pivot;
      }
      ${speaking?'q-=vec3(0.,1.29,0.);q*=2.3;q.y+=.91;':''}
      ${many?'q*=.81;q.x+=(j-1.)*.69;q.z+=abs(j-1.)*.26;':''}
      ${orbit?`float a=j*2.0943951+t*1.24;
        q*=.82;q.x+=${(r*.673).toFixed(3)};q.xz=spin(a)*q.xz;
        q.y+=.19+.17*sin(t*3.+j*3.);`:''}
      q.y+=(w-1.)*1.55+.047*sin(t*2.6+j);`,
    paint:`float part=mod(i,10.);
      c=part==1.?vec3(.003,.009,.008):part==2.?2.2*hot:mix(tint,hot,.32+.33*lit+.22*rim+.17*hash);
      a=smoothstep(.01,.11,local.y)*(${orbit?'.56+.26*rim':'.957'});`
  });
  life(k,m);
  if(orbit){
    const tails=tubes(6,22,8,(u,i)=>[...polar(Math.floor(i/2)*tau/3-u*.89,.673*r+.087*(i%2),.836-.75*u+(i%2)*.18),.128*(1.-u)+.006]);
    life(k,relief(k,g,'wakes-of-the-dead',tails,c,{
      motion:'q.xz=spin(t*1.24)*q.xz;q.y+=.18*sin(t*3.+floor(i/2.)*3.)*smoothstep(.02,.68,q.y);',
      paint:'a=(.29+.25*rim)*(1.-shape.x);c=mix(tint,hot,.41+.4*rim);'
    }));
  }
  circle(x,r,7,-.34);
  gauze(x,{r:r*.58,h:speaking?1.48:1.25,bottom:.028,density:.84,wind:-.69});
  spirals(x,{r:r*.62,n:8,turns:.42,start:.14,top:1.52,span:.83,close:.17});
  if(speaking)shine(x,[0,.96,.363],.57,.81);
}

function insects(x){
  const {k,g,r,c,hue}=x;
  const locust=hue==='bronze',n=nFor(k,locust?147:61);
  const swarm=assembly(put=>{
    for(let i=0;i<n;i++){
      const center=polar(k.rng()*tau,(.09+.81*Math.sqrt(k.rng()))*r,.18+1.47*k.rng());
      const size=.033+.027*k.rng();
      const [x,y,z]=center;
      put(new T.OctahedronGeometry(size),center,[.55,.56,1.48],[0,0,0],3*i,center);
      for(let d of [-1,1])put(new T.OctahedronGeometry(size),[x+d*size,y+.023,z],[1.28,.11,.61],[0,0,d*.34],3*i+(d===1?1:2),center);
    }
  });
  life(k,relief(k,g,'swarming-wings',swarm,c,{
    motion:`float j=floor(i/3.),wing=mod(i,3.);
      q-=pivot;
      if(wing>.5)q.xy=spin((wing==1.?1.:-1.)*.77*sin(35.*t+j))*q.xy;
      q+=pivot;
      q.xz=spin(t*(1.37+.46*cos(j)))*q.xz*smoothstep(0.,.59,t);
      q+=vec3(.122*sin(7.*t+j*19.),.134*cos(11.*t+2.1*j),.12*cos(8.*t+j));
      q.y*=smoothstep(.0,.39,t-.16*sin(j));`,
    paint:`float wing=mod(i,3.);
      c=wing<.5?vec3(.043,.03,.015):mix(tint,hot,.4+.41*cos(t*17.+i));
      a=wing<.5?1.:.73;`
  }));
  pool(x,r,.6);
  gauze(x,{r:r*.54,open:.57,h:1.81,n:10,density:.42});
}

export function souls(x){
  const {k,g,r,c,form,hue,mark,at}=x;
  switch(form){
    case 'arise':case 'skeletons':case 'spirits':revenant(x);break;
    case 'oracle':if(hue==='death')revenant(x);else return false;break;
    case 'insects':insects(x);break;
    case 'shroud':case 'counterfeit':{
      const dark=hue==='dusk'||form==='counterfeit';
      const wrap=tubes(dark?5:3,68,6,(u,i)=>[...polar(tau*(u*(dark?1.12:.83)+i*.45),
        .48+.042*Math.sin(4.7*u),.149+.187*i+.47*u),.064*Math.sin(u*Math.PI)+.003]);
      life(k,relief(k,g,'wrapping-shroud',wrap,c,{
        motion:'q.xz=spin(t*.32)*q.xz*(1.+.78*(1.-smoothstep(0.,.55,t)));',
        paint:'a=.19+.17*rim+.3*hash;'
      }));
      gauze(x,{r:.46,density:dark?1.07:.6,wind:-.39,h:1.74});
      spirals(x,{up:false,r:.68,turns:.62,top:1.64,n:4});
      if(!dark)embers(x,{radius:.55,speed:.13,spread:.51});
      pool(x);seal(x);break;
    }
    case 'transfuse':{
      current(x,{count:4,thickness:.103,bend:.38,period:1.71});
      const good={...x,c:tones.healing,at:at+.33};
      shine(good,[0,.98,.253],1.26);
      spirals(good,{r:.57,turns:.31,n:5,top:1.65});
      embers(good,{count:53,radius:.43,speed:.09});
      seal(good,'plus',{size:.304});
      break;
    }
    case 'ascend':
      spirals(x,{r:1.23,n:12,top:1.66,turns:.47,close:.94});
      for(let d of [-1,1])strokes(k,g,'rising-wings',c,list(10,(i,f)=>({
        path:u=>[d*(.06+u*(1.09-.59*f)),.878-.43*f+u*(.34+.26*f)+u*u*(.68-.42*f),-.084-.18*Math.sin(u*Math.PI)],
        start:.47+.034*i,span:.51,width:.113,tail:1.54
      })));
      circle(x,1.14,9,.43);shine(x,[0,1.02,.38],1.71,.72);
      seal({...x,c:tones.healing},'plus',{at:.76,size:.32});
      break;
    case 'drainField':{
      const wilt={...x,c:tones.death};
      pool(wilt,r,.99);
      spirals(wilt,{r,n:23,up:false,turns:.19,close:.92,top:.92});
      const sprout={...x,at:.45,c:tones.healing};
      ripple(sprout,{r:r*.72,h:.2});
      spirals(sprout,{r:r*.29,turns:.32,n:10,top:1.52,close:.91,span:.67});
      shine(sprout,[0,.74,0],1.61);
      seal(sprout,'plus',{at:.74,y:1.41,size:.41});break;
    }
    case 'plague':{
      gauze(x,{r:.54,h:1.71,density:1.09,wind:-.31});
      const spots=assembly(put=>{
        for(let i=0;i<29;i++){
          const p=polar(i*2.4,.376+.21*k.rng(),k.rng()*1.35);
          put(new T.SphereGeometry(.043+.052*k.rng(),7,5),p,[1,1,1]);
        }
      });
      life(k,relief(k,g,'sickly-bubbles',spots,c,{
        motion:'float h=fract(.52*t+i*.618);q-=pivot;q*=sin(3.14159*h);q+=pivot;q.y+=h*.46; q.xz=spin(t*.48)*q.xz;',
        paint:'c=mix(tint,hot,.28+.56*gleam+.3*rim);a=.4+.49*rim;'
      }));
      pool(x);seal(x);break;
    }
    case 'fetter':
      chains(k,g,{large:hue==='arcane'});
      if(!x.area&&!x.focus&&hue==='arcane')current(x,{bend:-.35,count:2,thickness:.057,r:.05});
      circle(x,r,hue==='arcane'?7:3,-.25);
      shine(x,[0,.71,.43],1.17,.47);seal(x,mark);break;
    default:return false;
  }
  return true;
}
