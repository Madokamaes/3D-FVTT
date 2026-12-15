import { bindLampField, lampField } from "./city-lamplight.js";
import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";
import { daylight } from "./sophia-light.js";
import { lighting } from "./district-light.js";
import { streetField } from "./city-bounce.js";

// Three may reuse a compiled program after the same board is reloaded.
// Keep its uniform references current even if a pooled material survives.
const activeLights=new WeakMap();

const indoor=`
vec3 sanctuaryLight(vec3 p,vec3 n,vec3 v,vec3 base,float rough,float metal){
  vec3 light=hallBounce(p,n,v,base,rough,metal);
  if(p.y>8.88)return light;
  float flame=1.+.024*sin(2.8*hallClimate.w)+.014*sin(4.7*hallClimate.w);
  vec3 warm=vec3(0.);
  for(int j=0;j<3;j++){
    vec3 hub=vec3(32.,j==1?6.95:6.26,24.+14.*float(j));
    vec2 q=p.xz-hub.xz;
    hub.xz+=q*inversesqrt(.04+dot(q,q))*(j==1?6.45:3.32);
    vec3 delta=hub-p;
    warm+=crystalBounce(delta,n,v,base,rough,metal)*(1.-smoothstep(49.,121.,dot(delta,delta)));
  }
  for(int j=0;j<2;j++){
    vec3 delta=vec3(28.+10.*float(j),3.77,9.37)-p;
    float wick=flame+.043*sin(hallClimate.w*6.9+float(j)*1.8);
    warm+=1.85*wick*crystalBounce(delta,n,v,base,rough,metal)*(1.-smoothstep(4.,34.,dot(delta,delta)));
  }
  return light+warm*vec3(1.27,.534,.132)*flame*(.94+.38*hallClimate.z);
}
`;

export function createActorLight({board,hallLight,sky,time,access,streetArt,lanes}) {
  const bindings=new MaterialBindings();
  const lamp=!hallLight && board && bindLampField(board,streetArt,sky,time);
  const uniforms=hallLight ? {actorAccess:access,...hallLight.uniforms}
    : {actorAccess:access,districtTime:time,districtNight:sky,districtDetail:sky.detail,districtSun:sky.sun};
  if(lamp)Object.assign(uniforms,{alleyLamps:{value:lamp},alleyTime:time,alleyNight:sky.lamps});
  if(lanes)Object.assign(uniforms,{laneLight:{value:lanes},silkLamps:sky.silkLamps});
  const signature=["actor-light",!!hallLight,!!lamp,!!lanes].join("/");
  function decorate(shader,material) {
    ensureSharedWorldPos(shader);
    for(const name of Object.keys(uniforms)){
      shader.uniforms[name]={get value(){return activeLights.get(material)?.[name]?.value ?? null;}};
    }
    shader.fragmentShader="uniform float actorAccess;\n"+lighting+(hallLight?daylight+indoor:"")+
      (lamp?lampField:"")+(lanes?streetField:"")+shader.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
      {
        vec3 p=fvttSharedWorldPos;
        float footprint=length(fwidth(p));
        if(actorAccess>.5){
          vec3 n=inverseTransformDirection(normal,viewMatrix),v=normalize(cameraPosition-p);
          vec3 base=diffuseColor.rgb;
          float rough=roughnessFactor,metal=metalnessFactor;
          vec3 light=vec3(0.);
          ${hallLight?`
            light=sanctuaryLight(p,n,v,base,rough,metal);
            reflectedLight.indirectDiffuse*=.76;
          `:`
            if(abs(p.x-157.)<23. && abs(p.z-225.)<23.)light+=academyLight(p,n,v,base,rough,metal);
            if(abs(p.x-263.)<11.8 && abs(p.z-383.)<15.3 && p.y>2.17 && p.y<9.3)
              light+=.74*poolLight(p,n,mix(base,vec3(.36),metal*.55),footprint);
            ${lamp?"light+=lampLight(p,n,v,base,rough,metal);":""}
            ${lanes?`vec3 exposure=laneExposure(p);
            reflectedLight.indirectDiffuse*=1.-.29*exposure.y-.35*exposure.x;
            light+=base*vec3(.063,.038,.017)*exposure.y*(1.-districtNight);
            light+=silkLight(p,n,base,districtNight);`:""}
          `}
          totalEmissiveRadiance+=light;
        }
      }`);
  }
  return {
    bind(root) {
      root?.traverse(m=>{
        if(m.isMesh)for(const material of [].concat(m.material)){
          if(!material?.isMeshStandardMaterial)continue;
          activeLights.set(material,uniforms);
          bindings.add(material,signature,s=>decorate(s,material));
        }
      });
    },
    dispose() {
      access.value=0;
      for(const material of bindings.materials)activeLights.delete(material);
      bindings.dispose();
      lamp?.dispose();
      lanes?.dispose();
      sky.views?.dispose();
    }
  };
}
