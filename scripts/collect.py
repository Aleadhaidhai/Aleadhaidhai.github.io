#!/usr/bin/env python3
"""
Real-time multi-source LLM subscription, quota-reset, limit, billing, and account radar
for OpenAI/Codex, Google/Gemini, and Anthropic/Claude.
Zero third-party dependencies (Python 3.9+ stdlib only).

Sources:
1. X.com (multi-tier):
   - Official X API v2 (optional: X_BEARER_TOKEN)
   - TwitterAPI.io (optional: TWITTERAPI_IO_KEY)
   - Custom RSSHub / Nitter RSS (optional: RSSHUB_BASE_URL)
   - Google News RSS site:x.com (always-on, zero-config)
2. Official GitHub Repositories (subscription / quota / billing / ban issues only):
   - anthropics/claude-code
   - openai/codex
   - google-gemini/gemini-cli
3. Official Service Status Pages:
   - status.openai.com
   - status.claude.com
   - status.cloud.google.com (Gemini / Vertex AI / Code Assist)
4. Developer Communities & News:
   - Hacker News (Algolia API)
   - V2EX (latest & hot topics)
   - Google News EN & ZH-CN (subscription, quota reset, limit, billing, ban coverage)
"""

from __future__ import annotations

import email.utils
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
FEED_JSON_PATH = DATA_DIR / "feed.json"
RSS_XML_PATH = ROOT_DIR / "feed.xml"

SITE_URL = "https://aleadhaidhai.github.io"
REPO_SLUG = "Aleadhaidhai/Aleadhaidhai.github.io"
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
MAX_ITEMS = 320
MAX_AGE_DAYS = 30

# --- Classification Patterns ---

PRODUCT_PATTERNS: dict[str, re.Pattern[str]] = {
    "claude-code": re.compile(
        r"\bclaude[\s\-_]?code\b|\banthropics/claude-code\b|\bclaude[\s\-]?(pro|max|team|enterprise)\b"
        r"|\b(claude|anthropic)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|ban(?:ned)?|limit\w*|allowance|429|pricing|tier|plan)\b"
        r"|(?:claude|anthropic|克劳德).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)",
        re.IGNORECASE,
    ),
    "codex": re.compile(
        r"\bcodex\b|\bopenai/codex\b|\bchatgpt[\s\-]?(plus|pro|team|business|go)\b"
        r"|\b(openai|chatgpt)\b.*?\b(subscri\w*|quota|reset\w*|allowance|billing|credits?|ban(?:ned)?|limit\w*|429|pricing|tier|plan)\b"
        r"|(?:openai|chatgpt|codex).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)",
        re.IGNORECASE,
    ),
    "gemini": re.compile(
        r"\bgemini[\s\-]?(cli|code|pro|ultra|advanced)\b|\bgoogle-gemini/gemini-cli\b"
        r"|\bgoogle\s+(?:one\s+)?ai\s+(?:pro|ultra|studio)\b|\bcode\s+assist\b"
        r"|\b(antigravity|gemini)\b.*?\b(subscri\w*|quota|reset\w*|billing|credits?|limit\w*|429|pricing|tier|plan)\b"
        r"|(?:gemini|antigravity).*?(?:订阅|额度|限额|重置|扣费|账单|封号|套餐|会员)",
        re.IGNORECASE,
    ),
}

