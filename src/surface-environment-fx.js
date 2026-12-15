import { Material, ShaderChunk, Vector3, Vector4 } from "three";

import { silhouettes } from "./city-field.js";
import { SHORE_WAVE_GLSL } from "./water-shaders.js";
import { rainSurface } from "./rain-surface.js";
import { ensureSharedWorldPos } from "./camera-occlusion-fade.js";
import { GARRISON_GROUND } from "./scene-materials.js";
import groundData from "./data/garrison-ground.json" with { type: "json" };

const prefix = "fvtt-surface-environment-v3";
const owners = new WeakMap();
const cityPaving = /^(?:City orchard ground|City Proconnesian marble|City \/ (?:cobblestone_floor_08|Marble009|marble_01|grey_stone_path|stone_pathway_02|grassy_cobblestone))$/;
const peninsulaGround = new Set(["PeninsulaGround", "LandVerge"]);
const peninsulaBasins = Object.fromEntries(Object.entries(groundData.basins)
  .map(([key, records]) => [key, new Float32Array(records.flat())]));
const waterSurfaceName = /(?:^|[ _.-])(?:water|ocean|sea)(?:[ _.-]*(?:surface|plane|material))?(?:[ _.-]*\d+)?$/i;
const unit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const LIGHT_POOL_LEVEL = .22, STORM_POOL_LEVEL = .74;

function nextPoolLevel(level, weather, seconds) {
  if (weather === "storm") return Math.min(STORM_POOL_LEVEL, level + seconds * STORM_POOL_LEVEL / 75);
  const target = weather === "rain" ? LIGHT_POOL_LEVEL : 0;
  const remaining = level - seconds * STORM_POOL_LEVEL / 95;
  return remaining > target + 1e-6 ? remaining : target;
}

const declarations = `
#define FVTT_CLOUD_FINE (uFxQuality > 1.5)
uniform float uFxQuality;
uniform float uFxEnabled, uSeaLevel, uWavePhase, uRainWetness, uRainIntensity, uRainPoolLevel, uRainVisibleOnly, uFxTime;
uniform vec3 uFxSunDirection, uFxWeather, uRainHorizon, uRainZenith, uRainCloudLight;
uniform vec4 uFxCloudMotion;
float fvttFxHash(vec2 p) {
  vec3 q = fract(mod(p.xyx,251.)*vec3(.1031,.11369,.13787));
  q += dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float fvttFxNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  t = t*t*(3.0 - 2.0*t);
  return mix(mix(fvttFxHash(i), fvttFxHash(i+vec2(1,0)), t.x),
             mix(fvttFxHash(i+vec2(0,1)), fvttFxHash(i+1.0), t.x), t.y);
}
#ifdef FVTT_RAIN_BASINS
${SHORE_WAVE_GLSL}
uniform vec4 fvttRainBasins[FVTT_RAIN_BASINS];
float fvttBasinDepth(vec3 pos) {
  float cost = 1.0;
  for (int i = 0; i < FVTT_RAIN_BASINS; ++i) {
    vec4 basin = fvttRainBasins[i]; // world XZ, floor elevation, lowest rim above the floor
    vec2 offset = pos.xz - basin.xy;
    float radiusCost = dot(offset, offset) * .22;
    if (radiusCost < cost) {
      float head = min(.048, .80*basin.w);
      float rise = max(0.0, pos.y-basin.z) / head;
      cost = min(cost, .035 + .29*fvttFxHash(basin.xy) + max(radiusCost, rise));
    }
  }
  return 1.0 - cost;
}
#endif
#ifdef FVTT_RAIN_GROUND
${rainSurface}
// Blend fixed drainage directions instead of rotating the entire noise
// field per triangle. A change of grade cannot shift the channel origins.
float fvttRillBand(vec2 q, float pixel, float width) {
  float groove = abs(fvttFxNoise(q*vec2(2.63,.62))-.5);
  float aa = min(.19,.052+pixel*1.55);
  return 1.-smoothstep(width-aa,width+aa,groove);
}
float fvttRill(vec2 p, vec2 down, float warp, float stone, float pixel) {
  vec2 q = p+.30*vec2(warp, fvttFxNoise(p*1.6+37.))+.084*vec2(stone,warp);
  vec2 diag = mat2(.707,-.707,.707,.707)*q;
  vec4 alignment = abs(vec4(down, .707*(down.x+down.y), .707*(down.x-down.y)));
  vec4 weight = smoothstep(vec4(.68),vec4(1.),alignment);
  float width = .012+.078*warp;
  float rill = 0.;
  if (weight.x>.0) rill += weight.x*fvttRillBand(q.yx,pixel,width);
  if (weight.y>.0) rill += weight.y*fvttRillBand(q,pixel,width);
  if (weight.z>.0) rill += weight.z*fvttRillBand(diag.yx,pixel,width);
  if (weight.w>.0) rill += weight.w*fvttRillBand(diag,pixel,width);
  return min(1.,rill)*smoothstep(.31,.73,.62*warp+.38*stone);
}
vec2 fvttCurrent(vec2 p, vec2 down, float bed, float grade, float pixel) {
  // A front of constant phase travels towards lower potential. Two
  // advected layers break it up without restarting at cell boundaries.
  float phase = bed*103.+uFxTime*5.2;
  float resolved = 1.-smoothstep(.75,3.,pixel*103.*grade);
  vec2 crossFlow = vec2(-down.y,down.x);
  vec2 q = p*vec2(6.8,7.5);
  // Crossfade two short advections. The offsets stay local even after
  // hours of play, including where the drainage map bends sharply.
  float t = fract(uFxTime*.72);
  float a = fvttFxNoise(q-down*(t*3.6));
  float b = fvttFxNoise(q-down*(fract(t+.5)*3.6)+21.7);
  a = mix(a,b,abs(2.*t-1.));
  b = fvttFxNoise(q*1.83+a*.87);
  float wave = sin(phase+3.*a+1.5*b)*resolved;
  return down*(.074*wave+.14*(b-.5)) + crossFlow*(.15*(a-.5)+.06*(b-.5));
}
#endif`;

