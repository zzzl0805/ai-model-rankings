# 项目文档

> 这是本项目的**唯一权威文档源**。根目录和 `miniprogram/` 下的旧文档已过时，仅作历史参考。

## 怎么用这套文档

**给人看**：按下面的目录找你要的内容。
**给 AI 看**：从 `CLAUDE.md` 进入 → 按任务读本文档索引里对应的一篇 → 再读功能文档。

## 目录

| 文档 | 内容 | 什么时候读 |
|------|------|-----------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 系统架构、数据流、云资源 | 了解全局 / 改架构前 |
| [DATA_PIPELINE.md](./DATA_PIPELINE.md) | 数据源、映射、已知坑 | 改抓取 / 数据出问题时 |
| [DECISIONS.md](./DECISIONS.md) | 关键技术决策与理由（ADR）| 想推翻某个设计前 |
| [ROADMAP.md](./ROADMAP.md) | 路线图、当前进度 | 规划下一步 / 接上下文 |
| [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) | 常见故障排查 | 线上出问题时 |
| [ops/product-change-sop.md](./ops/product-change-sop.md) | 产品改动分级、评审门禁、测试与闭环 | 所有 L1+ 需求 |
| [goals/README.md](./goals/README.md) + [goals/registry.json](./goals/registry.json) | 目标/能力/需求注册表与追溯规则（唯一事实源） | 新需求/评审/复盘 |
| [testing/README.md](./testing/README.md) | 四层测试、脉冲矩阵、一键回归、L2 基线 | 改代码/上线前 |
| [ops/release.md](./ops/release.md) | 发布流程、检查清单 | 要发版时 |
| [features/](./features/) | 每个需求/功能的详细文档 | 做具体功能时 |
| [research/](./research/) | 用户研究、desk research、模拟访谈 | 做 v2.0 内容/视角时 |
| [templates/feature.md](./templates/feature.md) | 功能文档模板 | 写新需求文档时 |
| [templates/review.md](./templates/review.md) | 独立评审/Post-review 模板 | 评审时 |

## 功能文档列表

| 文档 | 状态 | 说明 |
|------|------|------|
| [v1.1-growth.md](./features/v1.1-growth.md) | 📝 规划中 | 增长版：国产视角、结论卡、收藏、场景化 |
| [v2.0-frontier-prd.md](./features/v2.0-frontier-prd.md) | 📝 规划中 | v2.0 前沿 tab、三视角、4-tab IA |
| [v2.0-implementation-blueprint.md](./features/v2.0-implementation-blueprint.md) | 🚧 开发中 | 页面/数据模型/内容管道/测试门禁 |
| [v2.0-content-list.md](./features/v2.0-content-list.md) | 📝 规划中 | 首发 15+15 内容清单与 HOLD 规则 |
| [v2.0-validation-sprint.md](./features/v2.0-validation-sprint.md) | ✅ 完成 | 6 人模拟访谈 + 卡片分类 + 证据缺口 |
| [v2.0.1-lens-content.md](./features/v2.0.1-lens-content.md) | 🔎 评审中 | Round 1 no_go；约束更新后待修订 |
| [v2.0.1a-lens-content.md](./features/v2.0.1a-lens-content.md) | ⏸ 搁置 | 旧约束下的缩范围；已由 v2.0.1b 取代 |
| [v2.0.1b-lens-content.md](./features/v2.0.1b-lens-content.md) | ❌ Round 2 no_go | 15+15/4 预设/4–5 人日被四路 reject；已被 v2.0.1c 取代 |
| [v2.0.1c-lens-content.md](./features/v2.0.1c-lens-content.md) | ❌ Round 3 no_go | 2 reject + 2 approve_with_changes；已被 v2.0.1d 取代 |
| [v2.0.1d-lens-content.md](./features/v2.0.1d-lens-content.md) | ❌ Round 4 no_go | 2 reject + 2 approve_with_changes；已被 v2.0.1e 取代 |
| [v2.0.1e-lens-content.md](./features/v2.0.1e-lens-content.md) | ❌ Post-review fail | 体验版技术验证；内容价值 review 未通过；未提审 |
| [v2.1-frontier-content-standard.md](./features/v2.1-frontier-content-standard.md) | 📝 草案 | 前沿内容标准重做：四道硬门槛/三视角单位/周配比/负面清单/首批选题 |
| [v2.1-first-slate.md](./features/v2.1-first-slate.md) | 📦 已上传体验版 | 2026-12-17 最新 5 条：GPT-6.3/Skydive/Gemini Live Duplex/DeepSeek V4.1 Flash 1214/Claude Duet；v2.1.7 |
| [v2.0-evidence-pack.md](./features/v2.0-evidence-pack.md) | ✅ 完成 | GHSA/vLLM/llama/MCP/12-14 fixture 证据落仓 |
| [v2.0-content-sources.md](./features/v2.0-content-sources.md) | ✅ 完成 | 15+15 逐条 12-14 快照路径/来源等级 |
| [v2.0-review-constraints.md](./ops/v2.0-review-constraints.md) | ✅ 生效 | 2026-12-14 评审约束更新：旧 Orca/app 结论过时；仓库事实允许 |

## 研究文档

| 文档 | 状态 | 说明 |
|------|------|------|
| [v2.0-audience-concerns.md](./research/v2.0-audience-concerns.md) | ✅ 完成 | 三类人群关注点 desk research + 证据审计 |
| [v2.0-30-interviews.md](./research/v2.0-30-interviews.md) | ✅ 完成 | 30 个大数据证据锚定的模拟访谈包（synthetic） |

## 写作规则

1. **一个功能一份文档**，文件名 `v<版本>-<主题>.md`
2. 用 `templates/feature.md` 的固定结构
3. 文档里引用代码用 `路径:行号` 格式，方便跳转
4. 状态统一为：`📝 规划中` / `🔎 评审中` / `🚧 开发中` / `📦 已上传（体验版）` / `🕓 审核中` / `✅ 已发布` / `❌ 已否决` / `⏸ 搁置`；`已上线`只用于已发布
5. 需求变更时**在原文档追加"变更记录"**，不要另开新文档

## 旧文档说明

以下文档已过时，内容已并入 `docs/`：

- `PROJECT_DOC.md`（根目录）→ 并入 ARCHITECTURE + DATA_PIPELINE
- `miniprogram/PROJECT_DOC.md`、`PRD.md`、`TECH_PLAN.md`、`OPTIMIZATION_PLAN.md`、`PRICING_STRATEGY.md` → 历史参考

⚠️ 已知错误：旧文档称"详情页已预留 onShareAppMessage"，实际当时完全没有分享功能（2026-11 才补上）。
