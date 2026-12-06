# v<版本号> <功能名> · 独立评审

> 日期：YYYY-MM-DD
> 级别：L1 / L2 / L3
> 方案：`docs/features/v<版本>-<主题>.md`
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

## 3. 结论

- 总 verdict：`approve` / `approve_with_changes` / `reject`
- 是否允许开工：是 / 否
- 必须修改（must_change）：
  - [ ]
- 可后置：
  - [ ]

## 4. 关键判断

| # | 判断 | 证据（代码/数据/来源） | 严重度 |
|---|---|---|---|
| 1 |  |  | blocker / major / minor |

## 5. 风险与停止条件

- 致命风险：
- 停止条件：

## 6. Convergence

- go / no_go：
- 冲突裁决：
- 合并 must_change：

## 7. Post-review（实现后）

- 实现范围是否等于评审后方案（含全部 must_change）：
- 是否引入回归/合规风险：
- 测试是否覆盖：
- 最终 verdict：pass / fail
