# 选型重设计：个人独立开发者 vs 企业选型

> 主导：product-lead；方法路由：pm-positioning（定位/目标客户/差异化）+ pm-discovery（问题假设/验证）；公开资料研究，非本产品用户访谈。
> 日期：2027-01-02；关联现状：`docs/progress.json` v2.30.0、`docs/ROADMAP.md`、`docs/features/v2.30-domestic-selection-entry.md`、`miniprogram/pages/recommend/recommend.js`、`miniprogram/pages/budget/budget.js`、`miniprogram/utils/priced-models.js`、`miniprogram/data/rankings.js`、`miniprogram/data/model-catalog.js`。

## 结论（3 句以内）
1. 现在「分场景 / 分预算」只是两个筛选/排序工具，没有回答个人独立开发者和企业选型各自真正的问题：个人要「我的任务+我的月用量下，选谁最合适、每月多少钱」，企业要「先过合规/部署门槛，再拿 3 个短名单、总成本和采购/PoC 清单」。
2. 两类人的决策顺序不同：个人是「任务 → 月用量/预算 → 省心/能力/可自建 → 3 个结果」；企业是「数据/部署/合规硬约束 → 场景与用量 → 短名单矩阵 → 厂商确认清单 → PoC 验证」，不能共用同一套表单与同一套排名结果。
3. 建议把选型 tab 改为先选身份（个人 / 企业）再进入对应流程；现有数据只支撑能力/价格/上下文/开源许可/模态等，企业合规/SLA/延迟/私有化报价必须标「待确认」，不编造。

## 现在的事实（带证据）
- 选型页 `recommend.js`：8 个场景只是映射到 LMArena 维度后按 Elo 展示 Top N、可加对比；没有月用量、预算、部署、合规、采购维度；个人与企业输入/结果相同。
- 预算页 `budget.js` + `priced-models.js`：仅支持「编程」场景、写死 `200+200 万 token/月`、仅国内人民币官方价（排除海外/OpenAI/代理），输出「同档最省」Top3 + 锚点；没有自定义输入/输出 token、美元/代理、企业规模 TCO、私有化/合同项。
- 可用数据：`rankings.js`（rank/Elo/margin/votes/price input+output USD/CNY/source/context）、`model-catalog.js`（openWeights/license/context/maxOutput/modalities/bestFor/strengths/limitations/company/family）、公司/系列/事件档案；缺：SLA、P95 延迟/TTFT、限流并发、合规认证、数据训练/驻留、部署方式、私有化报价、合同/发票/退出条款。
- 产品现状（v2.30.0）：首页已加「国产模型怎么选 → 按预算/按场景」入口；当前体验版已上传未提审；累计用户在几十量级、真实搜索词数据仍缺（`docs/progress.json` / `docs/ROADMAP.md`），所以任何大改版都需明确假设与验证指标。

## 公开资料研究要点（非本产品访谈）
- 企业：合规/数据驻留/是否用于训练/审计是**硬门槛**，先筛掉再比较质量与成本；先短名单 3–4 个，再用 50–200 条真实业务样本（含边界/对抗）做 PoC；总成本要看重试、人工复核、缓存/批处理与运维，不只看 token 单价；多模型路由/分级是常见做法。
- 个人独立开发者：常见是「日常/批量用便宜模型，复杂多文件任务升级到强模型」；月用量不大时直接用托管 API 通常更省；自建常见盈亏平衡在每天千万级 token；开源权重模型可作成本/可控性备选，但需看许可证与托管方数据条款。
- 结论：两类人都不是「看一个榜单点两下」；要把他们的选择流程做成结构化决策工具。

## 建议（P0/P1/P2）
### P0（v2.31 先做）
- [ ] **选型 tab 改为双入口**：`我是个人独立开发者` / `我是企业选型`；通用「模型对比」「成本计算器」保留为工具；首页入口同步改成身份入口（不再直接落旧 budget/场景）。
  - 理由：现在两个旧工具被当成顶层入口，用户先看到控件而不是自己的问题；指标：选型页到达后完成对应流程的比例、详情/对比点击、人工周快照。
