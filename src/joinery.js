import { resolveRenderingProfile } from "./garrison-assets.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { oakGrain } from "./runtime-data.js";
import { hasCityRooms, isRoomDoor } from "./city-rooms.js";

export const matchesBoard = descriptor => resolveRenderingProfile(descriptor).joinery === true;
const cell = 1.524;
const gateIds = new Set(["main-gate","rear-gate"]);
export const isJoineryDoor = (d,id) => (isRoomDoor(id) && hasCityRooms(d)) ||
  (matchesBoard(d) && (gateIds.has(id) || id === "west-store-door" || id === "east-chapel-door"));

let pixels, oakTexture, oakOwners = 0;
function fillOak(texture, grain) {
  if (!pixels) {
    const source = atob(grain);
    pixels = new Uint8Array(source.length * 4);
    for (let i=0; i<source.length; i++) {
      const v = source.charCodeAt(i), k=i*4;
      pixels[k]=v+31; pixels[k+1]=v*.87+24; pixels[k+2]=v*.72+17; pixels[k+3]=255;
    }
  }
  texture.image = { data: pixels, width: 192, height: 768 };
  texture.needsUpdate = true;
}

function oak() {
  if (!oakTexture) {
    const texture = oakTexture = new T.DataTexture(new Uint8Array([111, 94, 75, 255]), 1, 1);
    texture.colorSpace=T.SRGBColorSpace; texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.minFilter=T.LinearMipmapLinearFilter; texture.magFilter=T.LinearFilter;
    texture.generateMipmaps=true; texture.needsUpdate=true;
    const grain = oakGrain.get();
    if (grain) fillOak(texture, grain);
    else void oakGrain.load().then(data => {
      if (data && oakTexture === texture) fillOak(texture, data);
    }).catch(error => console.warn("橡木纹理加载失败", error));
  }
  const material=new T.MeshStandardMaterial({bumpScale:.009,roughness:.82,vertexColors:true});
  material.name="Gate seasoned timber";
  // Object cleanup enumerates textures for disposal; these slots are owned
  // jointly by the door materials and must be freed only by the last user.
  for (const key of ['map', 'bumpMap']) Object.defineProperty(material, key,
    { value: oakTexture, enumerable: false, writable: true, configurable: true });
  oakOwners++;
  const release = () => {
    material.removeEventListener('dispose', release);
    if (--oakOwners === 0) { oakTexture.dispose(); oakTexture = null; }
  };
  material.addEventListener('dispose', release);
  return material;
}
function batches() {
  const parts=new Map();
  return {
    add(geometry,mat) {
      const g=geometry.index?geometry.toNonIndexed():geometry;
      if (g!==geometry) geometry.dispose();
      if (!parts.has(mat)) parts.set(mat,[]);
      parts.get(mat).push(g);
    },
    finish(parent) {
      for (const [mat,gs] of parts) {
        const mesh=new T.Mesh(mergeGeometries(gs),mat);
        for (const g of gs) g.dispose();
        parent.add(mesh);
      }
    }
  };
}
function box(batch,mat,w,h,d,x,y,z,angle=0) {
  const g=new T.BoxGeometry(w,h,d);
  g.rotateZ(angle); g.translate(x,y,z); batch.add(g,mat);
}
// The timber scan runs up its V axis. Each physical board samples a different strip.
function plank(batch,mat,w,h,d,x,y,z,seed,angle=0) {
  // A narrow chamfer catches grazing light on both faces of each sawn edge.
  const bevel=Math.min(.012,w*.08,d*.12),hw=w/2,hd=d/2;
  const ring=[[-hw+bevel,-hd],[hw-bevel,-hd],[hw,-hd+bevel],[hw,hd-bevel],
    [hw-bevel,hd],[-hw+bevel,hd],[-hw,hd-bevel],[-hw,-hd+bevel]];
  const positions=[];
  for(let i=0;i<8;i++){
    const [a,b]=ring[i],[c,e]=ring[(i+1)%8],lo=-h/2,hi=h/2;
    positions.push(a,lo,b,a,hi,b,c,hi,e,a,lo,b,c,hi,e,c,lo,e);
    positions.push(0,lo,0,a,lo,b,c,lo,e,0,hi,0,c,hi,e,a,hi,b);
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();
  const p=g.attributes.position,uv=new T.Float32BufferAttribute(new Float32Array(p.count*2),2);
  g.setAttribute("uv",uv);
  const u0=(seed*.38197)%1, v0=(seed*.27183)%1;
  const shade=.77+.20*(.5+.5*Math.sin(seed*17.73));
  const colors=[];
  for(let i=0;i<p.count;i++){
    const X=p.getX(i),Y=p.getY(i),Z=p.getZ(i);
    uv.setXY(i,u0+(Math.abs(g.attributes.normal.getX(i))>.5?Z:X)*.72,v0+Y*.213);
    const k=shade*(.89+.11*(Y/h+.5));
    colors.push(k,k,k);
  }
  g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  g.rotateZ(angle);g.translate(x,y,z);batch.add(g,mat);
}
function stud(batch,iron,x,y,z,r){
  const g=new T.SphereGeometry(r,8,5);g.scale(1,1,.55);g.translate(x,y,z);batch.add(g,iron);
}
function strap(batch,iron,hinge,sign,y,z,width) {
  const len=width*.81, h=.084;
  const outline=new T.Shape();
  [[0,-h],[len*.27,-h],[len*.82,-h*.45],[len,-.017],[len+.025,0],[len,.017],[len*.82,h*.45],[len*.27,h],[0,h]].forEach(([x,dy],i)=>{
    if(i)outline.lineTo(sign*x,dy);else outline.moveTo(sign*x,dy);
  });
  const g=new T.ExtrudeGeometry(outline,{depth:.021,bevelEnabled:false});
  g.translate(hinge,y,z);batch.add(g,iron);

}
export function makeDoor(id,length,height,open) {
  const gate=gateIds.has(id), hall=isRoomDoor(id);
  const w=hall?length*cell:gate?6.096:2.5, h=hall?height*cell:gate?4.1148:2.8956;
  const leaves=gate||hall?2:1, lw=w/leaves;
  const root=new T.Group(),wood=oak(),iron=new T.MeshStandardMaterial({color:0x635c50,roughness:.58,metalness:.49});
  iron.name="Gate forged iron";
  const group=new T.Group();root.add(group);
  const mirror=id==="main-gate"||id==="east-chapel-door"?-1:1;
  group.rotation.y=mirror<0?Math.PI:0;
  const hinges=[];
  for(let n=0;n<leaves;n++){
    const sign=n===0?1:-1,hinge=sign*(-w/2+.065),leaf=new T.Group(),b=batches();
    leaf.position.x=hinge;group.add(leaf);hinges.push(leaf);
    const span=lw-(hall?.066:gate?.08:.14),count=gate?11:9,step=span/count,thick=gate?.195:.115;
    for(let j=0;j<count;j++)
      plank(b,wood,step-.008,h-.05,thick,sign*(j+.5)*step,h/2,0,j+13*n+1);
    if(gate){
      // A rebated meeting stile lends the centre joint depth even in the vaulted shadow.
      plank(b,wood,.14,h-.09,.07,sign*(span-.088),h/2,-thick/2-.018,54+n);
    }
    // Inside battens and a timber diagonal; on the outside the straps run back to the pintles.
    for(const yy of [.19,.50,.83]){
      const y=h*yy;
      plank(b,wood,.19,span-.04,.115,sign*span*.5,y,.115,28+n+yy,Math.PI/2);
      strap(b,iron,sign*.025,sign,y,-thick/2-.043,span);
      // A domed head on the exposed face of each strap.
      for(const d of [.10,.37,.63,.89])stud(b,iron,sign*(.025+d*span*.81),y,-thick/2-.048,.043);
      const barrel=new T.CylinderGeometry(.073,.073,.28,9);
      barrel.translate(0,y,-thick/2-.08);b.add(barrel,iron);
    }
    const dx=span*.80,dy=h*.60;
    plank(b,wood,.16,Math.hypot(dx,dy),.09,sign*span*.5,h*.51,.21,31+n,-sign*Math.atan2(dx,dy));
    const hx=sign*(span-.32),hy=h*.43;
    for(const side of [-1,1]){
      const z=side*(thick/2+.02);
      box(b,iron,.26,.26,.026,hx,hy,z,Math.PI/4);
      stud(b,iron,hx,hy+.04,z+side*.04,.066);
      const ring=new T.TorusGeometry(gate?.133:.10,.024,7,24);
      ring.translate(hx,hy-.08,z+side*.073);b.add(ring,iron);
    }
    if(id==="city-room-lamps-n"){
      const silver=new T.MeshStandardMaterial({color:0x273d54,roughness:.22,metalness:.46,emissive:0x071628});
      const gilt=new T.MeshStandardMaterial({color:0xe5ae53,roughness:.34,metalness:.52,emissive:0x331a03});
      for(const side of [-1,1]){
        const z=side*.328,x=sign*span*.5;
        box(b,silver,span-.043,h-.052,.077,x,h/2,z);
        for(const q of [-1,1]){
          box(b,gilt,.072,h-.047,.074,x+q*(span*.5-.089),h/2,z+side*.059);
          box(b,gilt,span-.178,.118,.077,x,h/2+q*(h/2-.14),z+side*.059);
        }
        const R=span*.325;
        for(const tilt of [0,Math.PI/4])for(let j=0;j<4;j++){
          const angle=j*Math.PI/2+tilt;
          box(b,gilt,2*R,.045,.064,x-R*Math.sin(angle),h*.527+R*Math.cos(angle),z+side*.06,angle);
        }
        for(let j=0;j<7;j++)stud(b,gilt,x,h*(.21+j*.099),z+side*.09,.062);
      }
    }
    b.finish(leaf);
  }
  if(gate){
    const b=batches(),count=23,step=w/count;
    for(let j=0;j<count;j++){
      const x=-w/2+(j+.5)*step;
      const top=X=>4.267+.981*Math.sqrt(Math.max(0,1-(X/(w/2))**2));
      // Scribe the two upper corners to the stone soffit, including the springing.
      const a=top(x-step/2),c=top(x+step/2),base=h+.006;
      const g=new T.BoxGeometry(step-.006,1,.16),p=g.attributes.position,uv=g.attributes.uv,colors=[];
      for(let i=0;i<p.count;i++){
        const X=p.getX(i),Y=p.getY(i)>0?(X<0?a:c):base;
        p.setXYZ(i,X+x,Y,p.getZ(i));uv.setXY(i,j*.319+X*.75,Y*.213);colors.push(.76,.76,.76);
      }
      g.setAttribute("color",new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();b.add(g,wood);
    }
    plank(b,wood,.17,w-.03,.28,0,h+.085,0,61,Math.PI/2);
    b.finish(group);
  }
  root.scale.set(length/w,height/h,length/w);
  // The standard wall renderer locates the parent's origin at half document height.
  group.position.y=-h/2;
  root.userData.joinery={id,length,height,hinges};
  setDoorOpen(root,open);
  return root;
}

// Only the hinge animation is local. A newly visible door snaps to the
// already confirmed native state, without replaying off-camera events.
export function setDoorOpen(root,open,elapsed=1) {
  const state=root.userData.joinery, target=open?1:0;
  if (state.travel===target) return root;
  const before=state.travel??target;
  state.travel=open?Math.min(1,before+elapsed/.34):Math.max(0,before-elapsed/.34);
  const angle=Math.PI*.49*state.travel**2*(3-2*state.travel);
  state.hinges.forEach((leaf,i)=>{ leaf.rotation.y=i===0?-angle:angle; });
  return root;
}

const stores=[
  {id:"west-store",x0:3,x1:9,z0:5,z1:12,wall:2.15,rise:1.92},
  {id:"east-chapel",x0:32,x1:37,z0:4,z1:12,wall:2.55,rise:1.68}
];
const timberGrade=new Map([
  ["Library / weathered_planks",[1.52,1.29,1.08,.72]],
  ["Library / old_wooden_floor_02",[1.21,1.13,1.02,.64]],
  ["Library / dark_paneled_wood",[1.30,1.16,1.04,.66]],
  ["wood",[1.23,1.14,1.02,.77]],["floor_wood",[1.16,1.10,1.03,.68]]
]);
function alignTimber(geometry) {
  const p=geometry.attributes.position,uv=geometry.attributes.uv,ix=geometry.index;
  if(!ix||!uv)return;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),q=new T.Vector3();
  // The camp author emits one indexed fan per isolated bevel, box face or beam side.
  let start=0;
  while(start<ix.count){
    const first=ix.getX(start);
    let end=start+3;
    while(end<ix.count&&ix.getX(end)===first)end+=3;
    if(end-start===6){
      const ids=[first,ix.getX(start+1),ix.getX(start+2),ix.getX(end-1)];
      a.fromBufferAttribute(p,first);b.fromBufferAttribute(p,ids[1]).sub(a);c.fromBufferAttribute(p,ids[3]).sub(a);
      u.copy(b.lengthSq()<c.lengthSq()?b:c).normalize();v.copy(b.lengthSq()<c.lengthSq()?c:b).normalize();
      for(const i of ids){
        q.fromBufferAttribute(p,i).sub(a);
        uv.setXY(i,((first*.0371)%1)+q.dot(u)*.46,((first*.0917)%1)+q.dot(v)*.46);
      }
    }
    start=end;
  }
  uv.needsUpdate=true;
}
function roof(spec,tile,wood) {
  const root=new T.Group(),b=batches(),{x0,x1,z0,z1,wall,rise}=spec;
  root.name="Store roof "+spec.id;
  const x=(x0+x1)*cell/2,z=(z0+z1)*cell/2;
  const rx=(x1-x0)*cell/2+.57,rz=(z1-z0)*cell/2+.55;
  const eave=(wall+.13)*cell+.035, angle=Math.atan2(rise,rx);
  root.position.set(x,eave,z);
  for(const side of [-1,1]){
    const sheet=new T.BoxGeometry(Math.hypot(rx,rise),.12,rz*2);
    const p=sheet.attributes.position,uv=sheet.attributes.uv;
    for(let i=0;i<p.count;i++)
      uv.setXY(i,(p.getZ(i)+rz)/2.24,(side*p.getX(i)+Math.hypot(rx,rise)/2)/2.24);
    sheet.rotateZ(-side*angle);sheet.translate(side*rx/2,rise/2+.06,0);b.add(sheet,tile);
    box(b,wood,.15,.22,2*rz,side*(rx-.055),-.035,0);
    for(let i=0;i<9;i++){
      const zz=(i/8*2-1)*(rz-.16);
      box(b,wood,Math.hypot(rx,rise),.17,.12,side*rx/2,rise/2-.09,zz,-side*angle);
    }
  }
  for(const side of [-1,1]){
    const zz=side*(rz-.45), count=35,step=rx*1.93/count;
    for(let i=0;i<count;i++){
      const xx=(i-(count-1)/2)*step;
      const hh=rise*(1-(Math.abs(xx)+step*.5)/rx);
      if(hh>.02)box(b,wood,step-.008,hh,.095,xx,hh/2-.025,zz);
    }
    box(b,wood,2*(rx-.24),.23,.23,0,-.012,zz);
  }
  const segments=Math.ceil(2*rz/.48),pitch=2*rz/segments;
  for(let i=0;i<segments;i++){
    const cap=new T.CylinderGeometry(.145,.171,pitch+.022,9,1,false);
    cap.rotateX(Math.PI/2);cap.translate(0,rise+.11,-rz+(i+.5)*pitch);b.add(cap,tile);
  }
  b.finish(root);return root;
}
export function dressBoard(source) {
  const mats=new Map();
  source.traverse(node=>{
    for(const m of [].concat(node.material??[]))mats.set(m.name,m);
    if(node.name.startsWith("Garrison")&&node.material?.name==="Library / weathered_planks")alignTimber(node.geometry);
  });
  for(const [name,[r,g,b,strength]] of timberGrade){
    const m=mats.get(name);if(!m)continue;
    m.color.multiply(new T.Color(r,g,b));m.metalness=0;
    if(m.normalScale)m.normalScale.set(strength,Math.sign(m.normalScale.y||1)*strength);
  }
  const tile=mats.get("Library / clay_roof_tiles_02"),wood=mats.get("Library / weathered_planks");
  if(!tile||!wood)return [];
  const roofs=stores.map(spec=>roof(spec,tile,wood));
  source.add(...roofs);
  return roofs;
}
export function showStoreInteriors(roofs,tokens,[dx,dz]=[0,0]) {
  roofs?.forEach((root,i)=>{
    const {x0,x1,z0,z1,wall,rise}=stores[i];
    root.visible=!tokens?.some(t=>{
      const p=t.position;
      return t.controlled&&t.owner&&p&&p[0]>x0+16+dx&&p[0]<x1+16+dx&&p[2]>z0+28+dz&&p[2]<z1+28+dz&&p[1]>=-.1&&p[1]<wall+rise/cell;
    });
  });
}
