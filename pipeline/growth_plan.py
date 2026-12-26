#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.5 增长飞轮：合并每日搜一搜快照 + 外部热词 + 站内搜索(可选) → 每日动作队列。

不造数据、不自动发布；输出 growth/actions.json 供自动执行与复盘使用。
"""
import argparse
import json
import os
import re
import sys
import unicodedata
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'pipeline'))
try:
    from model_match import rankings_index, query_keys, find_rankings_model
except Exception:
    rankings_index = None
    query_keys = None
    find_rankings_model = None
PIPE = os.path.join(ROOT, "pipeline")
sys.path.insert(0, PIPE)
try:
    from fetch_trend_signals import canonical_key, base_name
except Exception:
    def base_name(name):
        return re.sub(r"\s*\([^()]*\)\s*$", "", str(name or "")).strip()
    def canonical_key(s):
        s = unicodedata.normalize("NFKC", str(s or "")).lower().strip()
        s = re.sub(r"\s*\([^()]*\)\s*$", "", s).strip()
        return re.sub(r"[^a-z0-9一-鿿]+", "", s)


def load_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def load_pages(landing_path):
    conf = load_json(landing_path) or {}
    gen = load_json(os.path.join(os.path.dirname(os.path.abspath(landing_path)), "landing-pages.generated.json")) or {}
    pages = {}
    for m in (conf.get("modelRules", {}).get("pinned") or []) + (conf.get("models") or []) + (gen.get("models") or []):
        name = m.get("name")
        if not name:
            continue
        key = canonical_key(name)
        info = {"kind": "model", "name": base_name(name), "slug": m.get("slug", ""), "title": m.get("title", "")}
        pages[key] = info
        skey = canonical_key(sanitize_gpt(name))
        if skey:
            pages.setdefault(skey, info)
    for f in conf.get("families") or []:
        key = canonical_key(f.get("id") or f.get("slug") or "")
        pages.setdefault(key, {"kind": "family", "name": f.get("title", ""), "slug": f.get("slug", ""), "title": f.get("title", "")})
    for sc in conf.get("scenes") or []:
        for kw in [sc.get("title", "")] + (sc.get("paragraphs") or []):
            pass
        pages["scene:" + canonical_key(sc.get("slug", ""))] = {"kind": "scene", "name": sc.get("title", ""), "slug": sc.get("slug", ""), "title": sc.get("title", "")}
    return pages, conf


def sanitize_gpt(s):
    s = str(s or "").replace("OpenAI GPT-", "OpenAI-").replace("ChatGPT", "OpenAI").replace("GPT", "OpenAI")
    return re.sub(r"OpenAI\s+OpenAI", "OpenAI", s)


def title_covers(title, query):
    t = canonical_key(title)
    q = canonical_key(sanitize_gpt(query))
    if not t or not q:
        return False
    return q in t or t in q


def load_policy(path=None):
    return load_json(path or os.path.join(PIPE, 'growth', 'policy.json')) or {}


def build_actions(search_daily, signals_doc, landing_path, today=None, policy=None, rankings=None):
    policy = policy if policy is not None else load_policy()
    blend = policy.get('blend') or {'search': 0.5, 'external': 0.5}
    boosts = policy.get('actionBoosts') or {'create_page': 20, 'rewrite_title': 10}
    thr = policy.get('thresholds') or {}
    create_imp = int(thr.get('create_page_search_impressions') or 20)
    low_min = int(thr.get('low_ctr_min_impressions') or 50)
    low_ctr = float(thr.get('low_ctr_threshold') or 0.02)
    pages, conf = load_pages(landing_path)
    entries = (search_daily or {}).get("entries") or []
    latest = None
    if entries:
        # 取 <= today 的最新一条（按日期字符串）
        ds = sorted([e for e in entries if e.get("date") and (not today or e["date"] <= today)], key=lambda x: x["date"])
        latest = ds[-1] if ds else None
    warnings = []
    ref_today = today or datetime.now(timezone.utc).strftime('%Y-%m-%d')
    if not latest:
        warnings.append('search_daily_missing')
    else:
        if latest.get('status') == 'no_data':
            warnings.append('search_daily_no_data')
        try:
            age = (datetime.strptime(ref_today[:10], '%Y-%m-%d') - datetime.strptime(latest.get('date'), '%Y-%m-%d')).days
            if age > 3:
                warnings.append('search_daily_stale_%dd' % age)
        except Exception:
            warnings.append('search_daily_bad_date')
    search_queries = []
    if latest and latest.get("status") != "no_data":
        for q in latest.get("queries") or []:
            query = str(q.get("query") or "").strip()
            if not query:
                continue
            imp = q.get("impressions")
            clicks = q.get("clicks")
            ctr = q.get("ctr")
            if ctr is None and isinstance(imp, (int, float)) and imp > 0 and isinstance(clicks, (int, float)):
                ctr = round(clicks / imp, 4)
            search_queries.append({"query": query, "key": canonical_key(query), "impressions": imp, "clicks": clicks,
                                   "ctr": ctr, "pageSlug": q.get("pageSlug") or "", "source": "search_daily"})

    # 外部候选（signals_doc.candidates）
    ext = []
    for c in (signals_doc or {}).get("candidates") or []:
        if not isinstance(c, dict) or not c.get("query"):
            continue
        ext.append({"query": c["query"], "key": canonical_key(c.get("canonicalKey") or c["query"]),
                    "score": c.get("score"), "scoreNum": c.get("scoreNum"), "signals": c.get("signals") or [],
                    "evidence": c.get("evidence") or [], "source": "external"})
    # observing：仅当 org/model 归一后能在榜单匹配到模型时进入动作队列（避免无榜单数据造空页）
    if rankings and find_rankings_model:
        ext_keys = {e['key'] for e in ext}
        for o in (signals_doc or {}).get("observing") or []:
            if not isinstance(o, dict) or not o.get("query"):
                continue
            q = o['query']
            if find_rankings_model(rankings, q) is None:
                continue
            ck = canonical_key(q)
            if ck in ext_keys:
                continue
            ext.append({"query": q, "key": ck, "score": 10, "scoreNum": 1000,
                        "signals": [{"source": o.get("source") or "observing", "metric": "observing"}],
                        "evidence": ["observing: source=%s" % (o.get("source") or "")],
                        "source": "observing"})
            ext_keys.add(ck)
    if search_queries:
        pass
    elif latest is not None:
        warnings.append('search_queries_empty')

    # 合并
    merged = {}
    def slot(key, query):
        return merged.setdefault(key, {"query": query, "key": key, "search": None, "external": None, "sources": []})
    for q in search_queries:
        if not q["key"]:
            continue
        s = slot(q["key"], q["query"])
        s["search"] = q
        if "search_daily" not in s["sources"]:
            s["sources"].append("search_daily")
    for e in ext:
        if not e["key"]:
            continue
        s = slot(e["key"], e["query"])
        s["external"] = e
        if "external" not in s["sources"]:
            s["sources"].append("external")

    def search_demand_score(sq):
        if not sq:
            return 0
        imp = sq.get("impressions")
        ctr = sq.get("ctr")
        if not isinstance(imp, (int, float)):
            return 0
        if imp >= 500:
            base = 100
        elif imp >= 200:
            base = 80
        elif imp >= 50:
            base = 60
        elif imp >= 10:
            base = 40
        elif imp > 0:
            base = 20
        else:
            base = 0
        if isinstance(ctr, (int, float)):
            if ctr >= 0.08:
                base += 10
            elif ctr < 0.02:
                base -= 10
        return max(0, min(100, base))

    def external_demand_score(ex):
        if not ex:
            return 0
        if isinstance(ex.get("score"), (int, float)):
            return max(0, min(100, round(float(ex["score"]))))
        if isinstance(ex.get("scoreNum"), (int, float)):
            return max(0, min(100, round(float(ex["scoreNum"]) / 100.0)))
        return 0

    actions = []
    for key, m in merged.items():
        page = pages.get(key) or pages.get(canonical_key(sanitize_gpt(m["query"])))
        qtext = m["query"]
        demand = []
        if m["search"]:
            imp = m["search"]["impressions"]
            ctr = m["search"]["ctr"]
            demand.append("search_daily: impressions=%s clicks=%s ctr=%s" % (imp, m["search"]["clicks"], ctr))
        if m["external"]:
            demand.append("external: score=%s sources=%s" % (m["external"].get("score"), sorted({x.get("source") for x in m["external"].get("signals", [])})))
        s_score = search_demand_score(m["search"])
        e_score = external_demand_score(m["external"])
        if s_score > 0 and e_score > 0:
            combined = round(s_score * float(blend.get('search', 0.5)) + e_score * float(blend.get('external', 0.5)), 1)
        else:
            combined = round(s_score or e_score, 1)  # 缺失一路不拉低
        imp = m["search"]["impressions"] if m["search"] else None
        if not page:
            if m["external"] or (isinstance(imp, (int, float)) and imp >= create_imp):
                action = "create_page"
                reason = "no_page_for_query"
                auto = True
            else:
                action = "observe_search_gap"
                reason = "no_page_low_demand"
                auto = False
        else:
            title = page.get("title") or ""
            if not title_covers(title, qtext) and (m["search"] or m["external"]):
                action = "rewrite_title"
                reason = "title_not_covering_query"
                auto = True
            elif m["search"] and isinstance(m["search"]["ctr"], (int, float)) and m["search"]["impressions"] and m["search"]["impressions"] >= low_min and m["search"]["ctr"] < low_ctr:
                action = "rewrite_title"
                reason = "high_impressions_low_ctr"
                auto = True
            else:
                action = "monitor"
                reason = "covered"
                auto = False
        action_boost = int(boosts.get(action, 0)) if action in boosts else 0
        priority = min(100, int(round(combined + action_boost)))
        why = []
        why.append("搜一搜需求分 %d（曝光=%s, CTR=%s）" % (s_score, imp, m["search"]["ctr"] if m["search"] else None))
        why.append("混合权重 search=%s external=%s，动作加分=%d" % (blend.get("search"), blend.get("external"), action_boost))
        why.append("外部热度分 %d（候选分=%s）" % (e_score, m["external"].get("score") if m["external"] else None))
        why.append("动作=%s，原因=%s，自动可执行=%s" % (action, reason, str(auto).lower()))
        actions.append({
            "query": qtext, "canonicalKey": key, "action": action, "reason": reason,
            "autoApplicable": auto, "priority": priority, "sources": m["sources"],
            "page": page or None, "evidence": demand, "why": why,
            "score": {"searchDemand": s_score, "externalDemand": e_score, "combined": combined, "actionBoost": action_boost},
            "externalScore": m["external"].get("score") if m["external"] else None,
            "impressions": imp,
            "ctr": m["search"]["ctr"] if m["search"] else None,
        })
    actions.sort(key=lambda x: (-x["priority"], x["canonicalKey"]))
    return {
        "schemaVersion": "1.0",
        "generatedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "searchDate": latest.get("date") if latest else None,
        "searchStatus": latest.get("status") if latest else "no_data",
        "uv": latest.get("uv") if latest else None,
        "indexedPages": latest.get("indexedPages") if latest else None,
        "warnings": warnings,
        "actions": actions,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--search-daily", default=os.path.join(PIPE, "growth", "search-daily.json"))
    ap.add_argument("--signals", default="")
    ap.add_argument("--landing", default=os.path.join(PIPE, "landing-pages.json"))
    ap.add_argument("--rankings", default="")
    ap.add_argument("--out", default=os.path.join(PIPE, "growth", "actions.json"))
    ap.add_argument("--today", default="")
    ap.add_argument("--policy", default=os.path.join(PIPE, "growth", "policy.json"))
    args = ap.parse_args()
    out = build_actions(load_json(args.search_daily), load_json(args.signals) if args.signals else {}, args.landing, args.today or None, load_json(args.policy) or {}, load_json(args.rankings) if args.rankings else None)
    tmp = args.out + ".tmp"
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, args.out)
    print(json.dumps({"searchDate": out["searchDate"], "searchStatus": out["searchStatus"], "actions": len(out["actions"])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
