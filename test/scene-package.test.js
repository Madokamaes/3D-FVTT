import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { validateScenePackage, compileScenePackage, planSceneUpdate, projectSceneAsset, PACKAGE_FLAG as F } from "../src/scene-package.js";
import { projectScene } from "../src/scene.js";
import { placeSceneModel } from "../src/model.js";
import { sha256Bytes } from "../src/integrity.js";
import { garrisonAssets, resolveRenderingProfile } from "../src/garrison-assets.js";
import { applySceneMaterialDetails } from "../src/scene-materials.js";

const fixture = () => ({ schema: "fvtt-browser-3d.scene/1", id: "test", revision: "r1", name: "地牢",
  grid: { size: 100, distance: 5, units: "ft", cellCm: 152.4 }, bounds: { originCm: [0,0,0], widthCells: 4, depthCells: 3 },
  visual: { glb: "scene.glb", coordinates: "ue-gltf-meters", sha256: "a".repeat(64), staticWallIds: ["north"] },
  walls: [{ id: "north", aCm: [0,0], bCm: [609.6,0], heightCm: 220, door: 0 }, { id: "door", aCm: [0,152.4], bCm: [0,304.8], heightCm: 220, door: 1 }] });
function live(pkg = fixture()) {
  const s = compileScenePackage(pkg);
  s.walls.forEach((w,i) => { w.id = `wall${i}`; });
  return s;
}
test("场景包生成 2D 规则，门闭合初始值且不公开未知区域", () => {
  const pkg=fixture();pkg.grid.type=0;
  const s = live(pkg);
  assert.equal(s.grid.type,0);assert.equal(planSceneUpdate(pkg,s).canApply,true);
  assert.equal(projectSceneAsset(s,{sceneX:0,sceneY:0},true).warning,null);
  assert.equal(s.width,400); assert.equal(s.height,300); assert.equal(s.padding,0);
  assert.equal(s.tokenVision,true); assert.equal(s.flags[F].publicGeometry,false);
  assert.deepEqual(s.walls[0].c,[0,0,400,0]); assert.equal(s.walls[0].move,20);
  assert.equal(s.walls[1].door,1); assert.equal(s.walls[1].ds,0);
});
test("声明式渲染配置只传递有效字段，原生黑暗度在各视野快照中保持有界", t => {
  const pkg = fixture();
  const rendering = { coastalLight: true, livingLand: true, joinery: true, shadows: false,
    sunScale: 4, moonScale: .25, fogDensity: 0, fogHeight: -50, materialProfile: "siege" };
  for (const invalid of [null, [], { sunScale: Infinity }, { moonScale: .24 }, { fogDensity: .051 },
    { fogHeight: -51 }, { materialProfile: "unknown" }, { shadows: 1 }, { boardBytes: 1 }]) {
    pkg.visual.rendering = invalid;
    assert.throws(() => validateScenePackage(pkg), /场景渲染配置无效/);
  }
  pkg.visual.rendering = rendering;
  const scene = live(pkg), binding = scene.flags[F].scenePackage;
  const { asset } = projectSceneAsset(scene, {}, true);
  assert.deepEqual(asset.rendering, rendering);
  assert.notEqual(binding.rendering, rendering);
  assert.notEqual(asset.rendering, binding.rendering);
  assert.deepEqual(projectSceneAsset(scene, {}, false), { asset: null, warning: null });
  assert.deepEqual(resolveRenderingProfile(asset), rendering);
  const sha256 = [...garrisonAssets.keys()].find(hash => garrisonAssets.get(hash).coastalLight);
  const legacy = resolveRenderingProfile({ packageId: "constantinople-garrison", sha256, rendering: { coastalLight: false } });
  assert.equal(legacy.coastalLight, false);
  assert.equal(legacy.boardBytes, garrisonAssets.get(sha256).boardBytes);
  const original = new MeshStandardMaterial({ name: "iron" }), mesh = new Mesh(undefined, original);
  const details = applySceneMaterialDetails(mesh, { descriptor: asset });
  t.after(() => { details.dispose(); mesh.geometry.dispose(); original.dispose(); });
  assert.notEqual(mesh.material, original);
  details.dispose();
  assert.equal(mesh.material, original);
  binding.rendering.fogDensity = -1;
  assert.ok(projectSceneAsset(scene, {}, true).asset);
  assert.equal(projectSceneAsset(scene, {}, true).asset.rendering, undefined);
  for (const mode of ["full", "off", "masked"]) {
    scene.tokenVision = mode !== "off";
    for (const [raw, projected] of [[-1, 0], [NaN, 0], [.63, .63], [3, 1]]) {
      scene.environment = Object.freeze({ darknessLevel: raw });
      assert.equal(projectScene(scene, {}, mode === "full", { ready: true, mode }).darknessLevel, projected);
      assert.equal(scene.environment.darknessLevel, raw);
    }
  }
});
test("小数墙端点在原生整数保存后仍绑定模型，更新预检幂等且门状态不变", () => {
  const p=fixture();
  p.walls[0].aCm=[.5*1.524, .49*1.524];
  p.walls[0].bCm=[100.51*1.524, .49*1.524];
  const original=structuredClone(p),scene=live(p);
  assert.deepEqual(scene.walls[0].c,[1,0,101,0]);
  assert.deepEqual(p,original);
  scene.walls.forEach(w=>{w.c=w.c.map(Math.round);});
  scene.walls[1].ds=1;
  const before=structuredClone(scene);
  assert.equal(projectSceneAsset(scene,{sceneX:0,sceneY:0},true).warning,null);
  const plan=planSceneUpdate(p,scene);
  assert.equal(plan.canApply,true);
  assert.equal(plan.updates.length,0);
  assert.equal(plan.creates.length,0);
  assert.equal(plan.removals.length,0);
  assert.deepEqual(scene,before);
  for(const w of scene.walls){
    assert.ok(w.c.every(Number.isInteger));
    assert.deepEqual(w.flags[F].layout.baseline.c,w.c);
    assert.deepEqual(scene.flags[F].scenePackage.walls.find(b=>b.id===w.flags[F].layout.id).c,w.c);
  }
});

