import {beasts} from './vfx-beasts.js';
import {effigy} from './vfx-effigy.js';
import {antlers} from './vfx-briar.js';
import {smooth} from './vfx-traces.js';
import {circle,embers,shine,spirals,tones} from './vfx-lit.js';
import {leaves,wave} from './vfx-gesture.js';

function procession(x,sprites){
  const {k,g}=x;
  // A single group at a public point can show a whole pack. With explicit
  // recipients each gets one, not three extra apparitions per creature.
  const n=x.count>1?1:3;
  const positions=sprites?[[-.876,.339,.07],[.016,.721,-.23],[.862,.136,.181]]:
    [[-.756,0,.467],[.756,0,.491],[.106,0,-.723]];
  for(let i=0;i<n;i++){
    const p=n===1?[0,0,0]:positions[i];
    const stage=k.group(sprites?'wood-sprite':'wolf-pack',p,g);
    const hue=sprites?[tones.rose,tones.viridian,tones.sun]:[[0x004a43,0xabffce],tones.silver,[0x332a2d,0xf9b485]];
    const yaw=sprites?.33*(1-i):[-.27,-1.69,.17][i];
    beasts({...x,g:stage,formation:true,at:.083+i*.131,form:sprites?'fairy':'wolf',c:hue[i]});
    k.updates.push(t=>{
      const f=smooth((t-.021-.13*i)/.69);
      stage.scale.setScalar((sprites?.709:.543)*(.146+.854*f));
      stage.rotation.y=yaw+(1-f)*(sprites?1.61:-.61);
      stage.position.set(p[0]*f,p[1]*f+.287*Math.sin(Math.PI*f),p[2]*f);
    });
    shine(x,[p[0],p[1]+.517,p[2]],.88,.293+.16*i,hue[i]);
  }
  circle(x,n===1?.872:1.691,sprites?5:3,.157);
  embers(x,{radius:1.,up:1.63,count:63,gravity:.33,width:.017});
  leaves(x,{n:41,h:1.448,r:1.41});spirals(x,{n:5,turns:.49,r:1.41,top:1.39});
}

function beetle(x){
  effigy(x,'giant-stag-beetle',({ball,rod,gem,curve,cut})=>{
    ball([0,.521,-.24],[.362,.254,.579],3);
    ball([0,.542,.231],[.33,.297,.284],0);
    cut([0,.543,.512],[.308,.227,.218],3);
    for(let i=0;i<5;i++){
      const s=.302-.027*i;
      ball([0,.433,-.15-i*.129],[s,.174,.096],i%2?3:5);
    }
    for(const d of [-1,1]){
      const wing=[d*.131,.722,.192],joint=d>0?1:2;
      ball([d*.223,.681,-.282],[.187,.161,.513],0,joint,[.141,-d*.21,0],wing);
      for(let j=0;j<4;j++){
        const p=[d*(.223+.024*j),.843-j*.009,-.057-.133*j];
        gem(p,[.048,.018,.071],j%2?1:4,joint,[.111,-.232*d,0],wing);
      }
      ball([d*.253,.596,.534],[.077,.084,.104],2);
      ball([d*.271,.613,.58],[.059,.067,.067],3);
      const horn=[d*.172,.49,.631],mid=[d*.239,.513,.895];
      curve([horn,[d*.214,.457,.766],mid,[d*.181,.661,1.03],[d*.107,.751,1.054]],.074,.017,4,5,horn);
      rod(mid,[d*.109,.58,.892],.041,.004,4,5,horn);
      curve([[d*.163,.676,.582],[d*.34,.862,.756],[d*.523,.897,.913]],.024,.011,1);
      ball([d*.523,.897,.913],[.031,.031,.031],2);
      for(let i=0;i<3;i++){
        const z=.287-.301*i,p=[d*.222,.478,z],s=(1-i)*.29;
        const knee=[d*(.533+.114*(i%2)),.617,z+s],toe=[d*(.743+.103*(i%2)),.071,z+s*1.756];
        const j=(i%2===0)===(d>0)?3:4;
        rod(p,knee,.077,.037,0,j,p);ball(knee,[.061,.058,.061],4,j,[0,0,0],p);
        rod(knee,toe,.048,.021,3,j,p);
        rod(toe,[toe[0]+.141*d,.021,toe[2]+.132],.031,.005,1,j,p);
      }
    }
  },{unit:1.16,yaw:-.72,opaqueParts:true,
    pose:`if(j>0.){
        q-=pivot;
        if(j<2.5){
          q.xz=spin((j==1.?1.:-1.)*(.157+.329*sin(5.37*t)))*q.xz;
          q.yz=spin(.31+.191*sin(5.37*t))*q.yz;
        }else if(j<4.5){
          float phase=sin(t*7.13)*(j==3.?1.:-1.);
          q.y+=max(phase,0.)*.09;q.z+=phase*.093;
        }else q.yz=spin(.184*sin(t*4.9))*q.yz;
        q+=pivot;
      }
      q*=.13+.87*alive;q.y+=.021*sin(7.13*t);`,
    surface:`if(ink==0.)c=mix(vec3(.003,.052,.061),vec3(.09,.79,.431),.163+.57*lit+.19*rim)+.34*hot*gleam;
      if(ink==3.)c=vec3(.006,.028,.061)+.19*shine*vec3(.114,.47,.67);
      if(ink==5.)c*=.41;`
  });
  circle(x,1.412,6,-.23);leaves(x,{h:.91,s:.051,r:1.07,n:24});
  wave(x,{span:.73,r:1.27});spirals(x,{top:.836,r:.924,n:5,turns:.62});
}

