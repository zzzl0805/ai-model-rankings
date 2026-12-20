#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.5 效果回写：记录自动动作，并在搜一搜每日数据出现后计算 before/after。"""
import argparse, hashlib, json, os
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def qmap(search_daily):
    """canonical? 直接按 query 文本小写去空格匹配；返回 {date: {query_norm: {impressions, clicks, ctr}}}"""
    out = {}
    for e in (search_daily or {}).get("entries") or []:
        if e.get("status") == "no_data" or not e.get("queries"):
            continue
        m = {}
        for q in e["queries"]:
            k = str(q.get("query") or "").strip().lower()
            if k:
                m[k] = {"impressions": q.get("impressions"), "clicks": q.get("clicks"), "ctr": q.get("ctr")}
        out[e.get("date")] = m
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--actions", required=True)
    ap.add_argument("--search-daily", default=os.path.join(ROOT, "pipeline/growth/search-daily.json"))
    ap.add_argument("--outcomes", default=os.path.join(ROOT, "pipeline/growth/outcomes.json"))
    ap.add_argument("--date", default="")
    args = ap.parse_args()
    out = update(load(args.actions, {}), load(args.search_daily, {}), load(args.outcomes, {}), args.date or None)
    os.makedirs(os.path.dirname(os.path.abspath(args.outcomes)), exist_ok=True)
    json.dump(out, open(args.outcomes, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps({"actions": len(out["actions"]), "measured": sum(1 for a in out["actions"] if a.get("status") == "measured")}, ensure_ascii=False))


if __name__ == "__main__":
    main()


def score_metric(m):
    if not m:
        return None
    imp = m.get("impressions"); ctr = m.get("ctr")
    if not isinstance(imp, (int, float)) or imp <= 0:
        return None
    if isinstance(ctr, (int, float)):
        return round(ctr * 100 + min(20, imp / 50.0), 4)  # 可解释的综合效果分
    return round(min(20, imp / 50.0), 4)


def update(actions_doc, search_daily, outcomes_doc, date_str):
    today = date_str or datetime.utcnow().strftime("%Y-%m-%d")
    qm = qmap(search_daily)
    dates = sorted(qm.keys())
    out = outcomes_doc if outcomes_doc and outcomes_doc.get("schemaVersion") else {"schemaVersion": "1.0", "actions": []}
    known = {a.get("id") for a in out["actions"]}

    # 1) 新动作入账（仅自动动作）
    for a in (actions_doc or {}).get("actions") or []:
        if not a.get("autoApplicable"):
            continue
        q = str(a.get("query") or "").strip().lower()
        aid = hashlib.sha1(("%s|%s|%s" % (a.get("canonicalKey"), a.get("action"), today)).encode()).hexdigest()[:16]
        if aid in known:
            continue
        before = None
        for d in dates:
            if d <= today and q in qm[d]:
                before = {"date": d, **qm[d][q]}
        out["actions"].append({
            "id": aid, "createdDate": today, "query": a.get("query"), "canonicalKey": a.get("canonicalKey"),
            "action": a.get("action"), "reason": a.get("reason"), "sources": a.get("sources") or [],
            "before": before, "after": None, "effect": None,
            "status": "pending" if before is None else "pending",
        })
        known.add(aid)

    # 2) 已有 pending 动作：找动作日期之后的最新搜一搜数据
    for a in out["actions"]:
        if a.get("status") == "measured":
            continue
        q = str(a.get("query") or "").strip().lower()
        cd = a.get("createdDate") or ""
        if not a.get("before"):
            for d in dates:
                if d <= cd and q in qm[d]:
                    a["before"] = {"date": d, **qm[d][q]}
        after = None
        for d in dates:
            if d > cd and q in qm[d]:
                after = {"date": d, **qm[d][q]}
        if after:
            before = a.get("before")
            bs = score_metric(before) if before else None
            as_ = score_metric(after)
            eff = None
            if bs is not None and as_ is not None:
                eff = {"beforeScore": bs, "afterScore": as_, "delta": round(as_ - bs, 4),
                       "ctrDelta": round((after.get("ctr") or 0) - ((before or {}).get("ctr") or 0), 4),
                       "impressionsDelta": (after.get("impressions") or 0) - ((before or {}).get("impressions") or 0)}
            a["after"] = after
            a["effect"] = eff
            a["status"] = "measured" if eff is not None else "pending"

    return out
