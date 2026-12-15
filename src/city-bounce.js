import { BufferAttribute, DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";
import field from "./data/city-bounce.json" with {type:"json"};

export { field as bounceAsset };

export async function unpackBounce(buffer) {
  if (!buffer || !globalThis.DecompressionStream) return null;
  try {
    const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    const data=new Uint8Array(await new Response(stream).arrayBuffer());
    return data.length===field.raw ? data : null;
  } catch { return null; }
}

// The layers store premultiplied linear colour and coverage. Mips integrate
// the skyline across rough specular lobes without bleeding between courts.
export const palaceProbe=`
uniform highp sampler2DArray courtViews;
uniform float courtAccess;
vec4 courtRay(vec3 p,vec3 d,vec3 centre,float layer,float lod) {
  // Approximate a finite enclosure for parallax, retaining the distant roofline.
  vec3 offset=p-centre;
  vec3 q=normalize(d+clamp(offset,vec3(-17.),vec3(17.))*.027);
  vec2 uv=vec2(atan(q.z,q.x)*.15915494,asin(clamp(q.y,-1.,1.))*.31830989)+.5;
  return textureLod(courtViews,vec3(uv,layer),lod);
}
vec4 courtSample(vec3 p,vec3 d,float lod,float night,float power) {
  vec4 field=vec4(0.);
  if(courtAccess<.5)return field;
  float high=smoothstep(16.,30.,p.y);
  float gate=smoothstep(123.,145.,p.z);
  float east=smoothstep(231.,253.,p.x);
  vec4 weights=vec4((1.-east)*(1.-gate),east*(1.-gate),gate,0.)*(1.-high);
  weights.w=high;
  ${field.anchors.map((a,i)=>`if(weights[${i}]>.001)field+=weights[${i}]*courtRay(p,d,vec3(${a.join(",")}),${i}.,lod);`).join("\n  ")}
  field.rgb*=mix(vec3(.61,.71,.91)+vec3(.49,.37,.18)*power,vec3(.21,.27,.49),night);
  return field;
}
`;

export const streetField=`
uniform sampler2D laneLight;
uniform vec3 silkLamps[12];
vec3 silkLight(vec3 p,vec3 normal,vec3 base,float night){
  if(night<.25 || abs(p.x-118.)>17. || abs(p.z-500.)>8. || p.y>5.)return vec3(0.);
  float sum=0.;
  for(int i=0;i<12;i++){
    vec3 d=silkLamps[i]-p;
    float r2=dot(d,d);
    float falloff=max(0.,1.-r2*.0625);
    float face=max(0.,dot(normal,d)*inversesqrt(.001+r2));
    sum+=falloff*falloff*(.19+.81*face)/(1.+.47*r2);
  }
  return base*vec3(2.54,1.055,.251)*sum*smoothstep(.25,.89,night);
}
vec3 laneExposure(vec3 p) {
  vec4 data=texture2D(laneLight,p.xz/vec2(400.,672.));
  float height=p.y-data.g*15.9375;
  float contact=data.r*(1.-smoothstep(.04,1.13,abs(height)));
  float cover=data.a*(1.-smoothstep(-2.,1.8,p.y-data.b*21.25));
  return vec3(contact,cover,max(0.,height));
}
`;

// One uniform table for paving, stalls and actors. The scene may be
// missing the extra kit; leave the sources well out of range in that case.
export function silkSources(streetArt) {
  const rows=streetArt?.getObjectByName("Kit_Festoon")?.userData.sites ?? [];
  const lamps=new Float32Array(36).fill(-100);
  let i=0;
  for(const [x,y,z,yaw,w,h,d] of rows.slice(0,4)){
    for(const t of [1/6,.5,5/6]){
      const sag=Math.sin(t*Math.PI),u=7*(t-.5)*w,v=.086*sag*d;
      lamps.set([x+u*Math.cos(yaw)+v*Math.sin(yaw),y+(3.246-.57*sag-.35)*h,
        z-u*Math.sin(yaw)+v*Math.cos(yaw)],i);
      i+=3;
    }
  }
  return lamps;
}

function shadeStreet(shader,texture,access,night,carved) {
  ensureSharedWorldPos(shader);
  Object.assign(shader.uniforms,{laneLight:{value:texture},laneAccess:access,laneDusk:night,silkLamps:night.silkLamps});
  if(carved)shader.vertexShader="attribute vec2 laneBake; varying vec2 laneCast;\n"+shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\nlaneCast=laneBake;");
  shader.fragmentShader=streetField+"uniform float laneAccess,laneDusk;\n"+(carved?"varying vec2 laneCast;\n":"")+
    shader.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
    if(laneAccess>.5){
      vec2 detail=${carved?"laneCast":"vec2(0.)"};
      vec3 lane=laneExposure(fvttSharedWorldPos);
      float occlusion=min(.72,.49*lane.x+.32*lane.y+.76*detail.x);
      reflectedLight.indirectDiffuse*=1.-occlusion;
      reflectedLight.indirectSpecular*=1.-.65*occlusion;
      reflectedLight.directDiffuse*=1.-.21*lane.x-.19*detail.x;
      vec3 sky=vec3(.051,.079,.139)*lane.y;
      vec3 bounce=vec3(.34,.153,.061)*detail.y+vec3(.057,.034,.019)*lane.x;
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*(sky+bounce)*(1.-.72*laneDusk)*(1.-occlusion);
      reflectedLight.indirectDiffuse+=silkLight(fvttSharedWorldPos,inverseTransformDirection(normal,viewMatrix),
        diffuseColor.rgb,laneDusk)*(1.-.62*occlusion);
    }`);
}

function shadeCourt(shader,views,access,sky,polish) {
  ensureSharedWorldPos(shader);
  Object.assign(shader.uniforms,{courtViews:{value:views},courtAccess:access,courtNight:sky,courtSun:sky.sun});
  shader.fragmentShader=palaceProbe+"uniform float courtNight; uniform vec4 courtSun;\n"+
    shader.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
    {
      vec3 p=fvttSharedWorldPos;
      if(courtAccess>.5 && abs(p.x-242.)<43. && abs(p.z-116.)<46.){
        vec3 n=inverseTransformDirection(normal,viewMatrix), v=normalize(cameraPosition-p);
        vec3 d=reflect(-v,n);
        float edge=pow(1.-clamp(dot(n,v),0.,1.),5.);
        float r=clamp(roughnessFactor*${polish},.09,.94);
        vec4 view=courtSample(p,d,.65+4.3*r,courtNight,courtSun.w);
        vec3 f0=mix(vec3(.052),diffuseColor.rgb,metalnessFactor);
        vec3 f=mix(f0,vec3(.93),edge);
        reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,
          (1.-view.a)*reflectedLight.indirectSpecular+view.rgb*f*(1.31-.74*r),.83);
      }
    }`);
}

