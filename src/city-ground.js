import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, ShaderChunk } from "three";
import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";

// All masks are fixed in board metres. Use the original survey at the seam
// and continue it into the new field without repeating the camp itself.
const field = `
float fieldNoise(vec2 p) {
  vec2 i=floor(p);
  vec2 a=fract(p); a=a*a*(3.-2.*a);
  // Integer lattice corners agree across cells even far from the origin.
  // Adding the corner offset after a floating point dot product left seams.
  const uint X=1597334677u, Y=3812015801u;
  uvec2 ij=uvec2(ivec2(i));
  uvec4 k=uvec4(ij.x*X+ij.y*Y)+uvec4(0u,X,Y,1114383182u);
  k=(k^(k>>16u))*2246822519u;
  k=(k^(k>>13u))*3266489917u;
  vec4 b=vec4(k^(k>>16u))*(1./4294967296.);
  return mix(mix(b.x,b.y,a.x),mix(b.z,b.w,a.x),a.y);
}
vec4 orchardWeights(vec3 world,out float tint) {
  vec2 p=(world.xz-vec2(152.,584.))*1.524;
  float moss=fieldNoise(.107*p)+.45*fieldNoise(.28*p);
  float grit=fieldNoise(.86*p);
  float noise=.4*sin(p.x*.7+p.y*.44)+.22*sin(p.x*1.88-p.y*.93)+.12*sin(p.y*3.4+p.x*1.58);
  float apron=smoothstep(547.,568.,world.z+noise*2.);
#ifdef CITY_EARTH
  float fine=fieldNoise(p*3.7);
  float grain=fieldNoise(p*1.78);
  float deviation=.27*sin(p.y*.28)+.18*sin(p.y*.09)+.14*(grit-.5);
  float crown=clamp(.19*(world.z-614.),0.,4.)+.16*max(0.,world.z-635.);
  float th=world.z-632.;
  float caravan=mix(172.+crown,175.5433+.24*th+7.2*sin(.037*th),smoothstep(633.,679.,world.z));
  float path=min(min(abs(world.x-91.),abs(world.x-260.))+max(0.,world.z-649.)*.13,abs(world.x-caravan))*1.524;
  float track=abs(path+deviation);
  float road=apron*(1.-smoothstep(1.62,3.44,track+noise*.71+.53*(grain-.5)));
  float carts=1.-smoothstep(.055,.29,abs(track-.85+.05*noise));
  float along=min(abs(world.z-584.),abs(world.z-614.));
  float footing=apron*(1.-smoothstep(.7,2.78,abs(along-1.75)+.48*noise));
  float turf=smoothstep(.51,1.31,moss+.28*noise+.41*(grit-.5)+.21*(grain-.5));
  float garden=smoothstep(.27,.83,fieldNoise(p*.048)+.18*noise+.28*(grain-.5));
  float green=turf*mix(.14+.81*garden,.82,apron)*(1.-.6*footing);
  float litter=smoothstep(.35,.93,fieldNoise(p*.37)+.22*noise+.42*(grain-.5));
  vec4 w=vec4(green,(1.-green)*(1.-litter),(1.-green)*litter,0.);
  float mud=clamp(.48+.31*grit+.14*noise+.3*carts,0.,1.);
  w=mix(w,vec4(0.,1.-mud,0.,mud),road);
  tint=(.78+.19*moss+.16*grit+.22*(grain-.5)+.24*(fine-.5))*(1.-.26*footing);
  tint*=1.+road*(.13-.48*carts*(.47+.53*grain));
  tint*=mix(1.07,.91,apron);
#else
  float inside=smoothstep(-4.,.6,p.y)*(1.-smoothstep(45.5,49.,p.y));
  float gate=min(abs(world.x-91.),abs(world.x-260.))*1.524;
  float path=min(gate,abs(p.x-35.88-.16*(p.y-73.152)));
  float along=min(abs(p.y),abs(p.y-45.72));
  float wall=abs(along-2.48);
  float road=apron*(1.-smoothstep(2.45,4.24,path+noise*1.21+.54*(grit-.5)));
  float carts=1.-smoothstep(.07,.29,abs(path-1.04-.18*noise));
  float wear=smoothstep(.31,.88,grit+.29*noise);
  float footing=(1.-smoothstep(.12,2.45,wall+.48*noise))*apron;
  float turf=smoothstep(.33,1.05,moss+.29*noise+.13*grit-.24*inside);
  turf*=1.-.27*footing;
  float verge=apron*(1.-road);
  float green=turf*(verge+(1.-apron)*.135);
  float compacted=(1.-green)*clamp(.41+.18*sin(p.x*.18+p.y*.21)+.14*noise,.09,.81);
  float lane=road*(1.-smoothstep(.8,6.6,along));
  float waterfront=(1.-smoothstep(11.,22.,min(abs(world.x-31.),abs(world.x-372.))))*
    (1.-smoothstep(43.,60.,abs(world.z-351.)));
  float district=(1.-apron)*(.12+.17*grit-.067*noise+.2*waterfront);
  float setts=clamp(lane+district,0.,1.);
  vec4 w=vec4(green,1.-green-compacted,compacted,0.);
  w=mix(w,vec4(.0,.92,.08,0.),road);
  w=mix(w,vec4(.0,.0,0.,1.),setts);
  tint=((.76+.24*moss+.15*grit)*(.83+.24*fieldNoise(p*.4)+.12*(fieldNoise(p*3.1)-.5)))*(1.-.22*footing)*(1.-.21*carts*road*wear);
  tint*=mix(.81,1.,apron);
  #endif
  #ifdef CITY_EARTH
  if(world.y>.06 && world.z>556.){
  #else
  if(world.y>.06){
  #endif
    w=mix(vec4(.1,.18,.72,0.),vec4(.94,.0,.06,0.),smoothstep(.16,.99,moss+.34*noise));
    tint*=.81+.17*grit;
  }
  return w;
}
vec4 fieldLayer(sampler2D atlas,vec2 p,vec2 tile,float metres) {
  vec2 q=p/metres;
  vec2 uv=.5*tile+vec2(.0078125)+fract(q)*.484375;
  return textureGrad(atlas,uv,dFdx(q)*.484375,dFdy(q)*.484375);
}
vec4 fieldSample(sampler2D atlas,vec3 wp,vec4 w){
  vec2 p=(wp.xz-vec2(152.,584.))*1.524;
  #ifdef CITY_EARTH
  p*=1.25;
  #endif
  return fieldLayer(atlas,p,vec2(0,0),4.1)*w.x+fieldLayer(atlas,p,vec2(1,0),3.9)*w.y+
         fieldLayer(atlas,p,vec2(0,1),4.6)*w.z+fieldLayer(atlas,p,vec2(1,1),2.5)*w.w;
}
vec3 surveySeam(sampler2D survey,vec3 c,vec3 world){
  vec2 q=world.xz-vec2(172.,594.);
  vec2 halfSize=vec2(36.,38.);
  vec2 d=abs(q)-halfSize;
  float edge=max(d.x,d.y);
  vec2 uv=.5+.5*(q-2.*sign(q)*max(vec2(0.),d))/halfSize;
  float fade=smoothstep(.02,5.7,edge);
  #ifdef CITY_EARTH
  fade=max(fade,smoothstep(611.8,614.,world.z));
  #endif
  vec3 old=texture2D(survey,clamp(uv,vec2(.001),vec2(.999))).rgb;
  return mix(old,c,max(fade,step(.06,world.y)));
}
`;

