import * as T from 'three';
import {fade,ground,layer,polar,sheets,strokes,tau} from './vfx-traces.js';
import {assembly,relief} from './vfx-forms.js';
import {chains} from './vfx-grace.js';
import {plume} from './vfx-matter.js';
import {arcColors,circle,current,embers,gauze,life,pool,ripple,seal,shine,spirals} from './vfx-lit.js';

function sanctuary(x){
  const {k,g,r,c,hue,form,at}=x;
  const temple=form==='temple',height=temple?2.67:form==='boundary'?1.46:hue==='silver'?1.42:1.04;
  const n=temple?12:hue==='healing'?9:hue==='lime'?6:16;
  const geo=sheets(n,24,7,(u,v,i)=>{
    const a=(i+.51+v)*tau/n;
    const arch=1-(v*2-1)**2;
    const h=height*u*(.54+.46*arch);
    return polar(a,r*(.91-.078*Math.sin(u*Math.PI)-u*u*(temple?.51:.043)),h+.02);
  });
  const m=layer(k,g,'arched-aura',geo,c,`
    attribute float piece; varying vec3 f;
    void main(){
      float v=smoothstep(0.,.64,age);
      vec3 q=position;
      q.xz*=.26+.74*v;
      q.y*=smoothstep(.03,.54,age-.06*cos(piece));
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      float y=f.x,v=abs(2.*f.y-1.);
      float band=exp(-sq(46.*(y-.092)))+.61*exp(-sq((y-.157)*94.));
      float edge=exp(-sq(94.*(y-.947)))+.45*exp(-sq(96.*(v-.974)));
      float glint=exp(-sq(25.*(y-fract(-.56*f.z+age*.63))));
      float w=texture2D(flowTex,vec2(f.y*.25+f.z,f.x*.38-age*.22)).r;
      float opacity=band*.71+.27*edge+.24*glint*w+.19*w+pow(v,7.)*.19;
      opacity*=1.-.44*smoothstep(.7,1.56,age);
      return vec4(mix(tint,hot,.47*edge+.38*band+.34*glint),opacity);
    }`,2);
  life(k,m);
  if(form==='canopy'){
    const glow=ground(k,g,c,r,t=>fade(t,.021,.52,1.84,2.4),`vec4 paint(){
      float d=length(p);
      float wave=fract(age*.57);
      float front=exp(-sq((d-wave)*14.))*(1.-wave);
      return vec4(mix(tint,hot,front),(.091+.56*front+.14*pow(max(0.,cos(33.*d-6.*age)),5.))*(1.-smoothstep(.74,.98,d)));
    }`);
    glow.position.y=.034;
    if(hue==='silver')spirals(x,{r:r*.78,up:false,turns:.05,n:23,span:.58,close:.07});
    else if(hue==='lime')ripple(x,{r,n:24,h:.18,span:.58});
    else spirals(x,{r:r*.21,close:-3.1,turns:.35,n:9,top:1.03,span:.65});
  }else if(form==='temple'){
    const pillars=assembly(put=>{
      for(let i=0;i<8;i++){
        const p=polar(i*tau/8,.85*r,0),at=y=>[p[0],y,p[2]];
        put(new T.CylinderGeometry(.082,.115,1.85,8),at(.93),[1,1,1],[0,0,0],i);
        put(new T.CylinderGeometry(.181,.117,.153,8),at(1.91),[1,1,1],[0,0,0],i);
        put(new T.OctahedronGeometry(.105),at(2.19),[1,1.67,1],[0,0,0],i);
      }
    });
    life(k,relief(k,g,'pillars-of-hallowing',pillars,c,{motion:'q.y*=smoothstep(.0,.55,t-.039*i);',paint:'a=.35+.36*rim;'}));
  }
  circle(x,r,n,-.09);
  embers(x,{count:87,radius:r*.84,span:1.44,up:1.94});
  seal(x,x.mark,{y:1.99,size:.377});
}

