import { waterFunctions, waterMotion, waterSurfaces } from "./city-water.js";
import { createFlightWake, waterWake } from "./flight-wake.js";
import { palaceProbe } from "./city-bounce.js";
import * as THREE from "three";
import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";

// The procedural horizon remains the fallback when local reflections are
// unavailable. Nothing here samples the live scene or the frame buffer.
const common = `
uniform float wTime, wDusk, wStrike, wAtlas;
uniform vec2 wSluices;
uniform vec4 wSun;
varying vec2 wUV;
varying vec3 wCut;
float band(float d,float w) {
  float aa=max(.0007,min(.05,fwidth(d)*.62));
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
float grain(vec2 p){
  vec3 s=fract(p.xyx*vec3(.1031,.11369,.13787));
  s+=dot(s,s.yzx+19.19);
  return fract((s.x+s.y)*s.z);
}
float ripple(vec2 p){
  vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+1.),f.x),f.y);
}
float mote(vec2 uv){
  vec2 p=fract(uv)-.5;
  float h=grain(floor(uv));
  return smoothstep(.84,.99,h)*exp(-dot(p,p)*122.)*(.61+.39*sin(49.*h+1.7*wTime));
}
vec3 beyond(vec3 d){
  float a=atan(d.z,d.x), y=d.y;
  vec2 p=vec2(a*2.54648,y*4.);
  float cloud=ripple(p+vec2(wTime*.021,0.))+.45*ripple(3.1*p);
  float sun=pow(max(0.,dot(d,wSun.xyz)),55.)*wSun.w;
  vec3 sky=mix(vec3(.86,.55,.32),vec3(.009,.089,.256),smoothstep(.0,.58,y))
    *(.62+.59*cloud)*mix(vec3(1.),vec3(.25,.29,.47),wDusk);
  sky+=vec3(1.8,.92,.29)*sun+vec3(.91,1.26,1.86)*mote(p*9.)*wDusk;
  float s=fract(p.x)-.5, b=grain(vec2(floor(p.x),2.));
  float roof=.04+.13*b+.096*sqrt(max(0.,1.-s*s*6.));
  if(abs(s)>.43)roof=.203+.13*b-abs(abs(s)-.465)*4.5;
  float wall=1.-smoothstep(roof-.007,roof+.007,y);
  vec2 lights=fract(p*vec2(8.,13.))-.5;
  vec3 city=vec3(.006,.015,.042)*(.64+b)+vec3(.31,.141,.041)*step(.43,grain(floor(p*vec2(8.,13.))))*
    (1.-smoothstep(.13,.25,length(lights*vec2(1.2,.58))))*smoothstep(-.23,-.13,y);
  return mix(sky,mix(vec3(.027,.072,.105)*(.26+cloud),city,smoothstep(-.39,-.17,y)),wall);
}
const vec3 amber=vec3(1.,.501,.104);
const vec3 pearl=vec3(.48,1.08,1.48);
`;
const surfaces = {
  Mercury:`
  vec2 q=wUV-.5;
  vec2 v=abs(q);
  float rim=max(v.x,v.y);
  vec3 n=normalize(N+.083*vec3(q.x,q.y,q.y)+.09*smoothstep(.416,.485,rim)*vec3(q.x,q.y,-q.x));
  vec3 dir=reflect(-V,n);
  vec3 scene=beyond(dir);
  #ifdef COURT_PROBES
    vec4 court=courtSample(P,dir,.32+rim*.85,wDusk,wSun.w);
    scene=scene*(1.-.9*court.a)+court.rgb*vec3(.43,.54,.68);
  #endif
  float wave=sin(.57*P.y+.21*P.x+.19*P.z-wTime*.51+3.*dir.x);
  float spec=pow(max(0.,wave),34.);
  vec3 c=mix(scene*vec3(.73,.95,1.1),scene.bgr,.14+.16*wave);
  float orbit=sin(3.7*P.y+2.4*P.x-1.32*P.z);
  c*=vec3(.68,.78,.82)*(.77+.23*orbit);
  c+=vec3(.003,.009,.028)+spec*(.052+.36*rim)*vec3(.94,.8,.52);
  vec2 petal=q*vec2(1.,.86);
  float angle=atan(petal.y,petal.x);
  float lobe=length(petal)-.256-.081*cos(angle*4.);
  float filigree=band(lobe,.004)+band(length(petal)-.109,.003);
  c+=amber*filigree*(.089+.32*spec)+pearl*mote((q+dir.xy*.21)*21.)*.48;
  float scroll=band(rim-.419,.005)+band(rim-.46,.009)+band(v.x+v.y-.777,.007)*step(.32,rim);
  float star=pow(max(0.,1.-abs(v.x-v.y)*34.),3.)*smoothstep(.35,.49,rim);
  c=mix(c,amber*(.26+spec*1.7),clamp(scroll*.87+star,0.,1.));
  return vec4(c,1.);`,
  Mirage:`
  // A second court hangs upside-down inside the lens. Three layers move
  // independently with the observer, a pearl moon passes behind the spires.
  float r=length(wUV), a=atan(wUV.y,wUV.x);
  vec2 p=wUV-.22*V.xy;
  float vapor=ripple(p*4.2+vec2(wTime*.052,0.))+.4*ripple(p*11.2-wTime*.071);
  float wisp=exp(-abs(.34-p.y-.27*sin(p.x*3.+wTime*.31)-vapor*.18)*6.);
  vec3 c=mix(vec3(.006,.007,.048),vec3(.025,.084,.294),vapor);
  c+=vec3(.36,.134,.49)*wisp+vec3(.16,.57,.78)*exp(-abs(p.y-.19)*7.);
  c+=pearl*(mote(p*36.)+.61*mote(p*58.));
  float moon=length(p-vec2(.32*sin(wTime*.19),.11));
  c+=amber*exp(-moon*5.)+vec3(2.,1.56,.96)*(1.-smoothstep(.23,.24,moon));
  for(int i=0;i<3;i++){
    float layer=float(i);
    float scale=7.+3.*layer;
    float u=(p.x+.065*V.x*layer)*scale+layer*7.;
    float k=grain(vec2(floor(u),layer+.12));
    float x=fract(u)-.5;
    float y=(i==0?1.:-1.)*(p.y+.044*layer*V.y);
    float roof=.48+.107*layer-.38*k-.101*sqrt(max(0.,1.-4.*x*x));
    if(k>.53)roof-=.19*exp(-27.*abs(x));
    if(abs(x)>.348)roof-=.14*exp(-31.*abs(abs(x)-.421));
    float city=smoothstep(roof-.006,roof+.006,y);
    vec2 bay=vec2(u*4.,(y-roof*.06)*scale*2.);
    vec2 v=abs(fract(bay)-.5);
    float lamps=step(.53,grain(floor(bay)))*step(v.x,.143)*step(v.y,.31);
    vec3 wall=vec3(.009,.018,.069)*(.63+k)+amber*(.61*lamps+.28*exp(-85.*abs(y-roof)));
    c=mix(c,wall,city);
  }
  float leaves=band(r-.858-.05*cos(a*16.+wTime*.19),.007);
  float rim=leaves+band(r-.936,.014)+band(r-.752,.005);
  vec3 dir=reflect(-V,N);
  vec3 glass=beyond(dir);
  #ifdef COURT_PROBES
    vec4 court=courtSample(P,dir,1.35,wDusk,wSun.w);
    glass=glass*(1.-court.a)+court.rgb;
  #endif
  c+=amber*rim*(.82+.47*sin(6.*a+wTime))+.22*glass;
  return vec4(c,1.);`,
  Vitreous:`
  // Lead cames run over the continuous masonry, interrupted at the mullions.
  vec2 z=vec2(abs(P.x-157.)>26.?P.x:P.z,P.y);
  vec2 p=z*vec2(2.74,2.31);
  vec2 d=vec2(p.x+p.y,p.x-p.y);
  vec2 cell=fract(d)-.5;
  float seam=1.-smoothstep(.392,.489,max(abs(cell.x),abs(cell.y)));
  float noise=grain(floor(d));
  float line=sin(z.y*2.46+cos(z.x*5.));
  vec3 tint=mix(vec3(.011,.077,.36),vec3(.034,.42,.49),noise);
  if(line>.32)tint=mix(vec3(.46,.024,.048),vec3(1.36,.63,.131),noise*noise);
  float bloom=.61+.39*sin(P.y*1.44+sin(P.x+P.z)+.41*wTime);
  vec3 c=(.64+.72*wDusk)*(.61+.49*bloom)*tint*seam;
  float sun=pow(max(0.,cos(5.81*z.x+2.39*z.y+wTime*.53)),27.);
  return vec4(c+sun*amber*.26+.083*beyond(reflect(-V,N)),1.);`,
  Sapphire:`
  // Two dispersed internal paths, a dark pavilion and a moving caustic.
  vec3 g=wCut;
  vec3 inward=refract(-V,N,.637);
  vec3 q=g+inward*(.96+.12*sin(wTime*.58));
  vec3 R=reflect(-V,N);
  vec3 bevel=normalize(sign(q+.0001)*floor(abs(q)*3.+.71)+.0001);
  vec3 ray=reflect(inward,bevel);
  float fres=pow(1.-clamp(dot(V,N),0.,1.),3.);
  float caustic=sin(9.*q.x+6.*q.y+wTime)+cos(7.*q.z-5.*q.x-wTime*.76);
  float knot=pow(1.-abs(caustic)*.48,12.);
  float fire=.5+.5*sin(6.*ray.x+4.*ray.y+3.*g.z+.49*wTime);
  vec3 dispersion=.52+.48*cos(vec3(.3,2.,4.6)+6.*ray.z+.82*wTime);
  vec3 c=mix(vec3(.004,.002,.038),vec3(.009,.23,.49),pow(fire,3.));
  c+=beyond(R)*(.086+.78*fres)+beyond(ray)*dispersion*.39;
  float core=length(g+dot(-g,inward)*inward);
  c+=vec3(.043,.82,1.47)*exp(-24.*core*core)+vec3(.18,.48,1.02)*knot;
  c*=.47+.46*smoothstep(-.5,.55,ray.y);
  c+=vec3(.116,.024,.39)*pow(max(0.,ray.z),4.)
      +vec3(.043,.67,.78)*pow(max(0.,dot(R,normalize(vec3(-.57,.34,.71)))),8.);
  c+=vec3(1.9,1.57,1.3)*mote((g+inward*.65).xy*17.);
  if(P.y>8. && distance(P.xz,vec2(157.,215.))<28.)
    c+=wAtlas*vec3(.32,.85,1.56)*(.24+.49*knot+pow(fire,4.));
  c+=vec3(.54,.97,1.6)*band(min(wUV.x,1.-wUV.x),.008)*.39;
  return vec4(c,1.);`,
  ...waterSurfaces,
  Dial:`
  vec2 p=wUV;
  float a=atan(p.y,p.x),r=length(p);
  float enamel=.26+.74*ripple(p*14.+wTime*.06);
  vec3 c=vec3(.007,.021,.081)*enamel+.13*beyond(reflect(-V,N));
  float gilt=band(r-.97,.016)+band(r-.739,.008)+band(r-.683,.009);
  float hour=cos(a*12.);
  gilt+=band(sin(30.*a),.112)*smoothstep(.847,.88,r);
  gilt+=smoothstep(.92,.99,hour)*smoothstep(.681,.757,r);
  for(int i=0;i<3;i++){
    float t=2.0944*float(i)+.56;
    vec2 m=p-.345*vec2(cos(t),sin(t));
    float h=atan(m.y,m.x), d=length(m);
    float phase=h*16.+wTime*(i==1?-1.3:1.3);
    gilt+=band(d-.229-.024*smoothstep(-.3,.3,cos(phase)),.024)+band(d-.11,.015)
        +band(d-.141,.073)*band(sin(phase*.25),.154);
  }
  c+=gilt*amber*(.48+.42*enamel+1.06*wStrike)+mote(p*22.)*pearl;
  for(int i=0;i<2;i++){
    float t=i==0?1.1-.217*wTime:2.52-.217*wTime/12.;
    t+=atan(cos(t),sin(t))*wStrike;
    vec2 v=vec2(cos(t),sin(t));
    float along=dot(p,v);
    float hand=band(dot(p,vec2(-v.y,v.x)),.032-.022*r)*step(-.14,along)*step(along,i==0?.83:.52);
    c=mix(c,vec3(2.6,1.71,.52),hand);
  }
  return vec4(c+amber*band(r,.079),1.);`,
  Escapement:`
  float g=grain(floor(wUV*vec2(46.,24.)));
  vec3 c=beyond(reflect(-V,N))*(.89+.23*g)+vec3(.12,.075,.028);
  float fluting=band(wUV.y-.5,.074)+band(wUV.y-.26,.023)+band(wUV.y-.74,.023);
  float sweep=pow(max(0.,cos(wUV.x*37.699-wTime*1.3)),11.);
  return vec4(amber*c*1.9+fluting*amber*(.62+1.9*sweep),1.);`,
  Eclipse:`
  float r=length(wUV), a=atan(wUV.y,wUV.x);
  float swirl=a+4.*r-.23*wTime;
  vec2 q=vec2(cos(swirl),sin(swirl))*r;
  float gas=ripple(q*5.8)+.45*ripple(q*17.-wTime*.41)+.17*ripple(q*57.);
  float edge=1.-smoothstep(.86,1.,r);
  float ray=pow(max(0.,cos(16.*a+.86*wTime)),42.);
  float orbit=.62+.047*sin(5.*a-.51*wTime);
  vec3 c=vec3(.068,.024,.182)*gas+vec3(.19,.26,.68)*gas*gas;
  c+=amber*(band(r-orbit,.009)*2.+.14*ray+band(r-.71,.004));
  c+=pearl*mote(wUV*37.+.1*wTime);
  float eclipse=.33+.036*sin(wTime*.6);
  c=mix(vec3(.008,.009,.041),c,smoothstep(eclipse-.02,eclipse+.04,r));
  c+=vec3(2.2,.99,.26)*exp(-abs(r-eclipse)*32.)*(.58+gas);
  return vec4(c,edge*.94);`,
  Rose:`
  float r=length(wUV),a=atan(wUV.y,wUV.x);
  float turn=.072*wTime;
  float bloom=cos(a*8.-turn);
  float leaf=cos(16.*a+turn*.65);
  float t=.49+.231*bloom;
  float petal=band(r-t,.013)+band(r-.53-.202*leaf,.007);
  float lace=band(r-.86,.006)+band(r-.806,.004)+band(r-.19,.013)+band(r-.912,.009);
  lace+=band(r-.862-.052*sin(40.*a+turn),.006);
  float flame=pow(max(0.,cos(a*8.+turn)),12.);
  float vein=band(r-.18-.68*flame,.006);
  float tessera=.61+.39*grain(floor(wUV*128.));
  vec3 glass=mix(vec3(.029,.19,.92),vec3(.89,.031,.026),smoothstep(-.14,.12,bloom*leaf));
  float shine=.5+.5*sin(a*5.+wTime+.74*r);
  vec3 c=glass*(.36+.67*shine)*tessera+amber*(petal+lace+vein)*1.86;
  c+=vec3(2.2,1.28,.32)*exp(-39.*r*r)+pearl*mote(wUV*29.);
  float window=smoothstep(.2,.38,r)*(1.-smoothstep(.66,.8,r));
  float strength=P.y>20.?.79:P.y>1.?.28:.37;
  return vec4(c,strength*(1.-smoothstep(.92,1.,r))*clamp(.18+.86*(petal+lace+vein)+.55*window+.6*exp(-11.*r*r),0.,1.));`,
  Sunbeam:`
  float incidence=dot(wCut.xz,wSun.xz);
  if(incidence<.08 || wSun.w<.001)discard;
  vec2 balcony=abs(P.xz-vec2(32.,38.)+wSun.xz*max(0.,9.-P.y));
  if(P.y<8.9 && (balcony.x>13.4 || balcony.y>21.4))discard;
  float l=wUV.y;
  float pane=floor(atan(wCut.z,wCut.x)*6.36619772);
  float line=ripple(vec2(13.*wUV.x+pane*41.,l*1.7-wTime*.093));
  float g=pow(max(0.,1.-wUV.x*wUV.x),2.7)*smoothstep(.01,.47,l)*(1.-smoothstep(.91,1.,l));
  vec3 spectrum=mix(vec3(.51,.71,1.1),vec3(1.26,.76,.33),.5+.5*cos(pane*1.71+4.035));
  float dust=.76+.24*ripple(.68*P.xz+vec2(.05*wTime,.79*P.y));
  return vec4(spectrum,g*dust*(.032+.067*line)*smoothstep(.08,.48,incidence)*wSun.w);`
};