// This is a spirit echo of the transformation, never a replacement for the
// actor or an assertion about which native beast was selected.
function stag(x){
  effigy(x,'shape-of-the-stag',parts=>{
    const {ball,curve,rod,gem,cut}=parts;
    ball([0,.842,0],[.282,.303,.588],0);
    ball([0,.794,-.394],[.294,.322,.327],1);
    ball([0,.857,.363],[.301,.363,.309],1);
    const neck=[0,.976,.349];
    rod(neck,[0,1.474,.609],.274,.137,0,1,neck);
    cut([0,1.53,.649],[.21,.237,.213],1,1,[0,0,0],neck);
    rod([0,1.535,.693],[0,1.406,.933],.146,.078,7,1,neck);
    ball([0,1.407,.933],[.089,.049,.064],3,1,[0,0,0],neck);
    antlers(parts,[0,1.635,.581],1.037,1);
    for(const d of [-1,1]){
      ball([d*.137,1.546,.797],[.047,.039,.034],3,1,[0,0,0],neck);
      ball([d*.151,1.554,.82],[.023,.021,.017],2,1,[0,0,0],neck);
      gem([d*.224,1.61,.616],[.167,.087,.061],0,1,[0,0,d*.371],neck);
      for(const f of [-1,1]){
        const z=f*.403,p=[d*.152,.851,z],knee=[d*.177,.42,z-.12],foot=[d*.19,.087,z+.137*d*f];
        const j=f*d>0?2:3;
        curve([p,knee,foot],.114,.034,f<0?0:1,j,p);
        cut([foot[0],.062,foot[2]+.026],[.054,.062,.081],4,j,[0,0,0],p);
      }
      for(let i=0;i<5;i++)gem([.267*d,.861+.103*Math.cos(i*2.),-.081*i],[.024,.038,.049],2);
    }
    gem([0,.929,-.714],[.089,.073,.167],7,0,[.56,0,0]);
  },{unit:.91,yaw:1.063,position:[.253,.01,.197],
    pose:`float rest=smoothstep(1.04,1.79,t);
      if(j>0.){
        vec3 joint=j==1.?vec3(0.,.976,.349):pivot;
        q-=joint;
        q.yz=spin(j==1.?(.43*(1.-alive)+.08*sin(t*2.4)):(j==2.?1.:-1.)*.591*sin(t*8.1)*(1.-rest))*q.yz;
        q+=joint;
      }
      q*=alive*(1.-.53*rest);
      q.z+=.44*rest-.384*(1.-alive);
      q.y+=.193*sin(3.14159*alive);
      alpha=.86-.26*rest;`,
    surface:`c=mix(vec3(.011,.223,.124),vec3(.716,1.,.69),.14+.44*lit+.37*rim+.21*wave);
      if(ink==4.||ink==2.)c=vec3(1.,.837,.357);
      if(ink==3.)c=vec3(.013,.046,.021);
      a=ink==2.||ink==4.?.98:.42+.49*rim;`
  });
  circle(x,.944,5,-.147);spirals(x,{r:.771,turns:1.1,top:1.924,n:8,span:.69});
  leaves(x,{n:55,r:.99,s:.087,wind:1.77,h:1.86});
  shine(x,[.27,.947,.31],1.36,.538,tones.sun);wave(x,{r:1.263,span:.63});
}

export function menagerie(x){
  switch(x.id){
    case 'conjure-animals':procession(x,false);break;
    case 'conjure-woodland-beings':procession(x,true);break;
    case 'wild-companion':
      beasts({...x,form:'owl',c:[0x1c3a29,0xd1f6c9]});
      leaves(x,{h:1.89,r:.916,n:26});wave(x,{h:.13,r:1.07});break;
    case 'giant-insect':beetle(x);break;
    case 'wild-shape':stag(x);break;
    default:return false;
  }
  return true;
}
