# 路线图

> 目标/能力/需求唯一事实源：[docs/goals/registry.json](./goals/registry.json)；测试与一键回归：[docs/testing/README.md](./testing/README.md)。

> 最后更新：2026-11-20

## 北极星指标

**30 天内累计独立访客（UV）从 33 → 500**

验收线：**350 UV + 100 个收藏/回访 + 3 个可复用渠道**（500 是拉伸目标）

---

## 当前状态（2026-11-16）

| 指标 | 数值 |
|------|------|
| 累计 UV | 33 |
| 数据条目 | 4200（12 大类 × 8 维度）|
| 数据更新 | 全自动，每日 |
| 微信认证 | ✅ 已认证（2027-07 到期）|
| 备案 | ✅ 已备案 |
| 变现 | 无（暂不做）|

---

## ✅ v1.0 已完成

### 数据与基础设施
- [x] LMArena 12 大类 × 8 维度抓取
- [x] 国产模型官方定价抓取（智谱 / Kimi / 阿里）
- [x] 云端数据分发（云存储 + 签名链接）
- [x] **全自动更新链路**：GitHub Actions → data 分支 + tag → jsDelivr → syncRankings 云函数
- [x] HuggingFace 备用数据源（Cloudflare 拦截时自动切换）
- [x] 数据安全阀（<500 条拒绝覆盖）

### 小程序功能
- [x] 排行页（分类 / 维度 / 搜索 / 排序）
- [x] 模型详情页（多维评分、定价、点评）
- [x] 对比页（最多 3 个模型）
- [x] 成本计算器
- [x] 场景推荐
- [x] 方法论说明

### 增长基建（2026-11-16 完成，待发布）
- [x] 首页 / 详情页 / 对比页分享（转发 + 朋友圈）
- [x] 分享标题动态带榜单结论
- [x] 对比页分享带模型名
- [x] 首页深链 `?category=&dim=`
- [x] 详情页「看完整排行」出口 + 返回兜底 + 数据更新时间
- [x] 首访黑遮罩 → 顶部提示条
- [x] 下拉刷新
- [x] 列表可读性（名字/变体拆分、置信度标签精简）

---

## ✅ v1.1「增长版」（已实现，待发布）

**目标**：让每一次浏览都能产生可转述、可分享的结论。

| # | 功能 | 增长杠杆 | 状态 |
|:--:|------|---------|:---:|
| 1 | 国产/海外视角切换 | 传播 + 差异化 | ✅ |
| 2 | 一句话结论卡 | 传播 | ✅ |
| 3 | 排名变化（↑↓ 箭头 + 新上榜）| 留存 | ✅ |
| 4 | 场景快捷入口（仅跳转）| 激活 | ✅ |
| 5 | ~~收藏 + 最近查看~~ | 留存 | ✅ 转入 v1.3 实现 |
| 6 | ~~渠道埋点~~ | 度量 | ⏸ 后置（样本太小）|

详细方案见 [features/v1.1-growth.md](./features/v1.1-growth.md)

> 评审修正：跨类目 Elo 尺度不可比（webdev 中位 1474 vs text 1360），场景入口**只做跳转不做合并**。

---

## ✅ v1.3「留存版」（2026-11-21 已发布）

**目标**：留下资产，让用户下次有问题时第一个想到我们。

| # | 功能 | 状态 |
|:--:|------|:---:|
| 1 | 收藏 + 「我的」页 + 排名/价格变化快照 | ✅ |
| 2 | 对比组保存 / 命名 / 载入 / 分享带组名 | ✅ |
| 3 | 计算记录（最近 10 条）| ✅ |
| 4 | 页面标题关键词化（利于搜一搜）| ✅ |
| 5 | 3 个榜单落地页（编程/国产/图片）| ✅ 物理页面，已接入首页入口 |
| 6 | 榜单图片 / 对比图片（Canvas）| ✅ 榜单 / 详情 / 对比三种海报，均带小程序码 |

详细方案见 [features/v1.3-retention.md](./features/v1.3-retention.md)

---

## 🚧 v1.4「模型档案」版（v1.4.0 已上传，待提审 2026-11-21）

## 🚧 v1.5「纯搜索」版（v1.5.0 已上传，待提审 2026-11-24）

**目标**：不依赖公众号/分享/主动推送，用固定搜索落地页获取自然流量。

