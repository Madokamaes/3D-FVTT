import { silhouettes } from "./city-field.js";
import { rainSurface } from "./rain-surface.js";
import { skyHash, cloudLayers } from "./cloud-layers.js";
import { harbourSky } from "./harbour-light.js";
import { waterWake } from "./flight-wake.js";

export const SHORE_SEA_LEVEL = -3.20;

// Standalone land/water contract. At the authored waterline the result is
// 0..1 from trough to highest runup. wavePhase advances by 2π per 64 seconds.
export const SHORE_WAVE_GLSL = `
vec3 fvttShorePhases(vec2 worldXZ, float wavePhase) {
  float bend = sin(dot(worldXZ, vec2(.047, .029)) + wavePhase)
             + .63 * sin(dot(worldXZ, vec2(-.093, .036)) - wavePhase);
  float inlet = sin(dot(worldXZ, vec2(.31, -.24)) + 1.7*bend + wavePhase);
  float headland = sin(dot(worldXZ, vec2(.012, -.017)));
  return vec3(6.0, 8.0, 5.0) * wavePhase
       + vec3(bend+.72*inlet, 1.4+headland-.65*bend-.48*inlet, 3.8+.70*bend-headland+.33*inlet);
}
vec3 fvttShoreRidges(vec3 phase) {
  vec3 wave = .5 + .5*cos(phase);
  return wave*wave*wave;
}
float fvttShoreRunup(vec2 worldXZ, float wavePhase) {
  return dot(fvttShoreRidges(fvttShorePhases(worldXZ, wavePhase)), vec3(.54, .29, .17));
}
`;

const shoreWaves = `
// Phase lines wrap around the peninsula. The gradient points into each
// bank and turns south at the cape, with no sign switch across the strait.
// Columns are the world gradients of the two wave coordinates.
vec2 fetchFrame(vec2 p, out mat2 slopes) {
  vec2 delta = vec2(p.x-116.,min(0.,p.y+435.));
  float radius = sqrt(dot(delta,delta)+256.);
  slopes = mat2(-delta/radius,vec2(0.,1.));
  return vec2(-radius,p.y);
}
// Three travelling trochoids. Use the same rest coordinates in both
// stages: offshore triangles can span tens of cells and cannot represent
// the local slope, compression or the position of breaking crests.
vec3 longSwell(vec2 p, float phase, out vec2 offset) {
  const vec2 a = vec2(.093,.041), b = vec2(.131,-.092), c = vec2(.227,.048);
  vec3 angle = vec3(dot(p,a),dot(p,b),dot(p,c)) - vec3(7.,9.,12.)*phase;
  vec3 h = vec3(.46,.192,.114);
  vec3 rise = h*sin(angle), speed = h*cos(angle);
  offset = .66*(normalize(a)*speed.x+normalize(b)*speed.y+normalize(c)*speed.z);
  return vec3(rise.x+rise.y+rise.z, a*speed.x+b*speed.y+c*speed.z);
}
float seaGain(vec2 shelf, float storm) {
  return smoothstep(.024,.47,shelf.x)*shelf.y*(1.+.73*storm);
}

${SHORE_WAVE_GLSL}
vec3 borePhases(vec2 p, float shore, float phase) {
  // Higher spatial frequency in shallow water shortens the wave and slows
  // its shoreward travel without changing the clock at the waterline.
  float shelf = 16.0*shore + 1.6*(1.0-exp(-shore*8.0));
  return fvttShorePhases(p, phase) + shelf*vec3(1.0, 1.27, .76);
}
float surfExposure(vec2 bank) {
  return smoothstep(.08, .64, bank.y) * (1.0-smoothstep(.15, .39, bank.x));
}
float breakerAmplitude(float shore, float exposure, float storm) {
  return exposure*smoothstep(0.0, .075, shore)*(.54 + .43*storm);
}
`;

const varyings = `
varying vec3 point, pigment;
// With MSAA the fragment centre can lie outside a narrow shoreline
// triangle. Sample its shelf at a covered location, including at the horizon.
centroid varying vec2 bank;
varying vec2 restXZ, shoreward, seaOrigin;
varying float basin;
uniform float wavePhase, storminess;
`;

