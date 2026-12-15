import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from "three";

// Fixed scenery in the reviewed board only. Weld coincident UV seams and
// collapse sub-texel edges. Keep a real surface point in each occupied cell.
function cluster(geometry) {
  const p = geometry.attributes.position, index = geometry.index;
  const bounds = new Box3().setFromBufferAttribute(p);
  const extent = bounds.getSize(new Vector3());
  const scale = 23 / Math.max(extent.x, extent.y, extent.z);
  const cells = new Uint16Array(24 ** 3), ids = new Uint16Array(p.count);
  const vertices = [], triangles = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const key = Math.floor((x-bounds.min.x)*scale) + 24*Math.floor((y-bounds.min.y)*scale)
      + 576*Math.floor((z-bounds.min.z)*scale);
    if (!cells[key]) {
      vertices.push(new Vector3(x,y,z));
      cells[key] = vertices.length;
    }
    ids[i] = cells[key]-1;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = ids[index.getX(i)], b = ids[index.getX(i+1)], c = ids[index.getX(i+2)];
    if (a !== b && a !== c && b !== c) triangles.push(a,b,c);
  }
  return { vertices, triangles };
}

// The batch lives under the board so placement and teardown follow it.
// Source rocks and stumps still receive light and keep the original colour mesh.
export function createGroundShadowBatch(model) {
  const sources = new Set(), shapes = new Map();
  model.traverseVisible(o => {
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry.index &&
        /^(rock_moss_set_01|tree_stump_01)$/.test(o.material?.name)) sources.add(o);
  });
  if (sources.size !== 22) return null;
  const inverse = model.matrixWorld.clone().invert(), transform = new Matrix4(), point = new Vector3();
  const positions = [], indices = [];
  for (const mesh of sources) {
    const g = mesh.geometry;
    if (!shapes.has(g)) shapes.set(g, cluster(g));
    const { vertices, triangles } = shapes.get(g);
    const offset = positions.length / 3;
    transform.multiplyMatrices(inverse,mesh.matrixWorld);
    for (const v of vertices) point.copy(v).applyMatrix4(transform).toArray(positions,positions.length);
    for (const i of triangles) indices.push(offset+i);
  }
  if (!indices.length || indices.length > 180000 || !positions.every(Number.isFinite)) return null;
  const hull = new BufferGeometry();
  hull.setAttribute("position",new Float32BufferAttribute(positions,3));
  hull.setIndex(indices);
  const material = new MeshBasicMaterial({colorWrite:false, depthWrite:false, depthTest:false, fog:false});
  const mesh = new Mesh(hull,material);
  mesh.name = "Rock and stump shadow hulls";
  mesh.raycast = () => {};
  model.add(mesh);
  mesh.updateMatrixWorld(true);
  return { mesh, sources };
}
