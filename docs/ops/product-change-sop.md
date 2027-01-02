# 产品改动 SOP（L1+ 强制）

> 版本：1.4（2027-01-02，按用户指令固化“方向→产品设计 Brief”默认流程：所有级别含 L0 强制 Brief+§0.4；不安排用户访谈/问卷/联系用户；Gate 2 前预检产物 + 评审固定两问；无 L0 设计豁免；规则见 §3.2）
> 版本：1.3（2026-12-26，按用户指令新增 UI 验收策略：tokens 契约 + 运行时计算样式 golden；截图不作为验收、不逐页读图；**发版前**一次全页 sweep，日常不重复；DevTools/automator 串行不并发。变更经用户明确要求“固定流程相关的也要优化”授权，记录见 registry D-011）
> 版本：1.2（2026-12-14，按 Round 4 评审修订：blocker-only gate、红队具体失败场景、方案/实现分离、L2 一轮+delta、用户豁免）
> 适用范围：本项目所有 L1 及以上的产品、功能、页面、数据、UI 改动
> 执行入口：`.claude/skills/product-change-loop/SKILL.md`
> 目的：避免“没想清楚就开工”“评审没回来就动手”“自己实现自己验收”
> **本文件是唯一事实源；Skill 只负责触发、分级、路由和屏障，不重复定义规则。**


## 0. 目标对齐与测试门禁（2026-12-22 起，强制）

- **无目标无验收不开发**：Gate 1 方案必须包含 `docs/templates/feature.md` 的「0. 目标对齐」节；未填 Goal ID（`docs/goals/registry.json`）、Capability ID、预期指标、验收测试/基线、不做什么、上线后复盘条件的，Gate 2 直接 reject。
- **能力先于功能**：需求必须挂到 registry 的 capability；新能力先补 owner/输入输出契约/成熟度缺口/验收/阶段门。纯技术重构同样要挂能力与验证。
- **改什么必跑什么（L3 脉冲矩阵）**：改动前看 `testing/regression.config.json.pulse`；提交/评审必须附 `python3 scripts/regression_runner.py --tier quick --changed-since <ref>`（或 full/e2e）报告路径；命中的 suite 不得跳过，SKIP 必须显式记录，测试污染或外部并发写触发阻断。
- **新功能必须自带测试**：至少 L1；影响目标指标/核心数据/模型/prompt 的改动必须补 L2 golden（golden 数据集 + 人工基线 + 阈值，先改断言再改实现）与 goal_smoke（外部结果断言）。Gate 4 用 `quick/full/e2e` 一键回归 + 目标级报告作为证据，不只看单测全绿。
- **DoD 代替时间表**：阶段门不达标不进入下一阶段、不加新范围；上线后按 L4 目标复盘决定保留/降级/下线（`scripts/goal_review.py`）。
- 详见 `docs/testing/README.md`、`docs/goals/README.md`、`testing/regression.config.json`。

## 1. 分级

| 级别 | 典型场景 | 必须做什么 | 可以跳过什么 |
|---|---|---|---|
| L0 | 错别字、纯文案、单页样式微调、无逻辑的小修 | 直接改 + 基础自测；**仍须产品设计 Brief + feature §0.4 + Gate 2 预检 + 固定审查行** | §0.3 产品七问、多角色独立评审（Brief/§0.4/预检/Post-review 不豁免） |
| L1 | 单页、≤3 文件、无数据语义变化的小功能/交互 | 一页方案 + 1 个独立评审 + 目标回归 + 独立 Post-review + 上传 | 多角色 panel |
| L2 | 新页面/新路由、数据字段或派生指标、用户可见数字、SEO 标题/入口结构、云函数、数据管道 | 方案 + 2–3 个角色独立评审 + 红队 + 实现 + 全量测试 + 独立 Post-review + 上传 | 8 角色全量调研 |
| L3 | 产品定位、商业模式、数据模型、重大改版 | 8 个研究角色 + 2 个独立红队 + 最终可行性 + 分阶段实现 + Post-review | 无 |

**L0/L1 判定 5 问（任一 Yes 即 L1+，不确定按 L1+）：**

