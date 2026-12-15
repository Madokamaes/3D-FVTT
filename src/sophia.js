import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";
import { daylight } from "./sophia-light.js";
import interior from "./data/sophia.json" with { type:"json" };
import landmarks from "./data/city-landmarks.json" with { type:"json" };

const splitHall = "249ff2bbd7a1446cab65c7ed7955f43a93e4d0f9f3122765d7c4d8116f77e818";

export function isTwoStoreyHall(d) {
  return d?.packageId==="sophia-nave" && d.cellCm===152.4 && d.sha256===interior.sha256;
}

export function isSanctuary(d) {
  return [interior.sha256,splitHall,"05a3133e548f2c1c666e1e6fa96ce9d6ed6720dd847846ddc37feb5023a0028b"].includes(d?.sha256) && d.cellCm===152.4 &&
    (d.packageId==="sophia-gallery" || d.packageId==="sophia-nave");
}

// Local illumination only. Emission is applied before the normal visibility
// mask. No new light sources, native vision samples or documents are involved.
const bounce = `
float sophiaShade(vec3 p) {
  float x=abs(p.x-32.);
  float z=abs(p.z-38.);
  float outer=min(28.-x,36.-abs(p.z-40.));
  float y=p.y>=8.9?p.y-9.:p.y;
  float a=length(vec2(x-14.,min(abs(z-14.),abs(z-22.))));
  float b=length(vec2(x-21.,min(abs(z-7.),abs(z-22.))));
  float col=length(vec2(x-14.,min(z,abs(z-7.))));
  float nearBase=min(outer,min(min(a,b)-.86,col-.57));
  float contact=mix(.36,1.,smoothstep(0.,2.8,nearBase+abs(y)*.64));
  float side=mix(1.,.49,smoothstep(12.,19.,x));
  return contact*mix(side,1.,smoothstep(7.,21.,p.y));
}
vec3 sophiaBounce(vec3 p) {
  vec2 room=abs(p.xz-vec2(32.,40.));
  float wall=min(28.-room.x,36.-room.y);
  float along=(wall==28.-room.x ? p.z : p.x);
  float cell=mod(along-.42*wall,4.)-2.;
  float level=p.y>8.9 ? 9. : 0.;
  float height=p.y-level;
  vec3 glow=vec3(.075,.058,.047);
  if (wall>=0. && wall<13. && height<8.) {
    float falloff=exp(-.23*wall)*(.28+.72*exp(-cell*cell*1.8));
    vec3 hue=.48+.38*cos(vec3(0.,2.,4.)+along*2.65+wall*1.26);
    glow+=hue*falloff*(1.-smoothstep(1.,5.,height))*.79;
  }
  vec2 rings=vec2(room.x,abs(p.z-38.));
  vec2 outer=rings-vec2(0.,14.);
  float pool=1./(1.+.016*dot(rings,rings))+.61/(1.+.038*dot(outer,outer));
  glow+=vec3(.36,.175,.041)*pool*(1.-smoothstep(5.,14.,p.y));
  glow+=vec3(.19,.119,.055)*smoothstep(13.,27.,p.y);
  return glow;
}
// Daylight through the high drum. Soften mullion shadows with distance, keep
// the side aisles blue, and use the real positions of all three lamp hoops.
vec3 clerestory(vec3 p,vec3 n,vec3 v,vec3 albedo,float rough,float metal) {
  #ifdef HALL_VOLUME
  vec3 sun=normalize(hallSun.xyz);
  #else
  vec3 sun=normalize(vec3(-.68,1.,-.31));
  #endif
  vec2 landing=p.xz+sun.xz/sun.y*(26.-p.y);
  vec2 offset=landing-vec2(32.,38.);
  float centre=1.-smoothstep(10.,16.,abs(p.x-32.));
  float opening=smoothstep(13.,20.,p.z)*(1.-smoothstep(54.,62.,p.z));
  float bars=.59+.41*smoothstep(-.85,.22,cos(landing.y*2.14-landing.x*.84));
  float shaft=exp(-.007*dot(offset,offset))*bars*centre*opening;
  float high=smoothstep(18.,28.,p.y);
  float side=abs(p.x-32.);
  float reveal=exp(-.64*abs(side-14.))*exp(-1.3*abs(p.y-8.17));
  vec3 light=vec3(.118,.154,.224)*(.58+.42*n.y)*(.38+.57*centre+high);
  light+=sophiaBounce(p)*vec3(.38,.41,.49);
  #ifdef HALL_VOLUME
  float night=hallClimate.z;
  float flame=1.+.024*sin(2.8*hallClimate.w)+.014*sin(4.7*hallClimate.w);
  light*=mix(vec3(.19,.29,.56),vec3(.87,.86,.83),hallClimate.x);
  shaft*=.37*hallSun.w;
  #endif
  light+=vec3(3.46,2.41,1.39)*shaft*(max(dot(n,sun),0.)+.072);
  vec3 sheen=vec3(2.8,2.17,1.6)*shaft*pow(max(0.,dot(n,normalize(v+sun))),mix(63.,9.,rough));
  for(int j=0;j<3;j++) {
    vec3 hub=vec3(32.,j==1?6.95:6.26,24.+14.*float(j));
    vec3 dir=vec3(p.x-hub.x,.0,p.z-hub.z);
    vec3 ray=hub+normalize(dir+vec3(.001))*(j==1?6.45:3.32)-p;
    vec3 warm=vec3(1.08,.427,.097)/(1.+dot(ray,ray)*.145);
    #ifdef HALL_VOLUME
    warm*=flame*(.94+.38*night);
    #endif
    vec3 l=normalize(ray+vec3(.0001));
    light+=warm*(.22+max(.0,dot(n,l)));
    sheen+=warm*pow(max(0.,dot(n,normalize(l+v))),mix(42.,7.,rough));
  }
  vec3 niche=p-vec3(34.,5.,11.);
  light+=vec3(1.34,.87,.42)/(1.+.089*dot(niche,niche));
  vec3 brass=mix(vec3(.034),albedo,metal)*(1.-rough*.84);
  vec3 radiance=light*albedo+sheen*brass;
  #ifdef HALL_VOLUME
  radiance+=hallBounce(p,n,v,albedo,rough,metal);
  #endif
  return (1.-.44*reveal)*radiance;
}`;