// Only the authored soil uses this channel. Falloff describes the area
// beneath each trunk where ground cover gives way to humus and leaf litter.
// Directional shade is still evaluated separately by the shadow passes.
function rootLitter(orchard) {
  const density=3,w=400*density,h=672*density;
  const fall=new Uint8Array(w*h);
  for(const [x,z,,radius,,kind] of orchard){
    const u=x*density,v=z*density,r=(kind===3?.8:1.4)*Math.min(1.63,.56+.44*radius)*density;
    for(let j=Math.max(0,Math.floor(v-r));j<Math.min(v+r,h);j++)
      for(let i=Math.max(0,Math.floor(u-r));i<Math.min(u+r,w);i++){
        const rim=1.-((i+.5-u)**2+(j+.5-v)**2)/(r*r);
        if(rim>0)fall[j*w+i]=Math.max(fall[j*w+i],Math.round(255*rim*rim));
      }
  }
  const map=new DataTexture(fall,w,h,RedFormat);
  map.generateMipmaps=true;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

export function bindCityGround(material, survey, earth=false, orchard) {
  if (!survey || !material.map) return;
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  const roots=earth && orchard?.length ? rootLitter(orchard):null;
  if(roots)material.addEventListener("dispose",()=>roots.dispose());
  if(earth) {
    for(const tex of [material.map,material.normalMap,material.roughnessMap]) {
      if(tex)tex.anisotropy=Math.max(4,tex.anisotropy);
    }
    material.defines={...material.defines,CITY_EARTH:1};
  }
  material.customProgramCacheKey=()=>key+(roots?"/tree-beds":"")+(earth?"/field-earth":"/field-1");
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    ensureSharedWorldPos(shader);
    shader.uniforms.citySurvey={value:survey};
    if(roots)shader.uniforms.orchardRoots={value:roots};
    let fs=shader.fragmentShader.replace("#include <map_fragment>",`
      float fieldTint;
      vec4 fieldWeights=orchardWeights(fvttSharedWorldPos,fieldTint);
      ${roots?`
      float bed=texture2D(orchardRoots,fvttSharedWorldPos.xz/vec2(400.,672.)).r;
      float leaves=bed*(.49+.64*fieldNoise(fvttSharedWorldPos.xz*3.6));
      fieldWeights=mix(fieldWeights,vec4(.12,.14,.74,0.),.81*leaves);
      fieldTint*=1.-.275*bed-.18*leaves;`:""}
      vec3 land=fieldSample(map,fvttSharedWorldPos,fieldWeights).rgb*fieldTint;
      diffuseColor.rgb*=surveySeam(citySurvey,land,fvttSharedWorldPos);`);
    for(const [chunk,texture] of [["normal_fragment_maps","normalMap"],["roughnessmap_fragment","roughnessMap"]]){
      const uv=texture[0].toUpperCase()+texture.slice(1);
      const body=ShaderChunk[chunk].replaceAll("texture2D( "+texture+", v"+uv+"Uv )",
        "fieldSample("+texture+",fvttSharedWorldPos,fieldWeights)");
      fs=fs.replace("#include <"+chunk+">",body);
    }
    shader.fragmentShader=(roots?"uniform sampler2D orchardRoots;\n":"")+"uniform sampler2D citySurvey;\n"+field+fs;
  };
}