1. 是否改数据/接口/云函数/上传链路？
2. 是否跨页或改交互逻辑？
3. 是否影响用户可见结论/价格/排名/合规？
4. 是否改构建/发布/版本流程？
5. 是否无法在 10 分钟内完成基础自测？

**L0/L1/L2 硬边界：**

- 触达 `app.json`、新页面/新路由、数据字段/派生指标、用户可见数字、SEO 标题/入口结构、云函数 → **至少 L2**
- 数据口径/公式改动不得判 L0/L1
- L0 限纯展示/文案、≤2 文件/≤30 行；L1 限单页、≤3 文件、无数据语义变化，且写一页方案；**所有级别（含 L0）必须写产品设计 Brief + feature §0.4**，不存在跳过产品设计的 L0 路径

L0 也不得绕过数据安全阀、隐私、平台合规和基础回归。每个需求首条回复必须写明级别和依据。

**Gate 2 判定（v1.2）**：只有 `blocker` 级的 reject 才阻断；`major/minor` 走 `approve_with_changes` + punch list，不阻断 go。`reject` 必须带至少一个 blocker 和具体失败场景；无 blocker 的 reject 视为 `approve_with_changes`。`approve_with_changes` 在无 blocker reject 时即可进入实现，must_change 必须在 Post-review/上传前关闭。

## 2. 角色矩阵

按改动类型选最小集，不是每次全上：

- 数据管道：数据/内容 + 工程/UX + 合规
- UI：工程/UX + 产品/IA
- SEO/入口：微信生态/SEO + 内容 + 合规
- L3：8 研究角色 + 2 个不同 brief 的红队 + 可行性 + 收敛

每轮设时间盒，最多 2 轮；超时升级给用户。

| 角色 | 负责 |
|---|---|
| 市场/行业 | 需求规模、趋势、结构性逆风 |
| 用户/JTBD | 目标用户、任务、痛点、替代方案、付费意愿 |
| 竞争情报 | 直接/间接竞品、定位、流量、变现、空位 |
| 微信生态/SEO | 搜一搜、小程序收录、入口、分享、广告 |
| 数据/内容 | 数据来源、字段、维护成本、fixture |
| 合规/平台 | 类目、审核、隐私、广告、第三方推荐 |
| 工程/UX | 数据加载、页面、性能、包体、回归 |
| 产品/IA | 定位、MVP、信息架构、取舍、指标 |
| 红队 | 独立反驳，不是附和；必须给 verdict |

## 3. 阶段与门禁

### Gate 0：Intake

- 写清：需求、目标、非目标、用户、风险、级别、理由
- 明确这是“功能/增长/数据/合规/UI”哪类
- 清单见 `references/gate-checklists.md`
- 若已知违反平台规则或隐私，直接停止

### Gate 1：方案

- 在 `docs/features/` 写/更新方案，使用 `docs/templates/feature.md`
- 方案必须包含：范围、不做、数据、页面/交互、风险、验收、指标
- 没有方案不进入评审（所有级别含 L0 都必须有产品设计 Brief + §0.4；L0 可简化方案长度，但不豁免 Brief/§0.4）

### Gate 2：独立评审

