# 技术决策记录（ADR）

> **在读这篇之前，不要推翻已有设计。** 每条都记录了"当时为什么不选另一个方案"。
> 新增决策时追加到末尾，格式：背景 / 决策 / 理由 / 后果。

---

## ADR-001 数据走云存储，不走云数据库

- **日期**：2026-08
- **背景**：整份排行数据约 900KB，需要让所有用户读到最新版
- **决策**：数据文件上传云存储，数据库只存指针 `{fileID, lastUpdated}`
- **理由**：
  - `wx.cloud.callFunction` 返回值上限 **1MB**，整份数据回传会顶线
  - 前端直接写数据库单次 **512KB** 上限
  - 云存储单文件上限 50MB，够用
- **后果**：多一次 HTTP 下载；需要处理文件权限（见 ADR-002）

---

## ADR-002 云函数生成签名链接，而不是客户端直接下载

- **背景**：云存储默认权限「仅创建者可读写」，客户端 `downloadFile` 只有上传者能成功 →
  真实用户全部退回本地旧数据（表现为"别人看到的是上个月数据"）
- **决策**：`getRankings` 云函数在服务端调 `cloud.getTempFileURL`，返回签名链接；客户端用 `wx.downloadFile(url)`
- **理由**：云函数有完整存储权限，不受安全规则限制；签名链接可被任意客户端 HTTP 下载
- **被否决**：改存储权限为「所有用户可读」→ 基础版需付费
- **后果**：链接有有效期，每次打开都要调一次云函数（<1KB 返回，很快）

---

## ADR-003 上传云存储必须用唯一路径

- **日期**：2026-08-13（踩坑后）
- **背景**：同名覆盖 `rankings/rankings.json` 后，CDN 边缘节点仍返回旧内容，
  用户拿到几天前的数据，而数据库指针显示已更新
- **决策**：路径改为 `rankings/rankings-<日期>-<时间戳>.json`
- **理由**：CDN 对全新 URL 无缓存，直接回源
- **后果**：云存储会堆积文件（约 900KB/天，5GB 免费额度够用多年）

---

## ADR-004 arena.ai 被 Cloudflare 拦时，回退 HuggingFace 官方数据集

- **日期**：2026-11-15
- **背景**：arena.ai 全站 403，网页抓取完全失效；无头/有头/代理/换域名全部无效
- **决策**：新增 `fetch_lmarena_hf.py`，从 `lmarena-ai/leaderboard-dataset` 取数；
  `update.sh` 爬虫优先、失败自动回退
- **理由**：官方数据集每日更新、结构化（含置信区间/票数）、不受 Cloudflare 影响
- **代价**：缺 `image-to-webdev` 类目（用上次数据兜底）；需要代理
- **后果**：数据不再依赖单一网页源

---

## ADR-005 用 jsDelivr + 日期 tag 分发数据

- **日期**：2026-11-16
- **背景**：微信云函数在腾讯云境内，**访问 GitHub Pages 60 秒超时**（不是慢，是连不上）
- **尝试过的无效方案**：
  - 直接 GitHub Pages → 超时
  - `raw.githubusercontent.com` → 超时（被墙）
  - jsDelivr **分支 URL** → 可用但缓存 12 小时，数据看起来没更新
  - `data.jsdelivr.com` resolve API → 返回 `version: null`，拿不到 SHA
- **决策**：CI 每天给 data 分支打 tag `vYYYY-MM-DD`，云函数按「今天/昨天/前天」的 tag 取数
- **理由**：tag 是不可变 URL，每天一个新地址，**天然不会命中旧缓存**
- **后果**：CI 必须记得打 tag；没有当天 tag 时自动回退前一天
- **时区（2026-11-21 修正）**：tag 与 `lastUpdated` 统一用**北京时间**（CI 设置 `TZ=Asia/Shanghai`，云函数按 UTC+8 计算 tag 日期）。此前用 UTC 日期，18:00 UTC 触发会把数据标成前一天，云端按北京日期取不到「今天」的 tag；GitHub cron 延迟时更明显

---

## ADR-006 云函数超时在控制台设置，不在 config.json

- **背景**：`config.json` 里写 `"timeout": 60` 不生效，函数一直是默认 3 秒，
  下载 900KB 必然超时
- **决策**：在「微信开发者工具 → 云开发控制台 → 云函数 → 配置」改为 60 秒
- **注意**：重新部署**不会**重置该设置；如果发现又变 3 秒，去控制台改回
- **症状**：`errCode: -504003 | Invoking task timed out after 3 seconds`