// Track B supplies this same six-argument function. Motion.xy is advection
// in noise space and motion.zw is the independent octave deformation.
const defaultCloud = `
float fvttSampleCloudShadow(vec3 pos, vec3 sun, vec4 motion, float cover, float night, float storm) {
  vec2 projected = pos.xz + sun.xz * max(0.0, 90.0 - pos.y) / max(.04, sun.y);
  vec2 p = projected * .022 + motion.xy;
  float mass = .67*fvttFxNoise(p) + .33*fvttFxNoise(p*2.02 + vec2(17,9) + motion.zw);
  return smoothstep(.38-.12*cover,.64-.12*cover,mass) * (.72-.46*cover)
    * (1.0-.91*night) * (1.0-.65*storm) * smoothstep(.04,.18,sun.y);
}`;

const surfaceResponse = `
float fvttPool = 0.0;
vec2 fvttAccess = vec2(1.0);
#ifdef FVTT_SKY_VOLUME
  if (uFxEnabled > .5 && uFxQuality > .5) {
    // Bias towards the open side of the surface to avoid sampling inside
    // the masonry. The height axis is the texture's last coordinate.
    vec3 outward = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
    vec3 at = fvttSharedWorldPos + outward*.29;
    fvttAccess = texture(fvttSkyAccess, at.xzy / fvttSkySpan).rg;
  }
#endif
#ifdef FVTT_RAIN_GROUND
  float fvttFilm = 0.0;
  vec2 fvttRainSlopeXZ = vec2(0.);
#endif
#ifndef FVTT_DISTANT_LAND
if (uFxEnabled > .5 || uRainVisibleOnly > .5) {
  vec3 worldN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
  vec2 p = fvttSharedWorldPos.xz;
  float height = fvttSharedWorldPos.y - uSeaLevel;
  if (uFxEnabled > .5 && height > -.15 && height < .65) {
    float edge = .37+.12*(fvttFxNoise(p*2.8)-.5);
    #ifdef FVTT_RAIN_BASINS
      edge += .25*fvttShoreRunup(p,uWavePhase);
    #endif
    float wet = smoothstep(-.15,-.08,height) * (1.0-smoothstep(edge-.085,edge+.065,height));
    diffuseColor.rgb *= mix(1.0, .58, wet);
    roughnessFactor = mix(roughnessFactor, min(.12,roughnessFactor), wet);
  }
  if (uRainWetness > 0.0 || uRainPoolLevel > 0.0) {
    float visibleRain = uFxEnabled;
    #if defined(FVTT_MAPPED_RAIN) && defined(FVTT_BOARD_VISION)
      if (uRainVisibleOnly > .5 && fvttVisionMode > .5)
        visibleRain = step(.5,fvttSeenAt(p).r);
    #endif
    float exposure = visibleRain*smoothstep(-.18,.94,worldN.y)*fvttAccess.g;
    #ifdef FVTT_RAIN_GROUND
      // Ignore the grain in the PBR normal map. Only the triangle and the
      // authored shallow drainage bed contribute to the hydraulic grade.
      vec3 fxDx = dFdx(fvttSharedWorldPos), fxDy = dFdy(fvttSharedWorldPos);
      float fxPixel = max(length(fxDx.xz),length(fxDy.xz));
      vec3 groundFace = normalize(cross(fxDx,fxDy));
      vec3 flowFace = groundFace;
      float bedDrop = 0.;
    #endif
    #ifdef FVTT_CITY_GROUND
      // B is shallow channel depth, A is accumulated rainfall. Sample in
      // cells even on rotated stonework and across seams in the old atlas.
      vec2 trench=texture2D(cityField,surveyUV(p)).ba;
      vec2 wake=vec2(0.);
      float spill=0.;
      if(uRainIntensity>.001 && fxPixel<.096 && groundFace.y>.73){
        for(int j=0;j<8;++j){
          if(j>=cityImpactCount)break;
          vec4 hit=cityImpacts[j];
          vec2 delta=p-hit.xz;
          float r2=dot(delta,delta);
          if(r2>.84 || abs(hit.y-fvttSharedWorldPos.y)>.27)continue;
          float r=sqrt(r2);
          bool pipe=hit.w<0.;
          float falloff=1.-smoothstep(.015,pipe?.41:.81,r);
          float phase=r*(pipe?65.:38.)-uFxTime*(pipe?16.:10.);
          wake+=delta/max(r,.001)*sin(phase)*falloff*abs(hit.w);
          if(pipe)spill=max(spill,falloff);
        }
        exposure=max(exposure,spill*visibleRain);
      }
      bedDrop=.135*trench.x;
      fxDx.y-=dFdx(bedDrop);
      fxDy.y-=dFdy(bedDrop);
      flowFace=normalize(cross(fxDx,fxDy));
    #endif
    #ifdef FVTT_MAPPED_RAIN
      vec3 drainage = texture2D(fvttRoadControl,vMapUv).rgb;
      bedDrop = .065*drainage.g;
      fxDx.y -= dFdx(bedDrop);
      fxDy.y -= dFdy(bedDrop);
      flowFace = normalize(cross(fxDx,fxDy));
      exposure *= smoothstep(.55,.96,drainage.b);
    #endif
    diffuseColor.rgb *= 1.0 - .15*exposure*uRainWetness;
    roughnessFactor *= 1.0 - .16*exposure*uRainWetness;
    #ifdef FVTT_SKY_VOLUME
      // Wind-driven water darkens the foot of exposed masonry. The vertical
      // grain is fixed to the wall as the wet front slowly recedes.
      if (abs(worldN.y)<.36 && fvttAccess.g>.08 && length(vViewPosition)<38.) {
        float lines = fvttFxNoise(vec2(dot(p,vec2(9.7,11.3)),fvttSharedWorldPos.y*.47));
        float splash = 1.-smoothstep(.08,.59,fvttSharedWorldPos.y+.16*(lines-.5));
        float wash = uRainWetness*fvttAccess.g*(.15+.51*splash+.28*smoothstep(.54,.86,lines));
        diffuseColor.rgb *= 1.-.32*wash;
        roughnessFactor *= 1.-.36*wash;
      }
    #endif
    #ifdef FVTT_RAIN_GROUND
    float distanceToEye = length(vViewPosition);
    float visibleFilm = exposure*(1.0-smoothstep(32.0,90.0,distanceToEye));
    if (visibleFilm>.001 && groundFace.y>.60) {
      float grade = length(flowFace.xz)/max(.01,flowFace.y);
      float still = 1.-smoothstep(.025,.062,length(groundFace.xz)/groundFace.y);
      float detail = 1.-smoothstep(.035,.17,fxPixel);
      float warp = fvttFxNoise(p*1.17);
      float stone = fvttFxNoise(p*5.6+warp);
      float grit = mix(.5,fvttFxNoise(p*17.3+vec2(warp,stone)),detail);
      float relief = .46*warp+.34*stone+.20*grit;
      float depth = 0.;
      float paving = .34;
      #ifdef FVTT_MAPPED_RAIN
        depth = drainage.g;
        paving = drainage.r;
      #elif defined(FVTT_CITY_GROUND)
        depth=max(spill,.06+.94*smoothstep(.28,.883,trench.y));
        paving=.82;
        #ifdef FVTT_CITY_EARTH
          depth*=.82;
          paving=.41;
        #endif
      #else
        if (still>.001 && uRainPoolLevel>.001) depth = fvttBasinDepth(fvttSharedWorldPos);
      #endif
      // Erode the perimeter with fixed microrelief. Keep the terrain
      // normals in thin films and let only the deepest water level out.
      float edge = depth+uRainPoolLevel-1.+.37*(relief-.5);
      #ifdef FVTT_CITY_GROUND
        // Let runoff sit in the dark joints first. Keep the relief of
        // exposed stones even where a thin film bridges two channels.
        float mortar=1.-smoothstep(.047,.22,dot(diffuseColor.rgb,vec3(.24,.66,.10)));
        edge+=.094*(mortar-.43)*detail;
        float rim=(1.-smoothstep(.004,.041,abs(edge-.014)))*detail;
      #endif
      float water = visibleFilm*still*smoothstep(.0,.065,uRainPoolLevel);
      float margin = water*smoothstep(-.15,.018,edge);
      fvttPool = water*smoothstep(-.035,.085,edge);
      float thickness = smoothstep(.0,.34,edge);
      float damp = visibleFilm*uRainWetness;
      float film = damp*(.26+.67*paving)*smoothstep(.33,.78,relief+.19*depth);
      float channel = 0.;
      vec2 current = vec2(0.);
      if (grade>.012 && detail>.0 && uRainIntensity>.001) {
        vec2 down = flowFace.xz/max(.0001,length(flowFace.xz));
        #ifdef FVTT_MAPPED_RAIN
          float bed = smoothstep(.055,.47,depth)*(.62+.55*relief);
          if (bed<.53 && uFxQuality>1.5) bed = max(bed,.53*fvttRill(p,down,warp,stone,fxPixel));
        #elif defined(FVTT_CITY_GROUND)
          float bed=smoothstep(.27,.74,trench.y)*(.31+.54*stone);
          bed=max(bed,fvttRill(p,down,warp,stone,fxPixel));
        #else
          float bed = fvttRill(p,down,warp,stone,fxPixel);
        #endif
        channel = damp*uRainIntensity*detail*smoothstep(.012,.072,grade)*bed
                * (.38+.62*uFxWeather.z)*(1.-fvttPool);
        if (channel>.001) current = fvttCurrent(p,down,fvttSharedWorldPos.y-bedDrop,grade,fxPixel);
      }
      float glaze = max(.48*film,.33*margin);
      #ifdef FVTT_CITY_GROUND
        glaze=max(glaze,damp*(.19+.57*paving)*smoothstep(.23,.76,relief+.16*depth+.08*mortar));
      #endif
      fvttFilm = clamp(max(glaze,channel)+fvttPool,0.,1.);
      if (fvttFilm>.001) {
        vec2 slope = -current;
        #ifdef FVTT_CITY_GROUND
          slope+=.105*wake*detail;
          // The curved surface follows the eroded edge of the puddle.
          slope+=rim*water*.059*worldN.xz;
          slope+=fvttPool*detail*(vec2(grit,stone)-.5)*.028;
        #endif
        if (uRainIntensity>.001 && detail>.0) {
          vec2 impact = fvttRainSlope(p,uFxTime,fxPixel,uRainIntensity,uFxQuality>1.5);
          slope += (.086+.058*thickness)*impact;
        }
        vec3 waterN = mix(groundFace,vec3(0,1,0),fvttPool);
        waterN.xz -= slope;
        float fill = max(.48*glaze,max(channel*.85,fvttPool*mix(.62,.975,thickness)));
        normal = normalize(mix(normal,mat3(viewMatrix)*normalize(waterN),fill));
        diffuseColor.rgb *= 1.-.09*margin-.12*channel-.17*fvttPool;
        float gloss = mix(.21,.082,thickness);
        roughnessFactor = mix(roughnessFactor,min(gloss,roughnessFactor),fvttFilm);
        fvttRainSlopeXZ = slope*fvttFilm;
      }
    }
    #endif
  }
}
#endif`;

