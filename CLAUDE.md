# CLAUDE.md — AI 入口

> 每次会话先读这个文件，再按需读取 `docs/` 下的对应文档。**不要凭记忆猜项目状态**。

## 一句话

微信小程序「AI模型排行」：聚合 LMArena 人类投票排行（Elo）+ 各厂商官方定价，帮开发者/从业者选模型。

## 关键事实

| 项 | 值 |
|---|---|
| 小程序 AppID | `wxa4d26fd9da38777a` |
| 云环境 | `cloud1-d7g5tmh916383e8b5` |
| GitHub 仓库 | `github.com/zzzl0805/ai-model-rankings` |
| 数据规模 | 12 大类 × 8 维度，约 4200 条 |
| 当前阶段 | 早期（累计 UV 33），目标 30 天到 500 |
| 主体类型 | 个人（已认证、已备案，2027-07 需年审）|

## 目录

```
miniprogram/          小程序代码（页面、组件、云函数）
pipeline/             数据管道（抓取、清洗、构建）
docs/                 项目文档（先读 docs/README.md）
.github/workflows/    每日自动更新流水线
```

## 常用命令

```bash
# 本地更新数据（爬虫优先，失败自动回退 HuggingFace）
cd pipeline && bash update.sh

# 只重建 rankings.js（不重新抓取）
cd pipeline && python3 build_rankings.py

# 自动更新健康检查（CI / data 分支 / CDN / 云端指针）
python3 scripts/health_check.py          # 约 5 秒，无需登录
python3 scripts/health_check.py --cloud  # 含云端指针，需开发者工具已登录

# 上传数据到云端（需开发者工具已登录）
# 1) 临时在 miniprogram/app.json 加 "pages/admin/admin"
# 2) 用 automator 调用 admin 页的 doUpload()（见 docs/ops/upload.md）
# 3) 移除 admin 页
```

## 数据链路（已全自动，勿手动干预）

```
每天 02:00  GitHub Actions
  ├─ 爬 arena.ai（被 Cloudflare 拦则回退 HuggingFace 官方数据集）
  ├─ 构建 → 强推 data 分支 + 打日期 tag vYYYY-MM-DD
  └─ 刷新 jsDelivr 缓存
        ↓
每天 03:00  syncRankings 云函数
  └─ 按日期 tag 从 jsDelivr 取数 → 上传云存储 → 更新数据库指针
        ↓
用户打开小程序 → getRankings 拿到签名链接 → 下载数据
```

## 铁律（踩过的坑，勿回归）

1. **数据不足 500 条时绝不覆盖 rankings.js**（`build_rankings.py` 已有安全阀，别拆）
2. **上传云存储必须用唯一路径**（`rankings-<日期>-<时间戳>.json`），同名覆盖会命中 CDN 旧缓存
3. **云函数超时不在 `config.json` 里生效**，必须在云开发控制台改（现在是 60 秒）
4. **腾讯云函数访问不了 GitHub Pages**，数据源用 jsDelivr + 日期 tag（分支 URL 会被缓存 12 小时）
5. **模型名保留括号变体**（`(High)`/`(Max)`），删掉会导致变体撞名
6. **厂商前缀剥离要看剩余部分**：`DeepSeek-V4.1`、`Qwen3.8` 里的厂商名属于模型名，不能剥
7. **arena.ai 切换维度会保留隐藏 table**，抓取必须只取可见 table

## 文档索引

| 你要做什么 | 先读 |
|-----------|------|
| 了解系统结构 | `docs/ARCHITECTURE.md` |
| 改数据管道/抓取 | `docs/DATA_PIPELINE.md` |
| 做新功能/优化 | `docs/ops/product-change-sop.md` + `docs/ROADMAP.md` + `docs/features/` 对应文档 |
| 发布小程序 | `docs/ops/release.md` |
| 排查线上问题 | `docs/TROUBLESHOOTING.md` |
| 知道为什么这么做 | `docs/DECISIONS.md` |


## 目标与测试铁律（2026-12-22 起，方法论迁移）