export function bindSanctuary(source,descriptor,hallLight=null) {
  if(!isSanctuary(descriptor))return null;
  const upper=descriptor.packageId==="sophia-gallery";
  const layers=[], materials=new Set();
  source.traverse(o=>{
    if(!o.isMesh)return;
    const name=o.name.split("_")[1];
    if(name!=="Floor")layers.push([o,name]);
    materials.add(o.material);
  });
  for(const material of materials) {
    const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
    const enhanced=descriptor.sha256===interior.sha256 || descriptor.sha256===splitHall;
    const stairLamps=descriptor.revision===landmarks.sophiaRevision && isTwoStoreyHall(descriptor);
    // disposeObject collects direct material textures into one shared set.
    if(hallLight)material.hallField=hallLight.uniforms.hallField.value;
    const glass=!!hallLight && material.name.startsWith("Sophia glass");
    material.customProgramCacheKey=()=>key+"/sophia/"+upper+"/"+enhanced+"/"+!!hallLight+"/"+glass+"/"+stairLamps;
    material.onBeforeCompile=function(shader,renderer){
      previous.call(this,shader,renderer);
      ensureSharedWorldPos(shader);
      if(hallLight)Object.assign(shader.uniforms,hallLight.uniforms);
      const volume=hallLight?"#define HALL_VOLUME\n"+daylight:"";
      shader.fragmentShader=volume+bounce+"\n"+shader.fragmentShader.replace("#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         vec3 inHall=fvttSharedWorldPos+vec3(0.,${upper?"9.":"0."},0.);
         ${enhanced?`
         float contact=sophiaShade(inHall);
         ${glass?"totalEmissiveRadiance*=mix(vec3(.12,.26,.58),vec3(1.),hallClimate.x);":""}
         #ifdef USE_AOMAP
           float above=inHall.y>=8.9 ? inHall.y-9. : inHall.y;
           contact*=mix(texture2D(aoMap,vAoMapUv).r,1.,smoothstep(.1,2.,above));
         #endif
         totalEmissiveRadiance+=clerestory(inHall,inverseTransformDirection(normal,viewMatrix),
             normalize(cameraPosition-fvttSharedWorldPos),diffuseColor.rgb,roughnessFactor,metalnessFactor)*contact;
         ${stairLamps&&!glass?`
         if(inHall.z>60.&&abs(inHall.x-32.)>17.){
           // Each turn is a separate landing with four oil lights per run.
           // Keep their reflected light on the correct side of the slab.
           float dx=inHall.x-(inHall.x<32.?9.:55.);
           float side=dx>0.?1.:-1.;
           float run=clamp(3.-side*(inHall.z-71.),0.,6.);
           float height=(side>0.?4.5:0.)+.75*run;
           vec3 strip=vec3(abs(dx)-1.828,inHall.y-height-1.224,mod(run+.625,1.5)-.75);
           float lamp=.67/(1.+dot(strip,strip)*1.26)*smoothstep(65.,68.1,inHall.z);
           vec3 turn=vec3(abs(dx)-1.476,inHall.y-6.,inHall.z-75.34);
           lamp+=1.039/(1.+dot(turn,turn));
           float level=inHall.y<7.5?0.:9.;
           vec3 foot=vec3(abs(dx-(level<1.?-1.:1.))-.876,inHall.y-level-1.269,inHall.z-67.62);
           lamp+=1.734/(1.+dot(foot,foot));
           totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.23,.73,.323)*lamp;
         }`:""}
         diffuseColor.rgb*=.145*contact;`:`
         diffuseColor.rgb*=sophiaShade(inHall);
         totalEmissiveRadiance+=diffuseColor.rgb*sophiaBounce(inHall);`}`);
    };
  }
  // Only the old split scenes need a cutaway. Orbiting above a new
  // gallery rail must never disable a wall, drum, arch or pendant.
  if(isTwoStoreyHall(descriptor))return null;
  // Keep the nave below the balustrade. Do not draw the upper slab above a
  // ground-floor token when the camera is outside the building or overhead.
  return (_,camera)=>{
    const cut=!camera || camera.y>7.6 || camera.x<4.3 || camera.z<4.3 || camera.x>59.7 || camera.z>75.7;
    for(const [object,layer] of layers) object.visible=!cut || (upper && layer!=="Crown" && layer!=="Pendant");
  };
}

// The camera and pivot live in board cells. Shorten the orbit along its
// original ray instead of pinning the eye to the wall while zooming out.
// At mezzanine height the ray may cross only through the open nave.
function clamp(n, a, b) { return Math.min(b, Math.max(a,n)); }
const nave=[18.65,45.35,16.65,59.35],westWell=[7.2,10.8,68.24,75.14],eastWell=[53.2,56.8,68.24,75.14];
function opening(x,z,stairs) {
  const box=stairs && z>68 ? (x<32?westWell:eastWell) : nave;
  return x>box[0] && x<box[1] && z>box[2] && z<box[3] ? box : null;
}
function limit(p, d, a, b) { return d>0 ? (b-p)/d : d<0 ? (a-p)/d : Infinity; }

// Temporary orbit compression belongs to the rendered frame. Restore the
// requested orbit before the next follow/zoom calculation, unless the user
// has already moved the camera.
const stairOrbit=new WeakMap();
export function restoreHallOrbit(camera,controls){
  const old=stairOrbit.get(camera);
  if(!old)return;
  stairOrbit.delete(camera);
  if(old.eye.distanceToSquared(camera.position)<1e-8&&old.pivot.distanceToSquared(controls.target)<1e-8){
    camera.position.copy(old.requested);
    camera.lookAt(controls.target);
  }
}
export function containHallCamera(camera, controls, descriptor, followingStairs=false) {
  const stairs=isTwoStoreyHall(descriptor);
  const p=controls.target, eye=camera.position;
  const x=eye.x-p.x, y=eye.y-p.y, z=eye.z-p.z;
  p.x=clamp(p.x,6,58);
  p.z=clamp(p.z,9.7,stairs&&opening(p.x,73,true)?74.76:73.8);
  p.y=clamp(p.y,.45,15.55);
  if(!opening(p.x,p.z,stairs) && p.y>7.54 && p.y<9.61) p.y=p.y<8.39 ? 7.54 : 9.61;
  let t=Math.min(1,limit(p.x,x,4.84,59.16),limit(p.z,z,7.61,74.98),limit(p.y,y,.31,16.94));
  // The galleries end at 8.39 and resume at 9.02. Leave room for the
  // near plane and the balustrade. A ray must stay inside a single opening.
  const from=y===0 ? (p.y<8.04 || p.y>9.38 ? Infinity : 0) : Math.max(0,((y>0?8.04:9.38)-p.y)/y);
  const to=y===0 ? t : Math.min(t,((y>0?9.38:8.04)-p.y)/y);
  if(from<=to) {
    const a=p.x+x*from,b=p.z+z*from;
    const box=opening(a,b,stairs);
    if(!box) t=from;
    else {
      const hit=from+Math.min(limit(a,x,box[0],box[1]),limit(b,z,box[2],box[3]));
      if(hit<=to)t=hit;
    }
  }
  const well=followingStairs&&stairs&&p.z>68&&opening(p.x,p.z,true);
  const radius=Math.hypot(x,y,z);
  if(well&&t<1&&y>=0&&radius>0){
    const requested=eye.clone();
    // When a landing or the edge of the upper slab would push the camera
    // inside the character, lift the eye within the real shaft. Keep yaw.
    const safe=Math.min(radius,3.2);
    if(radius*t<safe){
      const horizontal=Math.min(t,limit(p.x,x,well[0],well[1]),limit(p.z,z,well[2],well[3]));
      const lift=Math.sqrt(Math.max(0,safe*safe-horizontal*horizontal*(x*x+z*z)));
      eye.set(p.x+x*horizontal,Math.min(16.94,p.y+lift),p.z+z*horizontal);
    }else eye.set(p.x+x*t,p.y+y*t,p.z+z*t);
    stairOrbit.set(camera,{requested,eye:eye.clone(),pivot:p.clone()});
  }else eye.set(p.x+x*t,Math.max(.31,p.y+y*t),p.z+z*t);
  camera.lookAt(p);
}
