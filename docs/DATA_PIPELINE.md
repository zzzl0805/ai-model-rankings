# 数据管道

## 一键更新

```bash
cd pipeline && bash update.sh
```

流程：

```
[1] node scrape_lmarena.js       爬 arena.ai（约 5-8 分钟）
    └─ 抓到 <100 条 → 自动回退 python3 fetch_lmarena_hf.py
[2] node scrape_agent.js         Agent 榜（HF 源已含则跳过）
[3] node scrape_cn_prices.js     国产模型官网定价
[4] python3 build_rankings.py    合并 → miniprogram/data/rankings.js
```

## 数据源

### 主源：arena.ai（网页抓取）

- 12 个大类 × 8 个维度
- **经常被 Cloudflare 拦截**（HTTP 403「正在进行安全验证」）
- 拦截时连首页和 API 都 403，属 IP 级封锁，换 UA / 无头/有头 / 代理都试过无效
- **结论：拦了就用 HF 源，不要在这上面耗时间**

### 备源：HuggingFace 官方数据集（推荐）

数据集 `lmarena-ai/leaderboard-dataset`（CC BY 4.0，每日更新）

- 取数：`https://datasets-server.huggingface.co/parquet?dataset=...` 拿各 config 的 latest parquet
- **需要代理**（本机 `127.0.0.1:7897`，脚本自动读 macOS 系统代理）
- 按 `leaderboard_publish_date` 取最新日期

**映射表**（`fetch_lmarena_hf.py: CATEGORY_MAP`）：

| 我们的类目 | HF config | 备注 |
|-----------|-----------|------|
| text | `text_style_control` | category 含 overall/coding/math/creative_writing/hard_prompts/instruction_following/expert/multi_turn |
| webdev / vision / document / search | 同名 config | vision 的 `creative_writing_vision` → writing |
| agent | `agent` | **字段不同**：用 `score`(0~1，×100 = 净提升%) 和 `session_count`，不是 `rating`/`vote_count` |
| agent 子指标 | `agent_*` 5 个 config | 按 model_name join |
| text-to-image / image-edit / text-to-video / image-to-video / video-edit | 同名 config | |
| **image-to-webdev** | ❌ 无 | 用上次本地数据兜底 |

## 模型名清洗（`pipeline/clean_name.js`）

规则（两个抓取脚本共用）：

1. 去掉 `· License` 段
2. 去掉开头/结尾厂商名 —— **但去掉后若以数字或分隔符开头则保留**
   - `Qwen3.8-Max` → 保留（Qwen 是模型名的一部分）
   - `DeepSeek-V4.1-Flash` → 保留
   - `AnthropicClaude Opus 4.6` → 剥掉 Anthropic
3. **保留括号变体** `(High)` / `(Max)` —— 删掉会与基础版撞名

## 国产定价抓取

三个站点，**一律按表头名定位列**，不写死列序号：

| 站点 | URL | 备注 |
|------|-----|------|
| 智谱 | `open.bigmodel.cn/pricing` | 卡片布局（`.model-card`），官网只公开 2 个模型 |
| Kimi | `platform.moonshot.cn/docs/pricing/chat` | 价格用 `¥` 不是「元」；取「缓存未命中」列 |
| 阿里 | `help.aliyun.com/zh/model-studio/model-pricing` | 285 个表格，价格为「元」|

合并规则：**先到先得**（`if (allPrices[m.name]) return;`），避免阿里页的第三方托管模型覆盖官方价。

## 已知坑（都会复现，务必留意）

| # | 坑 | 对策 |
|---|-----|------|
| 1 | **维度数据累积重复**：arena.ai 切维度时保留旧 table（隐藏），`querySelectorAll` 会抓到累积行 | 只抓**可见 table**：`getBoundingClientRect().height > 0` |
| 2 | **Agent 会话数变 0**：arena.ai 新增 3 列，Sessions 不再是最后一列 | 按表头 `thead th` 定位 Sessions 列 |
| 3 | **模型名格式突变**：从 slug 改为展示名，导致撞名 + 定价失配 | 保留变体 + 归一化匹配（`_norm_key`）|
| 4 | **厂商前缀误剥**：`DeepSeek-V4.1` 变成 `-V4.1` | 剩余部分以字母开头才剥 |
| 5 | **空数据覆盖线上** | `build_rankings.py` 安全阀：<500 条拒绝写入 |

