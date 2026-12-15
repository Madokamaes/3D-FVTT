import {
  Box3, BufferGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry,
  Matrix4, Mesh, MeshBasicMaterial, Vector3
} from "three";

const TREE_NAME = /^Library[ _](pine_tree_01|tree_small_02)(?:\.?\d{3})?$/;
const SMALL_VEGETATION = /^(?:Library[ _](?:fern_02|nettle_plant)|flora-)/;
const PINE_TIERS = [
  // Position across the measured crown height, layer height, radius, center offsets.
  [.23, .46, .84, .05, -.07], [.43, .48, .98, -.06, .05],
  [.65, .44, .76, .10, .04], [.81, .38, .55, 0, -.04]
];
const BROADLEAF_LOBES = [
  // Centers and radii relative to the measured crown half extents.
  [0, .03, -.10, .69, .82, .67], [-.42, -.18, -.18, .55, .58, .55],
  [.39, .06, .11, .52, .67, .54], [-.14, .16, .46, .56, .66, .50],
  [.13, .42, -.31, .48, .55, .47]
];
const TRUNK = new CylinderGeometry(.34, 1, 1, 6);
const PINE_TIER = new CylinderGeometry(.17, 1, 1, 8);
const BROADLEAF_LOBE = new IcosahedronGeometry(1, 1);

export const TREE_SHADOW_TRIANGLE_LIMIT = 8192;

function measuredTree(tree) {
  const total = new Box3(), foliage = new Box3(), woody = new Box3();
  const treeInverse = new Matrix4().copy(tree.matrixWorld).invert();
  const trunkParts = [];
  tree.traverseVisible(node => {
    const geometry = node.isMesh && node.geometry;
    if (!geometry?.boundingBox) return; // GLTFLoader supplies accessor bounds.
    const local = new Matrix4().multiplyMatrices(treeInverse, node.matrixWorld);
    const box = geometry.boundingBox.clone().applyMatrix4(local);
    if (box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) return;
    total.union(box);
    const materials = [].concat(node.material ?? []).map(material => material.name ?? "").join(" ");
    if (/leaves|twig|needle|canopy/i.test(materials)) foliage.union(box);
    if (/trunk/i.test(materials)) {
      woody.union(box);
      trunkParts.push([geometry.attributes.position, geometry.boundingBox, local]);
    }
  });
  if (total.isEmpty()) return null;
  const height = total.max.y - total.min.y;
  if (height <= 0) return null;
  if (foliage.isEmpty()) {
    foliage.copy(total);
    foliage.min.y += height * .3;
  }
  const crownSize = foliage.getSize(new Vector3());
  if ([crownSize.x, crownSize.y, crownSize.z].some(size => size <= 0)) return null;

  // A trunk's full box can lean into the canopy. Sample only the lowest
  // portion for the shadow's ground contact, with a fixed bound per primitive.
  const foot = new Box3(), point = new Vector3(), floor = total.min.y + height * .10;
  for (const [attribute, bounds, local] of trunkParts) {
    if (!attribute) continue;
    const stride = Math.max(1, Math.ceil(attribute.count / 768));
    for (let index = 0; index < attribute.count; index += stride) {
      point.fromBufferAttribute(attribute, index);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z) || !bounds.containsPoint(point)) continue;
      point.applyMatrix4(local);
      if (point.y <= floor) foot.expandByPoint(point);
    }
  }
  const base = (foot.isEmpty() ? (woody.isEmpty() ? total : woody) : foot).getCenter(new Vector3());
  const trunkSize = woody.isEmpty() ? crownSize.clone().multiplyScalar(.2) : woody.getSize(new Vector3());
  return { foliage, crownSize, trunkSize, base, bottom: total.min.y - height * .01 };
}

