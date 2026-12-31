# 目标化测试体系与一键回归

> 配置唯一事实源：`testing/regression.config.json`；目标/能力注册表：`docs/goals/registry.json`。
> 规则：**测试证明「目标指标变好且没退化」，不只是「单测全绿」**。L1 保代码正确，L2 保目标价值，两者并存、有意重复。
> 诚实边界：测试只能证明写进断言的场景没有回归，不能证明没有未知 bug；需求变更先改断言再改实现。

## 1. 四层测试

| 层 | 目的 | 何时跑 | 本仓库落点 |
|---|---|---|---|
| **L1 模块/单元/契约** | 代码正确、契约不破 | 每次改动（quick/full） | `scripts/check_frontier_auto.py`、`check_frontier_gate.js`、`check_frontier_revision.js`、`check_radar_sync.js`、`check_growth_plan.py`、`check_policy_loop.py`、`check_trend_signals.py`、`check_trend_logic.js`、`check_llm_strategy.py`、`tests/l1/test_regression_contract.py` |
| **L2 目标级 golden 评测** | 对目标指标和人工基线设阈值；改核心逻辑必跑 | 版本迭代 / 改 frontier 核心逻辑（full 或 pulse 强制） | `tests/evals/eval_frontier_auto.py` + `tests/golden/frontier_auto_golden.json` + `testing/baselines/frontier_auto_baseline.json` |
| **UI 视觉契约/运行时 golden** | tokens/对比度/零旧色/控件边界/图标/包体（L1）+ Superdesign sd 契约/hero 对照/44px/320/class coverage（L1）+ computed style/scrollWidth/CTA 唯一（L2） | UI 改动 quick 跑 `visual-tokens` + `quiet-ui`/`superdesign-ui`；发版前跑 `visual-golden`（e2e required，不加入 pulse） | `scripts/lib/visual-tokens.js` + `scripts/check_visual_tokens.js` + `scripts/check_superdesign_ui.js` + `scripts/visual_style_golden.js` + `testing/baselines/visual_style_baseline.json` |
| **L3 变更回归门** | 改什么必跑什么（pulse matrix）+ 基线 delta，不达标阻断 | 所有带 `--changed-since` 的回归 | `testing/regression.config.json.pulse` + `scripts/regression_runner.py` |
| **L4 上线后目标复盘** | 用真实指标判断保留/降级/下线 | 上线前 e2e + 上线后定期 | `scripts/goal_review.py` + `reports/goals/latest.json` + `docs/goals/reviews/` |

**UI 验收约定（2026-12-26 起）**：截图不是验收方式；L1 视觉令牌契约（毫秒级）+ L2 运行时计算样式 golden（一次 JSON 基线；环境失败非零退出不记 skip）+ 发版前一次 `check_pages` 82 页 sweep。截图只用于方向确认/异常排查，写 `/tmp/` 不入库、不逐页读取；DevTools/automator 串行不并发。详见 `docs/ops/product-change-sop.md` Gate 4。

**goal_smoke（独立于四层）**：`tests/smoke/test_goal_smoke.py` 自动发现；只断言外部结果（已发布 seed/approved、增长输入、榜单数据），不读过内部实现；防「模块全绿但偏离目标」。新功能必须自带测试，影响核心目标的改动必须补 goal_smoke 断言。

## 2. 脉冲矩阵（改什么 → 必跑什么）

| 规则 | 触发文件（glob） | 必跑 suites |
|---|---|---|
| `frontier` | `pipeline/frontier_auto.py`、`frontier.approved.json`、`frontier_auto_state.json`、`frontier_candidates.json`、`miniprogram/data/frontier.js`、`pipeline/fixtures/v2.7/**`、`pipeline/fixtures/v2.11/**`、`pipeline/fetch_trend_signals.py`、`scripts/check_frontier*`、`scripts/check_frontier_multisource.py`、`miniprogram/utils/frontier-*`、`syncRankings/**`、`frontier-*.yml`、`tests/evals/eval_frontier_auto.py`、`tests/golden/**`、`tests/baselines/frontier_multisource_baseline.json`、`tests/smoke/**` | `frontier-auto-unit`、`frontier-multisource`、`frontier-gate-negative`、`frontier-revision`、`frontier-golden`、`deploy-consistency`、`smoke` |
| `growth` | `pipeline/growth/**`、`growth_*.py`、`apply_growth_plan.py`、`landing-pages*.json`、`check_growth_plan.py`、`check_policy_loop.py` | `growth-plan`、`policy-loop`、`smoke` |
| `trend` | `pipeline/fetch_trend_signals.py`、`pipeline/fixtures/v2.4.0/**`、`trendScan/**`、`check_trend_*`、`trend-signals.yml` | `trend-signals`、`trend-logic`、`growth-plan`、`smoke` |
| `llm` | `pipeline/llm_*.py`、`llm_rules.json`、`strategy_input.py`、`check_llm_strategy.py`、`llm-strategy.yml` | `llm-strategy` |
| `data-sync` | `update-data.yml`、`update.sh`、`merge-radar.js`、`syncRankings/**`、`getRankings/**`、`health_check.py`、`rankings.js` | `radar-sync`、`frontier-revision`、`deploy-consistency`、`smoke` |
| `meta` | `docs/goals/**`、`testing/**`、`tests/**`、`scripts/regression_runner.py`、`check_deploy_consistency.py`、`goal_review.py` | `regression-contract`、`smoke`、`deploy-consistency` |

