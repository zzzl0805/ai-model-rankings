# 前沿自动发现 workflow 验证（v2.11/v2.12）

> 日期：2026-12-27
> 范围：`.github/workflows/frontier-auto.yml` → `frontier-publish.yml` → data 分支 → `syncRankings`/`getRankings` → 客户端

## 结论

- **本地等价验证通过**：`python3 scripts/verify_frontier_workflow.py` → `FRONTIER_WORKFLOW_VERIFY_OK`
  - 静态契约：signals 可选非致命（`set +e` + `SIGNALS_PATH` + warning + exit 0）、token 不写 URL（extraheader）、候选池在 changed 与 state-only 两条提交路径都提交、push 重试、publish 合并 frontier+candidates 且更新 `frontierCandidates` 不触碰 `frontierRevision`、update-data 保留 `frontierCandidates`、sync/get 支持候选 revision 且非法 fail-closed、data-branch-publish concurrency 共享、客户端 radar 源校验/页面分段。
  - 临时目录等价运行：核心 4 源 + DeepMind/Mistral/Seed + HF/lead fixtures → 候选池 schema 1.1、7 源/候选池/lead 状态正确、seed 构建与 `check_frontier --phase=c` 通过；`buildClientPayload` 合法、revision 与 `generatedAt` 无关稳定、`mergeIntoRankings` 候选-only 不改变 frontierRevision。
- **真实 GitHub Actions**：本环境无 `gh` CLI、无 GitHub API token，**不能手动触发 `workflow_dispatch`**；未伪造运行结果。
  - `--check-actions` 2026-12-27 13:46 可访问 API：head `449f61c`（12-27 02:42Z），最近 frontier-auto run 为 #9 2026-12-26 schedule success、frontier-publish #7 success；状态 `latest_success_before_head_pending_new_run`（最近成功 run 早于当前 HEAD，v2.11/v2.12 新代码尚未有真实 run）；不伪造。
  - v2.11 推送后的首次真实运行将在下一个计划时间（每日 09:10 北京时间，GitHub schedule 可能延迟到 ~15:10）或仓库管理员在 Actions 页面点击 **Run workflow** 后发生；需确认 run 成功后 `frontier_candidates.json` 出现在 main、`frontier-publish` 更新 data 分支。
  - 手动触发：GitHub → Actions →「前沿自动发现」→ Run workflow（main）；随后看「前沿发布」workflow_run 是否 success；或本机有 gh 时 `gh workflow run frontier-auto.yml`。

## 复跑命令

```bash
python3 scripts/verify_frontier_workflow.py
python3 scripts/verify_frontier_workflow.py --check-actions
```

## 已知限制

- `--check-actions` 以公共 API 只读查询；无 token 受 60 次/小时与网络可达性限制，失败只报告 `api_unavailable`。
- GitHub Actions schedule 在高峰可能延迟数小时；不是代码失败。
- 真实云端 `syncRankings` 需部署新版本（候选 revision 指针/fail-closed）；旧函数会忽略候选-only 上传，因此发布前需部署并确认 Active。
