# 评审 REVISE 循环（no_go 不是终点）

> 适用：所有 L1+ 方案评审
> 原则：no_go/reject 只触发“改方案再评”，不触发停止

## 状态机

```
DRAFT → REVIEW(round N) → GO → BUILD → TEST → POST-REVIEW → RELEASE
                         ↘ NO_GO → REVISE(round N+1) → REVIEW → ...
```

## 每轮必须记录

- round
- verdict（reviewer 逐个）
- must_change（带 id）
- 方案变更摘要
- 下一轮 reviewer manifest（同一角色/新上下文）

## 循环规则

1. 任一 reject/no_go：不实现、不上传。
2. 必须把全部 must_change 回写方案；不得只挑容易的。
3. 登记 round+1，重新独立评审；红队/评审不重用同一上下文。
4. 直到 go/approve 才能 Build。
5. 只有外部硬阻塞停：
   - 开发者工具未登录，无法上传/页面 sweep
   - 上游数据源不可用/停更
   - 平台规则一票否决
   - 需要用户拍板的数据口径
6. 外部硬阻塞必须写清“阻塞点/需要谁/解除条件”，不是“本轮结束”。

## 反模式

- “评审 no_go，先汇报，下一步再说”
- “挑几条 must_change 实现，剩下的后置”
- “降级 L0 绕过评审”
- “把未返回的评审当通过”
