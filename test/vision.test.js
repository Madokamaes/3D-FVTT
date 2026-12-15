import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { projectVision, createVisionReader, nativeTerrainVisible } from "../src/vision.js";
import { projectSnapshot } from "../src/state.js";
import { VisionMaterials } from "../src/vision-material.js";
import { createController } from "../src/controller.js";

function fixture() {
  const calls = [], seen = { current: 400, explored: 600 };
  const actor = { testUserPermission: () => true };
  const tokens = [ { id: "a", actor, x: 100, y: 100, width: 1, height: 1 },
    { id: "b", actor, x: 550, y: 100, width: 1, height: 1 } ];
  const ctx = { game: { user: { id: "player", isGM: false }, world: { id: "w" }, socket: { connected: true } },
    canvas: { ready: true, scene: { id: "s", tokenVision: true, fog: { exploration: true },
      background: { src: "map.png" }, grid: { size: 100, distance: 5 }, tokens,
      walls: [{ id: "secret", c: [100, 0, 100, 300], door: 2, ds: 0 }] },
      dimensions: { sceneX: 100, sceneY: 200, sceneWidth: 800, sceneHeight: 600 },
      effects: { visionSources: { some: fn => fn({ active: true, isPreview: false }) } },
      visibility: { initialized: true, testVisibility(p, options) { calls.push([p, options]); return p.x < seen.current; } },
      fog: { isPointExplored: p => p.x < seen.explored },
      tokens: { get: id => ({ visible: id === "a", isVisible: id === "a" }) } } };
  return { ctx, calls, seen };
}
const pixel = (v, x, y = 1) => [...v.pixels.slice((y * v.width + x) * 4, (y * v.width + x) * 4 + 2)];

test("原生视野/探索对应亮、暗、黑，使用同一留白原点与格距；不写入/记录独立探索", () => {
  const { ctx, calls } = fixture(), before = JSON.stringify(ctx);
  const v = projectVision(ctx, { maxSide: 8 });
  assert.deepEqual(v.bounds, [8, 6]); assert.equal(v.width, 8); assert.equal(v.height, 6);
  assert.deepEqual(pixel(v, 0), [255, 255]); assert.deepEqual(pixel(v, 3), [0, 255]); assert.deepEqual(pixel(v, 7), [0, 0]);
  assert.ok(calls.every(([p, o]) => p.x >= 100 && p.y >= 200 && p.elevation === 0 && o.tolerance === 0 && o.object === null));
  assert.equal(JSON.stringify(ctx), before);
});

test("移出视线保留的暗区来自原生记录；关闭探索后仅当前区域显示", () => {
  const { ctx, seen } = fixture();
  seen.current = 100;
  assert.deepEqual(pixel(projectVision(ctx, { maxSide: 8 }), 0), [0, 255]);
  ctx.canvas.scene.fog.exploration = false;
  assert.deepEqual(pixel(projectVision(ctx, { maxSide: 8 }), 0), [0, 0]);
  ctx.canvas.scene.fog.exploration = true; seen.explored = 100;
  assert.deepEqual(pixel(projectVision(ctx, { maxSide: 8 }), 0), [0, 0]);
});

test("单格必须中心与四角全部可见，边界不通过线性插值扩大", () => {
  const { ctx, seen } = fixture(); seen.current = 150;
  assert.deepEqual(pixel(projectVision(ctx, { maxSide: 8 }), 0), [0, 255]);
  ctx.canvas.visibility.testVisibility = p => !(p.x === 150 && p.y === 350);
  assert.deepEqual(pixel(projectVision(ctx, { maxSide: 8 }), 0), [0, 255]);
});

test("失明/无视源、未初始化、异常与断线均不会揭开全图，GM 预览拒绝原生 GM 回退", () => {
  const { ctx } = fixture(); ctx.game.user.isGM = true; ctx.gmVisionPreview = true;
  ctx.canvas.effects.visionSources.some = () => false;
  ctx.canvas.visibility.testVisibility = () => true;
  const v = projectVision(ctx); assert.equal(v.mode, "masked"); assert.ok(v.pixels.every((b, i) => i % 4 === 3 ? b === 255 : b === 0));
  assert.equal(nativeTerrainVisible(ctx.canvas, { x: 0, y: 0 }), false);
  ctx.canvas.visibility.initialized = false; assert.equal(projectVision(ctx).mode, "blocked");
  ctx.canvas.visibility.initialized = true; ctx.canvas.effects.visionSources.some = () => true;
  ctx.canvas.visibility.testVisibility = () => { throw new Error("native failed"); };
  assert.equal(projectVision(ctx).mode, "blocked");
  ctx.game.socket.connected = false; assert.equal(projectSnapshot(ctx).key, null);
});

