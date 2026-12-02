# Gate 检查清单

## Gate 0 Intake

- [ ] 需求一句话
- [ ] 目标用户/任务
- [ ] 目标（可量化）
- [ ] 非目标
- [ ] 风险类别：数据/交互/合规/发布
- [ ] 级别 L0/L1/L2/L3 + 理由
- [ ] L1+ 写功能文档；L0 记录豁免理由

## Gate 4 测试

- [ ] `miniprogram/app.json` 声明的全部页面可打开；0 console error
- [ ] 空数据 / 云端晚到 / 登录阻塞状态
- [ ] 数据类：fixture/断言；不得用页面回归替代数据正确性
- [ ] `node --check` 涉及 JS；JSON 可解析
- [ ] 主包 < 2MB；页面数按 app.json 动态统计
- [ ] 真机/预览码
- [ ] 测试截图最后删除，不提交

## Gate 5 Post-review

- [ ] 实现范围 == 评审后方案（含全部 must_change）
- [ ] 未做范围外改动；偏离有记录并重新评审
- [ ] 回归/合规风险检查
- [ ] 测试覆盖评审要求
- [ ] 结论 pass/fail

## Gate 6 Close

- [ ] 上传版本（不是发布）
- [ ] 预览码保存到 `~/Downloads/`
- [ ] `docs/ops/release.md` 版本记录
- [ ] 功能文档状态
- [ ] ROADMAP / DATA_PIPELINE / ADR（按需）
- [ ] 提交/推送
- [ ] 清理临时脚本、截图、preview 临时文件
- [ ] 明确“已上传 ≠ 已发布”
