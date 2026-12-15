import { Color, Vector3 } from "three";
import { previewHeadVisible } from "./movement-preview.js";
import { nativeTerrainVisible, visionPolicy } from "./vision.js";
import { citySight, hasCityRooms, isRoomDoor } from "./city-rooms.js";
import { isLandmark } from "./landmark-interiors.js";
import { checkLandmarkClosure } from "./landmark-actions.js";

const CLOSED = 0, OPEN = 1, LOCKED = 2, DOOR = 1, SECRET = 2;
const hovering = new WeakMap(), pending = new WeakSet();
const light = new Color(0xae8950);

function shown(object) {
  for (let node = object; node; node = node.parent) if (node.visible === false) return false;
  return true;
}

/** Pass the nearest wall/floor hit as maxDistance. In masked views pass the
 * current snapshot as well, since Raycaster does not run the vision shader.
 * An open door with no drawable leaf can supply a separate pickMesh. */
export function pickDoor(raycaster, doorsMap, { levelClipHeight, maxDistance = Infinity, snapshot, nativeSight } = {}) {
  let result = null;
  const center = new Vector3();
  for (const [wallId, { mesh, pickMesh = mesh, visible, cityThreshold }] of doorsMap ?? []) {
    if (!mesh || !pickMesh || visible === false || !shown(mesh) || !shown(pickMesh)) continue;
    if (cityThreshold) {
      if (!nativeSight || (nativeSight !== true && !nativeSight(...cityThreshold))) continue;
    } else if (snapshot) {
      mesh.getWorldPosition(center);
      if (!previewHeadVisible(snapshot, [center.x, center.z])) continue;
    }
    pickMesh.updateWorldMatrix(true, true);
    for (const hit of raycaster.intersectObject(pickMesh, true)) {
      if (hit.distance > maxDistance || (result && hit.distance >= result.distance)) break;
      if (!shown(hit.object) || (Number.isFinite(levelClipHeight) && hit.point.y > levelClipHeight)) continue;
      if (!hit.object.isMesh || hit.object.userData?.ignoreDoorPicking === true) continue;
      const material = Array.isArray(hit.object.material)
        ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
      if (material?.visible === false && !(pickMesh !== mesh && hit.object === pickMesh && pickMesh.userData.doorHitBox === true)) continue;
      if (cityThreshold) {
        if (nativeSight !== true && !nativeSight(hit.point.x,cityThreshold[1],hit.point.z)) continue;
      } else if (snapshot && !previewHeadVisible(snapshot, [hit.point.x, hit.point.z])) continue;
      result = { wallId, mesh, distance: hit.distance };
      break;
    }
  }
  return result;
}

function currentWall(canvas, id) {
  const walls = canvas?.scene?.walls;
  return walls?.get?.(id) ?? (Array.isArray(walls) ? walls.find(wall => wall.id === id) : null);
}

function doorVisible(context, wall, snapshot, point) {
  const { game, canvas } = context;
  const scene = canvas.scene;
  const key = `${game.world?.id ?? "world"}/${scene.id}`;
  if (snapshot?.key != null && snapshot.key !== key) return false;
  if (snapshot?.vision?.mode === "blocked") return false;
  const policy = visionPolicy(context);
  const masked = policy.mode === "masked" || snapshot?.vision?.mode === "masked";
  if (!masked) return policy.mode === "off" || policy.mode === "full";
  const [x1, y1, x2, y2] = wall.c ?? [];
  if (![x1, y1, x2, y2].every(Number.isFinite)) return false;
  const x = (x1 + x2) / 2, y = (y1 + y2) / 2;
  const grid = snapshot?.coordinateFrame;
  const floor = wall.flags?.["wall-height"]?.bottom;
  const elevation = Number.isFinite(floor) ? floor : grid?.baseElevation ?? scene.flags?.["fvtt-browser-3d"]?.groundElevation ?? 0;
  const asset = snapshot?.environment?.sceneAsset, layout = wall.flags?.["fvtt-browser-3d"]?.layout;
  const room = hasCityRooms(asset) && isRoomDoor(layout?.id);
  const gate = isLandmark(asset) && layout?.packageId === asset.packageId;
  if (grid && ((room && y1 === y2) || (gate && (x1 === x2 || y1 === y2)))) {
    const sight = citySight(snapshot, context);
    if (typeof sight !== "function") return false;
    const level = (elevation - grid.baseElevation) / grid.distance;
    if (point && !sight(Array.isArray(point) ? point[0] : point.x, level, Array.isArray(point) ? point.at(-1) : point.z)) return false;
    return sight((x-grid.sceneX)/grid.size, level, (y-grid.sceneY)/grid.size, x1 === x2 ? "vertical" : true);
  }
  // A visible part of the hit mesh cannot authorize the door on its own.
  if (snapshot?.vision?.mode === "masked" && point
    && !previewHeadVisible(snapshot, Array.isArray(point) ? [point[0], point.at(-1)] : [point.x, point.z])) return false;
  if (typeof canvas.visibility?.testVisibility === "function") {
    return canvas.visibility.initialized === true && nativeTerrainVisible(canvas, { x, y, elevation });
  }
  return !!grid && grid.size > 0
    && previewHeadVisible(snapshot, [(x - grid.sceneX) / grid.size, (y - grid.sceneY) / grid.size]);
}

