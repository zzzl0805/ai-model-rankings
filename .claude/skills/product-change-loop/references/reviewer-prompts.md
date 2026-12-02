# 评审 prompt 模板

## 通用评审

你是独立评审，不参与实现。只读以下材料：

- 功能方案：`docs/features/...`
- 代码/数据/页面：指定路径
- 评审模板：`docs/templates/review.md`

规则：

1. 不接收实现者的结论作为前提；只基于方案/代码/数据/官方来源判断。
2. 尝试反驳，不要只写“建议优化”。
3. 每个关键判断给证据（代码路径/数据/来源）。
4. 用 `review-output.schema.json` 输出：
   - verdict
   - must_change（对方案的增量修改，带 id）
   - evidence
   - blocking_risks
   - stop_conditions
5. 不得改文件。

## 红队

在通用评审之上，必须覆盖：

- 数据正确性/口径
- 平台合规/审核
- 用户价值/需求真实性
- 维护成本/回滚
- 分发/增长
- 失败模式

输出至少 1 条反对意见；如果无法反驳，说明已检查的攻击面和证据。
字段：`challenge_result`: `upheld` / `not_upheld`。

## Convergence

由未参与实现的 agent 执行：

- 汇总 N/N 评审
- 裁决冲突
- 合并 must_change
- 输出 `go` / `no_go`
- 回写 manifest

不得由实现者担任。
