# 品牌视觉规范（Linear 方向）

> 选择：用户从 5 套品牌语言 Demo（Claude / Linear / Apple / DeepSeek / Gemini）中选择 **Linear**。
> 依据：`/Users/hanzilong/Code/ai-ui-lab/skills/awesome-design-md/design-md/linear.app/DESIGN.md`（awesome-design-md，commit 990a5dc，MIT；LICENSE 见 `docs/product/licenses/awesome-design-md-LICENSE`；第三方分析，非 Linear 官方/无背书；不复制其商标/专有字体/截图；高保真保留在 ai-ui-lab 不入库）。
> 高保真：`/Users/hanzilong/Code/ai-ui-lab/outputs/brand-demos/linear.html`（390×844）。

## 品牌语法（保留）
- Canvas `#010102`、surface-1 `#0f1011`、surface-2 `#141516`、hairline `#23252a`、ink `#f7f8f8`、ink-muted `#d0d6e0`、ink-subtle `#8a8f98`、accent `#5e6ad2`、hover `#828fff`。
- 单一强调色（lavender）：只用于品牌标志、选中态、主 CTA、关键标签；不装饰。
- 字体：系统 SF Pro Display / PingFang SC / HarmonyOS Sans / MiSans / Noto Sans SC 回退；标题 600 负字距，正文 400；数字 `tabular-nums` + `tnum`；不使用 Linear 专有字体。
- 形状：卡片 radius 10–12 + 1px hairline；按钮 radius 6–8；无阴影/渐变/发光；深色画面只有一个亮面主卡 + 一个主 CTA。
- 间距：4/8/12/16/24；首屏内容组内紧凑、组间留白；触控真实 44px（原型压缩视觉，落地补足）。

## 我们的原创品牌资产
- 标志：**三根递增竖条「刻度」**（18×18，宽 3px、gap 2px、高 7/11/15，token `--q-lin-mark:#7c86e8` + 透明度 .62/.82/1）；不复制 Linear logo。
- 文案：国产优先（Kimi K3 主精选 / Gemini 4 Carbon 全球对标 / text.coding 国产第 1 MiMo-V2.6-Pro 写代码；实际数据随快照动态）；人民币优先，美元≈折算；日期「11月17日快照」；任务名「写代码」；来源阿里云官网/代理价已标。
- 图标：后续从 lucide 或 tabler 选一套，统一 1.8 描边，导出 16/20/24 PNG；native tabBar 深色 PNG 图标；不使用 emoji。
- 中文展示字体：正文系统 PingFang；霞鹜文楷/得意黑仅用于分享图/海报，不进主包。

## 国产用户与微信约束
- 国产用户：国产第一在主精选；人民币价格；中文日期/任务名/来源；避免“中国风符号”堆贴。
- 微信小程序：custom nav 避让胶囊；原生 4 tab 深色背景 + lavender 选中（需深色图标）；状态栏文字 white（页面配置需验证）；正文最小 12px；隐藏不删功能：完整榜单/12 类目/8 维度/国产海外筛选/搜索/更多/生成分享图/小微 handoff 全部进入「查看全部榜单与筛选」二级视图。
- 可访问性：暗色小字只用 #8a8f98/#d0d6e0/#c7c9ff（不使用 #62666d；#5e6ad2 只作按钮底/选中/装饰，不作 12px 文字）；对比度按 AA；44px 热区；不靠颜色 alone 传信息（文字标注国产/代理）。

## 下一步
1. 用户确认本规范后，按 `product-change-loop` L2 写 feature 方案 + 4 角色评审（设计/工程/合规/红队）。
2. 只改排行首页：实现 Linear 暗色「本期精选 · 国产优先」，二级视图承接完整榜单与筛选；图标用 lucide/tabler 导出；about/tabBar 深色配置/页面状态栏需同步评估。
3. DevTools 390/320 真实数据截图验收 + `check_pages`/视觉门禁；达标后再上传体验版，不提交审核。
