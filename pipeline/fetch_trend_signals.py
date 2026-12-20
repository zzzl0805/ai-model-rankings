#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.4.0 外部热词信号采集（应用外公开信号 + 榜单 diff）。

只采集公开数据，不涉及任何用户搜索词/个人信息。
四源：HF Hub、HN Algolia、GitHub Search、OpenRouter（仅发现）；
榜单 diff 在本文件唯一实现。

用法：
  python3 fetch_trend_signals.py --rankings /tmp/data-rankings.json \
      --state /tmp/signals-state.json --out /tmp/trend-signals.json
  python3 fetch_trend_signals.py --fixture pipeline/fixtures/v2.4.0 --dry-run
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BJ = timezone(timedelta(hours=8))
UA = "ai-model-rankings-trend/1.0"
VERSION = "1.0"
MAX_STATE_BYTES = 300 * 1024
MAX_CANDIDATES = 20
MAX_OBSERVING = 10
CATEGORIES = ["text", "webdev", "vision", "document", "search", "agent"]
WATCHLIST_SIZE = 6
# 仅移除“公司前缀”（后接空格或 / 时）；DeepSeek/Qwen/Kimi 本身是模型名品牌，保留
VENDORS = [
    "openai", "google", "anthropic", "alibaba", "meta", "xai",
    "mistral", "microsoft", "bytedance", "tencent", "baidu", "moonshot",
    "zhipu", "z-ai", "spacexai",
]
# 每请求总超时 8s（含 DNS/连接/读取/重定向）；源预算为硬上限
REQUEST_TIMEOUT = 8.0
SOURCE_BUDGET = {"hf": 12.0, "hn": 45.0, "github": 45.0, "news": 45.0, "cn_media": 10.0, "baidu_hot": 10.0, "openrouter": 12.0}
GLOBAL_BUDGET = 200.0
WEIGHTS = {"ranking_diff": 20, "hf": 20, "hn": 15, "github": 15, "news": 10, "cn_media": 10, "baidu_hot": 10}
AUTO_EMAIL = None  # 邮件不在 pipeline 发送


def die(msg, code=2):
    sys.stderr.write("ERROR: %s\n" % msg)
    sys.exit(code)


def load_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def write_json(path, obj):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def bj_dt(epoch):
    return datetime.fromtimestamp(epoch, BJ)


def bj_date(epoch):
    return bj_dt(epoch).strftime("%Y-%m-%d")


def bj_hour(epoch):
    return bj_dt(epoch).strftime("%H")


def sig_tag(epoch):
    return "sig-" + bj_dt(epoch).strftime("%Y%m%d-%H")


def sha1_40(s):
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:40]


def base_name(name):
    return re.sub(r"\s*\([^()]*\)\s*$", "", str(name or "")).strip()


def canonical_key(s):
    """统一归一化：NFKC→lower→去末尾括号→去 vendor 前缀→只留字母数字中文。"""
    s = unicodedata.normalize("NFKC", str(s or "")).lower().strip()
    s = re.sub(r"\s*\([^()]*\)\s*$", "", s).strip()
    for _ in range(3):
        changed = False
        for v in VENDORS:
            if s.startswith(v) and len(s) > len(v):
                rest = s[len(v):]
                if rest[0] in " \t:/":
                    s = rest.lstrip(" \t:/")
                    changed = True
                    break
        if not changed:
            break
    s = re.sub(r"[^a-z0-9一-鿿]+", "", s)
    return s


def sanitize_error(text):
    s = str(text or "")
    s = re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]+", r"\1***", s)
    s = re.sub(r"(token|key|authorization)=([^&\s]+)", r"\1=***", s, flags=re.I)
    s = re.sub(r"[^\x20-\x7e一-鿿]", " ", s)
    return s[:120]


def make_watchlist(rankings):
    out = []
    seen = set()
    rows = (((rankings or {}).get("data") or {}).get("text") or {}).get("overall") or []
    for row in rows:
        name = base_name(row.get("name"))
        key = canonical_key(name)
        if not name or not key or key in seen:
            continue
        seen.add(key)
        out.append({"name": name, "key": key})
        if len(out) >= WATCHLIST_SIZE:
            break
    return out


class Clock:
    def __init__(self, now, fake=False):
        self.start = float(now)
        self.fake = fake
        self.virtual = 0.0

    def now(self):
        return self.start + self.virtual if self.fake else time.time()

    def advance(self, sec):
        if self.fake:
            self.virtual += float(sec)


def http_json(url, headers=None, timeout=REQUEST_TIMEOUT, hint=None):
    """返回 (status, json_or_none, error_code)。仅 GET。"""
    import httpx
    try:
        r = httpx.get(url, headers=headers or {"User-Agent": UA}, timeout=timeout, follow_redirects=True)
        if r.status_code != 200:
            return r.status_code, None, "http_%s" % r.status_code
        try:
            return 200, r.json(), ""
        except Exception:
            return 200, None, "bad_json"
    except Exception as e:
        name = type(e).__name__.lower()
        if "timeout" in name:
            return 0, None, "timeout"
        return 0, None, "network"


