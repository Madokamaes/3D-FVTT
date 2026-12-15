import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Line, LineSegments, LineBasicMaterial, LineDashedMaterial,
  Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three";
import { previewHeadVisible } from "./movement-preview.js";
import { createBoardLabelLayer } from "./token-overlays.js";

const colors = { normal: 0x6fd08c, double: 0xf0be54, triple: 0xe25b4f };
const colorFor = tier => Object.hasOwn(colors, tier) ? colors[tier] : 0x74d9ef;
const validDistance = value => Number.isFinite(value) && value >= 0;
const formatDistance = (value, units) => `${Number(value.toFixed(2))} ${units ?? ""}`.trim();
function worldVector(point) {
  const coords = point?.isVector3 ? [point.x, point.y, point.z] : point;
  return Array.isArray(coords) && coords.length === 3 && coords.every(Number.isFinite)
    ? new Vector3(...coords) : null;
}

function makeLine(parent, color, dashed = false) {
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(6), 3);
  geometry.setAttribute("position", positions);
  const style = { color, transparent: true, opacity: .85, depthWrite: false };
  const material = dashed ? new LineDashedMaterial({ ...style, dashSize: .14, gapSize: .1 }) : new LineBasicMaterial(style);
  // Three's dashed shader omits the dithering hook used by VisionMaterials.
  if (dashed) material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <premultiplied_alpha_fragment>",
      "#include <premultiplied_alpha_fragment>\n#include <dithering_fragment>");
  };
  const node = new Line(geometry, material);
  node.frustumCulled = false;
  if (dashed) node.computeLineDistances();
  parent.add(node);
  return {
    node,
    set(from, to) {
      positions.setXYZ(0, from.x, from.y + .035, from.z);
      positions.setXYZ(1, to.x, to.y + .035, to.z);
      positions.needsUpdate = true;
      if (dashed) {
        const distances = geometry.attributes.lineDistance;
        distances.setX(1, from.distanceTo(to)); distances.needsUpdate = true;
      }
    }
  };
}

// A single growable draw call for all bends and speed bands during a drag.
function makePreviewPath(parent) {
  const line = new LineSegments(new BufferGeometry(), new LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: .92, depthWrite: false
  }));
  line.frustumCulled = false;
  line.visible = false;
  parent.add(line);
  let capacity = 0;
  const color = new Color();
  return { line, set(segments) {
    const count = segments?.length ?? 0;
    if (!count) return;
    if (count > capacity) {
      capacity = Math.max(8, 2 ** Math.ceil(Math.log2(count)));
      line.geometry.dispose();
      line.geometry = new BufferGeometry();
      for (const attr of ["position","color"]) line.geometry.setAttribute(attr,
        new BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(DynamicDrawUsage));
    }
    const { position, color: tint } = line.geometry.attributes;
    let i = 0;
    for (const {from, to, tier} of segments) {
      color.setHex(colorFor(tier));
      position.setXYZ(i, from[0], from[1] + .035, from[2]);
      tint.setXYZ(i++, color.r, color.g, color.b);
      position.setXYZ(i, to[0], to[1] + .035, to[2]);
      tint.setXYZ(i++, color.r, color.g, color.b);
    }
    position.needsUpdate = tint.needsUpdate = true;
    line.geometry.setDrawRange(0, i);
  } };
}

