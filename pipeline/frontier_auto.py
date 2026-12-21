#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""前沿候选发现：从榜单变化 + 热词信号整理候选清单，不自动改写前台前沿内容。

策略修订（2026-12-22）：榜单名次变化（新上榜/排名上升/热词关注）只是排行榜信号，
不等于「前沿发布」；自动把它写成前沿事件会污染内容质量。
- 本脚本只输出 pipeline/frontier_auto_candidates.json，供编辑/后续官方来源核验；
- 不再自动修改 frontier.approved.json / frontier.js / 产品库；
- 真正的前沿自动发布需要官方发布页或一手来源作为证据，不能只靠榜单 diff。
"""
import argparse, json, os, re, subprocess, sys, unicodedata
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIPE = os.path.join(ROOT, "pipeline")
CATS = ["text", "webdev", "vision", "document", "search", "agent", "image-to-webdev", "text-to-image", "image-edit", "text-to-video", "image-to-video", "video-edit"]
DOMESTIC = ["deepseek", "qwen", "alibaba", "moonshot", "zhipu", "z.ai", "baidu", "bytedance", "tencent", "minimax", "01ai", "01.ai", "stepfun", "kling", "meituan", "xiaomi"]


def load(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def san(s):
    s = unicodedata.normalize("NFC", str(s or ""))
    s = s.replace("OpenAI GPT-", "OpenAI-").replace("ChatGPT", "OpenAI").replace("GPT", "OpenAI")
    return re.sub(r"OpenAI\s+OpenAI", "OpenAI", s)


def base_name(n):
    return re.sub(r"\s*\([^)]*\)\s*$", "", str(n or "")).strip()


def key_of(n):
    s = unicodedata.normalize("NFC", str(n or "")).lower()
    s = re.sub(r"\s*\([^)]*\)\s*$", "", s).strip()
    return re.sub(r"[^a-z0-9一-鿿]+", "", s)


def parse_rows(rankings):
    data = (rankings or {}).get("data") or {}
    out = []
    for cat in CATS:
        rows = ((data.get(cat) or {}).get("overall")) or []
        for i, r in enumerate(rows):
            if not isinstance(r, dict) or not r.get("name"): continue
            rank = r.get("rank") if isinstance(r.get("rank"), (int, float)) and r.get("rank") > 0 else i + 1
            out.append({"cat": cat, "name": r.get("name"), "key": key_of(r.get("name")), "rank": int(rank), "total": len(rows),
                        "provider": r.get("provider") or "", "price": r.get("price"), "elo": r.get("elo")})
    return out


def build_snapshot(rows):
    snap = {}
    for r in rows:
        c = snap.setdefault(r["cat"], {"all": [], "ranks": {}})
        if r["key"] not in c["all"] and len(c["all"]) < 500:
            c["all"].append(r["key"])
        if r["rank"] <= 100:
            c["ranks"][r["key"]] = min(r["rank"], c["ranks"].get(r["key"], 9999))
    return snap


def find_candidates(rows, prev_snap, signals):
    cands = {}
    for r in rows:
        if not r["key"]: continue
        p = (prev_snap or {}).get(r["cat"]) or {}
        prev_ranks = p.get("ranks") or {}
        if r["cat"] in (prev_snap or {}) and r["key"] not in (p.get("all") or []):
            score = 100 if r["rank"] <= 20 else 60
            cands.setdefault(r["key"], {**r, "metric": "new_model", "score": score})
        elif r["key"] in prev_ranks and prev_ranks[r["key"]] - r["rank"] >= 3:
            delta = prev_ranks[r["key"]] - r["rank"]
            sc = 50 + min(50, delta * 5)
            if r["key"] not in cands or sc > cands[r["key"]]["score"]:
                cands[r["key"]] = {**r, "metric": "rising", "delta": delta, "score": sc}
    # hot signals (optional)
    for s in (signals or {}).get("candidates") or []:
        if not isinstance(s, dict): continue
        key = key_of(s.get("canonicalKey") or s.get("query") or "")
        if not key: continue
        for r in rows:
            if r["key"] == key or (len(key) >= 6 and (key in r["key"] or r["key"] in key)):
                try: sc = 40 + float(s.get("score") or 0)
                except Exception: sc = 40
                if r["key"] not in cands:
                    cands[r["key"]] = {**r, "metric": "hot_signal", "score": sc}
                break
    ordered = sorted(cands.values(), key=lambda x: (-x["score"], x.get("rank", 999), x["key"]))
    # 每个模型取最高优先类目（优先 text / webdev）
    seen = set(); out = []
    for c in ordered:
        if c["key"] in seen: continue
        seen.add(c["key"]); out.append(c)
        if len(out) >= 4: break
    return out


def make_event(c, lens, today):
    name = base_name(c["name"])
    vis = san(name)
    disp = san(c["name"])
    is_dom = any(d in (c.get("provider") or "").lower() for d in DOMESTIC)
    cat_names = {"text": "文本", "webdev": "WebDev", "vision": "视觉", "agent": "Agent", "document": "文档", "search": "搜索"}
    cat_zh = cat_names.get(c["cat"], c["cat"])
    metric_label = {"new_model": "新上榜", "rising": "排名上升", "hot_signal": "热词关注"}.get(c["metric"], "榜单变化")
    rank_txt = "#%d/%d" % (c["rank"], c["total"])
    title = san("%s：%s %s 榜 %s" % (vis, metric_label, cat_zh, rank_txt))
    summary = san("%s 在 LMArena %s 综合榜位列 %s（共 %d 个模型），由每日公开榜单快照自动发现。" % (disp, cat_zh, rank_txt, c["total"]))
    why = san("榜单快照显示 %s 当前 %s；信号类型：%s。" % (disp, rank_txt, metric_label))
    if lens == "generalist":
        headline = san("%s：%s 榜 %s" % (vis, cat_zh, rank_txt))
        action = san("在模型详情查看 %s 的排名、价格与上下文" % disp)
        skip = "已熟悉该模型、只关注新发布"
        how = san("在小程序搜索 %s 查看详情；结合价格与上下文判断是否试用" % disp)
        limits = "自动榜单快照，不含官方发布信息；排名会随每日数据变化"
        prefix = "新面孔"
    else:
        headline = san("%s：%s %s 榜 %s，工程选型可关注" % (vis, cat_zh, metric_label, rank_txt))
        action = san("对比 %s 与同价位模型的 Elo、价格、上下文" % disp)
        skip = "不涉及该模型或该榜类目"
        how = san("打开详情/对比页，核对上下文、价格与 API 可用性")
        limits = "仅榜单与价格快照；不构成采购或合规建议"
        prefix = "工程信号"
    akey = key_of(san(c["name"])) or "model"
    ev = {
        "id": "evt_auto_%s_%s" % (akey, today.replace("-", "")),
        "entityType": "event",
        "entityId": "entity:auto:" + akey,
        "autoGenerated": True,
        "autoKey": akey,
        "type": "capability", "cardKind": "capability",
        "audience": [lens],
        "tasks": ["try_new"] if lens == "generalist" else ["select_launch"],
        "surfaces": ["feed", "detail"],
        "contentStatus": "verified", "verificationLevel": "snapshot", "claimType": "fact",
        "title": title, "summaryZh": summary, "whyZh": why,
        "shortNew": san("%s %s 榜 %s" % (metric_label, cat_zh, rank_txt)),
        "shortUnique": san("%s（%s）" % (disp, c.get("provider") or "公开榜单")),
        "whatsNew": san("%s 当前位列 %s 榜 %s" % (disp, cat_zh, rank_txt)),
        "unique": san("数据来自每日 LMArena 公开榜单快照，自动监测更新"),
        "whyFrontier": san("%s 出现%s信号，进入前沿自动观察列表。" % (disp, metric_label)),
        "what": summary, "howToTry": how, "limits": limits,
        "env": "公开榜单 API 快照；国内可用性以官方为准" if lens == "engineer" else "",
        "whySignature": "自动监测 · 规则生成 / " + today,
        "tags": [vis, cat_zh, metric_label],
        "publishedAt": today, "observedAt": today, "snapshotAt": today, "fetchedAt": today, "verifiedAt": today,
        "lensCopy": {
            lens: {"headline": headline, "why": why, "action": action, "skipIf": skip},
            "lens": {"headline": headline, (lens + ".why"): why, (lens + ".action"): action, (lens + ".skipIf"): skip},
        },
        "cnAvailability": {"mode": "api" if is_dom else "unavailable", "requiresTech": False, "freeQuota": None,
                           "note": "国内可用性以官方为准" if is_dom else "海外服务，国内使用需确认网络与支付"},
        "price": {"currency": "USD", "unit": "unknown", "inputUSD": None, "outputUSD": None, "inputCNY": None, "outputCNY": None,
                  "freeQuota": None, "observedAt": today, "priceSource": "榜单快照/公开定价", "unitSource": "editorial:snapshot",
                  "fxRate": None, "fxDate": None, "fxSource": None},
        "license": {"name": "未核验", "status": "unknown", "obligations": "", "generatedContentRights": "unknown"},
        "evidenceSource": {"name": "LMArena 榜单快照（data 分支）",
                           "url": "https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@v%s/rankings.json" % today,
                           "publishedAt": today, "verifiedAt": today},
        "verificationLog": {"sourceUrl": "https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@v%s/rankings.json" % today,
                            "fetchedAt": today, "quote": "%s %s rank %s" % (disp, cat_zh, rank_txt)},
    }
    return ev


def make_product(c, today):
    name = base_name(c["name"]); disp = san(c["name"])
    akey = key_of(san(c["name"])) or "model"
    return {
        "id": "prod_auto_" + akey, "entityType": "product", "entityId": "product:auto:" + akey,
        "name": san(name), "displayName": disp, "snapshotName": san(name),
        "vendor": san(c.get("provider") or "未知厂商"), "type": "model", "category": c["cat"],
        "productDetail": False, "verificationLevel": "snapshot",
        "license": {"name": "未核验"},
        "price": {"currency": "USD", "unit": "unknown", "inputUSD": None, "outputUSD": None, "inputCNY": None, "outputCNY": None,
                  "observedAt": today, "priceSource": "榜单快照/公开定价"},
        "cnAvailability": {"mode": "api" if any(d in (c.get("provider") or "").lower() for d in DOMESTIC) else "unavailable",
                           "requiresTech": False, "freeQuota": None},
        "introZh": san("%s 进入 LMArena %s 榜 #%d/%d（公开榜单快照，自动发现；细节以官方为准）。" % (disp, c["cat"], c["rank"], c["total"])),
        "capabilities": ["公开榜单快照", "自动监测"], "engineerNotes": ["自动生成快照，未经人工逐项核验"],
        "evidenceSource": {"name": "LMArena 榜单快照（data 分支）",
                           "url": "https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@v%s/rankings.json" % today,
                           "publishedAt": today, "verifiedAt": today},
        "snapshotAt": today, "fetchedAt": today, "verifiedAt": today, "snapshotPath": "rankings.json",
    }


def next_content_version(cur, today):
    cur = str(cur or "")
    if cur.startswith(today + "."):
        try: n = int(cur.split(".")[-1]) + 1
        except Exception: n = 2
    else:
        n = 1
    return "%s.%d" % (today, n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rankings", required=True)
    ap.add_argument("--signals", default="")
    ap.add_argument("--approved", default=os.path.join(PIPE, "frontier.approved.json"))
    ap.add_argument("--state", default=os.path.join(PIPE, "frontier_auto_state.json"))
    ap.add_argument("--today", default=datetime.now().strftime("%Y-%m-%d"))
    ap.add_argument("--candidates", default=os.path.join(PIPE, "frontier_auto_candidates.json"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    rankings = load(args.rankings, {}) or {}
    approved = load(args.approved)
    if not approved: sys.exit("approved missing")
    rows = parse_rows(rankings)
    state = load(args.state, {}) or {}
    prev_snap = state.get("snapshot") or {}
    if not prev_snap:
        new_state = {"updatedAt": args.today, "rankingsLastUpdated": rankings.get("lastUpdated") or "", "snapshot": build_snapshot(rows), "recent": state.get("recent") or {}}
        if not args.dry_run:
            json.dump(new_state, open(args.state, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(json.dumps({"changed": False, "reason": "baseline_initialized", "models": len(rows)}, ensure_ascii=False)); return
    sig = load(args.signals, {}) if args.signals else {}
    cands = find_candidates(rows, prev_snap, sig)
    today = args.today
    # 只写候选清单；不改写前台前沿事件/产品库（榜单变化不是前沿发布）
    candidate_doc = {
        "schemaVersion": "1.0",
        "updatedAt": today,
        "rankingsLastUpdated": rankings.get("lastUpdated") or "",
        "note": "榜单变化候选，仅供编辑/官方来源核验；不会自动写入前沿事件或产品库",
        "candidates": [
            {
                "key": key_of(san(base_name(c["name"]))) or c["key"], "name": san(base_name(c["name"])), "displayName": san(c["name"]),
                "provider": san(c.get("provider") or ""), "category": c["cat"],
                "rank": c["rank"], "total": c["total"], "metric": c["metric"],
                "delta": c.get("delta"), "score": c["score"], "detectedAt": today,
            }
            for c in cands
        ],
        "snapshotCounts": {cat: len((snap or {}).get("all") or []) for cat, snap in build_snapshot(rows).items()},
    }
    new_state = {"updatedAt": today, "rankingsLastUpdated": rankings.get("lastUpdated") or "",
                 "snapshot": build_snapshot(rows),
                 "recent": {**((state.get("recent") or {})), **{(key_of(san(base_name(c["name"]))) or c["key"]): today for c in cands}}}
    if args.dry_run:
        print(json.dumps({"changed": bool(cands), "mode": "candidates_only", "candidates": [c["key"] for c in cands]}, ensure_ascii=False)); return
    json.dump(candidate_doc, open(args.candidates, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    json.dump(new_state, open(args.state, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps({"changed": bool(cands), "mode": "candidates_only", "candidates": [c["key"] for c in cands]}, ensure_ascii=False))
    return

    # 以下为旧的自动发布逻辑，保留仅作历史参考，不再执行
    # slots: gen x2, eng x2, investor x1 (保持现有投资人事件)
    old_events = approved.get("events") or []
    investor = next((e for e in old_events if "investor" in (e.get("audience") or [])), None)
    old_gen = [e for e in old_events if e is not investor and "generalist" in (e.get("audience") or [])]
    old_eng = [e for e in old_events if e is not investor and "engineer" in (e.get("audience") or [])]
    auto_cands = cands[:4]
    gen_auto = [make_event(c, "generalist", today) for c in auto_cands[:2]]
    eng_auto = [make_event(c, "engineer", today) for c in auto_cands[2:4]]
    # fill missing slots with old non-auto/old events (prefer most recent unique)
    def fill(auto, olds, n):
        out = list(auto); seen = {e["id"] for e in out}
        for e in sorted(olds, key=lambda x: (x.get("observedAt") or "", x.get("id") or ""), reverse=True):
            if len(out) >= n: break
            if e.get("id") not in seen and e is not investor:
                out.append(e); seen.add(e["id"])
        return out[:n]
    gen = fill(gen_auto, old_gen, 2)
    eng = fill(eng_auto, old_eng, 2)
    if not investor:
        # 无投资人事件时无法满足 1 投资槽：保持原样
        print(json.dumps({"changed": False, "reason": "no_investor_event"}, ensure_ascii=False)); return
    new_events = gen + eng + [investor]
    # products: 原有 + 新自动产品（上限 20，旧 auto 超出时淘汰最旧）
    old_products = [p for p in (approved.get("products") or [])]
    existing_names = {key_of(p.get("name") or p.get("displayName") or "") for p in old_products}
    new_products = []
    for c in auto_cands:
        if c["key"] in existing_names: continue
        if any(p.get("id") == "prod_auto_" + (key_of(san(c["name"])) or "model") for p in old_products): continue
        new_products.append(make_product(c, today)); existing_names.add(c["key"])
    products = old_products + new_products
    # 超 20：从最旧 auto 产品开始淘汰
    while len(products) > 20:
        idx = min((i for i, p in enumerate(products) if str(p.get("id", "")).startswith("prod_auto_")), default=None, key=lambda i: (products[i].get("snapshotAt") or "", i))
        if idx is None: products = products[:20]; break
        products.pop(idx)
    changed = bool(auto_cands) or new_products
    new_state = {"updatedAt": today, "rankingsLastUpdated": rankings.get("lastUpdated") or "", "snapshot": build_snapshot(rows),
                 "recent": {**((state.get("recent") or {})), **{c["key"]: today for c in auto_cands}}}
    result = {"changed": changed, "today": today, "autoEvents": [e["id"] for e in gen_auto + eng_auto],
              "autoProducts": [p["id"] for p in new_products], "events": [e["id"] for e in new_events]}
    if args.dry_run:
        print(json.dumps(result, ensure_ascii=False)); return
    if changed:
        approved["events"] = new_events
        approved["products"] = products
        approved["contentVersion"] = next_content_version(approved.get("contentVersion"), today)
        approved["updated"] = today
        approved["contentReviewedAt"] = today
        approved["contentReviewedBy"] = "auto-frontier"
        approved["autoUpdatedAt"] = today
        json.dump(approved, open(args.approved, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        subprocess.run(["node", os.path.join(ROOT, "scripts", "build_frontier_seed.js")], check=True, cwd=ROOT)
    json.dump(new_state, open(args.state, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
