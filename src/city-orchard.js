import { Frustum, Sphere, Group, MeshDepthMaterial, DoubleSide, NoBlending, RGBADepthPacking, BufferGeometry, BufferAttribute, Float32BufferAttribute, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { meadowStart, meadowEnd } from "./city-verges.js";

// Instance each botanical model once per species and tier. Keep the embedded
// tiers available even when one of the optional close models cannot load.
const mediumCount=56, nearCount=12, groveLimit=76;
const up=new Vector3(0,1,0);
// Keep the original tree nodes available to the shadow hull builder and the
// close-up LOD selector. Only their repeated colour draws are instanced.
function batchGroves(root,lod){
  const groups=new Map(), draws=[];
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  function add(mesh,geometry,entry){
    if(!mesh.visible || !geometry || !mesh.material?.isMeshStandardMaterial || mesh.material.transparent ||
       mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.layers.mask!==1)return;
    const local=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    if(local.determinant()<=0)return;
    const key=geometry.id+"/"+mesh.material.id;
    if(!groups.has(key))groups.set(key,[]);
    if(!geometry.boundingSphere)geometry.computeBoundingSphere();
    const sphere=geometry.boundingSphere.clone().applyMatrix4(local);
    sphere.radius+=.25;
    groups.get(key).push({mesh,geometry,entry,local,sphere});
  }
  for(const node of root.children)
    if(node.isMesh && /^Library_(nettle_plant|fern_02|tree_stump_01|rock_moss_set_01)(?:\d{3})?$/.test(node.name))add(node,node.geometry);
  for(const entry of lod?.entries??[])
    for(const part of entry.parts)add(part.mesh,part.low,entry);
  function draw(sites,geometry){
    const {mesh}=sites[0];
    const batch=new InstancedMesh(geometry,mesh.material,sites.length);
    batch.name="Grove "+mesh.material.name;
    batch.userData.sceneShadowReceiver=false;
    if(mesh.userData.sceneShadowBackdropReceiver)batch.userData.sceneShadowBackdropReceiver=true;
    batch.frustumCulled=false;
    batch.raycast=()=>{};
    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    batch.count=0;
    root.add(batch);
    return {batch,slots:[]};
  }
  for(const sites of groups.values()){
    if(sites.length>1)draws.push({sites,near:draw(sites,sites[0].geometry)});
  }
  root.installGroveIndices=indices=>{
    for(const group of draws){
      const {geometry,material}=group.near.batch;
      const index=indices.get(material.name+"/"+geometry.attributes.position.count);
      if(!index || group.far || index.length>=geometry.index.count)continue;
      const g=new BufferGeometry();
      for(const [name,attr] of Object.entries(geometry.attributes))g.setAttribute(name,attr);
      g.setIndex(new BufferAttribute(index,1));
      group.far=draw(group.sites,g);
    }
  };
  function put({batch,slots},site){
    const i=batch.count++;
    if(slots[i]===site)return;
    slots[i]=site;
    batch.setMatrixAt(i,site.local);
    batch.instanceMatrix.needsUpdate=true;
  }
  const clip=new Matrix4(),frustum=new Frustum(),eye=new Vector3();
  return {
    update(camera){
      if(!camera)return;
      root.worldToLocal(eye.copy(camera.position));
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld));
      const lens=camera.projectionMatrix.elements[5];
      for(const {near,far,sites} of draws){
        near.batch.count=0;
        if(far)far.batch.count=0;
        for(const p of sites){
          const high=p.entry?.high;
          p.mesh.layers.mask=high?1:0;
          if(high || !p.mesh.visible || p.entry?.node.visible===false || !frustum.intersectsSphere(p.sphere))continue;
          // Switch individual plants by projected size with hysteresis.
          // Preserve the normal close tier even through a telephoto lens.
          const limit=p.sphere.radius*lens*(p.distant?16:20);
          p.distant=!!far && !camera.isOrthographicCamera && eye.distanceToSquared(p.sphere.center)>limit*limit;
          put(p.distant?far:near,p);
        }
        near.batch.visible=near.batch.count>0;
        if(far)far.batch.visible=far.batch.count>0;
      }
    },
    dispose(){
      delete root.installGroveIndices;
      for(const {near,far,sites} of draws){
        for(const p of sites)p.mesh.layers.mask=1;
        for(const item of [near,far])if(item){
          item.batch.removeFromParent();
          item.batch.dispose();
        }
        far?.batch.geometry.dispose();
      }
    }
  };
}

