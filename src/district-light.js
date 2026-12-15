import { Vector4 } from "three";
import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";

// Coordinates are board cells, after the GLB metre transform and instancing.
// Only authored surfaces participate. No scene capture, token or depth sampling.
export const lighting = `
uniform float districtTime, districtNight, districtDetail;
uniform vec4 districtSun;

vec3 crystalBounce(vec3 delta, vec3 n, vec3 eye, vec3 base, float rough, float metal) {
  float d2=dot(delta,delta);
  vec3 l=delta*inversesqrt(.001+d2);
  float diffuse=.13+.87*max(0.,dot(n,l));
  vec3 h=normalize(l+eye+vec3(.00001));
  float spec=pow(max(0.,dot(n,h)),mix(94.,9.,rough));
  vec3 reflectance=mix(vec3(.045),base,metal);
  return (diffuse*base*(1.-metal)+spec*reflectance*(2.8-2.*rough))/(1.+.23*d2);
}

vec3 academyLight(vec3 p, vec3 n, vec3 eye, vec3 base, float rough, float metal){
  vec3 d=p-vec3(157.,7.,225.);
  float tail=1.-smoothstep(16.,23.,length(d));
  vec3 core=crystalBounce(vec3(0.,7.11,0.)-d,n,eye,base,rough,metal);
  // Six smaller sapphires. The north and south piers have no crystals.
  vec2 a=abs(d.xz);
  vec2 side=step(vec2(0.),d.xz)*2.-1.;
  vec3 lamp=vec3(15.*side.x,4.26,0.)-d;
  vec3 diagonal=vec3(10.6066*side.x,4.26,10.6066*side.y)-d;
  vec3 piers=crystalBounce(lamp,n,eye,base,rough,metal)*(1.-smoothstep(20.,78.,dot(lamp,lamp)));
  piers+=crystalBounce(diagonal,n,eye,base,rough,metal)*(1.-smoothstep(20.,78.,dot(diagonal,diagonal)));
  float pulse=.94+.06*sin(1.58*districtTime);
  float halo=exp(-.55*abs(length(a)-15.))*exp(-.95*abs(d.y));
  return vec3(.073,.63,1.18)*tail*(.48+.86*districtNight)*
    (pulse*(2.87*core+1.36*piers)+.16*halo*base);
}

// Fold two wave fronts across the waterline. Moving the projected coordinates
// up the walls prevents a single vertical streak on the sides of the piers.
float poolLace(vec2 p,float t){
  vec2 q=p+.39*sin(p.yx*1.52+vec2(t,-t*.81))+.19*cos(p.yx*2.3-t*.4);
  float v=sin(q.x+q.y*.61)+cos(q.y-q.x*.48)+.49*sin(2.02*q.y+q.x+.5*t);
  return pow(max(0.,1.-abs(v)*.69),10.);
}

vec3 poolLight(vec3 p, vec3 n, vec3 base, float footprint){
  vec3 d=p-vec3(263.015,2.536,371.74);
  float h=max(0.,d.y);
  vec2 edge=vec2(11.38,14.86)-abs(d.xz-vec2(-.015,11.26));
  float reach=smoothstep(-.32,.62,min(edge.x,edge.y))*smoothstep(-.36,.02,d.y)
              *(1.-smoothstep(4.8,6.7,h));
  float facing=clamp(.62-.65*n.y,.035,1.);
  vec2 impact=vec2(abs(d.x)-5.41,d.z-2.74);
  float spray=exp(-.12*dot(impact,impact));
  float shimmer=0.;
  if(districtDetail>0. && footprint<.42 && reach>0.){
    float t=districtTime;
    vec2 s=d.xz+vec2(.56,-.41)*h-.29*h*districtSun.xz*districtSun.w;
    float rings=sin(9.4*length(impact)-5.6*t)*spray;
    float slow=sin(1.11*s.x+.62*s.y-.33*t);
    shimmer=poolLace(2.56*s+slow+.23*rings,t*.91);
    if(districtDetail>1.)shimmer+=.49*poolLace(4.72*s+vec2(t*.6,0.),-t*.75);
    shimmer*=(1.-smoothstep(.035,.42,footprint))*(.54+.75*districtSun.w+.36*spray);
  }
  float bounce=(.13+.105*spray+.081*districtNight+1.07*shimmer)*exp(-.22*h);
  return base*vec3(.145,.73,1.04)*bounce*reach*facing;
}
`;

// The atlas reserves separate UV intervals for clear glass, lamps and
// painted enamel. Seed each pane by its fixed socket, never by gl_InstanceID.
const fenestration = `
vec3 streetLight(vec2 coord, float seed, float dusk, float time) {
  if (coord.y<.5 || coord.x<.5 || coord.x>=.75) return vec3(0.);
  float night=smoothstep(.26,.92,dusk);
  if (coord.x>.716)
    return vec3(1.,.432,.105)*(.09+night*(1.42+.048*sin(4.53*time+seed*19.)));
  if (coord.x>.615 || seed<.29) return vec3(0.);
  return mix(vec3(.89,.306,.071),vec3(1.,.644,.239),seed)*night*(.28+.59*seed);
}
`;