function shell(x){
  const {k,g,r,c,form,at}=x;
  const head=form==='bubble',wide=form==='globe';
  const radius=head?.414:wide?(x.area?r*.89:.974):.753;
  const sphere=new T.SphereGeometry(radius,48,29);
  const s=relief(k,g,'prismatic-protection',sphere,c,{
    motion:`float f=smoothstep(.0,.52,t);
      q.y*=${head||wide?'1.':'1.41'};
      q*=.09+.91*f;`,
    paint:`
      vec2 grid=shape.xy*vec2(15.,9.);
      float edge=max(abs(fract(grid.x+.5*floor(grid.y))-.5),abs(fract(grid.y)-.5));
      float seam=smoothstep(.477,.499,edge);
      float pulse=exp(-sq(14.*(shape.y-fract(.51*t))));
      c=mix(tint,hot,.21+.39*rim+.41*gleam+.28*pulse);
      a=.046+.28*rim+.29*gleam+.091*pulse+${head||wide?'0.':'.124*seam'};`
  });
  s.position.y=head?1.194:wide?radius:.78;
  life(k,s);
  if(head)s.userData.headOffset=-.156;
  if(form==='absorb'){
    arcColors.forEach((col,i)=>strokes(k,g,'absorbing-spectrum',col,[{
      path:u=>polar(tau*i/6+u*.64,1.58-u,1.21-.52*u),width:.162,tail:.86,start:.01+i*.052,span:.36
    }]));
  }else if(!head){
    const rings=assembly(put=>{
      for(let j=0;j<2;j++)put(new T.TorusGeometry(radius*.992,.012,6,64),[0,0,0],[1,1,1],[1.04+j*.94,0,0],j);
    });
    const v=relief(k,g,'armillary-cage',rings,c,{motion:`q.xz=spin(.49*t)*q.xz;
      q*=smoothstep(.02,.52,t);`,paint:'a=.46+.31*gleam;c=mix(tint,hot,.74);'});
    v.position.y=s.position.y;
    life(k,v);
  }
  if(!head)pool(x,r);
  shine(x,[0,head?1.23:.89,.4],.85,at+.31);
  seal(x,x.mark,{y:1.926});
}

function pennant(x){
  const {k,g,c,hue,at}=x;
  const standard=hue==='gold';
  const cloth=sheets(standard?2:1,34,8,(u,v,i)=>{
    const dir=i===0?1:-1;
    return [dir*(.08+u*(standard?.89:.71)),.41+v*1.05+.22*u-(v<.51?.19*Math.abs(2*u-1):0),-.344];
  });
  const m=layer(k,g,'rippling-standard',cloth,c,`
    varying vec2 f;
    void main(){
      vec3 q=position;
      q.x*=smoothstep(.0,.36,age);
      q.z+=uv.x*.29*sin(uv.x*6.+uv.y*2.-5.*age);
      q.y+=.054*cos(uv.x*6.-age*4.)*uv.x;
      f=uv;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec2 f;
    vec4 paint(){
      vec2 uv=abs(f-.5);
      float hem=line(max(uv.x,uv.y)-.456,.012);
      float star=1.-smoothstep(.16,.194,min(uv.x+uv.y*.27,uv.y+uv.x*.26)+.64*min(uv.x,uv.y));
      float light=.33+.17*sin(8.*f.x-5.*age+f.y);
      return vec4(mix(tint*.43,hot,.15+light*.34+hem*.84+star*.62),.73+hem*.17);
    }`,2,true);
  life(k,m);
  if(standard)seal(x,'blade');
  else seal(x);
  circle(x,1.19,4);
}

function scales(x){
  const {k,g,c,form}=x;
  const bark=form==='bark',rock=form==='stones';
  const n=bark?10:8;
  const geo=assembly(put=>{
    for(let j=0;j<(bark?1:3);j++)for(let i=0;i<n;i++){
      const a=tau*(i+.5*(j%2))/n;
      const pos=polar(a,.523+.023*k.rng(),bark?.69:.338+j*.348);
      const shape=bark?new T.CylinderGeometry(.93,1,1,5):rock?new T.DodecahedronGeometry(1):new T.OctahedronGeometry(1);
      const size=bark?[.079,.813+k.rng()*.41,.112]:rock?[.13,.184,.214]:[.075,.261,.227];
      put(shape,pos,size,[0,-a,bark?.16:.03],i+j*n);
    }
  });
  life(k,relief(k,g,'living-'+form,geo,bark?[0x512a17,0xd7ae63]:c,{
    motion:`float u=smoothstep(.013,.43,t-.012*i);
      q-=pivot;q*=.62+.38*u;q+=pivot*(1.+(1.-u)*.71);
      q.y-=1.16*(1.-u);
      float theta=.24*t;
      q.xz=spin(theta)*q.xz;n.xz=spin(theta)*n.xz;`,
    paint:`float band=exp(-sq((local.y-fract(t*.51)*1.63)*13.));
      float grain=texture2D(flowTex,vec2(shape.x*1.2+i,shape.y*.3)).r;
      c=mix(c*.6,hot,.12+.53*band+grain*grain*.45);
      a=(.49+.21*grain+.22*gleam)*(1.-.51*smoothstep(.81,1.51,t));`
  }));
  if(bark){
    const buds=assembly(put=>{
      for(let i=0;i<n;i++)put(new T.OctahedronGeometry(1),polar(i*tau/n,.581,1.016+.116*Math.cos(i*3.)),[.164,.061,.036],[0,-i*tau/n,.72],i);
    });
    life(k,relief(k,g,'fresh-leaves',buds,c,{motion:'q.xz=spin(.24*t)*q.xz;q.y*=smoothstep(.21,.69,t-.013*i);',paint:'a=.66;c=mix(tint,hot,.27*lit);'}));
    spirals(x,{r:.52,n:7,turns:.08,top:1.73,close:-.164});
  }
  else embers(x,{up:1.43,gravity:3,radius:.62});
  pool(x);seal(x);
}