function nursery(root, node, frame, capacity, name, geometry, depth=false) {
  const draws=[];
  node.updateWorldMatrix(true,true);
  const inverse=new Matrix4().copy(node.matrixWorld).invert();
  node.traverse(o=>{
    if(!o.isMesh)return;
    const material=depth ? new MeshDepthMaterial({depthPacking:RGBADepthPacking,blending:NoBlending,
      side:DoubleSide,map:o.material.alphaTest ? o.material.map : null,alphaTest:o.material.alphaTest}) : o.material;
    if(depth)material.allowOverride=false;
    const mesh=new InstancedMesh(geometry?.get(o)??o.geometry,material,capacity);
    mesh.name="City orchard "+name+" "+draws.length;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.raycast=()=>{};
    mesh.userData.sceneShadowReceiver=false;
    mesh.userData.sceneShadowBackdropReceiver=true;
    root.add(mesh);
    draws.push({mesh,local:new Matrix4().multiplyMatrices(inverse,o.matrixWorld)});
  });
  const parts=frame(node);
  const transform=new Matrix4(),matrix=new Matrix4(),q=new Quaternion(),v=new Vector3();
  const tilt=new Quaternion(),axis=new Vector3(1,0,0);
  let count=0;
  return {
    clear(){count=0;},
    plant(p,scale=1){
      const k=p.h*scale/parts.height,w=k*p.width;
      q.setFromAxisAngle(up,p.angle);
      if(p.lean)q.multiply(tilt.setFromAxisAngle(axis,p.lean));
      transform.compose(p.base,q,v.set(w,k,w*(p.aspect??1)));
      transform.multiply(matrix.makeTranslation(-parts.anchor.x,-parts.anchor.y,-parts.anchor.z));
      for(const {mesh,local} of draws)mesh.setMatrixAt(count,matrix.multiplyMatrices(transform,local));
      count++;
    },
    flush(){
      for(const {mesh} of draws){
        mesh.count=count;
        if(count)mesh.instanceMatrix.needsUpdate=true;
      }
    },
    dispose(){for(const {mesh} of draws){mesh.removeFromParent();mesh.dispose();if(depth)mesh.material.dispose();}}
  };
}
// The first 12 faces per planting in the reviewed hull are coarse canopy
// shadows. Validate their placement before swapping just those faces for
// alpha-tested branches in the small, cached directional depth pass.
function canopyDepth(root,plants,species,frame) {
  const hull=root.getObjectByName("City_ShadowHull"), g=hull?.geometry;
  const start=36*plants.length;
  if(!g?.index || g.index.count<=start)return;
  const point=new Vector3();
  for(let i=0;i<plants.length;i++){
    const p=plants[i];
    point.fromBufferAttribute(g.attributes.position,g.index.getX(36*i+2)).sub(p.base);
    if(Math.hypot(point.x,point.z,point.y-.96*p.h-.025*1.524)>.01)return;
  }
  const group=new Group(),limit=44;
  group.visible=false;
  root.add(group);
  const depth=species.map((pair,k)=>nursery(group,pair[1],frame,limit,"depth-"+k,null,true));
  const local=new Vector3(),sun=new Vector3(),tmp=new Vector3();
  hull.prepareNearDepth=(center,direction)=>{
    root.worldToLocal(local.copy(center));
    sun.copy(direction).transformDirection(new Matrix4().copy(root.matrixWorld).invert());
    const near=[];
    for(const p of plants){
      tmp.copy(p.base).sub(local);tmp.y+=p.h*.5;
      const along=tmp.dot(sun);
      if(Math.abs(along)>76+p.h)continue;
      const dist=tmp.addScaledVector(sun,-along).length()-p.h*Math.max(.56,p.width*.61);
      if(dist<20)near.push({dist,p});
    }
    for(const batch of depth)batch.clear();
    near.sort((a,b)=>a.dist-b.dist);
    for(let i=0;i<Math.min(limit,near.length);i++)depth[near[i].p.kind].plant(near[i].p);
    for(const batch of depth)batch.flush();
    const {start:before,count}=g.drawRange;
    g.setDrawRange(start,g.index.count-start);
    group.visible=true;
    return ()=>{group.visible=false;g.setDrawRange(before,count);};
  };
  return ()=>{
    delete hull.prepareNearDepth;
    for(const batch of depth)batch.dispose();
    group.removeFromParent();
  };
}

