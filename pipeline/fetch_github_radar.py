#!/usr/bin/env python3
"""
GitHub 开源项目每日更新（v1.18.0）

模式：
  --ci          日报：读 pipeline/radar.approved.json 的内容真值，只刷新数值字段
  --approve     发版：从 radar_seed.json 生成 approved + 分包快照（人工复核后使用）
  --fallback P  上一份 data 分支 rankings.json（失败回退）
  --check-content  只校验 seed 与 approved 内容字段一致
  --dry-run     只校验，不写文件

内容真值：approved.json。日报不得从可变 seed 复制 noteZh/introZh。
"""
import argparse, hashlib, json, os, re, subprocess, sys, time
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = os.path.join(ROOT, "pipeline", "radar_seed.json")
APPROVED = os.path.join(ROOT, "pipeline", "radar.approved.json")
OUT = os.path.join(ROOT, "pipeline", "radar.json")
SNAPSHOT = os.path.join(ROOT, "miniprogram", "package-radar", "data", "radar.js")
RUN = os.path.join(ROOT, "pipeline", "radar.run.json")

CHUNK_SIZE = 6
MAX_CHUNKS = 10
UNAUTH_DELAY = 7.0
AUTH_DELAY = 1.5
CONTENT_FIELDS = ["id", "fullName", "owner", "name", "url", "category", "noteZh", "introZh", "reviewedAt", "contentHash"]
NUMERIC_FIELDS = ["stars", "forks", "language", "license", "pushedAt"]

