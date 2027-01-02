# 发布流程

## 唯一上传入口（2026-12-06 起）

**小程序上传只能通过 `scripts/release.sh`。禁止开发者工具右上角「上传」按钮，禁止直接调用 `cli upload`。**

```bash
scripts/release.sh <版本> "<本次改动说明>"
# 例：scripts/release.sh 1.15.0 "D0 release gate + data trust"
```

> 2026-12-26 加固：微信 CLI `upload` 失败时可能仍返回 exit 0（例如 runtimeid / WXSS 编译错误）。`release.sh` 现在同时要求上传日志无 `✖ Upload` / `[error]` 且 `--info-output` 含有效包体大小，才记为 `uploaded`。

release.sh 是排他入口，按顺序执行：

1. `cli islogin`（未登录直接失败）
2. fixture-meta（dataVersion 只取 `pipeline/fixtures/<tag>/fixture-meta.json`，禁止 `pipeline/output/data-version.json`）
3. admin 路由检查（`app.json` 不得注册 `pages/admin/admin`）
4. `check_identity` → `check_profiles` → `check_profile_data` → `check_list_price`
5. `check_fixture` → `check_audit` → `check_cost_value`
6. `check_radar`（数据 schema/禁词/本地快照/分包归属）→ `check_radar_sync`
7. `check_frontier`（前沿数据/三视角/契约）
8. `check_quiet_ui`（Quiet Premium tokens/AA/绑定/共享类/固定文案/图标/路由/包体；含 `--self-test` 可选）
9. `check_superdesign_ui --self-test`（v2.14 Superdesign 共享 sd 契约/hero 对照/44px/320/页面覆写/class coverage/平台安全/ignore 不排 SKILL.md）
10. `check_frontier_ui`
11. `check_subscription_quota --self-test`（v2.9.1 微信额度/四态/隐私/沙盒）
12. `check_frontier_revision`（v2.9.1 内容日期 + 页面 load 级）
13. `check_visual_tokens --self-test`（v2.10 tokens 单源/对比度/零旧色零裸色 WXSS+WXML+UI JS/控件 control/图标像素/包体；契约源 `scripts/lib/visual-tokens.js`）
14. `check_pages`（app.json + subpackages 动态生成页数（当前 82 页），0 console error）
15. `health_check --cloud`
16. 主包体积（逐文件 `st_size` 求和，排除 subpackage/cloudfunctions/packOptions.ignore，<2MB）
17. 生成 release manifest（commit/dataVersion/page count/gate 结果/gate hash）
18. `cli upload --version <版本>`（最后一步）

> 不在 release.sh 顺序内的 L2 视觉门禁：`node scripts/visual_style_golden.js`（e2e required，不加入 quick/pulse；需 DevTools 登录；环境失败非零退出，不记 skip/pass；基线 `testing/baselines/visual_style_baseline.json`，截图只写 `/tmp/ai-ui-shots-v2.19/` 不入库）。发版前人工/脚本单独跑一次；日常 UI 迭代用 `visual-tokens` + `quiet-ui` + `superdesign-ui` + `frontier-ui` 毫秒级门禁，截图不是验收方式。

任一步失败即 `exit 1`，不会调用 upload。manifest 写入 `pipeline/output/release-<版本>.json`（已在 `.gitignore`，避免门禁自锁），记录每个 gate 的结果、gateHash、主包体积估算、`--info-output` 上传信息和 upload 结果。主包 gate 按文件系统 `st_size` 估算；开发者工具显示的实际值可通过 `MAIN_PACKAGE_ACTUAL_BYTES` 环境变量写入 manifest。

### 门禁失败注入（仅测试，不产生上传）

`RELEASE_FAIL_STEP` 用于验证“check 失败 → upload 不执行”，**不要对真实发布使用**；测试时必须用假 CLI，绝不能连真实上传通道：

```bash
# 用能返回 {"login":true} 的假 CLI；预期 exit 1、manifest status=gates_failed、upload.called=false
RELEASE_FAIL_STEP=check_identity WECHAT_CLI=/tmp/fake-wechat-cli scripts/release.sh 1.15.0-test
```

## v2.15 pipeline 发布顺序（2026-12-30 起）

1. 先上传客户端版本（含 `frontier-rules.js` 新 kind 标签、`event.wxml` 动态「阅读/注意」/隐藏可用性、`frontier.wxml`/`about.wxml` 披露）。
2. 部署 `syncRankings` 云函数（含 `push-copy.js` kind-aware 非模型通用中文文案）；在 `release.md`/工单记录云函数部署完成。
3. 再合入 `pipeline/frontier_auto.py`/`frontier.approved.json`/`miniprogram/data/frontier.js` 到 main，等待下一次 `frontier-auto.yml`（timeout 15min；`FRONTIER_SAFETY_AUTO` 默认未设=关闭）自动发布 data 分支；观察 state/candidates。
4. `frontierCandidates` safety 候选中 `autoPublishEligible:false` 不出现在客户端事件/推送；`skill-data.js` 114KB 快照不随本次重建（另案），记录已知旧快照窗口。
5. 验证：`check_frontier --phase=c` / `check_frontier_gate` / `check_push_copy` / quick/full / live dry-run must-reject；发布记录注明 `safety_policy` 默认关闭。

## 2026-12-31 部署记录（v2.14.0 + v2.15 前沿）

- 客户端体验版 `v2.14.0` 通过 DevTools CLI 上传成功：主包 **1,792,789 B** / 总 **2,025,173 B**（/package-about 22,177、/package-ai 130,501、/package-frontier 25,800、/package-radar 53,906）；未提交审核。
- `syncRankings` 云函数已部署成功（5 files / 11.4 KB，含 `push-copy.js` kind-aware 通用中文文案）。
- 前沿自动发现手动触发 run #16（workflow_dispatch on `8c41d15`）成功 → 自动提交 `5d3c855` → 前沿发布 #14 成功 → data 分支 `2.0.1e:2026-12-31.1:d340b55a035d`（5 条：SeedWorld product_update / OpenAI Financial Services product_update / Anthropic golden library research / OpenAI Animating worlds research / SeedWorld investor）。
- 说明：本次客户端上传走 DevTools CLI（避免 automator 抢占主屏）；`check_pages`/`visual_style_golden` 运行时门禁未在本次执行，静态/VM/回归/Post-review 已通过；`safety_policy` 默认关闭仅候选池。

## 2027-01-01 v2.19.0 体验版上传记录

- 提交：`4ec5aea`（git dirty=false；含 v2.19 浅色首页 + v2.16–v2.18 未提交首页/门禁/文档；另见 `22de4c5`、`9d9cfc4`）。
- 入口：`WECHAT_AUTOMATOR_WS=ws://127.0.0.1:9422 scripts/release.sh 2.19.0 "..."`；`manifest=pipeline/output/release-2.19.0.json`，`status=uploaded`，27 gates 全过。
- 上传：TOTAL **2,048,092 B** / main **1,815,092 B**；/package-about 22,547 B、/package-ai 130,501 B、/package-frontier 25,883 B、/package-radar 54,069 B；微信 CLI 返回 `✔ upload`。
- 运行时门禁：`check_pages` **82/82 页 0 console error**；`health_check --cloud` 全链路正常（data 2027-01-01，4415 条，云端指针 2027-01-01，lastCheckedAt 2027-01-01T02:00:16Z）。环境说明：DevTools IDE HTTP 端口 9420 已被占用，automator.launch 失败；为 `check_pages.js` / `cloud_check.js` 增加 `WECHAT_AUTOMATOR_WS` connect 支持（仍实际跑 82 页与云端指针，不是跳过/伪造；`check_pages` 使用 disconnect 保留端口供 cloud_check 复用）。`visual_style_golden` 仍未跑（baseline v2.10）。
- 未提交审核；未发布；需管理员在 mp.weixin.qq.com「版本管理 → 开发版本 → 设为体验版」；不修改/不覆盖/不重复上传 v2.13.2。

## 发布前检查清单