---

## ADR-007 现阶段优先增长，不做广告变现

- **日期**：2026-11-16
- **背景**：累计 UV 33，流量主门槛需 500+；按当前量级广告月收益不足 10 元
- **决策**：30 天内不做广告，全部精力放在用户增长与留存
- **理由**：广告需要流量才有意义；早期加广告会伤害体验和留存
- **重新评估条件**：累计 UV > 500 且日均活跃 > 200

---

## ADR-008 建立 docs/ 文档机制

- **日期**：2026-11-16
- **背景**：项目里散落多份过时文档（有的描述与代码不符），且 AI 每次会话需要重新摸索，
  容易重复踩同样的坑
- **决策**：
  - `CLAUDE.md` 作为 AI 唯一入口，包含铁律与文档索引
  - `docs/` 为唯一权威文档源，旧文档标记为历史参考
  - 每个需求/功能一份文档，用固定模板
  - 重大技术选择追加 ADR
- **后果**：新增需求必须先写文档再写代码

---

## ADR-009 开源雷达用发布版静态快照，不接每日云链路

- **日期**：2026-12-08
- **背景**：v1.17 要在个人主体小程序内做 GitHub 开源项目目录；合规评审对“按 Star 排序的第三方项目目录”有 2.5.10 保留意见，且 L2 预算 ≤2 人日。
- **决策**：
  - 数据用 `pipeline/radar_seed.json`（60 个人工收录仓库）→ `fetch_github_radar.py` → `package-radar/data/radar.js`，随版本发布；
  - 不改 `syncRankings`、不改 admin、不改每日 CI 数据链路；
  - 不转载 GitHub `description`/`topics`，只用本站中性 `noteZh`；页面不提供下载/安装/外链/web-view。
- **理由**：
  - 单页 + 静态数据可在 2 人日内完成；不引入云函数/幂等/last-good/内容审核的复杂度；
  - 第三方文本不进入小程序，内容安全面最小；
  - 合规未确认前不做每日分发，降低平台审核风险。
- **代价**：Star 数据只在发版时刷新；用户看到的是快照日期，不是每日最新。
- **后续**：v1.17.1 若合规确认，再接 GitHub Actions → data tag → 云函数，复用 v1.16 之前的链路；届时再补 `radar.revision` 幂等与内容审核。

---

## ADR-010 开源雷达改为每日数字字段云端分发（内容仍随版本冻结）

- **日期**：2026-12-09
- **背景**：v1.17 的静态快照无法满足“每天更新”；用户 2026-12-09 明确要求“开源雷达的数据也要每天更新”。v1.17 内部合规评审对 2.5.10 的 reject 仍未解决；本条只记录技术决策，不代表合规通过。
- **决策**：
  - 内容真值：`pipeline/radar.approved.json`（由 `--approve` 从 seed 生成，随发版提交）。日报 CI **只**从 GitHub 刷新 stars/forks/language/license/pushedAt；`id/fullName/owner/name/url/category/noteZh/introZh/reviewedAt/categories` 逐项来自 approved，seed 与 approved 不一致时雷达步骤失败。
  - 链路：CI → `pipeline/radar.json` + `pipeline/radar.run.json` → `scripts/lib/merge-radar.js` 合并进 `dist/rankings.json` → data tag → jsDelivr → `syncRankings` → 云存储 → 客户端。
  - 失败：run.ok=false 时 merge 强制 `stale=true`；无 approved/无 radar 时不挂 radar；fallback 只复用 approved 中仍存在的仓库数字字段，已移除仓库不得复活。
  - 停用：云端指针 `radarDisabled=true` 时 `syncRankings` 剔除 radar；admin 页提供“停用云端雷达（紧急）”。这是停止云端分发，不删除已安装客户端内的本地快照；合规移除必须重新发版。
  - 客户端：云端 radar 必须 `contentHash` 与本地快照一致才展示；否则回退本地快照并提示“云端内容与本地版本不一致”。旧客户端无此校验，是已知残余风险。
  - 同日 tag 缓存：只承诺“每天第一份快照可见”，不承诺同日多次更新立即生效。
- **理由**：每日刷新数字字段可满足用户需求；内容随 approved/发版冻结，降低 2.5.19 内容漂移；停用开关走 DB，不依赖下一次 CI。
- **代价/残余风险**：
  - approved.json 仍在 main 上，有写权限者可通过同时修改 seed+approved+snapshot 绕过；客户端 hash 校验只保护新客户端，旧客户端不保护。
  - 平台预审未提交；2.5.10 对“按 Star 排序的第三方仓库目录”的定性仍未解决；只上传体验版、不提审。
  - 本地快照随包分发，停用开关不能清除已安装客户端内的内容；合规移除必须发版。
