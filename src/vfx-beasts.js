import * as T from 'three';
import {effigy,pinions} from './vfx-effigy.js';
import {circle,embers,gauze,pool,seal,spirals} from './vfx-lit.js';

function steed(x){
  const spectral=x.hue==='dusk';
  // The neck nods from the withers, the two front legs fold at their knees.
  effigy(x,'rearing-steed',({ball,rod,curve,gem,ring,box})=>{
    const neck=[.429,1.112,0];
    ball([0,.969,0],[.758,.347,.326],1);
    ball([-.567,1.007,0],[.376,.417,.346],1);
    ball([.493,1.067,0],[.367,.423,.326],1);
    rod(neck,[.786,1.704,0],.319,.199,1,1,neck);
    ball([.887,1.735,0],[.291,.238,.182],1,1,[0,0,-.592],neck);
    rod([.924,1.749,0],[1.267,1.497,0],.174,.126,1,1,neck);
    ball([1.271,1.495,0],[.124,.129,.132],3,1,[0,0,0],neck);
    for(let i=0;i<8;i++){
      const u=i/7;
      gem([.237+.371*u,1.358+.461*u,0],[.137,.173,.104],spectral?0:4,1,[0,0,.667],neck);
    }
    for(let d of [-1,1]){
      gem([.778,1.976,d*.105],[.071,.136,.049],1,1,[0,0,.221],neck);
      ball([.992,1.782,d*.173],[.057,.041,.017],3,1,[0,0,0],neck);
      ball([1.001,1.791,d*.188],[.033,.023,.011],2,1,[0,0,0],neck);
      curve([[1.212,1.526,d*.124],[.865,1.785,d*.192],[.736,1.924,d*.132]],.024,.025,4,1,neck);
      const front=[.514,1.009,d*.211],knee=[.73,d>0?.627:.497,d*.218],hoof=[d>0?.562:.75,d>0?.303:.098,d*.21];
      const joint=d>0?2:3;
      rod(front,knee,.131,.072,1,joint,front);
      ball(knee,[.086,.114,.087],1,joint,[0,0,0],front);
      rod(knee,hoof,.064,.047,1,joint,front);
      rod(hoof,[hoof[0]+.019,hoof[1]-.084,hoof[2]],.069,.098,3,joint,front);
      const rear=[-.545,.937,d*.202],hock=[-.679,.401,d*.208],back=[-.645+d*.116,.106,d*.21];
      ball([-.545,.798,d*.161],[.241,.352,.151],1);
      curve([rear,[-.417,.622,d*.21],hock,back],.12,.051,1);
      rod(back,[back[0]+.018,.022,back[2]],.065,.094,3);
    }
    for(let i=0;i<5;i++){
      const p=[-.796,1.177,.079*(i-2)];
      curve([p,[-1.036,.904,p[2]],[-1.053,.573,p[2]+.04],[-1.204-.046*i,.24-.023*i,p[2]]],.081,.007,spectral?0:4,4,p);
    }
    ball([-.071,1.295,0],[.342,.119,.319],3);
    for(let d of [-1,1]){
      box([-.097,1.127,d*.283],[.539,.362,.064],spectral?6:0,0,[d*.147,0,0]);
      gem([-.09,1.141,d*.33],[.086,.131,.03],2);
    }
  },{
    pose:`if(j>0.){
        q-=pivot;
        if(j==1.)q.xy=spin(-.077*sin(t*3.1)+.142*(1.-alive))*q.xy;
        else if(j<4.)q.xy=spin((j==2.?.67:.2)*(1.-alive)+.076*sin(t*4.+j))*q.xy;
        else q.yz=spin(.311*sin(t*4.))*q.yz;
        q+=pivot;
      }
      q.y*=alive;q.y+=.029*sin(3.*t)*smoothstep(.2,1.,q.y);`,
    surface:spectral?'a*=.62+.33*rim;':'if(ink==1.)c=mix(tint*.53,hot,.21+.46*lit+.18*rim+.22*gleam);if(ink==3.)c*=.29;',unit:.957,yaw:-.59,opaqueParts:!spectral
  });
  if(spectral)gauze(x,{h:1.098,r:.79,n:10,density:.71,wind:-.97});
  else spirals(x,{r:1.17,n:8,close:.41,top:1.83,span:.72});
  circle(x,1.246,8);
}


