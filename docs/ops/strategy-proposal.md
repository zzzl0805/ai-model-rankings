# 策略建议（内部只读）

> **AI 生成 · 只读参考 · 非执行指令 · 不可直接上屏**

- 观察日期：2026-12-21T00:25:34+08:00 · 输入报告日期：2026-12-19 · 模型：deepseek-chat · 版本：v2.6.0-p1
- proposalId：`3ab37c08d8d6af10` · status：`ok`

## 摘要
当前共 31 个模型排名与价格页面，覆盖 Claude、OpenAI、Gemini、DeepSeek、GLM、Kimi、Qwen、Muse 等系列，主题集中在排名与价格查询及同系列版本对比。搜索侧无数据、外部信号源仅 1 个且子分为 0，整体置信度偏低。建议优先补充外部数据源、在同系列版本页之间建立对比互链，并优化标题以区分版本；两个候选动作维持 monitor，暂不新建页面。

## 主题
- **模型排名与价格查询**（price, 0.62）：排名, 价格

## 机会
- [content_gap/medium] **排名与价格页缺少使用场景与选型内容**：现有页面标题集中在排名与价格，未覆盖使用场景、能力差异等意图；可补充同系列版本差异与适用场景说明，承接对比类需求。
- [title_ctr/low] **标题补充版本差异词以区分同系列页面**：同系列页面标题结构相同，仅版本号不同；可在标题中加入版本差异或对比提示，降低同系列页面间的自我竞争。
- [source_weight/medium] **外部信号源覆盖不足**：外部来源仅 1 个、signalCount 为 2、subScoreMax 为 0，外部需求维度缺少有效信号，建议补充外部数据源后再评估权重。

## 实验
- **exp-1**：假设=在同系列版本页之间增加对比互链可提升页面间流转与索引覆盖；改动=为 Claude Fable、OpenAI Astra、Muse Spark 等同系列页面增加版本对比链接模块；指标=页面间点击与索引页数；停止=连续两个统计周期内页面间点击无变化或索引页数未增加
- **exp-2**：假设=标题加入版本差异提示可提升同系列页面的点击率；改动=对同系列页面标题补充版本差异或对比提示词；指标=低曝光页面的点击率；停止=曝光达到 /policy/thresholds/low_ctr_min_impressions 后点击率仍低于 /policy/thresholds/low_ctr_threshold

## 策略备注
- 当前 report 显示 searchStatus 为 no_data、indexedPages 为 null，搜索侧数据缺失，建议先补齐数据再调整策略权重。
- report 中 uv 为 3、newUsers 为 2、cumulativeUsers 为 82、opens 为 10，样本量较小，结论置信度有限。
- actions 中两个候选均为 monitor、priority 10、reason 为 covered，暂无需新建页面。
- outcomesSummary 中 measured 与 total 均为 0，尚无实验效果数据可评估。

## 风险
- 搜索数据缺失（searchStatus 为 no_data）可能导致意图判断偏差。
- 外部信号源仅 1 个且 subScoreMax 为 0，外部需求维度可能被低估。
- 同系列多版本页面标题高度相似，存在页面间自我竞争风险。
- 样本量小（uv 3、newUsers 2），基于当前数据的结论稳定性有限。

---
内部只读建议，不自动执行；如需采纳，走现有白盒规则/人工评审/版本发布。
