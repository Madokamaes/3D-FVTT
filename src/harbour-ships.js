import { Frustum, Matrix4, Quaternion, Sphere, Vector3 } from "three";
import { SHORE_SEA_LEVEL as SEA } from "./water-shaders.js";
import { fitCoasters, floatCoaster } from "./city-coasters.js";
import { bindWaterProbes } from "./sea-motion.js";

const up=new Vector3(0,1,0), normal=new Vector3(), rotation=new Quaternion(), matrix=new Matrix4();
const point=new Vector3(), centre=new Vector3();
const distance=(p,i,x,z)=>Math.hypot(p.getX(i)-x,p.getZ(i)-z);

// Each hull shares draw calls with the quay. Keep immutable rest positions
// and normals for just its own vertex spans, never transform last frame's pose.
function part(mesh,first,count) {
  const {position,normal}=mesh.geometry.attributes;
  const copy=attr=>{
    if (!attr) return;
    const data=new Float32Array(count*3);
    for(let i=0;i<count;i++) point.fromBufferAttribute(attr,first+i).toArray(data,i*3);
    return data;
  };
  return {mesh,first,count,positions:copy(position),normals:copy(normal)};
}

function move(part, reset) {
  const {mesh,first,count,positions,normals}=part;
  const {position,normal}=mesh.geometry.attributes;
  for(let i=0;i<count;i++) {
    point.fromArray(positions,i*3);
    if(!reset) point.applyMatrix4(matrix);
    position.setXYZ(first+i,point.x,point.y,point.z);
    if(!normals) continue;
    point.fromArray(normals,i*3);
    if(!reset) point.applyQuaternion(rotation);
    normal.setXYZ(first+i,point.x,point.y,point.z);
  }
}

// build-city.py batches nine hull quads, a deck polygon and a mast box.
// Match both the closed chine and the mast; never move adjacent pier timber.
export function readHarbourShips(root) {
  const wood=root.getObjectByName("Timber"), cloth=root.getObjectByName("Canvas");
  const p=wood?.geometry.attributes.position, sails=cloth?.geometry.attributes.position;
  const boats=[];
  if(!p) return boats;
  for(let i=0;i+65<=p.count;i++) {
    const y=p.getY(i);
    if(y<SEA+.015 || y>SEA+.05 || p.getY(i+1)!==y) continue;
    let j=0;
    for(;j<36;j+=4) {
      const k=i+j, next=i+(j+4)%36;
      if(p.getY(k)!==y || p.getY(k+2)<=y || distance(p,k+1,p.getX(next),p.getZ(next))>.002) break;
    }
    if(j!==36) continue;
    const x=(p.getX(i+45)+p.getX(i+50))/2, z=(p.getZ(i+45)+p.getZ(i+50))/2;
    const length=distance(p,i,x,z), scale=length/(3.45*.94);
    if(scale<.6 || scale>1.6 || Math.abs(p.getY(i+47)-SEA-4.5*scale)>.015) continue;
    const fx=(p.getX(i)-x)/length, fz=(p.getZ(i)-z)/length;
    boats.push({x,z,fx,fz,scale,parts:[part(wood,i,65)]});
    i+=64;
  }
  // Two adjoining triangular sails share their own fan centres.
  if(sails) for(let i=0;i+18<=sails.count;i++) {
    if(sails.getY(i)>=SEA+1.9 || sails.getY(i+2)!==sails.getY(i+5)) continue;
    const boat=boats.find(({x,z,fx,fz,scale})=>
      Math.abs(sails.getY(i+1)-SEA-5*scale)<.015 &&
      distance(sails,i+2,x+scale*(.56*fx+.35*fz),z+scale*(.56*fz-.35*fx))<.01);
    if(boat) { boat.parts.push(part(cloth,i,18)); i+=17; }
  }
  return boats;
}

// districts.py emits each larger ship into three material batches. Match
// the prow, strake and sail in model metres before accepting the group.
function shipyards(board,origin) {
  const boats=[];
  for(const side of [-1,1]) {
    const mesh=id=>board.getObjectByName("City_Shipyard"+side+"_"+id);
    const hull=mesh(19), trim=mesh(58), canvas=mesh(59);
    if(!hull || !trim || !canvas) continue;
    const p=hull.geometry.attributes.position, units=1/board.scale.x;
    function start(mesh,x,y,z,count) {
      const attr=mesh.geometry.attributes.position;
      for(let i=0;i+count<=attr.count;i++)
        if(Math.abs(attr.getY(i)-y)<.001 && distance(attr,i,x,z)<.001) return i;
      return -1;
    }
    const timber=2*(14*4*4+7*6*7)+2*9*7, strake=2*14*4, sail=2*(9*6*4+4);
    for(let i=0;i+timber<=p.count;i++) {
      const y=p.getY(i)/units, scale=(y+3.14)/.8;
      if(scale<.65 || scale>1.15) continue;
      const mx=p.getX(i), mz=p.getZ(i)+10*scale*units;
      if(distance(p,i+timber-1,mx,mz+4*scale*units)>.001) continue;
      const j=start(trim,mx,(-3.14+2.29*scale)*units,p.getZ(i),strake);
      const k=start(canvas,mx-2*scale*units,(-3.14+4*scale)*units,mz-5*scale*units,sail);
      if(j<0 || k<0) continue;
      const x=mx/units+board.position.x-origin.x, z=mz/units+board.position.z-origin.z;
      boats.push({x,z,scale,fx:0,fz:1,moored:true,parts:[part(hull,i,timber),part(trim,j,strake),part(canvas,k,sail)]});
      i+=timber-1;
    }
  }
  return boats;
}

