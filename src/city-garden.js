import { Color, Group, InstancedMesh, Matrix4, MathUtils, Vector3 } from "three";
import { brass, Carving, decoration, fitting, gold, ivory, noise, patina, tau } from "./city-craft.js";
import { register } from "./city-seals.js";
import { whorl } from "./city-atlas.js";

const {cos,sin}=Math;
const metre=1.524;
function orchardCrown(board,garden) {
  // Use the patterned foliage of the city plane tree, not its straight trunk.
  // The sixteen limbs and their gold lockets remain those of the original oak.
  const levels=[];
  for(const n of [1,2]){
    const plane=board.getObjectByName("Botanical_2_"+n);
    let foliage;
    plane?.traverse(o=>{if(o.isMesh && o.material.alphaTest>0)foliage=o;});
    if(foliage)levels.push(foliage);
  }
  const g=garden.geometry,{position:p,color:c,uv}=g.attributes;
  if(!levels.length || !g.index || !c || !uv)return;
  const keep=[];
  function oldLeaf(i){
    return p.getY(i)>4.16*metre && c.getY(i)>c.getX(i) && c.getY(i)>c.getZ(i)
      && uv.getX(i)>.5 && uv.getX(i)<.75 && uv.getY(i)<.5;
  }
  for(let j=0;j<g.index.count;j+=3){
    const i=g.index.getX(j),k=g.index.getX(j+1),l=g.index.getX(j+2);
    if(!oldLeaf(i)||!oldLeaf(k)||!oldLeaf(l))keep.push(i,k,l);
  }
  if(keep.length===g.index.count)return;
  g.setIndex(keep);
  // Keep the same branch endpoints on the coarser silhouette. Both levels
  // use the plant's own wind weights, leaf masks and mip coverage.
  const crowns=levels.map((leaves,tier)=>{
    const crown=decoration(new InstancedMesh(leaves.geometry,leaves.material,17),"Rootless foliage");
    leaves.geometry.computeBoundingBox();
    const box=leaves.geometry.boundingBox;
    const centre=box.getCenter(new Vector3()),size=box.getSize(new Vector3());
    for(let i=0;i<17;i++){
      const a=i*2.3999632-.22;
      const r=i===16?0:(8.34-i*.38)*(.87+.09*noise(i*23));
      const x=-2.36+r*cos(a),z=-1.65+r*sin(a),h=7.86+i*.387+.43*noise(i);
      const w=5.52+1.46*noise(i*16);
      const mat=new Matrix4().makeRotationY(a+noise(i));
      mat.multiply(new Matrix4().makeRotationZ(.19*sin(a)));
      mat.scale(new Vector3(w*metre/size.x,(3.19+.95*noise(i+15))*metre/size.y,6.22*metre/size.z));
      mat.multiply(new Matrix4().makeTranslation(-centre.x,-centre.y,-centre.z));
      mat.premultiply(new Matrix4().makeTranslation(x*metre,h*metre,z*metre));
      crown.setMatrixAt(i,mat);
      crown.setColorAt(i,new Color().setRGB(.74+i*.046,.87+i*.021,.7+.15*noise(i)));
    }
    crown.computeBoundingSphere();
    garden.add(crown);
    crown.visible=tier===0;
    return crown;
  });
  if(crowns.length<2)return;
  const centre=new Vector3();
  return eye=>{
    garden.localToWorld(centre.copy(crowns[0].boundingSphere.center));
    const reach=crowns[0].visible?123:101;
    crowns[0].visible=eye.distanceToSquared(centre)<reach*reach;
    crowns[1].visible=!crowns[0].visible;
  };
}

function flower(parent,x,y,z,scale) {
  const root=new Group(),body=new Carving(),petal=new Carving();
  root.position.set(x,y,z);
  root.scale.setScalar(scale);
  parent.add(root);
  body.lathe(brass,0,0,0,[[-.12,.225],[-.053,.27],[.019,.157],[.089,.108],[.21,.073]],18);
  body.torus(gold,0,-.052,0,.238,.029,20);
  body.lathe((u,v,i,j)=>[0xa9ffff,0x5edece,0x20b7bd,0x328c80,ivory][j],
    0,0,0,[[-.963,0],[-.678,.214],[-.443,.243],[-.259,.168],[-.114,.031]],9);
  for(const y of [-.697,-.43])body.torus(gold,0,y,0,y<-.55?.21:.25,.021,18);
  const fruit=fitting(body,"Jade seed");
  root.add(fruit);
  const shape=(u,v)=>[1.071*u,.17*sin(u*4.66)-.17*v*v*sin(3.14*u),
    (.063+.264*sin(Math.PI*u))*(1-u**6)*v];
  petal.grid(12,10,(u,v,i,j)=>j===0||j===10?gold:j===5?ivory:i>8?0xd3949d:i>5?0xa83851:0x71324e,
    (u,v)=>shape(u,v*2-1));
  for(const s of [-1,1]){
    for(let i=1;i<7;i++)petal.rod(i===1?patina:gold,shape(i/10,0),shape((i+1.59)/10,s*.947),.007,5);
  }
  const outer=whorl(fitting(petal,"Jasmine"),"Enamel jasmine",9,.237);
  const inner=whorl(fitting(petal,"Jasmine"),"Jasmine heart",7,.213);
  inner.scale.setScalar(.814);
  inner.position.y=-.122;
  root.add(outer,inner);
  return (t,a)=>{
    outer.spread(-1.47+1.53*a);
    inner.spread(-1.49+1.066*a);
    fruit.material.emissive.setRGB(.072*a,.41*a,.31*a);
    root.rotation.z=.047*sin(t*1.07);
    root.rotation.y=.25*sin(t*.37)+1.1*a;
  };
}

export function bindGarden(frame) {
  const garden=frame.getObjectByName("Street_Rootless");
  if(!garden)return;
  const updateCrown=orchardCrown(frame.parent,garden);
  const read=register(frame,"flower",281.5,5.262,222.5,2.21);
  const brackets=new Carving(),x=281.42;
  for(const s of [-1,1]){
    const p=t=>[s*(2.133-2.1*t),3.73-.29*t-.329*sin(Math.PI*t),.13*sin(Math.PI*t)];
    for(let i=0;i<15;i++){
      brackets.rod(i%2?patina:brass,p(i/15),p((i+1)/15),.056,6);
      if(i%3===1){
        const [a,b,c]=p(i/15);
        brackets.lathe(gold,a,b,c,[[-.27,0],[-.15,.067],[.046,.034]],6);
      }
    }
  }
  brackets.rod(gold,[0,3.48,0],[0,2.84,0],.062,7);
  const festoon=fitting(brackets,"Gilded vine");
  festoon.position.set(x,5.25,224.53);
  frame.add(festoon);
  const pendant=flower(frame,x,8.09,224.53,.888);
  const pod=flower(garden,5.29*metre,-6.46*metre,11.83*metre,2.13*metre);
  let bud=0;
  return (t,dt,eye,people)=>{
    updateCrown?.(eye);
    const f=read(people,dt,eye);
    bud=MathUtils.damp(bud,f,1.86,dt);
    pendant(t,f);
    pod(t,bud);
  };
}
