#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""L1 方法论契约测试：registry / 目标对齐 / suite 元数据 / pulse matrix / golden 一致。"""
import json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
fails = []
def ok(name, cond, detail=""):
    if cond: print("ok  ", name)
    else: fails.append(name); print("FAIL", name, detail)

reg = json.loads((ROOT/"docs/goals/registry.json").read_text(encoding="utf-8"))
cfg = json.loads((ROOT/"testing/regression.config.json").read_text(encoding="utf-8"))
golden = json.loads((ROOT/"tests/golden/frontier_auto_golden.json").read_text(encoding="utf-8"))
baseline = json.loads((ROOT/"testing/baselines/frontier_auto_baseline.json").read_text(encoding="utf-8"))

goal_ids = [g["id"] for g in reg.get("goals", [])]
cap_ids = [c["id"] for c in reg.get("capabilities", [])]
req_ids = [r["id"] for r in reg.get("requirements", [])]
ok("unique goal IDs", len(goal_ids) == len(set(goal_ids)) and len(goal_ids) >= 3)
ok("unique capability IDs", len(cap_ids) == len(set(cap_ids)) and len(cap_ids) >= 3)
ok("unique requirement IDs", len(req_ids) == len(set(req_ids)) and len(req_ids) >= 3)
all_goal_set, all_cap_set = set(goal_ids), set(cap_ids)

ok("vision exists", bool((reg.get("vision") or {}).get("statement")))
for g in reg.get("goals", []):
    ok(g["id"] + " has baseline/targets/owner", bool(g.get("baseline")) and bool(g.get("targets")) and bool(g.get("owner")))
for c in reg.get("capabilities", []):
    ok(c["id"] + " fields", all(c.get(k) for k in ("owner","inputContract","outputContract","maturity","acceptanceTests","stageGate")))
    ok(c["id"] + " goals valid", bool(c.get("goals")) and set(c["goals"]) <= all_goal_set, str(c.get("goals")))
    ok(c["id"] + " requirements valid", bool(c.get("requirements")) and set(c["requirements"]) <= set(req_ids), str(c.get("requirements")))
for r in reg.get("requirements", []):
    ok(r["id"] + " trace complete", bool(r.get("goalIds")) and bool(r.get("capabilityIds")) and bool(r.get("implementation")) and bool(r.get("tests")) and bool(r.get("reviewAfter")))
    ok(r["id"] + " goals/caps valid", set(r["goalIds"]) <= all_goal_set and set(r["capabilityIds"]) <= all_cap_set, r["id"])
    # 孤儿检查：每个 requirement 至少被一个 capability 引用
    refs = [c["id"] for c in reg["capabilities"] if r["id"] in (c.get("requirements") or [])]
    ok(r["id"] + " not orphan", len(refs) > 0)

suite_ids = [s["id"] for s in cfg.get("suites", [])]
ok("unique suite IDs", len(suite_ids) == len(set(suite_ids)))
for s in cfg.get("suites", []):
    ok("suite " + s["id"] + " metadata", all(s.get(k) for k in ("id","layer","tier","command","goalIds","capabilityIds","triggers","baseline","threshold","report")), s["id"])
    ok("suite " + s["id"] + " goal/cap valid", set(s["goalIds"]) <= all_goal_set and set(s["capabilityIds"]) <= all_cap_set, s["id"])
for rule in cfg.get("pulse", []):
    ok("pulse " + rule["id"] + " suites valid", all(x in suite_ids or x == "smoke" for x in rule["suites"]), str(rule["suites"]))
    ok("pulse " + rule["id"] + " has match", bool(rule.get("match")))

# smoke auto-discovery + metadata
smoke_dir = ROOT / cfg["smoke"]["dir"]
smoke_files = sorted(smoke_dir.glob(cfg["smoke"]["pattern"]))
ok("smoke test discovered", len(smoke_files) >= 1, str(smoke_files))
for f in smoke_files:
    head = "\n".join(f.read_text(encoding="utf-8").splitlines()[:10])
    for tag in ("goal_ids:", "capability_ids:", "triggers:", "baseline:", "threshold:", "report:"):
        ok(f.name + " metadata " + tag.strip(":"), tag in head)
    gline = next((l for l in head.splitlines() if "goal_ids:" in l), "")
    gids = [x.strip() for x in gline.split(":",1)[1].split(",") if x.strip()]
    ok(f.name + " goal_ids valid", bool(gids) and set(gids) <= all_goal_set, str(gids))

ok("golden goal/cap valid", golden.get("goalId") in all_goal_set and set(golden.get("capabilityIds") or []) <= all_cap_set)
ok("baseline goal/cap valid", baseline.get("goalId") in all_goal_set and set(baseline.get("capabilityIds") or []) <= all_cap_set)
ok("golden cases non-empty", len(golden.get("cases") or []) >= 10)
ok("baseline thresholds present", bool(baseline.get("metrics")) and all("threshold" in v for v in baseline["metrics"].values()))
ok("docs: 无目标无验收 rule present", "无目标无验收不开发" in (ROOT/"CLAUDE.md").read_text(encoding="utf-8") or "无目标、无验收不开发" in (ROOT/"docs/ops/product-change-sop.md").read_text(encoding="utf-8"))

if fails:
    print("REGRESSION_CONTRACT_FAILED", fails); sys.exit(1)
print("REGRESSION_CONTRACT_OK")
