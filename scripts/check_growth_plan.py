#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import importlib.util, json, os, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("gp", os.path.join(ROOT, "pipeline", "growth_plan.py"))
gp = importlib.util.module_from_spec(spec); spec.loader.exec_module(gp)
fails = []
def ok(name, cond, detail=""):
    if not cond: fails.append(name); print("FAIL", name, detail)
    else: print("ok", name)

tmp = tempfile.mkdtemp()
landing = {"models": [{"name": "GPT-6.3 Astra (Max)", "slug": "gpt-6-3-astra", "title": "OpenAI-6.3 Astra 排名与价格"}],
           "modelRules": {"pinned": []}, "families": [], "scenes": []}
lp = os.path.join(tmp, "landing-pages.json")
json.dump(landing, open(lp, "w", encoding="utf-8"))

# 1 no_data -> no actions
d = gp.build_actions({"entries": [{"date": "2026-12-20", "status": "no_data", "queries": []}]}, {}, lp)
ok("no_data no actions", d["actions"] == [] and d["searchStatus"] == "no_data")

# 2 external + no page -> create_page
sig = {"candidates": [{"query": "Claude Duet", "canonicalKey": "claudeduet", "score": 30, "signals": [{"source": "hn"}]}]}
d = gp.build_actions({"entries": [{"date": "2026-12-20", "status": "ok", "queries": []}]}, sig, lp)
a = d["actions"][0]
ok("external no page create_page", a["action"] == "create_page" and a["autoApplicable"] is True, str(a))

# 3 covered title -> monitor
sig2 = {"candidates": [{"query": "GPT-6.3 Astra", "canonicalKey": "gpt63astra", "score": 80, "signals": [{"source": "hf"}]}]}
d = gp.build_actions({"entries": [{"date": "2026-12-20", "status": "ok", "queries": []}]}, sig2, lp)
ok("covered title monitor", d["actions"][0]["action"] == "monitor", str(d["actions"][0]))

# 4 search high impressions low CTR on existing page -> rewrite_title
sd = {"entries": [{"date": "2026-12-20", "status": "ok", "uv": 60, "queries": [{"query": "OpenAI-6.3 Astra", "impressions": 200, "clicks": 1}]}]}
d = gp.build_actions(sd, {}, lp)
ok("low ctr rewrite_title", d["actions"][0]["action"] == "rewrite_title" and d["actions"][0]["reason"] == "high_impressions_low_ctr" and d["actions"][0]["score"]["searchDemand"] == 70, str(d["actions"][0]))

# 5 search no page -> observe gap (not auto create)
sd2 = {"entries": [{"date": "2026-12-20", "status": "ok", "queries": [{"query": "Foo 模型", "impressions": 5, "clicks": 1}]}]}
d = gp.build_actions(sd2, {}, lp)
ok("search gap observe not auto", d["actions"][0]["action"] == "observe_search_gap" and d["actions"][0]["autoApplicable"] is False, str(d["actions"][0]))
# 5b. search impressions >=20 no page -> auto create_page (apply 需有榜单数据才真正建页)
sd2b = {"entries": [{"date": "2026-12-20", "status": "ok", "queries": [{"query": "Foo 模型", "impressions": 30, "clicks": 2}]}]}
d = gp.build_actions(sd2b, {}, lp)
ok("search gap >=20 auto create_page", d["actions"][0]["action"] == "create_page" and d["actions"][0]["autoApplicable"] is True and len(d["actions"][0]["why"]) >= 3, str(d["actions"][0]))

# 6 date filter uses <= today
sd3 = {"entries": [{"date": "2026-12-21", "status": "ok", "queries": [{"query": "Future", "impressions": 100, "clicks": 1}]}]}
d = gp.build_actions(sd3, {}, lp, today="2026-12-20")
ok("future snapshot ignored", d["actions"] == [])

# 7 stale search warning
d = gp.build_actions({"entries": [{"date": "2026-12-20", "status": "no_data", "queries": []}]}, {}, lp, today="2026-12-25")
ok("stale/no_data warnings", "search_daily_no_data" in d["warnings"] and any(w.startswith("search_daily_stale_") for w in d["warnings"]) and "search_queries_empty" in d["warnings"], str(d.get("warnings")))

# 8 observing promoted only when normalized name matches rankings
rankings = {"data": {"text": {"overall": [{"name": "DeepSeek-V4.1-Flash", "rank": 2}, {"name": "Gemini 4 Carbon", "rank": 1}]}}}
sig_obs = {"candidates": [], "observing": [
  {"query": "deepseek-ai/DeepSeek-V4.1-Flash-1214", "source": "hf"},
  {"query": "mistralai/UnknownModel:free", "source": "openrouter"}
]}
d = gp.build_actions({"entries": [{"date": "2026-12-24", "status": "ok", "queries": []}]}, sig_obs, lp, today="2026-12-25", rankings=rankings)
qs = [a["query"] for a in d["actions"]]
ok("observing matched rankings promoted", any("DeepSeek-V4.1-Flash-1214" in q for q in qs) and not any("UnknownModel" in q for q in qs), str(qs))
a = [x for x in d["actions"] if "DeepSeek" in x["query"]][0]
ok("matched observing -> create_page auto", a["action"] == "create_page" and a["autoApplicable"] is True, str(a))

# 9 apply_growth_plan find_model normalizes org/model and :free suffix
spec2 = importlib.util.spec_from_file_location("agp", os.path.join(ROOT, "pipeline", "apply_growth_plan.py"))
agp = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(agp)
ok("apply find_model normalized", agp.find_model(rankings, "deepseekv41flash1214", "deepseek-ai/DeepSeek-V4.1-Flash-1214") == "DeepSeek-V4.1-Flash")

if fails: print("FAILED", len(fails)); sys.exit(1)
print("ALL OK")
