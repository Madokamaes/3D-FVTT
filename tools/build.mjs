import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdir, cp, copyFile, readFile, writeFile, readdir, mkdtemp, rename, realpath, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { grain } from '../src/joinery-grain.js';
import { makeMasks } from './masks.mjs';

const three = resolve(dirname(createRequire(import.meta.url).resolve('three')), '..');
await mkdir('dist',{recursive:true});
if (await realpath('dist') !== join(await realpath('.'),'dist')) throw Error('Unexpected dist path');
const out = await mkdtemp('dist/build-');
const scripts = join(out,'scripts'), runtime = join(out,'assets/runtime');
await mkdir(runtime,{recursive:true});
await cp('module',out,{recursive:true});
await cp('media/characters',join(out,'characters'),{recursive:true});
await cp('media/audio',join(out,'audio'),{recursive:true});
for (const file of ['LICENSE','Apache-2.0.txt','Meshoptimizer-LICENSE.txt','THIRD_PARTY.md','MAP-LICENSE.md'])
  await copyFile(file,join(out,file));
await copyFile(join(three,'LICENSE'),join(out,'THREE-LICENSE.txt'));
await cp(join(three,'examples/jsm/libs/basis'),join(out,'libs/basis'),{recursive:true});
const options = {outdir:scripts, bundle:true, format:'esm', minify:true, target:'es2022', legalComments:'eof'};
const entries = ['./native-entry.js','./view-entry.js'];
await build({...options,entryPoints:['src/main.js'],external:entries,splitting:true});
await build({...options,entryPoints:entries.map(e=>'src/'+e.slice(2)),splitting:true});
await build({...options,entryPoints:['src/sky-hdr-worker.js']});
for (const file of ['data/flight-rosarium.json','planting.json','meadow-soil.json'])
  await copyFile('src/'+file,join(runtime,file.split('/').at(-1)));
await writeFile(join(runtime,'spell-masks.json'),JSON.stringify(makeMasks()));
await writeFile(join(runtime,'joinery-grain.json'),JSON.stringify(grain));

const npc = join(out,'characters/townsfolk');
execFileSync(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),[
  '-B','tools/constantinople/landmarks/cast.py'
],{stdio:'inherit'});
await mkdir(npc,{recursive:true});
const {models} = JSON.parse(await readFile('artifacts/cast/catalog.json'));
const rows = JSON.parse(await readFile('src/data/townsfolk.json'));
for (const row of rows) {
  const model = models.find(m => 'town-'+m.id===row.id);
  await copyFile(join('artifacts/cast',model.file),join(npc,row.file));
  model.model.src = 'modules/fvtt-browser-3d/characters/townsfolk/'+row.file;
  Object.assign(model.model,{clips:row.clips,showBase:false,fitWidth:false,preciseFit:true});
}
await copyFile('assets/npc-library/fine/CC0.md',join(npc,'CC0.md'));
await writeFile(join(npc,'catalog.json'),JSON.stringify({models},null,2));
await copyFile('assets/npc-library/SOURCES.md',join(npc,'SOURCES.md'));

// A source checkout is sufficient for play. The optional city data can be
// copied directly from the matching release into assets/ before building.
if ((await readdir('assets')).includes('city-rooms')) {
  // Only stage the community map. Never include historical boards, editor
  // backups or unrelated assets placed alongside the optional download.
  const files = JSON.parse(await readFile('tools/map-files.json'));
  for (const [file,digest] of Object.entries(files)) {
    const dest = join(out,'assets',file);
    await mkdir(dirname(dest), {recursive:true});
    await copyFile(join('assets',file),dest);
    if (createHash('sha256').update(await readFile(dest)).digest('hex') !== digest)
      throw Error('Map input differs from the community release: '+file);
  }
  await copyFile('src/data/city-canopy.json',join(out,'assets/city-canopy/sources.json'));
  await copyFile('src/data/city-outcrop.json',join(out,'assets/city-outcrop.json'));
} else console.log('Building without the optional city files.');
const target = 'dist/fvtt-browser-3d';
await rm(target,{recursive:true,force:true});
await rename(out,target);
console.log('Built '+target);