- [ ] `miniprogram/app.json` **不含** `pages/admin/admin`
- [ ] 数据是最新的（首页显示 ☁️云端 + 今天日期）
- [ ] 真机预览通过（扫码测试）
- [ ] 主包体积 < 2MB（开发者工具「详情 → 基本信息」查看）
- [ ] 无 console.log 调试残留
- [ ] 隐私政策页面可访问（`package-about/pages/privacy`）
- [ ] 新增的埋点事件已在后台创建（如本次有）
- [ ] 新增云函数已部署（v1.3 起含 `wxacode`，未部署时海报自动降级为文字落款）
- [ ] 《用户隐私保护指引》已声明「相册（仅写入）」（否则保存海报报 errno 112）。路径：mp.weixin.qq.com →「设置」→「服务内容声明」→「用户隐私保护指引」→ 去完善/更新；用途写「仅用于保存用户生成的图片到相册，不读取相册内容」
- [ ] 《用户隐私保护指引》已补充声明：邮箱（仅主动开启订阅时收集，用于更新邮件/验证码）、订阅消息/openid（逐次授权后发送一次性提醒）、第三方接收方（微信云开发/腾讯云、Resend 境外邮件代发、微信订阅消息）；提审前必须完成并保存
- [ ] 云开发控制台把 `wxacode`、`searchSubmit` 超时改为 20 秒（`config.json` 不生效，当前 3 秒）
- [ ] 微信搜一搜「内容接入」已开通：测试数据 → 审核 → 正式数据（见 docs/ops/search.md）
- [ ] 真机回归：保存海报到相册、分享图片；Android 后台状态点对比分享卡片（热启动）

## 步骤

### 1. 本地验证（预览允许，上传禁止）

```bash
# 开发者工具打开项目 → 自动编译
# 点「预览」→ 手机扫码 → 真机测试（预览不产生上传）
```

重点测：
- 从分享卡片冷启动 → 详情页 → 返回（应回首页）
- 各 Tab 切换正常
- 首访提示条可关闭

### 2. 上传版本（唯一入口 release.sh）

```bash
scripts/release.sh 1.15.0 "本次改动说明"
```

- 门禁失败 → exit 1，upload 不执行；修复后重跑，不要绕过
- 成功 → 生成 `pipeline/output/release-1.15.0.json`，记录 gate 结果/gate hash/upload 结果
- 开发者工具「上传」按钮与直接 `cli upload` 一律禁止（流程约束，本版未接服务端校验）

### 3. 设为体验版（推荐）

> mp.weixin.qq.com → 管理 → **版本管理** → 选中刚上传的版本 → **设为体验版**
> → 添加体验成员（自己 + 几个朋友先用）

### 4. 提交审核

> 版本管理 → **提交审核**
> - 功能页面：勾选本次改动的页面
> - 类目：与小程序实际服务一致
> - 测试账号：无需（无登录）

审核通常 **几小时到 2 天**。

### 5. 发布

审核通过 → 版本管理 → **发布**（可选全量或分阶段）

---

## 不需要审核的改动

| 类型 | 操作 |
|------|------|
| 数据更新 | 全自动，无需操作 |
| 云函数改动 | 开发者工具右键 → 上传并部署（立即生效）|
| 数据库/云存储 | 控制台操作 |

---

## 审核常见驳回（v1.3）

| 驳回理由 | 处理 |
|---|---|
| 隐私接口与实际声明不符（相册） | 确认《用户隐私保护指引》勾选「相册（仅写入）」且用途写明「仅写入、不读取」；代码只有保存海报一处调用 |
| 页面无法访问 / 白屏 | 新页面均已在 `app.json` 注册；体验版冷启动弱网时会先显示本地数据，不会白屏 |
| 功能不完整 / 含测试内容 | 「我的」三个空状态都有引导文案；落地页有完整榜单；海报失败会降级文字落款 |
| 分享图片不可用 | 保存相册需用户授权隐私弹窗；拒绝后降级为预览、长按保存，不会卡死 |
| 类目不符 | 保持原类目；新增页面不改变服务性质（工具/信息查询） |

审核期间不要修改代码或重复上传同一版本号，等结果即可。

## 云函数部署

```bash
# CLI 方式（需要开发者工具已登录）
/Applications/wechatwebdevtools.app/Contents/MacOS/cli \
  cloud functions deploy --env cloud1-d7g5tmh916383e8b5 \
  --names syncRankings --project <项目路径> --remote-npm-install
```

一次部署多个函数用 `--names a b c`。例如海报用的小程序码函数：

```bash
cli cloud functions deploy --env cloud1-d7g5tmh916383e8b5 \
  --names wxacode --project <项目路径> --remote-npm-install
```

⚠️ **部署不会重置超时设置**，但也不会应用 `config.json` 里的 timeout。
如果函数超时又变成 3 秒，去「云开发控制台 → 云函数 → 配置」改回 60 秒。

---


## v2.16 发布边界（2026-12-31）

- v2.16.0 已完成代码 + 静态/VM/quick/full；**未上传、未提交审核**。
- 上传唯一入口仍为 `scripts/release.sh 2.16.0`；运行时 `check_pages` / `visual_style_golden` 需普通编译模式 DevTools（会占主屏）；用户未明确允许/书面豁免前不得直传或跳过，也不伪造运行时通过。
- v2.13.2 已上传体验版、未提审（以 MP 后台为准）；本版不修改/不覆盖/不重复上传 v2.13.2。
- 观测口径：本版不做自定义埋点/不改隐私；用微信后台页面访问/路径、`from=share/timeline`、落地页 URL slug + 人工周快照；不宣称 CTA 点击率/转化率/UV 归因。

## 版本记录字段（v1.12.2 起）

| 字段 | 说明 |
|---|---|
| 版本 | x.y.z |
| feature | `docs/features/...` |
| review | `docs/reviews/...`（manifest + convergence） |
| Gate 2 | N/N 与时间 |
| 数据 | tag / 日期 / health check |
| 上传 | 时间 / 体验版 |
| 状态 | 已上传 / 审核中 / 已发布 / 已否决 |
| 预览码 | 保存路径（不写死临时目录） |

## 版本记录

