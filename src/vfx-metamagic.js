import * as T from 'three';
import {animate,fade,ground,polar,sheets,smooth,strokes,tau} from './vfx-traces.js';
import {assembly,relief,sign,tubes} from './vfx-forms.js';
import {circle,embers,life,list,nFor,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {wave} from './vfx-gesture.js';

// Every modifier is a local gesture, never a second casting. No attempt is
// made to guess a subsequent spell, its recipients or its damage element.
function font(x){
  const {k,g,c}=x;
  const sprays=list(nFor(k,19),(i,f)=>{
    const h=1.279+.641*k.rng(),r=.497+.64*k.rng();
    return {path:u=>polar(f*tau+.418*u,r*(.17+.86*u),.091+h*4*u*(1-u)),
      start:.016+.447*k.rng(),width:.043+.089*k.rng(),tail:1.09,span:.794};
  });
  strokes(k,g,'wellspring-of-magic',c,sprays);
  const drops=assembly(put=>{
    for(let i=0;i<42;i++)put(new T.OctahedronGeometry(1),polar(i*2.397,.087,.053),
      [.013,.054+.038*k.rng(),.014],[0,i*.73,.31]);
  });
  life(k,relief(k,g,'falling-starlight',drops,c,{
    motion:`float u=clamp((t-.446*fract(i*.147))/1.216,0.,1.);
      q.y+=4.*u*(1.-u)*(1.04+.677*fract(.674*i));q.xz+=u*vec2(cos(i*2.397),sin(i*2.397))*.827;alpha=sin(3.14159*u);`,
    paint:'c=mix(tint,hot,.51+.41*fract(i*.44));'
  }),.039,.36,1.316,1.69);
  shine(x,[0,.31,.153],1.17,.294);
  circle(x,1.161,9,-.51);wave(x,{at:.219,r:1.317,span:.63,c:tones.pearl});
  embers(x,{y:.14,up:2.61,start:.137,radius:.281,gravity:2.83,count:49});
}

function twinned(x){
  const {g,k}=x;
  const cradle=.993;
  for(const d of [-1,1]){
    const hue=d<0?tones.arcane:tones.rose;
    const path=u=>[d*(.836*u+.093*Math.sin(tau*u)),cradle+.42*Math.sin(Math.PI*u)+.094*u,
      .316-.321*d*Math.sin(u*Math.PI)];
    const gem=effigy(x,'twinned-heart',({gem,ring})=>{
      gem([0,0,0],[.119,.214,.117],1);
      ring([0,0,0],[.207,.258,.22],7,1,[0,0,-.61*d]);
      for(const side of [-1,1])gem([0,side*.356,0],[.031,.062,.037],4);
    },{c:hue,at:.059,hold:1.231,end:1.803,opaqueParts:true,
      pose:'q.xz=spin(j>0.?1.836*t:-2.16*t)*q.xz;',surface:'if(ink==1.)c+=.194*hot;'});
    k.updates.push(t=>{
      const u=smooth((t-.151)/.531);
      gem.position.fromArray(path(u));
      gem.position.y+=.064*u*Math.cos(t*5.43);
    });
    strokes(k,g,'split-arcs',hue,list(5,(i,f)=>({
      path:u=>{const p=path(u);p[1]+=.074*Math.sin(f*tau+u*6.17);p[2]+=.073*Math.cos(f*tau+u*6.17);return p;},
      width:i===0?.129:.047,start:.147+f*.091,span:.501,tail:1.6
    })));
    shine(x,path(1),.741,.637,hue);
    const twin=k.group('mirror-footprint',[.821*d,.013,0],g);
    circle({...x,c:hue,g:twin},.481,4,d*.57);
  }
  shine(x,[0,cradle,.26],.977,.163);wave(x,{h:.983,at:.119,r:.946,span:.677});
}

function quick(x){
  const {g,k,c}=x;
  const flashes=list(17,(i,f)=>{
    const h=.131+f*1.26,j=k.rng();
    return {path:u=>[-1.06+u*2.24,h+.236*u,Math.sin(i*2.341)*.481],span:.17+.06*j,
      start:.09+.289*j,width:i%3?.045:.116,tail:.73,steps:5};
  });
  strokes(k,g,'quicksilver',c,flashes);
  const disks=sheets(3,66,3,(u,v,i)=>polar(u*tau,(.436+.21*i)*(.879+.121*v),.061+.064*i));
  life(k,relief(k,g,'accelerating-tracks',disks,c,{
    motion:'q.xz=spin(i*2.094+t*t*8.)*q.xz;',
    paint:`float dash=pow(max(0.,cos(18.8495*shape.x)),.26);
      c=mix(tint,hot,.051+.828*shape.y);a=dash;`,normal:false
  }),.007,.22,.511,.944);
  seal(x,'bolt',{at:.133,y:1.574,size:.267});shine(x,[0,.874,.284],.848,.327);
  wave(x,{at:.237,r:1.139,span:.257});
}

function empowered(x){
  const {k,g,c}=x;
  const orbit=assembly(put=>list(12,(i,f)=>{
    put(new T.OctahedronGeometry(1),polar(f*tau,.84,.929),[.24,.067,.051],[0,-tau*f,.071]);
  }));
  life(k,relief(k,g,'compressed-shards',orbit,c,{
    motion:`float u=smoothstep(.029,.509,t),burst=smoothstep(.521,.876,t);
      q-=pivot;q*=.47+.74*u;q+=pivot;
      q.xz*=1.34-.92*u+burst*1.44;q.xz=spin(.847*u)*q.xz;
      q.y+=.623*(1.-u+burst)*cos(i*4.81);
      alpha=1.-smoothstep(.59,.891,t);`,paint:'c=mix(tint,hot,.531+.367*lit);'
  }),.016,.21,.691,.883);
  for(let i=0;i<2;i++)wave(x,{at:.461+i*.094,span:.43,r:1.137+.167*i,h:i?.914:.016,tilt:.233*i,edge:.051});
  shine(x,[0,.91,.323],1.674,.531);ripple(x,{at:.513,r:1.269,n:23,h:1.006,span:.221});
  embers(x,{y:.961,start:.54,speed:1.979,up:1.967,gravity:5.39,count:57});
  seal(x,'star',{size:.265,y:1.563,at:.394});
}

function heightened(x){
  const {k,g,c}=x;
  const terraces=sheets(3,72,2,(u,v,i)=>{
    const a=u*tau;
    return polar(a,(.881-.17*i)*(.917+.08*v),.217+.486*i+.173*Math.pow(Math.max(0,Math.cos(a*8)),4)*v);
  });
  life(k,relief(k,g,'ascending-tiers',terraces,c,{
    motion:'float f=smoothstep(.012,.426,t-.174*i);q.y*=f;q.xz=spin(.861*t+i*.39)*q.xz;alpha=f;',
    paint:'c=mix(tint,hot,.27+.67*shape.y);a=.817;',normal:false
  }),.013,.331,1.187,1.757);
  for(let j=0;j<3;j++)wave(x,{h:.254+.486*j,r:.939-.17*j,span:.319,at:.181+.184*j});
  spirals(x,{n:6,span:.721,width:.069,r:.891,top:1.884,close:.963,turns:.233});
  shine(x,[0,1.681,.124],1.054,.746);embers(x,{y:.697,start:.414,up:1.637,gravity:.497,radius:.47});
}

function careful(x){
  const {k,g,c}=x;
  // Curves flow around the quiet, protected centre, then rejoin.
  const streams=list(nFor(k,17),(i,f)=>({
    path:u=>[-1.39+u*2.78,.997+.327*Math.sin(tau*f)*Math.sin(Math.PI*u),
      (i%2?1:-1)*(.531+.054*Math.cos(i*2.74))*Math.sin(Math.PI*u)+.041*f],
    span:.766,start:.06+.369*f,width:i%3?.047:.089,tail:.814
  }));
  strokes(k,g,'spared-centre',c,streams);
  const glass=relief(k,g,'protected-core',new T.SphereGeometry(1,27,14),tones.silver,{
    motion:'q*=smoothstep(.039,.351,t);',
    paint:'c=mix(tint,hot,.24+.76*rim);a=.036+.379*rim;'
  });
  glass.position.y=.793;glass.scale.set(.46,.816,.462);life(k,glass,.051,.41,1.017,1.57);
  seal(x,'shield',{at:.21,size:.271,y:1.483});circle(x,.561,4,-.23);
}

function subtle(x){
  const {k,g,c}=x;
  sign(k,g,'unspoken',c,.337,1.504,`
    d=abs(length(vec2(q.x*.724,q.y+.596))-.759)-.034;
    d=max(d,q.x-.649);
    d=min(d,seg(p,vec2(-.4,-.577),vec2(.4,.577))-.049);`,{at:.069,hold:.776,end:1.193});
  const weave=sheets(4,41,3,(u,v,i)=>polar(i*1.571+u*6.183,.56,.13+1.361*u+.092*v));
  life(k,relief(k,g,'falling-silent',weave,c,{
    motion:'q.xz*=1.-.73*smoothstep(.17,1.01,t);q.xz=spin(-1.21*t)*q.xz;',
    paint:'c=mix(tint,hot,.39+.47*lit);a=(.11+.47*shape.y)*smoothstep(.03,.401,hash-.361*t);'
  }),.027,.31,.743,1.18);
  pool(x,.837,.317);
}

function distant(x){
  const {k,g,c}=x;
  const gates=assembly(put=>list(4,(i,f)=>{
    const a=.19+.076*i;
    put(new T.TorusGeometry(a,.014,6,38),[-.71+i*.491,.84+.12*i,.271],[1,1,1],[0,1.321,.27],i);
  }));
  life(k,relief(k,g,'expanding-distance',gates,c,{
    motion:'float u=smoothstep(.0,.446,t-i*.131);q-=pivot;q*=u;q+=pivot;q.x*=u;alpha=u;',
    paint:'c=mix(tint,hot,.38+.27*lit+.31*rim);'
  }),.01,.33,1.094,1.543);
  strokes(k,g,'unfolding-reach',c,list(5,(j,f)=>({
    path:u=>[-1.317+2.69*u,.678+.663*u+.106*Math.sin(f*tau+u*8.71),.271+.13*Math.cos(f*tau+u*8.71)],
    width:j===0?.136:.042,span:.56,start:.349+.04*f,tail:1.331
  })));
  sign(k,g,'farther',c,.333,1.539,`
    d=seg(vec2(p.x,q.y),vec2(-.351,.369),vec2(.014,0.))-.059;
    d=min(d,seg(vec2(p.x,q.y),vec2(.081,.369),vec2(.446,0.))-.059);
    d=min(d,seg(p,vec2(-.634,0.),vec2(.419,0.))-.051);`);
}

function hourglass(x){
  const {k,g,c}=x;
  effigy(x,'turning-hourglass',({rod,ring,gem})=>{
    for(const d of [-1,1]){
      const cap=[0,d*.369,0];
      rod([0,d*.361,0],[0,d*.411,0],.247,.264,4);
      ring(cap,[.227,.23,.232],2,0,[Math.PI/2,0,0]);
      rod([0,d*.016,0],cap,.023,.194,6);
      for(let j=0;j<3;j++)rod(polar(j*tau/3,.211,0),polar(j*tau/3,.211,d*.369),.016,.016,4);
    }
    for(let i=0;i<13;i++)gem([0,.157,0],[.018,.023,.018],2,i+1);
  },{position:[.587,1.041,.137],pose:`
    if(j>0.){float u=fract(t*1.41+j*.129);q.y=.36-.681*u+q.y-.157;
      q.xz+=abs(q.y)*.28*vec2(sin(j*2.98),cos(j*2.98));}
    q.xy=spin(3.14159*(1.-alive))*q.xy;q.yz=spin(-.326)*q.yz;
    q.y+=.063*sin(4.*t);q*=.46+.54*alive;`,
    surface:'if(ink==6.)a=.16+.24*rim;'
  });
  ground(k,g,c,.986,t=>fade(t,.011,.46,1.671,2.31),`
    vec4 paint(){
      float d=length(p),a=atan(p.y,p.x);
      float ticks=pow(max(0.,cos(12.*a)),44.)*step(.689,d)*step(d,.864);
      float hour=line(d-.817,.012)+.49*line(d-.939,.005);
      float hand=pow(max(0.,cos(a+1.57*floor(age*6.3)/6.3)),366.)*step(d,.744);
      return vec4(mix(tint,hot,.318+.417*hand),.663*hour+.71*ticks+hand);
    }`);
  wave(x,{at:.586,r:1.121,span:1.01});embers(x,{y:.841,up:.719,start:.31,count:24,speed:.61});
}

function transmute(x){
  const {k,g}=x;
  const hues=[tones.fire,tones.ice,tones.spark,tones.acid];
  for(const [i,c] of hues.entries()){
    const body=relief(k,g,'element-'+i,new T.IcosahedronGeometry(1,i===0?2:0),c,{
      motion:'q.xy=spin(t*3.)*q.xy;',
      paint:`c=mix(tint,hot,.13+.24*lit+.31*rim+.28*gleam+.21*hash);`
    });
    const path=u=>{
      const a=(i*.25+u*.363)*tau,d=.223+.546*Math.sin(u*2.613);
      const [x,,z]=polar(a,d,0);
      return [x,.227+u*1.173-.361*x+.136*Math.sin(a*2.),z];
    };
    animate(k,body,t=>{
      const u=Math.max(0,Math.min(1,(t-.079)/1.09));
      body.position.fromArray(path(u));body.scale.setScalar(.127+.047*Math.sin(u*Math.PI));
      return fade(t,.071,.29,1.27,1.644);
    });
    strokes(k,g,'elemental-exchange',c,list(4,(j)=>({
      path:u=>{const p=path(u);p[1]+=.057*Math.sin(u*15+j);return p;},
      width:j?.064:.207,span:1.09,start:.08+.013*j,tail:.746,steps:41
    })));
    embers({...x,c},{start:.216+i*.121,count:17,y:.493,up:1.374,gravity:.16,radius:.49,speed:.491});
  }
  circle(x,.959,4,.79);shine(x,[0,.89,.18],.831,.294);
}

function seek(x){
  const {k,g,c}=x;
  const path=u=>{
    const a=u*13.147,d=(1-u)*1.156;
    return [.476*u+d*Math.cos(a),.481+u*.893+.591*d*Math.sin(a),.311+d*.741*Math.sin(a)];
  };
  const seeker=relief(k,g,'homing-mote',new T.OctahedronGeometry(.091),c,{paint:'c=hot;'});
  animate(k,seeker,t=>{
    seeker.position.fromArray(path(smooth(t/.883)));seeker.rotation.set(t*8.31,t*6.1,t*2.71);
    return fade(t,.034,.241,.863,1.117);
  });
  strokes(k,g,'seeking-orbit',c,list(5,(i)=>({
    path:u=>{const p=path(u);p[0]+=.047*Math.cos(i+u*17);p[1]+=.061*Math.sin(i+u*17);return p;},
    width:i?.046:.136,span:.884,start:.019+.013*i,tail:.627,steps:67
  })));
  const lock=k.group('acquired',[.473,0,.31],g);
  seal({...x,g:lock},'target',{size:.326,y:1.161,head:false,at:.366});
  wave({...x,g:lock},{h:1.373,at:.813,r:.471,span:.284,tilt:1.287});
  shine(x,path(1),.93,.897);pool(x,.861);
}

function guidance(x){
  const {k,g,c}=x;
  const die=k.group('guided-die',[.489,1.171,.247],g);
  const shape=new T.IcosahedronGeometry(.349);
  const wire=new T.EdgesGeometry(shape);
  const edges=wire.getAttribute('position');
  const segments=tubes(edges.count/2,1,5,(u,i)=>{
    const v=new T.Vector3().fromBufferAttribute(edges,2*i+u);
    return [v.x,v.y,v.z,.009];
  });
  wire.dispose();
  const body=relief(k,die,'facets-of-fortune',shape,c,{
    paint:'c=mix(tint*.366,hot,.04+.19*rim+.16*lit+.607*gleam);a=.967;'
  });
  body.material.depthWrite=true;
  life(k,body);life(k,relief(k,die,'golden-edges',segments,tones.sun,{paint:'c=mix(tint,hot,.49+.46*lit);',order:4}));
  k.updates.push(t=>{
    const u=smooth((t-.043)/.849);
    die.rotation.set(8.911*u,7.167*u,3.571*u);
    die.position.y=.77+.46*Math.sin(Math.PI*u)+.291*u+.052*Math.sin(4.137*t);
  });
  const path=list(5,(i,f)=>({
    path:u=>[.489+.563*Math.sin(u*tau+f),.319+u*1.06,.247+.451*Math.cos(u*tau+f)],
    width:i===0?.118:.063,start:.16+f*.08,span:.823,tail:.719
  }));
  strokes(k,g,'guiding-fate',tones.sun,path);shine(x,[.486,1.057,.47],.75,.873,tones.sun);
  embers(x,{count:33,radius:.69,y:.241,up:1.636,gravity:.327});circle(x,.911,5);
}

export function metamagic(x){
  switch(x.id){
    case 'font-of-magic':font(x);break;
    case 'twinned-spell':twinned(x);break;
    case 'quickened-spell':quick(x);break;
    case 'empowered-spell':empowered(x);break;
    case 'heightened-spell':heightened(x);break;
    case 'careful-spell':careful(x);break;
    case 'subtle-spell':subtle(x);break;
    case 'distant-spell':distant(x);break;
    case 'extended-spell':hourglass(x);break;
    case 'transmuted-spell':transmute(x);break;
    case 'seeking-spell':seek(x);break;
    case 'magical-guidance':guidance(x);break;
    default:return false;
  }
  return true;
}