| # | 内容 | 状态 |
|:--:|------|:---:|
| 1 | 20 个模型固定页 + 8 个系列页 | ✅ |
| 2 | 预算选型页（场景 × 月预算 → 3 推荐） | ✅ |
| 3 | 首页/详情/推荐内链 | ✅ |
| 4 | 7/30 日趋势、周报 | ⏸ 数据口径/快照问题，v1.5.1 |
| 5 | 内容接入 submitPages | ❌ 个人主体不满足准入 |



**目标**：详情页从「排行榜的一行」升级为「决策卡 + 轻档案」。

| # | 功能 | 状态 |
|:--:|------|:---:|
| 1 | 5 个 tab（新增「我的」） | 🚧 |
| 2 | 详情页 8 分区重构（身份/规格/价格/榜单/历程/竞品） | 🚧 |
| 3 | 66 个头部模型档案（公司/系列/规格/来源） | 🚧 |
| 4 | Agent 净提升率、价格单位、厂商/展示名修正 | 🚧 |
| 5 | 公司页/更多历程/价格单位细分 | ⏳ 后续 |

方案见 [features/v1.4-model-profiles.md](./features/v1.4-model-profiles.md)

---

## ⏸ v1.2「传播版」（待 v1.1 上线后）

| # | 功能 | 前置条件 |
|:--:|------|---------|
| 6 | 榜单海报（Canvas + 小程序码）| 先验证个人主体 `getUnlimited` 权限 |
| 7 | 预算筛选（「100 元/月能用的模型」）| 先补齐 178 个无价模型 |
| 8 | 排名变化（本周上升/下降）| 需建立每日快照归档 |

---

## 🎯 增长作战路线（非代码）

| 路线 | 内容 | 谁来执行 |
|------|------|---------|
| A | 分享基建 | ✅ 已完成（待发布）|
| B | 1 对 1 私聊 + 垂直社群 | 需要作者本人 |
| C | 公众号 3 篇数据文 | 作者发布，AI 准备素材 |
| D | 互推 + 海报 + 朋友圈 | 部分需要技术实现 |

**止损线**：
- Day 7 累计 <60 → 只查分享链路和落地页
- Day 14 <150 → 停 SEO/海报/新功能，全部转私聊/群/互推
- Day 30 <250 → 接受不达标，KPI 改为留存和可复用渠道，**不要投广告补救**

---

## 待决策

- [ ] 国产模型定义（建议按厂商注册地）
- [ ] 场景分类映射（写代码→编程+WebDev 等）
- [ ] 埋点是否启用（需后台配置 4 个事件名）

---

## 🚧 v1.17 开源雷达（2026-12-08，体验版）

**目标**：在首页首屏提供 GitHub 开源项目目录，按 Star 筛选/排序，帮用户发现工具型项目。

| # | 内容 | 状态 |
|:--:|------|:---:|
| 1 | 首页 masthead 高对比入口（88rpx，首屏） | ✅ 体验版 |
| 2 | 单页雷达：分类/最低 Star/搜索/排序 + 行内 sheet + 复制仓库地址 | ✅ 体验版 |
| 3 | 60 个仓库静态快照（5 类 × 12），`noteZh` 由本站编写 | ✅ 数据已生成 |
| 4 | `check_radar` + 45 页门禁 | ✅ |
| 5 | 每日云刷新 | ✅ v1.18.0（只刷数字字段；内容随 approved 冻结） |

**合规限制**：只展示仓库名/Star/语言/许可证/最近推送/本站中性备注；不转载 GitHub 描述/话题；不提供下载/安装/外链；只上传体验版，不提审，等平台预审结论。

---

## 🚧 v1.18.0 开源雷达每日更新 + 核心介绍（2026-12-09）

- 每日 CI 只刷新 Star/Forks/语言/许可证/最近推送；内容来自 `pipeline/radar.approved.json`。
- 60 个项目补 `introZh`（2 分句、40–160 字、中性表述），详情 sheet 展示。
- `merge-radar` / `radar.run.json` / `radar.approved.json` / `radar.disabled` / 客户端 contentHash 校验。
- 只上传体验版，不提审；平台预审结论前不公开。
- 首页视觉精修拆到 v1.18.1（见 `docs/features/v1.18.1-home-visual.md`）。


