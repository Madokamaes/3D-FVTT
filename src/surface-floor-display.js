import * as THREE from 'three';
import {levelFloorRectangles} from './level-floors.js';
import {createBoardGrid} from './board-grid.js';

// Only explicit, public topology drives these fallback meshes. They never
// participate in native movement, LOS, cost or the pointer's floor resolver.
export function createSurfaceFloorDisplay(navigation, {showGrid = true} = {}) {
  if(navigation?.version!==2)return null;
  const plans=[];
  for(const [index,level] of navigation.levels.entries())for(const ceiling of [false,true]){
    if(ceiling&&!level.ceiling)continue;
    const data=!ceiling&&!level.slab?{...level,slab:{thickness:.01,openings:[]}}:level;
    for(const rect of levelFloorRectangles(data,navigation,{ceiling})){
      plans.push({levelId:level.id,index,ceiling,...rect});
      if(plans.length>1000)throw new Error('楼层示意面超过 1000 段，请使用已对齐的场景模型');
    }
  }
  const links=navigation.links??[];
  if(links.length>1000)throw new Error('楼梯示意超过 1000 处，请使用已对齐的场景模型');
  const group=new THREE.Group();group.name='楼板、屋顶与楼梯';
  const palette=[0x52654f,0x98784e,0x547f92,0x817294],materials=new Map();
  const material=(key,color)=>{
    if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.9}));
    return materials.get(key);
  };
  const y=height=>(height-navigation.baseElevation)/navigation.distance;
  const box=(width,height,depth,position,mat,parent=group)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),mat);
    mesh.position.set(...position);parent.add(mesh);return mesh;
  };
  for(const rect of plans){
    const thickness=(rect.top-rect.bottom)/navigation.distance;
    const mesh=box(rect.width,thickness,rect.depth,
      [rect.x+rect.width/2,y((rect.bottom+rect.top)/2),rect.y+rect.depth/2],
      material(rect.ceiling?'roof':rect.index,rect.ceiling?0x394650:palette[rect.index%palette.length]));
    mesh.name=rect.ceiling?'屋顶':navigation.levels[rect.index].label;
    mesh.userData.surfaceLevelId=rect.levelId;
    mesh.userData.surfaceCeiling=rect.ceiling;
    if(!rect.ceiling && showGrid){
      const grid=createBoardGrid(rect.width,rect.depth,{majorEvery:0});
      grid.position.set(rect.x,y(rect.top),rect.y);group.add(grid);
    }
  }
  const metal=links.length?material('rail',0xc4c5bc):null;
  const steps=links.length?material('stairs',0xd6ab61):null;
  for(const link of links){
    const endpoints=[link.from,link.to].map(point=>{
      const level=navigation.levels.find(level=>level.id===point.levelId);
      return {x:point.cell[0]+.5,z:point.cell[1]+.5,y:y(level.heights[point.cell[1]][point.cell[0]])};
    }).sort((a,b)=>a.y-b.y);
    const [a,b]=endpoints,rise=b.y-a.y;
    const stairs=new THREE.Group();stairs.name=`${link.kind==='stairs'?'楼梯':'梯子'} ${link.id}`;
    stairs.userData.surfaceLinkId=link.id;group.add(stairs);
    const count=Math.max(4,Math.min(32,Math.ceil(rise/.13)));
    if(link.kind==='stairs'&&a.x===b.x&&a.z===b.z){
      // A same-cell vertical link is shown as a compact spiral staircase, not
      // an invented diagonal flight crossing neighbouring walkable cells.
      box(.06,rise,.06,[a.x,a.y+rise/2,a.z],metal,stairs);
      for(let i=1;i<=count;i++){
        const angle=(i/count)*Math.PI*2;
        const tread=box(.38,.055,.24,[a.x+Math.cos(angle)*.25,a.y+rise*i/count-.0275,a.z+Math.sin(angle)*.25],steps,stairs);
        tread.rotation.y=-angle;
      }
    }else{
      const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
      const angle=length?Math.atan2(dx,dz):0;
      for(let i=1;i<=count;i++){
        const t=i/count,mesh=box(.65,.055,link.kind==='stairs'?Math.max(.18,length/count):.07,
          [a.x+dx*t,a.y+rise*t-.0275,a.z+dz*t],steps,stairs);mesh.rotation.y=angle;
      }
      for(const side of [-1,1]){
        const start=new THREE.Vector3(a.x+Math.cos(angle)*side*.34,a.y,a.z-Math.sin(angle)*side*.34);
        const end=new THREE.Vector3(b.x+Math.cos(angle)*side*.34,b.y,b.z-Math.sin(angle)*side*.34);
        const direction=end.clone().sub(start);
        const rail=box(.05,direction.length(),.05,start.clone().add(end).multiplyScalar(.5).toArray(),metal,stairs);
        rail.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
      }
    }
  }
  return group;
}
