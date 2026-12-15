import { gateLanterns } from "./city-gate.js";
import { DataTexture, RGBAIntegerFormat, UnsignedShortType } from "three";
import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";

// Static, public fixtures only. Use the same occupied-window seed as the
// casement shader. Each two-cell square stores at most six nearby lights,
// in relative coordinates. Empty squares stop at the first texel.
const cols=200, rows=336, slots=6, tau=2*Math.PI;
const paneDepth={Byzantine:.12,Cedar:.18,Guild:.22,Riviera:.15,Roman:.12};

function gather(library) {
  const tiles=new Array(cols*rows);
  function place(x,y,z,a,lamp,seed=1,sx=1,sy=1) {
    const nx=Math.sin(a),nz=Math.cos(a);
    const power=lamp?7:1+Math.round(5*seed);
    // 10-bit origin plus 6-bit half extent per axis allows the wet
    // pavement to reflect each opening at its actual angle and scale.
    const direction=(Math.round(a*8192/tau)%8192+8192)%8192;
    const w=Math.min(63,Math.round(40*(lamp?.142:.52*sx)));
    const h=Math.min(63,Math.round(40*(lamp?.208:.60*sy)));
    for(let j=Math.max(0,Math.floor(z/2)-2);j<=Math.min(rows-1,Math.floor(z/2)+2);j++){
      for(let i=Math.max(0,Math.floor(x/2)-2);i<=Math.min(cols-1,Math.floor(x/2)+2);i++){
        const dx=x-(2*i+1),dz=z-(2*j+1);
        const dist=Math.max(0,Math.abs(dx)-1)**2+Math.max(0,Math.abs(dz)-1)**2;
        const back=nx*dx+nz*dz;
        if(dist>14.4 || back>Math.abs(nx)+Math.abs(nz)+.56)continue;
        (tiles[j*cols+i]??=[]).push({rank:(.7+dist+.16*Math.max(0,back))/(lamp?13:power),
          color:[(512+Math.round(dx*100))*64+w,(512+Math.round(dz*100))*64+h,
            Math.round((y+1)*1024),direction*8+power]});
      }
    }
  }
  for(const mesh of library.children){
    const lamp=mesh.name==="Kit_Lantern";
    const family=/^Kit_(.*)Light$/.exec(mesh.name)?.[1];
    if(!lamp && !paneDepth[family])continue;
    for(const [x,y,z,yaw,sx,sy,sz] of mesh.userData.sites){
      const s=x*.1371+y*.3179+z*.7423,seed=s-Math.floor(s);
      if(!lamp && seed<.29)continue;
      const r=(lamp?.85:paneDepth[family]+.25)*sz/1.524;
      place(x+r*Math.sin(yaw),y+(lamp?-.77:1.08)*sy/1.524,z+r*Math.cos(yaw),yaw,lamp,seed,sx,sy);
    }
  }
  for(const [x,y,z,a] of gateLanterns)place(x,y,z,a,true);
  const data=new Uint16Array(cols*rows*slots*4);
  for(let k=0;k<tiles.length;k++){
    if(!tiles[k])continue;
    const tile=tiles[k].sort((a,b)=>a.rank-b.rank);
    for(let i=0;i<Math.min(tile.length,slots);i++)data.set(tile[i].color,4*(k*slots+i));
  }
  const texture=new DataTexture(data,cols*slots,rows,RGBAIntegerFormat,UnsignedShortType);
  texture.needsUpdate=true;
  return texture;
}