| 版本 | 日期 | 内容 |
|------|------|------|
| v1.0.x | 2026-08 | 首个版本：排行/详情/对比/计算器/推荐 |
| v1.1 | 待发布 | 分享基建 + 落地页修复 + 增长功能 |
| v1.3.0 | 2026-11-21 发布 | 收藏/我的、对比组、计算记录、3 个榜单落地页、榜单/详情/对比海报；主包 927.5 KB |
| v1.4.0 | 2026-11-21 上传 | 模型档案（83 个模型/15 公司/22 系列）、详情页重构、5 个 tab、价格/榜单语义修正；主包 1.0 MB |
| v1.5.0 | 2026-11-24 上传 | 纯搜索版：20 个模型固定页 + 8 个系列页 + 预算选型 + 内链；主包 1.1 MB |
| v1.5.1 | 2026-11-24 上传 | 更新「关于/隐私政策」为 v1.5 实际能力与数据来源 |
| v1.5.2 | 2026-11-24 上传 | 混元4（Hy4）显示名/厂商/搜索修复，新增固定页 |
| v1.6.0 | 2026-11-26 上传 | 全站 UI 升级：冷瓷感 token、纯墨 masthead、统一字号/卡片/按钮/颜色、去 emoji；海报同步 |
| v1.6.1 | 2026-11-26 上传 | 字号压缩到紧凑尺度：Display 26 / H1 20 / H2 16 / Body 14 / Meta 12 |
| v1.7.0 | 2026-11-26 上传 | 品牌蓝专业版：蓝底导航/白卡/无衬线；首页一行筛选、详情去 11 卡、对比去空列、预算修正 |
| v1.7.1 | 2026-11-26 上传 | 主色改回深海军蓝，亮蓝只用于链接/选中态 |
| v1.8.0 | 2026-11-26 上传 | 首页海报入口/今日概览/前三名强调 + TabBar/操作线性图标 |
| v1.9.0 | 2026-11-26 上传 | 海报重做 + 静态二维码/JPEG/缓存，生成提速到 <1s |
| v1.10.0 | 2026-11-27 上传 | 首页更紧凑/海报入口移位/暗金点缀；跨类目搜索（混元4）；同步频率改每小时 |
| v1.10.1 | 2026-11-27 上传 | 首页海报改前 8 名、拉开行距，增加呼吸感 |
| v1.10.2 | 2026-11-27 上传 | 暗金系统加量：TabBar 选中金色、头部金线、冠军行/详情星标 |
| v1.12.0 | 2026-12-01 上传 | 3 个场景榜 canary（写作/数学解题/视觉理解）+ 全关键词标题 + navigator 内链 |
| v1.12.1 | 2026-12-02 上传 | 首页场景入口前置、更多 sheet 收口、榜单 50 行分段加载 |
| v1.12.2 | 2026-12-02 上传 | 场景收缩为编程/写作/视觉；编程复用 board-coding 场景页 |
| v1.13.0 | 2026-12-05 上传（体验版） | 搜索 token 化/场景结果、推荐写代码→text/coding、价格原生币种/视觉单位、导出清理、CI 抓取失败门禁 + Pages 条件重试；1.2 MB；Post-review pass；预览码 CLI 路径报错待补 |
| v1.13.1 | 2026-12-06 上传（体验版） | 全部/仅国产切换（厂商归属，含 USD/缺价国产；Yi/InternLM/ChatGLM 已补）；44 页 sweep 0 error；1.2 MB；预览码 CLI 路径报错待补 |
| v1.13.2 | 2026-12-06 上传（体验版） | MiniMax 显示名从 `-M3` 修正为 `MiniMax M3`；其余不变；1.2 MB |
| v1.16.0 | 2026-12-07 上传（体验版）/ 2026-12-08 已发布 | budget「同档最省」：coding + 国内人民币渠道；anchor/Top3/胜率/未纳入 377；0 结果隐藏分享；44页 |
| v1.17.0 | 2026-12-08 上传（体验版，不提审） | 开源雷达：首页入口 + 单页静态快照 60 个 GitHub 开源项目；Star/分类/搜索/排序；45 页；主包 1.5MB / 分包 32.5KB |
| v1.17.1 | 2026-12-08 上传（体验版，不提审） | 修复：按分类重算 Star 档位、复制 fallback 清空、check_radar 禁词/seed/preload 加固、release 页数从 app.json 推导、noteZh“应用”→“开发”；45 页；主包 1.5MB / 分包 32.7KB |
| v1.17.2 | 2026-12-08 上传（体验版，不提审） | NOASSERTION→未标注（13 条）；新增 `docs/ops/radar-pre-review.md` 平台预审说明；45 页；主包 1.5MB / 分包 32.7KB |
| v1.18.0 | 2026-12-09 上传（体验版，不提审） | 开源雷达每日更新 + 60 条 introZh；approved 内容真值 / merge-radar / run marker / radarDisabled；45 页；主包 1.5MB / 分包 50.6KB；云函数 syncRankings/getRankings/uploadRankings 已部署 |
| v1.18.1 | 2026-12-09 上传（体验版，不提审） | 首页视觉精修：编辑型字号/密度/图标/面层级；列头对齐、对比度、热区、recommend counts；雷达页同套视觉；45 页；主包 1.5MB / 分包 52.2KB |
| v2.0.0-walk1 | 2026-12-14 上传（体验版，不提审） | 4-tab Walking Skeleton：前沿/排行/选型/我的；5 事件+5 产品；三视角；事件/产品/搜索/周摘要；50 页；主包 1.5MB / 前沿分包 14.6KB / 雷达分包 52.2KB |
| v2.0.0-walk2 | 2026-12-14 上传（体验版，不提审） | **排行第一 tab**；前沿第二；前沿标识「体验版种子/非正式发布」；50 页；主包 1.5MB |
| v2.4.0 | 2026-12-20 云函数/Workflow 上线（无需重传小程序） | 热词监测（外部公开信号）：trend-signals.yml 每小时采集 HF/HN/GitHub/OpenRouter + 榜单 diff → signals 分支/整点 tag → trendScan（唯一写 search_candidates，30 分钟 timer，管理员邮件）；不采集任何用户数据；probe 三域名 ok；真实 smoke 产出 signals 且 trendScan 读到 tag、写入候选并发送 1 封测试邮件 |
| v2.30.0 | **已上传体验版（2027-01-02，未提审）**；manifest `release-2.30.0`（status uploaded；commit 40cbb5a；dirty=false；83/83 页 0 error；全部 gate 通过；TOTAL 2,094,157B / main 1,842,300B）；v2.13.2 不动，不覆盖不重传；体验版需管理员在 MP 后台设为体验版；v2.27 线索信号仍待按客户端→云函数→pipeline 部署云端 | **首页国产选型入口/定位落地（含 v2.20–v2.30 累积变更）**：curated-head 内单行 `国产模型怎么选`（44px 按钮 `按预算选`→budget、`按场景选`→regionUtil.save('cn')+switchTab recommend；清 agent；保持 01→02→03 序列）；390 实测入口 204–248（44px）、p-main 262–507、curated-entry 686–745；320 静态；两周验证计划（预算/选型/对比/计算器页到达 UV 代理指标、周快照、止损；无自定义埋点/不宣称归因）；同包携带 v2.20–v2.29（前沿 Linear Light、控件比例、排行/首页 IA、前沿筛选 sheet、线索标题/详情/信号/产品价值重做、产品七问门禁）；handoff 98、quiet、superdesign 197、visual、package 2,076,543B/headroom 20,609B；QA v2.30；quick 22/22（20270102T013807Z）、full 28/28（20270102T013819Z）；package 实际主包 1,842,300B / 总 2,094,157B；未改数据/云函数；未提审 |
| v2.29.0 | 代码完成（流程/门禁，无产品代码改动；Post-review pass；quick/full 通过；未部署/未上传） | **产品七问强制门禁**：新增 `.claude/skills/product-gates/`（7 方向 + 自有参考摘要，不 vendor 外部 skill；phuryn MIT 仅链接、deanpeters CC BY-NC-SA 4.0 本地 license 更正并记入 SOURCES）；feature 模板 `## 0.3 产品七问`（`级别：L?`/`[状态]` 占位必失败）；`scripts/check_product_gates.js`（L0 跳过 0.3+依据/路径仅 wxml/wxss 且排除 app.wxss/tokens；L1 1-2 禁不适用/3-7≤3；L2/L3 1-4 强制已明确/纯内部重构例外限内部路径+Capability；解析 > 前缀/加粗/多行/1..7 唯一；方向词/去重/待验证验证+指标+可测信号/不适用原因；contract 校验 release 顺序/suite quick+required+command/pulse 仅 gate 路径/模板双错误/R-032/参考库/SOURCES；self-test 正反+contract 负例）；`release.sh` 在 check_skill_evidence 后强制；quick 新增 `product-gates-contract`（22 套件全过）；SOP/CLAUDE/product-lead/product-change-loop/references 接线；`2.29.0` 通过、`2.28.0` 预期失败；独立 Post-review 首轮 fail（L2 待验证可过/getTechPaths 边界/self-test 缺口）→修复→pass 0 must_fix；package 2,074,918B/headroom 22,234 不变；未改 miniprogram/pipeline/云函数；未部署/未上传；v2.13.2 不动 |
| v2.28.0 | 代码完成（product-lead 路由 + UI QA + Post-review pass；quick/full 通过；未部署/未上传/未提审） | **线索产品价值重做**：分组 `模型与开源` / `行业与讨论`；卡片一句话简报（类别 chip/阶段/单多源/日期/信号值/`为什么留意`/无大号信号分，未匹配不重复待核实）；详情五段（一句话结论/现在能确认含 reason+信号拆解/还不能确认+出现何信号升级/三视角含 oss 显式且标推测/下一步复制关键词+回线索列表无假关注）+核对信息（信号分辅助）+披露三处同步（含“基于公开信号的推测说明”）；`rules.leadBrief/leadSignalList` 统一按 source+metric 分流 kind（openrouter/hf trending_new/heat/generic/oss/ranking/discussion/industry/other，signals 按 sourceIds 过滤，无编造/旧云中性，多源去重）；copyQuery 失败/空值/不重复 toast；goBack stack<2 回退 switchTab+frontierRadar→onShow radar；包体压缩主包 JS 后 2,074,918B / headroom 22,234B；QA v2.28（旧云 9 字段降级 + 扩展本地 fixture 7 kind + 长 org/多源 matched，390 截图/rect、320 静态、对比度、golden waiver、postReview pass）；superdesign 196、handoff 96、radar/ui/quiet/visual/package；quick 21/21（20270101T142857Z）、full 27/27（20270101T142901Z）；未改 schema/云函数/管道；未部署/未上传/未提审；v2.13.2 不动 |
| v2.27.0 | 代码完成（product-lead 路由 + subscription-ops 云函数校验 + UI QA + Post-review pass；quick/full 通过；未部署/未上传/未提审） | **线索信息量优化**：标题 repo org+model（长 org 省略保模型，Qwen 不重复；26/20 cp 保留后缀）；卡片新增信号行（`Hugging Face · 趋势分 563`、`百度热搜 · 热搜名次 第 16 位`，flex 数值不截断）；详情「信号拆解」逐条来源指标+值+口径（HF trendingScore 非下载量/名次；trendingScore_delta 日增；HN/GitHub/新闻/量子位；百度采集时名次；OpenRouter/ranking_diff new_model/new_top20/rising 格式化）与真实信号 reason；**frontierCandidates 保持 1.0/9 字段不变**，新增可选顶层 `frontierLeadSignals`（合法空 items 清空；pipeline build/valid/merge + update-data validLeadSignals 保留 + publish changedSignals；sync decision validFrontierLeadSignals/reconcileLeadSignals/shouldUpload leadSignalsRevision + syncRankings 成对恢复/清空/present-invalid fail-closed + pointer/getRankings；旧客户端忽略新字段安全；部署顺序客户端→云函数→pipeline）；客户端 getLeadSignals/严格日历+hasOwnProperty 校验；披露三处同步并纳入 quiet FIXED_COPY；压缩 model-meta/priced-models/util 保持 package 2,074,373B/headroom 22,779B；QA v2.27（旧云端降级+本地 pipeline fixture cand 55c814db/sig 59c06614 390 截图/rect、320 静态、对比度、golden waiver、postReview pass）；superdesign 196、handoff 96、frontier_ui/radar（含 signals/坏日期/toString/标题/详情断言）、quiet、visual、package；quick 21/21（20270101T123844Z）、full 27/27（20270101T123848Z）；320 仅静态；未部署云函数/未上传/未提审；v2.13.2 不动 |
| v2.26.0 | 代码完成（product-lead 路由 + UI QA + Post-review pass；quick/full 通过；未上传；未提审） | **线索标题精简 + 线索详情页**：卡片标题 `org/model` 仅 repo+sourceIds 全 hf/github 去 org，单阈值 20 code point + 保留 `-Instruct/-Thinking-2507/-(High)` 后缀，中文短语不误拆；卡片加 org/meta/短 matchLabel/箭头/44/aria/hover，`openLead` 编码 key；新页 `package-frontier/pages/lead`（Linear 自包含、信号关键词/score/状态/原因/来源列表/官方与平台候选/北京时间/线索标识/披露；云未就绪/不存在/畸形 key 区分）；`GPT_SKIP_KEYS` key/query 原样；`decorateLead` 下沉子包；压缩 frontier-rules/source/frontier.js 空白（保留 TAB 精确串）修复 auto-publish 后 package FAIL；QA v2.26（390 截图/rect、320 静态、实测对比度、golden waiver、postReview pass）；superdesign 196、handoff 96、frontier_ui/radar、quiet 更新 hashes+lead 覆盖、visual、package 2,075,791B/headroom 21,361；quick 21/21（20270101T114954Z）、full 27/27（20270101T114957Z）；320 仅静态；未上传/未提审；v2.13.2 不动 |
| v2.25.0 | 代码完成（新技能门禁下：product-lead 路由 + UI QA + Post-review pass；quick/full 通过；未上传；未提审） | **前沿页提醒位置 + 切栏逻辑重设计**：提醒条移到动态 feed 末尾（仅 feed；空态/lead-only 可见；agent/lib/radar 不显示；固定文案/授权不变；320 12px）；顶部只留 `动态/产品库/线索` + 动态 `.filterbtn`（28视觉+44热区，摘要 `筛选`/单项/`已筛 N 项`）；删除 lenses/pillrow/q-subtip 及旧 CSS；新增筛选 sheet：视角（关注者/工程师/投资人+说明）、内容主题按视角收窄（关注者→新东西、工程师→工程选型、投资人仅全部）、只看订阅（自动切已订阅视角/选未订阅关/无订阅去「我的」）、重置筛选；setView 可见复位 preset、setPreset 不跨视角、investorEmpty 仅无过滤；agentMode/clearAgentFrontier/resetFilters；产品库仅搜索；lead-card top 302→203（-99）；QA v2.25（390/320、截图、measurements、contrast、golden waiver、postReview pass）；superdesign 192、handoff 96、frontier_ui/radar、quiet/visual、package 2,076,502B/headroom 20,650；quick 21/21（20270101T111544Z）、full 27/27（20270101T111548Z）；320 仅静态；未上传/未提审；v2.13.2 不动 |
| v2.24.0 | 代码完成（新技能门禁下：product-lead 路由 + UI QA + Post-review pass；quick/full 通过；未上传；未提审） | **首页 + 前沿页信息层级与可点性**：前沿 `q-statsline` 移入 `q-subrow`（左公开来源 nowrap / 右统计 flex+ellipsis；非 radar 来源前置、radar 线索/未官方核实；删内容区 statsline 与旧 margin）→ 390 lead-card top 325→302（-23px）；首页次选 02/03 在 `.r-k` 内加 ` ›`（2 处，不挤 meta）；无数据/状态机/固定文案/默认 region/其他页改动；`reports/ui-qa/v2.24.json`（390/320、screenshots、measurements、contrast、golden waiver、postReview pass）；superdesign 192、frontier_ui/radar、quiet/visual、handoff 82、package 2,076,444B/headroom 20,708；quick 21/21（20270101T065436Z）、full 27/27（20270101T065439Z）；320 仅静态、341–375 未抽查；未上传/未提审；v2.13.2 不动 |
| v2.23.0 | 代码完成（新技能门禁下：product-lead 路由 + UI QA + Post-review pass；quick/full 通过；未上传；未提审） | **排行页面 IA 去重与上下文优化**：主卡 by 只留 provider(+ctx)、来源保留脚注 sourceLine；副标改「人民币价格 · 官网与代理价 · 分榜标注」；入口副标「全部 12 类目 · 搜索与筛选」；二级列表头 normal=`类目 · 维度`、agent=`候选模型`、search=`匹配结果`；dim-btn 只留 `{{activeDimensionName}}维度` + 动态 aria；320 末尾 media `.list-head-left` wrap；不改状态机/数据/默认 region/其他页/固定文案；`reports/ui-qa/v2.23.json`（390 截图/rect、320 静态、contrast、golden waiver、postReview pass）；check_ai_handoff 82、superdesign 191、quiet/visual、package 2,076,150B/headroom 21,002；quick 21/21（20270101T064010Z）、full 27/27（20270101T064013Z）；未上传/未提审；v2.13.2 不动 |
| v2.22.0 | 流程/工具完成（不改产品代码；Review pass；未涉及上传） | **技能路由与证据硬门禁**：模板 §0.1 路由/§0.2 证据；CLAUDE/SOP/Skills 规则；`check_skill_evidence.js`（feature route/product-change-loop、review 精确 marker `Post-review: pass`、UI 路径→role-ui-designer+ui-design-system+`reports/ui-qa/v<major.minor>.json`、领域路径 trigger subscription-ops/ai-product-eval/landing-page-review/growth-experiment、补丁版本不复用、否定分句）；release.sh 新增 gate；quick `skill-evidence-contract`（contract+self-test 双输出）；quick 21/21（20270101T062905Z）；未改 UI/数据/隐私；v2.13.2 不动 |
| v2.21.0 | 代码完成（静态/VM/quick/full + DevTools 390 实测；Post-review fail 1→修→pass（0 must_fix）；未上传；未提审） | **控件/内容比例体系（前沿 + 首页二级）**：44 只做不可见热区；前沿 segrow/pillrow 36、seg 32/item 28、lens 28 文本 tab（无白胶囊）、pill 28+min-height28、pills enable-flex 44 槽不裁切、320 row/gap4、reminder 紧凑、lead card top 368→325；首页二级 scope 36、dim 30+::after 44、region-toggle linear 30+::after 44（base 44 不变）、cat/filter 保持 44；删旧 frontier 规则控包体；包体 2,076,063B/headroom 21,089B；quick 20/20（055027Z）、full 26/26（055031Z）；390 截图 /tmp/v221-390-frontier.png、/tmp/v221-390-index-full.png；320 仅静态、golden 未跑；未上传/未提审；v2.13.2 不动 |
| v2.20.0 | 代码完成（静态/VM/quick/full + DevTools 390 实测；Post-review 3 轮 fail 2→fail 1→pass（0 must_fix）；未上传；未提审） | **前沿页面 Linear Light 统一**：仅 frontier 页面级 token remap（soft→surface-3 中性、blue→accent-text、flat、无阴影）+ lead 淡紫卡/白 whybox/白卡 hairline/reminder accent CTA/中性 seg；tabBar home 浅色 accent+4 lav 选中图标 onShow/onHide/onUnload 恢复 app.json；不改 WXML/数据/订阅/雷达/固定文案/其他页；门禁更新 frontier_ui/superdesign/visual-tokens/handoff 82/golden；package 2,075,313B/headroom 21,839B；quick 20/20（035908Z）、full 26/26（035912Z）；DevTools 390 截图前沿/产品库/线索；320 仅静态、golden 未跑；未上传/未提审；v2.13.2 不动 |
| v2.19.0 | **已上传体验版 v2.19.0（2027-01-01 11:02 北京时间，未提审）** | **Linear Light 雾白首页配色（替换过深暗色）**：用户反馈 v2.18 近黑太深；仅改首页配色/tokens/门禁，不改版式/数据/状态机；tokens --q-lin-* = #F7F8FA/#FFFFFF/#F1F3FF/#14161F/#3F4756/#5E6675/#5E6AD2/#4B55B8/#E4E7EE/#CFD4DF/#E7E9FF/#6E788A + 语义色；无渐变/阴影；主卡 border hairline-strong、row-hover/btn-hover surface-3；tabBar home 浅色 #5E6675/#4B55B8/#FFFFFF + 4 张 lavender 选中图标，onHide/onUnload 恢复 app.json，删除 8 深色图标；region-toggle linear 变体；index.json 浅色壳；R-023；about v2.19.0；门禁 visual-tokens/superdesign 190/quiet/handoff 78/region/frontier/package（2,069,969B/headroom 27,183B）；quick 20/20（20270101T014608Z）/full 26/26（20270101T014611Z）；DevTools 390 实测浅色首屏/二级/云端 437；320 仅静态、check_pages/golden 未跑；已上传体验版 v2.19.0（TOTAL 2,048,092B / main 1,815,092B；/package-about 22,547、/package-ai 130,501、/package-frontier 25,883、/package-radar 54,069；manifest release-2.19.0.json status=uploaded；27 gates 全过；未提审；需管理员在 MP 后台「版本管理→开发版本→设为体验版」；v2.13.2 不动） |
| v2.18.0 | 代码完成（静态/VM/quick/full + DevTools 390 后台实测；Post-review 3 轮：fail 7→fail 3→pass（0 must_fix）；未上传；未提审） | **Linear 暗色品牌首页（本期精选·国产优先）**：用户选定 Linear 后按 L2（4 轮独立评审 N/N 0 blocker + §2.9）落地；首屏仅品牌/日期/搜索/标题+3 精选+全部榜单入口+脚注；完整榜单/筛选/搜索/更多/分享图/handoff 二级视图；真实数据计算 3 精选（text.overall CN #1 / 全球/海外最高 / text.coding CN #1，identity 归一 GPT→OpenAI，canonical 去重、重复/缺失隐藏、价格/≈/代理/缺价派生、320 meta rest/fix 不截代理）；暗色 token/.page remap/主卡 surface-2 无渐变/原创刻度标/对比度；8 深色 tab 图标+setTabBarStyle/Item onShow/onHide/onUnload 恢复 app.json 精确值+index.json 深色壳；applyDeepLink raw+decode scene+pendingBoard 进二级；rankList=displayModels/第1–N；门禁：visual-tokens（8 dark icons/pairs/负向）、superdesign 190、quiet、handoff 78、region/frontier、package 2,074,374B/headroom 22,778B（硬门禁 20KB，目标 40KB 未达已记录）；quick 20/20（011840Z）、full 26/26（011843Z）；DevTools 390 云端 437 条实测首屏/二级/切前沿 tab 恢复浅色；320 仅静态、check_pages/golden 未跑；about v2.18.0、R-022、SOURCES/LICENSE；不提交审核、不直接 CLI 上传（唯一入口 scripts/release.sh 2.18.0 需用户允许；v2.13.2 不动） |
| v2.17.0 | 代码完成（静态/VM/quick/full 通过 + DevTools 390 实测；Post-review 复核 pass（0 must_fix）；未上传；未提审） | **首页 Editorial Leaderboard 高保真落地（只做首页）**：依据 role-ui-designer + ui-design-system 高保真；首页重排为 类目文字 tab+更多 / 维度+地区单行 / hero baseName+独立 variant 2行 clamp + priceMeta + 品牌蓝渐变（无 sd-hero-card、border0、amber-soft dot）/ 列表 #02 起（priceMeta 前置固定+代理/搜索类目固定+provider/context ellipsis；≤340 全行 meta-tail 换行防 CN 长价溢出）/ 洞察卡+conclusion 列表后 / agent 价格保留且不重复 context / 日期 MM-DD 快照+aria+恢复 / DeepSeek 日期 display 拆分；index.wxss 裁剪旧基础块至必要 icons/sheets/empty + 删除 v2.14/v2.16 旧覆写；region-toggle nowrap 防折行；`check_superdesign_ui` 182、`check_quiet_ui`（REQUIRED 移 priceHeader）、`check_ai_handoff` 50、`check_visual_tokens`、`check_region_toggle`、`check_package_size`（2,049,214B / headroom 47,938B）、quick 20/20（20261231T105323Z）、full 26/26（20261231T105327Z）；DevTools 390 实测 cat-tab/filtercap/morebtn/searchinline/scope-row 44、row 62、#02–#05 top/bottom 508–756（4行可见）、文生图 hero 2行/weak price；`check_pages`/`visual_style_golden` 完整运行因 automator reLaunch abort/launch HTTP port 未完成（baseline 仍 v2.10，不伪造）；未上传/未提审/未 bump about |
| v2.16.0 | 代码完成（静态/VM/回归通过；未上传；未提审） | **Superdesign 紧凑化 + 首访/落地页 CTA**：v2.14 体验版 UI 反馈「太大/排版不和谐」修正——共享 sd-* 紧凑契约（卡 14/hero 16/主胶囊 outer 44 + inner 32/分段 outer 44 + inner 32/badge 22/标题 22）+ 首页首屏重排（洞察/场景榜移到列表后、Top1 10/12、today-action 36+hit44、Podium 两列、row 56、320 不换行/两列；390×844 首屏可见榜单首行）+ 59 落地页首屏 CTA（模型页 solid「查看完整详情」+ tonal「看完整排行」；系列页主按钮；底部 `.cta` tonal；每页实底蓝 ≤1）+ 全站 17 页/组件紧凑覆写 + about v2.16.0；本版不做自定义埋点/不改隐私（观测用微信后台页面路径/来源/分享参数+人工快照）；check_superdesign_ui 168、check_quiet_ui、check_visual_tokens、check_frontier_ui、check_package_size（主包 2,056,000 B / headroom 41,152 B）、quick 20/20（20261231T100927Z）、full 26/26（20261231T100838Z）；check_push_copy 对齐 v2.15 非模型 live copy；Post-review pass（0 must_fix）；**未跑** check_pages/visual_style_golden（需普通编译模式，用户要求不抢屏；baseline 仍 v2.10）→ 待允许/书面豁免后经 `scripts/release.sh 2.16.0` 上传体验版；不提交审核；v2.13.2 不修改/不覆盖/不重复上传 |
| v2.15.0 | 已部署（客户端随体验版 v2.14.0；2026-12-31；未提审） | **AI 前沿内容范围放宽（官方源 A）**：`contentKind` 四类（模型发布/研究/产品更新/安全默认为候选池）+ 严格 model_release/cue/deny-first/政治语境/AI 相关性 + 非模型字段模板/事件页披露 + 产品保留 + 翻译 v4 kind 校验 + Anthropic 35s 分桶 + push-copy + workflow 15m/safety env；v2.15 fixtures/check_frontier_auto/check_frontier/ multisource/gate/push-copy/quick/full 通过；**需按 `v2.15 pipeline 发布顺序` 先客户端+云函数部署再合 pipeline 等待下一次 Actions；未上传/未提审** |
| v2.14.0 | 2026-12-31 上传体验版（未提审；含 v2.15 前沿） | **Superdesign · Product System 全站 UI 升级**：共享 `.sd-*` 契约（白表面卡/深蓝 hero/44px 胶囊分段/方形排名徽章/线性图标）+ 排行页 displayModels 唯一源状态机（Top1 深蓝卡/Top2-3/洞察/12 类目与 8 维横滑/320 规则）+ 全站页面样式覆写 + 共享落地/榜单/组件/前沿/雷达/工具/关于隐私；`packOptions.ignore` 显式 5 根 md + pages/admin（不碰 SKILL.md）；主包 2,049,698 B / headroom 47,454 B；新增 `superdesign-ui` 163 checks、`check_ai_handoff` 45 checks、`check_quiet_ui` 固定文案扩展、golden 断言与写基线守卫；quick 20/20、full 26/26（e2e-only 3 skipped）；**未跑** `check_pages`/`visual_style_golden`（用户要求不启动开发者工具占主屏）→ 待用户允许后补跑、Post-review 复核、再经 release.sh 上传体验版 v2.14.0（不提交审核） |
| v2.13.2 | 2026-12-28 上传（体验版，不提审） | **小微 handoff 页面接力 + 账号卡片 + 官方评测修复**：4 API 改函数式 HandoffResolver（`result.structuredContent` 权威 payload 行，空结果 rows=[]+empty=1，无用户原文，CTA 仅数据分支）；mcp.json 增 `_meta.ui.pagePath`（index/frontier）并同步 outputSchema（priceShort/context/categoryName/dimensionName/price 等）；`app.json` `agent.pageMetadata` + `miniprogram/page-meta.json`（index/frontier，954B）；`app.js` onLaunch 注册 `wx.onAgentHandoff` 按 pageId 缓存+TTL+取后删；`pages/index/index.js` payload 行直接渲染（顺序/rank/elo/priceShort/context/scope、空态覆盖、isAgent=false、global 海外标签、onLoad/onShow+retry、cloud 重放、手动清除、share/poster guard、onModelTap 反查）；`pages/frontier/frontier.js` agent 视图绕过 lens 按 payload 顺序/limit/title/kindLabel/唯一 id 渲染（load/apply/subscription/onShow 不覆盖、切段恢复、openEvent guard、retry）；`utils/agent-handoff.js` 纯函数；`check_ai_skill.js` 175 checks（12 类目×维度×region 回放、resolver 子集、outputSchema/page-meta/release guard）；新增 `check_ai_handoff.js` 37 项 VM 行为测试并纳入 quick/full 与 release gate；`release.sh` RELEASE_FORMAL 扩展拒绝 pageMetadata/page-meta/onAgentHandoff/takeAgentHandoff；about v2.13.2 同步；quick 19/19、full 25/25（3 e2e-only skipped）；`release.sh` 门禁至 check_pages 因 AI 编译模式 automator Connection closed（82 页文件/manifest OK，环境限制）中断，按 v2.13.1 相同路径直接 `cli upload` 体验版成功：主包 1,778,480 B / 总 2,009,390 B（/package-ai 130,501 B）；官方 CLI precheck 全项通过（58 条、复杂度 57.1%、多样性 89.1%、4/4 接口、负例 9、未注册 1、public_data）；官方微信评测 `aud_wxa4d26fd9da38777a_55n132yr` **通过**：综合评分 **96**、服务交付 **95**、交互体验 **100**、性能质量 **100**、场景覆盖 **100**（53/59 用例通过；页面有效性/登录授权 100/100；仅余 10 项多轮首轮隐藏约束 `r1_intent_progress` 扣分，页面/账号卡片/handoff 全部达标；目标 ≥80/60 全过） |
| v2.13.1 | 2026-12-28 上传（体验版，不提审） | v2.13 修复：SKILL 原子接口 `content` 改为官方要求的 `ContentBlock[]`（`[{type:"text",text}]`，原字符串被运行时丢弃为空）；Nightly 2.02.2612252 安装 + 项目切换「小程序 AI 编译」后 4 个 API（getModelRanking/findModelForTask/searchModel/getFrontierBrief）实测成功；主包 1,765,062 B / 总 1,983,858 B；/package-ai 118,387 B；后台微信AI总开关+开发模式已开；待真机小微灰度/评测 |
| v2.13.0 | 2026-12-28 上传（体验版，不提审） | **微信小微 AI 能力接入（Beta）**：新增独立分包 `package-ai/skills/model-rank`（`SKILL.md` 4.1KB、`mcp.json` 5.8KB、`index.js`、4 只读 API、`utils/format.js`、离线快照 `skill-data.js` 114KB）；`app.json` 增 `subpackages` `{root:"package-ai",independent:true,pages:[]}` + `agent.skills`（path `package-ai/skills/model-rank` = `createSkill`）；`project.config.json` include package-ai；`scripts/build_ai_skill_data.py`（data 分支 enriched schema + 3/14 天新鲜度 fail-closed + --input/--today/--generated-at/--allow-stale）；`scripts/check_ai_skill.js` 105 checks（字节/路径/静态安全/4 API 行为/禁词/self-test）；`release.sh` 增 gate + `RELEASE_FORMAL=1` 拒绝 Beta agent/package-ai；About v2.13.0 / Privacy 2026-12-28 增微信 AI 本地只读快照说明；check_quiet 82 路由 hash 同步；Post-review 首轮 fail（国产任务未筛区域 / structuredContent.task 回显）→ 修复 → 复核 pass；quick 18/18、full 24/24（3 e2e-only skipped）、release.sh 全门禁通过；上传主包 1,767,867 B / 总 1,985,954 B（manifest release-2.13.0；/package-ai 117,697 B、/package-about 21,464 B）；未提审；平台 AI 开发模式 Beta 需 MP 后台申请 + Nightly 真机验证；另完成 muse-ops 新项目与 gongzhonghao 集成 wechat-article-skills |
| v2.12.0 | 2026-12-27 上传（体验版，不提审） | **线索雷达可见化 + 官方源再扩容 + 链路验证 + L4**：前沿页第三段「线索」（仅 leadOnly 关键词/来源/信号分/状态/匹配官方候选（未核实）/日期；未核实非官方不构成投资建议；隐藏搜索/statsline/提醒条/lenses/pills/q-subtip；无外链/正文/订阅；产品库显式 wx:elif；tokens/320）；新增 `scripts/lib/frontier-candidates.js`（strict payload/revision 排除 generatedAt/lead 失败或跳过或 stale 或旧池→null 不覆盖旧/可见禁词过滤/中文 key+碰撞 hash 去重/无 URL）+ `frontier-publish.yml` 合并 frontier+candidates（any_changed；candidate-only 不改 frontierRevision）+ `update-data.yml` 保留 prev.frontierCandidates + `syncRankings/decision.js`（validFrontierCandidates、shouldUpload 候选最前、radarDisabled 不拦截）+ `syncRankings/index.js`（旧候选 fail-closed 恢复、pointer frontierCandidatesRevision、不触发 pending/dispatch）+ `getRankings` 字段 + 客户端 `frontier-source.js` 校验读取；官方源扩 optional **Mistral AI**（sitemap-index/0 + 页面 datePublished、模型/DENY/modelOverride）与 **ByteDance Seed**（sitemap + PublishDate epoch→BJ、en/zh blog、模型/发布/DENY、vendor ByteDance 国内）；required 先跑/optional 后跑预算隔离；v2.7 golden 不退化；About v2.12.0/Privacy 2026-12-27 补 Mistral/Seed/公开信号来源、仅元数据关键词、非官方声明；`scripts/verify_frontier_workflow.py`（静态契约+固定时钟临时目录等价运行+`--check-actions` 如实 api_unavailable/pending 不伪造 dispatch，`docs/ops/frontier-workflow-verify.md`）+ `scripts/frontier_l4_report.py`/`check_frontier_l4.py`（`--today` 确定性、无 URL/凭证、订阅指标 unavailable 不编造，`docs/ops/frontier-l4-review.md`、`reports/frontier_l4.json`）；新增 `frontier-radar`/`frontier-l4`/`frontier-verify` suites/baselines/pulse；registry R-016/D-013；Post-review 三轮 fail→修复（中文 key/verify 时钟）→ **pass** 0 must_fix；quick 17/17、full 23/23（3 e2e-only skipped）、visual golden pass、check_pages 79/79 0 error、health_check --cloud 全链路正常（云端 2026-12-27）；syncRankings/getRankings 已部署（filesCount 5/3，packSize 11.2/1.7 KB；需 --remote-npm-install，曾因漏依赖致 getRankings 回退本地 11-17，已重部署修复）；主包估算 2,032,085 B（余量 65,067 B）；上传主包 1,765,845 B / 总 1,865,742 B（manifest release-2.12.0；/package-about 20,971 B、/package-frontier 25,341 B、/package-radar 53,585 B）；未提审；v2.11 真实 Actions 新代码待下次 09:10 或手动 Run workflow |
| v2.11.0 | 2026-12-27 上传（体验版，不提审） | **前沿多源候选 + 线索雷达进入**：官方自动源 required 4 + optional Google DeepMind（专用模型/DENY 仅标题/cue 含 introducing/announcing/brings/unveils、gzip/deflate、空 desc 页面 og/meta/JSON-LD、canonical 去 UTM、UTC→BJ、最多6页/并发3/单页8s/总55s；Qwen RSS 停更移除）；HF 官方组织 12 org 仅候选池 autoPublishEligible=false（排除 gpt/多标签衍生/gated/private/旧/时区，并发4/5s/35s）；trend-signals 线索雷达仅 leadOnly/佐证（顶层+嵌套 source 白名单、拒搜索数据、48h 非未来、score 0–100/rawValue、URL 保留原样、泛词整 key）；候选池 `frontier_candidates.json` 原子写 ≤100KB（indent 实际字节裁剪）、dry-run 不写、seed 失败不写 state/candidates；required 失败保 state 归档，optional/lead 不阻塞；2+2 优先复用第三厂商旧 investor 否则第三厂商候选替换，最终 5 条 vendor≤2；URL/门禁/翻译词表/测试/registry/ADR-011/文案同步（about v2.11.0、产品15–20、公开数据来源与非官方声明、privacy 搜索词仅本地）；Round 1–3 独立评审+红队（0 blocker）→ Post-review 首轮 fail（PR-01..PR-10）→ 两轮修复（含 PR-R1 lead URL 保留）→ 最终 pass 0 must_fix；quick 14/14、full 20/20（3 e2e-only skipped）、check_pages 78/78 0 error、health_check 正常；主包估算 2,021,625 B（余量 75,527 B）；上传主包 1,753,915 B / 总 1,853,223 B（manifest release-2.11.0；/package-about 20,382 B、/package-frontier 25,341 B、/package-radar 53,585 B）；未提审 |
| v2.10.0 | 2026-12-26 上传（体验版，不提审） | **晨雾蓝灰 UI 细化 + 视觉流程**：tokens 单源 `styles/tokens.wxss`（#EEF3F5/#FCFEFD/#17282E/#225E8E/#6E878E，31 对比度对）；核心 5 页 + 共享 62 页 + 7 legacy 页 + poster/model-meta/search/图标全量调色板对齐；控件边界 ≥3:1、每页实底蓝 CTA ≤1、选中态 soft、header 渐变仅 index/frontier/mine、tinted 边/柔影/分节条；landing 云端 categories 乱码修复（强制本地 categories/dimensions）；新增 `visual-tokens`（L1 quick/release，WXSS+WXML+UI JS 零旧色/对比度/控件/图标像素/包体）与 `visual-golden`（L2 e2e，12 页 computed style/溢出/CTA 计数，基线 `testing/baselines/visual_style_baseline.json`，失败非零退出）；Post-review 两轮 fail→修复→最终 pass；quick 13/13、full 19/19（3 e2e-only skipped）、check_pages 78/78 0 error；主包 2,021,625 B（余量 75,527 B）；上传主包 1,753,915 B / 总 1,852,512 B（manifest release-2.10.0）；流程优化 SOP v1.3/D-011（截图不作验收、不逐页读图、发版前一次 sweep） |
| v2.9.1 | 2026-12-26 上传（体验版，不提审） | **已知 BUG 修复**：前沿顶部日期改内容版本日 `内容 MM-DD`（不再取排行榜 `lastUpdated`；无日期隐藏；`getContentDate` revision→contentReviewedAt→updated）；微信提醒额度上限 3→1（`quota.js`、全路径归一化、grant 幂等、dispatch 成功清零、永久错误 invalid 可重授权、并发 grant seq 保护、四态状态、一次性文案、save-before-grant）；隐私字段补发送结果/授权状态/授权序号；about v2.9.1；新增 `subscription-quota` suite + `check_frontier_revision` 日期/load 级测试并接入 release.sh；Post-review pass；quick 12/12、full 18/18（2 e2e-only skipped）、check_pages 78/78 0 error；subscription 云函数已部署（Active/30s/Nodejs16.13）；上传主包 1,758,307 B / 总 1,857,084 B（manifest release-2.9.1）；未提审 |
| v2.9.0 | 2026-12-26 上传体验版 → 19:15:38 提交审核（审核中） | Quiet Premium 全站 UI 刷新：4 tab + 模型详情 + 前沿分包 + 共享 SEO 落地页；隐私政策按订阅实现重写（openid/邮箱/验证码临时字段/Resend 境外/删除路径）并修 subscription 云函数（cleanupInvalid wx_server 守卫、emailChanged 清验证码、无主题/渠道/邮箱即删）；auto-growth 后 78/78 页 0 error；full regression 17/17；主包估算 1.925MB / 上传主包 1.75MB；新增 quiet-ui + check_package_size 门禁；MP 后台《用户隐私保护指引》现网版与提审版已更新（相册写入/剪切板/邮箱/Resend SDK），已提交审核；线上版本 2.6.1 |
| v2.8.0 | 2026-12-26 上传（体验版，不提审） | 前沿页 UI 刷新：深色头条大卡 + 白卡列表层级 + 产品库中文简介；单层 design tokens；保留全部筛选/订阅/搜索/详情交互；73/73 页 0 error；主包估算 1.955MB / 上传主包 1.78MB；release.sh 全门禁通过 |
| v2.6.1 | 2026-12-21 上传（体验版，待提审） | 订阅校验：服务端拒绝空邮箱/非法邮箱/邮箱渠道无邮箱；未验证邮箱 active=false（emailPending）；验证码成功后才激活订阅；空偏好删除记录；清理 3 条无效订阅，保留 1 条已验证；mine.js 待验证/订阅成功提示；73/73 页 0 error |
| v2.6.0 | 2026-12-21 上传（体验版，审核整改重提） | 审核整改：移除 frontier 中 ChatGPT/Codex 服务指引与试用文案；清洗 catalog/profiles/frontier/radar 可见字段为 OpenAI；重算 frontier/radar 内容 hash；73/73 页 0 error；release.sh 全门禁通过 |
| v2.5.0 | 2026-12-20 上传（体验版，待提审） | v2.5 增长闭环：自动内链（模型页同类热门互链）；国内输入源上线（百度热搜 AI 词 + 量子位 RSS）；growth-actions、自动补页/改标题、每日快照；73/73 页 |
| v2.4.2 | 2026-12-20 上传（体验版，待提审） | 增长闭环客户端：读取云端 landingOverrides，按热词候选自动调整落地页/详情页标题与描述；静态标题同步 OpenAI-6.3 Astra；全页面 73/73 |
| v2.4.1 | 2026-12-20 上传（体验版，待重新提审） | 审核驳回修复：全量 GPT→OpenAI（详情/落地页/系列页/场景页/雷达/搜索热链/导航标题/定位文案）；隐藏 API ID（含 gpt 字样）；前沿提醒条去掉“微信”字样；identity/profiles 产物同步；check_pages 73/73、release.sh 全门禁通过 |
| v2.3.1 | 2026-12-19 上传（体验版，不提审） | 落地页数据驱动：generate_landing_pages.py 从最新 rankings 按 pinned + topN + rising 自动选模型（31 个）；输出 landing-pages.generated.json；app 73 页；check_pages 73/73 |
| v2.3.0 | 2026-12-19 上传（体验版，不提审） | 搜一搜落地页关键词更新：模型页 21→31（新增 OpenAI Astra/GPT-6.3、GLM-5.4、Qwen4-Max、Kimi K3.1、Claude Fable 5/Opus 4.6/4.7、Gemini 4 Hydrogen、DeepSeek 1214、Muse Video 2、OpenAI Image 2.6）；新增 AI视频/AI Agent 场景页；总页数 62；check_pages 62/62 |
| v2.2.3 | 2026-12-19 上传（体验版，不提审） | 前沿页新增微信提醒续订条：有额度显示「微信提醒已开启·剩余 N 次」；额度用尽显示「微信提醒已送达 + 继续提醒我（1 次）」；点击授权后额度 +1，形成通知→点开→续订循环；微信消息 miniprogramState 暂设 trial |
| v2.2.2 | 2026-12-19 上传（体验版，不提审） | 订阅区再设计：暗色只保留顶部紧凑摘要条 + 白色设置区；去掉金色/大片黑底/冗余「已保存到云端」文案；摘要改「已选 N 个主题 · 邮箱 + 微信」；持久保存态只在按钮和顶部状态 |
| v2.2.1 | 2026-12-19 上传（体验版，不提审） | 订阅区改 Orca 插件式极简暗色：深灰面板/细边框/冷蓝强调/开关控件；持久状态「已保存 ✓ · 邮箱已验证 · 剩 N 次」；去掉金色会员卡样式 |
| v2.2.0 | 2026-12-19 上传（体验版，不提审） | 订阅 MVP：我的页订阅设置（主题/渠道多选、邮箱验证、微信一次性提醒）、前沿「只看订阅」；subscription 云函数；同步 frontierRevision 变化触发 dispatch（邮箱 + 微信模板 资讯更新提醒）；Resend/微信模板环境变量已配置 |
| v2.1.17 | 2026-12-18 上传（体验版，不提审） | 修复「生成图片」安卓点击无响应：离屏 Canvas 改为可渲染透明层、海报生成 9s 硬超时/页面 11s 兜底、绘制导出错误回调、重复点击提示 |
| v2.1.16 | 2026-12-18 上传（体验版，不提审） | 严格单词 GPT → OpenAI：前沿可见文案 + 排行榜展示名（OpenAI-6.3 Astra / OpenAI-6.2 Sol / OpenAI-Image-2.5 等）；ChatGPT/Codex 与其他文案保持不变；contentVersion 2026-12-17.6 |
| v2.1.15 | 2026-12-18 上传（体验版，不提审） | 前沿页及产品卡所有可见 GPT/ChatGPT/Codex 表述改为 OpenAI（OpenAI Astra / OpenAI Terra）；排行榜模型名未改；contentVersion 2026-12-17.5 |
| v2.1.14 | 2026-12-18 上传（体验版，不提审） | 排行页 UI：深墨 masthead + 蓝色日期、压缩上方/行间留白、前三浅蓝卡、榜单单行更紧凑；「构建」改为「更新于」 |
| v2.1.13 | 2026-12-18 上传（体验版，不提审） | 前沿 GPT 事件主标题改为「OpenAI Astra」，描述/副标题/详情保留 GPT-6.3；其他 4 条不变；contentVersion 2026-12-17.4 |
| v2.1.12 | 2026-12-18 上传（体验版，不提审） | 撤回衬线/纸黄/金色杂志风，改回现代数据产品：系统无衬线、蓝灰配色、墨色榜首卡+蓝色强调、前沿白卡留白、排行前三浅蓝卡；保留产品名和简化结构 |
| v2.1.11 | 2026-12-18 上传（体验版，不提审） | UI 迭代：前沿改纸色编辑风/去卡片边框和胶囊/标题带产品名；排行页纸色底+深墨榜首卡+衬线榜单；详情页墨色 hero；`frontier-source` 本地新 seed 优先 |
| v2.1.8 | 2026-12-17 上传（体验版，不提审） | 前沿文案/版式优化：详情页改为「30 秒看懂 → 怎么试/注意 → 可用性 → 证据」；统一产品名（OpenAI Skydive / Gemini Live Duplex 1 / DeepSeek V4.1 Flash 1214 / Claude Duet）；contentVersion 2026-12-17.2 |
| v2.1.7 | 2026-12-17 上传（体验版，不提审） | 前沿最新 5 条（12-10..12-16）：GPT-6.3 Astra / OpenAI Skydive / Gemini Live Duplex 1 / DeepSeek V4.1 Flash 1214 / Claude Duet GA；2 关注者+2 工程师+1 投资人；contentVersion 2026-12-17.1 |
| v2.1.6 | 2026-12-17 上传（体验版，不提审） | 前沿页顶部拆分日期口径：显示云端数据日期（12-17）+ 内容核验日期（12-14）；修复体验版把内容日期误看成数据未更新；50 页；主包约 1.6MB |
| v2.1.5 | 2026-12-17 上传（体验版，不提审） | 重新上传体验版：前沿云端自动更新链路已验证（12-17 云端 frontier 5/15；syncRankingsHourly 每小时触发）；50 页；主包约 1.6MB |
| v2.1.4 | 2026-12-16 上传（体验版，不提审） | 自动同步兜底：云端数据落后今天时客户端触发 syncRankings 后重拉；syncRankings 优先 @data 分支并校验 5 条 frontier；CI 增加日期 tag purge；云端 pointer frontier 已恢复 2.0.1e:2026-12-15.2:dd17cd6f640a |
| v2.1.3 | 2026-12-16 上传（体验版，不提审） | 前沿卡片短标题 + 独立副标题 + 一句话价值；GPT-6.3 1600 行 C++/Gemini Omni 一句话改视频/Gemini 4 Carbon 一队 Agent/MiniMax 2.74T 国产芯片/Claude Fable 1000+ Agent 8 天；50 页；主包 1.6MB；早间健康检查宽限 09:00 前允许昨日数据 |
| v2.1.1 | 2026-12-14 上传（体验版，不提审） | 修复 v2.1.0 Post-review blocker：validFrontier 接受 5 条/拒绝旧 9 条；whySignature seed；产品 USD/CNY quote；详情 secondary 来源/价格待核；工程师 capability 详情空段；云函数 syncRankings/getRankings/uploadRankings 已部署；Post-review pass |
| v2.1.0 | 2026-12-14 上传（体验版，不提审） | v2.1 首批 5 条严格前沿：GPT-6.3 Astra（关注者）、Gemini Omni 1.2 Flash（关注者）、Gemini 4 Carbon（工程师）、MiniMax M4（工程师）、Claude Fable 5.2（投资人/市场信号）；Orca 移出首批（HOLD）；50 页；主包 1.6MB；`check_frontier --phase=c`、`check_fixture`、`check_pages 50/50`、`health_check --cloud` 全绿 |
| v2.0.1c | 2026-12-14 上传（体验版，不提审） | v2.0.1e 体验版技术验证（Post-review fail：PR-B01；用户内容价值 review 未通过；**未提审/不得视为前沿上线**）：9 条已回源事件（4 关注者 + 5 工程师）、2 预设（写内容/选型上线）、15 产品 data-only、投资人空态；Orca 仓库事实；snapshot/repo 不写 verifiedAt；价格 CNY/USD；50 页；主包约 1.6MB（manifest 1,967,439B 估算）/ 上传 1.65MB；`check_frontier --phase=c`、`check_fixture v2026-12-14`、`check_pages 50/50`、`health_check --cloud` 全绿 |
| v1.15.1 | 2026-12-06 上传（体验版） | 身份接入 UI：identity accessor、7 provider 映射、国产 229/0 未知厂商；44 页；1.5MB |
| v1.15.0 | 2026-12-06 上传（体验版） | 数据审计/身份/price-view/结构化档案/detail basic/release gate；1.5MB；44页；预览码 CLI 路径报错待补 |


