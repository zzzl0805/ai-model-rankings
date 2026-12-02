# 上传 / 预览 / 登录排障

## 预检

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli islogin
```

- `{"login":true}` → 可上传/预览
- `{"login":false}` → 打开微信开发者工具扫码登录；未登录只阻塞测试/上传，代码/评审可继续

## 上传

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli upload \
  --version <版本> --desc "<说明>" \
  --project /Users/hanzilong/Code/ai-model-rankings
```

## 预览码

```bash
/Applications/wechatwebdevtools.app/Contents/MacOS/cli preview \
  --qr-format image --qr-output /tmp/preview-<版本>.png \
  --project /Users/hanzilong/Code/ai-model-rankings
cp /tmp/preview-<版本>.png ~/Downloads/ai-model-rankings-preview-<版本>.png
```

## 失败处理

- 登录过期：开发者工具重新扫码；不要伪造预览码
- 编译失败：先修 WXML/JS/JSON，再上传
- 上传成功 ≠ 发布；发布在公众平台“版本管理”提交审核/发布
