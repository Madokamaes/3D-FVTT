import { loadCachedMap } from "./map-loading.js";
import {Box3,BufferAttribute,BufferGeometry,Matrix4,Vector3,Group} from 'three';
import { plantCity } from "./city-orchard.js";
import { getGarrison } from './garrison-assets.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {embeddedScene} from './scene-download.js';
const GARRISON_LOD_SPEC = {
  url: new URL("../assets/garrison-tree-indices.bin", import.meta.url),
  sha256: "b4b4224138861ee0a187abbe86da909b1805a037e9b6a15972fa931100ab9a00",
  expectedSize: 651288, limit: 651288
};
const prefetchSignals = new WeakMap();
const FINAL='d4357edd9dd2675cb94bf5c4694bf75e1d781c5ad2ddfdd1f070a7b2254cfdf5';

export function prefetchGarrisonLod(descriptor, signal) {
  if (!getGarrison(descriptor)) return null;
  const pending = loadCachedMap(GARRISON_LOD_SPEC.url, { ...GARRISON_LOD_SPEC, signal });
  if (signal) prefetchSignals.set(pending, signal);
  // Speculation can settle before the board is ready to consume it.
  void pending.catch(() => {});
  return pending;
}

function frame(root){
  root.updateWorldMatrix(true,true);const inverse=new Matrix4().copy(root.matrixWorld).invert(),box=new Box3(),meshes=[];
  root.traverse(o=>{if(!o.isMesh)return;o.geometry.computeBoundingBox();const matrix=new Matrix4().multiplyMatrices(inverse,o.matrixWorld),bounds=o.geometry.boundingBox.clone().applyMatrix4(matrix);box.union(bounds);meshes.push({o,matrix,bounds});});
  const foot=new Box3(),point=new Vector3(),cut=box.min.y+(box.max.y-box.min.y)*.025;
  for(const {o,matrix,bounds} of meshes){if(bounds.min.y>cut)continue;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(matrix);if(point.y<=cut)foot.expandByPoint(point);}}
  const anchor=(foot.isEmpty()?box:foot).getCenter(new Vector3());anchor.y=box.min.y;return {height:box.max.y-box.min.y,anchor};
}
function release(root){const geometries=new Set(),materials=new Set(),textures=new Set();root?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material??[])){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});for(const x of [...textures,...materials,...geometries])x.dispose();}
function setDetail(entry, high) {
  entry.high = high;
  if (entry.parts) {
    for (const part of entry.parts) part.mesh.geometry = high ? part.original : part.low;
    return;
  }
  entry.light.visible = !high;
  for (const child of entry.detailed) child.visible = high;
}
async function garrisonLod(root, signal, prefetched) {
  signal?.throwIfAborted();
  let bytes;
  if (typeof prefetched?.then === "function") {
    try { bytes = await prefetched; }
    catch (error) {
      signal?.throwIfAborted();
      if (error?.name !== "AbortError" && !prefetchSignals.get(prefetched)?.aborted) throw error;
    }
  }
  bytes ??= await loadCachedMap(GARRISON_LOD_SPEC.url, { ...GARRISON_LOD_SPEC, signal });
  signal?.throwIfAborted();
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const indices = new Map();
  // Each offline record describes one shared primitive of the verified board.
  for (let i = 0; i < words.length;) {
    const vertices = words[i++], originalCount = words[i++], count = words[i++];
    if (!count || i + count > words.length) throw Error("远景树木索引无效");
    indices.set(vertices + "/" + originalCount, words.subarray(i, i + count));
    i += count;
  }
  const entries = [], reduced = new Map(), frames = new Map();
  const release = () => {
    for (const entry of entries) setDetail(entry, true);
    for (const low of reduced.values()) low.dispose();
    entries.length = 0;
    reduced.clear();
  };
  try {
    root.traverse(node => {
      const species = /^Library_(pine_tree_01|tree_small_02)(?:\d{3})?$/.exec(node.name)?.[1];
      if (!species) return;
      if (!frames.has(species)) frames.set(species, frame(node));
      const parts = [];
      node.traverse(mesh => {
        if (!mesh.isMesh) return;
        const original = mesh.geometry;
        let low = reduced.get(original);
        if (!low) {
          const index = indices.get(original.attributes.position.count + "/" + original.index?.count);
          if (!index) throw Error("地图树木与远景索引不匹配");
          low = new BufferGeometry();
          for (const [name, attribute] of Object.entries(original.attributes)) low.setAttribute(name, attribute);
          low.setIndex(new BufferAttribute(index, 1));
          low.boundingBox = original.boundingBox;
          low.boundingSphere = original.boundingSphere;
          reduced.set(original, low);
        }
        parts.push({ mesh, original, low });
      });
      entries.push({ node, parts, ...frames.get(species), world: new Vector3() });
    });
    for (const entry of entries) setDetail(entry, false);
    return trackDistance(entries, release, { garrison: true });
  } catch (error) {
    release();
    throw error;
  }
}
export async function prepareVegetationLod(root,descriptor,url,signal,options = {}){
  const site=getGarrison(descriptor);
  if(site?.peninsula && root.userData.orchard){
    let lod;
    try{lod=await garrisonLod(root,signal,options?.prefetched);}
    catch(error){
      signal?.throwIfAborted();
      console.warn("树木精简索引不可用，保留远景和近景树木",error);
    }
    try{return plantCity(root,lod,frame);}
    catch(error){lod?.dispose();throw error;}
  }
  if (site) return garrisonLod(root, signal, options?.prefetched);
  if(descriptor?.sha256!==FINAL||descriptor?.packageId!=='siege-environment-final'||!descriptor.vegetationLod)return null;
  root.traverse(node=>{if(/^(Library_(fern_02|nettle_plant)|flora-)/.test(node.name))node.traverse(o=>{if(o.isMesh)o.userData.sceneShadowReceiver=false;});});
  const sources=[];const entries=[];
  try{
    for(const [key,prefix] of [['pine','Library_pine_tree_01'],['broadleaf','Library_tree_small_02']]){
      const spec=descriptor.vegetationLod[key];if(!spec||!/^[a-zA-Z0-9_-]+\.glb$/.test(spec.file)||!/^[a-f0-9]{64}$/.test(spec.sha256))throw Error('树木层级资源无效');
      const bytes=await loadCachedMap(new URL(spec.file,url),{signal,sha256:spec.sha256,limit:32*1024*1024});
      const embedded=embeddedScene(bytes,MeshoptDecoder,signal);
      let gltf;try{gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(embedded.plugin).parseAsync(embedded.json,'');}finally{embedded.dispose();}
      sources.push(gltf.scene);if(signal.aborted)throw new DOMException('已取消','AbortError');
      const nodes=[];root.traverse(o=>{if(o.name===prefix||new RegExp('^'+prefix+'\\d{3}$').test(o.name))nodes.push(o);});
      if(!nodes.length)throw Error('树木层级与地图不匹配');
      const high=frame(nodes[0]),low=frame(gltf.scene),scale=high.height/low.height;
      if(!Number.isFinite(scale)||scale<=0)throw Error('树木层级边界无效');
      for(const node of nodes){
        const detailed=[...node.children],light=new Group();light.name='Distance vegetation';
        light.scale.setScalar(scale);light.position.copy(high.anchor).addScaledVector(low.anchor,-scale);
        light.add(gltf.scene.clone(true));light.traverse(o=>{if(o.isMesh){o.raycast=()=>{};o.userData.sceneShadowReceiver=false;}});
        // Fine foliage is not a receiver/caster source for the bounded shadow
        // inventory; architecture and native actors retain the existing budget.
        node.traverse(o=>{if(o.isMesh)o.userData.sceneShadowReceiver=false;});
        node.add(light);detailed.forEach(o=>{o.visible=false;});
        entries.push({node,detailed,light,anchor:high.anchor.clone(),height:high.height,world:new Vector3(),high:false,distance:Infinity});
      }
    }
    return trackDistance(entries, () => {
      for (const entry of entries.splice(0)) {
        entry.light.removeFromParent();
        for (const child of entry.detailed) child.visible = true;
      }
      for (const source of sources.splice(0)) release(source);
    });
  }catch(error){
    for(const e of entries){e.light.removeFromParent();e.detailed.forEach(o=>{o.visible=true;});}
    for(const source of sources)release(source);throw error;
  }
}

