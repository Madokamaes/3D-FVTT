import * as T from 'three';
import { vfxTiming } from './vfx-timing.js';

export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function envelope(age,start,span){const u=(age-start)/span;return u<=0||u>=1?0:Math.min(1,u/.16)*Math.pow(1-u, .65);}
export function hashSeed(value){let h=2166136261;for(const c of String(value))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
export function seededRandom(seed){let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);}
const vec=p=>p?.isVector3?p.clone():new T.Vector3(...(p??[0,0,0]));
const STYLES={energy:0,flame:1,smoke:2,mist:3,ice:4,liquid:5,void:6,beam:7,slash:8,shield:9,vaporSheet:10,aurora:11};
let sharedNoise=null,owners=0;
// Each live effect holds one reference per shape, even with several emitters.
// The view's longer-lived noise cache must not keep unused GPU meshes alive.
const unitShapes = new Map();
function retainShape(kind, held) {
  let entry = unitShapes.get(kind);
  if (!entry) {
    const geometry = kind === 'shard' ? new T.TetrahedronGeometry(1) :
      new T.SphereGeometry(1, kind === 'lowSphere' ? 8 : 12, kind === 'lowSphere' ? 6 : 8);
    entry = { kind, geometry, users: 0 };
    unitShapes.set(kind, entry);
  }
  if (!held.has(entry.geometry)) {
    held.set(entry.geometry, entry);
    entry.users++;
  }
  return entry.geometry;
}

function noiseTexture(){
  const n=128,data=new Uint8Array(n*n);const h=(x,y)=>{let q=Math.imul(x+17,374761393)^Math.imul(y+53,668265263);q=Math.imul(q^(q>>>13),1274126177);return(q>>>0)/4294967296;};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let f=0;for(let o=0;o<3;o++){const k=8*2**o,px=x/n*k,py=y/n*k,ix=Math.floor(px),iy=Math.floor(py);
      let u=px-ix,v=py-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);
      f+=T.MathUtils.lerp(T.MathUtils.lerp(h(ix,iy),h((ix+1)%k,iy),u),T.MathUtils.lerp(h(ix,(iy+1)%k),h((ix+1)%k,(iy+1)%k),u),v)*[.6,.27,.13][o];}
    data[y*n+x]=Math.round(f*255);
  }
  const texture=new T.DataTexture(data,n,n,T.RedFormat);texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
  texture.name='vfx-shared-filtered-noise';return texture;
}
export function retainVfxResources(){
  if(!sharedNoise)sharedNoise=noiseTexture();owners++;let released=false;
  return {texture:sharedNoise,release(){
    if(released)return;
    released=true;
    if (--owners === 0) {
      sharedNoise.dispose(); sharedNoise=null;
    }
  }};
}