test("墙像素取整包含场景偏移，半像素舍入不受米制浮点误差影响", () => {
  const p=fixture();
  p.walls[0].aCm=[.5*1.524,.5*1.524];
  p.walls[0].bCm=[100.5*1.524,.5*1.524];
  const scene=compileScenePackage(p,{sceneX:10.25,sceneY:-.75});
  assert.deepEqual(scene.walls[0].c,[11,0,111,0]);
  assert.ok(scene.walls.every(w=>w.c.every(Number.isInteger)));
});

test("拒绝像素取整后消失的墙，避免输出原生零长度规则墙", () => {
  const p=fixture();p.walls[0].aCm=[0,0];p.walls[0].bCm=[.1,0];
  assert.doesNotThrow(()=>validateScenePackage(p));
  assert.throws(()=>compileScenePackage(p),/墙线取整后长度不能为零/);
});

test("低掩体独立阻挡移动，显式布尔语义不改变旧包或视野开关", () => {
  const original=fixture(), before=structuredClone(original);
  const legacy=compileScenePackage(original);
  assert.deepEqual(original,before);
  for(const w of legacy.walls) for(const key of ["move","sight","light","sound"]) assert.equal(w[key],20);
  const low=fixture();Object.assign(low.walls[0],{blocksMovement:true,blocksSight:false,blocksLight:false,blocksSound:false,heightCm:90});
  const scene=live(low),wall=scene.walls[0];
  assert.equal(wall.move,20);assert.equal(wall.sight,0);assert.equal(wall.light,0);assert.equal(wall.sound,0);
  assert.equal(wall.flags[F].layout.heightCm,90);assert.equal(scene.tokenVision,true);
  assert.equal(scene.flags[F].publicGeometry,false);
  assert.deepEqual(planSceneUpdate(low,scene).conflicts,[]);
  assert.ok(projectSceneAsset(scene,{},true).asset);
  scene.walls[0].sight=20;
  assert.equal(projectSceneAsset(scene,{},true).asset,null);
  assert.equal(planSceneUpdate(low,scene).canApply,false);
});
test("墙体阻挡标记拒绝字符串和数字，不用宽松转换意外开放通路", () => {
  for(const key of ["blocksMovement","blocksSight","blocksLight","blocksSound"]){
    for(const value of [null,0,1,"false",{},[]]){
      const p=fixture();p.walls[0][key]=value;
      assert.throws(()=>validateScenePackage(p),/阻挡标记必须为布尔值/);
    }
    for(const value of [true,false]){
      const p=fixture();p.walls[0][key]=value;assert.doesNotThrow(()=>validateScenePackage(p));
    }
  }
});
test("大地图可选择包内压缩俯视图，旧包仍使用PNG并拒绝外链及路径逃逸", () => {
  assert.ok(compileScenePackage(fixture()).background.src.endsWith('/topdown.png'));
  for(const name of ['topdown.jpg','topdown.jpeg','maps/topdown.webp','topdown.PNG']){
    const p=fixture();p.visual.topdown=name;
    assert.equal(compileScenePackage(p,{assetRoot:'modules/fvtt-browser-3d/samples/test'}).background.src,`modules/fvtt-browser-3d/samples/test/${name}`);
  }
  for(const name of [null,'../other.png','/tmp/map.png','https://example.com/map.jpg','map.svg','map.html','map.png?x=1']){
    const p=fixture();p.visual.topdown=name;assert.throws(()=>validateScenePackage(p),/俯视底图/);
  }
});
test("源原点与 FVTT padding 偏移分别转换，UE 高度独立", () => {
  const p=fixture(); p.bounds.originCm=[100,200,50];
  for (const w of p.walls) for (const key of ["aCm","bCm"]) w[key]=[w[key][0]+100,w[key][1]+200];
  const s=compileScenePackage(p,{sceneX:200,sceneY:100});
  assert.deepEqual(s.walls[0].c,[200,100,600,100]);
  const object=new Group(); object.position.set(1, .5, 2);
  const placed=placeSceneModel(object,{cellCm:152.4,originCm:[100,200,50]});
  const position=object.getWorldPosition(new Vector3());
  assert.ok(position.length()<1e-8); assert.equal(placed.scale.x,100/152.4);
});
test("拒绝重复 ID、越界、动态门烘焙、外部/上级路径与错误比例", () => {
  for (const mutate of [p=>p.walls[1].id="north",p=>p.walls[0].aCm[0]=-1,p=>p.visual.staticWallIds.push("door"),
    p=>p.visual.glb="../a.glb",p=>p.visual.glb="https://a.test/a.glb",p=>p.grid.cellCm=NaN]) {
    const p=fixture(); mutate(p); assert.throws(()=>validateScenePackage(p));
  }
});
test("重复更新幂等且不修改传入的文档或棋子", () => {
  const p=fixture(), s=live(p); s.tokens=[{id:"hero",x:80,y:100}]; const before=structuredClone(s);
  const plan=planSceneUpdate(p,s);
  assert.equal(plan.canApply,true); assert.equal(plan.creates.length,0); assert.equal(plan.updates.length,0); assert.equal(plan.unchanged.length,2);
  assert.deepEqual(s,before);
});

