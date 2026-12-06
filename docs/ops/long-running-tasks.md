# 长任务防休眠策略

> 适用：Workflow/subagent/automator/构建/上传等 >5 分钟本地任务

## 原则

macOS sleep 会暂停进程，**定期唤醒不能恢复正在跑的 agent**。正确做法是任务期间阻止空闲休眠。

## 标准动作

长任务开始前：

```bash
scripts/keep-awake.sh 21600   # 6 小时，后台
# 或
nohup caffeinate -ims -t 21600 >/dev/null 2>&1 &
```

- `-i` 阻止空闲系统休眠
- `-m` 阻止磁盘休眠
- `-s` 交流电下阻止系统休眠（电池下无效）
- **不用 `-d`**：不阻止显示器休眠，省电

检查：

```bash
pmset -g assertions | grep -E 'PreventUserIdleSystemSleep|PreventDiskIdle'
```

## 必须注意

- 插电源，保持盖子打开；合盖仍可能休眠
- 电池低于 20% 不要跑长任务；先插电
- 长任务优先放 GitHub Actions/云端；本地只保留 devtools/automator/上传
- 如果仍被休眠/API 中断：**重试或 resume workflow**，不要停

## SOP 接入

- Workflow >5 分钟：启动前跑 keep-awake
- 被 sleep 中断：按失败重试，不算 no_go，不算本轮结束
- 发布/上传前确认 `caffeinate` assertion 存在