// The first bed supplies the small reusable prototype. Copy just
// its triangles once, including authored UVs, instead of drawing the patch
// containing the entire old field for every tuft.
function groundPatch(source) {
  const {index,attributes}=source.geometry;
  const p=attributes.position,center=new Vector3().fromBufferAttribute(p,index.getX(0));
  const verts=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i);
    if(Math.hypot(p.getX(a)-center.x,p.getZ(a)-center.z)<1.15)
      verts.push(a,index.getX(i+1),index.getX(i+2));
  }
  const node=source.clone(false);
  node.geometry=new BufferGeometry();
  for(const [key,attr] of Object.entries(attributes)){
    const values=new Float32Array(verts.length*attr.itemSize);
    for(let k=0;k<verts.length;k++)for(let j=0;j<attr.itemSize;j++)
      values[k*attr.itemSize+j]=attr.getComponent(verts[k],j);
    node.geometry.setAttribute(key,new Float32BufferAttribute(values,attr.itemSize));
  }
  node.geometry.computeBoundingBox();
  return node;
}
function groundCover(root,frame,beds) {
  const canopy=groundPatch(root.getObjectByName("Verge_laurel") ?? root.getObjectByName("batch-bushleaves"));
  const tuft=groundPatch(root.getObjectByName("Verge_sedge") ?? root.getObjectByName("batch-grasses"));
  const clover=groundPatch(root.getObjectByName("Verge_clover") ?? root.getObjectByName("batch-clover"));
  const rows=[];
  for(const [x,z,w,d,h] of beds)for(let j=0;j<12;j++){
    const a=j*2.39996+x+z, bush=j>=6;
    const u=x-152+.37*w*Math.sin(a),v=z-584+.35*d*Math.cos(a);
    rows.push({kind:bush?1:0,base:new Vector3(u,h-.012,v).multiplyScalar(1.524),
      h:bush ? .82+.33*Math.cos(a):.52+.21*Math.sin(4*a),angle:a,width:1.09});
  }
  let index=0;
  for(const [x,z,data] of root.userData.fieldGrass){
    const bytes=atob(data);
    for(let i=0;i<bytes.length;i+=z<0?40:95){
      const h=(bytes.charCodeAt(i+2)|(bytes.charCodeAt(i+3)<<8))<<16>>16;
      const u=x*8+(bytes.charCodeAt(i)+.5)/32-16,v=z*8+(bytes.charCodeAt(i+1)+.5)/32-28;
      const base=new Vector3(u,h/1024,v).multiplyScalar(1.524),a=index++*2.39996;
      rows.push({kind:index%3?2:3,base,h:index%3 ? .29+.14*Math.cos(a):.078,angle:a,width:1.08});
      // The surveyed courtyard roots already exclude thresholds and lanes.
      // Keep woody plants off the garrison road and inside those same plots.
      if(z<0 && index%9===0)rows.push({kind:1,base,h:.63+.21*Math.sin(a),angle:a,width:1.35});
    }
  }
  const groups=[root.getObjectByName("Library_fern_02"),canopy,tuft,clover].map((node,k)=>
    nursery(root,node,frame,rows.filter(p=>p.kind===k).length,["fern","shrub","sedge","clover"][k]));
  const frustum=new Frustum(),projection=new Matrix4(),sphere=new Sphere(undefined,1.8);
  return {
    update(eye,camera,view){
      if(camera)frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,view));
      for(const batch of groups)batch.clear();
      for(const p of rows){
        if(!eye && p.kind>=2)continue;
        if(eye){
          sphere.center.copy(p.base);
          if(!frustum.intersectsSphere(sphere))continue;
        }
        const d=eye?eye.distanceTo(p.base)/1.524:0;
        if(d>=meadowEnd)continue;
        const t=Math.max(0,(d-meadowStart)/(meadowEnd-meadowStart));
        // Sedge already fades in the grasses shader.
        groups[p.kind].plant(p,p.kind===2?1:1-t*t*(3-2*t));
      }
      for(const batch of groups)batch.flush();
    },
    dispose(){
      for(const batch of groups)batch.dispose();
      for(const o of [canopy,tuft,clover])o.geometry.dispose();
    }
  };
}

