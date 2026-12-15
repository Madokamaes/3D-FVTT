import { Box3, Sphere, Vector3 } from "three";
import { sha256Bytes } from "./integrity.js";
import prepared from "./data/paragon-grounding.json" with { type: "json" };

// The verified GLB identifies vertices, skin weights and bind matrices. The
// evaluated hierarchy additionally identifies the precise pose and attachments.
// Changed rigs, custom transforms and other models use the sliced exact solver.
export function rigSignature(root) {
  const values = [];
  root.traverse(node => {
    if (node.matrixAutoUpdate) node.updateMatrix();
    values.push(node.children.length, Number(node.visible), Number(node.userData.fvttFitReference === true),
      ...node.matrix.elements, ...(node.morphTargetInfluences ?? []));
  });
  return sha256Bytes(new Uint8Array(new Float64Array(values).buffer));
}

const box = data => data && data[0][0] != null
  ? new Box3(new Vector3().fromArray(data[0]), new Vector3().fromArray(data[1])) : new Box3();

export function groundingKey(root, descriptor) {
  const signature = rigSignature(root);
  const { height, yaw, fitWidth, preciseFit } = descriptor;
  // Preserve previously shipped records for the two original rigs.
  if (height === 1.65 && yaw === 0 && fitWidth === false && preciseFit === true) return signature;
  return JSON.stringify([signature, height, yaw, fitWidth, !!preciseFit]);
}

export function seedParagonGrounding(root, digest, descriptor, cache, fitKey, poseKey) {
  const poses = prepared[digest];
  if (!poses) return;
  const record = poses[groundingKey(root, descriptor)];
  if (!record) return;
  // Seed the same mesh-local bounds Three would compute on the first draw.
  // Only matching, initially visible skins are included. Each clone owns them.
  if (record.spheres) {
    let i = 0;
    root.traverseVisible(node => {
      if (!node.isSkinnedMesh) return;
      const sphere = record.spheres[i++];
      if (sphere) node.boundingSphere = new Sphere(new Vector3().fromArray(sphere), sphere[3]);
    });
  }
  if (cache.has(poseKey)) return;
  cache.set(fitKey, box(record.fit));
  cache.set(poseKey, { bounds: box(record.bounds), bodyBounds: box(record.bodyBounds),
    radius: record.radius, supports: record.supports });
}
