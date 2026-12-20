#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.5 每日策略校准（白盒）：用已测动作效果小步调整动作加分；样本不足保持原值。"""
import argparse, copy, json, os
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def calibrate(policy, outcomes, date_str=None):
    today = date_str or datetime.utcnow().strftime("%Y-%m-%d")
    pol = copy.deepcopy(policy or {})
    limits = pol.setdefault("limits", {"maxDailyChangeRatio": 0.05, "minSamplesForCalibration": 5})
    boosts = pol.setdefault("actionBoosts", {"create_page": 20, "rewrite_title": 10})
    ratio = float(limits.get("maxDailyChangeRatio") or 0.05)
    min_samples = int(limits.get("minSamplesForCalibration") or 5)

    by_action = {}
    for a in (outcomes or {}).get("actions") or []:
        if a.get("status") != "measured" or not a.get("effect"):
            continue
        by_action.setdefault(a.get("action"), []).append(a)

    diffs = []
    samples = {k: len(v) for k, v in by_action.items()}
    for action, rows in by_action.items():
        if action not in boosts:
            continue
        if len(rows) < min_samples:
            diffs.append({"action": action, "decision": "keep", "reason": "insufficient_samples",
                          "samples": len(rows), "minSamples": min_samples, "old": boosts[action], "new": boosts[action]})
            continue
        deltas = [float(r["effect"].get("delta") or 0) for r in rows]
        avg = sum(deltas) / len(deltas)
        if abs(avg) < 0.0001:
            diffs.append({"action": action, "decision": "keep", "reason": "no_signal",
                          "samples": len(rows), "avgDelta": avg, "old": boosts[action], "new": boosts[action]})
            continue
        # 成功 → 小幅上调；失败 → 小幅下调；单日最多 ±ratio
        direction = 1 if avg > 0 else -1
        max_delta = max(1, int(round(boosts[action] * ratio))) if boosts[action] else 1
        new_val = max(0, min(50, boosts[action] + direction * max_delta))
        diffs.append({"action": action, "decision": "change" if new_val != boosts[action] else "keep",
                      "reason": "avg_effect_%s" % ("positive" if avg > 0 else "negative"),
                      "samples": len(rows), "avgDelta": round(avg, 4),
                      "old": boosts[action], "new": new_val, "maxDailyChangeRatio": ratio})
        boosts[action] = new_val
    # 无可测样本的动作写 keep
    for action in boosts:
        if action not in by_action:
            diffs.append({"action": action, "decision": "keep", "reason": "insufficient_samples",
                          "samples": 0, "minSamples": min_samples, "old": boosts[action], "new": boosts[action]})
    pol["updatedAt"] = today
    if not pol.get("history"):
        pol["history"] = []
    pol["history"] = (pol["history"] + [{"date": today, "diffs": diffs, "samples": samples}])[-30:]
    return pol, {"date": today, "diffs": diffs, "samples": samples, "changed": any(d["decision"] == "change" for d in diffs)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--policy", default=os.path.join(ROOT, "pipeline/growth/policy.json"))
    ap.add_argument("--outcomes", default=os.path.join(ROOT, "pipeline/growth/outcomes.json"))
    ap.add_argument("--out-policy", default="")
    ap.add_argument("--out-diff", default=os.path.join(ROOT, "pipeline/growth/policy-diff.json"))
    ap.add_argument("--date", default="")
    args = ap.parse_args()
    pol, diff = calibrate(load(args.policy, {}), load(args.outcomes, {}), args.date or None)
    out_pol = args.out_policy or args.policy
    json.dump(pol, open(out_pol, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    json.dump(diff, open(args.out_diff, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps({"changed": diff["changed"], "samples": diff["samples"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