1. **无目标无验收不开发**：新需求先写 `docs/templates/feature.md` 的「0. 目标对齐」：Goal ID / Capability ID / 预期指标 / 验收测试与基线 / 不做什么 / 上线后复盘条件；未挂目标或未挂验收评审不通过。纯技术重构也必须说明服务哪个能力、拿什么测试证明不是无用功。
2. **能力先于功能**：目标/能力/需求唯一事实源是 `docs/goals/registry.json`（visions → goals → capabilities → requirements → tests → release evidence）；从能力地图挑需求，不临时堆功能；无目标贡献的孤儿需求定期清理。
3. **改什么必跑什么**：遵循 `testing/regression.config.json` 的脉冲矩阵（改哪类文件 → 必跑套件）；一键回归：
   - `python3 scripts/regression_runner.py --tier quick`（日常）
   - `python3 scripts/regression_runner.py --tier full`（版本迭代）
   - `python3 scripts/regression_runner.py --tier e2e`（上线前，含 L4 目标复盘 + cloud health）
   - 带改动感知：`python3 scripts/regression_runner.py --tier quick --changed-since HEAD~1`
   结果落盘 `reports/regression/`；SKIP 必须显式列出，上线门禁不得静默跳过；不达标/测试污染/外部并发写要阻断。
4. **新功能必须自带测试**：L1 模块/契约测试每次跑；影响核心目标/模型/prompt/核心数据的改动必须补 L2 golden（含人工基线与阈值，先有评测再改功能）和 goal_smoke（外部结果断言）；需求变更先改断言再改实现。
5. **测试四层与诚实边界**：L1 代码正确 / L2 目标级 golden 对比人工基线 / L3 变更脉冲回归门 / L4 上线后真实指标复盘（保留/降级/下线）；测试只证明写进断言的场景没回归，不证明没有未知 bug。详见 `docs/testing/README.md`。
6. **DoD 代替日历**：DoD 不达标不进下一阶段、不加新范围；Goal/Capability/Requirement ID 只增不改（变更写 `docs/goals/registry.json.decisions`）。
7. **UI 验收不靠截图**：UI 改动先冻结 tokens/组件规范；quick 必跑 `check_visual_tokens` + `check_quiet_ui`/`check_frontier_ui`；发版前跑一次 `visual_style_golden`（computed style/溢出/主 CTA 唯一，JSON 基线，环境失败非零退出不记 skip）；`check_pages` 78 页只在发版前跑一次（日常不重复全页 sweep）；截图只用于方向确认/异常排查，写 `/tmp` 不入库、不逐页读图；320/414 以静态规则+发版前可选抽查为准；DevTools/automator 串行不并发。详见 `docs/ops/product-change-sop.md` Gate 4。

## 工作约定

- **所有级别（含 L0）产品改动必须先读 `docs/ops/product-change-sop.md`，并在 Claude Code 中调用 `product-change-loop` skill**；所有级别（含 L0）都必须写产品设计 Brief + feature §0.4，L0 仅可跳过 §0.3 与多角色评审。首条回复写明级别和依据，分级理由写入功能文档或评审记录。
- **以 `docs/reviews/` 的 reviewer manifest 为准：N/N 全部返回且无 reject 才能开工；所有级别（含 L0）上线前必须有独立 Post-review。**
- **评审 no_go/reject 不是停止条件**：进入 REVISE 循环，按 must_change 改方案，登记 round+1 并重新评审，直到 go；只有登录/上游数据源/平台规则/用户数据口径这类硬阻塞才停。
- **所有级别（含 L0）新需求/优化必须先写文档**（用 `docs/templates/feature.md`），再改代码
- 改动涉及数据管道时，同步更新 `docs/DATA_PIPELINE.md`
- 做出重大技术选择时，在 `docs/DECISIONS.md` 追加一条 ADR
- 功能上线后，更新 `docs/ROADMAP.md` 的状态

## 技能路由与证据（2027-01-01 起，硬门禁）

