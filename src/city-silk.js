import { MaterialBindings, ensureSharedWorldPos } from './camera-occlusion-fade.js';
// One atlas, one program. Roughness, metal, glow (or loose fabric weight)
// and thread flag share a normalized byte vector.
function finish(shader,sky,time){
  ensureSharedWorldPos(shader);

  const varying='varying vec4 silkFinish;\n';
  Object.assign(shader.uniforms,{silkSun:sky.sun,silkDusk:sky.lamps,silkAccess:sky.access,silkCoverage:sky.marketCoverage,
    silkTime:time,silkRain:sky.precipitation??{value:0}});
  shader.vertexShader=varying+'attribute vec4 _silk; uniform float silkTime,silkAccess,silkRain;\n'+
    shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      silkFinish=_silk;
      if(_silk.a>.5&&_silk.b>0.&&silkAccess>.5){
        float gust=silkTime*1.58+dot(position.xz,vec2(.78,.34));
        float motion=(.027+.023*silkRain)*_silk.b*_silk.b;
        float edge=sin(gust)+.31*cos(gust*2.3+position.y*4.);
        transformed+=motion*vec3(.55*cos(gust),.13*edge*edge,edge);
      }`);
  shader.fragmentShader=varying+'uniform vec4 silkSun; uniform float silkDusk,silkAccess,silkCoverage;\n'+
    shader.fragmentShader.replace('#include <map_fragment>',`
      float silkThread=step(.5,silkFinish.a);
      if(silkCoverage<1. && silkCoverage<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
      #include <map_fragment>`).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      roughnessFactor=silkFinish.r;
      #ifdef USE_NORMALMAP
        roughnessFactor=clamp(roughnessFactor+texture2D(normalMap,vNormalMapUv).a-.5,.13,.99);
      #endif
      metalnessFactor=silkFinish.g;
      // The warm thread woven into a dyed ground catches a narrower
      // highlight than the warp. Leave linen, wool and glazed stock alone.
      float goldThread=0.;
      if(silkThread>.5 && silkFinish.a<.8){
        vec3 dye=diffuseColor.rgb;
        goldThread=smoothstep(.22,.531,dye.r)*smoothstep(.052,.191,dye.g-dye.b);
        goldThread*=smoothstep(.027,.131,dye.r-dye.g);
        metalnessFactor=mix(metalnessFactor,.471,goldThread);
        roughnessFactor=mix(roughnessFactor,.332,goldThread);
      }`).replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      if(silkAccess>.5){
        float lamp=silkFinish.b*(1.-silkThread);
        float grille=mix(clamp(8.*diffuseColor.g+.13,0.,1.13),1.,step(.8,lamp));
        totalEmissiveRadiance+=vec3(1.,.415,.094)*lamp*(.021+silkDusk*(.34+2.55*lamp))*grille;
        vec3 viewSilk=normalize(vViewPosition);
        float sheen=pow(1.-clamp(dot(normal,viewSilk),0.,1.),3.);
        reflectedLight.indirectSpecular+=silkThread*sheen*mix(diffuseColor.rgb,vec3(1.,.73,.46),.32)*(.18-.14*silkDusk);
        #ifdef USE_NORMALMAP_TANGENTSPACE
          // The atlas V direction follows the warp on both the rolls and
          // the hung fabric. Share the normal map basis. Wool stays matte.
          if(silkThread>.5 && silkFinish.a<.8){
            vec3 light=mat3(viewMatrix)*silkSun.xyz;
            vec3 halfWay=normalize(viewSilk+light+vec3(.0001));
            vec3 warp=tbn[1]*inversesqrt(max(1e-5,dot(tbn[1],tbn[1])));
            float alignment=dot(warp,halfWay);
            float glint=pow(max(0.,1.-alignment*alignment),23.);
            float front=dot(normal,light);
            vec3 dye=sqrt(max(diffuseColor.rgb,vec3(0.)));
            vec3 yarn=mix(dye,vec3(1.,.81,.58),.173);
            float satin=glint*(.089+.214*max(0.,front))+.186*sheen;
            satin+=goldThread*(.088+.246*glint*glint);
            reflectedLight.indirectSpecular+=yarn*(silkSun.w*satin+.092*silkDusk*sheen);
            float through=smoothstep(.1,.87,-front)*silkSun.w;
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.52,.428,.34)*through;
          }
        #endif

      }`);
}

const noPick=()=>{};

export function bindMarket(frame,model,sky,time) {
  if (!model) return;
  const bindings=new MaterialBindings();
  sky.marketCoverage={value:0};
  model.traverse(mesh=>{
    if (!mesh.isMesh) return;
    mesh.raycast=noPick;
    mesh.userData.sceneShadowReceiver=false;
    mesh.userData.sceneShadowBackdropReceiver=true;
    bindings.add(mesh.material,'market',shader=>finish(shader,sky,time));
  });
  frame.add(model);
  return (eye,low)=>{
    const distance=Math.hypot(eye.x-123,eye.y,eye.z-495);
    sky.marketCoverage.value=Math.min(1,Math.max(0,((low?52:98)-distance)/12));
    model.visible=sky.marketCoverage.value>0;
  };
}
