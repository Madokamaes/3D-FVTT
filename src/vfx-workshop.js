import * as T from 'three';
import {polar,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {effigy,pinions} from './vfx-effigy.js';
import {circle,embers,gauze,life,pool,seal,shine,spirals} from './vfx-lit.js';

function lock(x){
  const dark=x.hue==='dusk',unlock=x.form==='unlock';
  effigy(x,'shackle-and-key',({box,ring,ball,rod,gem})=>{
    box([0,.776,0],[.847,.611,.246],dark?3:4);
    ring([0,1.207,0],[.297,.302,.439],dark?1:5,1);
    ball([0,.831,.124],[.086,.086,.029],3);
    rod([0,.826,.124],[0,.618,.124],.029,.069,3);
    for(let d of [-1,1]){
      box([0,.784+d*.233,.126],[.846,.037,.036],1);
      for(let f of [-1,1])ball([f*.334,.759+d*.16,.129],[.031,.031,.024],1);
    }
    if(unlock){
      ring([.021,.852,.826],[.14,.14,.183],4,2);
      rod([.021,.852,.172],[.021,.852,.736],.037,.041,4,2);
      for(let j=0;j<3;j++)box([.091,.852,.274+.089*j],[.139,.045,.056],4,2);
    }
  },{
    pose:`float p=smoothstep(.374,.861,t);
      if(j==1.){q.y+=${unlock?'.221*p':'.246*(1.-p)'};q.x+=${unlock?'-.106*p':'-.131*(1.-p)'};}
      if(j==2.){
        q.y-=.852;q.xy=spin(1.46*p)*q.xy;q.y+=.852;
        q.z+=.711*(1.-smoothstep(.0,.346,t));
      }
      q.y+=.061*sin(2.97*t);`,
    yaw:-.357,opaqueParts:true,surface:'if(ink==3.)c*=.154;'
  });
  if(dark)gauze(x,{r:.711,h:1.731,n:11,density:.81,wind:-.716});
  circle(x,.873,dark?6:4);
  shine(x,[0,.851,.28],1.054,.619);
  if(unlock)embers(x,{y:.766,radius:.209,count:29,start:.591,up:1.526,speed:.956,gravity:3.41});
  else if(dark)seal(x,x.mark,{y:1.911,head:false,size:.224});
}

function chest(x){
  const courier=x.form==='courier';
  effigy(x,'traveling-chest',parts=>{
    const {box,rod,gem,ring}=parts;
    box([0,.421,0],[1.068,.529,.681],3);
    box([0,.764,0],[1.113,.212,.713],0,1);
    for(const d of [-1,1]){
      box([0,.431+.216*d,.346],[1.103,.053,.044],4);
      box([d*.411,.417,0],[.076,.532,.718],4);
      box([d*.411,.777,0],[.079,.241,.728],4,1);
      for(let j=0;j<4;j++)gem([.417*d,.226+j*.136,.358],[.033,.029,.019],7);
      if(courier)pinions(parts,[.51*d,.663,-.042],d,.718,d>0?2:3);
    }
    box([0,.596,.376],[.213,.214,.047],4);
    ring([0,.54,.433],[.063,.063,.066],2);
  },{
    pose:`if(j==1.){
        q.yz-=vec2(.684,-.366);q.yz=spin(1.13*(1.-alive))*q.yz;q.yz+=vec2(.684,-.366);
      }
      if(j>1.)q.xy=spin((j==2.?1.:-1.)*.196*sin(t*8.))*q.xy;
      ${courier?'q.y+=.493+.115*sin(6.*t);q.x+=.37*sin(t*3.267);':'q.y+=.134*sin(t*2.47);'}`,
    yaw:-.416,unit:courier?.821:1.226,opaqueParts:true
  });
  circle(x,.963,6);
  shine(x,[0,.792,.312],1.124,.369);
  if(courier)seal(x,x.mark,{head:false,y:1.677});
}

function spire(x){
  effigy(x,'stone-tower',({rod,box,ring,gem})=>{
    for(let i=0;i<5;i++){
      const h=.114+.291*i;
      rod([0,h-.147,0],[0,h+.154,0],.491,.481,5,i,undefined,12);
      rod([0,h+.103,0],[0,h+.157,0],.516,.516,0,i,undefined,12);
      for(let j=0;j<6;j++){
        const a=tau*j/6+Math.PI*.5;
        if(!i&&!j)continue;
        box(polar(a,.472,h),[.044,.139,.079],2,i,[0,-a,0]);
      }
    }
    rod([0,1.416,0],[0,2.159,0],.621,.019,3,5,undefined,12);
    gem([0,2.143,0],[.054,.109,.063],4,5);
    box([0,.183,.487],[.266,.479,.058],3,0);
    box([.137,.226,.521],[.039,.064,.046],4,0);
    for(let d of [-1,1]){
      rod([d*.461,0,.339],[d*.461,.873,.339],.171,.166,5);
      rod([d*.461,.877,.339],[d*.461,1.172,.339],.236,.012,3);
    }
  },{
    pose:'q.y*=smoothstep(.0,.51,t-j*.102);alpha=smoothstep(.0,.24,t-j*.102);',
    opaqueParts:true,unit:1.041,yaw:-.31,surface:'if(ink==3.)c=vec3(.067,.121,.239)*(.47+lit);'
  });
  circle(x,1.061,8);embers(x,{radius:.684,up:1.72,start:.17,speed:.377,count:41});
}

function make(x){
  const {k,g,c,r,form}=x;
  const repair=form==='repair',gear=form==='gears';
  if(repair){
    effigy(x,'mended-urn',({solid,rod,ring})=>{
      for(let i=0;i<2;i++){
        const shape=new T.LatheGeometry([[.131,.207],[.239,.214],[.21,.276],[.329,.521],[.316,.677],[.162,.884],[.167,1.018],[.241,1.047]].map(p=>new T.Vector2(...p)),17,i*Math.PI,Math.PI);
        solid(shape,[0,0,0],[1,1,1],5,i);
      }
      ring([0,1.064,0],[.238,.238,.234],4,2,[Math.PI/2,0,0]);
    },{
      pose:`float d=1.-smoothstep(.064,.711,t);
        if(j<2.)q.x+=(j==1.?-1.:1.)*.297*d;
        if(j==2.)q.y+=.313*d;
        q.y+=.044*sin(3.*t);`,
      surface:'c+=hot*exp(-sq(51.*local.x))*smoothstep(.592,.68,t);',unit:1.18,opaqueParts:true
    });
    embers(x,{count:66,y:.517,radius:.051,up:1.971,gravity:4.219,speed:1.621,start:.627});
    shine(x,[.017,.756,.287],1.391,.667);
  }else if(gear){
    effigy(x,'meshing-gears',({rod,box,ring})=>{
      for(let i=0;i<3;i++){
        const s=i?.273:.511,n=i?8:15;
        const p=i?[(i===1?1:-1)*.721,1.219,.093]:[0,.81,.09];
        ring(p,[s,s,s],4,i,[0,0,0],p);
        for(let j=0;j<n;j++){
          const a=tau*j/n;
          box([p[0]+s*Math.cos(a),p[1]+s*Math.sin(a),p[2]],[s*.267,.127,.171],4,i,[0,0,a],p);
        }
        for(let j=0;j<3;j++)box(p,[s*1.97,.071,.071],5,i,[0,0,Math.PI*j/3],p);
      }
    },{pose:'q-=pivot;q.xy=spin(t*(j==0.?1.1:-2.06))*q.xy;q*=alive;q+=pivot;',opaqueParts:true});
    embers(x,{count:54,radius:.28,y:1.14,speed:1.416,gravity:5.28});
    circle(x,r,8);
  }else{
    const grid=assembly(put=>{
      for(let i=0;i<27;i++){
        const p=[(i%3-1)*.301,.536+.301*Math.floor(i/9),((Math.floor(i/3)%3)-1)*.301];
        put(new T.BoxGeometry(.28,.28,.28),p,[1,1,1],[0,0,0],i);
      }
    });
    life(k,relief(k,g,'assembling-cube',grid,c,{
      motion:`float p=smoothstep(.0,.671,t-i*.022);
        q-=pivot;q.xy=spin((1.-p)*i)*q.xy;q+=pivot;
        q.xz*=2.83-1.83*p;q.xz=spin(.52*t+1.26*(1.-p))*q.xz;
        q.y+=.51*(1.-p);alpha=p;`,
      paint:'float edge=smoothstep(.416,.5,max(abs(shape.x-.5),abs(shape.y-.5)));a=.491+.43*edge;c=mix(tint*.72,hot,.24+.57*edge);'
    }));
    circle(x,r*.791,4,.544);seal(x,x.mark,{size:.27,head:false,y:1.753});
  }
}

function disc(x){
  const {k,g,c}=x;
  const m=relief(k,g,'floating-disc',new T.CylinderGeometry(.813,.69,.071,57),c,{
    motion:'q.y+=.746+.073*sin(t*2.66);q.xz*=smoothstep(.0,.591,t);',
    paint:`float r=length(local.xz);
      float ridge=pow(.5+.5*cos(49.*r-t*3.67),6.);
      c=mix(tint,hot,.17+.44*ridge+.23*lit);a=.57+.36*rim;`
  });
  life(k,m);
  circle(x,.813,7,.291,.45);
  spirals(x,{n:7,r:.71,top:.736,turns:.266,close:.021});
}

function mouth(x){
  const {k,g,c}=x;
  const lips=tubes(2,37,8,(u,i)=>{
    const wave=Math.sin(Math.PI*u);
    const curve=(i?1:-1)*(.156+.049*Math.cos(9.421*u))*wave;
    return [(2.*u-1)*.486,curve,.079*wave,.082*wave+.006];
  });
  life(k,relief(k,g,'speaking-lips',lips,c,{
    motion:'q.y*=.82+.26*sin(17.37*t)+.119*sin(7.*t);q.y+=1.113;q.x*=smoothstep(.01,.39,t);',
    paint:'c=mix(tint,hot,.17+.23*lit+.39*gleam);'
  }));
  const voice=assembly(put=>{
    for(let i=0;i<3;i++)put(new T.TorusGeometry(.417,.016,6,34),[0,0,0],[1,.84,1],[0,0,.117],i);
  });
  life(k,relief(k,g,'audible-words',voice,c,{
    motion:'float u=fract(t*.96+i*.333);q.xy*=1.+.88*u;q.y+=1.113;q.z+=u*.611;alpha=sin(u*3.14159);',
    paint:'a=.366;'
  }));
  pool(x);
}

export function workshop(x){
  switch(x.form){
    case 'coins':{
      if(x.id!=='jims-glowing-coin')return false;
      effigy(x,'mesmerizing-coin',({rod,ring,gem})=>{
        rod([0,0,-.071],[0,0,.071],.364,.364,4,0,undefined,36);
        for(const d of [-1,1]){
          ring([0,0,.073*d],[.321,.321,.317],2);
          gem([0,0,.083*d],[.051,.227,.019],2);
          gem([0,0,.083*d],[.204,.043,.019],2);
        }
      },{opaqueParts:true,position:[0,1.131,.046],pose:'q.xz=spin(.89*sin(t*2.56))*q.xz;q.y+=.129*sin(t*3.33);q*=alive;'});
      circle(x,x.r,7,.37);
      shine(x,[0,1.181,.177],1.344,.546);
      embers(x,{radius:.531,count:41,up:1.611,gravity:1.244});
      break;
    }
    case 'unlock':case 'lock':lock(x);break;
    case 'chest':case 'courier':chest(x);break;
    case 'tower':spire(x);break;
    case 'craft':case 'gears':case 'repair':make(x);break;
    case 'mouth':mouth(x);break;
    case 'disc':disc(x);break;
    default:return false;
  }
  return true;
}
