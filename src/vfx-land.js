import * as T from 'three';
import {layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {effigy} from './vfx-effigy.js';
import {arcColors,circle,embers,life,list,nFor,orb,pool,ripple,seal,shine,spirals,tones} from './vfx-lit.js';
import {discharge} from './vfx-matter.js';

function water(x){
  const {k,g,c,r,form}=x;
  const surge=form==='tide',stone=form==='mire',oil=form==='slick';
  const geo=sheets(1,k.economy?29:62,k.economy?25:47,(u,v)=>[r*(2*u-1),.031,r*(2*v-1)]);
  const m=layer(k,g,'rolling-surface',geo,c,`
    varying vec3 f;
    void main(){
      vec3 q=position;
      vec2 p=2.*uv-1.;
      float v=smoothstep(0.,.66,age);
      float a=sin(p.x*8.+age*3.)*cos(p.y*5.-age*2.4);
      float swell=pow(max(.0,1.-abs(abs(p.y)-.58)*1.87),.83);
      float y=${surge?'1.15*swell*(.82+.22*a+.12*sin(p.x*9.-age*3.)) +.093*a':stone?'.044*(1.+a)':'.01*(1.+a)'};
      q.y+=y*v;
      f=vec3(p,y);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec3 f;
    vec4 paint(){
      vec2 p=f.xy;
      float a=texture2D(flowTex,p*.367+vec2(.077*age,.046*age)).r;
      float b=texture2D(flowTex,p*.622+vec2(.116*a,-age*.069)).r;
      float w=a*.58+b*.42;
      float trace=sin(a*31.+b*19.+p.y*5.+age);
      float sheen=pow(max(0.,trace),11.);
      float lip=max(abs(p.x),abs(p.y));
      float edge=lip+(w-.56)*.21;
      float fall=1.-smoothstep(.84,.99,edge);
      float wet=1.-smoothstep(.76,.92,lip+1.-smoothstep(.01,.617,age));
      ${surge?`float foam=smoothstep(.69,1.16,f.z+.33*b);
        vec3 col=mix(tint*.617,hot,.14+.46*sheen+.46*foam+.18*a);
        return vec4(col,(.54+.24*sheen+.19*foam)*fall*wet);`:
        `float film=pow(max(0.,cos(a*22.+b*4.)),5.);
        vec3 oil=${oil?'vec3(.18+.06*trace,.106+.18*film,.41+.11*a)':'tint*.63'};
        vec3 col=mix(tint*.361,oil,film*.61+.17*b)+hot*(.06*w+.34*sheen);
        return vec4(col,(.891+.084*sheen)*fall*wet);`}
    }`,1,true);
  life(k,m);
  if(surge){
    const jets=assembly(put=>{
      for(let i=0;i<nFor(k,86);i++){
        const p=[(k.rng()-.5)*r*1.68,.91+k.rng()*.36,(i%2?1:-1)*(.47+.19*k.rng())*r];
        put(new T.OctahedronGeometry(.017+.031*k.rng()),p,[1,1.69,1],[0,0,.311],i);
      }
    });
    life(k,relief(k,g,'whitecaps',jets,c,{
      motion:'float u=fract(t*1.27+i*.618);q.y+=u*(1.-u)*2.58-.26;q.z-=sign(q.z)*u*.52;alpha=sin(u*3.14159);q.y*=smoothstep(.14,.71,t);',
      paint:'c=hot;a=.81;'
    }));
  }else{
    const bubbles=assembly(put=>{
      for(let i=0;i<nFor(k,39);i++){
        const p=polar(i*2.4,r*(.13+.66*k.rng()),.044);
        const s=.062+.12*k.rng();
        put(new T.SphereGeometry(s,9,6),p,[1,.47,1],[0,0,0],i);
      }
    });
    life(k,relief(k,g,'viscous-bubbles',bubbles,c,{
      motion:'float rise=fract(.419*t+i*.253);q-=pivot;q*=.21+.79*rise;q+=pivot;alpha=1.-smoothstep(.77,.96,rise);',
      paint:'c=mix(tint*.49,hot,gleam*.43+.234*rim);a=.71;'
    }));
  }
}

function well(x){
  const {k,g,r,c}=x;
  const center=k.group('gravity-well',[0,.91,0],g);
  const black=relief(k,center,'event-horizon',new T.SphereGeometry(.53,34,22),c,{
    motion:'q*=smoothstep(.0,.48,t)*(1.-.97*smoothstep(.96,1.19,t));',
    paint:'a=.993;c=mix(vec3(.001,.0,.006),hot,pow(rim,2.23)*1.39);',order:4
  });
  life(k,black,.019,.174,1.156,1.21);
  const spiral=layer(k,center,'accretion-disk',sheets(1,77,22,(u,v)=>polar(tau*u,(.391+v*r*.692),.047*Math.sin(u*12.57))),[0x5927cc,0xffc6a2],`
    varying vec2 f;
    void main(){
      vec3 q=position;q*=smoothstep(.0,.38,age)*(1.-smoothstep(.97,1.18,age));
      f=uv;gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec2 f;vec4 paint(){
      float a=f.x*6.28319+f.y*6.+age*4.51;
      float w=texture2D(flowTex,vec2(cos(a),sin(a))*.25+f.y*.32).r;
      float torus=exp(-sq(23.*(f.y-.137)));
      float v=pow(1.-f.y,2.);
      float glint=pow(max(0.,sin(f.y*52.+2.*w+age*11.)),3.);
      return vec4(mix(tint,hot,.13+.41*glint+.46*torus),v*(.37+.77*w+.34*glint+.67*torus));
    }`,3);
  spiral.rotation.z=.255;life(k,spiral,.01,.33,1.14,1.19);
  strokes(k,g,'inward-drag',tones.arcane,list(28,(i,f)=>({
    path:u=>polar(tau*f+2.469*u,r*(1.-.94*u),.041+(.911+.18*Math.cos(i))*u),
    start:f*.51,span:.581,tail:.68,width:i%3?.046:.119
  })));
  shine(x,[0,.92,.09],2.09,1.16,tones.pearl);
  ripple(x,{r,n:31,h:.71,at:1.154,span:.241,c:tones.pearl});
  pool(x,r,.83);
}

function provisions(x){
  const {k,g,form}=x;
  const berries=form==='berries';
  effigy(x,'provisions',({ball,rod,ring,gem})=>{
    rod([0,.11,0],[0,.201,0],.474,.762,5);
    ring([0,.219,0],[.754,.754,.37],4,0,[Math.PI/2,0,0]);
    if(berries){
      for(let i=0;i<10;i++){
        const a=i*tau/7,p=polar(a,i<7?.381:.16,i<7?.32:.523);
        ball(p,[.146,.149,.143],0,i+1);
        gem([p[0],p[1]+.158,p[2]],[.151,.048,.078],1,i+1,[0,a,.569],p);
      }
    }else{
      for(let i=0;i<3;i++){
        const p=polar(i*tau/3,.317 ,.363);
        ball(p,[.281,.142,.187],4,i+1,[0,.74*i,0]);
        for(let j=-1;j<=1;j++)gem([p[0]+.111*j,p[1]+.126,p[2]],[.038,.027,.124],1,i+1,[0,.42,0],p);
      }
      rod([.081,.201,-.353],[.081,.779,-.353],.178,.238,5,4);
      rod([.081,.777,-.353],[.081,.79,-.353],.222,.222,6,4);
    }
  },{pose:'if(j>0.)q.y+=(1.-smoothstep(.04,.59,t-.032*j))*(1.+.17*sin(j));',
      surface:berries?'if(ink==0.)c=mix(vec3(.31,.004,.022),vec3(1.,.13,.25),shine+.19);':'if(ink==6.)c=vec3(.08,.51,.82);if(ink==4.&&shape.z>9.)c=vec3(.63,.27,.071)*(.53+.86*lit);',
      unit:1.17});
  shine(x,[0,.41,.196], .782,.594);embers(x,{radius:.37,up:1.31});
  if(berries)seal(x,'plus',{y:1.32,head:false});
}

export function landscape(x){
  const {k,g,c,r,form,at}=x;
  switch(form){
    case 'slick':case 'mire':case 'tide':water(x);break;
    case 'singularity':well(x);break;
    case 'feast':case 'berries':provisions(x);break;
    case 'masonry':{
      const n=x.area?4:3;
      const blocks=assembly(put=>{
        for(let i=0;i<n;i++)for(let j=0;j<n;j++){
          const h=.516+.73*Math.sin(i*3.4+j*.41)**2;
          const pos=[((i+.5)/n-.5)*1.43*r,h*.5,((j+.5)/n-.5)*1.43*r];
          put(new T.BoxGeometry(1.39*r/n,h,1.39*r/n),pos,[1,1,1],[0,0,0],i+j*n);
        }
      });
      life(k,relief(k,g,'shaped-bedrock',blocks,c,{
        motion:'float v=smoothstep(0.,.59,t-i*.039);q.y*=v;alpha=.173+.826*v;',
        paint:'float bed=cos(24.*local.y+hash*7.);c=mix(tint*.37,hot,.091+.24*lit+.13*bed+.061*rim);'
      }));
      embers(x,{radius:r*.57,gravity:6.,speed:1.371,up:2.44});pool(x);break;
    }
    case 'snare':{
      const loops=tubes(3,59,6,(u,i)=>[...polar(u*tau,(.718+.061*i)*r,.062+.063*i),.032]);
      life(k,relief(k,g,'tightening-noose',loops,c,{
        motion:'float p=smoothstep(.0,.65,t-i*.071);q.xz*=1.-.39*p;q.y+=sin(p*3.14159)*(.8+i*.21);',
        paint:'c=mix(tint,hot,.137+.38*lit+.27*sin(shape.x*294.));'
      }));
      pool(x,r,.43);
      ripple(x,{r:r*.63,n:11,h:.063,at:.36});break;
    }
    case 'tricks':{
      const spots=k.area?.sample(arcColors.length);
      for(let i=0;i<arcColors.length;i++){
        const p=spots?.[i]?spots[i].clone().sub(g.position).toArray():polar(i*tau/6,.41*r,0);
        p[1]=.87+.317*Math.sin(i*4.);
        orb(x,p,.119,arcColors[i],at+.041*i,'crystal');
        shine(x,p,.67,.39+.074*i,arcColors[i]);
        spirals(x,{n:1,c:arcColors[i],top:1.35,start:at+.112*i,base:.033,r:.54*r,turns:.21+.05*i,close:.47});
      }
      seal(x,x.mark,{head:false,y:1.59,size:.257});break;
    }
    case 'purify':
      spirals(x,{r:r*.83,n:14,turns:.087,top:1.68,up:false,close:.43});
      circle(x,r,6);ripple(x,{r,at:.48,n:19});seal(x);break;
    case 'thunderSign':
      for(let i=0;i<4;i++)discharge(k,g,c,new T.Vector3(0,1.031,0),new T.Vector3(...polar(i*tau/4,.841,.091)),.191+.136*i,.069,.419);
      shine(x,[0,.931,0],1.44,.447);circle(x,r,3,.771);
      seal(x,x.mark,{y:1.372,head:false,size:.379});
      break;
    default:return false;
  }
  return true;
}