// Carry the same surveyed tiling and wheel tracks beyond the board edge.
// The atlas is owned by the board. This uniform never allocates another copy.
export const woodlandShade=`
uniform vec3 woodSun;
// Approximate only the soft shadow of off-board vegetation. On the playable
// board the shadow cascade still captures nearby branches individually.
float woodlandShadow(sampler2D contacts,vec2 p){
  vec2 uv=(p+vec2(672.,384.))/1536.;
  vec2 stepSun=woodSun.xz*(1./(1536.*max(.34,woodSun.y)));
  float shade=texture2D(contacts,uv+stepSun*1.09).r;
  shade=max(shade,texture2D(contacts,uv+stepSun*2.46).r*.87);
  shade=max(shade,texture2D(contacts,uv+stepSun*3.83).r*.66);
  return shade*.89;
}
`;

// The same world-space wheel tracks, weeds, grass atlas and winding
// shoulders are sampled on both sides of the southern mesh boundary.
export const countryRoad="#define CITY_EARTH\n"+field+`
uniform sampler2D apronAtlas;
vec3 carriageWay(vec3 p,out float lane){
  float tone;
  vec4 layers=orchardWeights(vec3(p.x,0.,p.z),tone);
  vec3 earth=fieldSample(apronAtlas,p,layers).rgb*tone;
  float z=p.z-632.;
  float strip=abs(p.x-(175.5433+.24*z+7.2*sin(.037*z)));
  float wild=fieldNoise(p.xz*.089)+.28*(fieldNoise(p.xz*.36)-.5);
  float roots=fieldNoise(p.xz*1.7)+.56*fieldNoise(p.xz*4.32)-.78;
  wild=clamp(wild+.31*roots,0.,1.);
  lane=1.-smoothstep(1.22,2.57,strip+.49*wild);
  float pasture=smoothstep(650.,681.,p.z)*(1.-lane);
  vec3 green=fieldLayer(apronAtlas,p.xz*1.56,vec2(0.),4.1).rgb;
  float tuftPatch=fieldNoise(p.xz*.61+.56*wild);
  vec3 straw=mix(vec3(.169,.131,.047),vec3(.034,.085,.017),smoothstep(.23,.76,wild+.38*(tuftPatch-.5)));
  vec3 grass=straw*clamp(.43+dot(green,vec3(3.,4.2,1.4)),.37,2.21);
  float edge=(1.-smoothstep(0.,.69,abs(strip-2.72)))*wild;
  float verge=1.-smoothstep(0.,1.41,abs(strip-2.61));
  float ravel=smoothstep(.21,.58,roots+.18*verge)*verge;
  earth*=1.+.19*roots;
  grass*=.74+.53*tuftPatch+.58*roots;
  vec3 sward=mix(earth,grass*(1.-.52*edge),pasture*(.58+.32*wild));
  return mix(sward,vec3(.289,.227,.137),ravel*.39);
}
`;

export function blendFields(material,atlas,contact,sky) {
  if(!atlas)return;
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.defines={...material.defines,CITY_APPROACH:1};
  material.customProgramCacheKey=()=>key+"/approach";
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    ensureSharedWorldPos(shader);
    shader.uniforms.apronAtlas={value:atlas};
    shader.uniforms.apronContact={value:contact};
    shader.uniforms.woodSun=sky.sunDirection;
    shader.fragmentShader=woodlandShade+"uniform sampler2D apronContact;\n"+countryRoad+shader.fragmentShader.replace(
      "#include <color_fragment>",`#include <color_fragment>
      vec3 apronP=fvttSharedWorldPos;
      if(apronP.z>640.){
        float lane;
        vec3 earth=carriageWay(apronP,lane);
        float shade=texture2D(apronContact,(apronP.xz+vec2(672.,384.))/1536.).r;
        shade=max(shade,woodlandShadow(apronContact,apronP.xz));
        float enter=smoothstep(640.,651.,apronP.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,earth*(1.-.74*shade),enter);
      }`);
  };
}