- **必须使用独立 agent/角色**，不能由实现者自评
- L0：1 个评审（单评审 + Post-review；仍需 Brief/§0.4/Gate 2 预检/固定审查行）
- L1：1 个评审
- L2：2–3 个相关角色 + 1 个红队
- L3：8 个研究角色 + 2 个红队 + 1 个收敛
- **Gate 2 前预检**：运行 `node scripts/check_product_gates.js <version>`（通过时生成 `reports/product-gates/v<version>.txt`，含版本/Brief/feature 路径/ISO CheckedAt），把实际输出 `PRODUCT_GATES_OK ...` 与产物路径记入 feature §0.2 与 review 的 `Gate 2 预检：` 行；Brief/§0.4 必须先于实现产出，不得补填
- 先在 `docs/reviews/v<版本>-<主题>.md` 登记 reviewer manifest（角色/agent id/pending）
- 并行分派只读评审，互不可见；用 `review-output.schema.json`
- 评审输出：`approve` / `approve_with_changes` / `reject`、带 id 和 severity 的 must_change、证据、blocking_risks、stop_conditions
- **N/N 屏障：`N_received == N_registered` 才能进 Build；失败/超时视为未返回，重试一次后停止。**
- **任一 blocker reject 或未 N/N，不得写实现代码。** `major/minor` 不阻断：进入 `approve_with_changes` 的 punch list，在实现/Post-review 关闭。
- **reject 的硬条件**：必须至少有一个 `blocker`（用户可见事实错误、数据/资金/合规风险、旧数据覆盖、隐私/平台一票否决）+ 具体失败场景（什么输入/路径→什么后果）。没有 blocker 的 reject 视为 `approve_with_changes`。
- 收敛 agent 不得由实现者担任；L2/L3 的产品负责人=用户，收敛必须输出 `go/no_go`、冲突裁决、合并 must_change；**go = 0 个 blocker + N/N**，不是 0 个 must_change。
- 任一红队 blocker 未解决即 No-Go，不得被平均掉；L3 或范围/数据模型变更需用户显式批准。
- **方案评审边界**：Gate 2 只审范围、数据模型、来源等级、验收、合规、风险；fixture 脚本兼容、admin 合并、hash 内部实现、旧客户端兼容等实现级细节，列入 Gate 3/4/5 的验证项，不在 Gate 2 逐行卡死（除非直接影响数据/合规/用户结论）。
- 工具与模板：`references/review-workflow.md`（manifest/N/N）、`references/review-output.schema.json`（评审输出）、`references/reviewer-prompts.md`（独立评审/红队 prompt）、`references/gate-checklists.md`（Gate 0/4/5/6 清单）。
- `blocker reject`/`no_go`：**进入 REVISE 循环**，不是终点。按 blocker must_change 修改方案，登记下一轮（round+1）；**L2 首轮全量，后续只做 delta review（受影响角色）**，除非范围/数据模型/合规变化才全量重审。
- `approve_with_changes`：**无 blocker 时默认 go**；按评审后的方案范围实现，覆盖全部 must_change；不做范围外改动；偏离必须说明并重新评审。major/minor 可在 Post-review 前关闭。
- **no_go 循环**：每轮记录 round/verdict/blocker must_change/方案变更；只有 blocker reject 触发 REVISE；禁止把 no_go 当“本轮结束”或“等用户决定”。详见 `docs/ops/review-loop.md`。
- `approve` 且 must_change 为空：按评审通过的方案范围实现，不是“什么都不做”。

### Gate 2.5：用户确认（按授权）

- 用户没有明确说“按这个做/闭环”时：先汇报评审结论、must_change、风险，得到确认再开工。
- 用户已经明确授权闭环时：记录评审结论后直接进入实现；不得跳过评审。
- `blocker reject`/`no_go` 不进入确认，进入 REVISE 循环；不得直接停止。无 blocker 的 `approve_with_changes` 直接进入实现，按 punch list 关闭。

### Gate 3：实现

- 长任务（Workflow/subagent/automator/构建 >5 分钟）启动前执行 `scripts/keep-awake.sh`；休眠中断按失败重试/恢复，不算 no_go、不算本轮结束。详见 `docs/ops/long-running-tasks.md`。

- 按评审后的方案范围实现，覆盖全部 must_change
- 不做范围外改动，不“顺手加”功能
- Gate 2 后冻结方案版本/日期；页面/路由/数据字段/指标/SEO 标题/验收标准任一变化，先做 delta review 再实现
- 数据/文案/入口变化必须同步文档

### Gate 4：测试

