import {
  Box3, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, RedFormat, Mesh, MeshStandardMaterial, ShaderChunk, Sphere, Vector3, Vector4
} from "three";
import { meadowStart, meadowEnd, plantVerges } from "./city-verges.js";
import { unpackBase64 } from "./packed-bytes.js";
import { meadowPlanting, meadowSoil } from "./runtime-data.js";
import { SKY_SUN_DIRECTION } from "./sky-weather.js";
import { createFlightWake, foliageWake } from "./flight-wake.js";

const grassActorLimit = 16;
const actorStates = new WeakMap();

export function createVegetationEnvUniforms() {
  return {
    flightWake:createFlightWake(),
    sunDirection: { value: new Vector3(...SKY_SUN_DIRECTION) },
    sunColor: { value: new Color(1, .91, .76) },
    dusk: { value: 0 }, night: { value: 0 }, overcast: { value: 0 },
    grassActors: { value: Array.from({ length: grassActorLimit }, () => new Vector4(0, 0, 0, 0)) },
    grassActorCount: { value: 0 }
  };
}

// Only consume projected/rendered token coordinates. Revoked tokens leave no residual GPU influence.
export function updateGrassActors(envUniforms, visibleTokens, dt = .016) {
  const actors = envUniforms.grassActors.value;
  const count = envUniforms.grassActorCount;
  let state = actorStates.get(envUniforms);
  if (!state) {
    state = { keys: Array(grassActorLimit), previousKeys: Array(grassActorLimit), previous: Array.from({ length: grassActorLimit }, () => new Vector4()) };
    actorStates.set(envUniforms, state);
  }
  const { keys, previousKeys, previous } = state;
  for (let i = 0; i < grassActorLimit; i++) {
    previousKeys[i] = keys[i];
    if (i < count.value) previous[i].copy(actors[i]);
  }
  const blend = -Math.expm1(-12 * Math.min(.25, Math.max(0, Number.isFinite(dt) ? dt : .016)));
  let used = 0;
  for (const token of visibleTokens ?? []) {
    if (!token || token.airborne || token.visible === false || token.hidden === true) continue;
    const position = token.position ?? token;
    const x = position.x ?? position[0], y = position.y ?? position[1], z = position.z ?? position[2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const key = token.key ?? token.id ?? token;
    const existing = keys.indexOf(key);
    if (existing >= 0 && existing < used) continue;
    const previousSlot = previousKeys.indexOf(key);
    const actor = actors[used];
    const width = Number.isFinite(token.width) ? token.width : 1;
    const depth = Number.isFinite(token.depth) ? token.depth : width;
    const radius = Number.isFinite(token.radius) ? token.radius : .43 + .22 * Math.max(width, depth);
    const reach = Math.max(.15, Math.min(3, radius));
    const from = previousSlot < 0 ? null : previous[previousSlot];
    actor.set(x, y, z, reach);
    if (from && Math.abs(y - from.y) <= .35 && Math.hypot(x - from.x, z - from.z) <= reach * 3) actor.lerp(from, 1 - blend);
    keys[used] = key;
    if (++used === grassActorLimit) break;
  }
  for (let i = used; i < grassActorLimit; i++) {
    actors[i].set(0, 0, 0, 0);
    keys[i] = undefined;
  }
  count.value = used;
}

// The whole landscape is measured in board cells. A periodic clock allows arbitrarily long sessions.
export const windField = `
uniform float fieldPhase;
const vec2 breeze = vec2(.894427,.447214);
float fieldWind(vec2 p) {
  float along=dot(p,breeze), across=dot(p,vec2(-breeze.y,breeze.x));
  return .32+.39*sin(along*.31-fieldPhase*9.+.75*sin(across*.21))
    +.21*sin(along*.77-fieldPhase*18.+across*.12)+.08*sin(across*.91+along*.43-fieldPhase*25.);
}`;

function install(material, key, clock, edit) {
  const previous = material.onBeforeCompile, program = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.fieldPhase = clock;
    edit(shader);
  };
  material.customProgramCacheKey = () => program + "/garrison-field/" + key;
  material.needsUpdate = true;
}

const transmissionVaryings = `varying vec3 vFoliageWorld;
varying float vFoliageTip;`;