// Hillside trees share the detailed botanical tiers with the city. Only
// inspect occupied bins near the lens, never rank the entire landscape.
// Preserve each far instance so replacing a nearby crown is reversible.
function coastGroves(patches,far) {
  const bins=new Map(),candidates=[],selected=new Set();
  const local=new Matrix4();
  const key=(i,j)=>i*2048+j;
  for(const batch of patches)for(let i=0;i<batch.hidden.length;i++){
    const {kind,transforms:a}=batch,j=i*16;
    const x=(a[j+12]-152)*1.524,z=(a[j+14]-584)*1.524,h=a[j+5]*1.524;
    const k=key(Math.floor(x/64),Math.floor(z/64));
    if(!bins.has(k))bins.set(k,[]);
    bins.get(k).push({x,z,h,kind,batch,i});
  }
  const set=(p,show)=>{
    p.batch.hidden[p.i]=+show;
    p.batch.dirty=true;
    if(show)selected.add(p);
    else selected.delete(p);
  };
  function collect(eye,rank){
    candidates.length=0;
    for(let u=-2;u<=2;u++)for(let v=-2;v<=2;v++){
      const row=bins.get(key(u+Math.floor(eye.x/64),v+Math.floor(eye.z/64)));
      if(!row)continue;
      for(const p of row){
        if((p.x-eye.x)**2+(p.z-eye.z)**2>Math.min(122,p.h*15)**2)continue;
        if(!p.base){
          local.fromArray(p.batch.transforms,p.i*16);
          p.base=new Vector3(p.x,local.elements[13]*1.524,p.z);
          p.angle=Math.atan2(local.elements[8],local.elements[10]);
          p.width=Math.hypot(local.elements[8],local.elements[10])/local.elements[5];
          p.level=-2;
        }
        rank(p);
        if(p.priority>.075)candidates.push(p);
      }
    }
    candidates.sort((a,b)=>b.priority-a.priority);
    if(candidates.length>groveLimit)candidates.length=groveLimit;
    let changed=false;
    for(const p of selected)if(!candidates.includes(p)){set(p,false);p.level=-2;changed=true;}
    for(const p of candidates)if(!selected.has(p)){set(p,true);changed=true;}
    return {candidates,changed};
  }
  const scale=new Vector3();
  return {
    collect,
    begin(){for(const mesh of far)mesh.count=0;},
    plant(p){
      const batch=far[p.kind],h=p.h/1.524,w=h*p.width;
      local.makeRotationY(p.angle).scale(scale.set(w,h,w*p.aspect));
      local.setPosition(p.base.x/1.524+152,p.base.y/1.524,p.base.z/1.524+584);
      batch.setMatrixAt(batch.count++,local);
    },
    flush(){
      for(const mesh of far)if(mesh.count){
        const m=mesh.instanceMatrix;
        m.clearUpdateRanges();
        m.addUpdateRange(0,mesh.count*16);
        m.needsUpdate=true;
      }
    },
    clear(){
      for(const p of selected)set(p,false);
      for(const mesh of far)mesh.count=0;
    }
  };
}