CATEGORY_PATTERNS: dict[str, re.Pattern[str]] = {
    "reset": re.compile(
        r"\b(quota\s+reset\w*|reset\w*\s+(?:[^\s.,!?;:]{1,20}\s+){0,4}(?:quota|limit|allowance|usage|cap)"
        r"|(?:quota|limit|allowance|usage|codex)\s+(?:[^\s.,!?;:]{1,20}\s+){0,5}reset\w*"
        r"|(?:weekly|daily|monthly|5[\s\-]?hour|session)\s+(?:quota\s+|usage\s+|limit\s+)?reset\w*"
        r"|refresh\w*\s+quota|quota\s+refresh\w*|bonus\s+quota|free\s+quota|reset\s+timer|cooldown\s+reset)\b"
        r"|重置[^\s，。！？；：]{0,12}(?:额度|限额|配额)|(?:额度|限额|配额)[^\s，。！？；：]{0,12}重置"
        r"|刷新额度|额度刷新|恢复额度|免费额度|赠送额度|冷却重置|重置卡|全局重置",
        re.IGNORECASE,
    ),
    "quota": re.compile(
        r"\b(usage[\s\-]?limit\w*|rate[\s\-]?limit\w*|weekly[\s\-]?limit\w*|daily[\s\-]?limit\w*|message[\s\-]?limit\w*|session[\s\-]?limit\w*"
        r"|merged\s+usage\s+limits?|shared\s+usage|usage\s+allowance|usage\s+cap|quota\b|429\b|too\s+many\s+requests"
        r"|hit\s+(?:your\s+|the\s+)?(?:usage\s+|rate\s+|weekly\s+)?limit|exhaust\w*\s+quota|burning\s+through\s+.*?\bquota)\b"
        r"|限额|额度|配额|周限额|日限额|用量上限|速率限制|频率限制|超限|额度用尽|下调.*限额|提升.*限额|共享额度",
        re.IGNORECASE,
    ),
    "subscription": re.compile(
        r"\b(subscri(?:be|ber|bers|ption|ptions|bing)|membership"
        r"|(?:chatgpt|codex|claude|gemini|google\s+ai|google\s+one)\s+(?:plus|pro|max|ultra|advanced|team|enterprise|go)\b"
        r"|(?:plus|pro|max|ultra|team|enterprise)\s+(?:plan|tier|subscri\w*|user[s]?|member[s]?)"
        r"|free\s+tier|paid\s+(?:plan|tier)|5x\s+pro|20x\s+max|\$(?:20|100|200)\s*(?:/\s*mo|plan|tier|month)"
        r"|upgrade\s+(?:plan|to\s+pro|to\s+max|to\s+plus)|downgrade\s+plan|cancel\s+subscri\w*)\b"
        r"|订阅|会员|套餐|续费|升级套餐|降级套餐|免费版|付费版|月费|年费|包月|会员权益",
        re.IGNORECASE,
    ),
    "billing": re.compile(
        r"\b(billing|invoice[s]?|overcharg\w*|double[\s\-]?charg\w*|unexpected\s+charg\w*|refund[s]?"
        r"|payment\s+(?:failed|error|declined|issue)|purchased?\s+.*?\bcredits?|credit[s]?\s+(?:balance|arrival|delay\w*|expir\w*|mistake)"
        r"|prepaid\s+credits?|api\s+credits?|wrong\s+billing)\b"
        r"|扣费|账单|退款|充值|余额|点数|积分|信用卡|支付失败|多扣费|计费异常",
        re.IGNORECASE,
    ),
    "account": re.compile(
        r"\b(account[s]?\s+(?:ban|banned|suspended|disabled|deactivated|terminated|locked)"
        r"|mass\s+ban\w*|ban\s+wave|banned\s+(?:from|account|users?)|suspend\w+\s+account"
        r"|subscription\s+(?:not\s+working|missing|disappeared|not\s+recognized|expired))\b"
        r"|封号|封禁|停用账号|禁用账号|封号潮|大规模封号|账号被封|掉订阅|订阅失效",
        re.IGNORECASE,
    ),
}

VALID_CATEGORIES = frozenset(CATEGORY_PATTERNS.keys())

NON_SUB_BUG_NOISE_PATTERN = re.compile(
    r"\b(ram|memory\s+leak|segfault|sixel|dock\.setbadge|theme\s+style|prompt\s+injection"
    r"|xss|rce|cve-\d+|syntax\s+highlighting|cursor\s+position|keybinding|window\s+resize|git\s+worktree)\b"
    r"|提示词注入|内存泄漏|闪退",
    re.IGNORECASE,
)

NOISE_TITLE_PATTERNS = [
    re.compile(r"^[^:]{1,42}\s-\sX$"),
    re.compile(r"^.{1,42}\(@[A-Za-z0-9_]+\)\s-\sX$"),
]

PROMO_ONLY_PATTERN = re.compile(
    r"\b(hiring|job\s+opening|podcast|webinar|giveaway|promo\s+code|referral|coupon)\b",
    re.IGNORECASE,
)

GCP_AI_PATTERN = re.compile(
    r"\b(gemini|vertex\s+ai|generative\s+ai|ai\s+studio|code\s+assist|duet\s+ai|antigravity)\b",
    re.IGNORECASE,
)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_datetime(value: str | None) -> datetime:
    if not value:
        return now_utc()
    value = value.strip()
    # ISO 8601
    try:
        v = value.replace("Z", "+00:00")
        dt = datetime.fromisoformat(v)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
    # RFC 2822 (RSS pubDate)
    try:
        dt = email.utils.parsedate_to_datetime(value)
        if dt is not None:
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
    except (TypeError, ValueError):
        pass
    # Epoch seconds
    try:
        return datetime.fromtimestamp(float(value), tz=timezone.utc)
    except ValueError:
        return now_utc()


