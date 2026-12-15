// Single-source layout contract. This module never writes FVTT documents.
export const PACKAGE_FLAG = "fvtt-browser-3d";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = message => { throw new Error(message); };
const number = (x, low, high) => typeof x === "number" && Number.isFinite(x) && x >= low && x <= high;
const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const relative = value => typeof value === "string" && /^[a-zA-Z0-9_./-]+$/.test(value) && !value.startsWith("/") && !value.split("/").some(p => p === ".." || !p);
const fields = ["c", "door", "move", "sight", "light", "sound", "dir"];
// 可选语义默认保留旧包的完整阻挡，低掩体可仅阻挡移动。
const blockingFields = { blocksMovement: "move", blocksSight: "sight", blocksLight: "light", blocksSound: "sound" };
export const wallLayout = wall => Object.fromEntries(fields.map(key => [key, structuredClone(wall[key] ?? (key === "c" ? [] : 0))]));

const boolean = value => typeof value === "boolean";
const renderingFields = {
  coastalLight: boolean, livingLand: boolean, joinery: boolean, shadows: boolean,
  sunScale: value => number(value, .25, 4), moonScale: value => number(value, .25, 4),
  fogDensity: value => number(value, 0, .05), fogHeight: value => number(value, -50, 50),
  materialProfile: value => ["courtyard", "siege", "garrison", "default"].includes(value)
};

