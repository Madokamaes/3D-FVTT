import * as T from 'three';
import {fade,ground,polar,sheets,smooth,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,sign,turn} from './vfx-forms.js';
import {embers,gauze,life,list,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {comet,leaves,wave} from './vfx-gesture.js';
import {healingPlus} from './vfx-restoration.js';

function fist(x,duration,hit,d){
  const {k,g,c}=x;
  const p=g.position.clone();p.y+=.963+.076*d;
  const a=k.source.clone();a.y+=.273;
  const self=x.key===k.event.sourceKey;
  if(self){p.x+=.34*d;p.z+=.53;a.x+=.193*d;}
  const path=journey(k,p,.039,d*.079,a),dir=p.clone().sub(a).normalize();
  const start=hit-duration;
  const hand=effigy(x,'ki-fist',({box,ball,rod})=>{
    rod([0,0,-.61],[0,0,-.031],.035,.149,6);
    box([0,.014,-.164],[.289,.232,.052],4);
    ball([0,0,.017],[.181,.126,.158],0);
    for(let j=0;j<4;j++){
      const v=.083*(j-1.5);
      ball([v,.019,.179],[.041,.112,.059],1);
      ball([v,.09,.143],[.044,.055,.07],7);
    }
    ball([-.122*d,-.119,.096],[.143,.066,.073],7,0,[0,-.376*d,.16*d]);
  },{parent:k.root,at:start,hold:hit+.026,end:hit+.217,opaqueParts:true,
    surface:'a=ink==6.?.29:.83+.11*rim;if(ink==1.||ink==7.)c=mix(tint*.69,hot,.09+.47*lit+.18*rim);'});
  hand.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),dir);
  hand.rotateZ(.51*d);
  k.updates.push(t=>{
    const u=smooth((t-start)/duration);
    hand.position.fromArray(path(.119+.681*u));
    hand.scale.setScalar(.473+.66*u);
    hand.visible=t>=start&&t<hit+.23;
    hand.material.opacity=fade(t,start,start+.057,hit+.017,hit+.224);
  });
  strokes(k,k.root,'knuckle-trails',c,list(7,(j,f)=>({
    path:u=>path(u,.14*Math.sin(tau*f+u*1.81),.14*Math.cos(tau*f+u*1.81)),
    width:j%2?.039:.064,span:duration,start:start+.017*f,tail:1.21
  })));
  if(!self){
    const impact=k.group('ki-impact',[0,p.y-g.position.y,0],g);
    impact.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir);
    wave({...x,g:impact},{h:0,at:hit-.018,r:.68,span:.317});
    ripple({...x,g:impact},{n:12,r:.684,h:.016,span:.122,at:hit});
  }
  shine(x,[p.x-g.position.x,p.y-g.position.y,p.z-g.position.z],1.127,hit);
  embers(x,{start:hit,count:32,radius:.134,y:.94,up:1.04,gravity:3.33,speed:1.87,span:.44,spread:.065});
}

function blows(x){
  switch(x.id){
    case 'flurry-of-blows':
      fist(x,.168,.209,1);fist(x,.196,.603,-1);break;
    case 'unarmed-fighting':
      fist(x,.248,.411,1);wave(x,{at:.423,r:.979,span:.423,c:tones.earth});break;
    case 'stunning-strike':{
      const {k,g,c}=x;
      fist(x,.171,.377,1);
      const shards=assembly(put=>list(5,(i,f)=>{
        const p=polar(f*tau,.389,1.54+.084*Math.cos(i*7.2));
        for(let j=0;j<2;j++)put(new T.OctahedronGeometry(1),p,[.034,.118,.034],[0,0,j*1.57],i);
      }));
      life(k,relief(k,g,'stunning-stars',shards,tones.sun,{
        motion:'q.xz=spin(5.17*t)*q.xz;q.y+=.076*sin(i+4.93*t);',paint:'c=hot;'
      }),.39,.59,1.12,1.69);
      for(let j=0;j<3;j++)wave(x,{at:.371+.076*j,h:1.31+.094*j,tilt:.374-.18*j,r:.713,c,span:.42});
      break;
    }
    case 'ki-fueled-attack':
      spirals(x,{n:6,r:.61,base:.83,top:.14,turns:.806,span:.301,close:.93});
      fist(x,.218,.429,-1);
      for(let j=0;j<2;j++)wave(x,{at:.431+j*.083,h:.887,r:1.03,tilt:1.17*j,span:.49});
  }
}