// The board owns all uploaded resources. Keep only the compact probe and
// vertex buffers after the temporary decompression buffer can be released.
export function bindCityBounce(board,data,sky,access,streetArt) {
  if(!data)return;
  sky.silkLamps={value:silkSources(streetArt)};
  const bindings=new MaterialBindings(),coat=new MaterialBindings();
  let cursor=192*96*4*4;
  const views=new DataArrayTexture(data.slice(0,cursor),192,96,4);
  views.wrapS=RepeatWrapping;
  views.generateMipmaps=true;
  views.magFilter=LinearFilter;
  views.minFilter=LinearMipmapLinearFilter;
  views.needsUpdate=true;
  sky.views=views;
  const offsets=new Map();
  for(const [name,count] of Object.entries(field.counts)){
    offsets.set(name,cursor);
    cursor+=2*count;
  }
  const texture=new DataTexture(data.slice(cursor),1200,2016);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const receivers=new Set();
  board.traverse(m=>{
    const mat=m.material;
    if(!m.isMesh || !mat?.isMeshStandardMaterial || mat.transparent)return;
    const start=offsets.get(m.name);
    if(start!==undefined && m.geometry.attributes.position.count===field.counts[m.name]){
      m.geometry.setAttribute("laneBake",new BufferAttribute(data.slice(start,start+2*field.counts[m.name]),2,true));
      receivers.add(mat);
    }
  });
  board.traverse(m=>{
    const mat=m.material;
    if(!m.isMesh || !mat?.isMeshStandardMaterial || mat.transparent)return;
    if(receivers.has(mat) || /^City_Quays_/.test(m.name)){
      const carved=receivers.has(mat);
      if(carved && !m.geometry.attributes.laneBake)
        m.geometry.setAttribute("laneBake",new BufferAttribute(new Uint8Array(2*m.geometry.attributes.position.count),2,true));
      bindings.add(mat,"street-bounce/"+carved,s=>shadeStreet(s,texture,access,sky,carved));
    }
    if(/^City_(Divan_(56|58|76|79|80|82)|Speculum_)/.test(m.name)){
      const polish=m.name.startsWith("City_Speculum")?"0.78":"0.86";
      // Materials can be shared by the wards and palace.
      coat.add(mat,"court-reflection/"+polish,s=>shadeCourt(s,views,access,sky,polish));
    }
  });
  return texture;
}