- **后续**：平台预审结论/公开提审前，补 release tag + approvedHash 绑定、msgSecCheck、人工复核记录；若平台要求删除 app-like 仓库，按 seed→--approve→发版流程移除。


---

## ADR-011 v2.11 前沿多源候选 + 线索雷达进入候选池

- **日期**：2026-12-26
- **背景**：前沿内容 2026-12-22 后无更新；官方一手源仅 4 家；用户要求「候选源头要扩大，线索雷达也要进入」。Round 1/2 独立评审与红队指出 HF 自动发布/空 quote/衍生仓库、DeepMind 真实 feed gzip+空 desc、Qwen 源停更、lead 隔离、2+2 同厂商持续停更、state 覆盖等风险。
- **决策**：
  - 官方自动发布源 = required 4（OpenAI/Google/Anthropic/DeepSeek）+ optional Google DeepMind（专用模型/规则/文章页 og 元数据/预算）；Qwen 官方 RSS 因停更移除。
  - Hugging Face 官方组织模型（12 家）**仅进入候选池** `platformCandidates`，`autoPublishEligible=false`，不生成事件/quote/产品/investor/订阅；强过滤（gpt/衍生/gated/private/旧/时区）。
  - 线索雷达（trend-signals）**仅进入候选池** `leadOnly` 与 official 候选的 lead 佐证（leadScore/leadSignals 仅候选池），结构隔离、绝不进入 approved/seed/事件；输入做 48h/schema/顶层+嵌套 sources 白名单/搜索数据拒绝/泛词精确/上限/字节裁剪。
  - 选稿：最终 5 条同厂商 ≤2；2+2 时优先复用第三厂商旧 investor，否则候选级替换补第三厂商，仍无则 fail closed；required 失败才 fail closed 并保留 state 归档，optional/lead 失败不阻塞；候选池每次写 `pipeline/frontier_candidates.json`（≤100KB 原子写，dry-run 不写）。
  - 工作流非致命拉取 signals 分支（extraheader 不把 token 放 URL），两提交路径都带候选池并重试 push；URL/门禁/翻译词表/测试/registry/文案同步。
- **理由**：扩大候选覆盖并让线索雷达可观测，同时保持前沿事件 100% 官方可回源与合规（GPT/绝对化/下载/投资免责/不存媒体正文/不碰用户搜索词）；避免任何单源失败导致整次停更或旧 state 被覆盖。
- **代价/残余风险**：HF/媒体线索不自动发布，用户可见前沿仍需等待官方发布；DeepMind live 页面可能受上游限流；Qwen 等国产厂商仅靠 HF/lead 候选；候选池公开在 main（已清洗 GPT/无正文/无搜索词）。
- **后续**：观察 14 天候选数量/成功率/订阅触发；如需页面展示线索，另案 UI 方案评审；如未来让 HF 自动发布须先补来源披露/衍生硬过滤/quote 契约评审。


---

## ADR-012 v2.12 线索雷达可见化与独立候选同步

- **日期**：2026-12-27
- **背景**：用户要求 v2.11 链路验证、线索雷达可见、官方源再扩容、L4 复盘四项都做；线索只在候选池不可见；候选池若塞进 frontier 会改变 contentHash 并触发订阅；syncRankings 旧 shouldUpload 不认候选变更。
- **决策**：
  - 线索以独立 `frontierCandidates` 载荷存在 `rankings.json`（data 分支），`revision` 只哈希稳定字段（不含 generatedAt）；`update-data` 保留、`frontier-publish` 合并、`syncRankings/getRankings` 增 `frontierCandidatesRevision`（shouldUpload 最前判断；非法/缺失 fail-closed 恢复旧；candidate-only 不生成 pending/dispatch/不改 frontierRevision）；客户端仅展示 `leadOnly` 关键词/来源/信号分/状态/匹配官方候选（未核实）/日期，不展示 URL/正文。
  - 线索源失败/跳过/stale/旧候选池不得生成合法空覆盖旧；仅 ok+fresh 才允许空 items；可见 query 过滤绝对化/下载/广告/投资/URL；`matched` 仅 official，platform 单列。
  - 官方自动源扩 optional Mistral AI（sitemap + 页面 datePublished）与 ByteDance Seed（sitemap + PublishDate epoch→BJ，en/zh）；required 先跑、optional 后跑隔离预算；不可达 xAI/Meta AI/Zhipu/ERNIE/Hunyuan 不接。
  - 验证诚实：无 gh/token 不伪造 workflow_dispatch；提供本地等价验证与 `--check-actions` 状态；L4 报告不编造订阅指标、无 URL/凭证。