test("玩家不能用 GM 预览选项解除迷雾；原生关闭 tokenVision 后自动显示完整地图", () => {
  const { ctx } = fixture(); ctx.gmVisionPreview = true;
  let s = projectSnapshot(ctx); assert.equal(s.vision.mode, "masked"); assert.equal(s.visionPreviewAvailable, false);
  assert.equal(s.environment.geometryAllowed, false); assert.equal(s.environment.geometryMasked, true);
  assert.equal(s.environment.walls[0].door, 0); assert.equal(s.environment.background, "map.png");
  assert.deepEqual(s.tokens.map(t => t.id), ["a"]);
  ctx.canvas.visibility.initialized = false; s = projectSnapshot(ctx);
  assert.equal(s.environment.background, null); assert.equal(s.tokens.length, 0);
  ctx.canvas.scene.tokenVision = false; s = projectSnapshot(ctx);
  assert.equal(s.vision.mode, "off"); assert.equal(s.environment.background, "map.png");
  assert.equal(s.environment.geometryAllowed, true); assert.equal(s.environment.geometryMasked, false);
  ctx.canvas.scene.flags = { "fvtt-browser-3d": { publicGeometry: false } };
  assert.equal(projectSnapshot(ctx).environment.background, "map.png");
});

test("未设视野的原生场景不查询视源/探索，GM 遗留预览设置也不会加黑；缺失配置仍等待就绪", () => {
  const { ctx } = fixture(); ctx.canvas.scene.tokenVision = false; ctx.gmVisionPreview = true;
  ctx.canvas.effects = undefined;
  ctx.canvas.visibility.testVisibility = () => { throw Error("disabled vision must not be sampled"); };
  ctx.canvas.fog.isPointExplored = () => { throw Error("disabled fog must not be sampled"); };
  for (const gm of [false, true]) for (const exploration of [false, true]) {
    ctx.game.user.isGM = gm; ctx.canvas.scene.fog.exploration = exploration;
    const s = projectSnapshot(ctx);
    assert.equal(s.vision.mode, "off"); assert.equal(s.environment.background, "map.png");
    assert.equal(s.visionPreviewAvailable, false); assert.equal(s.visionPreview, false);
  }
  ctx.game.user.isGM = false; delete ctx.canvas.scene.tokenVision;
  assert.equal(projectSnapshot(ctx).vision.mode, "blocked");
  assert.equal(projectSnapshot(ctx).environment.background, null);
});

test("DM 原生开关立即撤换缓存：关闭探索不保留暗区，关闭视野展示地图，再开启恢复遮罩", () => {
  const { ctx } = fixture(), reader = createVisionReader({ now: () => 0, maxSide: 8 });
  ctx.visionReader = reader;
  const original = reader.read(ctx); assert.deepEqual(pixel(original, 3), [0, 255]);
  ctx.canvas.scene.fog.exploration = false;
  assert.deepEqual(pixel(reader.read(ctx), 3), [0, 0]);
  ctx.canvas.scene.tokenVision = false;
  assert.equal(projectSnapshot(ctx).environment.geometryAllowed, true);
  ctx.canvas.scene.tokenVision = true;
  const s = projectSnapshot(ctx); assert.equal(s.environment.geometryAllowed, false);
  assert.equal(s.vision.mode, "masked"); assert.deepEqual(pixel(s.vision, 3), [0, 0]);
});

test("GM 全场/人物预览可切换；人物预览过滤隐藏和视野外棋子，保留原生控制语义", () => {
  const { ctx } = fixture(); ctx.game.user.isGM = true;
  assert.equal(projectSnapshot(ctx).tokens.length, 2); assert.equal(projectSnapshot(ctx).vision.mode, "full");
  ctx.gmVisionPreview = true;
  let s = projectSnapshot(ctx); assert.deepEqual(s.tokens.map(t => t.id), ["a"]);
  assert.equal(s.environment.geometryAllowed, false); assert.equal(s.vision.exploration, false);
  ctx.canvas.scene.tokens[0].hidden = true; assert.equal(projectSnapshot(ctx).tokens.length, 0);
  ctx.gmVisionPreview = false; assert.equal(projectSnapshot(ctx).tokens.length, 2);
});

