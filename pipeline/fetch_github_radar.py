#!/usr/bin/env python3
"""
GitHub 开源项目快照（v1.17 lean）

用法：
  python3 pipeline/fetch_github_radar.py            # 写入 radar.json + 分包快照
  python3 pipeline/fetch_github_radar.py --dry-run  # 只校验，不写文件

数据来源：GitHub REST API search/repositories，按 seed 中的 repo: 限定批量查询。
只取数字/事实字段：id、full_name、html_url、stars、forks、language、license、
pushed_at、created_at。**不抓取、不存储、不展示 description/topics**。

认证：GITHUB_TOKEN / GH_TOKEN；未认证时 search API 限 10 次/分钟，本脚本
按 6 个仓库一组、最多 10 组，正好 10 次请求，并做 7 秒间隔。
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = os.path.join(ROOT, "pipeline", "radar_seed.json")
OUT = os.path.join(ROOT, "pipeline", "radar.json")
SNAPSHOT = os.path.join(ROOT, "miniprogram", "package-radar", "data", "radar.js")

CHUNK_SIZE = 6
MAX_CHUNKS = 10
UNAUTH_DELAY = 7.0
AUTH_DELAY = 1.5
TIMEOUT = 20.0

FORBIDDEN_NOTE = [
    "app", "desktop", "mobile", "下载", "安装", "客户端", "应用商店", "release",
    "推荐", "最佳", "第一", "榜首", "排行", "排名", "top", "精选", "值得看",
    "高星", "http://", "https://", "@", "微信", "公众号", "qq", "二维码",
]
URL_RE = re.compile(r"^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def die(msg, code=1):
    print("❌ " + msg, file=sys.stderr)
    raise SystemExit(code)


def token():
    for k in ("GITHUB_TOKEN", "GH_TOKEN"):
        v = os.environ.get(k, "").strip()
        if v:
            return v
    # 不调用 gh（本机可能未安装）；未认证走 search 10 次/分钟预算
    return ""


def check_note(note):
    if not note or len(note) > 60:
        return "noteZh 为空或超过 60 字"
    low = note.lower()
    for w in FORBIDDEN_NOTE:
        if w in low:
            return "noteZh 含禁用词: " + w
    return ""


def search_chunk(repos, headers, retry=True):
    """用系统 curl 发 search 请求：本机 curl 直连可用，httpx 会 TLS handshake timeout。"""
    args = ["curl", "-sS", "--max-time", "35"]
    for k, v in headers.items():
        args += ["-H", "%s: %s" % (k, v)]
    args += [
        "-G", "https://api.github.com/search/repositories",
        "--data-urlencode", "q=" + " ".join("repo:" + r for r in repos),
        "--data-urlencode", "per_page=100",
    ]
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
            print("  ⏳ search 限流，等待 65s 后重试...", file=sys.stderr)
            time.sleep(65)
            return search_chunk(repos, headers, retry=False)
        raise RuntimeError("GitHub search 错误: " + msg)
    return data["items"]


def atomic_write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    with open(SEED, encoding="utf-8") as f:
        seed = json.load(f)
    cats = seed.get("categories") or []
    cat_ids = [c["id"] for c in cats]
    items = seed.get("items") or []
    if len(items) < 60:
        die("seed 少于 60 个仓库（当前 %d）" % len(items))
    if len(items) > CHUNK_SIZE * MAX_CHUNKS:
        die("seed 超过 %d 个仓库，未认证 search 预算不够" % (CHUNK_SIZE * MAX_CHUNKS))
    if len(set(cat_ids)) != 5:
        die("categories 必须是 5 类")

    seen = set()
    for it in items:
        repo = (it.get("repo") or "").strip()
        if not re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", repo):
            die("非法 repo: %r" % repo)
        key = repo.lower()
        if key in seen:
            die("seed 重复 repo: " + repo)
        seen.add(key)
        if it.get("category") not in cat_ids:
            die("非法 category: %r (%s)" % (it.get("category"), repo))
        err = check_note(it.get("noteZh"))
        if err:
            die("%s: %s" % (repo, err))

    tok = token()
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "ai-model-rankings-radar/1.0 (https://github.com/zzzl0805/ai-model-rankings)",
    }
    if tok:
        headers["Authorization"] = "Bearer " + tok
    delay = AUTH_DELAY if tok else UNAUTH_DELAY
    print("🔎 GitHub 开源项目快照：%d 个仓库，%s" % (len(items), "已认证" if tok else "未认证"))

    found = {}
    missing = []
    groups = [items[i:i + CHUNK_SIZE] for i in range(0, len(items), CHUNK_SIZE)]
    for idx, group in enumerate(groups):
        repos = [x["repo"] for x in group]
        print("  [%d/%d] %s" % (idx + 1, len(groups), ", ".join(repos)))
        try:
            result = search_chunk(repos, headers)
        except Exception as e:
            die("批量查询失败（第 %d 组）：%s" % (idx + 1, e))
        by_name = {x["full_name"].lower(): x for x in result}
        for it in group:
            key = it["repo"].lower()
            gh = by_name.get(key)
            if not gh:
                missing.append(it["repo"])
                continue
            url = gh.get("html_url") or ""
            if not URL_RE.match(url):
                die("非仓库主页 URL: %s (%s)" % (url, it["repo"]))
            lic = gh.get("license") or {}
            license_id = lic.get("spdx_id") or "未标注"
            if license_id == "NOASSERTION":
                license_id = "未标注"
            found[key] = {
                "id": gh.get("id"),
                "fullName": gh.get("full_name") or it["repo"],
                "owner": (gh.get("owner") or {}).get("login") or it["repo"].split("/")[0],
                "name": gh.get("name") or it["repo"].split("/")[1],
                "url": url,
                "stars": int(gh.get("stargazers_count") or 0),
                "forks": int(gh.get("forks_count") or 0),
                "language": gh.get("language") or "未知",
                "license": license_id,
                "pushedAt": gh.get("pushed_at") or "",
                "createdAt": gh.get("created_at") or "",
                "category": it["category"],
                "noteZh": it["noteZh"],
            }
        if idx != len(groups) - 1:
            time.sleep(delay)

    if missing:
        print("⚠️  未找到 %d 个仓库：" % len(missing), file=sys.stderr)
        for r in missing:
            print("   - " + r, file=sys.stderr)

    # 校验
    if len(found) < 60:
        die("有效仓库少于 60（当前 %d）" % len(found))
    per_cat = {c: 0 for c in cat_ids}
    for v in found.values():
        per_cat[v["category"]] += 1
    for c in cat_ids:
        if per_cat[c] < 8:
            die("分类 %s 少于 8 个（当前 %d）" % (c, per_cat[c]))
    for v in found.values():
        if not v["id"] or v["stars"] <= 0:
            die("字段非法: " + v["fullName"])
        if not v["url"].startswith("https://github.com/"):
            die("字段非法 URL: " + v["fullName"])

    out_items = sorted(found.values(), key=lambda x: (-x["stars"], x["fullName"].lower()))
    bj = datetime.now(timezone(timedelta(hours=8)))
    payload = {
        "updated": bj.strftime("%Y-%m-%d"),
        "source": "GitHub REST API (search/repositories)",
        "categories": cats,
        "items": out_items,
    }
    compact = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    js = "module.exports = " + compact + ";\n"

    print("✅ 有效 %d 个；分类 %s" % (len(out_items), per_cat))
    if args.dry_run:
        print("（dry-run，不写文件）")
        return
    atomic_write(OUT, json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    atomic_write(SNAPSHOT, js)
    print("💾 " + os.path.relpath(OUT, ROOT) + "  " + str(os.path.getsize(OUT)) + " bytes")
    print("💾 " + os.path.relpath(SNAPSHOT, ROOT) + "  " + str(os.path.getsize(SNAPSHOT)) + " bytes")


if __name__ == "__main__":
    main()
