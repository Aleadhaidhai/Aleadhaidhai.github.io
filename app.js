(() => {
  "use strict";

  const REPO_RAW_FEED =
    "https://raw.githubusercontent.com/Aleadhaidhai/Aleadhaidhai.github.io/main/data/feed.json";
  const LOCAL_FEED = "./data/feed.json";
  const MAX_ITEMS = 360;
  const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

  const STORAGE_KEY = "ai_bug_radar_prefs_v1";

  const PRODUCT_META = {
    "claude-code": { label: "Claude", cls: "badge-claude" },
    codex: { label: "OpenAI / Codex", cls: "badge-codex" },
    gemini: { label: "Gemini", cls: "badge-gemini" },
  };

  const CATEGORY_META = {
    reset: "重置额度",
    quota: "限额/配额",
    subscription: "订阅/套餐",
    billing: "账单/扣费",
    account: "封号/账号",
  };

  const VALID_CATEGORIES = new Set(Object.keys(CATEGORY_META));

  const SEVERITY_META = {
    critical: { label: "高危", rank: 4 },
    high: { label: "重要", rank: 3 },
    medium: { label: "一般", rank: 2 },
    info: { label: "动态", rank: 1 },
  };

  const PRODUCT_PATTERNS = {
    "claude-code":
      /\bclaude[\s\-_]?code\b|\banthropics\/claude-code\b|\bclaude[\s\-]?(pro|max|team|enterprise)\b|\b(claude|anthropic)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|ban(?:ned)?|limit\w*|allowance|429|pricing|tier|plan)\b|(?:claude|anthropic|克劳德).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
    codex:
      /\bcodex\b|\bopenai\/codex\b|\bchatgpt[\s\-]?(plus|pro|team|business|go)\b|\b(openai|chatgpt)\b.*?\b(subscri\w*|quota|reset\w*|allowance|billing|credits?|ban(?:ned)?|limit\w*|429|pricing|tier|plan)\b|(?:openai|chatgpt|codex).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
    gemini:
      /\bgemini[\s\-]?(cli|code|pro|ultra|advanced)\b|\bgoogle-gemini\/gemini-cli\b|\bgoogle\s+(?:one\s+)?ai\s+(?:pro|ultra|studio)\b|\bcode\s+assist\b|\b(antigravity|gemini)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|limit\w*|429|pricing|tier|plan)\b|(?:gemini|antigravity).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
  };

  const CATEGORY_PATTERNS = {
    reset:
      /\b(quota\s+reset\w*|reset\w*\s+(?:[^\s.,!?;:]{1,20}\s+){0,4}(?:quota|limit|allowance|usage|cap)|(?:quota|limit|allowance|usage|codex)\s+(?:[^\s.,!?;:]{1,20}\s+){0,5}reset\w*|(?:weekly|daily|monthly|5[\s\-]?hour|session)\s+(?:quota\s+|usage\s+|limit\s+)?reset\w*|refresh\w*\s+quota|quota\s+refresh\w*|bonus\s+quota|free\s+quota|reset\s+timer|cooldown\s+reset)\b|重置[^\s，。！？；：]{0,12}(?:额度|限额|配额)|(?:额度|限额|配额)[^\s，。！？；：]{0,12}重置|刷新额度|额度刷新|恢复额度|免费额度|赠送额度|冷却重置|重置卡|全局重置/i,
    quota:
      /\b(usage[\s\-]?limit\w*|rate[\s\-]?limit\w*|weekly[\s\-]?limit\w*|daily[\s\-]?limit\w*|message[\s\-]?limit\w*|session[\s\-]?limit\w*|merged\s+usage\s+limits?|shared\s+usage|usage\s+allowance|usage\s+cap|quota\b|429\b|too\s+many\s+requests|hit\s+(?:your\s+|the\s+)?(?:usage\s+|rate\s+|weekly\s+)?limit|exhaust\w*\s+quota|burning\s+through\s+.*?\bquota)\b|限额|额度|配额|周限额|日限额|用量上限|速率限制|频率限制|超限|额度用尽|下调.*限额|提升.*限额|共享额度/i,
    subscription:
      /\b(subscri(?:be|ber|bers|ption|ptions|bing)|membership|(?:chatgpt|codex|claude|gemini|google\s+ai|google\s+one)\s+(?:plus|pro|max|ultra|advanced|team|enterprise|go)\b|(?:plus|pro|max|ultra|team|enterprise)\s+(?:plan|tier|subscri\w*|user[s]?|member[s]?)|free\s+tier|paid\s+(?:plan|tier)|5x\s+pro|20x\s+max|\$(?:20|100|200)\s*(?:\/\s*mo|plan|tier|month)|upgrade\s+(?:plan|to\s+pro|to\s+max|to\s+plus)|downgrade\s+plan|cancel\s+subscri\w*)\b|订阅|会员|套餐|续费|升级套餐|降级套餐|免费版|付费版|月费|年费|包月|会员权益/i,
    billing:
      /\b(billing|invoice[s]?|overcharg\w*|double[\s\-]?charg\w*|unexpected\s+charg\w*|refund[s]?|payment\s+(?:failed|error|declined|issue)|purchased?\s+.*?\bcredits?|credit[s]?\s+(?:balance|arrival|delay\w*|expir\w*|mistake)|prepaid\s+credits?|api\s+credits?|wrong\s+billing)\b|扣费|账单|退款|充值|余额|点数|积分|信用卡|支付失败|多扣费|计费异常/i,
    account:
      /\b(account[s]?\s+(?:ban|banned|suspended|disabled|deactivated|terminated|locked)|mass\s+ban\w*|ban\s+wave|banned\s+(?:from|account|users?)|suspend\w+\s+account|subscription\s+(?:not\s+working|missing|disappeared|not\s+recognized|expired))\b|封号|封禁|停用账号|禁用账号|封号潮|大规模封号|账号被封|掉订阅|订阅失效/i,
  };

  const NON_SUB_BUG_NOISE_PATTERN =
    /\b(ram|memory\s+leak|segfault|sixel|dock\.setbadge|theme\s+style|prompt\s+injection|xss|rce|cve-\d+|syntax\s+highlighting|cursor\s+position|keybinding|window\s+resize|git\s+worktree)\b|提示词注入|内存泄漏|闪退/i;

  const GCP_AI_PATTERN =
    /\b(gemini|vertex\s+ai|generative\s+ai|ai\s+studio|code\s+assist|duet\s+ai|antigravity)\b/i;

  const state = {
    itemsMap: new Map(),
    newIds: new Set(),
    serviceStatus: {},
    sourceHealth: {},
    snapshotGeneratedAt: null,
    directSyncAt: null,
    filters: {
      product: "all",
      source: "all",
      category: "all",
      query: "",
      sort: "time",
    },
    prefs: loadPrefs(),
    isSyncing: false,
    countdown: 60,
    timerId: null,
    initialLoaded: false,
    notificationsEnabled: false,
  };

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        theme: raw.theme || "dark",
        intervalSec: Number.isFinite(raw.intervalSec) ? raw.intervalSec : 60,
        workerUrl: typeof raw.workerUrl === "string" ? raw.workerUrl.trim() : "",
        githubToken: typeof raw.githubToken === "string" ? raw.githubToken.trim() : "",
      };
    } catch {
      return { theme: "dark", intervalSec: 60, workerUrl: "", githubToken: "" };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.prefs));
    } catch {
      // ignore storage errors
    }
  }

  // --- DOM Helpers ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function cleanText(str, maxLen = 300) {
    const plain = String(str || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/^\s*#{1,6}\s*(?:Preflight Checklist|What['’]s Wrong|Bug Description|Environment Info|Steps to Reproduce|Expected Behavior|Actual Behavior)[?？:：\s]*/gim, " ")
      .replace(/^\s*[-*]\s*\[[ xX]\]\s*.*$/gm, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/^\s*#{1,6}\s+/gm, " ")
      .replace(/^\s*>\s?/gm, " ")
      .replace(/\*\*|__|~~|`/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return plain.length > maxLen ? `${plain.slice(0, maxLen - 1)}…` : plain;
  }

  function formatRelativeTime(iso) {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return "--";
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return `${diffSec} 秒前`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分钟前`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} 小时前`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 14) return `${diffDay} 天前`;
    return new Date(ts).toLocaleDateString("zh-CN");
  }

  function formatClock(dateObj) {
    if (!dateObj) return "--";
    return dateObj.toLocaleTimeString("zh-CN", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function hashId(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `live_${(h >>> 0).toString(16)}`;
  }

  function detectProducts(text, forced = null) {
    const out = [];
    if (forced) out.push(forced);
    for (const [k, re] of Object.entries(PRODUCT_PATTERNS)) {
      if (!out.includes(k) && re.test(text)) out.push(k);
    }
    return out;
  }

  function detectCategories(text, forced = []) {
    const out = [...forced];
    for (const [k, re] of Object.entries(CATEGORY_PATTERNS)) {
      if (!out.includes(k) && re.test(text)) out.push(k);
    }
    return out;
  }

  function computeSeverity(sourceType, categories, text, impact = "", engagement = 0) {
    const low = text.toLowerCase();
    if (sourceType === "status") {
      if (impact === "critical" || impact === "major") return "critical";
      if (impact === "minor" || /degraded|delay/.test(low)) return "high";
      return "medium";
    }
    if (
      /\b(mass\s+ban\w*|ban\s+wave|billing\s+mistake|overcharg\w*|double[\s\-]?charg\w*|unexpected\s+charg\w*)\b|大规模封号|封号潮|扣费异常|多扣费/i.test(
        low
      )
    ) {
      return "critical";
    }
    if (
      categories.some((c) => c === "reset" || c === "quota" || c === "billing" || c === "account") ||
      engagement >= 20
    ) {
      return "high";
    }
    return "medium";
  }

  function normalizeLiveItem({
    id,
    title,
    summary = "",
    url,
    sourceType,
    sourceName,
    publishedAt,
    author = "",
    forcedProduct = null,
    forcedCategories = [],
    tags = [],
    engagement = 0,
    impact = "",
  }) {
    const t = cleanText(title, 200);
    const s = cleanText(summary, 320);
    if (!t || t.length < 10 || !url) return null;
    const ts = Date.parse(publishedAt);
    if (Number.isFinite(ts) && Date.now() - ts > MAX_AGE_MS && impact !== "major" && impact !== "critical") {
      return null;
    }

    const titleCats = detectCategories(t);
    if (NON_SUB_BUG_NOISE_PATTERN.test(t) && !titleCats.length) return null;

    const tagText = tags.join(" ");
    const combined = `${t} ${s} ${tagText}`;
    const products = detectProducts(combined, forcedProduct);
    if (!products.length) return null;

    if (sourceType === "github" || sourceType === "hn") {
      const titleTagCats = detectCategories(`${t} ${tagText}`);
      if (!titleTagCats.length) return null;
    }

    const validForced = forcedCategories.filter((c) => VALID_CATEGORIES.has(c));
    const categories = detectCategories(combined, validForced);
    if (!categories.length) return null;

    const severity = computeSeverity(sourceType, categories, combined, impact, engagement);

    return {
      id: id || hashId(`${sourceType}:${url}`),
      title: t,
      summary: s && s.toLowerCase() !== t.toLowerCase() ? s : "",
      url,
      source_type: sourceType,
      source_name: sourceName,
      author: cleanText(author, 60),
      products,
      categories,
      severity,
      is_subscription_related: true,
      engagement,
      tags: tags.slice(0, 5),
      published_at: Number.isFinite(ts) ? new Date(ts).toISOString() : new Date().toISOString(),
      live_fetched: true,
    };
  }

  async function fetchJson(url, opts = {}, timeoutMs = 10000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...opts, signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Data Sources ---

  async function fetchSnapshotFeed() {
    const bust = `t=${Date.now()}`;
    const isLocalHost =
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1" ||
      location.protocol === "file:";
    const candidates = isLocalHost
      ? [`${LOCAL_FEED}?${bust}`, `${REPO_RAW_FEED}?${bust}`]
      : [`${REPO_RAW_FEED}?${bust}`, `${LOCAL_FEED}?${bust}`];

    for (const url of candidates) {
      try {
        const data = await fetchJson(url, { cache: "no-store" }, 9000);
        if (data && Array.isArray(data.items)) {
          return data;
        }
      } catch {
        // try fallback
      }
    }
    return null;
  }

  async function fetchDirectStatuses() {
    const statusMap = {};
    const items = [];
    let okCount = 0;

    // OpenAI
    const pOpenAI = (async () => {
      const [sum, incs] = await Promise.all([
        fetchJson("https://status.openai.com/api/v2/summary.json"),
        fetchJson("https://status.openai.com/api/v2/incidents.json"),
      ]);
      okCount++;
      statusMap.codex = {
        provider: "OpenAI / Codex",
        indicator: sum.status?.indicator || "none",
        description: sum.status?.description || "All Systems Operational",
        active_incidents: (sum.incidents || []).length,
      };
      for (const inc of (incs.incidents || []).slice(0, 10)) {
        const body = inc.incident_updates?.[0]?.body || "";
        const text = `${inc.name || ""} ${body}`.toLowerCase();
        if (!/codex|chatgpt|api|login|billing|plus|pro|model|auth|response/.test(text)) continue;
        const item = normalizeLiveItem({
          id: `st_openai_${inc.id}`,
          title: `[OpenAI Status · ${inc.status}] ${inc.name}`,
          summary: body,
          url: inc.shortlink || "https://status.openai.com",
          sourceType: "status",
          sourceName: "OpenAI Status",
          publishedAt: inc.updated_at || inc.created_at,
          forcedProduct: "codex",
          forcedCategories: [],
          tags: [inc.status, inc.impact].filter(Boolean),
          impact: inc.status === "resolved" ? "none" : inc.impact || "minor",
        });
        if (item) items.push(item);
      }
    })();

    // Claude
    const pClaude = (async () => {
      const [sum, incs] = await Promise.all([
        fetchJson("https://status.claude.com/api/v2/summary.json"),
        fetchJson("https://status.claude.com/api/v2/incidents.json"),
      ]);
      okCount++;
      statusMap["claude-code"] = {
        provider: "Anthropic / Claude Code",
        indicator: sum.status?.indicator || "none",
        description: sum.status?.description || "All Systems Operational",
        active_incidents: (sum.incidents || []).length,
      };
      for (const inc of (incs.incidents || []).slice(0, 10)) {
        const body = inc.incident_updates?.[0]?.body || "";
        const item = normalizeLiveItem({
          id: `st_claude_${inc.id}`,
          title: `[Claude Status · ${inc.status}] ${inc.name}`,
          summary: body,
          url: inc.shortlink || "https://status.claude.com",
          sourceType: "status",
          sourceName: "Claude Status",
          publishedAt: inc.updated_at || inc.created_at,
          forcedProduct: "claude-code",
          forcedCategories: [],
          tags: [inc.status, inc.impact].filter(Boolean),
          impact: inc.status === "resolved" ? "none" : inc.impact || "minor",
        });
        if (item) items.push(item);
      }
    })();

    // Google Cloud / Gemini
    const pGcp = (async () => {
      const incs = await fetchJson("https://status.cloud.google.com/incidents.json");
      okCount++;
      let active = 0;
      for (const inc of (incs || []).slice(0, 25)) {
        const blob = `${inc.service_name || ""} ${inc.external_desc || ""} ${JSON.stringify(
          inc.affected_products || []
        )}`;
        if (!GCP_AI_PATTERN.test(blob)) continue;
        const isActive = !inc.end;
        if (isActive) active++;
        const uri = inc.uri ? `https://status.cloud.google.com/${inc.uri.replace(/^\//, "")}` : "https://status.cloud.google.com/";
        const item = normalizeLiveItem({
          id: `st_gcp_${inc.id}`,
          title: `[Google Cloud · ${inc.service_name || "Gemini"}] ${cleanText(inc.external_desc, 120)}`,
          summary: inc.most_recent_update?.text || "",
          url: uri,
          sourceType: "status",
          sourceName: "Google Cloud Status",
          publishedAt: inc.modified || inc.begin,
          forcedProduct: "gemini",
          forcedCategories: [],
          tags: [isActive ? "ongoing" : "resolved", inc.severity].filter(Boolean),
          impact: isActive ? (inc.severity === "high" ? "major" : "minor") : "none",
        });
        if (item) items.push(item);
      }
      statusMap.gemini = {
        provider: "Google / Gemini",
        indicator: active > 0 ? "minor" : "none",
        description: active > 0 ? `${active} 个 Gemini/AI 活动故障` : "All Systems Operational",
        active_incidents: active,
      };
    })();

    await Promise.allSettled([pOpenAI, pClaude, pGcp]);
    return { statusMap, items, ok: okCount > 0 };
  }

  const REPO_TO_PROD = {
    "anthropics/claude-code": "claude-code",
    "openai/codex": "codex",
    "google-gemini/gemini-cli": "gemini",
  };

  let lastGitHubSyncMs = 0;
  let cachedGitHubItems = [];

  async function fetchDirectGitHub(manual = false) {
    if (
      !state.prefs.githubToken &&
      !manual &&
      cachedGitHubItems.length > 0 &&
      Date.now() - lastGitHubSyncMs < 55000
    ) {
      return { items: cachedGitHubItems, ok: true };
    }

    const headers = { Accept: "application/vnd.github+json" };
    if (state.prefs.githubToken) {
      headers.Authorization = `Bearer ${state.prefs.githubToken}`;
    }

    const q =
      'repo:anthropics/claude-code repo:openai/codex repo:google-gemini/gemini-cli is:issue is:open in:title (quota OR subscription OR billing OR "usage limit" OR reset)';
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(
      q
    )}&sort=updated&order=desc&per_page=30`;

    try {
      const data = await fetchJson(url, { headers });
      const items = [];
      for (const issue of data.items || []) {
        if (issue.pull_request) continue;
        const repo = String(issue.repository_url || "").replace(
          "https://api.github.com/repos/",
          ""
        );
        const prod = REPO_TO_PROD[repo] || null;
        const labels = (issue.labels || []).map((l) => l.name).filter(Boolean);
        const eng = (issue.comments || 0) + (issue.reactions?.total_count || 0) * 2;
        const item = normalizeLiveItem({
          id: `gh_${repo.replace("/", "_")}_${issue.number}`,
          title: `#${issue.number} ${issue.title || ""}`,
          summary: issue.body || "",
          url: issue.html_url,
          sourceType: "github",
          sourceName: `GitHub · ${repo}`,
          publishedAt: issue.updated_at || issue.created_at,
          author: issue.user?.login || "",
          forcedProduct: prod,
          tags: labels,
          engagement: eng,
        });
        if (item) items.push(item);
      }
      cachedGitHubItems = items;
      lastGitHubSyncMs = Date.now();
      return { items, ok: true };
    } catch {
      return { items: cachedGitHubItems, ok: cachedGitHubItems.length > 0 };
    }
  }

  async function fetchDirectHN() {
    const queries = [
      "Claude quota OR limit OR subscription",
      "Codex ChatGPT quota OR limit OR subscription",
      "Gemini quota OR limit OR subscription",
    ];
    const cutoff = Math.floor((Date.now() - MAX_AGE_MS) / 1000);
    const items = [];
    let okCount = 0;

    await Promise.allSettled(
      queries.map(async (q) => {
        const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
          q
        )}&tags=story&numericFilters=created_at_i>${cutoff}&hitsPerPage=12`;
        const data = await fetchJson(url);
        okCount++;
        for (const hit of data.hits || []) {
          const item = normalizeLiveItem({
            id: `hn_${hit.objectID}`,
            title: hit.title || "",
            summary: hit.story_text || "",
            url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
            sourceType: "hn",
            sourceName: "Hacker News",
            publishedAt: hit.created_at,
            author: hit.author || "",
            engagement: (hit.points || 0) + (hit.num_comments || 0),
          });
          if (item) items.push(item);
        }
      })
    );
    return { items, ok: okCount > 0 };
  }

  async function fetchWorkerRelay() {
    const base = state.prefs.workerUrl.replace(/\/+$/, "");
    if (!base) return { items: [], ok: false, enabled: false };
    try {
      const data = await fetchJson(`${base}/api/live?t=${Date.now()}`, {}, 12000);
      return { items: Array.isArray(data.items) ? data.items : [], ok: true, enabled: true };
    } catch {
      return { items: [], ok: false, enabled: true };
    }
  }

  // --- Merge & Dedup ---

  function canonicalKey(item) {
    if (item.url && !item.url.includes("news.google.com")) {
      try {
        const u = new URL(item.url);
        return `${item.source_type}:${u.origin}${u.pathname.replace(/\/+$/, "")}`;
      } catch {
        // fallback
      }
    }
    const normTitle = String(item.title || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "")
      .slice(0, 64);
    return `${item.source_type}:${normTitle}`;
  }

  function mergeItems(incoming, trackNew = false) {
    const newlyAdded = [];
    for (const raw of incoming) {
      if (!raw || !raw.title || !raw.url) continue;
      const validCats = (raw.categories || []).filter((c) => VALID_CATEGORIES.has(c));
      if (!validCats.length) continue;
      const normalized = validCats.length === (raw.categories || []).length ? raw : { ...raw, categories: validCats };
      const key = canonicalKey(normalized);
      const existing = state.itemsMap.get(key);
      if (!existing) {
        state.itemsMap.set(key, normalized);
        if (trackNew) {
          state.newIds.add(key);
          newlyAdded.push(normalized);
        }
      } else {
        // Keep richer/fresher record
        const prevTs = Date.parse(existing.published_at) || 0;
        const nextTs = Date.parse(normalized.published_at) || 0;
        if (nextTs >= prevTs || (normalized.live_fetched && !existing.live_fetched)) {
          state.itemsMap.set(key, {
            ...existing,
            ...normalized,
            engagement: Math.max(existing.engagement || 0, normalized.engagement || 0),
          });
        }
      }
    }

    // Trim to MAX_ITEMS
    if (state.itemsMap.size > MAX_ITEMS) {
      const sorted = Array.from(state.itemsMap.entries()).sort(
        (a, b) => (Date.parse(b[1].published_at) || 0) - (Date.parse(a[1].published_at) || 0)
      );
      state.itemsMap = new Map(sorted.slice(0, MAX_ITEMS));
    }
    return newlyAdded;
  }

  function setChannelChip(chan, status, labelSuffix = "") {
    const el = document.querySelector(`.chan-chip[data-chan="${chan}"]`);
    if (!el) return;
    el.classList.remove("chan-ok", "chan-warn", "chan-pending");
    el.classList.add(status === "ok" ? "chan-ok" : status === "warn" ? "chan-warn" : "chan-pending");
    if (labelSuffix) {
      const base = el.dataset.base || el.textContent;
      el.dataset.base = base;
      el.textContent = `${base} ${labelSuffix}`;
    }
  }

  async function syncAll(manual = false) {
    if (state.isSyncing) return;
    state.isSyncing = true;
    const livePill = $("#livePill");
    const refreshIcon = $("#refreshIcon");
    livePill.classList.add("syncing");
    $("#liveLabel").textContent = manual ? "正在刷新..." : "实时同步中...";
    refreshIcon.classList.add("spinning");

    const trackNew = state.initialLoaded;
    const newlyAdded = [];

    const [snapRes, statusRes, ghRes, hnRes, workerRes] = await Promise.allSettled([
      fetchSnapshotFeed(),
      fetchDirectStatuses(),
      fetchDirectGitHub(manual),
      fetchDirectHN(),
      fetchWorkerRelay(),
    ]);

    if (snapRes.status === "fulfilled" && snapRes.value) {
      const snap = snapRes.value;
      state.snapshotGeneratedAt = snap.generated_at || null;
      state.sourceHealth = { ...(snap.source_health || {}) };
      if (snap.service_status) {
        state.serviceStatus = { ...snap.service_status, ...state.serviceStatus };
      }
      newlyAdded.push(...mergeItems(snap.items || [], trackNew));
      const xCount = (snap.items || []).filter((i) => i.source_type === "x").length;
      setChannelChip("x", xCount > 0 ? "ok" : "warn", xCount > 0 ? `(${xCount})` : "");
      setChannelChip("news", "ok");
    } else {
      setChannelChip("x", "warn");
      setChannelChip("news", "warn");
    }

    if (statusRes.status === "fulfilled" && statusRes.value.ok) {
      state.serviceStatus = { ...state.serviceStatus, ...statusRes.value.statusMap };
      newlyAdded.push(...mergeItems(statusRes.value.items, trackNew));
      setChannelChip("status", "ok");
      state.sourceHealth.browser_status = { status: "ok", count: statusRes.value.items.length };
    } else {
      setChannelChip("status", "warn");
    }

    if (ghRes.status === "fulfilled" && ghRes.value.ok) {
      newlyAdded.push(...mergeItems(ghRes.value.items, trackNew));
      setChannelChip("github", "ok", `(${ghRes.value.items.length})`);
      state.sourceHealth.browser_github = { status: "ok", count: ghRes.value.items.length };
    } else {
      setChannelChip("github", "warn");
    }

    if (hnRes.status === "fulfilled" && hnRes.value.ok) {
      newlyAdded.push(...mergeItems(hnRes.value.items, trackNew));
      setChannelChip("hn", "ok");
      state.sourceHealth.browser_hn = { status: "ok", count: hnRes.value.items.length };
    } else {
      setChannelChip("hn", "warn");
    }

    if (workerRes.status === "fulfilled" && workerRes.value.enabled) {
      if (workerRes.value.ok) {
        newlyAdded.push(...mergeItems(workerRes.value.items, trackNew));
        setChannelChip("x", "ok", "实时代理");
        state.sourceHealth.edge_worker = { status: "ok", count: workerRes.value.items.length };
      } else {
        state.sourceHealth.edge_worker = { status: "error", count: 0 };
      }
    }

    state.directSyncAt = new Date();
    state.initialLoaded = true;
    state.isSyncing = false;
    livePill.classList.remove("syncing");
    refreshIcon.classList.remove("spinning");
    $("#liveLabel").textContent =
      state.prefs.intervalSec > 0 ? "实时直连中" : "已暂停自动刷新";

    renderAll();

    if (trackNew && newlyAdded.length > 0) {
      showNewBanner(newlyAdded);
      maybeNotify(newlyAdded);
    }
  }

  function showNewBanner(newlyAdded) {
    const banner = $("#newBanner");
    $("#newBannerText").textContent = `刚刚捕获 ${newlyAdded.length} 条新的订阅/额度情报`;
    banner.classList.remove("hidden");
  }

  function maybeNotify(newlyAdded) {
    if (!state.notificationsEnabled || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const important = newlyAdded.filter((i) => i.severity === "critical" || i.severity === "high");
    if (!important.length) return;
    const top = important[0];
    new Notification(`[${top.source_name}] ${top.products.join("/")}`, {
      body: top.title,
      tag: top.id,
    });
  }

  // --- Filtering & Rendering ---

  function getFilteredItems() {
    const all = Array.from(state.itemsMap.values());
    const { product, source, category, query, sort } = state.filters;
    const q = query.trim().toLowerCase();

    const filtered = all.filter((item) => {
      if (product !== "all" && !(item.products || []).includes(product)) return false;
      if (source !== "all" && item.source_type !== source) return false;
      if (category !== "all" && !(item.categories || []).includes(category)) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.source_name} ${item.author} ${(
          item.tags || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === "severity") {
        const sr =
          (SEVERITY_META[b.severity]?.rank || 0) - (SEVERITY_META[a.severity]?.rank || 0);
        if (sr !== 0) return sr;
      } else if (sort === "engagement") {
        const er = (b.engagement || 0) - (a.engagement || 0);
        if (er !== 0) return er;
      }
      return (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0);
    });

    return filtered;
  }

  function renderStatusCards() {
    const all = Array.from(state.itemsMap.values());
    const dayAgo = Date.now() - 24 * 3600 * 1000;

    for (const vendor of ["claude-code", "codex", "gemini"]) {
      const card = document.getElementById(`status-${vendor}`);
      if (!card) continue;
      const st = state.serviceStatus[vendor];
      const lightEl = card.querySelector('[data-role="light"]');
      const descEl = card.querySelector('[data-role="desc"]');
      const incEl = card.querySelector('[data-role="incidents"]');
      const totalEl = card.querySelector('[data-role="total"]');
      const recentEl = card.querySelector('[data-role="recent"]');

      const vItems = all.filter((i) => (i.products || []).includes(vendor));
      const vRecent = vItems.filter((i) => (Date.parse(i.published_at) || 0) >= dayAgo);
      totalEl.textContent = String(vItems.length);
      recentEl.textContent = String(vRecent.length);

      if (st) {
        const ind = st.indicator || "none";
        lightEl.className = `status-light ${
          ind === "none" ? "light-ok" : ind === "minor" ? "light-minor" : "light-major"
        }`;
        descEl.textContent = st.description || "Operational";
        incEl.textContent = String(st.active_incidents || 0);
      }
    }

    // Update segmented tab counts
    const counts = { all: all.length, "claude-code": 0, codex: 0, gemini: 0 };
    for (const it of all) {
      for (const p of it.products || []) {
        if (p in counts) counts[p]++;
      }
    }
    for (const [k, v] of Object.entries(counts)) {
      const el = document.querySelector(`.count-tag[data-count="${k}"]`);
      if (el) el.textContent = String(v);
    }
  }

  function renderTelemetry() {
    $("#directSyncTime").textContent = formatClock(state.directSyncAt);
    $("#snapshotSyncTime").textContent = state.snapshotGeneratedAt
      ? formatRelativeTime(state.snapshotGeneratedAt)
      : "仅浏览器直连";
    $("#totalCount").textContent = String(state.itemsMap.size);
  }

  function renderFeed() {
    const list = $("#feedList");
    const items = getFilteredItems();
    $("#visibleCount").textContent = String(items.length);

    if (!items.length) {
      list.innerHTML = `
        <div class="empty-state">
          <p>当前筛选条件下暂无匹配的订阅或额度动态。</p>
          <p>可以清除搜索词或切换来源与主题查看全部实时记录。</p>
        </div>
      `;
      return;
    }

    const htmlParts = items.map((item) => {
      const key = canonicalKey(item);
      const isNew = state.newIds.has(key);
      const sev = item.severity || "medium";
      const sevInfo = SEVERITY_META[sev] || SEVERITY_META.medium;
      const sourceCls = item.source_type === "x" ? "tag-source tag-source-x" : "tag-source";

      const prodTags = (item.products || [])
        .map((p) => {
          const m = PRODUCT_META[p];
          return m ? `<span class="tag ${m.cls}">${m.label}</span>` : "";
        })
        .join("");

      const catTags = (item.categories || [])
        .slice(0, 3)
        .map((c) => `<span class="tag tag-cat">${CATEGORY_META[c] || c}</span>`)
        .join("");

      const newBadge = isNew ? `<span class="tag tag-new">NEW</span>` : "";
      const liveBadge = item.live_fetched ? `<span class="tag tag-live">LIVE</span>` : "";
      const authorHtml = item.author ? `<span>作者: ${escapeHtml(item.author)}</span>` : "";
      const engHtml = item.engagement > 0 ? `<span>互动热度: ${item.engagement}</span>` : "";
      const summaryHtml = item.summary
        ? `<p class="card-summary">${escapeHtml(item.summary)}</p>`
        : "";

      return `
        <article class="feed-card sev-${sev} ${isNew ? "is-new" : ""}">
          <div class="card-meta-top">
            <div class="badges-row">
              ${newBadge}
              <span class="tag tag-sev-${sev}">${sevInfo.label}</span>
              ${prodTags}
              <span class="tag ${sourceCls}">${escapeHtml(item.source_name || item.source_type)}</span>
              ${catTags}
              ${liveBadge}
            </div>
            <time class="card-time" datetime="${escapeHtml(item.published_at)}" title="${escapeHtml(item.published_at)}">
              ${formatRelativeTime(item.published_at)}
            </time>
          </div>
          <h2 class="card-title">
            <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>
          </h2>
          ${summaryHtml}
          <div class="card-foot">
            <div class="card-foot-left">
              ${authorHtml}
              ${engHtml}
            </div>
            <a class="card-open-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>
          </div>
        </article>
      `;
    });

    list.innerHTML = htmlParts.join("");
  }

  function renderHealthModal() {
    const container = $("#healthList");
    const entries = Object.entries(state.sourceHealth);
    if (!entries.length) {
      container.textContent = "等待首次同步完成...";
      return;
    }
    container.innerHTML = entries
      .map(([name, info]) => {
        const st = info?.status || "unknown";
        const count = info?.count ?? 0;
        const color =
          st === "ok" ? "var(--ok)" : st === "disabled" ? "var(--text-dim)" : "var(--high)";
        return `
          <div class="health-row">
            <span>${escapeHtml(name)}</span>
            <span style="color:${color}">${escapeHtml(st)} (${count})</span>
          </div>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderStatusCards();
    renderTelemetry();
    renderFeed();
    renderHealthModal();
  }

  // --- Polling Timer ---

  function resetTimer() {
    if (state.timerId) clearInterval(state.timerId);
    const interval = state.prefs.intervalSec;
    const livePill = $("#livePill");
    if (!interval || interval <= 0) {
      livePill.classList.add("paused");
      $("#countdownText").textContent = "手动";
      $("#liveLabel").textContent = "已暂停自动刷新";
      return;
    }
    livePill.classList.remove("paused");
    state.countdown = interval;
    $("#countdownText").textContent = `${state.countdown}s`;
    state.timerId = setInterval(() => {
      if (document.hidden) return;
      state.countdown -= 1;
      if (state.countdown <= 0) {
        state.countdown = interval;
        syncAll(false);
      }
      $("#countdownText").textContent = `${state.countdown}s`;
    }, 1000);
  }

  // --- Event Bindings ---

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    $("#themeToggle").textContent = theme === "dark" ? "☀" : "☾";
  }

  function bindEvents() {
    $("#refreshBtn").addEventListener("click", () => {
      state.newIds.clear();
      $("#newBanner").classList.add("hidden");
      resetTimer();
      syncAll(true);
    });

    $("#themeToggle").addEventListener("click", () => {
      state.prefs.theme = state.prefs.theme === "dark" ? "light" : "dark";
      applyTheme(state.prefs.theme);
      savePrefs();
    });

    $("#notifyBtn").addEventListener("click", async () => {
      if (!("Notification" in window)) {
        alert("当前浏览器不支持桌面通知。");
        return;
      }
      if (state.notificationsEnabled) {
        state.notificationsEnabled = false;
        $("#notifyBtn").textContent = "🔔 通知";
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        state.notificationsEnabled = true;
        $("#notifyBtn").textContent = "🔔 通知已开";
      }
    });

    $("#productFilter").addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      $$("#productFilter .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filters.product = btn.dataset.product;
      renderFeed();
    });

    $("#sourceFilter").addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      $$("#sourceFilter .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filters.source = btn.dataset.source;
      renderFeed();
    });

    $("#categoryFilter").addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      $$("#categoryFilter .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.filters.category = btn.dataset.category;
      renderFeed();
    });

    $("#searchInput").addEventListener("input", (e) => {
      state.filters.query = e.target.value;
      renderFeed();
    });

    $("#sortSelect").addEventListener("change", (e) => {
      state.filters.sort = e.target.value;
      renderFeed();
    });

    $("#scrollTopBtn").addEventListener("click", () => {
      $("#newBanner").classList.add("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Settings modal
    $("#settingsBtn").addEventListener("click", () => {
      $("#intervalSelect").value = String(state.prefs.intervalSec);
      $("#workerUrlInput").value = state.prefs.workerUrl;
      $("#githubTokenInput").value = state.prefs.githubToken;
      renderHealthModal();
      $("#settingsModal").classList.remove("hidden");
    });

    $("#closeSettingsBtn").addEventListener("click", () => {
      $("#settingsModal").classList.add("hidden");
    });

    $("#settingsModal").addEventListener("click", (e) => {
      if (e.target === $("#settingsModal")) {
        $("#settingsModal").classList.add("hidden");
      }
    });

    $("#saveSettingsBtn").addEventListener("click", () => {
      state.prefs.intervalSec = Number($("#intervalSelect").value);
      state.prefs.workerUrl = $("#workerUrlInput").value.trim();
      state.prefs.githubToken = $("#githubTokenInput").value.trim();
      savePrefs();
      $("#settingsModal").classList.add("hidden");
      resetTimer();
      syncAll(true);
    });

    $("#resetSettingsBtn").addEventListener("click", () => {
      state.prefs.intervalSec = 60;
      state.prefs.workerUrl = "";
      state.prefs.githubToken = "";
      savePrefs();
      $("#intervalSelect").value = "60";
      $("#workerUrlInput").value = "";
      $("#githubTokenInput").value = "";
    });

    // Keyboard shortcut "/" to focus search
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
        e.preventDefault();
        $("#searchInput").focus();
      } else if (e.key === "Escape") {
        $("#settingsModal").classList.add("hidden");
      }
    });

    // Refresh relative times every 30s and resync on tab focus
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.directSyncAt) {
        const elapsed = (Date.now() - state.directSyncAt.getTime()) / 1000;
        if (state.prefs.intervalSec > 0 && elapsed >= state.prefs.intervalSec) {
          syncAll(false);
        }
      }
    });
  }

  // --- Boot ---
  applyTheme(state.prefs.theme);
  bindEvents();
  resetTimer();
  syncAll(false);
})();
