#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.4.0 趋势信号 fixture/边界断言（纯本地，无网络）。"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("fts", os.path.join(ROOT, "pipeline", "fetch_trend_signals.py"))
fts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fts)

fails = []


def check(name, cond, detail=""):
    if not cond:
        fails.append(name + (": " + detail if detail else ""))
        print("FAIL", name, detail)
    else:
        print("ok", name)


# 1. normalize vectors
vec = json.load(open(os.path.join(ROOT, "pipeline/fixtures/v2.4.0/normalize_vectors.json"), encoding="utf-8"))["vectors"]
for raw, expect in vec:
    got = fts.canonical_key(raw)
    check("canonical " + raw, got == expect, "got %s expect %s" % (got, expect))


def sig(source, sub, key="m"):
    return {"query": key, "canonicalKey": key, "source": source, "metric": "t", "value": 1,
            "subScore": sub, "at": "2026-12-20T10:00:00+08:00", "url": "https://github.com/x/y"}


# 2. scoring boundaries
c = fts.build_scored([sig("hf", 50)])
check("hf 50 alone not candidate", len(c) == 0)
c = fts.build_scored([sig("ranking_diff", 100), sig("hf", 100), sig("hn", 100), sig("news", 100)])
check("exact 65 candidate", len(c) == 1 and c[0]["scoreNum"] == 6500, str(c))
c = fts.build_scored([sig("ranking_diff", 100), sig("hf", 100)])
check("2 sources candidate even <60", len(c) == 1 and c[0]["scoreNum"] == 4000, str(c))
c = fts.build_scored([sig("hf", 60), sig("hn", 60)])
check("2 sources over threshold", len(c) == 1 and c[0]["scoreNum"] == 2100, str(c))
c = fts.build_scored([sig("ranking_diff", 100), sig("hf", 50)])
check("ranking100+hf50 <60 and one source", len(c) == 0)
check("score cap <=100", fts.build_scored([sig(x, 100) for x in ("ranking_diff", "hf", "hn", "github", "news", "cn_media", "baidu_hot")])[0]["scoreNum"] == 10000)

# 2b. HF sub-score thresholds via fixture items
def hf_sub(delta):
    env = {"hf": {"items": [{"id": "x/m", "trendingScore": 100 + delta}]}}
    prev = {"hf": {"m": {"lastValue": 100, "days": {"2026-12-19": 100}}}}
    s, e, st = fts.collect_hf(env, [{"name": "M", "key": "m"}], prev, "2026-12-20", 1e18, fts.Clock(0, True))
    return s[0]["subScore"] if s else 0

for d, expect in [(49, 0), (50, 50), (199, 50), (200, 80), (499, 80), (500, 100)]:
    check("hf delta %d" % d, hf_sub(d) == expect, str(hf_sub(d)))
# no baseline
s, e, st = fts.collect_hf({"hf": {"items": [{"id": "x/m", "trendingScore": 999}]}}, [{"name": "M", "key": "m"}], {}, "2026-12-20", 1e18, fts.Clock(0, True))
check("hf no baseline no score", s == [] and st["m"]["days"]["2026-12-20"] == 999)

# 3. HN thresholds
def hn_sub(n, p):
    env = {"hn": {"m": {"nbHits": n, "hits": [{"objectID": "9", "points": p}]}}}
    s, e, sk = fts.collect_hn(env, [{"name": "M", "key": "m"}], 1000000, fts.Clock(0, True), 1e18)
    return s[0]["subScore"] if s else 0
for n, p, expect in [(1, 50, 0), (2, 0, 60), (1, 100, 60), (3, 0, 100), (1, 300, 100)]:
    check("hn %d/%d" % (n, p), hn_sub(n, p) == expect, str(hn_sub(n, p)))
env = {"fail": {"hn_budget": True}}
s, e, sk = fts.collect_hn(env, [{"name": "A", "key": "a"}, {"name": "B", "key": "b"}], 1000000, fts.Clock(0, True), 1e18)
check("hn budget skipped+error", len(sk) == 1 and any(x["code"] == "budget_exceeded" for x in e))
# fake clock cost triggers budget
env = {"hn": {"a": {"nbHits": 0}, "b": {"nbHits": 0}}, "cost": {"hn": 60}}
clk = fts.Clock(1000, True)
s, e, sk = fts.collect_hn(env, [{"name": "A", "key": "a"}, {"name": "B", "key": "b"}], 1000000, clk, 1000 + 50)
check("hn budget by fake clock", len(sk) == 1 and any(x["code"] == "budget_exceeded" for x in e), str(sk))

# 4. GitHub thresholds + token
def gh_sub(stars):
    env = {"github": {"m": {"items": [{"name": "m-demo", "description": "M model", "stargazers_count": stars, "html_url": "https://github.com/x/m-demo"}]}}}
    s, e, sk = fts.collect_github(env, [{"name": "M", "key": "m"}], "tok", 1000000, fts.Clock(0, True), 1e18)
    return s[0]["subScore"] if s else 0