test("遮罩大小有界，缓存按场景/用户/权限隔离；门关闭与迷雾重置不沿用旧遮罩", () => {
  const { ctx, calls, seen } = fixture(); let time = 0;
  const reader = createVisionReader({ now: () => time });
  const first = reader.read(ctx), n = calls.length;
  assert.ok(first.width <= 64 && first.height <= 64); assert.ok(n <= 8321);
  assert.equal(reader.read(ctx), first); assert.equal(calls.length, n);
  time = 20_000; assert.equal(reader.read(ctx), first); assert.equal(calls.length, n);
  let clock = 0;
  const sliced = createVisionReader({now:()=>clock++,budgetMs:2});
  let cached = sliced.read(ctx);
  assert.equal(cached.withdrawing, true);
  assert.deepEqual(pixel(cached, 0, 0), [0, 0]);
  while (cached.sampling) cached = cached.advance();
  clock+=1_000; sliced.invalidate(false);
  const start=calls.length;
  const partial=sliced.read(ctx);
  assert.equal(partial.sampling,true);assert.equal(partial.pixels,cached.pixels);
  assert.ok(calls.length-start>0 && calls.length-start<n);
  let complete=partial;
  for(let i=0;i<2000 && complete.sampling;i++) complete=sliced.read(ctx);
  assert.notEqual(complete.pixels,cached.pixels);assert.deepEqual(complete.pixels,cached.pixels);
  sliced.invalidate(false);clock+=1_000;sliced.read(ctx);ctx.game.socket.connected=false;
  assert.equal(sliced.read(ctx).mode,"blocked");ctx.game.socket.connected=true;
  reader.invalidate(true); seen.current = 100; seen.explored = 100;
  const closed = reader.read(ctx); assert.notEqual(closed, first); assert.deepEqual(pixel(closed, 0), [0, 0]);
  ctx.game.user.id = "different"; assert.notEqual(reader.read(ctx), closed);
  const other = reader.read(ctx); ctx.canvas.scene.id = "different"; assert.notEqual(reader.read(ctx), other);
  ctx.game.socket.connected = false; assert.equal(reader.read(ctx).mode, "blocked");
  ctx.game.socket.connected = true; reader.clear(); assert.equal(reader.read(ctx).mode, "masked");
});

test("标准材质/线条按 world XZ 遮罩，GLB 侧壁/网格同一投影；未知丢弃，地面黑，门与模板仅当前视野", () => {
  const fog = new VisionMaterials(), group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); group.add(mesh);
  fog.bind(group); const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  mesh.material.onBeforeCompile(shader, {});
  assert.ok(shader.vertexShader.includes("modelMatrix * fvttSharedLocal"));
  assert.ok(shader.fragmentShader.includes("discard;")); assert.ok(shader.fragmentShader.includes("seen.g < 0.5"));
  assert.ok(shader.fragmentShader.indexOf("fvttVisionMode >") > shader.fragmentShader.indexOf("#include <colorspace_fragment>"));
  assert.equal(shader.uniforms.fvttVision, fog.uniforms.fvttVision);
  assert.equal(fog.texture.minFilter, THREE.NearestFilter); assert.equal(fog.texture.generateMipmaps, false);
  const door = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); fog.bind(door, { currentOnly: true });
  const d = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  door.material.onBeforeCompile(d, {}); assert.ok(d.fragmentShader.includes("seen.r < 0.5"));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); fog.bind(floor, { floor: true });
  const f = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  floor.material.onBeforeCompile(f, {}); assert.ok(f.fragmentShader.includes("gl_FragColor = vec4(0.0196"));
  fog.update(projectVision(fixture().ctx), 8, 6); assert.equal(fog.uniforms.fvttVisionMode.value, 1);
  fog.update({ mode: "blocked" }, 8, 6); assert.deepEqual([...fog.texture.image.data], [0, 0, 0, 255]);
  fog.update({ mode: "full", ready: true }, 8, 6); assert.equal(fog.uniforms.fvttVisionMode.value, 0);
  let disposed = false; fog.texture.addEventListener("dispose", () => { disposed = true; }); fog.dispose(); assert.equal(disposed, true);
  for (const obj of [mesh, door, floor]) { obj.geometry.dispose(); obj.material.dispose(); }
});

test("原生 fog explored 事件、切景与关闭正确解绑，不积累探索监听", () => {
  const oldCanvas = globalThis.canvas, fog = new EventTarget(), listeners = new Map(), frames = [];
  globalThis.canvas = { fog }; let invalidations = 0, reads = 0;
  const c = createController({ read: () => (++reads, { tokens: [] }), createView: () => ({ update() {}, dispose() {} }),
    hooks: { on: (name, fn) => (listeners.set(name, fn), name), off: name => listeners.delete(name) },
    timer: { setInterval: () => 1, clearInterval() {} }, frame: { requestAnimationFrame: fn => (frames.push(fn), 1), cancelAnimationFrame() {} },
    onPerceptionChange: () => invalidations++ });
  try {
    c.open(); fog.dispatchEvent(new Event("explored")); assert.equal(invalidations, 1);
    while (frames.length) frames.shift()(); assert.equal(reads, 2);
    listeners.get("canvasTearDown")(); const n = invalidations; fog.dispatchEvent(new Event("explored")); assert.equal(invalidations, n);
    listeners.get("canvasReady")(); fog.dispatchEvent(new Event("explored")); assert.ok(invalidations > n);
    c.close(); const after = invalidations; fog.dispatchEvent(new Event("explored")); assert.equal(invalidations, after); assert.equal(listeners.size, 0);
  } finally { c.close(); globalThis.canvas = oldCanvas; }
});
