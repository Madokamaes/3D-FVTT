// World-space drop impulses. The two lattices have different orientations,
// scales and clocks. Each event fits inside its own cell, so no neighbour
// loop is needed. Both clocks close exactly on the ocean's 64 second cycle.
export const rainSurface = `
vec3 fvttDropSeed(vec3 key) {
  vec3 p = fract(mod(key, 251.0)*vec3(.1031,.11369,.13787));
  p += dot(p,p.yzx+19.19);
  return fract((p.xxy+p.yzz)*p.zyx);
}
vec2 fvttDrop(vec2 p, float clock, float cycles, float pixel, float rain) {
  vec2 id = floor(p);
  float t = clock + fvttDropSeed(vec3(id,17.0)).z;
  vec3 seed = fvttDropSeed(vec3(id,mod(floor(t),cycles)));
  float age = fract(t);
  vec2 d = fract(p) - (.24+.52*seed.xy);
  float r = length(d);
  float width = .018 + .022*age + .52*pixel;
  float x = (r-.011-(.14+.050*seed.x)*age)/width;
  float impulse = exp(-x*x) - .78*exp(-(x+1.44)*(x+1.44));
  float fade = smoothstep(0.,.085,age)*(1.-smoothstep(.14,1.,age))
    * (1.-smoothstep(.20,.24,r))*(1.-smoothstep(.025,.095,pixel));
  return d/max(.006,r)*impulse*fade*smoothstep(seed.z-.22,seed.z+.16,rain);
}
vec2 fvttRainSlope(vec2 p, float seconds, float pixel, float rain, bool fine) {
  if (pixel>.055 || rain<.001) return vec2(0.);
  mat2 a = mat2(.8,.6,-.6,.8), b = mat2(.96,-.28,.28,.96);
  vec2 slope = fvttDrop(a*p*1.75,seconds*1.5,96.,pixel*1.75,rain)*a;
  if (fine) slope += fvttDrop(b*p*2.62+5.4,seconds*1.875,120.,pixel*2.62,rain)*b;
  return slope*rain;
}
`;