function canid(x){
  const hound=x.form==='hound',morph=x.form==='morph';
  effigy(x,'familiar-hound',({cut,gem,ball,rod,curve,ring})=>{
    ball([0,.711,0],[.611,.23,.217],1);
    cut([.366,.783,0],[.316,.347,.287],1);
    cut([-.431,.666,0],[.273,.281,.229],1);
    const neck=[.359,.862,0];
    rod(neck,[.564,1.103,0],.262,.17,0,1,neck);
    ball([.63,1.144,0],[.229,.228,.197],1,1,[0,0,0],neck);
    rod([.71,1.161,0],[.981,1.112,0],.146,.071,1,1,neck);
    ball([.979,1.119,0],[.061,.042,.061],3,1,[0,0,0],neck);
    for(let d of [-1,1]){
      gem([.593,hound?1.137:1.361,d*.152],[.096,hound?.187:.173,.081],0,1,[d*.267,0,.124],neck);
      ball([.76,1.191,d*.137],[.053,.031,.026],3,1,[0,0,0],neck);
      ball([.774,1.193,d*.157],[.028,.016,.014],2,1,[0,0,0],neck);
      for(let f of [-1,1]){
        const side=f*.404,a=side+d*.083,base=[a,.061,d*.157];
        curve([[side,.71,d*.12],[side-f*.071,.433,d*.17],[a-f*.072,.253,d*.154],base],.106,.042,1);
        ball(base,[.093,.057,.067],0);
      }
    }
    if(hound)ring([.471,.971,0],[.238,.238,.241],4,0,[0,0,-.72]);
    const p=[-.551,.71,0];
    curve([p,[-.783,.647,0],[-1.031,hound?.861:.429,0],[-1.223,hound?1.06:.36,0]],.159,.031,0,2,p);
  },{
    pose:`if(j>0.){
      q-=pivot;if(j==1.)q.xy=spin(.11*sin(2.71*t))*q.xy;
      else q.xz=spin(.61*sin(t*5.41))*q.xz;
      q+=pivot;
    }
    q.y*=alive;`,opaqueParts:!morph,unit:morph?.704:1.231,yaw:-.751,
    position:morph?[.544,.017,.113]:[0,0,0],
    surface:morph?'a*=.39+.31*rim;':'if(ink==3.)c*=.13;if(ink==1.)c=mix(tint*.236,hot,.12+.39*lit+.18*rim);'
  });
  if(x.formation)return;
  if(morph){
    spirals(x,{top:1.56,r:.736,n:9,turns:.577});seal(x);
  }else{
    circle(x,1.083,hound?4:7);
    embers(x,{radius:.673,speed:.214,up:1.31});
  }
}

function owl(x){
  const flock=x.form==='flock',mail=x.form==='messenger';
  const bird=effigy(x,'night-owl',parts=>{
    const {ball,cut,gem,rod}=parts;
    ball([0,.643,0],[.281,.397,.236],0);
    ball([0,.646,.09],[.223,.321,.201],7);
    for(let j=0;j<4;j++)for(let i=-1;i<2;i++)gem([i*.106,.527+.073*j,.278-.027*Math.abs(i)],[.051,.037,.016],5);
    ball([0,1.123,0],[.362,.337,.323],0);
    for(let d of [-1,1]){
      gem([d*.232,1.373,0],[.104,.21,.094],0,0,[0,0,-d*.611]);
      ball([.139*d,1.146,.261],[.169,.186,.073],7);
      ball([.137*d,1.16,.317],[.104,.116,.063],4);
      ball([.133*d,1.161,.359],[.074,.083,.043],3);
      ball([.116*d,1.198,.396],[.021,.026,.019],2);
      rod([.07*d,.306,.016],[.093*d,.184,.073],.031,.031,4);
      for(let i=-1;i<2;i++)rod([.094*d,.187,.066],[.094*d+i*.046,.126,.191],.026,.011,4);
      pinions(parts,[d*.147,.891,-.09],d,flock?.92:.81);
    }
    gem([0,1.028,.321],[.046,.093,.073],4,0,[-.23,0,0]);
    if(mail)parts.box([0,.207,.166],[.451,.249,.034],7);
  },{
    pose:`if(j>0.){
        q-=pivot;
        q.xy=spin((j==1.?1.:-1.)*(-.296+.413*sin(5.37*t)))*q.xy;
        q+=pivot;
      }
      q.y+=(.117+.114*sin(5.37*t-.6))*alive;
      q.y*=alive;`,opaqueParts:true,yaw:-.084,unit:flock?.689:mail?.756:1.09,position:[0,flock?.446:.156,0],
    surface:'if(ink==3.)c*=.019;if(ink==0.)c*=.41;if(ink==7.)c*=.76;'
  });
  if(mail){
    bird.position.set(.691,.53,.161);
    seal(x,x.mark,{head:false,y:1.856});
  }
  pool(x,flock?.699:1.013);
  spirals(x,{n:flock?3:5,turns:.46,top:1.247,r:.729});
}