- L1：改动页 + 所有入口 + 空数据/云端晚到 + 目标 fixture
- L2/L3 发版前：app.json 全页面 sweep（`check_pages`）+ 0 console error；日常迭代不重复全页 sweep，发版前执行一次（日常 UI 改动见下方视觉契约/golden）
- 数据类：fixture/断言 + before/after 样例；不得用页面回归代替数据正确性
- `python3 scripts/health_check.py`；已登录加 `--cloud`，核对数据日期/tag/云端指针
- 上传前 `node --check`/静态检查/包体；页面清单从 app.json 动态生成
- **UI/视觉改动的验收策略（2026-12-26 v2.10 起）**：验收靠契约与计算样式，不靠人眼逐页看截图——
  - L1 必跑（毫秒级）：`node scripts/check_visual_tokens.js --self-test`（tokens 单源/对比度/零旧色零裸色 WXSS+WXML+UI JS/控件 ≥3:1/图标像素/包体）+ `check_quiet_ui`/`check_frontier_ui`；
  - L2 运行时 golden（e2e required，非 quick/pulse）：`node scripts/visual_style_golden.js` 校验核心+共享页 computed style、真实 scrollWidth 溢出、每页实底主 CTA ≤1；JSON 基线 `testing/baselines/visual_style_baseline.json`；DevTools 环境失败必须非零退出，**不得 skip/假绿**；
  - `check_pages` 78 页 sweep 只在发版前跑一次，不作为每次改动的前置；DevTools/automator 串行使用，不并发启动多个实例/子 agent；
  - 截图只用于方向确认或异常排查，**不作为验收方式、不逐页读取、不提交仓库**（写 `/tmp/`，结束删除）；需要视觉回归时只对改动页做带容差/遮罩的 screenshot diff，不逐页人工看图；320/414 窄屏以静态 `@media`/宽度契约+发版前可选设备抽查为准，不把逐页设备截图作为每轮验收；
  - 设计阶段冻结 tokens + 组件规范 + 最多 1 张核心页高保真；实现阶段靠 L1+L2 自动通过。

### Gate 5：独立 Post-review

- **所有级别（含 L0）全部必须**；由未参与实现的 agent 只读复核：
  - must_change 是否闭环、有无范围外改动、测试证据是否覆盖
  - 失败不得上传；所有级别（含 L0）均需 Post-review 与固定审查行，L0 仅可跳过 §0.3/多角色评审
- 复核项：
  - 实现范围是否等于评审后方案（含全部 must_change）
  - Brief/§0.4 是否先于实现、非补填、非模板/复述；Gate 2 预检产物是否存在且与 feature/review 记录一致
  - review 是否含非空 `方向对齐审查：` 与 `非访谈验证审查：`，是否只是照字面施工或暗含访谈/问卷/联系用户/用户提供样本（缺失访谈不是 blocker，要求访谈才是 blocker）
  - 是否引入回归/合规风险
  - 测试是否覆盖
- 不通过：修复后重跑；不得直接上传

### Gate 6：Release / Close

- Gate 0 预检上传能力（开发者工具登录）；未登录只阻塞 Gate 4–6，报告写“代码完成，未上传（原因）”
- 上传版本、生成预览码；保存路径写进 release 记录
- 更新 `docs/ops/release.md`（feature/review 链接、Gate 2 manifest、数据 tag/日期、上传/审核/发布状态、检查清单结果）
- `python3 scripts/health_check.py`；发布后再跑一次（云端可用时 `--cloud`）
- UI 改动发版前单独跑一次 `node scripts/visual_style_golden.js`（不在 release.sh 序列内；截图 /tmp 不入库）；日常迭代只跑 L1 tokens/quiet/frontier-ui
- 提交/推送；清理临时脚本、截图、预览临时文件
- 明确“已上传”≠“已发布”；发布需管理员在公众平台操作

## 4. 评审规则

