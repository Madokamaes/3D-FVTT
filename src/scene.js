import city from "./data/constantinople-city.json" with {type:"json"};
import { WEAPON_MOTIONS } from "./weapon-motion.js";
import { readSurfaceNavigation } from "./surface-navigation.js";
import { projectSceneAsset } from "./scene-package.js";
import { isHeightBand } from "./elevated-combat.js";
export const MODULE_ID = "fvtt-browser-3d";
export const finite = (value, fallback = 0) => value !== null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : fallback;

const renderLayouts = new WeakMap();
export const renderLayout = environment => renderLayouts.get(environment);

// Copy on change. Earlier snapshots must retain their own door state, and no
// native document references are attached to an exported projection.
function projectDoors(layout, darknessLevel, scene) {
  const { base, entries } = layout;
  let walls = base.walls;
  for (const { index, source } of entries) {
    const state = scene.walls?.get ? scene.walls.get(source.id)?.ds : source.ds;
    const wall = walls[index], open = state === 1, locked = layout.lockAccess && state === 2;
    if (wall.open === open && wall.locked === locked) continue;
    if (walls === base.walls) walls = walls.slice();
    walls[index] = { ...wall, open, locked };
  }
  if (walls !== base.walls) base.walls = walls;
  const result = { ...base, darknessLevel };
  renderLayouts.set(result, { key: layout.key, doors: entries.map(({ index }) => walls[index]) });
  return result;
}

export function projectScene(scene, dimensions, gm, vision, cache, lockAccess) {
  const grid = Math.max(1, finite(scene.grid?.size, 100));
  const rawDarkness = finite(scene.environment?.darknessLevel, 0);
  const darknessLevel = Math.max(0, Math.min(1, rawDarkness));
  // Ground elevation is an explicit display setting, not inferred from flight
  // effects, Levels flags, foreground elevation or whichever token is lowest.
  const baseElevation = finite(scene.flags?.[MODULE_ID]?.groundElevation);
  // Follow the native scene switch: no Token Vision means no 3D fog either.
  // A legacy publicGeometry flag must neither hide an unrestricted map nor
  // bypass native sight when it is enabled. Masked geometry is still separate
  // from complete geometry, confirmed movement paths and spatial effects.
  const unrestricted = scene.tokenVision === false && (!vision || (vision.mode === "off" && vision.ready === true));
  const complete = (gm && vision?.preview !== true) || unrestricted;
  const masked = vision?.mode === "masked" && vision.ready === true;
  const allowed = complete || masked;
  const reusable = cache && cache.scene === scene && !cache.invalid && allowed &&
    vision?.ready === true && !vision.withdrawing && ["masked","full","off"].includes(vision.mode);
  const access = [gm, complete, masked, vision?.preview, lockAccess].join("/");
  if (reusable && cache.layout?.access === access) return projectDoors(cache.layout, darknessLevel, scene);
  if (cache) cache.layout = null;
  const entries = [];
  const warnings = [];
  const sceneAsset = projectSceneAsset(scene, dimensions, allowed);
  // The 0.86 import has identical walls, navigation and coordinates. Resolve
  // only that bundled model after the native geometry and access checks.
  const asset = sceneAsset.asset;
  if (asset?.packageId === "constantinople-city" && asset.revision === "city-rooms-1" &&
      asset.src === "modules/fvtt-browser-3d/assets/constantinople-city-0700/scene.glb" &&
      asset.sha256 === "8977968e7cfed514384828b6b56a6da8ce857f55fc7b905dc763aa8a03297a9d" &&
      asset.cellCm === 152.4 && asset.originCm.join() === "-23164.8,-89001.6,0") {
    asset.sha256 = city.sha256;
  }
  if (sceneAsset.warning) warnings.push(sceneAsset.warning);
  if (!allowed) warnings.push("场景几何未公开或原生视野未就绪");
  if (masked && sceneAsset.asset?.sha256 !== city.sha256) warnings.push("战争迷雾跟随本客户端 FVTT 视野与探索记录");
  const x0 = finite(dimensions.sceneX), y0 = finite(dimensions.sceneY);
  const walls = [];
  const binding = sceneAsset.asset && scene.flags[MODULE_ID].scenePackage;
  const wallsById = binding && new Map(binding.walls.map(wall => [wall.id, wall]));
  if (allowed) for (const wall of scene.walls ?? []) {
    // Native height bands describe geometry already in the aligned GLB. They
    // affect native LOS, never create extra low placeholder walls in 3D.
    if (sceneAsset.asset && isHeightBand(wall, scene)) continue;
    const c = wall.c;
    if (!Array.isArray(c) || c.length !== 4 || !c.every(Number.isFinite)) continue;
    // A secret door looks like an ordinary wall to players.
    const door = gm ? finite(wall.door) : wall.door === 2 ? 0 : finite(wall.door);
    const layout = wall.flags?.[MODULE_ID]?.layout;
    const source = binding && layout?.packageId === binding.id ? wallsById.get(layout.id) : null;
    const bounds = wall.flags?.['wall-height'];
    const bounded = (!source || door !== 0) && Number.isFinite(bounds?.bottom) && Number.isFinite(bounds?.top) && bounds.top > bounds.bottom;
    const distance = Math.max(.001, finite(scene.grid?.distance, 5));
    if (reusable && door) entries.push({ index: walls.length, source: wall });
    walls.push({ id: wall.id, sourceId: source?.id, a: [(c[0] - x0) / grid, (c[1] - y0) / grid],
      b: [(c[2] - x0) / grid, (c[3] - y0) / grid], door, open: door !== 0 && wall.ds === 1,
      ...(lockAccess !== undefined ? { locked: lockAccess && door !== 0 && wall.ds === 2 } : {}),
      ...(bounded ? { bottom: (bounds.bottom - baseElevation) / distance } : {}),
      height: source ? Math.min(100, Math.max(.01, source.heightCm / sceneAsset.asset.cellCm))
        : bounded ? Math.min(100, (bounds.top - bounds.bottom) / distance) : 1.5 });
  }
  if (walls.length) warnings.push(sceneAsset.asset ? "三维场景包 · 门状态由 FVTT 提供" : "墙高为示意值，不参与碰撞或视野计算");
  let surfaceNavigation = null;
  if (complete && scene.flags?.[MODULE_ID]?.surfaceNavigation?.enabled === true) {
    try {
      const nav = readSurfaceNavigation(scene, dimensions, reusable ? cache : undefined);
      if (nav) surfaceNavigation = { version: nav.version ?? 1, columns: nav.columns, rows: nav.rows,
        ...(nav.version === 2 ? {levels:nav.levels,
          ...(nav.stairs?.length?{stairs:nav.stairs}:{}),
          links:[...new Map([...nav.links.values()].map(link=>[link.id,link])).values()]}
          : {heights:nav.heights,...(nav.terrain?{terrain:nav.terrain}:{})}), distance: nav.distance, baseElevation };
    } catch (error) { warnings.push(error.message); }
  }
  const bg = scene.background;
  const transformed = ["rotation", "offsetX", "offsetY"].some(k => finite(bg?.[k]) !== 0)
    || ["scaleX", "scaleY"].some(k => finite(bg?.[k], 1) !== 1);
  if (allowed && transformed) warnings.push("背景含未适配变换，暂不显示地图贴图");
  const base = {
    baseElevation, darknessLevel, units: String(scene.grid?.units ?? ""), distance: Math.max(0.001, finite(scene.grid?.distance, 5)),
    background: allowed && !transformed && !sceneAsset.warning && typeof bg?.src === "string" ? bg.src : null,
    ...(allowed&&sceneAsset.asset?.packageId==='sophia-nave'&&scene.flags?.[MODULE_ID]?.surfaceNavigation?.enabled
      &&scene.flags[MODULE_ID].surfaceNavigation.stairs?.length===2?{hallStairs:true}:{}),
    walls, surfaceNavigation, sceneAsset: sceneAsset.asset, geometryAllowed: complete, geometryMasked: masked, warnings
  };
  if (!reusable) return base;
  cache.layout = { key: {}, access, lockAccess, base, entries };
  return projectDoors(cache.layout, darknessLevel, scene);
}

