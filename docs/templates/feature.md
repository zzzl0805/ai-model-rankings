# v<版本号> <功能名>

> 状态：📝 规划中 / 🔎 评审中 / 🚧 开发中 / 📦 已上传（体验版）/ 🕓 审核中 / ✅ 已发布 / ❌ 已否决 / ⏸ 搁置
> 创建日期：YYYY-MM-DD
> 最后更新：YYYY-MM-DD
> 级别：L1 / L2 / L3（依据：）
> 上传能力：可用 / 未登录

## 0.1 技能路由（product-lead 必填；L1+ 开工前完成）

- 主导技能：product-lead
- 问题类型：功能 / UI / 增长 / 数据 / 合规 / 运维（可多选）
- 本次启用技能：product-change-loop, role-ui-designer, ui-design-system（按触发增删；没有其他技能就只写 product-change-loop）
- 跳过说明：不触发的技能及原因（如纯文案无 UI 结构改动不跑 ux-ui-review）

## 0.2 技能证据（实现/验收完成时填；与路由一一对应）

- product-change-loop：feature/review/Post-review/回归报告路径
- role-ui-designer：（如路由包含）UI QA 报告 `reports/ui-qa/v<major.minor>.json` + 390/320 截图/rect
- ui-design-system：（如路由包含）tokens/比例清单/门禁结果
- 其他技能：产物或结论

## 0. 目标对齐（必填；无目标/无验收不开发）

- Goal ID（来自 `docs/goals/registry.json`，只增不改）：
- Capability ID（技术无关的「必须会做什么」）：
- 预期改善哪个指标（基线 → 目标）：
- 验收测试 / 基线（L1 模块、L2 golden、goal_smoke、回归套件）：
- 不做什么（边界 / 非目标）：
- 上线后复盘条件（保留 / 迭代 / 降级 / 下线）：

## 1. 背景

为什么要做？（用户问题 / 数据支撑 / 业务目标）

## 2. 目标与验收标准

- 非目标 / 不做：
- 数据来源 / 口径 / fixture：

- 目标：
- 验收标准（可量化）：
  - [ ]
  - [ ]

## 3. 方案

### 3.1 用户看到的

（截图描述 / 交互流程）

### 3.2 技术实现

| 文件 | 改动 |
|------|------|
| `miniprogram/pages/xxx/xxx.js` | |
| `pipeline/xxx.py` | |

### 3.3 被否决的方案

（为什么不选另一种做法）

## 3.4 评审记录

- 评审文件：`docs/reviews/v<版本>-<主题>.md`
- 轮次 / 各轮 verdict：
- Post-review 机器标记：`Post-review: pass`（独立复核通过后保留独立一行；未通过不写）
- Gate 2 N/N：

## 4. 风险

| 风险 | 影响 | 对策 |
|------|------|------|

## 5. 验收命令

```bash
# 按需填写
```

## 6. 待决策

- [ ]

## 7. 发布方式

- [ ] 需要重新审核发布
- [ ] 仅云函数部署
- [ ] 仅数据更新（全自动）

## 变更记录

| 日期 | 变更 | 原因 |
|------|------|------|
