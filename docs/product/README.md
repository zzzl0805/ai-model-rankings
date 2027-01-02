# 产品工具箱（Product Kit）

这是给 Claude Code 用的「产品部小工具箱」：**1 个主脑 `product-lead` + 按需借用几个技能/角色**。它只产出产品分析、PRD、定位、增长实验等文档，不直接改小程序代码；代码/数据/发布改动仍走 `product-change-loop`。

## 怎么用

在 Claude Code 里直接说任务，或显式点名：

- “用 product-lead 帮我看下个版本该做什么 → 写一份 PRD”
- “用 product-lead 做一次周指标复盘”
- “用 pm-positioning 重新定位我们的产品”
- “用 growth-experiment 设计两个适合 UV 33 阶段的实验”
- “用 landing-page-review 审 59 个落地页”
- “让 ui-designer 审一下核心 5 页”
- “用 product-design-review 做上线前评审”

产物默认写到 `docs/product/`。**用户给想法/方向/优化/重设计/实现时，默认先走 `product-design-brief` 写五段产品设计 Brief（模板 `docs/templates/product-brief.md`），再写 feature §0.4；不安排访谈/问卷/联系用户（不安排用户访谈），也不要求用户提供研究样本。**

## 技能清单

| 技能 | 来源 | 用途 |
|---|---|---|
| `product-lead` | 本项目 | 主脑：判断任务、路由、统一输出 |
| `product-design-brief` | 本项目 | 默认方向→产品设计 Brief（五段+验证记录；禁止访谈依赖；所有级别 §0.4） |
| `pm-write-spec` | Anthropic knowledge-work-plugins | PRD / feature spec |
| `pm-metrics-review` | Anthropic knowledge-work-plugins | 指标复盘 |
| `pm-competitive-brief` | Anthropic knowledge-work-plugins | 竞品简报 |
| `pm-roadmap-update` | Anthropic knowledge-work-plugins | 路线图/RICE |
| `pm-synthesize-research` | Anthropic knowledge-work-plugins | 研究综合 |
| `pm-positioning` | Dean Peters `Product-Manager-Skills` | 定位工作坊 |
| `pm-discovery` | Dean Peters `Product-Manager-Skills` | Discovery 流程 |
| `growth-experiment` | alirezarezvani/claude-skills | 实验设计 |
| `landing-page-review` | alirezarezvani/claude-skills | 落地页/SEO 审查 |
| `ux-ui-review` | alirezarezvani/claude-skills | UX 研究与体验审查 |
| `ui-design-system` | alirezarezvani/claude-skills | 设计系统/handoff |
| `ai-product-eval` | sickn33/agentic-awesome-skills | AI 产品评测 |
| `product-design-review` | sickn33/agentic-awesome-skills | 产品设计评审 |
| `role-ui-designer` / `.claude/agents/ui-designer.md` | msitarzewski/agency-agents | UI 设计师角色 |
| `role-ux-researcher` / `.claude/agents/ux-researcher.md` | msitarzewski/agency-agents | UX 研究员角色 |
| `.claude/agents/product-manager.md` | msitarzewski/agency-agents | 产品经理角色 |

## 目录

- `.claude/skills/<skill>/SKILL.md`：技能指令
- `.claude/agents/<role>.md`：角色 subagent
- `docs/product/`：产品产物
- `docs/product/SOURCES.md`：来源、commit、许可证与更新方式

## 已跑的实测样本

`/Users/hanzilong/Code/product-skills-research/outputs/` 有五家分别对「AI模型排行」的实测输出，可对照风格挑选。