规则：pulse 命中的 suite 会被强制加入本次运行（即使档位原本不包含）；命中不存在的 suite 配置错误退出 2；**不得静默 SKIP**。

## 3. 一键回归

```bash
# 日常（smoke + 快速 L1 + 部署一致性，目标 <30s）
python3 scripts/regression_runner.py --tier quick

# 版本迭代（quick + L2 golden + 完整 L1）
python3 scripts/regression_runner.py --tier full

# 上线前（full + L4 目标复盘 + 云端 health_check）
python3 scripts/regression_runner.py --tier e2e

# 带脉冲矩阵（推荐：改了什么必须跑什么）
python3 scripts/regression_runner.py --tier quick --changed-since HEAD~1
python3 scripts/regression_runner.py --tier full --changed-since HEAD~1

# 查看套件/多项目配置
python3 scripts/regression_runner.py --list
python3 scripts/regression_runner.py --config testing/regression.config.json --tier quick --label baseline
```

- **通用 runner 与业务无关**：只读配置、自动发现 `tests/smoke/test_*.py`、执行命令、汇总报告；业务知识都在 `testing/regression.config.json` 与测试文件元数据（`# goal_ids / capability_ids / triggers / baseline / threshold / report`）。
- **自动发现 smoke**：按 `config.smoke.dir` + `pattern` 扫描；缺元数据/缺 smoke 会由 L1 `regression-contract` 检查阻断。
- **报告落盘**：`reports/regression/<runId>-<tier>.json` + `reports/regression/latest-<tier>.json`；含 source commit/dirty、snapshot before/after、pulse 触发、每个 suite 的 goal/capability/triggers/baseline/threshold/report、stdout/stderr 尾部、退出码。
- **环境隔离与数据快照**：每个 suite 在独立 `TMPDIR` 的子进程运行；runner 对 `snapshotPaths`（frontier approved/seed/state、growth/search-daily、rankings.js、progress.json）做跑前/跑后 sha256 对比：
  - commit 变化 → `external_concurrent_write`（阻断）
  - 真实文件被改动 → `test_pollution`（阻断）
- **部署位/源码一致**：`deploy-consistency` 校验 `frontier.approved.json ↔ miniprogram/data/frontier.js` 的 contentHash/revision；e2e `health_check.py --cloud` 校验 data 分支/tag/jsDelivr/云端 pointer；报告记录 commit/dirty，防「测的是旧版本」。
- **退出码**：0 通过 / 1 门禁失败（suite fail/timeout/污染/外部并发写/e2e required 被跳过） / 2 配置错误。
- **SKIP 显式**：报告 `skipped` 列出全部未运行 suite 与原因；e2e 任何 required 跳过直接失败。

## 4. L2 基线（首个竖切：前沿官方源自动发布 G-002）

- 数据集：`tests/golden/frontier_auto_golden.json`（人工标注 21 个正负分类用例 + 期望 selection/investor/products）
- 人工基线：`testing/baselines/frontier_auto_baseline.json`
- 评测：`python3 tests/evals/eval_frontier_auto.py --report reports/regression/frontier_auto_eval.json`
- 阈值（当前基线全过）：
  `classificationF1=1.0`、`modelExtractionExact=1.0`、`selectionExactMatch=1.0`、`slotInvariants=1.0`、`localizationCoverage=1.0`、`provenanceCoverage=1.0`、`investorSignalCoverage=1.0`、`productRangeValid=1.0`、`forbiddenVisibleCount=0`、`maxSelectedAgeDays=4 (≤7)`
- 每次改动输出 current / baseline / delta / threshold / pass，落盘 JSON；不联网、不调用 LLM（走中文模板兜底路径）。

## 5. 负向与边界

- 必须拒绝的必须拒绝：program/course/Academy/Voyager、Safety/Policy/customer story、pricing update、非官方 URL、旧日期 lastmod 伪日期、缺 payloadHash/缺披露/可见 GPT/可见“自动监测”/prod_auto 无快照等负向 fixture 均由 `frontier-gate-negative` / `frontier-auto-unit` 覆盖。
- 无证据、过期、草稿、无权限不得算正确：L2 `forbiddenVisibleCount=0`/`provenanceCoverage=1.0`；L4 缺失指标显式 `evidence_gap`，不伪造 0。
- 越权/泄露=0：云端函数无 openid 时 dispatch 拒绝客户端调用；不打印/提交 secrets；报告不含 openid/邮箱。

## 6. 当前缺口与下一步

1. L4 真实指标（搜一搜搜索词/曝光、云端订阅数、点击回访）需后台快照/云函数聚合后回填；当前 `goal_review.py` 对 G-004 标 `evidence_gap`。
2. 历史功能 R-003..R-008 尚未全部补 L2 golden；当前竖切只做了 R-001/R-002（前沿自动发布）。
3. 订阅 dispatch 需要独立仿真套件（邮件/微信通道失败/重试/跨日不重复）。
4. `health_check.py --cloud` 需要开发者工具登录；未登录时 e2e 会显式失败，不是静默跳过。
