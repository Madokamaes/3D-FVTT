import { STAFF } from './alice-motion.js';
import { modelDescriptor } from './scene.js';
import townsfolk from './data/townsfolk.json' with { type: 'json' };

export const CHARACTER_LIBRARY = Object.freeze(
  [Object.freeze({id:'alice', label:'爱丽丝 · 蔷薇星仪', file:'alice.glb', height:1.63593, yaw:0, preciseFit:true,
    sha256:STAFF,
    clips:{idle:'idle',walk:'walk',cast:'cast',heal:'heal',melee:'melee',ranged:'ranged'}}),
  ...townsfolk.map(row => Object.freeze({...row, directory: 'townsfolk', preciseFit: true, yaw: 0}))]
);

export function libraryCharacterModel(id, assetRoot = null) {
  const entry = CHARACTER_LIBRARY.find(item => item.id === id);
  if (!entry) return null;
  assetRoot ??= `modules/fvtt-browser-3d/characters${entry.directory ? `/${entry.directory}` : ''}`;
  if (typeof assetRoot !== 'string' || !assetRoot) return null;
  return modelDescriptor({ src: `${assetRoot.replace(/\/+$/, '')}/${entry.file}`, height: entry.height,
    yaw: entry.yaw, sha256:entry.sha256, fitWidth: false, showBase: false, preciseFit: entry.preciseFit, clips: entry.clips,weaponRig:entry.weaponRig });
}
