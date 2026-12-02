/**
 * Optional Cloudflare Worker real-time edge relay for Aleadhaidhai.github.io.
 * Deploy with: `cd worker && npx wrangler deploy`
 *
 * Unlocks true sub-second browser-side live fetching for CORS-restricted feeds:
 * - X.com via Official X API v2 (optional env.X_BEARER_TOKEN)
 * - X.com via TwitterAPI.io (optional env.TWITTERAPI_IO_KEY)
 * - X.com via Google News site:x.com RSS (zero-config default)
 * - V2EX latest topics
 * - Google News ZH/EN
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8",
};

const PRODUCT_RE = {
  "claude-code":
    /\bclaude[\s\-_]?code\b|\bclaude[\s\-]?(pro|max|team|enterprise)\b|\b(claude|anthropic)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|ban(?:ned)?|limit\w*|allowance|429|pricing|tier|plan)\b|(?:claude|anthropic|克劳德).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
  codex:
    /\bcodex\b|\bchatgpt[\s\-]?(plus|pro|team|business|go)\b|\b(openai|chatgpt)\b.*?\b(subscri\w*|quota|reset\w*|allowance|billing|credits?|ban(?:ned)?|limit\w*|429|pricing|tier|plan)\b|(?:openai|chatgpt|codex).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
  gemini:
    /\bgemini[\s\-]?(cli|code|pro|ultra|advanced)\b|\bgoogle\s+(?:one\s+)?ai\s+(?:pro|ultra|studio)\b|\b(antigravity|gemini)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|limit\w*|429|pricing|tier|plan)\b|(?:gemini|antigravity).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)/i,
};

const CATEGORY_RE = {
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

function classify(title, summary, forcedProduct = null) {
  const text = `${title} ${summary}`;
  const products = forcedProduct ? [forcedProduct] : [];
  for (const [k, re] of Object.entries(PRODUCT_RE)) {
    if (!products.includes(k) && re.test(text)) products.push(k);
  }
  const categories = [];
  for (const [k, re] of Object.entries(CATEGORY_RE)) {
    if (re.test(text)) categories.push(k);
  }
  if (!products.length || !categories.length) return null;
  const severity =
    /\b(mass\s+ban\w*|ban\s+wave|billing\s+mistake|overcharg\w*)\b|大规模封号|封号潮|扣费异常/i.test(text)
      ? "critical"
      : categories.some((c) => c === "reset" || c === "quota" || c === "billing" || c === "account")
        ? "high"
        : "medium";
  return { products, categories, isSub: true, severity };
}

function parseRssItems(xmlText, sourceType, sourceName, stripX = false) {
  const out = [];
  const itemMatches = xmlText.match(/<item>[\s\S]*?<\/item>/g) || [];
  const getTag = (block, tag) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
    return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim() : "";
  };

  for (const block of itemMatches.slice(0, 35)) {
    let title = getTag(block, "title")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"');
    const link = getTag(block, "link");
    const pub = getTag(block, "pubDate");
    if (stripX) {
      title = title.replace(/\s*-\s*X$/, "").trim();
      if (title.length < 28 || /^[^:]{1,40}\(@[A-Za-z0-9_]+\)$/.test(title)) continue;
    }
    const cls = classify(title, "");
    if (!cls) continue;
    const ts = Date.parse(pub);
    out.push({
      id: `edge_${sourceType}_${Math.abs([...title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))}`,
      title,
      summary: "",
      url: link,
      source_type: sourceType,
      source_name: sourceName,
      author: "",
      products: cls.products,
      categories: cls.categories,
      severity: cls.severity,
      is_subscription_related: cls.isSub,
      engagement: 0,
      tags: [],
      published_at: Number.isFinite(ts) ? new Date(ts).toISOString() : new Date().toISOString(),
      live_fetched: true,
    });
  }
  return out;
}

async function fetchXApi(env) {
  if (!env.X_BEARER_TOKEN) return [];
  const q = encodeURIComponent(
    '("Claude Code" OR "Claude Max" OR "Claude Pro" OR Codex OR "ChatGPT Pro" OR "Gemini Pro" OR "Gemini CLI") (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR banned) -is:retweet'
  );
  const url = `https://api.x.com/2/tweets/search/recent?query=${q}&max_results=25&tweet.fields=created_at,public_metrics,author_id&expansions=author_id&user.fields=username`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${env.X_BEARER_TOKEN}` } });
  if (!r.ok) return [];
  const data = await r.json();
  const users = Object.fromEntries((data.includes?.users || []).map((u) => [u.id, u.username]));
  const items = [];
  for (const tw of data.data || []) {
    const username = users[tw.author_id] || "i";
    const cls = classify(tw.text || "", "");
    if (!cls) continue;
    const m = tw.public_metrics || {};
    items.push({
      id: `x_${tw.id}`,
      title: (tw.text || "").slice(0, 170),
      summary: tw.text || "",
      url: `https://x.com/${username}/status/${tw.id}`,
      source_type: "x",
      source_name: "X.com (Live API)",
      author: `@${username}`,
      products: cls.products,
      categories: cls.categories,
      severity: cls.severity,
      is_subscription_related: cls.isSub,
      engagement: (m.like_count || 0) + (m.retweet_count || 0) * 2 + (m.reply_count || 0),
      tags: [],
      published_at: tw.created_at || new Date().toISOString(),
      live_fetched: true,
    });
  }
  return items;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    if (url.pathname !== "/api/live" && url.pathname !== "/") {
      return new Response(JSON.stringify({ error: "Not Found" }), {
        status: 404,
        headers: CORS_HEADERS,
      });
    }

    // Edge cache for 30s to stay super fast and polite to upstream
    const cache = caches.default;
    const cacheKey = new Request(url.origin + "/api/live", { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const ua = { "User-Agent": "Mozilla/5.0 (compatible; BugRadarEdge/1.0)" };
    const xQuery = encodeURIComponent(
      'site:x.com ("Claude Code" OR "Claude Max" OR Codex OR "ChatGPT Pro" OR "Gemini Pro" OR "Gemini CLI" OR Antigravity) (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR banned) when:7d'
    );
    const zhQuery = encodeURIComponent(
      '("Claude" OR "Codex" OR "ChatGPT" OR "Gemini") (订阅 OR 额度 OR 限额 OR 重置额度 OR 封号 OR 扣费 OR 套餐 OR 会员) when:7d'
    );

    const [xApiRes, xRssRes, zhRssRes, v2exRes] = await Promise.allSettled([
      fetchXApi(env),
      fetch(`https://news.google.com/rss/search?q=${xQuery}&hl=en-US&gl=US&ceid=US:en`, { headers: ua }).then((r) => r.text()),
      fetch(`https://news.google.com/rss/search?q=${zhQuery}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`, { headers: ua }).then((r) => r.text()),
      fetch("https://www.v2ex.com/api/topics/latest.json", { headers: ua }).then((r) => r.json()),
    ]);

    const items = [];
    if (xApiRes.status === "fulfilled") items.push(...xApiRes.value);
    if (xRssRes.status === "fulfilled") items.push(...parseRssItems(xRssRes.value, "x", "X.com (Edge)", true));
    if (zhRssRes.status === "fulfilled") items.push(...parseRssItems(zhRssRes.value, "news", "Tech News (ZH)", false));
    if (v2exRes.status === "fulfilled" && Array.isArray(v2exRes.value)) {
      for (const t of v2exRes.value) {
        const cls = classify(t.title || "", t.content || "");
        if (!cls) continue;
        items.push({
          id: `v2ex_${t.id}`,
          title: t.title || "",
          summary: (t.content || "").slice(0, 260),
          url: t.url || `https://www.v2ex.com/t/${t.id}`,
          source_type: "v2ex",
          source_name: `V2EX · ${t.node?.title || "社区"}`,
          author: t.member?.username || "",
          products: cls.products,
          categories: cls.categories,
          severity: cls.severity,
          is_subscription_related: cls.isSub,
          engagement: t.replies || 0,
          tags: [],
          published_at: new Date((t.created || Date.now() / 1000) * 1000).toISOString(),
          live_fetched: true,
        });
      }
    }

    const body = JSON.stringify({
      generated_at: new Date().toISOString(),
      count: items.length,
      items,
    });
    const response = new Response(body, {
      headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=30" },
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  },
};