## 验证口径（改完必须跑）

```bash
node -e "const d=require('./miniprogram/data/rankings.js');
let t=0,bad=[];
for(const c in d.data)for(const k in d.data[c]){const a=d.data[c][k];t+=a.length;
  const dup=a.length-new Set(a.map(m=>m.name)).size; if(dup>2)bad.push(c+'/'+k+':'+dup);}
console.log('条目',t,'| 异常重复',bad.length?bad:'无');
console.log('agent votes为0',(d.data.agent.overall||[]).filter(m=>!m.votes).length);
"
```

合格标准：
- 总条目 > 4000
- 各维度撞名 ≤ 2（同名但不同变体的正常情况）
- agent votes 无 0
- 无空类目

## 模型档案（v1.4）

模型档案与榜单是两套数据：榜单是每日事实，档案是**低频编辑型数据**。

```
pipeline/catalog/companies.json      公司档案（15 家）
pipeline/catalog/families.json       系列档案（22 个）
pipeline/catalog/model_content.json  中文摘要/优势/适用场景（按模型名，人工审校）
              ↓
pipeline/build_catalog.py            合并 OpenRouter + 榜单 + 许可证
              ↓
miniprogram/data/model-catalog.js    随包发布（当前 66 个模型 / ~111KB）
```

```bash
# 用当天云端数据快照构建（推荐）
python3 pipeline/build_catalog.py \
  --rankings /tmp/rankings_cloud.json \
  --openrouter /tmp/openrouter_models.json   # 可选；不传则在线拉取

# 在线构建
python3 pipeline/build_catalog.py --rankings /tmp/rankings_cloud.json
```

规则：
- 只给**头部模型**做档案（当前 66 个）；长尾在详情页显示「档案建设中」，不编造。
- 中文摘要/优势来自 OpenRouter 描述与规格，只做翻译压缩；新增事实必须来自官方页面。
- 每个模型带 `sources` 与 `verifiedAt`，详情页展示来源核对日期。
- 新增模型档案：在 `model_content.json` 增加 entry（`rankingName` 用榜单原name），再运行构建脚本。
- 许可证从上游 `rawName` 的 `· License` 尾巴解析；OpenRouter 提供上下文/模态/发布/API ID。

## 开源雷达静态快照（v1.17，non-cloud）

v1.17 的「开源雷达」**不接每日云链路**；数据随小程序版本发布，原因是：合规未确认前不做每日第三方内容分发，且 L2 lean 需要把改动控制在单页 + 静态数据。

```
pipeline/radar_seed.json              人工维护 60 个仓库（5 类 × 12）
        ↓ python3 pipeline/fetch_github_radar.py
pipeline/radar.json                   {updated, source, categories, items}
miniprogram/package-radar/data/radar.js   分包内快照（module.exports）
        ↓ 随版本上传
package-radar 页面读取本地快照；不请求 GitHub、不经过云函数
```

规则：

- 只取 GitHub REST `search/repositories` 的数字/事实字段：`id/full_name/html_url/stargazers_count/forks_count/language/license/pushed_at/created_at`。
- **不抓取、不存储、不展示 `description`/`topics`**；`noteZh` 由本站编写，只描述项目类型，不含评价/推荐/下载/安装/客户端/应用商店等词。
- seed 5 类：`agent`、`devtool`、`inference`、`training`、`multimodal`，每类 ≥8；当前 60 个。
- 本地未认证时 search API 限 10 次/分钟；脚本按 6 个仓库一组、最多 10 组、7 秒间隔，正好 60 个。有 `GITHUB_TOKEN`/`GH_TOKEN` 时自动认证并缩短间隔。
- 失败不覆盖：有效仓库 <60、任一分类 <8、URL 非仓库主页、noteZh 含禁词 → exit 1，保留上一份文件。
- 发版前运行脚本，提交 `pipeline/radar.json` + `miniprogram/package-radar/data/radar.js`，再跑 `node scripts/check_radar.js`。
- 更新频率：随版本（不是每日）。页面显示快照日期；每日自动刷新放 v1.17.1，且需合规确认后再做云链路。

