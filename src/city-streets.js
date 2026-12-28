import { silkRoof } from './city-exteriors.js';
import { blendDetail } from "./distance-coverage.js";
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere, Vector3 } from "three";

const metres = 1.524;
const ignorePicking = () => {};
// Only surface weathering and hand-sized objects can fade away completely.
const accents=/^Kit_(Scar|Stitch|Spolia|Quoin|Sill|Jardin|Rosebriar|Planter|Rainpipe|Lantern)$/;

// Sites are in the city survey frame. Convert metres once at the prototype,
// then compact only the visible transforms when the camera changes streets.
export function placeStreets(frame, library, reductions) {
  const batches = [];
  const matrix = new Matrix4(), scale = new Vector3();
  for (const part of library.children) {
    const { sites, range } = part.userData;
    // Cloth needs a separate vertex deformation. Keep every other atlas
    // site on the shared material, including the hooks and support beams.
    const flexible = part.name === "Kit_Washline" || part.name === "Kit_Valance";
    const mesh = new InstancedMesh(part.geometry, flexible ? part.material.clone() : part.material, sites.length);
    mesh.name = "Street_" + part.name.slice(4);
    mesh.raycast = ignorePicking;
    mesh.userData.sceneShadowReceiver = false;
    mesh.userData.sceneShadowBackdropReceiver = true;
    for (let i = 0; i < sites.length; i++) {
      const [x,y,z,yaw,w,h,d] = sites[i];
      matrix.makeRotationY(yaw).scale(scale.set(w,h,d).multiplyScalar(1/metres));
      mesh.setMatrixAt(i, matrix.setPosition(x,y,z));
    }
    frame.add(mesh);
    const fitted=silkRoof(mesh,part);
    if(fitted){
      // Only the surveyed house has the fitted roof. Other instances keep
      // their shared template, including the low-detail representation.
      mesh.setMatrixAt(fitted.id,matrix.makeScale(0,0,0));
    }
    const entry={mesh,padding:flexible ? .35 : .03,accent:accents.test(part.name)};
    batches.push(entry);
    // The old distances describe how far the fine carving reads. Keep the
    // whole house, including the attached windows and doors, beyond them.
    addDistantTier(batches,entry,reductions?.get(part.name),Math.max(32,range));
  }
  return frameLots(batches);
}

const transitions=new WeakMap();
function transitionMaterial(source){
  if(transitions.has(source))return transitions.get(source);
  const mat=source.clone(),previous=source.onBeforeCompile,key=source.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+"/city-distance";
  mat.onBeforeCompile=(shader,renderer)=>{
    previous.call(mat,shader,renderer);
    blendDetail(shader);
  };
  transitions.set(source,mat);
  return mat;
}

export function addDistantTier(batches,entry,reduced,range){
  const {mesh}=entry,source=mesh.geometry;
  if(reduced?.count!==source.attributes.position.count)return;
  // Some stone prototypes serve several districts. Share vertex buffers,
  // but keep each district's per-instance attribute and index independent.
  if(!source.boundingSphere)source.computeBoundingSphere();
  function drawGeometry(index){
    const g=new BufferGeometry();
    for(const [key,a] of Object.entries(source.attributes))g.setAttribute(key,a);
    g.setIndex(index);
    g.boundingSphere=source.boundingSphere.clone();
    g.setAttribute("detailCoverage",new InstancedBufferAttribute(new Float32Array(mesh.count),1).setUsage(DynamicDrawUsage));
    return g;
  }
  mesh.geometry=drawGeometry(source.index);
  mesh.material=transitionMaterial(mesh.material);
  const far=new InstancedMesh(drawGeometry(new BufferAttribute(reduced.indices,1)),mesh.material,mesh.count);
  far.name=mesh.name;
  far.userData={...mesh.userData};
  far.raycast=mesh.raycast;
  far.instanceMatrix.copyArray(mesh.instanceMatrix.array);
  mesh.parent.add(far);
  entry.tier={range,near:true};
  batches.push({...entry,mesh:far,tier:{range,near:false}});
}