// The near cascade may have already expanded the r186 lighting chunk.
// Attenuate the sun before BRDF evaluation, leaving local lamps alone.
const sunCall = "getDirectionalLightInfo( directionalLight, directLight );";
const cloudLight = `${sunCall}
  if (UNROLLED_LOOP_INDEX == 0 && uFxEnabled > .5 && uFxSunDirection.y > .04) {
    float cloudOcclusion = clamp(fvttSampleCloudShadow(fvttSharedWorldPos, uFxSunDirection, uFxCloudMotion,
      uFxWeather.x, uFxWeather.y, uFxWeather.z), 0.0, 1.0);
    directLight.color *= 1.0 - cloudOcclusion*vec3(.54,.49,.41);
  }`;

const lightResponse = `
#ifdef FVTT_SKY_VOLUME
  // Only the indirect sky term is occluded. Direct light, glowing windows
  // and local emitters keep their own visibility and energy.
  float sheltered = 1.0-fvttAccess.r;
  vec3 bounce = mix(vec3(.47,.389,.319),vec3(.50,.50,.54),uFxWeather.y);
  reflectedLight.indirectDiffuse *= mix(vec3(1.),bounce,sheltered);
  reflectedLight.indirectSpecular *= 1.0-.53*sheltered;
#endif
#ifdef FVTT_RAIN_GROUND
  if (fvttFilm>.001) {
    // Reflect the local sky through the disturbed normal. A signed slope
    // gives a bright lip and a dark trough instead of an emissive outline.
    vec3 ray = inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
    float alt = clamp(ray.y,0.,1.);
    vec2 uv = ray.xz/(.36+alt)*3.2+uFxCloudMotion.xy*.36;
    float cloud = .7*fvttFxNoise(uv)+.3*fvttFxNoise(uv*2.65);
    vec3 sky = mix(uRainHorizon,uRainZenith,smoothstep(.04,.95,alt));
    sky = mix(sky,uRainCloudLight,.73*smoothstep(.27,.74,cloud));
    #ifdef FVTT_CITY_GROUND
      if(fvttPool>.02 && uFxQuality>.5)
        sky=cityReflection(fvttSharedWorldPos,ray,sky,39.,1.2,uFxWeather.y,1.-uFxWeather.x);
    #endif
    float grazing = 1.-clamp(dot(normal,geometryViewDir),0.,1.);
    float fresnel = .093+.65*pow(grazing,4.);
    #ifdef USE_ENVMAP
      fresnel *= .57;
    #endif
    vec2 lightAxis = uFxSunDirection.xz+ray.xz*.32;
    float glint = dot(fvttRainSlopeXZ,lightAxis)/max(.2,length(lightAxis));
    #ifdef FVTT_CITY_GROUND
      fresnel+=.26*fvttPool+.068*(1.-fvttPool);
      // The reflected sky is the unoccluded source; the ray has already
      // accounted for the buildings casting the main ground shadow.
      sky=mix(sky,sky*vec3(1.23,1.33,1.41),fvttPool);
    #endif
    float reflection = fvttFilm*fresnel + .88*glint + .82*length(fvttRainSlopeXZ);
    reflectedLight.indirectSpecular += sky*max(0.,reflection);
  }
#endif`;