def clean_text(text: str | None, max_len: int = 360) -> str:
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"<!--[\s\S]*?-->", " ", text)
    text = re.sub(r"<[^>]+>", " ", text)
    # Strip common GitHub issue template boilerplate & markdown syntax while preserving #123 and snake_case
    text = re.sub(r"^\s*#{1,6}\s*(?:Preflight Checklist|What['’]s Wrong|Bug Description|Environment Info|Steps to Reproduce|Expected Behavior|Actual Behavior)[?？:：\s]*", " ", text, flags=re.IGNORECASE | re.MULTILINE)
    text = re.sub(r"^\s*[-*]\s*\[[ xX]\]\s*.*$", " ", text, flags=re.MULTILINE)
    text = re.sub(r"```[\s\S]*?```", " ", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"^\s*#{1,6}\s+", " ", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*>\s?", " ", text, flags=re.MULTILINE)
    text = re.sub(r"\*\*|__|~~|`", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_len:
        text = text[: max_len - 1].rstrip() + "…"
    return text


def http_get(
    url: str,
    headers: dict[str, str] | None = None,
    timeout: int = 12,
    retries: int = 2,
) -> bytes:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as e:
            last_err = e
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(1.8 * (attempt + 1))
                continue
            raise
        except Exception as e:
            last_err = e
            if attempt < retries:
                time.sleep(1.2 * (attempt + 1))
                continue
            raise
    assert last_err is not None
    raise last_err


def http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 12) -> Any:
    raw = http_get(url, headers=headers, timeout=timeout)
    return json.loads(raw.decode("utf-8", errors="replace"))


def detect_products(text: str, forced_product: str | None = None) -> list[str]:
    found: list[str] = []
    if forced_product:
        found.append(forced_product)
    for prod, pattern in PRODUCT_PATTERNS.items():
        if prod not in found and pattern.search(text):
            found.append(prod)
    return found


def detect_categories(text: str, forced_categories: list[str] | None = None) -> list[str]:
    found: list[str] = list(forced_categories or [])
    for cat, pattern in CATEGORY_PATTERNS.items():
        if cat not in found and pattern.search(text):
            found.append(cat)
    return found


def compute_severity(
    source_type: str,
    categories: list[str],
    text: str,
    status_impact: str = "",
    engagement: int = 0,
) -> str:
    lower = text.lower()
    if source_type == "status":
        if status_impact in ("critical", "major") or "major" in lower or "outage" in lower:
            return "critical"
        if status_impact == "minor" or "degraded" in lower or "delay" in lower:
            return "high"
        return "medium"

    if re.search(
        r"\b(mass\s+ban\w*|ban\s+wave|billing\s+mistake|overcharg\w*|double[\s\-]?charg\w*|unexpected\s+charg\w*)\b"
        r"|大规模封号|封号潮|扣费异常|多扣费",
        lower,
    ):
        return "critical"

    if any(c in ("reset", "quota", "billing", "account") for c in categories) or engagement >= 20:
        return "high"

    return "medium"


def make_item_id(source_type: str, url: str, title: str) -> str:
    # Normalize URL to avoid query-param duplicates
    parsed = urllib.parse.urlsplit(url)
    base = f"{parsed.scheme}://{parsed.netloc}{parsed.path}".rstrip("/")
    if not base or "news.google.com" in parsed.netloc:
        norm_title = re.sub(r"\W+", "", title.lower())[:90]
        key = f"{source_type}:{norm_title}"
    else:
        key = f"{source_type}:{base}"
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:16]


def build_item(
    *,
    title: str,
    summary: str,
    url: str,
    source_type: str,
    source_name: str,
    published_at: datetime,
    author: str = "",
    forced_product: str | None = None,
    forced_categories: list[str] | None = None,
    tags: list[str] | None = None,
    engagement: int = 0,
    status_impact: str = "",
) -> dict[str, Any] | None:
    title = clean_text(title, max_len=200)
    summary = clean_text(summary, max_len=380)
    if not title or len(title) < 12:
        return None
    for pat in NOISE_TITLE_PATTERNS:
        if pat.match(title):
            return None

    # Drop items older than MAX_AGE_DAYS unless it's an ongoing status incident
    age = now_utc() - published_at
    if age > timedelta(days=MAX_AGE_DAYS) and status_impact not in ("minor", "major", "critical"):
        return None
    # Clamp future timestamps slightly ahead of clock
    if published_at > now_utc() + timedelta(hours=2):
        published_at = now_utc()

    title_categories = detect_categories(title)
    if NON_SUB_BUG_NOISE_PATTERN.search(title) and not title_categories:
        return None

    tag_text = " ".join(tags or [])
    combined = f"{title} {summary} {tag_text}"
    if PROMO_ONLY_PATTERN.search(combined) and source_type not in ("github", "status"):
        return None

    products = detect_products(combined, forced_product=forced_product)
    if not products:
        return None

    # For GitHub issues and Hacker News, require title or labels to directly match a subscription/quota category
    if source_type in ("github", "hn"):
        title_tag_cats = detect_categories(f"{title} {tag_text}")
        if not title_tag_cats:
            return None

    valid_forced = [c for c in (forced_categories or []) if c in VALID_CATEGORIES]
    categories = detect_categories(combined, forced_categories=valid_forced)
    if not categories:
        return None

    severity = compute_severity(
        source_type=source_type,
        categories=categories,
        text=combined,
        status_impact=status_impact,
        engagement=engagement,
    )

    return {
        "id": make_item_id(source_type, url, title),
        "title": title,
        "summary": summary if summary and summary.lower() != title.lower() else "",
        "url": url,
        "source_type": source_type,
        "source_name": source_name,
        "author": clean_text(author, max_len=60),
        "products": products,
        "categories": categories,
        "severity": severity,
        "is_subscription_related": True,
        "engagement": engagement,
        "tags": (tags or [])[:6],
        "published_at": iso_utc(published_at),
        "collected_at": iso_utc(now_utc()),
    }


# --- Collectors ---


