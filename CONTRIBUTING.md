# 开发与贡献

[首页](README.zh-CN.md) · [地图和人物](docs/authoring.md) · [素材许可](THIRD_PARTY.md)

## 本地构建

本地构建需要 Node.js 22.12 或更高版本、Python 3.11 或更高版本（推荐 3.13），以及 NumPy 和 Pillow。构建脚本在 Windows 上默认调用 `python`，在其他系统上默认调用 `python3`。若使用虚拟环境，可通过环境变量 `PYTHON` 指定安装了这两个包的解释器。

```sh
python -m pip install numpy Pillow
npm ci
npm test
npm run build
```

输出位于 `dist/fvtt-browser-3d/`。构建会从配方生成 77 个精修 NPC、程序化法术纹理和模块脚本，复制爱丽丝持杖版模型和已编码的音频。地图成品随 GitHub Release 提供。源码构建可直接用于已有场景和[南门练习](docs/authoring.md)。

要在源码构建中加入两张大型地图，下载同版安装包，将其中 `assets/` 下的 `city-*`、`constantinople-*` 和 `sophia-0700/` 复制到仓库的 `assets/` 下，保留已有的 `npc-library/`，再运行构建。构建按 [地图文件清单](tools/map-files.json) 逐项复制和校验，只接受对应版本的输入。改编地图可用[独立制图工具](docs/community-maps.md#中文指南)生成自己的场景，避开内置城区的专用缓存、室内裁切与门洞绑定。完整地图依赖匹配版本的布局、导航和几何。

## 源码结构与主要入口

| 想修改的部分 | 入口 |
| --- | --- |
| 初始化、设置、按需加载 | [main.js](src/main.js)、[native-entry.js](src/native-entry.js)、[view-entry.js](src/view-entry.js) |
| 原生文档到三维视图 | [state.js](src/state.js)、[scene.js](src/scene.js)、[vision.js](src/vision.js) |
| 交互和移动 | [interactions.js](src/interactions.js)、[actions.js](src/actions.js)、[surface-navigation.js](src/surface-navigation.js) |
| 活动、模板和射程 | [combat-events.js](src/combat-events.js)、[templates.js](src/templates.js)、[template-volume-runtime.js](src/template-volume-runtime.js) |
| 角色、演出和音频 | [character-animation.js](src/character-animation.js)、[spell-catalog.js](src/spell-catalog.js)、[spell-fx.js](src/spell-fx.js)、[combat-audio.js](src/combat-audio.js) |
| 人物制作与打包 | [cast.py](tools/constantinople/landmarks/cast.py)、[build.mjs](tools/build.mjs) |

## 反馈问题和提交修改

- 写明 FVTT、dnd5e、3DFVTT 和相关模组版本，说明 GM 还是玩家、二维是否正常、复现步骤、预期结果和实际结果。图形问题补充浏览器、显卡、画质以及匿名截图。
- 提交最小复现场景时，去掉真实用户、聊天记录、私人角色和连接信息。新资源同时提供作者、来源、授权和加工说明。
- 每个 PR 聚焦一件事。涉及权限、原生文档、移动、同步或资源释放时，附上对应的验证结果。美术修改优先附同机位前后图，声音修改附试听片段。
