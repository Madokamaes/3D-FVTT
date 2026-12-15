import { Color, ShaderMaterial } from "three";
import { cloudLayers, skyHash, volumetricCloudLayers } from "./cloud-layers.js";
import { aerialScattering } from "./height-fog.js";

export const harbourSky = `
uniform sampler2D cloudMap, starAtlas;
uniform float cloudMapEnabled;
uniform float starYaw;
${volumetricCloudLayers}
${aerialScattering}
vec3 skyAerialScatter(vec3 ray){
  vec3 solar=mix(vec3(1.0,.82,.59),vec3(.085,.12,.195),night)*(1.0-.74*overcast);
  return fvttAerialScatter(horizonColor,solar,dot(ray,sunDirection),dusk,night,rainIntensity);
}
vec2 skyUV(vec3 ray) {
  return vec2(atan(ray.z,ray.x)/6.2831853+.5,asin(clamp(ray.y,0.0,1.0))/1.5707963);
}
float panoramaWeight(){
  return panoramaEnabled*(1.0-smoothstep(0.0,.5,night))*(1.0-.88*dusk);
}
vec3 panoramaRadiance(vec2 uv){
  vec3 hdr=texture2D(panorama,uv).rgb;
  if(hdrOutput>.5)return hdr*.85;
  hdr*=.6;
  return hdr/(1.0+hdr);
}
float crater(vec2 uv,vec2 center,float radius){
  float r=length(uv-center)/radius;
  float rim=(r-1.0)*3.2;
  return .055*exp(-rim*rim)-.075*exp(-r*r*1.8);
}
vec3 lunarTangent(){
  vec3 up=abs(sunDirection.y)>.9999?vec3(0,0,1):vec3(0,1,0);
  return normalize(cross(up,sunDirection));
}
vec3 lunarSurface(vec3 ray,float radius){
  vec3 side=lunarTangent();
  vec2 uv=vec2(dot(ray,side),dot(ray,cross(sunDirection,side)))/radius;
  float depth=sqrt(max(0.0,1.0-dot(uv,uv)));
  float phase=smoothstep(-.22,.94,dot(vec3(uv,depth),normalize(vec3(-.34,.22,.91))));
  float maria=smoothstep(.24,.76,cloudNoise(uv*2.7+3.1).x+.18*(cloudNoise(uv*6.0).x-.5));
  float terrain=1.0-.32*maria+.05*(cloudNoise(uv*10.5).x-.5);
  terrain+=crater(uv,vec2(.31,.35),.24)+crater(uv,vec2(-.33,-.31),.17)+crater(uv,vec2(.50,-.23),.12);
  vec2 mistUv=uv*.9+cloudMotion.xy*.012;
  float veilNoise=.5+.5*(cloudNoise(mistUv*2.4+vec2(7.3,2.1)).x-.5);
  float lit=clamp(terrain*(.36+.64*phase),.22,.98);
  float limbHaze=smoothstep(0.0,1.0,1.0-depth);
  vec3 surfaceCol=mix(vec3(.78,.85,.96),vec3(.96,.98,1.0),phase)*lit;
  vec3 mistTint=vec3(.72,.83,1.0)*(.60+.24*veilNoise);
  return mix(surfaceCol,mistTint,clamp(.26+.44*limbHaze,0.0,.76));
}
vec3 solarSurface(float distanceToCenter,float radius){
  float limb=smoothstep(.18,1.0,distanceToCenter/radius);
  vec3 core=mix(vec3(4.2,3.0,1.6),vec3(4.2,2.25,.92),dusk);
  vec3 edge=mix(vec3(2.3,1.1,.30),vec3(2.4,.60,.14),dusk);
  return mix(core,edge,limb);
}
vec3 celestialGlow(float facing){
  vec3 gold=mix(vec3(1.0,.64,.24),vec3(1.0,.34,.12),dusk);
  vec3 solar=gold*(pow(facing,10.0)*.36+pow(facing,56.0)*.72);
  vec3 lunar=vec3(.30,.40,.60)*(pow(facing,9.0)*.20+pow(facing,36.0)*.34);
  return mix(solar,lunar,night)*(1.0-.85*overcast);
}
vec3 lunarAtmosphereVeil(vec3 ray,float moonRadius,float cloudCover){
  if(night<=0.0)return vec3(0.0);
  float dist=length(ray-sunDirection);
  float rNorm=dist/max(moonRadius,.004);
  if(rNorm>18.0)return vec3(0.0);
  vec3 side=lunarTangent();
  vec2 local=vec2(dot(ray,side),dot(ray,cross(sunDirection,side)))/max(moonRadius,.004);
  float mistWisp=.78+.34*cloudNoise(local*.32+cloudMotion.xy*.018+vec2(4.1,9.7)).x;
  float innerVeil=exp(-pow(rNorm/1.62,1.45))*mix(.24,.44,smoothstep(.15,1.15,rNorm));
  float aureole=exp(-rNorm*.45)*.24*mistWisp;
  float ringDistance=(rNorm-3.85)/1.45;
  float ring=exp(-ringDistance*ringDistance)*.058*mistWisp;
  vec3 innerCol=vec3(.80,.88,1.0)*innerVeil;
  vec3 auraCol=vec3(.54,.68,.92)*aureole;
  vec3 ringCol=mix(vec3(.50,.65,.90),vec3(.74,.76,.88),smoothstep(3.1,4.6,rNorm))*ring;
  float hazeBoost=mix(1.0,1.24,clamp(cloudCover,0.0,1.0));
  return (innerCol+auraCol+ringCol)*night*(1.0-.72*overcast)*hazeBoost;
}
vec3 celestialDisk(vec3 color,vec3 ray,float sunRadius,float moonRadius,float visibility){
  float dist=length(ray-sunDirection);
  float edge=clamp(fwidth(dist),.00015,.005);
  float sunDisk=1.0-smoothstep(sunRadius-edge,sunRadius+edge,dist);
  float moonSoft=max(edge*3.0,moonRadius*.24);
  float moonDisk=1.0-smoothstep(moonRadius-moonSoft,moonRadius+moonSoft*.9,dist);
  float solar=sunDisk*(1.0-night),lunar=moonDisk*night;
  vec3 surface=solarSurface(dist,sunRadius)*solar;
  if(lunar>0.0)surface+=lunarSurface(ray,moonRadius)*lunar;
  return color*(1.0-(solar+lunar*.84)*visibility)+surface*visibility;
}
float skyClouds(inout vec3 color,vec3 origin,vec3 ray,bool reflection,float photo,float threshold,vec2 screenUv){
  float transmission=1.0;
  if(cloudMapEnabled>.5 && !reflection){
    vec4 cloudSample=texture2D(cloudMap,screenUv);
    color=color*(1.0-cloudSample.a)+cloudSample.rgb;
    transmission=1.0-cloudSample.a;
  }else{
    transmission=compositeClouds(color,origin,ray,reflection,photo,threshold);
  }
  return transmission;
}
vec3 harbourRadiance(vec3 ray,bool reflection,vec3 worldOrigin,vec2 screenUv,vec3 starRay){
  float alt=ray.y, facing=max(dot(ray,sunDirection),0.0);
  float clearDay=(1.0-night)*(1.0-overcast);
  vec3 color=mix(horizonColor,zenithColor,smoothstep(-.025,mix(.84,.62,clearDay),alt));
  // Longer paths through the low atmosphere carry warm light toward the
  // setting sun. The antisolar horizon stays cooler, including on the sea.
  float twilight=dusk*(1.0-.77*overcast)*(1.0-night);
  float belt=exp(-abs(alt-.068)*6.2);
  float azimuth=clamp(dot(ray.xz,sunDirection.xz),-1.0,1.0);
  color=mix(color,vec3(.20,.155,.235),twilight*belt*(.47-.42*azimuth));
  color+=twilight*belt*vec3(.57,.166,.025)*pow(max(azimuth,0.0),4.0);
  float photo=panoramaWeight();
  if(photo>0.0){
    vec2 uv=skyUV(ray); uv.y=uv.y*.5+.5;
    color=mix(color,panoramaRadiance(uv),photo*smoothstep(-.025,.12,alt));
  }
  #ifdef FVTT_ROUGH_SEA
    // The water shader integrates the disc over the normal footprint.
    // Only its broad atmospheric glow belongs in the reflected sky.
    color+=celestialGlow(facing)*(1.-overcast);
  #else
    color+=celestialGlow(facing);
  #endif
  if(starVisibility>0.0 && starRay.y>.015){
    vec2 uv=skyUV(starRay)+vec2(starYaw,0.0);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
    float filterWidth=reflection?.72:1.0;
    vec3 encoded=textureGrad(starAtlas,uv,dx*filterWidth,dy*filterWidth).rgb;
    // Measure contrast over ~0.35 degrees, well inside the lunar disc.
    // Match angular size across atlas resolutions and yaw, including reflections.
    float level=log2(max(1.,float(textureSize(starAtlas,0).x)/1024.));
    vec3 haze=textureLod(starAtlas,uv,level).rgb;
    vec3 excess=max(vec3(0.),encoded-haze*1.04-.009);
    // A tilted great circle follows the atlas yaw. Lane noise is sampled in
    // direction space so neither the azimuth seam nor the pole can stretch it.
    vec2 around=vec2(cos(uv.x*6.2831853),sin(uv.x*6.2831853))*length(starRay.xz);
    float latitude=dot(vec3(around,starRay.y),vec3(-.7071,.5,.5));
    vec2 field=vec2(dot(around,vec2(.577,.816)),starRay.y);
    float plume=cloudNoise(field*11.0+3.7).x;
    float lane=latitude+.069*(plume-.5);
    float band=exp(-17.*lane*lane)*(.47+.53*plume);
    float dustLane=1.-.81*exp(-460.*lane*lane);
    // The baked field can contain saturated, disc-shaped nebulae. Use only
    // its local stellar peaks and derive extended dust from the sky direction.
    float yarn=cloudNoise(field*42.+vec2(.97,2.13)).x;
    float mist=(.36+.64*plume)*(.72+.56*yarn);
    vec3 tint=mix(vec3(.068,.092,.17),vec3(.15,.087,.073),smoothstep(.51,.89,plume)*.72);
    vec3 diffuse=vec3(.013,.019,.033)*mist+tint*band*dustLane*(.22+.38*mist);
    // Both curves bound the brightest channel without bleaching the hue.
    // Even a saturated seed has a diffuse ceiling of .12, with at most
    // another .48 reserved for isolated peaks above the local field.
    float peak=max(diffuse.r,max(diffuse.g,diffuse.b));
    vec3 stars=diffuse*inversesqrt(1.+peak*peak/(.12*.12));
    vec3 cores=excess*excess*18.0;
    if(reflection) cores+=excess*.16;
    float core=max(cores.r,max(cores.g,cores.b));
    // Very small compressed stars often retain just one strong colour channel.
    stars+=mix(cores,vec3(core),.63)*inversesqrt(1.+core*core/(.48*.48));
    float moonWash=1.0-.96*pow(facing,24.0);
    float airMass=1.0/max(.045,starRay.y+.032)-.969;
    vec3 extinction=exp(-vec3(.069,.096,.153)*airMass);
    color+=stars*extinction*starVisibility*smoothstep(.015,.13,starRay.y)*moonWash*(1.0-.93*overcast);
  }
  float moonRadius=.026*moonScale;
  #ifndef FVTT_ROUGH_SEA
    color=celestialDisk(color,ray,.044*sunScale,moonRadius,1.0-.82*overcast);
  #endif
  float threshold=mix(.55+.06*clearDay+.092*night,.35,overcast);
  float transmission=skyClouds(color,worldOrigin,ray,reflection,photo,threshold,screenUv);
  #ifndef FVTT_ROUGH_SEA
    color+=lunarAtmosphereVeil(ray,moonRadius,1.0-transmission)*mix(.14,1.0,transmission);
    if(reflection){
      float distanceToDisk=length(ray-sunDirection);
      float lobe=exp(-distanceToDisk*distanceToDisk/mix(.011,.0055,night));
      vec3 glint=mix(vec3(1.6,1.19,.73),vec3(.62,.74,.98),night);
      color+=glint*lobe*transmission*(.9-.83*overcast)*mix(1.0,1.16,hdrOutput);
    }
  #endif
  return color;
}
vec3 harbourRadiance(vec3 ray,bool reflection,vec3 worldOrigin,vec2 screenUv){
  return harbourRadiance(ray,reflection,worldOrigin,screenUv,ray);
}`;

