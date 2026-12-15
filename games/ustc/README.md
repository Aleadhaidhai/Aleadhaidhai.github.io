# 科大漫游

[在线启动](https://aleadhaidhai.github.io/games/ustc/) · [建模方案和资料来源](建模方案.md)

从页面顶部选择[高新校区图书馆](https://aleadhaidhai.github.io/games/ustc/?scene=library)或[东区金寨路大门](https://aleadhaidhai.github.io/games/ustc/?scene=jinzhai)。每处各有一枚风景章，校门中央可通行。非官方作品，室内不开放，不提供实地导航。

## 直接游玩

从大厅打开后默认静止观赏建筑，需要支持 WebGL 2 的浏览器。左键拖动可环绕 360°，右键拖动平移，滚轮缩放。触屏单指旋转，双指缩放或平移。

底部按钮或数字键 1–4 切换机位。图书馆提供正面仰视、建筑鸟瞰、入口近景和背面露台。金寨路大门提供正面全景、建筑鸟瞰、题字近景和校内回望。按 0 或点击右侧复位按钮可恢复当前机位。右上角树形按钮切换乔木和树影，漫游时仍保留树干碰撞。

点击「开始漫游」进入步行模式，退出后恢复观赏视角。

| 操作 | 电脑 | 触屏 |
| --- | --- | --- |
| 行走与跑步 | WASD，按住 Shift 跑步 | 左下摇杆，推到最外侧跑步 |
| 环顾 | 鼠标拖动，方向键左右转向 | 在场景上滑动 |
| 地图 | M 或点击小地图 | 点击小地图 |
| 盖章 | E 或点击盖章 | 点击盖章 |
| 印章册 | J 或点击印章册 | 点击印章册 |
| 返回首页 | Esc、右上角关闭按钮或地图 | 右上角关闭按钮或地图 |

地图支持指路和直达。印章分别使用本地存储 `ustc.walk.library.1` 和 `ustc.walk.jinzhai.1`，已有图书馆印章保留。切换景点时按需读取 GLB，失败可重试。

## Blender 与场景数据

- 可编辑源文件为 `art/library.blend`，网页与原生工程共用 `Native/Content/Scenes/library.glb`。封面由正面效果图压缩生成。
- 校门的[建模方案和参考资料](金寨路大门方案.md)记录了估算范围。可编辑工程是 `art/jinzhai.blend`，模型是 `Native/Content/Scenes/jinzhai.glb`，加载封面是 `art/jinzhai.webp`。
- 重建校门使用 Blender 4.5.3 的 bpy 和 NumPy。运行 `python -X utf8 art/build_gate.py` 会从图书馆工程复用三种树木网格，覆盖校门工程、GLB 和清单中的校门条目。请先另存手工调整。默认字体为 Windows 华文行楷，可用环境变量 `GATE_FONT` 指向替代字体，已导出的字为网格。
- 对应目录的 tour.json 使用米制坐标，Y 向上，正门朝 +Z。楼体、花器和树干采用简化碰撞，模型变更后需同步核对。
- 原生读取器支持本模型的平级节点位移、旋转、正比例缩放及带法线的索引三角形。没有实现通用 glTF 层级或全部材质扩展。

## UE 5.5 原生工程

`Native/CampusWalk.uproject` 是 C++ 工程源码。当前未在 UE 编辑器中编译、打包或验证。网页和 UE 的渲染及存档独立。GitHub Pages 上运行 WebGL 版，不需要常驻 GPU 服务器。

1. 准备 Unreal Engine 5.5 和匹配的 C++ 工具链。在 Windows 上为 uproject 生成 Visual Studio 项目，构建 Development Editor / Win64 的 CampusWalkEditor。
2. 打开项目，等待首次着色器编译完成。编辑器 Python 启动脚本会创建 `/Game/WalkMaterials/M_Campus`。如果未生成，在编辑器中运行 `Content/Python/init_unreal.py`。项目使用内置 Entry 空地图，场景在点击 Play 后生成。
3. 原生版按 1 / 2 切换景点，用鼠标转向，WASD 移动，Shift 跑步，F 直达，E 盖章，T 切换光线。进度保存在 `Saved/LibraryStamp.txt`。
4. 打包前确认已生成主材质，检查 `Content/Scenes` 已随包作为 UFS 数据暂存。原生版使用程序化网格、天空大气、动态太阳与天光，使用基础材质，HUD 使用键盘提示。网页的小地图、触摸控制为网页端实现。

## 本地检查

在仓库根目录运行 `python -m http.server 8193 --bind 127.0.0.1`，访问 [本地游戏页](http://127.0.0.1:8193/games/ustc/)。直接双击 HTML 会受浏览器本地模块限制。

- Node 22.18+ 运行 `node games/ustc/tests/scene.test.mjs` 检查 GLB 数据布局、三角形索引与所有景点的步行可达性。运行 `node games/ustc/tests/viewer.test.mjs` 检查默认机位和不同宽高比的视野。
- 已提交浏览器用的本地运行库。若需重建，在本目录安装 three 0.180.0 与 esbuild 0.28.2 后运行 `npx esbuild art/engine.js --bundle --format=esm --minify --outfile=vendor/engine.js`，保留 [Three.js MIT 许可](vendor/three.LICENSE.txt)。
- 提交前用桌面和手机视口检查两处景点、地图、昼夜切换、正门盖章和刷新后的进度。原生项目需另行构建检查。