export function createTreeShadowBatch(model, scene, enabled) {
  const excluded = new WeakSet(), trees = [];
  model.traverse(node => {
    const match = TREE_NAME.exec(node.name);
    if (match) trees.push({ node, pine: match[1] === "pine_tree_01" });
    if (match || SMALL_VEGETATION.test(node.name)) node.traverse(child => excluded.add(child));
  });
  const pineCount = trees.filter(tree => tree.pine).length;
  if (!enabled || !scene || pineCount !== 24 || trees.length !== 32) return { excluded, mesh: null };

  model.updateWorldMatrix(true, true);
  const sceneInverse = new Matrix4().copy(scene.matrixWorld).invert();
  const transform = new Matrix4(), point = new Vector3();
  const positions = [], indices = [];
  function append(geometry, x, y, z, sx, sy, sz, phase, leanX = 0, leanZ = 0) {
    const attribute = geometry.attributes.position;
    const first = positions.length / 3;
    const cos = Math.cos(phase), sin = Math.sin(phase);
    for (let index = 0; index < attribute.count; index++) {
      point.fromBufferAttribute(attribute, index);
      const jitter = .93 + .07 * Math.sin(phase + point.x * 5 + point.y * 3 + point.z * 7);
      const tx = x + sx * jitter * (point.x * cos - point.z * sin) + (point.y + .5) * leanX;
      const tz = z + sz * jitter * (point.x * sin + point.z * cos) + (point.y + .5) * leanZ;
      point.set(tx, y + sy * point.y, tz).applyMatrix4(transform);
      positions.push(point.x, point.y, point.z);
    }
    const index = geometry.index;
    const count = index?.count ?? attribute.count;
    for (let entry = 0; entry < count; entry++) indices.push(first + (index ? index.getX(entry) : entry));
  }

  for (const [index, { node, pine }] of trees.entries()) {
    const tree = measuredTree(node);
    if (!tree) return { excluded, mesh: null };
    const { foliage, crownSize, trunkSize, base, bottom } = tree;
    const center = foliage.getCenter(new Vector3()), half = crownSize.clone().multiplyScalar(.5);
    const phase = index * 2.39996; // Golden-angle variation, stable across frames.
    transform.multiplyMatrices(sceneInverse, node.matrixWorld);
    const trunkTop = foliage.min.y + crownSize.y * (pine ? .82 : .61);
    append(TRUNK, base.x, (bottom + trunkTop) / 2, base.z,
      Math.max(.03, Math.min(trunkSize.x * .38, half.x * .32)), trunkTop - bottom,
      Math.max(.03, Math.min(trunkSize.z * .38, half.z * .32)), phase,
      (center.x - base.x) * .55, (center.z - base.z) * .55);

    if (pine) {
      for (const [layer, [vertical, height, radius, offsetX, offsetZ]] of PINE_TIERS.entries()) {
        append(PINE_TIER, center.x + half.x * offsetX, foliage.min.y + crownSize.y * vertical,
          center.z + half.z * offsetZ, half.x * radius, crownSize.y * height, half.z * radius, phase + layer * .8);
      }
    } else {
      for (const [layer, [x, y, z, sx, sy, sz]] of BROADLEAF_LOBES.entries()) {
        append(BROADLEAF_LOBE, center.x + half.x * x, center.y + half.y * y, center.z + half.z * z,
          half.x * sx, half.y * sy, half.z * sz, phase + layer * .6);
      }
    }
  }

  if (indices.length / 3 > TREE_SHADOW_TRIANGLE_LIMIT || !positions.every(Number.isFinite)) return { excluded, mesh: null };
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  // The shadow pass checks the main camera's layer mask and material.visible.
  // Keep both enabled. Three's separate depth material still writes shadows;
  // the ordinary material writes neither color nor depth into the main view.
  const material = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, fog: false });
  material.allowOverride = false; // Only the native sunlight shadow pass may draw this solid hull.
  const mesh = new Mesh(geometry, material);
  mesh.name = "Siege tree shadow proxies";
  mesh.raycast = () => {};
  return { excluded, mesh };
}