function inject(shader, fx, kind, control, basins, sky) {
  if (shader.skinning || shader.uniforms.uFxEnabled) return;
  Object.assign(shader.uniforms, fx.uniforms);
  ensureSharedWorldPos(shader);
  let header = '';
  if (kind === "city" || kind === "soil") {
    header = "#define FVTT_RAIN_GROUND\n#define FVTT_CITY_GROUND\n" + (kind === "soil" ? "#define FVTT_CITY_EARTH\n" : "") + silhouettes;
    header+="\nuniform vec4 cityImpacts[8]; uniform int cityImpactCount;\n";
    shader.uniforms.cityField = { value: control.texture };
    shader.uniforms.cityImpacts=control.impacts.points;
    shader.uniforms.cityImpactCount=control.impacts.count;
  } else if (kind === 'mapped') {
    header = '#define FVTT_RAIN_GROUND\n#define FVTT_MAPPED_RAIN\n#ifndef FVTT_ROAD_CONTROL\n#define FVTT_ROAD_CONTROL\nuniform sampler2D fvttRoadControl;\n#endif\n';
    shader.uniforms.fvttRoadControl = { value: control };
  } else if (kind === 'peninsula') {
    header = `#define FVTT_RAIN_GROUND\n#define FVTT_RAIN_BASINS ${basins.length / 4}\n`;
    shader.uniforms.fvttRainBasins = { value: basins };
  } else if (kind === 'backdrop') header = '#define FVTT_DISTANT_LAND\n';
  if (sky) {
    header += '#define FVTT_SKY_VOLUME\nuniform highp sampler3D fvttSkyAccess; uniform vec3 fvttSkySpan;\n';
    shader.uniforms.fvttSkyAccess = { value: sky };
    shader.uniforms.fvttSkySpan = { value: new Vector3(...(sky.userData?.span ?? [72,76.5,16])) };
  }
  shader.fragmentShader = header + declarations + "\n" + fx.cloud + "\n" + shader.fragmentShader
    .replace("#include <lights_fragment_begin>", ShaderChunk.lights_fragment_begin)
    .replace(sunCall, cloudLight)
    .replace("#include <lights_physical_fragment>", surfaceResponse + "\n#include <lights_physical_fragment>")
    .replace("#include <aomap_fragment>", lightResponse + "\n#include <aomap_fragment>");
}