// Static world-space spheres let houses on different shores and individual
// voussoirs share their draws without submitting the far side of the city.
// Keep the original order and tint of every instance, including on re-entry.
export function frameLots(batches) {
  const matrix=new Matrix4(), sphere=new Sphere();
  for (const entry of batches) {
    const {mesh,padding=.03}=entry;
    mesh.updateWorldMatrix(true,false);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor?.setUsage(DynamicDrawUsage);
    entry.source=mesh.instanceMatrix.array.slice();
    entry.colors=mesh.instanceColor?.array.slice();
    entry.slots=Uint32Array.from({length:mesh.count},(_,i)=>i);
    const bounds=entry.bounds=new Float32Array(4*mesh.count);
    if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
      sphere.center.toArray(bounds,4*i);
      bounds[4*i+3]=sphere.radius+padding;
    }
    mesh.frustumCulled=false;
    mesh.count=0;
  }

  const last = new Vector3(Infinity,0,0);
  const frustum = new Frustum(), previousView = new Matrix4();
  let previous;
  return (eye, quality, camera) => {
    if (camera) matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if (previous === quality && (camera ? previousView.equals(matrix) : last.equals(eye))) return;
    if (camera) frustum.setFromProjectionMatrix(previousView.copy(matrix));
    previous = quality;
    last.copy(eye);
    const factor = quality === "economy" ? .54 : quality === "high" ? 1 : .77;
    const lens=Math.max(.86,(camera?.projectionMatrix.elements[5]??2.414)/2.414);
    for (const {mesh,source,range=Infinity,bounds,colors,tier,accent,slots} of batches) {
      const limit = (range * factor) ** 2;
      const reach = (tier?.near ? tier.range*1.38 : accent && tier ? 155 : Infinity)*lens*factor;
      const target = mesh.instanceMatrix;
      const coverage=mesh.geometry.attributes.detailCoverage;
      let count = 0, changed = false, faded=false;
      for (let i = 0; i < source.length; i += 16) {
        const x = bounds[i/4]-eye.x, y = bounds[i/4+1]-eye.y, z = bounds[i/4+2]-eye.z;
        const d2=x*x+y*y+z*z;
        if (d2 > limit || d2 > (reach+bounds[i/4+3])**2) continue;
        if (camera) {
          sphere.center.fromArray(bounds,i/4);
          sphere.radius = bounds[i/4+3];
          if (!frustum.intersectsSphere(sphere)) continue;
        }
        if(tier){
          const distance=Math.max(0,Math.sqrt(d2)-bounds[i/4+3]);
          const d=distance/(lens*factor);
          const t=Math.min(1,Math.max(0,(d/tier.range-.76)/.62));
          const alpha=t*t*(3-2*t);
          const fade=accent?Math.min(1,Math.max(0,(d-83)/72)):0;
          const mask=Math.fround(tier.near?1-alpha:fade*fade*(3-2*fade)-alpha);
          if(!mask)continue;
          if(coverage.array[count]!==mask){coverage.array[count]=mask;faded=true;}
        }
        // Immutable placement: a slot ID identifies both matrix and tint.
        if(slots[count]!==i/16){
          slots[count]=i/16;
          const offset=count*16;
          target.array.set(source.subarray(i,i+16),offset);
          if (colors) mesh.instanceColor.array.set(colors.subarray(i/16*3,i/16*3+3),offset/16*3);
          changed = true;
        }
        count++;
      }
      mesh.visible = count > 0;
      if(faded){
        coverage.clearUpdateRanges();
        coverage.addUpdateRange(0,count);
        coverage.needsUpdate=true;
      }
      if (count === mesh.count && !changed) continue;
      const grew = count > mesh.count;
      mesh.count = count;
      if (!count) continue;
      if (changed || grew) {
        target.clearUpdateRanges();
        target.addUpdateRange(0,count*16);
        target.needsUpdate = true;
      }
      if (colors && changed) mesh.instanceColor.needsUpdate = true;
    }
  };
}