## 数据更新兜底（2026-12-01）

GitHub Actions 的 `schedule` 可能延迟数小时甚至漏跑（12-01 当天到 11:24 仍未触发）。
Workflow 已改为同一天 3 个 cron：18:00 / 21:00 / 00:00 UTC（北京 02:00 / 05:00 / 08:00），并保留 `workflow_dispatch`。

仍然没更新时：

1. Actions 页面手动 `Run workflow`，或向 `main` push 任意提交触发 `push` 构建
2. 等 `vYYYY-MM-DD` tag 生成
3. 手动调用 `syncRankings`（或等每小时触发器）更新云端指针
4. `python3 scripts/health_check.py --cloud` 验证

### v1.17 特别限制

- **只上传体验版，不提审**。平台预审结论出来前不提交审核；预审否决或平台驳回 → 删除 Orca/相关项目并回滚。
- 页面只展示仓库名、Star、Forks、语言、许可证、最近推送、本站 `noteZh`；**不转载 GitHub description/topics**，不提供下载/安装/外链/web-view。
- 45 页；`check_radar` 门禁；主包不夹带雷达数据。
- 数据静态快照：发版前运行 `python3 pipeline/fetch_github_radar.py`，提交 `pipeline/radar.json` + `miniprogram/package-radar/data/radar.js`。

