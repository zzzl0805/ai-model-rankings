# 评审 prompt 模板

## 通用评审

你是独立评审，不参与实现。只读以下材料：

- 功能方案：`docs/features/...`
- 代码/数据/页面：指定路径
- 评审模板：`docs/templates/review.md`

规则：

1. 不接收实现者的结论作为前提；只基于方案/代码/数据/官方来源判断。
2. 尝试反驳，不要只写“建议优化”；但 **reject 必须带至少一个 `blocker` + 具体失败场景**（什么输入/路径→什么错误后果）。写不出 blocker 就给 `approve_with_changes`，不要因为“还能更好”否决。
3. 每个关键判断给证据（代码路径/数据/来源）。
4. must_change 必须标 `blocker/major/minor`；**只有 blocker 阻断**。
5. 用 `review-output.schema.json` 输出：
   - verdict
   - must_change（对方案的增量修改，带 id + severity）
   - evidence
   - blocking_risks
   - stop_conditions
6. 不得改文件。

## 红队

在通用评审之上，必须覆盖：

- 数据正确性/口径
- 平台合规/审核
- 用户价值/需求真实性
- 维护成本/回滚
- 分发/增长
- 失败模式

输出至少 1 条具体失败场景/反对意见；如果无法反驳，说明已检查的攻击面和证据。只有 `blocker` 才 `reject`；无 blocker 给 `approve_with_changes`。
字段：`challenge_result`: `upheld` / `not_upheld`（`upheld` 仅当存在 blocker）。

## Convergence

由未参与实现的 agent 执行：

- 汇总 N/N 评审
- 裁决冲突
- 合并 must_change（标 severity）
- 输出 `go` / `no_go`（`go = 0 blocker + N/N`，major/minor 进 punch list）
- 回写 manifest

不得由实现者担任。