function trackDistance(entries, dispose, { garrison = false } = {}) {
    let last = -Infinity;
    const scale = new Vector3();
    return {entries, update(camera, now = performance.now()) {
      if (now - last < 100) return;
      last = now;
      for (const entry of entries) {
        entry.node.localToWorld(entry.world.copy(entry.anchor));
        entry.distance = entry.world.distanceTo(camera.position);
        if (garrison) {
          const height = entry.height * entry.node.getWorldScale(scale).y;
          entry.world.y += height * .5;
          entry.world.applyMatrix4(camera.matrixWorldInverse);
          const depth = -entry.world.z;
          const lens = camera.projectionMatrix.elements;
          const scaleToScreen = camera.isOrthographicCamera ? 1 : 1 / Math.max(.01, depth);
          const halfSpan = .5 * height * scaleToScreen;
          const inFrame = depth > -height*.5 && Math.abs(entry.world.x)*scaleToScreen < 1.12/lens[0] + halfSpan
            && Math.abs(entry.world.y)*scaleToScreen < 1.12/lens[5] + halfSpan;
          entry.coverage = inFrame ? halfSpan*lens[5] : 0;
          entry.priority = entry.coverage * (entry.high ? 1.25 : 1);
        }
      }
      entries.sort(garrison ? (a, b) => b.priority - a.priority : (a, b) => a.distance - b.distance);
      let promoted = false;
      for (const [index, entry] of entries.entries()) {
        const high = index < 2 && (garrison
          ? entry.coverage > (entry.high ? .28 : .40)
          : entry.distance < Math.max(4, entry.height * entry.node.getWorldScale(scale).y * (entry.high ? 1.65 : 1.4)));
        if (entry.high && !high) setDetail(entry, false);
        // Stagger first draws of detailed meshes after a gesture or camera jump.
        if (!entry.high && high && !promoted) {
          setDetail(entry, true);
          promoted = true;
        }
      }
    }, dispose };
}