// Assets are taken from Foundry document fields; keep prototype loading on the
// current origin. No requests to arbitrary third-party hosts or file: paths.
export function localAssetUrl(source, base, extension) {
  if (typeof source !== "string" || !source || source.length > 2048) return null;
  try {
    const root = new URL(base), url = new URL(source, root);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== root.origin || url.username || url.password) return null;
    if (!extension.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}

export const localImageUrl = (source, base) => localAssetUrl(source, base, /\.(png|jpe?g|webp|avif|gif|svg)$/i);
export const localModelUrl = (source, base) => localAssetUrl(source, base, /\.glb$/i);

export function modelDescriptor(value) {
  if (!value || typeof value.src !== "string") return null;
  if (value.sha256 != null && (typeof value.sha256 !== "string" || !/^[a-f\d]{64}$/i.test(value.sha256))) return null;
  return { src: value.src, ...(value.sha256 ? { sha256: value.sha256.toLowerCase() } : {}), height: Math.min(10, Math.max(0.1, finite(value.height, 1.4))),
    yaw: finite(value.yaw), fitWidth: value.fitWidth !== false, showBase: value.showBase !== false,
    ...(value.preciseFit === true ? { preciseFit: true } : {}),
    ...(['greystone','sparrow'].includes(value.weaponRig) ? {weaponRig:value.weaponRig} : {}),
    animation: typeof value.animation === "string" ? value.animation.slice(0, 100) : null,
    clips: Object.fromEntries(["idle", "walk", "melee", "ranged", "cast", "heal", ...WEAPON_MOTIONS].filter(key => typeof value.clips?.[key] === "string")
      .map(key => [key, value.clips[key].slice(0, 100)])) };
}