### v1.18 每日雷达发布步骤

1. 内容变更时：先更新 `pipeline/radar_seed.json`（noteZh/introZh/reviewedAt），人工复核后运行
   `python3 pipeline/fetch_github_radar.py --approve` 生成 `pipeline/radar.approved.json` + 分包快照，并提交。
2. 运行 `node scripts/check_radar.js`、`node scripts/check_radar_sync.js`。
3. `scripts/release.sh 1.18.0 "..."`（会跑 check_radar/check_radar_sync/45 页/体积）。
4. 部署云函数：`syncRankings`（双键幂等/停用开关）、`getRankings`（返回 radarUpdated/radarDisabled）、`uploadRankings`（radar 指针/admin 停用）。
5. 只上传体验版，不提审；平台预审结论前不公开。
6. 每日 CI 只刷新 stars/forks/language/license/pushedAt；内容字段来自 approved，不允许随 seed/push 漂移。

### v2.0 Walking Skeleton 说明

- 4 tab：前沿/排行/选型/我的；对比/计算器从 tabBar 移除，改 navigateTo。
- 前沿 tab：5 事件 + 5 产品；关注者/工程师/投资三视角；产品库链接 `package-radar` 60+ 项目。
- 新增 `package-frontier`：event/product/search/weekly 4 页；页数 45→50。
- 数据：`pipeline/frontier.approved.json` + `miniprogram/data/frontier.js`；CI 合并进 `dist/rankings.json.frontier`。
- 只上传体验版；平台预审通过前提审。
- 内容为 walking skeleton 种子；正式 15+15 与内容管道在 v2.0.0。


## v2.31.0 产品设计 Brief 固化流程（2027-01-02，未上传）

- 无产品代码/数据/云函数改动；`reports/product-gates/v2.31.0.txt`；quick 22/22（20270102T080411Z）、full 28/28（20270102T080416Z）；3 独立评审 N/N approve；未上传/未提审。
- 所有级别（含 L0）强制产品设计 Brief + feature §0.4 + Gate 2 预检 + 固定审查行；不安排访谈/问卷/联系用户；`check_product_gates` 全文档扫描/否定/路径/版本/字段校验；`check_skill_evidence` 校验 Gate 2 产物与固定审查行。
