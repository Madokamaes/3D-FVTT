import * as T from 'three';
import {layer,animate,strokes,ground,sparks,flare,fade,smooth,polar,tau,spectrum as ink} from './vfx-traces.js';

const shellVertex=`varying vec3 q; varying float facing;
void main(){
  vec4 v=modelViewMatrix*vec4(position,1.);
  q=position;
  facing=abs(dot(normalize(normalMatrix*normal),normalize(-v.xyz)));
  gl_Position=projectionMatrix*v;
}`;
// Spherical glass with staggered leaded cells. A pulse runs from the equator to
// both poles, so the cue doesn't imply knowledge of an attacker's direction.
const shellFragment=`varying vec3 q; varying float facing;
vec4 paint(){
  vec3 n=normalize(q);
  float lon=atan(n.z,n.x),lat=asin(clamp(n.y,-1.,1.));
  vec2 v=vec2(lon,lat)*3.30797;
  vec2 period=vec2(1.73205,1.);
  vec2 a=mod(v,period)-period*.5,b=mod(v+period*.5,period)-period*.5;
  vec2 h=dot(a,a)<dot(b,b)?a:b;
  float d=.5-max(abs(h.y),dot(abs(h),vec2(.866025,.5)));
  float rim=pow(max(0.,1.-facing),2.);
  float wave=exp(-sq((abs(lat)-(age-.15)*2.85)*5.));
  float live=1.-smoothstep(.55,1.34,age);
  float lead=line(d,.013)+line(d-.056,.003)*.42;
  float swirl=texture2D(flowTex,vec2(lon*.44+age*.12,n.y*.7-age*.24)).r;
  float crest=exp(-sq((abs(lat)-.52)*53.))*(.5+.5*cos(18.*lon+age*2.));
  float p=lead*(.14+.48*wave+.42*rim)*smoothstep(.02,.22,1.-abs(n.y));
  float shine=rim*(.58+.62*swirl)+wave*(.12+swirl*.44)+p+crest;
  vec3 c=mix(tint,hot,clamp(p+rim*.65+wave*.45+crest,0.,1.));
  return vec4(c*1.23,(.035+.045*swirl+shine)*(.16+.84*live));
}`;

export function crystalShield(k,g) {
  const m=layer(k,g,'shield-prismatic-glass',new T.SphereGeometry(1,k.economy?36:72,k.economy?22:48),
    ink.ice,shellVertex,shellFragment);
  m.position.y=.76;
  animate(k,m,t=>{
    const s=.14+.95*smooth((t-.025)/.17)-.09*smooth((t-.195)/.19);
    m.scale.set(.81*s,.91*s,.81*s);m.rotation.y=.28*t;
    return fade(t,.02,.13,1.36,2.17);
  });
  if(k.event.lifecycle?.phase==='sustain')return;
  const fx=k.group('shield-contact-fragments',[0,0,0],g);
  ground(k,fx,ink.ice,1.23,t=>fade(t,.03,.17,.37,1.25));
  sparks(k,fx,ink.ice,{count:76,start:.12,radius:.72,y:.67,up:1.55,speed:.72,gravity:2.75,trail:.072});
  const edges=[];
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    edges.push({path:u=>polar(a+.44*Math.sin(u*Math.PI),.835*Math.sin(u*Math.PI),.76-.935*Math.cos(u*Math.PI)),
      start:.045+i%2*.045,span:.38,tail:1.23,width:.046});
    for(const sign of [-1,1])edges.push({path:u=>polar(a+sign*u*.94,.825,.76+.04*Math.sin(u*Math.PI)),
      start:.055,span:.14,tail:3,width:.05});
  }
  strokes(k,fx,'shield-sweeping-seams',ink.ice,edges);
  flare(k,fx,ink.ice,.76,[0,1.63,0],t=>fade(t,.35,.43,.47,.82));
}