function shafts(x){
  const {k,g,c,form,r}=x;
  const beacon=form==='beacon',fort=form==='bastion',n=beacon?5:fort?9:6;
  const columns=assembly(put=>{
    for(let i=0;i<n;i++){
      const an=tau*i/n;
      const pos=polar(an,fort?.338:.552,fort?1.371:.58);
      if(fort){
        put(new T.BoxGeometry(.101,.147,.206),pos,[1,1,1],[0,-an,0],i);
        put(new T.BoxGeometry(.113,.067,.106),[pos[0],1.465,pos[2]],[1,1,1],[0,-an,0],i);
      }else put(new T.OctahedronGeometry(1),pos,beacon?[.048,.99,.062]:[.105,.724,.143],[0,-an,0],i);
    }
  });
  life(k,relief(k,g,'ascending-prayers',columns,c,{
    motion:`float p=smoothstep(.0,.47,t-i*.04);
      q.y+=${fort?'.023':'.32'}*sin(t*3.+i)+.21;
      q.xz=spin(.58*t)*q.xz*(2.-p);q.y*=p;`,
    paint:`a=.36+.28*rim+.16*lit;c=mix(tint,hot,.18+.45*gleam+.36*lit);`
  }));
  if(beacon){
    shine(x,[0,1.82,0],1.4,x.at+.43);
    spirals(x,{turns:.125,n:5,top:1.82,r:.84,close:.94});
  }else if(!fort)ripple(x,{h:.25});
  circle(x,r,n);
  seal(x,x.mark,{y:beacon||fort?1.883:1.71,size:beacon?.292:.228});
}

export function covenant(x){
  const {k,g,c,r,form,at,mark}=x;
  switch(form){
    case 'canopy':case 'boundary':case 'temple':sanctuary(x);break;
    case 'absorb':case 'globe':case 'shell':case 'bubble':shell(x);break;
    case 'standard':pennant(x);break;
    case 'scales':case 'bark':case 'stones':scales(x);break;
    case 'pillars':case 'bastion':case 'beacon':shafts(x);break;
    case 'bond':case 'network':{
      if(!x.area&&!x.focus){
        current(x,{bend:.32,thickness:.091,count:2,period:.84});
        current(x,{bend:-.13,thickness:.066,count:2,reverse:true,at:at+.19});
      }
      circle(x,.694,form==='network'?6:2,-.46);
      shine(x,[0,.91,.12],.91,at+.51);
      seal(x);
      break;
    }
    case 'unbind':
      chains(k,g,{breakApart:true});
      ripple(x,{h:.81,at:at+.49,r:1.4,span:.28});
      shine(x,[0,.83,.43],1.36,at+.53);
      spirals(x,{start:at+.51,turns:.42,close:-.52,top:.89});
      circle(x,.84,2,.88);seal(x,mark,{at:at+.51});
      break;
    case 'circle':case 'repel':case 'truth':
      circle(x,form==='circle'?1.182:r,form==='truth'?3:12,.32,.88);
      circle(x,r*.651,form==='repel'?5:6,-.53,.72);
      if(form==='repel')ripple(x,{r:1.744,h:.64,n:19});
      else if(form==='truth')gauze(x,{r:.86*r,h:1.31,n:14,density:.64,wind:.31});
      else spirals(x,{r:1.12,n:11,turns:.31,top:.74,close:.018});
      seal(x);shine(x,[0,.19,0],1.22,at+.29);
      break;
    case 'firewall':
      life(k,plume(k,g,c,1.,1.59,.08,2.18),.08,.41,1.7,2.24,.46);
      circle(x,1.,8,.52);
      embers(x,{count:86,radius:.66,up:2.24,gravity:1.14});
      break;
    case 'airWall':
      gauze(x,{r:r*.86,h:1.94,wind:2.06,n:14,density:.84,slope:4.36});
      spirals(x,{n:9,r:r*.83,turns:.761,top:1.83,close:-.082,span:.94});
      pool(x,r,.41);break;
    case 'parry':
      for(const direction of [-1,1]){
        const blade=assembly(put=>{
          put(new T.OctahedronGeometry(1),[0,.23,0],[.076,.684,.052]);
          put(new T.BoxGeometry(.393,.056,.061),[0,-.204,0],[1,1,1]);
          put(new T.CylinderGeometry(.035,.035,.31,6),[0,-.388,0],[1,1,1]);
        });
        const m=relief(k,g,'warding-blade',blade,c,{motion:`q.xy=spin(${direction}.0*(.76+.84*(1.-smoothstep(.0,.45,t))))*q.xy;`});
        m.position.set(direction*.05,.837,.52+direction*.041);
        life(k,m);
      }
      embers(x,{y:.8,radius:.069,speed:1.84,up:1.11,gravity:4.,start:.39});
      shine(x,[0,.98,.57],.86,.43);
      break;
    case 'gills':
      gauze(x,{r:.46,h:1.36,n:7,density:.74,bottom:.07});
      spirals(x,{turns:.53,r:.42,n:4,top:1.58});
      seal(x);break;
    default:return false;
  }
  return true;
}
