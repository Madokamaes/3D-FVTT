import * as THREE from 'three';

// A volume outline shows geometric extent; Levels decides which targets the
// effect can reach. It is not a mesh of flood-filled space around obstacles.
export function createTemplateVolumeDisplay(volume) {
  if (!volume) return null;
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0xffbc52, transparent: true, opacity: .12,
    depthWrite: false, side: THREE.DoubleSide });
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: .7, depthWrite: false });
  const add = geometry => {
    const mesh = new THREE.Mesh(geometry, material);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 15), lineMaterial);
    group.add(mesh, edges);
    return mesh;
  };
  if (volume.kind === 'sphere') {
    const r = volume.radius;
    const profile = [new THREE.Vector2(0, -r), new THREE.Vector2(r, -r), new THREE.Vector2(r, 0)];
    for (let i = 1; i <= 16; i++) {
      const angle = i * Math.PI / 32;
      profile.push(new THREE.Vector2(r * Math.cos(angle), r * Math.sin(angle)));
    }
    add(new THREE.LatheGeometry(profile, 48));
    const outline = [];
    for (const y of [-r, 0]) for (let i = 0; i < 64; i++) for (const step of [i, i + 1]) {
      const angle = step * Math.PI / 32;
      outline.push(new THREE.Vector3(r * Math.cos(angle), y, r * Math.sin(angle)));
    }
    for (let side = 0; side < 4; side++) {
      const direction = side * Math.PI / 2;
      const point = (radius, y) => new THREE.Vector3(radius * Math.cos(direction), y, radius * Math.sin(direction));
      outline.push(point(r, -r), point(r, 0));
      for (let i = 0; i < 32; i++) for (const step of [i, i + 1]) {
        const angle = step * Math.PI / 64;
        outline.push(point(r * Math.cos(angle), r * Math.sin(angle)));
      }
    }
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(outline), lineMaterial));
  }
  else if (volume.kind === 'cylinder') {
    const geometry = new THREE.CylinderGeometry(volume.radius, volume.radius, volume.height, 32);
    geometry.translate(0, volume.height / 2, 0); add(geometry);
  } else if (volume.kind === 'cone') {
    const profile = [new THREE.Vector2(0, 0)];
    if (volume.coneType === 'flat') {
      profile.push(new THREE.Vector2(volume.length * Math.tan(volume.angle / 2), volume.length), new THREE.Vector2(0, volume.length));
    } else {
      for (let i = 0; i <= 12; i++) {
        const angle = (volume.angle / 2) * (1 - i / 12);
        profile.push(new THREE.Vector2(volume.length * Math.sin(angle), volume.length * Math.cos(angle)));
      }
    }
    // Half a revolution, with its cut face on the origin/ground plane.
    // Lathe X becomes height, Y becomes forward, Z becomes lateral.
    const c = Math.cos(volume.direction), s = Math.sin(volume.direction);
    const geometry = new THREE.LatheGeometry(profile, 32, 0, Math.PI);
    geometry.applyMatrix4(new THREE.Matrix4().set(0, c, s, 0, 1, 0, 0, 0, 0, s, -c, 0, 0, 0, 0, 1));
    add(geometry);
    const ground = new THREE.Shape();
    const contour = [...profile.map(p => [p.y, p.x]), ...profile.slice().reverse().map(p => [p.y, -p.x])];
    contour.forEach(([along, across], i) => i ? ground.lineTo(along, across) : ground.moveTo(along, across));
    ground.closePath();
    const cap = new THREE.ShapeGeometry(ground);
    cap.applyMatrix4(new THREE.Matrix4().set(c, -s, 0, 0, 0, 0, -1, 0, s, c, 0, 0, 0, 0, 0, 1));
    add(cap);
  } else {
    const shape = new THREE.Shape();
    volume.points.forEach(([x, z], i) => {
      const point = [x - volume.origin[0], -(z - volume.origin[2])];
      if (i) shape.lineTo(...point); else shape.moveTo(...point);
    });
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: volume.height, bevelEnabled: false, steps: 1 });
    geometry.rotateX(-Math.PI / 2); add(geometry);
  }
  if (volume.pitch) group.quaternion.setFromAxisAngle(
    new THREE.Vector3(-Math.sin(volume.direction), 0, Math.cos(volume.direction)), volume.pitch);
  group.position.fromArray(volume.origin);
  return group;
}
