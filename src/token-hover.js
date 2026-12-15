import { Mesh, MeshBasicMaterial, TorusGeometry } from "three";

/** A separate, reusable ring follows the rendered token group. Selection,
 * targeting and initiative rings retain their own native state. */
export function createTokenHoverController({ visionMaterials } = {}) {
  let tokenKey = null, ring = null, disposed = false;
  function clear() {
    tokenKey = null;
    ring?.removeFromParent();
  }
  return {
    get tokenKey() { return tokenKey; },
    setHovered(key, item, { visible = true, selected = item?.selection?.visible === true } = {}) {
      const group = item?.group;
      if (disposed || !key || !group?.parent || group.visible === false || !visible) { clear(); return; }
      tokenKey = key;
      if (selected) { ring?.removeFromParent(); return; }
      if (!ring) {
        ring = new Mesh(new TorusGeometry(.63, .035, 6, 32),
          new MeshBasicMaterial({ color: 0xf4d08c, opacity: .9, transparent: true, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        visionMaterials?.bind(ring, { currentOnly: true });
      }
      ring.position.copy(group.position);
      ring.position.y += .09;
      ring.scale.set(group.scale.x, group.scale.z, 1);
      if (ring.parent !== group.parent) group.parent.add(ring);
    },
    clear,
    dispose() {
      if (disposed) return;
      disposed = true;
      clear();
      ring?.geometry.dispose();
      ring?.material.dispose();
      ring = null;
    }
  };
}

const format = (value, units) => `${Number(value.toFixed(2))} ${units}`.trim();
const visible = token => !!token?.key && token.hidden !== true && token.visible !== false
  && token.isVisible !== false && Array.isArray(token.position) && token.position.length === 3
  && token.position.every(Number.isFinite);

/** Use only the already-visible token projections. The optional callback is
 * a grid distance measurement between two scene points. */
export function computeHoverRangeHint({ actorToken, hoveredToken, coordinateFrame, measureDistance, masked = false } = {}) {
  if (!visible(actorToken) || !visible(hoveredToken) || actorToken.key === hoveredToken.key) return null;
  const { sceneX, sceneY, size, distance, baseElevation = 0, units = "" } = coordinateFrame ?? {};
  if (!Number.isFinite(distance) || distance <= 0) return null;
  const [x1, y1, z1] = actorToken.position, [x2, y2, z2] = hoveredToken.position;
  const rise = (y2 - y1) * distance;
  let length = Math.hypot((x2 - x1) * distance, rise, (z2 - z1) * distance);
  if (!masked && measureDistance && [sceneX, sceneY, size, baseElevation].every(Number.isFinite) && size > 0) {
    const point = ([x, y, z]) => ({ x: sceneX + x * size, y: sceneY + z * size, elevation: baseElevation + y * distance });
    try {
      const measured = measureDistance(point(actorToken.position), point(hoveredToken.position));
      if (Number.isFinite(measured) && measured >= 0) length = measured;
    } catch { /* Use the direct distance when grid measurement is unavailable. */ }
  }
  const name = hoveredToken.publicName || (hoveredToken.owner === true ? hoveredToken.name : null) || "可见棋子";
  return `距 ${name} ${format(length, units)}${Math.abs(rise) >= .005 ? `（高差 ${rise > 0 ? "+" : ""}${format(rise, units)}）` : ""}`;
}
