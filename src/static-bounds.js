import { Box3, BufferAttribute, Sphere } from "three";

// For the board's tightly packed positions the bounding box already gives
// Three's exact sphere centre. Reuse it and read the same vertex distances
// directly. Custom accessors can decode a different position from the raw
// floats, so keep them on Three's standard attribute/morph path.
export function refreshStaticBounds(geometry) {
  const p = geometry.attributes.position, a = p?.array;
  const standard = BufferAttribute.prototype;
  if (!(a instanceof Float32Array) || p.itemSize !== 3 || p.isInterleavedBufferAttribute ||
      p.getX !== standard.getX || p.getY !== standard.getY || p.getZ !== standard.getZ ||
      p.normalized || !p.count || p.count * 3 !== a.length || geometry.morphAttributes.position) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return;
  }
  const box = geometry.boundingBox ??= new Box3();
  const sphere = geometry.boundingSphere ??= new Sphere();
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  box.min.set(x0, y0, z0);
  box.max.set(x1, y1, z1);
  const center = box.getCenter(sphere.center);
  let r2 = 0;
  for (let i = 0; i < a.length; i += 3) {
    const x = center.x - a[i], y = center.y - a[i + 1], z = center.z - a[i + 2];
    r2 = Math.max(r2, x*x + y*y + z*z);
  }
  sphere.radius = Math.sqrt(r2);
}