## v1.18 开源雷达每日更新（approved 内容真值）

> v1.17 的“静态快照”段落是历史；v1.18 起改为每日数字字段云端分发。

```
pipeline/radar_seed.json            人工编辑（noteZh/introZh/reviewedAt）
        ↓ python3 pipeline/fetch_github_radar.py --approve   （发版时，人工复核后）
pipeline/radar.approved.json        内容真值（随版本提交）
miniprogram/package-radar/data/radar.js  分包快照（同一 approved）
        ↓ 每日 CI（--ci，只刷数值）
pipeline/radar.json + pipeline/radar.run.json
        ↓ scripts/lib/merge-radar.js
dist/rankings.json.radar            {contentHash, revision, stale, enabled, items}
        ↓ data tag → jsDelivr → syncRankings → 云存储
客户端 app.js 下载 → radar 页 contentHash 匹配才用云端，否则本地快照
```

规则：

- `--ci` 只从 GitHub 刷新 `stars/forks/language/license/pushedAt`；内容字段来自 approved；seed 与 approved 不一致 → 失败/stale，不发布新内容。
- `--approve` 只在发版时由人运行，生成 approved + 分包快照；CI 永不调用。
- `radar.run.json` 记录 `ok/source/revision/updated/stale/missing`；merge helper 在 run 缺失/失败时强制 stale 或丢弃 radar。
- `radar.disabled` 文件或 `RADAR_DISABLED=1`：merge 不挂 radar；云端 `radarDisabled` 由 admin 设置，`syncRankings` 剔除 radar。
- 同日 tag 缓存：只保证每天第一份快照可见。
- 发布：先 `--approve` + 提交 approved/快照，再 `release.sh`；云函数 `syncRankings`/`getRankings`/`uploadRankings` 需重新部署。

## v2.4.0 外部热词信号（公开数据 + 榜单 diff）

```
GitHub Actions 每小时（trend-signals.yml）
  ├─ HF Hub / HN Algolia / GitHub Search（需 GITHUB_TOKEN）/ Google News RSS / OpenRouter（仅发现）+ HF trending 发现
  ├─ 国内：百度热搜（仅 AI/模型相关词，低权重；非正式接口失败隔离）+ 量子位 RSS（国内 AI 媒体）
  ├─ data 分支 rankings.json → 榜单 diff（唯一实现在 fetch_trend_signals.py）
  ├─ 读上一版 signals 分支 signals-state.json（合并 7 日基线）
  └─ 推 signals 分支 + 不可变 tag sig-YYYYMMDD-HH（北京整点）+ purge jsDelivr
        ↓ trendScan 云函数（每 30 分钟；不用 GitHub API）
  按小时 tag 探测 cdn/fastly/gcore.jsdelivr.net（单请求 5s、总 20s、observedAt≤2h）
  校验候选 → search_candidates（唯一写者；_id=sha1(canonicalKey|北京日)）
  → 管理员邮件（仅公开数据；ADMIN_ALERT_EMAIL；高优≤1/小时，汇总每日 09:00 后 1 封）
```

