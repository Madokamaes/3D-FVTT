import { spellFloor } from './spell-aim.js';
import { CharacterAssetPool, disposeObject } from "./character-pool.js";
import { CharacterRefraction, syncRefraction } from "./character-refraction.js";
import { projectSnapshot } from './state.js';
import { addGrasses, createVegetationEnvUniforms, moveFoliage, updateGrassActors } from "./vegetation.js";
import { bindWaterMaterials, makeBoardWater, SHORE_SEA_LEVEL } from "./water.js";
import { cloudShadowField } from "./cloud-layers.js";
import { readGarrisonSky, skyVisibilityTexture } from "./garrison-skylight.js";
import { WeatherEffectsController } from "./weather-effects.js";
import { SurfaceEnvironmentFx } from "./surface-environment-fx.js";
import { CityAtmosphereController } from "./city-atmosphere.js";
import { DynamicSkyIbl, dynamicIblKey } from "./dynamic-ibl.js";
import { AmbientMotesController } from "./ambient-motes.js";
import { isJoineryDoor, makeDoor, setDoorOpen, dressBoard, showStoreInteriors } from "./joinery.js";
import { createStairFeet, pickHallStair, visualFlight } from './stair-visual.js';
import { isSanctuary, bindSanctuary, isTwoStoreyHall, containHallCamera, restoreHallOrbit } from "./sophia.js";
import { bindBasilica } from "./constantinople-city.js";
import { bindCityField } from "./city-field.js";
import { addSacredArt, bindHalls, citySight, hasCityRooms, isRoomDoor, openFacades, cityRoomKit } from "./city-rooms.js";
import { bindLandmark, isLandmark, landmarkDoor, moveLandmarkDoor } from "./landmark-interiors.js";
import { landmarkMenu } from "./landmark-actions.js";
import landmarkKit from "./data/city-landmarks.json" with {type:"json"};
import { createResidents } from "./city-residents.js";
import { scenery } from "./city-assets.js";
import { bindWonders, isWonderCity, loadCanopy, loadWonders } from "./city-wonders.js";
import { createHallLight } from "./sophia-light.js";
import { dressMarket } from "./market-street.js";
import { dressLandWalls } from "./land-walls.js";
import { fetchHarbourBackdrop, getGarrison, hasHarbourBackdrop, loadHarbourBackdrop } from "./harbour-backdrop.js";
import { resolveRenderingProfile } from "./garrison-assets.js";
import { meadowPlanting, meadowSoil } from "./runtime-data.js";
import { CachedSceneOcclusion } from './scene-occlusion.js';
import { SceneAtmosphere } from './scene-atmosphere.js';
import { applySceneMaterialDetails } from './scene-materials.js';
import { CharacterGroundContact } from "./ground-contact.js";
import { renderQuality, renderPixelRatio, improveTexture, improveModelTextures, createDaylightEnvironment,
  acquireSharedPmremGenerator, releaseSharedPmremGenerator } from "./render-quality.js";
import * as THREE from "three";
import { markEntry } from "./entry-timing.js";
import { createFrameMetrics } from "./frame-metrics.js";
import { uploadWhileLoading, warmEntry } from "./entry-preparation.js";
import { BUILD_VERSION } from "./build-info.js";
import { TerrainOrbitControls } from "./terrain-camera.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { loadSceneSky } from "./scene-sky.js";
import { boardDownload } from "./board-transfer.js";
import { createMapLoading, loadCachedMap } from "./map-loading.js";
import { cachedBoardViews } from "./board-mesh-cache.js";
import { lazyParagonAnimations } from "./lazy-paragon-animations.js";
import { loadCachedCharacter } from "./character-cache.js";
import { downloadScene, embeddedScene } from "./scene-download.js";
import { prefetchGarrisonLod, prepareVegetationLod } from "./scene-vegetation-lod.js";
import { shortestAngle } from "./state.js";
import { isolatePanel, guardPointerRelease } from "./input.js";
import { localImageUrl, localModelUrl, renderLayout } from "./scene.js";
import { fitModel, preparePreciseFit, placeSceneModel } from "./model.js";
import { bindSurfaceTap } from "./gestures.js";
import { bindTargetKey } from "./target-key.js";
import { sha256Bytes } from "./integrity.js";
import { bindWindowControls } from "./window-controls.js";
import { configureCameraFeel, createCameraMotion, zoomCamera,configureCameraRange,updateCameraClipping,constrainCameraAboveGround,releaseCameraLift } from "./camera.js";
import { FrameClock } from "./frame-clock.js";
import { boardTool, updateTool } from "./board-tool.js";
import { bindHudDock } from "./hud-dock.js";
import { createTemplatePlacement, templateFootprint, templateElevation } from "./templates.js";
import { createTemplateVolumeDisplay } from './template-volume-display.js';
import { createCharacterAnimator } from "./character-animation.js";
import { rosariumFace } from "./expressions.js";
import { rosariumClips } from "./alice-motion.js";
import { CHARACTER_SCALE } from "./board-scale.js";
import { seedParagonGrounding } from "./paragon-grounding.js";
import { createCharacterPose, prepareCharacterPose } from "./character-pose.js";
import { CombatEffects } from "./combat-fx.js";
import { CombatAudio } from "./combat-audio.js";
import { bindSoundControls } from "./sound-controls.js";
import { previewHeadVisible } from "./movement-preview.js";
import { VisualMovement } from "./movement-visuals.js";
import { NativeWalkPose } from "./native-walk.js";
import { DistantBackdrop } from "./backdrop.js";
import { blendWeather, normalizeSkyWeather, resolveClimateWithDarkness, TIME_CHOICES, WEATHER_CHOICES } from "./sky-weather.js";
import { normalizeBloomPreset, PostProcessingPipeline } from "./post-processing.js";
import { CameraOcclusionFade } from "./camera-occlusion-fade.js";
import { NearShadowCascade } from "./near-shadow-cascade.js";
import { HeightFogController } from "./height-fog.js";
import { createBoardGrid, applyBoardGridAppearance } from "./board-grid.js";
import { publicCity, sceneryFrame, sceneryVision } from "./city-scenery.js";
import { VisionMaterials } from "./vision-material.js";
import { CachedSceneShadows } from "./scene-shadows.js";
import { installInteractions } from "./interactions.js";
import { createCombatPortraits } from "./combat-portraits.js";
import { createTurnMedallion } from "./turn-medallion.js";
import { canOpenExpressionPicker, createExpressionPicker } from "./expression-picker.js";
import { createPartyRail } from "./party-rail.js";
import { createBoardKeyboardController } from "./camera-keyboard.js";
import { flightMode, preferredFlight } from "./flight-control.js";
import { loadFlightClips, updateFlightPose, clearFlightPose } from "./flight-motion.js";
import { FlightEffects } from "./flight-effects.js";
import { createNativeTokenHud } from "./native-token-hud.js";
import { levelView,levelOverviewBounds } from "./level-view.js";
import { pickTerrain, onTerrain, terrainHeight } from "./terrain-grid.js";
import { createSurfaceFloorDisplay } from "./surface-floor-display.js";
import { createMovementHud } from "./movement-hud.js";
import { createTokenHoverController } from "./token-hover.js";
import { pickDoor, setDoorHover, toggleNativeDoor } from "./door-interaction.js";
import { createWoodenDoor } from "./wooden-doors.js";

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const deckHeights = new WeakMap();
// Pick only the explicitly authored, public single-height top faces. Decorative
// GLB roofs, parapets and wall sides are deliberately not movement surfaces.
function pickSurfacePoint(ray, navigation, {levelId} = {}) {
  if (navigation?.version === 2) {
    if (!Array.isArray(navigation.levels)) return null;
    const level=navigation.levels.find(level=>level.id===levelId);
    if (!level) return null;
    const point=pickSurfacePoint(ray,{...navigation,version:1,heights:level.heights});
    return point ? [...point,level.heights[Math.floor(point[1])][Math.floor(point[0])]] : null;
  }
  const { version, columns, rows, heights, distance, baseElevation } = navigation;
  if (version !== 1 || !Number.isInteger(columns) || columns <= 0 || !Number.isInteger(rows) || rows <= 0
    || !Number.isFinite(distance) || distance <= 0 || !Number.isFinite(baseElevation)
    || !Array.isArray(heights) || heights.length !== rows
    || ![ray.origin?.x, ray.origin?.y, ray.origin?.z, ray.direction?.x, ray.direction?.y, ray.direction?.z].every(Number.isFinite)
    || ray.direction.y >= -1e-10) return null;
  let levels = deckHeights.get(navigation.terrain);
  if(!levels){
    levels=new Set();
    for(const [z,row] of heights.entries()){
      if (!Array.isArray(row) || row.length !== columns) return null;
      for (const [x,height] of row.entries()) {
        if (height === null) continue;
        if (!Number.isFinite(height)) return null;
        if (!navigation.terrain || !onTerrain(navigation,x,z))levels.add(height);
      }
    }
    if(navigation.terrain)deckHeights.set(navigation.terrain,levels);
  }
  const ground=navigation.terrain?pickTerrain(ray,navigation):null;
  let nearest=ground?.travel??Infinity, point=ground?.point??null;
  // Intersect each distinct elevation once, then require the intersected cell
  // to own that elevation. A null/blocked cell has no invisible fallback floor.
  for (const height of levels) {
    const elevation = (height - baseElevation) / distance;
    const travel = (elevation - ray.origin.y) / ray.direction.y;
    if (!Number.isFinite(travel) || travel < 0 || travel >= nearest) continue;
    const x = ray.origin.x + ray.direction.x * travel, z = ray.origin.z + ray.direction.z * travel;
    if (x < 0 || z < 0 || x >= columns || z >= rows || heights[Math.floor(z)][Math.floor(x)] !== height) continue;
    if(navigation.terrain && onTerrain(navigation,Math.floor(x),Math.floor(z)))continue;
    nearest = travel;
    point = [x, z];
  }
  return point;
}

function gltfLoader(manager, ktx2) {
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  if (ktx2) loader.setKTX2Loader(ktx2);
  return loader;
}

// The embedded atlases are private to their GLBs. A kit may share one
// texture across dozens of materials or use a separate cloth normal map.
async function readCityKit(bytes, manager, ktx2) {
  const model = await gltfLoader(manager, ktx2).parseAsync(bytes, "");
  const tracked = new Set();
  model.scene.traverse(o => {
    for (const m of [].concat(o.material ?? [])) for (const texture of Object.values(m)) {
      if (!texture?.isTexture || tracked.has(texture.image)) continue;
      const image = texture.image;
      tracked.add(image);
      if (typeof image?.close === "function") texture.addEventListener("dispose", () => image.close());
    }
  });
  return model;
}

function releaseCharacter(item) {
  if (item.model) {
    item.model.removeFromParent();
    if (!item.modelLease) disposeObject(item.model);
    item.model = null;
  }
  item.modelLease?.release();
  item.modelLease = null;
}

function resolveGtaoFlag(mode) {
  return mode === "on" ? true : mode === "off" ? false : null;
}

function applyOutdoorLight(view, climate) {
  const harbour = climate.harbourLight;
  const fallback = (view.effectQuality ?? view.quality) === "economy" || view.skyProbeFailed;
  // Calibrated on the daylight city. Fade out the fill with the sky blend
  // so a time change never lifts the night interior or doubles fallback light.
  const fill = harbour && !fallback ? (1 - Math.max(climate.night ?? 0, climate.dusk ?? 0))
    * (1 - .65 * (climate.overcast ?? 0)) : 0;
  if (view.hemisphereLight) {
    view.hemisphereLight.color.setRGB(...climate.hemisphereSky);
    view.hemisphereLight.groundColor.setRGB(...climate.hemisphereGround);
    view.hemisphereLight.intensity = (fallback ? 2.4 : 1.15 * (1 + .65 * fill)) * climate.hemisphereIntensityScale;
  }
  if (view.sunLight) {
    view.sceneShadows?.setDirection(climate.sunDirection);
    view.sunLight.shadow.radius = harbour ? 1.05 + 2.45*climate.overcast : 1;
    view.sunLight.shadow.intensity = harbour ? 1 - .58*climate.overcast : 1;
    view.sunLight.color.setRGB(...climate.sunColor);
    view.sunLight.intensity = 3 * climate.sunIntensityScale;
  }
  if (view.scene) view.scene.environmentIntensity = .45 * climate.environmentIntensityScale;
  if (view.renderer) view.renderer.toneMappingExposure = fallback ? 1.1 : 1 + .10 * fill;
}

function wantsMapSky(view) {
  return !!view.sceneDescriptor?.sky && view.backdropEnabled && !renderingPaused(view) && !view.syncSceneDarkness
    && view.skyAppearance?.weather === "overcast" && view.skyAppearance?.timeOfDay === "day";
}

function releaseEntryFence(gate) {
  if (gate?.fence) { gate.gl.deleteSync(gate.fence); gate.fence = null; }
}

// Only the GLB's verified static walls can be omitted. Keep the source lines
// for navigation and create a single visual fallback if the board fails.
function showFallbackWalls(view) {
  const walls = view.bakedWalls;
  if (!walls?.length || view.fallbackWalls || view.sceneModel) return;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, .1),
    new THREE.MeshStandardMaterial({ color: 0x61717e, roughness: .9 }), walls.length);
  const transform = new THREE.Object3D();
  let i = 0;
  for (const { a, b, bottom = 0, height } of walls) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < .001) continue;
    transform.position.set((a[0] + b[0]) / 2, bottom + height / 2, (a[1] + b[1]) / 2);
    transform.scale.set(length, height, 1);
    transform.rotation.y = -Math.atan2(dz, dx);
    transform.updateMatrix();
    mesh.setMatrixAt(i++, transform.matrix);
  }
  mesh.count = i;
  view.visionMaterials.bind(mesh);
  view.wallGroup.add(mesh);
  view.fallbackWalls = mesh;
}

function updateFloorTexture(view, environment) {
  const floor = view.floorMesh;
  if (!floor) return;
  const needsImage = !localModelUrl(environment?.sceneAsset?.src, document.baseURI) || environment?.geometryMasked === true;
  const url = needsImage ? localImageUrl(environment?.background, document.baseURI) : null;
  if (view.floorTextureOwner === floor && view.floorTextureUrl === url) return;
  view.floorTextureOwner = floor;
  view.floorTextureUrl = url;
  view.floorLoadFailed = false;
  view.floorLoading = Boolean(url);
  const revision = view.environmentRevision = (view.environmentRevision ?? 0) + 1;
  floor.material.map?.dispose();
  floor.material.map = null;
  floor.material.color.set(0x25343d);
  floor.material.needsUpdate = true;
  if (!url) return;
  new THREE.TextureLoader().load(url, texture => {
    if (view.closed || view.floorMesh !== floor || view.environmentRevision !== revision) { texture.dispose(); return; }
    view.floorLoading = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    improveTexture(texture, view.renderer, view.quality);
    floor.material.map = texture;
    floor.material.color.set(0xffffff);
    floor.material.needsUpdate = true;
  }, undefined, () => {
    if (!view.closed && view.floorMesh === floor && view.environmentRevision === revision) {
      view.floorLoadFailed = true;
      view.floorLoading = false;
    }
  });
}

function roomAssetUrl(kit, name) {
  if (!kit.root) return new URL("../assets/city-rooms/"+name+".glb", import.meta.url);
  const path = kit.root+name+".glb";
  const route = globalThis.foundry?.utils?.getRoute?.(path);
  return route ? new URL(route, document.baseURI) : new URL("../../../"+path, import.meta.url);
}

function renderingPaused(view, collapsed = view.windowControls?.collapsed, allowCutaway = false) {
  return view.closed || view.failed || view.parked || globalThis.document?.hidden || collapsed || (!allowCutaway && view.levelClipHeight != null);
}

function visionPreview(snapshot) {
  return snapshot?.vision?.preview === true || snapshot?.visionPreview === true || snapshot?.gmVisionPreview === true;
}

function unrestrictedRendering(snapshot) {
  if (publicCity(snapshot)) return true;
  return snapshot?.vision?.ready === true && ["full", "off"].includes(snapshot.vision.mode) && !visionPreview(snapshot)
    && snapshot.environment?.geometryAllowed === true && snapshot.environment.geometryMasked === false;
}

function maskedBoardRain(view, deltaSeconds, paused = renderingPaused(view)) {
  const { snapshot, skyAppearance: climate, visionMaterials } = view;
  const vision = snapshot?.vision;
  if (paused || !climate || !getGarrison(view.sceneDescriptor) || visionPreview(snapshot)
    || !snapshot?.environment?.geometryMasked || vision?.mode !== "masked" || vision.ready !== true
    || !vision.pixels?.length || !visionMaterials?.maskingActive || visionMaterials.lastPixels !== vision.pixels) return;
  return { visibleGroundRain: true, weather: climate.weather, deltaSeconds, time: view.skyElapsed ?? 0,
    rainIntensity: climate.rainIntensity, rainWetness: climate.rainIntensity, storminess: climate.storminess, night: climate.night };
}

function visibleFocus(view, key) {
  if (key == null || !view.snapshot?.tokens?.some(token => token.key === key && token.hidden !== true)) return null;
  const group = view.meshes.get(key)?.group;
  return group?.visible === true ? group.position : null;
}

