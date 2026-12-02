# 产品改动 SOP · 独立评审记录

> 日期：2026-12-02
> 对象：`docs/ops/product-change-sop.md` + `.claude/skills/product-change-loop/SKILL.md`
> 级别：L1（流程文档）

## 评审结论

- verdict：`approve_with_changes`
- 主要 must_change：
  1. Gate 2 必须是可执行的 manifest + N/N 屏障 + schema，不接受文字门禁
  2. 删除“没有评审就降级为 L0”的绕过
  3. must_change 是实现范围增量，不是实现范围本身
  4. 补充 L0/L1 五问与分级记录
  5. 补充 review workflow / schema / gate checklist / reviewer prompts
  6. 统一评审记录到 `docs/reviews/`，SOP 为唯一事实源
  7. CLAUDE.md 的文档规则限定 L1+，并指向 N/N manifest

## 修订结果

- `.claude/skills/product-change-loop/references/` 已补齐四份执行文件
- SOP Gate 2/3/5、工具和停止条件已按 must_change 修正
- `docs/templates/review.md` 增加 manifest、逐评审者、convergence、Post-review
- `CLAUDE.md` 已挂强制入口与 N/N 规则

## 局限

- 评审一返回即开始修订，未等待全量 N/N；这是流程本身要避免的，后续以 SOP 为准。
