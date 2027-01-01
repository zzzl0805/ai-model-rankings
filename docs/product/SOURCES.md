# 产品工具箱来源与许可证

安装日期：2026-12-31

| 来源仓库 | commit | 许可证 | 本项目使用 |
|---|---|---|---|
| `anthropics/knowledge-work-plugins` | `cda82fc` | Apache-2.0 | `pm-write-spec`、`pm-metrics-review`、`pm-competitive-brief`、`pm-roadmap-update`、`pm-synthesize-research`、`_shared/CONNECTORS.md` |
| `deanpeters/Product-Manager-Skills` | `222e27f` | **CC BY-NC-SA 4.0**（以 `docs/product/licenses/deanpeters-Product-Manager-Skills-LICENSE` 为准；此前误记为 MIT，2027-01-01 更正） | `pm-positioning`、`pm-discovery`（含 template/interview-prep/workshop-facilitation 参考） |
| `msitarzewski/agency-agents` | `fd23acf` | MIT | `role-ui-designer`、`role-ux-researcher`、`.claude/agents/{product-manager,ui-designer,ux-researcher}.md` |
| `alirezarezvani/claude-skills` | `a360dba` | MIT | `growth-experiment`、`landing-page-review`、`ux-ui-review`、`ui-design-system` |
| `sickn33/agentic-awesome-skills` | `c166e685`（筛选文件来自 2026-12-31 HEAD） | MIT（仓库）；`ai-product` 源文件标注 Apache-2.0（上游 vibeship-spawner-skills） | `ai-product-eval`、`product-design-review`（含 design-ux/design-how-ui-review 参考） |
| `VoltAgent/claude-code-skills` | `0a51e4a` | MIT | 作为聚合索引参考；实际 PM skills 取自其指向的 Dean Peters 仓库 |

## 本项目做的适配

- 所有技能 frontmatter 改成项目内唯一的 `name` + 中文 `description`，方便按中文任务触发。
- Anthropic 技能里的外部连接器引用改为 `../_shared/CONNECTORS.md`；不假设 Slack/Jira/Figma 已连接。
- `landing-page-review` 只借用落地页/SEO/文案方法，不生成 Next.js/Tailwind；小程序页面用 WXML/WXSS。
- 微信小程序优先遵循微信设计规范，不套 Apple HIG；`ux-ui-review` 里的方法按小程序场景使用。
- 不复制五个仓库的全量技能（尤其 sickn33 4,000+ / alirezarezvani 400+）；只保留本次选中的 SKILL 及必要参考/脚本。
- `product-lead` 为本项目自写的主脑路由，优先级高于借用技能的输出格式。

## 更新方式

1. 在 `/Users/hanzilong/Code/product-skills-research/` 重新 clone/更新来源仓库；
2. 只把需要更新的 SKILL/参考文件复制到 `.claude/skills/`，保持上述 `name` 与来源说明；
3. 更新本文件 commit 与日期；不要引入外部工具硬依赖或全量技能。

## UI 品牌语言研究（2027-01-01）

| 来源仓库 | commit | 许可证 | 本项目使用 |
|---|---|---|---|
| `VoltAgent/awesome-design-md` | `990a5dc` | MIT（Copyright (c) 2026 VoltAgent；文本见 `docs/product/licenses/awesome-design-md-LICENSE`） | 仅作为 Linear 品牌语言的研究参考（`design-md/linear.app/DESIGN.md`）；第三方分析，非 Linear 官方、无背书；不复制 Linear logo/专有字体/截图，不把 DESIGN.md 原文搬进仓库；高保真原型留在 `ai-ui-lab` 不入库 |


## 产品七问参考库（2027-01-01）

| 来源仓库 | commit | 许可证 | 本项目使用 |
|---|---|---|---|
| `phuryn/pm-skills` | 未固定（未 vendor；仅链接/自有摘要） | MIT（仓库 README 标注；使用前以仓库 LICENSE 为准） | `.claude/skills/product-gates/references/pm-frameworks.md` 方法索引参考，不复制原文/不 vendor 代码 |
| `deanpeters/Product-Manager-Skills` | `222e27f` | CC BY-NC-SA 4.0（见 `docs/product/licenses/deanpeters-Product-Manager-Skills-LICENSE`） | 仅方法索引参考；不复制原文/不 vendor 新代码；既有借用技能沿用原记录 |
| `product-on-purpose/pm-skills` | 未固定（未 vendor；仅链接/自有摘要） | Apache 2.0（仓库 README 标注；使用前以仓库 LICENSE 为准） | 产品七问参考库方法索引（Triple Diamond 等），不复制原文/不 vendor 代码 |
