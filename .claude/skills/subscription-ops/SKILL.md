---
name: subscription-ops
description: ai-model-rankings 的订阅与推送运维手册：修改/排查邮件提醒、微信一次性订阅、frontier/ranking 触发、模板文案、每日限额、43101、pending 重试、订阅验证与手动测试发送。涉及 miniprogram/cloudfunctions/subscription、syncRankings/push-copy、email-template、subscription collection、Resend/微信推送时使用。只读问答或纯前端样式不触发。
---

# subscription-ops

> 唯一功能事实源：`docs/features/v2.2-push-strategy.md`（订阅/频控/通道规则）+ `docs/features/v2.7-frontier-auto-publish.md`（前沿触发）。
> 本 Skill 负责把分散的平台坑、排障顺序和验证命令串起来；不重复实现代码。

## 先读这些文件（按需）

| 文件 | 作用 |
|---|---|
| `miniprogram/cloudfunctions/subscription/index.js` | `get/save/requestEmailVerify/verifyEmail/grantWechat/unsubscribe/cleanupInvalid/dispatch` |
| `miniprogram/cloudfunctions/subscription/email-template.js` | 邮件 HTML/纯文本模板（kind-aware、浅色正文） |
| `miniprogram/cloudfunctions/syncRankings/index.js` | 同步后触发 dispatch、pending revision/cursor、rankingSignature |
| `miniprogram/cloudfunctions/syncRankings/push-copy.js` | 微信/邮件标题摘要、榜单 Top items、rankingSignature |
| `miniprogram/cloudfunctions/syncRankings/decision.js` | frontier revision 数字比较与防降级 |
| `miniprogram/pages/mine/mine.js` + `miniprogram/utils/subscription.js` | 客户端订阅设置/邮箱验证码/微信授权 |
| `miniprogram/pages/frontier/frontier.js` | 微信提醒续订按钮、前沿页 |
| `scripts/check_email_template.js` / `scripts/check_push_copy.js` / `scripts/check_frontier_revision.js` | L1 文案/模板/revision 回归 |
| `testing/regression.config.json` | 一键回归套件（quick/full/e2e） |

## 数据与触发模型（先理解再改）

```
frontierRevision 变化
  → syncRankings 上传新数据 + pendingDispatchRevision
  → subscription dispatch(kind=frontier) → 邮件/微信
ranking lastUpdated 变化 且 rankingSignature（可见 Top 列表）变化
  → syncRankings pendingRankingRevision
  → subscription dispatch(kind=ranking) → 邮件（榜单 Top + 本期前沿）/微信
同一用户同一渠道每日最多 1 条；frontier 与 ranking 不同时发
```

- `subscriptions` 集合 doc id = openid；关键字段：`topics`、`channels`、`email/emailVerified/emailPending`、`wechatQuota`、`lastDispatchRevision`、`lastEmailRevision`、`lastWechatRevision`、`lastEmailDate`、`lastWechatDate`。
- `frontier` 只发给 topics 含任一 `frontier_*`；`ranking` 只发给 topics 含 `ranking`。
- `syncRankings` 指针：`pendingDispatchRevision` + `pendingDispatchCursor`（frontier）、`pendingRankingRevision` + `pendingRankingCursor`（ranking）、`rankingSignature`。
- 幂等：通道成功日期 + 通道 revision；失败保留 pending，下一轮从 cursor 继续；每批 50 人、并发 5。

## 硬约束 / 禁止项

- **不打印、不提交、不写死 secrets**：`WX_APP_SECRET`、`RESEND_API_KEY`、`LLM_API_KEY` 只通过环境变量/SCF 配置读取；测试输出不得回显。
- **不做一键邮件退订**（产品决定，退订走小程序「我的 → 订阅设置」）。
- **个人主体平台限制**：不做 URL Link、长期订阅消息、submitPages、下载/安装/外链/二维码推广。
- **可见文案规则**：用 OpenAI/中性名称，不出现可见 `GPT`/`ChatGPT`；当前用户要求不写“自动监测”，邮件/微信也不要出现。
- **微信字段限制**：模板 `thing6`（资讯标题）/`thing8`（资讯摘要）各 ≤20 字，`date4` 日期；不要超长截断丢关键词。
- **邮件模板必须浅色正文 + 深色实色文字**：不用深色头 + 白字 + rgba（QQ 邮箱等会正文不可见）；保留 table 布局、纯文本版本。
- **不要把 `cloud.openapi.subscribeMessage.send` 用在云函数→云函数服务端 dispatch**：云调用只支持小程序端触发，服务端走 `sendWechatNative` + `WX_APP_SECRET`（`MINIPROGRAM_STATE=formal`）。
- **不要随便启动 automator/DevTools**：会切用户当前界面。需要查云函数/数据库时优先用微信云开发 HTTP API（`cgi-bin/token` + `tcb/databasequery|databaseupdate|databasedelete|invokecloudfunction`）或 SCF API；云函数部署使用 DevTools CLI，不跑会 `reLaunch` 的脚本；e2e `health_check.py --cloud` 需要用户同意或空闲时再跑。
- **每日上限/频控不可绕过**：每个渠道每天 1 条；手动测试发送会消耗额度 + 微信 quota，必须先确认。
- **推送不是每天固定发**：前沿 revision 不变、榜单可见 Top 不变时不应发空提醒/重复提醒。

