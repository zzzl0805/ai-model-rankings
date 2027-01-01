# 线索信息量优化（v2.27）· product-lead 诊断

## 用户反馈
v2.26 线索标题变短后，部分标题只剩裸模型名（如 `Neutrino-2`、`MAGI-2`、`TinyASR`），信息量太少；详情页只重复卡片字段 + 通用原因，没有信息增量。

## 真实数据里已有但客户端没展示的信息
`pipeline/frontier_candidates.json` 的 `leadOnly` 每条带 `rawValue` 和 `sources[{source, metric, value, url}]`，例如：
- `Neutrino-2`：Hugging Face `trending_new` = 563
- `Qwen4-35B-A3B`：Hugging Face `trending_new` = 594
- `TinyASR`：Hugging Face `trending_new` = 3074
- `MiniCPM-o-5_5`：Hugging Face `trending_new` = 803
- `MAGI-2`：Hugging Face `trending_new` = 543
- 英伟达热搜：`baidu_hot_rank` = 16；特斯拉：15
但 v2.12 起客户端载荷（`scripts/lib/frontier-candidates.js`）只保留 9 个字段（key/query/score/status/observedAt/sourceIds/sourceLabels/matched/platformMatched），把 `sources` 里的 metric/value 全部剥掉，导致详情只能写通用解释。

## 建议
- [ ] 客户端载荷新增**可选** `signals`（最多 3 条 `{source, metric, value}`，只保留来源/指标/数值；继续禁 URL、正文、rawValue 原样透传），旧 9 字段载荷继续兼容。
- [ ] 标题补信息量：repo 形态若模型名未包含 org，则标题 `org + 模型名`（如 `FermionResearch Neutrino-2`、`openbmb MiniCPM-o-5_5`、`TelegramMessenger TinyASR`）；已含厂商名的不重复（`Qwen4-35B-A3B`）；中文短语上限 20 字。
- [ ] 卡片新增信号行：`Hugging Face 趋势新榜热度 563` / `百度热搜 排名 16`（旧载荷无 signals 时退回来源名）。
- [ ] 详情新增「信号拆解」：逐条展示来源 + 指标中文名 + 数值 + 指标口径说明；「为什么是线索」引用真实信号；来源口径解释。不展示 URL/正文，不编造。
- [ ] 兼容与回滚：pipeline build / cloud sync validator / client validator 都接受旧 9 字段与新可选 signals；旧云端数据仍可渲染（无信号拆解）。