1. 独立：评审 agent 不参与实现，不共享实现者结论作为前提。
2. 反驳：红队必须尝试推翻方案，但必须给**具体失败场景**（什么输入/路径→什么错误后果）；只有 blocker 才 reject，写不出 blocker 就给 `approve_with_changes`，不能因为“还能更好”否决。
3. 证据：每个关键结论引用代码/数据/官方文档/来源。
4. 分级：不要把 L1 跑成 L3；也不要拿 L1 流程做 L3。must_change 必须标 `blocker/major/minor`；**只有 blocker 阻断**。
5. 收敛：多角色意见冲突时，产品负责人必须裁决并记录理由；`go = 0 blocker + N/N`。
6. 记录：评审结论统一写入 `docs/reviews/v<版本>-<主题>.md`（模板 `docs/templates/review.md`）；功能文档只放摘要/链接。
7. 独立：每个评审新上下文、只读；只接收冻结方案+仓库+证据，不接收其他评审 verdict；红队不得兼任研究角色，两个红队不同 brief；收敛只能汇总不能改写个人 verdict。
8. 停止：blocker reject/评审未 N/N/记录缺失/登录阻塞/测试失败时，不伪装闭环。
9. **方案/实现分离**：Gate 2 只审范围/数据模型/来源/验收/合规/风险；实现级细节（脚本兼容、admin 合并、hash 内部、旧客户端兼容）作为 Gate 3/4/5 验证项，不在方案阶段逐行卡。
10. **L2 一轮 + delta**：L2 首轮全量 2–3 角色 + 红队；后续只让受影响角色看 delta；范围/数据模型/合规变化才全量重审。
11. **时间盒/成本**：评审工作量应 ≤ 实现工作量；L2 方案评审最多 1 轮全量，超时/超成本升级产品负责人决定（缩范围/豁免/延期），不得无限加轮次。
12. **用户豁免**：产品负责人可书面豁免非合规/非平台硬阻塞的 must_change（记录在评审文件：豁免人/范围/理由/风险）；不得豁免数据造假、旧数据覆盖、隐私/平台一票否决。用户豁免后可按剩余 blocker 判断 go。

## 5. 必需产物

| 产物 | 路径 |
|---|---|
| 功能方案 | `docs/features/v<版本>-<主题>.md` |
| 评审记录 | `docs/reviews/v<版本>-<主题>.md`（manifest + 逐评审者 + convergence，模板：`docs/templates/review.md`） |
| 发布记录 | `docs/ops/release.md` |
| 预览码 | `~/Downloads/ai-model-rankings-preview-<版本>.png` |
| 测试结果 | 命令/截图说明（截图不提交） |
| 用户豁免（如有） | 评审记录内：豁免人/范围/理由/风险 |

## 6. 停止条件

- 外部硬阻塞：开发者工具登录/上传能力、上游数据源不可用、平台合规一票否决、必须由用户拍板的数据口径
- 评审 `no_go` **不再是停止条件**；只有 blocker reject 触发 REVISE 循环（见 `docs/ops/review-loop.md`）；major/minor 走 punch list，不阻断
- 平台合规一票否决
- 数据口径不成立/无法验证
- 测试失败且无法在范围内修复
- 评审未 N/N / 存在 blocker reject / 评审记录缺失
- 数据过期 / CI 未更新
- 开发者工具未登录，无法上传/预览
- 维护成本超过约定上限（L1 ≤0.5 人日、L2 ≤2 人日、L3 ≤5 人日，或用户约定）

## 7. 本次教训（写入规则）

- v1.11 变化日志：数据 delta 被新模型插入污染，评审 reject；停在评审阶段是对的。
- v1.12 场景页：第三路评审/收敛未返回就开工，流程提前；本 SOP 明确 Gate 2 必须等全部返回。
- 数据更新延迟：CI 漏跑时不要用“已上传”冒充“已发布”；先修链路。
- v2.0.1 Round 1–4：任一 reject 一票否决 + 红队必须反对 → 4 轮 no_go；方案阶段评审实现细节（fixture 脚本/admin/hash）导致方案膨胀、成本远超实现。v1.2 改为 blocker-only、红队具体失败场景、方案/实现分离、L2 一轮+delta、用户豁免。

## 8. 工具

- Claude Code 中调用 `product-change-loop` skill
- 多 agent 用 `Workflow`；评审/红队用独立 agent
- 没有 Workflow 时，用独立 subagent；两者都不可用时**停止并上报用户，不得实现**。
- **禁止降级为 L0。** 只有用户明确同意豁免时才能跳过，并在评审记录写明豁免人/范围/理由。

## 3.0 技能路由与证据（2027-01-01 起，硬门禁）

