// Shared linear grain tile. Its alpha carries the coarse, low-frequency field.
// All weathering is in authored metres, fixed to the building through camera motion.
export const masonryFinish = /* glsl */ `
vec3 landWallWeather(vec3 stone, vec3 p, sampler2D grain, float trim) {
  // Fold the two horizontal axes together so damp lines turn the corners.
  vec2 uv = vec2(p.x + .823*p.z, p.y);
  vec4 limestone = texture2D(grain, uv * vec2(.061,.085));
  vec4 rain = texture2D(grain, uv * vec2(.79,.059) + .25);
  float deposit = limestone.a*.63 + limestone.r*.37;
  float runoff = smoothstep(.49,.82,rain.a*.62 + rain.b*.38 + .27*(deposit-.5));
  float footing = 1.0-smoothstep(.06,.85+1.17*deposit,p.y+.28*(rain.r-.5));
  float line = min(abs(p.z),abs(p.z-45.72));
  float curtain = 1.0-smoothstep(2.65,2.96,line);
  float underCap = max(1.0-smoothstep(.0,1.07,abs(p.y-5.31)),
                       1.0-smoothstep(.0,.71,abs(p.y-6.47)));
  float damp = clamp(footing*.78 + runoff*(.18+.37*underCap) + .15*underCap,0.0,1.0);
  float lichen = footing*smoothstep(.45,.73,deposit+.25*(rain.g-.5));
  float course = floor(p.y/.5456);
  vec2 joint = vec2(floor(p.x/1.524+.5*mod(course,2.0)),course);
  float bed = fract(52.982*fract(dot(joint,vec2(.06711,.00584))))-.5;
  float facing = curtain*smoothstep(2.39,2.435,line)*(1.0-smoothstep(2.45,2.48,line));
  vec3 minerals = mix(vec3(.83,.88,.93),vec3(1.065,1.005,.90),deposit);
  minerals += vec3(.295,.234,.16)*bed*facing*(1.0-trim);
  stone *= minerals * (1.0 + .47*(deposit-.50) + .16*(rain.b-.50));
  stone *= mix(vec3(1.0),vec3(.35,.386,.427),damp);
  return stone * mix(vec3(1.0),vec3(.57,.73,.48),lichen);
}
`;

// Embedded, irregular limestone setts. The existing survey mask controls where
// the road turns to earth. Only the resolved bevels contribute height to PBR.
export const streetFinish = /* glsl */ `
void landWallRoad(inout vec3 base, inout vec3 detail, vec2 p, float paving,
                  float nearDetail, sampler2D grain, vec3 soil, float exposure) {
  vec4 earth = texture2D(grain,p*.095);
  vec2 offset = p - vec2(30.48,0.0);
  float across = abs(offset.x);
  float toWall = min(abs(p.y),abs(p.y-45.72));
  float wallDist = max(toWall-2.48,3.07-across);
  float towerDist = length(vec2(across-5.7912,p.y-50.3682))-2.215;
  float contact = (1.0-smoothstep(-.05,1.41,min(wallDist,towerDist)+.26*(earth.r-.5)))
    * (1.0-smoothstep(42.5,43.25,across));
  float portal = (1.0-smoothstep(2.0,3.77,toWall))*(1.0-smoothstep(3.0,3.4,across));
  // Follow the baked avenue. Darken the undercroft with a broad mip of
  // the existing exposure field, without a new map or per-building queries.
  float city = smoothstep(3.0,9.0,-p.y);
  float lane = abs(offset.x + 3.05*pow(clamp(-p.y/42.672,0.,1.),2.0));
  float shoulder = city*(1.-smoothstep(3.34,6.95,lane+.89*(earth.a-.5)));
  float gutter = 1.-smoothstep(.085,.57,abs(lane-2.86)+.09*(earth.r-.5));
  float edge = smoothstep(2.59,3.24,lane)*shoulder;
  float wheels = 1.-smoothstep(.057,.26,abs(lane-1.12+.16*(earth.a-.5)));
  base *= 1.0-city*(.37*gutter+.16*wheels+.53*(1.-exposure));
  base *= mix(vec3(1),vec3(.787,.746,.721),city);
  base = mix(base,vec3(.19,.162,.126)*(.69+.53*earth.a),edge*.58);
  paving=max(paving,shoulder*.84);
  vec2 setts = (p + .036*(earth.ar-.5) + .013*(soil.xy-.5)) * vec2(2.38,3.79);
  float row = floor(setts.y);
  setts.x += .5*mod(row,2.0) + .27*fract(row*.732);
  vec2 cell = floor(setts);
  float wear = fract(52.982*fract(dot(cell,vec2(.06711,.00584))));
  vec2 border = abs(fract(setts)-.5);
  float distanceToJoint = .5-max(border.x,border.y)-.19*max(0.,border.x+border.y-.74);
  float pixel = max(fwidth(p.x)*2.38,fwidth(p.y)*3.79);
  float resolved = 1.0-smoothstep(.11,.49,pixel);
  float joint = 1.0-smoothstep(.009-.42*pixel,.066+.42*pixel,distanceToJoint);
  float coverage = smoothstep(.09,.82,paving+.44*(earth.a-.5)) * resolved;
  float valley = coverage * joint;
  float variation = (wear-.5)*coverage;
  detail.r += nearDetail*(.17*variation-.49*valley);
  detail.g += nearDetail*(.32*valley-.16*coverage);
  float green = smoothstep(.54,.78,earth.a + .32*(earth.r-.5)) * (1.0-paving)
    * smoothstep(2.4,5.5,across);
  base *= mix(vec3(.849,.83,.843),vec3(.66,.757,.587),green);
  base *= mix(vec3(1.0),vec3(.83,.91,1.04),paving);
  base *= (1.0+.32*(earth.a-.5)+.27*(earth.b-.5)+.39*variation-.41*valley);
  base *= (1.0-.52*contact)*(1.0-.42*portal);
}
`;

export function finishMasonry(material, texture, enabled, trim) {
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    previous.call(this,shader,renderer);
    shader.uniforms.uWallGrain={value:texture};
    shader.uniforms.uWallFinish=enabled;
    shader.vertexShader="varying vec3 vWallLocal;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvWallLocal = position;");
    shader.fragmentShader=`varying vec3 vWallLocal;
uniform sampler2D uWallGrain;
uniform float uWallFinish;
${masonryFinish}
${shader.fragmentShader}`.replace("#include <color_fragment>", `#include <color_fragment>
    if (uWallFinish>.5) diffuseColor.rgb=landWallWeather(diffuseColor.rgb,vWallLocal,uWallGrain,${trim?"1.0":"0.0"});`);
  };
  material.customProgramCacheKey=()=>key+"/land-wall-finish/"+trim;
}