function decorate(shader,uniforms,baked,street) {
  ensureSharedWorldPos(shader);
  Object.assign(shader.uniforms,uniforms);
  if(street){
    shader.vertexShader="varying vec3 streetPane;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
        streetPane=vec3(uv,0.);
        #ifdef USE_INSTANCING
          streetPane.z=fract(dot(instanceMatrix[3].xyz,vec3(.1371,.3179,.7423)));
        #endif`);
    shader.fragmentShader="uniform float streetLamps; varying vec3 streetPane;\n"+fenestration+shader.fragmentShader;
  }
  if(baked){
    // All loggia instances rotate around Y. Bent sky elevation is invariant
    // under those rotations. Account for their non-uniform height scaling.
    shader.vertexShader="attribute vec4 _skylight; varying vec2 carvedSky;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`#include <begin_vertex>
      vec3 bent=_skylight.xyz*2.-1.;
      #ifdef USE_INSTANCING
        bent=mat3(instanceMatrix)*bent;
      #endif
      carvedSky=vec2(normalize(bent).y,_skylight.a);`);
    shader.fragmentShader="varying vec2 carvedSky;\n"+shader.fragmentShader.replace(
      "#include <aomap_fragment>",`#include <aomap_fragment>
      float accessSky=.31+.69*carvedSky.y;
      vec3 castTint=mix(vec3(1.07,.97,.87),vec3(.88,.98,1.08),.5+.5*carvedSky.x);
      reflectedLight.indirectDiffuse*=accessSky*castTint;
      reflectedLight.indirectSpecular*=mix(.58,1.,carvedSky.y);`);
  }
  shader.fragmentShader=lighting+shader.fragmentShader.replace("#include <emissivemap_fragment>",`
    #include <emissivemap_fragment>
    {
      vec3 p=fvttSharedWorldPos;
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      float footprint=length(fwidth(p));
      bool wet=abs(p.x-263.)<11.8 && abs(p.z-383.)<15.3 && p.y>2.17 && p.y<9.3;
      bool court=abs(p.x-157.)<23. && abs(p.z-225.)<23.;
      if(wet){
        float line=1.-smoothstep(2.54,3.59,p.y+.073*sin(5.*p.x+3.*p.z));
        diffuseColor.rgb*=1.-.32*line;
        roughnessFactor=mix(roughnessFactor,min(.27,roughnessFactor),.79*line);
      }
      #ifdef FVTT_BOARD_VISION
        bool lit=${street?"":"(wet || court) && "}fvttSeenAt(p.xz).r>=.5;
      #else
        bool lit=true;
      #endif
      if(lit && districtDetail>=0.){
        vec3 glow=vec3(0.);
        ${street?"glow+=streetLight(streetPane.xy,streetPane.z,streetLamps,districtTime);":""}
        if(wet)glow=poolLight(p,n,diffuseColor.rgb,footprint);
        if(court)
          glow=academyLight(p,n,normalize(cameraPosition-p),diffuseColor.rgb,roughnessFactor,metalnessFactor);
        totalEmissiveRadiance+=glow${baked?"*(.44+.56*carvedSky.y)":""};
      }
    }`);
}

export function bindDistrictLight(board,time,sky) {
  const bindings=new MaterialBindings();
  const sun=sky.sun={value:new Vector4(-.61,.57,.55,1)};
  const detail=sky.detail={value:-1};
  const uniforms={streetLamps:sky.lamps??sky,districtTime:time,districtNight:sky,districtDetail:detail,districtSun:sun};
  board.traverse(mesh=>{
    if(!mesh.isMesh || !mesh.material?.isMeshStandardMaterial || mesh.material.transparent)return;
    if(!/^(City_(Cistern|Meridian|Orbit225|Aqueduct|Occident|Orient|Buttress|Tracery)|Loggia_|Street_)/.test(mesh.name))return;
    const baked=!!mesh.geometry.attributes._skylight;
    const street=mesh.name.startsWith("Street_");
    bindings.add(mesh.material,"district-light/"+baked+"/"+street,shader=>decorate(shader,uniforms,baked,street));
  });
  return (quality,allowed,climate)=>{
    detail.value=!allowed?-1:quality==="economy"?0:quality==="high"?2:1;
    const dir=climate?.sunDirection;
    const power=(1-.85*(climate?.overcast??0))*(1-(climate?.night??sky.value));
    if(dir) sun.value.set(dir[0],dir[1],dir[2],power);
    else sun.value.set(-.61,.57,.55,power);
  };
}