export const livingSeaVertex = `
${varyings}
#include <fog_pars_vertex>
#ifndef BOARD_POOL
attribute vec2 shoreDirection;
${shoreWaves}
#endif
void main() {
  point = (modelMatrix * vec4(position, 1.0)).xyz;
  restXZ = point.xz;
  seaOrigin = modelMatrix[3].xz;
  shoreward = vec2(0.0);
  #ifdef BOARD_POOL
    basin = 1.0;
    bank = vec2(.0);
    pigment = vec3(.12, .31, .27);
  #else
    basin = position.y < -3.32 ? 1.0 : 0.0;
    bank = clamp(uv, 0.0, 1.0);
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
      pigment = color.rgb;
    #else
      pigment = vec3(.12, .26, .29);
    #endif
    if (basin < .5) {
      vec2 heading = (mat3(modelMatrix)*vec3(shoreDirection.x, 0.0, shoreDirection.y)).xz;
      shoreward = heading / max(length(heading), .0001);
      float storm = clamp(storminess, 0.0, 1.0);
      vec2 shift;
      mat2 slopes;
      vec2 fetch = fetchFrame(restXZ-seaOrigin,slopes);
      vec3 swell = longSwell(fetch, wavePhase, shift);
      shift = slopes*shift;
      point += vec3(shift.x,swell.x,shift.y)*seaGain(bank,storm);
      float amplitude = breakerAmplitude(bank.x, surfExposure(bank), storm);
      if (amplitude > 0.0) {
        vec3 phase = borePhases(restXZ, bank.x, wavePhase);
        float ridge = dot(fvttShoreRidges(phase), vec3(.54, .29, .17));
        point.y += amplitude*(ridge - .3125);
        point.xz += shoreward*amplitude*.36*dot(sin(phase), vec3(.54, .29, .17));
      }
    }
  #endif
  vec4 mvPosition = viewMatrix * vec4(point, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const livingSeaFragment = `
${varyings}
${waterWake}
uniform vec3 sunDirection, horizonColor, zenithColor, cloudLight, cloudShade;
uniform vec4 cloudMotion;
uniform float night, overcast, starVisibility, cloudDetail, harbourLight, panoramaEnabled;
uniform float hdrOutput, sunScale, moonScale, dusk, rainIntensity, lightningFlash;
uniform float volumetricClouds;
uniform vec3 lightningDirection;
uniform sampler2D panorama, depthTexture;
uniform bool hasWaterDepth;
uniform float cameraNear, cameraFar;
uniform vec2 resolution;
#include <fog_pars_fragment>
${skyHash}
${cloudLayers}
#ifdef FVTT_CITY_SEA
${silhouettes}
uniform vec2 ward;
#endif
#ifdef FVTT_COASTERS
uniform sampler2D boatCells;
uniform vec4 boatAnchors[48];
#endif
#define FVTT_ROUGH_SEA
${harbourSky}
${rainSurface}
${shoreWaves}

// Vertical displacement, slope and curvature proxy for an asymmetric
// wind wave. Filter both the carrier and its second harmonic before use.
vec4 windWave(vec2 p, vec2 k, float angle, float steepness, vec2 footprint) {
  float span = dot(abs(k),footprint);
  float resolved = 1.-smoothstep(.65,2.9,span);
  float theta = dot(p,k)+angle;
  float s = sin(theta), c = cos(theta);
  float sharp = .32*(1.-smoothstep(.32,1.45,span));
  float h = s+sharp*(s*s-.5);
  float slope = c*(1.+2.*sharp*s);
  return resolved*steepness*vec4(h/length(k),normalize(k)*slope,s);
}

// Periodic only along the direction of advection. The gradient is
// continuous as the 64 s simulation clock rolls over.
vec3 windNoise(vec2 p, float cycle) {
  vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  vec2 x = mod(i.xx+vec2(0,1),cycle);
  vec2 y = mod(i.yy+vec2(0,1),251.);
  vec4 n = fvttCloudHash4(x.xyxy+157.*y.xxyy);
  vec2 row = mix(n.xz,n.yw,u.x);
  return vec3(mix(row.x,row.y,u.y),6.*f*(1.-f)*vec2(mix(n.y-n.x,n.w-n.z,u.y),row.y-row.x));
}