function attach(material, fx, kind, control, basins, sky) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  const binding = { fx, users: 0 };
  function compile(shader, renderer) {
    previous.call(this, shader, renderer);
    if (binding.fx) inject(shader, binding.fx, kind, control, basins, sky);
  }
  function cacheKey() {
    const base = previousKey === Material.prototype.customProgramCacheKey ? previous.toString() : previousKey.call(this);
    return binding.fx ? `${prefix}/${kind}/${!!sky}/${basins?.length ?? 0}/${binding.fx.cloud}/${base}` : base;
  }
  binding.detach = () => {
    if (!binding.fx) return;
    binding.fx.bindings.delete(material);
    owners.delete(material);
    binding.fx = null;
    binding.detach = null;
    if (material.onBeforeCompile === compile) material.onBeforeCompile = previous;
    if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = previousKey;
    material.needsUpdate = true;
  };
  material.onBeforeCompile = compile;
  material.customProgramCacheKey = cacheKey;
  material.needsUpdate = true;
  owners.set(material, binding);
  fx.bindings.set(material, binding);
  return binding;
}

export class SurfaceEnvironmentFx {
  constructor({ seaLevel = -3.20, cloudShadowGlsl, skyUniforms, quality = "balanced" } = {}) {
    this.bindings = new Map();
    this.setCloudShadowGlsl(cloudShadowGlsl);
    this.uniforms = {
      uFxQuality: { value: quality === "high" ? 2 : 1 },
      uFxEnabled: { value: 0 }, uSeaLevel: { value: seaLevel }, uWavePhase: { value: 0 },
      uFxTime: { value: 0 }, uRainWetness: { value: 0 }, uRainIntensity: { value: 0 }, uRainPoolLevel: { value: 0 },
      cityClouds: skyUniforms?.cityClouds ?? { value: 0 },
      uRainVisibleOnly: { value: 0 },
      uRainHorizon: skyUniforms?.horizonColor ?? { value: new Vector3(.22,.27,.32) },
      uRainZenith: skyUniforms?.zenithColor ?? { value: new Vector3(.09,.14,.19) },
      uRainCloudLight: skyUniforms?.cloudLight ?? { value: new Vector3(.34,.39,.42) },
      uFxSunDirection: { value: new Vector3(0,1,0) }, uFxWeather: { value: new Vector3() },
      uFxCloudMotion: { value: new Vector4(0,0,0,0) }
    };
  }

