# 产品改动 SOP · 独立评审记录

> 日期：2026-12-02
> 对象：`docs/ops/product-change-sop.md` + `.claude/skills/product-change-loop/SKILL.md`
> 级别：L1（流程文档）

## Reviewer manifest

| # | 角色 | agent id | 状态 | verdict |
|---|---|---|---|---|
| 1 | 流程/交付评审 | review:process | returned | approve_with_changes |
| 2 | Skill 工程评审 | review:skill | returned | approve_with_changes |

- N_registered = 2
- N_received = 2
- Convergence：approve_with_changes（无 reject）

> 过程偏差：修订曾在一路评审返回后、N/N 前开始；这是新 SOP 明令禁止的行为。后续按 N/N 屏障执行，本记录保留为教训。

## 主要 must_change 与处理

| # | must_change | 处理 |
|---|---|---|
| 1 | Gate 2 需要逐评审人 manifest、N/N、schema、时间盒 | 已加入 SOP/SKILL/references |
| 2 | 禁止“没有评审就降级 L0” | 已删除绕过，改为停止上报 |
| 3 | must_change 是方案增量，不是实现范围 | 已修正 Gate 3/5 与模板 |
| 4 | 增加 L0/L1 五问与硬触发 L2 | 已加入 |
| 5 | 补 review workflow/schema/gate checklist/prompts | 已加入 references |
| 6 | 统一评审记录到 docs/reviews | 已统一 |
| 7 | L1+ 上传前必须独立 Post-review | 已改为 L1+ 全量 |
| 8 | 收敛 owner/Go-No-Go、红队独立性 | 已加入 |
| 9 | 测试矩阵/health check/登录预检 | 已加入 |
| 10 | 方案冻结/delta review、feature 模板、状态枚举 | 已加入 |
| 11 | release/upload 文档与结构化记录 | 已补 upload.md 与 release 字段 |

## 结论

流程文档已按 must_change 修订；仍存在执行成本，需在真实需求中按分级使用。
