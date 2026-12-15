import { ensureSharedWorldPos, MaterialBindings } from "./camera-occlusion-fade.js";
import { silhouettes } from "./city-field.js";

const finishes=new Map([
  ["City / Metal058B","roof"], ["City chased bronze","brass"], ["City / 444408","brass"],
  ["StreetAtlas","street"], ["Patinated bronze","casting"], ["Gilt brass","casting"],
  ["Intaglio","engraved"], ["iron","iron"], ["gold","casting"]
]);

// Keep the original normal and occlusion scans. Their steel base was multiplied
// by a second coat of bronze vertex paint, making the armillaries nearly black.
// Restore the conductor tint before Three evaluates the direct specular lobe.
const finishLayer={
  roof:`
    vec3 oxide=vColor.rgb;
    float copper=smoothstep(.055,.22,oxide.r-oxide.b);
    float patina=smoothstep(.034,.157,oxide.g-oxide.r);
    vec3 alloy=mix(vec3(.396,.45,.55),vec3(.788,.385,.167),copper);
    alloy=mix(alloy,oxide*1.26,patina);
    diffuseColor.rgb=mix(diffuseColor.rgb,alloy,.53-.21*patina);
    metalnessFactor=mix(.84,.54,patina);
    roughnessFactor=clamp(.21+.24*roughnessFactor+.085*patina,.23,.54);`,
  brass:`
    vec3 alloy=vec3(.916,.584,.207);
    #ifdef USE_COLOR
      alloy*=mix(vec3(1.),vColor.rgb,.36);
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,alloy,.72);
    metalnessFactor=.884;
    roughnessFactor=.142+.179*roughnessFactor;`,
  street:`
    if(vMapUv.x<.5 && vMapUv.y>.5){
      float gold=step(vMapUv.x,.25)*smoothstep(.11,.32,vColor.r);
      float copper=step(.25,vMapUv.x)*smoothstep(.2,.32,vColor.g);
      float iron=step(vMapUv.x,.25)*(1.-gold);
      metalnessFactor=max(metalnessFactor,.87*gold+.59*copper+.66*iron);
      diffuseColor.rgb=mix(diffuseColor.rgb,vColor.rgb,.43*(gold+copper));
      roughnessFactor*=1.-.36*gold-.19*copper-.16*iron;
    }`,
  casting:`
    float high=smoothstep(.12,.66,diffuseColor.r);
    metalnessFactor=mix(metalnessFactor*.77,.84,high);
    roughnessFactor=mix(roughnessFactor,.269,high);`,
  iron:`roughnessFactor=.387;`,
  engraved:`roughnessFactor=mix(roughnessFactor,max(.23,.71*roughnessFactor),metalnessFactor);`,
  relief:""
};

function burnish(shader,kind,uniforms) {
  ensureSharedWorldPos(shader);
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader="varying vec3 alloyPos;\n"+shader.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\nalloyPos=position;");
  shader.fragmentShader=silhouettes+`
    varying vec3 alloyPos;
    uniform vec4 alloySun;
    uniform float alloyNight,alloyDetail;
  `+shader.fragmentShader.replace("#include <metalnessmap_fragment>",`
    #include <metalnessmap_fragment>
    {
      `+finishLayer[kind]+`
      // Subpixel scratches merge into a broader lobe at grazing angles.
      float span=length(fwidth(alloyPos));
      float closeup=1.-smoothstep(.014,.077,span);
      float grain=sin(dot(alloyPos,vec3(13.,64.,21.))+1.2*sin(alloyPos.z*42.))*.33
        +.24*sin(dot(alloyPos,vec3(-79.,31.,43.)));
      float worn=metalnessFactor*closeup*grain;
      roughnessFactor=clamp(roughnessFactor+.089*worn+.036*metalnessFactor*(1.-closeup),.158,1.);
      diffuseColor.rgb*=1.+.065*worn;
    }`).replace("#include <aomap_fragment>",`#include <aomap_fragment>
    if (alloyDetail>.5 && metalnessFactor>.31) {
      vec3 p=fvttSharedWorldPos;
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      vec3 eye=normalize(cameraPosition-p);
      vec3 dir=reflect(-eye,n);
      float grazing=1.-clamp(dot(n,eye),0.,1.);
      float rough=material.roughness;
      float near=1.-smoothstep(69.,145.,length(cameraPosition-p));
      // Use the other bank, roofs and sky as the local component of the
      // specular lobe. The PMREM still handles high, broad sky reflections.
      float sun=alloySun.w;
      vec3 sky=mix(vec3(.57,.67,.761),vec3(.132,.326,.574),max(0.,dir.y));
      vec3 ground=mix(vec3(.158,.136,.108),vec3(.353,.261,.177),sun);
      vec3 view=mix(ground,sky,smoothstep(-.23,.12,dir.y))*(.49+.56*sun);
      view*=mix(vec3(1.),vec3(.136,.203,.395),alloyNight);
      if (near>.001 && rough<.57)
        view=mix(view,cityReflection(p,dir,view,38.,rough*2.4,alloyNight,sun),near);
      vec3 F0=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
      vec3 F=F0+(1.-F0)*pow(grazing,5.);
      float weight=metalnessFactor*(.76-.5*rough);
      reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,view*F,weight);
    }`);
}

export function bindCityMetal(board,sky) {
  if(!board.cityField)return;
  const bindings=new MaterialBindings();
  const uniforms={cityField:{value:board.cityField},alloySun:sky.sun,alloyNight:sky.dark,alloyDetail:sky.detail};
  board.traverse(m=>{
    const mat=m.material;
    if(!m.isMesh || !mat?.isMeshStandardMaterial || mat.transparent)return;
    const kind=mat.userData.chased ? "relief" : finishes.get(mat.name);
    if(kind)bindings.add(mat,"alloy/"+kind,s=>burnish(s,kind,uniforms));
  });
}
