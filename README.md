# 大模型订阅与额度实时雷达 (Codex / Gemini / Claude)

站点地址: https://aleadhaidhai.github.io

实时搜集 X.com、GitHub 官方仓库、官方服务状态页、Hacker News、V2EX 与中英文科技媒体中关于大模型订阅套餐、重置额度、限额规则、账单扣费与账号封禁的资讯，并在页面上实时刷新。

## 实时双引擎架构

1. 浏览器直连实时引擎 (`app.js`)
   - 页面打开后默认每 60 秒自动向支持 CORS 的实时接口拉取最新订阅与额度情报（可在右上角“实时配置”中调整为 30 秒高频刷新或点击“立即刷新”）：
     - GitHub Issues Search API：`anthropics/claude-code`、`openai/codex`、`google-gemini/gemini-cli`（仅检索订阅、限额、重置、账单与封禁相关议题）
     - 官方状态页 API：`status.openai.com`、`status.claude.com`、`status.cloud.google.com`
     - Hacker News 实时搜索 API：`hn.algolia.com`
   - 同时直接拉取 `raw.githubusercontent.com` 上的最新 `data/feed.json`，绕过 GitHub Pages CDN 缓存延迟。
   - 捕获到新条目时自动高亮 `NEW` 标记、顶部弹出提示条，并支持开启浏览器高危桌面通知。

2. GitHub Actions 云端自动采集引擎 (`.github/workflows/collect.yml` + `scripts/collect.py`)
   - 每 10 分钟自动运行一次，零第三方依赖（仅 Python 标准库）。
   - 严格过滤通用程序 Bug，仅采集并归类五大主题（重置额度、限额/配额、订阅/套餐、账单/扣费、封号/账号），生成 `data/feed.json` 与 `feed.xml` (RSS 2.0)：
     - X.com 多级采集：默认零配置通过 Google News `site:x.com` 抓取最新 X 帖子；若配置密钥则自动升级为官方 X API v2 / TwitterAPI.io / 自定义 RSSHub。
     - GitHub 官方仓库订阅与额度议题（Actions 内自动使用 `GITHUB_TOKEN`）。
     - OpenAI / Claude / Google Cloud 官方状态页服务健康度与计费/额度事件。
     - Hacker News、V2EX 社区讨论与中英文科技媒体。

3. 可选 Cloudflare Worker 边缘代理 (`worker/worker.js`)
   - 如需在浏览器端直接秒级拉取 X.com、V2EX 与中文新闻，可将 `worker/` 部署到 Cloudflare Workers 免费套餐，再将 Worker 地址填入页面右上角“实时配置”即可。

## 启用 GitHub Pages 与实时采集

1. 将本地代码推送到 `main` 分支后，在 GitHub 仓库进入 `Settings -> Pages`：
   - Source 选择 `Deploy from a branch`
   - Branch 选择 `main`，目录选择 `/ (root)`，保存。
2. 进入 `Settings -> Actions -> General -> Workflow permissions`：
   - 确保勾选 `Read and write permissions`，允许定时任务提交更新后的 `data/feed.json` 与 `feed.xml`。
3. 如需接入更强的 X.com 官方实时流，可在 `Settings -> Secrets and variables -> Actions` 添加以下任一密钥（可选，不配也能直接跑）：
   - `X_BEARER_TOKEN`：X API v2 Bearer Token
   - `TWITTERAPI_IO_KEY`：TwitterAPI.io API Key
   - `RSSHUB_BASE_URL`：自定义 RSSHub / Nitter 搜索 RSS 地址（多个用逗号分隔）

## 本地运行与测试

```bash
# 1. 手动执行一次全源采集
python3 scripts/collect.py

# 2. 启动本地预览服务
python3 -m http.server 8080
# 打开 http://localhost:8080
```
