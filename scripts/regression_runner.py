#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""通用回归 runner（与业务无关；项目契约全部来自 --config）。

特性：
- 分档 quick / full / e2e（档位依次包含下档）
- 自动发现 smoke 测试（config.smoke.dir + pattern），读取文件头元数据
- L3 脉冲矩阵：--changed-since <ref> 计算改动文件 → 触发 suites（改什么必跑什么）
- 统一报告 JSON 落盘（reportsDir/<runId>-<tier>.json + latest-<tier>.json）
- 跑前/跑后环境隔离（独立 TMPDIR）+ 真实数据快照对比，区分测试污染与外部并发写
- 源码/提交指纹 + 部署一致性套件（config 驱动）
- SKIP 显式列出；退出码：0 通过 / 1 门禁失败 / 2 配置错误
"""
import argparse, datetime, fnmatch, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")

def sha256_file(p):
    try:
        h = hashlib.sha256(); h.update(Path(p).read_bytes()); return h.hexdigest()
    except Exception:
        return None

def run_git(root, args):
    try:
        return subprocess.check_output(["git"] + args, cwd=root, stderr=subprocess.DEVNULL, text=True).strip()
    except Exception:
        return ""

def parse_smoke_metadata(path):
    meta = {"goalIds": [], "capabilityIds": [], "triggers": [], "baseline": "", "threshold": "", "report": ""}
    head = "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[:30])
    def grab(key):
        m = re.search(r"^#\s*" + key + r"\s*:\s*(.+)$", head, re.M)
        return m.group(1).strip() if m else ""
    meta["goalIds"] = [x.strip() for x in grab("goal_ids").split(",") if x.strip()]
    meta["capabilityIds"] = [x.strip() for x in grab("capability_ids").split(",") if x.strip()]
    meta["triggers"] = [x.strip() for x in grab("triggers").split(",") if x.strip()]
    meta["baseline"] = grab("baseline")
    meta["threshold"] = grab("threshold")
    meta["report"] = grab("report")
    return meta

def discover_smoke(root, cfg):
    sm = cfg.get("smoke") or {}
    rel_dir = sm.get("dir") or "tests/smoke"
    pattern = sm.get("pattern") or "test_*.py"
    tier = sm.get("tier") or "quick"
    required = bool(sm.get("required", True))
    suites = []
    for f in sorted((root / rel_dir).glob(pattern)):
        meta = parse_smoke_metadata(f)
        suites.append({
            "id": "smoke:" + f.stem,
            "layer": "goal_smoke",
            "tier": tier,
            "required": required,
            "command": ["python3", str(f.relative_to(root))],
            "goalIds": meta["goalIds"],
            "capabilityIds": meta["capabilityIds"],
            "triggers": meta["triggers"],
            "baseline": meta["baseline"],
            "threshold": meta["threshold"],
            "report": meta["report"],
            "autoDiscovered": True,
            "sourceFile": str(f.relative_to(root)),
        })
    return suites

def snapshot_workspace(root, cfg):
    snap = {}
    for rel in cfg.get("snapshotPaths") or []:
        p = root / rel
        snap[rel] = {"exists": p.exists(), "sha256": sha256_file(p) if p.exists() else None, "size": p.stat().st_size if p.exists() else None}
    return snap

def git_changed_files(root, base):
    files = set()
    out = run_git(root, ["diff", "--name-only", base])
    for line in out.splitlines():
        if line.strip(): files.add(line.strip())
    st = run_git(root, ["status", "--porcelain", "--untracked-files=all"])
    for line in st.splitlines():
        if not line.strip(): continue
        path = line[3:].strip()
        if " -> " in path: path = path.split(" -> ")[-1]
        if path: files.add(path.strip('"'))
    return sorted(files)

def glob_match(path, pattern):
    return fnmatch.fnmatch(path, pattern) or fnmatch.fnmatch(path, pattern.rstrip("/") + "/*")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="testing/regression.config.json")
    ap.add_argument("--tier", choices=["quick", "full", "e2e"], default="quick")
    ap.add_argument("--changed-since", default="")
    ap.add_argument("--only", default="")
    ap.add_argument("--label", default="")
    ap.add_argument("--report-dir", default="")
    ap.add_argument("--timeout-ms", type=int, default=0)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--fail-on-dirty", action="store_true")
    args = ap.parse_args()

    cfg_path = Path(args.config)
    if not cfg_path.is_absolute(): cfg_path = Path.cwd() / cfg_path
    if not cfg_path.exists():
        print("CONFIG_NOT_FOUND", cfg_path, file=sys.stderr); sys.exit(2)
    try:
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    except Exception as e:
        print("CONFIG_INVALID_JSON", e, file=sys.stderr); sys.exit(2)
    root = (cfg_path.parent / cfg.get("projectRoot", "..")).resolve()
    if not (root / ".git").exists() and not (root / "miniprogram").exists():
        print("PROJECT_ROOT_INVALID", root, file=sys.stderr); sys.exit(2)

    smoke_suites = discover_smoke(root, cfg)
    configured = [dict(s) for s in (cfg.get("suites") or [])]
    all_suites = configured + smoke_suites
    by_id = {s["id"]: s for s in all_suites}
    if len(by_id) != len(all_suites):
        print("DUPLICATE_SUITE_ID", file=sys.stderr); sys.exit(2)
    if (cfg.get("smoke") or {}).get("required", True) and not smoke_suites:
        print("SMOKE_REQUIRED_BUT_NONE_DISCOVERED", file=sys.stderr); sys.exit(2)

    if args.list:
        for s in all_suites:
            print("%-28s layer=%-10s tier=%-5s required=%s goals=%s caps=%s%s" % (s["id"], s["layer"], s["tier"], s.get("required"), ",".join(s.get("goalIds") or []), ",".join(s.get("capabilityIds") or []), " (auto)" if s.get("autoDiscovered") else ""))
        print("\ntiers:", ", ".join("%s=%s" % (k, v) for k, v in (cfg.get("tiers") or {}).items()))
        print("pulse:", ", ".join(r["id"] for r in cfg.get("pulse") or []))
        sys.exit(0)

    tier_order = ["quick", "full", "e2e"]
    active_tiers = set(tier_order[:tier_order.index(args.tier) + 1])
    run_id = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    started_at = now_iso()
    env_tmp = tempfile.mkdtemp(prefix="regression-%s-" % run_id)
    root_tmp = tempfile.mkdtemp(prefix="regression-root-%s-" % run_id)
    # 运行期间把 TMPDIR 指向隔离目录；不移动项目文件
    before = {"commit": run_git(root, ["rev-parse", "HEAD"]), "dirty": run_git(root, ["status", "--porcelain", "--untracked-files=all"]), "snapshot": snapshot_workspace(root, cfg)}
    if args.fail_on_dirty and before["dirty"]:
        print("WORKSPACE_DIRTY\n" + before["dirty"], file=sys.stderr); sys.exit(2)

    # 选择 suites
    selected_ids = []
    for s in all_suites:
        if s["tier"] in active_tiers:
            selected_ids.append(s["id"])
    # pulse matrix
    pulse_info = {"changedSince": args.changed_since or None, "changedFiles": [], "triggeredRules": [], "triggeredSuites": []}
    if args.changed_since:
        changed = git_changed_files(root, args.changed_since)
        pulse_info["changedFiles"] = changed
        triggered = set()
        for rule in cfg.get("pulse") or []:
            if any(glob_match(f, pat) for f in changed for pat in (rule.get("match") or [])):
                pulse_info["triggeredRules"].append(rule["id"])
                for sid in rule.get("suites") or []:
                    if sid == "smoke":
                        for ss in smoke_suites:
                            triggered.add(ss["id"])
                    elif sid in by_id:
                        triggered.add(sid)
                    else:
                        print("PULSE_UNKNOWN_SUITE", rule["id"], sid, file=sys.stderr); sys.exit(2)
        pulse_info["triggeredSuites"] = sorted(triggered)
        for sid in sorted(triggered):
            if sid not in selected_ids:
                selected_ids.append(sid)
    if args.only:
        only = {x.strip() for x in args.only.split(",") if x.strip()}
        missing = [x for x in only if x not in by_id]
        if missing:
            print("ONLY_UNKNOWN_SUITES", missing, file=sys.stderr); sys.exit(2)
        selected_ids = [x for x in selected_ids if x in only] + [x for x in sorted(only) if x not in selected_ids]
        for x in sorted(only):
            if x not in selected_ids: selected_ids.append(x)
    # dedupe keep order
    seen = set(); ordered_ids = []
    for sid in selected_ids:
        if sid not in seen: ordered_ids.append(sid); seen.add(sid)
    selected = [by_id[sid] for sid in ordered_ids]
    skipped = [{"id": s["id"], "tier": s["tier"], "required": bool(s.get("required")), "reason": "tier_not_requested"} for s in all_suites if s["id"] not in seen]

    timeout_ms = args.timeout_ms or int(cfg.get("timeoutMs") or 180000)
    env = os.environ.copy()
    env.update({"TMPDIR": env_tmp, "TMP": env_tmp, "TEMP": env_tmp, "PYTHONDONTWRITEBYTECODE": "1", "REGRESSION_RUN_ID": run_id, "REGRESSION_TIER": args.tier, "NO_COLOR": "1"})
    env.pop("FRONTIER_TRANSLATE", None)
    env.pop("LLM_ENABLED", None)

    print("== regression tier=%s run=%s root=%s" % (args.tier, run_id, root))
    print("== selected %d suites (%s)" % (len(selected), ", ".join(ordered_ids)))
    if pulse_info["changedSince"]:
        print("== pulse since=%s changed=%d rules=%s triggered=%s" % (args.changed_since, len(pulse_info["changedFiles"]), pulse_info["triggeredRules"], pulse_info["triggeredSuites"]))

    results = []
    any_failed = False
    t_all = time.time()
    for s in selected:
        cmd = list(s["command"])
        t0 = time.time()
        try:
            cp = subprocess.run(cmd, cwd=root, env=env, capture_output=True, text=True, timeout=timeout_ms / 1000.0)
            exit_code = cp.returncode; out = cp.stdout or ""; err = cp.stderr or ""; status = "pass" if exit_code == 0 else "fail"
        except subprocess.TimeoutExpired as e:
            exit_code = 124; out = (e.stdout or "") if isinstance(e.stdout, str) else ""; err = (e.stderr or "") if isinstance(e.stderr, str) else ""; status = "timeout"
            err += "\nTIMEOUT after %dms" % timeout_ms
        except Exception as e:
            exit_code = 127; out = ""; err = str(e); status = "error"
        dur = int((time.time() - t0) * 1000)
        if status != "pass": any_failed = True
        res = {
            "id": s["id"], "layer": s["layer"], "tier": s["tier"], "required": bool(s.get("required")), "autoDiscovered": bool(s.get("autoDiscovered")),
            "goalIds": s.get("goalIds") or [], "capabilityIds": s.get("capabilityIds") or [], "triggers": s.get("triggers") or [],
            "baseline": s.get("baseline") or "", "threshold": s.get("threshold") or "", "report": s.get("report") or "",
            "command": cmd, "status": status, "exitCode": exit_code, "durationMs": dur,
            "stdoutTail": out[-4000:], "stderrTail": err[-4000:],
        }
        results.append(res)
        line = "%-5s %-28s %6dms exit=%s" % (status.upper(), s["id"], dur, exit_code)
        print(line)
        if status != "pass":
            tail = (out.strip().splitlines() + err.strip().splitlines())[-4:]
            for ln in tail: print("      | " + ln[:240])

    after = {"commit": run_git(root, ["rev-parse", "HEAD"]), "dirty": run_git(root, ["status", "--porcelain", "--untracked-files=all"]), "snapshot": snapshot_workspace(root, cfg)}
    changed_files = []
    for rel in (cfg.get("snapshotPaths") or []):
        b = before["snapshot"].get(rel, {}); a = after["snapshot"].get(rel, {})
        if b.get("sha256") != a.get("sha256"): changed_files.append({"path": rel, "before": b.get("sha256"), "after": a.get("sha256")})
    gate_reasons = []
    if any_failed: gate_reasons.append("suite_failed")
    if args.tier == "e2e" and any(s.get("required") for s in skipped): gate_reasons.append("required_e2e_skipped")
    pollution = None
    if before["commit"] != after["commit"]:
        pollution = "external_concurrent_write"
        gate_reasons.append("external_concurrent_write")
    elif changed_files:
        pollution = "test_pollution"
        gate_reasons.append("real_data_changed_during_run")
    if not before["commit"]:
        pollution = pollution or "no_git_commit"
    gate = {"ok": len(gate_reasons) == 0, "reasons": gate_reasons}
    ended_at = now_iso()
    summary = {"total": len(results), "passed": sum(1 for r in results if r["status"] == "pass"), "failed": sum(1 for r in results if r["status"] not in ("pass",)), "skipped": len(skipped), "gateOk": gate["ok"]}
    report = {
        "schemaVersion": "1.0", "runner": "scripts/regression_runner.py", "runId": run_id, "tier": args.tier, "label": args.label,
        "startedAt": started_at, "endedAt": ended_at, "durationMs": int((time.time() - t_all) * 1000),
        "configPath": str(cfg_path.relative_to(root)) if str(cfg_path).startswith(str(root)) else str(cfg_path),
        "projectRoot": str(root),
        "source": {"commitBefore": before["commit"], "commitAfter": after["commit"], "dirtyBefore": bool(before["dirty"]), "dirtyAfter": bool(after["dirty"]), "dirtyFilesBefore": before["dirty"].splitlines() if before["dirty"] else [], "dirtyFilesAfter": after["dirty"].splitlines() if after["dirty"] else []},
        "environment": {"isolatedTmpDir": env_tmp, "tmpRoot": root_tmp, "note": "child suites receive isolated TMPDIR; repo real-data snapshot compared before/after"},
        "snapshot": {"before": before["snapshot"], "after": after["snapshot"], "changed": changed_files, "classification": pollution},
        "pulse": pulse_info,
        "suites": {"selected": ordered_ids, "autoDiscoveredSmoke": [s["id"] for s in smoke_suites], "all": [s["id"] for s in all_suites]},
        "results": results, "skipped": skipped, "summary": summary, "gate": gate,
    }
    reports_dir = (root / (args.report_dir or cfg.get("reportsDir") or "reports/regression"))
    reports_dir.mkdir(parents=True, exist_ok=True)
    suffix = ("-" + args.label) if args.label else ""
    run_report = reports_dir / ("%s-%s%s.json" % (run_id, args.tier, suffix))
    latest_report = reports_dir / ("latest-%s%s.json" % (args.tier, suffix))
    text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    run_report.write_text(text, encoding="utf-8"); latest_report.write_text(text, encoding="utf-8")
    shutil.rmtree(env_tmp, ignore_errors=True); shutil.rmtree(root_tmp, ignore_errors=True)

    print("== summary:", json.dumps(summary, ensure_ascii=False))
    if changed_files: print("== real-data changed:", changed_files)
    if pollution: print("== pollution/classification:", pollution)
    print("== report:", run_report.relative_to(root), "and", latest_report.relative_to(root))
    if gate["ok"]:
        print("REGRESSION_OK")
        sys.exit(0)
    print("REGRESSION_FAILED", gate_reasons)
    sys.exit(1)

if __name__ == "__main__":
    main()