export const lampField=`
uniform highp usampler2D alleyLamps;
uniform float alleyNight,alleyTime;
vec3 lampLight(vec3 p,vec3 n,vec3 view,vec3 base,float rough,float metal) {
  if (alleyNight<.19 || p.y>20. || distance(cameraPosition,p)>72.)return vec3(0.);
  ivec2 tile=ivec2(floor(p.xz*.5));
  if(tile.x<0 || tile.y<0 || tile.x>=200 || tile.y>=336)return vec3(0.);
  vec2 anchor=vec2(tile*2)+1.;
  vec3 sum=vec3(0.);
  #ifdef FVTT_CITY_GROUND
    float glaze=uRainWetness*smoothstep(.52,.93,n.y)*(1.-smoothstep(.231,.726,rough));
    vec3 filmN=normalize(mix(n,vec3(0.,1.,0.),.15+.44*smoothstep(.24,.61,rough)));
    vec3 reflected=reflect(-view,filmN);
  #endif
  tile.x*=6;
  for(int k=0;k<6;k++){
    vec4 t=vec4(texelFetch(alleyLamps,tile+ivec2(k,0),0));
    if(t.w<.5)break;
    vec3 d=vec3(anchor.x,t.z/1024.-1.,anchor.y)-p;
    d.xz+=(floor(t.xy/64.)-512.)*.01;
    float d2=dot(d,d);
    float power=mod(t.w,8.);
    bool lamp=power>6.5;
    float reach=1.-d2*(lamp?.08334:.129);
    #ifdef FVTT_CITY_GROUND
      float specReach=glaze*(1.-smoothstep(5.4,14.3,d2));
      if(reach<=0. && specReach<.001)continue;
      reach=max(0.,reach);
    #else
      if(reach<=0.)continue;
    #endif
    float yaw=floor(t.w*.125)*.00076699039;
    vec2 axis=vec2(sin(yaw),cos(yaw));
    float side=-dot(d.xz,axis);
    float spill=smoothstep(lamp?-.59:-.34,lamp?-.28:-.06,side);
    if(spill<.001)continue;
    vec3 L=d*inversesqrt(.0005+d2);
    float brilliance=lamp?2.23+.073*sin(4.53*alleyTime+t.w):.21+.067*power;
    float intensity=brilliance*spill*reach*reach/(1.+.82*d2);
    float lambert=max(0.,dot(n,L));
    vec3 light=mix(vec3(1.,.331,.088),vec3(1.,.598,.222),power*.109);
    float gleam=max(0.,dot(n,normalize(L+view+vec3(.0001))));
    float highlight=pow(gleam,mix(97.,5.,rough))*lambert;
    vec3 dry=base*(1.-metal)*(.23+.77*lambert);
    vec3 wet=mix(vec3(.046),base,metal)*highlight*mix(4.8,.42,rough);
    sum+=light*intensity*(dry+wet);
    #ifdef FVTT_CITY_GROUND
      // Intersect the reflected ray with the plane of the actual light.
      // Broaden the reflected jambs, bars and transom with roughness.
      float facing=-dot(reflected.xz,axis);
      if(specReach>.005 && facing>.045 && side>.004 && reflected.y>0.){
        vec3 hit=reflected*(side/facing)-d;
        vec2 offset=vec2(dot(hit.xz,vec2(axis.y,-axis.x)),hit.y);
        vec2 size=mod(t.xy,64.)*.025;
        vec2 blur=vec2(.036,.05)+min(.7,.81*rough*(.24+sqrt(d2)))*vec2(.65,1.);
        vec2 edge=1.-smoothstep(size-blur,size+blur,abs(offset));
        float frame=1.;
        if(!lamp){
          vec2 q=offset/max(size,vec2(.08));
          float bars=abs(fract(1.5*q.x+.5)-.5);
          frame=1.-.68*(1.-smoothstep(.04,.16,bars))-.23*(1.-smoothstep(.03,.14,abs(q.y)));
          frame=mix(frame,.82,smoothstep(.08,.25,blur.x));
        }
        float pane=edge.x*edge.y*frame*specReach*smoothstep(.045,.21,facing);
        sum+=light*pane*brilliance*(.48+.71*pow(1.-clamp(dot(n,view),0.,1.),3.));
      }
    #endif
  }
  return sum*smoothstep(.19,.88,alleyNight)*(1.-smoothstep(46.,72.,distance(cameraPosition,p)));
}
`;

export function bindLampField(board,streetArt,sky,time) {
  if(!streetArt)return;
  const lamps=gather(streetArt);
  const bindings=new MaterialBindings();
  const uniforms={alleyLamps:{value:lamps},alleyNight:sky.lamps,alleyTime:time};
  board.traverse(m=>{
    const mat=m.material;
    if(!mat?.isMeshStandardMaterial || mat.transparent || !/^(City_|Street_|Gatehouse )/.test(m.name)
      || /ShadowHull|Flora/.test(m.name))return;
    bindings.add(mat,"street-lamps",s=>{
      ensureSharedWorldPos(s);
      Object.assign(s.uniforms,uniforms);
      s.fragmentShader=lampField+s.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
        if(alleyNight>.19) totalEmissiveRadiance+=lampLight(fvttSharedWorldPos,
          inverseTransformDirection(normal,viewMatrix),normalize(cameraPosition-fvttSharedWorldPos),
          diffuseColor.rgb,roughnessFactor,metalnessFactor);
      `);
    });
  });
  return lamps;
}
