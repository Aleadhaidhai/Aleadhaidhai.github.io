# 牌桌游戏中心

在线地址：https://aleadhaidhai.github.io

托管于 GitHub Pages 的纯静态在线休闲与桌面联机游戏中心，采用模块化多游戏架构与统一账号通行证。账号在主页一次登录，站内所有游戏共享身份、昵称、头像、偏好设置与云端战绩。

## 目录结构

```text
/
├── index.html                  # 游戏中心主页（统一账号登录、形象设置、游戏大厅）
├── hub.css                     # 游戏中心主页样式
├── privacy.html                # 全站隐私权政策与服务说明
├── manifest.webmanifest        # PWA 应用清单
├── assets/icon.svg             # 站点图标
├── js/
│   ├── auth.js                 # 全站共享账号认证、双层持久化与多游戏战绩同步
│   ├── games-catalog.js        # 游戏注册表（新增游戏登记入口）
│   ├── hub.js                  # 游戏中心主页交互逻辑
│   ├── net.js                  # 全站共享 MQTT over WebSocket 联机房间层（按 gameId 隔离）
│   ├── mqtt-ws.js              # 零依赖 MQTT 3.1.1 WebSocket 客户端
│   ├── sfx.js                  # 全站共享 WebAudio 音效与静音状态
│   └── vendor/supabase.js      # Supabase 前端 SDK
└── games/
    ├── uno/                    # UNO 联机牌桌（/games/uno/）
    │   ├── index.html
    │   ├── styles.css
    │   └── js/
    │       ├── main.js
    │       └── engine.js
    ├── doudizhu/               # 经典斗地主（/games/doudizhu/）
    │   ├── index.html
    │   ├── styles.css
    │   └── js/
    │       ├── main.js
    │       └── engine.js
    ├── guandan/                # 掼蛋、互动教程与好友房（/games/guandan/）
    ├── number-puzzle/          # 数字华容道（/games/number-puzzle/）
    │   ├── index.html
    │   ├── styles.css
    │   ├── assets/
    │   ├── js/
    │   └── tests/
    └── imtheboss/              # 我是大老板（/games/imtheboss/）
        ├── index.html
        ├── styles.css
        └── js/
            ├── main.js
            └── engine.js
```

## 平台能力

1. 一次登录全站共享
   - 接入 Supabase Auth 与 Postgres 行级安全资料表，支持 GitHub、Google 以及免备案邮箱密码与邮箱免密登录。
   - 本地内置双层持久化存储（localStorage 与 Path=/ 分片第一方 Cookie），400 天滑动续期，跨页面与跨标签页自动同步登录态与昵称头像。
   - OAuth 回调地址统一收敛在站点根目录，第三方回调地址：https://slrrukgeotpyexvlquxd.supabase.co/auth/v1/callback

2. 免后端跨网联机通道
   - RoomChannel 支持按 gameId 自动隔离 MQTT 主题（aleadhaidhai/<gameId>/v1/room/<code>）与同设备 BroadcastChannel，手机 4G 或 5G 对称 NAT 下稳定直连。
   - 兼容历史 UNO 邀请链接（/?room=XXXX 自动跳转至 /games/uno/?room=XXXX）。

## 已上线游戏

- [掼蛋](./games/guandan/) 支持四人组队、好友房电脑补位和[单人练习](./games/guandan/?mode=solo)。[七节互动教程](./games/guandan/?mode=tutorial)从跟一对学到配牌和接风。实战可点「提示」轮换出牌建议，下一副自动贡还。详见[设计文档与测试方法](./docs/guandan.md)。

- [数字华容道](./games/number-puzzle/) 从 5 步入门，提供 12 个循序渐进的 3×3 关卡。卡住时点「提示」，按箭头移动金色数字。也可自由挑战 3×3、4×4 和 5×5 随机棋盘。各关和各尺寸分别在当前浏览器保存进度与纪录，通关计入大厅战绩。详见[设计文档](./docs/number-puzzle.md)。在项目根目录运行 `node --test games/number-puzzle/tests/*.mjs` 验证游戏逻辑。

- 灰港往事（[进入游戏](./games/greyharbor/)）为单人回合制经营游戏。七季共 42 周，包含地盘争夺、角色关系、司法与市长选举。进度保存在当前浏览器，终局计入大厅战绩。[设计记录](./GREY_HARBOR_DESIGN.md)。在项目根目录运行 `node --test games/greyharbor/tests/*.mjs` 验证游戏逻辑。

- UNO 联机牌桌（./games/uno/）：官方 108 张标准牌组与规则，2 至 6 人好友开房或单人机器人陪练，支持 +4 质疑查验手牌、喊 UNO 抓漏与 500 分积分赛。
- 经典斗地主（./games/doudizhu/）：官方 54 张标准三人规则，支持叫分抢地主、14 种完整牌型、炸弹王炸与春天/反春翻倍、智能出牌提示、手机双行叠牌滑动连选、好友跨网建房与电脑自动补位。
- 我是大老板（./games/imtheboss/）：Sid Sackson 经典商战谈判桌游，16 格商业版图、15 张景气成交卡（第 10 笔起掷骰判定终局）与 98 张官方影响力行动卡，支持 3 至 6 人好友跨网联机分红、猎头招募、旅行卡踢人、拍卡篡位、停止卡反制与 5 秒落槌倒计时。

## 如何接入新游戏

1. 在 games/<game-id>/ 目录下创建独立页面 index.html，引入 ../../js/vendor/supabase.js 与 ../../js/auth.js（联机游戏可复用 ../../js/net.js 并传入 gameId）。
2. 在 js/games-catalog.js 的 GAMES_CATALOG 数组中添加一条配置，主页将自动展示新游戏卡片并统计该游戏战绩。

## 本地预览

```bash
python3 -m http.server 8080
```

打开 http://127.0.0.1:8080 即可进入游戏中心。
