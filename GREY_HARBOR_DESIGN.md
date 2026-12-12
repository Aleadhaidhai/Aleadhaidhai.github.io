# 灰港往事 · Grey Harbor

2026-12-12，选定 A 方案。独立中文单人游戏，入口在 `games/greyharbor/`。城市、角色、剧情均为原创。玩家从 2003 年灰港西区的毒贩起家，带着两名伙伴，面对五个帮派、警局和三名市长候选人。经营、案件和冲突用虚构数值及人物选择表达。

## 方案与取舍

| 方向 | 原理与优点 | 代价、维护与站点影响 |
| --- | --- | --- |
| 一，回合制沙盘 | 一周一次城市结算，地盘、民生、人物和势力共享状态。玩家有时间权衡长期收益 | 复杂度中等，需平衡数值。纯 JS 逻辑可独立测试，静态部署适配性高 |
| 二，即时制 | 游戏引擎连续模拟时间、人物移动和地图动画，现场感强 | 调度、素材、寻路与移动端性能成本高，需要额外依赖，维护复杂 |
| 三，互动叙事 | 数据驱动的事件卡、条件分支及结局，适合手机及角色塑造 | 前端复杂度低，编剧成本高，单独使用时经营自由度有限 |

采用一与三的组合。地图是主要操作界面。每周剧情直接改写沙盘，沙盘决定人物处境和下一批事件。保留站点的账号、战绩和音效接口，城市进度只保存在本机。游戏目录与联机逻辑、数据库和其他牌桌隔离。

## 游玩节奏

- 一局七季，每季六周，依次为街角、码头、王座、孩子们、选票、帝国和余生。每周处理一件剧情、分配三个行动点，读完周报进入下一周。剧情抉择不扣行动点，行动点不结转。
- 开局现金 2,000 美元、三人、一处地盘。八个区各有四个街角。扩张、经营、招募、安抚、谈判、产业投资、社区建设、司法和政治活动争夺同一份预算。
- 五个势力按性格和当前控制范围行动。联盟提供保护及协作机会，地盘易手会改变收益。人物有不同的能力、忠诚、野心和压力，可能离队或被捕。居民信任与治安影响市场。
- 市长选举定期结算，各届政策影响警务、民生和商业。警方关注、案件、审判与监狱形成独立剧情。关键决定有后续回响。结局涵盖地下皇帝、幕后掌权者、商业大亨、金盆洗手、终身监禁、众叛亲离、昨日新闻。
- 手动档和自动档一起保留剧情选择、随机种子、势力状态、新闻和账目。读取旧档不应重掷判定。存储异常须向玩家提示。

## 界面和验证

夜港俯视图是桌面主画面。钢蓝街区、码头灯火和不同势力的徽记对应实时控制权。右侧结合街景与人物来电，手机上将地图与事件纵向排列。重点验证整局推进、选举与司法、七种结局、资源边界、存读档、游戏大厅入口及不同屏幕的操作。

## 美术生成记录

使用内置 image_gen 生成，WebP 素材位于 `games/greyharbor/assets/`，人物与街景分别按 4 × 3 和 2 × 4 等分显示。以下为最终提示词。

### harbor.webp

Use case: stylized-concept. Asset type: full-bleed game background. Make a striking landscape 3:2 aspect ratio, intricate hand-painted realistic aerial city map, cinematic nightscape of a huge gritty fictional American eastern seaport in 2003, seen from high above, oblique aerial bird's eye at 58 degrees, rich strategy video game world art. Edge to edge city terrain with ABSOLUTELY NO sky or horizon. City has distinctive separate neighborhoods and a serpentine dark blue river from upper right twisting through center-right towards bottom center opening into working harbor. Several elevated steel bridges crossing it with golden pinpoints of lights. Across lower right industrial waterfront docks, gigantic cargo cranes and ships, piers. To the lower left smokestacks pulsing with steam lit by sparks. Middle left: navy brick tenements and amber-lit road grid, low row houses. CENTRAL island of art deco downtown towers, majestic illuminated city hall dome. East high rises and east college. Farther away hilly north suburbs, pine trees and pale fog receding in dim blue light. Vast number of connected street blocks. Very distinct winding roadways illuminated by warm tungsten street lights connecting districts through city like tiny threads of gold. Deep Prussian blue and charcoal night shadows, luminous steel-blue building facades, a thousand tiny amber window lights and reflections, faint wisps of smoke. Moody sophisticated noir color grading, evocative dense environmental detail, realistic, ink-wash textured concept painting with sharp clear detail, reminiscent of the highest quality prestige crime strategy game maps. No overlay, NO TEXT, no borders, no lines drawn on it, no labels, no icons, no UI, no frame. Full bleed.

