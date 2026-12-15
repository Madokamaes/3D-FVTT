import { RepeatWrapping, SRGBColorSpace, Texture } from "three";
import manifest from "./data/city-outcrop.json" with {type:"json"};
import { Carving, noise, tau } from "./city-craft.js";
import { scenery } from "./city-assets.js";

export function loadScans(signal) {
  return scenery(new URL("../assets/city-outcrop.bin",import.meta.url),manifest,signal);
}

export async function decodeScans(bytes,signal,owner) {
  if(!bytes || !globalThis.createImageBitmap)return null;
  const uniforms={};
  let offset=0;
  const clear=()=>{
    for(const {value} of Object.values(uniforms)){
      value.image.close?.();
      value.dispose();
    }
  };
  try{
    for(const layer of manifest.layers){
      signal.throwIfAborted();
      const part=new Uint8Array(bytes,offset,layer.bytes);
      offset+=layer.bytes;
      const img=await createImageBitmap(new Blob([part],{type:"image/jpeg"}),
        {colorSpaceConversion:"none",premultiplyAlpha:"none"});
      const map=new Texture(img);
      map.name="Outcrop "+layer.name;
      if(!["arm","relief"].includes(layer.name))map.colorSpace=SRGBColorSpace;
      map.wrapS=map.wrapT=RepeatWrapping;
      map.flipY=false;
      map.anisotropy=4;
      map.needsUpdate=true;
      uniforms["site_"+layer.name]={value:map};
    }
    signal.throwIfAborted();
    owner.addEventListener("dispose",clear);
    return uniforms;
  }catch(e){
    clear();
    signal.throwIfAborted();
    console.warn("山地扫描纹理不可用，保留地形基色",e);
    return null;
  }
}

// Project the cliff in two vertical planes, with a second, offset scale for
// erosion. All colour channels are linear at the point of mixing. The normal
// and occlusion scans use the same world coordinates as the exposed rock.
export const cliffUniforms=`
uniform sampler2D site_cliff,site_relief,site_arm,site_scree,site_soil,site_litter;
vec3 valleyStone(vec3 p,vec3 n,float mask,out vec3 detail,out float rough){
  vec2 a=vec2(p.z+.15*p.x,-p.y+.121*p.z);
  vec2 b=vec2(p.x+.17*p.z,-p.y+.077*p.x);
  float blend=smoothstep(-.41,.41,abs(n.x)-abs(n.z));
  // Short bedding, long vertical fissures. Avoid projecting through the
  // slope on end-on cliffs, including the faces looking back at the city.
  vec2 u=a*.043, v=b*.043;
  vec3 rock=mix(texture2D(site_cliff,v).rgb,texture2D(site_cliff,u).rgb,blend);
  vec2 bed=vec2(.31*p.y+.63*p.x-.78*p.z,-p.y+.09*p.x+.15*p.z);
  vec2 q=bed*vec2(.094,.148)+vec2(.36,.41);
  vec3 breakUp=texture2D(site_cliff,q).rgb;
  vec2 arm=mix(texture2D(site_arm,v).rg,texture2D(site_arm,u).rg,blend);
  vec2 nz=texture2D(site_relief,v).rg*2.-1.;
  vec2 nx=texture2D(site_relief,u).rg*2.-1.;
  vec2 flake=texture2D(site_relief,q).rg*2.-1.;
  detail=mix(vec3(nz.x,nz.y,0.),vec3(0.,nx.y,nx.x),blend)
    +vec3(.63*flake.x,flake.y,-.78*flake.x)*.55;
  detail-=n*dot(n,detail);
  rough=clamp(arm.y,.47,.91);
  rock=mix(rock,breakUp,.29*mask+.14);
  vec3 limestone=mix(vec3(dot(rock,vec3(.2126,.7152,.0722))),rock,.52);
  return limestone*vec3(1.04,1.02,.97)*(.33+.82*arm.x);
}
`;

export const escarpment=`
  vec3 detail;
  float rockRough;
  vec3 cliff=valleyStone(P,normalLand,fold,detail,rockRough);
  vec3 talus=texture2D(site_scree,xz*.117+warp*.083).rgb;
  vec3 loam=texture2D(site_soil,mat2(.23,.07,-.07,.23)*xz+.12*warp).rgb;
  vec3 floorBed=texture2D(site_litter,mat2(.073,.028,-.028,.073)*xz).rgb;
  float outcrop=smoothstep(.056,.36,slope+fold*.155-.027+.00051*P.y-.13*rangeLand.y);
  bare=max(bare,outcrop*(.51+.49*strata));
  float cracks=strataNoise(vec2(P.x*.21-P.z*.147,P.y*.042)+1.4*warp+fracture*.41);
  float ledge=strataNoise(vec2(P.x*.047+P.z*.038,P.y*.36+.027*P.x)+fold*.73);
  float cleft=smoothstep(.44,.82,cracks*.79+.46*ledge);
  rock=mix(rock,cliff*(.52+.82*strata+.36*ledge)*mix(vec3(1.14,1.08,.96),vec3(.52,.57,.61),cleft),.91);
  rock=mix(rock,vec3(.054,.071,.029)*(.43+fine),.52*cleft*moisture*(1.-smoothstep(.21,.58,slope)));
  land*=.64+.36*clamp(loam.r*7.8+.47*moisture,.31,1.8);
  float erosion=smoothstep(.38,.85,.57*fold+.45*fracture+.51*slope+.18*(1.-fine));
  land=mix(land,talus*vec3(.78,.82,.91),.63*erosion);
  land=mix(land,loam*(.91+.3*variation),.58*rangeLand.y*smoothstep(.69,.95,cropId));
  land=mix(land,floorBed*vec3(.61,.93,.74),.57*contact.r);
  land=mix(land,talus*.87,1.-smoothstep(-1.4,.85,P.y));
`;