FORBIDDEN_INTRO = ["app","desktop","mobile","下载","安装","客户端","应用商店","release","最佳","第一","榜首","排行","排名","精选","值得看","高星","微信","小程序","公众号","二维码","适合","应用","桌面","手机","安卓","ios","官网","链接","加群","关注","插件市场","安装包","邮箱","电话","联系方式","http://","https://","@","qq"]
LICENSE_WORDS = ["mit","apache","bsd","gpl","mpl","license","许可证"]
URL_RE = re.compile(r"^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def bj_date():
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")


def load_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def atomic_write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def content_signature(seed):
    lines = ["radar-content-v1"]
    for c in sorted(seed["categories"], key=lambda x: x["id"]):
        lines.append("cat\t%s\t%s\t%s" % (c["id"], c["name"], c.get("desc", "")))
    for it in sorted(seed["items"], key=lambda x: x["repo"].lower()):
        lines.append("item\t%s\t%s\t%s\t%s\t%s" % (
            it["repo"], it["category"], it["noteZh"], it["introZh"], it["reviewedAt"]))
    return "\n".join(lines)


def item_hash(it):
    line = "\t".join([it["repo"], it["category"], it["noteZh"], it["introZh"], it["reviewedAt"]])
    return hashlib.sha256(line.encode("utf-8")).hexdigest()


def content_hash(seed):
    return hashlib.sha256(content_signature(seed).encode("utf-8")).hexdigest()


def check_intro(v):
    if not (40 <= len(v) <= 160):
        return "introZh 长度 %d" % len(v)
    clauses = [x for x in re.split(r"[。；;]", v) if x.strip()]
    if len(clauses) < 2:
        return "introZh 少于 2 个语义分句"
    low = v.lower()
    for w in FORBIDDEN_INTRO:
        if w in low:
            return "introZh 禁用词 " + w
    if re.search(r"推荐(?!系统)", v):
        return "introZh 禁用词 推荐"
    if re.search(r"(^|\s)top\s*(10|100|榜)(\s|$)", low):
        return "introZh 禁用词 top"
    return ""


def check_note(note):
    if not note or len(note) > 60:
        return "noteZh 为空或超过 60 字"
    low = note.lower()
    for w in FORBIDDEN_INTRO:
        if w in low:
            return "noteZh 禁用词 " + w
    for w in LICENSE_WORDS:
        if w in low:
            return "noteZh 含许可证标识 " + w
    return ""


def validate_seed(seed):
    cats = seed.get("categories") or []
    cat_ids = [c["id"] for c in cats]
    if len(cat_ids) != 5:
        raise RuntimeError("categories 必须是 5 类")
    items = seed.get("items") or []
    if len(items) < 60 or len(items) > CHUNK_SIZE * MAX_CHUNKS:
        raise RuntimeError("seed 数量必须在 60..%d" % (CHUNK_SIZE * MAX_CHUNKS))
    seen = set()
    per_cat = {c: 0 for c in cat_ids}
    for it in items:
        repo = (it.get("repo") or "").strip()
        if not re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", repo):
            raise RuntimeError("非法 repo: " + repo)
        key = repo.lower()
        if key in seen:
            raise RuntimeError("重复 repo: " + repo)
        seen.add(key)
        if it.get("category") not in cat_ids:
            raise RuntimeError("非法 category: " + repo)
        per_cat[it["category"]] += 1
        for fn, label in ((check_note, "noteZh"), (check_intro, "introZh")):
            err = fn(it.get(label, ""))
            if err:
                raise RuntimeError("%s: %s" % (repo, err))
        if not it.get("reviewedAt"):
            raise RuntimeError("%s: 缺少 reviewedAt" % repo)
        if it.get("contentHash") and it["contentHash"] != item_hash(it):
            raise RuntimeError("%s: contentHash 不匹配" % repo)
    for c, n in per_cat.items():
        if n < 8:
            raise RuntimeError("分类 %s 少于 8（%d）" % (c, n))
    if not seed.get("contentReviewedAt") or not seed.get("contentReviewedBy"):
        raise RuntimeError("缺少 contentReviewedAt/contentReviewedBy")
    if seed.get("contentHash") and seed["contentHash"] != content_hash(seed):
        raise RuntimeError("seed contentHash 不匹配")


def content_diffs(seed, approved):
    diffs = []
    sc = {c["id"]: c for c in seed.get("categories") or []}
    ac = {c["id"]: c for c in approved.get("categories") or []}
    if set(sc) != set(ac):
        diffs.append("categories id 集合不同")
    else:
        for cid in sc:
            for k in ("name", "desc"):
                if sc[cid].get(k, "") != ac[cid].get(k, ""):
                    diffs.append("category %s.%s 不同" % (cid, k))
    si = {x["repo"].lower(): x for x in seed.get("items") or []}
    ai = {x["fullName"].lower(): x for x in approved.get("items") or []}
    if set(si) != set(ai):
        diffs.append("repo 集合不同")
    else:
        for key in si:
            for f in ("category", "noteZh", "introZh", "reviewedAt"):
                if si[key].get(f) != ai[key].get(f):
                    diffs.append("%s.%s 不同" % (si[key]["repo"], f))
    if seed.get("contentHash") != approved.get("contentHash"):
        diffs.append("contentHash 不同")
    return diffs


def token():
    for k in ("GITHUB_TOKEN", "GH_TOKEN"):
        v = os.environ.get(k, "").strip()
        if v:
            return v
    return ""


def search_chunk(repos, headers, retry=True):
    args = ["curl", "-sS", "--max-time", "35"]
    for k, v in headers.items():
        args += ["-H", "%s: %s" % (k, v)]
    args += ["-G", "https://api.github.com/search/repositories",
             "--data-urlencode", "q=" + " ".join("repo:" + r for r in repos),
             "--data-urlencode", "per_page=100"]
    p = subprocess.run(args, capture_output=True, text=True, timeout=50)
    if p.returncode != 0:
        raise RuntimeError("curl 失败: " + (p.stderr or "").strip()[:300])
    try:
        data = json.loads(p.stdout)
    except Exception:
        raise RuntimeError("GitHub 返回非 JSON: " + p.stdout[:300])
    if isinstance(data, dict) and data.get("items") is None:
        msg = data.get("message") or str(data)[:300]
        if retry and ("rate limit" in msg.lower() or "abuse" in msg.lower()):
            time.sleep(65)
            return search_chunk(repos, headers, retry=False)
        raise RuntimeError("GitHub search 错误: " + msg)
    return data["items"]


def fetch_numeric(repos):
    tok = token()
    headers = {"Accept": "application/vnd.github+json",
               "User-Agent": "ai-model-rankings-radar/1.0 (https://github.com/zzzl0805/ai-model-rankings)"}
    if tok:
        headers["Authorization"] = "Bearer " + tok
    delay = AUTH_DELAY if tok else UNAUTH_DELAY
    found = {}
    groups = [repos[i:i + CHUNK_SIZE] for i in range(0, len(repos), CHUNK_SIZE)]
    for idx, group in enumerate(groups):
        print("  [%d/%d] %s" % (idx + 1, len(groups), ", ".join(group)))
        result = search_chunk(group, headers)
        by_name = {x["full_name"].lower(): x for x in result}
        for repo in group:
            gh = by_name.get(repo.lower())
            if not gh:
                continue
            lic = gh.get("license") or {}
            license_id = lic.get("spdx_id") or "未标注"
            if license_id == "NOASSERTION":
                license_id = "未标注"
            found[repo.lower()] = {
                "id": gh.get("id") or 0,
                "createdAt": gh.get("created_at") or "",
                "stars": int(gh.get("stargazers_count") or 0),
                "forks": int(gh.get("forks_count") or 0),
                "language": gh.get("language") or "未知",
                "license": license_id,
                "pushedAt": gh.get("pushed_at") or "",
            }
        if idx != len(groups) - 1:
            time.sleep(delay)
    return found


def write_run(status):
    atomic_write(RUN, json.dumps(status, ensure_ascii=False, separators=(",", ":")) + "\n")


def fail_run(reason, fallback_radar, approved):
    rev = now_iso()
    if approved and approved.get("items"):
        fb = {x.get("fullName", "").lower(): x for x in (fallback_radar or {}).get("items", [])}
        items = []
        for ai in approved["items"]:
            key = ai["fullName"].lower()
            n = fb.get(key) or {}
            item = {f: ai.get(f) for f in CONTENT_FIELDS}
            for k in NUMERIC_FIELDS:
                item[k] = n.get(k, ai.get(k))
            item["createdAt"] = ai.get("createdAt", "")
            item["stale"] = True
            items.append(item)
        out = {
            "updated": (fallback_radar or {}).get("updated") or approved.get("updated", ""),
            "revision": rev, "source": "fallback", "stale": True,
            "enabled": approved.get("enabled", True),
            "contentReviewedAt": approved.get("contentReviewedAt", ""),
            "contentReviewedBy": approved.get("contentReviewedBy", ""),
            "contentHash": approved.get("contentHash", ""),
            "categories": approved.get("categories", []), "items": items,
        }
        atomic_write(OUT, json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
        write_run({"ok": False, "source": "fallback", "revision": rev,
                   "updated": out["updated"], "stale": True,
                   "missing": 0, "reason": reason, "at": rev})
        print("⚠️  雷达失败（%s），已按 approved 内容写 fallback（stale=true）" % reason, file=sys.stderr)
        raise SystemExit(2)
    out = {"updated": "", "revision": rev, "source": "none", "stale": True,
           "enabled": True, "contentReviewedAt": approved.get("contentReviewedAt", "") if approved else "",
           "contentHash": approved.get("contentHash", "") if approved else "",
           "categories": approved.get("categories", []) if approved else [], "items": []}
    atomic_write(OUT, json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    write_run({"ok": False, "source": "none", "revision": rev, "updated": "",
               "stale": True, "missing": 0, "reason": reason, "at": rev})
    print("❌ 雷达失败（%s），无可用 fallback；dist 不挂 radar" % reason, file=sys.stderr)
    raise SystemExit(1)


def build_approved(seed, numeric_by_repo, enabled=True):
    items = []
    for it in sorted(seed["items"], key=lambda x: x["repo"].lower()):
        n = numeric_by_repo.get(it["repo"].lower(), {})
        item = {
            "id": n.get("id", 0), "fullName": it["repo"], "owner": it["repo"].split("/")[0],
            "name": it["repo"].split("/")[1], "url": "https://github.com/" + it["repo"],
            "category": it["category"], "noteZh": it["noteZh"], "introZh": it["introZh"],
            "reviewedAt": it["reviewedAt"], "contentHash": it.get("contentHash", item_hash(it)),
            "stars": int(n.get("stars") or 0), "forks": int(n.get("forks") or 0),
            "language": n.get("language") or "未知", "license": n.get("license") or "未标注",
            "pushedAt": n.get("pushedAt") or "", "createdAt": n.get("createdAt") or "",
        }
        items.append(item)
    return {
        "updated": bj_date(), "revision": now_iso(), "source": "GitHub REST API (search/repositories)",
        "stale": False, "enabled": enabled,
        "contentReviewedAt": seed["contentReviewedAt"], "contentReviewedBy": seed["contentReviewedBy"],
        "contentHash": seed["contentHash"], "categories": seed["categories"], "items": items,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ci", action="store_true")
    ap.add_argument("--approve", action="store_true")
    ap.add_argument("--approved", default=APPROVED)
    ap.add_argument("--fallback", default="")
    ap.add_argument("--check-content", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    seed = load_json(SEED)
    approved = load_json(args.approved)
    fallback_raw = load_json(args.fallback) if args.fallback else None
    fallback_radar = (fallback_raw or {}).get("radar") if isinstance(fallback_raw, dict) else None

    try:
        validate_seed(seed)
    except Exception as e:
        if args.check_content:
            print("CONTENT_FAIL seed: " + str(e))
            return 1
        fail_run("seed: " + str(e), fallback_radar, approved)

    if args.check_content:
        if not approved:
            print("CONTENT_FAIL approved 缺失")
            return 1
        diffs = content_diffs(seed, approved)
        if diffs:
            print("CONTENT_FAIL " + "; ".join(diffs[:10]))
            return 1
        print("CONTENT_OK hash=" + seed["contentHash"][:16])
        return 0

    if os.environ.get("RADAR_FETCH_FAIL") == "1":
        fail_run("injected", fallback_radar, approved)

    if args.approve:
        try:
            numeric = fetch_numeric([x["repo"] for x in seed["items"]])
        except Exception as e:
            fail_run("approve fetch: " + str(e), fallback_radar, approved)
        out = build_approved(seed, numeric, enabled=True)
        atomic_write(args.approved, json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
        atomic_write(OUT, json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
        compact = json.dumps(out, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        atomic_write(SNAPSHOT, "module.exports = " + compact + ";\n")
        write_run({"ok": True, "source": "approve", "revision": out["revision"],
                   "updated": out["updated"], "stale": False, "missing": 0, "reason": "", "at": out["revision"]})
        print("✅ approved %d items, hash %s" % (len(out["items"]), out["contentHash"][:16]))
        return 0

    if not approved:
        fail_run("approved 缺失", fallback_radar, None)
    diffs = content_diffs(seed, approved)
    if diffs:
        fail_run("内容真值不一致: " + "; ".join(diffs[:5]), fallback_radar, approved)

    try:
        numeric = fetch_numeric([x["fullName"] for x in approved["items"]])
    except Exception as e:
        fail_run("fetch: " + str(e), fallback_radar, approved)

    stale = False
    missing = 0
    items = []
    for ai in approved["items"]:
        key = ai["fullName"].lower()
        n = numeric.get(key)
        used_fallback = False
        if not n:
            missing += 1
            stale = True
            used_fallback = True
            fb = (fallback_radar or {}).get("items") or []
            prev = next((x for x in fb if x.get("fullName", "").lower() == key), None)
            if prev:
                n = {k: prev.get(k) for k in NUMERIC_FIELDS}
            else:
                n = {k: ai.get(k) for k in NUMERIC_FIELDS}
        item = {f: ai.get(f) for f in CONTENT_FIELDS}
        item.update({k: n.get(k) for k in NUMERIC_FIELDS})
        item["createdAt"] = ai.get("createdAt", "")
        item["stale"] = used_fallback
        items.append(item)

    if len(items) < 60:
        fail_run("有效仓库少于 60（%d）" % len(items), fallback_radar, approved)
    per_cat = {}
    for it in items:
        per_cat[it["category"]] = per_cat.get(it["category"], 0) + 1
    if any(n < 8 for n in per_cat.values()):
        fail_run("分类不足 8: " + str(per_cat), fallback_radar, approved)

    out = {
        "updated": bj_date(), "revision": now_iso(), "source": "GitHub REST API (search/repositories)",
        "stale": stale, "enabled": approved.get("enabled", True),
        "contentReviewedAt": approved.get("contentReviewedAt", ""),
        "contentReviewedBy": approved.get("contentReviewedBy", ""),
        "contentHash": approved.get("contentHash", ""),
        "categories": approved.get("categories", []), "items": items,
    }
    if args.dry_run:
        print("dry-run: %d items, stale=%s, missing=%d" % (len(items), stale, missing))
        return 0
    atomic_write(OUT, json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    write_run({"ok": not stale, "source": "partial" if stale else "fresh",
               "revision": out["revision"], "updated": out["updated"], "stale": stale,
               "missing": missing, "reason": "", "at": out["revision"]})
    print("✅ %d items, stale=%s, missing=%d" % (len(items), stale, missing))
    return 0


if __name__ == "__main__":
    sys.exit(main())