vec2 cellSeed(vec2 id) {
  // Wrap the lattice before hashing to keep precision far along the strait.
  vec2 cell = mod(id, 251.0);
  float seed = dot(cell, vec2(1.0, 157.0));
  return vec2(hash(seed), hash(seed + 71.0));
}

// F2-F1 gives continuous filaments around irregular cells. Average away
// the network once the footprint can no longer resolve the cell spacing.
float cellLace(vec2 p, float width, float footprint) {
  if (footprint >= .68) return 0.0;
  vec2 id = floor(p), f = fract(p);
  vec2 nearest = vec2(8.0);
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      vec2 tile = vec2(float(x), float(y));
      vec2 delta = tile + .10 + .80*cellSeed(id + tile) - f;
      float d = dot(delta, delta);
      nearest.y = min(nearest.y, max(nearest.x, d));
      nearest.x = min(nearest.x, d);
    }
  }
  float edge = sqrt(nearest.y) - sqrt(nearest.x);
  float aa = max(.012, footprint*.65);
  float line = 1.0 - smoothstep(max(0.0, width-aa), width+aa, edge);
  return line * (1.0-smoothstep(.18, .68, footprint));
}

float eyeDepth(float z) {
  if (isOrthographic) return mix(cameraNear, cameraFar, z);
  return cameraNear*cameraFar / (cameraFar*(1.0-z) + cameraNear*z);
}

float bottomDepth(float estimate) {
  if (hasWaterDepth && cameraNear > 0.0 && cameraFar > cameraNear) {
    vec2 size = resolution;
    if (min(size.x, size.y) <= 0.0) size = vec2(textureSize(depthTexture, 0));
    float bottom = texture2D(depthTexture, gl_FragCoord.xy / max(size, vec2(1.0))).r;
    float surface = gl_FragCoord.z;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      bottom = 1.0 - bottom;
      surface = 1.0 - surface;
    #endif
    if (bottom >= surface && bottom < 1.0) {
      float thickness = eyeDepth(bottom) - eyeDepth(surface);
      // Keep real contact depth along the hull even over deep water.
      estimate = mix(estimate, min(thickness, 60.0), 1.-.06*smoothstep(.38,1.4,thickness));
    }
  }
  return estimate;
}

float shallowCaustics(vec2 p, vec3 normal, float depth, float footprint) {
  if (depth > 4.5 || sunDirection.y <= .02) return 0.0;
  // Project a refracted sunlight ray onto the estimated bottom plane.
  vec3 ray = refract(-sunDirection, normal, 1.0/1.333);
  vec2 bed = p + ray.xz * min(depth/max(.18, -ray.y), 4.0);
  float phase = wavePhase;
  vec2 drift = vec2(sin(2.0*phase), cos(3.0*phase));
  float first = cellLace(bed*2.4 + drift*.46, .068, footprint*2.4);
  if (cloudDetail < 1.5) return .64*first;
  vec2 crossed = mat2(.8, .6, -.6, .8)*bed;
  float second = cellLace(crossed*4.1 - drift*.32, .051, footprint*4.1);
  return .40*first + .24*second + .80*first*second;
}