function dragon(x){
  effigy(x,'drake',({cut,gem,ball,rod,curve,solid})=>{
    cut([0,.753,0],[.386,.368,.511],0);
    const neck=[0,.861,.16];
    curve([neck,[0,1.129,.17],[0,1.403,.36],[0,1.45,.598]],.231,.126,0,1,neck);
    cut([0,1.421,.684],[.232,.194,.237],0,1,[0,0,0],neck);
    cut([0,1.376,.906],[.143,.096,.201],1,1,[0,0,0],neck);
    cut([0,1.254,.921],[.143,.041,.191],3,1,[0,0,0],neck);
    for(let i=0;i<6;i++)gem([0,.944+.094*i,.34+.03*i],[.127,.067,.046],4,1,[0,0,0],neck);
    for(let d of [-1,1]){
      curve([[d*.103,1.542,.642],[d*.239,1.691,.499],[d*.183,1.816,.382]],.061,.007,4,1,neck);
      gem([d*.131,1.476,.809],[.081,.024,.047],2,1,[0,0,d*.31],neck);
      for(let i=0;i<3;i++){
        const p=[d*.086,1.331,.862+i*.079];
        rod(p,[p[0],1.276,p[2]],.019,.001,7,1,neck);
      }
      for(let j of [-1,1]){
        const foot=[d*.313,.109,j*.333];
        curve([[d*.223,.768,j*.263],[d*.42,.473,j*.129],foot],.14,.07,0);
        ball(foot,[.109,.069,.172],3);
        for(let i=-1;i<=1;i++)gem([foot[0]+i*.062,.087,foot[2]+.121],[.036,.031,.111],7);
      }
      const pivot=[d*.246,.921,-.13],part=d>0?2:3;
      const b=[d*.784,1.626,-.147],tip=[d*1.607,1.482,-.363];
      curve([pivot,b,tip],.074,.026,3,part,pivot);
      rod(b,[d*.813,1.803,-.106],.039,.002,4,part,pivot);
      const fingers=[pivot,[d*.697,.682,-.571],[d*1.131,.781,-.644],[d*1.449,1.093,-.51],tip];
      for(let i=0;i<fingers.length-1;i++){
        const p=fingers[i],z=fingers[i+1];
        rod(b,p,.042,.011,3,part,pivot);
        const points=[];
        for(let j=0;j<=9;j++){
          const u=j/9;
          const v=p.map((a,l)=>a+(z[l]-a)*u);
          v[1]+=.156*Math.sin(u*Math.PI);
          points.push(v);
        }
        const face=new T.BufferGeometry(),verts=[],uv=[];
        for(let j=0;j<9;j++){
          verts.push(...b,...points[j],...points[j+1]);uv.push(0.,0.,1.,j/9,1.,(j+1)/9);
        }
        face.setAttribute('position',new T.Float32BufferAttribute(verts,3));
        face.setAttribute('uv',new T.Float32BufferAttribute(uv,2));face.computeVertexNormals();
        solid(face,[0,0,0],[1,1,1],6,part,[0,0,0],pivot);
      }
    }
    const tail=[0,.719,-.273];
    curve([tail,[.059,.537,-.788],[.358,.298,-1.107],[.731,.264,-1.274],[.97,.559,-1.283]],.21,.021,0,4,tail);
    for(let i=0;i<6;i++)gem([0,.891+i*.103,-.334+.063*i],[.084,.156,.084],4);
  },{
    pose:`if(j>0.){
      q-=pivot;
      if(j==1.)q.xz=spin(.197*sin(3.*t))*q.xz;
      else if(j==4.)q.xz=spin(.236*sin(3.*t))*q.xz;
      else q.xy=spin((j==2.?1.:-1.)*(-1.17*(1.-alive)+.157*sin(t*3.73)))*q.xy;
      q+=pivot;
    }
    q.y*=alive;`,
    surface:'if(ink==6.){a=.86;c=mix(vec3(.217,.008,.014),tint,.24+.53*hash);}if(ink==3.)c*=.28;',
    opaqueParts:true,yaw:-.47,unit:1.08
  });
  circle(x,1.348,9);embers(x,{radius:.754,up:2.413,count:61});
}

function fairy(x){
  effigy(x,'sprite',({ball,gem,rod,ring})=>{
    ball([0,1.257,0],[.136,.174,.137],7);
    ball([0,1.311,-.052],[.164,.163,.13],4);
    rod([0,.541,0],[0,1.08,0],.231,.097,0);
    for(let d of [-1,1]){
      gem([.167*d,1.263,0],[.079,.029,.033],7,0,[0,0,d*.47]);
      ball([.056*d,1.284,.126],[.017,.029,.016],3);
      rod([0,1.047,0],[.313*d,1.013,.16],.057,.027,7);
      rod([.053*d,.591,0],[.093*d,.204,.052],.059,.022,7);
      const p=[.049*d,1.017,-.099],j=d===1?1:2;
      for(let i=0;i<2;i++){
        const rot=[0,0,i?.786*d:-.884*d];
        const mid=[.421*d,i?.776:1.34,-.119];
        const size=[.168,i?.381:.554,.047];
        ball(mid,size,6,j,rot,p);ring(mid,size,2,j,rot,p);
      }
    }
  },{pose:`if(j>0.){q-=pivot;q.xz=spin((j==1.?1.:-1.)*.52*sin(12.*t))*q.xz;q+=pivot;}
    q.y+=.29+.093*sin(t*4.13);q.y*=alive;`,opaqueParts:true,yaw:-.28});
  if(x.formation)return;
  embers(x,{count:54,radius:.54,width:.019,up:1.827});spirals(x,{n:4,r:.516,top:1.361,turns:.7});
}

export function beasts(x){
  switch(x.form){
    case 'steed':steed(x);break;
    case 'wolf':case 'hound':case 'morph':canid(x);break;
    case 'owl':case 'flock':case 'messenger':owl(x);break;
    case 'dragon':dragon(x);break;
    case 'fairy':fairy(x);break;
    default:return false;
  }
  return true;
}
