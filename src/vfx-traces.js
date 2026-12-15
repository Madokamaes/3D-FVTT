import * as T from 'three';
import {clamp,clipping} from './vfx-kernel.js';

export const tau = Math.PI * 2;
export const smooth = t => { t=clamp(t); return t*t*(3-2*t); };
export const fade = (t, start, peak, hold, end) => smooth((t-start)/(peak-start)) * (1-smooth((t-hold)/(end-hold)));
export const polar = (a,r,y) => [Math.cos(a)*r,y,Math.sin(a)*r];
export const spectrum = {
  fire:[0xff3a05,0xffed97], ice:[0x146bff,0x98ffff], pearl:[0x7a50ff,0xffe6aa],
  time:[0x03c49b,0xaaffeb], gold:[0xff880e,0xfff3b1], arcane:[0xa124ff,0xb2eeff],
  blood:[0xdb002e,0xff9c84], wind:[0x4996c2,0xf0fffb],
  // Hue is paired with a silhouette. Restoring light rises, spectral energy
  // has dark recesses, corrosives spit droplets and poison stays low.
  healing:[0x19cc91,0xd8fff0], death:[0x094231,0x68ffa4],
  acid:[0xabd900,0xfcff89], poison:[0x40570f,0xc8f140], leaf:[0x397020,0xc1ee64],
  water:[0x1264be,0x8bfaff], earth:[0x65432f,0xffbf71], spark:[0x4339ff,0xbbfaff],
  mind:[0xaf29c2,0xffbbeb], dusk:[0x150e39,0x9274ff], silver:[0x447ca2,0xf0fcff]
};

// All layers use the kit's clock, ownership and withdrawal path. The alpha
// uniform is also driven by the native persistent adapter during release.
export function layer(k,parent,name,geometry,colors,vertex,fragment,order=2,normal=false) {
  const [color,hot]=colors;
  const clip=!!k.area && k.event.effect!=='fireball'; // Flight starts outside the blast.
  const mesh=k.mesh(name,geometry,{parent,color,hot,clip,style:normal?'mist':'energy'});
  const m=mesh.material;
  m.forceSinglePass=true;
  // Clip the expanded vertex, including billboard width, to the native
  // footprint. None of the directional spells infer limits from a target.
  m.vertexShader='uniform float age;\n'+(clip?`
    varying vec3 traceWorld;
    vec4 projectTrace(vec4 mv){
      traceWorld=transpose(mat3(viewMatrix))*mv.xyz+cameraPosition;
      return projectionMatrix*mv;
    }
    `:'vec4 projectTrace(vec4 mv){return projectionMatrix*mv;}\n')+vertex;
  m.fragmentShader=`uniform float age,opacity;
    uniform vec3 tint,hot;
    uniform sampler2D flowTex;
    float sq(float x){return x*x;}
    float line(float d,float w){return 1.-smoothstep(w,w+max(.0001,fwidth(d)),abs(d));}
    ${clip?'varying vec3 traceWorld;\n'+clipping:''}
    ${fragment}
    void main(){
      ${clip?'if(!permitted(traceWorld))discard;':''}
      vec4 c=paint();
      c.a*=opacity;
      if(c.a<.001)discard;
      gl_FragColor=c;
      #include <colorspace_fragment>
    }`;
  mesh.renderOrder=order;
  mesh.frustumCulled=false;
  return mesh;
}
export function animate(k,mesh,fn) {
  k.updates.push(age=>{
    const a=clamp(fn(age));
    mesh.visible=a>.001;
    mesh.material.opacity=a;
  });
  return mesh;
}

const faceVertex=`varying vec2 p;
void main(){
  p=uv*2.-1.;
  vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
  mv.xy+=position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
  gl_Position=projectTrace(mv);
}`;
const glint=`varying vec2 p;
vec4 paint(){
  float r=length(p);
  float rays=exp(-abs(p.y)*85.-abs(p.x)*3.3)+exp(-abs(p.x)*115.-abs(p.y)*7.);
  float core=exp(-r*r*230.);
  return vec4(mix(tint,hot,min(1.,core+rays*.44+exp(-r*8.)))*1.8,
    (exp(-r*4.8)*.76+core+.62*rays)*(1.-smoothstep(.68,1.,r)));
}`;
export function flare(k,parent,colors,radius,position,fn) {
  const m=layer(k,parent,'ignition-glint',new T.PlaneGeometry(2,2),colors,faceVertex,glint,6);
  m.position.fromArray(position);m.scale.setScalar(radius);
  return animate(k,m,t=>fn(t,m));
}

