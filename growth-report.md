# 增长飞轮日报（白盒）

生成时间：2026-12-28T19:41:32Z

## 目标进度
- 北极星：微信搜一搜自然搜索 UV（不靠主动推广）
- 目标：0 → 100 UV → 500 UV → 广告收入
- 最新数据（2026-12-19）：访问人数 UV **3**，打开次数 10，累计用户 82，新增 2
- 搜一搜搜索词数据：no_data；收录页数：None
- ⚠️ 数据告警：search_daily_no_data, search_daily_stale_8d, search_queries_empty

## 输入状态
- 外部/国内信号时间：2026-12-29T03:40:44+08:00
- 来源：hf, hn, github, news, cn_media, baidu_hot, openrouter, ranking_diff
- 候选 1 个；observing 6 个；搜一搜查询 0 条
- 源错误：[{"source": "news", "code": "http_503", "message": "News request failed", "at": "2026-12-29T03:40:44+08:00"}, {"source": "news", "code": "http_429", "message": "News request failed", "at": "2026-12-29T03:40:44+08:00"}, {"source": "news", "code": "http_503", "message": "News request failed", "at": "2

## 评分规则（可解释）
搜一搜需求分（曝光档位 0/20/40/60/80/100，CTR≥8% +10 / <2% -10；无数据 0）+ 外部热度分（候选分 0-100），两路都有等权平均；动作加分 create_page +20 / rewrite_title +10；priority 0-100。

## 今日动作（共 3 条：create_page=2, monitor=1）
- **[30] meta-models/Muse-Glimmer-1.5-30B** → `create_page`（no_page_for_query，自动=True） 搜一搜 0 / 外部 10
  - 搜一搜需求分 0（曝光=None, CTR=None）
  - 混合权重 search=0.5 external=0.5，动作加分=20
  - 外部热度分 10（候选分=10）
  - 动作=create_page，原因=no_page_for_query，自动可执行=true
- **[30] Qwen/Qwen4-35B-A3B** → `create_page`（no_page_for_query，自动=True） 搜一搜 0 / 外部 10
  - 搜一搜需求分 0（曝光=None, CTR=None）
  - 混合权重 search=0.5 external=0.5，动作加分=20
  - 外部热度分 10（候选分=10）
  - 动作=create_page，原因=no_page_for_query，自动可执行=true
- **[18] GPT-6.3 Astra** → `monitor`（covered，自动=False） 搜一搜 0 / 外部 18
  - 搜一搜需求分 0（曝光=None, CTR=None）
  - 混合权重 search=0.5 external=0.5，动作加分=0
  - 外部热度分 18（候选分=18.0）
  - 动作=monitor，原因=covered，自动可执行=false


## LLM 策略建议（只读，不自动执行）
- AI 生成 · 只读参考 · 非执行指令 · 不可直接上屏 · proposalId `e8bf296c06a29b08`
- 摘要：当前共 31 个模型排名与价格页面，主题集中在排名与价格查询及同系列版本对比。搜索侧无数据、外部信号源仅 1 个且子分为 0，整体置信度偏低。建议优先补充外部数据源、在同系列版本页之间建立对比互链，并优化标题以区分版本；候选动作维持 monitor，暂不新建页面。
- 主题：模型排名与价格查询（price）
- 主题：外部数据源与搜索数据缺失（other）

## 说明
- 候选邮件默认不发（全自动监测）；只有系统异常才告警。
- 自动动作：已有页面标题/描述由 trendScan 写 landing_overrides；补页/改标题由 workflow 自动提交 main，仍需随版本发布/平台审核。
