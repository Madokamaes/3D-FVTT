import * as T from 'three';
import {fade,ground,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief,tubes} from './vfx-forms.js';
import {circle,embers,life,list,nFor,pool,ripple,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {leaves,wave} from './vfx-gesture.js';
import {healingPlus} from './vfx-restoration.js';

function whip(x){
  const {k,g,c,at}=x;
  const tip=g.position.clone().add(new T.Vector3(0,.85,0));
  const path=journey(k,tip,.233,.22);
  const spine=(u,j=0)=>{
    const a=u*19.3+j*2.094,w=Math.sin(u*Math.PI)*.22;
    return path(u,.04*Math.cos(a)+w*Math.sin(u*10),.038*Math.sin(a)+w*Math.cos(u*9.13));
  };
  const briar=tubes(3,64,6,(u,j)=>[...spine(u,j),(.048-.027*u)*(j?.77:1)]);
  const thorns=assembly(put=>{
    for(let i=0;i<22;i++){
      const u=.09+.04*i,p=spine(u,i%3);
      put(new T.ConeGeometry(.044,.194,5),p,[1,1,1],[i*2.4,.03,.55],u);
    }
  });
  for(const [geo,f,thorn] of [[briar,'uv.x',false],[thorns,'i',true]]){
    const v=relief(k,k.root,thorn?'thorn-barbs':'whip-stems',geo,thorn?tones.lime:c,{
      motion:`float u=${f},head=smoothstep(.032,.401,t)-smoothstep(.586,.984,t);
        alpha=smoothstep(-.066,.014,head-u);q.y+=sin(u*3.14159)*.164*sin(9.17*u-12.*t);`,
      paint:`c=mix(tint*.51,hot,.14+.31*lit+.18*hash+.19*rim+${thorn?'.13':'0.'});`
    });
    life(k,v,.008,.132,.72,1.);
  }
  strokes(k,k.root,'whip-crack',tones.viridian,list(3,(i)=>({
    path:u=>spine(u,i),span:.366,start:at+.02*i,width:.069,tail:.38,steps:54
  })));
  shine(x,[0,.85,0],1.17,.406);ripple(x,{r:.84,h:.814,at:.4,n:10,span:.168});
  leaves(x,{at:.36,n:27,h:1.37,s:.11,hold:.63,end:1.34,wind:2.7});
}

function claws(x){
  const {k,g,c}=x;
  const a=k.group('claw-contact',[0,.821,0],g);
  a.rotation.y=Math.atan2(k.source.x-g.position.x,k.source.z-g.position.z)+.98;
  const cuts=list(4,i=>({
    path:u=>[-.74+1.32*u+.155*(i-1.48),.66-1.49*u+.113*i,.32*Math.sin(Math.PI*u)+.031*i],
    start:.249+i*.031,span:.181,tail:2.74,width:.15-.014*i,taper:.26
  }));
  strokes(k,a,'acid-claw-recess',tones.death,cuts.map(v=>({...v,width:v.width*1.56})),true);
  strokes(k,a,'acid-claw',c,cuts);
  shine(x,[0,.92,.163],1.33,.43);
  embers(x,{y:.79,start:.381,gravity:4.83,count:59,width:.042,speed:1.53,up:1.36});
  wave(x,{r:.73,at:.417,span:.46});pool(x,.83,.57);
}

function stones(x){
  const {k,c,g}=x;
  const geo=assembly(put=>{
    for(let j=0;j<3;j++){
      const p=polar(j*tau/3,.61,.877);
      put(new T.DodecahedronGeometry(1),p,[.211,.267,.197],[.32,j,.27],j);
      for(const d of [-1,1]){
        put(new T.TorusGeometry(.263,.012,5,24),p,[1,1,1],[1.39,.52*d,.25*d],j+3,p);
        put(new T.OctahedronGeometry(1),[p[0],p[1],p[2]+d*.201],[.074,.12,.041],[0,0,0],j+6,p);
      }
    }
  });
  const m=relief(k,g,'charged-pebbles',geo,c,{
    motion:`float f=mod(i,3.);
      float wake=smoothstep(.017,.52,t-f*.073);
      q-=pivot;q.xz=spin(.83*t+f*.63)*q.xz;q*=wake;
      q+=vec3(pivot.x,0.,pivot.z);
      q.y+=(pivot.y+.213*sin(t*2.53+f*2.094))*wake;
      q.xz=spin(-1.44*t)*q.xz;`,
    paint:`c=i<3.?mix(vec3(.033,.021,.054),tint*.44+hot*.39,.09+.27*lit+.42*rim+.38*gleam+.22*hash):
        i<6.?mix(tint,hot,.51+.34*lit):hot*1.48;`
  });
  life(k,m,.016,.22);m.material.depthWrite=true;
  circle(x,.96,3,-.49);spirals(x,{n:3,top:1.02,r:.64,turns:.74,close:.03});
  embers(x,{radius:.54,up:1.29,count:29});
}

// The same vine profile may close on a public recipient or grow up from a
// point in the authorised field. Bending is shared by bark, bud and leaf.
function roots(x,storm){
  const {k,g,c,r}=x;
  const n=storm?nFor(k,14):5;
  const paths=list(n,(i,f)=>{
    const a=tau*f,wide=storm?r*(.77+.196*k.rng()):.79;
    const height=storm?.84+1.05*k.rng():1.07+.34*Math.cos(i*2.17);
    const twist=storm?.76:3.73;
    return u=>{
      const d=wide*(1.-.61*u+.09*Math.sin(7.2*u+i)),b=a+twist*u;
      return polar(b,d,.069+height*(u+.091*Math.sin(u*6.81)));
    };
  });
  const stems=tubes(n,27,7,(u,i)=>[...paths[i](u),(.087+.024*Math.cos(17.*u+i))*(1-u*.92)]);
  const petals=assembly(put=>{
    paths.forEach((path,i)=>{
      for(let j=0;j<7;j++){
        const u=.184+j*.128,p=path(u),a=tau*i/n+u*3.73+(j%2?1.44:-1.44);
        const shift=polar(a,.091,.034);
        put(new T.OctahedronGeometry(1),p.map((v,l)=>v+shift[l]),[.194,.034,.065],[.014,-a,.43],i+u,p);
      }
    });
  });
  for(const [geo,leaf] of [[stems,false],[petals,true]]){
    life(k,relief(k,g,leaf?'vine-buds':'wild-roots',geo,leaf?c:tones.earth,{
      motion:`float u=${leaf?'fract(i)':'uv.x'},j=floor(i);
        float v=smoothstep(.03,.59,t-.021*mod(j,6.)-.25*u);
        alpha=v;q.y*=v;
        q.xz=spin((1.-v)*.43+.053*sin(j+t*2.9)*u)*q.xz;`,
      paint:leaf?'c=mix(tint,hot,.14+.37*lit+.17*rim+.11*hash);':
        'c=mix(tint*.37,hot,.037+.23*lit+.31*hash+.19*line(fract(shape.y*5.)-.5,.08));'
    }),.013,.37);
  }
  strokes(k,g,'sprouting-sap',tones.lime,paths.map((path,i)=>({
    path,start:.104+.021*(i%6),span:.61,width:.076,tail:.67
  })));
  leaves(x,{n:storm?85:39,h:storm?2.24:1.18,r,s:storm?.131:.084,wind:storm?2.31:.54});
  pool(x,r,.86);
  if(!storm)return;
  wave(x,{r,span:.71,edge:.064,c:tones.earth});
  const rocks=assembly(put=>list(nFor(k,36),(j,f)=>{
    const p=polar(f*tau,r*(.17+.74*k.rng()),.02);
    const size=.056+.137*k.rng();
    put(new T.DodecahedronGeometry(1),p,[size,size*1.12,size*.85],[j,f,j*.3]);
  }));
  life(k,relief(k,g,'upheaval',rocks,tones.earth,{
    motion:`float u=fract(t*.69+.146*i);q-=pivot;q.xy=spin(i+t*4.)*q.xy;q+=pivot;
      q.y+=4.*u*(1.-u)*(.41+1.06*fract(i*.391));alpha=smoothstep(.0,.14,u)*(1.-smoothstep(.81,1.,u));`,
    paint:'c=mix(tint*.37,hot,.041+.23*lit+.14*rim+.32*gleam);'
  }));
  spirals(x,{n:7,r,top:1.53,turns:.67,width:.118,span:.94,close:.61});
}

function meadow(x){
  const {k,g,c,r}=x;
  const n=nFor(k,154);
  const sites=list(n,(i,f)=>{
    const a=2.39996*i,d=Math.sqrt(f+.5/n)*r*.934;
    return [...polar(a,d,0),.14+.47*k.rng(),a+k.rng(),d/r];
  });
  const plants=sheets(5*n,5,2,(u,v,j)=>{
    const [x,,z,h,a]=sites[Math.floor(j/5)],b=a+j*2.51;
    const l=u*u*.27,side=(2*v-1)*(.073+.039*Math.cos(j))*Math.sin(u*Math.PI);
    return [x+l*Math.cos(b)-side*Math.sin(b),.035+h*u*(.77+.29*Math.cos(j))-.071*u*u,
      z+l*Math.sin(b)+side*Math.cos(b)];
  });
  life(k,relief(k,g,'grass-and-fern',plants,c,{
    motion:`float d=sqrt((floor(i/5.)+.5)/${n}.);
      float u=smoothstep(.03,.48,t-d*.61);
      q.y*=u;q.x+=.046*uv.x*uv.x*sin(t*3.73+i*.13);alpha=u;`,
    paint:`c=mix(tint*.39,hot,.022+.157*lit+.20*shape.x+.17*fract(i*.17)+.091*line(shape.y-.5,.061));
      a=.947;`
  }));
  const buds=assembly(put=>{
    sites.forEach(([x,,z,h,a,d],index)=>{
      if(index%3)return;
      const p=[x,h*.83,z];
      for(let j=0;j<5;j++){
        const b=a+j*tau/5,offset=polar(b,.039,0);
        put(new T.OctahedronGeometry(1),p.map((v,l)=>v+offset[l]),[.067,.024,.036],[0,-b,.48],d,p);
      }
    });
  });
  life(k,relief(k,g,'meadow-flowers',buds,tones.sun,{
    motion:`float u=smoothstep(.24,.69,t-i*.53);q.y*=u;q.x+=.035*sin(t*3.73+i*15.);alpha=u;`,
    paint:`c=mix(vec3(1.,.36,.57),hot,.24+.67*fract(i*20.3));`
  }));
  ground(k,g,c,r,t=>fade(t,.01,.43,1.83,2.31),`vec4 paint(){
    float d=length(p),n=texture2D(flowTex,p*3.+.017*age).r;
    float u=smoothstep(.0,.37,age-.71*d);
    float a=max(0.,1.-smoothstep(.77,.998,d));
    return vec4(mix(tint,hot,.07+.23*n),(.22+.46*n)*u*a);
  }`);
  wave(x,{r,span:1,edge:.016});leaves(x,{n:51,r,h:.71,s:.073,at:.37,wind:.61});
}

export function antlers({curve,rod,gem},base,span=1,j=0){
  for(const d of [-1,1]){
    const p=(x,y,z)=>[base[0]+x*d*span,base[1]+y*span,base[2]+z*span];
    const crown=[p(.09,0,.02),p(.27,.124,-.081),p(.535,.184,-.183),p(.649,.367,-.18),p(.706,.53,-.061)];
    curve(crown,.057*span,.008*span,4,j,base);
    for(let i=0;i<3;i++){
      const start=crown[i+1],b=p(.225+i*.15,.271+i*.111,.06),e=p(.182+i*.182,.413+i*.104,.114);
      rod(start,b,.027*span,.021*span,1,j,base);rod(b,e,.021*span,.004*span,2,j,base);
      gem(b,[.027*span,.096*span,.039*span],0,j,[.08,.11,d*.773],base);
    }
  }
}

function greatTree(x,bark){
  const {k,g,c}=x;
  k.scoreId=bark?'guardian-bark':'guardian-tree';
  // Split trunk and a forked canopy leave the figure's face readable from
  // the side. Roots draw the same crown silhouette from the board camera.
  effigy(x,bark?'bark-plates':'forked-oak',({gem,curve,cut})=>{
    if(bark){
      for(let i=0;i<9;i++){
        const a=i*tau/9;
        cut(polar(a,.368,.784),[.083,.367,.137],4,0,[.019,-a,.137]);
        gem(polar(a,.46,.83),[.029,.174,.071],1,0,[0,-a,.131]);
      }
      return;
    }
    for(let i=0;i<9;i++){
      const a=i*tau/9+.24;
      curve([polar(a,.263,.419),polar(a+.13,.463,.137),polar(a-.09,.797,.081),polar(a+.19,1.117,.021)],
        .081,.013,4);
    }
    for(const d of [-1,1]){
      const base=[d*.31,.04,-.12],fork=[d*.32,1.28,-.21];
      curve([base,[d*.21,.51,-.18],[d*.382,.97,-.27],fork,[d*.51,1.63,-.16],[d*.417,1.92,-.174]],.148,.048,4);
      for(let i=0;i<5;i++){
        const a=i*1.257,tip=[d*(.703+.421*Math.cos(a)),1.704+.397*Math.sin(a)+.147*(i%2),.49*Math.sin(2.*a)-.23];
        const joint=[d*(.551+.26*Math.cos(a)),1.413+.295*Math.sin(a),.213*Math.sin(2.*a)-.269];
        curve([fork,joint,tip],.063,.022,4);
        for(let j=0;j<(k.economy?4:8);j++){
          const t=j*2.397;
          gem([tip[0]+.142*Math.cos(t),tip[1]+.079+.053*(j%3),tip[2]+.167*Math.sin(t)],
            [.088,.207,.047],j%3===0?1:0,1,[.29*Math.sin(t),t,-d*(.371+.69*Math.cos(t))]);
        }
        gem(tip,[.056,.071,.056],2);
      }
    }
  },{pose:`float grow=smoothstep(.011,.62,t-.12*q.y);
           q.y*=grow;q.xz*=.46+.54*grow;alpha=grow;
           if(j>.5){q.x+=.034*sin(2.7*t+q.y*6.);alpha*=smoothstep(.43,.87,t);}`,
    surface:`if(ink==4.){
      float grain=.5+.5*sin(67.*shape.x+.57*sin(shape.y*9.+hash*6.));
      float sap=smoothstep(.961,.998,grain)*(.28+.72*wave);
      c=c*(.368+.29*grain)+tint*.091+hot*(.14*rim+sap*.631);
    }else if(ink<1.5) c=mix(c*.67,hot,.063+.21*rim+.22*gleam);`,
    opaqueParts:true});
  circle(x,1.09,9);leaves(x,{n:bark?21:48,r:.92,h:bark?1.38:2.39,s:.084,wind:.37});
  wave(x,{at:.161,h:.051,r:1.23,span:.63,edge:.027});
  if(bark)healingPlus(k,g,.31);
  else{
    embers(x,{y:1.51,radius:.68,up:.42,count:31,start:.39,gravity:.74,c:tones.sun});
    for(const d of [-1,1])shine(x,[.52*d,1.68,.12],.79,.762,c);
  }
}

function guardian(x){
  const {spellMode}=x.k.event;
  if(spellMode==='great-tree'||spellMode==='living-bark')return greatTree(x,spellMode==='living-bark');
  effigy(x,'oak-crown',parts=>{
    const {gem,curve,cut,ring}=parts;
    antlers(parts,[0,1.424,0],.94);
    ring([0,1.427,0],[.19,.189,.189],4,0,[Math.PI/2,0,0]);
    gem([0,1.465,.191],[.046,.078,.032],2);
    for(const d of [-1,1]){
      cut([.262*d,1.096,0],[.17,.107,.169],4);
      for(let i=0;i<6;i++){
        const a=i*.53;
        gem([d*(.309+.114*Math.sin(a)),1.123+.063*Math.cos(a),.161*Math.cos(a)],
          [.077,.211,.052],i%2,0,[.27,a,-d*(.41+.55*Math.sin(a))]);
      }
      curve([[.263*d,1.131,.19],[.143*d,1.044,.251],[0,.963,.24]],.026,.011,4);
    }
    gem([0,1.019,.241],[.067,.121,.058],2);
  },{pose:'q.xz*=.31+.69*alive;q.y*=.39+.61*alive;',opaqueParts:true});
  spirals(x,{n:6,top:1.98,r:.81,turns:.94,span:.73});leaves(x,{n:34,s:.097,r:.73,h:1.96});
  shine(x,[0,1.62,.114],1.063,.467,tones.sun);circle(x,.837,7);
}

function boundary(x){
  const {k,g,c,r}=x;
  const radius=x.area?r:1.39;
  const geo=new T.SphereGeometry(1,k.economy?26:54,23,0,tau,0,Math.PI*.5);
  const shell=relief(k,g,'exclusion-shell',geo,c,{
    motion:'q*=smoothstep(.027,.493,t);',
    paint:`float d=shape.y;
      float ribs=pow(max(0.,cos(shape.x*75.398)),96.);
      float gap=texture2D(flowTex,vec2(shape.x*3.,shape.y-.13*t)).r;
      float beam=line(fract(d*3.+t*.46)-.5,.028);
      float lip=line(d-.06,.039);
      c=mix(tint,hot,.12+.48*rim+.54*lip+.28*ribs+.47*beam);
      a=.083+.25*rim+.16*gap+.55*lip+.24*ribs+.08*beam;`
  });
  shell.scale.set(radius,Math.max(1.96,radius*.894),radius);
  life(k,shell,.013,.314,1.81,2.39);
  circle(x,radius,12,-.081);wave(x,{r:radius,span:.52});
  strokes(k,g,'repelled-life',tones.viridian,list(16,(i,f)=>({
    path:u=>polar(tau*f+.12*u,radius*(.63+.35*Math.abs(u*2-1)),.24+.82*Math.sin(Math.PI*u)+.14*Math.sin(i)),
    start:.25+.017*i,span:.63,tail:.35,width:.073
  })));
}

export function briar(x){
  switch(x.id){
    case 'thorn-whip':whip(x);break;
    case 'primal-savagery':claws(x);break;
    case 'magic-stone':stones(x);break;
    case 'grasping-vine':roots(x,false);break;
    case 'plant-growth':meadow(x);break;
    case 'wrath-of-nature':roots(x,true);break;
    case 'guardian-of-nature':guardian(x);break;
    case 'antilife-shell':boundary(x);break;
    default:return false;
  }
  return true;
}
