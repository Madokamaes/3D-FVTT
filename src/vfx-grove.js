import * as T from 'three';
import {polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,sign,tubes} from './vfx-forms.js';
import {circle,embers,life,list,nFor,pool,seal,shine,spirals,tones} from './vfx-lit.js';
import {effigy} from './vfx-effigy.js';
import {leaves,wave} from './vfx-gesture.js';
import {healingPlus} from './vfx-restoration.js';

function flowers(x,conversation){
  const {k,g,c}=x;
  const sites=conversation?[[-.827,.977,.116],[.873,1.243,-.178],[.47,.761,.618]]:[[0,1.13,0]];
  const stem=(u,i)=>{
    const [px,h,pz]=sites[i];
    return [px+.11*Math.sin(6.28*u),u*h,pz+.073*Math.sin(Math.PI*u)];
  };
  const stems=tubes(sites.length,19,6,(u,i)=>[...stem(u,i),.041-.021*u]);
  const green=assembly(put=>{
    for(let i=0;i<sites.length;i++)for(let j=0;j<5;j++){
      const p=stem(.169+j*.131,i),a=j*2.507;
      const center=polar(a,.163,.087).map((v,l)=>v+p[l]);
      put(new T.OctahedronGeometry(1),center,[.264,.044,.1],[.24,-a,.481],i,p);
    }
  });
  const petals=sheets(18*sites.length,12,6,(u,v,j)=>{
    const i=Math.floor(j/18),inner=j%18<8;
    const d=(inner?.243:.372)*(conversation?.69:1.24);
    const angle=(j%18)*tau/(inner?8:10)+.3*i;
    const w=(v-.5)*d*.89*Math.sin(Math.PI*u)**.69,side=u*d;
    const [a,h,z]=sites[i];
    const dx=Math.cos(angle)*side-w*Math.sin(angle),dz=Math.sin(angle)*side+w*Math.cos(angle);
    return [a+dx,h+d*(.29*Math.sin(4.3*u)+.42*u)+(inner?.13:.01)*u-.17*dz,
      z+dz];
  });
  const centers=assembly(put=>sites.forEach((p,i)=>{
    put(new T.SphereGeometry(1,13,7),[p[0],p[1]+.091,p[2]],[.11,.11,.11],[0,0,0],i);
  }));
  for(const [geo,hue,bloom] of [[stems,c,false],[green,c,false],[petals,tones.rose,true],[centers,tones.sun,true]]){
    const petal=geo===petals;
    const m=relief(k,g,bloom?'wild-rose':'flower-stem',geo,hue,{
      motion:`float j=${petal?'floor(i/18.)':'i'};
        float u=smoothstep(.02,.54,t-j*.073);
        float bud=smoothstep(.34,.731,t-j*.096);
        ${bloom?'alpha=bud;':''}
        ${petal?'q.y+=.32*(1.-bud)*uv.x;':''}
        q.y*=u;
        q.x+=.056*sin(t*3.48+j)*q.y;`,
      paint:petal?`float vein=pow(abs(cos(shape.y*12.566)),11.);
        c=mix(tint,hot,.198+.28*lit+.28*shape.x+.17*vein);a=.941;`:
        'c=mix(tint*.57,hot,.139+.41*lit+.17*rim+.13*hash);'
    });
    life(k,m,.02,.306);
    if(petal)m.material.depthWrite=true;
  }
  if(conversation){
    const paths=sites.flatMap(([x,h,z],i)=>list(2,(j)=>({
      start:.147+i*.26+j*.446,span:.346,tail:.71,width:.044,
      path:u=>{
        const v=j?1-u:u;
        return [x*v,1.261*(1-v)+(h+.126)*v+.1*Math.sin(u*tau*3),z*v+.13*Math.sin(u*4.3)];
      }
    })));
    strokes(k,g,'conversing-flowers',tones.sun,paths);
    seal(x,'speech',{size:.273,y:1.522});
  }else{
    // Two pairs of independently hinged translucent butterfly wings.
    effigy(x,'orange-tip',({gem,ball})=>{
      ball([0,0,0],[.018,.023,.097],3);
      for(const d of [-1,1])for(let j=0;j<2;j++){
        const pivot=[0,0,0];
        gem([.081*d,.01,.08-j*.127],[.119,.018,.071],j?2:4,d>0?1:2,[0,-d*.217,0],pivot);
      }
    },{at:.54,c:tones.sun,pose:`if(j>0.)q.xy=spin((j==1.?1.:-1.)*(.42+.77*sin(24.*t)))*q.xy;
      q+=vec3(.66*cos(t*4.),1.414+.21*sin(t*5.1),.52*sin(t*4.));`});
    spirals(x,{n:4,turns:1.42,r:.57,top:1.278,width:.046,span:.86});
    shine(x,[0,1.24,0],1.16,.71,tones.sun);
  }
  pool(x,1.11);embers(x,{y:.82,up:.71,count:39,radius:.5,start:.51,width:.021});
}

