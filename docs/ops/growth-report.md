# 增长飞轮日报（白盒）

生成时间：2026-12-20T14:59:17Z

## 目标进度
- 北极星：微信搜一搜自然搜索 UV（不靠主动推广）
- 目标：0 → 100 UV → 500 UV → 广告收入
- 最新数据（2026-12-19）：访问人数 UV **3**，打开次数 10，累计用户 82，新增 2
- 搜一搜搜索词数据：no_data；收录页数：None

## 输入状态
- 外部/国内信号时间：2026-12-20T10:00:00+08:00
- 来源：hf, hn, github, openrouter, ranking_diff
- 候选 2 个；observing 1 个；搜一搜查询 0 条
- 源错误：无

## 评分规则（可解释）
搜一搜需求分（曝光档位 0/20/40/60/80/100，CTR≥8% +10 / <2% -10；无数据 0）+ 外部热度分（候选分 0-100），两路都有等权平均；动作加分 create_page +20 / rewrite_title +10；priority 0-100。

## 今日动作（共 2 条：create_page=1, monitor=1）
- **[80] Claude Duet** → `create_page`（no_page_for_query，自动=True） 搜一搜 None / 外部 None
- **[10] GPT-6.3 Astra** → `monitor`（covered，自动=False） 搜一搜 None / 外部 None

## 说明
- 候选邮件默认不发（全自动监测）；只有系统异常才告警。
- 自动动作：已有页面标题/描述由 trendScan 写 landing_overrides；补页/改标题由 workflow 自动提交 main，仍需随版本发布/平台审核。