function missile({rod,gem}){
  rod([0,0,-.46],[0,0,.46],.019,.019,5);
  gem([0,0,.43],[.061,.04,.132],2);
  gem([0,0,-.362],[.053,.031,.114],4);
}
function deflect(x,release){
  const {k,g,c}=x;
  if(release){
    const end=g.position.clone();end.y+=.887;
    const p=comet(x,{end,span:.371,bend:.19,at:.121,side:-.246,width:.062,depth:.071,turns:2.41});
    const dart=effigy(x,'returned-missile',missile,{parent:k.root,at:.011,hold:.431,end:.53});
    k.updates.push(t=>{
      const u=Math.min(1,Math.max(0,(t-.121)/.371));
      dart.position.fromArray(p(u));dart.lookAt(...p(u+.007));dart.translateZ(-.425);
      dart.material.opacity=fade(t,.051,.136,.471,.531);
    });
    shine(x,[0,.89,0],1.22,.49);ripple(x,{h:.937,at:.491,span:.203,r:.714});
    embers(x,{y:.84,up:1.2,start:.481,gravity:3.47,speed:2.36});
    return;
  }
  // This is a short local deflection arc. The reaction carries no reliable
  // attack origin, so no line is drawn towards another actor.
  const paths=list(8,(i,f)=>({
    path:u=>polar(-1.361+u*4.076+.23*f,.69-.069*Math.sin(u*Math.PI),.447+.88*u+.143*f),
    width:i%2?.04:.076,span:.316,tail:1.29,start:.014+.047*f
  }));
  strokes(k,g,'catching-current',c,paths);
  const caught=effigy(x,'caught-dart',missile,{at:.012,hold:.563,end:.967});
  k.updates.push(t=>{
    const u=smooth(t/.304);
    caught.position.set(.526+.729*(1-u),1.069+.147*(1-u),.323);
    caught.rotation.set(0,-1.321+t*.666,.937*smooth((t-.231)/.417),'ZYX');
  });
  shine(x,[.51,1.09,.31],1.184,.314);
  wave(x,{at:.289,h:1.01,tilt:1.22,r:.757,span:.357});embers(x,{y:1.091,start:.289,up:1.051,gravity:4.66,speed:1.31});
}

// The two halves travel around the user in opposite directions before the
// taijitu settles. It is a display of the stance, with no extra target.
function patient(x){
  const {k,g,c}=x;
  const yin=ground(k,g,c,.867,t=>fade(t,.026,.466,1.86,2.36),`
    ${turn}
    vec4 paint(){
      vec2 q=spin(age*.887)*p;
      float d=length(q);
      float a=length(q-vec2(0.,.41)),b=length(q+vec2(0.,.41));
      float pos=q.x>.0?1.:0.;
      if(a<.41)pos=0.;if(b<.41)pos=1.;
      if(a<.107||b<.107)pos=1.-pos;
      float r=line(d-.88,.013)+line(d-.925,.006);
      vec3 base=mix(vec3(.002,.017,.019),hot*.82,pos);
      return vec4(mix(base,hot,r),.73*(1.-smoothstep(.809,.824,d))+.97*r);
    }`);
  yin.material.blending=T.NormalBlending;
  for(const d of [-1,1]){
    const paths=list(4,(i,f)=>({
      path:u=>polar(d*u*5.32+d*.91,.526+.19*Math.sin(Math.PI*u)+.04*f,.041+u*1.422+.167*f),
      span:.531,start:.027+i*.047,tail:1.19,width:.131
    }));
    strokes(k,g,'yin-yang-stance',d>0?c:tones.death,paths,d<0);
  }
  gauze(x,{r:.563,h:1.35,n:4,density:.241,slope:2.94,wind:.51});
  const dots=assembly(put=>list(2,(i,f)=>put(new T.SphereGeometry(.089,13,9),polar(f*tau,.607,.874),[1,1,1])));
  life(k,relief(k,g,'orbiting-chi',dots,c,{
    motion:'q.xz=spin(t*3.68)*q.xz;q.y+=.183*sin(t*3.68+i*3.14159);',
    paint:'c=i<.5?hot:mix(vec3(.012,.021,.029),tint,rim+.034);'
  }));
}

function step(x){
  const {k,g,c}=x;
  // Feathered insteps curl outwards and unravel into a rising slipstream.
  const fans=assembly(put=>{
    for(const d of [-1,1])for(let i=0;i<9;i++){
      const a=.31+.114*i,l=.381-.016*i,p=[.19*d,.207,.071];
      put(new T.OctahedronGeometry(1),[p[0]+d*Math.cos(a)*l,p[1]+Math.sin(a)*l,p[2]-.183-.046*i],
        [l+.083,.061,.043],[0,.63*d,d*a],i,p);
    }
  });
  life(k,relief(k,g,'winged-step',fans,c,{
    motion:`q-=pivot;q.xy=spin(sign(pivot.x)*.26*sin(t*15.))*q.xy;
      q*=smoothstep(.009,.311,t-i*.009);q+=pivot;q.y+=2.37*max(0.,t-.684);`,
    paint:'c=mix(tint,hot,.41+.31*lit+.21*rim+.27*gleam);'
  }),.012,.319,.67,1.091);
  wave(x,{r:1.163,at:.026,span:.34});
  spirals(x,{r:1.12,top:1.46,n:8,span:.458,turns:.72,width:.169,close:.777});
  leaves(x,{n:19,h:1.784,r:.826,s:.074,wind:2.79,hold:.613,end:1.23,c:tones.silver});
}