test('普通地图同步预检不会覆盖已经应用的高程墙体配置',()=>{
  const pkg=fixture(),scene=live(pkg);scene.flags[F].elevatedCombat={version:1,profileId:'height-v1'};
  const before=structuredClone(scene),plan=planSceneUpdate(pkg,scene);
  assert.equal(plan.canApply,false);assert.match(plan.conflicts[0],/高程配置/);
  assert.deepEqual(plan.updates,[]);assert.deepEqual(plan.creates,[]);assert.deepEqual(scene,before);
});
test("来源底图文件改变时预检明确冲突，不假报完整可用更新或替换旧底图", () => {
  const p=fixture(), s=live(p), before=structuredClone(s);
  p.visual.topdown="topdown.jpg"; p.revision="r2";
  const plan=planSceneUpdate(p,s);
  assert.equal(plan.canApply,false);
  assert.equal(plan.conflicts.length,1);
  assert.match(plan.conflicts[0],/底图与来源不一致/);
  assert.equal(plan.updates.length,0);
  assert.deepEqual(Object.keys(plan.sceneUpdate),[`flags.${F}.scenePackage`]);
  assert.deepEqual(s,before);
  // Once the user has separately reconciled the background, a repeat dry run
  // remains idempotent and need not propose another background write.
  s.background.src=compileScenePackage(p).background.src;
  assert.equal(planSceneUpdate(p,s).canApply,true);
});
test("手工替换或清空的底图不会被预检覆盖，既有默认资源目录保留", () => {
  const p=fixture();
  assert.equal(compileScenePackage(p).background.src,"fvtt3d-imports/ue-waystation-v1/topdown.png");
  for(const background of [{src:"worlds/my-world/maps/custom.png",rotation:20},{src:""},undefined]){
    const s=live(p);s.background=background;
    const before=structuredClone(s),plan=planSceneUpdate(p,s);
    assert.equal(plan.canApply,false);
    assert.ok(plan.conflicts.some(message=>message.includes("底图与来源不一致")));
    assert.deepEqual(Object.keys(plan.sceneUpdate),[`flags.${F}.scenePackage`]);
    assert.deepEqual(s,before);
  }
});
test("源场景改墙只更新对应文档，保留正在打开的门和其他 flags", () => {
  const p=fixture(), s=live(p); s.walls[1].ds=1; s.walls[1].flags.other={value:1};
  p.walls[1].bCm=[0,381]; p.revision="r2";
  const plan=planSceneUpdate(p,s);
  assert.equal(plan.canApply,true); assert.equal(plan.updates.length,1);
  const update=plan.updates[0]; assert.equal(update._id,"wall1"); assert.equal(update.ds,undefined); assert.equal(update.flags,undefined);
  assert.equal(s.walls[1].ds,1); assert.deepEqual(s.walls[1].flags.other,{value:1});
});
test("双方改墙拒绝覆盖，删除与重复来源也报告冲突", () => {
  const p=fixture(), s=live(p); p.walls[0].bCm=[457.2,0]; s.walls[0].c=[0,0,200,0];
  assert.equal(planSceneUpdate(p,s).canApply,false);
  for(const modify of [s=>s.walls.pop(),s=>s.walls.push(structuredClone(s.walls[0]))]) {
    const doc=live(); modify(doc); assert.equal(planSceneUpdate(fixture(),doc).canApply,false);
  }
});
test("仅新增来源构件可创建；源删除需单独迁移，手工墙不在管理范围", () => {
  const p=fixture(), s=live(p); s.walls.push({id:"hand",c:[50,50,80,80]});
  p.walls.push({id:"extra",aCm:[152.4,152.4],bCm:[304.8,152.4],heightCm:220,door:0});
  const plan=planSceneUpdate(p,s); assert.equal(plan.creates.length,1); assert.equal(plan.removals.length,0);
  const removed=fixture(); removed.walls.pop(); assert.equal(planSceneUpdate(removed,live()).canApply,false);
});
test("格距或尺寸改变必须迁移，不能隐式平移现有 Token", () => {
  const p=fixture(), s=live(p); p.grid.size=200;
  assert.equal(planSceneUpdate(p,s).canApply,false);
  const p2=fixture(); p2.bounds.widthCells=5; assert.equal(planSceneUpdate(p2,s).canApply,false);
  s.grid.type=2; assert.equal(planSceneUpdate(fixture(),s).canApply,false);
});
test("实际已经等于新来源时只更新基准元数据，避免未来伪冲突", () => {
  const p=fixture(), s=live(p); p.walls[0].bCm=[457.2,0]; s.walls[0].c=[0,0,300,0];
  const plan=planSceneUpdate(p,s); assert.equal(plan.canApply,true); assert.equal(plan.updates.length,1);
  assert.equal(plan.updates[0].c,undefined); assert.deepEqual(plan.updates[0][`flags.${F}.layout`].baseline.c,[0,0,300,0]);
});
test("未许可玩家不会获得模型描述；GM 门状态变化不重载静态模型", () => {
  const s=live(); assert.equal(projectScene(s,{},false).sceneAsset,null);
  const before=projectScene(s,{},true); s.walls[1].ds=1;
  const after=projectScene(s,{},true); assert.deepEqual(after.sceneAsset,before.sceneAsset);
  assert.equal(after.walls[1].open,true); assert.equal(after.walls[0].sourceId,"north");
});
test("FVTT 墙被移动时停用旧静态模型，而不是继续显示错误墙", () => {
  const s=live(); assert.ok(projectSceneAsset(s,{},true).asset);
  s.walls[0].c[0]=10;
  const result=projectSceneAsset(s,{},true); assert.equal(result.asset,null); assert.ok(result.warning.includes("不一致"));
  assert.equal(projectScene(s,{},true).background,null);
  assert.equal(projectSceneAsset(live(),{sceneX:100},true).asset,null);
});
test("HTTP 可用的 SHA-256 与 Node 标准实现及已知向量一致", () => {
  assert.equal(sha256Bytes(new TextEncoder().encode("abc")),"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  for (const length of [0,1,55,56,63,64,65,127,128,10000]) {
    const data=randomBytes(length+10).subarray(5,5+length);
    assert.equal(sha256Bytes(data),createHash("sha256").update(data).digest("hex"));
  }
});

// Package-specific appearance profiles must receive identity only through the
// same permission/alignment gate as the verified asset, never a scene name.
test("public aligned asset projection retains validated package identity without changing documents", () => {
  const s = live(), before = structuredClone(s);
  assert.equal(projectSceneAsset(s, {}, true).asset.packageId, "test");
  assert.equal(projectSceneAsset(s, {}, false).asset, null);
  assert.deepEqual(s, before);
  s.name = "another-map";
  assert.equal(projectSceneAsset(s, {}, true).asset.packageId, "test");
});