def collect_x_official_api(health: dict[str, Any]) -> list[dict[str, Any]]:
    token = os.environ.get("X_BEARER_TOKEN", "").strip()
    if not token:
        health["x_api_v2"] = {"status": "disabled", "note": "Set X_BEARER_TOKEN secret to enable"}
        return []

    queries = [
        ("claude-code", '("Claude Code" OR "Claude Max" OR "Claude Pro") (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR banned) -is:retweet'),
        ("codex", '(Codex OR "ChatGPT Plus" OR "ChatGPT Pro") (subscription OR quota OR "usage limit" OR allowance OR reset OR billing OR banned) -is:retweet'),
        ("gemini", '("Gemini Pro" OR "Gemini Ultra" OR "Gemini CLI" OR Antigravity) (subscription OR quota OR "usage limit" OR "rate limit" OR reset OR billing) -is:retweet'),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    for prod, query in queries:
        params = urllib.parse.urlencode(
            {
                "query": query,
                "max_results": "20",
                "tweet.fields": "created_at,public_metrics,author_id",
                "expansions": "author_id",
                "user.fields": "username,name",
            }
        )
        url = f"https://api.x.com/2/tweets/search/recent?{params}"
        try:
            data = http_get_json(url, headers={"Authorization": f"Bearer {token}"})
            users = {u["id"]: u for u in data.get("includes", {}).get("users", [])}
            for tw in data.get("data", []):
                uid = tw.get("author_id", "")
                user = users.get(uid, {})
                username = user.get("username", "i")
                text = tw.get("text", "")
                metrics = tw.get("public_metrics", {})
                eng = int(metrics.get("like_count", 0)) + int(metrics.get("retweet_count", 0)) * 2 + int(metrics.get("reply_count", 0))
                tw_url = f"https://x.com/{username}/status/{tw['id']}"
                first_line = text.splitlines()[0] if text else ""
                item = build_item(
                    title=first_line if len(first_line) >= 24 else text[:160],
                    summary=text,
                    url=tw_url,
                    source_type="x",
                    source_name="X.com (API)",
                    published_at=parse_datetime(tw.get("created_at")),
                    author=f"@{username}" if username != "i" else "",
                    forced_product=prod,
                    engagement=eng,
                )
                if item:
                    items.append(item)
        except Exception as e:
            errors.append(f"{prod}: {e}")

    health["x_api_v2"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:3],
    }
    return items


def collect_x_twitterapi_io(health: dict[str, Any]) -> list[dict[str, Any]]:
    api_key = os.environ.get("TWITTERAPI_IO_KEY", "").strip()
    if not api_key:
        health["x_twitterapi_io"] = {"status": "disabled", "note": "Set TWITTERAPI_IO_KEY secret to enable"}
        return []

    queries = [
        ("claude-code", '("Claude Code" OR "Claude Max" OR "Claude Pro") (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR banned)'),
        ("codex", '(Codex OR "ChatGPT Plus" OR "ChatGPT Pro") (subscription OR quota OR "usage limit" OR allowance OR reset OR billing OR banned)'),
        ("gemini", '("Gemini Pro" OR "Gemini Ultra" OR "Gemini CLI" OR Antigravity) (subscription OR quota OR "usage limit" OR "rate limit" OR reset OR billing)'),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    for prod, q in queries:
        params = urllib.parse.urlencode({"query": q, "queryType": "Latest"})
        url = f"https://api.twitterapi.io/twitter/tweet/advanced_search?{params}"
        try:
            data = http_get_json(url, headers={"X-API-Key": api_key})
            for tw in data.get("tweets", [])[:20]:
                author_obj = tw.get("author") or {}
                username = author_obj.get("userName") or author_obj.get("username") or "i"
                text = tw.get("text", "")
                tw_url = tw.get("url") or f"https://x.com/{username}/status/{tw.get('id', '')}"
                eng = int(tw.get("likeCount", 0)) + int(tw.get("retweetCount", 0)) * 2 + int(tw.get("replyCount", 0))
                item = build_item(
                    title=text[:170],
                    summary=text,
                    url=tw_url,
                    source_type="x",
                    source_name="X.com (Live)",
                    published_at=parse_datetime(tw.get("createdAt")),
                    author=f"@{username}" if username != "i" else "",
                    forced_product=prod,
                    engagement=eng,
                )
                if item:
                    items.append(item)
        except Exception as e:
            errors.append(f"{prod}: {e}")

    health["x_twitterapi_io"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:3],
    }
    return items


def collect_x_rsshub(health: dict[str, Any]) -> list[dict[str, Any]]:
    raw_urls = os.environ.get("RSSHUB_BASE_URL", "").strip()
    if not raw_urls:
        health["x_rsshub"] = {"status": "disabled", "note": "Set RSSHUB_BASE_URL secret to enable custom X RSS"}
        return []

    items: list[dict[str, Any]] = []
    errors: list[str] = []
    for entry in [u.strip() for u in raw_urls.split(",") if u.strip()]:
        try:
            xml_bytes = http_get(entry, timeout=12)
            root = ET.fromstring(xml_bytes)
            for node in root.findall(".//item")[:25]:
                title = node.findtext("title") or ""
                desc = node.findtext("description") or ""
                link = node.findtext("link") or ""
                pub = parse_datetime(node.findtext("pubDate"))
                author = node.findtext("author") or node.findtext("{http://purl.org/dc/elements/1.1/}creator") or ""
                item = build_item(
                    title=title,
                    summary=desc,
                    url=link,
                    source_type="x",
                    source_name="X.com (RSS)",
                    published_at=pub,
                    author=author,
                )
                if item:
                    items.append(item)
        except Exception as e:
            errors.append(f"{entry[:40]}: {e}")

    health["x_rsshub"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:3],
    }
    return items


