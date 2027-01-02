---
name: ux-ui-review
description: UX 研究与界面审查：persona/journey/可用性测试/信息架构；适用于核心 5 页与微信原生体验审查。
---

> **本项目规则（2027-01-02）**：不安排用户访谈/问卷/联系用户，也不要求用户提供研究样本；仅可整理用户主动提供的现成材料，不生成访谈计划/招募/问卷。以下外部方法中与访谈/问卷/招募/可用性测试冲突的步骤一律跳过；验证只用现有代码/数据、公开资料/竞品、原型走查、微信后台路径、人工快照、可测指标、回归/门禁。

> 来源：alirezarezvani/claude-skills · product-team/ux-researcher-designer（MIT，commit a360dba）。本项目适配：微信小程序优先遵循微信设计规范，不套 Apple HIG；不假设已有外部调研数据。

# UX Researcher & Designer

Generate user personas from existing data/public research, create journey maps, review prototypes without user testing, and synthesize existing materials into actionable recommendations（本项目不安排访谈/问卷/联系用户/招募/可用性测试）.

---

## Table of Contents

- [Trigger Terms](#trigger-terms)
- [Workflows](#workflows)
  - [Workflow 1: Generate User Persona](#workflow-1-generate-user-persona)
  - [Workflow 2: Create Journey Map](#workflow-2-create-journey-map)
  - [Workflow 3: 原型走查与现有数据评审](#workflow-3-plan-usability-test)
  - [Workflow 4: Synthesize Research](#workflow-4-synthesize-research)
- [Tool Reference](#tool-reference)
- [Quick Reference Tables](#quick-reference-tables)
- [Knowledge Base](#knowledge-base)

---

## Trigger Terms

Use this skill when you need to:

- "create user persona"
- "generate persona from data"
- "build customer journey map"
- "map user journey"
- "review prototype with existing data"
- "public research / existing data review"
- "analyze user research"
- "synthesize interview findings"
- "identify user pain points"
- "define user archetypes"
- "calculate research sample size"
- "create empathy map"
- "identify user needs"

---

## Workflows

### Workflow 1: Generate User Persona

**Situation:** You have existing data (analytics, public research, user-provided materials) and need a research-backed persona.

**Steps:**

1. **Prepare user data**

   Required format (JSON):
   ```json
   [
     {
       "user_id": "user_1",
       "age": 32,
       "usage_frequency": "daily",
       "features_used": ["dashboard", "reports", "export"],
       "primary_device": "desktop",
       "usage_context": "work",
       "tech_proficiency": 7,
       "pain_points": ["slow loading", "confusing UI"]
     }
   ]
   ```

2. **Run persona generator**
   ```bash
   # Human-readable output
   python scripts/persona_generator.py

   # JSON output for integration
   python scripts/persona_generator.py json
   ```

3. **Review generated components**

   | Component | What to Check |
   |-----------|---------------|
   | Archetype | Does it match the data patterns? |
   | Demographics | Are they derived from actual data? |
   | Goals | Are they specific and actionable? |
   | Frustrations | Do they include frequency counts? |
   | Design implications | Can designers act on these? |

4. **Validate persona**

   - Show to 3-5 real users: "Does this sound like you?"
   - Cross-check with support tickets
   - Verify against analytics data

5. **Reference:** See `references/persona-methodology.md` for validity criteria

---

### Workflow 2: Create Journey Map

**Situation:** You need to visualize the end-to-end user experience for a specific goal.

**Steps:**

1. **Define scope**

   | Element | Description |
   |---------|-------------|
   | Persona | Which user type |
   | Goal | What they're trying to achieve |
   | Start | Trigger that begins journey |
   | End | Success criteria |
   | Timeframe | Hours/days/weeks |

2. **Gather journey data**

   Sources:
   - 现有 session recordings/analytics/support tickets/公开资料（本项目中访谈步骤已停用）
   - Session recordings
   - Analytics (funnel, drop-offs)
   - Support tickets

3. **Map the stages**

   Typical B2B SaaS stages:
   ```
   Awareness → Evaluation → Onboarding → Adoption → Advocacy
   ```

4. **Fill in layers for each stage**

   ```
   Stage: [Name]
   ├── Actions: What does user do?
   ├── Touchpoints: Where do they interact?
   ├── Emotions: How do they feel? (1-5)
   ├── Pain Points: What frustrates them?
   └── Opportunities: Where can we improve?
   ```

5. **Identify opportunities**

   Priority Score = Frequency × Severity × Solvability

6. **Reference:** See `references/journey-mapping-guide.md` for templates

---

### Workflow 3: 原型走查与现有数据评审（不安排 usability test）

**Situation:** 用现有数据/公开资料/原型走查验证设计（不接触真实用户；本项目不安排 usability test）。

**Steps:**

1. **Define research questions**

   Transform vague goals into testable questions:

   | Vague | Testable |
   |-------|----------|
   | "Is it easy to use?" | "Can users complete checkout in <3 min?" |
   | "Do users like it?" | "Will users choose Design A or B?" |
   | "Does it make sense?" | "Can users find settings without hints?" |

2. **Select method**

   | Method | Participants | Duration | Best For |
   |--------|--------------|----------|----------|
   | 现有数据/公开资料 | 公开来源/日志 | — | 仅作假设并标注来源 |
   | 公开资料/现有数据 | 公开来源/日志 | — | 形成假设并标注来源 |
   | 原型走查（团队自查） | — | — | 发现明显问题，不替代用户研究 |

3. **用现有数据/公开资料/原型走查核对**

   把问题拆成可核对的证据项（不设计任务脚本、不招募用户）：
   - 现有数据/日志指标
   - 公开评价与公开研究
   - 原型走查（团队自查）
   - 用户主动提供的现成材料（如有）

4. **定义证据与缺口**

   | 证据来源 | 日期 | 结论/假设 | 缺口 |
   |---|---|---|---|
   | 现有数据/公开资料/原型走查 | 标注日期 | 事实或假设 | 待验证项 |

5. **原型走查记录**

   - 团队按现有数据/公开资料核对原型
   - 记录可用性问题、严重度、依据来源
   - 不编造用户数量、完成率或满意度

6. **Reference:** `references/usability-testing-frameworks.md` 仅作问题分类/严重度参考；本项目不安排用户测试/访谈/问卷/招募/同意书

---

### Workflow 4: Synthesize Research

**Situation:** You have existing materials (public data, analytics, observations) and need actionable insights.

**Steps:**

1. **Code the data**

   Tag each data point:
   - `[GOAL]` - What they want to achieve
   - `[PAIN]` - What frustrates them
   - `[BEHAVIOR]` - What they actually do
   - `[CONTEXT]` - When/where they use product
   - `[QUOTE]` - Direct user words

2. **Cluster similar patterns**

   ```
   User A: Uses daily, advanced features, shortcuts
   User B: Uses daily, complex workflows, automation
   User C: Uses weekly, basic needs, occasional

   Cluster 1: A, B (Power Users)
   Cluster 2: C (Casual User)
   ```

3. **Calculate segment sizes**

   | Cluster | Users | % | Viability |
   |---------|-------|---|-----------|
   | Power Users | 18 | 36% | Primary persona |
   | Business Users | 15 | 30% | Primary persona |
   | Casual Users | 12 | 24% | Secondary persona |

4. **Extract key findings**

   For each theme:
   - Finding statement
   - Supporting evidence (quotes, data)
   - Frequency（公开来源/现有数据出现次数）
   - Business impact
   - Recommendation

5. **Prioritize opportunities**

   | Factor | Score 1-5 |
   |--------|-----------|
   | Frequency | How often does this occur? |
   | Severity | How much does it hurt? |
   | Breadth | How many users affected? |
   | Solvability | Can we fix this? |

6. **Reference:** See `references/persona-methodology.md` for analysis framework

---

## Tool Reference

### persona_generator.py

Generates data-driven personas from user research data.

| Argument | Values | Default | Description |
|----------|--------|---------|-------------|
| format | (none), json | (none) | Output format |

**Sample Output:**

```
============================================================
PERSONA: Alex the Power User
============================================================

📝 A daily user who primarily uses the product for work purposes

Archetype: Power User
Quote: "I need tools that can keep up with my workflow"

👤 Demographics:
  • Age Range: 25-34
  • Location Type: Urban
  • Tech Proficiency: Advanced

🎯 Goals & Needs:
  • Complete tasks efficiently
  • Automate workflows
  • Access advanced features

😤 Frustrations:
  • Slow loading times (14/20 users)
  • No keyboard shortcuts
  • Limited API access

💡 Design Implications:
  → Optimize for speed and efficiency
  → Provide keyboard shortcuts and power features
  → Expose API and automation capabilities

📈 Data: Based on 45 users
    Confidence: High
```

**Archetypes Generated:**

| Archetype | Signals | Design Focus |
|-----------|---------|--------------|
| power_user | Daily use, 10+ features | Efficiency, customization |
| casual_user | Weekly use, 3-5 features | Simplicity, guidance |
| business_user | Work context, team use | Collaboration, reporting |
| mobile_first | Mobile primary | Touch, offline, speed |

**Output Components:**

| Component | Description |
|-----------|-------------|
| demographics | Age range, location, occupation, tech level |
| psychographics | Motivations, values, attitudes, lifestyle |
| behaviors | Usage patterns, feature preferences |
| needs_and_goals | Primary, secondary, functional, emotional |
| frustrations | Pain points with evidence |
| scenarios | Contextual usage stories |
| design_implications | Actionable recommendations |
| data_points | Sample size, confidence level |

---

## Quick Reference Tables

### Research Method Selection

| Question Type | Best Method | Sample Size |
|---------------|-------------|-------------|
| "What do users do?" | Analytics, observation | 100+ events |
| "Why do they do it?" | 现有数据/公开研究（不安排访谈） | 公开来源/现有日志 |
| "How well can they do it?" | 现有数据/公开资料 | 公开来源/现有日志 |
| "What do they prefer?" | 现有数据/已有 A/B 记录 | 现有记录 |
| "What do they feel?" | 现有日志/公开研究 | 公开来源/现有日志 |

### Persona Confidence Levels

| Sample Size | Confidence | Use Case |
|-------------|------------|----------|
| 公开来源/现有日志 | Low | Exploratory |
| 多份现有数据/公开资料 | Medium | Directional |
| 多来源交叉验证的现有数据/公开资料 | High | Production（仅作假设强度，不代表用户样本） |

### Usability Issue Severity

| Severity | Definition | Action |
|----------|------------|--------|
| 4 - Critical | Prevents task completion | Fix immediately |
| 3 - Major | Significant difficulty | Fix before release |
| 2 - Minor | Causes hesitation | Fix when possible |
| 1 - Cosmetic | Noticed but not problematic | Low priority |

### 公开研究/现有材料整理提纲（不用于访谈）

| Type | Example | Use For |
|------|---------|---------|
| Context | "Walk me through your typical day" | Understanding environment |
| Behavior | "Show me how you do X" | Observing actual actions |
| Goals | "What are you trying to achieve?" | Uncovering motivations |
| Pain | "What's the hardest part?" | Identifying frustrations |
| Reflection | "What would you change?" | Generating ideas |

---

## Knowledge Base

Detailed reference guides in `references/`:

| File | Content |
|------|---------|
| `persona-methodology.md` | 现有数据/公开资料来源的 persona 方法（不安排访谈/问卷/招募） |
| `journey-mapping-guide.md` | 现有数据/公开资料来源的旅程图指南（不安排访谈） |
| `example-personas.md` | 示意 persona 模板（非真人研究） |
| `usability-testing-frameworks.md` | 问题分类/严重度参考（不安排用户测试/访谈/招募/同意书） |

---

## Validation Checklist

### Persona Quality
- [ ] Based on 20+ users (minimum)
- [ ] At least 2 data sources (quant + qual)
- [ ] Specific, actionable goals
- [ ] Frustrations include frequency counts
- [ ] Design implications are specific
- [ ] Confidence level stated

### Journey Map Quality
- [ ] Scope clearly defined (persona, goal, timeframe)
- [ ] Based on existing data/public sources, not assumptions
- [ ] All layers filled (actions, touchpoints, emotions)
- [ ] Pain points identified per stage
- [ ] Opportunities prioritized

### 现有材料评审质量
- [ ] Research questions are testable
- [ ] Tasks are realistic scenarios, not instructions
- [ ] 不使用参与者数量门槛；以现有数据/公开来源/原型走查质量为准
- [ ] Success metrics defined
- [ ] Findings include severity ratings

### Research Synthesis Quality
- [ ] Data coded consistently
- [ ] Patterns based on 3+ data points
- [ ] Findings include evidence
- [ ] Recommendations are actionable
- [ ] Priorities justified

## Related Skills

- **UI Design System** (`product-team/ui-design-system/`) — Research findings inform design system decisions
- **Product Manager Toolkit** (`product-team/product-manager-toolkit/`) — 仅参考现有材料分析结构（本项目不安排访谈）
