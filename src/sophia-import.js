import { sha256BytesAsync } from './integrity.js';
import { prepareSophiaStairs } from './sophia-stairs.js';
import rooms from './data/city-rooms.json' with {type:'json'};

let importing = false;
const ids = ['F3DCity086000001','F3DHall086000001'];
const root = 'modules/fvtt-browser-3d/assets/city-rooms/';

// Keep the six native Region links within this pair of inactive scenes.
export async function importConstantinople(game) {
  function authorize() {
    if (!game.ready || !game.user?.isGM || !game.socket?.connected) throw Error('需要已连接的 GM。');
    if (ids.some(id => game.scenes.has(id))) throw Error('场景已存在，请在场景目录查看君士坦丁堡和圣索菲亚大教堂。');
  }
  authorize();
  if (importing) throw Error('正在导入君士坦丁堡。');
  importing = true;
  try {
    async function get(path, method = 'GET') {
      const result = await fetch(foundry.utils.getRoute(path), {method, cache:'no-store'});
      if (!result.ok || result.headers.get('content-type')?.includes('text/html')) throw Error('缺少地图资源 '+path);
      return result;
    }
    const bytes = await (await get(root+'layout.bin')).arrayBuffer();
    if (bytes.byteLength !== rooms.layout.bytes || await sha256BytesAsync(new Uint8Array(bytes)) !== rooms.layout.sha256)
      throw Error('地图与模组版本不匹配。');
    const scenes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    const paths = new Set([root+'halls.glb',root+'people.glb']);
    if (scenes.length !== 2) throw Error('场景数量不符。');
    for (const [i, scene] of scenes.entries()) {
      const pkg = scene.flags?.['fvtt-browser-3d']?.scenePackage;
      if (scene._id !== ids[i] || scene.active !== false || scene.navigation !== false || scene.tokens.length ||
          scene.regions.length !== 3 || pkg?.revision !== [rooms.revision,'sophia-0700'][i]) throw Error('场景信息不符。');
      paths.add(pkg.src);
      paths.add(scene.background.src);
      for (const region of scene.regions) {
        const dest = region.behaviors[0].system.destination;
        if (!scenes[1-i].regions.some(r => dest === 'Scene.'+ids[1-i]+'.Region.'+r._id))
          throw Error('场景之间的入口不完整。');
      }
    }
    await Promise.all([...paths].map(path => get(path,'HEAD')));
    prepareSophiaStairs(scenes[1]);
    authorize();
    const docs = await foundry.documents.Scene.implementation.createDocuments(scenes,{keepId:true,keepEmbeddedIds:true});
    for (const scene of scenes) {
      const doc = docs.find(d => d.id === scene._id);
      for (const region of scene.regions) {
        const b = region.behaviors[0], actual = doc?.regions.get(region._id)?.behaviors.get(b._id);
        if (actual?.system?.destination !== b.system.destination || !actual.system.choice || actual.disabled)
          throw Error('请核对场景目录中的通道 '+region.name);
      }
    }
    return docs;
  } finally { importing = false; }
}
