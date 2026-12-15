import { PACKAGE_FLAG, wallLayout } from './scene-package.js';

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const finite = value => typeof value === 'number' && Number.isFinite(value);
const label = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const validBounds = value => value && finite(value.bottom) && finite(value.top) && value.top > value.bottom;
const restrictions = ['move', 'sight', 'light', 'sound'];
const nativeId = value => {
  let hash = 14695981039346656037n;
  for (const character of value) hash = BigInt.asUintN(64, (hash ^ BigInt(character.charCodeAt(0))) * 1099511628211n);
  return hash.toString(16).padStart(16, '0');
};

/** Authored height profiles are explicit rule data, never inferred from a GLB,
 * Token location or hidden map. This function only prepares native Wall updates.
 * Activation, persistence, roll adjudication and LOS remain native workflows. */
export function planElevatedCombat(profile, scene, { game, dimensions = {} } = {}) {
  if (game?.user?.isGM !== true) throw new Error('仅 GM 可预检高程墙体配置');
  if (!scene || scene.canUserModify?.(game.user, 'update') !== true) throw new Error('没有修改此场景的权限');
  if (profile?.version !== 1 || !label(profile.id) || !label(profile.packageId) || !label(profile.revision)
    || !Array.isArray(profile.sourceWalls) || profile.sourceWalls.length > 10000
    || !Array.isArray(profile.heightBands) || profile.heightBands.length > 1000) throw new Error('高程墙体配置无效');
  const binding = scene.flags?.[PACKAGE_FLAG]?.scenePackage;
  const plan = { profileId: profile.id, sceneId: scene.id ?? scene._id, updates: [], creates: [], conflicts: [],
    sceneUpdate: {}, canApply: false, requiredModules: ['wall-height', 'levels'],
    requiredMidiSettings: { 'optionalRules.wallsBlockRange': 'centerLevels', 'optionalRules.distanceIncludesHeight': true } };
  if (binding?.id !== profile.packageId || binding.revision !== profile.revision
    || !equal(binding.grid, profile.grid) || !equal(binding.bounds, profile.bounds)
    || ![0, 1].includes(scene.grid?.type) || scene.grid.size !== profile.grid?.size || scene.grid.distance !== profile.grid?.distance
    || scene.grid.units !== profile.grid?.units || scene.width !== profile.bounds?.widthCells * profile.grid.size
    || scene.height !== profile.bounds?.depthCells * profile.grid.size
    || (dimensions.sceneX ?? 0) !== 0 || (dimensions.sceneY ?? 0) !== 0
    || (scene.flags?.[PACKAGE_FLAG]?.groundElevation ?? 0) !== 0) {
    plan.conflicts.push('场景来源、版本、格距、原点或地面高程不匹配'); return plan;
  }
  const previous = scene.flags?.[PACKAGE_FLAG]?.elevatedCombat;
  if (previous && (previous.version !== 1 || previous.profileId !== profile.id)) {
    plan.conflicts.push('场景已有另一套高程墙体配置'); return plan;
  }
  const walls = [...(scene.walls ?? [])], managed = new Map(), ids = new Map(), sourceIds = new Set(), bandIds = new Set();
  for (const wall of walls) {
    const id = wall.id ?? wall._id; ids.set(id, wall);
    const layout = wall.flags?.[PACKAGE_FLAG]?.layout;
    if (layout?.packageId !== binding.id) continue;
    if (managed.has(layout.id)) plan.conflicts.push(`重复来源墙体：${layout.id}`);
    managed.set(layout.id, wall);
  }
  for (const source of profile.sourceWalls) {
    if (!label(source.id) || sourceIds.has(source.id) || !validBounds(source.bounds)
      || !Array.isArray(source.native?.c) || source.native.c.length !== 4 || !source.native.c.every(Number.isInteger)
      || restrictions.some(key => ![0, 20].includes(source.native[key]))) throw new Error('来源墙体或高度范围无效');
    sourceIds.add(source.id);
    const live = managed.get(source.id), expected = binding.walls?.find(wall => wall.id === source.id);
    if (!live || !expected) { plan.conflicts.push(`缺少来源墙体：${source.id}`); continue; }
    const current = wallLayout(live), original = source.native;
    if (source.restrictions) throw new Error('高程配置不能改变原有移动、门或墙体限制');
    if (!equal(current, original)
      || !equal(current, wallLayout(expected)) || !equal(current, live.flags[PACKAGE_FLAG].layout.baseline)) {
      plan.conflicts.push(`来源墙体已被手动修改：${source.id}`); continue;
    }
    const height = live.flags?.['wall-height'];
    if (height && ((height.bottom !== undefined && height.bottom !== source.bounds.bottom)
      || (height.top !== undefined && height.top !== source.bounds.top))) {
      plan.conflicts.push(`墙体已有不同高度：${source.id}`); continue;
    }
    const update = { _id: live.id ?? live._id };
    if (height?.bottom !== source.bounds.bottom) update['flags.wall-height.bottom'] = source.bounds.bottom;
    if (height?.top !== source.bounds.top) update['flags.wall-height.top'] = source.bounds.top;
    if (Object.keys(update).length > 1) plan.updates.push(update);
  }
  if (sourceIds.size !== managed.size || sourceIds.size !== binding.walls?.length)
    plan.conflicts.push('来源墙体清单不完整，不能部分改变遮挡');
  const width = scene.width, height = scene.height;
  for (const band of profile.heightBands) {
    if (!label(band.id) || bandIds.has(band.id) || !validBounds(band)
      || !Array.isArray(band.c) || band.c.length !== 4 || !band.c.every(Number.isInteger)
      || band.c.some((value, index) => value < 0 || value > (index % 2 ? height : width))
      || (band.c[0] === band.c[2] && band.c[1] === band.c[3])) throw new Error('视线墙段坐标或高度无效');
    bandIds.add(band.id);
    const marker = { version: 1, packageId: binding.id, profileId: profile.id, id: band.id };
    const proposed = { _id: nativeId(`${profile.id}/${band.id}`), c: [...band.c], move: 20, sight: 20,
      light: 20, sound: 20, door: 0, ds: 0, dir: 0,
      flags: { 'wall-height': { bottom: band.bottom, top: band.top }, [PACKAGE_FLAG]: { heightBand: marker } } };
    const live = ids.get(proposed._id);
    if (!live) { plan.creates.push(proposed); ids.set(proposed._id, proposed); }
    else if (!equal(live.flags?.[PACKAGE_FLAG]?.heightBand, marker)
      || !equal(wallLayout(live), wallLayout(proposed)) || !equal(live.flags?.['wall-height'], proposed.flags['wall-height']))
      plan.conflicts.push(`视线墙段标识冲突或被手动修改：${band.id}`);
  }
  const oldBands = walls.filter(wall => wall.flags?.[PACKAGE_FLAG]?.heightBand?.profileId === profile.id);
  if (oldBands.some(wall => !bandIds.has(wall.flags[PACKAGE_FLAG].heightBand.id))) plan.conflicts.push('已有高程墙段不在来源清单，不能自动删除');
  plan.sceneUpdate = { [`flags.${PACKAGE_FLAG}.elevatedCombat`]: { version: 1, profileId: profile.id }, 'flags.wall-height.advancedVision': true };
  plan.canApply = plan.conflicts.length === 0;
  return plan;
}

export function isHeightBand(wall, scene) {
  const marker = wall.flags?.[PACKAGE_FLAG]?.heightBand, profile = scene.flags?.[PACKAGE_FLAG]?.elevatedCombat;
  return profile?.version === 1 && marker?.version === 1 && marker.profileId === profile.profileId
    && marker.packageId === scene.flags?.[PACKAGE_FLAG]?.scenePackage?.id && wall.move === 20 && wall.door === 0;
}