float surfFoam(vec2 p, vec3 phase, float exposure, float footprint, float storm) {
  vec2 drift = vec2(sin(wavePhase), cos(wavePhase));
  float broken = cloudNoise(p*.58 + drift).x;
  float fleck = cloudNoise(p*2.7 - drift).x;
  vec3 ridge = fvttShoreRidges(phase + (broken-.5)*.65);
  float breaker = smoothstep(.39-.08*storm, .77, dot(ridge, vec3(.54, .29, .17)));
  float runup = fvttShoreRunup(p, wavePhase);
  // Carry foam up the beach first, then let the thinning tail retreat. Reset the advection only when that train's foam has dissolved.
  vec2 age = fract(phase.xy/6.2831853);
  vec2 wake = smoothstep(vec2(.015), vec2(.14), age)*(1.0-smoothstep(vec2(.32), vec2(.83), age));
  vec2 warp = vec2(sin(p.y*.47+wavePhase), cos(p.x*.34-wavePhase))*.24
            + vec2(broken-.5, fleck-.5)*vec2(.82, .23);
  vec2 laceCoord = p+warp+shoreward*.46*sin(dot(p,vec2(.39,-.67))+wavePhase);
  // Turbulent backwash breaks into patches with thin, ragged edges.
  vec2 wash = age*(1.-1.12*age);
  float threads = cloudNoise(laceCoord*1.83-shoreward*wash.x*4.5).x;
  float bubbles = cloudNoise((p+warp)*5.7-shoreward*wash.y*6.3).x;
  // Each train's coordinate resets only while its own wake is invisible.
  threads = mix(broken,threads,wake.x);
  bubbles = mix(fleck,bubbles,wake.y);
  bubbles = mix(bubbles,.5,smoothstep(.04,.19,footprint));
  float suds = .64*threads+.36*bubbles;
  float lace = (1.-smoothstep(.035,.18,abs(suds-.53)))*wake.x;
  float swash = (lace*.22+smoothstep(.46,.74,suds)*wake.y*.54)
              * (1.-smoothstep(.06,.26,bank.x))*smoothstep(.15,.69,.6*broken+.4*fleck);
  float core = breaker*smoothstep(.19,.68,.44*broken+.24*fleck+.32*bubbles);
  float waterline = smoothstep(.0, .022, bank.x + .012*runup);
  return clamp((core + swash)*exposure*waterline*(1.0+.48*storm), 0.0, .95);
}