def parse_google_news_rss(
    url: str,
    source_type: str,
    default_source_name: str,
    forced_product: str | None = None,
    strip_x_suffix: bool = False,
) -> list[dict[str, Any]]:
    xml_bytes = http_get(url, timeout=14)
    root = ET.fromstring(xml_bytes)
    results: list[dict[str, Any]] = []
    for node in root.findall(".//item")[:45]:
        raw_title = node.findtext("title") or ""
        link = node.findtext("link") or ""
        pub = parse_datetime(node.findtext("pubDate"))
        src_el = node.find("source")
        src_name = (src_el.text or "").strip() if src_el is not None else ""
        desc = node.findtext("description") or ""

        if strip_x_suffix:
            # Remove trailing " - X" from Google News indexed X posts
            clean_t = re.sub(r"\s*-\s*X$", "", raw_title.strip())
            # Also drop bare handle/profile titles
            if len(clean_t) < 28 or re.match(r"^[^:]{1,40}\(@[A-Za-z0-9_]+\)$", clean_t):
                continue
            final_source = "X.com"
        else:
            clean_t = raw_title
            final_source = src_name or default_source_name

        item = build_item(
            title=clean_t,
            summary=clean_text(desc, max_len=300) if not strip_x_suffix else "",
            url=link,
            source_type=source_type,
            source_name=final_source,
            published_at=pub,
            forced_product=forced_product,
        )
        if item:
            results.append(item)
    return results


def collect_x_via_gnews(health: dict[str, Any]) -> list[dict[str, Any]]:
    queries = [
        (
            "claude-code",
            'site:x.com ("Claude Code" OR "Claude Max" OR "Claude Pro") (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR banned) when:14d',
        ),
        (
            "codex",
            'site:x.com (Codex OR "ChatGPT Plus" OR "ChatGPT Pro") (subscription OR quota OR "usage limit" OR allowance OR reset OR billing OR banned) when:14d',
        ),
        (
            "gemini",
            'site:x.com ("Gemini Pro" OR "Gemini Ultra" OR "Gemini CLI" OR Antigravity) (subscription OR quota OR "usage limit" OR "rate limit" OR reset OR billing) when:14d',
        ),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, (prod, q) in enumerate(queries):
        if idx > 0:
            time.sleep(1.8)
        url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=en-US&gl=US&ceid=US:en"
        try:
            batch = parse_google_news_rss(
                url,
                source_type="x",
                default_source_name="X.com",
                forced_product=None,  # Let detector confirm actual product mentions
                strip_x_suffix=True,
            )
            items.extend(batch)
        except Exception as e:
            errors.append(f"{prod}: {e}")

    health["x_gnews"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:3],
    }
    return items


def collect_github_issues(health: dict[str, Any]) -> list[dict[str, Any]]:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    repos = [
        ("claude-code", "anthropics/claude-code"),
        ("codex", "openai/codex"),
        ("gemini", "google-gemini/gemini-cli"),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []

    for prod, repo in repos:
        # Two focused GitHub Search queries per repo (max 4 OR operators each to stay within GitHub's 5-operator limit)
        search_queries = [
            f'repo:{repo} is:issue is:open ("usage limit" OR "rate limit" OR quota OR "weekly limit" OR billing)',
            f"repo:{repo} is:issue is:open (subscription OR overcharged OR refund OR credits OR banned)",
        ]
        for idx, search_q in enumerate(search_queries):
            search_url = (
                "https://api.github.com/search/issues?"
                + urllib.parse.urlencode({"q": search_q, "sort": "updated", "order": "desc", "per_page": "15"})
            )
            try:
                data = http_get_json(search_url, headers=headers)
                for issue in data.get("items", []):
                    if "pull_request" in issue:
                        continue
                    labels = [lb.get("name", "") for lb in issue.get("labels", []) if lb.get("name")]
                    reactions = (issue.get("reactions") or {}).get("total_count", 0)
                    eng = int(issue.get("comments", 0)) + int(reactions) * 2
                    item = build_item(
                        title=f"#{issue['number']} {issue.get('title', '')}",
                        summary=issue.get("body") or "",
                        url=issue.get("html_url", ""),
                        source_type="github",
                        source_name=f"GitHub · {repo}",
                        published_at=parse_datetime(issue.get("updated_at") or issue.get("created_at")),
                        author=(issue.get("user") or {}).get("login", ""),
                        forced_product=prod,
                        tags=labels,
                        engagement=eng,
                    )
                    if item:
                        items.append(item)
            except Exception as e:
                errors.append(f"search{idx + 1} {repo}: {e}")

    health["github_issues"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:4],
    }
    return items