for st, expect in [(19, 0), (20, 60), (100, 100)]:
    check("github stars %d" % st, gh_sub(st) == expect)
s, e, sk = fts.collect_github({}, [{"name": "M", "key": "m"}], "", 1000000, fts.Clock(0, True), 1e18)
check("github no token skip", s == [] and e and e[0]["code"] == "no_token")
# unrelated repo filtered
env = {"github": {"m": {"items": [{"name": "unrelated", "stargazers_count": 9999, "html_url": "https://github.com/x/unrelated"}]}}}
s, e, sk = fts.collect_github(env, [{"name": "M", "key": "m"}], "tok", 1000000, fts.Clock(0, True), 1e18)
check("github unrelated filtered", s == [])

# 5. ranking diff
def rankings_of(rows):
    return {"data": {"text": {"overall": rows}}}
prev = {"rankingsSnapshot": {"text": {"top20": [{"canonicalKey": "a", "rank": 1}, {"canonicalKey": "b", "rank": 5}, {"canonicalKey": "c", "rank": 10}],
                                         "all": ["a", "b", "c"], "ranks": {"a": 1, "b": 5, "c": 10}}}}
cur = rankings_of([{"name": "A", "rank": 1}, {"name": "B", "rank": 2}, {"name": "C", "rank": 12}, {"name": "D", "rank": 8}])
s, e, snap = fts.collect_ranking_diff(cur, prev, 2000000)
got = {(x["canonicalKey"], x["metric"]): x["subScore"] for x in s}
check("diff rising b delta3 ->60", got.get(("b", "rising")) == 60, str(got))
check("diff c delta2 no rising", ("c", "rising") not in got, str(got))
check("diff new model d", got.get(("d", "new_model")) == 60 and got.get(("d", "new_top20")) == 80, str(got))
s, e, snap = fts.collect_ranking_diff(cur, {}, 2000000)
check("diff first run baseline no signals", s == [] and "text" in snap)
prev_newcat = {"rankingsSnapshot": {"text": prev["rankingsSnapshot"]["text"]}}
s, e, snap = fts.collect_ranking_diff(cur, prev_newcat, 2000000)
check("diff new category baseline no new candidates", not any(x["source"] == "ranking_diff" and x["metric"] in ("new_top20", "new_model") for x in s if x.get("category") != "text") and snap.get("webdev") is None)
# shrink protection
prev_big = {"rankingsSnapshot": {"text": {"top20": [{"canonicalKey": "x%d" % i, "rank": i + 1} for i in range(20)], "all": ["x%d" % i for i in range(20)], "ranks": {}}}}
s, e, snap = fts.collect_ranking_diff(rankings_of([{"name": "A", "rank": 1}]), prev_big, 2000000)
check("diff shrink protected", s == [] and any(x["code"] == "rankings_shrank" for x in e) and len(snap["text"]["all"]) == 20)

# 6. OpenRouter observing
env = {"openrouter": {"data": [{"id": "a/x"}]}}
obs, err, st = fts.collect_openrouter(env, {}, 1000, fts.Clock(0, True))
check("openrouter first run baseline no observing", obs == [] and st["openrouterIds"] == ["a/x"])
obs, err, st = fts.collect_openrouter({"openrouter": {"data": [{"id": "a/x"}, {"id": "b/y"}]}}, {"openrouterIds": ["a/x"]}, 1000, fts.Clock(0, True))
check("openrouter new observing", len(obs) == 1 and obs[0]["canonicalKey"] == "by")
obs, err, st = fts.collect_openrouter({"openrouter": {"data": [{"id": "a/x"}, {"id": "b/y"}]}}, {"openrouterIds": ["a/x"], "openrouterTruncated": True}, 1000, fts.Clock(0, True))
check("openrouter truncated suppress", obs == [])

# 7. state trim
big = {"schemaVersion": "1.0", "rankingsSnapshot": {}, "hf": {}, "hn": {}, "github": {}, "openrouterIds": ["id%04d" % i for i in range(500)]}
for i in range(6):
    cat = "c%d" % i
    big["rankingsSnapshot"][cat] = {"top20": [{"canonicalKey": "t%d" % j, "rank": j + 1} for j in range(20)],
                                    "all": ["m%04d" % j + ("x" * 20) for j in range(500)],
                                    "ranks": {"t%d" % j: j + 1 for j in range(20)}}
    big["hf"]["k%d" % i] = {"lastValue": 1, "days": {"2026-12-%02d" % d: 1 for d in range(12, 19)}}