export function optics(material, name, time, dusk) {
  const body=surfaces[name];
  const liquid = ["Stream","Runoff","Basin"].includes(name);
  material.name=name;
  const local=()=>!!dusk.views && (name==="Mercury" || name==="Mirage");
  material.customProgramCacheKey=()=>"wonder-optics/"+name+(local()?"/court":"");
  material.onBeforeCompile=shader=>{
    ensureSharedWorldPos(shader);
    if (liquid) Object.assign(shader.uniforms,dusk.flightWake ?? createFlightWake());
    shader.uniforms.wTime=time;
    shader.uniforms.wDusk=dusk;
    shader.uniforms.wSluices=dusk.sluices ?? {value:new THREE.Vector2()};
    shader.uniforms.wStrike=dusk.strike ?? {value:0};
    shader.uniforms.wAtlas=dusk.atlas ?? {value:0};
    shader.uniforms.wSun=dusk.sun ?? {value:new THREE.Vector4(-.61,.57,.55,1.)};
    shader.vertexShader="varying vec2 wUV; varying vec3 wCut; uniform float wTime; uniform vec2 wSluices;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nwUV=uv;wCut=normal;{"+(waterMotion[name]??"")+"}");
    if(local()){
      shader.uniforms.courtViews={value:dusk.views};
      shader.uniforms.courtAccess=dusk.access;
    }
    shader.fragmentShader=common+(local()?"#define COURT_PROBES\n"+palaceProbe:"")+(waterSurfaces[name]?waterFunctions:"")+(liquid ? waterWake : "")+`
      vec4 surfaceLight(vec3 P,vec3 V,vec3 N${liquid ? ",vec3 wake" : ""}) {${body}}
      `+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 wp=fvttSharedWorldPos;
      vec3 faceN=normalize(cross(dFdx(wp),dFdy(wp)));
      ${liquid ? `vec3 flightWave=uFlightCount>0 ? fvttWaterWake(wp) : vec3(0.);
      vec4 finishW=surfaceLight(wp,normalize(cameraPosition-wp),faceN,flightWave);
      finishW.rgb=mix(finishW.rgb,mix(vec3(.65,.87,.86),vec3(.079,.15,.23),wDusk),
        flightWave.z*(.61+.34*ripple(wp.xz*8.+wTime)));` :
        "vec4 finishW=surfaceLight(wp,normalize(cameraPosition-wp),faceN);"}
      outgoingLight=finishW.rgb;
      diffuseColor.a*=clamp(finishW.a,0.,1.);
      #include <opaque_fragment>`);
  };
  return material;
}

