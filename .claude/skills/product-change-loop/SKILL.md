---
name: product-change-loop
description: 本项目所有级别（含 L0）产品/工程改动的强制闭环（新功能、bug 修复、数据修正、数据管道、云函数、页面/UI、SEO/入口、改版、落地、开工、实现、发版）。先方案，再分角色独立评审/红队，N/N 全部返回且无 blocker reject 后实现（major/minor 走 approve_with_changes punch list），测试、Post-review、上传并更新文档。只读问答、方案咨询、代码评审不触发；L0 错别字/纯文案/微样式仍须产品设计 Brief + §0.4、Gate 2 预检与固定审查行，仅可跳过 §0.3 与多角色评审，不保留“按字面小改”豁免。
---

# product-change-loop

**SOP 是唯一事实源：`docs/ops/product-change-sop.md`。** 本 Skill 只负责触发、分级、路由、屏障和产物；不要在这里另写一套 Gate 规则。

## 先分级

L0 仅限：错别字、纯文案、单页微样式、无逻辑小修；**所有级别（含 L0）都必须写产品设计 Brief + feature §0.4**（L0 仅可跳过 §0.3 与多角色评审，不豁免 Brief/§0.4/Gate 2 预检/固定审查）。  
**L0/L1 判定 5 问（任一 Yes 即 L1+，不确定按 L1+）：**

1. 是否改数据/接口/云函数/上传链路？
2. 是否跨页或改交互逻辑？
3. 是否影响用户可见结论/价格/排名/合规？
4. 是否改构建/发布/版本流程？
5. 是否无法在 10 分钟内完成基础自测？

L0 也要做基础回归、数据安全阀、隐私/平台合规检查。级别和理由写入功能文档或评审记录。

## 强制流程

1. 读 SOP；用户给方向先走 `product-design-brief` 写 `docs/product/YYYY-MM-DD-<主题>.md`（模板 `docs/templates/product-brief.md`，五段+验证记录），再写 `docs/features/v<版本>-<主题>.md`（模板 `docs/templates/feature.md`），必填 `## 0.4 产品设计 Brief 与方向对齐`（所有级别，含 L0）与 `## 0.3 产品七问`（L1+，L0 可跳过；规则见 SOP §3.1/§3.2）。
2. 在 `docs/reviews/v<版本>-<主题>.md` 登记 reviewer manifest（角色/agent id/pending）。
3. 并行分派只读评审，互不可见：
   - L0：1 个评审（单评审 + Post-review；仍需 Brief/§0.4/Gate 2 预检/固定审查行）
   - L1：1 个评审
   - L2：2–3 个相关角色 + 1 个红队
   - L3：8 个研究角色 + 2 个红队 + 收敛
   - 使用 `references/review-workflow.md`、`references/reviewer-prompts.md`、`references/review-output.schema.json`
4. **N/N 屏障：所有已登记评审 + convergence 返回，且无 blocker reject，才能实现。** `major/minor` 不阻断：`approve_with_changes` 进入 punch list，在实现/Post-review 关闭。失败/超时重试一次；blocker reject/no_go 进入 REVISE 循环，改方案、登记 round+1；L2 首轮全量，后续只做 delta review（受影响角色），直到 0 blocker + N/N。`reject` 必须带至少一个 blocker + 具体失败场景；无 blocker 的 reject 视为 `approve_with_changes`。
5. 首条回复写明级别与依据；用户未明确授权闭环时，评审后先汇报再开工；已授权闭环则直接执行，但不得跳过评审。
6. 按**评审后的方案范围**实现，覆盖全部 must_change；不做范围外改动；偏离必须重新评审。
7. 测试按 `references/gate-checklists.md`：L1 改动页+入口+空数据/云端晚到+目标 fixture；L2/L3 app.json 全页面+0 console error；`health_check.py`（登录加 --cloud）；node --check/包体；截图不提交。
8. **所有级别（含 L0）必须有独立 Post-review**（L0 可用 1 个 reviewer + Post-review）；不通过不上传。
9. 上传后更新 `docs/ops/release.md`、功能文档状态、ROADMAP（按需 DATA_PIPELINE/ADR）；删除测试截图/临时脚本。
10. Gate 0 预检开发者工具登录；未登录只阻塞测试/上传，报告写“代码完成，未上传（原因）”。
11. “已上传”不等于“已发布”；发布需管理员在公众平台操作。

## 长任务

- >5 分钟本地任务先跑 `scripts/keep-awake.sh`；休眠中断重试/恢复，不停。

## 禁止

- 评审未 N/N 就开工
- 把 blocker reject/no_go 当成本轮终点（必须进入 REVISE 循环）
- 把 major/minor 当作 blocker 阻断（不阻断，走 punch list）
- 实现者自评/自收敛
- 把未返回的评审当通过
- 因工具不可用降级为 L0；应停止上报
- 用页面回归代替数据正确性

## 技能路由前置（2027-01-01 起）

- 所有级别（含 L0）改动必须先有 `product-lead` 的路由结论，并写入 feature 文档 `## 0.1 技能路由`（主导技能 + 本次启用技能）和 `## 0.2 技能证据`（L0 可简化但必须保留）；没有路由不得进入评审/实现。
- UI 改动必须路由 `role-ui-designer` + `ui-design-system`，并产出 `reports/ui-qa/v<major.minor>.json`（390/320、截图、rect、对比度、golden run/waiver、Post-review pass）；设计评审用 UI 设计师角色，不用 general-purpose 顶替。
- 订阅/推送/小微/落地页/增长实验按路径路由对应技能；上传前 `scripts/release.sh` 会跑 `node scripts/check_skill_evidence.js <version>`，缺证据不能上传。quick 回归含 `skill-evidence-contract`。

- **产品七问**：L1+ feature 必须填 `## 0.3 产品七问`；所有级别（含 L0）必须填 `## 0.4 产品设计 Brief 与方向对齐` 并写版本匹配 Brief；Gate 2 前运行 `node scripts/check_product_gates.js <version>` 生成 `reports/product-gates/v<version>.txt` 并记录；`release.sh` 上传前与 quick `product-gates-contract` 强制。本地 skill `.claude/skills/product-gates/SKILL.md`、`.claude/skills/product-design-brief/SKILL.md`。
- **禁止访谈依赖**：不安排用户访谈/问卷/联系用户，也不要求用户提供研究样本；review 必须写 `产品设计 Brief：`、`Gate 2 预检：... PRODUCT_GATES_OK`、`方向对齐审查：`、`非访谈验证审查：`（规则见 SOP §3.2）。