function makeRing(parent, color) {
  const ring = new Mesh(new RingGeometry(.34, .42, 32),
    new MeshBasicMaterial({ color, opacity: .42, transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  parent.add(ring);
  return ring;
}

function routeLines(group, segments) {
  const batches = new Map();
  for (const segment of segments) {
    const color = colorFor(segment.tier);
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color).push(segment);
  }
  return [...batches].map(([color, segments]) => {
    const geometry = new BufferGeometry();
    const positions = new BufferAttribute(new Float32Array(segments.length * 6), 3);
    geometry.setAttribute("position", positions);
    const line = new LineSegments(geometry, new LineBasicMaterial({
      color, transparent: true, opacity: .85, depthWrite: false
    }));
    line.frustumCulled = false;
    group.add(line);
    return { geometry, positions, segments };
  });
}

function drawRoute(batches, point) {
  for (const { geometry, positions, segments } of batches) {
    let index = 0;
    for (const segment of segments) {
      const { from, to, progress } = segment;
      if (progress >= 1) continue;
      point.copy(from).lerp(to, progress);
      positions.setXYZ(index++, point.x, point.y + .035, point.z);
      positions.setXYZ(index++, to.x, to.y + .035, to.z);
    }
    positions.needsUpdate = true;
    geometry.setDrawRange(0, index);
  }
}

function release(group, label) {
  group.removeFromParent();
  group.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
  label.remove();
}

/** Read-only presentation. Route segments have { fromWorld, toWorld, tier,
 * distance? }; distance is the segment length in scene units when supplied.
 * The caller owns permission, path evaluation and all native movement. */
export function createMovementHud({ stage, scene, visionMaterials }) {
  const layer = createBoardLabelLayer(stage, "fvtt3d-movement-hud");
  const badge = layer.add("fvtt3d-movement-budget");
  let route = null, drag = null, ruler = null, disposed = false, sceneKey, visionMode;
  const head = new Vector3();
  function makeVisual(className) {
    const group = new Group(), label = layer.add(className);
    group.visible = false;
    scene.add(group);
    return { group, label };
  }
  function clearActiveRoute() {
    if (route) release(route.group, route.label);
    route = null;
  }
  function clearDragPreview() {
    if (drag) release(drag.group, drag.label);
    drag = null;
  }
  function clearRuler() {
    if (ruler) release(ruler.group, ruler.label);
    ruler = null;
  }
  function clear() {
    clearActiveRoute(); clearDragPreview(); clearRuler();
    badge.hidden = true; badge.textContent = "";
  }
  function describeRoute() {
    const { remaining, remainingMovement, units, autoStopped, warning, label } = route;
    const parts = [`余程 ${formatDistance(remaining, units)}`];
    if (validDistance(remainingMovement)) parts.push(`移动力 ${formatDistance(remainingMovement, units)}`);
    if (autoStopped) parts.push("已自动截停");
    if (typeof warning === "string" && warning) parts.push(warning);
    const text = parts.join(" · ");
    if (label.textContent !== text) label.textContent = text;
  }
  function setActiveRoute(info) {
    clearActiveRoute();
    if (disposed || (info?.masked && !(info.local && visionMaterials)) || !Array.isArray(info?.segments) || !info.segments.length || info.segments.length > 4096) return;
    const segments = [];
    for (const segment of info.segments) {
      const from = worldVector(segment?.fromWorld), to = worldVector(segment?.toWorld);
      if (!from || !to) return;
      const length = from.distanceTo(to);
      if (length > 0) segments.push({ from, to, length, tier: segment.tier, distance: segment.distance, progress: 0 });
    }
    if (!segments.length) return;
    const measured = segments.every(segment => validDistance(segment.distance) && segment.distance > 0);
    const weight = segments.reduce((n, segment) => n + (measured ? segment.distance : segment.length), 0);
    const total = validDistance(info.totalDistance) ? info.totalDistance : weight;
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(weight)) return;
    const travelDistance = validDistance(info.travelDistance) ? Math.min(info.travelDistance, total) : total;
    route = { ...makeVisual("fvtt3d-route-distance"), segments, localMasked: info.local === true && info.masked === true && !!visionMaterials, travelDistance, remaining: travelDistance,
      remainingMovement: info.remainingMovement, units: info.units, autoStopped: info.autoStopped,
      warning: info.warning, to: segments.at(-1).to, from: segments[0].from };
    let cumulative = 0;
    for (const segment of segments) {
      segment.start = cumulative;
      cumulative += (measured ? segment.distance : segment.length) / weight * total;
      segment.end = cumulative;
    }
    route.batches = routeLines(route.group, segments);
    drawRoute(route.batches, head);
    const ring = makeRing(route.group, colorFor(segments.at(-1).tier));
    ring.position.copy(route.to).y += .04;
    visionMaterials?.bind(route.group, { currentOnly: true });
    describeRoute();
  }
  function updateProgress(currentWorldPos, remainingDistance) {
    if (!route || !validDistance(remainingDistance) || remainingDistance > route.remaining) return;
    if (remainingDistance === 0) { clearActiveRoute(); return; }
    route.remaining = Math.min(route.remaining, remainingDistance);
    const travelled = route.travelDistance - route.remaining;
    const point = worldVector(currentWorldPos);
    let current = true, changed = false;
    for (const segment of route.segments) {
      let progress = segment.progress;
      if (travelled >= segment.end) progress = 1;
      else if (current) {
        const delta = head.copy(segment.to).sub(segment.from);
        const along = point ? point.sub(segment.from).dot(delta) / delta.lengthSq()
          : (travelled - segment.start) / (segment.end - segment.start);
        progress = Math.max(progress, Math.min(1, along));
        current = false;
      }
      if (progress !== segment.progress) { segment.progress = progress; changed = true; }
    }
    if (changed) drawRoute(route.batches, head);
    describeRoute();
  }
  function setBudgetBadge(budget) {
    const { owner, gm, speed, remaining, tier, units } = budget ?? {};
    const visible = !disposed && (owner === true || gm === true) && validDistance(speed)
      && speed > 0 && validDistance(remaining);
    badge.hidden = !visible;
    badge.textContent = visible ? `移动力 ${Number(remaining.toFixed(2))} / ${formatDistance(speed, units)}` : "";
    if (visible) badge.style.borderColor = "#" + colorFor(tier).toString(16).padStart(6, "0");
  }
  function setDragPreview(info) {
    const from = worldVector(info?.fromWorld), to = worldVector(info?.toWorld);
    if (disposed || !from || !to || !validDistance(info.distance)) { clearDragPreview(); return; }
    const color = info.valid === false ? colors.triple : colorFor(info.tier);
    if (!drag) {
      drag = makeVisual("fvtt3d-drag-distance");
      drag.line = makeLine(drag.group, color, true);
      drag.path = makePreviewPath(drag.group);
      drag.stop = makeRing(drag.group, colors.double);
      drag.stop.material.opacity = .92;
      drag.stop.visible = false;
      drag.ring = makeRing(drag.group, color);
      visionMaterials?.bind(drag.group, { currentOnly: true });
    }
    const segments = info.segments?.length && info.segments.every(({from,to}) =>
      from?.length === 3 && to?.length === 3 && from.every(Number.isFinite) && to.every(Number.isFinite))
      ? info.segments : null;
    const stop = worldVector(info.stop);
    Object.assign(drag, { from, to, units: info.units, color, hasPath: !!segments, hasStop: !!stop,
      highest: segments?.reduce((y,s) => Math.max(y, s.from[1], s.to[1]), -Infinity) });
    drag.path.set(segments);
    if (stop) drag.stop.position.copy(stop).y += .06;
    drag.ring.position.copy(to).y += .04;
    drag.line.set(from, to);
    const parts = [formatDistance(info.distance, info.units)];
    if (info.pending) parts.push("计算路线中…");
    else if (info.valid === false) parts.push("无法到达");
    else if (info.estimate) parts.push("直线估计");
    else {
      if (validDistance(info.cost) && Math.abs(info.cost-info.distance) > .01) parts.push("消耗 " + formatDistance(info.cost));
      if (validDistance(info.remaining)) parts.push("剩余 " + formatDistance(info.remaining));
      if (info.clamped) parts.push("将在金圈截停 · Shift 超限移动");
      else if (info.truncated) parts.push("仅可到达金圈");
      else if (info.overLimit) parts.push("超出移动速度");
    }
    drag.text = parts.join(" · ");
  }
  function setRuler(info) {
    const from = worldVector(info?.fromWorld), to = worldVector(info?.toWorld);
    if (disposed || !from || !to || !validDistance(info.distance)) { clearRuler(); return; }
    if (!ruler) {
      ruler = makeVisual("fvtt3d-ruler-distance");
      ruler.line = makeLine(ruler.group, 0xead19d, true);
      visionMaterials?.bind(ruler.group, { currentOnly: true });
    }
    Object.assign(ruler, { from, to, units: info.units, masked: info.masked === true });
    ruler.line.set(from, to);
    const value = formatDistance(info.distance, info.units), rise = info.elevationDelta;
    ruler.text = ruler.masked ? `≈ ${value} · 直线估计`
      : `${value}${Number.isFinite(rise) && rise !== 0 ? `（高差 ${rise > 0 ? "+" : ""}${formatDistance(rise, info.units)}）` : ""}`;
  }
  function update(camera, { snapshot, levelClipHeight, viewportWidth, viewportHeight } = {}) {
    if (disposed) return;
    if (snapshot && ((sceneKey !== undefined && sceneKey !== snapshot.key)
      || !snapshot.key || !["full", "off", "masked"].includes(snapshot.vision?.mode))) clear();
    if (snapshot) {
      if (visionMode && visionMode !== snapshot.vision?.mode) { clearDragPreview(); clearRuler(); }
      sceneKey = snapshot.key;
      visionMode = snapshot.vision?.mode;
    }
    const masked = visionMode === "masked";
    if (masked && !route?.localMasked) clearActiveRoute();
    if (!route && !drag && !ruler) return;
    if (drag) {
      const color = masked ? colorFor(null) : drag.color;
      drag.path.line.visible = !masked && drag.hasPath;
      drag.line.node.visible = !drag.path.line.visible;
      drag.stop.visible = !masked && drag.hasStop;
      drag.ring.material.color.setHex(color);
      drag.line.node.material.color.setHex(color);
    }
    const { width: w, height: h } = layer.viewportSize(viewportWidth, viewportHeight);
    for (const visual of [route, drag, ruler]) {
      if (!visual) continue;
      const clipped = Number.isFinite(levelClipHeight)
        && (visual.from.y > levelClipHeight || visual.to.y > levelClipHeight || visual.highest > levelClipHeight);
      visual.group.visible = !!camera && !clipped && (!masked || !!snapshot && !!visionMaterials)
        && (!visual.masked || masked && !!visionMaterials);
      if (!visual.group.visible || (masked && !previewHeadVisible(snapshot, [visual.to.x, visual.to.z]))) {
        visual.label.hidden = true;
        if (masked) visual.label.textContent = "";
        continue;
      }
      if (visual === route) describeRoute();
      else {
        const unit = snapshot?.coordinateFrame?.distance ?? snapshot?.environment?.distance;
        const direct = masked && Number.isFinite(unit) && unit > 0;
        const text = direct ? `≈ ${formatDistance(visual.from.distanceTo(visual.to) * unit, visual.units)} · 直线估计`
          : masked && !visual.masked ? "" : visual.text;
        if (visual.label.textContent !== text) visual.label.textContent = text;
        if (!text) { visual.label.hidden = true; continue; }
      }
      head.copy(visual.to).y += .2;
      layer.project(visual.label, head, camera, w, h);
    }
  }
  return {
    element: layer.element, setActiveRoute, updateProgress, clearActiveRoute, setBudgetBadge,
    setDragPreview, clearDragPreview, setRuler, clearRuler, update, clear,
    dispose() { if (disposed) return; disposed = true; clear(); layer.element.remove(); }
  };
}
