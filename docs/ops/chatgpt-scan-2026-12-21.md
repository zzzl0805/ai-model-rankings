# 全包 GPT / ChatGPT 残留扫描（2026-12-21）

> 扫描范围：`miniprogram/`（380 个文本文件，排除 node_modules）；另查 `data` 分支 rankings.json。
> 结果：包内含 `GPT/ChatGPT` 的文件 27 个，共 **1156 处**（另 OpenAI 1632 处）；`data` 分支 rankings.json 约 **558 处**。
> 运行时展示层已做 GPT→OpenAI 清洗，以下列出的是**包内原始字符串残留**（静态扫描/审核抽查仍可能命中）。

## 1. 数据文件（最高风险：原始内容仍在包内）

| 文件 | 命中 | 位置与示例 |
|---|---:|---|
| `miniprogram/data/rankings.js` | 478 | 模型原始名 `data.*.*[].name`：如 `GPT-5.6 Sol (xHigh)`、`GPT-6 Astra (Max)`；展示层经 identity/normalize 清洗，但原始数据仍在包内 |
| `miniprogram/data/model-catalog.js` | 261 | `events[].title/summary` 各 9 处（如 `GPT-6.2 Astra 上线 OpenRouter`）；`companies.openai.summary`（`GPT 与 o 系列…同时运营 ChatGPT`）；`families.gpt-6.name/nameZh/description`；模型 `displayName/summary/strengths` 等 |
| `miniprogram/data/profiles.js` | 252 | `items[].name` 80、`displayName` 29、`familyName` 29（`GPT-5 系列`）、`summary` 26、`profileId/sourceUrl`（`openai/gpt-*`，ID/URL） |
| `miniprogram/data/frontier.js` | 15 | `events[].howToTry` 2（`ChatGPT、Codex 或 API 试`、`ChatGPT macOS 桌面端…`）、`env` 2、`lensCopy` action 2、`secondaryEvidence[].quote` 1、`relatedProductIds` 2 |
| `miniprogram/package-radar/data/radar.js` | 17 | `items[].name` 5（MetaGPT/nanoGPT/FastGPT/AutoGPT/gpt4all）；`noteZh/introZh`（`开源 GPT 训练教学项目`）；fullName/url 含 GPT |
| `miniprogram/utils/landing-config.js` | 14 | `models[].name` 4、`modelRules.pinned[].name` 2（匹配键）如 `GPT-6.3 Astra (Max)`、`GPT-Image-2.6 Sunburst (Medium)`；页面标题已清洗 |

## 2. 路由与页面配置（非展示文字，但静态扫描命中）

| 文件 | 命中 | 说明 |
|---|---:|---|
| `miniprogram/app.json` | 16 | 路由路径：`pages/model-gpt-6-astra/...`、`model-gpt-6-2-astra`、`model-gpt-6-3-astra`、`model-gpt-5-6-sol`、`model-gpt-6-1-sol`、`model-gpt-image-2-5/2-6`、`family-gpt-6` 等 |
| `miniprogram/pages/model-gpt-*/model-gpt-*.js` | 各 1–2 | `Page(create({ name: "GPT-..." , slug: "gpt-..." }))`（匹配键）；页面 JSON 导航标题已清洗，无 GPT |
| `miniprogram/pages/family-gpt-6/family-gpt-6.js` | 2 | `familyId: "gpt-6", slug: "gpt-6"` |

## 3. 清洗代码/注释/文档（非用户可见内容）

| 文件 | 命中 | 说明 |
|---|---:|---|
| `miniprogram/utils/model-meta.js` | 31 | `NAME_MAP` 原始 GPT 值 + `normalizeGPTDisplay`/`sanitizeVisible` 规则与注释 |
| `miniprogram/utils/landing-data.js` | 20 | 展示层 normalize 调用与注释 |
| `miniprogram/utils/catalog.js` | 6 | sanitize 逻辑注释/字段 |
| `miniprogram/utils/identity.js` | 2 | `normalizeGPTDisplay` 调用 |
| `miniprogram/utils/priced-models.js` | 2 | `normalizeGPTDisplay` 调用 |
| `miniprogram/pages/detail/detail.js` | 6 | `normalizeGPTDisplay` 调用 |
| `miniprogram/pages/index/index.js` / `mine/mine.js` | 各 1 | `normalizeGPTDisplay` 调用 |
| `miniprogram/package-radar/pages/radar/radar.js` | 7 | 展示层 `normalizeGPTDisplay` 清洗 |
| `miniprogram/cloudfunctions/trendScan/logic.js` | 7 | 策略分析用 `sanitizeGpt` 规则 |
| `miniprogram/OPTIMIZATION_PLAN.md` / `PRICING_STRATEGY.md` | 3+1 | 包内文档（非页面） |

## 4. 云端数据（不在包内，但客户端会下载）

- `data` 分支 `rankings.json`：约 558 处 `GPT/ChatGPT`（模型原始名 + `frontier` 中 `howToTry/env/action` 等）
- 客户端运行时 `frontier-source.sanitizeVisible` 会清洗 frontier；`identity/normalizeGPTDisplay` 清洗模型展示名；但**云端原文仍含 ChatGPT/GPT**。

## 5. 当前结论

- **页面 WXML、页面 JSON 导航标题**：已无 GPT/ChatGPT（扫描无命中）。
- **但 package 内原始数据文件仍有大量残留**：
  - 用户可见风险最高：`frontier.js` 的 `howToTry/env/lensCopy.action`（含 `ChatGPT、Codex 或 API 试`）、`model-catalog` 公司简介/事件摘要、`profiles` 摘要、`radar` 项目名/简介
  - 静态扫描/审核如果检查代码或资源文本，会命中 `ChatGPT/GPT`
  - 页面路径/slug/ID 也含 `gpt-*`（路由标识，非展示文字）

## 6. 建议清理顺序

1. **先清“ChatGPT 服务内容”**（最可能触发审核）：
   - `frontier.approved.json` / `frontier.js`：`howToTry/env/lensCopy.action` 去掉 `ChatGPT/Codex/API 试`，改成“查看公开来源/模型信息”
   - `model-catalog` 公司简介/事件摘要、`profiles` 摘要、`radar` 项目名/简介统一改为 OpenAI/中性表述
2. **再清包内数据原文**：对 `rankings.js/profiles.js/model-catalog.js/radar.js` 的展示字段做源数据清洗或构建时生成清洗副本（保留匹配键）
3. **最后处理路由/slug/ID**：如果审核要求“包内零 GPT 字样”，把 `pages/model-gpt-*`、`family-gpt-6`、`gpt-*` id/slug 整体改名（影响云端数据/旧落地页链接，需一次性迁移）
4. 重新跑全包扫描 + `check_pages` + `check_frontier` + `release.sh`