- [ ] **个人独立开发者流程**：任务（写代码/Agent/对话/视觉/长文档）+ 月输入/输出用量（轻度/常规/重度/自定义）+ 月预算 + 偏好（最省/能力优先/开源可自建）→ 首推 1 个 + 更省/更强 2 个；展示月成本公式、单价来源/日期、上下文、开源许可、代理价标记；不含缓存/重试/人工成本须明示；用量达到每天千万 token 级再提示考虑自建（不给假自建报价）。
  - 理由：这是独立开发者真实决策顺序；指标：结果页到达 UV、详情/对比点击、复制/分享、人工周快照。
- [ ] **企业选型流程（先不编造缺失数据）**：约束筛选（数据级别/部署要求/区域偏好/场景/月用量与预算/必须项）→ 短名单 3 个 + 决策矩阵（能力/估算月成本/上下文/开源许可/模态/已知 vs 待确认）+ 可复制「厂商采购确认清单」+ PoC 建议（50–200 真实样本、成功率/一致性/格式/延迟/每次有效结果成本）+ 标注本库未收录的合规/SLA/延迟/私有化报价为待确认。
  - 理由：企业先合规再能力/价格；我们缺企业字段时给问题清单而不是假评分；指标：短名单生成率、清单复制、对比点击、企业访谈（5 位）定性反馈。
### P1（v2.32 视数据/访谈）
- [ ] 补可核实企业字段（合规认证/SLA/部署/数据条款/延迟等，需公开可验证来源）；来源缺失保持待确认。
- [ ] PoC 评估模板（可复制到表格/文档）与多模型路由建议（强模型+省模型组合）。
- [ ] 个人用量/预算结果分享卡片（带结论，利于分发）。
### P2
- [ ] 企业账号/报告/采购协作等变现形态，待留存和真实使用验证后再做。

## 假设与未知
- 假设 H1：身份分叉后，个人流程完成率/结果页到达高于旧「场景/预算」；H2：企业短名单+采购清单能让企业用户留下联系方式/继续使用（需后续验证）；H3：两类人对「预算/用量」表达不同，个人用月 token+预算、企业用月用量+未定预算更顺。
- 未知：本产品尚无真实个人/企业访谈；企业合规/SLA/延迟/私有化数据缺失；真实用量分布未知；需通过 5 位个人开发者 + 3–5 位企业选型者访谈或行为快照验证（不把公开资料写成用户访谈）。
- 数据边界：当前不新增数据源、不编造企业评分；不新增自定义埋点（验证用微信后台路径+人工快照，或后续明确授权再评估）。

## 下一步（7 天内可做）
1. 评审确认双入口与两条流程字段（尤其企业「待确认」口径、个人月用量档位）。
2. 按 `product-change-loop` 写 v2.31 feature（含 0.3 产品七问）并做设计/工程/红队评审，先做个人流程 + 企业短名单/清单骨架。
3. 找 3–5 位独立开发者和 3–5 位企业选型者各做一次 20 分钟访谈，校验字段与结果排序；不伪造访谈。

## 参考资料（公开）
- Zenodo 24229214 — The 2026 AI Inflection Series, Chapter 42: One Model Will Not Run Your Enterprise: https://zenodo.org/records/24229214
- Zenodo 18827617 — business-centric AI benchmarking: https://zenodo.org/records/18827617
- Microsoft Azure Architecture Center — 選擇適合您工作量的 AI 模型: https://learn.microsoft.com/zh-tw/azure/architecture/ai-ml/guide/choose-ai-model
- EPAM — Borrow, Buy vs Build: The Strategic AI Decision: https://www.epam.com/insights/ai/blogs/borrow-vs-buy-vs-build-ai-tools
- KDnuggets — Open Source vs. Proprietary LLMs: A Decision Framework for 2026: https://www.kdnuggets.com/open-source-vs-proprietary-llms-a-decision-framework-for-2026
- OpenRouter — The Open Weight Models that Matter: June 2026: https://openrouter.ai/blog/insights/the-open-weight-models-that-matter-june-2026/
- SitePoint — Open-Source vs Commercial LLMs: The Complete Guide (2026): https://www.sitepoint.com/opensource-vs-commercial-llms-the-complete-guide-2026/
