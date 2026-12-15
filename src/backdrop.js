import { skyHash, cloudLayers, volumeField } from "./cloud-layers.js";
import { harbourSky } from "./harbour-light.js";
import { loadStars, starSeed } from "./star-atlas.js";
import { landscapeShader } from "./backdrop-landscape.js";
import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, Matrix3, Color,
  Scene, WebGLRenderTarget, HalfFloatType, UnsignedByteType, LinearFilter, LessEqualDepth } from "three";
import { normalizeSkyWeather, resolveSkyWeather } from "./sky-weather.js";

const unit = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const celestialScale = value => Number.isFinite(value) ? Math.max(.25, Math.min(4, value)) : 1;
const colorFields = ["horizonColor", "zenithColor", "cloudLight", "cloudShade", "groundColor"];
const lightingColors = ["sunColor", "hemisphereSky", "hemisphereGround"];
const intensityFields = ["sunIntensityScale", "hemisphereIntensityScale", "environmentIntensityScale"];
const colorVector = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

const skyVertex = `varying vec2 screenPoint;
  void main(){
    screenPoint=position.xy;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      gl_Position=vec4(position.xy,0.0,1.0);
    #else
      gl_Position=vec4(position.xy,1.0,1.0);
    #endif
  }`;

const cloudFragment = `
  varying vec2 screenPoint;
  uniform mat3 cameraBasis;
  uniform vec2 lens;
  uniform vec3 eye,sunDirection,horizonColor,cloudLight,cloudShade,lightningDirection;
  uniform vec4 cloudMotion;
  uniform float night,overcast,dusk,cloudDetail,rainIntensity,storminess,lightningFlash,panoramaEnabled;
  ${volumeField}
  void main(){
    vec3 ray=normalize(cameraBasis*vec3(screenPoint*lens,-1.0));
    if(ray.y<=.015){gl_FragColor=vec4(0);return;}
    vec3 origin=fvttCloudOrigin(eye);
    vec4 cirrus=cirrusCloudLayer(origin,ray),low=cumulusLayer(origin,ray,false);
    float weight=1.0-.63*panoramaEnabled*(1.0-smoothstep(0.0,.5,night))*(1.0-.88*dusk);
    float lowAlpha=low.a*weight,highAlpha=cirrus.a*weight*(1.0-lowAlpha);
    float opacity=lowAlpha+highAlpha;
    // Premultiply before filtering the cloud target at the display resolution.
    gl_FragColor=vec4(low.rgb*lowAlpha+cirrus.rgb*highAlpha,opacity);
  }`;