- 只采公开数据，不采集/不存储任何用户搜索词；应用内搜索聚合顺延 v2.4.1。
- 权重：榜单 20 / HF 20 / HN 15 / GitHub 15 / 海外 News 10 / 国内媒体 cn_media 10 / 百度热搜 baidu_hot 10；Google News RSS 只统计近 24h 条目数（不存标题/正文），≥2 条 60 分、≥5 条 100 分；HF 未命中 watchlist 的 trending 模型进入 observing（最多 5）。
- watchlist = `data.text.overall` 前 6 名模型；厂商名不作查询词；canonicalKey 归一在 Python 与 `trendScan/logic.js` 共用同一组测试向量（`pipeline/fixtures/v2.4.0/normalize_vectors.json`）。
- 预算：单请求 8s；源预算 HF 12s / HN 45s / GitHub 45s / News 45s / cn_media 10s / baidu_hot 10s / OpenRouter 12s；全局 200s；workflow 8 分钟。
- state ≤300KB 确定性裁剪：保留 top20；依次删最旧日数据、seenRepos、openrouterIds、all 尾部。
- 候选提醒默认不发管理员邮件（全自动监测，不需要人工决策）；`TREND_CANDIDATE_EMAILS=1` 才发候选提醒；连续读取失败等系统告警仍发（`TREND_EMAIL_ENABLED=1`）。
- 部署：`trendScan` 需 `action:'init'` 建集合、`action:'probe'` 验证三域名；env：`ADMIN_ALERT_EMAIL`、`TREND_EMAIL_ENABLED=1`、`TREND_ALERT_KILL`（应急停）、复用 `RESEND_API_KEY`/`EMAIL_FROM`。集合权限设仅云函数/管理端可读写。
- 验证：`python3 scripts/check_trend_signals.py`、`node scripts/check_trend_logic.js`、`python3 pipeline/fetch_trend_signals.py --fixture pipeline/fixtures/v2.4.0 --dry-run`。
- 前沿官方源自动发布（v2.7.1，2026-12-22）：`.github/workflows/frontier-auto.yml` 每日 09:10（北京）从 **官方一手源**（OpenAI News RSS、Google AI Blog RSS、Anthropic Sitemap+文章页、DeepSeek Docs Sitemap+文章页）筛选近 14 天发布，`pipeline/frontier_auto.py` 自动生成 4 条非投资人事件（2 关注者 + 2 工程师）+ 1 条自动 investor 市场信号事件（`evt_auto_inv_<key>`，`claimType=inference`，`marketSignal` 字段），并自动更新产品库（`prod_auto_<key>`，产品 15–20）；内容用 DeepSeek 翻译成中文（LLM 失败走中文模板兜底，`payloadHash:version` 缓存），可见文案不写“自动监测”，统一用中文摘要/`数据快照`/“据官方发布页整理，未独立实测”；原始 URL/摘要/payloadHash 仅存非展示 `verificationLog`；稳定 ID、`verificationLevel=snapshot`、`publishedAt`=源发布日、`updated` 置空；无候选或任一源失败保持旧内容（fail closed）；每次改写前把 curated 基线归档进 `frontier_auto_state.json.fallbackEvents` 供低 N 填充。`frontier-auto.yml` 提交后由 `.github/workflows/frontier-publish.yml`（唯一 frontier 写者）从 last-good data 分支合并新 frontier 并发布；`update-data.yml` 不再读取 main approved，只保留 prev frontier、`[skip-data]` 跳过、与 frontier-publish 共用 concurrency group；`syncRankings` 防降级 + `pendingDispatchRevision` 重试；`subscription dispatch` 按 frontier topics 过滤、分页、分通道 retryable/permanent 语义；客户端/云端统一 numeric `compareFrontierRevision`。
- 自动内链：落地页模型页自动追加同类热门模型链接（最多 8 条，按榜单名次排序）。
- 自动闭环（v2.4.2）：`trendScan` 处理候选后自动写入 `landing_overrides`（slug → 标题/描述，GPT→OpenAI 清洗）；`getRankings` 返回 `landingOverrides`；客户端 `app.js` 存入 globalData，落地页与详情页读取覆盖标题/描述，无需人工决策即可自动改页面。新模型详情页随云端 rankings 自动出现；新静态落地页仍需生成并随版本发布。
- 回滚：`TREND_ALERT_KILL=1` 停邮件；停 workflow/timer；不影响主数据链路。
