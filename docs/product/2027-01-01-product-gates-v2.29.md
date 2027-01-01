# 产品七问强制门禁（v2.29）· product-lead 设计

## 背景
已确定好产品的 7 个方向：用户与场景、价值主张与定位、核心体验闭环、内容/数据质量与信任、留存与理由、增长与分发、商业化与护城河。
开源 PM skill（phuryn/pm-skills、deanpeters/Product-Manager-Skills 等）只提供方法论/模板，不会强制门禁；需要落到本项目已有的路由+证据+CI 体系。

## 方案
- feature 模板新增 `## 0.3 产品七问`（7 条编号 + 状态 + 内容），L1+ 必填。
- 新本地 skill `product-gates`：7 方向定义、状态语义（已明确/待验证假设/不适用）、分级规则、参考库（phuryn/deanpeters 摘要，不整仓依赖）。
- 新门禁 `scripts/check_product_gates.js <version> | --contract | --self-test`：
  - 校验 feature 的 0.3 节：7 条齐全、内容非占位、状态合法；
  - L2/L3：1-4 不得“不适用”；`待验证假设` 必须含验证/指标/实验/观察/基线/复盘/测试；
  - L1：允许“不适用”但必须写原因；`待验证假设` 同验证要求；
  - L0 跳过；无 0.3 节 L1+ 失败。
- `release.sh` 上传前跑 `check_product_gates <VERSION>`；quick 回归新增 `product-gates-contract`（contract+self-test）；CLAUDE/SOP/product-lead/product-change-loop 同步引用。
- 参考库：`.claude/skills/product-gates/references/pm-frameworks.md` 仅放自有摘要 + 链接 + license 核对提示，不 vendor 外部代码。

## 分层
- L0：跳过。
- L1：7 项均需状态+内容；不适用需原因；待验证需验证方式。
- L2/L3：7 项均需状态+内容；1-4 不可不适用；待验证需验证方式。