### cast.webp

Use case: stylized-concept. Asset type: 12 individual character portraits packed into a perfect 4 column by 3 row grid. Landscape 4:3. Exactly TWELVE equal square tiles in 4 columns and 3 rows with zero margins or gutters or frames or text. Each tile a complete centered head and shoulder portrait of a different original fictional adult in a gritty American East Coast harbor city crime drama circa 2003. Exceptional painterly realism, very detailed digital gouache, dramatic chiaroscuro angular features, amber streetlight on one side of face, cool steel blue on the other, dark defocused nighttime settings. Different three quarter angles, serious and full of character. Mid-closeup with hair fully in frame. Row 1 left to right: 24yo black man in dark beanie and hoodie with short goatee and soulful determined eyes; 32yo mixed race black woman accountant with curly hair wearing a leather jacket; 38yo black man with shaved head beard wearing a gold chain; a weathered middle-aged white male detective in open-collar shirt and tie. Row 2: formidable heavyset black man with gray beard wearing dark wool coat; Italian American woman in her fifties with black bob hair wearing a burgundy suit; white male docker with red beard in navy watch cap work clothes; young Latino man with close cropped hair and red track jacket. Row 3: wealthy East Asian businessman age 50 in dark glasses; gray-haired white male politician in suit; dignified black female politician in glasses and blazer 50 years old; handsome middle-aged Latino man with wavy dark hair suited for mayoral campaign. No text, no symbols, no logos, no spacing. Perfect rectangular contact sheet.

### streets.webp

Use case: stylized-concept. Asset type: 8 atmospheric district location illustrations on one SQUARE contact sheet. Square aspect ratio. STRICT grid with TWO columns and FOUR rows, exactly EIGHT equal ultra wide landscape scenes (each scene 2:1). All edges perfectly aligned. NO gutters NO borders NO text. Every image is an incredible cinematic, gritty 2003 American eastern port city at blue hour, from street level. Premium video game digital matte painting, hand-painted illustrative realism with fine brushwork, deep cold blue hazy skies, vivid orange and golden light sources, rain-slick reflective pavement, analog grain, dark moody crime drama. Differ sharply in imagery. First row LEFT: wide angle in a poor Baltimore brick rowhouse street corner with iconic brownstone stoops, overhead cables, orange glowing corner convenience store at right, old parked dark sedan, distant city skyline, two small dark silhouettes near entrance. First row RIGHT: big hillside mansion with manicured gardens and lit windows. Second row LEFT: grand government city hall building white dome at night. Second row RIGHT: grim housing project high rise apartment blocks. Third row LEFT: distressed industrial steel mill orange smoke, towers. Third row RIGHT: lively business strip neon shop signs, downtown towers and taxicabs. Fourth row LEFT: collegiate gothic university bell tower, trees. Fourth row RIGHT: hulking shipping cranes on wet docks and ocean going ship. Composition of 2 columns 4 rows of same size wide scenes perfectly aligned vertically and horizontally. No captions, no frames, no typography.

## 实施与回归

首版包括 21 集主线、84 个普通支线和 8 个局势事件。每季第 1、3、6 周固定主线，其他三周优先触发符合条件且未出现的局势事件。每局最多经历 42 个事件。每 10 周选举一次。每种当选政策在下一周生效。决定剧情后依然可以分配行动点。

- `games/greyharbor/js/world.js` 和 `stories.js` 保存人物、街区、产业和剧本，`engine.js` 负责行动条件、结算与结局。
- `view.js` 和 `sheets.js` 渲染地图和管理对话框，`icons.js` 绘制图标，`radio.js` 合成可选电台，`main.js` 负责操作与站点集成。
- `storage.js` 使用 IndexedDB，一个自动档、三个手动档，同一浏览器站点共用。用随机状态及版本号保持读档结果一致，旧页面写入自动档发生冲突时会提示。禁用持久化存储时退回到会话内存，离开后进度丢失。
- 从仓库根目录运行 `node --test games/greyharbor/tests/*.mjs`。页面通过静态 HTTP 服务加载模块。站点版复用共享账号和音效，只有战绩沿用账号同步逻辑。离线单文件另行交付，内嵌图片和脚本，省去大厅跳转和账号接入。
