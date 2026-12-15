// Decorative, deterministic scenery only. No native geometry, document reads,
// raycast targets or additional render passes. Coordinates wrap at the horizon.
// Uses the backdrop's existing analytic noise and shared sun/weather uniforms.
export const landscapeShader = /* glsl */`
float landHash(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float landNoise(vec2 p) {
  vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(landHash(i),landHash(i+vec2(1,0)),f.x),
    mix(landHash(i+vec2(0,1)),landHash(i+vec2(1,1)),f.x),f.y);
}
float landDetail(vec2 p) {
  float n=landNoise(p)*.57+landNoise(p*2.07+13.7)*.28;
  if(cloudDetail>.5) n+=landNoise(p*4.13-7.3)*.15;
  else n/=.85;
  return n;
}
vec3 scenicClimate(vec3 color) {
  color=mix(color,dot(color,vec3(.2126,.7152,.0722))*vec3(.86,.95,1.04),overcast*.38);
  return color*mix(vec3(1.0),vec3(.065,.095,.17),night);
}
// Trees are filtered silhouettes at real angular spacing. The highest octave
// fades below one pixel; no flashing subpixel needles while orbiting the board.
float canopy(float angle,float seed,float frequency) {
  float p=(angle+3.14159265359)/6.28318530718*frequency;
  float id=floor(p),local=fract(p),key=mod(id,frequency)+seed;
  float center=.3+.4*hash(key+19.0),spread=.24+.25*hash(key+37.0);
  float crown=max(0.0,1.0-abs(local-center)/spread);
  float offset=(local-center)/spread;
  float conifer=pow(crown,.8),broadleaf=sqrt(max(0.0,1.0-offset*offset));
  float shape=mix(conifer,broadleaf,step(.48,hash(key+81.0)));
  float clusters=floor(frequency*.047);
  shape*=smoothstep(.30,.55,noiseSlope(p/frequency*clusters+seed,clusters).x);
  float pixelFade=1.0-smoothstep(.35,1.4,fwidth(p));
  return shape*(.45+.55*hash(key+7.0))*pixelFade;
}
vec3 scenicRidge(vec3 color,vec3 ray,float angle,float seed,
  float base,float height,float hazeAmount,vec3 rock,float woods) {
  vec2 shape=ridge(angle,seed);
  // Circular-domain detail avoids a longitude seam, including forest crowns.
  vec2 circular=vec2(cos(angle),sin(angle));
  vec2 domain=circular*67.0+vec2(seed*11.0,ray.y*137.0);
  float folded=landDetail(domain);
  float rugged=1.0-abs(2.0*noiseSlope((angle+3.14159265359)/6.28318530718*71.0+seed,71.0).x-1.0);
  float crest=base+height*(shape.x+(.10-.06*woods)*rugged);
  float below=crest-ray.y;
  float trees=woods*canopy(angle,seed*113.0,1130.0)*.0016;
  if(cloudDetail>1.5) trees+=woods*canopy(angle,seed*79.0,1820.0)*.001;
  float edge=max(.0004,fwidth(ray.y-crest)*.8);
  float coverage=1.0-smoothstep(-edge,edge,ray.y-crest-trees);
  if(coverage<=0.0) return color;
  vec3 tangent=vec3(-sin(angle),0.0,cos(angle));
  vec3 normal=normalize(vec3(-ray.x*.32,.7,-ray.z*.32)
    -tangent*(shape.y*height*2.2+(folded-.5)*.4));
  float light=max(0.0,dot(normal,sunDirection));
  float fissures=smoothstep(.30,.72,folded);
  vec3 face=rock*(.60+light*.60)*mix(.78,1.13,fissures);
  float forest=woods*smoothstep(.004,.07,below)*(.4+.6*smoothstep(.30,.66,folded));
  face=mix(face,vec3(.052,.087,.032)*(.55+light*.75),forest*.68);
  // Lit/shaded crown clusters break up the foothills without tiling a photo.
  if(cloudDetail>.5 && woods>.1) {
    float crowns=landNoise(circular*590.0+vec2(ray.y*980.0,seed*29.0));
    face*=mix(.96,1.04,crowns)*mix(1.0,.80,trees>0.0&&below<.002?1.0:0.0);
  }
  face=scenicClimate(face);
  float aerial=clamp(hazeAmount+smoothstep(.0,.22,below)*.12,0.0,.92);
  face=mix(face,horizonColor,aerial);
  return mix(color,face,coverage);
}
vec3 scenicLandscape(vec3 color,vec3 ray,float angle) {
  if(ray.y>.34) return color;
  if(ray.y>-.25) {
  color=scenicRidge(color,ray,angle,1.7,.005,.32,.67,vec3(.16,.185,.19),0.0);
  if(cloudDetail>.5) color=scenicRidge(color,ray,angle,5.9,-.005,.20,.43,vec3(.13,.15,.115),.38);
  color=scenicRidge(color,ray,angle,8.1,-.055,.16,.22,vec3(.095,.125,.050),1.0);
  color=scenicRidge(color,ray,angle,13.4,-.125,.16,.08,vec3(.085,.11,.038),1.0);
  }
  if(ray.y<-.018) {
    // World-anchored apron outside the board. It is only a background plane;
    // no navigable ground is created and the native fog branch executes first.
    float distanceToGround=max(0.0,(eye.y+(terrainEdgeEnabled>.5?.005:.025))/-ray.y);
    vec2 p=eye.xz+ray.xz*min(distanceToGround,6000.0);
    vec2 q=p*.105;
    float patches=landDetail(q),fine=landNoise(q*7.7);
    vec3 meadow=mix(vec3(.085,.12,.028),vec3(.16,.18,.060),smoothstep(.28,.78,patches));
    meadow*=mix(.88,1.08,fine);
    // Natural clustered scrub, rather than a regular checkerboard/field grid.
    float scrub=smoothstep(.56,.78,landNoise(q*.43+21.0))*smoothstep(.30,.78,fine);
    meadow=mix(meadow,vec3(.065,.085,.030),scrub*.30);
    meadow=scenicClimate(meadow);
    if(terrainEdgeEnabled>.5){
      float edgeDistance=length(max(max(-p,p-board),vec2(0.0)));
      // Reflect a narrow strip of actual terrain instead of stretching the
      // last pixel into long stripes. It fades before the repetition is visible.
      vec2 edgeUV=p/board;
      edgeUV=vec2(1.0)-abs(vec2(1.0)-abs(edgeUV));
      vec3 edgeColor=texture2D(terrainEdgeMap,clamp(edgeUV,vec2(.003),vec2(.997))).rgb;
      float transition=exp(-edgeDistance*.16);
      meadow=mix(meadow,scenicClimate(edgeColor*.72),transition);
    }
    float outside=length(max(max(-p,p-board),vec2(0.0)));
    float aerial=1.0-exp(-max(0.0,outside-25.0)*.0018);
    meadow=mix(meadow,horizonColor,aerial*.78);
    float groundBlend=smoothstep(.025,.18,-ray.y);
    color=mix(color,meadow,groundBlend);
  }
  return color;
}
`;