function inside(points,x,z){let ok=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [a,b]=points[i],[c,d]=points[j];if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)ok=!ok;
}return ok;}
function distanceSquared(points,x,z){let min=Infinity;for(let i=0;i<points.length;i++){
  const [a,b]=points[i],[c,d]=points[(i+1)%points.length],dx=c-a,dz=d-b;
  const u=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1));
  const ex=x-a-u*dx, ez=z-b-u*dz;
  min=Math.min(min,ex*ex+ez*ez);
}return min;}
export function nativeVfxArea(event){
  if(!event?.templateId||!Array.isArray(event.targets?.[0]))return null;
  const center=vec(event.targets[0]);let points;
  if(event.shape!=null){
    if(!Array.isArray(event.shape.points)||event.shape.points.length<3||event.shape.points.length>64)return null;
    points=event.shape.points.map(p=>Array.isArray(p)?p:[p?.x,p?.z]);
    if(!points.every(p=>p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)))return null;
  }else{
    if(!Number.isFinite(event.radius)||event.radius<=0)return null;
    const radius=Math.min(20,event.radius);points=Array.from({length:64},(_,i)=>[center.x+Math.cos(i/64*Math.PI*2)*radius,center.z+Math.sin(i/64*Math.PI*2)*radius]);
  }
  const bounds={minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minZ:Math.min(...points.map(p=>p[1])),maxZ:Math.max(...points.map(p=>p[1]))};
  let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-b[0]*a[1];}
  if(Math.abs(area)<1e-7||bounds.maxX-bounds.minX>80||bounds.maxZ-bounds.minZ>80)return null;
  const radius=Math.max(.05,Math.hypot(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ)/2);
  const contains=(x,z)=>inside(points,x,z)||distanceSquared(points,x,z)<1e-14;
  let spinePair;
  return{center,points,bounds,radius,contains,clearance(x,z){
      const d=distanceSquared(points,x,z);
      return d<1e-14 || inside(points,x,z) ? Math.sqrt(d) : 0;
    },
    sample(count){const r=seededRandom(hashSeed(event.templateId));const out=[];for(let i=0;i<count*80&&out.length<count;i++){
      const x=T.MathUtils.lerp(bounds.minX,bounds.maxX,r()),z=T.MathUtils.lerp(bounds.minZ,bounds.maxZ,r());if(contains(x,z))out.push(new T.Vector3(x,center.y,z));
    }return out;},
    spine(){if (spinePair) return spinePair.map(p=>p.clone());
      let pair=[points[0],points[1]],longest=0;for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      const a=points[i],b=points[j],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(d<=longest)continue;
      if([.1,.25,.5,.75,.9].every(u=>contains(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u))){pair=[a,b];longest=d;}
    }spinePair=pair.map(p=>new T.Vector3(p[0],center.y,p[1])); return spinePair.map(p=>p.clone());}
  };
}

