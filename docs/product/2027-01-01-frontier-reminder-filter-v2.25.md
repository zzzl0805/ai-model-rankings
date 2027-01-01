# 前沿页更新提醒位置 + 切栏逻辑重设计（v2.25）· product-lead 诊断

## 结论
1. 更新提醒放在内容顶部不合适：它是一次性微信订阅提醒，顶部大条抢占头条；应只属于「动态」内容，并移到动态列表末尾做轻量单行提示。
2. 切栏必须重设计：当前「动态/产品库/线索」+「关注者/工程师/投资人」+「新东西/工程选型」+「只看订阅」三套筛选叠放且互相暗改；`setPreset` 强改 view、`setView` 重置 preset，产品库下视角/主题/只看订阅并不参与过滤。改为「一行内容切换 + 一个筛选 sheet」，默认只显示筛选入口，选中后显示摘要。

## 现在的事实
- `frontier.wxml`：reminder 位于 q-content 顶部，`segment !== 'radar'` 时动态和产品库都显示；lenses/pillrow/q-subtip 也在两 tab 显示。
- `frontier.js`：`setPreset` 里 `view = p.lens`（新东西→关注者，工程选型→工程师）；`setView` 里 investor→preset all、lens 不匹配→preset all；`apply` 的 products 只按 query 过滤，view/preset/onlySubscribed 不参与产品过滤。
- 390 现状（v2.24）：搜索后依次 reminder（启用时 ~47px）+ segrow 36 + pillrow 36 + margin，首条正文 top 302（reminder 显示时）；隐藏 pillrow/移走 reminder 可让首条正文上移到 ~210–260。
- 固定文案：reminder 全部状态文案在 FIXED_COPY（更新提醒已开启/本次提醒已送达/上次提醒已送达/提醒已失效/提醒未开启/重新开启提醒（1 次）/开启提醒（1 次）/发送后需重新授权/继续提醒我（1 次））；不动。
- required 字段：eventCount/productCount/sourceLabel/leadCount/onlySubscribed/subscribedLenses/wechat*/presets/lenses/segment/view/preset 等保留 WXML。

## 建议（P0）
- [ ] 提醒条：只保留在动态 tab 末尾（更多前沿之后）；lib/radar 不显示；保留全部状态/文案/授权逻辑；样式紧凑。
- [ ] 顶部只留：`动态 / 产品库 / 线索` 一行；动态右侧一个 `筛选` 按钮（选中态显示摘要如 `工程师 · 工程选型`，无选中显示 `筛选`）；移除 lenses/pills/q-subtip。
- [ ] 筛选 sheet（底部弹层）：视角（综合/工程师/投资人 + 一句解释）、内容主题（全部/新东西/工程选型）、只看我订阅的视角（有订阅才显示开关，无订阅提示去「我的」设置 + 可点）、重置筛选。
- [ ] 解耦：setView / setPreset 各改各的；产品库不显示筛选；线索不显示筛选/搜索；切 tab 关闭 sheet；无订阅视角时 onlySubscribed 自动复位。
- [ ] 保留全部固定文案、字段、handoff/agent/订阅授权逻辑；更新 frontier_ui/radar/superdesign/quiet 门禁与 AI handoff；QA v2.25。

## 假设与未知
- 320 仅静态；未做真机；不改订阅后端/数据/云函数。
