import { Vector4, DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three";
import { inflateScenery } from "./city-assets.js";
import atlas from "./data/city-field.json" with { type:"json" };

export const readCityField=signal=>inflateScenery(new URL("../assets/city-field.bin",import.meta.url),atlas,signal);

// Shared by the city, the sea and its opposite bank. The city, loaded first
// and released last, is the sole owner. No screen-space history is involved.
export function bindCityField(board,bytes) {
  if(!bytes || bytes.byteLength!==atlas.raw)return;
  const texture=new DataTexture(new Uint8Array(bytes,0,1024*1024*4),1024,1024);
  texture.magFilter=LinearFilter;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  board.cityField=texture;
  board.cityDrain={texture,outlets:new Float32Array(bytes,1024*1024*4,atlas.outlets*6),impacts:{
    count:{value:0},points:{value:Array.from({length:8},()=>new Vector4())}
  }};
  // The remaining words are compact alternate index buffers. They refer
  // to exactly the same vertex attributes and stay local to this board.
  const start=1024*1024*4+atlas.outlets*24;
  board.updateVerge?.addCourts(new Int16Array(bytes,start,4*atlas.gardens));
  let cursor=start+8*atlas.gardens;
  const plants=new Map();
  for(const [key,count] of atlas.plants){
    plants.set(key,new Uint32Array(bytes,cursor,count));
    cursor+=4*count;
  }
  for(const root of board.children)root.installGroveIndices?.(plants);
  const words=new Uint16Array(bytes,cursor),stone=new Map(),streets=new Map(),tiles=[];
  for(let i=0,k=0;i<words.length;k++){
    const count=words[i++],n=words[i++],error=words[i++]/2048;
    const record={count,error,indices:words.subarray(i,i+n)};
    if(k<atlas.stone.length)stone.set(atlas.stone[k],record);
    else if(k<atlas.stone.length+atlas.streets.length)streets.set(atlas.streets[k-atlas.stone.length],record);
    else tiles.push(record);
    i+=n;
  }
  board.cityDetail={stone,streets,tiles,size:atlas.tileSize};
  board.getObjectByName("City_Quays_62")?.material.addEventListener("dispose",()=>texture.dispose());
}

export const fieldUV=`
uniform sampler2D cityField;
vec2 surveyUV(vec2 xz){return (xz+vec2(260.,165.))/1024.;}
`;

// Height and surface class are computed offline from the public exterior.
// Integrate thin or distant silhouettes with a widening footprint. Ignore
// downward rays under the waterline and skip the local texel on stone.
export const silhouettes=fieldUV+`
vec3 cityReflection(vec3 p,vec3 dir,vec3 sky,float reach,float rough,float dusk,float sun){
  if(dir.y>.89 || dir.y<-.65)return sky;
  vec2 origin=surveyUV(p.xz);
  float distanceToBank=reach>48.?1.14:1.59;
  float farWeight=1.;
  vec3 result=vec3(0.);
  for(int j=0;j<12;j++){
    float r=distanceToBank;
    vec2 uv=origin+dir.xz*(r/1024.);
    if(r>reach || any(lessThan(uv,vec2(.001))) || any(greaterThan(uv,vec2(.999))))break;
    vec2 data=textureLod(cityField,uv,clamp(log2(1.+r*.072*rough),0.,3.43)).rg;
    float top=85.*data.r-4.;
    float y=p.y+dir.y*r;
    float overlap=(top-y-.23)/(1.+r*.011);
    float weight=smoothstep(-.71,.83,overlap)*smoothstep(.043,.096,data.g);
    if(weight>.001){
      float houses=smoothstep(.31,.49,data.g);
      vec3 land=mix(vec3(.073,.081,.058),vec3(.019,.047,.028),smoothstep(.13,.25,data.g));
      vec3 masonry=mix(vec3(.184,.14,.104),vec3(.079,.044,.031),smoothstep(.49,.7,data.g));
      float roof=smoothstep(-1.31,.24,y-top);
      vec3 col=mix(land,mix(masonry,vec3(.125,.053,.027),roof),houses);
      float azimuth=dot(dir.xz,vec2(.76,.62));
      float noon=(.45+.68*sun)*(.76-.31*azimuth);
      col*=noon*mix(vec3(1.),vec3(.145,.236,.385),dusk);
      // Wet paving receives the actual apertures from the lamp field.
      // Reserve the unresolved window pattern for the sea and spun brass.
      #ifndef FVTT_CITY_GROUND
      vec2 pane=(p.xz+dir.xz*r)*.64;
      float lamps=sin(pane.x*4.7+2.12*sin(pane.y))*sin(pane.y*6.28);
      col+=vec3(.62,.251,.063)*dusk*houses*smoothstep(.45,.87,lamps)*(1.-roof);
      #endif
      result+=col*weight*farWeight;
      farWeight*=1.-weight;
      if(farWeight<.014)break;
    }
    distanceToBank=distanceToBank*1.37+.79;
  }
  return result+sky*farWeight;
}
`;

export const reliefShade=fieldUV+`
uniform vec3 surveySun;
uniform float surveyOvercast;
float valleyShadow(vec3 p,float bias){
  vec2 u=surveyUV(p.xz);
  if(any(lessThan(u,vec2(.01)))||any(greaterThan(u,vec2(.99))))return 1.;
  float shadeHit=0.;
  for(int j=0;j<5;j++){
    float d=1.44*exp2(float(j));
    float h=85.*textureLod(cityField,u+surveySun.xz*(d/1024.),.24*float(j)).r-4.;
    float occlusion=smoothstep(-.17,.92+d*.062,h-p.y-d*surveySun.y-bias);
    shadeHit=max(shadeHit,occlusion);
  }
  return 1.-shadeHit*.49*(1.-.93*surveyOvercast)*smoothstep(.03,.23,surveySun.y);
}
`;
