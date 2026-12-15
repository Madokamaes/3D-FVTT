import * as THREE from "three";
import { addDistantTier, frameLots } from "./city-streets.js";

const half=Math.PI/2, cell=1.524;
const districts={
  court:["Lancet","Rose","Finial","Acanthus","Anthemion"],
  basin:["Acanthus","Archivolt","Baluster","Finial"],
  water:["Spillway","Archivolt","Anthemion"]
};

// One asset can serve multiple districts. Its mesh and texture remain shared
// while the court and basin ornament can be culled separately at distance.
export function placeMasonry(templates,groups,stone) {
  const batches=[];
  const placements={};
  for(const [key,names] of Object.entries(districts)){
    placements[key]=Object.fromEntries(names.map(name=>[name,[]]));
  }
  function place(key,name,x,y,z,angle=0,w=1,h=1,d=1) {
    const matrix=new THREE.Matrix4().makeRotationY(angle);
    matrix.scale(new THREE.Vector3(w,h,d));
    matrix.setPosition(x*cell,y*cell,z*cell);
    placements[key][name].push(matrix);
  }
  const court=(...args)=>place("court",...args);
  for(const s of [-1,1])for(let i=-2;i<=2;i++){
    const x=-31+s*6.25,z=i*5.4;
    for(let j=-1;j<=1;j++){
      const h=15.23-.91*Math.abs(j);
      court("Lancet",x+s*.211,10,z+1.14*j,s*half,.955,(h-10)/4.224,.81);
    }
    court("Rose",x+s*.351,17.42,z,s*half,.94,.94,.97);
    for(const side of [-1,1]){
      court("Anthemion",x+s*.443,9.336,z+1.35*side,s*half,.99,.79,.66);
      court("Finial",x,15.64,z+2.28*side,0,1.05,1.42,1.05);
    }
  }
  for(let j=-5;j<=5;j++)court("Acanthus",23.91,8.42,j*2.35,0,1.06,1,1.06);
  const basin=(...args)=>place("basin",...args);
  for(let i=0;i<4;i++)for(let j=0;j<5;j++){
    if(j>1&&i<2)continue;
    const x=5.41*(i-1.5),z=5.62*j;
    basin("Acanthus",x,2.435,z,0,1.36,.745,1.36);
    for(const s of [-1,1]){
      if(i!==3)basin("Archivolt",x+2.705,5.46,z+s*.419,s>0?0:Math.PI,1,.872,.81);
      if(j<(i<2?1:4))basin("Archivolt",x+s*.406,5.47,z+2.81,s*half,5.62/5.41,.869,.79);
    }
  }
  for(const s of [-1,1]){
    // Old coping runs down the sides. Leave gaps facing both colonnades.
    for(let i=0;i<10;i++)basin("Baluster",s*11.077,2.432,11.26+(i-4.5)*2.79,s*half,2.79/2.7,.91,.91);
    for(let j=0;j<=10;j+=2)basin("Finial",s*11.077,2.432,11.26+(j-5)*2.79,0,.93,.78,.93);
    place("water","Spillway",s*5.41,19.192,1.392);
    for(let j=-2;j<=1;j++){
      const x=5.41*(j+.5);
      for(let k=0;k<2;k++)place("water","Anthemion",x,12.1+.58*k,s*.936,s>0?0:Math.PI,.57,1,.9);
    }
  }
  for(let i=-31;i<=1;i++){
    if([-25,-16,-7].includes(i))continue;
    for(const s of [-1,1])place("water","Archivolt",5.41*i,16.25,s*1.298,s>0?0:Math.PI);
  }
  for(const [key,inventory] of Object.entries(placements)){
    for(const [name,transforms] of Object.entries(inventory)){
      const prototype=templates.get(name);
      if(!prototype)continue;
      const batch=new THREE.InstancedMesh(prototype.geometry,prototype.material,transforms.length);
      batch.name="Loggia_"+key+"_"+name;
      batch.userData.sceneShadowReceiver=false;
      batch.userData.sceneShadowBackdropReceiver=true;
      batch.raycast=()=>{};
      transforms.forEach((m,i)=>batch.setMatrixAt(i,m));
      groups[key].add(batch);
      const entry={mesh:batch};
      batches.push(entry);
      addDistantTier(batches,entry,stone?.get(name),key==="water"?112:81);
    }
  }
  return frameLots(batches);
}