export const clipping=`uniform int clipCount; uniform vec2 clipPoints[64];
bool permitted(vec3 world){if(clipCount<0)return false;if(clipCount==0)return true;
  bool yes=false;vec2 p=world.xz;vec2 b=clipPoints[clipCount-1];
  for(int i=0;i<64;i++){if(i>=clipCount)break;vec2 a=clipPoints[i];
    if((a.y>p.y)!=(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;b=a;
  }return yes;
}`;
const vertex=`varying vec3 localP;varying vec3 objectP;varying vec3 worldP;varying vec3 normalV;varying vec3 viewV;
void main(){vec4 q=vec4(position,1.);objectP=position;
  #ifdef USE_INSTANCING
    q=instanceMatrix*q;
  #endif
  localP=q.xyz;
  vec4 world=modelMatrix*q;worldP=world.xyz;vec4 mv=viewMatrix*world;
  vec3 n=normal;
  #ifdef USE_INSTANCING
    n/=max(vec3(1e-8),vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)));
    n=mat3(instanceMatrix)*n;
  #endif
  normalV=normalize(normalMatrix*n);viewV=-mv.xyz;gl_Position=projectionMatrix*mv;
}`;
const fragment=`uniform sampler2D flowTex;uniform float age,opacity,style,flowRate,seed;
uniform vec3 tint,hot;varying vec3 localP,objectP,worldP,normalV,viewV;
${clipping}
void main(){if(!permitted(worldP))discard;
  float f=texture2D(flowTex,localP.xy*.35+vec2(seed,-age*.24*flowRate)).r*.64+
    texture2D(flowTex,localP.zy*.55+vec2(age*.13*flowRate,seed)).r*.36;
  float facing=pow(abs(dot(normalize(normalV),normalize(viewV))),.55);
  float skin=smoothstep(.21,.7,f);float a=opacity*(.22+.78*skin)*(.22+.78*facing);
  vec3 c=mix(tint,hot,pow(skin,2.));
  if(style<.5){c=mix(tint,hot,pow(skin,4.))*(.7+.7*pow(skin,3.));a*=.55;}
  else if(style<1.5){float heat=smoothstep(.22,.8,f);c=mix(tint*.2,tint*1.45,heat);c=mix(c,hot*1.25,pow(heat,5.));a*=smoothstep(.24,.49,f)*.65;}
  else if(style<3.5){c=mix(tint*.45,hot*.65,skin);a*=smoothstep(.18,.65,f)*.75;}
  else if(style<4.5){float facets=pow(abs(dot(normalize(normalV),normalize(vec3(.3,.8,.5)))),2.);c=mix(tint*1.2,hot,facets*.5+skin*.15);a=opacity*(.8+.2*facing);}
  else if(style<5.5){c=mix(tint*.45,hot,skin*skin);a=opacity*(.4+.6*facing);}
  else if(style<6.5){c=mix(tint*.12,hot*.65,pow(skin,4.));a=opacity*(.45+.55*skin);}
  else if(style<8.5){float streak=pow(skin,3.);c=mix(tint*1.1,hot*1.25,streak);a*=.7+.3*sin(localP.y*22.-age*13.);}
  else if(style<9.5){float rim=pow(1.-facing,2.);c=mix(tint*.55,hot,rim*.7+skin*.3);a=opacity*(.13+.5*rim+.2*skin);}
  else if(style<10.5){
    vec2 p=objectP.xy;float warp=texture2D(flowTex,p*.24+vec2(seed,age*.08)).r;
    float cloud=texture2D(flowTex,p*.43+vec2(warp*.35-age*.09,seed-age*.17*flowRate)).r;
    float detail=texture2D(flowTex,p*1.7+vec2(age*.12,seed)).r;
    float edge=1.-smoothstep(.26,1.,dot(p,p));
    float density=smoothstep(.32,.72,cloud*.82+detail*.18);
    a=opacity*edge*density;c=mix(tint,hot,density*.72);
  } else {
    float band=texture2D(flowTex,vec2(localP.x*.19+seed,localP.y*.8-age*.14)).r;
    float curtains=pow(.5+.5*sin(localP.x*22.+band*9.-age*.8),5.);
    a=opacity*(.14+.46*curtains+.4*pow(1.-facing,2.))*(.45+.55*skin);
    c=mix(tint,hot,curtains*.6+skin*.25);
  }
  if(a<.006)discard;gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
const pointVertex=`attribute float particleSeed;uniform float pointSize;varying float s;varying vec3 worldP;
void main(){s=particleSeed;vec4 world=modelMatrix*vec4(position,1.);worldP=world.xyz;vec4 mv=viewMatrix*world;gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(pointSize*(.7+s*.6)*600./max(.5,-mv.z),1.,100.);
}`;
const pointFragment=`uniform vec3 tint,hot;uniform float opacity,age;varying float s;varying vec3 worldP;
${clipping}
void main(){if(!permitted(worldP))discard;vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>1.)discard;
  float a=pow(1.-r,2.)*opacity;vec3 c=mix(tint,hot,pow(1.-r,3.))*(.8+s*.6);
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;