  setQuality(quality) { this.uniforms.uFxQuality.value = quality === "high" ? 2 : 1; }

  setCloudShadowGlsl(glsl) {
    const source = glsl?.trim() || defaultCloud;
    if (this.disposed || source === this.cloud) return;
    this.cloud = source;
    for (const material of this.bindings.keys()) material.needsUpdate = true;
  }

  // Multiple roots can share a material. Each release owns one reference.
  bind(root, { garrison = false, coast = false, groundControl, skylight } = {}) {
    const bound = new Set();
    let basins = coast && peninsulaBasins[garrison?.transition ? 'coastal' : garrison ? 'garrison' : 'siege'];
    if (basins && garrison?.cityOffset) {
      const [dx,dz] = garrison.cityOffset;
      basins = basins.map((value,i)=>value+(i%4===0 ? dx : i%4===1 ? dz : 0));
    }
    if (!this.disposed) root?.traverse(object => {
      if (!object.isMesh || object.isSkinnedMesh || object.isWater || object.userData?.isWater) return;
      for (const material of [].concat(object.material ?? [])) {
        if (!material?.isMeshStandardMaterial || material.isShaderMaterial || material.transparent
          || material.isWaterMaterial || material.userData?.isWater || waterSurfaceName.test(material.name)) continue;
        if (coast && material.name === 'Strait') continue;
        let kind = 'wet';
        if (coast) kind = peninsulaGround.has(material.name) ? 'peninsula' : 'backdrop';
        else if (garrison && material.name === GARRISON_GROUND && material.map && groundControl) kind = 'mapped';
        let control=groundControl;
        if (!coast && root.cityDrain && cityPaving.test(material.name)) {
          kind=material.name==="City orchard ground"?"soil":"city";
          control=root.cityDrain;
        }
        const binding = owners.get(material) ?? attach(material, this, kind, control, kind === 'peninsula' ? basins : null, skylight);
        if (binding.fx === this && !bound.has(binding)) { bound.add(binding); binding.users++; }
      }
    });
    return () => {
      for (const binding of bound) if (--binding.users === 0) binding.detach?.();
      bound.clear();
    };
  }

