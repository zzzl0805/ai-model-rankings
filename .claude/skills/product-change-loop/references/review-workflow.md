# 评审 Workflow：manifest + N/N 屏障

## 1. 先登记 manifest

在 `docs/reviews/v<版本>-<主题>.md` 写：

| # | 角色 | agent id | 状态 |
|---|---|---|---|
| 1 | 产品/IA | pending | pending |
| 2 | 数据/合规 | pending | pending |
| 3 | 红队 | pending | pending |

- 角色数量按 L1/L2/L3 决定
- `N_registered` = manifest 行数
- 未登记角色的评审不算数

## 2. 并行分派

- 每个评审用独立 agent，只读
- 评审之间不可见彼此结论
- 不把实现者聊天结论/方案摘要当作评审前提
- 所有评审调用 `review-output.schema.json`

## 3. N/N 屏障

- `N_received == N_registered` 才允许进入 Build
- 失败/超时 = 未返回；重试一次
- 重试仍失败：停止并上报，不得开工
- 任一 **blocker** `reject`：停止，不实现；`reject` 必须带至少一个 blocker + 具体失败场景
- `major/minor` 不阻断：`approve_with_changes` 进入 convergence，punch list 在实现/Post-review 关闭
- 全部 `approve` 或 `approve_with_changes`（0 blocker）：进入 convergence

## 4. 收敛

- convergence agent 不参与实现
- 输出：`go/no_go`、冲突裁决、合并后的 must_change
- `go = 0 个 blocker + N/N`；major/minor 进 punch list，不阻断
- `go` 才进入 Gate 3
- 回写 manifest 状态与最终 verdict

## 5. 禁止

- 不得用“评审看起来没问题”代替 N/N
- 不得先写代码再补评审
- 不得把未返回的评审当作通过
- 不得由实现者自己当 convergence