export function readSceneRendering(value) {
  if (!value || typeof value !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
  const entries = Object.entries(value);
  if (entries.some(([key, field]) => !Object.hasOwn(renderingFields, key) || !renderingFields[key](field))) return null;
  return Object.fromEntries(entries);
}

export function validateScenePackage(pkg) {
  if (pkg?.schema !== "fvtt-browser-3d.scene/1" || !identifier(pkg.id) || !identifier(pkg.revision)) fail("场景包版本或标识无效");
  if (typeof pkg.name !== "string" || !pkg.name || pkg.name.length > 200) fail("场景名称无效");
  const g = pkg.grid, b = pkg.bounds, v = pkg.visual;
  if (!g || (g.type !== undefined && ![0,1].includes(g.type)) || !Number.isInteger(g.size) || !number(g.size, 50, 1000) || !number(g.distance, .001, 1000) || !number(g.cellCm, 1, 100000)
    || typeof g.units !== "string" || g.units.length > 20) fail("格距或比例无效");
  if (!b || ![b.widthCells, b.depthCells].every(n => Number.isInteger(n) && number(n, 1, 672))
    || !Array.isArray(b.originCm) || b.originCm.length !== 3 || !b.originCm.every(n => number(n, -1e8, 1e8))) fail("场景边界无效");
  if (!v || v.coordinates !== "ue-gltf-meters" || !relative(v.glb) || !v.glb.endsWith(".glb")
    || !/^[a-f0-9]{64}$/.test(v.sha256)) fail("模型路径、坐标或校验值无效");
  if (v.topdown !== undefined && (!relative(v.topdown) || !/\.(png|jpe?g|webp)$/i.test(v.topdown))) fail("俯视底图必须为包内 PNG、JPEG 或 WebP");
  if (v.rendering !== undefined && !readSceneRendering(v.rendering)) fail("场景渲染配置无效");
  if (!Array.isArray(pkg.walls) || pkg.walls.length > 10000) fail("墙线数量无效");
  const ids = new Set();
  for (const w of pkg.walls) {
    if (!identifier(w.id) || ids.has(w.id)) fail("墙线标识重复或无效");
    ids.add(w.id);
    if (![0, 1, 2].includes(w.door) || !number(w.heightCm, 1, 100000)) fail("墙高或门类型无效");
    for (const key of Object.keys(blockingFields)) {
      if (w[key] !== undefined && typeof w[key] !== "boolean") fail("墙体阻挡标记必须为布尔值");
    }
    for (const p of [w.aCm, w.bCm]) {
      if (!Array.isArray(p) || p.length !== 2 || !p.every((n, i) => number(n, b.originCm[i], b.originCm[i] + [b.widthCells, b.depthCells][i] * g.cellCm))) fail("墙线超出场景边界");
    }
    if (same(w.aCm, w.bCm)) fail("墙线长度不能为零");
  }
  const staticIds = new Set(pkg.walls.filter(w => w.door === 0).map(w => w.id));
  if (!Array.isArray(v.staticWallIds) || new Set(v.staticWallIds).size !== v.staticWallIds.length
    || v.staticWallIds.some(id => !staticIds.has(id))) fail("静态模型不能烘焙动态门或未知墙线");
  return pkg;
}

export function compileScenePackage(pkg, { assetRoot = "fvtt3d-imports/ue-waystation-v1", sceneX = 0, sceneY = 0 } = {}) {
  validateScenePackage(pkg);
  if (!relative(assetRoot) || ![sceneX, sceneY].every(Number.isFinite)) fail("输出路径或场景偏移无效");
  const { grid: g, bounds: b } = pkg;
  const pixel = (p, i) => {
    const coordinate = (p[i] - b.originCm[i]) / g.cellCm * g.size + [sceneX, sceneY][i];
    // FVTT v13 persists Wall.c as integer pixels. Stabilize the source's
    // floating-point conversion before using the same native rounding, so the
    // document, import baseline and model binding survive a server round trip.
    const rounded = Math.round(Math.round(coordinate * 1e6) / 1e6);
    return rounded === 0 ? 0 : rounded;
  };
  const walls = pkg.walls.map(w => {
    const doc = { c: [pixel(w.aCm, 0), pixel(w.aCm, 1), pixel(w.bCm, 0), pixel(w.bCm, 1)], door: w.door, ds: 0,
      move: 20, sight: 20, light: 20, sound: 20, dir: 0 };
    if (doc.c[0] === doc.c[2] && doc.c[1] === doc.c[3]) fail("墙线取整后长度不能为零");
    for (const [source, target] of Object.entries(blockingFields)) doc[target] = w[source] === false ? 0 : 20;
    doc.flags = { [PACKAGE_FLAG]: { layout: { packageId: pkg.id, id: w.id, heightCm: w.heightCm, baseline: wallLayout(doc) } } };
    return doc;
  });
  const binding = { id: pkg.id, revision: pkg.revision, grid: structuredClone(g), bounds: structuredClone(b),
    ...(pkg.visual.vegetationLod ? { vegetationLod: structuredClone(pkg.visual.vegetationLod) } : {}),
    ...(pkg.visual.sky ? { sky: { ...pkg.visual.sky } } : {}),
    ...(pkg.visual.rendering !== undefined ? { rendering: readSceneRendering(pkg.visual.rendering) } : {}),
    src: `${assetRoot}/${pkg.visual.glb}`, sha256: pkg.visual.sha256, staticWallIds: [...pkg.visual.staticWallIds],
    walls: walls.map(w => ({ id: w.flags[PACKAGE_FLAG].layout.id, heightCm: w.flags[PACKAGE_FLAG].layout.heightCm, ...wallLayout(w) })) };
  return { name: pkg.name, width: b.widthCells * g.size, height: b.depthCells * g.size, padding: 0,
    grid: { type: g.type ?? 1, size: g.size, distance: g.distance, units: g.units }, tokenVision: true,
    background: { src: `${assetRoot}/${pkg.visual.topdown ?? "topdown.png"}` }, walls,
    flags: { [PACKAGE_FLAG]: { publicGeometry: false, scenePackage: binding } } };
}

// A dry-run, three-way comparison: source proposal vs last import vs live FVTT.
// No deletes, token writes, door-state resets or live mutations are issued.
export function planSceneUpdate(pkg, scene, dimensions = {}) {
  validateScenePackage(pkg);
  const old = scene.flags?.[PACKAGE_FLAG]?.scenePackage;
  const result = { packageId: pkg.id, revision: pkg.revision, creates: [], updates: [], conflicts: [], unchanged: [], removals: [], canApply: false };
  if (scene.flags?.[PACKAGE_FLAG]?.elevatedCombat || scene.flags?.[PACKAGE_FLAG]?.layeredFloors) {
    result.conflicts.push("场景已有分层高程规则，请连同高程配置一起准备更新"); return result;
  }
  if (old?.id !== pkg.id) { result.conflicts.push("场景尚未绑定此来源"); return result; }
  if (![0, 1].includes(scene.grid?.type) || !same(old.grid, pkg.grid) || !same(old.bounds, pkg.bounds)
    || scene.grid.size !== pkg.grid.size || scene.grid.distance !== pkg.grid.distance || scene.grid.units !== pkg.grid.units
    || scene.width !== pkg.bounds.widthCells * pkg.grid.size || scene.height !== pkg.bounds.depthCells * pkg.grid.size) {
    result.conflicts.push("边界或格距变化需要迁移，不能直接覆盖棋子位置"); return result;
  }
  const desired = compileScenePackage(pkg, { assetRoot: old.src.slice(0, old.src.lastIndexOf("/")), sceneX: dimensions.sceneX ?? 0, sceneY: dimensions.sceneY ?? 0 });
  // Backgrounds have no stored import baseline. A source filename change and a
  // manual FVTT edit cannot be distinguished safely, so neither is overwritten
  // or reported as a complete applicable update by this wall-only dry run.
  if (scene.background?.src !== desired.background.src)
    result.conflicts.push("FVTT 底图与来源不一致，需要单独核对；此预检不会替换底图");
  result.sceneUpdate = { [`flags.${PACKAGE_FLAG}.scenePackage`]: desired.flags[PACKAGE_FLAG].scenePackage };
  const managed = new Map();
  for (const w of scene.walls ?? []) {
    const binding = w.flags?.[PACKAGE_FLAG]?.layout;
    if (binding?.packageId !== pkg.id) continue;
    if (managed.has(binding.id)) result.conflicts.push(`重复来源标识：${binding.id}`);
    managed.set(binding.id, w);
  }
  for (const proposed of desired.walls) {
    const flag = proposed.flags[PACKAGE_FLAG].layout;
    const live = managed.get(flag.id);
    if (!live) {
      if (old.walls?.some(w => w.id === flag.id)) result.conflicts.push(`FVTT 中已删除：${flag.id}`);
      else result.creates.push(proposed);
      continue;
    }
    managed.delete(flag.id);
    const current = wallLayout(live), baseline = live.flags[PACKAGE_FLAG].layout.baseline, next = wallLayout(proposed);
    if (same(current, next)) {
      if (!same(current, baseline) || live.flags[PACKAGE_FLAG].layout.heightCm !== flag.heightCm) result.updates.push({ _id: live.id ?? live._id, [`flags.${PACKAGE_FLAG}.layout`]: flag });
      else result.unchanged.push(flag.id);
    }
    else if (!same(current, baseline)) result.conflicts.push(`FVTT 有手动修改，与导入结果冲突：${flag.id}`);
    else result.updates.push({ _id: live.id ?? live._id, ...next, [`flags.${PACKAGE_FLAG}.layout`]: flag });
  }
  result.removals = [...managed.keys()];
  if (result.removals.length) result.conflicts.push("源场景删除了构件，需要单独处理关联文档");
  result.canApply = result.conflicts.length === 0;
  return result;
}

// Return only an explicitly permitted, aligned visual. Door ds is intentionally
// excluded: it belongs to FVTT and must not invalidate or reload static meshes.
export function projectSceneAsset(scene, dimensions, allowed) {
  if (!allowed) return { asset: null, warning: null };
  const b = scene.flags?.[PACKAGE_FLAG]?.scenePackage;
  if (!b) return { asset: null, warning: null };
  const invalid = () => ({ asset: null, warning: "场景包与当前墙线或比例不一致，已回退规则示意；请检查同步冲突" });
  if (!b.grid || !b.bounds || !Array.isArray(b.walls) || b.walls.length > 10000 || !Array.isArray(b.staticWallIds) || typeof b.src !== "string"
    || !/^[a-f0-9]{64}$/.test(b.sha256) || b.walls.some(w => !identifier(w.id) || !number(w.heightCm, 1, 100000))
    || !number(b.grid.cellCm, 1, 100000) || !Array.isArray(b.bounds.originCm) || b.bounds.originCm.length !== 3
    || !b.bounds.originCm.every(Number.isFinite) || ![0, 1].includes(scene.grid?.type) || scene.grid.size !== b.grid.size
    || scene.grid.distance !== b.grid.distance || scene.grid.units !== b.grid.units
    || scene.width !== b.bounds.widthCells * b.grid.size || scene.height !== b.bounds.depthCells * b.grid.size
    || (dimensions.sceneX ?? 0) !== 0 || (dimensions.sceneY ?? 0) !== 0) return invalid();
  // v1 imported maps have padding=0. Existing padded scenes need a migration.
  const seen = new Map();
  for (const w of scene.walls ?? []) {
    const f = w.flags?.[PACKAGE_FLAG]?.layout;
    if (f?.packageId !== b.id) continue;
    if (seen.has(f.id)) return invalid();
    seen.set(f.id, w);
  }
  if (seen.size !== b.walls.length) return invalid();
  const staticIds = new Set();
  for (const expected of b.walls) {
    const live = seen.get(expected.id);
    if (!live) return invalid();
    seen.delete(expected.id);
    // Coordinates and rule fields are native primitive values. Read them
    // directly instead of cloning and serializing two layouts per wall.
    if (!Array.isArray(expected.c) || !Array.isArray(live.c) || expected.c.length !== 4 ||
        live.c.length !== 4 || expected.c.some((value, index) => value !== live.c[index])) return invalid();
    if (fields.some(field => field !== 'c' && (live[field] ?? 0) !== (expected[field] ?? 0))) return invalid();
    if (expected.door === 0) staticIds.add(expected.id);
  }
  if (b.staticWallIds.some(id => !staticIds.has(id))) return invalid();
  const rendering = readSceneRendering(b.rendering);
  return { asset: { packageId: identifier(b.id) ? b.id : null, src: b.src, sha256: b.sha256, revision: b.revision, cellCm: b.grid.cellCm,
    originCm: [...b.bounds.originCm], staticWallIds: [...b.staticWallIds],
    ...(rendering ? { rendering } : {}),
    ...(b.vegetationLod ? { vegetationLod: structuredClone(b.vegetationLod) } : {}),
    ...(b.sky && /^[a-zA-Z0-9_-]+\.hdr$/.test(b.sky.file) && /^[a-f0-9]{64}$/.test(b.sky.sha256) ? { sky: { file: b.sky.file, sha256: b.sky.sha256 } } : {}) }, warning: null };
}