function restore(x,monk){
  const {k,g}=x;
  healingPlus(k,g,.21);
  if(monk){
    const orbs=assembly(put=>list(7,i=>put(new T.OctahedronGeometry(.074),[0,.417+.148*i,.226],[1,1,1])));
    life(k,relief(k,g,'healing-points',orbs,x.c,{
      motion:'q.xz=spin(t*3.412+i*.539)*q.xz;alpha=smoothstep(.03,.206,t-i*.098);',
      paint:'c=mix(tint,hot,.6+.31*lit);'
    }),.014,.282,1.03,1.64);
    for(let i=0;i<3;i++)wave(x,{h:.551+i*.226,r:.59+.092*i,at:.091+.141*i,span:.573});
    spirals(x,{turns:1.3,n:4,r:.532,top:1.46,width:.076,span:.794});
  }else{
    // Two breaths with a pulse running from the feet into the chest.
    for(const at of [.038,.459]){
      wave(x,{at,r:1.14,span:.482});
      spirals(x,{start:at,n:9,base:.06,top:1.097,turns:.277,close:.871,r:.859,width:.13,span:.347});
      shine(x,[0,1.019,.217],.9,at+.327);
    }
    gauze(x,{r:.529,h:1.35,n:6,density:.287,slope:.57,open:.57});
  }
  pool(x,1.059);embers(x,{start:.097,radius:.39,speed:.21,up:1.863,gravity:.36,count:41});
}

function focus(x){
  const {k,g,c}=x;
  sign(k,g,'breathing-reticle',c,.426,1.583,`
    float s=1.-smoothstep(.063,.576,age);
    float ring=.441+s*.33;
    d=min(r-.067,abs(r-ring)-.037);
    d=min(d,seg(q,vec2(0.,ring-.13),vec2(0.,ring+.33))-.031);
    d=min(d,seg(q,vec2(ring-.13,0.),vec2(ring+.33,0.))-.031);`,{at:.013,hold:1.176,end:1.763});
  strokes(k,g,'focused-breath',c,list(13,(i,f)=>({
    path:u=>polar(tau*f+u*.44,.93*(1-u)+.073,.171+1.09*u),
    start:.02+i*.013,span:.431,tail:.69,width:i%3?.039:.081
  })));
  shine(x,[0,1.09,.193],.583,.567);pool(x,.806);
}

function lotus(x){
  const {k,g,c}=x;
  const buds=sheets(17,14,5,(u,v,i)=>{
    const inner=i<7,d=inner?.664:.971;
    const a=(i-7)*tau/(inner?7:10)+(v-.5)*Math.sin(Math.PI*u)*(inner?1.12:.816);
    return polar(a,.109+u*d,.021+.14*Math.sin(Math.PI*u)+u*u*(inner?.672:.298)+.231*Math.abs(v-.5)*u);
  });
  life(k,relief(k,g,'still-lotus',buds,c,{
    motion:`float w=smoothstep(.013,.727,t-.163*uv.x);
      q.xz*=w;q.y+=(1.-w)*uv.x*.64;alpha=w;`,
    paint:`float edge=line(abs(shape.y-.5)-.436,.033);
      c=mix(tint,hot,.16+.37*shape.x+.23*rim+.41*edge);
      a=.527+.161*rim+.221*edge;`
  }));
  for(let j=0;j<3;j++)wave(x,{at:.071+j*.291,r:1.29,span:.773,edge:.011});
  embers(x,{radius:.69,y:.041,up:.947,gravity:.417,speed:.103,width:.029,count:29});
  seal(x,'sprout',{size:.192,y:1.479,at:.531});pool(x,1.321);
}

export function discipline(x){
  switch(x.id){
    case 'flurry-of-blows':case 'unarmed-fighting':case 'stunning-strike':case 'ki-fueled-attack':blows(x);break;
    case 'deflect-missiles':case 'return-missile':deflect(x,x.id==='return-missile');break;
    case 'second-wind':case 'quickened-healing':restore(x,x.id==='quickened-healing');break;
    case 'patient-defense':patient(x);break;
    case 'step-of-the-wind':step(x);break;
    case 'focused-aim':focus(x);break;
    case 'stillness-of-mind':lotus(x);break;
    default:return false;
  }
  return true;
}
