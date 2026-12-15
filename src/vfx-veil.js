import * as T from 'three';
import {fade,ground,polar,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {plume} from './vfx-matter.js';
import {circle,embers,gauze,life,list,pool,ripple,seal,spirals,tones} from './vfx-lit.js';

// A local aperture never guesses a destination. The original token and its
// visibility remain untouched, including for banishment.
export function aperture(x){
  const {k,g,c,r,form,hue}=x;
  const door=form==='doorway',rope=form==='rope',exile=form==='exile',warp=form==='whirlpool';
  const flat=rope||exile||warp||form==='passage';
  const radius=rope?.569:form==='passage'?r*.89:exile||warp?.872:door?.817:.714;
  const gate=k.group('aperture',[0,rope?1.862:flat?.049:.994,flat?0:-.29],g);
  if(!flat){gate.rotation.x=Math.PI/2;gate.scale.z=1.209;}
  const disk=ground(k,gate,c,radius,t=>fade(t,.01,.46,1.79,2.39),`
    vec4 paint(){
      float r=length(p);
      float q=atan(p.x,p.y);
      float w=age*1.49+4.36*r;
      vec2 vortex=mat2(cos(w),sin(w),-sin(w),cos(w))*p;
      float n=texture2D(flowTex,.61*vortex+.5).r;
      float j=texture2D(flowTex,.86*vortex-.048*age).r;
      float fall=smoothstep(.0,.58,age-r*.19);
      float spiral=pow(max(0.,cos(5.*q+19.*r-age*7.+n*4.)),4.);
      float rim=exp(-sq(24.*(r-.89)));
      float beyond=smoothstep(.16,.88,r);
      float dust=pow(n*j,4.)*4.;
      return vec4(mix(tint*.33,hot,clamp(spiral*.32+n*j*.36+rim*.68,0.,1.)),
        (.19+.36*spiral+.48*n*j+.41*beyond+dust+rim)*fall*(1.-smoothstep(.87,.99,r)));
    }`);
  disk.material.blending=T.NormalBlending;
  const ring=assembly(put=>{
    for(let i=0;i<2;i++)put(new T.TorusGeometry(radius*(.907+i*.033),i?.009:.026,6,68),[0,.028,0],[1,1,1],[Math.PI/2,0,0],i);
    for(let i=0;i<12;i++){
      const a=tau*i/12;
      put(new T.OctahedronGeometry(1),polar(a,.979*radius,.028),[.096,.029,.043],[0,-a,0],2);
    }
  });
  life(k,relief(k,gate,'rotating-aperture',ring,c,{
    motion:'q.xz=spin(t*.51)*q.xz*smoothstep(.0,.43,t);',
    paint:'a=.82;c=mix(tint,hot,.39+.4*shine);'
  }));
  if(rope){
    const cord=tubes(3,59,6,(u,i)=>{
      const a=42.*u+i*tau/3;
      return [.153*Math.sin(6.*u)*(1.-u)+.026*Math.cos(a),.049+u*1.83,.049+.026*Math.sin(a),.024];
    });
    life(k,relief(k,g,'braided-rope',cord,tones.bronze,{
      motion:'q.x+=.114*sin(t*2.)*(1.-uv.x);q.y=1.86+(q.y-1.86)*smoothstep(.22,.99,t);',
      paint:'c=mix(tint*.72,hot,.28+.24*lit);'
    }));
  }else if(exile||warp){
    gauze(x,{r:.561,h:1.79,wind:-2.21,slope:3.73,open:.42});
    spirals(x,{n:11,up:false,r:1.03,turns:.83,span:.72,top:1.96,close:.89});
  }else if(door&&hue==='earth'){
    const slab=assembly(put=>{
      for(let i=0;i<12;i++)put(new T.BoxGeometry(.335,.38,.57),polar(i*tau/12,.77,0),[1,1,1],[0,-i*tau/12,0]);
    });
    life(k,relief(k,gate,'stone-threshold',slab,c,{motion:'q.xz*=smoothstep(.0,.78,t);',paint:'a=.79;'}));
  }else{
    if(door||form==='blink')seal(x);
    circle(x,r,9);
    embers(x,{count:66,up:1.51,speed:.451,radius:.621});
  }
}

function doubles(x){
  const {k,g,c,form}=x;
  const mist=form==='blur',triple=form==='triple',size=form==='size',mask=form==='masks';
  const n=mist?4:triple?3:size||mask?2:1;
  const geo=assembly(put=>{
    for(let i=0;i<n;i++){
      const part=(shape,pos,scale,rot)=>put(shape,pos,scale,rot,i);
      part(new T.SphereGeometry(1,13,10),[0,1.267,0],[.121,.155,.126]);
      part(new T.CylinderGeometry(.141,.171,.13,12),[0,1.338,0],[1,1,1]);
      part(new T.TorusGeometry(.157,.018,5,18),[0,1.301,0],[1,1,1],[1.57,0,0]);
      part(new T.CylinderGeometry(.169,.188,.068,12),[0,.707,0],[1,1,.987]);
      part(new T.CylinderGeometry(.146,.212,.63,14),[0,.361,0],[1,1,1.12]);
      part(new T.CylinderGeometry(.193,.139,.415,12),[0,.887,0],[1.11,1,.64]);
      part(new T.CylinderGeometry(.12,.231,.224,12),[0,1.037,0],[1.18,.92,.884]);
      for(let d of [-1,1]){
        part(new T.CylinderGeometry(.066,.046,.344,8),[.223*d,.915,.031],[1,1,1],[-.21,0,.29*d]);
        part(new T.CylinderGeometry(.054,.038,.266,8),[.269*d,.648,.128],[1,1,1],[-.68,0,.078*d]);
        part(new T.SphereGeometry(.047,8,5),[.277*d,.523,.209],[.86,1.42,1]);
      }
    }
  });
  const m=relief(k,g,'illusory-silhouettes',geo,c,{
    motion:`float v=smoothstep(.0,.69,t);
      ${mist?`q.x+=(i-1.5)*.18*sin(9.*t+q.y*.99)*v;q.z+=(i-1.5)*.084;`
        :triple?`q.x+=.853*v;q.xz=spin(i*2.0944+t*.83)*q.xz;`
        :size?`q*=(1.+(i*2.-1.)*.41*v);q.x+=(i*2.-1.)*.592*v;`
        :mask?`q.x+=(i*2.-1.)*.274*v*sin(t*2.);q.xz*=1.14;`
        :`q.x+=v*.771;q.z-=v*.19;`}
      q.y+=.031*sin(3.*t+i);`,
    paint:`float cut=exp(-sq((local.y-1.49*fract(.57*t+.41*i))*16.));
      c=mix(tint,hot,.19+.43*rim+.48*cut+.13*lit);
      a=(${mist?'.057+.16*rim':mask?'.089+.24*rim':'.29+.31*rim'}+.19*cut)*(.56+.56*hash);`
  });
  life(k,m);
  if(!mist)spirals(x,{r:.63,n:3,turns:.87,close:-.36,top:1.59});
  if(size)circle(x,.892,4);
  seal(x, x.mark,{y:size?1.99:1.739});
}

function feathers(x){
  const {k,g,c}=x;
  const quills=assembly(put=>{
    for(let i=0;i<6;i++){
      const p=polar(i*tau/6,.569,0);
      const place=(shape,y,dx,s,angle)=>put(shape,[p[0]+dx,y,p[2]],s,[0,0,angle],i,p);
      place(new T.CylinderGeometry(.004,.008,.51,5),0,0,[1,1,1],0);
      for(let j=0;j<6;j++)for(let d of [-1,1]){
        const width=.052*Math.sin((j+1)*.46);
        place(new T.OctahedronGeometry(1),j*.056-.114,d*width,[.026,width*1.8+.018,.012],-d*.53);
      }
    }
  });
  life(k,relief(k,g,'floating-feathers',quills,c,{
    motion:`float p=fract(i*.367+t*.44);
      q-=pivot;q.xy=spin(.82*sin(t*3.+i))*q.xy;
      q+=pivot;q.xz=spin(t*.6)*q.xz;q.y+=(1.-p)*1.59+.16;
      alpha=sin(p*3.14159);`,
    paint:'c=mix(tint,hot,.36+.4*lit+.21*rim);'
  }));
  seal(x);
}

function transit(x){
  const {k,g,r,c,hue,form}=x;
  const leap=form==='leap',climb=form==='spider',tide=form==='walk',path=form==='footprints',rise=form==='levitate';
  const pairs=path?8:rise||tide?0:3;
  if(pairs){
    const feet=assembly(put=>{
      for(let j=0;j<pairs;j++)for(let d of [-1,1]){
        const p=path?polar(tau*j/pairs,r*.64+.134*d,.045):[d*.14,.044,j*-.216];
        const a=path?-tau*j/pairs:0;
        put(new T.SphereGeometry(1,8,5),p,[.061,.022,.093],[0,a,0],j,p);
        put(new T.SphereGeometry(1,7,4),[p[0]-.119*Math.sin(a),p[1],p[2]-.119*Math.cos(a)],[.052,.019,.054],[0,a,0],j,p);
      }
    });
    life(k,relief(k,g,'light-steps',feet,c,{
      motion:`float phase=fract(t*.77+i/${pairs}.);
        alpha=.313+.66*sin(phase*3.14159);
        ${path?'q.xz=spin(t*.42)*q.xz;':climb?'q.xy=spin(t*.71)*q.xy;q.y+=.71*phase;':'q.z-=phase*.462;'}`,
      paint:'c=mix(tint,hot,.58+.36*lit);'
    }));
  }
  if(climb){
    const web=tubes(12,26,4,(u,i)=>{
      if(i<8)return [...polar(tau*i/8,.07+.82*u,.051),.011];
      const v=u*8;
      return [...polar(tau*u,(i-7)*.21-.041*Math.sin((v%1)*Math.PI),.052),.009];
    });
    life(k,relief(k,g,'clinging-silk',web,c,{motion:'q.xz*=smoothstep(0.,.42,t);',paint:'c=mix(tint,hot,.73);a=.79;'}));
  }else if(tide||rise){
    const rings=assembly(put=>{
      for(let i=0;i<4;i++)put(new T.TorusGeometry(.69,.021,5,54),[0,0,0],[1,1,1],[Math.PI/2,0,0],i);
    });
    life(k,relief(k,g,'rolling-rings',rings,c,{
      motion:`float p=fract(t*.71+i*.25);
        q.xz*=${rise?'1.09-.43*p':'.28+1.11*p'};
        q.y+=.048+${rise?'.86*p':'.057*sin(p*3.14159)'};
        alpha=sin(p*3.14159);`,
      paint:'c=mix(tint,hot,.39+.41*rim);'
    }));
    if(tide)pool(x,.88,.61);
    else spirals(x,{turns:.071,n:7,top:1.31,close:.36});
  }else if(path){
    gauze(x,{r:r*.64,h:.81,n:12,open:.32,density:1.04,wind:.43});
    pool(x,r,.84);
  }else if(hue==='fire'){
    life(k,plume(k,g,c,.91,1.07,.02,2.21),.017,.37,1.76,2.3,.58);
    embers(x,{up:2.19,radius:.421,gravity:1.34});
  }else{
    const fast=hue==='spark';
    if(fast)spirals(x,{r:.59,n:5,turns:.94,top:1.041,span:.37,start:.149});
    strokes(k,g,'leaping-trails',c,list(9,(i,f)=>({
      path:u=>[.661*Math.sin(tau*f)*(.37+u),.06+(leap?1.41*u*u:.38*u),-.02-u*.97+.13*Math.cos(tau*f)],
      width:i%3?.048:.111,tail:1.74,span:fast?.181:.41,start:.054+i*.036
    })));
    circle(x,.64,leap?3:5,fast?-1.76:-.46);
  }
  seal(x,x.mark,path?{size:.34}:{});
}

export function veil(x){
  const {k,g,form,c,r,hue}=x;
  switch(form){
    case 'doorway':case 'passage':case 'rope':case 'blink':case 'exile':case 'whirlpool':aperture(x);break;
    case 'blur':case 'double':case 'triple':case 'size':case 'masks':doubles(x);break;
    case 'drift':feathers(x);break;
    case 'walk':case 'leap':case 'stride':case 'footprints':case 'levitate':case 'spider':transit(x);break;
    case 'vapour':case 'nap':case 'dream':{
      const mist=form==='vapour',sleep=form==='nap'||form==='dream',deep=hue==='arcane';
      gauze(x,{r:mist?.54:.424,h:1.77,n:mist?12:7,wind:sleep?.32:-.82,slope:mist?2.11:1.29,density:mist?1.22:deep?.91:.59,open:mist?.41:.11});
      if(!sleep)spirals(x,{n:deep?6:3,up:false,r:.61,top:1.63,turns:deep?.91:.461});
      else{
        pool(x,.73,.74);
        if(form==='dream')circle(x,.92,5,.12);
        embers(x,{y:1.,width:.013,count:19,radius:.361,speed:.18,up:1.15,gravity:.32,spread:.44});
      }
      if(deep)circle(x,.784,5);
      seal(x);break;
    }
    case 'petrify':{
      const slab=assembly(put=>{
        for(let i=0;i<9;i++)put(new T.DodecahedronGeometry(1),polar(i*tau/9,.473,.546),[.211,.737+.29*k.rng(),.307],[0,-i*tau/9,0],i);
      });
      life(k,relief(k,g,'merging-stone',slab,c,{
        motion:'float u=smoothstep(.0,.73,t-.047*i);q.y*=u;q.xz*=1.54-.57*u;',
        paint:'a=.65-.39*smoothstep(.69,1.44,t);c=mix(tint*.514,hot,.035+hash*.24+.17*lit);'
      }));
      ripple(x,{r:1.12,h:.07,n:14});break;
    }
    default:return false;
  }
  return true;
}
