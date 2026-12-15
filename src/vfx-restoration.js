import * as T from 'three';
import {layer,animate,fade,smooth,polar,tau,ground,flare,sparks,strokes,sheets,spectrum} from './vfx-traces.js';

const mint=spectrum.healing,dawn=[0xffab45,0xfffae1];
const wave=`vec4 paint(){
  float r=length(p),a=atan(p.y,p.x);
  float u=age*.91-.14;
  float n=texture2D(flowTex,p*.34-vec2(age*.09)).r;
  float d=r-u+.028*cos(a*8.);
  float ripples=exp(-sq(d*26.))+.65*line(d+.13,.006)+.28*line(d+.195,.002);
  float rays=pow(.5+.5*cos(a*16.),8.)*exp(-sq((d+.2)*5.));
  return vec4(mix(tint,hot,.64*ripples),(.73*ripples+rays*.29+n*.28)*(1.-smoothstep(.8,1.,r)));
}`;

// A drawn seal on a small camera-facing pane. Heights stay in board units.
// The charged crest recedes above the head on sustained blessings.
const sealVertex=`varying vec2 p;
void main(){
  p=position.xy;
  vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
  float s=length(modelMatrix[0].xyz);
  mv.xy+=p*s;
  mv.y+=.035*sin(age*2.8);
  gl_Position=projectTrace(mv);
}`;
const emblem=`varying vec2 p;
float gem(vec2 q,vec2 s){return 1.-smoothstep(.95,1.05,dot(abs(q),1./s));}
vec4 paint(){
  float r=length(p),a=atan(p.y,p.x);
  float ring=line(r-.68,.009)*smoothstep(.25,.32,abs(p.x))+
    line(r-.77,.009)*smoothstep(.32,.37,abs(p.y))+
    line(r-.585,.013)*smoothstep(.29,.38,abs(cos(a*3.)));
  float gleam=exp(-sq((r-.68)*9.))*.42+exp(-sq(r*2.));
  vec2 q=vec2(abs(p.x),p.y);
    float gold=gem(p-vec2(0.,.11),vec2(.14,.58))+gem(p-vec2(0.,.11),vec2(.40,.105));
    gold+=gem(q-vec2(.56,.31),vec2(.077,.19))+gem(q-vec2(.37,-.29),vec2(.052,.114));
    gold+=line(p.y+.4-.79*q.x*q.x,.018)*(1.-smoothstep(.49,.55,q.x));
    ring*=step(p.y,.19);
  float notes=line(r-.88,.022)*pow(.5+.5*cos(16.*a-1.7*age),15.);
  return vec4(mix(tint,hot,min(1.,gold+ring*.72+notes))*1.66,
    .91*gold+.83*ring+.57*notes+.37*gleam);
}`;
function blessing(k,g,start){
  const m=layer(k,g,'blessing-diadem',new T.PlaneGeometry(2,2),dawn,sealVertex,emblem,5);
  animate(k,m,t=>{
    const f=t-start,s=smooth(f/.32),settle=smooth((f-.43)/.64);
    m.position.y=1.57+.24*s-.13*settle;
    m.scale.setScalar(s*(.47-.24*settle));
    return fade(f,0,.25,1.83,2.38)*(1-.27*settle);
  });
}

// One simple, upright plus per public recipient. Offset in the camera's
// vertical direction so the mark stays above the head at steep board angles.
export function healingPlus(k,g,start){
  const m=layer(k,g,'healing-plus',new T.PlaneGeometry(2,2),[0x51e9aa,0xd5ffdf],
    `varying vec2 p;uniform float rise;
    void main(){
      p=position.xy;
      vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
      mv.xy+=p*length(modelMatrix[0].xyz);
      mv.y+=.237+rise;
      gl_Position=projectTrace(mv);
    }`,
    `varying vec2 p;
    vec4 paint(){
      vec2 q=abs(p);
      vec2 b=vec2(max(q.x,q.y),min(q.x,q.y))-vec2(.577,.150);
      float d=length(max(b,0.))+min(0.,max(b.x,b.y))-.044;
      float aa=max(.008,fwidth(d));
      float fill=1.-smoothstep(-aa,aa,d);
      float glow=exp(-5.*max(0.,d));
      vec3 c=mix(tint,hot,.26+.31*p.y);
      return vec4(mix(tint*.58,c,fill),fill+.35*glow*(1.-fill)*(1.-smoothstep(.71,1.,length(p))));
    }`,6,true);
  m.position.y=1.43;m.userData.headOffset=.08;
  const rise=m.material.uniforms.rise={value:0};
  animate(k,m,t=>{
    const f=t-start;
    rise.value=.36*smooth(f/1.24);
    m.scale.setScalar(.29*(.68+.32*smooth(f/.18)));
    return fade(f,0,.14,.86,1.36);
  });
}