- **理由**：用户可见线索但完全隔离官方/订阅；扩源可观测；失败不覆盖旧数据；发布/同步可回归。
- **代价/残余风险**：旧 syncRankings 未部署时 candidate-only 不上传；线索无外链/正文，价值以观察为主；Mistral/Seed 是否产生窗口正例需上线观察；线索 UI 搜索/详情另案。
- **后续**：部署 syncRankings/getRankings 并校验指针；14 天 L4 复盘；若线索噪声大调整筛选/top 或加人工核验；继续扩官方源。


---

## ADR-013 微信小微 AI 能力接入（v2.13）

- **日期**：2026-12-28
- **背景**：用户要求先把微信小微做起来；小程序 AI 开发模式（Beta）要求独立分包 + SKILL.md/mcp.json/index.js/apis + app.json.agent.skills；官方暂未开放代码提审。
- **决策**：新增 `package-ai/skills/model-rank` 独立分包与 4 个只读原子接口（排行/选型/搜索/前沿），随包离线快照由 data 分支 enriched schema 严格构建（fail-closed/新鲜度门禁）；输出统一清洗 GPT/绝对化/URL/下载/投资承诺，价格双币种、未知不参与预算排序；`RELEASE_FORMAL=1` 阻止 Beta agent/package-ai 进入正式上传；仅体验版验证，不提交正式审核。
- **理由**：低成本接入微信 AI 分发入口，数据与能力复用现有榜单/前沿；不依赖网络/用户数据；Beta 隔离避免影响正式审核。
- **代价/残余风险**：快照随包更新，不能实时；微信 AI 开发模式需后台开通/Nightly 真机验证；官方未来可能调整 SKILL 规范；未开通前无实际流量。


---

## ADR-014 v2.15 前沿官方源内容范围放宽（模型/研究/产品/安全）

- **日期**：2026-12-30
- **背景**：用户指出前沿不应只限官方模型发布，AI 相关官方内容都应可进；核查 12-22..30 官方源有研究/产品/安全内容被模型名+发布词过滤，同时现网 dry-run 误收 Google 年度盘点。
- **决策**：保持 `cardKind/type=capability` 与 `lenses` 不变（老客户端/事件页兼容），新增 `contentKind` 四类与 UI 标签；`model_release` 严格具体模型+release cue（标题或官方 meta/desc；with 仅明确发布前缀；金融服务等产品语境→product_update）；deny-first 低信号/政治语境/绝对化/AI 相关性；`research`/`product_update` 默认自动发布，`safety_policy` 收窄非政治安全评估/框架/红队/风控且默认 `FRONTIER_SAFETY_AUTO=0` 仅候选池；不新增 `/policy/`、不发布媒体/社区；非模型 `subject`+含 vendor/kind/date 身份、`model=subject`、`relatedProductIds=[]`、不建假产品、旧自动产品保留至 20；按 kind 字段模板/事件页动态标题+隐藏可用性/披露；翻译 v4 兼容按 kind 校验+纯中文 fallback；Anthropic 35s 含 sitemap/news6+research4+roots2/页面日期二次过滤；push-copy kind-aware 通用中文；workflow 15min + safety env 透传；golden/fixtures/gates/registry R-019/文档同步。
- **理由**：满足用户 A（官方研究/产品/安全内容），同时守住可信/合规/老客户端/存量测试与自动发布稳定性；不自动发政策/媒体避免个人主体审核风险。
- **代价/残余风险**：`safety_policy` 默认不自动发布（仅候选池，人工开启）；通用 policy/治理/政治内容仍被硬拒，标签「安全与政策」实际默认只覆盖非政治安全；2 厂商日可能 fail-closed；Anthropic 安全/政策 slug 多被拒；skill-data 114KB 不重建旧快照暂留；push-copy 需先部署云函数；live Google 源偶发连接重置（required fail-closed）。
- **后续**：按 G-002 目标观察合入后 next run 候选/选中/fallback/源失败；30 天复盘四类分布；safety 启用前人工抽检；后续可评估新增官方源（xAI/Meta/Qwen/Kimi 等）另案。
