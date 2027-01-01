# v2.16 增长观测人工快照（不含用户数据）

> 负责人：项目管理员。只记聚合页面访问人数/次数与来源场景；不记录搜索词、openid、设备标识。
> 基线：发布前一周；D7/D14 追加；对比口径为微信后台页面访问人数。

| 日期 | 阶段 | 页面路径 | 访问人数 | 访问次数 | 来源场景（分享/搜索/其他） | 备注 |
|---|---|---|---|---|---|---|
| YYYY-MM-DD | baseline | /pages/index/index | | | | |
| YYYY-MM-DD | baseline | /pages/detail/detail | | | | |
| YYYY-MM-DD | baseline | /pages/model-* | | | | 按 slug 可选 |
| YYYY-MM-DD | baseline | /pages/family-* | | | | 按 slug 可选 |

## 判读规则

- 只比较同字段、同周期；微信后台未提供 `from` 查询参数时，来源仅按平台场景值（分享/搜索）记录，不伪造细分。
- 不宣称 CTA 点击率/转化率/UV 归因；若后续另案 reportEvent 埋点通过评审并验证有数据，再补充事件口径。