function stations(boat, origin, board) {
  const {x,z,fx,fz,scale,moored}=boat;
  const length=scale*(moored?7.2:2.7), width=scale*(moored?1.85:.64);
  const probe=(a,b)=>({x:x+fx*a+fz*b,z:z+fz*a-fx*b});
  boat.probes=[probe(0,0),probe(length,0),probe(-length,0),probe(0,width),probe(0,-width)];
  boat.length=length;
  boat.width=width;
  boat.units=moored?1/board.scale.x:1;
  boat.pivot=moored?new Vector3(x+origin.x-board.position.x,SEA,z+origin.z-board.position.z).multiplyScalar(boat.units)
    :new Vector3(x,SEA,z);
}

function pose(boat,frame,phase,storm) {
  const {probes,length,width,fx,fz,pivot,scale,moored}=boat;
  const keel=probes[0];
  keel.trackMotion=true;
  if(!Number.isFinite(keel.height(frame,phase,storm))) return false;
  keel.trackMotion=false;
  const slack=moored ? .12 : .58;
  const dx=slack*keel.surge, dz=slack*keel.sway;
  const height=keel.height(frame,phase,storm,dx,dz);
  if(!Number.isFinite(height)) return false;
  for(let i=1;i<5;i++) {
    const h=probes[i].height(frame,phase,storm,dx,dz);
    probes[i].y=Number.isFinite(h)?h:height;
  }
  const bow=probes[1].y, stern=probes[2].y, port=probes[3].y, starboard=probes[4].y;
  const pitch=(bow-stern)/(2*length), roll=(port-starboard)/(2*width);
  const damping=(moored ? .68 : 1)/Math.sqrt(1+12*(pitch*pitch+roll*roll));
  normal.set(-(pitch*fx+roll*fz)*damping,1,-(pitch*fz-roll*fx)*damping).normalize();
  rotation.setFromUnitVectors(up,normal);
  // The small hulls were authored just above still water. Give them a
  // shallow draft and reserve freeboard when a sharp breaker hits one end.
  const average=(4*height+bow+stern+port+starboard)/8;
  const peak=Math.max(height,bow-pitch*damping*length,stern+pitch*damping*length,
    port-roll*damping*width,starboard+roll*damping*width);
  const level=moored?average:Math.max(average-.165*scale,peak-.32*scale);
  matrix.makeRotationFromQuaternion(rotation);
  centre.copy(pivot).applyMatrix4(matrix).negate().add(pivot);
  centre.x+=dx*boat.units;
  centre.y+=(level-SEA)*boat.units;
  centre.z+=dz*boat.units;
  matrix.setPosition(centre);
  return true;
}

export async function bindShips(boats,root,board,uniforms,signal) {
  const water=root.getObjectByName("Strait")?.geometry;
  if(!water?.attributes.uv) return;
  if(board?.cityField && boats.length)fitCoasters(boats,root,uniforms,board);
  if(board) boats.push(...shipyards(board,root.position));
  if(!boats.length) return;
  const spans=new Map();
  const bounds=new Set();
  for(const boat of boats) {
    stations(boat,root.position,board);
    if(boat.outfit)continue;
    if(boat.moored)boat.bounds=new Sphere(new Vector3(),0);
    for(const {mesh,first,count,positions} of boat.parts) {
      if(boat.moored) {
        bounds.add(mesh.geometry);
        for(let i=0;i<positions.length;i+=3)
          boat.bounds.radius=Math.max(boat.bounds.radius,point.fromArray(positions,i).distanceTo(boat.pivot)/boat.units);
      }
      const {position,normal}=mesh.geometry.attributes;
      for(const attr of [position,normal]) if(attr) {
        const range=spans.get(attr) ?? {start:Infinity,end:0};
        range.start=Math.min(range.start,first*3);
        range.end=Math.max(range.end,(first+count)*3);
        spans.set(attr,range);
      }
    }
  }
  await bindWaterProbes(water,root.position,boats.flatMap(b=>b.probes),signal);
  let frame=0, active=false;
  const view=board?.cityField && new Frustum();
  return function update(visible,camera) {
    if(!visible && !active) return;
    if(active!==visible) for(const g of bounds) {
      if(!g.boundingSphere) g.computeBoundingSphere();
      g.boundingSphere.radius+=visible ? 5 : -5;
    }
    active=visible;
    frame++;
    const frustum=view && camera && view.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const phase=uniforms.wavePhase.value, storm=Math.max(0,Math.min(1,uniforms.storminess?.value ?? 0));
    let changed=false;
    for(const boat of boats) {
      const reset=!visible || !pose(boat,frame,phase,storm);
      if(boat.outfit)floatCoaster(boat,reset?null:matrix,root.position,frustum);
      else {
        // The hull, trim and sails share the same rigid motion. Test their
        // swept centre before rewriting thousands of vertices on the quay.
        if(!reset && frustum && boat.moored){
          boat.bounds.center.copy(boat.pivot).applyMatrix4(matrix).multiplyScalar(1/boat.units).add(board.position);
          if(!frustum.intersectsSphere(boat.bounds))continue;
        }
        for(const part of boat.parts)move(part,reset);
        changed=true;
      }
    }
    if(!changed)return;
    for(const [attr,{start,end}] of spans) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(start,end-start);
      attr.needsUpdate=true;
    }
  };
}
