import { Mesh } from "three";
import { Carving, decoration } from "./city-craft.js";
import { SHORE_SEA_LEVEL } from "./water-shaders.js";

// The two water sheets in the original survey end at the old quay and at
// the mouth of the inlet. The new cape recedes from both. Join their edges
// with the same vertex positions, wave phase, depth and shelf tint.
export function joinInlet(root,land,{cols,origin}) {
  const strait=root.getObjectByName("Strait"),g=strait.geometry;
  const {position:p,color,uv}=g.attributes,offset=root.position;
  const mouth=20-offset.z,limit=96-offset.z;
  const bank=new Map(),outer=new Set();
  for(let i=0;i<g.index.count;i+=3){
    const a=g.index.getX(i),b=g.index.getX(i+1),c=g.index.getX(i+2);
    const low=Math.min(p.getZ(a),p.getZ(b),p.getZ(c));
    if(low>limit)continue;
    for(const j of [a,b,c]){
      const z=p.getZ(j),x=p.getX(j);
      if(z<mouth || z>limit || x>58)continue;
      if(low<mouth)outer.add(x);
      else if(!bank.has(z) || bank.get(z)>x)bank.set(z,x);
    }
  }
  if(!outer.size || !bank.size)return;
  // Only the local sea depth changes. Trace the -3.2 contour of the exact
  // quantised mountain mesh, including the small coves at its northern edge.
  const cells=new Map(),key=(x,z)=>Math.floor(x/24)+256*Math.floor(z/24);
  for(let i=4*cols;i<land.length;i+=4){
    const z=origin[2]+land[i+2]/16-offset.z;
    if(z>limit+24)continue;
    const x=origin[0]+land[i]/16-offset.x;
    const h=origin[1]+land[i+1]/128-SHORE_SEA_LEVEL;
    for(const j of [i-4*cols,i-4]){
      if(j===i-4 && i%(4*cols)===0)continue;
      const dh=origin[1]+land[j+1]/128-SHORE_SEA_LEVEL;
      if((dh>0)===(h>0))continue;
      const u=x+(land[j]-land[i])*h/(16*(h-dh));
      const v=z+(land[j+2]-land[i+2])*h/(16*(h-dh));
      const k=key(u,v);
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k).push([u,v]);
    }
  }
  function depth(x,z) {
    const k=key(x,z);
    let d=576;
    for(let a=-256;a<=256;a+=256)for(let b=-1;b<=1;b++){
      const near=cells.get(k+a+b);
      if(near)for(const [u,v] of near)d=Math.min(d,(u-x)**2+(v-z)**2);
    }
    return Math.sqrt(d)/24;
  }
  const dye=d=>[.155-.082*Math.min(1,2*d),.32-.14*Math.min(1,2*d),.292-.082*Math.min(1,2*d)];
  const apron=new Carving(),line=[...outer].sort((a,b)=>a-b);
  let last;
  for(const [z,end] of [...bank].sort(([a],[b])=>a-b)){
    const row=[];
    const add=x=>{
      const d=depth(x,z);
      row.push(apron.p.length/3);
      apron.vertex([x,SHORE_SEA_LEVEL,z],dye(d),d,.32+.68*Math.max(0,1-(z-mouth)/23));
    };
    for(const x of line)if(x<end-.05)add(x);
    add(end);
    // Both lists run west to east. March whichever leading edge is nearer
    // so no triangle crosses the original waterline or skips an end point.
    if(last)for(let a=0,b=0;a<last.length-1 || b<row.length-1;){
      apron.indices.push(last[a],row[b]);
      if(b+1===row.length || apron.p[last[a+1]*3]<apron.p[row[b+1]*3])apron.indices.push(last[++a]);
      else apron.indices.push(row[++b]);
    }
    last=row;
  }
  const shoal=decoration(new Mesh(apron.geometry(),strait.material),"Cape shallows");
  shoal.renderOrder=strait.renderOrder;
  root.add(shoal);
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i),x=p.getX(i);
    if(z<mouth-20 || z>limit || x>44 || p.getY(i)<-3.3)continue;
    const d=depth(x,z),blend=Math.min(1,(limit-z)/14,(44-x)/14,(z-mouth+20)/11);
    uv.setX(i,uv.getX(i)*(1-blend)+d*blend);
    uv.setY(i,uv.getY(i)*(1-blend)+(.32+.68*Math.min(1,Math.max(0,1-(z-mouth)/23)))*blend);
    const rgb=dye(d);
    for(let k=0;k<3;k++)color.setComponent(i,k,color.getComponent(i,k)*(1-blend)+rgb[k]*blend);
  }
  uv.needsUpdate=color.needsUpdate=true;
  // Lower the redundant kerb into the seabed, keeping the tapered tie-in
  // to the inhabited waterfront. The opposite city quay remains intact.
  const curb=root.getObjectByName("StoneCourt").geometry.attributes.position;
  for(let i=0;i<curb.count;i++){
    const z=curb.getZ(i);
    if(z<limit && curb.getX(i)<39)curb.setY(i,curb.getY(i)-Math.min(3,(limit-z)*.36));
  }
  curb.needsUpdate=true;
}
