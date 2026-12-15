// Run from the repository root. The input is the paired Release scene file.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { compileScenePackage } from '../../src/scene-package.js';

const read = p => readFileSync(p);
const save = (p, value) => writeFileSync(p, JSON.stringify(value, null, 2) + '\n', {flag:'wx'});
const [, , command, file] = process.argv;
if (command === 'extract') {
  const [city] = JSON.parse(gunzipSync(read(file ?? 'assets/city-rooms/layout.bin')));
  const map = city.flags['fvtt-browser-3d'].scenePackage;
  if (map.id !== 'constantinople-city' || map.revision !== 'city-rooms-1') throw Error('请选择 0.87.0 城区布局');
  const grid = map.grid, left = 152, top = 577, widthCells = 40, depthCells = 44;
  const xy = (px, py) => [(px/grid.size-left)*grid.cellCm, (py/grid.size-top)*grid.cellCm]
    .map(n => Number(n.toFixed(4)));
  const walls = [];
  // Clip axis-aligned boundary segments to the practice area.
  for (const w of city.walls) {
    const [x,y,u,v] = w.c;
    const a = xy(x,y), b = xy(u,v), max = [widthCells*grid.cellCm,depthCells*grid.cellCm];
    const inside = p => p.every((n,i)=>n>=0 && n<=max[i]);
    if (!inside(a) || !inside(b)) {
      if (w.door || (x!==u && y!==v)) continue;
      if (max.some((m,i)=>Math.min(a[i],b[i])>m || Math.max(a[i],b[i])<0)) continue;
      for (const p of [a,b]) for (let i=0;i<2;i++) p[i]=Math.max(0,Math.min(p[i],max[i]));
    }
    if (a[0]===b[0] && a[1]===b[1]) continue;
    const {id,heightCm}=w.flags['fvtt-browser-3d'].layout;
    walls.push({id,aCm:a,bCm:b,heightCm,door:w.door,blocksMovement:!!w.move,
      blocksSight:!!w.sight,blocksLight:!!w.light,blocksSound:!!w.sound});
  }
  save('gate-layout.json',{schema:'fvtt-browser-3d.scene/1',id:'gate-study',name:'君士坦丁堡 · 南门练习',
    revision:'r1',grid,bounds:{originCm:[0,0,0],widthCells,depthCells},walls});
} else if (command === 'compile') {
  const layout=JSON.parse(read(file ?? 'examples/constantinople/gate-layout.json'));
  if (!existsSync('topdown.png')) throw Error('请先导出 topdown.png');
  const sha256=createHash('sha256').update(read('scene.glb')).digest('hex');
  const pkg={...layout,visual:{coordinates:'ue-gltf-meters',glb:'scene.glb',topdown:'topdown.png',sha256,
    staticWallIds:layout.walls.filter(w=>!w.door).map(w=>w.id)}};
  const scene=compileScenePackage(pkg,{assetRoot:'fvtt3d-imports/gate-study'});
  if (existsSync('scene-package.json')||existsSync('fvtt-scene.json')) throw Error('请先收好上一版输出');
  save('scene-package.json',pkg);
  save('fvtt-scene.json',scene);
} else {
  const layout=JSON.parse(read(file ?? 'examples/constantinople/gate-layout.json'));
  const {size,cellCm}=layout.grid;
  console.table(layout.walls.filter(w=>w.door).map(w=>({id:w.id,
    pixels:[...w.aCm,...w.bCm].map(n=>Math.round(n*size/cellCm)).join(', '),
    widthCells:+(Math.hypot(w.aCm[0]-w.bCm[0],w.aCm[1]-w.bCm[1])/cellCm).toFixed(4)})));
}

