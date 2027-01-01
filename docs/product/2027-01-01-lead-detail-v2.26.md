# 线索优化 + 线索详情页（v2.26）· product-lead 诊断

## 结论
线索 tab 当前只有“关键词 + 信号分 + 来源”的不可点击列表，标题用原始 query（如 `FermionResearch/Neutrino-2`、`Qwen/Qwen4-35B-A3B`）不可扫读，也没有详情。v2.26 做两件事：1) 线索卡片标题精简、层级清晰；2) 点卡片进入线索详情页，展示客户端已校验的全部字段与核对状态。

## 客户端真实字段（sanitized payload，不能编造）
`key / query / score / status / observedAt / sourceIds / sourceLabels / matched / platformMatched`（`scripts/lib/frontier-candidates.js` 与 `frontier-source.validLeadCandidates` 严格校验，无 URL/rawValue/metric/正文）。因此详情只展示这些字段 + 固定解释/披露，不显示原始抓取值、不跳外链、不编造正文。

## 建议
- [ ] 标题：`org/model` → 标题只取 `model`，`org` 放 meta；中文/其他 query ≤20 字（超出 `…`）；完整 query 在详情展示。
- [ ] 卡片：短标题 + org（如有）+ 状态/来源/日期；整卡可点（`openLead`，44 热区/可访问 aria），保留“未核实 · 仅线索”和“信号分”。
- [ ] 新详情页 `package-frontier/pages/lead/lead`：短标题/org/原始 query/信号分/状态/观测时间/来源列表（来源名+说明）/官方匹配状态/平台候选状态/线索标识/解释/固定披露；找不到 key 显示空态。
- [ ] 搜索继续匹配短标题、org、原始 query、来源、状态；不动数据管道/云函数/订阅/其他页。