// One indexed surface per material / pivot. The normal channel carries the
// object-space coordinate inside each independent cut stone, or fall weight.
export class Surface {
  p=[];uv=[];local=[];indices=[];
  constructor(name,dusk,blend="solid") {
    this.name=name;this.dusk=dusk;this.blend=blend;
  }
  grid(cols,rows,at) {
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++) {
      const [p,uv,local]=at(i/cols,j/rows,i,j);
      const k=this.p.length/3;
      this.p.push(...p);this.uv.push(...uv);this.local.push(...(local??[0,0,0]));
      if(i&&j)this.indices.push(k-cols-2,k-cols-1,k,k-cols-2,k,k-1);
    }
  }
  mesh(time) {
    const g=new THREE.BufferGeometry();
    for(const [key,array,n] of [["position",this.p,3],["uv",this.uv,2],["normal",this.local,3]]) {
      g.setAttribute(key,new THREE.Float32BufferAttribute(array,n));
    }
    g.setIndex(this.indices);
    const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:this.blend!=="solid",
      blending:this.blend==="light"?THREE.AdditiveBlending:THREE.NormalBlending,
      depthWrite:this.blend==="solid",forceSinglePass:true,fog:false});
    return new THREE.Mesh(g,optics(mat,this.name,time,this.dusk));
  }
}