// Two clean strips of light wrap the wound, contract towards the chest
// and dissolve in a single pulse. The only mark above the head is a plus.
export function mend(k,g,start){
  const sheet=sheets(2,42,3,(u,v,i)=>polar(i*Math.PI+u*4.13,.56,.24+.79*u+.147*(v-.5)));
  const band=layer(k,g,'mending-wrap',sheet,mint,
    `attribute float piece;varying vec3 wrap;
    uniform float at;
    void main(){
      float t=age-at;
      vec3 q=position;
      float f=smoothstep(.0,.65,t-uv.x*.13);
      float close=smoothstep(.47,1.04,t);
      float a=-1.18+f*1.65;
      q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz*(1.33-.49*f-.47*close);
      q.y=mix(q.y,.82,close*.81);
      wrap=vec3(uv,t);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,
    `varying vec3 wrap;
    vec4 paint(){
      float x=wrap.x,y=abs(wrap.y-.5)*2.,t=wrap.z;
      float a=smoothstep(.0,.18,t-x*.39)*(1.-smoothstep(.65,1.07,t-x*.08));
      float tip=exp(-sq((t-.095-x*.42)*10.));
      return vec4(mix(tint,hot,.37+.51*tip+.27*x),a*(1.-y*y)*(.73+.27*tip));
    }`,3);
  band.material.uniforms.at={value:start};
  animate(k,band,t=>fade(t,start,start+.11,start+.93,start+1.22));
  flare(k,g,mint,.91,[0,.80,.13],t=>fade(t,start+.28,start+.56,start+.66,start+1.19));
}
const healingWave=`vec4 paint(){
  float r=length(p),d=r-.05-age*1.46;
  float tide=exp(-sq(9.*d))+.28*exp(-sq(4.*(d+.22)));
  return vec4(mix(tint,hot,.35*exp(-sq(28.*d))),.53*tide*(1.-smoothstep(.74,1.,r)));
}`;

// A returning spark threads two fans of individually vaned feathers.
function recall(k,g){
  const n=k.economy?9:15;
  const geo=sheets(n*2,18,4,(u,v,i)=>{
    const s=i<n?1:-1,f=(i%n)/(n-1),w=(v-.5)*Math.pow(Math.sin(Math.PI*u),.54);
    return [s*(.068+u*(1.45-.79*f)+.24*w+.22*Math.sin(u*Math.PI)),
      .48+u*(1.96-1.84*f)+.33*Math.sin(u*4.14)+.16*w,
      -.14-u*.61+u*f*.78+.36*w];
  });
  const wing=layer(k,g,'returning-spirit-wings',geo,dawn,
    `attribute float piece;varying vec3 pos;
    void main(){
      float f=smoothstep(.52,1.19,age-.009*piece);
      vec3 p=position;
      p.x*=.12+.88*f;
      p.y+=.97*smoothstep(1.32,2.45,age)*(.38+uv.x)+.38*(1.-f);
      p.z+=uv.x*.27*sin(age*4.6);
      pos=vec3(uv,f);
      gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
    }`,
    `varying vec3 pos;
    vec4 paint(){
      float x=abs(pos.y*2.-1.),quill=exp(-sq(x*15.));
      float vane=pow(.5+.5*cos(131.*(pos.x-.12*x)),3.);
      float n=texture2D(flowTex,.52*pos.xy+age*.25).r;
      return vec4(mix(tint,hot,.38+.44*pos.x+quill*.16)*1.34,pos.z*
        (.16+.19*vane+.59*quill+.32*x*x)*smoothstep(.0,.53,pos.x)*
        (1.-smoothstep(1.26,2.22,age+.48*pos.x-.54*n)));
    }`);
  animate(k,wing,t=>fade(t,.48,.95,1.64,2.42));
  const rays=[];
  for(let j=0;j<14;j++)rays.push({path:u=>polar(j*2.4+4*u,.51*(1-u)+.032,3.51-2.98*u),start:.08+.009*j,
    span:.52,width:j%3?.044:.114,tail:.82});
  strokes(k,g,'soul-descent',spectrum.pearl,rays);
  flare(k,g,dawn,1.52,[0,0,0],(t,m)=>{
    m.position.y=.56+2.74*(1-smooth((t-.04)/.64))+.6*smooth((t-.69)/.7);
    return fade(t,.04,.64,1.12,1.69);
  });
  ground(k,g,dawn,1.62,t=>fade(t,.45,.69,1.23,2.19),wave);
  sparks(k,g,dawn,{count:126,start:.58,spread:.67,radius:.46,span:1.63,speed:.68,up:2.04,gravity:.22});
}

// Bent blue enamel with a double gold rim and a four-pointed sun.
function faith(k,g){
  const geo=sheets(3,20,16,(u,v,i)=>{
    const q=2*v-1,edge=(1-Math.abs(q)),a=i*tau/3+q*.77;
    const y=.29+u*.95+.39*(1-u)*Math.pow(Math.abs(q),1.5)+.17*u*edge;
    return polar(a,.578+.104*edge+.033*Math.sin(u*Math.PI),y);
  });
  const m=layer(k,g,'votive-escutcheons',geo,[0x195090,0xffd585],
    `attribute float piece;varying vec3 pos;
    void main(){
      float time=age-piece*.055;
      float open=smoothstep(.06,.49,time);
      float a=.43*age+.84*(1.-open);
      vec3 q=position;
      q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz*(.56+open*.54);
      q.y+=.035*sin(2.4*age+piece*2.)-.32*(1.-open);
      pos=vec3(uv,open);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,
    `varying vec3 pos;
    vec4 paint(){
      vec2 p=vec2(pos.y-.5,pos.x-.54);
      float b=min(.5-abs(p.x),.5-abs(pos.x-.5));
      float edge=line(b-.025,.016)+.65*line(b-.077,.005);
      float star=line(abs(p.x)+.51*abs(p.y)-.129,.008)+line(p.x,.009)*step(abs(p.y),.31)
        +line(p.y,.009)*step(abs(p.x),.27)+1.-smoothstep(.08,.12,abs(p.x)+abs(p.y));
      float filigree=line(length(p)-.174,.006)*step(.043,abs(p.x*p.y)*5.);
      float gold=clamp(edge+star+filigree,0.,1.);
      float flash=exp(-sq((age*.84-pos.x-.11)*10.));
      return vec4(mix(tint,hot,gold)+flash*.47+abs(p.x)*tint,
        pos.z*(.31+.38*gold+.42*flash)*(1.-.53*smoothstep(.81,1.63,age)));
    }`,2,true);
  animate(k,m,t=>fade(t,.07,.28,1.85,2.44));
  ground(k,g,dawn,.91,t=>fade(t,.06,.38,.62,1.3));
  sparks(k,g,dawn,{count:68,start:.2,spread:.39,span:1.13,speed:.28,radius:.51,up:1.87,gravity:.73});
}

export function restorations(k,recipients){
  const id=k.event.spellId,word=id.endsWith('healing-word'),mass=id.startsWith('mass-');
  const bless=id==='bless',shield=id==='shield-of-faith',revive=id==='revivify';
  const color=bless||shield||revive?dawn:mint,paths=[];
  if(bless||shield)k.root.userData.settleAt=1.56;
  k.duration=revive?3.01:2.62;
  if(!k.area){
    flare(k,k.root,color,mass?1.04:.54,k.source.toArray(),t=>fade(t,.01,.14,.24,.51));
    if(mass)ground(k,k.group('chorus-source',k.event.source),color,1.51,t=>.48*fade(t,.03,.31,.65,1.29));
  }else{
    const site=k.group('restorative-tide',k.area.center);
    ground(k,site,color,k.area.radius,t=>fade(t,.01,.24,.72,1.03),healingWave);
    sparks(k,site,color,{start:.16,span:1.59,spread:.54,count:108,radius:k.area.radius*.38,speed:.43,up:1.54,gravity:.71});
  }
  for(const [i,{point:p,key}] of recipients.entries()){
    const g=k.group('recipient-'+id,p);
    if(bless||shield)g.userData.wardAnchor=key;
    else if(!revive){g.userData.recipientKey=key;k.root.userData.trackHeads=true;}
    const at=(mass?.31:.19)+i*.043;
    if(!k.area&&(word||bless||mass)&&p.distanceToSquared(k.source)>.01){
      const src=k.source,dx=p.x-src.x,dz=p.z-src.z,len=Math.hypot(dx,dz)||1;
      const curve=(u,j)=>{
        const a=Math.sin(u*Math.PI),s=(i%2?1:-1)*a*(.29+.052*i+j*.098);
        return [src.x+dx*u-dz/len*s,src.y+(p.y-src.y+1.15)*u+a*(.43+(.33*i)%1+j*.09),src.z+dz*u+dx/len*s];
      };
      for(let j=0;j<(k.economy||word?1:3);j++)paths.push({path:u=>curve(u,j),start:.042+.017*j,span:at+.13,
        tail:.96,width:j?.033:.104,taper:.27});
    }
    if(revive){recall(k,g);continue;}
    if(shield){faith(k,g);continue;}
    if(bless)blessing(k,g,at);
    else{
      healingPlus(k,g,at+(word?.07:.29));
      if(!word)mend(k,g,at);
    }
    ground(k,g,color,word?.93:1.04,t=>fade(t,at,at+.26,at+.73,at+1.44),bless?wave:undefined);
    sparks(k,g,color,{count:mass?36:59,start:at,spread:.46,span:1.13,radius:.29,speed:.31,y:.08,
      up:word?2.33:1.48,gravity:.66,width:.018,trail:.041});
  }
  strokes(k,k.root,'source-casting-chorus',color,paths);
}