- **入口**：所有级别（含 L0）改动先由 `product-lead` 路由，在 feature 文档写 `## 0.1 技能路由`（主导技能：product-lead；本次启用技能：必须含 product-change-loop 与 product-design-brief）与 `## 0.2 技能证据`（L0 可简化但不能省略）。没有路由不进入 Gate 1/2。
- **强制技能**：用户给方向/想法/优化/重设计/实现 → `product-design-brief`（写五段产品设计 Brief + feature §0.4）；UI 改动 → `role-ui-designer` + `ui-design-system`（并产出 `reports/ui-qa/v<major.minor>.json`：390/320、截图、rect、对比度、golden run/waiver、Post-review pass）；订阅/推送/云函数 → `subscription-ops`；`package-ai`/小微/handoff/frontier LLM 管道 → `ai-product-eval`。条件强制：核心页结构/导航 → `ux-ui-review`；落地/榜单/SEO → `landing-page-review`；UV/增长实验 → `growth-experiment`；复盘 → `pm-metrics-review`；`role-ux-researcher`/`pm-synthesize-research` 仅整理用户主动提供的现成材料，不安排访谈/问卷/联系用户。
- **门禁接线**：Post-review 通过后在 review 文档保留独立一行 `Post-review: pass`；`scripts/release.sh` 上传前运行 `node scripts/check_skill_evidence.js <version>`；quick 回归运行 `node scripts/check_skill_evidence.js --contract --self-test`（suite `skill-evidence-contract`）。缺证据或 Post-review 未 pass 不上传；不提供静默跳过。
- **不强制**：`pm-write-spec`（与 feature 文档重叠）、`pm-positioning`、`pm-competitive-brief`、`pm-discovery`、`pm-roadmap-update` 按需；`product-lead` 不直接改代码。
- **L0 边界**：L0 仅可跳过 §0.3 产品七问/多角色评审；**所有级别（含 L0）强制产品设计 Brief + feature §0.4 + Gate 2 预检 + review 固定审查行**；任何经 `release.sh` 上传的版本都必须有最小 feature 路由 + review/Post-review 记录（`check_skill_evidence` 不豁免）；无 UI 改动不要求 ui-qa。
- **不建议 PreToolUse 拦截所有编辑**：易绕过且催生填表合规；强制点放在 release/quick 门禁与 UI QA 产物。

## 3.1 产品七问（L1+ 强制；唯一规则源）

- **位置**：L1+ feature 文档必须有 `## 0.3 产品七问`，与 `## 0.1 技能路由` / `## 0.2 技能证据` 同级；入口在 Gate 1 方案评审前填写。
- **七问**：1 用户与场景、2 价值主张与定位、3 核心体验闭环、4 内容/数据质量与信任、5 留存与理由、6 增长与分发、7 商业化与护城河。
- **状态**：只允许 `[已明确]` / `[待验证假设]` / `[不适用]`；每条正文 ≥10 非空白字符；禁止空话/占位/复制；正文需含对应方向词（见 `scripts/check_product_gates.js`）。
- **待验证假设**：正文须含“验证” + 方法/指标/周期类词 + 可测信号（数字+单位如 `%/天/周/月/季度`，或 `≥/≤/目标/基线/阈值` + 数字）。
- **不适用**：正文以 `原因：` 开头、≥10 字并含具体类型词（纯内部/仅内部/纯文档/内部流程/工具链等）；L2/L3 仅“纯内部重构：”例外可 1-4 全不适用，且须 Capability ID + 仅内部路径（`miniprogram/utils/**`、`scripts/**`、`tests/**`，无 UI/数据/云函数）。
- **分级**：
  * L0：跳过 0.3；依据须含 错别字/纯文案/单页微样式/无逻辑小修；正向代码路径仅限 miniprogram 下 `*.wxml`/`*.wxss`（排除 `app.wxss`、`styles/tokens.wxss`；JS 文案按 L1）。
  * L1：1-2 不得“不适用”；3-7 最多 3 项“不适用”；其余按状态/内容规则。
  * L2/L3：1-4 必须 `[已明确]`（纯内部重构例外除外）；5-7 可已明确/待验证/不适用。
- **命令与接线**：`node scripts/check_product_gates.js <version>`（`release.sh` 在 `check_skill_evidence` 后、`check_pages`/upload 前强制）；`--contract --self-test` 纳入 quick 回归 `product-gates-contract`；模板占位（`级别：L?`、`[状态]`）必须失败。
- **与现有门禁关系**：不替代 `check_skill_evidence`（路由/UI QA/Post-review）；本门禁只检查产品七问；模板/技能/参考库：`.claude/skills/product-gates/`（参考库仅自有摘要+链接+许可提示，不 vendor）。