export function ground(k,parent,colors,radius,fn,paint=pool) {
  const m=layer(k,parent,'light-on-ground',new T.PlaneGeometry(2,2),colors,
    'varying vec2 p; void main(){ p=position.xy; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectTrace(mv); }',
    'varying vec2 p;\n'+paint,0);
  m.rotation.x=-Math.PI/2;m.position.y=.026;m.scale.setScalar(radius);
  return animate(k,m,t=>fn(t,m));
}
const pool=`vec4 paint(){
  float r=length(p);
  return vec4(mix(tint,hot,.14*exp(-r*5.)),sq(max(0.,1.-r))*.83);
}`;

// A bundle of tapered, camera-facing strokes. Width is in grid units and the
// visible interval moves along each actual 3-D curve. No per-frame tessellation.
const strokeVertex=`attribute vec3 tangentPath;
attribute vec4 clockPath;
attribute vec2 brush;
varying vec4 mark;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  vec2 d=(modelViewMatrix*vec4(tangentPath,0.)).xy;
  vec2 side=vec2(-d.y,d.x)/max(.00001,length(d));
  float u=(age-clockPath.x)/clockPath.y;
  float lead=u-uv.x;
  float a=smoothstep(-.028,.01,lead)*(1.-smoothstep(0.,clockPath.z,lead));
  float tip=max(0.,1.-abs(lead)*24.);
  float w=pow(max(.0001,sin(uv.x*3.14159265)),brush.y);
  mv.xy+=side*uv.y*brush.x*length(modelMatrix[0].xyz)*w*(.45+.55*a+tip*.4);
  mark=vec4(uv.y,uv.x,a*clockPath.w,tip);
  gl_Position=projectTrace(mv);
}`;
const strokeFragment=`varying vec4 mark;
vec4 paint(){
  float x=abs(mark.x);
  float f=texture2D(flowTex,vec2(mark.y*.87-age*.38,x*.13)).r;
  float c=exp(-x*x*110.);
  float haze=exp(-x*x*5.);
  float edge=exp(-sq((x-.33+.08*f)*28.));
  float light=min(1.,c*.98+mark.w*.65+edge*.34);
  return vec4(mix(tint,hot,light)*(1.+light*1.65),
    mark.z*(c*.92+haze*(.13+.28*f)+edge*.23+mark.w*haze*.48));
}`;
const inkFragment=`varying vec4 mark;
vec4 paint(){
  float x=abs(mark.x);
  float n=texture2D(flowTex,vec2(mark.y,.33*x-age*.27)).r;
  return vec4(mix(vec3(.003,.001,.009),tint,sq(x)*.32),
    mark.z*(1.-smoothstep(.16,.87,x+.40*(n-.5))));
}`;
export function strokes(k,parent,name,colors,paths,ink=false) {
  if(!paths.length)return;
  const p=[],uv=[],tangent=[],clock=[],brush=[],ix=[];
  for(const {path,start=0,span=.3,tail=1,width=.08,alpha=1,taper=.55,steps=36} of paths){
    const n=k.economy?Math.max(4,Math.ceil(steps*.54)):steps;
    let b=p.length/3;
    for(let j=0;j<=n;j++){
      const u=j/n,pt=path(u),a=path(Math.max(0,u-.001)),z=path(Math.min(1,u+.001));
      for(const side of [-1,1]){
        p.push(...pt);uv.push(u,side);
        tangent.push(z[0]-a[0],z[1]-a[1],z[2]-a[2]);
        clock.push(start,span,tail,alpha);brush.push(width,taper);
      }
      if(j)ix.push(b-2,b-1,b,b,b-1,b+1);b+=2;
    }
  }
  const g=new T.BufferGeometry();
  for(const [key,a,n] of [['position',p,3],['uv',uv,2],['tangentPath',tangent,3],['clockPath',clock,4],['brush',brush,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(a,n));
  g.setIndex(ix);
  const m=layer(k,parent,name,g,colors,strokeVertex,ink?inkFragment:strokeFragment,ink?1:4,ink);
  const start=Math.min(...paths.map(s=>s.start??0))-.02;
  const end=Math.max(...paths.map(s=>(s.start??0)+(s.span??.3)*(1+(s.tail??1))));
  return animate(k,m,t=>t>=start&&t<end?1:0);
}

// Each spark is a velocity-aligned quad with a hot tip and a cooling tail.
const grainVertex=`attribute vec3 velocity;
attribute vec4 life;
uniform float gravity;
varying vec3 mark;
void main(){
  float t=clamp(age-life.x,0.,life.y),u=t/life.y;
  vec3 q=position+velocity*t;
  q.y-=gravity*t*t*.5;
  vec4 mv=modelViewMatrix*vec4(q,1.);
  vec2 d=(modelViewMatrix*vec4(velocity-vec3(0.,gravity*t,0.),0.)).xy;
  float scale=length(modelMatrix[0].xyz);
  vec2 side=vec2(-d.y,d.x)/max(.001,length(d));
  mv.xy+=side*life.z*scale*uv.y-d*uv.x*life.w;
  mark=vec3(uv,smoothstep(.0,.045,u)*(1.-smoothstep(.25,1.,u)));
  gl_Position=projectTrace(mv);
}`;
const grainFragment=`varying vec3 mark;
vec4 paint(){
  float core=exp(-sq(mark.y)*13.);
  return vec4(mix(tint,hot,core*(1.-mark.x*.86))*2.3,
    (core+.28*exp(-sq(mark.y)*3.))*(1.-mark.x)*mark.z);
}`;
export function sparks(k,parent,colors,{count=64,start,spread=.15,span=1,radius=0,y=0,speed=1,up=.8,gravity=1,width=.014,trail=.045}){
  const p=[],v=[],life=[],uv=[],ix=[],r=k.rng;
  const n=k.economy?Math.ceil(count*.46):count;
  for(let i=0;i<n;i++){
    const a=r()*tau,pos=polar(a,radius*(.7+r()*.3),y),vel=polar(a,(.24+r()*.85)*speed,up*(.18+r()*.98));
    const data=[start+spread*r(),span*(.42+.58*r()),width*(.55+1.1*r()),trail*(.22+r())];
    for(const end of [0,1])for(const side of [-1,1]){
      p.push(...pos);v.push(...vel);life.push(...data);uv.push(end,side);
    }
    const j=i*4;ix.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const g=new T.BufferGeometry();
  for(const [key,a,size] of [['position',p,3],['velocity',v,3],['life',life,4],['uv',uv,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(a,size));
  g.setIndex(ix);
  const m=layer(k,parent,'ballistic-droplets',g,colors,grainVertex,grainFragment,5);
  m.material.uniforms.gravity={value:gravity};
  return animate(k,m,t=>t>=start&&t<start+spread+span?1:0);
}

// Index several parametric sheets in a single draw. U and V keep the
// coordinates on each sheet, piece identifies its independent motion.
export function sheets(count,columns,rows,point){
  const pos=[],uv=[],piece=[],ix=[];
  for(let i=0;i<count;i++)for(let j=0;j<=columns;j++)for(let h=0;h<=rows;h++){
    const u=j/columns,v=h/rows,n=pos.length/3;
    pos.push(...point(u,v,i));uv.push(u,v);piece.push(i);
    if(j&&h)ix.push(n-rows-2,n-1,n,n-rows-2,n,n-rows-1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('piece',new T.Float32BufferAttribute(piece,1));
  g.setIndex(ix);
  return g;
}
export const surfaceVertex=`attribute float piece;
varying vec3 pos;
void main(){
  pos=vec3(uv,piece);
  gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));
}`;