## v2.12（2026-12-27）：线索雷达可见化 + 官方源再扩容 + 链路验证 + L4
- 状态：实现/验证完成，待部署 syncRankings/getRankings、Post-review 复核、上传 v2.12.0 体验版。
- 前沿页新增「线索」分段（仅 leadOnly 未核实线索）；候选载荷独立 revision 经 publish→sync→客户端；官方源扩 Mistral AI/ByteDance Seed optional；verify/L4 脚本与报告；详见 `docs/features/v2.12-frontier-radar-visible-more-sources.md`。


## v2.13（2026-12-28）：微信小微 AI 能力接入（Beta）
- 状态：已上传体验版 v2.13.2（未提审）；独立分包 package-ai/skills/model-rank + 4 个只读 API + 离线快照；v2.13.2 修复 v2.13.1 官方微信评测页面有效性 16/综合 7：函数式 handoff + payload 行直接渲染 + pageMetadata 账号卡片 + frontier agent 视图；Post-review pass；官方微信评测 **通过**（`aud_wxa4d26fd9da38777a_55n132yr`）：综合 96 / 服务交付 95 / 交互体验 100 / 性能质量 100 / 场景覆盖 100（页面有效性 100、登录授权 100；仅多轮首轮隐藏预算约束 10 项扣分）。
- v2.13.1 教训：handoff 未配置导致 65 次页面有效性失败、48 条未配置账号卡片；未注册 public_data 需在 SKILL 能力内且不依赖模型参数偏好。
- 详见 `docs/features/v2.13-wechat-ai-skill.md`、`docs/features/v2.13.2-ai-handoff-account-card.md`。


## v2.14（2026-12-29~30）：Superdesign · Product System 全站 UI 升级
- 状态：代码/静态/VM/回归完成（quick 20/20、full 26/26），**未上传**；运行时 `check_pages`/`visual_style_golden` 与体验版上传暂停（用户要求不占用主屏，不启动开发者工具抢屏）。
- 全站升级：App 共享 `sd-*` 契约（白表面卡/深蓝 hero/44px 胶囊与分段/方形排名徽章/线性图标）+ 排行页完整结构（displayModels 唯一源、Top1 深蓝卡、Top2/3、洞察卡、12 类目/可用维度横滑、320 规则）+ frontier/recommend/mine/detail/59 落地页/7 榜单场景/package-frontier/radar/compare/calculator/budget/methodology/about/privacy 样式覆写。
- 包体：`packOptions.ignore` 显式排除 5 个根 md + pages/admin（不碰 SKILL.md）；主包 2,049,698 B，headroom 47,454 B。
- 门禁：新增 `superdesign-ui`（163 checks）；`check_ai_handoff` 45 checks；`check_quiet_ui` 固定合规文案扩展；`visual_style_golden` 新断言/写基线守卫（待运行时执行）；registry R-018；docs/features/v2.14-superdesign-ui.md。


## v2.15（2026-12-30）：AI 前沿内容范围放宽（官方源 A）
- 用户选择 A：只扩官方源 + 官方研究/产品/安全/政策内容；不自动发布媒体/社区。
- 实现：`contentKind` 四类；`model_release` 严格具体模型+cue（标题/官方 meta desc；with 仅明确发布前缀；金融服务→product_update）；deny-first 低信号/政治语境/绝对化/AI 相关性；`research`/`product_update` 自动；`safety_policy` 非政治安全默认 `FRONTIER_SAFETY_AUTO=0` 仅候选池；`cardKind/type` 保持 capability 兼容老客户端；非模型 subject/akey、模板、caveat 披露、引文 ≤300、不建产品、旧 auto 产品保留至 20；Anthropic 35s 含 sitemap/news6+research4+roots2+page date；翻译 v4 kind 校验/纯中文 fallback；push-copy kind-aware；workflow 15min + safety env；v2.15 fixtures / 测试 / 文档 / registry R-019；quick 20/20、full 26/26。
- 状态：已合并 main（8c41d15）、上传体验版 v2.14.0（2026-12-31，含 v2.15 前沿）、部署 syncRankings（push-copy）；手动前沿 run #16/发布 #14 成功，data 分支 2026-12-31.1；未提审（pipeline 合入 main 后由下一次 frontier-auto Actions 自动发布 data 分支；发布前需按 release.md 顺序先客户端+云函数部署；safety 默认关闭）。


## v2.16（2026-12-31，代码完成，待 Post-review/上传）