  // time is seconds, wavePhase radians. Supply the sky's cloudMotion for
  // lockstep wind. Rain intensity and retained wetness are independent.
  update({ restricted = true, visibleGroundRain = false, time = 0, deltaSeconds = 0, weather, wavePhase = time, rainWetness = 0, rainIntensity = 0,
    sunDirection, cloudMotion, overcast = 0, night = 0, storminess = 0 } = {}) {
    const u = this.uniforms;
    u.uFxEnabled.value = !this.disposed && restricted === false ? 1 : 0;
    u.uRainVisibleOnly.value = !this.disposed && restricted && visibleGroundRain === true ? 1 : 0;
    if (!u.uFxEnabled.value && !u.uRainVisibleOnly.value) {
      u.uRainWetness.value = u.uRainIntensity.value = u.uRainPoolLevel.value = 0;
      return;
    }
    u.uFxTime.value = Number.isFinite(time) ? time : 0;
    u.uWavePhase.value = Number.isFinite(wavePhase) ? wavePhase : 0;
    u.uRainWetness.value = unit(rainWetness);
    u.uRainIntensity.value = unit(rainIntensity);
    const dt = Number.isFinite(deltaSeconds) ? Math.max(0,deltaSeconds) : 0;
    u.uRainPoolLevel.value = nextPoolLevel(u.uRainPoolLevel.value, weather, dt);
    u.uFxWeather.value.set(unit(+overcast), unit(+night), unit(storminess));
    const direction = u.uFxSunDirection.value;
    if (sunDirection?.isVector3) direction.copy(sunDirection);
    else if (sunDirection) direction.fromArray(sunDirection);
    direction.normalize();
    const wind = u.uFxCloudMotion.value;
    if (cloudMotion?.isVector4) wind.copy(cloudMotion);
    else if (cloudMotion) wind.fromArray(cloudMotion);
    else {
      const seconds = u.uFxTime.value;
      wind.set(seconds * .018, seconds * .007, seconds * .002, -seconds * .003);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.uniforms.uFxEnabled.value = this.uniforms.uRainVisibleOnly.value = this.uniforms.uRainPoolLevel.value = 0;
    for (const binding of this.bindings.values()) binding.detach();
  }
}
