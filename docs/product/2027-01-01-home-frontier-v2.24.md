# 首页 + 前沿页再优化一版（v2.24）· product-lead 诊断

## 结论（3 句以内）
首页当前 UI 已干净，但次选两行缺少「可点」暗示、首屏节奏偏平；前沿页最大问题是搜索后统计行单独占一行、把第一张内容卡继续往下推。本轮只做信息层级/可点性/一行去重：前沿把统计并入 header 副标行并缩短文案，首页给次选 02/03 加轻量 chevron 暗示，不改数据/筛选/路由/固定文案。

## 现在的事实
- 前沿 390（`/tmp/v221-390-frontier.png`、v2.21 实测 lead-card top 325）：header 56(内容)+status；搜索 44；`q-statsline` 单独一行（「本期 5 条前沿 · 19 个产品 · 来源 云端」）；下方 reminder/seg/pill 后才到内容；lead-card top 325。
- 首页 390（`/tmp/v223-390-home.png`）：p-alt 两行 02/03 全行可点但没有箭头/chevron；主卡有 CTA，次选没有 affordance；整体无数据/口径问题。
- 固定 required 字段：frontier `eventCount/productCount/sourceLabel/leadCount`；home `curatedPicks`；不得改。
- 320 已有媒体规则；本轮新增 320 只进末尾现有 media（避免 lastIndexOf 失效）。

## 建议
- [ ] P0 前沿：`q-statsline` 移入 `q-subrow`（左公开来源/右统计，单行；文案缩短 `本期 X 条 · Y 个产品 · 来源`；radar 分支保留 `线索 X 条 · 未官方核实`），删除内容区独立 statsline；lead top 上移约 20–25px；不改固定文案/字段。
- [ ] P0 首页：次选 02/03 行尾加轻量 chevron `›`（aria-hidden），不新增可点区/不改 onModelTap；主卡/CTA/入口不变。
- [ ] P1 首页：次选行 meta/标题保持，不新增边框/字号；只加 `r-arrow`（muted，14px，flex-shrink 0）。
- [ ] P2 golden baseline 仍 v2.10，本轮仍记录 waiver；发版前单独跑。

## 假设与未知
- 320 仍静态；未做真机；用户未给更具体偏好，按最小视觉/信息层级改动交付。
