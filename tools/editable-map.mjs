// Offline export for the bundled static maps. No network, world or Foundry runtime.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('node tools/editable-map.mjs input.glb editable.glb');
const raw = readFileSync(input), end = 20 + raw.readUInt32LE(12);
const doc = JSON.parse(raw.subarray(20,end)), bin = raw.subarray(end+8);
const meshopt = 'EXT_meshopt_compression', ktx = 'KHR_texture_basisu';
if (doc.buffers.some(b=>b.uri) || doc.images?.some(i=>i.uri)) throw Error('Expected a self-contained GLB');
await MeshoptDecoder.ready;
const require = createRequire(import.meta.url);
const dir = dirname(require.resolve('three/addons/libs/basis/basis_transcoder.js'));
const module = {exports:{}};
// Three ships Basis as an Emscripten CommonJS factory in an ESM package.
new Function('module','exports','require','__dirname',readFileSync(join(dir,'basis_transcoder.js'),'utf8'))(
  module,module.exports,require,dir);
const basis = await module.exports({wasmBinary:readFileSync(join(dir,'basis_transcoder.wasm'))});
basis.initializeBasis();

function chunk(name, data) {
  const out = Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length);
  out.write(name,4);
  data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}
function png(bytes) {
  const image = new basis.KTX2File(bytes);
  try {
    const w=image.getWidth(), h=image.getHeight(), rgba=13;
    if (!w || !h || w*h>4096*4096 || !image.startTranscoding()) throw Error('Invalid or oversized texture');
    const data=Buffer.alloc(w*h*4);
    if (!image.transcodeImage(data,0,0,0,rgba,0,-1,-1)) throw Error('Basis transcode failed');
    const header=Buffer.alloc(13), rows=Buffer.alloc((w*4+1)*h);
    header.writeUInt32BE(w); header.writeUInt32BE(h,4); header[8]=8; header[9]=6;
    for(let y=0;y<h;y++) data.copy(rows,y*(4*w+1)+1,y*4*w,(y+1)*4*w);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
      chunk('IDAT',deflateSync(rows,{level:3})),chunk('IEND',Buffer.alloc(0))]);
  } finally { image.close(); image.delete(); }
}
const images = new Map(doc.images?.map(i=>[i.bufferView,i]));
const parts=[];
let size=0;
for (const [index,view] of doc.bufferViews.entries()) {
  const ext=view.extensions?.[meshopt], src=ext??view, offset=src.byteOffset??0;
  if(src.buffer!==0 || offset+src.byteLength>bin.length) throw Error('Invalid embedded buffer');
  let bytes=bin.subarray(offset,offset+src.byteLength);
  if(ext) {
    const decoded=Buffer.alloc(view.byteLength);
    MeshoptDecoder.decodeGltfBuffer(decoded,ext.count,ext.byteStride,bytes,ext.mode,ext.filter);
    bytes=decoded;
    delete view.extensions[meshopt];
    if(!Object.keys(view.extensions).length)delete view.extensions;
  }
  const image=images.get(index);
  if(image?.mimeType==='image/ktx2') {
    bytes=png(bytes);
    image.mimeType='image/png';
  }
  Object.assign(view,{buffer:0,byteOffset:size,byteLength:bytes.length});
  const padding=Buffer.alloc(-bytes.length&3);
  parts.push(bytes,padding);
  size+=bytes.length+padding.length;
}
for(const t of doc.textures??[]) if(t.extensions?.[ktx]) {
  t.source=t.extensions[ktx].source;
  delete t.extensions[ktx];
  if(!Object.keys(t.extensions).length) delete t.extensions;
}
for(const key of ['extensionsRequired','extensionsUsed']) if(doc[key]) {
  doc[key]=doc[key].filter(e=>e!==meshopt && e!==ktx);
  if(!doc[key].length) delete doc[key];
}
doc.buffers=[{byteLength:size}];
const json=Buffer.from(JSON.stringify(doc)), padding=Buffer.alloc(-json.length&3,32);
const header=Buffer.alloc(20), body=Buffer.alloc(8);
header.write('glTF'); header.writeUInt32LE(2,4);
header.writeUInt32LE(28+json.length+padding.length+size,8);
header.writeUInt32LE(json.length+padding.length,12); header.write('JSON',16);
body.writeUInt32LE(size); body.write('BIN',4);
writeFileSync(output,Buffer.concat([header,json,padding,body,...parts]),{flag:'wx'});
console.log(output, doc.meshes.length, 'meshes', images.size, 'images');
