# 上传 / 预览 / 登录排障

## 上传唯一入口

**小程序发版上传只能走 `scripts/release.sh`。** 禁止：

- 开发者工具右上角「上传」按钮
- 直接执行 `cli upload ...`

```bash
scripts/release.sh <版本> "<本次改动说明>"
# 例：scripts/release.sh 1.15.0 "D0 release gate + data trust"
```

release.sh 先做 `cli islogin`，然后跑完 fixture/identity/profiles/price/audit/50 页/雷达/同步/前沿/health/主包体积等门禁，最后一步才调用 `cli upload`。任一 gate 失败 exit 1，upload 不执行。

- manifest：`pipeline/output/release-<版本>.json`（git 忽略）
- 记录：每个 gate 结果、gateHash、commit、dataVersion（来自 fixture-meta.json）、page count、主包体积估算、upload 结果
- 上传过程使用 `--info-output` 保留开发者工具输出的上传信息；开发者工具显示的实际包体可用 `MAIN_PACKAGE_ACTUAL_BYTES=<bytes>` 写入 manifest

## 预检

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli islogin
```

- `{"login":true}` → 可上传/预览
- `{"login":false}` → 打开微信开发者工具扫码登录；未登录只阻塞测试/上传，代码/评审可继续

release.sh 会自动执行这一步；失败时不要绕过，重新登录后再跑。

## 预览码（允许，和上传是两件事）

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli preview \
  --qr-format image --qr-output /tmp/preview-<版本>.png \
  --project /Users/hanzilong/Code/ai-model-rankings
cp /tmp/preview-<版本>.png ~/Downloads/ai-model-rankings-preview-<版本>.png
```

预览不产生版本、不算上传；本地验证阶段可以使用开发者工具「预览」按钮或上面的 CLI。

## 门禁失败怎么排查

1. 看终端里第一个 `FAIL [step]` 和对应 check 的输出。
2. 看 `pipeline/output/release-<版本>.json` 的 `failedStep` / `gates` / `upload` 字段：
   - `status: gates_failed` 且 `upload.called: false` → 门禁拦截，正常
   - `status: upload_failed` → 门禁已过，upload 失败，按登录/编译问题处理
3. 修复后重跑 release.sh，不要手动执行 upload 绕过。

### 失败注入测试（仅测试用）

用假 CLI 验证“check 失败时 upload 不执行”，不会产生真实上传：

```bash
# /tmp/fake-wechat-cli 只需对 islogin 输出 {"login":true}，并记录 upload 是否被调用
RELEASE_FAIL_STEP=check_identity WECHAT_CLI=/tmp/fake-wechat-cli scripts/release.sh 1.15.0-test
```

预期：exit 1、manifest `status=gates_failed`、`upload.called=false`。

## admin 页的 `doUpload` 是数据上云，不是发版

`miniprogram/pages/admin/admin` 的 `doUpload()` 把 rankings 数据传到云存储并更新云端指针，**不会生成小程序版本、不经过微信审核、不替代 release.sh**。发版检查和数据上云是两条链路：

- 小程序版本：release.sh（本文件）
- 每日数据：GitHub Actions → data 分支/tag → syncRankings 云函数 → 云存储

admin 页不得出现在 `app.json` 发布路由中；release.sh 会检查并拒绝 admin 路由。

## 失败处理

- 登录过期：开发者工具重新扫码；不要伪造预览码
- 编译失败：先修 WXML/JS/JSON，再重跑 release.sh
- 上传成功 ≠ 发布；发布在公众平台“版本管理”提交审核/发布