// Decorative background only. No scene documents, targets, collision or map
// extension. Draw behind the board; masked map pixels must remain dark.
export class DistantBackdrop {
  constructor(scene, { quality = "balanced", renderer = null, ...weather } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.bufferSize = new Vector2();
    this.cloudClearColor = new Color();
    this.volumeRequested = true;
    this.weather = normalizeSkyWeather(weather);
    this.quality = quality === "economy" ? "economy" : quality === "high" ? "high" : "balanced";
    this.uniforms = {
      harbourLight: { value: 0 }, starAtlas: { value: null }, starYaw: { value: 0 }, wavePhase: { value: 0 }, fieldPhase: { value: 0 },
      cameraBasis: { value: new Matrix3() }, eye: { value: new Vector3() }, coastal: { value: 0 },
      lens: { value: new Vector2(1, 1) }, board: { value: new Vector2(20, 20) },
      // Match the existing scene's directional light, whose target is (0,0,0).
      // This shades the backdrop only; it does not add another scene light.
      sunDirection: { value: new Vector3(10, 20, 8).normalize() },
      concealBoard: { value: 0 }, blocked: { value: 1 },
      horizonColor: { value: new Color() }, zenithColor: { value: new Color() },
      cloudLight: { value: new Color() }, cloudShade: { value: new Color() },
      groundColor: { value: new Color() }, cloudMotion: { value: new Vector4() },
      night: { value: 0 }, overcast: { value: 0 }, starVisibility: { value: 0 },
      cloudMap: { value: null }, cloudMapEnabled: { value: 0 },
      volumetricClouds: { value: 1 }, rainIntensity: { value: 0 }, storminess: { value: 0 },
      lightningFlash: { value: 0 }, lightningDirection: { value: new Vector3(.4, .45, -.8).normalize() },
      hdrOutput: { value: 0 }, sunScale: { value: 1 }, moonScale: { value: 1 }, dusk: { value: 0 },
      cityClouds: { value: 0 },
      cloudDetail: { value: this.quality === "economy" ? 0 : this.quality === "high" ? 2 : 1 },
      terrainEdgeMap: { value: null }, terrainEdgeEnabled: { value: 0 },
      panorama: { value: null }, panoramaEnabled: { value: 0 },
      atmosphere: { value: 0 }
    };
    const material = new ShaderMaterial({
      uniforms: this.uniforms, depthTest: true, depthWrite: false, depthFunc: LessEqualDepth, toneMapped: false,
      vertexShader: skyVertex,
      fragmentShader: `
        varying vec2 screenPoint;
        uniform mat3 cameraBasis;
        uniform vec3 eye,sunDirection,horizonColor,zenithColor,cloudLight,cloudShade,groundColor;
        uniform vec4 cloudMotion;
        uniform vec2 lens,board;
        uniform sampler2D panorama,terrainEdgeMap;
        uniform float terrainEdgeEnabled;
        uniform float panoramaEnabled;
        uniform float concealBoard,blocked,atmosphere,night,overcast,starVisibility,cloudDetail;
        uniform float harbourLight;
        uniform float hdrOutput,sunScale,moonScale,dusk;
        uniform float volumetricClouds,rainIntensity,storminess,lightningFlash;
        uniform vec3 lightningDirection;
        ${skyHash}
        // Periodic values and their analytic derivative share the same hashes.
        // Four octaves per ridge, not extra height samples for its lighting.
        vec2 noiseSlope(float p,float period){
          float i=mod(floor(p),period),f=fract(p);
          float a=hash(i),b=hash(mod(i+1.0,period));
          return vec2(mix(a,b,f*f*(3.0-2.0*f)),(b-a)*6.0*f*(1.0-f));
        }
        vec2 ridge(float a,float seed){
          a=(a+3.14159265359)/6.28318530718;
          vec2 n0=noiseSlope(a*7.0+seed,7.0),n1=noiseSlope(a*19.0-seed,19.0);
          vec2 n2=noiseSlope(a*53.0+seed,53.0),n3=noiseSlope(a*127.0,127.0);
          return vec2(0.16+dot(vec4(n0.x,n1.x,n2.x,n3.x),vec4(0.42,0.22,0.12,0.06)),
            dot(vec4(n0.y,n1.y,n2.y,n3.y),vec4(2.94,4.18,6.36,7.62))/6.28318530718);
        }
        ${cloudLayers}
        ${harbourSky}
        // One point per seeded spherical grid cell, compact pixel-filtered
        // cores instead of blurred texture speckles. No catalogue/assets.
        float starGrid(vec2 sky,float frequency,float threshold,float seed){
          vec2 p=sky*frequency,id=floor(p),local=fract(p);
          float key=dot(id,vec2(1.0,157.0))+seed;
          float selection=hash(key);
          vec2 center=vec2(.18)+.64*vec2(hash(key+37.0),hash(key+79.0));
          vec2 delta=local-center;
          float pixel=max(length(fwidth(p)),.012);
          float radius=mix(.028,.065,hash(key+113.0));
          float distanceToStar=length(delta);
          float core=1.0-smoothstep(max(0.0,radius-pixel*.45),radius+pixel*.55,distanceToStar);
          // Energy limiting avoids bright cells exploding at low resolution.
          float energy=min(1.0,(radius*radius)/(pixel*pixel)*4.0);
          return step(threshold,selection)*core*energy*mix(.34,1.0,hash(key+19.0));
        }
        vec3 stars(vec3 ray){
          vec2 sky=vec2(atan(ray.z,ray.x)/6.28318530718+.5,asin(clamp(ray.y,-1.0,1.0))/3.14159265359+.5);
          float bright=starGrid(sky,83.0,.969,11.0),fine=starGrid(sky,149.0,.976,53.0);
          float small=cloudDetail>0.5?starGrid(sky,233.0,.985,97.0):0.0;
          return (vec3(.83,.90,1.0)*bright+vec3(1.0,.90,.75)*fine*.65
            +vec3(.60,.73,1.0)*small*.35)*smoothstep(.06,.23,ray.y)*starVisibility;
        }
        vec3 mountain(vec3 color,vec3 rock,vec3 haze,vec3 ray,float angle,
          vec2 shape,float base,float height,float distanceHaze){
          float crest=base+height*shape.x;
          vec3 tangent=vec3(-sin(angle),0.0,cos(angle));
          vec3 normal=normalize(vec3(-ray.x*0.3,0.65,-ray.z*0.3)-tangent*(height*shape.y*3.0));
          float relief=1.0-smoothstep(0.025,0.20,crest-ray.y);
          float light=mix(0.58,0.34+0.66*max(0.0,dot(normal,sunDirection)),relief);
          float valley=smoothstep(0.0,0.16,crest-ray.y);
          vec3 face=rock*(0.62+light*0.6)*mix(vec3(1.0),vec3(.16,.20,.30),night);
          face=mix(face,haze,distanceHaze+valley*0.12);
          float edge=max(0.0007,fwidth(ray.y-crest));
          return mix(color,face,1.0-smoothstep(crest-edge,crest+edge,ray.y));
        }
        ${landscapeShader}
        uniform float coastal;
        void main(){
          vec3 ray=normalize(cameraBasis*vec3(screenPoint*lens,-1.0));
          bool hidden=blocked>0.5;
          if(concealBoard>0.5 && ray.y < -0.00001){
            float t=(-0.025-eye.y)/ray.y;
            vec2 p=eye.xz+ray.xz*t;
            hidden=hidden||(t>0.0&&p.x>=0.0&&p.y>=0.0&&p.x<=board.x&&p.y<=board.y);
          }
          if(hidden){gl_FragColor=vec4(0.00152,0.00212,0.00303,1.0);}
          else if(harbourLight>.5 && coastal>.5){
            vec3 color=harbourRadiance(ray,false,eye,screenPoint*.5+.5);
            float band=1.0-smoothstep(.02,.24,abs(ray.y));
            color=mix(color,skyAerialScatter(ray),atmosphere*band*.18);
            gl_FragColor=vec4(color,1.0);
          }
          else{
            float altitude=ray.y, azimuth=atan(ray.z,ray.x);
            float daylight=max(0.0,dot(ray,sunDirection));
            vec3 haze=horizonColor;
            haze+=vec3(.055,.035,.014)*pow(daylight,5.0)*(1.0-night)*(1.0-overcast*.8);
            haze=mix(haze,horizonColor*vec3(.96,1.03,1.09)+vec3(.018,.014,.010)*(1.0-night),
              coastal*.7*exp(-abs(altitude)*11.0));
            float clearDay=(1.0-night)*(1.0-overcast);
            vec3 color=mix(haze,zenithColor,smoothstep(-.025,mix(.84,.62,clearDay),altitude));
            float photo=panoramaWeight();
            if(photo>0.0){
              vec2 uv=vec2(atan(ray.z,ray.x)/6.28318530718+.5,asin(clamp(ray.y,-1.0,1.0))/3.14159265359+.5);
              float blend=coastal>.5?smoothstep(-.025,.12,altitude):1.0;
              color=mix(color,panoramaRadiance(uv),photo*blend);
            }
            color+=celestialGlow(daylight)*.65;
            if(starVisibility>0.0 && altitude>.06){color+=stars(ray);}
            float moonRadius=.018*moonScale;
            color=celestialDisk(color,ray,.026*sunScale,moonRadius,1.0-.5*overcast);
            float threshold=mix(.55+.06*clearDay,.35,overcast);
            float transmission=skyClouds(color,eye,ray,false,photo,threshold,screenPoint*.5+.5);
            color+=lunarAtmosphereVeil(ray,moonRadius,1.0-transmission)*mix(.75,1.0,transmission)*.85;
            if(coastal<.5) color=scenicLandscape(color,ray,azimuth);
            else if(altitude<0.0) {
              vec3 farWater=mix(vec3(.065,.125,.154),vec3(.006,.013,.023),night);
              color=mix(color,farWater,smoothstep(.012,.40,-altitude)*.86);
            }
            // Full public views blend the distant ridge foot toward the same
            // hue as material fog. No scattering is applied to hidden pixels.
            float horizonBand=1.0-smoothstep(0.02,0.24,abs(altitude));
            color=mix(color,skyAerialScatter(ray),atmosphere*horizonBand*0.22);
            // Sub-byte dither removes wide gradient bands; never touch fog black.
            color+=vec3((hash(dot(gl_FragCoord.xy,vec2(1.0,157.0)))-0.5)/1024.0);
            gl_FragColor=vec4(color,1.0);
          }
          if(hdrOutput<.5){
            #include <colorspace_fragment>
          }
        }`
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.name = "Decorative sky and distant ridges";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10000;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
    this.setWeather(this.weather);
  }
  setTerrainEdge(texture) {
    if (this.disposed) return;
    this.uniforms.terrainEdgeMap.value=texture; this.uniforms.terrainEdgeEnabled.value=0;
  }
  setCoastalBackdrop(coast) {
    this.releaseStars();
    this.coastal?.dispose();
    this.coastal = null;
    this.uniforms.coastal.value = 0;
    if (!coast) return;
    if (this.disposed) { coast.dispose(); return; }
    this.coastal = coast;
    coast.root.visible = false;
    this.scene.add(coast.root);
  }
  releaseStars() {
    this.starAbort?.abort();
    this.starAbort = null;
    this.starTarget?.dispose();
    this.starTarget = null;
    this.starCacheKey = null;
    this.starReady = null;
    this.starRetryAt = 0;
    this.uniforms.starAtlas.value = null;
  }
  prepareStars(preloadNight = false) {
    const u = this.uniforms;
    if (!this.renderer || !u.harbourLight.value || this.weather.stars === false ||
        (!preloadNight && !u.starVisibility.value)) return;
    const key = this.nightSeed + "/" + this.quality;
    if (this.starCacheKey === key && (!this.starRetryAt || performance.now() < this.starRetryAt)) return this.starReady;
    this.releaseStars();
    this.starCacheKey = key;
    const abort = this.starAbort = new AbortController();
    u.starYaw.value = (this.nightSeed >>> 1) / 2147483648;
    this.starReady = loadStars(this.renderer,this.nightSeed,this.quality,abort.signal).then(texture => {
      if (this.starAbort !== abort) { texture.dispose(); return; }
      try { this.renderer.initTexture?.(texture); }
      catch (error) { texture.dispose(); throw error; }
      this.starTarget = texture;
      u.starAtlas.value = u.starVisibility.value ? texture : null;
    }).catch(error => {
      if (!abort.signal.aborted) {
        this.starRetryAt = performance.now() + 5000;
        console.warn("静态星图载入失败",error);
      }
    });
    return this.starReady;
  }
  setPanorama(texture, weight = 1) {
    if (this.disposed) return;
    const intensity = texture ? unit(weight) : 0;
    if (this.uniforms.panorama.value !== texture || this.uniforms.panoramaEnabled.value !== intensity) this.clearCloudMap();
    this.uniforms.panorama.value = texture;
    this.uniforms.panoramaEnabled.value = intensity;
  }
  setHdrOutput(enabled) {
    if (!this.disposed) this.uniforms.hdrOutput.value = enabled ? 1 : 0;
  }
  setVolumetricClouds(enabled) {
    if (this.disposed) return;
    this.volumeRequested = enabled === true;
    this.uniforms.volumetricClouds.value = Number(this.volumeRequested && this.publicSky !== false);
    if (!this.uniforms.volumetricClouds.value) this.clearCloudMap();
  }
  setLightning(flash, direction) {
    if (this.disposed) return;
    const xyz = direction?.isVector3 ? direction.toArray() : direction;
    const length = colorVector(xyz) ? Math.hypot(...xyz) : 0;
    if (length > 0 && Number.isFinite(length)) {
      this.uniforms.lightningDirection.value.set(xyz[0] / length, xyz[1] / length, xyz[2] / length);
    }
    this.uniforms.lightningFlash.value = unit(flash);
  }
  setCelestialScale({ sunScale = 1, moonScale = 1 } = {}) {
    if (this.disposed) return;
    this.uniforms.sunScale.value = celestialScale(sunScale);
    this.uniforms.moonScale.value = celestialScale(moonScale);
  }
  setWeather(value = {}) {
    if (this.disposed) return;
    this.clearCloudMap();
    const patch = value && typeof value === "object" ? value : {};
    this.weather = normalizeSkyWeather({ ...this.weather, ...patch });
    const override = patch.climate;
    const climate = resolveSkyWeather({ ...this.weather, ...override }, (override?.harbourLight ?? patch.harbourLight) === true);
    climate.dusk = unit(override?.dusk ?? patch.dusk ?? climate.dusk);
    for (const name of [...colorFields, ...lightingColors]) {
      if (colorVector(override?.[name])) climate[name] = [...override[name]];
    }
    const direction = override?.sunDirection;
    const length = colorVector(direction) ? Math.hypot(...direction) : 0;
    if (length > 0 && Number.isFinite(length)) climate.sunDirection = direction.map(value => value / length);
    for (const name of intensityFields) {
      if (Number.isFinite(override?.[name])) climate[name] = Math.max(0, Math.min(2, override[name]));
    }
    for (const name of ["night", "overcast", "starVisibility", "rainIntensity", "storminess"]) {
      if (Number.isFinite(override?.[name])) climate[name] = unit(override[name]);
      this.uniforms[name].value = climate[name];
    }
    this.uniforms.dusk.value = climate.dusk;
    this.uniforms.cityClouds.value = Number(override?.peninsula === true);
    this.uniforms.harbourLight.value = Number(climate.harbourLight === true);
    const hasStars = this.weather.stars !== false && climate.harbourLight === true;
    const seed = hasStars ? starSeed(patch.sceneId) : undefined;
    if (hasStars && (this.nightScene !== patch.sceneId || this.nightSeed !== seed)) {
      this.releaseStars();
      this.nightScene = patch.sceneId;
      this.nightSeed = seed;
    }
    if (!hasStars) {
      this.releaseStars();
      this.nightSeed = undefined;
    }
    this.uniforms.starAtlas.value = climate.starVisibility > 0 ? this.starTarget ?? null : null;
    for (const name of colorFields) {
      this.uniforms[name].value.setRGB(...climate[name]);
    }
    this.uniforms.sunDirection.value.fromArray(climate.sunDirection);
    return climate;
  }
  setQuality(quality) {
    if (this.disposed) return;
    const next = quality === "economy" ? "economy" : quality === "high" ? "high" : "balanced";
    if (next !== this.quality) { this.releaseStars(); this.clearCloudMap(); }
    this.quality = next;
    this.uniforms.cloudDetail.value = this.quality === "economy" ? 0 : this.quality === "high" ? 2 : 1;
    if (this.quality === "economy") this.clearCloudMap();
    if (this.quality === "economy") this.uniforms.cloudMotion.value.set(0, 0, 0, 0);
  }
  // Absolute elapsed seconds from the view's own frame clock. All coordinates
  // stay bounded and continuous for arbitrarily long sessions; no own timer.
  tick(elapsedSeconds) {
    if (this.disposed || this.quality === "economy" || !this.mesh.visible
      || this.uniforms.blocked.value > .5 || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) return;
    const wind = (elapsedSeconds % 3600) * Math.PI / 1800;
    const morph = (elapsedSeconds % 240) * Math.PI / 120;
    this.uniforms.cloudMotion.value.set(Math.sin(wind) * 12, (Math.cos(wind) - 1) * 8,
      Math.sin(morph) * .42, (Math.cos(morph) - 1) * .35);
  }
  clearCloudMap() {
    this.cloudStamp = null;
    this.uniforms.cloudMapEnabled.value = 0;
    this.uniforms.cloudMap.value = null;
  }

  releaseCloudTarget() {
    this.clearCloudMap();
    this.cloudTarget?.dispose();
    this.cloudMesh?.geometry.dispose();
    this.cloudMesh?.material.dispose();
    this.cloudMesh?.removeFromParent();
    this.cloudTarget = this.cloudMesh = this.cloudScene = null;
  }

  // Physical drawing-buffer dimensions. Render only the procedural cloud layers.
  updateClouds(renderer, camera, width, height, seconds) {
    const u = this.uniforms;
    if (this.disposed || !renderer || !camera || this.failedCloudRenderer === renderer || !this.publicSky
      || !this.mesh.visible || u.blocked.value >= .5 || u.volumetricClouds.value <= .5 || u.cloudDetail.value <= .5
      || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return this.clearCloudMap();
    const basis = u.cameraBasis.value, lens = u.lens.value, eye = u.eye.value;
    const m = basis.elements;
    // Maximum unnormalised ray elevation over all four corners, including roll.
    // When the whole frustum points down the inline sky also exits before marching.
    if (Math.abs(m[1]*lens.x) + Math.abs(m[4]*lens.y) - m[7] <= .015) return this.clearCloudMap();
    const scale = this.quality === "high" ? 2 / 3 : .5;
    const w = Math.max(1, Math.ceil(width * scale)), h = Math.max(1, Math.ceil(height * scale));
    const last = this.cloudStamp;
    if (last && last.renderer === renderer && last.w === w && last.h === h
      && seconds >= last.time && seconds-last.time < 1/30 - 1e-6
      && last.flash === 0 && u.lightningFlash.value === 0
      && last.eye.equals(eye) && last.basis.equals(basis) && last.lens.equals(lens)) return;
    this.clearCloudMap();
    if (!this.cloudTarget) {
      const floating = renderer.extensions?.has("EXT_color_buffer_float") || renderer.extensions?.has("EXT_color_buffer_half_float");
      this.cloudTarget = new WebGLRenderTarget(w, h, { type: floating ? HalfFloatType : UnsignedByteType,
        minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
      const material = new ShaderMaterial({ uniforms: u, vertexShader: skyVertex, fragmentShader: cloudFragment,
        depthTest: false, depthWrite: false, toneMapped: false });
      this.cloudMesh = new Mesh(new PlaneGeometry(2, 2), material);
      this.cloudMesh.frustumCulled = false;
      this.cloudScene = new Scene();
      this.cloudScene.add(this.cloudMesh);
    } else this.cloudTarget.setSize(w, h);
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace?.(), mip = renderer.getActiveMipmapLevel?.();
    const autoClear = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.cloudClearColor);
    const shadows = renderer.shadowMap, shadowsEnabled = shadows?.enabled;
    try {
      if (shadows) shadows.enabled = false;
      renderer.autoClear = false;
      renderer.setRenderTarget(this.cloudTarget);
      renderer.setClearColor(0, 0);
      renderer.render(this.cloudScene, camera);
      u.cloudMap.value = this.cloudTarget.texture;
      u.cloudMapEnabled.value = 1;
      if (Number.isFinite(seconds)) {
        const stamp = last ?? { eye: new Vector3(), basis: new Matrix3(), lens: new Vector2() };
        stamp.eye.copy(eye); stamp.basis.copy(basis); stamp.lens.copy(lens);
        this.cloudStamp = Object.assign(stamp, { renderer, w, h, time: seconds, flash: u.lightningFlash.value });
      }
    } catch {
      // Inline procedural clouds remain available if the offscreen draw fails.
      this.failedCloudRenderer = renderer;
      this.releaseCloudTarget();
    } finally {
      if (shadows) shadows.enabled = shadowsEnabled;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.cloudClearColor, alpha);
      renderer.setRenderTarget(target, face, mip);
    }
  }

  setAtmosphere(enabled) { this.uniforms.atmosphere.value = enabled === true ? 1 : 0; }
  update(camera, width, depth, vision, enabled = true, elapsedSeconds, completeGeometry = false) {
    if (this.disposed) return;
    this.uniforms.terrainEdgeEnabled.value = completeGeometry && this.uniforms.terrainEdgeMap.value && vision?.ready === true
      && ['full','off'].includes(vision.mode) && vision.preview !== true ? 1 : 0;
    this.mesh.visible = enabled === true;
    if(Number.isFinite(elapsedSeconds)) this.uniforms.fieldPhase.value=(elapsedSeconds%64)*Math.PI/32;
    const validBoard = Number.isFinite(width) && Number.isFinite(depth) && width > 0 && depth > 0;
    const publicScenery = enabled === true && completeGeometry === true && validBoard && vision?.ready === true
      && ["full", "off"].includes(vision.mode) && vision.preview !== true;
    const coastVisible = Boolean(this.coastal && publicScenery);
    const harbourVisible = publicScenery && this.uniforms.harbourLight.value > .5;
    if (this.coastal) this.coastal.root.visible = coastVisible;
    if (harbourVisible) {
      this.prepareStars();
    } else if (this.starAbort) this.releaseStars();
    if (completeGeometry === true && vision?.ready === true && ["full", "off"].includes(vision.mode)
      && vision.preview !== true && Number.isFinite(elapsedSeconds)) {
      this.uniforms.wavePhase.value = this.uniforms.fieldPhase.value;
    }
    this.coastal?.updateShips?.(coastVisible,camera);
    if(coastVisible){
      this.coastal.root.frameTerraces?.(camera);
      this.coastal.root.frameGroves?.(camera);
    }
    this.uniforms.coastal.value = Number(coastVisible || harbourVisible);
    this.uniforms.cameraBasis.value.setFromMatrix4(camera.matrixWorld);
    this.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    const halfFov = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
    this.uniforms.lens.value.set(halfFov * camera.aspect, halfFov);
    this.uniforms.board.value.set(width, depth);
    this.uniforms.concealBoard.value = vision?.mode === "masked" ? 1 : 0;
    this.uniforms.blocked.value = vision?.ready !== true || !["full", "off", "masked"].includes(vision.mode) || !validBoard ? 1 : 0;
    if (!vision?.ready || !["full", "off"].includes(vision.mode) || vision.preview === true) this.setAtmosphere(false);
    this.publicSky = publicScenery;
    this.uniforms.volumetricClouds.value = Number(publicScenery && this.volumeRequested);
    if (elapsedSeconds !== undefined) this.tick(elapsedSeconds);
    if (publicScenery && this.renderer?.getDrawingBufferSize && this.volumeRequested && this.uniforms.cloudDetail.value > .5) {
      this.renderer.getDrawingBufferSize(this.bufferSize);
      this.updateClouds(this.renderer, camera, this.bufferSize.x, this.bufferSize.y, elapsedSeconds);
    } else this.clearCloudMap();
  }
  dispose() {
    if (this.disposed) return;
    this.uniforms.lightningFlash.value = 0;
    this.releaseCloudTarget();
    this.failedCloudRenderer = null;
    this.setCoastalBackdrop(null);
    this.disposed = true; this.mesh.visible = false; this.mesh.removeFromParent();
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}