function doorway(x){
  const {g,k,c}=x;
  const n=nFor(k,16);
  const trunk=(u,i)=>{
    const d=i%2===0?1:-1,a=u*11.64+i*4.414;
    const high=Math.max(0,u-.55)/.45;
    const radius=.61+.22*Math.exp(-14*u)+.11*Math.cos(a)-.58*high**2;
    return [d*radius,1.893*u+.042,-.14+.137*Math.sin(a)-.071*u];
  };
  const geo=tubes(n,29,7,(u,i)=>[...trunk(u,i),(.096+.023*Math.sin(i+u*7.2))*(1-.47*u)]);
  const bark=relief(k,g,'threshold-of-roots',geo,tones.earth,{
    motion:'float a=smoothstep(.01,.387,t-.329*uv.x);q.y*=a;alpha=a;',
    paint:`float groove=sin(23.41*shape.y+1.43*hash);
      c=mix(vec3(.053,.024,.012),tint,.19+.64*lit+.14*groove+.17*hash);
      c+=hot*(.41*rim+.51*gleam+.17*line(groove,.086));`
  });
  life(k,bark,.027,.31);bark.material.depthWrite=true;
  const crown=assembly(put=>{
    for(let i=0;i<n;i++){
      const d=i%2===0?1:-1,p=trunk(.71+.22*k.rng(),i);
      const mid=[d*(i/n*.967),2.06-.361*i/n+.13*k.rng(),-.24+.28*k.rng()];
      put(new T.DodecahedronGeometry(1),mid,[.31,.211,.265],[i,i*.81,.37],i,p);
      for(let j=0;j<3;j++){
        const a=j*2.301+i;
        put(new T.OctahedronGeometry(1),[mid[0]+.22*Math.cos(a),mid[1]-.081+.15*Math.sin(a),mid[2]+.174],
          [.167,.08,.046],[0,.24,a],i,mid);
      }
    }
  });
  life(k,relief(k,g,'living-canopy',crown,c,{
    motion:'float b=smoothstep(.28,.71,t-.079*sin(i));q=mix(pivot,q,b);q.x+=.034*sin(t*3.+i);alpha=b;',
    paint:'c=mix(tint*.14,hot,.027+.241*lit+.11*rim+.19*hash+.14*fract(i*.51));'
  }),.24,.77);
  const portal=new T.CircleGeometry(1,48);
  const gate=relief(k,g,'tree-stride-window',portal,tones.viridian,{
    motion:'q*=smoothstep(.25,.676,t);',
    paint:`vec2 p=shape.xy*2.-1.;float r=length(p);
      float stream=texture2D(flowTex,vec2(atan(p.y,p.x)*.317,r*.89+age*.31)).r;
      float edge=exp(-sq((r-.841)*11.));
      c=mix(tint,hot,.19+.64*edge+.19*stream);a=.18+.71*edge+.23*stream;`,normal:false
  });
  gate.position.set(0,.92,-.34);gate.scale.set(.631,1.031,1);life(k,gate,.17,.663);
  leaves(x,{h:2.06,n:39,r:1.07,wind:.53});pool(x,1.27);
  strokes(k,g,'living-path',tones.viridian,list(n,(i)=>({
    path:u=>trunk(u,i),width:.049,tail:.55,start:.167+.017*i,span:.53
  })));
}

function ridge(x){
  const {k,g,c}=x;
  const terrain=assembly(put=>{
    list(17,(j,f)=>{
      const a=f*tau,dir=Math.cos(a)+Math.sin(a);
      const h=.324+.43*k.rng()+(dir<-.62?.37:0);
      const d=.944+.16*k.rng(),p=polar(a,d,0);
      put(new T.ConeGeometry(.337,h,6),polar(a,d,h/2),[1,1,1],[0,j,.146],j,p);
      put(new T.ConeGeometry(.121,h*.373,6),polar(a,d,h*.802),[1,1,1],[0,j,.104],j+20,p);
      for(let l=0;l<2;l++){
        const b=a+l*.18,s=d-.295;
        for(let h=0;h<3;h++){
          put(new T.ConeGeometry(.133-h*.026,.326-h*.044,7),polar(b,s,.14+h*.107),
            [1,1,1],[0,b,0],j+40,polar(b,s,0));
        }
      }
    });
  });
  const model=relief(k,g,'wilderness-relief',terrain,c,{
    motion:'q.y*=smoothstep(.03,.561,t-.017*mod(i,20.));q.xz=spin(.326*t)*q.xz;',
    paint:`c=i<20.?mix(vec3(.054,.193,.168),vec3(.613,.81,.754),.19+.51*lit+.33*rim):
        i<40.?vec3(.811,.944,1.):mix(tint*.43,hot,.23+.41*lit);
      a=.794+.142*rim;`
  });
  model.material.depthWrite=true;life(k,model,.022,.57);
  circle(x,1.49,4,.094);wave(x,{r:1.43,span:.829,c:tones.water});
  seal(x,'sprout',{size:.273});embers(x,{radius:1.1,up:1.14});
}