- Superdesign 紧凑化：修复 v2.14 体验版「太大/排版不和谐」；390×844 首屏露出榜单首行，共享 44px 外盒 + 32px 视觉内层，统一字/间距/圆角 scale。
- 首访/落地页转化：59 个模型/系列落地页首屏 CTA（单实底蓝）；洞察/场景榜移到列表后。
- 观测：本版不做自定义埋点/不改隐私；用微信后台页面路径/来源/分享参数 + 人工周快照；不宣称 UV 归因。
- 状态：静态/VM/quick/full 通过（check_superdesign_ui 168、headroom 41,152 B）；Post-review 首轮 fail 4 must_fix 已修、复核中；运行时 check_pages/visual_style_golden 未跑；未上传、未提审；v2.13.2 已上传体验版/待提审（以 MP 后台为准），不修改/不覆盖/不重复上传。


## v2.17（2026-12-31）：首页 Editorial Leaderboard 高保真落地（只做首页）

- 基于 role-ui-designer + ui-design-system 高保真：首页从「4 排控件+胶囊堆叠」改为「类目文字 tab + 维度/地区轻工具 + Top1 渐变分数卡 + #02 起统一列表」；列表价格前置、320 全行 meta 换行；agent 保留价格、日期 MM-DD、DeepSeek 日期拆分。
- 代码/静态/VM/quick/full 通过；DevTools 390 实测 44px/62px/首屏 4 行 + 文生图 2 行 hero；Post-review 首轮 fail 4 must_fix 已修待复核；check_pages/visual_style_golden 因 automator reLaunch abort 未完整跑；未上传、未提审、未 bump about。


## v2.18.0 — Linear 暗色品牌首页（2027-01-01 代码完成，未上传）

- 用户选定 Linear；首屏改为「本期精选 · 国产优先」3 精选（真实数据计算、人民币≈、代理标注、去重不伪造）；完整榜单/筛选/搜索/更多/分享图/小微 handoff 收入二级视图；暗色 token/原创刻度标/8 深色 tab 图标 + 运行时恢复浅色；Review 4 轮 N/N 0 blocker；Post-review 三轮 fail 7→fail 3→pass（0 must_fix）；quick 20/20、full 26/26；未上传/未提审。


## v2.19.0 — Linear Light 雾白首页配色（2027-01-01 已上传体验版，未提审）

- 用户反馈 v2.18 近黑太深；首页换 Linear Light 雾白（#F7F8FA 画布/白卡/淡紫主卡/墨字/lavender 单一强调），无渐变阴影；tabBar 浅色 accent + lavender 选中图标；region-toggle linear；删 8 深色图标；仅首页配色，不改数据/版式/二级功能；Post-review 3 轮 fail 2→fail 1→pass（0 must_fix）；已上传体验版 v2.19.0（commit 4ec5aea；27 gates 全过含 check_pages 82/82 + health_check --cloud；TOTAL 2,048,092B/main 1,815,092B）；未提审；待 MP 后台设为体验版。


## v2.20.0 — 前沿页面 Linear Light 统一（2027-01-01 代码完成，未上传）

- 仅 frontier 页面级 Linear Light：lead 淡紫卡、白卡 hairline、无渐变阴影、reminder accent CTA、中性 seg；tabBar home accent+lav 图标精确恢复；门禁/回归/390 实测通过；未上传/未提审；Post-review 3 轮 fail 2→fail 1→pass（0 must_fix）；未上传/未提审。


## v2.21.0 — 控件/内容比例体系（2027-01-01 代码完成，未上传）

- 根因：44px 热区被当成控件视觉/整行高度，控件压过正文。前沿切换/筛选视觉 28px、行 36、热区 44（pills enable-flex 44 槽），首条正文 top 368→325；首页二级 scope 36、dim/region 30+热区 44；cat/filter/CTA 保持 44；删旧规则控包体 21,111B；quick/full 通过；未上传/未提审；Post-review fail 1→修→pass（0 must_fix）；未上传/未提审。


## v2.22.0 — 技能路由与证据硬门禁（2027-01-01 流程/工具完成）

- product-lead 路由写入模板/CLAUDE/SOP/Skills；check_skill_evidence 校验 feature 路由/review `Post-review: pass`/UI QA/领域路径触发；release.sh 上传前运行；quick 增 skill-evidence-contract；Review pass；未改产品 UI/数据。