// Position broken limestone shelves on vertices chosen from the final
// heightfield. The along-contour edge is wider than the exposed face.
// Extend each foot down and back into the slope so no ledge is airborne.
export function limestoneShelves(group,rows,ground) {
  const parts=new Map();
  const stream=group.getObjectByName("Stream banks");
  for(let i=0;i<rows.length;i+=6){
    const x=rows[i],y=rows[i+1],z=rows[i+2],a=rows[i+3],r=rows[i+4],pitch=rows[i+5];
    const key=Math.floor(x/257)+64*Math.floor(z/251);
    if(!parts.has(key))parts.set(key,new Carving());
    const c=parts.get(key),dx=Math.cos(a),dz=-Math.sin(a);
    ground.stamp(x,z,r*1.26,0,.82);
    const tone=(.124+.093*noise(i+27))*(1-.23*noise(i+4));
    const point=(u,v,h)=>[x+u*dx-v*dz,y+h,z+u*dz+v*dx];
    const cut=7,side=r*(.79+.71*noise(i+19)),heeled=.29+.38*noise(i+12);
    const rise=r*(.37+.32*pitch+.19*noise(i+18));
    const ledge=[];
    for(let j=0;j<cut;j++){
      const b=(j+.27*noise(i+j+33))*tau/cut;
      const u=r*(.42+.24*noise(i+j+5))*Math.cos(b);
      const v=side*(.69+.37*noise(i+j+10))*Math.sin(b);
      const lip=rise*(.76+.37*noise(i+j+26));
      const lean=heeled*rise;
      ledge.push([point(u+lean*.28,v,-r*(1.35+pitch)),point(u-.29*r,v,lip*.46),
        point(u*.76-.24*r,v*.93,lip+.14*v),point(.092*r,0,rise*1.22)]);
    }
    for(let j=0;j<cut;j++){
      const left=ledge[j],right=ledge[(j+1)%cut];
      for(let k=0;k<3;k++){
        const t=tone*[.63,.86,1.04][k]*(.78+.36*noise(i+j+94));
        c.face([t,t*.964,t*.895],left[k],left[k+1],right[k+1],k===2?undefined:right[k]);
      }
    }
  }
  for(const c of parts.values()){
    const part=c.mesh("Limestone ledges");
    if(stream){part.material.dispose();part.material=stream.material;}
    group.add(part);
  }
}

export function stoneBanks(group,scans) {
  const mesh=group.getObjectByName("Stream banks");
  if(!mesh || !scans)return;
  mesh.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,scans);
    shader.vertexShader="varying vec3 chP,chN;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nchP=position;chN=normal;");
    shader.fragmentShader=cliffUniforms+"varying vec3 chP,chN;\n"+shader.fragmentShader
      .replace("#include <color_fragment>",`#include <color_fragment>
        vec3 rockBump;
        float channelRough;
        vec3 bedColor=valleyStone(chP*6.13,normalize(chN),.6,rockBump,channelRough);
        vec3 silt=texture2D(site_scree,chP.xz*.27).rgb;
        vec3 granite=mix(bedColor,silt,.23);
        float wetLedge=(1.-smoothstep(.063,.31,abs(chN.y)))*(1.-smoothstep(3.,13.,abs(chP.z-371.74)));
        float tideline=1.-smoothstep(-2.99,-2.41,chP.y+(silt.g-.19)*1.8);
        granite*=mix(vec3(1.),vec3(.32,.51,.46),tideline);
        float moss=smoothstep(.076,.26,silt.g)*smoothstep(.29,.91,abs(chN.y));
        granite=mix(granite,vec3(.061,.089,.034),moss*.54);
        diffuseColor.rgb=mix(diffuseColor.rgb,granite*(.71-.23*wetLedge),.86)
                         *(.58+min(1.,diffuseColor.g*2.68));
      `)
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        normal=normalize(normal+(viewMatrix*vec4(rockBump*.67,0.)).xyz);`)
      .replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=mix(channelRough*.77,.29,tideline);");
  };
}