function rebirth(x){
  const {k,g}=x;
  effigy(x,'unfolding-spirit',({ball,rod,curve})=>{
    ball([0,1.25,0],[.136,.168,.128],7);
    rod([0,.653,0],[0,1.092,0],.141,.192,1);
    for(const d of [-1,1]){
      curve([[d*.162,1.024,0],[d*.297,1.091,.036],[d*.48,1.296,.047]],.071,.028,1);
      rod([d*.073,.671,0],[d*.097,.047,0],.074,.029,1);
    }
  },{pose:`float u=smoothstep(.016,1.257,t);
      q.xz*=.68+.32*u;q.y*=u;
      q.y+=.577*u;q.z-=.316*u;q.x+=.379*sin(u*3.1416);
      alpha=1.-smoothstep(.776,1.53,t);`,surface:'a=.293+.33*rim;c=mix(tint,hot,.37+.524*rim);',hold:1.09,end:1.56});
  const cocoon=sheets(11,17,4,(u,v,j)=>polar(j*tau/11+(v-.5)*.627*Math.sin(Math.PI*u)+u*.39,.58*Math.sin(Math.PI*u)**.57,.036+1.91*u));
  const seed=relief(k,g,'seed-of-life',cocoon,[0x00713c,0xfffa91],{
    motion:`float f=smoothstep(.0,.391,t);float u=smoothstep(.44,1.54,t);
      q.xz*=.83-u*.57*uv.x;q.xz+=u*uv.x*vec2(cos(i*.571+.39),sin(i*.571+.39));
      q.y*=f*(1.-u*.887);q.y+=.13*u*uv.x*uv.x;q.xz=spin(.83*t)*q.xz;`,
    paint:'c=mix(tint,hot,.08+.26*rim+.13*lit+.36*line(shape.y-.5,.027));a=.33+.271*rim;'
  });
  life(k,seed,.013,.42,1.36,1.93);
  healingPlus(k,g,.736);spirals(x,{top:2.1,turns:1.23,n:7,r:.61,span:1.033,width:.069});
  circle(x,1.07,8,-.47);shine(x,[0,1.09,0],1.37,.787);
  leaves(x,{n:41,r:1.14,at:.437,h:1.63,c:tones.viridian});embers(x,{up:2.31,start:.478});
}

function wisdom(x,writing){
  const {k,g,c}=x;
  if(writing){
    const glyphs=[[0,.12,0,1.13],[-.36,.93,0,.56],[.36,.93,0,.56],[-.34,.49,0,.18],[.34,.49,0,.18],[-.18,1.,0,1.24],[.18,1.,0,1.24]];
    const geo=tubes(glyphs.length,9,6,(u,j)=>{
      const [x,y,w,h]=glyphs[j];
      return [x+(w-x)*u,y+(h-y)*u,.03*Math.sin(u*6.),.021+.017*Math.sin(u*Math.PI)];
    });
    const m=relief(k,g,'druidic-inscription',geo,c,{
      motion:'alpha=smoothstep(.02,.174,t-.059*i-uv.x*.172);',
      paint:'c=mix(tint,hot,.44+.36*lit+.19*rim);'
    });
    life(k,m,.016,.281);m.rotation.x=-.24;
    circle(x,.79,3,-.571);leaves(x,{r:.67,h:1.36,n:24});
  }else{
    sign(k,g,'eye-of-awakening',tones.sun,.481,1.664,`
      float open=smoothstep(.234,.685,age);
      vec2 l=vec2(q.x,q.y/max(.1,open));
      d=min(abs(length(l+vec2(0.,.527))-.863)-.038,abs(r-.174)-.052);
      d=min(d,r-.055);
      d=min(d,seg(q,vec2(.47,.37),vec2(.64,.55))-.035);
      d=min(d,seg(q,vec2(.0,.51),vec2(.0,.711))-.036);`);
    spirals(x,{n:6,r:.793,top:1.779,close:.837,span:.63,width:.086,turns:1.17});
    embers(x,{up:1.61,y:.457,start:.377,speed:.154,gravity:.26});
    leaves(x,{n:33,r:.62,h:1.473,s:.077,c:tones.viridian});
    shine(x,[0,1.32,0],.98,.61,tones.sun);pool(x,1.06);
  }
}

export function grove(x){
  switch(x.id){
    case 'druidcraft':case 'speak-with-plants':flowers(x,x.id==='speak-with-plants');break;
    case 'tree-stride':doorway(x);break;
    case 'commune-with-nature':ridge(x);break;
    case 'reincarnate':rebirth(x);break;
    case 'awaken':case 'druidic':wisdom(x,x.id==='druidic');break;
    default:return false;
  }
  return true;
}