function addTransmission(shader, env, tipWeight, strength) {
  shader.uniforms.uFoliageSun = env.sunDirection;
  shader.uniforms.uFoliageSunColor = env.sunColor;
  shader.uniforms.uFoliageDusk = env.dusk;
  shader.uniforms.uFoliageNight = env.night;
  shader.uniforms.uFoliageOvercast = env.overcast;
  shader.vertexShader = transmissionVaryings + "\n" + shader.vertexShader.replace("#include <project_vertex>", `
    #include <project_vertex>
    vec4 foliagePosition = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      foliagePosition = batchingMatrix * foliagePosition;
    #endif
    #ifdef USE_INSTANCING
      foliagePosition = instanceMatrix * foliagePosition;
    #endif
    vFoliageWorld = (modelMatrix * foliagePosition).xyz;
    vFoliageTip = ${tipWeight};`);
  shader.fragmentShader = transmissionVaryings + `
    uniform vec3 uFoliageSun, uFoliageSunColor;
    uniform float uFoliageDusk, uFoliageNight, uFoliageOvercast;
    ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
    #include <emissivemap_fragment>
    vec3 foliageView = normalize(cameraPosition - vFoliageWorld);
    float foliageBacklight = pow(clamp(dot(foliageView, -uFoliageSun), 0.0, 1.0), 3.0);
    vec3 foliageTint = mix(vec3(.43, .76, .16), vec3(.86, .27, .067), uFoliageDusk);
    foliageTint = mix(foliageTint * mix(vec3(1.0), uFoliageSunColor, .48), vec3(.075, .10, .16), uFoliageNight);
    // Thin leaves transmit most strongly when light crosses the leaf plane.
    // Preserve leaf detail in the cutout texture even against the sun.
    vec3 leafNormal = inverseTransformDirection(normal, viewMatrix);
    float throughLeaf = max(0.0,-dot(leafNormal,uFoliageSun));
    float foliageLight = (.65*foliageBacklight+.52*throughLeaf*(.24+.76*foliageBacklight))
      * mix(1.0, .24, uFoliageOvercast) * mix(1.0, .08, uFoliageNight);
    float foliageAlbedo = dot(diffuseColor.rgb, vec3(.24, .64, .12));
    float openLeaf = smoothstep(.08,.91,vFoliageTip);
    totalEmissiveRadiance += foliageTint * foliageLight * (${strength}) * openLeaf * sqrt(max(foliageAlbedo, 0.0));`);
}

let soilTexture, soilOwners = 0;
function retainSoil(material, soil) {
  if (!soilTexture) {
    soilTexture = new DataTexture(unpackBase64(soil.pixels), ...soil.size, RedFormat);
    soilTexture.magFilter = soilTexture.minFilter = LinearFilter;
    soilTexture.needsUpdate = true;
  }
  soilOwners++;
  const release = () => {
    material.removeEventListener("dispose", release);
    if (--soilOwners === 0) { soilTexture.dispose(); soilTexture = null; }
  };
  material.addEventListener("dispose", release);
  return soilTexture;
}

// Alpha cutoffs (0..255) measured at mip 0..7 against the verified 1K source
// silhouettes. Interpolation works on existing GLB and KTX2 mip chains.
const cutoutLevels = {
  // Match leaf area across the authored KTX2 mip levels for each tree atlas.
  cypress_leaves:[128,139,127,120,113,109,102,89], cypress_leaves_lod1:[128,120,119,114,110,104,92,71],
  cypress_leaves_lod2:[128,132,134,133,124,111,70,59], olive_leaves:[128,134,131,133,135,141,129,121],
  olive_leaves_lod1:[128,136,136,141,146,133,131,101], olive_leaves_lod2:[128,139,153,146,133,125,104,84],
  plane_leaves:[128,137,120,117,129,133,131,119], plane_leaves_lod1:[128,138,125,129,134,132,122,116],
  plane_leaves_lod2:[128,137,137,139,139,120,101,86], juniper_needles_0:[128,122,125,129,119,116,113,81],
  juniper_needles_1:[128,134,139,131,125,121,98,65], juniper_needles_2:[128,139,136,136,120,110,75,68],
  bushleaves: [102,113,124,124,126,117,127,127], clover: [102,113,120,122,106,86,72,56],
  fern: [102,110,122,126,127,122,113,93], grasses: [102,100,95,91,87,81,74,53],
  leaves: [102,119,119,118,115,112,89,78], pineleaves: [102,108,107,107,103,98,88,71],
  pine_tree_01_twig: [102,107,112,115,104,104,96,88], tree_small_02_leaves: [102,107,111,114,115,112,115,113]
};

