# v<版本号> <功能名> · 独立评审

> 日期：YYYY-MM-DD
> 级别：L0 / L1 / L2 / L3
> 方案：`docs/features/v<版本>-<主题>.md`
> 产品设计 Brief：`docs/product/YYYY-MM-DD-<主题>.md`（所有级别必填；L0 仅可跳过 §0.3/多角色评审）
> 评审方式：独立 agent / 红队
> 轮次：round N（no_go 后必须 round+1 重审，直到 go）

## 1. Reviewer manifest

| # | 角色 | agent id | 状态 | verdict |
|---|---|---|---|---|
| 1 |  |  | pending | pending |
| 2 |  |  | pending | pending |

> N_registered = __；N_received = __；只有 N/N 且无 reject 才允许开工。

## 2. 逐评审者结论

| # | must_change（带 id） | 证据 | blocking_risks | stop_conditions |
|---|---|---|---|---|
| 1 |  |  |  |  |

## 3. 固定审查（所有级别必填；L0 仅可跳过 §0.3/多角色评审）

- Gate 2 预检：Gate 2 前运行 `node scripts/check_product_gates.js <版本号>` 后填写实际输出：PRODUCT_GATES_OK v<版本号> / <版本号> level=L?（`reports/product-gates/v<版本号>.txt`，CheckedAt 见文件）
- 方向对齐审查：是否由产品专家补全判断/方案/取舍/边界/验证而非照字面施工；Brief 与 §0.4 是否先于实现且非补填（填写结论与证据）
- 非访谈验证审查：验证是否只使用现有数据/公开资料/竞品/原型/后台路径/人工快照/回归；缺失访谈不是 blocker，要求访谈/问卷/联系用户才是 blocker（填写结论与证据）

## 4. 结论

- 总 verdict：`approve` / `approve_with_changes` / `reject`
- 是否允许开工：是 / 否
- 必须修改（must_change）：
  - [ ]
- 可后置：
  - [ ]

## 5. 关键判断

| # | 判断 | 证据（代码/数据/来源） | 严重度 |
|---|---|---|---|
| 1 |  |  | blocker / major / minor |

## 6. 风险与停止条件

- 致命风险：
- 停止条件：

## 7. Convergence

- go / no_go：
- 冲突裁决：
- 合并 must_change：

## 8. Post-review（实现后）

- 实现范围是否等于评审后方案（含全部 must_change）：
- 是否引入回归/合规风险：
- 测试是否覆盖：
- 最终 verdict：pass / fail