## 3.2 产品设计 Brief 与方向对齐（2027-01-02 起，所有级别强制；唯一规则源）

- **默认模式**：用户给想法/方向/优化/重设计/实现/流程固化 → 先走 `product-design-brief`（`.claude/skills/product-design-brief/SKILL.md`），由产品专家补全产品判断/设计/取舍/非目标/验证，产出 `docs/product/YYYY-MM-DD-<主题>.md`（模板 `docs/templates/product-brief.md`，五段 + `### 验证记录` 子表）与 feature `## 0.4 产品设计 Brief 与方向对齐`（七字段：Brief 路径、用户原话/方向、我的产品判断与设计决策、砍掉/不做、验证方式、方向对齐、需用户拍板）；再进入 Gate 2 评审/实现。
- **所有级别强制**：L1+ 与 L0 都必须写 Brief + §0.4；L0 仅可跳过 §0.3 与多角色评审，不豁免 Brief/§0.4/Gate 2 预检/固定审查；不保留“按字面小改”豁免。
- **禁止访谈依赖**：不安排用户访谈/问卷/联系用户，也不要求用户提供研究样本；验证只用现有代码/数据、公开资料/竞品拆解、原型走查、微信后台路径、人工快照、可测指标、回归/门禁/命令。整份 feature 与 Brief 由 `check_product_gates.js` 扫描禁入规则（词表/否定语法/白名单/失败示例见 `.claude/skills/product-design-brief/references/interview-guard.md` 与 self-test）；缺失访谈不是 blocker，要求访谈/问卷/联系用户才是 blocker。
- **需拍板**：Brief/§0.4 的需拍板字段只能写完整值“无需拍板”或 1–2 个用“；”分隔的明确决策项；超过 2 个真实决策时把默认假设写到 Brief §3 并继续（用户可推翻），不在需拍板字段塞政策句、不阻塞；用户说“实现/做/优化”即视为授权按 Brief→feature→review→实现闭环（Gate 2.5 不再二次确认，除非真 blocker 或 1–2 项需拍板）。
- **Brief 校验**：路径 `docs/product/YYYY-MM-DD-*.md`、版本绑定（x.y.0 接受 vX.Y 或 vX.Y.0，补丁版本要求完整 vX.Y.Z）、拒绝越权/符号链接/模板冒充；恰好五个 `##` 标题（用户原话/方向、产品判断、设计方案、验证方式、方向对齐/需用户拍板）+ §2/§3 各字段阈值 + §4 未否定允许证据 + 验证记录表 + §5 方向对齐/需拍板语法；整份文档扫描禁入规则（不靠标题/测试名豁免）。
- **预检与评审**：Gate 2 前运行 `node scripts/check_product_gates.js <version>`（成功写 `reports/product-gates/v<version>.txt`，含 PRODUCT_GATES_OK/level/Brief/feature/ISO CheckedAt），feature §0.2 与 review 记录 `Gate 2 预检：` 实际输出与产物路径；review 必须含 `产品设计 Brief：docs/product/...`、非空 `方向对齐审查：`、`非访谈验证审查：`；两份文档与 prompt/schema/checklist 固定两问（① 是否只是照字面施工而非产品专家设计/是否补填或模板冒充；② 验证是否暗含访谈/问卷/联系用户/用户提供样本）；Post-review 复核。
- **路由与门禁**：`product-lead` 删除旧研究路由（仅整理用户主动提供的现成材料）；`pm-discovery`/`pm-synthesize-research`/`role-ux-researcher`/`ux-ui-review`/agents 顶部项目规则并改掉强制外部参与原句；`check_product_gates` 版本门禁/`--contract --self-test`、`check_skill_evidence` 版本门禁、`release.sh` 上传前、quick `product-gates-contract`/`skill-evidence-contract` 全部覆盖；contract 负例断言模板不得出现 L0 可跳过 Brief/§0.4/Gate 2 预检/固定审查的字样。