def _remaining(deadline, clock):
    return deadline - clock.now()


def collect_hf(env, watchlist, prev_state, today, deadline, clock):
    signals, errors = [], []
    # HF 未命中 watchlist 的 trending 模型作为发现候选（不计分）
    data = env.get("hf")
    if env.get("fail", {}).get("hf"):
        errors.append({"source": "hf", "code": "timeout" if env["fail"]["hf"] == "timeout" else "injected_failure",
                       "message": "injected failure", "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
        return signals, errors, {}
    if data is None:
        return signals, [{"source": "hf", "code": "budget_exceeded", "message": "hf budget", "at": ""}], {}
    prev_hf = (prev_state or {}).get("hf") or {}
    new_hf = {}
    items = data if isinstance(data, list) else ((data or {}).get("items") or [])
    for w in watchlist:
        key = w["key"]
        hit = None
        for it in items:
            mid = str(it.get("id") or it.get("modelId") or "")
            cid = canonical_key(mid.split("/")[-1]) if mid else canonical_key(it.get("name") or "")
            if not cid:
                continue
            if cid == key or key in cid:
                hit = (it, mid)
                break
        if not hit:
            continue
        it, mid = hit
        try:
            val = float(it.get("trendingScore"))
        except Exception:
            errors.append({"source": "hf", "code": "missing_field", "message": "trendingScore missing",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            continue
        days = dict(((prev_hf.get(key) or {}).get("days") or {}))
        prev_day = None
        for d in sorted(days.keys(), reverse=True):
            if d < today:
                prev_day = d
                break
        days[today] = max(float(days.get(today) or 0), val)
        # 只保留 7 天
        keep = sorted(days.keys(), reverse=True)[:7]
        new_hf[key] = {"lastValue": val, "days": {d: days[d] for d in keep}}
        if prev_day is None:
            continue
        delta = val - float(days[prev_day])
        if delta >= 500:
            sub = 100
        elif delta >= 200:
            sub = 80
        elif delta >= 50:
            sub = 50
        else:
            sub = 0
        if sub > 0:
            url = "https://huggingface.co/%s" % mid if mid else "https://huggingface.co/"
            signals.append({
                "query": w["name"], "canonicalKey": key, "source": "hf",
                "metric": "trendingScore_delta", "value": round(delta, 2), "subScore": sub,
                "at": bj_dt(clock.now()).isoformat(timespec="seconds"), "url": url,
            })
    return signals, errors, new_hf


def collect_hf_discovery(env, watchlist, now):
    out = []
    data = env.get("hf")
    items = data if isinstance(data, list) else ((data or {}).get("items") or [])
    wkeys = {w["key"] for w in watchlist}
    for it in items:
        mid = str(it.get("id") or "")
        if not mid:
            continue
        key = canonical_key(mid.split("/")[-1])
        if not key or any(k in key or key in k for k in wkeys):
            continue
        try:
            score = float(it.get("trendingScore") or 0)
        except Exception:
            score = 0
        if score <= 0:
            continue
        out.append({
            "query": mid, "canonicalKey": key, "source": "hf", "metric": "trending_new",
            "value": score, "subScore": 0, "at": bj_dt(now).isoformat(timespec="seconds"),
            "url": "https://huggingface.co/" + mid,
        })
        if len(out) >= 5:
            break
    return out


def _news_url(term):
    import urllib.parse
    q = urllib.parse.urlencode({"q": term + " AI", "hl": "zh-CN", "gl": "CN", "ceid": "CN:zh-Hans"})
    return "https://news.google.com/rss/search?" + q


def collect_news(env, watchlist, now, clock, deadline):
    """Google News RSS：只统计近 24h 条目数，不存标题/正文。"""
    import xml.etree.ElementTree as ET
    from email.utils import parsedate_to_datetime
    signals, errors, skipped = [], [], []
    if env.get("fail", {}).get("news"):
        return signals, [{"source": "news", "code": "injected_failure", "message": "injected failure",
                          "at": bj_dt(clock.now()).isoformat(timespec="seconds")}], skipped
    resp = env.get("news")
    if resp is None:
        return signals, [], skipped
    for w in watchlist:
        if _remaining(deadline, clock) <= 0 or env.get("fail", {}).get("news_budget"):
            skipped.append({"term": w["name"], "source": "news", "reason": "budget"})
            errors.append({"source": "news", "code": "budget_exceeded", "message": "news budget",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            break
        clock.advance(env.get("cost", {}).get("news", 0))
        xml = resp.get(w["key"]) or resp.get(w["name"])
        if not xml:
            continue
        if xml == "__timeout":
            errors.append({"source": "news", "code": "timeout", "message": "request timeout",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            continue
        try:
            root = ET.fromstring(xml)
            n = 0
            for item in root.iter("item"):
                pd = item.findtext("pubDate") or ""
                try:
                    dt = parsedate_to_datetime(pd)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    if now - dt.timestamp() <= 86400 and now - dt.timestamp() >= -3600:
                        n += 1
                except Exception:
                    continue
        except Exception:
            errors.append({"source": "news", "code": "bad_xml", "message": "news rss parse failed",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            continue
        sub = 100 if n >= 5 else (60 if n >= 2 else 0)
        if sub > 0:
            signals.append({
                "query": w["name"], "canonicalKey": w["key"], "source": "news",
                "metric": "news_items_24h", "value": n, "subScore": sub,
                "at": bj_dt(clock.now()).isoformat(timespec="seconds"), "url": _news_url(w["name"]),
            })
    return signals, errors, skipped



DOMESTIC_AI_RE = re.compile(r"(AI|人工智能|大模型|模型|智能体|Agent|OpenAI|GPT|ChatGPT|Claude|Gemini|DeepSeek|深度求索|通义|千问|Qwen|豆包|Kimi|月之暗面|智谱|GLM|文心|混元|元宝|即梦|可灵|秘塔|Sora|机器人|算力|芯片|英伟达|NVIDIA|华为|昇腾|寒武纪)", re.I)


def collect_baidu_hot(env, watchlist, now):
    """百度热搜（公开网页接口，非正式 API）：仅保留 AI/模型相关词；失败写 sourceErrors。"""
    signals, errors, observing = [], [], []
    data = env.get("baidu_hot")
    if data is None:
        return signals, errors, observing
    if isinstance(data, dict) and data.get("__timeout"):
        return signals, [{"source": "baidu_hot", "code": "timeout", "message": "request timeout",
                          "at": bj_dt(now).isoformat(timespec="seconds")}], observing
    at = bj_dt(now).isoformat(timespec="seconds")
    try:
        cards = (data.get("data") or {}).get("cards") or []
        items = []
        for c in cards[:1]:
            items = c.get("content") or []
    except Exception:
        errors.append({"source": "baidu_hot", "code": "bad_json", "message": "parse failed", "at": at})
        return signals, errors, observing
    wkeys = [w["key"] for w in watchlist]
    for it in items[:50]:
        word = str(it.get("word") or it.get("query") or "").strip()
        if not word:
            continue
        cw = canonical_key(word)
        rank = int(it.get("index") or 0) + 1
        matched = None
        for w in watchlist:
            if w["key"] and (w["key"] in cw or cw in w["key"]):
                matched = w
                break
        if matched:
            sub = 80 if rank <= 10 else (60 if rank <= 30 else 0)
            if sub > 0:
                import urllib.parse
                url = "https://www.baidu.com/s?" + urllib.parse.urlencode({"wd": word})
                signals.append({
                    "query": matched["name"], "canonicalKey": matched["key"], "source": "baidu_hot",
                    "metric": "baidu_hot_rank", "value": rank, "subScore": sub, "at": at, "url": url,
                })
        elif DOMESTIC_AI_RE.search(word):
            if len(observing) < 5:
                import urllib.parse
                url = "https://www.baidu.com/s?" + urllib.parse.urlencode({"wd": word})
                observing.append({
                    "query": word, "canonicalKey": cw, "source": "baidu_hot", "metric": "baidu_hot_rank",
                    "value": rank, "subScore": 0, "at": at, "url": url,
                })
    return signals, errors, observing


def collect_cn_media(env, watchlist, now):
    """国内 AI 媒体 RSS（量子位）：只统计近 24h 命中 watchlist 的条目数，不存标题正文。"""
    import xml.etree.ElementTree as ET
    from email.utils import parsedate_to_datetime
    signals, errors = [], []
    xml = env.get("cn_media")
    if not xml:
        return signals, errors
    if xml == "__timeout":
        return signals, [{"source": "cn_media", "code": "timeout", "message": "request timeout",
                          "at": bj_dt(now).isoformat(timespec="seconds")}]
    at = bj_dt(now).isoformat(timespec="seconds")
    try:
        root = ET.fromstring(xml)
    except Exception:
        return signals, [{"source": "cn_media", "code": "bad_xml", "message": "parse failed", "at": at}]
    texts = []
    for item in root.iter("item"):
        pd = item.findtext("pubDate") or ""
        try:
            dt = parsedate_to_datetime(pd)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if now - dt.timestamp() > 86400 or now - dt.timestamp() < -3600:
                continue
        except Exception:
            continue
        blob = " ".join([item.findtext("title") or "", item.findtext("description") or ""])
        texts.append(canonical_key(blob))
    for w in watchlist:
        n = sum(1 for t in texts if w["key"] and (w["key"] in t or (len(w["key"]) >= 6 and canonical_key(w["name"]) in t)))
        sub = 100 if n >= 3 else (80 if n >= 2 else (60 if n >= 1 else 0))
        if sub > 0:
            signals.append({
                "query": w["name"], "canonicalKey": w["key"], "source": "cn_media",
                "metric": "qbitai_items_24h", "value": n, "subScore": sub, "at": at,
                "url": "https://www.qbitai.com/",
            })
    return signals, errors


def _hn_url(term, now):
    import urllib.parse
    q = urllib.parse.urlencode({
        "tags": "story",
        "query": term,
        "numericFilters": "created_at_i>%d" % int(now - 86400),
        "hitsPerPage": "50",
    })
    return "https://hn.algolia.com/api/v1/search_by_date?" + q


def collect_hn(env, watchlist, now, clock, deadline):
    signals, errors, skipped = [], [], []
    if env.get("fail", {}).get("hn"):
        return signals, [{"source": "hn", "code": "injected_failure", "message": "injected failure",
                          "at": bj_dt(clock.now()).isoformat(timespec="seconds")}], skipped
    resp = env.get("hn") or {}
    for w in watchlist:
        if _remaining(deadline, clock) <= 0 or env.get("fail", {}).get("hn_budget"):
            skipped.append({"term": w["name"], "source": "hn", "reason": "budget"})
            errors.append({"source": "hn", "code": "budget_exceeded", "message": "hn budget",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            break
        clock.advance(env.get("cost", {}).get("hn", 0))
        r = resp.get(w["key"]) or resp.get(w["name"])
        if r is None:
            continue
        if isinstance(r, dict) and r.get("__timeout"):
            errors.append({"source": "hn", "code": "timeout", "message": "request timeout",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            continue
        n = int(r.get("nbHits") or 0)
        hits = r.get("hits") or []
        maxp = max([int(h.get("points") or 0) for h in hits] or [0])
        sub = 0
        if n >= 3 or maxp >= 300:
            sub = 100
        elif n >= 2 or maxp >= 100:
            sub = 60
        if sub > 0:
            top = max(hits, key=lambda h: int(h.get("points") or 0)) if hits else {}
            oid = top.get("objectID") or (hits[0].get("objectID") if hits else "")
            url = "https://news.ycombinator.com/item?id=%s" % oid if oid else "https://news.ycombinator.com/"
            signals.append({
                "query": w["name"], "canonicalKey": w["key"], "source": "hn",
                "metric": "stories_24h", "value": n, "maxPoints": maxp, "subScore": sub,
                "at": bj_dt(clock.now()).isoformat(timespec="seconds"), "url": url,
            })
    return signals, errors, skipped


def _gh_created(now):
    dt = datetime.fromtimestamp(now - 86400, timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _gh_url(term, now):
    import urllib.parse
    q = '%s created:>=%s' % (term, _gh_created(now))
    return "https://api.github.com/search/repositories?" + urllib.parse.urlencode({
        "q": q, "sort": "stars", "order": "desc", "per_page": "10",
    })


def collect_github(env, watchlist, token, now, clock, deadline):
    signals, errors, skipped = [], [], []
    if not token and not env.get("github_token_override"):
        return signals, [{"source": "github", "code": "no_token", "message": "GITHUB_TOKEN missing",
                          "at": bj_dt(clock.now()).isoformat(timespec="seconds")}], skipped
    if env.get("fail", {}).get("github"):
        return signals, [{"source": "github", "code": "injected_failure", "message": "injected failure",
                          "at": bj_dt(clock.now()).isoformat(timespec="seconds")}], skipped
    resp = env.get("github") or {}
    for w in watchlist:
        if _remaining(deadline, clock) <= 0 or env.get("fail", {}).get("github_budget"):
            skipped.append({"term": w["name"], "source": "github", "reason": "budget"})
            errors.append({"source": "github", "code": "budget_exceeded", "message": "github budget",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            break
        clock.advance(env.get("cost", {}).get("github", 0))
        r = resp.get(w["key"]) or resp.get(w["name"])
        if r is None:
            continue
        if isinstance(r, dict) and r.get("__timeout"):
            errors.append({"source": "github", "code": "timeout", "message": "request timeout",
                           "at": bj_dt(clock.now()).isoformat(timespec="seconds")})
            continue
        items = r.get("items") or []
        cands = []
        for it in items:
            blob = " ".join(str(it.get(k) or "") for k in ("name", "full_name", "description"))
            ck = canonical_key(blob)
            if w["key"] and (w["key"] in ck or ck in w["key"]):
                url = str(it.get("html_url") or "")
                if url.startswith("https://github.com/"):
                    cands.append((int(it.get("stargazers_count") or 0), url))
        if not cands:
            continue
        stars, url = max(cands, key=lambda x: x[0])
        sub = 100 if stars >= 100 else (60 if stars >= 20 else 0)
        if sub > 0:
            signals.append({
                "query": w["name"], "canonicalKey": w["key"], "source": "github",
                "metric": "new_repo_stars_24h", "value": stars, "subScore": sub,
                "at": bj_dt(clock.now()).isoformat(timespec="seconds"), "url": url,
            })
    return signals, errors, skipped


def collect_openrouter(env, prev_state, now, clock):
    observing, errors = [], []
    if env.get("fail", {}).get("openrouter"):
        return observing, [{"source": "openrouter", "code": "injected_failure", "message": "injected failure",
                            "at": bj_dt(clock.now()).isoformat(timespec="seconds")}]
    data = env.get("openrouter")
    if data is None:
        return observing, [{"source": "openrouter", "code": "budget_exceeded", "message": "openrouter budget", "at": ""}]
    items = data.get("data") if isinstance(data, dict) else data
    ids = sorted(set(str(it.get("id")) for it in (items or []) if it.get("id")))
    prev_ids = (prev_state or {}).get("openrouterIds")
    prev_trunc = bool((prev_state or {}).get("openrouterTruncated"))
    new_ids = []
    if prev_ids is None:
        pass  # 首跑只建基线
    elif prev_trunc:
        pass  # 饱和后停止发现，避免重复假新增
    else:
        known = set(prev_ids)
        new_ids = [i for i in ids if i not in known][:MAX_OBSERVING]
        for mid in new_ids:
            observing.append({
                "query": mid, "canonicalKey": canonical_key(mid), "source": "openrouter",
                "metric": "new_model", "value": 1, "subScore": 0,
                "at": bj_dt(clock.now()).isoformat(timespec="seconds"),
                "url": "https://openrouter.ai/",
            })
    truncated = len(ids) > 500
    state = {"openrouterIds": ids[:500], "openrouterTruncated": truncated}
    return observing, errors, state


def snapshot_rankings(rankings):
    snap = {}
    data = (rankings or {}).get("data") or {}
    for cat in CATEGORIES:
        rows = ((data.get(cat) or {}).get("overall")) or []
        top20, all_keys, ranks = [], [], {}
        for i, row in enumerate(rows):
            if not isinstance(row, dict):
                continue
            key = canonical_key(row.get("name"))
            if not key:
                continue
            rank = row.get("rank")
            if not isinstance(rank, (int, float)) or rank <= 0:
                continue
            rank = int(rank)
            if rank <= 20 and key not in [t["canonicalKey"] for t in top20] and len(top20) < 20:
                top20.append({"canonicalKey": key, "rank": rank})
            if key not in all_keys and len(all_keys) < 500:
                all_keys.append(key)
            if rank <= 100:
                ranks[key] = min(rank, ranks.get(key, 9999))
        if top20 or all_keys:
            snap[cat] = {"top20": top20, "all": all_keys, "ranks": ranks}
    return snap


def collect_ranking_diff(rankings, prev_state, now):
    signals, errors = [], []
    cur = snapshot_rankings(rankings)
    prev_snap = (prev_state or {}).get("rankingsSnapshot") or {}
    at = bj_dt(now).isoformat(timespec="seconds")
    url = "https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@data/rankings.json"
    if not cur:
        errors.append({"source": "ranking_diff", "code": "rankings_empty", "message": "current rankings empty", "at": at})
        return signals, errors, prev_snap or {}
    new_snap = {}
    for cat in CATEGORIES:
        c = cur.get(cat)
        p = prev_snap.get(cat)
        if not c:
            if p:
                new_snap[cat] = p  # 缺失保留旧快照
            continue
        new_snap[cat] = c
        if not p or not p.get("all"):
            continue  # 新增类目/首次只建基线
        # 异常收缩保护：当前条目数不足旧快照一半 → 跳过该类目并保留旧快照
        if p.get("all") and len(c.get("all") or []) < max(1, len(p["all"]) // 2):
            errors.append({"source": "ranking_diff", "code": "rankings_shrank", "message": cat + " shrank", "at": at})
            new_snap[cat] = p
            continue
        p_all = set(p.get("all") or [])
        p_top = {t["canonicalKey"]: t["rank"] for t in (p.get("top20") or []) if t.get("canonicalKey")}
        p_ranks = p.get("ranks") or {}
        for row in (((rankings.get("data") or {}).get(cat) or {}).get("overall") or []):
            if not isinstance(row, dict):
                continue
            key = canonical_key(row.get("name"))
            rank = row.get("rank")
            if not key or not isinstance(rank, (int, float)) or rank <= 0:
                continue
            rank = int(rank)
            name = base_name(row.get("name"))
            ev = []
            if key not in p_all:
                ev.append(("new_model", 1, 60))
            if rank <= 20 and key not in p_top:
                ev.append(("new_top20", rank, 80))
            if key in p_ranks and int(p_ranks[key]) - rank >= 3:
                delta = int(p_ranks[key]) - rank
                ev.append(("rising", delta, 60 + min(40, (delta - 3) * 8)))
            for metric, value, sub in ev:
                signals.append({
                    "query": name, "canonicalKey": key, "source": "ranking_diff", "category": cat,
                    "metric": metric, "value": value, "subScore": sub, "at": at, "url": url,
                })
    return signals, errors, new_snap


def build_scored(signals):
    """按 canonicalKey 合并信号，整数分子排序。"""
    by_key = {}
    for s in signals:
        k = s["canonicalKey"]
        item = by_key.setdefault(k, {"query": s["query"], "canonicalKey": k, "sources": {}, "signals": []})
        item["signals"].append(s)
        cur = item["sources"].get(s["source"], 0)
        item["sources"][s["source"]] = max(cur, int(s["subScore"]))
    out = []
    for k, item in by_key.items():
        subs = item["sources"]
        # 榜单跨类目取最大值（已按 source 合并）；每源只计一次
        num = sum(subs.get(src, 0) * w for src, w in WEIGHTS.items())
        over_sources = sum(1 for src in WEIGHTS if subs.get(src, 0) >= 60)
        if num < 6000 and over_sources < 2:
            continue
        evidence = []
        for s in item["signals"]:
            line = "%s: %s=%s (subScore %s) %s" % (s["source"], s["metric"], s.get("value"), s["subScore"], s.get("url", ""))
            if line not in evidence:
                evidence.append(line.strip())
        if not evidence:
            continue
        suggested = "observe"
        if any(s["source"] == "ranking_diff" and s["metric"] in ("new_model", "new_top20") for s in item["signals"]):
            suggested = "create_page"
        elif any(s["source"] == "ranking_diff" and s["metric"] == "rising" for s in item["signals"]):
            suggested = "rewrite_title"
        out.append({
            "query": item["query"], "canonicalKey": k,
            "score": round(num / 100.0, 2), "scoreNum": int(num),
            "status": "new", "signals": item["signals"], "evidence": evidence,
            "suggestedAction": suggested,
        })
    out.sort(key=lambda x: (-x["scoreNum"], x["canonicalKey"]))
    return out[:MAX_CANDIDATES]


def trim_state(state):
    """确定性裁剪到 ≤300KB：保留 top20；依次删旧日数据/seenRepos/openrouterIds/all 尾部。"""
    st = json.loads(json.dumps(state, ensure_ascii=False))

    def size():
        return len(json.dumps(st, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))

    def drop_oldest(section):
        for key in list((st.get(section) or {}).keys()):
            days = (st[section][key] or {}).get("days") or {}
            if len(days) > 1:
                oldest = sorted(days.keys())[0]
                del days[oldest]
                return True
        return False

    while size() > MAX_STATE_BYTES:
        if drop_oldest("hn") or drop_oldest("hf"):
            continue
        if drop_oldest("github") or drop_oldest("hn"):
            continue
        # drop seenRepos
        done = False
        for key, v in (st.get("github") or {}).items():
            if v.get("seenRepos"):
                v["seenRepos"] = v["seenRepos"][:-1]
                done = True
                break
        if done:
            continue
        if st.get("openrouterIds"):
            st["openrouterIds"] = st["openrouterIds"][:-10]
            continue
        # trim all/ranks after top20
        done = False
        for cat, snap in (st.get("rankingsSnapshot") or {}).items():
            top_keys = {t["canonicalKey"] for t in (snap.get("top20") or [])}
            allk = snap.get("all") or []
            if len(allk) > len(top_keys):
                snap["all"] = [k for k in allk if k in top_keys] + [k for k in allk if k not in top_keys][:max(0, len(allk) // 2)]
                done = True
                break
            rk = snap.get("ranks") or {}
            if rk:
                # 只保留 top20 名次
                snap["ranks"] = {k: v for k, v in rk.items() if k in top_keys}
                done = True
                break
        if not done:
            break
    if size() > MAX_STATE_BYTES:
        raise ValueError("state exceeds 300KB after trimming")
    return st


def run_pipeline(now, env, watchlist, rankings, prev_state, token, state_required=True, clock=None):
    clock = clock or Clock(now, fake=bool(env.get("fake_clock")))
    today = bj_date(now)
    at = bj_dt(now).isoformat(timespec="seconds")
    errors, skipped = [], []
    errors += list(env.get("live_errors") or [])
    all_signals = []

    def budget_for(src):
        return clock.now() + float(env.get("budgets", {}).get(src, SOURCE_BUDGET[src]))

    # HF
    hf_sig, hf_err, hf_state = collect_hf(env, watchlist, prev_state, today, budget_for("hf"), clock)
    all_signals += hf_sig
    errors += hf_err
    # HN
    hn_sig, hn_err, hn_sk = collect_hn(env, watchlist, now, clock, budget_for("hn"))
    all_signals += hn_sig
    errors += hn_err
    skipped += hn_sk
    # GitHub
    gh_sig, gh_err, gh_sk = collect_github(env, watchlist, token, now, clock, budget_for("github"))
    all_signals += gh_sig
    errors += gh_err
    skipped += gh_sk
    # 国内：百度热搜 + 量子位 RSS
    bd_sig, bd_err, bd_obs = collect_baidu_hot(env, watchlist, now)
    all_signals += bd_sig
    errors += bd_err
    cm_sig, cm_err = collect_cn_media(env, watchlist, now)
    all_signals += cm_sig
    errors += cm_err
    # Google News RSS
    news_sig, news_err, news_sk = collect_news(env, watchlist, now, clock, budget_for("news"))
    all_signals += news_sig
    errors += news_err
    skipped += news_sk
    # HF discovery（未命中 watchlist 的 trending 模型，仅 observing）
    hf_obs = collect_hf_discovery(env, watchlist, now)
    # OpenRouter
    or_obs, or_err, or_state = collect_openrouter(env, prev_state, now, clock)
    errors += or_err
    # Ranking diff
    rk_sig, rk_err, rk_snap = collect_ranking_diff(rankings, prev_state, now)
    all_signals += rk_sig
    errors += rk_err

    candidates = build_scored(all_signals)
    # 榜单证据/所有证据做 URL 白名单过滤：候选 evidence 必须至少 1 条
    # 构建 state
    prev_state = prev_state or {}
    new_state = {
        "schemaVersion": VERSION,
        "updatedAt": at,
        "lastRunId": sha1_40(at + "|" + str(now)),
        "hf": hf_state or (prev_state.get("hf") or {}),
        "hn": prev_state.get("hn") or {},
        "github": prev_state.get("github") or {},
        "openrouterIds": or_state.get("openrouterIds", prev_state.get("openrouterIds")),
        "openrouterTruncated": or_state.get("openrouterTruncated", prev_state.get("openrouterTruncated", False)),
        "rankingsSnapshot": rk_snap or (prev_state.get("rankingsSnapshot") or {}),
        "lastRun": {"date": today, "hour": bj_hour(now), "status": "ok" if not errors else "partial"},
    }
    # 保留 HN 7 日按日历史可选（本版不写回历史，保持简单）
    try:
        new_state = trim_state(new_state)
    except ValueError as e:
        errors.append({"source": "state", "code": "state_too_large", "message": str(e), "at": at})
        raise

    doc = {
        "schemaVersion": VERSION,
        "observedAt": at,
        "watchlist": [w["name"] for w in watchlist],
        "sources": ["hf", "hn", "github", "news", "cn_media", "baidu_hot", "openrouter", "ranking_diff"],
        "sourceErrors": errors[:30],
        "coverage": {"queried": [w["name"] for w in watchlist], "skipped": skipped[:30]},
        "candidates": candidates,
        "observing": (or_obs + hf_obs + bd_obs)[:MAX_OBSERVING],
    }
    return doc, new_state


def build_live_env(watchlist, token, now):
    """真实网络采集：先抓取，再交给 run_pipeline 统一评分。"""
    import urllib.parse
    env = {"live_errors": []}
    at = bj_dt(now).isoformat(timespec="seconds")

    def err(src, code, msg):
        env["live_errors"].append({"source": src, "code": code, "message": sanitize_error(msg), "at": at})

    # HF
    st, j, ec = http_json("https://huggingface.co/api/models?sort=trendingScore&limit=50&expand%5B%5D=trendingScore&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=createdAt")
    if j is not None:
        env["hf"] = j
    else:
        err("hf", ec or "network", "HF request failed")
        env["fail"] = env.get("fail") or {}
        env["fail"]["hf"] = True

    # HN
    hn = {}
    hn_start = time.time()
    for w in watchlist:
        if time.time() - hn_start > SOURCE_BUDGET["hn"]:
            break
        url = _hn_url(w["name"], now)
        st, j, ec = http_json(url, timeout=min(REQUEST_TIMEOUT, max(1.0, SOURCE_BUDGET["hn"] - (time.time() - hn_start))))
        if j is not None:
            hn[w["key"]] = j
        elif ec == "timeout":
            hn[w["key"]] = {"__timeout": True}
        else:
            err("hn", ec or "network", "HN request failed")
    env["hn"] = hn

    # GitHub
    gh = {}
    if token:
        gh_start = time.time()
        headers = {"User-Agent": UA, "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"}
        for w in watchlist:
            if time.time() - gh_start > SOURCE_BUDGET["github"]:
                break
            url = _gh_url(w["name"], now)
            st, j, ec = http_json(url, headers=headers,
                                  timeout=min(REQUEST_TIMEOUT, max(1.0, SOURCE_BUDGET["github"] - (time.time() - gh_start))))
            if j is not None:
                gh[w["key"]] = j
            elif ec == "timeout":
                gh[w["key"]] = {"__timeout": True}
            else:
                err("github", ec or "network", "GitHub request failed")
    env["github"] = gh

    # 百度热搜
    try:
        import httpx
        r = httpx.get("https://top.baidu.com/api/board?tab=realtime", headers={"User-Agent": "Mozilla/5.0"}, timeout=8, follow_redirects=True)
        if r.status_code == 200:
            env["baidu_hot"] = r.json()
        else:
            err("baidu_hot", "http_%s" % r.status_code, "Baidu hot request failed")
    except Exception as e:
        env["baidu_hot"] = {"__timeout": True} if "timeout" in type(e).__name__.lower() else None
        if env["baidu_hot"] is None:
            err("baidu_hot", "network", "Baidu hot request failed")

    # 国内 AI 媒体 RSS（量子位）
    try:
        import httpx
        r = httpx.get("https://www.qbitai.com/feed", headers={"User-Agent": UA}, timeout=8, follow_redirects=True)
        if r.status_code == 200:
            env["cn_media"] = r.text
        else:
            err("cn_media", "http_%s" % r.status_code, "Qbitai RSS request failed")
    except Exception as e:
        env["cn_media"] = "__timeout" if "timeout" in type(e).__name__.lower() else ""
        if not env["cn_media"]:
            err("cn_media", "network", "Qbitai RSS request failed")

    # Google News RSS
    news = {}
    news_start = time.time()
    for w in watchlist:
        if time.time() - news_start > SOURCE_BUDGET["news"]:
            break
        st, j, ec = 0, None, ""
        try:
            import httpx
            r = httpx.get(_news_url(w["name"]), headers={"User-Agent": UA}, timeout=min(REQUEST_TIMEOUT, max(1.0, SOURCE_BUDGET["news"] - (time.time() - news_start))), follow_redirects=True)
            if r.status_code == 200:
                news[w["key"]] = r.text
            else:
                err("news", "http_%s" % r.status_code, "News request failed")
        except Exception as e:
            if "timeout" in type(e).__name__.lower():
                news[w["key"]] = "__timeout"
            else:
                err("news", "network", "News request failed")
    env["news"] = news

    # OpenRouter
    st, j, ec = http_json("https://openrouter.ai/api/v1/models")
    if j is not None:
        env["openrouter"] = j
    else:
        err("openrouter", ec or "network", "OpenRouter request failed")
    return env


def load_fixture(dirpath):
    p = os.path.join(dirpath, "fixture.json")
    fx = load_json(p)
    if fx is None:
        die("fixture.json not found in " + dirpath)
    return fx


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rankings", default="")
    ap.add_argument("--state", default="")
    ap.add_argument("--state-out", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--first-run", action="store_true")
    ap.add_argument("--fixture", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if args.fixture:
        fx = load_fixture(args.fixture)
        now = int(fx.get("now") or time.time())
        env = fx.get("env") or {}
        rankings = fx.get("rankings") or {}
        prev_state = fx.get("prev_state") or {}
        watchlist = make_watchlist(fx.get("watchlist_rankings") or rankings)
        token = "fixture-token" if fx.get("github_token") else ""
        clock = Clock(now, fake=True)
        doc, state = run_pipeline(now, env, watchlist, rankings, prev_state, token, clock=clock)
        out = {"signals": doc, "state": state}
        if args.dry_run:
            print(json.dumps({"candidates": len(doc["candidates"]), "observing": len(doc["observing"]),
                              "errors": len(doc["sourceErrors"])}, ensure_ascii=False))
        else:
            write_json(args.out or os.path.join(args.fixture, "out-trend-signals.json"), doc)
            write_json(args.state_out or os.path.join(args.fixture, "out-state.json"), state)
        return

    rankings_path = args.rankings
    if not rankings_path:
        rankings_path = os.path.join(ROOT, "pipeline", "rankings.json")
    rankings = load_json(rankings_path)
    if rankings is None:
        die("cannot read rankings: " + rankings_path)
    state = None
    if args.state:
        if os.path.exists(args.state):
            state = load_json(args.state)
            if state is None or state.get("schemaVersion") != VERSION:
                die("invalid state schema: " + args.state)
        elif not args.first_run:
            die("state file missing: " + args.state)
    watchlist = make_watchlist(rankings)
    if not watchlist:
        die("empty watchlist")
    token = os.environ.get("GITHUB_TOKEN", "")
    now = int(time.time())
    env = build_live_env(watchlist, token, now)
    doc, new_state = run_pipeline(now, env, watchlist, rankings, state or {}, token,
                                  state_required=not args.first_run)
    out_path = args.out or os.path.join(ROOT, "pipeline", "trend-signals.json")
    state_out = args.state_out or args.state or ""
    write_json(out_path, doc)
    if state_out:
        write_json(state_out, new_state)
    print(json.dumps({"candidates": len(doc["candidates"]), "observing": len(doc["observing"]),
                      "errors": len(doc["sourceErrors"]), "path": out_path}, ensure_ascii=False))


if __name__ == "__main__":
    main()