function inspectDoor(context, wall, { snapshot = context?.snapshot, point, altLock = false } = {}) {
  const { canvas, game } = context ?? {}, user = game?.user, gm = user?.isGM === true;
  if (!user || game.socket?.connected === false || !canvas?.ready || !canvas.scene
    || !wall || currentWall(canvas, wall.id) !== wall
    || (wall.door !== DOOR && !(gm && wall.door === SECRET))) return { ok: false };
  if (!doorVisible(context, wall, snapshot, point)) return { ok: false };
  if (!gm && wall.ds === LOCKED) return { ok: false, message: "这扇门已上锁" };
  if (!gm && game.paused) return { ok: false, message: "游戏暂停时无法开关门" };
  if (![CLOSED, OPEN, LOCKED].includes(wall.ds) || (altLock && (!gm || wall.ds === OPEN))) return { ok: false };
  const ds = altLock ? (wall.ds === LOCKED ? CLOSED : LOCKED) : (wall.ds === OPEN ? CLOSED : OPEN);
  if (typeof wall.update === "function" && wall.canUserModify?.(user, "update", { ds }) === true) {
    return { ok: true, ds, update: () => wall.update({ ds }) };
  }
  // Native ordinary-door interaction can be allowed even for a user who
  // cannot generally edit a Wall document.
  const placeable = canvas.walls?.get?.(wall.id) ?? wall.object;
  const control = placeable?.doorControl;
  if (!altLock && wall.door === DOOR && wall.ds !== LOCKED && control?.isVisible === true
    && typeof control._onMouseDown === "function") {
    return { ok: true, ds, update: () => control._onMouseDown({ stopPropagation() {} }) };
  }
  return { ok: false };
}

/** point, if supplied, is the board hit as [x,z] or a Three.js world point. */
export function canToggleDoor(context, wallDoc, { snapshot, point } = {}) {
  try { return inspectDoor(context, wallDoc, { snapshot, point }).ok; }
  catch { return false; }
}

export async function toggleNativeDoor(context, wallId, { altLock = false } = {}) {
  const wall = currentWall(context?.canvas, wallId);
  if (!wall || pending.has(wall)) return { ok: false };
  try {
    const action = inspectDoor(context, wall, { altLock });
    if (!action.ok) return action;
    if (context.game.user.isGM && wall.ds === OPEN && action.ds === CLOSED) {
      try { checkLandmarkClosure(context.canvas.scene, wall); }
      catch (error) { return { ok: false, message: error.message }; }
    }
    pending.add(wall);
    const result = await action.update();
    return result === false || wall.ds !== action.ds
      ? { ok: false, message: "FVTT 未确认门状态" } : { ok: true, ds: action.ds };
  } catch {
    return { ok: false, message: "FVTT 未能更新门状态" };
  } finally {
    pending.delete(wall);
  }
}

export function setDoorHover(doorsMap, hoveredWallId) {
  const previous = hovering.get(doorsMap);
  const entry = doorsMap.get(hoveredWallId);
  const mesh = entry?.visible !== false && shown(entry?.mesh) ? entry?.mesh : null;
  if (mesh && previous?.mesh === mesh) return;
  if (previous) {
    for (const [material, original] of previous.materials) material.emissive.copy(original);
    if (previous.hitBox) previous.hitBox.material.visible = false;
    hovering.delete(doorsMap);
  }
  if (!mesh) return;
  const materials = new Map();
  mesh.traverseVisible(child => {
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (!material?.emissive?.isColor || materials.has(material)) continue;
      materials.set(material, material.emissive.clone());
      material.emissive.lerp(light, .18);
    }
  });
  const hitBox = entry.open && entry.pickMesh?.userData.doorHitBox && entry.pickMesh;
  if (hitBox) hitBox.material.visible = true;
  hovering.set(doorsMap, { mesh, materials, hitBox });
}
