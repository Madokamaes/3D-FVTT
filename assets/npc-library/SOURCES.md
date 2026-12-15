# 君士坦丁堡精修人物库

发布模型由 tools/constantinople/landmarks/cast.py 生成，使用下方基础人物库和 fine 目录的肤色、虹膜与织锦图块。普通居民的头颈和所有人物的手部使用 MakeHuman 社区 [hm08 基础网格](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) 及 [macrodetails 形变](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/targets/macrodetails)。作者为 Data Collection AB、Joel Palmius、Jonas Hauquier 和 Manuel Bastioni，按 CC0 1.0 使用。模型经过拓扑提取、五官塑形、发须造型、服装与动作加工。四张专属面孔使用项目原有设计。

## 基础人物库的制作记录

2026-12-13。几何、绑定、动画与生成工具为本项目编写。人物配色及画风参考用户确认的「旅人 · 冬装」。成品未复制MakeHuman、The Dark Mod 或其他第三方人物的网格、纹理和动作。

基础颜色图集由本次任务通过 OpenAI 图像生成工具制作，按游戏纹理用途编码为 JPEG。portraits.jpg 至 portraits10.jpg 各含六张虚构面孔。第三版新增后八张，沿用初版布局并在 identity.py 中记录每张脸的曲面参数和定位数据。hair.jpg 为发束纤维，garments.jpg 为十六块衣片。第一版使用 cloth.jpg。第二版改用 drapery.jpg 的亚麻、褶布、织锦与皮革，bands.jpg 的皮带、刺绣和蕾丝，以及 armour.jpg 的钢、链环、绗缝皮革与衬布。GLB 使用 UV 分区和顶点色选择对应图案。保留此来源说明，不将生成素材标为第三方 CC0 资源。

第二版的四套服饰图集附有按亮度梯度和材质区域估算的切线空间法线图与 ORM 图。R 表示环境遮蔽，G 表示粗糙度，B 表示金属度。它们由项目脚本 bake-materials.ps1 在本地计算，属于美术近似。几何遮蔽单独烘入衣物顶点色。全身与分组近景由 Blender 读取成品后离线渲染。头像排图和动作预览由本地 OpenGL 读取 GLB 网格与贴图渲染。

constantinople.json、market-v3.json、frames.json、face-study.json、market.json 和 cuts.json 是本地示例外观清单，人物均为虚构。生成器只依赖 Python 和 NumPy。项目另含 Three.js 与 Blender 的本地预览脚本，预览依赖本身不随模型分发。

第四版 bosphorus.json 保存第三版当地 30 人清单的完整身份参数，加入地方服装与头饰。silks.jpg 由 OpenAI 图像生成工具创作，四块为石榴红花枝、孔雀青团花、彩条织物和本色麻布，silks-normal.jpg 与 silks-orm.jpg 用同一材质脚本计算。服饰造型、衣片和饰件由 wardrobe.py 等本项目代码构建。美术参考包括大都会艺术博物馆的[十六世纪布尔萨织物](https://www.metmuseum.org/art/collection/search/445264)和[希腊教士圣带](https://www.metmuseum.org/art/collection/search/222177)。参考花纹构图和服饰用途，未将馆藏图片打包。风格化设计，未逐件复原 1531 年的服饰。
