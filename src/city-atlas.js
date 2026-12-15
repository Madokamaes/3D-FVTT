import { InstancedMesh, Matrix4, MathUtils, Group, DynamicDrawUsage } from "three";
import { Carving, decoration, fitting, radial, pinion, brass, gold, patina, ivory, ink, tau } from "./city-craft.js";
import { register, emblem } from "./city-seals.js";

const {sin,cos}=Math;
// A circular set of blades is built once and hinged about tangential pins.
// Inner and outer whorls travel at slightly different rates.
export function whorl(leaf,name,count,hinge) {
  const mesh=decoration(new InstancedMesh(leaf.geometry,leaf.material,count),name);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  const r=new Matrix4(),m=new Matrix4(),t=new Matrix4().makeTranslation(hinge,0,0);
  let last;
  mesh.spread=angle=>{
    if(last===angle)return;
    last=angle;
    for(let i=0;i<count;i++){
      m.makeRotationY(i*tau/count).multiply(t);
      m.multiply(r.makeRotationZ(angle+(i%2?.062:-.062)));
      mesh.setMatrixAt(i,m);
    }
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
  };
  mesh.spread(0);
  return mesh;
}

function archivum(archive) {
  const mount=new Group(), bezel=new Carving(), blade=new Carving();
  mount.scale.setScalar(1.524);
  mount.position.y=-1.21*1.524;
  archive.add(mount);
  for(const r of [2.21,2.78,3.01])bezel.torus(gold,0,0,0,r,.087,48,7);
  pinion(bezel,3.38,.49,0,.21,48);
  for(let j=0;j<12;j++){
    const a=j*tau/12;
    bezel.rod(brass,radial(a,3.21,1.29),radial(a,2.61,-.1),.153,8);
    bezel.rod(gold,radial(a-.111,2.71,-.046),radial(a+.111,2.71,-.046),.171,9);
  }
  const socket=fitting(bezel,"Meridian hinges");
  mount.add(socket);
  const point=(u,v)=>[u*5.75,.76*sin(4.1*u)-v*v*.23*sin(u*Math.PI),v*(.31+.942*sin(u*Math.PI))*(1-u**5)];
  blade.grid(16,10,(u,v,i,j)=>j===0||j===10||j===5?gold:j===1||j===9?patina:ink,(u,v)=>point(u,2*v-1));
  for(const s of [-1,1])for(let i=0;i<12;i++) {
    const step=k=>point(k/12,s*.934);
    blade.rod(gold,step(i),step(i+1),.042,5);
    const u=i/12;
    if(i>2 && i<11)blade.rod(i%2?ivory:gold,point(u,0),point(u+.078,s*.8),.032,5);
  }
  blade.rod(gold,[5.71,-.6,0],[6.07,-.89,0],.124,7,.013);
  const petals=whorl(fitting(blade,"Orrery iris"),"Orrery iris",12,2.71);
  mount.add(petals);
  return petals;
}

function pavement(frame) {
  const c=new Carving(),d=new Carving();
  c.lathe((u,v,i,j)=>j<2?brass:ink,0,0,0,[[-.069,3.384],[0,3.38],[.022,3.29],[.022,0]],84);
  c.torus(gold,0,.03,0,3.22,.035,84,5);
  for(let i=0;i<60;i++){
    const a=i*tau/60;
    c.rod(i%5?ivory:gold,radial(a,i%5?3.089:2.95,.04),radial(a,3.181,.04),.014,4);
    const p=radial(a+Math.PI/60,3.253,.021);
    c.lathe(patina,...p,[[0,.059],[.044,.057],[.052,0]],5);
  }
  // North is -Z. Mark only public monuments, with their actual relative
  // bearings on the peninsula. No wall, door or occupancy data is sampled.
  const sites=[
    [103.5,169.5,"letter"],[244.5,57.5,"hour"],[314.5,105.5,"ward"],[281.5,222.5,"flower"],
    [263,383,"tide"],[172,449,"sun"],[157,225,"moon"]
  ];
  const transform=([x,z])=>[(x-190)*.013,.053,(z-253)*.013];
  for(const [i,site] of sites.entries()){
    const [x,y,z]=transform(site);
    c.torus(brass,x,y,z,.373,.023,24,5);
    c.lathe(0x133d51,x,y,z,[[0,.359],[.015,.353],[.015,0]],24);
    const marker=new Carving();
    emblem(marker,site[2],.084);
    for(let j=0;j<marker.p.length;j+=3){marker.p[j]+=x;marker.p[j+2]+=z;}
    const k=d.p.length/3;
    d.p.push(...marker.p);d.c.push(...marker.c);d.uv.push(...marker.uv);
    d.indices.push(...marker.indices.map(i=>k+i));
    const [u,,v]=transform(sites[(i+1)%sites.length]);
    const f=.401/Math.hypot(x-u,z-v);
    const a=[x+(u-x)*f,.053,z+(v-z)*f],b=[u+(x-u)*f,.053,v+(z-v)*f];
    d.rod(i%2?ivory:gold,a,b,.016,6);
  }
  const dial=fitting(c,"Meridian pavement"),lines=fitting(d,"Atlas of the seven lights");
  dial.position.set(157,7.106,206.5);
  frame.add(dial);dial.add(lines);
  return lines;
}

export function bindAtlas(frame,archive,sky) {
  const day=register(frame,"sun",144.5,7.081,225.5);
  const night=register(frame,"moon",169.5,7.081,225.5);
  const blades=archivum(archive),chart=pavement(frame);
  const atlas=sky.atlas={value:0};
  return (t,dt,eye,people)=>{
    const p=day(people,dt,eye),q=night(people,dt,eye);
    atlas.value=MathUtils.damp(atlas.value,Math.min(p,q),2.37,dt);
    blades.spread(-1.493+.19*(p+q)+.97*atlas.value);
    const bloom=.088*(p+q)+atlas.value*(.78+.16*sin(2.3*t));
    chart.material.emissive.setRGB(.46*bloom,.95*bloom,1.16*bloom);
    blades.material.emissive.setRGB(.016*bloom,.072*bloom,.21*bloom);
  };
}