void main() {
  vec2 p = restXZ, footprint = fwidth(p);
  float pixel = max(footprint.x, footprint.y);
  float storm = clamp(storminess, 0.0, 1.0);
  float clock = wavePhase*(64./6.283185307);
  vec2 drift = vec2(sin(3.*wavePhase),cos(2.*wavePhase));
  float gust = cloudNoise(p*.068 + drift).x;
  vec2 bend = vec2(gust,cloudNoise(p*.089+17.+drift.yx).x)-.5;
  vec3 view = normalize(cameraPosition-point);
  // First-order parallax for the unresolved wind waves. Keep it bounded
  // near the horizon and taper it at the waterline and in still basins.
  mat2 slopes;
  vec2 fetch = fetchFrame(p-seaOrigin,slopes);
  #ifdef BOARD_POOL
    fetch = p;
    slopes = mat2(1.);
  #endif
  vec2 q = fetch+3.6*bend;
  #ifdef FVTT_CITY_SEA
    // Keep the long displacement in the hull simulation's wave frame. The
    // shorter trains cross the strait, so they must not inherit its radial
    // singularity at the headland. Break crests into coherent wind patches.
    vec3 eddy=windNoise(p*.041-vec2(clock*.25,0.),16.);
    vec3 tide=windNoise(p*vec2(.097,.13)+drift*.52-vec2(clock*.5,0.),32.);
    vec2 capillary=vec2(eddy.x-.5,tide.x-.5);
    q=p+4.7*capillary+1.16*bend;
    gust=.3*gust+.39*tide.x+.31*eddy.x;
    mat2 oceanSlope=slopes;
    slopes=mat2(1.);
  #endif
  float relief = .19*sin(dot(q,vec2(.47,.16))-17.*wavePhase)
               + .067*sin(dot(q,vec2(.67,-.32))-22.*wavePhase+1.4);
  q += (view.xz*slopes)*relief*seaGain(bank,storm)/max(.38,view.y);
  vec2 span = max(footprint,fwidth(q));
  vec2 shift;
  vec3 swell = longSwell(fetch,wavePhase,shift)*seaGain(bank,storm)*(1.-basin);
  float strength = mix(.48+.52*bank.y,.13,basin)*(1.+.53*storm);
  vec4 primary = windWave(q,vec2(.47,.16),-17.*wavePhase,.092,span);
  #ifdef FVTT_CITY_SEA
    swell.x*=.46;
    swell.yz=oceanSlope*swell.yz*.695;
    strength*=.88+.32*tide.x;
    primary*=.39;
    primary+=windWave(q,vec2(.31,-.42),2.4*eddy.x-18.*wavePhase,.04,span);
    primary+=windWave(p+5.2*bend,vec2(-.21,.61),tide.x*4.2-21.*wavePhase,.037,span);
  #endif
  vec4 wind = primary;
  wind += windWave(q,vec2(.67,-.32),-22.*wavePhase+1.4,.049,span);
  wind += windWave(q,vec2(.89,.69),-27.*wavePhase+gust,.038,span);
  wind += windWave(q,vec2(1.57,.19),-32.*wavePhase+2.*bend.y,.032,span);
  wind *= strength;
  // Compression concentrates slopes on the leading face of a wave.
  vec2 grad = slopes*(swell.yz+wind.yz)/(1.-clamp(.16*swell.x+wind.w,-.32,.40));
  float exposure = surfExposure(bank)*(1.0-basin);
  vec3 phase = borePhases(p, bank.x, wavePhase);
  float crest = dot(fvttShoreRidges(phase), vec3(.54, .29, .17));
  // Recover the slope of the same curved crest that displaces the mesh.
  // The baked distance field changes scale and direction around headlands.
  float height = breakerAmplitude(bank.x, exposure, storm)*(crest-.3125);
  vec2 dx = dFdx(p), dy = dFdy(p);
  float hx = dFdx(height), hy = dFdy(height);
  float det = dx.x*dy.y - dx.y*dy.x;
  if (exposure > .001 && abs(det) > 1.e-10) {
    grad += clamp((hx*vec2(dy.y,-dy.x) + hy*vec2(-dx.y,dx.x))/det, -.8, .8);
  }
  // Rotate the short bands away from the noise lattice and stretch
  // them across the wind. Advect the breakup with the advancing fronts.
  mat2 axis = mat2(.928,-.372,.372,.928);
  #ifdef FVTT_CITY_SEA
    vec2 windUV=axis*mix(p,q,.35);
  #else
    vec2 windUV=axis*mix(fetch,q,.34);
  #endif
  vec3 grain = windNoise(windUV*vec2(.92,.43)-vec2(clock,0.)+.42*bend,64.);
  vec2 facets = q+.28*grain.yz+.42*bend.yx;
  vec2 facetPixel = max(span,fwidth(facets));
  vec2 micro = windWave(facets,vec2(3.21,.76),-45.*wavePhase,.033,facetPixel).yz;
  micro += windWave(facets,vec2(4.47,-2.28),-57.*wavePhase,.023,facetPixel).yz;
  // Short, crossing gravity waves and the finer capillary band travel
  // at different phase speeds. Both disappear below the pixel footprint.
  float packet = 3.5*grain.x+2.*gust;
  micro += windWave(facets,vec2(7.37,3.58),packet-71.*wavePhase,.037,facetPixel).yz;
  micro += windWave(facets,vec2(9.22,-1.45),-packet-78.*wavePhase,.026,facetPixel).yz;
  vec3 chop = windNoise(windUV*vec2(4.16,2.27)+grain.yz*.44-vec2(clock*3.,0.),192.);
  float fine = 1.-smoothstep(.055,.29,pixel);
  micro += (.064*chop.yz*axis)*fine + (.035*grain.yz*axis)*(1.-smoothstep(.29,1.2,pixel));
  if (cloudDetail>.5 && pixel<.115) {
    vec3 catspaw = windNoise(windUV*vec2(13.7,8.2)+.43*chop.yz-vec2(clock*5.,0.),320.);
    micro += .042*catspaw.yz*axis*(1.-smoothstep(.014,.115,pixel));
  }
  micro *= mix((.61+.77*gust)*(1.+.52*storm),.23,basin);
  micro = slopes*micro;
  micro += .13*fvttRainSlope(p,clock,pixel,rainIntensity,cloudDetail>1.5);
  #ifdef FVTT_CITY_SEA
    vec2 patches=windNoise(windUV*vec2(.47,.21)+capillary-vec2(clock*.5,0.),32.).yz;
    grad+=.05*patches*axis*(1.-smoothstep(1.,4.6,pixel))*(.5+.72*gust);
    micro*=.85+.52*eddy.x;
  #endif
  vec3 slipWave = uFlightCount>0 ? fvttWaterWake(point) : vec3(0.);
  grad += micro - slipWave.xy;
  vec3 normal = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 reflected = reflect(-view, normal);
  reflected.y = max(.025,reflected.y);
  // Integrate sharp stellar emitters over ripple-scale normals. Large swells
  // still steer the reflection, fine capillaries break it up instead of aliasing.
  vec2 stellarSlope = grad - .78*micro;
  vec3 starRay = reflect(-view, normalize(vec3(-stellarSlope.x,1.0,-stellarSlope.y)));
  vec3 sky = harbourRadiance(normalize(reflected), true, point, vec2(0),starRay);
  // Filter the reflected sky toward hemispherical irradiance as the
  // surface roughens. Preserve the warm horizon but break up cloud cutouts.
  vec3 ambient = mix(horizonColor,zenithColor,smoothstep(.03,.83,reflected.y));
  ambient = mix(ambient, mix(cloudShade,cloudLight,.43),overcast*.72);
  sky = mix(sky,ambient,.61+.19*rainIntensity+.10*(1.-fine));
  #ifdef FVTT_CITY_SEA
    vec3 shoreRay=normalize(mix(reflected,reflect(-view,vec3(0.,1.,0.)),.39));
    float clarity=(1.-smoothstep(.26,1.41,pixel))*(1.-.24*storm);
    if(clarity>.015 && shoreRay.y<.89){
      vec3 harbour=cityReflection(point,shoreRay,sky,161.,.93,night,1.-overcast);
      sky=mix(sky,harbour,.87*clarity);
    }
  #endif
  float grazing = 1.0-clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = .022 + (.96-.17*storm)*pow(grazing, 4.6);

  float estimate = mix(.045 + 23.0*pow(clamp(bank.x,0.,1.), 1.65), 3.8, basin);
  #ifdef BOARD_POOL
    estimate = .48;
  #endif
  float waterDepth = bottomDepth(estimate);
  // The offshore end of the terrain mesh can drop out of the depth pass.
  // Use the continuous coastal shelf for colour, retaining contact depth for opacity.
  float colorDepth = mix(estimate + .28*clamp(waterDepth-estimate,-2.0,2.0), waterDepth, basin);
  vec3 transmittance = exp(-colorDepth * vec3(.32, .13, .080));
  vec3 bed = mix(vec3(.16, .275, .29), pigment, .20)*transmittance;
  float shelf = 1.-smoothstep(.65,12.,colorDepth);
  vec3 scatter = mix(vec3(.009,.062,.104),vec3(.024,.215,.185),shelf);
  vec3 body = bed+scatter*(1.-transmittance);
  float ridge = clamp(.5+.52*swell.x+1.6*wind.x+.84*wind.w,0.,1.);
  float facing = dot(normal,sunDirection);
  // Scattering is stronger through the thin sunlit wall of a crest.
  // Keep a broad sky lobe under cloud cover so the slopes remain legible.
  float light = .30+.72*ridge+.28*gust;
  light += (1.38*(facing-sunDirection.y)-.62*dot(grad,vec2(.88,.47)))*(1.-.65*basin);
  light = max(.14,light);
  body *= light*mix(vec3(1.),vec3(.68,.66,.66),overcast);
  body *= mix(vec3(1.),vec3(.075,.135,.22),night)*(1.-.39*storm);
  float sunlit = (1.0-night)*(1.0-.92*overcast)*smoothstep(.015, .46, sunDirection.y);
  if (waterDepth < 8.0 && sunlit > .001 && pixel < .29)
    body += vec3(.32, .48, .40)*shallowCaustics(p, normal, waterDepth, pixel)*sunlit*exp(-.76*waterDepth);

  float reflection = mix(.033,.15,night)+.034*rainIntensity;
  vec3 col = mix(body,sky,fresnel+(1.-fresnel)*reflection);
  #ifdef FVTT_CITY_SEA
    float shelter=textureLod(cityField,surveyUV(p),1.77).r;
    float coastShade=smoothstep(.049,.163,shelter);
    float shallows=1.-smoothstep(.06,.37,bank.x);
    col*=1.-.26*coastShade;
    col+=vec3(.004,.024,.014)*shallows*(1.-night);
    col=mix(col,sky,.076+.14*pow(grazing,2.));
  #endif
  float horizon = exp(-reflected.y*reflected.y*6.5);
  col += mix(horizonColor,cloudLight,.27)*horizon*(.10+.15*storm)*(1.-.66*fresnel);
  float openCrest = smoothstep(.52,1.,ridge)*bank.y*(1.-basin);
  float thinRidge = max(exposure*crest,openCrest);
  float backlight = pow(clamp(dot(view, -sunDirection + normal * 0.45), 0.0, 1.0), 3.2);
  vec3 jade = mix(vec3(.06, .54, .38), vec3(.62, .28, .09), dusk);
  jade = mix(jade, vec3(.004, .016, .028), night);
  col += jade * thinRidge * backlight * (.075+.19*grazing)*(1.0-.87*overcast);

  // Integrate the narrow facet lobe over its normal footprint. Unresolved
  // ripples lose peak energy before HDR bloom sees them.
  vec3 halfAngle = normalize(view+sunDirection);
  vec3 miss = normal-halfAngle;
  float variance = .00072 + min(.021, dot(fwidth(normal), fwidth(normal))*.27);
  float sparkle = exp(-dot(miss, miss)/variance)*(.00072/variance);
  sparkle *= 1.0-smoothstep(.18, .60, pixel);
  vec3 glintTint = mix(vec3(1.0, .79, .48), vec3(1.0, .46, .16), dusk);
  glintTint = mix(glintTint, vec3(.76, .88, 1.0), night);
  col += glintTint*sparkle*(hdrOutput > .5 ? mix(2.2, 1.55, night) : .88)*pow(1.-overcast,2.);

  float foam = 0.0;
  if (exposure > .001 && pixel < 2.0)
    foam = surfFoam(p, phase, exposure, pixel, storm)*(1.0-smoothstep(.6, 2.0, pixel));
  #ifndef BOARD_POOL
    // Keep a broken, dissolving line at actual intersections when opaque
    // depth is available, including structures outside the baked surf band.
    float contact = (1.0-smoothstep(.07,.38,waterDepth))*(1.0-basin);
    // Whitecaps form on individual compressing wave fronts. Never gate
    // whole triangles on interpolated height, especially under storm light.
    float compression = wind.w+.062*swell.x;
    float breaking = smoothstep(.109-.012*storm,.232,compression)*bank.y*(1.-basin);
    float breakup = smoothstep(.38,.76,.36*grain.x+.64*chop.x);
    float froth = contact*(.08+.56*breakup);
    #ifdef FVTT_COASTERS
      // The same moving transform used by the vessel batches. A low,
      // broken meniscus and the keel shadow follow the displaced hull.
      int id=int(texture2D(boatCells,surveyUV(point.xz)).r*255.+.5)-1;
      if(id>=0 && id<48){
        vec4 vessel=boatAnchors[id];
        vec2 r=point.xz-vessel.xy;
        vec2 q=vec2(dot(r,vec2(vessel.w,-vessel.z)),dot(r,vessel.zw))/max(.01,dot(vessel.zw,vessel.zw));
        float along=clamp((q.y+3.07)/6.47,0.,1.);
        float beam=.702*pow(max(0.,sin(along*3.14159)),.707)*(1.047-.19*along);
        float keel=length(vec2(max(0.,abs(q.x)-beam),max(0.,abs(q.y-.165)-3.235)));
        float wash=1.-smoothstep(.037,.21+.083*storm,abs(keel-.081+.089*(grain.x-.5)));
        froth+=wash*(.035+.34*breakup)*smoothstep(.26,.67,grain.x)*(.73+.63*storm);
        col*=.48+.52*smoothstep(.0,.68,keel);
      }
    #endif
    if (breaking>.001 && pixel<.62) {
      // Follow a narrow strip on the forward face, trailing off in the
      // lee. Cross-wind breakup keeps individual white horses separate.
      float front = dot(primary.yz,vec2(.95,.32)) + .033*(grain.x-.5)+.018*(chop.x-.5);
      float lip = 1.-smoothstep(.003,.024+.012*storm,abs(front+.028));
      float wake = 1.-smoothstep(.0,.081,abs(front-.008));
      vec2 foamUV = windUV*vec2(13.6,7.7)+grain.yz*.48-vec2(clock*7.,0.);
      float pores = mix(.5,windNoise(foamUV+.44*chop.yz,448.).x,fine);
      float film = smoothstep(.29,.73,.46*grain.x+.32*chop.x+.22*pores);
      float spray = (lip+.21*wake*breakup)*film*(.52+.42*storm)*smoothstep(.21,.76,pores);
      froth += spray*breaking*(1.-smoothstep(.12,.62,pixel));
    }
    foam = max(foam,min(.9,froth)*(1.-smoothstep(.19,.93,pixel)));
  #endif
  #ifdef FVTT_CITY_SEA
    // Only the water surrounding the drowned district. The packed survey
    // holds the actual facade heights and the gilt windows in its sea cells.
    vec2 arcades=point.xz-vec2(359.,105.);
    if(max(ward.x,ward.y)>.004 && abs(arcades.x)<38. && abs(arcades.y)<31.) {
      vec2 ray=mix(-view.xz,reflected.xz,.63)*min(13.,3.8/max(.18,reflected.y));
      vec2 tile=point.xz+normal.xz*2.33;
      vec3 glow=vec3(0.);
      for(int i=0;i<5;i++){
        float f=(float(i)+.33)*.2;
        vec2 q=tile+ray*f;
        vec2 wall=textureLod(cityField,surveyUV(q),.34+.811*f).ba;
        float gate=smoothstep(-1.,3.,ward.x*82.-length(q-vec2(317.,105.))-.74*f*5.8);
        float signal=max(gate*.79,ward.y*.66);
        float h=smoothstep(-.04,.083,wall.x-.49*f);
        glow+=signal*h*mix(vec3(.041,.56,.69),vec3(1.2,.68,.23),wall.y);
      }
      col+=glow*(.039+.068*fresnel)*(.64+.81*normal.x)*(1.-foam);
    }
  #endif
  foam=max(foam,slipWave.z*(.78+.22*grain.x));
  col = mix(col, mix(vec3(.80, .88, .83), vec3(.050,.078,.115), night)*(1.0-.45*overcast), foam);
  col += clamp(lightningFlash, 0.0, 1.0)*vec3(.38, .48, .65)*(.22+.78*fresnel);

  float shoreCover = mix(smoothstep(0.0, .055, bank.x), 1.0, basin);
  float opacity = 1.0-exp(-.18*mix(colorDepth, waterDepth, .28));
  float alpha = mix(.08 + .92*opacity, 1.0, max(fresnel, foam));
  alpha = mix(alpha, 1.0, smoothstep(8.0, 21.0, colorDepth));
  #ifdef FVTT_CITY_SEA
    alpha=max(alpha,.83+.17*smoothstep(.01,.18,bank.x));
  #endif
  alpha *= mix(.16, 1.0, shoreCover);
  #ifdef BOARD_POOL
    alpha = max(alpha, .26);
  #endif
  #ifdef USE_FOG
    float distanceToEye = length(cameraPosition-point);
    #ifdef FOG_EXP2
      float haze = 1.0-exp(-pow(distanceToEye*fogDensity/2.9, 2.0));
    #else
      float haze = smoothstep(fogNear, fogFar*2.9, distanceToEye);
    #endif
    col = mix(col, horizonColor, .78*haze);
  #endif
  gl_FragColor = vec4(col, alpha);
  // fvtt_height_fog_fragment
  if (hdrOutput < .5) {
    #include <colorspace_fragment>
  }
}
`;
