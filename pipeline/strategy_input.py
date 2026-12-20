#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.6 策略分析输入：显式 DTO 白名单构造，禁止用户搜索词/原始日志/自由文本。"""
import argparse, hashlib, json, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIPE = os.path.join(ROOT, "pipeline")
FORBIDDEN_KEYS = {"openid", "openid", "unionid", "userid", "rawquery", "query", "searchterm", "session", "behavior", "email", "phone", "phonenumber", "mobile", "tel", "ip", "deviceid"}
PII_PATTERNS = [
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("phone", re.compile(r"(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}")),
    ("idcard", re.compile(r"\b\d{17}[\dXx]\b")),
    ("longdigits", re.compile(r"(?<!\d)(?!19\d{6}|20\d{6})\d{8,}(?!\d)")),
    ("url", re.compile(r"https?://\S+")),
    ("control", re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")),
]
ALLOWED_REASONS = {"no_page_for_query", "no_page_low_demand", "title_not_covering_query", "high_impressions_low_ctr", "covered", "other"}
ALLOWED_ACTIONS = {"create_page", "rewrite_title", "observe_search_gap", "monitor", "observe"}


def nfc(s):
    return unicodedata.normalize("NFC", str(s if s is not None else ""))


def norm_key(k):
    return re.sub(r"[_\-]", "", nfc(k).casefold())


def canonical_json(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def scan_forbidden(obj, path="$", hits=None):
    hits = hits if hits is not None else []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if norm_key(k) in FORBIDDEN_KEYS:
                hits.append(path + "." + str(k))
            scan_forbidden(v, path + "." + str(k), hits)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            scan_forbidden(v, "%s[%d]" % (path, i), hits)
    return hits


def scan_pii(obj, path="$", hits=None):
    hits = hits if hits is not None else []
    if isinstance(obj, str):
        for name, rx in PII_PATTERNS:
            if rx.search(obj):
                hits.append({"rule": name, "path": path})
    elif isinstance(obj, dict):
        for k, v in obj.items():
            scan_pii(v, path + "." + str(k), hits)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            scan_pii(v, "%s[%d]" % (path, i), hits)
    return hits


def load_json(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def slug_key(slug):
    s = nfc(slug).lower()
    return re.sub(r"[^a-z0-9一-鿿]+", "", s)


def clean_short(s, n=60):
    s = re.sub(r"[\x00-\x1f\x7f]+", " ", nfc(s)).strip()
    return s[:n]


def build_dto(report, actions_doc, search_daily, landing_gen, policy, outcomes, prev_proposal):
    rep = report or {}
    entries = sorted((search_daily or {}).get("entries") or [], key=lambda x: x.get("date") or "")
    latest_entries = [e for e in entries if isinstance(e.get("uv"), (int, float))] or entries
    sd = latest_entries[-1] if latest_entries else {}
    report_dto = {
        "date": sd.get("date") or rep.get("metrics", {}).get("date") or "",
        "searchStatus": (sd.get("status") or rep.get("metrics", {}).get("searchStatus") or "no_data"),
        "uv": sd.get("uv") if isinstance(sd.get("uv"), (int, float)) else rep.get("metrics", {}).get("uv"),
        "opens": sd.get("opens") if isinstance(sd.get("opens"), (int, float)) else rep.get("metrics", {}).get("opens"),
        "cumulativeUsers": sd.get("cumulativeUsers") if isinstance(sd.get("cumulativeUsers"), (int, float)) else rep.get("metrics", {}).get("cumulativeUsers"),
        "newUsers": sd.get("newUsers") if isinstance(sd.get("newUsers"), (int, float)) else rep.get("metrics", {}).get("newUsers"),
        "indexedPages": sd.get("indexedPages") if isinstance(sd.get("indexedPages"), (int, float)) else rep.get("metrics", {}).get("indexedPages"),
        "candidatesCount": int((rep.get("inputs") or {}).get("candidates") or len((actions_doc or {}).get("actions") or [])),
        "observingCount": int((rep.get("inputs") or {}).get("observing") or 0),
        "sourceErrorsCount": len((rep.get("inputs") or {}).get("sourceErrors") or []),
    }
    # sources aggregated from actions
    src_map = {}
    raw_actions = (actions_doc or {}).get("actions") or []
    for a in raw_actions:
        if not isinstance(a, dict): continue
        for s in a.get("sources") or []:
            if not isinstance(s, str): continue
            src_map.setdefault(clean_short(s, 40), {"signalCount": 0, "subScoreMax": 0})
            src_map[s]["signalCount"] += 1
            try:
                src_map[s]["subScoreMax"] = max(src_map[s]["subScoreMax"], int((a.get("score") or {}).get("searchDemand") or 0))
            except Exception:
                pass
    sources = [{"source": k, "signalCount": v["signalCount"], "subScoreMax": v["subScoreMax"]}
               for k, v in sorted(src_map.items(), key=lambda kv: (-kv[1]["signalCount"], kv[0]))[:10]]
    # actions (no query/evidence/why)
    acts = []
    for a in raw_actions:
        if not isinstance(a, dict): continue
        key = a.get("canonicalKey") or ""
        if not key or not re.match(r"^[a-z0-9一-鿿]+$", key): continue
        sc = a.get("score") or {}
        try:
            pr = int(a.get("priority") or 0)
        except Exception:
            pr = 0
        acts.append({
            "canonicalKey": key,
            "action": a.get("action") if a.get("action") in ALLOWED_ACTIONS else "observe",
            "reason": a.get("reason") if a.get("reason") in ALLOWED_REASONS else "other",
            "priority": pr,
            "score": {
                "searchDemand": int(sc.get("searchDemand") or 0),
                "externalDemand": int(sc.get("externalDemand") or 0),
                "combined": float(sc.get("combined") or 0),
            },
        })
    acts.sort(key=lambda x: (-x["priority"], x["canonicalKey"]))
    # pages from landing-pages.generated.json models (+ families/scenes titles if any)
    pages = []
    seen = set()
    for m in (landing_gen or {}).get("models") or []:
        slug = clean_short(m.get("slug") or "", 60)
        title = clean_short(m.get("title") or m.get("name") or "", 60)
        if slug and slug not in seen:
            seen.add(slug); pages.append({"slug": slug, "title": title})
    page_keys = {slug_key(p["slug"]) for p in pages}
    matched_keys = {a["canonicalKey"] for a in acts}
    pages.sort(key=lambda p: (0 if slug_key(p["slug"]) in matched_keys else 1, p["slug"]))
    # policy
    pol = policy or {}
    policy_dto = {
        "blend": pol.get("blend") or {"search": 0.5, "external": 0.5},
        "actionBoosts": pol.get("actionBoosts") or {"create_page": 20, "rewrite_title": 10},
        "thresholds": pol.get("thresholds") or {},
    }
    # outcomes aggregate
    osum = {}
    for a in (outcomes or {}).get("actions") or []:
        if not isinstance(a, dict): continue
        act = a.get("action") or "other"
        rec = osum.setdefault(act, {"count": 0, "measured": 0, "deltaSum": 0.0})
        rec["count"] += 1
        if a.get("status") == "measured" and a.get("effect"):
            rec["measured"] += 1
            rec["deltaSum"] += float(a["effect"].get("delta") or 0)
    outcomes_summary = {"total": sum(v["count"] for v in osum.values()),
                        "measured": sum(v["measured"] for v in osum.values()),
                        "byAction": {k: {"count": v["count"], "measured": v["measured"],
                                         "avgDelta": round(v["deltaSum"] / v["measured"], 4) if v["measured"] else None}
                                     for k, v in osum.items()}}
    # previous proposal (summary + experiments only, not used as evidence source)
    prev = None
    if isinstance(prev_proposal, dict) and prev_proposal.get("status") == "ok":
        prev = {
            "proposalId": clean_short(prev_proposal.get("proposalId") or "", 32),
            "observedAt": clean_short(prev_proposal.get("observedAt") or "", 40),
            "summaryZh": clean_short(prev_proposal.get("summaryZh") or "", 300),
            "experiments": [
                {"expId": clean_short(x.get("expId") or "", 32),
                 "hypothesis": clean_short(x.get("hypothesis") or "", 150),
                 "metric": clean_short(x.get("metric") or "", 80)}
                for x in (prev_proposal.get("experiments") or [])[:3] if isinstance(x, dict)
            ],
        }
    dto = {
        "report": report_dto, "sources": sources, "actions": acts, "pages": pages,
        "policy": policy_dto, "outcomesSummary": outcomes_summary,
        "previousProposal": prev,
        "domains": ["ranking_funnel", "search_intent", "content_gap", "distribution", "strategy_weight", "product_feature"],
    }
    truncated = False
    if len(dto["actions"]) > 15:
        dto["actions"] = dto["actions"][:15]; truncated = True
    if len(dto["pages"]) > 40:
        dto["pages"] = dto["pages"][:40]; truncated = True
    return dto, truncated


def fit_request(dto, limits):
    """按确定性顺序裁剪，直到 DTO 序列化字节 ≤ requestBytes - 模板预留（预留 4000 字节）。"""
    dto = json.loads(json.dumps(dto))
    reserve = 4000
    cap = int(limits.get("requestBytes", 16000)) - reserve
    truncated = False
    def size():
        return len(canonical_json(dto).encode("utf-8"))
    if size() > cap and len(dto["pages"]) > int(limits.get("trimPages", 20)):
        dto["pages"] = dto["pages"][:int(limits.get("trimPages", 20))]; truncated = True
    if size() > cap and len(dto["actions"]) > int(limits.get("trimActions", 10)):
        dto["actions"] = dto["actions"][:int(limits.get("trimActions", 10))]; truncated = True
    if size() > cap:
        return None, True
    return dto, truncated


def input_digest(dto):
    return hashlib.sha256(canonical_json(dto).encode("utf-8")).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", default=os.path.join(PIPE, "growth", "report.json"))
    ap.add_argument("--actions", default=os.path.join(PIPE, "growth", "actions.json"))
    ap.add_argument("--search-daily", default=os.path.join(PIPE, "growth", "search-daily.json"))
    ap.add_argument("--landing", default=os.path.join(PIPE, "landing-pages.generated.json"))
    ap.add_argument("--policy", default=os.path.join(PIPE, "growth", "policy.json"))
    ap.add_argument("--outcomes", default=os.path.join(PIPE, "growth", "outcomes.json"))
    ap.add_argument("--previous", default=os.path.join(PIPE, "growth", "strategy-proposal.json"))
    ap.add_argument("--out", default=os.path.join(PIPE, "growth", "strategy-input.json"))
    ap.add_argument("--rules", default=os.path.join(PIPE, "llm_rules.json"))
    args = ap.parse_args()
    rules = load_json(args.rules, {}) or {}
    dto, truncated = build_dto(load_json(args.report, {}), load_json(args.actions, {}), load_json(args.search_daily, {}),
                               load_json(args.landing, {}), load_json(args.policy, {}), load_json(args.outcomes, {}),
                               load_json(args.previous, {}))
    fk = scan_forbidden(dto)
    pii = scan_pii(dto)
    fitted, trim2 = fit_request(dto, rules.get("limits") or {})
    status = "ok"
    reason = ""
    if fk:
        status, reason = "blocked", "forbidden_keys"
    elif pii:
        status, reason = "blocked", "pii:" + ",".join(sorted({x["rule"] for x in pii}))
    elif fitted is None:
        status, reason = "skipped", "request_too_large"
    out = {"status": status, "reason": reason, "inputTruncated": bool(truncated or trim2),
           "inputDigest": input_digest(fitted or dto), "dto": fitted or dto,
           "byteLength": len(canonical_json(fitted or dto).encode("utf-8"))}
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    tmp = args.out + ".tmp"
    json.dump(out, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    os.replace(tmp, args.out)
    print(json.dumps({k: out[k] for k in ("status", "reason", "inputTruncated", "byteLength")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
