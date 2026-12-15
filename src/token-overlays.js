import { BufferGeometry, Float32BufferAttribute, Group, Line, LineDashedMaterial,
  Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three";
import { localImageUrl } from "./scene.js";
import { previewHeadVisible } from "./movement-preview.js";

export function createBoardLabelLayer(stage, className) {
  const doc = stage.ownerDocument, layer = doc.createElement("div");
  layer.className = className;
  stage.append(layer);
  const projected = new Vector3();
  return {
    element: layer,
    viewportSize(width, height) {
      if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) return { width, height };
      const rect = layer.getBoundingClientRect();
      return { width: stage.clientWidth || rect.width, height: stage.clientHeight || rect.height };
    },
    add(className) {
      const label = doc.createElement("div");
      label.className = className;
      label.hidden = true;
      layer.append(label);
      return label;
    },
    project(label, point, camera, width, height, scale = 1) {
      projected.copy(point).project(camera);
      label.hidden = !(width > 0 && height > 0
        && [projected.x, projected.y, projected.z].every(value => Math.abs(value) <= 1));
      if (label.hidden) return;
      const x = (projected.x + 1) * width / 2;
      const y = (1 - projected.y) * height / 2;
      label.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%) scale(${scale.toFixed(3)})`;
    }
  };
}

// Foundry v13 TOKEN_DISPLAY_MODES.
function showsTokenDisplay(mode, { hovered, controlled, owner, gm } = {}) {
  switch (mode) {
    case 10: return controlled === true;
    case 20: return !!hovered && !!(owner || gm);
    case 30: return hovered === true;
    case 40: return !!(owner || gm);
    case 50: return true;
    default: return false;
  }
}

function makeDropLine(scene, visionMaterials) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
  const line = new Line(geometry, new LineDashedMaterial({
    color: 0xe7c680, dashSize: .10, gapSize: .08, transparent: true, opacity: .6, depthWrite: false
  }));
  line.computeLineDistances();
  line.frustumCulled = false;
  const ring = new Mesh(new RingGeometry(.21, .25, 24),
    new MeshBasicMaterial({ color: 0xe7c680, transparent: true, opacity: .42, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  const marker = new Group();
  marker.add(line, ring);
  visionMaterials?.bind(marker, { currentOnly: true });
  scene.add(marker);
  return {
    update(x, y, z, height) {
      marker.position.set(x, y + .015, z);
      const positions = geometry.attributes.position, distances = geometry.attributes.lineDistance;
      positions.setY(1, height); positions.needsUpdate = true;
      distances.setX(1, height); distances.needsUpdate = true;
    },
    dispose() {
      marker.removeFromParent();
      geometry.dispose(); line.material.dispose();
      ring.geometry.dispose(); ring.material.dispose();
    }
  };
}

/** Call update with the current, permission-filtered snapshot after updating
 * token transforms and the camera matrices. Positions and ground heights use
 * Three.js world units (one unit per grid square). */
export function createTokenOverlayManager({ stage, scene, visionMaterials }) {
  const layer = createBoardLabelLayer(stage, "fvtt3d-token-overlays");
  const doc = stage.ownerDocument, entries = new Map(), point = new Vector3(), head = new Vector3();
  let disposed = false, sceneKey = null;
  function remove(key, entry) {
    entry.label.remove();
    entry.drop?.dispose();
    entries.delete(key);
  }
  function clear() {
    for (const [key, entry] of entries) remove(key, entry);
    sceneKey = null;
  }
  function update(snapshot, camera, { hoveredKey, selectedKey, controlledKeys, gm = false,
    levelClipHeight, getWorldPosition, getGroundHeight, maxDistance = 48, viewportWidth, viewportHeight } = {}) {
    if (disposed) return;
    if (sceneKey !== snapshot?.key) clear();
    const vision = snapshot?.vision;
    const masked = vision?.mode === "masked";
    const preview = vision?.preview === true || snapshot?.visionPreview === true || snapshot?.gmVisionPreview === true;
    if (!snapshot?.key || !camera || vision?.ready === false || (preview && !masked)
      || !["full", "off", "masked"].includes(vision?.mode)) { clear(); return; }
    sceneKey = snapshot.key;
    const distance = snapshot.coordinateFrame?.distance ?? snapshot.environment?.distance;
    const units = snapshot.environment?.units ?? "";
    const { width: w, height: h } = layer.viewportSize(viewportWidth, viewportHeight), live = new Set();
    for (const token of snapshot.tokens ?? []) {
      if ((token.hidden && (preview || !(gm || token.owner))) || token.visible === false || token.isVisible === false) continue;
      const position = getWorldPosition?.(token) ?? token.position;
      if (position?.isVector3) point.copy(position);
      else if (Array.isArray(position) && position.length === 3) point.fromArray(position);
      else continue;
      if (![point.x, point.y, point.z].every(Number.isFinite)
        || (Number.isFinite(levelClipHeight) && point.y > levelClipHeight)
        || !previewHeadVisible(snapshot, [point.x, point.z])) continue;
      const cameraDistance = camera.position.distanceTo(point);
      if (cameraDistance > maxDistance) continue;
      const interaction = { hovered: token.key === hoveredKey, owner: token.owner, gm,
        controlled: controlledKeys ? controlledKeys.has(token.key) : token.controlled ?? token.key === selectedKey };
      const nameMode = token.displayNameMode, barMode = token.displayBarsMode;
      const privileged = gm || token.owner === true;
      const name = (privileged || nameMode === 30 || nameMode === 50) && showsTokenDisplay(nameMode, interaction)
        ? token.publicName : null;
      const bar = (privileged || barMode === 30 || barMode === 50) && showsTokenDisplay(barMode, interaction)
        && Number.isFinite(token.bar?.value) && Number.isFinite(token.bar.max) && token.bar.max > 0 ? token.bar : null;
      const statuses = token.statusIcons ?? [];
      const surface = masked ? null : getGroundHeight?.(token, point);
      const ground = Number.isFinite(surface) ? surface : 0;
      const drop = point.y - ground;
      const elevation = Number.isFinite(distance) && distance > 0 && drop > .15
        ? `+${Number((drop * distance).toFixed(2))}${units ? " " + units : ""}` : "";
      if (!name && !bar && !statuses.length && !elevation) continue;
      live.add(token.key);
      let entry = entries.get(token.key);
      if (!entry) {
        entry = { label: layer.add("fvtt3d-token-overlay") };
        entry.label.dataset.key = token.key;
        entries.set(token.key, entry);
      }
      const signature = JSON.stringify([name, bar, statuses, elevation]);
      if (entry.signature !== signature) {
        entry.signature = signature;
        const label = entry.label;
        label.replaceChildren();
        if (name) {
          const text = doc.createElement("div");
          text.className = "fvtt3d-token-name";
          text.textContent = name;
          label.append(text);
        }
        if (bar) {
          const track = doc.createElement("div");
          track.className = "fvtt3d-token-bar";
          const temp = Number.isFinite(bar.temp) && bar.temp > 0 ? bar.temp : 0;
          track.setAttribute("role", "meter");
          track.setAttribute("aria-label", `${bar.value} / ${bar.max}${temp ? ` (+${temp})` : ""}`);
          const denom = Math.max(bar.max, bar.value + temp);
          for (const [value, cls] of [[Math.max(0, bar.value), "fvtt3d-token-bar-hp"], [temp, "fvtt3d-token-bar-temp"]]) {
            if (value <= 0) continue;
            const fill = doc.createElement("span");
            fill.className = cls;
            fill.style.width = `${(value / denom * 100).toFixed(2)}%`;
            track.append(fill);
          }
          label.append(track);
        }
        if (statuses.length) {
          const row = doc.createElement("div");
          row.className = "fvtt3d-token-statuses";
          for (const status of statuses) {
            const src = localImageUrl(status.img, doc.baseURI);
            if (!src) continue;
            const img = doc.createElement("img");
            img.src = src; img.alt = status.name; img.title = status.name; img.referrerPolicy = "no-referrer";
            row.append(img);
          }
          if (row.childElementCount) label.append(row);
        }
        if (elevation) {
          const badge = doc.createElement("span");
          badge.className = "fvtt3d-token-elevation";
          badge.textContent = elevation;
          label.append(badge);
        }
      }
      if (elevation && scene && (!masked || visionMaterials)) {
        entry.drop ??= makeDropLine(scene, visionMaterials);
        entry.drop.update(point.x, ground, point.z, drop);
      } else if (entry.drop) { entry.drop.dispose(); entry.drop = null; }
      head.copy(point);
      head.y += Math.max(.95, (Number(token.width) || 1) * .8);
      layer.project(entry.label, head, camera, w, h, Math.max(.65, 1 - cameraDistance / maxDistance * .35));
    }
    for (const [key, entry] of entries) if (!live.has(key)) remove(key, entry);
  }
  return {
    element: layer.element, update, clear,
    dispose() { if (disposed) return; disposed = true; clear(); layer.element.remove(); }
  };
}