## v2.23.0 — 排行页面 IA 去重与上下文优化（2027-01-01 代码完成，未上传）

- 按新技能门禁（product-lead 路由、UI QA、Post-review pass）：主卡来源去重、副标/入口文案、二级列表头上下文（类目·维度/候选模型/匹配结果）、dim 去重、320 wrap；quick 21/21、full 27/27；未上传/未提审。


## v2.24.0 — 首页 + 前沿页信息层级与可点性（2027-01-01 代码完成，未上传）

- 前沿统计并入 header 副标（lead top 325→302）；首页次选 02/03 加轻量 ›（在 r-k 内不挤 meta）；新技能门禁下 Review + Post-review pass；quick/full 通过；未上传/未提审。


## v2.25.0 — 前沿页提醒位置 + 切栏逻辑重设计（2027-01-01 代码完成，未上传）

- 提醒移动态末尾；顶部只留 动态/产品库/线索 + 筛选按钮 + 筛选 sheet（视角/主题/只看订阅/重置）；主题按视角收窄、setView 可见复位、onlySubscribed 自动切；lead top 302→203；新技能门禁 Post-review pass；quick/full 通过；未上传/未提审。


## v2.26.0 — 线索标题精简 + 线索详情页（2027-01-01 代码完成，未上传）

- 线索卡片短标题/org/可点（44/aria/openLead）；新线索详情页（信号关键词/score/来源/核对/北京时间/披露，云未就绪与不存在区分）；key/query 保持原样；主包压缩修复 auto-publish 后包体 FAIL（headroom 21,361B）；Post-review pass；quick/full 通过；未上传/未提审。


## v2.27.0 — 线索标题信息量 + 详情信号拆解（2027-01-01 代码完成，未部署/未上传）

- 标题 org+model、卡片信号行（HF 趋势分 563 等）、详情信号拆解+口径；可选顶层 frontierLeadSignals（candidates 1.0 不变，旧客户端安全），pipeline/sync/update-data/publish 成对/清空/fail-closed；Post-review pass；quick/full 通过；headroom 22,779B；部署顺序客户端→云函数→pipeline。


## v2.28.0 — 线索产品价值重做（2027-01-01 代码完成，未部署/未上传）

- 线索分类分组、卡片一句话简报、详情五段决策简报（结论/能确认/不能确认+确认信号/三视角/下一步），跨页共享 leadBrief/leadSignalList；Post-review pass；quick/full 通过；headroom 22,234B；不改 schema/云函数/管道。


## v2.29.0 — 产品七问强制门禁（2027-01-01 代码完成，未部署/未上传）

- 新增 product-gates skill/参考库、feature §0.3 七问、check_product_gates.js、release.sh/quick suite/pulse/R-032/SOURCES；2.29.0 过、2.28.0 预期失败；Post-review pass；quick 22/22、full 28/28；无产品代码改动。


## v2.30.0 — 首页国产选型入口（2027-01-02 已上传体验版，未提审）

- 选定楔子：国产模型选型（预算/场景）；home curated-head 单行「国产模型怎么选」按预算/按场景 44px 入口；两周验证计划（页面到达 UV 代理指标/周快照/止损，无自定义埋点）；Post-review pass；quick 22/22、full 28/28；headroom 20,609B；2027-01-02 已上传体验版（release-2.30.0 uploaded，83/83 页 0 error，TOTAL 2,094,157B/main 1,842,300B，未提审）；未改数据/云函数。


## v2.31.0 — 产品设计 Brief 固化流程（2027-01-02 流程/门禁完成，未上传）

- 用户给方向默认先 `product-design-brief` 写五段产品设计 Brief + feature §0.4；不安排访谈/问卷/联系用户，也不要求用户提供研究样本；所有级别（含 L0）强制 Brief+§0.4+Gate 2 预检+固定审查行；无 L0 设计豁免。
- 新增 product-design-brief skill/reference、product-brief 模板（验证记录）、feature/review 模板 §0.4/固定审查、CLAUDE/SOP §3.2、研究类 skill/agent/ref 清理；check_product_gates 全文档扫描+否定语法+路径/版本/字段/复制校验；check_skill_evidence 校验 Gate 2 产物与固定审查行。
- 3 独立评审（产品流程/工程/红队）Round 1–13 收敛 approve；quick 22/22、full 28/28；Post-review 见 review；未改产品 UI/数据/云函数；未上传。
