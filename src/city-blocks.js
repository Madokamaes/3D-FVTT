import { Frustum, Matrix4, DynamicDrawUsage } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Run after the per-lot light bake has been attached. Only static colour
// receivers share a draw. Keep ships, ground queries, moving parts and the
// separate caster hulls in their original coordinate frames.
export function batchCityBlocks(board) {
  const root=board.children.find(child=>child.userData.orchard);
  if (!root) return;
  const groups=new Map(), batches=[];
  for (const mesh of root.children) {
    const g=mesh.geometry, mat=mesh.material;
    if (!mesh.isMesh || !mesh.visible || mesh.children.length || mesh.isInstancedMesh ||
        !/^City_(Ward|Bastion|Towers|Lanes|Meridian|Divan|Gates|BathGarden|Cistern|Scriptorium|Weavers|Barracks|Marina)/.test(mesh.name) ||
        mesh.name==="City_BastionLand_16" || mesh.userData.sceneShadowReceiver!==false ||
        !mesh.userData.sceneShadowBackdropReceiver || !mat?.isMeshStandardMaterial || mat.transparent ||
        !mesh.matrix.equals(identity) || !g.index || g.groups.length || g.drawRange.count!==Infinity) continue;
    const key=mat.id+":"+Object.keys(g.attributes).sort().join(",");
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(mesh);
  }
  for (const meshes of groups.values()) {
    if (meshes.length<2) continue;
    const geometry=mergeGeometries(meshes.map(m=>m.geometry));
    if (!geometry) continue;
    const parts=[];
    let offset=0;
    for (const mesh of meshes) {
      const g=mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      parts.push({box:g.boundingBox.clone().expandByScalar(.15),start:offset,count:g.index.count,visible:true});
      offset+=g.index.count;
      if (mesh!==meshes[0]) mesh.removeFromParent();
      g.dispose();
    }
    const mesh=meshes[0];
    mesh.geometry=geometry;
    mesh.frustumCulled=false;
    const index=geometry.index.setUsage(DynamicDrawUsage);
    batches.push({mesh,parts,index,original:index.array.slice()});
  }
  const frustum=new Frustum(), clip=new Matrix4(), last=new Matrix4();
  return camera=>{
    if(!camera)return;
    root.updateWorldMatrix(true,false);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
    if (last.equals(clip)) return;
    frustum.setFromProjectionMatrix(last.copy(clip));
    for(const {mesh,parts,index,original} of batches){
      // Only rewrite the suffix whose packing changed on a frustum crossing.
      let first=-1, count=0;
      for(const part of parts){
        const visible=frustum.intersectsBox(part.box);
        if(visible!==part.visible){
          if(first<0) first=count;
          part.visible=visible;
        }
        if(!visible)continue;
        if(first>=0) index.array.set(original.subarray(part.start,part.start+part.count),count);
        count+=part.count;
      }
      if(first<0)continue;
      mesh.visible=count>0;
      mesh.geometry.setDrawRange(0,count);
      if(first<count){
        index.addUpdateRange(first,count-first);
        index.needsUpdate=true;
      }
    }
  };
}

const identity=new Matrix4();