// All length scales are in board cells. Suppress wavelengths smaller than a
// fragment's world footprint before they reach the specular response.
export const seaFragment = `
varying vec3 point, pigment;
uniform vec3 sunDirection,horizonColor,zenithColor,cloudLight,cloudShade;
uniform float night,overcast,starVisibility,cloudDetail,harbourLight,panoramaEnabled,wavePhase;
uniform float hdrOutput,sunScale,moonScale,dusk;
uniform float volumetricClouds,rainIntensity,storminess,lightningFlash;
uniform vec3 lightningDirection;
uniform vec4 cloudMotion;
uniform sampler2D panorama;
#include <fog_pars_fragment>
${skyHash}
${cloudLayers}
${harbourSky}
vec2 slope(vec2 p,vec2 k,float phase,float height,vec2 footprint){
  float fade=1.0-smoothstep(.75,2.9,dot(abs(k),footprint));
  return k*(cos(dot(p,k)+phase)*height*fade);
}
void main(){
  vec2 p=point.xz;
  vec2 footprint=fwidth(p);
  float gust=sin(dot(p,vec2(.065,.043))+wavePhase*2.0);
  vec2 wind=vec2(cloudNoise(p*.053+vec2(3,15)).x,cloudNoise(p*.082+vec2(17,1)).x)-.5;
  vec2 warpedPoint=p+wind*5.4;
  vec2 grad=slope(warpedPoint,vec2(.64,.23),wavePhase*11.0,.071,footprint);
  grad+=slope(warpedPoint,vec2(-.38,.92),-wavePhase*14.0+gust,.056,footprint);
  grad+=slope(warpedPoint,vec2(1.9,.73),wavePhase*22.0+gust,.023,footprint);
  if(cloudDetail>.5){
    grad+=slope(warpedPoint,vec2(3.42,-2.36),-wavePhase*31.0+gust,.010,footprint);
    grad+=slope(warpedPoint,vec2(5.89,2.24),wavePhase*39.0,.004,footprint);
  }
  grad*=(.89+.52*wind.y)*mix(1.0,.73,night);
  vec3 normal=normalize(vec3(-grad.x,1.0,-grad.y));
  vec3 view=normalize(cameraPosition-point);
  vec3 reflected=reflect(-view,normal);
  reflected.y=max(.004,reflected.y);
  vec3 sky=harbourRadiance(normalize(reflected),true,point,vec2(0));
  float grazing=1.0-clamp(dot(normal,view),0.0,1.0);
  float fresnel=.035+.965*pow(grazing,5.0);
  vec3 body=pigment*mix(vec3(.34,.52,.58),vec3(.045,.066,.115),night);
  body*=1.0+.15*gust;
  float reflectance=mix(.09,.26,night)+mix(.91,.74,night)*fresnel;
  vec3 col=mix(body,sky,reflectance);
  #ifdef USE_FOG
    float haze=smoothstep(fogNear,fogFar*2.9,length(cameraPosition-point));
    col=mix(col,horizonColor,haze*.78);
  #endif
  gl_FragColor=vec4(col,1.0);
  // fvtt_height_fog_fragment
  if(hdrOutput<.5){
    #include <colorspace_fragment>
  }
}`;

export function makeHarbourWater(uniforms) {
  return new ShaderMaterial({name:"Strait", vertexColors:true, toneMapped:false, fog:true,
    uniforms:{cloudMap:{value:null},cloudMapEnabled:{value:0},...uniforms,fogColor:{value:new Color()},fogNear:{value:0},fogFar:{value:1}},
    vertexShader:`varying vec3 point,pigment;
    void main(){point=(modelMatrix*vec4(position,1.0)).xyz;pigment=color.rgb;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:seaFragment });
}
