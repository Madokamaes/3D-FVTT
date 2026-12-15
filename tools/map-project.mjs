// Local authoring only. Files are written into a new directory, never to a world.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { compileScenePackage } from '../src/scene-package.js';

const [command, input, output, glb, plan, root] = process.argv.slice(2);
const json = (name, value) => writeFileSync(join(output,name), JSON.stringify(value,null,2)+'\n',{flag:'wx'});
if (command==='unpack' && input && output) {
  const docs = JSON.parse(gunzipSync(readFileSync(input)));
  mkdirSync(output);
  for (const [index, scene] of docs.entries()) {
    const map=scene.flags['fvtt-browser-3d'].scenePackage;
    json('scene-'+index+'.json',scene);
    json('layout-'+index+'.json',{
      schema:'fvtt-browser-3d.scene/1',id:'remix-'+index,revision:'r1',
      name:scene.name+' · Remix',grid:scene.grid.type===0?{...map.grid,type:0}:map.grid,
      bounds:map.bounds,
      walls:map.walls.map(w=>{
        const point=i=>[0,1].map(k=>map.bounds.originCm[k]+w.c[i+k]*map.grid.cellCm/map.grid.size);
        return {id:w.id,door:w.door,heightCm:w.heightCm,aCm:point(0),bCm:point(2),
          blocksMovement:!!w.move,blocksSight:!!w.sight,blocksLight:!!w.light,blocksSound:!!w.sound};
      })
    });
  }
} else if (command==='build' && root && plan && glb) {
  const layout=JSON.parse(readFileSync(input));
  const model=readFileSync(glb);
  const end=20+model.readUInt32LE(12);
  const doc=JSON.parse(model.subarray(20,end));
  if(model.toString('ascii',0,4)!=='glTF' || model.readUInt32LE(4)!==2 || model.readUInt32LE(8)!==model.length ||
     model.length>256*1024*1024 || doc.buffers.some(b=>b.uri) || doc.images?.some(i=>i.uri))
    throw Error('Use a self-contained GLB 2.0 up to 256 MiB');
  const topdown='topdown'+extname(plan).toLowerCase();
  const pkg={...layout,visual:{glb:'scene.glb',topdown,coordinates:'ue-gltf-meters',
    sha256:createHash('sha256').update(model).digest('hex'),
    staticWallIds:layout.walls.filter(w=>!w.door).map(w=>w.id)}};
  const scene=compileScenePackage(pkg,{assetRoot:root});
  mkdirSync(output);
  copyFileSync(plan,join(output,topdown));
  writeFileSync(join(output,'scene.glb'),model);
  json('scene-package.json',pkg);
  json('fvtt-scene.json',scene);
} else throw Error('unpack layout.bin NEW_DIR | build layout.json NEW_DIR model.glb plan.webp fvtt3d-imports/my-map');