trimmed = fts.trim_state(big)
raw = len(json.dumps(trimmed, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
check("state trimmed <=300KB", raw <= fts.MAX_STATE_BYTES, str(raw))
check("state keeps top20", all(len(trimmed["rankingsSnapshot"]["c%d" % i]["top20"]) == 20 for i in range(6)))


# 7b. News RSS thresholds
import email.utils, time as _time

def rss(n, hours_ago=1):
    now = _time.time()
    items = "".join("<item><pubDate>%s</pubDate><title>t</title></item>" % email.utils.formatdate(now - hours_ago * 3600, usegmt=True) for _ in range(n))
    return "<rss><channel>" + items + "</channel></rss>"

for n, expect in [(1, 0), (2, 60), (5, 100)]:
    env = {"news": {"m": rss(n)}}
    s, e, sk = fts.collect_news(env, [{"name": "M", "key": "m"}], int(_time.time()), fts.Clock(0, True), 1e18)
    check("news count %d" % n, (s[0]["subScore"] if s else 0) == expect, str(s))
env = {"news": {"m": rss(3, hours_ago=48)}}
s, e, sk = fts.collect_news(env, [{"name": "M", "key": "m"}], int(_time.time()), fts.Clock(0, True), 1e18)
check("news old items ignored", s == [])
env = {"news": {"m": "not xml"}}
s, e, sk = fts.collect_news(env, [{"name": "M", "key": "m"}], int(_time.time()), fts.Clock(0, True), 1e18)
check("news bad xml error", s == [] and e and e[0]["code"] == "bad_xml", str(e))
# HF discovery
env = {"hf": {"items": [{"id": "x/gpt63", "trendingScore": 100}, {"id": "org/new-model", "trendingScore": 500}]}}
obs = fts.collect_hf_discovery(env, [{"name": "GPT-6.3", "key": "gpt63"}], 1000000)
check("hf discovery skips watchlist", len(obs) == 1 and obs[0]["canonicalKey"] == "newmodel" and obs[0]["source"] == "hf", str(obs))


# 7c. Domestic sources
baidu = {"data": {"cards": [{"content": [{"word": "GPT-6.3 Astra 发布", "index": 2}, {"word": "某地降温", "index": 3}, {"word": "国产大模型 新突破", "index": 10}]}]}}
s, e, obs = fts.collect_baidu_hot({"baidu_hot": baidu}, [{"name": "GPT-6.3 Astra", "key": "gpt63astra"}], 1000000)
check("baidu watchlist match", len(s) == 1 and s[0]["subScore"] == 80 and s[0]["source"] == "baidu_hot", str(s))
check("baidu domestic AI observing", len(obs) == 1 and "大模型" in obs[0]["query"], str(obs))
s, e, obs = fts.collect_baidu_hot({"baidu_hot": {"__timeout": True}}, [{"name": "GPT-6.3 Astra", "key": "gpt63astra"}], 1000000)
check("baidu timeout error", s == [] and e and e[0]["code"] == "timeout")
import email.utils, time as _t2
now2 = _t2.time()
def rss2(n):
    items = "".join("<item><pubDate>%s</pubDate><title>GPT-6.3 Astra 新模型</title><description>x</description></item>" % email.utils.formatdate(now2 - 3600, usegmt=True) for _ in range(n))
    return "<rss><channel>" + items + "</channel></rss>"
for n, expect in [(1, 60), (2, 80), (3, 100)]:
    s, e = fts.collect_cn_media({"cn_media": rss2(n)}, [{"name": "GPT-6.3 Astra", "key": "gpt63astra"}], int(now2))
    check("cn_media %d" % n, (s[0]["subScore"] if s else 0) == expect, str(s))

# 8. CLI fixture
out = tempfile.mktemp(suffix=".json")
st = tempfile.mktemp(suffix=".json")
res = subprocess.run([sys.executable, os.path.join(ROOT, "pipeline/fetch_trend_signals.py"), "--fixture",
                      os.path.join(ROOT, "pipeline/fixtures/v2.4.0"), "--out", out, "--state-out", st], capture_output=True, text=True)
check("fixture cli exits 0", res.returncode == 0, res.stderr[:200])
doc = json.load(open(out, encoding="utf-8"))
check("fixture observedAt fixed", doc["observedAt"].startswith("2026-12-20T10:00:00"), doc["observedAt"])
check("fixture candidates", len(doc["candidates"]) == 2, str(len(doc["candidates"])))
check("fixture top candidate", doc["candidates"][0]["canonicalKey"] == "gpt63astra" and doc["candidates"][0]["scoreNum"] == 6200, str(doc["candidates"][0]["scoreNum"]))
check("fixture observing", len(doc["observing"]) == 1 and doc["observing"][0]["canonicalKey"] == "newmodelx")
for p in (out, st):
    try:
        os.remove(p)
    except OSError:
        pass

if fails:
    print("\nFAILED %d" % len(fails))
    sys.exit(1)
print("\nALL OK")