function preserveCutout(shader, levels, anisotropy) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
    #if defined(USE_MAP) && defined(USE_ALPHATEST)
      const float cutoffs[8] = float[8](${levels.map(n => n.toFixed(1)).join(',')});
      vec2 uvTexels = vMapUv * vec2(textureSize(map, 0));
      vec2 dx = dFdx(uvTexels), dy = dFdy(uvTexels);
      float major = max(length(dx), length(dy));
      float minor = abs(dx.x*dy.y - dx.y*dy.x) / max(major, .001);
      float mip = clamp(log2(max(1.0, max(minor, major / ${anisotropy.toFixed(1)}))), 0.0, 7.0);
      int level = int(mip);
      float cutoff = mix(cutoffs[level], cutoffs[min(level+1, 7)], fract(mip)) / 255.0;
      diffuseColor.a = clamp(diffuseColor.a + alphaTest - cutoff, 0.0, 1.0);
      #ifdef ALPHA_TO_COVERAGE
        // Three starts the coverage ramp at alphaTest. Center it on the
        // measured silhouette so a minified edge keeps half its samples.
        float ramp = max(fwidth(diffuseColor.a), .002 + .10 * smoothstep(2.0, 5.0, mip));
        diffuseColor.a = smoothstep(alphaTest - .5*ramp, alphaTest + .5*ramp, diffuseColor.a);
        if (diffuseColor.a == 0.) discard;
      #else
        if (diffuseColor.a < alphaTest) discard;
      #endif
    #else
      #include <alphatest_fragment>
    #endif
    `);
}

// The botanical bark has broad painted furrows. At arm's length, overlay
// the board's existing bark scan in the same UV frame as its trunk normals.
// Keep both the species colour and the ambient occlusion on the vertices.
function barkSurface(shader,source){
  shader.uniforms.grainBark={value:source.map};
  shader.uniforms.grainNormal={value:source.normalMap};
  const maps=ShaderChunk.normal_fragment_maps.replace(
    "mapN.xy *= normalScale;",`
      vec3 fibre=texture2D(grainNormal,barkUv).xyz*2.-1.;
      mapN=normalize(mix(mapN,vec3(fibre.xy*.83,max(.1,fibre.z)),barkBlend*.71));
      mapN.xy *= normalScale;`);
  shader.fragmentShader="uniform sampler2D grainBark,grainNormal;\n"+shader.fragmentShader
    .replace("#include <map_fragment>",`#include <map_fragment>
      vec2 barkUv=vMapUv*vec2(1.50,1.15);
      float barkBlend=1.-smoothstep(8.,36.,length(vViewPosition));
      vec3 grain=texture2D(grainBark,barkUv).rgb;
      vec3 colour=diffuseColor.rgb;
      vec3 oak=grain*vec3(1.47,1.48,1.39)+vec3(.025,.018,.013);
      float light=dot(colour,vec3(.3,.58,.12));
      oak*=.76+.69*sqrt(max(0.,light));
      diffuseColor.rgb=mix(colour,oak,.81*barkBlend);
    `)
    .replace("#include <normal_fragment_maps>",maps);
}

export function moveFoliage(root, clock, coast = false, envUniforms = null, reviewedBoard = false) {
  const env = envUniforms ?? createVegetationEnvUniforms();
  const soil = meadowSoil.get();
  const bark = reviewedBoard && (root.getObjectByName("batch-bark")?.material ??
    root.getObjectByName("Library_tree_small_02")?.children.find(o=>o.material?.name==="tree_small_02_trunk")?.material);
  const cityMeadow = reviewedBoard && root.children.some(o=>o.userData.fieldGrass);
  const seen = new Set();
  root.traverse(node => {
    for (const mat of [].concat(node.material ?? [])) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      const name = mat.name;
      const crown = name === "TreeCrowns";
      const small = /^(Verge_(laurel|sedge|clover|fern|poppy)|grass_volume|grasses|clover|fern|fern_02|nettle_plant|bushleaves|VergeFerns)$/i.test(name);
      const botanical = !!node.geometry?.attributes?._wind && /^(cypress|olive|plane|juniper)_/.test(name);
      const wood = botanical ? /_(bark|twig)/.test(name) : /^(bark|pinebark|pine_tree_01_(bark|trunk_b|dead_branches)|tree_small_02_(branches|trunk))$/i.test(name);
      const leaves = botanical ? !wood : /^(leaves|pineleaves|pine_tree_01_twig|tree_small_02_leaves)$/i.test(name);
      const land = name==="Library ground transition atlas" || coast && /^(PeninsulaGround|Grassland|LandVerge)$/.test(name);
      if (!(crown || small || wood || leaves || land)) continue;
      if (land) {
        if (!soil) continue;
        const texture = retainSoil(mat, soil);
        install(mat, "meadow-sun-"+name, clock, shader => {
          shader.uniforms.meadowSoil={value:texture};
          shader.uniforms.uMeadowSun = env.sunDirection;
          shader.uniforms.uMeadowSunColor = env.sunColor;
          shader.uniforms.uMeadowDusk = env.dusk;
          shader.uniforms.uMeadowNight = env.night;
          shader.uniforms.uMeadowOvercast = env.overcast;
          shader.vertexShader="varying vec3 vMeadowWorld;\n"+shader.vertexShader.replace("#include <project_vertex>",
            "#include <project_vertex>\nvMeadowWorld=(modelMatrix*vec4(transformed,1.)).xyz;");
          shader.fragmentShader = windField+`
            varying vec3 vMeadowWorld;
            uniform sampler2D meadowSoil;
            uniform vec3 uMeadowSun, uMeadowSunColor;
            uniform float uMeadowDusk, uMeadowNight, uMeadowOvercast;
          `+shader.fragmentShader.replace("#include <map_fragment>",
            `#include <map_fragment>
             vec2 soilXZ = vMeadowWorld.xz;
             vec2 soilUv=(soilXZ-vec2(${soil.origin.join(",")}))/vec2(${soil.extent.join(",")});
             float edge=min(min(soilUv.x,soilUv.y),min(1.-soilUv.x,1.-soilUv.y));
             float surveyed=smoothstep(0.,.025,edge);
             float remote=${name==="Grassland"?"0.70":name==="PeninsulaGround"?"0.55*smoothstep(5.,20.,soilXZ.y)":"0."};
             float meadow=mix(remote,texture2D(meadowSoil,soilUv).r,surveyed);
             #ifdef CITY_APPROACH
               meadow*=1.-smoothstep(644.,671.,soilXZ.y);
             #endif
             float meadowAlong=dot(soilXZ,breeze), meadowAcross=dot(soilXZ,vec2(-breeze.y,breeze.x));
             float meadowSwell=.5+.34*sin(meadowAlong*.22-fieldPhase*6.+.85*sin(meadowAcross*.14))
               +.16*sin(meadowAlong*.41-fieldPhase*11.-meadowAcross*.19);
             float meadowCrest=smoothstep(.32,.86,meadowSwell);
             ${name==="Grassland" ? "meadowCrest=mix(meadowCrest,.35,smoothstep(36.,140.,distance(cameraPosition,vMeadowWorld)));" : ""}
             float grassLight=dot(diffuseColor.rgb,vec3(.24,.64,.12));
             // Patches follow the slope and stay fixed while wind waves pass.
             float patchiness=.5+.26*sin(soilXZ.x*.57+.71*sin(soilXZ.y*.81))
               +.24*cos(soilXZ.y*.43-soilXZ.x*.23+vMeadowWorld.y*1.3);
             vec3 turf=grassLight*mix(vec3(.65,.92,.40),vec3(1.04,1.01,.53),smoothstep(.14,.92,patchiness));
             diffuseColor.rgb=mix(diffuseColor.rgb,turf,meadow*.68);
             diffuseColor.rgb*=mix(vec3(.95,.98,.94),vec3(1.09,1.08,.89),meadow*meadowCrest*.65);`)
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
             float meadowSunClear=(1.0-uMeadowNight)*mix(1.0,.28,uMeadowOvercast)*smoothstep(.04,.22,uMeadowSun.y);
             roughnessFactor=clamp(roughnessFactor-meadow*meadowCrest*.14*meadowSunClear,.38,1.0);`)
            .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
             if (meadow > .01 && meadowSunClear > .01) {
               vec3 meadowView = normalize(cameraPosition - vMeadowWorld);
               float meadowGrazing = pow(1.0 - clamp(meadowView.y, 0.0, 1.0), 2.2);
               float meadowBack = pow(clamp(dot(meadowView, -uMeadowSun) * .5 + .5, 0.0, 1.0), 2.0);
               float meadowSunWave = meadowCrest * (.20 + .30 * meadowBack + .26 * meadowGrazing);
               vec3 meadowWarmth = mix(vec3(1.16, 1.12, .72), vec3(1.25, .76, .44), uMeadowDusk);
               reflectedLight.directDiffuse *= 1.0 + meadow * meadowSunClear * meadowSunWave * (meadowWarmth - vec3(.70));
               float sunlitMask = smoothstep(.01, .08, dot(reflectedLight.directDiffuse, vec3(.2126, .7152, .0722)));
               reflectedLight.directSpecular += sunlitMask * uMeadowSunColor * vec3(.26, .30, .11)
                 * meadow * meadowSunClear * meadowCrest * (.14 + .38 * meadowGrazing) * (.55 + .45 * meadowBack);
             }`);
        });
        continue;
      }
      const grain = botanical && wood && mat.map && mat.normalMap && bark?.map && bark.normalMap;
      const levels = reviewedBoard && mat.alphaTest && mat.map && cutoutLevels[name];
      if (levels) mat.alphaToCoverage = true;
      const volumeGrass = /^grass_volume$/i.test(name), cardGrass = /^(grasses|Verge_sedge)$/i.test(name);
      const turfBlade = volumeGrass || cardGrass;
      const turfFadeRange = cityMeadow ? `${meadowStart}., ${meadowEnd}.` : volumeGrass ? "27.0, 60.0" : "39.0, 78.0";
      const windKind = crown ? "crowns" : volumeGrass ? "volume-grass" : cardGrass ? "card-grass" : small ? "understory" : leaves ? "leaves" : "wood";
      const program = levels ? windKind + "/" + name + "/" + mat.map.anisotropy : grain ? "tree-grain" : botanical ? "tree-wood" : windKind;
      install(mat, turfBlade ? program + "/" + turfFadeRange : program, clock, shader => {
        if (grain) barkSurface(shader,bark);
        if (levels) preserveCutout(shader, levels, Math.max(1, mat.map.anisotropy));
        if (!wood) Object.assign(shader.uniforms, env.flightWake);
        shader.vertexShader = (wood ? "" : foliageWake)+(botanical ? "attribute vec4 _wind;\n" : "")+windField+"\nvarying float windLight;\n"+shader.vertexShader
          .replace("#include <beginnormal_vertex>", turfBlade ? `#include <beginnormal_vertex>
           vec4 turfVertex=vec4(position,1.);
           #ifdef USE_INSTANCING
             turfVertex=instanceMatrix*turfVertex;
           #endif
           vec3 turfNormWp = (modelMatrix*turfVertex).xyz;
           float turfFadeN = 1.0 - smoothstep(${turfFadeRange}, length(cameraPosition - turfNormWp));
           objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), objectNormal, .45 * turfFadeN));` : "#include <beginnormal_vertex>")
          .replace("#include <begin_vertex>",
          `#include <begin_vertex>
           mat4 plantBasis=modelMatrix;
           #ifdef USE_INSTANCING
             plantBasis=modelMatrix*instanceMatrix;
           #endif
           vec3 wp=(plantBasis*vec4(position,1.)).xyz;
           ${turfBlade ? `float turfFade = 1.0 - smoothstep(${turfFadeRange}, length(cameraPosition - wp));` : ""}
           vec2 anchor=${crown || small ? "wp.xz" : "plantBasis[3].xz"};
           float gust=fieldWind(anchor);
           ${botanical ? `
           float phase=_wind.g*6.283185;
           float weight=clamp(_wind.r,0.,1.);
           float reach=clamp(length(plantBasis[1].xyz)*.017,.014,.118);
           float amount=weight*reach*(gust+.17*sin(phase+fieldPhase*14.+wp.y*.31));
           float flutter=_wind.b*sin(phase*7.+dot(wp.xz,vec2(.37,.54))-fieldPhase*69.)
                       *(1.-smoothstep(16.,62.,distance(cameraPosition,wp)))*(.4+.6*abs(gust));
           ` : `
           float weight=${crown ? "clamp(1.-fract(uv.y*2.),0.,1.)" : small ? "clamp(position.y*2.5,0.,1.)" : "clamp((wp.y-plantBasis[3].y)/6.,0.,1.65)"};
           float amount=${crown ? ".24" : small ? ".059" : ".18"}*weight*weight*gust${turfBlade ? "*turfFade" : ""};
           float flutter=${wood ? "0." : "weight*sin(dot(wp.xz,vec2(3.2,4.9))+wp.y*2.-fieldPhase*48.)"}${turfBlade ? "*turfFade" : ""};
           `}
           vec3 offset=vec3(breeze.x*amount+.014*flutter,-abs(amount)*.09,breeze.y*amount);
           ${wood ? "" : `if(uFlightCount>0) offset+=fvttDownwash(wp)*weight*${small ? ".24" : ".37"};`}
           // Convert world displacement to the rotated and scaled GLB mesh basis.
           transformed+=vec3(dot(offset,plantBasis[0].xyz)/dot(plantBasis[0].xyz,plantBasis[0].xyz),
             dot(offset,plantBasis[1].xyz)/dot(plantBasis[1].xyz,plantBasis[1].xyz),
             dot(offset,plantBasis[2].xyz)/dot(plantBasis[2].xyz,plantBasis[2].xyz));
           ${turfBlade ? "transformed.y = transformed.y * turfFade - (1.0 - turfFade) * .05;" : ""}
           windLight=(weight*gust*.045+flutter*.037)${turfBlade ? "*turfFade" : ""};`);
        shader.fragmentShader="varying float windLight;\n"+shader.fragmentShader.replace("#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb*=1.+windLight;" + (wood ? "" : `
            float leafSun = smoothstep(.24,1.,vFoliageTip);
            float leafGroup = sin(dot(vFoliageWorld.xz,vec2(.71,.39))+vFoliageWorld.y*.64);
            diffuseColor.rgb *= mix(vec3(.76,.82,.74),vec3(1.11,1.06,.95),leafSun);
            diffuseColor.rgb *= 1.+leafGroup*vec3(.107,.048,-.062);`));
        if (!wood) addTransmission(shader, env,
          crown ? "mix(.5, 1.0, weight)" : turfBlade ? "mix(.25, 1.0, clamp(weight, 0.0, 1.0)) * turfFade" : "mix(.35, 1.0, clamp(weight, 0.0, 1.0))",
          turfBlade ? ".32" : ".40");
      });
    }
  });
}

function blades(city = false) {
  const positions=[], colors=[], indices=[];
  // Five wider, softer arched blades act as a lightweight close-range foreground
  // accent while the meadow ground shader carries sunlit wind waves at distance.
  for (let i=0;i<5;i++) {
    const angle=i*2.39996+.28*Math.sin(i*1.93), dx=Math.cos(angle), dz=Math.sin(angle);
    const radius=.12*Math.sqrt((i+.6)/5), width=city ? .0051+(i%3)*.0027 : .013+(i%3)*.0038;
    const height=city ? .147+((i*3)%5)*.027:.14+((i*3)%5)*.020, lean=.062+(i%3)*.028;
    const root=positions.length/3;
    const dry=i===4;
    for (const [t,w] of [[0,.72],[.52,.92],[1,0]]) {
      const r=radius+lean*t*t;
      const curl=.42*Math.sin(i*2.17)*t*t;
      const sideX=-Math.sin(angle+curl),sideZ=Math.cos(angle+curl);
      for (const sign of (w ? [-1,1] : [0])) {
        const sweep=.042*Math.sin(i*3.4)*t*t;
        positions.push(dx*r+sideX*(sweep+w*width*sign),height*(t-.15*t*t*t),dz*r+sideZ*(sweep+w*width*sign));
        const shade=new Color().setRGB(dry?.092:.042,dry?.082:.068,dry?.038:.022)
          .lerp(dry ? new Color(.31,.255,.115) : new Color(.185,.255,.072),t)
          .multiplyScalar(.96+.04*sign+.07*Math.cos(i*1.1));
        colors.push(shade.r,shade.g,shade.b);
      }
    }
    indices.push(root,root+1,root+2,root+1,root+3,root+2,root+2,root+3,root+4);
  }
  return {positions,colors,indices};
}

const vergePatch=blades(true),originalPatch=blades();
export function addGrasses(parent, side, clock, quality, envUniforms = null, extension = null) {
  const group=new Group();
  group.name="Wind meadow "+side;
  const original = meadowPlanting.get()?.[side];
  const bladePatch=extension ? vergePatch : originalPatch;
  const rows=extension ? [...(original??[]),...extension] : original;
  if (!rows?.length) { parent.add(group); return group; }
  const env = envUniforms ?? createVegetationEnvUniforms();
  const mat=new MeshStandardMaterial({name:"Meadow blades",side:DoubleSide,vertexColors:true,roughness:.88});
  if(extension)mat.defines={...mat.defines,CITY_TURF:1};
  install(mat,"blades-v2",clock,shader=>{
    shader.uniforms.uGrassActors = env.grassActors;
    shader.uniforms.uGrassActorCount = env.grassActorCount;
    Object.assign(shader.uniforms,env.flightWake);
    shader.vertexShader=foliageWake+windField+`
      attribute vec4 grassRoot;
      attribute vec2 grassFacing;
      uniform vec4 uGrassActors[${grassActorLimit}];
      uniform int uGrassActorCount;
      varying float fieldLight;
      varying float vMeadowBend;
      vec2 rotateGrass(vec2 p){return vec2(dot(p,grassFacing),dot(p,vec2(-grassFacing.y,grassFacing.x)));}
      `+shader.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
      vec3 worldRoot = (modelMatrix * vec4(grassRoot.xyz, 1.0)).xyz;
      float bladeDist = length(cameraPosition - worldRoot);
      float bladeFade = 1.0 - smoothstep(${extension ? meadowStart : 27}., ${extension ? meadowEnd : 63}., bladeDist);
      float gust = fieldWind(worldRoot.xz);
      #ifdef CITY_BLOSSOM
        float tip=smoothstep(0.,.187,position.y);
      #else
        float tip = clamp(position.y / .26, 0.0, 1.0);
      #endif
      float ripple = gust + .09 * sin(dot(worldRoot.xz, vec2(2.7, 3.2)) - fieldPhase * 57.0);
      float compression = 0.0;
      vec2 localBend = vec2(0.0);
      if (uGrassActorCount > 0) {
        vec2 actorBend = vec2(0.0);
        for (int i = 0; i < ${grassActorLimit}; ++i) {
          if (i >= uGrassActorCount) break;
          vec4 actor = uGrassActors[i];
          vec2 away = worldRoot.xz - actor.xz;
          float distanceToActor = length(away);
          float height = 1.0 - smoothstep(.16, .37, abs(worldRoot.y - actor.y));
          float pressure = height * (1.0 - smoothstep(.14 * actor.w, actor.w, distanceToActor));
          vec2 direction = distanceToActor > .001 ? away / distanceToActor : grassFacing;
          actorBend += pressure * direction;
          compression = max(compression, pressure);
        }
        if (compression > 0.0) {
          actorBend /= max(1.0, length(actorBend));
          vec3 xAxis = modelMatrix[0].xyz, zAxis = modelMatrix[2].xyz;
          localBend = vec2(dot(actorBend, xAxis.xz) / max(dot(xAxis, xAxis), 1e-8),
                           dot(actorBend, zAxis.xz) / max(dot(zAxis, zAxis), 1e-8));
        }
      }
      if (uFlightCount > 0) {
        vec3 gustBend = fvttDownwash(worldRoot);
        vec3 ax = modelMatrix[0].xyz, az = modelMatrix[2].xyz;
        localBend += vec2(dot(gustBend,ax)/max(dot(ax,ax),1e-8),dot(gustBend,az)/max(dot(az,az),1e-8));
        compression = max(compression, -gustBend.y*1.54);
      }
      vec2 bentNormal = rotateGrass(normal.xz) * (.32 * bladeFade) + (.16 * breeze * ripple + .24 * localBend) * tip * bladeFade;
      objectNormal = normalize(vec3(bentNormal.x, .86, bentNormal.y));
      vMeadowBend = tip * ripple * bladeFade;
      fieldLight = (.16 * vMeadowBend + grassFacing.x * .032) * bladeFade;
      #ifdef CITY_TURF
        float patchLight=sin(dot(worldRoot.xz,vec2(.71,1.42))+.57*sin(worldRoot.x*.61));
        float shadowRoot=.38+.47*smoothstep(0.,.24,position.y);
        float shade=shadowRoot*(.88+.22*grassFacing.y+.15*patchLight);
        #ifdef CITY_BLOSSOM
          shade=mix(shade,1.,smoothstep(.14,.48,color.r));
        #endif
        fieldLight=(1.+fieldLight)*shade-1.;
      #endif`)
      .replace("#include <begin_vertex>",`#include <begin_vertex>
      vec2 spread=position.xz*vec2(1.+.24*grassFacing.x,1.+.16*grassFacing.y)*${extension ? "bladeFade" : "mix(.55,1.0,bladeFade)"};
      #ifdef CITY_BLOSSOM
        transformed.xz=rotateGrass(spread)+(breeze*ripple*.061+localBend*.16)*tip*bladeFade;
      #else
        transformed.xz=rotateGrass(spread)+(breeze*ripple*.15+localBend*.38)*tip*tip*bladeFade;
      #endif
      transformed.y*=(1.0-.60*compression*tip)*bladeFade;
      transformed.y-=abs(ripple)*tip*tip*.03*bladeFade+(1.0-bladeFade)*.04;
      transformed=grassRoot.xyz+transformed*grassRoot.w;`);
    shader.fragmentShader="varying float fieldLight, vMeadowBend;\n"+shader.fragmentShader.replace("#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb*=1.+fieldLight;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor -= .20 * smoothstep(.12, .83, vMeadowBend);")
      .replace("#include <normal_fragment_begin>","#include <normal_fragment_begin>\nnormal*=faceDirection;");
    addTransmission(shader, env, "tip * tip * bladeFade", extension
      ? ".21 + .17 * smoothstep(.10, .83, vMeadowBend)"
      : ".48 + .28 * smoothstep(.10, .83, vMeadowBend)");
  });
  // The instance transform lives in the shader's 'transformed', so native world-XZ fog and shadow receiving see each blade.
  const seedGeometry=new InstancedBufferGeometry();
  seedGeometry.setAttribute("position",new Float32BufferAttribute(bladePatch.positions,3));
  seedGeometry.setAttribute("color",new Float32BufferAttribute(bladePatch.colors,3));
  seedGeometry.setIndex(bladePatch.indices);
  seedGeometry.computeVertexNormals();
  const batches=new Map();
  const span=side==="coast"?4:extension?3:1;
  for(const [col,row,packed] of rows){
    const bx=Math.floor(col/span)*span,bz=Math.floor(row/span)*span,key=bx+","+bz;
    if(!batches.has(key))batches.set(key,{bx,bz,tiles:[],count:0});
    const batch=batches.get(key),bytes=atob(packed);
    batch.tiles.push({col,row,bytes});
    batch.count+=bytes.length/5;
  }
  const maxDist = extension ? meadowEnd : side === "coast" ? 72 : 78;
  for (const {bx,bz,tiles,count} of batches.values()) {
    const roots=new Float32Array(count*4), yaw=new Float32Array(count*2);
    const bounds=new Box3();
    const point=new Vector3();
    let slot=0, stride=Math.max(1,Math.floor(count*.618));
    const gcd=(a,b)=>b?gcd(b,a%b):a;
    while(gcd(stride,count)!==1)stride++;
    for(const {col,row,bytes} of tiles)for(let k=0;k<bytes.length;k+=5){
      const y=(bytes.charCodeAt(k+2)|(bytes.charCodeAt(k+3)<<8))<<16>>16;
      point.set((col-bx)*8+(bytes.charCodeAt(k)+.5)/32-4*span,y/1024,(row-bz)*8+(bytes.charCodeAt(k+1)+.5)/32-4*span);
      point.toArray(roots,slot*4);roots[slot*4+3]=.50+bytes.charCodeAt(k+4)/255*.75;
      const angle=(k*.479992+col*.38+row*.51);
      yaw.set([Math.cos(angle),Math.sin(angle)],slot*2);
      slot=(slot+stride)%count;
      bounds.expandByPoint(point);
    }
    const geo=new InstancedBufferGeometry();
    for(const [key,value] of Object.entries(seedGeometry.attributes))geo.setAttribute(key,value);
    geo.setIndex(seedGeometry.index);
    geo.setAttribute("grassRoot",new InstancedBufferAttribute(roots,4));
    geo.setAttribute("grassFacing",new InstancedBufferAttribute(yaw,2));
    geo.instanceCount=count;
    geo.boundingBox=bounds.expandByScalar(.85);
    geo.boundingSphere=geo.boundingBox.getBoundingSphere(new Sphere());
    const mesh=new Mesh(geo,mat);
    mesh.position.set(bx*8+4*span,0,bz*8+4*span);
    mesh.userData.fieldGrass=true;mesh.receiveShadow=true;mesh.raycast=()=>{};
    let previousBlades=0;
    mesh.onBeforeRender=(renderer,scene,camera)=>{
      const distance=camera.position.distanceTo(point.copy(geo.boundingSphere.center).applyMatrix4(mesh.matrixWorld));
      const worldScale=Math.hypot(mesh.matrixWorld.elements[0],mesh.matrixWorld.elements[1],mesh.matrixWorld.elements[2]) || 1;
      const nearDist=Math.max(0,distance-geo.boundingSphere.radius*worldScale);
      if (nearDist > maxDist) { geo.instanceCount = 0; return; }
      const targetBlades = extension || nearDist < 12 ? 5 : 3;
      if (targetBlades !== previousBlades) {
        geo.setDrawRange(0, 9 * targetBlades);
        previousBlades = targetBlades;
      }
      const fade = Math.min(1, Math.max(0, 1 - (nearDist - 18) / (maxDist - 18)));
      const density = extension ? 1 : fade * fade;
      const renderQuality = env.quality ?? quality;
      const baseScale = side === "coast"
        ? (renderQuality === "economy" ? 0 : renderQuality === "high" ? .18 : .10)
        : (renderQuality === "economy" ? .20 : renderQuality === "high" ? (extension ? .79 : .52) : .38);
      geo.instanceCount = Math.ceil(count * density * baseScale);
    };
    group.add(mesh);
  }
  if(extension?.length)parent.updateVerge=plantVerges(group,extension,mat,env);
  parent.add(group);
  return group;
}
