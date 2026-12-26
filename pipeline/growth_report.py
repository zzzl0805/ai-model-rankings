#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.5 白盒报告：把输入、评分依据、动作队列与目标进度写成可读报告。"""
import argparse, json, os
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(p, d=None):
    try: return json.load(open(p, encoding="utf-8"))
    except Exception: return d


def build(search_daily, actions_doc, signals_doc, proposal_doc=None):
    entries = (search_daily or {}).get("entries") or []
    ordered = sorted(entries, key=lambda x: x.get("date") or "")
    latest = ordered[-1] if ordered else None
    with_uv = [e for e in ordered if isinstance(e.get("uv"), (int, float))]
    latest_data = with_uv[-1] if with_uv else latest
    acts = (actions_doc or {}).get("actions") or []
    sig = signals_doc or {}
    by_action = {}
    for a in acts:
        by_action[a.get("action")] = by_action.get(a.get("action"), 0) + 1
    top = acts[:8]
    report = {
        "generatedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "goal": {"northStar": "微信搜一搜自然搜索 UV", "stages": ["0→100 UV", "100→500 UV", "500+ UV 广告收入"]},
        "metrics": {
            "date": latest_data.get("date") if latest_data else None,
            "dataDate": latest_data.get("date") if latest_data else None,
            "searchDate": latest.get("date") if latest else None,
            "uv": latest_data.get("uv") if latest_data else None,
            "opens": latest_data.get("opens") if latest_data else None,
            "cumulativeUsers": latest_data.get("cumulativeUsers") if latest_data else None,
            "newUsers": latest_data.get("newUsers") if latest_data else None,
            "searchStatus": latest.get("status") if latest else "no_data",
            "indexedPages": latest.get("indexedPages") if latest else None,
        },
        "inputs": {
            "signalsObservedAt": sig.get("observedAt"),
            "sources": sig.get("sources") or [],
            "sourceErrors": sig.get("sourceErrors") or [],
            "candidates": len(sig.get("candidates") or []),
            "observing": len(sig.get("observing") or []),
            "searchQueries": len((latest or {}).get("queries") or []),
        },
        "warnings": (actions_doc or {}).get("warnings") or [],
        "scoring": "搜一搜需求分（曝光档位 0/20/40/60/80/100，CTR≥8% +10 / <2% -10；无数据 0）+ 外部热度分（候选分 0-100），两路都有等权平均；动作加分 create_page +20 / rewrite_title +10；priority 0-100。",
        "actions": {"total": len(acts), "byAction": by_action, "top": top},
    }
    lines = []
    lines.append("# 增长飞轮日报（白盒）")
    lines.append("")
    lines.append("生成时间：%s" % report["generatedAt"])
    m = report["metrics"]
    lines.append("")
    lines.append("## 目标进度")
    lines.append("- 北极星：微信搜一搜自然搜索 UV（不靠主动推广）")
    lines.append("- 目标：0 → 100 UV → 500 UV → 广告收入")
    lines.append("- 最新数据（%s）：访问人数 UV **%s**，打开次数 %s，累计用户 %s，新增 %s" % (m["date"], m["uv"], m["opens"], m["cumulativeUsers"], m["newUsers"]))
    lines.append("- 搜一搜搜索词数据：%s；收录页数：%s" % (m["searchStatus"], m["indexedPages"]))
    if report.get("warnings"):
        lines.append("- ⚠️ 数据告警：%s" % ", ".join(report["warnings"]))
    lines.append("")
    lines.append("## 输入状态")
    lines.append("- 外部/国内信号时间：%s" % report["inputs"]["signalsObservedAt"])
    lines.append("- 来源：%s" % ", ".join(report["inputs"]["sources"]))
    lines.append("- 候选 %d 个；observing %d 个；搜一搜查询 %d 条" % (report["inputs"]["candidates"], report["inputs"]["observing"], report["inputs"]["searchQueries"]))
    if report["inputs"]["sourceErrors"]:
        lines.append("- 源错误：%s" % json.dumps(report["inputs"]["sourceErrors"], ensure_ascii=False)[:300])
    else:
        lines.append("- 源错误：无")
    lines.append("")
    lines.append("## 评分规则（可解释）")
    lines.append(report["scoring"])
    lines.append("")
    lines.append("## 今日动作（共 %d 条：%s）" % (len(acts), ", ".join("%s=%d" % (k, v) for k, v in by_action.items()) or "无"))
    for a in top:
        sc = a.get("score") or {}
        lines.append("- **[%d] %s** → `%s`（%s，自动=%s） 搜一搜 %s / 外部 %s" % (
            a.get("priority", 0), a.get("query"), a.get("action"), a.get("reason"), a.get("autoApplicable"),
            sc.get("searchDemand"), sc.get("externalDemand")))
        for w in a.get("why") or []:
            lines.append("  - %s" % w)
    if not top:
        lines.append("- 无动作（等待搜一搜搜索词数据或新热词信号）")
    lines.append("")
    prop = proposal_doc if isinstance(proposal_doc, dict) and proposal_doc.get("status") == "ok" and proposal_doc.get("internalOnly") is True and proposal_doc.get("displayTextAllowed") is False else None
    if prop:
        lines.append("")
        lines.append("## LLM 策略建议（只读，不自动执行）")
        lines.append("- AI 生成 · 只读参考 · 非执行指令 · 不可直接上屏 · proposalId `%s`" % str(prop.get("proposalId") or ""))
        lines.append("- 摘要：%s" % str(prop.get("summaryZh") or "").replace("<", "&lt;").replace(">", "&gt;").replace("|", "\\|"))
        for t in (prop.get("themes") or [])[:10]:
            lines.append("- 主题：%s（%s）" % (str(t.get("name") or "").replace("<", "&lt;").replace(">", "&gt;"), str(t.get("intent") or "")))
    lines.append("")
    lines.append("## 说明")
    lines.append("- 候选邮件默认不发（全自动监测）；只有系统异常才告警。")
    lines.append("- 自动动作：已有页面标题/描述由 trendScan 写 landing_overrides；补页/改标题由 workflow 自动提交 main，仍需随版本发布/平台审核。")
    return report, "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--search-daily", default=os.path.join(ROOT, "pipeline/growth/search-daily.json"))
    ap.add_argument("--actions", default=os.path.join(ROOT, "pipeline/growth/actions.json"))
    ap.add_argument("--signals", default="")
    ap.add_argument("--out-md", default="")
    ap.add_argument("--out-json", default="")
    args = ap.parse_args()
    rep, md = build(load(args.search_daily, {}), load(args.actions, {}), load(args.signals, {}) if args.signals else {}, load(os.path.join(ROOT, "pipeline", "growth", "strategy-proposal.json"), {}))
    if args.out_md:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_md)), exist_ok=True)
        open(args.out_md, "w", encoding="utf-8").write(md)
    if args.out_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_json)), exist_ok=True)
        json.dump(rep, open(args.out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps({"uv": rep["metrics"]["uv"], "searchStatus": rep["metrics"]["searchStatus"], "actions": len((rep["actions"] or {}).get("top") or [])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