## 排障顺序（先查事实，不要先改代码）

1. **今天有没有触发源变化？**
   - `node /tmp/get_rev.js` 或云端 pointer：看 `frontierRevision`、`lastUpdated`、`rankingSignature`；
   - 官方源今天是否有新发布（`pipeline/frontier_auto_state.json` / frontier-auto 运行）；
   - 榜单 Top 列表是否真的变化（`rankingSignature`）。
   - 若都没变 → 不发提醒是正确行为，不是 bug。
2. **订阅记录状态**
   - 用云数据库 HTTP API 查 `subscriptions` 单条/分页：
     `topics`、`channels`、`emailVerified`、`lastEmailDate`、`lastWechatDate`、`lastDispatchRevision`、`lastEmailRevision`、`lastWechatRevision`、`wechatQuota`。
   - 常见：
     - 今天 `lastEmailDate` 已 = today → 当日邮件已发，不重复；
     - `wechatQuota=0` / `43101` → 微信授权额度失效，需用户在「前沿」点「继续提醒我（1 次）」；
     - topic 不匹配 → 检查用户主题与 `kind` 过滤。
3. **dispatch 结果**
   - `syncRankings` / `subscription` 返回 `sentEmail/sentWechat/retryableErrors/permanentErrors/errors/processed/hasMore`；
   - 无 openid 时 `dispatch` 允许（syncRankings 服务端调用）；客户端直接 dispatch 应返回 `forbidden`；
   - 23101/43101 等微信错误按 permanent 处理；`43101` 把 quota 清 0。
4. **邮件正文不可见/内容旧**
   - 优先看 `email-template.js` 是否仍有深色背景/白色或 rgba 文字；
   - 区分邮件类型：`frontier`（前沿雷达）/`ranking`（榜单更新，正文含榜单 Top + 本期前沿）；
   - 旧邮件/旧测试邮件主题通常是旧的 `Claude 5.6 等4条新前沿`，新版 ranking 主题应为 `AI榜单今日更新，谁变了？`；
   - 邮件 CTA 无 URL 深链是个人主体限制，只能提示打开小程序。
5. **重复推送**
   - 看 `rankingSignature` 是否写入 pointer；Top 列表相同不会发；
   - 看 `lastEmailDate` / `lastWechatDate` / `last*Revision`；
   - 手动测试发送后要区分“测试 revision”与真实 revision。
6. **多用户/超时**
   - `subscription dispatch` 每批 50、并发 5，返回 `hasMore/nextCursor/processed`；
   - `syncRankings` 保存 pending cursor 下一轮继续；
   - 订阅云函数 timeout 当前 30s（SCF UpdateFunctionConfiguration 设置，config.json 不生效）；syncRankings 60s。
7. **验证码**
   - 60s 发送冷却 + 最多 5 次尝试；`emailChanged` 后 `emailVerified=false`，需重新验证；
   - `verifyEmail` 成功后若 `emailPending` 才自动补 email channel。

## 改代码后的最小验证

```bash
# 前端文案/模板/签名相关（不联网、不切 UI）
node scripts/check_push_copy.js
node scripts/check_email_template.js
node scripts/check_frontier_revision.js

# 全量非 UI 回归（含上述 + frontier/growth/smoke）
python3 scripts/regression_runner.py --tier full
```

- 不要在未征得用户同意时跑 `--tier e2e`（会调用 automator/DevTools，切界面）。
- 改云函数后：用 DevTools CLI 部署对应函数（`subscription` / `syncRankings`），不要上传小程序版本除非明确要求。
- 写入文档：`docs/features/v2.2-push-strategy.md`（规则变化）、`docs/progress.json`（当前状态/下一步）。

## 手动测试发送（谨慎）

- 只在用户明确要求时做；会消耗当日该渠道上限与 1 次微信 quota。
- 服务端触发可用微信云开发 HTTP API `tcb/invokecloudfunction`（`name=subscription`，event 含 `action:'dispatch'`, `kind`, `revision`, `title`, `summary`, `date`, `page`, `items`）；测试后查 `subscriptions` 字段确认 `sentEmail/sentWechat`、日期与 quota。
- 微信 43101 不是代码能绕过的：让用户在「前沿」页重新点「继续提醒我（1 次）」。

## 参考

- 规则：`docs/features/v2.2-push-strategy.md`、`docs/features/v2.7-frontier-auto-publish.md`
- 测试：`testing/regression.config.json`、`scripts/regression_runner.py`
- 流程：`.claude/skills/product-change-loop/SKILL.md`（改订阅属于 L2，走方案/评审/Post-review）
