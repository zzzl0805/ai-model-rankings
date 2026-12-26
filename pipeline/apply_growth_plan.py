#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.5 自动执行：growth-actions.json 中 autoApplicable 的 create_page / rewrite_title。

- create_page：仅当候选模型在当前 rankings 中有数据时，加入 landing-pages.json pinned 并生成页面
- rewrite_title：更新 pinned 标题为去 GPT 的规范标题
不会删除旧页面；不处理无数据候选（只观察）。
"""
import argparse, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIPE = os.path.join(ROOT, "pipeline")
sys.path.insert(0, PIPE)
try:
    from fetch_trend_signals import canonical_key, base_name
    from model_match import find_rankings_model
except Exception:
    def base_name(n): return re.sub(r"\s*\([^()]*\)\s*$", "", str(n or "")).strip()
    def canonical_key(s): return re.sub(r"[^a-z0-9一-鿿]+", "", str(s or "").lower())


def sanitize_gpt(s):
    s = str(s or "").replace("OpenAI GPT-", "OpenAI-").replace("ChatGPT", "OpenAI").replace("GPT", "OpenAI")
    return re.sub(r"OpenAI\s+OpenAI", "OpenAI", s)


def load_json(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def find_model(rankings, key, query):
    try:
        found = find_rankings_model(rankings, query)
        if found:
            return found
    except Exception:
        pass
    data = (rankings or {}).get("data") or {}
    want = {key, canonical_key(sanitize_gpt(query))}
    for cat, dims in data.items():
        for dim, rows in (dims or {}).items():
            if not isinstance(rows, list): continue
            for row in rows:
                if not isinstance(row, dict): continue
                name = row.get("name")
                if not name: continue
                k = canonical_key(name)
                if k in want or canonical_key(sanitize_gpt(name)) in want:
                    return name
    return None


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", base_name(name).lower()).strip("-")


def apply(actions_path, landing_path, rankings_path, apply_pages=True, dry_run=False):
    actions = load_json(actions_path, {}) or {}
    conf = load_json(landing_path)
    if not conf: raise SystemExit("landing config missing")
    rankings = load_json(rankings_path, {}) or {}
    pinned = conf.setdefault("modelRules", {}).setdefault("pinned", [])
    rules = conf["modelRules"]
    existing = {canonical_key(m.get("name")) for m in pinned}
    existing |= {canonical_key(sanitize_gpt(m.get("name"))) for m in pinned}
    changed = []
    added = 0

    for a in actions.get("actions") or []:
        if not a.get("autoApplicable"):
            continue
        query = a.get("query") or ""
        key = a.get("canonicalKey") or canonical_key(query)
        action = a.get("action")
        if action == "rewrite_title":
            for m in pinned:
                if canonical_key(m.get("name")) in (key, canonical_key(sanitize_gpt(query))) or canonical_key(sanitize_gpt(m.get("name"))) == canonical_key(sanitize_gpt(query)):
                    title = sanitize_gpt(base_name(m["name"])) + " 排名与价格"
                    if m.get("title") != title:
                        m["title"] = title
                        changed.append("rewrite_title:" + m["name"])
            continue
        if action == "create_page" and apply_pages:
            if key in existing or canonical_key(sanitize_gpt(query)) in existing:
                continue
            raw = find_model(rankings, key, query)
            if not raw:
                continue  # 无榜单数据不造页
            name_key = canonical_key(raw)
            if name_key in existing or canonical_key(sanitize_gpt(raw)) in existing:
                continue
            entry = {"name": raw, "slug": slugify(raw), "title": sanitize_gpt(base_name(raw)) + " 排名与价格"}
            pinned.append(entry)
            existing.add(name_key)
            existing.add(canonical_key(sanitize_gpt(raw)))
            rules["maxModels"] = int(rules.get("maxModels") or 31) + 1
            added += 1
            changed.append("create_page:" + raw)

    if not changed:
        return {"changed": [], "added": 0, "written": False}
    if dry_run:
        return {"changed": changed, "added": added, "written": False}
    with open(landing_path, "w", encoding="utf-8") as f:
        json.dump(conf, f, ensure_ascii=False, indent=2)
    subprocess.run([sys.executable, os.path.join(PIPE, "generate_landing_pages.py"), "--data", rankings_path], check=True)
    return {"changed": changed, "added": added, "written": True}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--actions", required=True)
    ap.add_argument("--landing", default=os.path.join(PIPE, "landing-pages.json"))
    ap.add_argument("--rankings", required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-pages", action="store_true")
    args = ap.parse_args()
    res = apply(args.actions, args.landing, args.rankings, apply_pages=not args.no_pages, dry_run=args.dry_run)
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
