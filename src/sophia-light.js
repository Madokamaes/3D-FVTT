import { unpackBase64 } from "./packed-bytes.js";
import { Data3DTexture, LinearFilter, Vector4 } from "three";
import field from "./data/sophia-irradiance.json" with { type:"json" };

// Coordinates are in board cells. Two cells between probe centres, X/Z/Y layout.
// Square-root encoding keeps more precision in the darker aisles.
export function createHallLight(descriptor) {
  if(descriptor?.sha256!==field.model || descriptor.packageId!=="sophia-nave" || descriptor.cellCm!==152.4)return null;
  const texture=new Data3DTexture(unpackBase64(field.rgba),...field.size);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const sun={value:new Vector4(.5,1,.4,1)};
  const climate={value:new Vector4(1,0,0,0)};
  return {
    sun, uniforms:{hallSun:sun,hallClimate:climate,hallField:{value:texture}},
    update(frame,t) {
      const {night=0,dusk=0,overcast=0,sunDirection:dir=[.5,1,.4]}=frame??{};
      // At shallow solar elevations the drum shades the nave. Limit the shear
      // to the interior and fade the shafts instead of extending past the apse.
      const h=Math.max(dir[1],Math.hypot(dir[0],dir[2])*.92,.001);
      sun.value.set(dir[0]/h,1,dir[2]/h,(1-night)*(1-.78*overcast)*Math.min(1,Math.max(0,dir[1]*1.65)));
      climate.value.set((1-.94*night)*(1-.55*dusk)*(1-.24*overcast),dusk,night,t);
    }
  };
}

export const daylight = `
uniform highp sampler3D hallField;
uniform vec4 hallSun,hallClimate;

// Project onto the nearest of the forty tangential, arch-topped panes.
// The sill, height, clear width and radius match sanctuary.py.
vec3 paneRadiance(vec3 p) {
  float rise=28.365-p.y;
  vec2 centre=p.xz-vec2(32.,38.);
  vec2 q=centre+hallSun.xz*rise;
  if(rise<0. || abs(length(q)-13.83)>3. || hallSun.w<.001)return vec3(0.);
  // Reject paths through the opaque gallery slab around the central void.
  vec2 balcony=abs(centre+hallSun.xz*max(0.,9.-p.y));
  if(p.y<8.9 && (balcony.x>13.4 || balcony.y>21.4))return vec3(0.);
  float index=floor(atan(q.y,q.x)*6.36619772);
  float angle=(index+.5)*.157079633;
  vec2 radial=vec2(cos(angle),sin(angle));
  float cosIncidence=dot(radial,hallSun.xz);
  float height=(13.83-dot(centre,radial))/max(.05,cosIncidence);
  vec2 glass=vec2(dot(centre+hallSun.xz*height,vec2(-radial.y,radial.x)),height-rise+1.345);
  float penumbra=.035+.0065*rise;
  float edge=max(-glass.y,length(vec2(glass.x,max(0.,glass.y-1.92)))-.77);
  float aperture=1.-smoothstep(-penumbra,penumbra,edge);
  float lead=min(abs(glass.x),abs(glass.y-1.92));
  float tracery=.37+.63*smoothstep(.006,.046+penumbra,lead);
  vec3 hue=mix(vec3(.45,.74,1.2),vec3(1.32,.64,.24),.5+.5*cos(index*1.71+glass.y*3.2));
  return hue*tracery*aperture*smoothstep(.08,.45,cosIncidence)*hallSun.w;
}

vec3 hallBounce(vec3 p,vec3 n,vec3 v,vec3 base,float rough,float metal) {
  vec3 coord=(p.xzy+.69*n.xzy-vec3(4.,4.,0.))/vec3(56.,72.,40.);
  vec4 field=texture(hallField,coord);
  field*=field;
  float dusk=hallClimate.y, night=hallClimate.z;
  vec3 sky=mix(vec3(.48,.61,.86),vec3(.94,.52,.29),dusk);
  vec3 indirect=field.rgb*sky*hallClimate.x*(.72+.28*n.y);
  indirect+=vec3(.58,.227,.067)*field.a*(.93+.45*night)*(.78-.22*n.y);
  vec3 sun=normalize(hallSun.xyz);
  vec3 panes=paneRadiance(p)*(.08+2.34*max(0.,dot(sun,n)));
  vec3 radiance=(indirect+panes)*base*(1.-.58*metal);
  // A local reflection of the three luminous hoops, in the original hall.
  // The footprint grows with roughness and distance from the reflected ring.
  vec3 ray=reflect(-v,n);
  float height=6.95-p.y;
  if(ray.y*height>0. && abs(ray.y)>.04 && rough<.86){
    float d=height/ray.y;
    vec2 a=p.xz+ray.xz*d-vec2(32.,38.);
    float ring=abs(length(a)-6.45);
    float b=(6.26-p.y)/ray.y;
    vec2 side=p.xz+ray.xz*b-vec2(32.,38.);
    if(b>0.)ring=min(ring,abs(length(vec2(side.x,abs(side.y)-14.))-3.32));
    float width=.11+rough*rough*(1.3+.28*d);
    float energy=(1.-smoothstep(.16,.86,rough))/(1.+.046*d);
    float sheen=energy*exp(-ring*ring/(width*width));
    radiance+=vec3(2.24,1.13,.39)*mix(vec3(.105),base,metal)*sheen;
  }
  return radiance;
}
`;