- **所有级别（含 L0）产品改动先由 `product-lead` 路由**：feature 文档必须有 `## 0.1 技能路由`（主导技能 `product-lead` + `本次启用技能`，含 `product-change-loop`）和 `## 0.2 技能证据`；无路由不进入评审/实现。所有级别（含 L0）强制产品设计 Brief + §0.4；L0 仅可跳过 §0.3 与多角色评审，但**任何经 release.sh 上传的版本仍需最小 feature 路由 + review/Post-review 记录**，release 门禁不豁免。
- **UI 改动强制**：`role-ui-designer` + `ui-design-system`；必须有 `reports/ui-qa/v<major.minor>.json`（skills / 390+320 viewports / screenshots / measurements / contrast / golden run 或 waiver / Post-review pass）。设计评审用 UI 设计师角色，不用 general-purpose 顶替。
- **领域强制（按路径）**：订阅/推送/云函数改动强制 `subscription-ops`；`package-ai`/小微/handoff/frontier 自动管道改动强制 `ai-product-eval`；落地页/榜单/SEO 入口改动强制 `landing-page-review`；UV/增长实验强制 `growth-experiment`。
- **门禁**：`scripts/release.sh` 在上传前跑 `node scripts/check_skill_evidence.js <version>`；quick 回归含 `skill-evidence-contract`；缺证据不能上传。Post-review 通过后 review 文档必须保留独立一行 `Post-review: pass`（机器标记，不靠自然语言解析）。不要在所有 Edit/Write 上加 hook，只在发布/回归和 UI QA 产物上硬卡。

## 产品七问门禁（2027-01-01 起，L1+ 硬门禁）

- **L1+ feature 必须填写 `## 0.3 产品七问`**：用户与场景、价值主张与定位、核心体验闭环、内容/数据质量与信任、留存与理由、增长与分发、商业化与护城河；状态只允许 `[已明确]/[待验证假设]/[不适用]`，待验证须写验证方式与可测信号，不适用须写具体原因；规则唯一事实源 `docs/ops/product-change-sop.md §3.1`，skill 见 `.claude/skills/product-gates/SKILL.md`。
- **门禁**：`node scripts/check_product_gates.js <version>` 在 `scripts/release.sh` 上传前强制运行（位于 check_skill_evidence 后、check_pages/upload 前）；quick 回归含 `product-gates-contract`（`--contract --self-test`）；所有级别均校验 §0.4+产品设计 Brief（含 L0），L0 仅跳过 §0.3 并继续校验级别/依据/路径。
- **模板**：`docs/templates/feature.md` 的 `## 0.3 产品七问` 占位（`级别：L?`、`[状态]`）必须替换后才可通过；外部 PM skills 仅作 `references/pm-frameworks.md` 自有摘要参考，不 vendor、不整仓依赖。

## 产品设计 Brief 流程（2027-01-02 起，所有级别硬门禁）

- **用户给方向默认先做产品设计**：用户给想法/方向/优化/重设计/实现/流程固化时，默认走 `product-design-brief`（`.claude/skills/product-design-brief/SKILL.md`）：产品专家补全判断/方案/取舍/边界/验证，写 `docs/product/YYYY-MM-DD-<主题>.md`（模板 `docs/templates/product-brief.md`，五段+验证记录），再写 feature §0.4；不把原话当施工单，也不先把问题丢回用户。
- **禁止访谈依赖**：本项目不安排访谈/问卷/联系用户（不安排用户访谈），也不要求用户提供研究样本；验证只用现有代码/数据、公开资料/竞品、原型走查、微信后台路径、人工快照、可测指标、回归/门禁/命令。缺失访谈不是问题，要求访谈才是问题。
- **所有级别（含 L0）强制 Brief + §0.4**：feature 必须有 `## 0.4 产品设计 Brief 与方向对齐` 七字段并链接版本匹配的 Brief；L0 仅可跳过 §0.3 与多角色评审，不豁免 Brief/§0.4/Gate 2 预检/固定审查；不保留“按字面小改”豁免。
- **门禁与评审**：Gate 2 前运行 `node scripts/check_product_gates.js <version>`（生成 `reports/product-gates/v<version>.txt`）并在 feature §0.2/review 记录实际输出；review 必须含 `产品设计 Brief：`、`Gate 2 预检：... PRODUCT_GATES_OK`、`方向对齐审查：...`、`非访谈验证审查：...`；规则唯一事实源 `docs/ops/product-change-sop.md §3.2`。

