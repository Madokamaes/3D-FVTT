// Create a metric whitebox for the south gate exercise using the same wall lines as FVTT.
import {readFileSync,writeFileSync} from 'node:fs';
import {Scene,BoxGeometry,Mesh,MeshStandardMaterial} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const layout=JSON.parse(readFileSync(process.argv[2] ?? 'examples/constantinople/gate-layout.json'));
const {widthCells,depthCells}=layout.bounds;
const width=widthCells*layout.grid.cellCm/100,depth=depthCells*layout.grid.cellCm/100;
const scene=new Scene();
function add(name,geometry,color){
  const m=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.95}));
  m.name=name;
  scene.add(m);
}
add('Yard',new BoxGeometry(width,.12,depth).translate(width/2,-.06,depth/2),0xbca990);
const stone=[];
for (const {aCm,bCm,heightCm,door} of layout.walls) {
  if(door) continue;
  const [x,z]=aCm.map(n=>n/100), [u,v]=bCm.map(n=>n/100);
  const h=heightCm/100;
  stone.push(new BoxGeometry(Math.hypot(u-x,v-z),h,.19)
    .rotateY(-Math.atan2(v-z,u-x)).translate((u+x)/2,h/2,(v+z)/2));
}
add('Masonry',mergeGeometries(stone),0xb1b9c3);
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result=await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const bytes=await new GLTFExporter().parseAsync(scene,{binary:true});
writeFileSync('scene.glb',new Uint8Array(bytes),{flag:'wx'});
