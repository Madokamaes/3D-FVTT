# Community maps • 社区地图改编

[English](#english) · [中文指南](#中文指南) · [License / 署名](../MAP-LICENSE.md)

| Constantinople • 君士坦丁堡 | South Gate planting • 南门植被 |
| --- | --- |
| ![City from the south](images/remix-hill.webp) | ![New laurel and poppies at ground level](images/remix-plants.webp) |

*0.87.0 · Three.js offscreen captures / 本地离屏渲染*

## English

The original map work in 0.87.0 is available under CC BY 4.0, including for commercial adaptations. Keep the author credit, source and license links, and describe your changes. Third-party works retain their own terms. The license file includes a credit line you can copy.

### Make a standalone scene

Use the matching source checkout and Node 22.12 or newer. Run commands from the repository root. This small example needs no city download. Copy [gate-layout.json](../examples/constantinople/gate-layout.json) to `my-layout.json`. Set a unique `id` and `name`. For a metric game, change `grid.distance` to `1.5` and `grid.units` to `m`. Leave `cellCm` at 152.4 for the existing geometry.

```sh
node tools/map-project.mjs build my-layout.json my-gate examples/constantinople/ready/scene.glb examples/constantinople/ready/topdown.png fvtt3d-imports/my-gate
```

Copy the output directory to `Data/fvtt3d-imports/my-gate/`. As GM, create an empty Scene and import `fvtt-scene.json` through its context menu. The companion `scene-package.json` is the 3D package description. Each run requires a fresh output directory. To try a different map, supply your own self-contained GLB and matching PNG, JPG or WebP. Bake the fixed walls into the geometry and keep movable doors separate. The compiler registers every non-door wall as static. Use the same layout for artwork and wall endpoints. It does not detect collision shapes from a mesh.

### Edit the full city

From the [matching release](https://github.com/Madokamaes/3D-FVTT/releases/tag/v0.87.0), extract the module ZIP into `artifacts/module/` so `module.json` is directly inside it. Install the source dependencies with `npm ci`. Keep your work outside the installed module.

```sh
node tools/map-project.mjs unpack artifacts/module/assets/city-rooms/layout.bin artifacts/plans
node tools/editable-map.mjs artifacts/module/assets/constantinople-city-0700/scene.glb artifacts/city-edit.glb
node tools/editable-map.mjs artifacts/module/assets/constantinople-garrison-ktx2-v2/peninsula.glb artifacts/coast-edit.glb
```

- `scene-0.json` and `scene-1.json` are the original city and hall records for inspection. Their linked Region IDs belong to the paired importer. Use the [GM import macro](install.en.md#import-the-included-scenes) to keep navigation, stair links, residents and runtime scenery.
- `layout-0.json` and `layout-1.json` are editable wall and door layouts for independent maps. The compiler uses only native wall segments, door type, four blocking switches and display heights. It omits custom wall-height bands, terrain automation, Region destinations and original IDs for the scene pair. Review sight and movement on split levels. Use one level per map when appropriate.
- The decoder expands Meshopt geometry and converts KTX2 base levels to embedded PNGs. Import the resulting GLB into an editor with glTF 2.0 and mesh quantization support. The full city edit file is about 282 MiB. Select the district you need, remove unused LOD prototypes and export under 256 MiB for Foundry. Static meshes, room furniture, street components and runtime instances are separate. The uncompressed GLB is an editing intermediate. Use `city-streets.glb`, `city-wonders.glb`, `city-rooms/halls.glb` and `sophia-0700/scene.glb` as additional inputs as needed.
- The city occupies 400 × 672 cells. In glTF metres, grid intersections are `x = (column - 152) × 1.524`, `z = (row - 584) × 1.524`, with Y up. The orthographic background is `city-rooms/topdown-rooms.webp`, 4,000 × 6,720 pixels. The native scene uses 50 pixels per cell. Preserve the full extent when rendering the plan, or change the origin and bounds with your crop.

The map files can be reused with other rules. The paired demo keeps its five-foot grid. A standalone map can use custom grid units, a square grid or no grid. This does not port dnd5e activities, flight, resource costs or automated spell targeting. Validate each system's permissions, sight, doors and movement before play.

### Generate foliage

With Python 3.11+ and NumPy, edit [the planting file](../examples/constantinople/planting.json) and run the command below. Each row gives east, south and scale in the city model's metre frame. The six groups produce separate meshes. Remove groups or change the seed in [verge.py](../tools/verge.py) to design another planting. The city already includes these meshes.

```sh
python tools/verge.py examples/constantinople/planting.json artifacts/verge.glb
```

## 中文指南

社区版原创地图采用 [CC BY 4.0](../MAP-LICENSE.md)，允许拆出建筑、改建街区、移植到其他规则世界、再分发及商用。发布改编版时请保留作者、出处与许可链接，说明改动。第三方内容按原许可使用。

### 用南门制作独立场景

从源码根目录执行命令，需要 Node 22.12 或更新版本。复制[南门布局](../examples/constantinople/gate-layout.json)为 `my-layout.json`，修改 `id` 和 `name`。例如每格 1.5 米的规则可将 `grid.distance` 改为 1.5，`grid.units` 改为 `m`。现有模型的 `cellCm` 仍为 152.4，避免改变墙线与模型的相对位置。

```sh
node tools/map-project.mjs build my-layout.json my-gate examples/constantinople/ready/scene.glb examples/constantinople/ready/topdown.png fvtt3d-imports/my-gate
```

把生成的目录放到 `Data/fvtt3d-imports/my-gate/`。GM 新建空场景，右键导入 `fvtt-scene.json`。另一个文件 `scene-package.json` 是三维场景包描述。每次输出请选新目录。可换成自己导出的内嵌贴图 GLB、同范围正交底图和布局文件。编译器将非门墙段登记为已有静态模型，因此应在建模时做好固定墙体，给活动门留出开口。绘制及裁剪方法见[南门教程](authoring.md)。

### 拆出整座城市

将 [0.87.0 安装包](https://github.com/Madokamaes/3D-FVTT/releases/tag/v0.87.0)解压到源码中的 `artifacts/module/`，确认其中直接包含 `module.json`。运行 `npm ci` 后，执行上方 [Edit the full city](#edit-the-full-city) 的三条命令。

- `scene-0.json` 和 `scene-1.json` 是城区与大殿的原始场景记录。完整体验请用 [GM 成对导入宏](dm.md)，以保留导航、楼梯、居民与区域传送。
- `layout-0.json` 和 `layout-1.json` 可用于独立制图，保留墙线、门类型、四类阻挡开关及显示高度。自制场景不自动带入原城的分层墙规则、地形自动化和传送目标。跨层空间应重新检查遮挡与通行，或分层出图。
- 解码器展开 Meshopt 网格，把 KTX2 主贴图转换为内嵌 PNG。可用支持 glTF 2.0 和网格量化的编辑器打开。城区编辑文件约 282 MiB，适合拆出街区、去掉多余的远近景样本，再导出为小于 256 MiB 的 GLB。街景、机关、室内和大殿分别在 `city-streets.glb`、`city-wonders.glb`、`city-rooms/halls.glb`、`sophia-0700/scene.glb` 中。运行时生成的实例需要单独布置。
- 城区共 400 × 672 格。以米为单位，glTF 坐标为 `X = (列号 - 152) × 1.524`、`Z = (行号 - 584) × 1.524`，Y 向上。俯视图 `city-rooms/topdown-rooms.webp` 为 4,000 × 6,720 像素，Foundry 场景每格 50 像素。裁图时请同步修改原点和边界。
- 上方 [Generate foliage](#generate-foliage) 命令需要 Python 3.11 及 NumPy。种植表按东向米数、南向米数、缩放倍数排列，能单独生成月桂、莎草、三叶草、蕨叶、野花和碎石。原城已包含这些几何体，无需重复叠加。

完整演示地图保留每格 5 英尺。独立场景支持方格、无格和自定距离单位。其他规则系统可复用地图，dnd5e 的活动、飞行、资源消耗与法术自动选取仍需要相应规则支持。开团前请按所用系统检查权限、视野、开门与移动。
