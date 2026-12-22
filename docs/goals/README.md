# 目标 / 能力 / 需求注册表（机器可读：`registry.json`）

> 唯一事实源：`docs/goals/registry.json`。本文件解释怎么读、怎么改、怎么追溯。
> 规则：**无目标无验收不开发**；目标 ID / 能力 ID **只增不改**，变更写 `decisions`。

## 1. 五层结构（愿景 → 目标 → 能力 → 需求 → 验收/复盘）

```
V-001 愿景
  ├─ G-001 自然搜索 UV 增长（北极星：30 天 33/82 → 500）
  ├─ G-002 前沿内容官方源自动更新、可信、中文可读
  ├─ G-003 榜单/价格/开源雷达数据准确、自动、可恢复
  ├─ G-004 订阅与多通道触达可送达、可重试、可退订
  └─ G-005 个人主体合规与稳定过审

能力 C-001..C-006（技术无关的「必须会做什么」）
  ├─ C-001 官方源前沿自动发现、本地化与发布
  ├─ C-002 多源榜单/价格/开源雷达自动采集与安全分发
  ├─ C-003 搜索需求感知与内容增长迭代
  ├─ C-004 用户订阅与多通道触达
  ├─ C-005 个人主体合规与发布门禁
  └─ C-006 目标化评测、可追溯与可回归交付

需求 R-001..R-009 → 实现文件 / 测试套件 / 上线证据 / 复盘条件
```

## 2. 每项能力必须写清

- `owner`：谁负责（product-growth / product-data / data-platform / product-backend / compliance / engineering）
- `inputContract` / `outputContract`：输入输出契约
- `maturity`：initial / partial / mature + 说明
- `gaps`：已知缺口（诚实列出）
- `acceptanceTests`：哪些测试套件证明它
- `stageGate`：进入下一阶段的门禁（DoD，不是日历时间）

## 3. 新需求怎么挂目标

1. 从 `capabilities` 里挑一个能力；如果现有能力都不匹配，先补能力（写清 owner/契约/验收/门禁），不要先堆功能；
2. 用 `docs/templates/feature.md` 的「0. 目标对齐」节写：Goal ID、Capability ID、预期指标影响、验收测试/基线、不做什么、上线后复盘条件；
3. 在 `registry.json.requirements` 追加 R-xxx，填 `implementation` / `tests` / `releaseEvidence` / `reviewAfter`；
4. 未挂 Goal/Capability 或没有验收测试的需求，评审不通过；
5. 上线后按 `reviewAfter` 做 L4 复盘：保留 / 迭代 / 降级 / 下线；孤儿需求定期清理。

## 4. 目标 ID 变更规则

- `G-*` / `C-*` / `R-*` 只增不改；要废弃或换口径，在 `decisions` 追加 D-xxx，并在对应 entry 标 `status`（不删除历史）。
- 北极星指标基线以 `pipeline/growth/search-daily.json` 最新真实快照为准；缺失记 `no_data`，不伪造 0。

## 5. 当前缺口（诚实记录）

- 搜一搜搜索词/曝光/点击无 API，`search-daily.json` 多为 `no_data`；G-001 短期只能看累计用户/访问人数。
- 前沿官方源只接入 4 家；LLM 翻译依赖外部 key（无 key 走中文模板兜底）。
- 订阅 dispatch 暂无独立仿真自动化；L4 真实指标回写仍需后台快照。
- 历史功能（R-003..R-008）尚未全部补 L2 golden 基线；本次竖切示范为 R-001/R-002（前沿自动发布）。