def collect_official_status(health: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    items: list[dict[str, Any]] = []
    service_status: dict[str, Any] = {}
    errors: list[str] = []

    # 1. OpenAI Status (Statuspage / incident.io v2 compatible)
    try:
        summary = http_get_json("https://status.openai.com/api/v2/summary.json")
        st = summary.get("status") or {}
        service_status["codex"] = {
            "provider": "OpenAI / Codex",
            "indicator": st.get("indicator", "none"),
            "description": st.get("description", "Operational"),
            "url": "https://status.openai.com",
            "updated_at": summary.get("page", {}).get("updated_at") or iso_utc(now_utc()),
            "active_incidents": len(summary.get("incidents", [])),
        }
        inc_data = http_get_json("https://status.openai.com/api/v2/incidents.json")
        for inc in inc_data.get("incidents", [])[:12]:
            name = inc.get("name", "")
            updates = inc.get("incident_updates") or []
            latest_body = updates[0].get("body", "") if updates else ""
            status_str = inc.get("status", "")
            impact = inc.get("impact", "minor")
            combined_low = f"{name} {latest_body}".lower()
            if not any(k in combined_low for k in ("codex", "chatgpt", "api", "login", "billing", "plus", "pro", "response", "model", "auth")):
                continue
            item = build_item(
                title=f"[OpenAI Status · {status_str}] {name}",
                summary=latest_body,
                url=inc.get("shortlink") or "https://status.openai.com",
                source_type="status",
                source_name="OpenAI Status",
                published_at=parse_datetime(inc.get("updated_at") or inc.get("created_at")),
                forced_product="codex",
                forced_categories=None,
                tags=[status_str, impact],
                status_impact=impact if status_str != "resolved" else "none",
            )
            if item:
                items.append(item)
    except Exception as e:
        errors.append(f"openai: {e}")

    # 2. Claude Status
    try:
        summary = http_get_json("https://status.claude.com/api/v2/summary.json")
        st = summary.get("status") or {}
        service_status["claude-code"] = {
            "provider": "Anthropic / Claude Code",
            "indicator": st.get("indicator", "none"),
            "description": st.get("description", "Operational"),
            "url": "https://status.claude.com",
            "updated_at": summary.get("page", {}).get("updated_at") or iso_utc(now_utc()),
            "active_incidents": len(summary.get("incidents", [])),
        }
        inc_data = http_get_json("https://status.claude.com/api/v2/incidents.json")
        for inc in inc_data.get("incidents", [])[:12]:
            name = inc.get("name", "")
            updates = inc.get("incident_updates") or []
            latest_body = updates[0].get("body", "") if updates else ""
            status_str = inc.get("status", "")
            impact = inc.get("impact", "minor")
            item = build_item(
                title=f"[Claude Status · {status_str}] {name}",
                summary=latest_body,
                url=inc.get("shortlink") or "https://status.claude.com",
                source_type="status",
                source_name="Claude Status",
                published_at=parse_datetime(inc.get("updated_at") or inc.get("created_at")),
                forced_product="claude-code",
                forced_categories=None,
                tags=[status_str, impact],
                status_impact=impact if status_str != "resolved" else "none",
            )
            if item:
                items.append(item)
    except Exception as e:
        errors.append(f"claude: {e}")

    # 3. Google Cloud / Gemini Status
    try:
        incs = http_get_json("https://status.cloud.google.com/incidents.json")
        active_gemini = 0
        for inc in incs[:30]:
            blob = json.dumps(
                {
                    "service": inc.get("service_name", ""),
                    "desc": inc.get("external_desc", ""),
                    "products": inc.get("affected_products", []),
                }
            )
            if not GCP_AI_PATTERN.search(blob):
                continue
            is_active = not bool(inc.get("end"))
            if is_active:
                active_gemini += 1
            uri = inc.get("uri") or ""
            inc_url = f"https://status.cloud.google.com/{uri.lstrip('/')}" if uri else "https://status.cloud.google.com/"
            sev = inc.get("severity", "medium")
            status_lbl = "ongoing" if is_active else "resolved"
            item = build_item(
                title=f"[Google Cloud · {inc.get('service_name', 'Gemini')}] {inc.get('external_desc', '')[:120]}",
                summary=inc.get("most_recent_update", {}).get("text", "") if isinstance(inc.get("most_recent_update"), dict) else "",
                url=inc_url,
                source_type="status",
                source_name="Google Cloud Status",
                published_at=parse_datetime(inc.get("modified") or inc.get("begin")),
                forced_product="gemini",
                forced_categories=None,
                tags=[status_lbl, sev],
                status_impact="major" if (is_active and sev == "high") else ("minor" if is_active else "none"),
            )
            if item:
                items.append(item)

        service_status["gemini"] = {
            "provider": "Google / Gemini",
            "indicator": "minor" if active_gemini > 0 else "none",
            "description": f"{active_gemini} active Gemini/AI incident(s)" if active_gemini > 0 else "All Systems Operational",
            "url": "https://status.cloud.google.com",
            "updated_at": iso_utc(now_utc()),
            "active_incidents": active_gemini,
        }
    except Exception as e:
        errors.append(f"gcp: {e}")

    health["official_status"] = {
        "status": "ok" if not errors else ("partial" if service_status else "error"),
        "count": len(items),
        "errors": errors[:3],
    }
    return items, service_status


def collect_hacker_news(health: dict[str, Any]) -> list[dict[str, Any]]:
    queries = [
        ("claude-code", "Claude quota OR limit OR subscription OR Max"),
        ("codex", "ChatGPT Codex quota OR limit OR Pro OR subscription"),
        ("gemini", "Gemini quota OR limit OR Pro OR Ultra OR subscription"),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    cutoff_ts = int((now_utc() - timedelta(days=MAX_AGE_DAYS)).timestamp())

    for prod, q in queries:
        params = urllib.parse.urlencode(
            {
                "query": q,
                "tags": "story",
                "numericFilters": f"created_at_i>{cutoff_ts}",
                "hitsPerPage": "20",
            }
        )
        url = f"https://hn.algolia.com/api/v1/search_by_date?{params}"
        try:
            data = http_get_json(url)
            for hit in data.get("hits", []):
                title = hit.get("title") or ""
                story_text = hit.get("story_text") or ""
                hn_url = f"https://news.ycombinator.com/item?id={hit.get('objectID')}"
                eng = int(hit.get("points") or 0) + int(hit.get("num_comments") or 0)
                item = build_item(
                    title=title,
                    summary=story_text,
                    url=hn_url,
                    source_type="hn",
                    source_name="Hacker News",
                    published_at=parse_datetime(hit.get("created_at")),
                    author=hit.get("author") or "",
                    forced_product=None,
                    engagement=eng,
                )
                if item:
                    items.append(item)
        except Exception as e:
            errors.append(f"{prod}: {e}")

    health["hacker_news"] = {
        "status": "ok" if not errors else "partial",
        "count": len(items),
        "errors": errors[:3],
    }
    return items


def collect_v2ex(health: dict[str, Any]) -> list[dict[str, Any]]:
    endpoints = [
        "https://www.v2ex.com/api/topics/latest.json",
        "https://www.v2ex.com/api/topics/hot.json",
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    seen_ids: set[int] = set()
    for ep in endpoints:
        try:
            topics = http_get_json(ep)
            for t in topics:
                tid = t.get("id")
                if tid in seen_ids:
                    continue
                seen_ids.add(tid)
                item = build_item(
                    title=t.get("title") or "",
                    summary=t.get("content") or "",
                    url=t.get("url") or f"https://www.v2ex.com/t/{tid}",
                    source_type="v2ex",
                    source_name=f"V2EX · {(t.get('node') or {}).get('title', '社区')}",
                    published_at=parse_datetime(str(t.get("created") or "")),
                    author=(t.get("member") or {}).get("username", ""),
                    engagement=int(t.get("replies") or 0),
                )
                if item:
                    items.append(item)
        except Exception as e:
            errors.append(str(e))

    health["v2ex"] = {
        "status": "ok" if not errors else "error",
        "count": len(items),
        "errors": errors[:2],
    }
    return items


def collect_tech_news(health: dict[str, Any]) -> list[dict[str, Any]]:
    feeds = [
        (
            "en",
            '("Claude Code" OR "Claude Max" OR "OpenAI Codex" OR "ChatGPT Pro" OR "Gemini Pro" OR "Gemini CLI") (subscription OR quota OR "usage limit" OR "weekly limit" OR reset OR billing OR pricing OR banned) when:14d',
            "en-US",
            "US",
            "US:en",
        ),
        (
            "zh",
            '("Claude" OR "Codex" OR "ChatGPT" OR "Gemini") (订阅 OR 额度 OR 限额 OR 重置额度 OR 封号 OR 扣费 OR 套餐 OR 会员) when:14d',
            "zh-CN",
            "CN",
            "CN:zh-Hans",
        ),
    ]
    items: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, (lang, q, hl, gl, ceid) in enumerate(feeds):
        time.sleep(1.8)
        url = (
            f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}"
            f"&hl={hl}&gl={gl}&ceid={ceid}"
        )
        try:
            batch = parse_google_news_rss(
                url,
                source_type="news",
                default_source_name="Tech News (ZH)" if lang == "zh" else "Tech News",
                strip_x_suffix=False,
            )
            items.extend(batch)
        except Exception as e:
            errors.append(f"{lang}: {e}")

    health["tech_news"] = {
        "status": "ok" if items or not errors else "error",
        "count": len(items),
        "errors": errors[:2],
    }
    return items


def load_existing_items() -> list[dict[str, Any]]:
    if not FEED_JSON_PATH.exists():
        return []
    try:
        data = json.loads(FEED_JSON_PATH.read_text(encoding="utf-8"))
        valid: list[dict[str, Any]] = []
        for it in data.get("items", []):
            cats = it.get("categories") or []
            if cats and set(cats).issubset(VALID_CATEGORIES):
                valid.append(it)
        return valid
    except Exception:
        return []


def merge_and_deduplicate(
    fresh: list[dict[str, Any]],
    existing: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], int]:
    cutoff = now_utc() - timedelta(days=MAX_AGE_DAYS)
    by_id: dict[str, dict[str, Any]] = {}
    existing_ids: set[str] = set()

    for old in existing:
        pub = parse_datetime(old.get("published_at"))
        if pub >= cutoff:
            by_id[old["id"]] = old
            existing_ids.add(old["id"])

    new_count = 0
    for item in fresh:
        iid = item["id"]
        if iid not in existing_ids:
            new_count += 1
        by_id[iid] = item

    # Secondary title-fingerprint dedup (cross-feed duplicate titles)
    deduped: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    sorted_all = sorted(
        by_id.values(),
        key=lambda x: (x.get("published_at", ""), x.get("engagement", 0)),
        reverse=True,
    )
    for it in sorted_all:
        fp = re.sub(r"\W+", "", it["title"].lower())[:64]
        if fp and fp in seen_titles:
            continue
        if fp:
            seen_titles.add(fp)
        deduped.append(it)

    return deduped[:MAX_ITEMS], new_count


def compute_stats(items: list[dict[str, Any]]) -> dict[str, Any]:
    now = now_utc()
    last_24h = 0
    by_product = {"claude-code": 0, "codex": 0, "gemini": 0}
    by_source = {"x": 0, "github": 0, "status": 0, "hn": 0, "v2ex": 0, "news": 0}
    by_category = {"reset": 0, "quota": 0, "subscription": 0, "billing": 0, "account": 0}
    by_severity = {"critical": 0, "high": 0, "medium": 0, "info": 0}

    for it in items:
        if now - parse_datetime(it.get("published_at")) <= timedelta(hours=24):
            last_24h += 1
        for p in it.get("products", []):
            by_product[p] = by_product.get(p, 0) + 1
        st = it.get("source_type", "news")
        by_source[st] = by_source.get(st, 0) + 1
        for c in it.get("categories", []):
            if c in by_category:
                by_category[c] = by_category.get(c, 0) + 1
        sv = it.get("severity", "medium")
        by_severity[sv] = by_severity.get(sv, 0) + 1

    return {
        "total": len(items),
        "last_24h": last_24h,
        "by_product": by_product,
        "by_source": by_source,
        "by_category": by_category,
        "by_severity": by_severity,
    }


def write_rss(items: list[dict[str, Any]], generated_at: str) -> None:
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0">',
        "  <channel>",
        "    <title>大模型订阅与额度实时雷达 (Codex / Gemini / Claude)</title>",
        f"    <link>{SITE_URL}</link>",
        "    <description>实时追踪 X.com、GitHub、官方状态页与开发者社区关于大模型订阅套餐、重置额度、限额规则、账单扣费与封号动态。</description>",
        "    <language>zh-CN</language>",
        f"    <lastBuildDate>{email.utils.format_datetime(parse_datetime(generated_at))}</lastBuildDate>",
    ]
    for it in items[:60]:
        prods = ",".join(it.get("products", []))
        cats = ",".join(it.get("categories", []))
        title_esc = html.escape(f"[{prods}][{it.get('source_name', '')}] {it['title']}")
        link_esc = html.escape(it["url"])
        desc_text = it.get("summary") or it["title"]
        desc_esc = html.escape(f"分类: {cats} | 严重度: {it.get('severity')} | {desc_text}")
        pub_rfc = email.utils.format_datetime(parse_datetime(it.get("published_at")))
        lines.extend(
            [
                "    <item>",
                f"      <title>{title_esc}</title>",
                f"      <link>{link_esc}</link>",
                f"      <guid isPermaLink=\"false\">{html.escape(it['id'])}</guid>",
                f"      <pubDate>{pub_rfc}</pubDate>",
                f"      <description>{desc_esc}</description>",
                "    </item>",
            ]
        )
    lines.extend(["  </channel>", "</rss>", ""])
    RSS_XML_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    health: dict[str, Any] = {}
    fresh_items: list[dict[str, Any]] = []

    print("[collect] Starting multi-source LLM subscription & quota collection...")

    # Run independent collectors
    fresh_items.extend(collect_x_official_api(health))
    fresh_items.extend(collect_x_twitterapi_io(health))
    fresh_items.extend(collect_x_rsshub(health))
    fresh_items.extend(collect_x_via_gnews(health))
    fresh_items.extend(collect_github_issues(health))
    status_items, service_status = collect_official_status(health)
    fresh_items.extend(status_items)
    fresh_items.extend(collect_hacker_news(health))
    fresh_items.extend(collect_v2ex(health))
    fresh_items.extend(collect_tech_news(health))

    existing_items = load_existing_items()
    merged_items, new_count = merge_and_deduplicate(fresh_items, existing_items)
    stats = compute_stats(merged_items)
    generated_at = iso_utc(now_utc())

    # Check whether meaningful content changed compared to existing feed
    ci_mode = "--ci" in sys.argv[1:]
    old_sig = ""
    old_generated_at: datetime | None = None
    if FEED_JSON_PATH.exists():
        try:
            old_data = json.loads(FEED_JSON_PATH.read_text(encoding="utf-8"))
            old_generated_at = parse_datetime(old_data.get("generated_at"))
            old_sig = json.dumps(
                {
                    "ids": [x["id"] for x in old_data.get("items", [])[:80]],
                    "status": old_data.get("service_status", {}),
                },
                sort_keys=True,
            )
        except Exception:
            old_sig = ""

    new_sig = json.dumps(
        {
            "ids": [x["id"] for x in merged_items[:80]],
            "status": service_status,
        },
        sort_keys=True,
    )

    changed = old_sig != new_sig
    heartbeat_due = (
        old_generated_at is None
        or (now_utc() - old_generated_at) >= timedelta(minutes=55)
    )

    if ci_mode and not changed and not heartbeat_due and RSS_XML_PATH.exists():
        print(
            f"[collect] CI skip: no new items or status changes since {iso_utc(old_generated_at)} "
            f"(total={stats['total']})"
        )
        return 0

    payload = {
        "schema_version": 1,
        "generated_at": generated_at,
        "repo": REPO_SLUG,
        "site_url": SITE_URL,
        "stats": stats,
        "service_status": service_status,
        "source_health": health,
        "items": merged_items,
    }

    FEED_JSON_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    write_rss(merged_items, generated_at)

    print(
        f"[collect] Done: total={stats['total']} new={new_count} "
        f"24h={stats['last_24h']} changed={old_sig != new_sig}"
    )
    print(f"[collect] By product: {stats['by_product']}")
    print(f"[collect] By source:  {stats['by_source']}")
    for k, v in health.items():
        print(f"  - {k:16s}: {v.get('status')} (count={v.get('count', 0)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
