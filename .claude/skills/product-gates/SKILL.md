---
name: product-gates
description: 所有级别产品改动的门禁：所有级别（含 L0）强制产品设计 Brief + feature §0.4；L1+ 另填七问（用户与场景、价值主张与定位、核心体验闭环、内容/数据质量与信任、留存与理由、增长与分发、商业化与护城河）；不安排访谈/问卷/联系用户。开工前/评审前跑 check_product_gates。
---

# product-gates · 产品七问强制门禁

规则唯一事实源：`docs/ops/product-change-sop.md` §3.1；本 skill 与模板只做摘要与提醒，不另立规则。

## 七个方向（L1+ 必填，feature 文档 §0.3）

1. 用户与场景：谁、什么时刻、现在怎么凑合
2. 价值主张与定位：一句话差异、为什么现在做
3. 核心体验闭环：首次价值路径、关键任务、异常路径
4. 内容/数据质量与信任：来源、时效、口径、错误边界
5. 留存与理由：自然回访理由、复访行为
6. 增长与分发：可重复获客/分享路径
7. 商业化与护城河：谁付费/为什么付/切换成本

## 状态与分级

- 状态只允许：`[已明确]`、`[待验证假设]`、`[不适用]`；每条正文 ≥10 非空白字符，禁止空话/占位/复制，正文需含对应方向词。
- `[待验证假设]`：正文需含“验证”+ 指标/方法/周期/实验/基线/复盘/对比/跟踪/统计/阈值/观察/周 + 可测信号（数字+单位如 %/天/周/月/季度；或 ≥/≤/目标/基线/阈值+数字）。
- `[不适用]`：正文以 `原因：` 开头，≥10 字，并含具体类型词（纯内部/仅内部/纯文档/内部流程/工具链等）；L2 仅“纯内部重构：”例外且限内部路径+Capability ID。
- L0：跳过 0.3；只允许错别字/纯文案/单页微样式/无逻辑小修，改动路径仅限 miniprogram 下 `*.wxml`/`*.wxss`（JS 文案按 L1），排除 `app.wxss`、`styles/tokens.wxss`。**所有级别（含 L0）必须写 `## 0.4 产品设计 Brief 与方向对齐` 并链接版本匹配 Brief**（见 SOP §3.2 / skill `product-design-brief`）；不安排访谈/问卷/联系用户验证。
- 验证与 §0.4：整份 feature 与 Brief 扫描禁入词表/否定语法（细则见 `.claude/skills/product-design-brief/references/interview-guard.md`），不依赖访谈，验证只用现有数据/公开资料/竞品/原型/后台路径/人工快照/回归/门禁。
- L1：1-2 不得“不适用”，3-7 最多 3 项“不适用”。
- L2/L3：1-4 必须 `[已明确]`（纯内部重构例外除外）；5-7 可已明确/待验证/不适用。

## 命令

```bash
node scripts/check_product_gates.js <version>   # 严格门禁（release.sh 上传前自动跑；成功时生成 reports/product-gates/v<version>.txt）
node scripts/check_product_gates.js --contract  # 模板/SOP/CLAUDE/skills/release/quick 接线
node scripts/check_product_gates.js --self-test # 正反 fixture
```

## 参考库

- `references/pm-frameworks.md`：自有中文摘要 + 开源来源链接 + 许可提示；仅参考，不 vendor 外部代码、不复制原文。
