# 科大漫游

[在线启动](https://aleadhaidhai.github.io/games/ustc/) · [建模方案和资料来源](建模方案.md)

三组可步行的室外场景。东区从眼镜湖出发，西区先经过也西湖边的亭子，高新区沿草坪走到图书馆。每区五处印章点。建筑之间的距离、景观细节和朝向为游玩重新设计，非官方作品，不提供实地导航或室内还原。

## 直接游玩

从游戏大厅或上面的链接打开。无需登录，浏览器需支持 WebGL 2。开场选择校区，靠近目标后点「盖章」，集齐五枚可以继续前往下一个校区。可以随时返回印章册查看已经收集的景点。

| 操作 | 电脑 | 触屏 |
| --- | --- | --- |
| 行走与跑步 | WASD，按住 Shift 跑步 | 左下摇杆，推到最外侧跑步 |
| 环顾 | 鼠标拖动，方向键左右转向 | 在场景上滑动 |
| 地图 | M 或点击小地图 | 点击小地图 |
| 盖章 | E 或点击盖章 | 点击盖章 |
| 印章册 | J 或点击印章册 | 点击印章册 |
| 换校区 | Esc、右上角关闭按钮或地图 | 右上角关闭按钮或地图 |

地图的「指路」显示目标的相对方位和直线距离，遇到湖岸或建筑需要绕行。「直达」可以在景点之间跳转。网页的印章存入本地存储 `ustc.walk.stamps.1`，清除站点数据会清空进度。站点通用音效开关决定是否播放脚步与鸟鸣。

## Blender 与场景数据

- `art/{east,west,gaoxin}.blend` 为 Blender 4.3 可编辑工程。按楼体部件和材质合批，刻字是网格。网页补充树叶、落花、水面反射、动态天空、铺装和玻璃着色。
- `art/build.py` 在使用 Python 3.11、bpy 4.3.0、NumPy 1.26.4 的环境中生成工程、GLB 与景点清单。进入本目录，执行 `python -X utf8 art/build.py`。脚本默认读取 Windows 的楷体，其他系统请将环境变量 `CAMPUS_FONT` 指向支持中文的 TTF 文件。可用 `BLEND_OUT` 另选工程保存位置。重新生成会覆盖同名模型，先另存手工修改。
- `Native/Content/Scenes` 是两端共用的数据。X 向右，Y 向上，Z 朝向观察者，单位米。tour.json 给出出生点、五个印章点、树、楼体和湖岸碰撞范围。改动模型后需要同步核对这些范围。
- 原生读取器仅接受建模脚本导出的无节点变换、独立缓冲区、带法线的三角形网格。它不处理任意 GLB 扩展、动画或蒙皮。

## UE 5.5 原生工程

`Native/CampusWalk.uproject` 是 C++ 工程源码。当前未在 UE 编辑器中编译、打包或验证。网页和 UE 的渲染及存档独立。GitHub Pages 上运行 WebGL 版，不需要常驻 GPU 服务器。

1. 准备 Unreal Engine 5.5 和匹配的 C++ 工具链。在 Windows 上为 uproject 生成 Visual Studio 项目，构建 Development Editor / Win64 的 CampusWalkEditor。
2. 打开项目，等待首次着色器编译完成。编辑器 Python 启动脚本会创建 `/Game/WalkMaterials/M_Campus`。如果未生成，在编辑器中运行 `Content/Python/init_unreal.py`。项目使用内置 Entry 空地图，场景在点击 Play 后生成。
3. 原生版用鼠标转向，WASD 移动，Shift 跑步，数字键 1 / 2 / 3 选择东区、西区或高新，Tab 轮换目标，F 直达，E 盖章，T 切换光线。进度保存在 `Saved/CampusStamps.txt`。
4. 打包前确认已生成主材质，检查 `Content/Scenes` 已随包作为 UFS 数据暂存。原生版使用程序化网格、天空大气、动态太阳与天光，使用基础材质和简化树冠，HUD 使用键盘提示。网页的小地图、触摸控制和额外水面效果为网页端实现。

## 本地检查

在仓库根目录运行 `python -m http.server 8193 --bind 127.0.0.1`，访问 [本地游戏页](http://127.0.0.1:8193/games/ustc/)。直接双击 HTML 会受浏览器本地模块限制。

- Node 22.18+ 运行 `node games/ustc/tests/scene.test.mjs` 检查 GLB 数据布局、三角形索引与所有景点的步行可达性。
- 已提交浏览器用的本地运行库。若需重建，在本目录安装 three 0.180.0 与 esbuild 0.28.2 后运行 `npx esbuild art/engine.js --bundle --format=esm --minify --outfile=vendor/engine.js`，保留 [Three.js MIT 许可](vendor/three.LICENSE.txt)。
- 提交前用桌面和手机视口检查三个校区、地图、昼夜切换、15 枚印章和刷新后的进度。原生项目需另行构建检查。