// Curved overlapping lames. Each row has its own pivot radius, cut, and
// assembly time. Raised gold fillets and a lozenge inlay use the plate UVs.
function armorGeometry(small){
  const points=[],uv=[],plate=[],indices=[];
  const steps=small?6:12;
  for(let j=0;j<4;j++){
    const count=[8,8,6,6][j],r=[.245,.265,.30,.35][j];
    for(let i=0;i<count;i++){
      const a=tau*(i+.5*(j%2))/count;
      const base=points.length/3;
      for(let y=0;y<=4;y++)for(let x=0;x<=steps;x++){
        const u=x/steps,v=y/4,s=Math.abs(u*2-1),wide=j===3;
        const phi=a+(u-.5)*tau/count*(.52+.44*v);
        const h=.32+j*.165+v*(wide?.25:.255)+s*(1-v)*.11+(wide?.045*s:0);
        points.push(...polar(phi,r+.055*(1-v)+.05*(1-s*s),h));
        uv.push(u,v);plate.push(j,i);
        if(x&&y){const n=base+y*(steps+1)+x;indices.push(n-steps-2,n-steps-1,n,n,n-1,n-steps-2);}
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('plate',new T.Float32BufferAttribute(plate,2));g.setIndex(indices);
  return g;
}
const armorVertex=`attribute vec2 plate;
varying vec2 p; varying vec3 phase;
void main(){
  float t=age-.10-plate.x*.145-.042*mod(plate.y,2.);
  float open=1.-smoothstep(0.,.42,t);
  float a=open*(.75+.08*plate.x);
  vec3 q=position;
  q.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz*(1.+1.26*open);
  q.y+=open*(.19+.095*plate.x);
  p=uv;phase=vec3(smoothstep(.0,.14,t),exp(-pow(abs(t-.39)*10.,2.)),plate.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
}`;
const armorFragment=`varying vec2 p; varying vec3 phase;
vec4 paint(){
  float x=abs(p.x-.5)*2.,y=p.y;
  float d=min(min(y,1.-y),(1.-x)*.55);
  float rim=line(d,.016)+line(d-.07,.006)*.55;
  float gem=abs(y-.53)+.46*x;
  float jewel=line(gem-.19,.011)+line(gem-.105,.012);
  float engraving=line(y-.19-.32*x,.008)+.52*line(y-.74+.19*x,.005);
  float gleam=exp(-sq((p.x+.3*p.y-fract(.7*age+.19*phase.z)*1.72)*10.));
  float opening=1.-smoothstep(1.,1.48,age);
  float gold=min(1.,rim+jewel+engraving*.72);
  vec3 c=mix(tint*(.36+gleam+.45*y),hot*1.42,gold)+phase.y*vec3(.88,.61,.38);
  return vec4(c,(.22+gold*.60+phase.y*.32+gleam*.23)*phase.x*(.22+.78*opening));
}`;
export function gildedArmor(k,g){
  const m=layer(k,g,'armor-gilded-lames',armorGeometry(k.economy),ink.pearl,armorVertex,armorFragment);
  animate(k,m,t=>fade(t,.085,.25,1.55,2.25));
  if(k.event.lifecycle?.phase==='sustain')return;
  const fx=k.group('armor-contact-fragments',[0,0,0],g);
  ground(k,fx,ink.pearl,1.05,t=>fade(t,.04,.5,.8,1.5));
  const paths=[];
  for(let i=0;i<6;i++) paths.push({path:u=>polar(i*tau/6+u*2.2,.7-.27*u,.04+1.22*u),
    width:i%2?.022:.047,span:.76,tail:.7,start:.07+i*.038});
  strokes(k,fx,'armor-thread',ink.gold,paths);
  sparks(k,fx,ink.gold,{count:68,start:.35,spread:.58,span:.9,radius:.43,y:.52,speed:.42,up:1.17,gravity:.84,trail:.036});
  flare(k,fx,ink.gold,.47,[0,.94,.40],t=>fade(t,.82,.95,.99,1.35));
}

const clockFace=`vec4 paint(){
  float r=length(p),theta=atan(p.y,p.x);
  float t=min(age,1.12);
  float turn=t*.98+t*t*4.6+max(0.,age-1.12)*1.26;
  float large=abs(fract((theta+age*.21)*1.90986+.5)-.5);
  float small=abs(fract((theta+age*.21)*9.5493+.5)-.5);
  float marks=line(large,.022)*step(.66,r)*step(r,.856)+line(small,.043)*step(.803,r)*step(r,.853);
  float rim=line(r-.87,.006)+line(r-.89,.002)+line(r-.646,.003);
  float cog=line(r-.585-.027*smoothstep(.38,.52,fract((theta-age*.55)*3.81972)),.009);
  float needle=0.;
  for(int i=0;i<2;i++){
    float a=theta+(i==0?turn:.5+turn*.36);
    float len=i==0?.83:.58;
    needle+=step(0.,cos(a))*line(sin(a)*r,.013)*(1.-smoothstep(len-.12,len,r));
  }
  float tail=exp(-mod(theta+turn+6.283185,6.283185)*2.4)*smoothstep(.2,.68,r)*step(r,.87);
  return vec4(mix(tint,hot,clamp(marks+needle+rim*.54,0.,1.))*1.6,
    .88*rim+marks+.58*cog+needle+tail*.37+.15*max(0.,1.-r));
}`;
export function clockwork(k,g) {
  ground(k,g,ink.gold,1,(t,dial)=>{
    const scale=.28+.88*smooth((t-.08)/.38)-.29*smooth((t-.96)/.35);
    dial.scale.setScalar(scale);return fade(t,.08,.31,1.64,2.23)*(1-.74*smooth((t-.95)/.46));
  },clockFace);
  if(k.event.lifecycle?.phase==='sustain')return;
  ground(k,g,ink.time,1.32,t=>fade(t,.1,.42,.86,1.45));
  const paths=[];
  for(let i=0;i<10;i++){
    const a=i*tau/5,fast=i>=5;
    paths.push({path:u=>polar(a+u*(fast?5.1:4.2),.71+.21*Math.sin(u*Math.PI)-.32*u,
      .075+u*(fast?1.52:.98)),width:fast?.044:.105,alpha:fast?.86:.67,
      start:(fast?.57:.15)+i%5*.023,span:fast?.41:.64,tail:.64,steps:64});
  }
  strokes(k,g,'haste-accelerating-spiral',ink.time,paths);
  sparks(k,g,ink.time,{count:82,start:.3,spread:.58,span:.68,radius:.68,y:.04,speed:.44,up:2.61,gravity:.14,trail:.105});
  flare(k,g,ink.gold,.57,[0,1.51,0],t=>fade(t,.84,.97,1,1.31));
}