export function plantCity(root, lod, frame) {
  const {orchard,gardenBeds}=root.userData;
  if(!orchard?.length)return lod;
  const sources=["Library_pine_tree_01","Library_tree_small_02","Library_fern_02"]
    .map(name=>root.getObjectByName(name));
  if(sources.some(n=>!n))return lod;
  const full=new Map(),reduced=new Map();
  for(const entry of lod?.entries??[])for(const part of entry.parts??[]){
    full.set(part.mesh,part.original);reduced.set(part.mesh,part.low);
  }
  const species=[0,1,2,3].map(k=>[2,1,0].map(lod=>root.getObjectByName(`Botanical_${k}_${lod}`)));
  const imported=species.every(pair=>pair[0] && pair[1]);
  const plants=orchard.map(([x,z,h,r,y,style],i)=>{
    const kind=imported?style:style===1?1:0;
    const wild=imported && (z>618 || y<0 || kind===3 || (x>245 && z>410) || (x<95 && z>258));
    const proportion=imported?[6.2,1.72,2.3,1.89][kind]:kind?4.25:4.95;
    return {base:new Vector3(x-152,y-.025,z-584).multiplyScalar(1.524),
      aspect:wild ? .84+.29*Math.cos(i*4.12):1,
      lean:wild?(kind===3 ? .39:.115)*Math.sin(3.72*i):0,
      width:Math.max(.56,Math.min(wild?1.75:1.34,r/h*proportion*(wild?1.13+.21*Math.sin(i*2.23):1))),angle:i*2.39996,h:h*1.524,kind,level:-1};
  });
  const ranks=[[],[],[]];
  if(imported){
    species.forEach((pair,k)=>pair.forEach((source,i)=>{
      if(!source)return;
      source.visible=false;
      source.traverse(o=>{o.userData.sceneShadowReceiver=false;o.raycast=()=>{};});
      ranks[i][k]=nursery(root,source,frame,[plants.length+groveLimit,mediumCount,nearCount][i],`flora-${k}-${i}`);
    }));
  }else for(let k=0;k<2;k++){
    const type=k?"broadleaf":"pine";
    ranks[0][k]=nursery(root,sources[k],frame,plants.length,type+" far",reduced);
    ranks[1][k]=nursery(root,sources[k],frame,24,type+" medium",reduced);
    ranks[2][k]=nursery(root,sources[k],frame,2,type+" near",full);
  }
  const trees=ranks.flat();
  const releaseDepth=imported && canopyDepth(root,plants,species,frame);
  const cover=groundCover(root,frame,gardenBeds);
  const groveDraws=batchGroves(root,lod);
  const cameraLocal=new Vector3(),camSpace=new Vector3(),view=new Matrix4();
  const queue=[];
  const lastEye=new Vector3(),lastLook=new Quaternion();
  let last=-Infinity,groves,dirty=false;
  if(imported)root.adoptGroves=(patches,far)=>{
    groves?.clear();
    const next=groves=coastGroves(patches,far);
    dirty=true;
    return ()=>{
      if(groves===next){groves.clear();groves=null;dirty=true;}
    };
  };
  const update=(camera,time=performance.now())=>{
    if(camera)lod?.update(camera,time);
    groveDraws.update(camera);
    if(time-last<120 && !dirty && (!camera ||
      (lastEye.distanceToSquared(camera.position)<4 && lastLook.dot(camera.quaternion)>.9991)))return;
    last=time;
    if(camera){
      lastEye.copy(camera.position);lastLook.copy(camera.quaternion);
      root.updateWorldMatrix(true,false);
      view.multiplyMatrices(camera.matrixWorldInverse,root.matrixWorld);
      root.worldToLocal(cameraLocal.copy(camera.position));
    }
    cover.update(camera && cameraLocal,camera,view);
    let changed=dirty;
    dirty=false;
    const rank=p=>{
      p.priority=0;
      if(!camera)return;
      camSpace.copy(p.base);camSpace.y+=p.h*.5;camSpace.applyMatrix4(view);
      const depth=-camSpace.z,r=p.h*.5/1.524,lens=camera.projectionMatrix.elements;
      const margin=r*1.6+3;
      const span=camera.isOrthographicCamera ? 1 : Math.max(0,depth);
      if(depth < -margin || Math.abs(camSpace.x)>span*1.38/lens[0]+margin ||
        Math.abs(camSpace.y)>span*1.38/lens[5]+margin){
        p.priority=-1;
        return;
      }
      p.priority=p.h/Math.max(1,cameraLocal.distanceTo(p.base))*(p.level>0?1.14:1);
    };
    queue.length=0;
    for(const p of plants){rank(p);queue.push(p);}
    if(groves && camera){
      const coast=groves.collect(cameraLocal,rank);
      changed=changed || coast.changed;
      queue.push(...coast.candidates);
    }
    queue.sort((a,b)=>b.priority-a.priority);
    const focalScale=(camera?.projectionMatrix?.elements[5]??2.414)/2.414;
    for(let i=0;i<queue.length;i++){
      const p=queue[i];
      // Hysteresis keeps a few-pixel crown from alternating tiers while
      // orbiting. Height is measured in projected, not absolute, distance.
      const proxy=groves && !p.batch && p.priority*focalScale<(p.level===-3 ? .037 : .027);
      const level=p.priority<0 ? -2 : proxy ? -3 : imported ?
        (ranks[2][p.kind] && i<nearCount && p.priority>(p.level===2 ? .185:.24) ? 2 :
          +(i<mediumCount && p.priority>.070)) : i<2 && p.priority>.62 ? 2 : i<24 && reduced.size && p.priority>.115 ? 1 : 0;
      if(p.level!==level){p.level=level;changed=true;}
    }
    if(changed){
      for(const batch of trees)batch.clear();
      groves?.begin();
      for(const p of queue){
        if(p.level===-3)groves.plant(p);
        else if(p.level>=0)ranks[p.level][p.kind].plant(p);
      }
      groves?.flush();
      for(const batch of trees)batch.flush();
    }
  };
  update(null,-1000);
  return {update,entries:lod?.entries??[],dispose(){
    delete root.adoptGroves;
    groves?.clear();
    groves=null;
    if(releaseDepth)releaseDepth();
    groveDraws.dispose();
    for(const batch of trees)batch.dispose();
    cover.dispose();
    lod?.dispose();
  }};
}
