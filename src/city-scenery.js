import { getGarrison } from "./garrison-assets.js";
import city from "./data/constantinople-city.json" with { type:"json" };

// Only this published, immutable exterior is public. Never pass this rendering
// projection to movement, targeting, token selection, combat, doors or audio.
export function publicCity(snapshot) {
  const asset = snapshot?.environment?.sceneAsset;
  return snapshot?.vision?.ready === true && snapshot.vision.mode === "masked"
    && snapshot.environment?.geometryMasked === true && snapshot.width === 400 && snapshot.depth === 672
    && asset?.sha256 === city.sha256 && getGarrison(asset)?.peninsula === true;
}

const openSky = Object.freeze({ mode: "off", ready: true });
export function sceneryVision(snapshot) {
  return publicCity(snapshot) ? openSky : snapshot?.vision;
}

export function sceneryFrame(snapshot) {
  if (!publicCity(snapshot)) return snapshot;
  const { key, width, depth, environment, tokens } = snapshot;
  return { key, width, depth, vision: openSky, tokens, environment: {
    sceneAsset: environment.sceneAsset, baseElevation: environment.baseElevation,
    darknessLevel: environment.darknessLevel, geometryAllowed: true, geometryMasked: false,
    localLights: []
  } };
}