// All materials in one spell share the same authorized footprint. Unclipped
// shaders use a zero count and never read this placeholder uniform array.
const emptyClip = Array.from({length:64}, () => new T.Vector2());
export function makeVfxKit(event,profile,{economy=false,focus=null}={}){
  const resources=retainVfxResources(),root=new T.Group(),materials=new Set(),updates=[],rng=seededRandom(hashSeed(event.id));
  const shapes = new Map();
  const unitShape = kind => retainShape(kind, shapes);
  const area=nativeVfxArea(event);const sharedAge={value:0};let disposed=false;
  const kit={event,profile,root,economy,rng,updates,area,timing:vfxTiming(event),duration:profile.duration??3,cues:[],source:focus ?? vec(event.source).add(new T.Vector3(0,.85,0)),targets:event.targets.slice(0,8).map(vec)};
  root.name=`spell-${event.effect}`;root.userData.profile=event.effect;root.userData.generation='volume-v2';
  let footprint;
  const clipUniforms=enabled=>({
    clipCount:{value:enabled?(area?area.points.length:-1):0},
    clipPoints:{value:enabled&&area
      ? footprint??=Array.from({length:64},(_,i)=>new T.Vector2(...(area.points[i]??[0,0])))
      : emptyClip}
  });
  kit.material=(style='energy',opts={})=>{
    const m=new T.ShaderMaterial({uniforms:{age:sharedAge,opacity:{value:opts.alpha??1},style:{value:STYLES[style]??0},flowRate:{value:opts.flow??1},seed:{value:opts.seed??rng()*7},
      tint:{value:new T.Color(opts.color??profile.colors[0])},hot:{value:new T.Color(opts.hot??profile.colors[1])},flowTex:{value:resources.texture},...clipUniforms(opts.clip)},
      vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
      blending:['smoke','mist','void','liquid','ice','vaporSheet'].includes(style)?T.NormalBlending:T.AdditiveBlending});
    m.opacity=opts.alpha??1;m.userData.vfxStyle=style;materials.add(m);return m;
  };
  kit.group=(name,p=[0,0,0],parent=root)=>{const g=new T.Group();g.name=name;g.position.copy(vec(p));parent.add(g);return g;};
  kit.mesh=(name,geometry,opts={})=>{const m=new T.Mesh(geometry,kit.material(opts.style,opts));m.name=name;
    m.position.copy(vec(opts.position));if(opts.scale!==undefined){if(typeof opts.scale==='number')m.scale.setScalar(opts.scale);else m.scale.copy(vec(opts.scale));}
    (opts.parent??root).add(m);return m;};
  kit.tube=(name,points,opts={})=>{
    const curve=new T.CatmullRomCurve3(points.map(vec));const g=new T.TubeGeometry(curve,opts.segments??Math.min(48,Math.max(12,points.length*4)),opts.radius??.06,economy?5:7,false);
    return kit.mesh(name,g,{...opts,style:opts.style??'beam'});
  };
  kit.cloud=(name,p,opts={})=>{
    const count=Math.min(economy?12:24,opts.count??(economy?6:12)),r=opts.radius??.4;
    const m=new T.InstancedMesh(unitShape(economy?'lowSphere':'sphere'),kit.material(opts.style??'smoke',opts),count);
    m.name=name;m.frustumCulled=false;m.position.copy(vec(p));(opts.parent??root).add(m);
    const cells=Array.from({length:count},(_,i)=>{const a=rng()*Math.PI*2;return{x:Math.cos(a)*(i?(.15+rng()*.55):0),z:Math.sin(a)*(i?(.15+rng()*.55):0),y:rng()*.45,s:.35+rng()*.4,phase:rng()*6};});
    const dummy=new T.Object3D();const start=opts.start??.1,span=opts.span??2.3;
    const stretch=typeof opts.stretch==='number'?new T.Vector3(1,opts.stretch,1):vec(opts.stretch??[1,1,1]);
    updates.push(age=>{const u=clamp((age-start)/span),e=envelope(age,start,span);m.visible=e>.001;m.material.opacity=e*(opts.alpha??.72);if(!m.visible)return;
      for(let i=0;i<count;i++){const c=cells[i];dummy.position.set(c.x*r*(.5+u*.8),c.y*r+u*r*.7,c.z*r*(.5+u*.8));
        dummy.scale.set(c.s*r*stretch.x*(.45+e*.6+u*.25),c.s*r*stretch.y*(.5+e*.6+u*.35),c.s*r*stretch.z*(.45+e*.6+u*.25));dummy.rotation.set(.1*Math.sin(age+c.phase),age*.1+c.phase,0);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);}
      m.instanceMatrix.needsUpdate=true;});return m;
  };
  kit.particles=(name,p,opts={})=>{
    const count=Math.min(economy?64:160,opts.count??(economy?24:64)),positions=new Float32Array(count*3),seeds=new Float32Array(count),data=[];
    for(let i=0;i<count;i++){seeds[i]=rng();const a=rng()*Math.PI*2,h=rng()*2-1;data.push({x:Math.cos(a)*Math.sqrt(1-h*h),z:Math.sin(a)*Math.sqrt(1-h*h),y:h,s:.3+rng()*.7,phase:rng()*Math.PI*2});}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(positions,3));g.setAttribute('particleSeed',new T.BufferAttribute(seeds,1));
    const mat=new T.ShaderMaterial({uniforms:{age:sharedAge,opacity:{value:0},pointSize:{value:opts.size??.035},tint:{value:new T.Color(opts.color??profile.colors[0])},hot:{value:new T.Color(opts.hot??profile.colors[1])},...clipUniforms(opts.clip)},
      vertexShader:pointVertex,fragmentShader:pointFragment,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
    mat.userData.vfxStyle='particles';materials.add(mat);const m=new T.Points(g,mat);m.frustumCulled=false;m.name=name;m.position.copy(vec(p));(opts.parent??root).add(m);
    const start=opts.start??.1,span=opts.span??1.8,speed=opts.speed??.6,spread=opts.spread??.2,up=opts.up??.2,gravity=opts.gravity??0;
    updates.push(age=>{const t=clamp(age-start,0,span),u=t/span,e=envelope(age,start,span);m.visible=e>.001;mat.opacity=e;if(!m.visible)return;
      for(let i=0;i<count;i++){const d=data[i],angle=d.phase+(opts.spiral??0)*u,rr=(spread+speed*t)*d.s;
        positions[i*3]=(opts.spiral?Math.cos(angle):d.x)*rr;positions[i*3+1]=d.y*spread+up*t+d.y*speed*t*.4-gravity*t*t*.5;positions[i*3+2]=(opts.spiral?Math.sin(angle):d.z)*rr;}
      g.attributes.position.needsUpdate=true;});return m;
  };
  kit.shards=(name,p,opts={})=>{
    const count=Math.min(economy?18:40,opts.count??(economy?10:22)),m=new T.InstancedMesh(unitShape('shard'),kit.material(opts.style??'ice',opts),count);
    m.name=name;m.frustumCulled=false;m.position.copy(vec(p));(opts.parent??root).add(m);
    const data=Array.from({length:count},()=>{const a=rng()*Math.PI*2;return{x:Math.cos(a),z:Math.sin(a),y:.2+rng(),s:.5+rng(),phase:rng()*6};}),dummy=new T.Object3D();
    const start=opts.start??.6,span=opts.span??1.2,r=opts.radius??.7,size=opts.size??.06,gravity=opts.gravity??.7;
    updates.push(age=>{const t=clamp(age-start,0,span),u=t/span,e=envelope(age,start,span);m.visible=e>.001;m.material.opacity=e;if(!m.visible)return;
      for(let i=0;i<count;i++){const c=data[i];dummy.position.set(c.x*r*u,c.y*r*u-gravity*t*t*.5,c.z*r*u);dummy.rotation.set(c.phase+t*3,c.phase+t*5,t*2);dummy.scale.setScalar(size*c.s*(1-u*.7));dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);}m.instanceMatrix.needsUpdate=true;});return m;
  };
  kit.update=age=>{if(disposed||!Number.isFinite(age))return;sharedAge.value=Math.max(0,age);for(const fn of updates)fn(sharedAge.value);for(const m of materials)if(m.uniforms?.opacity)m.uniforms.opacity.value=clamp(m.opacity);root.updateMatrixWorld(true);};
  kit.dispose=()=>{
    if(disposed)return;
    disposed=true;
    const geometries=new Set();
    root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.geometry&&!shapes.has(o.geometry))geometries.add(o.geometry);
    });
    for (const entry of shapes.values()) {
      if (--entry.users === 0) {
        unitShapes.delete(entry.kind);
        geometries.add(entry.geometry);
      }
    }
    shapes.clear();
    for(const g of geometries)g.dispose();
    for(const m of materials)m.dispose();
    root.removeFromParent();
    resources.release();
  };
  return kit;
}