export class ThreeView {
  constructor({ onClose, onInspect, onNativePoint, actions, externalClock = false, getContext, keyboardMode = "camera",
    cameraFollow = false, onCameraFollow, onEndTurn, onQuality, quality = "high", sceneShadows = true, sky = {}, onWeather, onTimeOfDay,
    onCameraOcclusionFade, onSkyStars,
    bloomPreset = "off", gtaoMode = "on", syncSceneDarkness = false, readSceneDarkness, cameraOcclusionFade = true,
    volumetricClouds = true, fxaaFallback = true, ambientMotes = true, atmosphericFog = true,
    directOutput = false, onAmbientMotes,
    onSyncSceneDarkness = () => {}, soundRoot, soundVolume = .6, onSoundVolume = () => {},
    onVisionPreview, onCombatEffectFinished = () => {}, onCombatSync = () => {} } = {}) {
    this.onClose = onClose;
    this.getContext = getContext;
    this.onCombatSync = onCombatSync;
    this.actions = actions;
    this.externalClock = externalClock;
    this.keyboardMode = keyboardMode;
    this.cameraFollow = cameraFollow;
    this.onCameraFollow = onCameraFollow;
    this.onEndTurn = onEndTurn;
    this.directOutput = directOutput === true;
    this.bloomPreset = normalizeBloomPreset(bloomPreset);
    this.volumetricCloudsEnabled = volumetricClouds !== false;
    this.fxaaFallbackEnabled = fxaaFallback === true;
    this.ambientMotesEnabled = ambientMotes !== false;
    this.atmosphericFogEnabled = atmosphericFog === true;
    this.gtaoMode = gtaoMode;
    this.syncSceneDarkness = syncSceneDarkness === true;
    this.readSceneDarkness = readSceneDarkness;
    this.manualSkyAppearance = normalizeSkyWeather(sky);
    this.skyStarsEnabled = this.manualSkyAppearance.stars;
    this.sceneShadowsEnabled = sceneShadows === true;
    this.cameraOcclusionFadeEnabled = cameraOcclusionFade !== false;
    this.selectedKey = null;
    this.moveMode = false;
    this.targetMode = false;
    this.busy = false;
    this.meshes = new Map();
    this.backgroundLoading = { coast: false };
    this.key = undefined;
    this.closed = false;
    this.parked = false;
    this.lastMovementBudget = null;
    this.medallionPreviewCost = 0;
    this.audio = new CombatAudio({ root: soundRoot, volume: soundVolume });
    quality = this.quality = renderQuality(quality);
    this.fpsCap = quality === "economy" ? 30 : 60;
    this.root = element("section", "fvtt3d-panel fvtt3d-interactive");
    this.root.setAttribute("aria-label", "跑团三维视图");
    const header = this.header = element("header", "fvtt3d-header");
    const version = element("span", "fvtt3d-tag", `v${BUILD_VERSION}`);
    const close = boardTool(document, "close", "fa-xmark", "关闭三维视图", { onClick: () => this.onClose?.() });
    const maximize = boardTool(document, "maximize", "fa-expand", "最大化棋盘");
    const collapse = boardTool(document, "collapse", "fa-minus", "收起窗口");
    this.lowerHudToggle = boardTool(document, "hud", "fa-table-cells", "隐藏动作栏", { className: "fvtt3d-hud-toggle" });
    this.lowerHudToggle.hidden = true;
    this.followToggle = boardTool(document, "follow", "fa-location-crosshairs", "固定视角", {
      className: "fvtt3d-follow-toggle", onClick: () => this.toggleFollow()
    });
    this.flightToggle = boardTool(document, "flight", "fa-feather-pointed", "起飞（F）", {onClick: () => this.toggleFlight()});
    header.append(element("strong", "", "三维视图"), this.flightToggle, this.followToggle, this.lowerHudToggle, collapse, maximize, close);
    this.status = element("div", "fvtt3d-status", "正在准备视图…");
    this.sceneNote = element("div", "fvtt3d-status");
    this.sceneLoadNote = element("div", "fvtt3d-status fvtt3d-scene-load-note");
    this.sceneLoadNote.hidden = true;
    this.visionNote = element("div", "fvtt3d-status");
    this.stage = element("div", "fvtt3d-stage");
    this.stage.tabIndex = 0;
    this.stage.setAttribute("aria-label", "三维棋盘，单击选择，拖动棋子移动，中键旋转，Shift 加中键平移，滚轮缩放");
    this.inputSettings = element("details", "fvtt3d-input-settings");
    const summary = boardTool(document, "settings", "fa-sliders", "操作设置", { tag: "summary" });
    this.inputSettings.append(summary);
    this.inputSettings.addEventListener("toggle", () => {
      if (this.inputSettings.open) this.expressionPicker?.close();
    });
    const cameraTools = this.settingsContent = element("div", "fvtt3d-settings-content");
    if (onNativePoint) {
      const nativePoint = element("button", "fvtt3d-native-point-button", "原生二维操作…");
      nativePoint.type = "button";
      nativePoint.title = "临时让出二维地图，继续原生选点或宏；不会重复施法，完成后可返回三维";
      nativePoint.onclick = () => { this.closeFloatingSettings(); this.inputSettings.open = false; onNativePoint(); };
      cameraTools.append(nativePoint);
    }
    this.settingsHudToggle = element("button", "", "切换 BG3 动作栏");
    this.settingsHudToggle.type = "button";
    this.settingsHudToggle.hidden = true;
    this.settingsHudToggle.onclick = () => this.lowerHudToggle.click();
    cameraTools.append(this.settingsHudToggle);
    this.inputSettings.append(cameraTools);
    this.expressionPickerButton = boardTool(document, "expression", "fa-face-smile", "切换表情", { onClick: () => this.toggleExpressionPicker() });
    this.expressionPickerButton.hidden = true;
    header.insertBefore(this.inputSettings, collapse);
    this.visionButton = element("button", "", "人物视线"); this.visionButton.type = "button"; this.visionButton.hidden = true;
    this.visionButton.title = "GM 选中启用视力的棋子后，预览本客户端原生视野";
    this.visionButton.onclick = async () => {
      if (!this.snapshot?.visionPreviewAvailable) return;
      try { await onVisionPreview?.(!this.snapshot.visionPreview); }
      catch { this.visionNote.textContent = "人物视线预览设置未保存，请重试"; }
    };
    cameraTools.append(this.visionButton);
    this.backdropEnabled = true;
    const backdropButton = element("button", "", "远景：开"); backdropButton.type = "button";
    backdropButton.setAttribute("aria-pressed", "true");
    backdropButton.onclick = () => {
      this.backdropEnabled = !this.backdropEnabled;
      backdropButton.textContent = `远景：${this.backdropEnabled ? "开" : "关"}`;
      backdropButton.setAttribute("aria-pressed", String(this.backdropEnabled));
      this.syncSceneAtmosphere?.();
    };
    const skySelect = (field, label, choices, save) => {
      const select = element("select", "fvtt3d-sky-select");
      select.setAttribute("aria-label", label);
      for (const [value, text] of Object.entries(choices)) {
        const option = element("option", "", `${label} · ${text}`);
        option.value = value;
        select.append(option);
      }
      select.value = this.manualSkyAppearance[field];
      select.onchange = async () => {
        const previous = this.manualSkyAppearance[field], next = select.value;
        select.disabled = true;
        this.setSkyAppearance({ ...this.manualSkyAppearance, [field]: next });
        try { await save?.(next); }
        catch {
          if (!this.closed && this.manualSkyAppearance[field] === next) {
            this.setSkyAppearance({ ...this.manualSkyAppearance, [field]: previous });
            this.actionNote.textContent = `${label}未保存，请重试`;
          }
        } finally {
          select.disabled = field === "timeOfDay" && this.syncSceneDarkness;
        }
      };
      return select;
    };
    this.weatherSelect = skySelect("weather", "天气", WEATHER_CHOICES, onWeather);
    this.timeSelect = skySelect("timeOfDay", "时段", TIME_CHOICES, onTimeOfDay);
    this.syncDarknessButton = element("button");
    this.syncDarknessButton.type = "button";
    this.syncDarknessButton.onclick = async () => {
      const enabled = !this.syncSceneDarkness;
      const revision = this.syncDarknessRevision = (this.syncDarknessRevision ?? 0) + 1;
      this.setSyncSceneDarkness(enabled);
      try { await onSyncSceneDarkness(enabled); }
      catch {
        if (!this.closed && revision === this.syncDarknessRevision) {
          this.setSyncSceneDarkness(!enabled);
          this.actionNote.textContent = "昼夜同步设置未保存，请重试";
        }
      }
    };
    if (onQuality) {
      const label = element("label", "fvtt3d-quality", "画质");
      const select = this.qualitySelect = element("select");
      for (const [id, title] of Object.entries({high:"高清 · 默认", balanced:"均衡", economy:"节能 · 30 FPS"})) {
        const option = element("option", "", title);
        option.value = id; select.append(option);
      }
      const hint = this.qualityHint = element("small");
      hint.setAttribute("role", "status");
      this.setPreferredQuality(quality);
      select.onchange = async () => {
        const previous = this.preferredQuality, choice = select.value;
        select.disabled = true;
        try {
          await onQuality(choice);
          if (!this.closed) this.setPreferredQuality(choice);
        } catch {
          this.setPreferredQuality(previous);
          hint.textContent = "画质未保存，请重试";
        } finally { select.disabled = false; }
      };
      label.append(select,hint);
      cameraTools.append(label);
    }
    const common = element("div", "fvtt3d-visual-controls");
    common.append(this.weatherSelect, this.timeSelect);
    const advanced = element("details", "fvtt3d-advanced");
    const advancedTools = element("div");
    advancedTools.append(this.syncDarknessButton, backdropButton);
    advanced.append(element("summary", "", "画面细节"), advancedTools);
    for (const [key, setter, label, save] of [
      ["cameraOcclusionFadeEnabled", "setCameraOcclusionFade", "遮挡淡出", onCameraOcclusionFade],
      ["ambientMotesEnabled", "setAmbientMotes", "环境微粒", onAmbientMotes],
      ["skyStarsEnabled", "setSkyStars", "夜空星点", onSkyStars]
    ]) {
      const button = this[`${key}Button`] = element("button");
      button.type = "button";
      button.dataset.label = label;
      button.onclick = () => this.changeVisualSetting(key, setter, !this[key], save);
      this.syncVisualToggle(key);
      advancedTools.append(button);
    }
    this.skyStarsEnabledButton.title = "夜晚显示星图，关闭可释放星图纹理";
    cameraTools.append(common, advanced);
    const sound = element("button"), preview = element("button", "", "试听音效");
    sound.type = preview.type = "button";
    const volume = element("input", "fvtt3d-volume"); volume.type="range";volume.min="0";volume.max="100";volume.step="5";
    volume.value=String(Math.round(soundVolume*100));volume.setAttribute("aria-label","三维音效音量");
    const mixer = element("details","fvtt3d-advanced fvtt3d-mixer");
    const channels = element("div"), groups = {};
    const soundTools = element("div", "fvtt3d-sound-controls");
    soundTools.append(sound, volume, preview);
    mixer.append(element("summary", "", "音效与分组"), soundTools, channels);
    for (const [key,name] of [["spells","法术"],["attacks","攻击"],["steps","脚步与风声"]]) {
      const label = element("label","",name), input = element("input"), output = element("output");
      input.type="range"; input.min="0"; input.max="100"; input.step="5";
      input.setAttribute("aria-label",name+"音量");
      label.append(input,output); channels.append(label); groups[key]={input,output};
    }
    this.disposeSoundControls=bindSoundControls({audio:this.audio,root:this.root,sound,volume,preview,groups,
      onVolume:onSoundVolume,canPlay:()=>!this.closed&&!this.parked&&!this.failed&&!document.hidden&&!this.windowControls?.collapsed});
    cameraTools.append(mixer);
    this.surfaceLevelChoice = 'all';
    this.levelPanel = element('div','fvtt3d-level-panel'); this.levelPanel.hidden = true;
    this.levelTools = element('label','fvtt3d-level-tools','楼层 '); this.levelTools.hidden = true;
    this.levelSelect = element('select'); this.levelSelect.setAttribute('aria-label','观察与移动落点楼层');
    this.levelSelect.onchange = () => {
      if (this.busy || this.templatePlacement || this.targetMode || this.snapshot?.targetSelectorActive) return;
      this.surfaceLevelChoice=this.levelSelect.value; this.cameraKeyboard?.clear(); this.tap?.cancel(); this.rightTap?.cancel();
      if (this.snapshot) this.update(this.snapshot);
    };
    this.levelTools.append(this.levelSelect); this.levelPanel.append(this.levelTools);
    this.levelStepTools=element('span');this.levelStepTools.hidden=true;
    this.levelStepButtons=[['上楼',1],['下楼',-1]].map(([label,direction])=>{
      const button=element('button','',label);button.type='button';
      button.onclick=event=>{if(!this.keyboardMovementContext())return;this.cameraKeyboard?.clear();void this.perform('changeLevel',{direction,forceOverLimit:event.shiftKey},this.actingToken());};
      this.levelStepTools.append(button);return button;
    });this.levelPanel.append(this.levelStepTools);
    this.levelHint=element('span','fvtt3d-level-hint');this.levelPanel.append(this.levelHint);
    this.stats = element("span", "fvtt3d-stats");
    this.combatPortraits = createCombatPortraits(this.stage, {
      onFocus: key => this.focusCombatant(key), onFocusDouble: key => this.focusCombatant(key, { smooth: true })
    });
    this.partyRail = createPartyRail(this.stage, {
      onSelect: key => {
        if (this.templatePlacement || this.targetMode || this.snapshot?.targetSelectorActive) return;
        void this.selectToken(key);
      },
      onFocusDouble: key => this.focusCombatant(key, { smooth: true, party: true }),
      onOpenSheet: key => {
        if (this.templatePlacement || this.targetMode || this.snapshot?.targetSelectorActive) return;
        const token = this.snapshot?.tokens.find(token => token.key === key);
        if (token) void this.perform("openSheet", {}, token);
      },
      onClearTargets: () => { void this.perform("clearTargets"); }
    });
    this.selectionLabel = element("span", "fvtt3d-selection", "行动者：未指定");
    this.moveButton = element("button", "", "移动到…");
    this.moveButton.type = "button";
    this.actionNote = element("div", "fvtt3d-status fvtt3d-action-note", "");
    this.actionNote.setAttribute("role", "status");
    this.actionNote.setAttribute("aria-atomic", "true");
    this.hudHint = element("div", "fvtt3d-status fvtt3d-hud-hint");
    this.templateTools = element("div", "fvtt3d-template-tools"); this.templateTools.hidden = true;
    const cancelTemplate=element("button","","取消模板");cancelTemplate.type="button";
    cancelTemplate.onclick=()=>this.templatePlacement?.cancel();
    this.templateTools.append(element("span","","移动鼠标预览范围 · 单击放置 · 滚轮旋转 · Esc 取消"),cancelTemplate);
    this.targetSelectorTools=element("div","fvtt3d-template-tools");this.targetSelectorTools.hidden=true;
    const confirmTargets=element("button","","确认施法目标"),cancelTargets=element("button","","取消施法");
    confirmTargets.type=cancelTargets.type="button";
    confirmTargets.onclick=()=>this.finishTargetSelection(false);cancelTargets.onclick=()=>this.finishTargetSelection(true);
    this.targetSelectorTools.append(element("span","","BG3 正在选目标：点击棋子，然后确认。"),confirmTargets,cancelTargets);
    const grip = element("button", "fvtt3d-resize-grip"); grip.type = "button";
    grip.innerHTML = '<i class="fa-solid fa-up-right-and-down-left-from-center" aria-hidden="true"></i><span class="fvtt3d-icon-fallback" aria-hidden="true">↘</span>';
    grip.title = "拖动调整窗口大小"; grip.setAttribute("aria-label", grip.title);
    const details = element("details", "fvtt3d-details");
    const info = element("summary", "", "场景信息");
    info.append(version);
    details.append(info, this.selectionLabel, this.status, this.sceneNote, this.visionNote, this.hudHint, this.stats);
    if (onInspect) {
      const diagnostics = element("button", "fvtt3d-diagnostics", "性能与连接诊断");
      diagnostics.type = "button";
      diagnostics.title = "查看本机的首帧耗时、帧率和连接状态";
      diagnostics.onclick = onInspect;
      details.append(diagnostics);
    }
    this.landmarkMenu=landmarkMenu(element,()=>this.getContext());
    cameraTools.append(this.landmarkMenu.box,details);
    const workflow = element("div", "fvtt3d-workflow-tools");
    workflow.append(this.levelPanel, this.templateTools, this.targetSelectorTools, this.actionNote);
    this.stage.append(workflow);
    this.stage.append(this.sceneLoadNote);
    this.turnMedallion = createTurnMedallion(this.stage, {
      onEndTurn: () => this.endCombatTurn(),
      onRecenter: () => this.recenterCamera()
    });
    this.expressionPicker = createExpressionPicker(this.stage, {
      getContext: this.getContext,
      getSelection: () => {
        const key=this.selectedKey, item=this.meshes.get(key);
        return item && this.snapshot?.vision?.ready && !this.snapshot.vision.withdrawing
          ? {key, face:item.face, loading:!!item.modelAbort} : null;
      },
      onApplied: message => { if (!this.closed && message) this.actionNote.textContent = message; },
      onClose: () => this.syncExpressionPickerButtons()
    });
    this.createFloatingTools();
    this.mapLoading = createMapLoading(this.stage, () => {
      if (this.closed || this.failed) return;
      const gate = this.entryGate;
      if (!gate || gate.boardError) {
        this.sceneModelKey = null;
        void this.updateSceneModel(this.sceneDescriptor);
        return;
      }
      for (const item of this.meshes.values()) {
        if (item.modelLoadFailed) { item.modelKey = undefined; item.modelLoadFailed = false; }
        if (item.portraitLoadFailed) { item.portraitUrl = undefined; item.portraitLoadFailed = false; }
      }
      if (this.mapSkyError) {
        this.mapSkyError = null;
        this.requestMapSky?.(true);
      }
      if (gate.coastError) {
        this.loadCityWhenVisible = gate.retryCoast;
        gate.coastError = null;
      }
      if (this.floorLoadFailed) {
        this.floorTextureUrl = undefined;
        updateFloorTexture(this, this.snapshot?.environment);
      }
      if (this.backdrop?.starRetryAt) this.backdrop.releaseStars();
      releaseEntryFence(gate);
      gate.warmError = gate.prepared = gate.target = gate.message = null;
      gate.resourcesReady = gate.fenced = false;
      this.lastPrepared = null;
      this.mapLoading.show("正在重试未完成的资源…");
    });
    this.root.append(header, this.stage, grip);
    this.root.addEventListener("pointerdown", event => {
      // Dismiss only our tool menu. Native form controls retain their own focus.
      if (event.target.closest?.(".fvtt3d-input-settings, .fvtt3d-floating-settings, [data-board-tool=settings]")) return;
      if (this.inputSettings.open) this.inputSettings.open = false;
      this.closeFloatingSettings();
    });
    this.root.addEventListener("keydown", event => this.handleKeyDown(event));
    this.root.addEventListener("keyup", event => event.stopPropagation());
    // Prevent gestures from reaching the FVTT board behind the panel.
    this.releasePanelIsolation = isolatePanel(this.root);
    document.body.append(this.root);
    document.body.classList.add("fvtt3d-open");
    try {
      this.windowControls = bindWindowControls(this.root, header, grip, maximize, collapse, document.defaultView, {
        onPresentationChange: mode => this.syncWindowPresentation(mode)
      });
      this.bindHudDock();
      this.syncExpressionPickerButtons();
      this.nativeTokenHud = createNativeTokenHud(this, { getContext,
        onError: error => { if (!this.closed) this.actionNote.textContent = error?.message ?? "原生棋子菜单暂不可用"; } });
      collapse.addEventListener("click",()=>{
        if(this.windowControls.collapsed) { this.actions?.cancelTravel?.(); this.pauseInteractions?.(); this.shadowsNeedRestore = true; this.sceneShadows?.disable(); this.nearShadowCascade?.disable(); this.sceneAtmosphere?.clear(); this.sceneOcclusion?.clear(); this.groundContact?.clear(); void this.nativeTokenHud?.close(); this.templatePlacement?.cancel(); this.cameraKeyboard?.clear(); this.inputSettings.open = false; }
      });
      this.renderer = new THREE.WebGLRenderer({ antialias: quality !== "economy", powerPreference: "high-performance" });
      if (this.renderer.extensions?.has) {
        this.ktx2Ready = import("three/addons/loaders/KTX2Loader.js").then(({ KTX2Loader }) => {
          if (this.closed || this.failed) return;
          const basis = new URL("../libs/basis/", import.meta.url).href;
          const manager = new THREE.LoadingManager();
          manager.setURLModifier(url => {
            if (url.startsWith("blob:") || url.startsWith("data:") ||
              ["basis_transcoder.js", "basis_transcoder.wasm"].some(file => url === basis + file)) return url;
            throw new Error("KTX2 仅接受内嵌贴图和本地转码器");
          });
          this.ktx2Loader = new KTX2Loader(manager).setTranscoderPath(basis).detectSupport(this.renderer);
        }).catch(() => {}); // Other GLB formats remain available on unsupported devices.
      }
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      const gl = this.renderer.getContext();
      this.renderSizeLimit = Math.min(this.renderer.capabilities.maxTextureSize,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
      this.renderer.setClearColor(0x14100d);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = quality === "economy" ? 1.1 : 1.0;
      this.stage.append(this.renderer.domElement);
      this.scene = new THREE.Scene();
      this.groundContact = new CharacterGroundContact({ scene: this.scene, quality });
      this.sceneOcclusion = new CachedSceneOcclusion({ scene: this.scene, quality });
      this.backdrop = new DistantBackdrop(this.scene, { quality, renderer: this.renderer });
      this.createLivingEnvironment();
      this.sceneAtmosphere = new SceneAtmosphere({ scene: this.scene, backdrop: this.backdrop, quality });
      this.visionMaterials = new VisionMaterials();
      this.cityVision = new VisionMaterials();
      this.combatEffects = new CombatEffects(this.scene, { quality, onCue:(name,point,event)=>this.playSound(name,point,event),
        onWithdraw:event=>this.audio?.cancelEvent?.(event.id), onFinished:onCombatEffectFinished });
      const hemisphere = this.hemisphereLight = new THREE.HemisphereLight(0xc6e7ff, quality === "economy" ? 0x3e4032 : 0x4c4538, quality === "economy" ? 2.4 : 1.15);
      this.scene.add(hemisphere);
      const light = this.sunLight = new THREE.DirectionalLight(0xffe0ad, 3);
      light.position.set(10, 20, 8);
      this.scene.add(light, light.target);
      this.sceneShadows = new CachedSceneShadows({ scene: this.scene, renderer: this.renderer, light, enabled: sceneShadows, quality });
      this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 5000);
      this.postProcessing = new PostProcessingPipeline({ renderer: this.renderer, scene: this.scene, camera: this.camera,
        quality, directOutput: this.directOutput, bloomPreset: this.bloomPreset, gtaoEnabled: resolveGtaoFlag(this.gtaoMode),
        fxaaEnabled: this.fxaaFallbackEnabled, temporal: true,
        width: Math.max(1, this.stage.clientWidth), height: Math.max(1, this.stage.clientHeight),
        pixelRatio: this.renderer.getPixelRatio?.() ?? 1 });
      this.backdrop.setHdrOutput(this.postProcessing.hdrActive);
      this.cameraOcclusionFade = new CameraOcclusionFade({ enabled: this.cameraOcclusionFadeEnabled });
      this.nearShadowCascade = new NearShadowCascade({ renderer: this.renderer, scene: this.scene, quality, enabled: sceneShadows });
      this.heightFog = new HeightFogController({ enabled: this.atmosphericFogEnabled, quality, nearStart: 24 });
      this.setSyncSceneDarkness(this.syncSceneDarkness);
      const visibilityChanged = () => {
        this.syncRenderVision();
        this.syncSceneAtmosphere();
      };
      document.addEventListener("visibilitychange", visibilityChanged);
      this.releaseRenderVisibility = () => this.root.ownerDocument.removeEventListener("visibilitychange", visibilityChanged);
      this.combatWarmPending = true;
      this.controls = new TerrainOrbitControls(this.camera, this.renderer.domElement);
      configureCameraFeel(this.controls);
      this.createBoardFeedback();
      this.cameraKeyboard = createBoardKeyboardController({
        element: this.stage, camera: this.camera, controls: this.controls,
        enabled: () => !this.closed && !this.parked && !this.failed && !this.entryGate && !this.windowControls?.collapsed,
        keyboardMode: this.keyboardMode, getCameraMotion: () => this.cameraMotion, plainTurnInTokenMode: true,
        onRecenter: () => this.recenterCamera(),
        canTurn: () => !this.templatePlacement?.spatialAim?.canPitch,
        getMovementContext: () => this.keyboardMovementContext(),
        onToggleFlight: () => this.toggleFlight(),
        onCameraPanChange: active => {
          this.manualCameraPan = active;
          this.setKeyboardPanning?.(active);
        },
        onMove: (request, direction, readStride) => this.moveByKeyboard(request, direction, readStride),
        onError: error => { if (!this.closed) this.actionNote.textContent = error?.message ?? "键盘移动未完成"; }
      });
      this.controls.enableZoom = true;
      this.controls.zoomSpeed = 1.15;
      this.releasePointerGuard = guardPointerRelease(this.renderer.domElement);
      this.raycaster = new THREE.Raycaster();
      this.tap = bindSurfaceTap(this.renderer.domElement, point => this.handleTap(point));
      this.rightTap = bindSurfaceTap(this.renderer.domElement, point => this.handleRightTap(point),
        {button:2,accept:()=>!this.templatePlacement && !this.snapshot?.targetSelectorActive && !this.busy});
      this.releaseTargetKey = bindTargetKey(this.renderer.domElement,this.root,point=>this.handleTargetKey(point),
        {enabled:()=>!this.closed&&!this.parked&&!this.failed&&!this.entryGate&&!this.windowControls?.collapsed&&!this.templatePlacement&&!this.busy});
      this.renderer.domElement.addEventListener("pointerdown",()=>this.stage.focus());
      this.renderer.domElement.addEventListener("contextmenu",event=>event.preventDefault());
      this.controls.screenSpacePanning = false;
      this.controls.minDistance = 1;
      this.controls.maxDistance = 2000;
      this.renderer.domElement.addEventListener("webglcontextrestored", () => {
        if (this.failed && !this.closed) this.onClose?.({ retain: false, reload: true });
      });
      this.renderer.domElement.addEventListener("webglcontextlost", event => this.handleContextLoss(event));
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.stage);
      this.resize();
      this.frameMetrics = createFrameMetrics(this.renderer);
      this.frameClock = new FrameClock(this.fpsCap);this.frameClock.reset(performance.now());
      this.frameCount = 0;
      this.statsStart = performance.now();
      this.frame = requestAnimationFrame(time => this.animate(time));
      this.stage.focus();
      this.refreshSelection();
      this.interactions = installInteractions(this, { ...THREE, createTap: bindSurfaceTap, createPlacement: createTemplatePlacement });
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  createFloatingTools() {
    const tools = this.floatingTools = element("div", "fvtt3d-floating-tools");
    const button = (name, glyph, label, onClick) =>
      boardTool(tools.ownerDocument, name, glyph, label, { className: "fvtt3d-float-btn", onClick });
    this.floatingHudToggle = button("hud", "fa-table-cells", "隐藏动作栏", () => this.lowerHudToggle.click());
    this.floatingHudToggle.hidden = true;
    this.floatingExpressionPickerButton = button("expression", "fa-face-smile", "切换表情", () => this.toggleExpressionPicker());
    this.floatingSettings = element("div", "fvtt3d-floating-settings");
    this.floatingSettings.hidden = true;
    this.floatingSettingsToggle = button("settings", "fa-sliders", "操作设置", () => {
      if (!this.floatingSettings.hidden) { this.closeFloatingSettings(); return; }
      if (!this.windowControls?.maximized || this.windowControls.collapsed || this.closed || this.failed) return;
      this.expressionPicker?.close();
      this.floatingSettings.append(this.settingsContent);
      this.floatingSettings.hidden = false;
      this.floatingSettingsToggle.setAttribute("aria-expanded", "true");
    });
    this.floatingSettingsToggle.setAttribute("aria-expanded", "false");
    const restore = button("restore", "fa-compress", "还原窗口", () => {
      if (this.windowControls?.restore()) this.stage.focus();
    });
    const close = button("close", "fa-xmark", "关闭三维视图", () => this.onClose?.());
    this.floatingFollowToggle = button("follow", "fa-location-crosshairs", "固定视角", () => this.toggleFollow());
    this.floatingFlightToggle = button("flight", "fa-feather-pointed", "起飞（F）", () => this.toggleFlight());
    this.setCameraFollow(this.cameraFollow);
    tools.append(this.floatingFlightToggle, this.floatingFollowToggle, this.floatingHudToggle, this.floatingSettingsToggle, restore, close);
    this.stage.append(tools, this.floatingSettings);
  }

  closeFloatingSettings() {
    if (!this.floatingSettings || this.floatingSettings.hidden) return false;
    this.floatingSettings.hidden = true;
    this.inputSettings.append(this.settingsContent);
    this.floatingSettingsToggle.setAttribute("aria-expanded", "false");
    return true;
  }

  syncWindowPresentation({ maximized, collapsed, suspended }) {
    if (!maximized || collapsed || suspended) this.closeFloatingSettings();
    if (collapsed || suspended) this.expressionPicker?.close();
    this.syncTurnMedallion();
    if (this.postProcessing) {
      this.syncRenderVision(collapsed || suspended);
      this.syncSceneAtmosphere(collapsed || suspended);
    }
  }

  syncExpressionPickerButtons() {
    if (!this.expressionPickerButton) return;
    const allowed = !this.closed && !this.failed && canOpenExpressionPicker(this.getContext?.());
    for (const [button, next] of [[this.expressionPickerButton, this.inputSettings], [this.floatingExpressionPickerButton, this.floatingSettingsToggle]]) {
      button.hidden = !allowed;
      if (!allowed) button.remove();
      else if (button.nextElementSibling !== next) next.before(button);
      button.setAttribute("aria-expanded", String(this.expressionPicker?.isOpen === true));
    }
  }

  toggleExpressionPicker() {
    if (this.closed || this.failed || this.parked || this.windowControls?.collapsed) return;
    this.closeFloatingSettings();
    if (this.inputSettings) this.inputSettings.open = false;
    this.expressionPicker?.toggle();
    this.syncExpressionPickerButtons();
  }

  bindHudDock(dock = bindHudDock) {
    const syncToggle = visible => {
      this.floatingHudToggle?.setAttribute("aria-pressed", String(visible));
      if (this.settingsHudToggle) this.settingsHudToggle.textContent = visible ? "隐藏 BG3 动作栏" : "显示 BG3 动作栏";
      updateTool(this.floatingHudToggle, visible ? "隐藏动作栏" : "显示动作栏");
    };
    this.releaseHudDock = dock(this.root, this.header, {
      toggle: this.lowerHudToggle,
      userId: this.getContext?.()?.game?.user?.id,
      onVisibleChange: syncToggle
    });
  }

  handleKeyDown(event) {
    if (event.defaultPrevented || this.closed || this.failed || this.windowControls?.suspended) return;
    const escape = event.key === "Escape";
    const deleting = event.key === "Delete" && event.target === this.stage && this.root.ownerDocument.activeElement === this.stage;
    if (escape && (event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey)) return;
    const doc = this.root.ownerDocument;
    if (deleting) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
        || doc.hidden || this.parked || this.entryGate || this.windowControls?.collapsed || this.busy
        || this.selectionAwaiting || this.selectionRunning || this.snapshot?.key !== this.key
        || this.templatePlacement || this.targetMode || this.moveMode || this.snapshot?.targetSelectorActive
        || this.snapshot?.targetCleanupBusy || this.nativeTokenHud?.active || this.inputSettings?.open
        || this.expressionPicker?.isOpen || (this.floatingSettings && !this.floatingSettings.hidden)
        || this.interactions?.gestureActive?.()) return;
    }
    // A native dialog or context menu can be open before it receives focus.
    if (escape || deleting) {
      const candidates = doc.querySelectorAll("dialog[open], .app.dialog, .application.dialog, [role='dialog'][aria-modal='true'], #context-menu, [role='menu'], #menu.active");
      for (const node of candidates) {
        if (this.root.contains(node) || (node.localName === "dialog" && !node.open)) continue;
        let visible = true;
        for (let parent = node; parent; parent = parent.parentElement) {
          const style = doc.defaultView.getComputedStyle(parent);
          if (parent.hidden || parent.getAttribute("aria-hidden") === "true" || style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") { visible = false; break; }
        }
        if (visible) return;
      }
      if (deleting) {
        const selected = this.selectedToken();
        if (selected?.actions?.canControl && selected === this.actingToken()) {
          this.cameraKeyboard?.clear();
          void this.perform("deleteToken", { event }, selected);
        }
        return;
      }
      if (this.expressionPicker?.isOpen || (this.floatingSettings && !this.floatingSettings.hidden)) {
        event.preventDefault(); event.stopPropagation();
        if (this.expressionPicker?.isOpen) this.expressionPicker.close();
        else this.closeFloatingSettings();
        this.stage.focus();
        return;
      }
    }
    if (escape && this.inputSettings.open && this.inputSettings.contains(event.target)) {
      // Inputs keep their own Escape behavior; the settings summary/menu can
      // be dismissed without closing or restoring the view beneath it.
      if (event.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']")) return;
      event.preventDefault(); event.stopPropagation();
      this.inputSettings.open = false;
      this.inputSettings.querySelector("summary").focus();
      return;
    }
    if (event.target?.closest?.("input, textarea, select, button, summary, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox'], [role='listbox'], [role='menu'], [role='menuitem']")) { event.stopPropagation(); return; }
    // Only the focused board owns ordinary Esc. Native sheets, chat, HUDs and
    // toolbar controls never become an implicit restore/close shortcut.
    if (escape && (event.target !== this.stage || doc.activeElement !== this.stage)) return;
    event.stopPropagation();
    if (event.target === this.stage && ["+", "=", "-"].includes(event.key)) {
      event.preventDefault(); zoomCamera(this.camera, this.controls, event.key === "-" ? 1.25 : 0.8);
    }
    if (escape) {
      event.preventDefault();
      if (this.nativeTokenHud?.active) void this.nativeTokenHud.close();
      else if (this.interactions?.clearRuler()) return;
      else if (this.templatePlacement) this.templatePlacement.cancel();
      else if (this.attackControls?.cancel()) return;
      else if (this.snapshot?.targetSelectorActive) this.finishTargetSelection(true);
      else if (this.moveMode || this.targetMode) {
        this.moveMode = this.targetMode = false; this.tap?.cancel();
        this.actionNote.textContent = "已取消操作"; this.refreshSelection();
      }
      else if (this.interactions?.cancelNavigation()) return;
      else if (this.stopActiveMovement?.()) return;
      else if (!this.busy) {
        if (!this.windowControls?.restore()) this.onClose?.();
      }
    }
    if (event.key === "Enter" && this.snapshot?.targetSelectorActive) { event.preventDefault(); this.finishTargetSelection(false); }
  }

  handleContextLoss(event) {
    event.preventDefault();
    if (this.closed || this.failed) return;
    this.failed = true;
    releaseEntryFence(this.entryGate);
    this.disposeRenderingEffects?.();
    releaseSharedPmremGenerator(this.renderer);
    this.clearBackgroundLoading();
    this.expressionPicker?.close();
    this.closeFloatingSettings?.();
    this.syncExpressionPickerButtons?.();
    this.syncTurnMedallion?.();
    this.actions?.cancelTravel?.();
    this.pauseInteractions?.();
    this.releaseBoardFeedback?.();
    this.mapLoading?.hide();
    if (this.frame != null) cancelAnimationFrame(this.frame);
    if (this.renderer?.domElement) this.renderer.domElement.style.visibility = "hidden";
    for (const item of this.meshes?.values() ?? []) this.disposeTokenPose?.(item);
    this.characterPool?.dispose();
    this.ktx2Loader?.dispose(); this.ktx2Loader = null;
    this.backdrop?.releaseStars();
    this.sceneAbort?.abort();
    this.vegetationLod?.dispose(); this.vegetationLod = null;
    this.clearSceneSky?.();
    this.clearDaylightEnvironment();
    this.releaseSceneModel();
    // Release viewport chrome and native HUD presentation immediately. A GPU
    // failure must never leave Foundry hidden behind a dead maximized view.
    this.windowControls?.dispose();
    this.releaseHudDock?.();
    this.root.ownerDocument.body.classList.remove("fvtt3d-open");
    this.sceneShadows?.disable();
    this.groundContact?.clear();
    this.sceneAtmosphere?.clear();
    this.sceneOcclusion?.clear();
    this.templatePlacement?.cancel();
    void this.nativeTokenHud?.close();
    this.cameraKeyboard?.clear();
    this.combatPortraits?.update(null);
    this.partyRail?.update(null);
    this.status.textContent = "图形上下文已丢失，可重载三维视图。";
    this.actionNote.textContent = this.status.textContent;
    const reload = this.root.ownerDocument.createElement?.("button");
    if (!reload) return;
    reload.textContent = "重载 3D 视图";
    reload.type = "button";
    reload.onclick = () => this.onClose?.({ retain: false, reload: true });
    this.actionNote.append(reload);
  }

  selectedToken() { return this.snapshot?.tokens.find(token => token.key === this.selectedKey); }

  beginCasting({ id, sceneKey, sourceKey }) {
    if (this.closed || this.failed || sceneKey !== this.key) return false;
    const item = this.meshes.get(sourceKey);
    if (!item?.animator) return false;
    this.cancelMovement(sourceKey);
    return item.animator.beginCasting(id);
  }

  finishCasting({ id, sceneKey, sourceKey }) {
    if (this.closed || this.failed || sceneKey !== this.key) return false;
    const item = this.meshes.get(sourceKey);
    if (!item?.animator?.finishCasting(id)) return false;
    // Keep exact identities, never suppress another spell merely because the
    // source token recently cast something. Bound history for long sessions.
    item.releasedCastingIds ??= new Set();
    item.releasedCastingIds.add(id);
    if (item.releasedCastingIds.size > 32) item.releasedCastingIds.delete(item.releasedCastingIds.values().next().value);
    return true;
  }

  cancelCasting({ id, sceneKey, sourceKey }) {
    if (sceneKey !== this.key) return false;
    return this.meshes.get(sourceKey)?.animator?.cancelCasting(id) ?? false;
  }

  isCasting(sourceKey, id) { return this.meshes.get(sourceKey)?.animator?.isCasting(id) ?? false; }

  playCombatEffect(event) {
    if (this.closed || this.failed || this.windowControls?.collapsed || document.hidden || event.sceneKey !== this.key) return false;
    const item = this.meshes.get(event.sourceKey);
    if (!item) return false;
    if (event.spellId === "dimension-door") {
      // Readable from a side-on board camera. Freeze yaw when the doors open.
      const front = new THREE.Vector3(0,0,1).applyQuaternion(this.camera.quaternion);
      event = { ...event, doorYaw: Math.atan2(front.x,front.z) };
    }
    const castId = event.castingId;
    const lifecycleCast = castId != null && (item.animator?.isCasting?.(castId) || item.releasedCastingIds?.has(castId));
    const motion = lifecycleCast && ["cast", "heal"].includes(event.motion) ? null : event.motion;
    if (motion) this.cancelMovement(event.sourceKey);
    if ((lifecycleCast || (motion && item.animator?.play(motion,event.weapon))) && event.targets[0] && item.model) {
      const target = event.targets[0];
      item.model.rotation.y = item.idleYaw + Math.atan2(target[0] - event.source[0], target[2] - event.source[2]) - item.group.rotation.y;
    }
    // Only change the visual launch point. The native source and target
    // geometry stay fixed for range, templates and persistent effects.
    const cast = lifecycleCast || event.motion === "cast" || event.motion === "heal"
      || (event.effect === "fireball" && event.templateId);
    const focus = cast && item.face && item.group.visible && event.spatial !== false
      && !event.geometryMasked && this.snapshot?.environment?.geometryAllowed
      && event.targets.some(p => p[0] !== event.source[0] || p[2] !== event.source[2])
      ? item.face.crystal() : null;
    return this.combatEffects.play(event,focus,this.snapshot?.environment?.geometryAllowed ? item : null);
  }

  hasCombatEffect(id) { return this.combatEffects?.effects.some(effect => effect.event.id === id) === true; }
  moveCombatEffect(event) {
    return !this.closed && !this.failed && !this.parked && this.key === event.sceneKey
      && this.snapshot?.environment?.geometryAllowed && this.combatEffects?.relocate(event) === true;
  }
  promoteCombatEffect(id,event) { return this.combatEffects?.promote(id,event) ?? false; }
  endCombatEffect(key,reason,options) {
    if (options?.immediate) this.audio?.cancelEvent?.(key);
    return this.combatEffects?.end(key,reason,options) ?? false;
  }

  clearCombatEffects() { this.combatEffects?.clear(); this.audio?.clear(); this.attackControls?.feedback?.clear(); }
  playSound(name,point,event) {
    if(this.closed||this.failed||document.hidden||this.windowControls?.collapsed)return;
    const position=new THREE.Vector3(...point),relative=position.clone().applyMatrix4(this.camera.matrixWorldInverse);
    this.audio?.play(name,{event,pan:relative.x/Math.max(5,-relative.z),attenuation:Math.max(.2,1-position.distanceTo(this.controls.target)/30)});
  }
  cancelMovement(key) {
    const item=this.meshes.get(key);if(!item)return;
    item.movement?.clear();item.nativeWalk?.clear();item.animator?.setMoving(false);
    if(item.target)item.group.position.copy(item.target);
  }
  playMovement(event) {
    if(this.closed||this.failed||document.hidden||this.windowControls?.collapsed||event.sceneKey!==this.key)return false;
    const item=this.meshes.get(event.key);if(!item)return false;
    item.nativeWalk?.clear();
    const points=event.points.map(p=>[...p]);
    // When another native move interrupts a visible walk, start the new display
    // at the new confirmed origin. Never invent a shortcut across path corners.
    item.movement ??= new VisualMovement();
    if(item.walkDisplay) return true;
    if(!item.movement.start(points,event.locomotion))return false;
    item.group.position.fromArray(points[0]);return true;
  }
  syncTokenMovement(item, token, environment, now = performance.now()) {
    if (item.airborne === undefined) item.spawnedAirborne = !!token.airborne;
    item.airborne = !!token.airborne;
    item.target.fromArray(token.position);
    const stair=environment?.hallStairs&&visualFlight(item.target,environment.sceneAsset,environment.baseElevation/5);
    item.stairWalk=!!stair;
    if (item.walkDisplay && !item.walkDisplay.usingNative && token.actions?.canMove && item.walkDisplay.active()) return;
    if (token.nativeContinuous || (environment?.geometryMasked && !environment.geometryAllowed)) {
      if (token.nativeLift && item.group.visible && item.group.position.x===item.target.x && item.group.position.z===item.target.z) {
        const lift=item.movement ??= new VisualMovement();
        if (lift.mode==="fly" && lift.accepts(token.position)) return;
        if (lift.start([item.group.position.toArray(), token.position],"fly")) {
          item.nativeWalk?.clear();
          return;
        }
      }
      item.movement?.clear();
      item.nativeWalk ??= new NativeWalkPose();
      item.nativeWalk.observe(token.position, token.nativeWalk, now, item.stairWalk);
      item.group.position.copy(item.target);
      if (!item.nativeWalk.active) item.animator?.setMoving(false);
    } else {
      item.nativeWalk?.clear();
      if (!environment?.geometryAllowed || !item.movement?.accepts(token.position)) {
        item.movement?.clear(); item.animator?.setMoving(false); item.group.position.copy(item.target);
      }
    }
  }
  advanceTokenAnimation(item, elapsed) {
    item.stairFeet?.reset();
    item.flight?.legs?.reset();
    for (const pose of [item.modelPose, item.miniaturePose, item.portraitPose]) pose?.update(elapsed);
    const visualPose = item.model ? item.modelPose : item.portrait ? item.portraitPose : item.miniaturePose;
    item.animator?.setDown(item.poseState?.down === true || visualPose?.blocksActions === true);
    const motion = item.movement?.update(elapsed) ?? item.nativeWalk?.update(elapsed);
    if (motion) {
      if (motion.position) item.group.position.copy(motion.position);
      if (!item.animator?.isActing && Number.isFinite(motion.yaw)) {
        item.facing = motion.yaw;
      }
      item.animator?.setMoving(!motion.done && motion.locomotion !== "fly", Math.max(.6, motion.speed / .85), motion.speed);
      if (motion.done) item.movement?.clear();
    }
    const flying = item.airborne || item.travelFlying || (motion?.locomotion === "fly" && !motion.done);
    updateFlightPose(item,visualPose,!!flying,elapsed);
    if (motion || item.flight?.intensity > .05 || item.animator?.isActing || visualPose?.isTransitioning) this.shadowMotionPending = true;
    item.animator?.update(elapsed);
    if (!item.animator?.isActing && !item.animator?.hasFlightClips) {
      item.flight?.legs?.apply(item.flight.weight,item.flight.cruise);
    }
    item.face?.update(item.expression,item.animator,elapsed);
    if (item.model && !item.animator?.isActing) {
      const desired = item.idleYaw + (item.facing ?? item.group.rotation.y) - item.group.rotation.y;
      item.model.rotation.y += (shortestAngle(item.model.rotation.y, desired) - item.model.rotation.y) * Math.min(1, elapsed * 12);
    }
    if(!item.flight && this.snapshot?.environment?.hallStairs && item.model && item.model.visible){
      item.stairFeet?.update(item.group.position,this.sceneDescriptor,elapsed,{
        down:visualPose?.blocksActions,acting:item.animator?.isActing,base:this.snapshot.environment.baseElevation/5
      });
    }
  }
  actingToken() {
    const controlled = this.snapshot?.tokens.filter(token => token.controlled && token.owner) ?? [];
    // Wait for the native projection before enabling movement after a change
    // of control, including a release.
    const awaiting = this.selectionAwaiting;
    if (awaiting && (awaiting.release ? controlled.some(token => token.key === awaiting.tokenKey)
      : controlled[0]?.key !== awaiting.tokenKey)) return undefined;
    return controlled.length === 1 ? controlled[0] : undefined;
  }

  keyboardMovementContext() {
    if (this.closed || this.failed || this.parked || this.entryGate || this.windowControls?.collapsed || this.busy || this.flightPending
      || this.templatePlacement || this.targetMode || this.selectionAwaiting
      || this.snapshot?.targetSelectorActive || this.snapshot?.targetCleanupBusy
      || this.snapshot?.key !== this.key || typeof this.actions?.stepMove !== "function") return null;
    const token = this.actingToken();
    if (!token?.actions?.canMove || !token.actions.canControl) return null;
    const mode = this.movementAim?.tokenKey===token.key ? this.movementAim.mode : null;
    if (token.airborne && !preferredFlight(token.actions.allowedAerialModes)) return null;
    const flightControls = token.airborne && flightMode(mode) && this.cameraFollow
      && !this.manualCameraPan && this.controls?.state!==2
      && this.followedItem && this.meshes.get(token.key)===this.followedItem;
    return { sceneKey:this.key,tokenId:token.id, ...(mode && mode!=='ground'?{movementMode:mode}:{}),
      ...(flightControls ? {flightControls:true} : {}) };
  }

  syncFlightControls() {
    const actor = this.actingToken(), airborne = !!actor?.airborne;
    const mode = preferredFlight(actor?.actions?.allowedAerialModes);
    // A hand-edited target height stays independent until a keyboard move.
    const aim = this.movementAim, current = actor && aim?.tokenKey === actor.key;
    if (actor && (!current || aim.followAltitude || airborne !== aim.wasAirborne && aim.wasAirborne !== undefined)) {
      this.movementAim = {tokenKey:actor.key,mode:airborne && mode || 'ground',elevation:actor.elevation,
        followAltitude:true,wasAirborne:airborne};
    } else if (current) aim.wasAirborne = airborne;
    const active = this.keyboardMovementContext() && mode && !actor.pose?.down && !visionPreview(this.snapshot);
    const action = airborne ? '降落' : '起飞';
    const label = !actor ? '先单选一名行动人物' : !mode ? actor.actions?.moveReason || '角色当前没有飞行速度'
      : this.flightPending ? '正在确认起降…' : `${action}（F）${mode==='free'?' · GM 自由移动':''}${airborne?' · 高程 '+Number(actor.elevation?.toFixed(2))+(this.snapshot.environment?.units??''):''} · 固定视角飞行时空格上升，X 下降`;
    for (const button of [this.flightToggle,this.floatingFlightToggle]) if (button) {
      button.disabled = !active;
      button.setAttribute('aria-keyshortcuts','F');
      button.setAttribute('aria-pressed',String(airborne));
      updateTool(button,label,airborne?'fa-arrow-down-long':'fa-feather-pointed');
    }
  }

  async toggleFlight() {
    const request = this.keyboardMovementContext(), actor = this.actingToken();
    if (!request || !this.actions?.toggleFlight || !actor || actor.pose?.down || visionPreview(this.snapshot)
      || this.interactions?.gestureActive?.() || this.windowControls?.suspended || this.nativeTokenHud?.active
      || this.inputSettings?.open || this.expressionPicker?.isOpen || this.floatingSettings?.hidden === false) return;
    const mode = preferredFlight(actor.actions.allowedAerialModes);
    if (!mode) { this.actionNote.textContent = '角色当前没有飞行速度，请先确认飞行能力或施加飞行术'; return; }
    this.flightPending = true;
    this.stage.focus({preventScroll:true});
    this.cameraKeyboard?.clear(); this.tap?.cancel(); this.rightTap?.cancel();
    this.moveMode = false;
    this.refreshSelection();
    const current = () => !this.closed && !this.parked && !this.failed && this.key === request.sceneKey
      && this.actingToken()?.key === actor.key && !this.windowControls?.collapsed && !document.hidden;
    let display;
    try {
      const doc = this.getContext()?.canvas?.scene?.tokens?.get(actor.id);
      await this.actions.settleMovement(doc);
      if (!current() || this.busy || this.templatePlacement || this.targetMode) return;
      const token = this.actingToken(), landing = !!token.airborne;
      this.actionNote.textContent = landing ? '正在降落…' : '正在起飞…';
      display = this.walkDisplayFor(token);
      const result = await this.actions.toggleFlight({...request,movementMode:mode,landing,display});
      if (!current()) return;
      const now = this.actingToken();
      this.movementAim = {tokenKey:now.key,mode:now.airborne ? mode : 'ground',elevation:now.elevation,followAltitude:true};
      this.actionNote.textContent = !result.ok || result.stopped || !!now.airborne===landing ? result.message
        : landing ? '已降落' : this.cameraFollow ? 'WASD 飞行 · 空格上升 · X 下降 · F 降落' : '已起飞 · 开启固定视角后可用空格和 X 升降';
    } catch (error) {
      if (current()) this.actionNote.textContent = error.message;
    } finally {
      if (display && !this.actions.usesTravelDisplay(display)) display.finish();
      this.flightPending = false;
      if (!this.closed) this.refreshSelection();
    }
  }

  refreshLevelView() {
    if (!this.levelTools || !this.levelSelect) return;
    this.landmarkMenu?.refresh();
    const actor=this.actingToken();
    const state=levelView(this.snapshot,this.surfaceLevelChoice,actor);
    const hall=isTwoStoreyHall(this.snapshot?.environment?.sceneAsset);
    this.levelTools.hidden=!state;
    if (!state) {
      this.surfaceLevelChoice='all'; this.levelSelect.replaceChildren(); this.levelOptionsKey=null;
    } else {
      const units=this.snapshot?.environment?.units??'';
      const options=[['all',hall?'完整大殿':'整栋总览（含屋顶）'],['auto','跟随行动人物'],...state.levels.map(level=>[level.id,
        `${level.label} · ${level.minElevation}${units}${hall?"":"（剖开上方）"}`])];
      const key=JSON.stringify(options);
      if(key!==this.levelOptionsKey){this.levelSelect.replaceChildren();for(const [value,label] of options){
        const option=element('option','',label);option.value=value;this.levelSelect.append(option);}this.levelOptionsKey=key;}
      this.surfaceLevelChoice=state.choice;this.levelSelect.value=state.choice;
      this.levelSelect.disabled=!!(this.busy||this.templatePlacement||this.snapshot?.targetSelectorActive||this.targetMode);
    }
    const previousClipHeight = this.levelClipHeight;
    this.levelClipHeight=hall ? null : state?.clipHeight??null;
    if(hall && this.camera && this.controls){
      // A visible acting token may change elevation even when the GM has
      // withheld the support grid. Do not consult private level data here.
      const manual=state && !['all','auto'].includes(state.choice);
      const floor=manual ? state.levelId : actor?.elevation===45 ? 'gallery'
        : actor?.elevation===0 || state?.choice!==this.hallChoice ? 'nave' : this.hallFloor;
      if(floor && (floor!==this.hallFloor || this.hallChoice!==state?.choice)){
        const upper=floor==='gallery';
        const walkingStairs=this.snapshot.environment.hallStairs&&actor?.position?.[2]>=67.48
          && this.hallFloor && this.hallChoice===state?.choice;
        if(!walkingStairs && (manual || upper || this.hallFloor)){
          releaseCameraLift(this.camera,this.controls);
          this.cameraKeyboard?.resetWheelHeight?.();
          const p=this.controls.target;
          if(!manual && actor?.position){
            p.set(actor.position[0],upper?9.66:.87,actor.position[2]);
            this.camera.position.set(p.x,p.y+2.66,p.z+(p.z>57?-5:5));
          } else {
            p.set(32,upper?10.34:2.2,upper?51:32);
            this.camera.position.set(upper?33.75:32,upper?12.61:3.3,upper?60.81:55.6);
          }
          this.controls.update();
          containHallCamera(this.camera,this.controls,this.sceneDescriptor);
        }
        this.hallFloor=floor;
      }
      this.hallChoice=state?.choice;
    }
    if(this.levelPanel)this.levelPanel.hidden=!state&&this.snapshot?.multiLevelNavigation!==true;
    if(this.levelHint)this.levelHint.textContent=this.snapshot?.environment?.hallStairs?'沿红毯走上台阶，按住前进自动折返，松开停步。也可直接点台阶。':hall?'两层同厅 · 到南侧楼梯的地毯上使用上楼／下楼':!state?'到楼梯入口后使用上楼／下楼':state.clipHeight===null
      ?'正在显示整栋建筑；选择楼层查看内部，切层不会移动人物'
      :'上方楼层已隐藏；到楼梯入口后使用上楼／下楼';
    if (previousClipHeight === this.levelClipHeight) return;
    if(this.renderer)this.renderer.clippingPlanes=this.levelClipHeight===null?[]:[new THREE.Plane(new THREE.Vector3(0,-1,0),this.levelClipHeight)];
    const shadowsRestored = this.syncRenderVision?.() === true;
    if (!shadowsRestored && !this.syncingSnapshot && !renderingPaused(this) && unrestrictedRendering(this.snapshot)) this.syncSceneShadows?.();
    this.syncSceneAtmosphere?.();
    this.syncSceneOcclusion?.();
  }

  async moveByKeyboard(request, direction, readStride) {
    const current = this.keyboardMovementContext();
    if (!current || current.sceneKey !== request.sceneKey || current.tokenId !== request.tokenId || current.movementMode !== request.movementMode
      || current.flightControls !== request.flightControls || (direction[2] && !current.flightControls))
      return { ok: false };
    this.tap?.cancel(); this.rightTap?.cancel();
    const actor=this.actingToken();
    if (direction[2] && this.movementAim) this.movementAim.followAltitude = true;
    const display=this.meshes?.get(actor?.key) && this.getContext ? this.walkDisplayFor(actor) : undefined;
    if (display && this.routeDisplay === display) {
      this.movementHud?.clearActiveRoute();
      this.routeDisplay = null;
    }
    let result;
    try { result = await this.actions.stepMove({ ...request, direction, ...(display ? {display, readStride} : {}) }); }
    finally { if (!this.actions.usesTravelDisplay?.(display)) display?.finish(); }
    const latest = this.keyboardMovementContext();
    if (!this.closed && latest?.sceneKey === request.sceneKey && latest.tokenId === request.tokenId
      && result?.ok === false) this.actionNote.textContent = result.message ?? "FVTT 未执行移动";
    return result;
  }

  setKeyboardMode(mode) {
    this.keyboardMode = mode === "token" ? "token" : "camera";
    this.syncFollowControls();
  }

  setCameraFollow(enabled) {
    this.cameraFollow = enabled === true;
    for (const button of [this.followToggle, this.floatingFollowToggle]) {
      if (!button) continue;
      button.setAttribute("aria-pressed", String(this.cameraFollow));
      button.title = this.cameraFollow
        ? "固定视角已开启 · WASD 移动人物 · F 起降 · 飞行中空格上升、X 下降 · Q/E 环绕 · C 回中 · Shift＋WASD 平移"
        : "开启固定视角，选中一名可控人物后用 WASD 移动";
    }
    if (this.controls) this.syncFollowControls();
  }

  async toggleFollow() {
    if (this.savingFollow || this.closed) return;
    const before = this.cameraFollow;
    this.savingFollow = true;
    this.setCameraFollow(!before);
    this.stage.focus({ preventScroll: true });
    try { await this.onCameraFollow?.(!before); }
    catch {
      if (!this.closed) {
        this.setCameraFollow(before);
        this.actionNote.textContent = "固定视角设置未保存，请重试";
      }
    } finally { this.savingFollow = false; }
  }

  syncFollowControls() {
    const actor = this.cameraFollow && !this.selectionAwaiting && this.snapshot?.vision?.ready === true
      && !this.snapshot.vision.withdrawing && this.actingToken();
    const item = actor?.actions?.canControl && visibleFocus(this, actor.key) ? this.meshes.get(actor.key) : null;
    const mode = item ? "token" : this.keyboardMode;
    if (mode !== this.effectiveKeyboardMode) {
      this.effectiveKeyboardMode = mode;
      this.cameraKeyboard?.setKeyboardMode(mode);
      this.interactions?.setKeyboardMode(mode);
    }
    if (item !== this.followedItem) {
      if (this.followedItem || item) {
        this.cameraKeyboard?.clear();
        this.cameraMotion?.cancel();
        configureCameraFeel(this.controls, !!item);
      }
      this.followedItem = item;
      this.trackingActor = false;
      this.lastActorPosition = item?.group.position.clone();
      this.followHeight = item ? this.cameraAnchorHeight(actor) : 0;
      if (item) this.recenterCamera();
    }
    return item;
  }

  cameraAnchorHeight(token) {
    return Math.max(.15, Math.min(2, (token?.model?.height ?? 1.6) * .5));
  }

  recenterCamera() {
    const token = this.actingToken();
    const point = this.meshes.get(token?.key)?.group.position.clone();
    if (point && this.cameraFollow) {
      point.y += this.cameraAnchorHeight(token);
      return this.cameraMotion?.focusPoint(point, { maxDistance: 9 });
    }
    return this.cameraMotion?.focusPoint(point);
  }

  followActor(item, elapsed) {
    const position = item.group.position;
    const moved = !this.lastActorPosition.equals(position);
    this.lastActorPosition.copy(position);
    if (this.manualCameraPan || this.controls.state === 2) {
      this.trackingActor = false;
      return;
    }
    if (moved || item.travelMoving || item.movement?.active || item.nativeWalk?.active) this.trackingActor = true;
    if (this.trackingActor) {
      this.trackingActor = this.cameraMotion.trackActor(position, this.followHeight, elapsed);
    }
  }

  async endCombatTurn() {
    if (this.closed || this.failed || this.parked || !this.snapshot?.combat?.canEndTurn || this.endingTurn) return;
    this.endingTurn = true;
    this.syncTurnMedallion?.();
    try { await this.onEndTurn?.(this.snapshot); }
    catch (error) { if (!this.closed) this.actionNote.textContent = error.message; }
    finally { this.endingTurn = false; this.syncTurnMedallion?.(); this.attackControls?.sync(); }
  }

  stopActiveMovement() {
    if (!this.actions?.isMoving) return false;
    const docs = this.getContext?.()?.canvas?.scene?.tokens;
    const actor = this.actingToken();
    const doc = [actor, ...(this.snapshot?.tokens ?? [])].filter(Boolean)
      .map(token => docs?.get?.(token.id)).find(doc => doc && this.actions.isMoving(doc));
    if (!doc) return false;
    Promise.resolve(this.actions.stopMovement(doc)).catch(error => {
      if (!this.closed) this.actionNote.textContent = error.message;
    });
    return true;
  }

  refreshMovementBudget() {
    if (!this.movementHud && !this.turnMedallion) return;
    const token = this.selectedToken(), gm = this.isGM === true;
    let budget;
    if (token && (token.owner || gm)) {
      try { budget = this.actions?.movementBudget?.({ sceneKey: this.key, tokenId: token.id,
        movementMode: this.movementAim?.tokenKey === token.key ? this.movementAim.mode : "ground" }); }
      catch { /* The native token or scene can disappear before the next projection. */ }
    }
    this.lastMovementBudget = budget ? { ...budget, owner: token.owner, gm, tokenKey:token.key, tokenName:token.publicName || token.name,
      tier: budget.usedCost <= budget.speed ? 'normal' : budget.usedCost <= 2 * budget.speed ? 'double' : 'triple' } : null;
    this.movementHud?.setBudgetBadge(this.lastMovementBudget);
    this.syncTurnMedallion?.();
  }

  syncTurnMedallion() {
    const hidden = this.closed || this.failed || this.parked || this.windowControls?.collapsed;
    this.turnMedallion?.update(hidden ? null : this.snapshot, {
      budget: this.lastMovementBudget, previewCost: this.medallionPreviewCost, ending: this.endingTurn
    });
  }

  setPreviewMovementCost(cost) {
    this.medallionPreviewCost = Number.isFinite(cost) && cost > 0 ? cost : 0;
    this.syncTurnMedallion();
  }

  focusCombatant(key, { smooth = false, party = false } = {}) {
    // No selection/control, target, movement or combat APIs belong here. Look
    // up the latest projection again so a withdrawn/stale portrait cannot act.
    if (this.closed || this.failed || this.windowControls?.collapsed || !this.snapshot?.key || this.snapshot.key !== this.key
      || !(party ? this.snapshot.party : this.snapshot.combat)?.tokenKeys?.includes(key) || !this.camera || !this.controls) return false;
    const token = this.snapshot.tokens.find(candidate => candidate.key === key);
    if (!token || !Array.isArray(token.position) || token.position.length !== 3 || !token.position.every(Number.isFinite)) return false;
    const rendered = this.meshes.get(key)?.group.position;
    const target = rendered?.toArray().every(Number.isFinite) ? rendered.clone() : new THREE.Vector3(...token.position);
    target.y = Math.max(0, target.y);
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.cameraKeyboard?.resetWheelHeight?.();
    if (smooth) return this.cameraMotion?.focusPoint(target);
    releaseCameraLift(this.camera, this.controls);
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.controls.update();
    constrainCameraAboveGround(this.camera, this.controls);
    return true;
  }

  async selectToken(key, { release = false } = {}) {
    if (this.closed || this.failed || this.windowControls?.collapsed || !this.snapshot?.key
      || this.templatePlacement || (this.busy && !this.selectionRunning)) return;
    const target = this.snapshot.tokens.find(token => token.key === key);
    if (this.targetMode || this.snapshot.targetSelectorActive) {
      if (!this.busy && target?.actions?.canTarget) {
        await this.perform("toggleTarget", {}, target);
        this.targetMode = false;
        this.refreshSelection();
      }
      return;
    }
    void this.nativeTokenHud?.close();
    // Keep the newest deliberate click, including a click on an unowned token
    // or empty ground. A slower earlier control result cannot overwrite it.
    this.selectionRequest = { sceneKey: this.key, tokenKey: target?.key ?? null, release, generation: this.selectionGeneration ?? 0 };
    this.selectedKey = release ? null : target?.key ?? null;
    this.moveMode = false;
    this.actionNote.textContent = !release && target && !target.actions?.canControl
      ? "此棋子仅可查看，无法控制；移动仍使用当前行动者。" : "";
    this.refreshSelection();
    if (this.selectionRunning) return this.selectionTask;
    if (!target?.actions?.canControl || !this.actions?.[release ? "releaseToken" : "selectToken"]) return;
    this.selectionRunning = true;
    this.busy = true;
    this.selectionTask = this.applyNativeSelection();
    return this.selectionTask;
  }

  async applyNativeSelection() {
    let handled;
    try {
      while (this.selectionRequest && this.selectionRequest !== handled) {
        const request = this.selectionRequest;
        handled = request;
        if (this.closed || this.failed || this.windowControls?.collapsed || this.key !== request.sceneKey
          || this.snapshot?.key !== request.sceneKey || request.generation !== (this.selectionGeneration ?? 0) || this.templatePlacement
          || this.targetMode || this.snapshot.targetSelectorActive) break;
        const token = this.snapshot.tokens.find(candidate => candidate.key === request.tokenKey);
        if (!token?.actions?.canControl) {
          if (request.tokenKey && !request.release) this.actionNote.textContent = "此棋子已不可控制，请重新选择。";
          break;
        }
        const action = request.release ? "releaseToken" : "selectToken";
        if (!this.actions?.[action]) break;
        this.actionNote.textContent = request.release ? "正在取消选中…" : "正在切换行动角色…";
        this.refreshSelection();
        try {
          const result = await this.actions[action]({ sceneKey: request.sceneKey, tokenId: token.id });
          if (result?.ok === false) throw new Error(result.message ?? "FVTT 未允许更改棋子控制状态");
          // A newer inspection/empty-ground click does not undo the earlier
          // native control. Still wait for that confirmed native actor, while
          // preserving the newest viewed selection and its feedback.
          if (!this.closed && this.key === request.sceneKey && request.generation === (this.selectionGeneration ?? 0)) {
            this.selectionAwaiting = request;
          }
          if (!this.closed && !this.failed && this.key === request.sceneKey && this.selectionRequest === request
            && !this.templatePlacement && !this.targetMode && !this.snapshot?.targetSelectorActive) {
            this.actionNote.textContent = request.release || token.actions?.canMove ? "" : token.actions?.moveReason ?? "";
          }
        } catch (error) {
          if (!this.closed && !this.failed && this.key === request.sceneKey && this.selectionRequest === request
            && !this.templatePlacement && !this.targetMode && !this.snapshot?.targetSelectorActive) {
            if (request.release && this.snapshot.tokens.some(candidate => candidate.key === token.key && candidate.controlled)) {
              this.selectedKey = token.key;
            }
            this.actionNote.textContent = error?.message ?? "无法控制此棋子，请查看 FVTT 原界面";
          }
        }
      }
    } finally {
      this.selectionRunning = false;
      this.selectionTask = null;
      this.busy = false;
      if (!this.closed) {
        if (["正在切换行动角色…", "正在取消选中…"].includes(this.actionNote.textContent)) this.actionNote.textContent = "";
        this.refreshSelection();
      }
    }
  }

  syncNativeSelection() {
    const controlled = this.snapshot?.tokens.filter(token => token.controlled && token.owner) ?? [];
    const signature = JSON.stringify(controlled.map(token => token.key).sort());
    const awaiting = this.selectionAwaiting;
    const confirmed = awaiting && controlled.some(token => token.key === awaiting.tokenKey) === !awaiting.release;
    const preserveNewerView = confirmed && this.selectionRequest
      && this.selectionRequest !== awaiting
      && this.selectionRequest.sceneKey === this.key
      && this.selectionRequest.generation === (this.selectionGeneration ?? 0);
    if (awaiting && (confirmed
      || (this.controlSignature !== undefined && this.controlSignature !== signature)
      || !this.snapshot.tokens.some(token => token.key === awaiting.tokenKey && token.actions?.canControl))) {
      this.selectionAwaiting = null;
    }
    if (this.controlSignature === signature) return;
    this.controlSignature = signature;
    if (this.selectionRunning || preserveNewerView) return;
    // Read native selection only. Never call control() during projection or a
    // controlToken hook: that would cause recursion and steal HUD focus.
    this.selectedKey = controlled.length === 1 ? controlled[0].key : null;
    this.moveMode = this.targetMode = false;
    this.tap?.cancel();
    this.rightTap?.cancel();
  }

  refreshSelection() {
    this.syncFlightControls?.();
    this.refreshLevelView();
    this.refreshMovementBudget?.();
    if(this.levelStepTools){
      this.levelStepTools.hidden=this.snapshot?.multiLevelNavigation!==true||!!this.snapshot?.environment?.hallStairs;
      for(const button of this.levelStepButtons)button.disabled=!this.actions?.changeLevel||!this.keyboardMovementContext();
    }
    this.nativeTokenHud?.sync();
    const token = this.selectedToken();
    const actor = this.actingToken();
    const controlled = this.snapshot?.tokens.filter(candidate => candidate.controlled && candidate.owner) ?? [];
    const blocked=this.busy || Boolean(this.templatePlacement);
    this.selectionLabel.textContent = actor ? `行动者：${actor.name}`
      : `行动者：${this.selectionAwaiting ? '等待原生选择同步' : controlled.length > 1 ? '多选，请单击一人' : '未指定'}`;
    this.selectionLabel.title = this.selectionLabel.textContent;
    this.moveButton.disabled = blocked || !this.actions?.move || !actor?.actions?.canMove;
    this.moveButton.textContent = this.moveMode ? "取消移动" : "移动到…";
    this.moveButton.setAttribute("aria-pressed", String(this.moveMode));
    this.moveButton.title = actor?.actions?.canMove ? "单击地面指定落点" : actor?.actions?.moveReason ?? "先选择棋子";
    this.stage.classList.toggle("moving", this.moveMode);
    this.stage.classList.toggle("targeting", this.targetMode);
    for (const [key, item] of this.meshes) item.selection.visible = key === this.selectedKey;
    this.partyRail?.update(this.snapshot, {
      // Keep character switching responsive while its native control request
      // is pending, but never turn spell target selection into actor control.
      busy: (this.busy && !this.selectionRunning) || !!this.templatePlacement || this.targetMode || !!this.snapshot?.targetSelectorActive,
      actionBusy: blocked,
      actingKey: actor?.key ?? null
    });
    this.expressionPicker?.refresh();
    this.refreshHudHint();
  }

  refreshHudHint() {
    const hudNames = this.snapshot?.actionHuds ?? [];
    this.root.classList.toggle("fvtt3d-has-tah", hudNames.includes("Token Action HUD"));
    const bg3 = hudNames.includes("BG3 HUD");
    if (this.lowerHudToggle) this.lowerHudToggle.hidden = !bg3 || this.isGM === false;
    if (this.floatingHudToggle) this.floatingHudToggle.hidden = !bg3 || this.isGM === false;
    if (this.settingsHudToggle) this.settingsHudToggle.hidden = !bg3 || this.isGM !== false;
    this.targetSelectorTools.hidden = !this.snapshot?.targetSelectorActive;
    this.hudHint.textContent = hudNames.length ? `已启用 ${hudNames.join("、")}` : "可从队伍栏打开角色卡。";
  }

  async finishTargetSelection(cancel) {
    try{
      const result=await this.actions?.finishTargetSelection?.({sceneKey:this.key,cancel});
      if(!this.closed)this.actionNote.textContent=result?.message??"请继续原有施法流程";
    }catch(error){if(!this.closed)this.actionNote.textContent=error.message;}
  }

  setPointerRay({clientX,clientY}) {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if(![clientX,clientY,bounds.left,bounds.top,bounds.width,bounds.height].every(Number.isFinite)
      ||bounds.width<=0||bounds.height<=0)return false;
    if(clientX<bounds.left || clientY<bounds.top || clientX>=bounds.left+bounds.width || clientY>=bounds.top+bounds.height)return false;
    const pointer = new THREE.Vector2((clientX - bounds.left) / bounds.width * 2 - 1, -(clientY - bounds.top) / bounds.height * 2 + 1);
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(pointer, this.camera);
    return true;
  }

  pickToken(point) {
    if(!this.setPointerRay(point))return null;
    const displayed=hit=>{
      if(Number.isFinite(this.levelClipHeight)&&hit.point.y>this.levelClipHeight)return false;
      for(let object=hit.object;object;object=object.parent)if(!object.visible)return false;
      return true;
    };
    // The solid fallback roof/floors must not act like invisible click-through
    // windows. Cut-away faces are ignored just as they are by the renderer.
    const occluders=this.surfaceFloorGroup?.visible?[this.surfaceFloorGroup,this.wallGroup].filter(Boolean):[];
    for (const object of occluders) object.updateWorldMatrix(true, true);
    let nearest = occluders.length
      ? this.raycaster.intersectObjects(occluders, true).find(displayed)?.distance ?? Infinity : Infinity;
    let key = null;
    const ray = new THREE.Ray(), pointOnBody = new THREE.Vector3(), inverse = new THREE.Matrix4();
    for (const [tokenKey, item] of this.meshes) {
      if (!item.group.visible) continue;
      // Intersect the posed character's local bounds. A click never needs to skin
      // tens of thousands of vertices, including those on hidden equipment.
      const pose = item.model?.visible && item.modelPose;
      const targets = item.group.children.filter(child => child.visible && child !== item.model);
      let body;
      if (pose?.bounds) {
        pose.root.updateWorldMatrix(true, false);
        ray.copy(this.raycaster.ray).applyMatrix4(inverse.copy(pose.root.matrixWorld).invert());
        if (ray.intersectBox(pose.bounds, pointOnBody)) {
          pointOnBody.applyMatrix4(pose.root.matrixWorld);
          body = { object: pose.root, point: pointOnBody, distance: pointOnBody.distanceTo(this.raycaster.ray.origin) };
        }
      }
      for (const object of targets) object.updateWorldMatrix(true, true);
      const hits = this.raycaster.intersectObjects(targets, true);
      if (body) hits.push(body);
      for (const hit of hits) {
        if (hit.distance <= nearest && displayed(hit)) { nearest = hit.distance; key = tokenKey; }
      }
    }
    return key;
  }

  movementPoint(point, token=this.selectedToken()) {
    if(!token||!this.setPointerRay(point))return null;
    const aim=this.movementAim, frame=this.snapshot?.coordinateFrame;
    if(aim?.tokenKey===token.key&&aim.mode!=='ground'){
      if(!frame||![frame.distance,frame.baseElevation,aim.elevation].every(Number.isFinite)||frame.distance<=0)return null;
      if(aim.mode==='levitate'&&[token.position?.[0],token.position?.[2]].every(Number.isFinite))
        return [token.position[0],token.position[2],aim.elevation];
      const height=(aim.elevation-frame.baseElevation)/frame.distance;
      const hit=this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-height),new THREE.Vector3());
      if(!hit||![hit.x,hit.z].every(Number.isFinite)||hit.x<0||hit.z<0||hit.x>=this.snapshot.width||hit.z>=this.snapshot.depth)return null;
      return [hit.x,hit.z,aim.elevation];
    }
    const environment=this.snapshot?.environment, navigation=environment?.surfaceNavigation;
    const hall=environment?.hallStairs&&(token.surfaceMovement||environment.geometryMasked);
    const stair=hall&&pickHallStair(this.raycaster.ray,environment.sceneAsset,p=>previewHeadVisible(this.snapshot,p),environment.baseElevation/5);
    if(token.surfaceMovement===true&&navigation!==undefined&&navigation!==null){
      // Never inspect undisclosed heights, even if a stale projection remains
      // during a permission/vision transition. Runtime movement revalidates too.
      if(environment.geometryAllowed!==true||environment.geometryMasked
        ||!['full','off'].includes(this.snapshot?.vision?.mode))return null;
      const state=levelView(this.snapshot,this.surfaceLevelChoice,token);
      const ray=this.raycaster.ray;
      const distance=hit=>hit?((hit[2]-navigation.baseElevation)/navigation.distance-ray.origin.y)/ray.direction.y:Infinity;
      let floor=pickSurfacePoint(ray,navigation,{levelId:state?.levelId});
      if(hall&&['all','auto'].includes(state?.choice)){
        const other=pickSurfacePoint(ray,navigation,{levelId:state.levelId==='nave'?'gallery':'nave'});
        if(distance(other)<distance(floor))floor=other;
      }
      if(stair&&stair.travel<=distance(floor))return stair.point;
      return floor;
    }
    // Ordinary scenes and explicitly free/flying/hovering tokens retain their
    // native current-elevation plane. The snapshot projects this choice using
    // the same rules as native movement; private token flags stay private.
    // Template placement has its own plane and never calls this method.
    if(stair)return stair.point;
    if(!Number.isFinite(token.position?.[1]))return null;
    let plane=token.position[1];
    if(hall&&token.position[2]>67.5&&token.elevation>0&&token.elevation<45)
      plane=((token.elevation>22.5?45:0)-environment.baseElevation)/5;
    const hit=this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-plane),new THREE.Vector3());
    return hit&&[hit.x,hit.z].every(Number.isFinite)?[hit.x,hit.z]:null;
  }

  teleportPoint(point, context, {elevation, token, planeOnly=false} = {}) {
    const frame=this.snapshot?.coordinateFrame, environment=this.snapshot?.environment;
    if(!frame || ![frame.sceneX,frame.sceneY,frame.size,frame.distance,frame.baseElevation,elevation].every(Number.isFinite)
      ||frame.size<=0||frame.distance<=0||!this.setPointerRay(point))return null;
    const publicGeometry=environment?.geometryAllowed===true&&!environment.geometryMasked
      &&['full','off'].includes(this.snapshot?.vision?.mode);
    let hit;
    // Do not even read stale undisclosed topology. The runtime validates native
    // sight and footing again before either preview approval or movement.
    const navigation=publicGeometry&&!planeOnly?environment.surfaceNavigation:null;
    if(navigation){
      const candidates=[];
      const levels=navigation.version===2?navigation.levels: [{id:null}];
      if(!Array.isArray(levels))return null;
      for(const level of levels){
        const candidate=pickSurfacePoint(this.raycaster.ray,navigation,{levelId:level.id});
        if(!candidate)continue;
        const x=Math.floor(candidate[0]), z=Math.floor(candidate[1]);
        const height=candidate[2]??(navigation.terrain && onTerrain(navigation,x,z)
          ? terrainHeight(navigation.terrain,...candidate) : navigation.heights?.[z]?.[x]);
        if(!Number.isFinite(height))continue;
        const y=(height-frame.baseElevation)/frame.distance;
        if(Number.isFinite(this.levelClipHeight)&&y>this.levelClipHeight)continue;
        const position=new THREE.Vector3(candidate[0],y,candidate[1]);
        candidates.push({point:position,elevation:height,distance:position.distanceTo(this.raycaster.ray.origin)});
      }
      candidates.sort((a,b)=>a.distance-b.distance); hit=candidates[0];
    }else{
      const y=(elevation-frame.baseElevation)/frame.distance;
      const position=this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-y),new THREE.Vector3());
      if(position)hit={point:position,elevation};
    }
    if(!hit||![hit.point.x,hit.point.z].every(Number.isFinite)||hit.point.x<0||hit.point.z<0
      ||hit.point.x>=this.snapshot.width||hit.point.z>=this.snapshot.depth)return null;
    return {x:frame.sceneX+hit.point.x*frame.size,y:frame.sceneY+hit.point.z*frame.size,elevation:hit.elevation};
  }

  spellFloor(point) {
    const {environment,vision,coordinateFrame:f}=this.snapshot;
    if (!environment?.geometryAllowed || environment.geometryMasked || !['full','off'].includes(vision.mode)) return f.baseElevation;
    return spellFloor(environment.surfaceNavigation,f,point);
  }

  showTeleportPreview(point, {valid=false,message='',token,centered=true,allowUnseenIntent=false} = {}) {
    this.clearTeleportPreview?.();
    const frame=this.snapshot?.coordinateFrame;
    if(this.closed||!point||!frame||![point.x,point.y,point.elevation,frame.size,frame.distance,frame.baseElevation].every(Number.isFinite)
      ||frame.size<=0||frame.distance<=0||!['full','off','masked'].includes(this.snapshot?.vision?.mode))return;
    const marker=new THREE.Group();
    const ring=new THREE.Mesh(new THREE.RingGeometry(.35,.48,32),new THREE.MeshBasicMaterial({
      color:valid?0x60dda9:0xee7a76,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false,depthTest:!allowUnseenIntent}));
    ring.rotation.x=-Math.PI/2; marker.add(ring);
    marker.position.set((point.x-frame.sceneX)/frame.size+(centered?0:(token?.width??1)/2),(point.elevation-frame.baseElevation)/frame.distance+.04,(point.y-frame.sceneY)/frame.size+(centered?0:(token?.height??1)/2));
    if(!allowUnseenIntent&&!previewHeadVisible(this.snapshot,[marker.position.x,marker.position.z])){disposeObject(marker);return;}
    marker.userData.tokenId=token?.id; this.teleportPreview=marker; this.scene.add(marker);
    if(this.actionNote)this.actionNote.textContent=message||`迷踪步落点：高度 ${point.elevation}；${valid?'可确认':'尚未通过检查'}`;
  }

  clearTeleportPreview() {
    if(!this.teleportPreview)return;
    this.scene.remove(this.teleportPreview); disposeObject(this.teleportPreview); this.teleportPreview=null;
  }

  moveToPointer(point) {
    const token=this.selectedToken();
    if(!token?.actions?.canMove){
      this.moveMode=false;
      if(this.actionNote)this.actionNote.textContent=token?.actions?.moveReason??"请先选中可移动的角色";
      this.refreshSelection();return;
    }
    const hit=this.movementPoint(point,token);
    if(hit)this.perform("move",{point:hit, forceOverLimit: point.shiftKey === true, append: point.ctrlKey === true});
  }

  pickDoorAt(point) {
    if (!this.doors?.size || !this.setPointerRay(point)) return null;
    const blockers = [this.surfaceFloorGroup, this.floorMesh, this.wallGroup].filter(object => object?.visible);
    for (const object of blockers) object.updateWorldMatrix(true, true);
    const obstacle = this.raycaster.intersectObjects(blockers, true).find(hit => {
      if (Number.isFinite(this.levelClipHeight) && hit.point.y > this.levelClipHeight) return false;
      for (let node = hit.object; node; node = node.parent) {
        if (!node.visible || node.userData.pickableDoor) return false;
      }
      return true;
    });
    const nativeSight = (hasCityRooms(this.sceneDescriptor) || isLandmark(this.sceneDescriptor))
      && citySight(this.snapshot, this.getContext());
    return pickDoor(this.raycaster, this.doors, { snapshot: this.snapshot, nativeSight,
      levelClipHeight: this.levelClipHeight, maxDistance: obstacle?.distance });
  }

  async toggleDoor(hit, altLock = false) {
    const key = this.key;
    const result = await toggleNativeDoor({ ...this.getContext(), snapshot: this.snapshot }, hit.wallId, { altLock });
    if (!this.closed && this.key === key && result.message) this.actionNote.textContent = result.message;
  }

  handleTap(point) {
    if(this.closed || this.failed || !this.snapshot?.key)return;
    if(this.templatePlacement){this.templatePlacement.confirm(point);return;}
    if(this.busy&&!this.selectionRunning)return;
    void this.nativeTokenHud?.close();
    if(this.moveMode){this.moveToPointer(point);return;}
    const key = this.pickToken(point);
    if (key && !this.targetMode && !this.snapshot.targetSelectorActive && this.attackControls?.tap(key, point)) return;
    if (!key && !this.targetMode && !this.snapshot.targetSelectorActive) {
      const door = this.pickDoorAt(point);
      if (door) return this.toggleDoor(door);
    }
    return this.selectToken(key, { release: !!key && key === this.selectedKey });
  }

  async handleRightTap(point) {
    if(this.closed || this.failed || this.windowControls?.collapsed || !this.snapshot?.key
      || (this.busy && !this.selectionRunning) || this.templatePlacement || this.targetMode || this.snapshot?.targetSelectorActive)return;
    const key = this.pickToken(point);
    if (key) {
      const token = this.snapshot.tokens.find(token => token.key === key);
      if (!token?.actions?.canControl) return;
      if (this.selectedKey !== key) {
        const sceneKey = this.key;
        await this.selectToken(key);
        if (this.closed || this.parked || this.key !== sceneKey || this.selectedKey !== key ||
          !(this.getContext?.()?.canvas?.tokens?.get?.(token.id)?.controlled ?? token.controlled)) return;
      }
      return this.nativeTokenHud?.toggle(key);
    }
    void this.nativeTokenHud?.close();
    if (this.getContext?.()?.game?.user?.isGM) {
      const door = this.pickDoorAt(point);
      if (door) return this.toggleDoor(door, true);
    }
    if (!this.busy) return this.moveToPointer(point);
  }

  handleTargetKey(point) {
    if(this.closed || this.failed || this.busy || this.templatePlacement || !this.snapshot?.key)return;
    const key=this.pickToken(point), token=this.snapshot.tokens.find(t=>t.key===key);
    if(token?.actions?.canTarget)this.perform("toggleTarget",{keyboard:true,releaseOthers:point.releaseOthers},token);
  }

  walkDisplayFor(token) {
    const item = this.meshes.get(token.key);
    if (item.walkDisplay) return item.walkDisplay;
    const frame = this.snapshot.coordinateFrame;
    const world = p => [(p.x - frame.sceneX) / frame.size + token.width / 2,
      (p.elevation - frame.baseElevation) / frame.distance, (p.y - frame.sceneY) / frame.size + token.depth / 2];
    const length = (a, b) => Math.hypot((b.x - a.x) / frame.size * frame.distance,
      (b.y - a.y) / frame.size * frame.distance, b.elevation - a.elevation);
    let lastShown;
    const display = {
      current: () => lastShown,
      setNativePlayback(value) { this.usingNative = value; },
      reconciled: () => {
        if (!this.closed && this.meshes.get(token.key) === item && this.selectedToken()?.key === token.key
          && /移动确认超时|上一笔移动的结果尚未确认/.test(this.actionNote.textContent))
          this.actionNote.textContent = 'FVTT 已返回移动结果，可以重新选择落点';
      },
      status: message => {
        if (item.walkDisplay === display && this.selectedToken()?.key === token.key && !this.closed
          && this.actionNote.textContent !== message)
          this.actionNote.textContent = message;
      },
      active: () => !this.closed && !this.failed && !this.parked && !document.hidden && !this.windowControls?.collapsed
        && this.meshes.get(token.key) === item && this.snapshot?.tokens.some(t => t.key === token.key && t.actions?.canMove),
      route: info => {
        if (!display.active()) return;
        this.routeDisplay = display;
        this.movementHud?.setActiveRoute(info && { local: true, masked: this.snapshot.vision?.mode === "masked",
          segments: info.segments.map(({ from, to, tier, distance }) => ({ fromWorld: world(from), toWorld: world(to), tier, distance })),
          totalDistance: info.totalDistance, remainingMovement: info.remainingAfter, units: info.units,
          travelDistance: info.clamped && info.path.reduce((sum, point, index, path) =>
            sum + length(path[index - 1] ?? info.segments[0].from, point), 0),
          autoStopped: info.clamped, warning: info.warning });
        if (info?.warning) this.actionNote.textContent = info.warning;
        this.syncTurnMedallion?.();
      },
      show: (p, from, to, meta = {}) => {
        const [x,y,z] = world(p);
        if (!previewHeadVisible(this.snapshot,[x,z])) {
          if (meta.moving === false) { item.travelFlying = item.travelMoving = false; item.animator?.setMoving(false); }
          return;
        }
        lastShown = p;
        item.movement?.clear(); item.nativeWalk?.clear();
        item.group.position.set(x,y,z);
        const dx = to.x - from.x, dz = to.y - from.y;
        if (dx || dz) item.facing = Math.atan2(dx,dz);
        item.travelMoving = meta.moving !== false;
        // Keep the pose while waiting for the final native receipt.
        item.travelFlying = to.action === "fly";
        item.animator?.setMoving(item.travelMoving && to.action !== "fly", meta.speedScale ?? 1, meta.cellsPerSecond);
        this.shadowMotionPending = true;
        if (meta.remainingPath && this.routeDisplay === display) {
          let remaining = 0, previous = p;
          for (const next of meta.remainingPath) {
            remaining += length(previous, next);
            previous = next;
          }
          this.movementHud?.updateProgress(item.group.position, remaining);
        }
      },
      finish: () => {
        if (item.walkDisplay !== display) return;
        delete item.walkDisplay;
        item.travelFlying = item.travelMoving = false;
        if (this.routeDisplay === display) {
          this.movementHud?.clearActiveRoute();
          this.routeDisplay = null;
        }
        item.animator?.setMoving(false);
        if (this.meshes.get(token.key) !== item || this.closed || this.parked || this.failed) {
          this.syncTurnMedallion?.();
          return;
        }
        this.refreshMovementBudget();
        // Reconcile from a fresh projection even if the native update hook
        // ran before this promise resumed.
        const ctx=this.getContext?.();
        if (ctx) this.update(projectSnapshot(ctx));
      }
    };
    item.walkDisplay=display;
    return display;
  }

  async perform(action, extra = {}, sourceToken = null) {
    if (this.parked || this.entryGate) return;
    const token = sourceToken ?? (action === "useActivity" ? this.actingToken() : this.selectedToken());
    if ((!token && action!=="clearTargets") || this.busy || this.templatePlacement || !this.actions?.[action]) return;
    const key = this.key;
    const travel = ['move','changeLevel'].includes(action) && this.meshes?.has(token?.key);
    if (travel) extra = {...extra, display:this.walkDisplayFor(token)};
    else this.busy = true;
    this.moveMode = false;
    this.refreshSelection();
    this.actionNote.textContent = travel ? "正在计算移动路线…" : action === "move" ? "正在等待 FVTT 确认位置…" : "正在处理…";
    try {
      const result = await this.actions[action]({ sceneKey: key, tokenId: token?.id, ...extra });
      if(action==="changeLevel" && result?.ok && !result.stopped && this.key===key && isTwoStoreyHall(this.sceneDescriptor))
        this.surfaceLevelChoice="auto";
      if (!this.closed && this.key === key) this.actionNote.textContent = result?.message ?? "操作已完成";
    } catch (error) {
      if (!this.closed && this.key === key) this.actionNote.textContent = error?.message ?? "操作未完成，请查看 FVTT 原界面";
    } finally {
      if (travel) {
        if (!this.actions.usesTravelDisplay?.(extra.display)) extra.display.finish();
      } else this.busy = false;
      if (!this.closed) this.refreshSelection();
    }
  }

  templatePoint({clientX,clientY}, ctx, template=this.previewTemplate) {
    // Use the frame which actually drew the board and template, including scene
    // padding and grid scale. Leave native snapping and template shapes alone.
    const frame=this.snapshot?.coordinateFrame;
    if(!frame||![clientX,clientY,frame.sceneX,frame.sceneY,frame.size,this.snapshot.width,this.snapshot.depth].every(Number.isFinite)
      ||frame.size<=0)return null;
    const elevation=templateElevation(template,frame);
    if(elevation===null)return null;
    const bounds=this.renderer.domElement.getBoundingClientRect();
    if(![bounds.left,bounds.top,bounds.width,bounds.height].every(Number.isFinite)||bounds.width<=0||bounds.height<=0
      ||clientX<bounds.left||clientX>=bounds.left+bounds.width||clientY<bounds.top||clientY>=bounds.top+bounds.height)return null;
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2((clientX-bounds.left)/bounds.width*2-1,-(clientY-bounds.top)/bounds.height*2+1),this.camera);
    const point=this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-elevation),new THREE.Vector3());
    if(!point||![point.x,point.z].every(Number.isFinite)||point.x<0||point.z<0||point.x>this.snapshot.width||point.z>this.snapshot.depth)return null;
    return {x:frame.sceneX+point.x*frame.size,y:frame.sceneY+point.z*frame.size};
  }

  async runTemplatePreview(template, start, ctx) {
    if(this.templatePlacement)throw new Error("已有范围模板正在放置，请先确认或取消");
    this.rightTap?.cancel();
    const originalScene=ctx.canvas.scene,originalControls=this.controls.enabled;
    let session,nativePromise;
    const surface=this.renderer.domElement;
    const move=event=>session?.move(event);
    const rotate=event=>{event.preventDefault();event.stopImmediatePropagation();session?.rotate(event);};
    const cancel=event=>{event.preventDefault();event.stopImmediatePropagation();session?.cancel();};
    try {
      this.controls.enabled=false;this.moveMode=this.targetMode=false;this.tap?.cancel();
      this.templateTools.hidden=false;this.stage.classList.add("placing-template");
      this.actionNote.textContent="在三维地图上放置范围；目标与掷骰由 FVTT / Midi 处理";
      if(template.document?.flags?.['fvtt-browser-3d']?.volume)
        this.actionNote.textContent='三维范围随施法者所在高度放置；移动鼠标选位置，滚轮调整水平方向。';
      session=createTemplatePlacement({template,toPoint:screen=>this.templatePoint(screen,ctx,template),
        isCurrent:()=>!this.closed&&ctx.game.socket?.connected===true&&ctx.canvas.ready&&ctx.canvas.scene===originalScene&&ctx.game.user.can("TEMPLATE_CREATE")
          &&(ctx.game.user.isGM||template.activity?.actor?.testUserPermission?.(ctx.game.user,"OWNER")===true),
        onError:error=>{if(!this.closed)this.actionNote.textContent=error?.message??"范围放置未完成";}});
      this.templatePlacement=session;this.previewTemplate=template;
      nativePromise=start();
      this.refreshSelection();
      surface.addEventListener("pointermove",move);
      surface.addEventListener("wheel",rotate,{capture:true,passive:false});
      surface.addEventListener("contextmenu",cancel,true);
      this.stage.focus();
      return await nativePromise;
    } finally {
      session?.dispose();
      surface.removeEventListener("pointermove",move);
      surface.removeEventListener("wheel",rotate,true);
      surface.removeEventListener("contextmenu",cancel,true);
      this.templatePlacement=null;this.previewTemplate=null;
      this.drawTemplatePreview(null);
      if(!this.closed){this.controls.enabled=originalControls;this.templateTools.hidden=true;this.stage.classList.remove("placing-template");this.refreshSelection();}
    }
  }

  footprintObject(footprint) {
    const group=new THREE.Group(),shape=new THREE.Shape();
    footprint.points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
    const fill=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color:0xffbc52,transparent:true,opacity:0.24,depthWrite:false,side:THREE.DoubleSide}));
    fill.rotation.x=-Math.PI/2;fill.position.y=footprint.elevation+0.025;
    const line=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(footprint.points.map(([x,z])=>new THREE.Vector3(x,footprint.elevation+0.03,z))),new THREE.LineBasicMaterial({color:0xffd166}));
    group.add(fill,line);
    const volume=createTemplateVolumeDisplay(footprint.volume);if(volume)group.add(volume);
    this.visionMaterials.bind(group, { currentOnly: true });return group;
  }

  drawTemplatePreview(footprint) {
    const key=JSON.stringify(footprint);if(this.templatePreviewKey===key)return;this.templatePreviewKey=key;
    if(this.templatePreviewMesh){this.scene.remove(this.templatePreviewMesh);disposeObject(this.templatePreviewMesh);this.templatePreviewMesh=null;}
    if(footprint){this.templatePreviewMesh=this.footprintObject(footprint);this.scene.add(this.templatePreviewMesh);}
  }

  updateTemplates(templates=[]) {
    const key=JSON.stringify(templates);if(this.templatesKey===key)return;this.templatesKey=key;
    if(this.templateGroup){this.scene.remove(this.templateGroup);disposeObject(this.templateGroup);}
    this.templateGroup=new THREE.Group();
    for(const footprint of templates)this.templateGroup.add(this.footprintObject(footprint));
    this.scene.add(this.templateGroup);
  }

  resize() {
    if (this.parked) return;
    const width = this.stage.clientWidth, height = this.stage.clientHeight;
    if (!width || !height) return;
    this.devicePixelRatio = window.devicePixelRatio || 1;
    // MSAA resolves silhouettes, but thin roof tiles and foliage also need
    // extra shading samples. Preserve native density on 4K and HiDPI screens.
    const supersample = this.quality === "high" ? Math.min(1.5, Math.sqrt(5760000 / (width * height))) : 0;
    const ratio = renderPixelRatio(this.quality, Math.max(this.devicePixelRatio, supersample),
      width, height, this.renderSizeLimit ?? this.renderer.capabilities?.maxTextureSize);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.postProcessing?.setSize(width, height, ratio);
    if (width === this.renderWidth && height === this.renderHeight) return;
    this.renderWidth = width;
    this.renderHeight = height;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  resetCamera() {
    releaseCameraLift(this.camera, this.controls);
    this.controls.resetOrientation?.();
    this.cameraKeyboard?.resetWheelHeight?.();
    const width = this.dimensions?.[0] ?? 20;
    const depth = this.dimensions?.[1] ?? 20;
    const span = Math.max(width, depth, 8);
    this.controls.target.set(width / 2, 0, depth / 2);
    this.camera.position.set(width / 2 + span * 0.75, span * 0.95, depth / 2 + span * 0.95);
    configureCameraRange(this.camera,this.controls,width,depth);
    this.hallFloor=this.hallChoice=null;
    if(isTwoStoreyHall(this.snapshot?.environment?.sceneAsset)){
      this.controls.target.set(32,2.2,32);
      this.camera.position.set(32,3.3,55.6);
      this.controls.maxDistance=68;
      this.controls.update();
      containHallCamera(this.camera,this.controls,this.sceneDescriptor);
      return;
    }
    const bounds=levelOverviewBounds(this.snapshot);
    if(bounds){
      // Include the exterior ground as well as the occupied upper floors.
      for(const x of [0,width])for(const z of [0,depth])bounds.push([x,0,z]);
      const top=Math.max(0,...bounds.map(point=>point[1]));
      this.controls.target.y=top/2;
      const direction=new THREE.Vector3(.75,.95,.95).normalize();
      this.camera.position.copy(this.controls.target).add(direction);this.camera.lookAt(this.controls.target);
      const inverse=this.camera.quaternion.clone().invert(),tanY=Math.tan(this.camera.fov*Math.PI/360)/this.camera.zoom;
      const tanX=tanY*this.camera.aspect;
      let distance=span;
      for(const corner of bounds){
        const p=new THREE.Vector3(...corner).sub(this.controls.target).applyQuaternion(inverse);
        distance=Math.max(distance,p.z+Math.max(Math.abs(p.x)/tanX,Math.abs(p.y)/tanY)/.88);
      }
      this.controls.maxDistance=Math.max(this.controls.maxDistance,distance*1.5);
      this.camera.position.copy(this.controls.target).addScaledVector(direction,distance);
      updateCameraClipping(this.camera,this.controls,Math.hypot(width,depth,top));
    }
    this.controls.update();
  }

  rebuildFloor(width, depth) {
    this.releaseFloorHeightFog?.();
    if (this.floor) { this.scene.remove(this.floor); disposeObject(this.floor); }
    this.floor = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color: 0x25343d, roughness: 1 }));
    this.floorMesh = floor;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(width / 2, -0.02, depth / 2);
    this.floor.add(floor);
    // 保持真实一格；极端尺寸只省略装饰格线，不阻断原生地图或移动。
    this.gridWarning = null;
    this.boardGrid = null;
    try { this.boardGrid = createBoardGrid(width, depth); this.floor.add(this.boardGrid); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      this.gridWarning = "地图尺寸超过装饰网格预算，格线暂不显示；原生移动规则保持不变";
      if (this.sceneNote) this.sceneNote.textContent = this.gridWarning;
    }
    applyBoardGridAppearance(this.floor, this.skyAppearance);
    this.visionMaterials.bind(this.floor, { floor: true });
    this.cameraOcclusionFade?.bind(floor);
    this.nearShadowCascade?.bind(floor);
    this.releaseFloorHeightFog = this.heightFog?.bind(floor) ?? null;
    this.scene.add(this.floor);
  }

  updateEnvironment(environment) {
    const layout = renderLayout(environment);
    if (layout && this.environmentKey === layout.key &&
        layout.doors.every(w => this.doors?.get(w.id)?.open === w.open)) return;
    const showGrid = !["constantinople-garrison","constantinople-city","sophia-nave","sophia-gallery"].includes(environment?.sceneAsset?.packageId);
    if (this.boardGrid) this.boardGrid.visible = showGrid;
    if (!layout || this.environmentKey !== layout.key) this.updateSurfaceFloorDisplay?.(environment, showGrid);
    // Native lights and darkness animate independently of the static board.
    const { localLights, darknessLevel, ...staticEnvironment } = environment ?? {};
    // Native door state has an independent lifetime from the floor image and
    // the authored board. Keep the original wall coordinates in the static key.
    const walls = environment?.walls ?? [];
    const key = layout?.key ?? JSON.stringify({ ...staticEnvironment, walls: walls.map(wall =>
      wall.door ? { ...wall, open: undefined, locked: undefined } : wall) });
    const rebuild = this.environmentKey !== key;
    const changed = rebuild ? walls : (layout?.doors ?? walls).filter(w => w.door && this.doors?.get(w.id)?.open !== w.open);
    if (!rebuild && !changed.length) return;
    this.releaseWallHeightFog?.();
    this.releaseWallHeightFog = null;
    if (this.doors) setDoorHover(this.doors, null);
    if (rebuild) {
      if (this.wallGroup) { this.wallGroup.removeFromParent(); disposeObject(this.wallGroup); }
      if (this.doorPickGroup) { this.doorPickGroup.removeFromParent(); disposeObject(this.doorPickGroup); }
      this.doorPickGroup = new THREE.Group();
      this.scene.add(this.doorPickGroup);
      this.doors = new Map();
      this.wallGroup = new THREE.Group();
      this.scene.add(this.wallGroup);
      this.fallbackWalls = null;
      this.bakedWalls = [];
      const asset = environment?.sceneAsset;
      this.bakedWallIds = asset?.staticWallIds?.length && localModelUrl(asset.src, globalThis.document?.baseURI)
        ? new Set(asset.staticWallIds) : null;
    }
    for (const wall of changed) {
      const entry = wall.door && this.doors.get(wall.id);
      if (!wall.door && this.bakedWallIds?.has(wall.sourceId)) {
        this.bakedWalls.push(wall);
        continue;
      }
      const previous = entry?.mesh;
      const dx = wall.b[0] - wall.a[0], dz = wall.b[1] - wall.a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.001) continue;
      const dressed = wall.door && isJoineryDoor(environment.sceneAsset, wall.sourceId);
      const gate = wall.door && wall.sourceId && isLandmark(environment.sceneAsset);
      const height = wall.open && !dressed && !gate ? 0.06 : wall.height;
      const existing = (dressed || gate) && previous;
      const prior = gate ? existing?.userData?.landmarkGate : existing?.userData?.joinery;
      const reuse = prior && prior.id === wall.sourceId && prior.length === length && prior.height === height;
      const mesh = reuse ? (entry.cityThreshold ? existing : setDoorOpen(existing, wall.open))
        : dressed ? makeDoor(wall.sourceId, length, height, wall.open)
        : gate ? landmarkDoor(wall.sourceId, length, height, wall.open)
        : wall.door ? createWoodenDoor(length, height, wall.open)
        : new THREE.Mesh(new THREE.BoxGeometry(length, height, 0.1),
          new THREE.MeshStandardMaterial({ color: 0x61717e, roughness: 0.9 }));
      mesh.position.set((wall.a[0] + wall.b[0]) / 2, (wall.bottom ?? 0) + height / 2, (wall.a[1] + wall.b[1]) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      if (dressed) mesh.userData.nativeDoorId = wall.id;
      mesh.userData.sourceId = wall.sourceId;
      mesh.userData.sceneShadowCaster = !wall.open;
      // Unobserved doors must not reveal live open/closed changes through the
      // dim explored map. Static structure may remain as exploration memory.
      const threshold = dressed && isRoomDoor(wall.sourceId);
      const cityThreshold = threshold || gate
        ? [mesh.position.x, wall.bottom ?? 0, mesh.position.z, Math.abs(dz)>Math.abs(dx)?"vertical":true] : null;
      if (!threshold) this.visionMaterials.bind(mesh, { currentOnly: wall.door !== 0 });
      if (cityThreshold && !reuse) mesh.visible = false;
      if (previous && mesh !== previous) { previous.removeFromParent(); disposeObject(previous); }
      if (wall.door) {
        mesh.userData.pickableDoor = true;
        let pickMesh = entry?.pickMesh;
        if (!pickMesh) {
          pickMesh = new THREE.Mesh(new THREE.BoxGeometry(length, wall.height, .16),
            new THREE.MeshBasicMaterial({ visible: false, transparent: true, opacity: .16, depthWrite: false, color: 0xf4d08c }));
          pickMesh.userData.doorHitBox = true;
          pickMesh.userData.sceneShadowCaster = false;
          pickMesh.position.copy(mesh.position);
          pickMesh.position.y = (wall.bottom ?? 0) + wall.height / 2;
          pickMesh.rotation.copy(mesh.rotation);
          this.doorPickGroup.add(pickMesh);
          if (!threshold) this.visionMaterials.bind(pickMesh, { currentOnly: true });
        }
        this.doors.set(wall.id, { mesh, pickMesh, open: wall.open, cityThreshold });
      }
      if (mesh !== previous) this.wallGroup.add(mesh);
    }
    this.cameraOcclusionFade?.bind(this.wallGroup);
    this.nearShadowCascade?.bind(this.wallGroup);
    this.releaseWallHeightFog = this.heightFog?.bind(this.wallGroup) ?? null;
    if (rebuild) this.updateSceneModel(environment?.sceneAsset);
    this.showSceneModel();
    if (!rebuild) return;
    this.environmentKey = key;
    this.sceneNote.textContent = [...(environment?.warnings ?? []), ...(this.gridWarning ? [this.gridWarning] : [])].join(" · ");
    updateFloorTexture(this, environment);
  }

  showSceneModel() {
    if (this.sceneModel && this.fallbackWalls) {
      this.fallbackWalls.removeFromParent();
      disposeObject(this.fallbackWalls);
      this.fallbackWalls = null;
    }
    const baked = this.sceneModel && !this.bakedWallIds && new Set(this.sceneDescriptor?.staticWallIds ?? []);
    for (const mesh of this.wallGroup?.children ?? []) {
      if (!isRoomDoor(mesh.userData.sourceId) && !mesh.userData.landmarkGate) mesh.visible = !baked || !baked.has(mesh.userData.sourceId);
    }
    if (this.floorMesh) this.floorMesh.visible = !this.sceneModel || (this.snapshot?.environment?.geometryMasked === true && !publicCity(this.snapshot));
    if(this.surfaceFloorGroup)this.surfaceFloorGroup.visible=!this.sceneModel;
    if (!this.syncingSnapshot) this.syncSceneShadows?.();
  }

  updateSurfaceFloorDisplay(environment, showGrid = true) {
    const navigation=environment?.geometryAllowed===true&&!environment.geometryMasked
      &&['full','off'].includes(this.snapshot?.vision?.mode)?environment.surfaceNavigation:null;
    const key=JSON.stringify(navigation?.version===2?[navigation,showGrid]:null);
    if(this.surfaceFloorKey===key)return;
    this.surfaceFloorKey=key;
    if(this.surfaceFloorGroup){this.scene.remove(this.surfaceFloorGroup);disposeObject(this.surfaceFloorGroup);this.surfaceFloorGroup=null;}
    if(navigation?.version!==2)return;
    try{
      this.surfaceFloorGroup=createSurfaceFloorDisplay(navigation, {showGrid});
      applyBoardGridAppearance(this.surfaceFloorGroup, this.skyAppearance);
      this.visionMaterials.bind(this.surfaceFloorGroup);this.scene.add(this.surfaceFloorGroup);
      this.surfaceFloorGroup.visible=!this.sceneModel;
    }catch(error){
      if(this.surfaceFloorGroup){disposeObject(this.surfaceFloorGroup);this.surfaceFloorGroup=null;}
      if(this.sceneNote)this.sceneNote.textContent=error.message;
    }
  }

  clearSceneSky() {
    this.dynamicIbl?.update({}, { restricted: true });
    this.backdrop?.setPanorama?.(null);
    this.clearMapSkyReflection?.();
    this.mapSkyTexture?.dispose(); this.mapSkyTexture = null;
    this.skyLightingKey = null;
  }

  clearDaylightEnvironment() {
    const target = this.daylightEnvironment;
    if (target && this.scene?.environment === target.texture) this.scene.environment = null;
    target?.dispose();
    this.daylightEnvironment = null;
  }

  clearMapSkyReflection() {
    const target = this.mapSkyTarget;
    if (target && this.scene?.environment === target.texture) this.scene.environment = null;
    target?.dispose();
    this.mapSkyTarget = null;
  }

  refreshMapSkyReflection() {
    if (this.closed || this.failed) return;
    if (!this.mapSkyTexture || this.mapSkyTarget || !this.renderer || (this.effectQuality ?? this.quality) === "economy") return;
    // Three includes the CubeUV atlas height in each material's program key.
    // Match DynamicSkyIbl's capture size to reuse programs across weather.
    const sky = this.mapSkyTexture;
    const width = (this.effectQuality ?? this.quality) === "high" ? 512 : 256;
    const image = sky.image?.width > width ? sky.userData?.reflections?.find(level => level.width <= width) : null;
    let source = sky;
    try {
      if (image) {
        source = new THREE.DataTexture(image.data, image.width, image.height, sky.format, sky.type);
        Object.assign(source, { colorSpace: sky.colorSpace, mapping: sky.mapping, flipY: sky.flipY,
          minFilter: sky.minFilter, magFilter: sky.magFilter, needsUpdate: true });
      }
      this.mapSkyTarget = acquireSharedPmremGenerator(this.renderer).fromEquirectangular(source);
    }
    catch (error) { console.warn("地图天空反射不可用，保留基础光照", error); }
    finally { if (source !== sky) source.dispose(); }
  }

  async loadMapSky(descriptor, url, signal, current) {
    if (!descriptor?.sky) return;
    let texture;
    try {
      texture = await loadSceneSky(url, descriptor.sky, signal);
      if (!texture) { if (current()) throw new Error("地图天空数据无效"); return; }
      if (!current()) { texture.dispose(); return; }
      this.mapSkyTexture = texture;
      if (!this.syncSceneDarkness && this.skyAppearance?.weather === "overcast" && this.skyAppearance?.timeOfDay === "day") {
        this.skyLightingKey = null;
        this.setSkyAppearance();
      }
    } catch (error) {
      if (texture && this.mapSkyTexture !== texture) texture.dispose();
      if (current()) { this.mapSkyError = error; console.warn("地图天空加载失败", error); }
    }
  }

  refreshSceneDarkness() {
    const live = this.readSceneDarkness?.(this.snapshot?.key);
    const darkness = Number.isFinite(live) ? live : this.snapshot?.environment?.darknessLevel;
    if (Number.isFinite(darkness) && darkness !== this.lastDarknessLevel) this.setSkyAppearance(undefined, darkness);
  }

  setSkyAppearance(options = this.manualSkyAppearance ?? {}, liveDarkness) {
    if (this.closed) return;
    const rendering = resolveRenderingProfile(this.sceneDescriptor);
    const harbour = rendering.coastalLight === true;
    liveDarkness ??= this.syncSceneDarkness ? this.readSceneDarkness?.(this.snapshot?.key) : undefined;
    const darknessLevel = Number.isFinite(liveDarkness) ? liveDarkness : this.snapshot?.environment?.darknessLevel ?? 0;
    const climate = resolveClimateWithDarkness(options, { harbourLight: harbour, peninsula: isWonderCity(this.sceneDescriptor), darknessLevel, syncDarkness: this.syncSceneDarkness });
    const photograph = !!this.mapSkyTexture && !this.syncSceneDarkness && climate.weather === "overcast" && climate.timeOfDay === "day";
    climate.panoramaWeight = Number(photograph);
    const darkBucket = this.syncSceneDarkness ? Math.round(darknessLevel * 4) : "manual";
    const proceduralKey = `${harbour}/${climate.weather}/${climate.timeOfDay}/${darkBucket}`;
    this.lastDarknessLevel = darknessLevel;
    const previous = this.weatherBlend?.frame ?? this.skyAppearance;
    const previousWeather = this.skyAppearance?.weather;
    if (harbour && this.skyAccess && previous?.harbourLight &&
        (previousWeather !== climate.weather || this.skyAppearance.panoramaWeight !== climate.panoramaWeight) &&
        previous.night === climate.night && previous.dusk === climate.dusk && this.sceneModel &&
        !renderingPaused(this) && unrestrictedRendering(this.snapshot)) {
      this.weatherBlend = { from: previous, frame: previous, elapsed: 0 };
    } else if (!harbour || previous?.night !== climate.night || previous?.dusk !== climate.dusk) {
      this.weatherBlend = null;
    }
    this.manualSkyAppearance = normalizeSkyWeather(options);
    this.skyStarsEnabled = this.manualSkyAppearance.stars;
    if (this.skyStarsEnabledButton) this.syncVisualToggle("skyStarsEnabled");
    this.skyAppearance = climate;
    if (this.vegetationEnv) {
      const u = this.vegetationEnv;
      u.sunDirection.value.fromArray(climate.sunDirection);
      u.sunColor.value.setRGB(...climate.sunColor);
      u.dusk.value = climate.dusk;
      u.night.value = climate.night;
      u.overcast.value = climate.overcast;
    }
    const period = climate.night >= .5 ? "night" : climate.dusk >= .5 ? "dusk" : "day";
    const selectedTime = this.syncSceneDarkness ? period : this.manualSkyAppearance.timeOfDay;
    if (this.weatherSelect && this.weatherSelect.value !== climate.weather) this.weatherSelect.value = climate.weather;
    if (this.timeSelect && this.timeSelect.value !== selectedTime) this.timeSelect.value = selectedTime;
    if (this.syncDarknessButton) {
      const phase = TIME_CHOICES[period];
      const label = this.syncSceneDarkness ? `同步昼夜：开（${phase}）` : "同步昼夜：关";
      if (this.syncDarknessButton.textContent !== label) this.syncDarknessButton.textContent = label;
    }
    // Context loss leaves the controls mounted, but no subsequent setting
    // callback may allocate GPU resources until a fresh view is created.
    if (this.failed) return;
    if (previousWeather === "storm" && climate.weather !== "storm") {
      this.weatherEffects?.resetLightning();
      this.syncLightning();
    }
    if (previousWeather !== climate.weather && climate.rainIntensity > 0
      && !renderingPaused(this) && unrestrictedRendering(this.snapshot)) {
      this.rainWetness = Math.max(this.rainWetness ?? 0, climate.rainIntensity * .28);
    }
    applyBoardGridAppearance(this.floor, climate);
    applyBoardGridAppearance(this.surfaceFloorGroup, climate);
    this.backdrop?.setCelestialScale?.({ sunScale: rendering.sunScale ?? 1, moonScale: rendering.moonScale ?? 1 });
    this.backdrop?.setWeather?.({ ...climate, climate, sceneId: this.key });
    this.postProcessing?.setClimate?.(climate);
    this.syncHeightFog?.();
    this.sceneAtmosphere?.setHorizonColor?.(climate.horizonColor);
    const quality = this.effectQuality ?? this.quality;
    if (wantsMapSky(this) && unrestrictedRendering(this.snapshot)) this.requestMapSky?.();
    this.dynamicSkyLighting = Boolean(this.dynamicIbl && !photograph && quality !== "economy");
    const key = this.dynamicSkyLighting ? dynamicIblKey(climate, quality) : proceduralKey;
    this.backdrop?.setPanorama?.(photograph ? this.mapSkyTexture : null);
    // Direct lighting follows native darkness continuously. Reflections are
    // rebuilt only at climate bucket boundaries.
    if (this.scene && this.renderer && this.skyLightingKey !== key) {
      this.skyLightingKey = key;
      const previous = this.daylightEnvironment;
      this.daylightEnvironment = null;
      this.skyProbeFailed = false;
      if (this.dynamicSkyLighting) {
        if (previous || (this.mapSkyTarget && this.scene.environment === this.mapSkyTarget.texture)) this.scene.environment = null;
      } else {
        if (quality !== "economy" && !renderingPaused(this) && unrestrictedRendering(this.snapshot)) {
          this.dynamicIbl?.deactivate();
        } else this.dynamicIbl?.update({}, { restricted: true });
        this.scene.environment = null;
        if (quality !== "economy") {
          if (photograph && this.mapSkyTexture && !this.mapSkyTarget) this.refreshMapSkyReflection?.();
          if (photograph && this.mapSkyTarget) this.scene.environment = this.mapSkyTarget.texture;
          else {
            try {
              const generator = this.renderer.extensions.has("EXT_color_buffer_float")
                ? acquireSharedPmremGenerator(this.renderer) : null;
              this.daylightEnvironment = createDaylightEnvironment(this.renderer, { climate, generator });
              this.scene.environment = this.daylightEnvironment.texture;
            } catch (error) {
              this.skyProbeFailed = true;
              console.warn("三维天空反射初始化失败，保留基础光照", error);
            }
          }
        }
      }
      previous?.dispose();
    }
    applyOutdoorLight(this, climate);
  }

  advanceWeather(dt) {
    const blend = this.weatherBlend;
    if (!blend) return;
    blend.elapsed += dt;
    const frame = blend.frame = blendWeather(blend.from, this.skyAppearance, blend.elapsed);
    applyOutdoorLight(this, frame);
    this.backdrop?.setWeather({ climate: frame, sceneId: this.key });
    this.backdrop?.setPanorama(frame.panoramaWeight ? this.mapSkyTexture : null, frame.panoramaWeight);
    this.vegetationEnv.sunColor.value.setRGB(...frame.sunColor);
    this.vegetationEnv.overcast.value = frame.overcast;
    this.sceneAtmosphere?.setHorizonColor(frame.horizonColor);
    if (frame === this.skyAppearance) this.weatherBlend = null;
  }

  async changeVisualSetting(key, setter, value, save) {
    const previous = this[key], revisionKey = `${key}Revision`;
    const revision = this[revisionKey] = (this[revisionKey] ?? 0) + 1;
    this[setter](value);
    try { await save?.(value); }
    catch {
      if (!this.closed && this[revisionKey] === revision) {
        this[setter](previous);
        this.actionNote.textContent = "渲染设置未保存，请重试";
      }
    }
  }

  syncVisualToggle(key, enabled = this[key]) {
    const button = this[`${key}Button`];
    if (!button) return;
    button.textContent = `${button.dataset.label}：${enabled ? "开" : "关"}`;
    button.setAttribute("aria-pressed", String(enabled));
  }

  setDirectOutput(enabled) {
    this.directOutput = enabled === true;
    this.postProcessing?.setDirectOutput(this.directOutput);
    const hdr = this.postProcessing?.hdrActive === true;
    this.backdrop?.setHdrOutput?.(hdr);
    this.syncWaterDepth(hdr);
  }

  setVolumetricClouds(enabled) {
    this.volumetricCloudsEnabled = enabled === true;
    this.backdrop?.setVolumetricClouds?.(this.volumetricCloudsEnabled
      && !renderingPaused(this) && unrestrictedRendering(this.snapshot));
  }


  setAmbientMotes(enabled) {
    this.ambientMotesEnabled = enabled === true;
    this.syncVisualToggle("ambientMotesEnabled");
    this.updateAmbientMotes(renderingPaused(this) || !unrestrictedRendering(this.snapshot));
  }

  setAtmosphericFog(enabled) {
    this.atmosphericFogEnabled = enabled === true;
    this.heightFog?.setEnabled(this.atmosphericFogEnabled);
    this.syncSceneAtmosphere?.();
    this.updateAmbientMotes(renderingPaused(this) || !unrestrictedRendering(this.snapshot));
  }

  setFxaaEnabled(enabled) {
    this.fxaaFallbackEnabled = enabled === true;
    this.postProcessing?.setFxaaEnabled(this.fxaaFallbackEnabled);
  }

  setBloomPreset(value) {
    this.bloomPreset = normalizeBloomPreset(value);
    this.postProcessing?.setBloomPreset(this.bloomPreset);
  }

  setGtaoMode(value) {
    this.gtaoMode = value;
    this.postProcessing?.setGtaoEnabled(resolveGtaoFlag(value));
  }

  setSyncSceneDarkness(enabled) {
    this.syncSceneDarkness = enabled === true;
    if (this.timeSelect) {
      this.timeSelect.disabled = this.syncSceneDarkness;
      this.timeSelect.title = this.syncSceneDarkness ? "正在跟随场景暗度。关闭同步昼夜后可手动选择时段。" : "仅影响本客户端的三维光照";
    }
    if (this.syncDarknessButton) {
      this.syncDarknessButton.setAttribute("aria-pressed", String(this.syncSceneDarkness));
    }
    this.setSkyAppearance();
  }

  setCameraOcclusionFade(enabled) {
    this.cameraOcclusionFadeEnabled = enabled === true;
    this.syncVisualToggle("cameraOcclusionFadeEnabled");
    this.cameraOcclusionFade?.setEnabled(this.cameraOcclusionFadeEnabled);
    if (!this.cameraOcclusionFadeEnabled) {
      this.cameraOcclusionFade?.clear();
      this.occlusionFocusKey = null;
    }
  }

  setSkyStars(enabled) {
    if (this.skyStarsEnabled !== enabled) this.setSkyAppearance({ ...this.manualSkyAppearance, stars: enabled });
  }

  setSceneShadows(enabled) {
    if (this.sceneShadowsEnabled === enabled) return;
    this.sceneShadowsEnabled = enabled === true;
    this.sceneShadows?.setEnabled(this.sceneShadowsEnabled);
    this.nearShadowCascade?.setEnabled(this.sceneShadowsEnabled);
    this.syncSceneShadows();
  }

  setPreferredQuality(value) {
    const requested = this.preferredQuality = ["high","balanced","economy"].includes(value) ? value : "high";
    this.reopenRequiresRenderer = requested !== this.quality;
    if (this.qualitySelect) this.qualitySelect.value = requested;
    if (this.qualityHint) this.qualityHint.textContent = this.reopenRequiresRenderer
      ? "已保存，关闭并重新打开三维棋盘后生效"
      : requested === "high" ? "优先画质，按屏幕大小启用超采样" :
        requested === "balanced" ? "按设备像素比绘制，最高 1.5 倍" : "最高 30 FPS，减少光照与后期处理";
  }

  setRenderQuality(value) {
    const requested = renderQuality(value);
    const previousQuality = this.effectQuality ?? this.quality;
    this.reopenRequiresRenderer = requested !== this.quality;
    this.effectQuality = this.quality === "economy" ? "economy" : requested;
    if (this.vegetationEnv) this.vegetationEnv.quality = this.effectQuality;
    for (const component of [this.sceneShadows, this.groundContact, this.sceneAtmosphere,
      this.sceneOcclusion, this.sceneMaterialDetails, this.backdrop, this.postProcessing,
      this.nearShadowCascade, this.heightFog, this.cityAtmosphere, this.weatherEffects, this.surfaceFx]) component?.setQuality?.(this.effectQuality);
    this.backdrop?.setHdrOutput?.(this.postProcessing?.hdrActive === true);
    for (const item of this.meshes?.values() ?? []) item.materialDetails?.setQuality?.(this.effectQuality);
    // A downgrade must release the reflection target as well as shader cost.
    if (this.effectQuality === "economy" || this.effectQuality !== previousQuality) this.clearMapSkyReflection?.();
    this.skyLightingKey = null;
    this.setSkyAppearance?.();
    this.syncRenderVision?.();
    this.updateAmbientMotes(renderingPaused(this) || !unrestrictedRendering(this.snapshot));
    this.syncSceneShadows?.();
    this.syncSceneAtmosphere?.();
  }

  syncSceneOcclusion(frameTime) {
    if (this.closed || this.failed || globalThis.document?.hidden || this.windowControls?.collapsed || Number.isFinite(this.levelClipHeight)) {
      this.sceneOcclusion?.clear(); return;
    }
    // Native document and visibility hooks call without a time, so explicitly
    // changed geometry is checked immediately. Camera motion cannot change AO
    // baked from static world geometry.
    if (Number.isFinite(frameTime) && this.sceneOcclusion?.status === 'ready' && unrestrictedRendering(this.snapshot)) {
      if (frameTime < (this.nextOcclusionCheck ?? 0)) return;
      this.nextOcclusionCheck = frameTime + 125;
    }
    this.sceneOcclusion?.update(sceneryFrame(this.snapshot), { model: this.sceneModel,
      descriptor: this.sceneDescriptor, levelClipHeight: this.levelClipHeight ?? null });
  }

  syncRenderVision(collapsed) {
    const vision = sceneryVision(this.snapshot);
    const paused = renderingPaused(this, collapsed);
    const restricted = paused || !unrestrictedRendering(this.snapshot);
    this.postProcessing?.setVisionState({ mode: vision?.mode, ready: vision?.ready,
      preview: restricted, withdrawing: vision?.withdrawing });
    this.backdrop?.setHdrOutput?.(this.postProcessing?.hdrActive === true);
    this.backdrop?.setVolumetricClouds?.(!restricted && this.volumetricCloudsEnabled === true);
    this.boardWater?.setActive(!restricted);
    let shadowsRestored = false;
    if (restricted) {
      this.withdrawLivingEnvironment(undefined, maskedBoardRain(this, 0, paused));
      this.heightFog?.clear();
      this.sceneAtmosphere?.clear();
      this.sceneShadows?.disable();
      this.nearShadowCascade?.disable();
      this.shadowsNeedRestore = true;
      this.updateGrassInteraction(0, paused);
    } else if (this.shadowsNeedRestore) {
      this.shadowsNeedRestore = false;
      if (!this.syncingSnapshot) { this.syncSceneShadows?.(); shadowsRestored = true; }
    }
    if (paused || vision?.ready !== true || vision.mode === "blocked") {
      this.cameraOcclusionFade?.clear();
      this.occlusionFocusKey = null;
    }
    return shadowsRestored;
  }

  createLivingEnvironment() {
    this.vegetationEnv = createVegetationEnvUniforms();
    this.flightEffects = new FlightEffects(this.scene,this.vegetationEnv.flightWake);
    Object.assign(this.backdrop.uniforms,this.vegetationEnv.flightWake);
    this.vegetationEnv.quality = this.quality;
    this.weatherEffects = new WeatherEffectsController({ scene: this.scene, quality: this.quality });
    this.surfaceFx = new SurfaceEnvironmentFx({ seaLevel: SHORE_SEA_LEVEL, skyUniforms: this.backdrop.uniforms,
      cloudShadowGlsl: cloudShadowField, quality: this.effectQuality ?? this.quality });
    this.cityAtmosphere = new CityAtmosphereController();
    this.dynamicIbl = new DynamicSkyIbl(this.scene, this.renderer, { sharedGenerator: true });
    Object.assign(this.backdrop.uniforms, {
      depthTexture: { value: null }, cameraNear: { value: 0 }, cameraFar: { value: 0 },
      resolution: { value: new THREE.Vector2() }
    });
  }

  bindBoardEnvironment(root, descriptor, rendering, groundControl, skylight) {
    if (rendering.livingLand || rendering.coastalLight) {
      this.boardWater = bindWaterMaterials(root, "water", () => {
        const material = makeBoardWater(this.backdrop.uniforms);
        this.releaseBoardWaterFog = this.heightFog?.bind(material);
        return material;
      });
    }
    this.releaseBoardCity = this.cityAtmosphere?.attachBoard(root, { isConstantinople: hasHarbourBackdrop(descriptor), cityOffset: rendering.cityOffset });
    (isWonderCity(descriptor) ? this.cityVision : this.visionMaterials).bind(root);
    this.cameraOcclusionFade?.bind(root);
    this.nearShadowCascade?.bind(root);
    this.releaseSceneHeightFog = this.heightFog?.bind(root);
    this.skyAccess = skylight ? skyVisibilityTexture(skylight) : null;
    this.weatherEffects?.setShelter?.(this.skyAccess);
    this.releaseBoardSurfaceFx = this.surfaceFx?.bind(root, { garrison: !!getGarrison(descriptor), groundControl, skylight: this.skyAccess });
    this.postProcessing?.setWaterDepthEnabled(Boolean(this.backdrop?.coastal));
    this.syncRenderVision();
  }

  releaseBoardEnvironment() {
    this.releaseBoardWaterFog?.(); this.releaseBoardWaterFog = null;
    this.boardWater?.dispose(); this.boardWater = null;
    this.releaseBoardSurfaceFx?.(); this.releaseBoardSurfaceFx = null;
    this.weatherEffects?.setShelter?.(null);
    this.skyAccess?.dispose(); this.skyAccess = null;
    this.releaseSceneHeightFog?.(); this.releaseSceneHeightFog = null;
    this.releaseBoardCity?.(); this.releaseBoardCity = null;
  }

  bindCoastEnvironment(root, garrison = false) {
    const city = this.cityAtmosphere;
    city?.attach(root, { isConstantinople: true, quality: this.effectQuality ?? this.quality });
    const releaseFog = this.releaseCoastHeightFog = this.heightFog?.bind(root);
    const releaseSurface = this.surfaceFx?.bind(root, { garrison, coast: true });
    return () => {
      releaseSurface?.();
      releaseFog?.();
      if (this.releaseCoastHeightFog === releaseFog) this.releaseCoastHeightFog = null;
      city?.detach(root);
    };
  }

  updateAmbientMotes(restricted, hdrOutput = this.postProcessing?.hdrActive === true,
    viewportHeight = this.renderHeight || this.stage?.clientHeight) {
    const climate = this.skyAppearance;
    this.ambientMotes?.update(this.skyElapsed ?? 0, { ...climate, rain: climate?.rainIntensity,
      restricted, hdrOutput, quality: this.effectQuality ?? this.quality, motesEnabled: this.ambientMotesEnabled,
      seaMistEnabled: this.atmosphericFogEnabled, pixelRatio: this.renderer?.getPixelRatio?.() ?? 1, viewportHeight });
  }

  updateGrassInteraction(dt, paused = renderingPaused(this)) {
    if (!this.vegetationEnv) return;
    const { vision, tokens } = this.snapshot ?? {};
    const allowed = !paused && vision?.ready === true && !visionPreview(this.snapshot)
      && ["full", "off", "masked"].includes(vision.mode);
    this.flightEffects?.update(this,dt,allowed && !this.entryGate);
    const visible = [];
    if (allowed) for (const token of tokens ?? []) {
      const group = this.meshes.get(token.key)?.group;
      if (token.hidden || token.visible === false || !group?.visible) continue;
      visible.push({ key: token.key, width: token.width, depth: token.depth, airborne:token.airborne,
        position: vision.mode === "masked" ? token.position : group.position });
      if (!this.sceneModel?.cityLife && visible.length >= this.vegetationEnv.grassActors.value.length) break;
    }
    updateGrassActors(this.vegetationEnv, visible, dt);
    this.sceneModel?.updateVerge?.(this.camera.position,this.camera);
    this.sceneModel?.cityLife?.(this.skyElapsed ?? 0, this.camera.position, visible,
      !paused && unrestrictedRendering(this.snapshot));
  }

  syncWaterDepth(hdrOutput) {
    const u = this.backdrop?.uniforms;
    if (!u?.depthTexture) return;
    const depth = hdrOutput ? this.postProcessing?.getDepthTexture() ?? null : null;
    u.depthTexture.value = depth;
    u.cameraNear.value = this.camera?.near ?? 0;
    u.cameraFar.value = this.camera?.far ?? 0;
    u.resolution.value.set(depth?.image.width ?? 0, depth?.image.height ?? 0);
  }

  syncLightning(lightning) {
    this.backdrop?.setLightning?.(lightning?.flash ?? 0, lightning?.direction);
    if (!this.sunLight || !this.skyAppearance) return;
    const climate = this.weatherBlend?.frame ?? this.skyAppearance;
    this.sunLight.intensity = 3 * climate.sunIntensityScale + (lightning?.lightBoost ?? 0);
    this.sunLight.color.setRGB(...climate.sunColor);
    if (lightning?.flash > 0) {
      const mix = lightning.flash * .55, color = this.sunLight.color;
      color.setRGB(color.r + (.78 - color.r) * mix, color.g + (.87 - color.g) * mix, color.b + (1 - color.b) * mix);
    }
  }

  withdrawLivingEnvironment(viewportHeight, visibleRain) {
    if (this.weatherBlend) this.advanceWeather(2.4);
    this.rainWetness = 0;
    if (this.backdrop?.coastal) this.backdrop.coastal.root.visible = false;
    if (this.backdrop?.starAbort) this.backdrop.releaseStars();
    this.weatherEffects?.update();
    this.syncLightning();
    this.syncWaterDepth(false);
    this.surfaceFx?.update(visibleRain);
    this.cityAtmosphere?.update(0);
    this.dynamicIbl?.update({}, { restricted: true });
    this.updateAmbientMotes(true, false, viewportHeight);
  }

  syncDynamicSkyLighting() {
    if (!this.dynamicSkyLighting) return;
    const quality = this.effectQuality ?? this.quality;
    const failed = !this.dynamicIbl.update(this.skyAppearance, { restricted: false, quality });
    if (failed !== this.skyProbeFailed) {
      this.skyProbeFailed = failed;
      this.setSkyAppearance(undefined, this.lastDarknessLevel);
    }
  }

  updateLivingEnvironment(dt, unrestrictedPublic, viewportHeight) {
    const climate = this.weatherBlend?.frame ?? this.skyAppearance;
    if (!climate || !unrestrictedPublic) {
      this.withdrawLivingEnvironment(viewportHeight, maskedBoardRain(this, dt));
      return;
    }
    this.syncDynamicSkyLighting();
    const quality = this.effectQuality ?? this.quality;
    const hdrOutput = this.postProcessing?.hdrActive === true;
    const restricted = false, time = this.skyElapsed ?? 0;
    const { weather, rainIntensity = 0, storminess = 0, sunDirection, sunColor, dusk, night, overcast } = climate;
    const u = this.backdrop?.uniforms;
    const retainedWetness = Math.max(this.rainWetness ?? 0, rainIntensity * .28);
    const wetness = retainedWetness + (rainIntensity - retainedWetness) * -Math.expm1(-dt * (rainIntensity ? .5 : .085));
    this.rainWetness = wetness < .001 ? 0 : wetness;
    this.weatherEffects?.update({ deltaSeconds: dt, restricted, weather: this.precipitationMode(climate), rainIntensity, storminess, sunDirection, hdrOutput });
    this.syncLightning(this.weatherEffects?.getLightningState());
    this.surfaceFx?.update({ restricted, time, deltaSeconds: dt, weather, rainWetness: this.rainWetness, rainIntensity, sunDirection,
      wavePhase: u?.wavePhase.value, cloudMotion: u?.cloudMotion.value, overcast, night, storminess });
    this.cityAtmosphere?.update(time, { restricted, dusk, night, overcast, windPhase: u?.fieldPhase.value, quality });
    this.updateAmbientMotes(restricted, hdrOutput, viewportHeight);
    this.syncWaterDepth(hdrOutput);
  }

  precipitationMode(climate) {
    if (isSanctuary(this.sceneDescriptor)) return "clear";
    return this.weatherBlend && climate.rainIntensity > 0 && climate.weather !== "storm" ? "rain" : climate.weather;
  }

  syncHeightFog(collapsed) {
    if (renderingPaused(this, collapsed) || !unrestrictedRendering(this.snapshot)) {
      this.heightFog?.clear();
      return;
    }
    this.heightFog?.update(sceneryFrame(this.snapshot), { climate: this.skyAppearance,
      hazeEnabled: this.backdropEnabled !== false && this.atmosphericFogEnabled === true });
  }

  syncSceneAtmosphere(collapsed) {
    this.syncHeightFog?.(collapsed);
    if (renderingPaused(this, collapsed) || !unrestrictedRendering(this.snapshot)) {
      this.sceneAtmosphere?.clear(); return;
    }
    this.sceneAtmosphere?.update(sceneryFrame(this.snapshot), { hazeEnabled: this.backdropEnabled !== false && this.atmosphericFogEnabled === true,
      cameraPosition: this.camera?.position ?? null, elapsedSeconds: this.skyElapsed ?? 0 });
  }

  syncGroundContact() {
    if (this.closed || this.failed || this.windowControls?.collapsed) { this.groundContact?.clear(); return; }
    this.groundContact?.update(sceneryFrame(this.snapshot), { meshes: this.meshes, model: this.sceneModel,
      descriptor: this.sceneDescriptor, floorMesh: this.floorMesh, surfaceFloorGroup: this.surfaceFloorGroup,
      levelClipHeight: this.levelClipHeight ?? null });
  }

  syncSceneShadows(now = performance.now()) {
    if (this.closed || this.failed || this.parked || globalThis.document?.hidden || this.windowControls?.collapsed || Number.isFinite(this.levelClipHeight)) {
      if (!this.closed && !this.failed) this.shadowsNeedRestore = true;
      this.sceneShadows?.disable();
      this.nearShadowCascade?.disable();
      return;
    }
    this.shadowsNeedRestore = false;
    this.sceneShadows?.update(sceneryFrame(this.snapshot), { model: this.sceneModel, descriptor: this.sceneDescriptor,
      wallGroup: publicCity(this.snapshot) ? null : this.wallGroup, meshes: this.meshes, floorMesh: this.floorMesh,
      surfaceFloorGroup: this.surfaceFloorGroup, levelClipHeight: this.levelClipHeight ?? null, now,
      animationChanged: this.shadowMotionPending === true });
  }

  clearBackgroundLoading() {
    this.backgroundLoading = { sky: false, coast: false };
    this.mapLoading?.setBackgroundStatus?.("");
  }

  releaseSceneModel() {
    this.sceneMaterialDetails?.dispose(); this.sceneMaterialDetails = null;
    if (!this.sceneModel) return;
    this.backdrop?.setTerrainEdge?.(null);
    this.scene.remove(this.sceneModel);
    this.sceneModel.userData?.actorLight?.dispose();
    disposeObject(this.sceneModel);
    this.sceneModel = null;
  }

  async updateSceneModel(descriptor) {
    const key = JSON.stringify([this.key, descriptor]);
    if (this.sceneModelKey === key) return;
    this.postProcessing?.resetHistory?.();
    this.sceneModelKey = key;
    this.lastPrepared = null;
    this.entryMetrics = {};
    this.frameMetrics?.reset();
    markEntry('sceneStart');
    this.sceneDescriptor = descriptor;
    const rendering = resolveRenderingProfile(descriptor);
    const garrison = getGarrison(descriptor);
    if (this.sceneLoadNote) { this.sceneLoadNote.textContent = ""; this.sceneLoadNote.hidden = true; }
    this.sceneAwaitingFrame = false;
    releaseEntryFence(this.entryGate);
    this.entryGate = null;
    this.mapSkyError = null;
    this.requestMapSky = null;
    this.mapLoading?.hide();
    this.clearBackgroundLoading();
    this.sceneAbort?.abort();
    this.withdrawLivingEnvironment();
    this.updateGrassInteraction(0, true);
    this.releaseBoardEnvironment();
    this.vegetationLod?.dispose(); this.vegetationLod = null;
    this.clearSceneSky?.();
    this.setSkyAppearance?.();
    this.loadCityWhenVisible = null;
    this.nearShadowCascade?.disable();
    this.cameraOcclusionFade?.clear();
    this.occlusionFocusKey = null;
    this.backdrop?.setCoastalBackdrop(null);
    this.postProcessing?.setWaterDepthEnabled(false);
    this.ambientMotes?.dispose();
    this.ambientMotes = this.backdrop ? new AmbientMotesController(this.scene, { isConstantinople: hasHarbourBackdrop(descriptor), cityOffset: garrison?.cityOffset,
      motesEnabled: this.ambientMotesEnabled, seaMistEnabled: this.atmosphericFogEnabled,
      quality: this.effectQuality ?? this.quality, waterHeight: SHORE_SEA_LEVEL }) : null;
    this.sceneOcclusion?.clear();
    this.releaseSceneModel();
    this.showSceneModel();
    const url = localModelUrl(descriptor?.src, document.baseURI);
    this.entryGate = { board: Boolean(url) };
    this.mapLoading?.show(this.key ? "正在准备地图…" : "正在等待 FVTT 场景与视野…");
    if (!url) { this.sceneAwaitingFrame = Boolean(this.key); return; }
    const abort = this.sceneAbort = new AbortController();
    // A→B→A can have the same descriptor key while A's first parse is still
    // pending. Fetch cancellation cannot stop GLTF parsing already in flight.
    const current = () => !this.closed && !this.failed && !abort.signal.aborted && this.sceneAbort === abort && this.sceneModelKey === key;
    let source, candidate, details, mounted = false;
    try {
      const progress = (text, done, total) => { if (current()) this.mapLoading?.show(text, done, total); };
      progress("正在准备地图…");
      let skyJob;
      if (descriptor.sky) this.requestMapSky = retry => {
        if (retry) skyJob = null;
        return skyJob ??= this.loadMapSky(descriptor, url, abort.signal, current);
      };
      if (wantsMapSky(this) && unrestrictedRendering(this.snapshot)) this.requestMapSky?.();
      let coastBytes = hasHarbourBackdrop(descriptor) && this.backdropEnabled &&
        unrestrictedRendering(this.snapshot) && !renderingPaused(this) ? fetchHarbourBackdrop(descriptor, abort.signal) : null;
      const wonders = isWonderCity(descriptor) ? loadWonders(abort.signal) : null;
      const roomAssets=cityRoomKit(descriptor);
      const halls = wonders && hasCityRooms(descriptor)
        ? scenery(roomAssetUrl(roomAssets,"halls"), roomAssets.halls, abort.signal) : null;
      const icons = isTwoStoreyHall(descriptor) && descriptor.revision === landmarkKit.sophiaRevision
        ? scenery(roomAssetUrl(landmarkKit,"icons"), landmarkKit.icons, abort.signal) : null;
      const canopy = wonders && this.quality !== "economy" ? loadCanopy(abort.signal) : null;
      // The map may be replaced before its decoder consumes this download.
      void coastBytes?.catch(() => {});
      let verifiedBlob;
      const lodPrefetch = prefetchGarrisonLod(descriptor, abort.signal);
      const skyAccess = garrison && readGarrisonSky(descriptor, this.effectQuality ?? this.quality);
      const meadowReady = rendering.livingLand ? Promise.all([meadowPlanting.load(), meadowSoil.load()]) : null;
      const data = await loadCachedMap(url, { sha256: descriptor.sha256, signal: abort.signal,
        ...(garrison ? { expectedSize: garrison.boardBytes, limit: garrison.boardBytes, concurrency: 2,
          download: boardDownload(descriptor.sha256), onVerifiedBlob: blob => { verifiedBlob = blob; } } : {}),
        onStatus: progress,
        onCacheRead: hit => { if (current()) { this.entryMetrics.boardCache = hit; this.mapLoading?.cacheStatus?.(this.entryMetrics); } },
        onCacheStatus: status => {
          if (current() && this.sceneNote && status === "unavailable") this.sceneNote.textContent += " · 浏览器未能保存地图，下次可能需要重新下载";
        },
        onRetry: (attempt, max) => progress(`网络暂时无响应，正在重试当前分段（${attempt}/${max}）…`),
        onProgress: (done,total) => progress(`下载 ${(done/1048576).toFixed(1)}${total ? " / "+(total/1048576).toFixed(1) : ""} MiB`, done, total) });
      if (!current()) return;
      if (this.entryGate) {
        this.entryGate.boardDataReady = true;
        markEntry("boardBytesReady");
      }
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(resource => {
        if (resource.startsWith("blob:") || resource.startsWith("data:")) return resource;
        throw new Error("场景必须使用贴图与网格内嵌的 GLB");
      });
      progress("地图：解析网格和贴图…");
      // A large board can finish thousands of small buffer views in a burst.
      // Keep the visual progress and the live region at a readable cadence.
      let nextProgress = 0;
      const embedded = embeddedScene(data, MeshoptDecoder, abort.signal,
        (done,total) => {
          const now = performance.now();
          if (now < nextProgress && done !== total) return;
          nextProgress = now + 150;
          progress(garrison ? `地图：正在准备网格和贴图（已解析 ${done} 个数据块）`
            : `地图：解析数据块 ${done} / ${total}，随后准备贴图`);
        },
        { directImages: Boolean(garrison), directKtx2: true, verifiedBlob,
          prepareMeshCache: (views, decode) => cachedBoardViews({
            url, sha256: descriptor.sha256, signal: abort.signal, views, decode, onStatus: progress,
            onCacheRead: hit => { if (current()) { this.entryMetrics.meshCache = hit; this.mapLoading?.cacheStatus?.(this.entryMetrics); } }
          }) });
      let gltf;
      try {
        await this.ktx2Ready;
        abort.signal.throwIfAborted();
        gltf = await gltfLoader(manager, this.ktx2Loader).register(embedded.plugin).parseAsync(embedded.json, "");
      }
      finally { embedded.dispose(); }
      source = gltf.scene;
      const skylight = await skyAccess;
      if (meadowReady) await meadowReady;
      if (!current()) { disposeObject(source); return; }
      if (canopy) {
        progress("地图：准备柏树、橄榄树、悬铃木和杜松…");
        const trees = await canopy;
        if (!current()) { disposeObject(source); return; }
        await Promise.all(trees.map(async (bytes, k) => {
          if (!bytes) return;
          try {
            const model = (await gltfLoader(manager, this.ktx2Loader).parseAsync(bytes, "")).scene;
            model.name = `Botanical_${k}_0`;
            model.visible = false;
            source.add(model);
          } catch (error) { console.warn("近景树木使用地图内置层级", error); }
        }));
        if (!current()) { disposeObject(source); return; }
      }
      progress("地图：准备远距离树木…");
      let vegetation;
      try { vegetation = await prepareVegetationLod(source, descriptor, url, abort.signal, { prefetched: lodPrefetch }); }
      catch (error) { if (current()) console.warn("轻量树木不可用，保留原始模型", error); }
      if (!current()) { vegetation?.dispose(); disposeObject(source); return; }
      this.vegetationLod = vegetation;
      if (garrison?.joinery) {
        await new Promise(resolve => setTimeout(resolve, 0));
        abort.signal.throwIfAborted();
      }
      const storeRoofs = rendering.joinery ? dressBoard(source) : [];
      const finishes = garrison?.joinery && dressLandWalls(source, this.cityAtmosphere?.uniforms);
      if (finishes) {
        progress("地图：布置内城街市…");
        await dressMarket(source, finishes, this.cityAtmosphere?.uniforms, abort.signal, garrison.cityOffset);
        if (!current()) { disposeObject(source); return; }
      }
      improveModelTextures(source, this.renderer, this.quality);
      candidate = placeSceneModel(source, descriptor);
      try {
        details = applySceneMaterialDetails(candidate,
          { descriptor, renderer: this.renderer, quality: this.effectQuality ?? this.quality });
      } catch (error) {
        // Optional finish failure must not hide a valid, integrity-checked map.
        console.warn("场景材质细节未启用，保留原材质", error);
      }
      if (rendering.livingLand) {
        const clock=this.backdrop.uniforms.fieldPhase;
        moveFoliage(candidate, clock, false, this.vegetationEnv, !!garrison);
        const meadow = addGrasses(candidate, "board", clock, this.effectQuality ?? this.quality, this.vegetationEnv,
          garrison?.peninsula ? source.userData.fieldGrass : null);
        const [x,z,y]=descriptor.originCm;
        meadow.position.set(x/100+(garrison?.cityOffset?.[0] ?? 0)*1.524,y/100,z/100+(garrison?.cityOffset?.[1] ?? 0)*1.524);
        meadow.scale.setScalar(descriptor.cellCm/100);
        (wonders ? this.cityVision : this.visionMaterials).bind(meadow, { currentOnly: true });
      }
      const hallLight=createHallLight(descriptor);
      const cutaway = garrison?.cityOffset ? bindBasilica(source, this.cityAtmosphere?.uniforms, garrison.peninsula, descriptor) : bindSanctuary(source, descriptor, hallLight);
      if (isLandmark(descriptor)) {
        candidate.landmark = bindLandmark(candidate,source);
      }
      if (icons) {
        const bytes = await icons;
        if (!current()) { disposeObject(candidate); details?.dispose(); return; }
        if (!bytes) throw new Error("圣索菲亚圣像与楼梯包缺失或校验失败");
        const art = (await readCityKit(bytes,manager,this.ktx2Loader)).scene;
        if (!current()) { disposeObject(candidate,art); details?.dispose(); return; }
        improveModelTextures(art,this.renderer,this.quality);
        try { candidate.landmark=addSacredArt(source,art,descriptor); }
        catch (e) { disposeObject(art); throw e; }
      }
      if (candidate.landmark?.air) this.visionMaterials.bind(candidate.landmark.air,{currentOnly:true});
      if (wonders || isTwoStoreyHall(descriptor)) {
        const [bundles, rooms] = await Promise.all([wonders, halls]);
        if (!current()) { disposeObject(candidate); details?.dispose(); return; }
        if (halls && !rooms) throw new Error("城市室内包缺失或校验失败");
        const [art, streets, interiors, market] = await Promise.all([bundles?.[0], bundles?.[1], rooms, bundles?.[5]].map(async bytes => {
          if (!bytes) return null;
          try {
            if (bytes === rooms) return (await readCityKit(bytes, manager, this.ktx2Loader)).scene;
            return (await gltfLoader(manager, this.ktx2Loader).parseAsync(bytes, "")).scene;
          } catch (error) { console.warn("城区附加模型解析失败", error); return null; }
        }));
        if (!current()) { disposeObject(candidate, ...[art, streets, interiors, market].filter(Boolean)); details?.dispose(); return; }
        if (halls && !interiors) {
          for (const addition of [art, streets, market]) if (addition) disposeObject(addition);
          throw new Error("无法解析城市室内包");
        }
        for (const addition of [art, streets, interiors, market]) if (addition) improveModelTextures(addition, this.renderer, this.quality);
        if (interiors) {
          try { openFacades(source, interiors, streets); }
          catch (error) {
            disposeObject(interiors, ...[art, streets, market].filter(Boolean));
            throw error;
          }
        }
        if (wonders) bindCityField(candidate, bundles?.[3]);
        candidate.userData.wonders = bindWonders(candidate, art, !wonders, wonders ? this.cityVision : this.visionMaterials,
          streets, hallLight, bundles?.[2], this.vegetationEnv?.flightWake, bundles?.[4], market);
        if (interiors) candidate.halls = bindHalls(candidate, interiors);
      }
      this.bindBoardEnvironment(candidate, descriptor, rendering, details?.groundControl, skylight);
      this.scene.add(candidate);
      this.sceneModel = candidate;
      this.sceneMaterialDetails = details;
      mounted = true;
      if (candidate.userData.actorLight) {
        for (const item of this.meshes.values()) candidate.userData.actorLight.bind(item.model);
      }
      candidate.userData.updateVault = cutaway;
      candidate.userData.updateInteriors = tokens => {
        showStoreInteriors(storeRoofs, tokens, garrison?.cityOffset);
        cutaway?.(tokens ?? [], this.camera?.position);
      };
      candidate.userData.updateInteriors(this.snapshot?.tokens);
      if (garrison || descriptor.packageId === "siege-environment-final") {
        const materials = new Map();
        candidate.traverse(object => {
          for (const material of [].concat(object.material ?? [])) materials.set(material.name, material);
        });
        const terrainTexture = materials.get("Library ground transition atlas")?.map;
        this.backdrop?.setTerrainEdge(terrainTexture);
        if (hasHarbourBackdrop(descriptor)) {
          this.loadCityWhenVisible = () => {
            const prefetched = coastBytes;
            coastBytes = null;
            return loadHarbourBackdrop({ descriptor, quality: this.effectQuality ?? this.quality,
            skyUniforms: this.backdrop.uniforms, vegetationEnv: this.vegetationEnv,
            ktx2Loader: this.ktx2Loader, signal: abort.signal, current, dispose: disposeObject,
            prefetched, renderer: this.renderer, board: candidate,
            bindEffects: root => this.bindCoastEnvironment(root, garrison),
            install: coast => {
              this.backdrop.setCoastalBackdrop(coast);
              this.postProcessing?.setWaterDepthEnabled(Boolean(this.backdrop.coastal));
            }
            });
          };
        }
      }
      this.showSceneModel();
      markEntry("boardMounted");
      if (candidate.halls || candidate.landmark) void this.loadResidents(candidate, manager, abort.signal, current);
      // The first draw selects the actual HDR or screen target. Compiling
      // the whole board against the default framebuffer here duplicates work.
      if (wantsMapSky(this) && unrestrictedRendering(this.snapshot)) {
        progress("正在准备地图天空…");
        await this.requestMapSky?.();
        if (!current()) return;
      }
      progress("正在准备地图首帧…");
      this.sceneAwaitingFrame = true;
    } catch (error) {
      if (mounted && !current()) return;
      if (candidate && current()) {
        this.releaseBoardEnvironment();
      }
      if (current()) {
        this.vegetationLod?.dispose(); this.vegetationLod = null;
        this.loadCityWhenVisible = null;
        this.clearSceneSky();
        this.clearBackgroundLoading();
      }
      if (mounted) {
        this.backdrop?.setCoastalBackdrop(null);
        this.postProcessing?.setWaterDepthEnabled(false);
        this.sceneOcclusion?.clear();
        this.releaseSceneModel();
        this.sceneShadows?.disable();
        if (this.floorMesh) this.floorMesh.visible = true;
        if (this.surfaceFloorGroup) this.surfaceFloorGroup.visible = true;
        for (const mesh of this.wallGroup?.children ?? []) mesh.visible = true;
      }
      if (!mounted) {
        candidate?.userData.actorLight?.dispose();
        details?.dispose();
        if (candidate || source) disposeObject(candidate ?? source);
      }
      if (current() && error.name !== "AbortError") {
        showFallbackWalls(this);
        const message = "地图加载失败：" + error.message;
        if (this.entryGate) this.entryGate.boardError = message;
        this.sceneNote.textContent = message;
        this.mapLoading?.fail(message);
      }
      abort.abort();
    }
  }

  async loadResidents(board, manager, signal, current) {
    let model;
    try {
      const roomAssets=board.landmark?landmarkKit:cityRoomKit(this.sceneDescriptor);
      const bundle=board.landmark?"visitors":"people";
      const data = await scenery(roomAssetUrl(roomAssets,bundle), roomAssets[bundle], signal);
      if (!data || !current()) return;
      model = await readCityKit(data, manager, this.ktx2Loader);
      if (!current()) { disposeObject(model.scene); return; }
      improveModelTextures(model.scene, this.renderer, this.quality);
      if (board.landmark) model.scene.userData.residents = board.landmark.residents;
      const actors = await createResidents(model);
      if (!current() || this.sceneModel !== board) { disposeObject(actors.group); return; }
      if (board.landmark) this.visionMaterials.bind(actors.group, {currentOnly:true});
      const place=board.landmark ?? board.halls;
      place.frame.add(actors.group);
      place.actors = actors;
    } catch (error) {
      if (model) disposeObject(model.scene);
      if (current()) console.warn("未加载君士坦丁堡居民", error);
    }
  }

  updateRooms(active, focusKey, elapsed) {
    const { snapshot, camera } = this, halls = this.sceneModel?.halls, site=this.sceneModel?.landmark;
    const context = this.getContext();
    const sight = active && citySight(snapshot, context);
    for (const entry of this.doors?.values() ?? []) {
      if (!entry.cityThreshold) continue;
      const visible = sight === true || (!!sight && sight(...entry.cityThreshold));
      if (visible) {
        const move = entry.mesh.userData.joinery ? setDoorOpen : moveLandmarkDoor;
        move(entry.mesh, entry.open, entry.mesh.visible ? elapsed : 1);
      }
      entry.mesh.visible = entry.pickMesh.visible = visible;
      halls?.setOpen(entry.mesh.userData.sourceId, visible && entry.open);
    }
    if (!halls && !site) return;
    const occupants = [];
    let focus;
    if (sight) for (const token of snapshot.tokens) {
      const actor = this.meshes.get(token.key)?.group;
      if (token.hidden || !actor?.visible) continue;
      const position = actor.position;
      occupants.push({position, width:token.width, controlled:token.owner && token.controlled});
      if (token.owner && token.controlled && (!focus || token.key === focusKey)) focus = position;
    }
    // GM can inspect an interior by aiming at its floor. Under token vision
    // only open the roof for a controlled figure or a currently visible point.
    const target = this.controls.target;
    if (!focus && (sight === true || (sight && (site || halls.containing(target)) && sight(target.x, target.y, target.z)))) focus = target;
    const quality = this.effectQuality ?? this.quality;
    const clock = context?.game?.time?.serverTime;
    const seconds = (Number.isFinite(clock) ? clock : Date.now()) / 1000;
    const calm=!!context?.game?.combat?.started;
    const cut=this.levelClipHeight??null;
    const open=id=>{
      for (const {mesh,open,cityThreshold} of this.doors.values()) {
        if (mesh.userData.sourceId!==id || !cityThreshold) continue;
        return mesh.visible ? open : null;
      }
      return null;
    };
    const room = site ? site.show(camera.position,focus??target,quality,seconds,{open,active:!!sight,calm,cut})
      : halls.show(camera.position, focus, quality, seconds, calm, context?.canvas?.scene?.flags?.["fvtt-browser-3d"]?.landmarkCues);
    const place=site??halls;
    place.actors?.update(seconds, camera, quality, {
      allowed: !!sight, seen: sight === true ? null : sight, occupants, room, target,
      sightKey: snapshot?.vision, exposed: place.exposed
    });
  }

  createToken(token) {
    const group = new THREE.Group();
    group.userData.tokenKey = token.key;
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: token.owner ? 0x58bdcf : 0xbe8874, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.8, 16), bodyMaterial);
    body.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 12), bodyMaterial);
    head.position.y = 1.06;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.46, 0.13, 24), new THREE.MeshStandardMaterial({ color: 0x15212c }));
    base.position.y = 0.065;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 0.18, 0.43);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    const selection = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.026, 8, 32), new THREE.MeshBasicMaterial({ color: 0x70e8ff }));
    selection.rotation.x = Math.PI / 2;
    selection.position.y = 0.08;
    const targetRing = new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.025, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff7474 }));
    targetRing.rotation.x = Math.PI / 2;
    targetRing.position.y = 0.08;
    const miniature = new THREE.Group();
    miniature.add(body, head);
    miniature.scale.setScalar(CHARACTER_SCALE);
    group.add(base, miniature, arrow, ring, selection, targetRing);
    group.position.fromArray(token.position);
    group.rotation.y = token.rotation;
    this.scene.add(group);
    const poseState = token.pose ?? {down:false};
    const miniaturePose = createCharacterPose(miniature, {initialDown:poseState.down});
    return { group, base, arrow, miniature, miniaturePose, poseState, ring, selection, targetRing, bodyMaterial, target: new THREE.Vector3(), rotation: token.rotation };
  }

  updatePortrait(item, token) {
    const url = token.model ? null : localImageUrl(token.texture, document.baseURI);
    if (item.portraitUrl === url) return;
    if (this.entryGate) {
      this.entryGate.target = null;
      this.entryGate.earlyComplete = null;
      this.entryGate.charactersReady = false;
    }
    item.portraitUrl = url;
    item.portraitLoadFailed = false;
    item.portraitLoading = Boolean(url);
    const revision = item.portraitRevision = (item.portraitRevision ?? 0) + 1;
    item.portraitPose?.dispose(); item.portraitPose = null;
    if (item.portrait) { item.group.remove(item.portrait); disposeObject(item.portrait); item.portrait = null; }
    item.miniature.visible = true;
    if (!url) return;
    new THREE.TextureLoader().load(url, texture => {
      if (this.closed || this.meshes.get(token.key) !== item || item.portraitRevision !== revision) { texture.dispose(); return; }
      item.portraitLoading = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      improveTexture(texture, this.renderer, this.quality);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.25), new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide }));
      plane.position.y = 0.75;
      item.portrait = new THREE.Group();item.portrait.add(plane);
      item.group.add(item.portrait);
      item.portraitPose = createCharacterPose(item.portrait, {initialDown:item.poseState?.down});
      item.miniature.visible = false;
      item.portrait.visible = !item.model;
    }, undefined, () => {
      if (this.meshes.get(token.key) === item && item.portraitRevision === revision) {
        item.portraitLoading = false;
        item.portraitLoadFailed = true;
      }
    });
  }

  updateModel(item, token) {
    const descriptor = token.model;
    const key = JSON.stringify(descriptor);
    if (item.modelKey === key) return;
    if (this.entryGate) {
      this.entryGate.target = null;
      this.entryGate.earlyComplete = null;
      this.entryGate.charactersReady = false;
    }
    item.modelKey = key;
    item.modelLoadFailed = false;
    item.modelAbort?.abort();
    item.modelAbort = null;
    const revision = item.modelRevision = (item.modelRevision ?? 0) + 1;
    clearFlightPose(item);
    item.stairFeet?.reset();item.stairFeet=null;
    item.modelPose?.dispose(); item.modelPose = null;
    item.face?.dispose(); item.face = null;
    item.materialDetails?.dispose(); item.materialDetails = null;
    item.animator?.dispose(); item.animator = null;
    releaseCharacter(item);
    item.base.visible = true;
    if (item.portrait) item.portrait.visible = true;
    item.miniature.visible = !item.portrait;
    const url = localModelUrl(descriptor?.src, document.baseURI);
    if (!url) { item.modelLoadFailed = Boolean(descriptor); return; }
    const abort = item.modelAbort = new AbortController();
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(resource => {
      if (resource === url || resource.startsWith("blob:") || resource.startsWith("data:")) return resource;
      throw new Error("请使用贴图和网格均内嵌的 GLB 文件");
    });
    const current = () => !abort.signal.aborted && !this.closed && !this.failed
      && this.meshes.get(token.key) === item && item.modelRevision === revision;
    const failed = () => {
      if (item.modelAbort === abort) item.modelAbort = null;
      if (current()) {
        item.modelLoadFailed = true;
        this.expressionPicker?.refresh();
        this.sceneNote.textContent += " · 一个 GLB 加载失败";
      }
    };
    const loaded = async gltf => {
      if (!current()) { lease.release(); return; }
      let animator;
      try {
        const clips = rosariumClips(gltf.scene, gltf.digest, descriptor.height, gltf.animations);
        const performanceClips = loadFlightClips(gltf.scene);
        animator = createCharacterAnimator(gltf.scene, clips, descriptor,
          {onStep:()=>{if(this.meshes.get(token.key)===item)this.playSound("step",item.group.position.toArray(), { sourceKey:token.key, sceneKey:this.key });}});
        performanceClips?.then(data => { if (current() && data) animator.setFlightClips(data); })
          .catch(error => console.warn("飞行动作未能载入，保留基础姿态",error));
        animator.setEquipment(item.equipment);
        animator.update(0);
        improveModelTextures(gltf.scene, this.renderer, this.quality);
        const fitKey = JSON.stringify(["fit", descriptor.preciseFit, descriptor.clips, descriptor.animation, descriptor.weaponRig, item.equipment]);
        const poseKey = JSON.stringify(["pose", fitKey, descriptor.height, descriptor.fitWidth]);
        seedParagonGrounding(gltf.scene, gltf.digest, descriptor, lease.bounds, fitKey, poseKey);
        if (descriptor.preciseFit) await preparePreciseFit(gltf.scene, lease.bounds, fitKey, lease.signal);
        if (!current()) { animator.dispose(); return; }
        const model = fitModel(gltf.scene, descriptor.height, descriptor.yaw, descriptor.fitWidth, descriptor.preciseFit, lease.bounds, fitKey);
        const envelope = await prepareCharacterPose(model, lease.bounds, poseKey, lease.signal);
        if (!current()) { animator.dispose(); return; }
        item.modelAbort = null;
        item.animator = animator;
        // Scale above the pose pivot, leaving cached grounding, hit tests and the base ring in their own spaces.
        if (!descriptor.src.endsWith('/cannon.glb')) model.scale.multiplyScalar(CHARACTER_SCALE);
        item.model = model;
        try {
          item.materialDetails = applySceneMaterialDetails(model,
            { descriptor, renderer: this.renderer, quality: this.effectQuality ?? this.quality });
        } catch (error) { console.warn("人物材质细节未启用，保留原材质", error); }
        item.face=rosariumFace(gltf.scene,gltf.digest);
        this.sceneModel?.userData.actorLight?.bind(model);
        item.animator.setEquipment(item.equipment);
        item.idleYaw = model.rotation.y;
        item.group.add(model);
        this.shadowMotionPending = true;
        item.modelPose = createCharacterPose(model, {initialDown:item.poseState?.down, envelope});
        if(this.snapshot?.environment?.hallStairs)item.stairFeet=createStairFeet(model);
        item.animator.setDown(item.poseState?.down === true);
        item.face?.update(item.expression,item.animator,0);
        this.expressionPicker?.refresh();
        item.base.visible = descriptor.showBase !== false;
        item.miniature.visible = false;
        if (item.portrait) item.portrait.visible = false;
      } catch {
        animator?.dispose();
        if (!current()) return;
        item.face?.dispose();item.face=null;
        item.materialDetails?.dispose();item.materialDetails=null;
        item.stairFeet?.reset();item.stairFeet=null;
        item.modelPose?.dispose();item.modelPose=null;
        item.animator=null;
        if(item.model){item.group.remove(item.model);item.model=null;}
        lease.release(); failed();
      }
    };
    const load = async signal => {
      await this.ktx2Ready;
      signal.throwIfAborted();
      const loader = gltfLoader(manager, this.ktx2Loader);
      const options = { signal,
        onCacheStatus: status => {
          if (current() && status === "unavailable") this.sceneNote.textContent += " · 浏览器未能保存一个人物模型";
        } };
      const prefetch = item.modelPrefetch;
      item.modelPrefetch = null;
      let bytes;
      if (prefetch?.url === url) {
        const cancel = () => prefetch.abort.abort();
        signal.addEventListener("abort", cancel, { once: true });
        try { bytes = await prefetch.promise; }
        finally { signal.removeEventListener("abort", cancel); }
      } else prefetch?.abort.abort();
      signal.throwIfAborted();
      const data = bytes ?? await loadCachedCharacter(url, options)
        ?? await downloadScene(url, { signal, concurrency: 2 });
      signal.throwIfAborted();
      const digest = descriptor.sha256 ? sha256Bytes(data) : undefined;
      if (descriptor.sha256 && digest !== descriptor.sha256) throw new Error("人物模型校验失败");
      const paragon = /\/modules\/fvtt-browser-3d\/characters\/(greystone|sparrow)\.glb$/.test(new URL(url).pathname);
      if (!paragon) {
        let embedded;
        try { embedded = embeddedScene(data, MeshoptDecoder, signal, undefined, { nativeUncompressed: true }); }
        catch { signal.throwIfAborted(); } // Retain the native loader's existing GLB fallback.
        if (embedded) {
          try {
            const template = await loader.register(embedded.plugin).parseAsync(embedded.json, "");
            template.digest = digest;
            return template;
          }
          finally { embedded.dispose(); }
        }
      }
      const buffer = data.byteOffset || data.byteLength !== data.buffer.byteLength ? data.slice().buffer : data.buffer;
      const plugin = paragon && lazyParagonAnimations(buffer, digest);
      if (plugin) loader.register(plugin);
      const template = await loader.parseAsync(buffer, new URL(".", url).href);
      template.digest = digest;
      return template;
    };
    this.characterPool ??= new CharacterAssetPool();
    const lease = item.modelLease = this.characterPool.acquire(JSON.stringify([url, descriptor.sha256]), load);
    return lease.ready.then(loaded, failed);
  }

  update(snapshot) {
    // A document refresh can revoke a hidden token even in full vision.
    this.postProcessing?.resetHistory?.();
    if (this.closed || this.failed) {
      this.syncRenderVision?.();
      this.heightFog?.clear();
      this.sceneShadows?.disable(); this.sceneAtmosphere?.clear(); this.sceneOcclusion?.clear(); this.groundContact?.clear();
      return;
    }
    if (this.snapshot && (snapshot.key !== this.snapshot.key
      || (this.snapshot.environment?.geometryAllowed && !snapshot.environment?.geometryAllowed)
      || snapshot.vision?.ready === false || snapshot.vision?.withdrawing)) this.audio?.clear();
    else this.audio?.retain?.(snapshot);
    if(this.teleportPreview&&(!previewHeadVisible(snapshot,[this.teleportPreview.position.x,this.teleportPreview.position.z])
      ||(this.teleportPreview.userData.tokenId&&!snapshot.tokens.some(t=>t.id===this.teleportPreview.userData.tokenId))
      ||this.snapshot?.key!==snapshot.key
      ||this.snapshot?.vision?.mode!==snapshot.vision?.mode
      ||this.snapshot?.environment?.geometryAllowed!==snapshot.environment?.geometryAllowed
      ||this.snapshot?.environment?.geometryMasked!==snapshot.environment?.geometryMasked))this.clearTeleportPreview?.();
    const refreshed = snapshot !== this.snapshot;
    const previouslyPublic = unrestrictedRendering(this.snapshot);
    this.snapshot = snapshot;
    if (!previouslyPublic && unrestrictedRendering(snapshot) && this.key === snapshot.key && wantsMapSky(this)) this.requestMapSky?.();
    this.syncRenderVision?.();
    if (this.occlusionFocusKey != null && !visibleFocus(this, this.occlusionFocusKey)) {
      this.cameraOcclusionFade?.clear();
      this.occlusionFocusKey = null;
    }
    if (this.syncSceneDarkness) this.refreshSceneDarkness();
    this.isGM = this.getContext?.()?.game?.user?.isGM === true;
    this.sceneModel?.userData.updateInteriors?.(snapshot.tokens);
    this.syncSceneOcclusion?.();
    this.syncSceneAtmosphere?.();
    if (!unrestrictedRendering(snapshot)) this.sceneShadows?.disable();
    this.combatEffects?.retain(snapshot);
    this.status.textContent = `${snapshot.status}${snapshot.round !== null ? ` · 第 ${snapshot.round} 回合` : ""} · ${snapshot.tokens.length} 枚棋子`;
    if (this.key !== snapshot.key || this.dimensions?.[0] !== snapshot.width || this.dimensions?.[1] !== snapshot.depth) {
      this.lastMovementBudget = null;
      this.medallionPreviewCost = 0;
      this.templatePlacement?.cancel();
      for (const item of this.meshes.values()) { this.disposeTokenPose(item); this.scene.remove(item.group); disposeObject(item.group); }
      this.meshes.clear();
      this.selectedKey = null;
      this.surfaceLevelChoice='all';
      this.controlSignature = undefined;
      this.selectionRequest = this.selectionAwaiting = null;
      this.selectionGeneration = (this.selectionGeneration ?? 0) + 1;
      this.cameraKeyboard?.clear();
      this.targetMode = false;
      this.moveMode = false;
      this.tap?.cancel();
      this.rightTap?.cancel();
      this.actionNote.textContent = "";
      this.key = snapshot.key;
      this.dimensions = [snapshot.width, snapshot.depth];
      this.rebuildFloor(snapshot.width, snapshot.depth);
      this.environmentKey = undefined;
      this.resetCamera();
    }
    this.syncingSnapshot = true;
    try { this.updateEnvironment(snapshot.environment); } finally { this.syncingSnapshot = false; }
    this.visionMaterials.update(snapshot.vision, snapshot.width, snapshot.depth);
    this.cityVision?.update(sceneryVision(snapshot), snapshot.width, snapshot.depth);
    this.renderer.setClearColor(["masked", "blocked"].includes(snapshot.vision?.mode) ? 0x05070a : 0x14100d);
    this.visionNote.textContent = publicCity(snapshot) ? "君士坦丁堡 · 公共景观，人物与目标遵循原生视野" : snapshot.vision?.reason ?? (snapshot.vision?.mode === "full" ? "GM 全场视图" : "此场景未启用人物视野");
    this.visionButton.hidden = !snapshot.visionPreviewAvailable;
    this.visionButton.textContent = snapshot.visionPreview ? "恢复 GM 全场" : "人物视线";
    this.visionButton.setAttribute("aria-pressed", String(snapshot.visionPreview === true));
    this.updateTemplates(snapshot.templates);
    const live = new Set(snapshot.tokens.map(token => token.key));
    this.syncNativeSelection();
    if (this.selectedKey && !live.has(this.selectedKey)) {
      this.selectedKey = null;
      this.moveMode = false;
      this.tap?.cancel();
      this.actionNote.textContent = "所选棋子已不可见或被移除，请重新选择";
    }
    if (this.moveMode && !this.actingToken()?.actions?.canMove) {
      this.moveMode = false;
      this.tap?.cancel();
      this.actionNote.textContent = this.actingToken()?.actions?.moveReason ?? "已取消移动";
    }
    for (const [key, item] of this.meshes) {
      if (!live.has(key)) { this.disposeTokenPose(item); this.scene.remove(item.group); disposeObject(item.group); this.meshes.delete(key); }
    }
    for (const token of snapshot.tokens) {
      let item = this.meshes.get(token.key);
      if (!item) { item = this.createToken(token); this.meshes.set(token.key, item); }
      item.group.visible = snapshot.vision?.withdrawing !== true;
      item.invisible = token.invisible === true;
      item.poseState = token.pose ?? {down:false};
      item.equipment = token.equipment ?? null;
      item.expression = token.expression;
      item.flight?.legs?.reset();
      if (item.modelPrefetch && (snapshot.vision?.withdrawing || !snapshot.vision?.ready ||
          item.modelPrefetch.src !== token.model?.src)) {
        item.modelPrefetch.abort.abort();
        item.modelPrefetch = null;
      }
      item.animator?.setEquipment(item.equipment);
      for (const pose of [item.modelPose, item.miniaturePose, item.portraitPose]) pose?.setDown(item.poseState.down);
      item.animator?.setDown(item.poseState.down === true || item.modelPose?.blocksActions === true);
      if (this.entryGate && item.modelAbort && (snapshot.vision?.withdrawing || !snapshot.vision?.ready)) {
        this.updateModel(item, { ...token, model: null });
      } else if (!this.entryGate || !token.model || item.modelAbort) this.updateModel(item, token);
      this.updatePortrait(item, token);
      if (item.model) { item.miniature.visible = false; if (item.portrait) item.portrait.visible = false; }
      this.syncTokenMovement(item, token, snapshot.environment);
      item.group.rotation.y = shortestAngle(item.group.rotation.y, token.rotation);
      if(item.documentRotation!==token.rotation){item.documentRotation=token.rotation;item.facing=undefined;}
      item.group.scale.set(token.width, 1, token.depth);
      item.ring.visible = token.active;
      item.targetRing.visible = token.actions?.targeted === true;
      item.bodyMaterial.color.set(token.hidden ? 0x8d83a9 : token.owner ? 0x58bdcf : 0xbe8874);
    }
    this.syncGroundContact?.();
    this.updateGrassInteraction(0);
    this.combatPortraits?.update(snapshot);
    this.onCombatSync?.(refreshed ? snapshot : undefined);
    this.syncingSnapshot = true;
    try { this.refreshSelection(); } finally { this.syncingSnapshot = false; }
    this.syncExpressionPickerButtons?.();
    this.syncTurnMedallion?.();
    this.syncSceneShadows?.();
  }

  entryCharacters() {
    const gate = this.entryGate, tokens = this.snapshot?.tokens ?? [];
    if (gate.tokens !== tokens) {
      const rank = t => t.controlled ? 0 : t.owner ? 1 : t.active ? 2 : 3;
      gate.tokens = tokens;
      gate.ordered = [...tokens].sort((a, b) => rank(a) - rank(b));
      gate.modelKeys = new Map(tokens.map(t => [t.key, JSON.stringify(t.model)]));
    }
    return gate.ordered;
  }

  // During a cold download prepare up to two bundled models in succession.
  // A warm board gets one read ahead. After the board bytes arrive we can
  // overlap one decode with texture transcoding without flooding the pool.
  prepareEarlyCharacters(gate) {
    if (!gate.board || gate.boardError || !this.snapshot?.vision?.ready || !this.sceneAbort ||
        gate.earlyComplete === this.snapshot.tokens || gate.earlyItem?.modelAbort) return;
    const waiting = this.meshes.get(gate.earlyKey)?.modelPrefetch;
    if (!gate.boardDataReady && (waiting ? !waiting.ready || this.entryMetrics?.boardCache !== false
        : gate.prefetched >= 2)) return;
    for (const item of this.meshes.values()) if (item.modelAbort) return;
    const ordered = this.entryCharacters();
    const token = ordered.find(t => {
      const item = this.meshes.get(t.key);
      return (!waiting || waiting === item?.modelPrefetch) && t.model && item &&
        item.modelKey !== gate.modelKeys.get(t.key) &&
        /(?:^|\/)modules\/fvtt-browser-3d\/characters\/(greystone|sparrow|cleric)\.glb$/.test(t.model.src);
    });
    const item = token && this.meshes.get(token.key);
    const url = item && localModelUrl(token.model.src, document.baseURI);
    if (url && (gate.boardDataReady || waiting?.ready)) {
      if (!gate.charactersStarted && !gate.prefetched) markEntry("charactersStart");
      gate.charactersStarted = true;
      gate.earlyKey = null;
      gate.earlyItem = item;
      this.updateModel(item, token);
    } else if (url) {
      const abort = new AbortController();
      const signal = AbortSignal.any([this.sceneAbort.signal, abort.signal]);
      const job = item.modelPrefetch = { src: token.model.src, url, abort };
      job.promise = loadCachedCharacter(url, { signal }).then(bytes => {
        job.ready = !!bytes;
        return bytes;
      }).catch(() => null);
      gate.earlyKey = token.key;
      if (!gate.prefetched) markEntry("charactersStart");
      gate.prefetched = (gate.prefetched ?? 0) + 1;
    } else if (gate.boardDataReady && ordered.every(t => {
      const item = this.meshes.get(t.key);
      return item && !item.portraitLoading && !item.portraitLoadFailed &&
        (!t.model || item.model && item.modelKey === gate.modelKeys.get(t.key));
    })) {
      gate.earlyComplete = gate.tokens;
      if (gate.charactersStarted && !gate.charactersReady) {
        gate.charactersReady = true;
        markEntry("charactersReady");
      }
    }
  }

  prepareEntryFrame() {
    const gate = this.entryGate;
    if (this.snapshot?.vision?.ready === false || this.snapshot?.vision?.withdrawing) return false;
    if (!gate.postSubmitted && this.postProcessing?.preparePrograms) {
      gate.postSubmitted = true;
      try { (this.entryMetrics ??= {}).postMaterials = this.postProcessing.preparePrograms(); }
      catch (error) { console.warn("后处理预编译未完成，将在首帧绘制时准备", error); }
    }
    if (!this.sceneAwaitingFrame) {
      this.prepareEarlyCharacters(gate);
      return false;
    }
    const scenery = this.backdropEnabled && !renderingPaused(this) && unrestrictedRendering(this.snapshot);
    const fail = message => {
      if (gate.message !== message) this.mapLoading?.fail(message);
      gate.message = message;
      return false;
    };
    if (scenery && this.loadCityWhenVisible && !gate.coastPending) {
      const load = this.loadCityWhenVisible;
      this.loadCityWhenVisible = null;
      gate.retryCoast = load;
      gate.coastPending = true;
      void load().catch(error => { gate.coastError = error; }).finally(() => { gate.coastPending = false; });
    }
    if (scenery && gate.coastError) return fail("远景加载失败：" + gate.coastError.message);
    const panorama = scenery && wantsMapSky(this);
    if (panorama) this.requestMapSky?.();
    if (panorama && this.mapSkyError) return fail("地图天空加载失败：" + this.mapSkyError.message);
    if (scenery && !gate.coastPending) {
      const stars = this.backdrop?.prepareStars?.();
      if (stars && stars !== gate.stars) {
        gate.stars = stars;
        gate.starsPending = true;
        void stars.finally(() => { if (gate.stars === stars) gate.starsPending = false; });
      }
      if (stars && !gate.starsPending && this.backdrop.starRetryAt) return fail("当前夜空星图加载失败，请重试");
      if (!stars) { gate.stars = null; gate.starsPending = false; }
    }

    let active = 0, pending = 0;
    if (!gate.charactersStarted) {
      gate.charactersStarted = true;
      if (!gate.prefetched) markEntry("charactersStart");
    }
    for (const item of this.meshes.values()) if (item.modelAbort) active++;
    for (const token of this.entryCharacters()) {
      const item = this.meshes.get(token.key);
      if (!item) { pending++; continue; }
      if (!token.model && token.texture && item.portraitUrl === undefined) this.updatePortrait(item, token);
      if (token.model && active < 2 && item.modelKey !== gate.modelKeys.get(token.key)) {
        this.updateModel(item, token);
        if (item.modelAbort) active++;
      }
      if (item.modelLoadFailed || item.portraitLoadFailed) return fail("应显示的人物资源加载失败，请重试");
      if ((token.model && (!item.model || item.modelKey !== gate.modelKeys.get(token.key))) || item.portraitLoading) pending++;
    }
    if (this.floorLoadFailed) return fail("当前棋盘底图加载失败，请重试");
    if (!pending && !gate.charactersReady) markEntry("charactersReady");
    gate.charactersReady = !pending;
    const message = pending ? "正在准备人物（剩余 " + pending + "）…"
      : this.floorLoading ? "正在准备棋盘底图…" : scenery && gate.coastPending ? "正在准备海岸与城市远景…"
      : scenery && (gate.starsPending || (panorama && !this.mapSkyTexture)) ? "正在准备当前天空…" : null;
    if (message && gate.message !== message) {
      const count = this.entryCharacters().length;
      this.mapLoading?.show(message, pending ? count-pending : 0, pending ? count : 0, 1);
    }
    gate.message = message;
    if (message) { gate.resourcesReady = false; return false; }
    if (!gate.resourcesReady) { markEntry('resourcesReady'); gate.resourcesReady = true; }
    if (!this.renderer?.initTexture && !this.renderer?.compileAsync) return true;
    // Settle the actual light/shadow permutation and LOD before compiling it.
    // A late rig can change the shadow inventory even on a static board.
    if (!gate.target || this.shadowMotionPending || gate.scenery !== scenery) {
      gate.scenery = scenery;
      this.syncGroundContact?.();
      this.syncSceneAtmosphere?.();
      if (this.camera) {
        this.camera.updateMatrixWorld();
        this.vegetationLod?.update(this.camera, performance.now());
        this.backdrop?.update(this.camera, ...(this.dimensions ?? [20,20]), sceneryVision(this.snapshot),
          this.backdropEnabled, this.skyElapsed ?? 0, scenery);
      }
      this.syncSceneShadows?.();
      this.shadowMotionPending = false;
    }
    gate.panorama = panorama;
    const signature = JSON.stringify([this.sceneModel?.uuid, scenery, this.skyLightingKey, Boolean(this.skyAppearance?.starVisibility),
      this.mapSkyTexture?.uuid, this.backdrop?.starTarget?.uuid, this.floorMesh?.material.map?.uuid, this.quality,
      this.snapshot?.vision?.mode, visionPreview(this.snapshot), this.sceneShadows?.active,
      this.sunLight?.castShadow, this.postProcessing?.hdrActive, this.effectQuality, this.levelClipHeight,
      this.wallGroup?.uuid, this.backdrop?.coastal?.root?.uuid, this.snapshot?.tokens?.map(t => {
        const item = this.meshes.get(t.key);
        return [t.key, item?.model?.uuid, item?.portrait?.uuid, item?.modelRevision, item?.portraitRevision,
          item?.equipment?.inventoryKey];
      })]);
    if (gate.target !== signature) {
      releaseEntryFence(gate);
      gate.target = signature;
      gate.warmError = null;
      gate.fenced = false;
      if (!gate.board && this.lastPrepared === signature && !this.renderer.getContext?.()?.isContextLost?.()) {
        // Only reuse the live renderer. A fresh, authorized draw and its GPU
        // fence are still mandatory on every resume.
        gate.prepared = signature;
        this.entryMetrics = { reused: true, uploads: 0, materials: 0 };
        this.mapLoading?.show("正在绘制完整首帧…", 0, 0, 3);
        this.mapLoading?.cacheStatus?.(this.entryMetrics);
        markEntry("shadersReady");
      }
    }
    if (gate.prepared === signature) {
      if (!gate.fence) return true;
      const result = gate.gl.clientWaitSync(gate.fence, 0, 0);
      if (result === gate.gl.TIMEOUT_EXPIRED) return false;
      if (result === gate.gl.WAIT_FAILED) return fail("显卡未能确认地图首帧，请重试");
      releaseEntryFence(gate);
      markEntry("gpuReady");
      return true;
    }
    if (gate.warmError) return fail("地图首帧准备失败：" + gate.warmError.message);
    if (!gate.warming) {
      gate.warming = true;
      void warmEntry(this, gate, signature).then(ready => {
        if (ready && this.entryGate === gate && gate.target === signature && !this.snapshot?.vision?.withdrawing) {
          gate.prepared = signature;
          markEntry('shadersReady');
          this.mapLoading?.show("正在绘制完整首帧…", 0, 0, 3);
        }
      },
        error => { if (gate.target === signature) gate.warmError = error; }).finally(() => { gate.warming = false; });
    }
    return false;
  }

  animate(time) {
    if (this.closed || this.parked || this.failed) return;
    this.frame = requestAnimationFrame(next => this.animate(next));
    if (document.hidden || this.failed || this.windowControls?.collapsed) {
      if (!this.pausedFrame) {
        this.pausedFrame = true;
        this.frameMetrics?.reset();
      }
      this.cameraKeyboard?.clear();
      this.shadowMotionPending = true;
      this.sceneShadows?.disable();
      this.syncRenderVision();
      this.heightFog?.clear();
      this.groundContact?.clear();
      this.sceneAtmosphere?.clear();
      this.sceneOcclusion?.clear();
      void this.nativeTokenHud?.close();
      this.frameClock.reset(time); this.clearCombatEffects();for(const key of this.meshes.keys())this.cancelMovement(key);return;
    }
    if (this.pausedFrame) {
      this.pausedFrame = false; this.statsStart = time; this.frameCount = 0;
      this.audio?.warm?.();
    }
    if (this.entryGate) this.mapLoading?.tick?.();
    if (this.entryGate && this.syncSceneDarkness) this.refreshSceneDarkness();
    if (this.entryGate && !this.prepareEntryFrame()) {
      uploadWhileLoading(this, this.entryGate);
      this.frameClock.reset(time);
      return;
    }
    const elapsed=this.frameClock.tick(time);
    if(elapsed===null)return;
    this.frameMetrics?.begin(time, !this.entryGate);
    // Foundry animates the canvas environment between Scene document updates.
    // Sample only the displayed scene, at the existing 3D render cadence.
    if (!this.entryGate && this.syncSceneDarkness) this.refreshSceneDarkness();
    if (this.devicePixelRatio !== undefined && this.devicePixelRatio !== (window.devicePixelRatio || 1)) this.resize();
    const vw = this.renderWidth || this.stage?.clientWidth || 0;
    const vh = this.renderHeight || this.stage?.clientHeight || 0;
    // The mover rechecks live permissions on every step. A paused game still
    // permits new GM moves and must not strand a route awaiting its first tick.
    if (this.externalClock && !this.windowControls?.suspended) this.actions?.tick?.(time);
    releaseCameraLift(this.camera, this.controls);
    restoreHallOrbit(this.camera,this.controls);
    const followItem = this.syncFollowControls();
    this.cameraKeyboard?.update(elapsed);
    this.cameraMotion?.update(elapsed);
    for (const item of this.meshes.values()) this.advanceTokenAnimation(item, elapsed);
    if (followItem) this.followActor(followItem, elapsed);
    this.controls.update();
    const paused = renderingPaused(this), vision = this.snapshot?.vision;
    const unrestrictedPublic = !paused && unrestrictedRendering(this.snapshot);
    const fullScenery = this.backdropEnabled && unrestrictedPublic;
    if (fullScenery && !this.mapSkyTexture && !this.mapSkyError && wantsMapSky(this)) this.requestMapSky?.();
    const background = this.backgroundLoading ??= { coast: false };
    if (this.loadCityWhenVisible && fullScenery && !this.sceneAwaitingFrame) {
      const load = this.loadCityWhenVisible;
      this.loadCityWhenVisible = null;
      background.coast = true;
      void load().catch(error => console.warn("三维远景加载失败", error)).finally(() => { background.coast = false; });
    }
    updateCameraClipping(this.camera,this.controls,Math.hypot(...(this.dimensions??[20,20])),
      fullScenery && this.backdrop?.coastal ? 1750 : 0, this.sceneDescriptor?.packageId==="constantinople-city");
    constrainCameraAboveGround(this.camera, this.controls, 0,
      unrestrictedPublic && this.sceneModel, fullScenery && this.backdrop?.coastal?.root);
    if(isTwoStoreyHall(this.sceneDescriptor))containHallCamera(this.camera,this.controls,this.sceneDescriptor,
      !!(followItem&&this.snapshot?.environment?.hallStairs&&!this.manualCameraPan));
    this.camera.updateMatrixWorld();
    this.movementHud?.update(this.camera, { snapshot: this.snapshot, levelClipHeight: this.levelClipHeight,
      viewportWidth: vw, viewportHeight: vh });
    this.nativeTokenHud?.sync();
    this.skyElapsed = (this.skyElapsed ?? 0) + elapsed;
    if (this.weatherBlend) this.advanceWeather(elapsed);
    this.syncSceneAtmosphere?.();
    this.vegetationLod?.update(this.camera, time);
    this.sceneModel?.userData?.updateVault?.(null, this.camera.position, this.sceneModel.userData.wonders ? this.skyElapsed : undefined);
    this.backdrop?.update(this.camera, ...(this.dimensions ?? [20,20]), sceneryVision(this.snapshot),
      this.backdropEnabled, this.skyElapsed, unrestrictedPublic);
    this.updateLivingEnvironment(elapsed, unrestrictedPublic, vh);
    this.updateGrassInteraction(elapsed, paused);
    this.attackControls?.project(vw, vh);
    this.combatEffects?.update(elapsed, this.camera, vh, this.meshes);
    const haze = syncRefraction(this.meshes, this.combatEffects?.effects);
    if (haze.changed) this.syncSceneShadows?.(time);
    this.syncGroundContact?.();
    if (haze.active) this.refraction ??= new CharacterRefraction();
    else if (this.refraction) { this.refraction.dispose(); this.refraction = null; }
    if(this.previewTemplate){
      const frame=this.snapshot?.coordinateFrame;
      this.drawTemplatePreview(frame?templateFootprint(this.previewTemplate,frame):null);
    }
    const focusAllowed = !paused && vision?.ready === true && ["full", "off", "masked"].includes(vision.mode);
    const hoverKey = this.tokenHover?.tokenKey;
    const hoveredPosition = focusAllowed && !followItem ? visibleFocus(this, hoverKey) : null;
    const focusKey = followItem?.group.userData.tokenKey ?? this.selectedKey;
    const focusPosition = hoveredPosition ?? (focusAllowed ? visibleFocus(this, focusKey) : null);
    if (this.occlusionFocusKey != null && (!focusAllowed || !visibleFocus(this, this.occlusionFocusKey))) {
      this.cameraOcclusionFade?.clear();
      this.occlusionFocusKey = null;
    }
    if (focusPosition && this.cameraOcclusionFadeEnabled) this.occlusionFocusKey = hoveredPosition ? hoverKey : focusKey;
    this.cameraOcclusionFade?.update({ camera: this.camera, focusPosition, clearCenter: !!followItem,
      enabled: this.cameraOcclusionFadeEnabled, dt: elapsed, levelClipHeight: this.levelClipHeight ?? null });
    const shadowMotion = this.shadowMotionPending === true;
    this.syncSceneOcclusion?.(time);
    if (this.shadowMotionPending && time - (this.sceneShadows?.lastRefresh ?? 0) >= (this.sceneShadows?.refreshIntervalMs ?? 0)) {
      this.syncSceneShadows?.(time);
      this.shadowMotionPending = false;
    }
    const near = this.nearShadowCascade;
    const focusPoint = focusPosition ?? this.controls.target;
    if (hasCityRooms(this.sceneDescriptor) || this.sceneModel?.landmark) {
      // A section plane suspends sky and temporal effects, not the native
      // door state. Keep gates and lower-storey lighting live in cutaway.
      const cutaway = this.levelClipHeight != null && !renderingPaused(this, undefined, true);
      this.updateRooms(focusAllowed || cutaway, focusKey, elapsed);
    }
    this.sceneModel?.userData?.wonders?.(this.skyElapsed, this.camera.position, focusPoint,
      this.effectQuality ?? this.quality, !paused && vision?.ready === true && (!vision.withdrawing || publicCity(this.snapshot)),
      this.cityAtmosphere?.uniforms.uCityGlow.value ?? 0,
      unrestrictedPublic ? this.weatherBlend?.frame ?? this.skyAppearance :
        isTwoStoreyHall(this.sceneDescriptor) ? this.skyAppearance : null, this.camera, unrestrictedPublic);
    const casters = this.sceneShadows?.nearCasters;
    if (!unrestrictedPublic || casters === null) near?.disable();
    else if (near?.enabled) {
      near.render({ snapshot: sceneryFrame(this.snapshot), focusPoint, cameraPosition: this.camera.position, lightDirection: this.sceneShadows?.direction,
        shadowIntensity: this.sunLight?.shadow?.intensity ?? 1, levelClipHeight: this.levelClipHeight ?? null,
        inventory: casters, animationChanged: shadowMotion, now: time });
    }
    this.backdrop?.setHdrOutput?.(this.postProcessing?.hdrActive === true);
    const fade = this.cameraOcclusionFade?.uniforms?.fvttOccludeParams?.value.x ?? 0;
    const temporalSafe = unrestrictedPublic && !vision.withdrawing && !this.entryGate && !haze.active
      && !this.combatEffects?.effects?.length && !this.previewTemplate && !this.teleportPreview
      && !Number.isFinite(this.levelClipHeight) && !shadowMotion
      && (fade <= .005 || fade >= .995);
    try {
      this.refraction?.begin(this.meshes, this.skyElapsed);
      if (!this.postProcessing?.render(temporalSafe, this.meshes)) {
        this.backdrop?.setHdrOutput?.(false);
        this.syncWaterDepth(false);
        const frameWeather = this.weatherBlend?.frame ?? this.skyAppearance;
        this.weatherEffects?.update({ ...frameWeather, weather: frameWeather && this.precipitationMode(frameWeather),
          restricted: !unrestrictedPublic, hdrOutput: false });
        this.updateAmbientMotes(!unrestrictedPublic, false, vh);
        this.renderer.render(this.scene, this.camera);
      }
    } finally { this.refraction?.restore(); }
    this.frameMetrics?.finish();
    if (this.entryGate && !this.entryGate.fenced) {
      const gl = this.renderer.getContext?.();
      this.entryGate.fenced = true;
      markEntry("frameSubmitted");
      if (gl?.fenceSync) {
        this.entryGate.gl = gl;
        this.entryGate.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (this.entryGate.fence) { gl.flush(); return; }
      }
    }
    if (this.awaitingResumeFrame) {
      this.awaitingResumeFrame = false;
      this.renderer.domElement.style.removeProperty("visibility");
    }
    if (this.combatWarmPending && !this.entryGate && this.frameCount > 0 && !paused) {
      this.combatWarmPending = false;
      this.audio?.warm?.(() => !this.closed && !this.failed && !this.parked && !this.entryGate && !renderingPaused(this));
      void this.combatEffects.warm(this.renderer, this.camera).catch(error => console.warn("三维特效预热未完成", error));
    }
    if (this.entryGate && this.sceneAwaitingFrame) {
      this.sceneAwaitingFrame = false;
      for (const item of this.meshes.values()) if (item.modelPrefetch) {
        item.modelPrefetch.abort.abort();
        item.modelPrefetch = null;
      }
      if (this.sceneLoadNote) this.sceneLoadNote.hidden = true;
      this.lastPrepared = this.entryGate.prepared;
      this.statsStart = time; this.frameCount = 0;
      this.entryGate = null;
      this.attackControls?.sync();
      this.syncFlightControls?.();
      this.mapLoading?.hide();
      markEntry('completeFrame');
      this.audio?.warm?.();
    }
    let charactersLoading = false;
    for (const item of this.meshes.values()) {
      if (item.modelAbort) { charactersLoading = true; break; }
    }
    const sceneryLoading = fullScenery && (background.coast || this.loadCityWhenVisible);
    const message = sceneryLoading ? (charactersLoading ? "正在载入远景与角色…" : "正在载入天空与远景…")
      : charactersLoading ? "正在载入角色…" : "";
    this.mapLoading?.setBackgroundStatus?.(message);
    this.frameCount++;
    if (time - this.statsStart >= 1000) {
      const omitted = this.sceneShadows?.omittedCharacterCount ?? 0;
      const omittedMap = this.sceneShadows?.omittedMapCasterCount ?? 0;
      this.stats.textContent = `${Math.round(this.frameCount * 1000 / (time - this.statsStart))} FPS · ${this.fpsCap} FPS 上限${omitted ? ` · 阴影预算省略 ${omitted} 人` : ""}${omittedMap ? " · 地图阴影已简化" : ""}`;
      this.stats.title = [omitted ? "部分公开人物超过方向阴影预算。人物已优先分配，可尝试高清画质。" : "",
        omittedMap ? `为保持有界开销，${omittedMap} 个地图网格暂不投影；网格仍显示并接收阴影。` : ""].filter(Boolean).join(" ");
      this.statsStart = time;
      this.frameCount = 0;
    }
  }

  disposeTokenPose(item) {
    clearFlightPose(item);
    if (this.entryGate) {
      this.entryGate.target = null;
      this.entryGate.earlyComplete = null;
      this.entryGate.charactersReady = false;
    }
    item.modelPrefetch?.abort.abort(); item.modelPrefetch = null;
    item.modelAbort?.abort(); item.modelAbort = null;
    item.face?.dispose(); item.face = null;
    item.materialDetails?.dispose(); item.materialDetails = null;
    item.stairFeet?.reset();item.stairFeet=null;
    for (const name of ["modelPose", "miniaturePose", "portraitPose"]) { item[name]?.dispose(); item[name] = null; }
    item.animator?.dispose(); item.animator = null;
    releaseCharacter(item);
  }

  createBoardFeedback() {
    const options = { stage: this.stage, scene: this.scene, visionMaterials: this.visionMaterials };
    this.movementHud = createMovementHud(options);
    this.tokenHover = createTokenHoverController(options);
    this.cameraMotion = createCameraMotion(this.camera, this.controls);
  }

  releaseBoardFeedback() {
    this.movementHud?.dispose();
    this.tokenHover?.dispose();
    this.cameraMotion?.dispose();
    this.movementHud = this.tokenHover = this.cameraMotion = null;
    if (this.controls?.boardOrbit) configureCameraFeel(this.controls, false);
    this.routeDisplay = this.followedItem = this.lastActorPosition = null;
    if (this.doors) setDoorHover(this.doors, null);
  }

  park() {
    if (this.closed || this.failed || this.parked || this.reopenRequiresRenderer || this.busy || this.templatePlacement
        || this.snapshot?.targetSelectorActive || this.windowControls?.suspended || !this.key) return false;
    this.parked = true;
    this.refraction?.dispose(); this.refraction = null;
    this.frameMetrics?.reset();
    if (this.entryGate) {
      releaseEntryFence(this.entryGate);
      this.entryGate.target = null;
      this.entryGate.fenced = false;
    }
    this.postProcessing?.setSize(1, 1, 1);
    this.clearBackgroundLoading();
    this.syncRenderVision();
    this.syncSceneAtmosphere();
    this.expressionPicker?.close();
    this.closeFloatingSettings?.();
    this.medallionPreviewCost = 0;
    this.syncTurnMedallion?.();
    this.selectionGeneration = (this.selectionGeneration ?? 0) + 1;
    this.selectionRequest = this.selectionAwaiting = null;
    this.renderer.domElement.style.visibility = "hidden";
    this.awaitingResumeFrame = true;
    this.resumeWindow = this.windowControls.suspend();
    this.releaseHudDock?.(); this.releaseHudDock = null;
    this.releasePanelIsolation?.(); this.releasePanelIsolation = null;
    document.body.classList.remove("fvtt3d-open");
    cancelAnimationFrame(this.frame);
    this.cameraKeyboard?.clear();
    this.pauseInteractions?.();
    this.releaseBoardFeedback();
    this.clearTeleportPreview?.();
    this.clearCombatEffects();
    this.moveMode = this.targetMode = false;
    this.inputSettings.open = false;
    void this.nativeTokenHud?.close();
    for (const key of this.meshes.keys()) this.cancelMovement(key);
    return true;
  }

  canResume(snapshot) {
    return this.parked && !this.closed && !this.failed && this.root.isConnected
      && this.key === snapshot?.key
      && this.dimensions?.[0] === snapshot.width && this.dimensions?.[1] === snapshot.depth
      && (this.snapshot.tokens ?? []).length === (snapshot.tokens ?? []).length
      && (this.snapshot.tokens ?? []).every(old => snapshot.tokens?.some(t => t.key === old.key && t.owner === old.owner && t.hidden === old.hidden))
      && this.snapshot?.vision?.mode === snapshot.vision?.mode
      && this.snapshot?.environment?.geometryAllowed === snapshot.environment?.geometryAllowed
      && this.snapshot?.environment?.geometryMasked === snapshot.environment?.geometryMasked
      && this.sceneModelKey === JSON.stringify([snapshot.key, snapshot.environment?.sceneAsset]);
  }

  resume() {
    this.parked = false;
    if (!this.entryGate) {
      this.entryMetrics = {};
      this.entryGate = { board: false };
      this.sceneAwaitingFrame = true;
    }
    this.mapLoading?.show("正在复核场景与可见人物…", 0, 0, 1);
    this.createBoardFeedback();
    this.refreshMovementBudget();
    this.resumeWindow?.(); this.resumeWindow = null;
    this.windowControls.expand();
    this.syncRenderVision();
    this.syncSceneAtmosphere();
    this.releasePanelIsolation = isolatePanel(this.root);
    document.body.classList.add("fvtt3d-open");
    this.bindHudDock();
    this.syncExpressionPickerButtons();
    this.syncTurnMedallion();
    this.resize();
    const now = performance.now();
    this.frameClock.reset(now);
    this.frameCount = 0;
    this.statsStart = now;
    this.frame = requestAnimationFrame(time => this.animate(time));
    this.stage.focus();
  }

  dispose() {
    this.clearTeleportPreview?.();
    this.templatePlacement?.cancel();
    this.closed = true;
    releaseEntryFence(this.entryGate);
    this.sceneAbort?.abort();
    this.clearBackgroundLoading();
    this.disposeRenderingEffects?.();
    this.closeFloatingSettings?.();
    this.expressionPicker?.dispose();
    this.turnMedallion?.dispose();
    this.frameMetrics?.dispose();
    if (this.expressionPickerButton) this.expressionPickerButton.onclick = null;
    if (this.floatingExpressionPickerButton) this.floatingExpressionPickerButton.onclick = null;
    for (const button of this.floatingTools?.querySelectorAll("button") ?? []) button.onclick = null;
    this.releaseBoardFeedback?.();
    void this.nativeTokenHud?.dispose();
    this.combatPortraits?.dispose();
    this.partyRail?.dispose();
    this.sceneShadows?.dispose();
    this.groundContact?.dispose();
    this.sceneAtmosphere?.dispose();
    this.vegetationLod?.dispose(); this.vegetationLod = null;
    this.clearSceneSky?.();
    this.backdrop?.dispose();
    this.sceneOcclusion?.dispose();
    this.releaseSceneModel();
    this.clearDaylightEnvironment();
    if (this.scene) this.scene.environment = null;
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.windowControls?.dispose();
    this.releaseHudDock?.();
    this.tap?.dispose();
    this.rightTap?.dispose();
    this.releaseTargetKey?.();
    this.releasePointerGuard?.();
    this.releasePanelIsolation?.();
    this.cameraKeyboard?.dispose();
    this.controls?.dispose();
    for (const item of this.meshes.values()) { this.disposeTokenPose(item); }
    this.combatEffects?.dispose();
    this.disposeSoundControls?.();this.audio?.dispose();
    if (this.scene) disposeObject(this.scene);
    this.visionMaterials?.dispose();
    this.cityVision?.dispose();
    this.characterPool?.dispose(); this.ktx2Loader?.dispose();
    releaseSharedPmremGenerator(this.renderer);
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.meshes.clear();
    this.root.remove();
    document.body.classList.remove("fvtt3d-open");
  }

  disposeRenderingEffects() {
    this.refraction?.dispose(); this.refraction = null;
    this.releaseRenderVisibility?.(); this.releaseRenderVisibility = null;
    this.withdrawLivingEnvironment();
    this.updateGrassInteraction(0, true);
    this.releaseBoardEnvironment();
    this.backdrop?.setCoastalBackdrop?.(null);
    this.releaseCoastHeightFog?.(); this.releaseCoastHeightFog = null;
    this.ambientMotes?.dispose(); this.ambientMotes = null;
    this.weatherEffects?.dispose(); this.weatherEffects = null;
    this.surfaceFx?.dispose(); this.surfaceFx = null;
    this.cityAtmosphere?.dispose(); this.cityAtmosphere = null;
    this.dynamicIbl?.dispose(); this.dynamicIbl = null;
    this.releaseWallHeightFog?.(); this.releaseWallHeightFog = null;
    this.releaseFloorHeightFog?.(); this.releaseFloorHeightFog = null;
    this.postProcessing?.dispose(); this.postProcessing = null;
    this.heightFog?.dispose(); this.heightFog = null;
    this.nearShadowCascade?.dispose(); this.nearShadowCascade = null;
    this.cameraOcclusionFade?.dispose(); this.cameraOcclusionFade = null;
    this.occlusionFocusKey = null;
  }
}
