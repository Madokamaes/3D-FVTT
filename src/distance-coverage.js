// Use complementary, opaque coverage. Both draws test exactly the same
// pixels throughout the overlap, regardless of depth or submission order.
export function blendDetail(shader){
  shader.vertexShader="attribute float detailCoverage; varying float detailMask;\n"+shader.vertexShader
    .replace("#include <begin_vertex>","#include <begin_vertex>\ndetailMask=detailCoverage;");
  shader.fragmentShader="varying float detailMask;\n"+shader.fragmentShader
    .replace("#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
      float threshold=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
      if(detailMask>0. ? threshold>=detailMask : threshold<1.+detailMask)discard;`);
}
