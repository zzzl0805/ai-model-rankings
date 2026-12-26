'use strict';

// 微信一次性订阅提醒额度：每次授权 1 条，同一时间最多保留 1 次（v2.9.1 起，替代旧上限 3）。
var MAX_WECHAT_QUOTA = 1;

function normalizeWechatQuota(v) {
  var n;
  if (typeof v === 'number') {
    if (!isFinite(v)) return 0;
    n = Math.floor(v);
  } else if (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim())) {
    n = Math.floor(Number(v.trim()));
  } else {
    return 0;
  }
  if (!isFinite(n) || n <= 0) return 0;
  return n >= MAX_WECHAT_QUOTA ? MAX_WECHAT_QUOTA : n;
}

function grantWechatQuota() {
  return MAX_WECHAT_QUOTA;
}

function afterWechatSend() {
  return 0;
}

function afterWechatInvalid() {
  return 0;
}

// 统一提取微信错误码：兼容原生 HTTPS 的 err.wxCode 与云调用回退的 err.errCode/errMsg。
function wxErrorCode(err, msg) {
  var cands = [err && err.wxCode, err && err.errCode, err && err.code];
  for (var i = 0; i < cands.length; i++) {
    var n = Number(cands[i]);
    if (isFinite(n) && n > 0) return n;
  }
  var m = String(msg || '').match(/\b(43101|40003|40037|41028|41030|47003|45009|40001)\b/);
  return m ? Number(m[1]) : 0;
}

// 一次性订阅消息不可重试错误：拒收/失效、无效 openid、模板/参数/页面错误。
// 这类错误必须清零额度并标记 invalid，否则用户会卡在只读“已开启”且无法重新授权。
function isPermanentWxError(err, msg) {
  var code = wxErrorCode(err, msg);
  return [43101, 40003, 40037, 41028, 41030, 47003].indexOf(code) >= 0;
}

module.exports = {
  MAX_WECHAT_QUOTA: MAX_WECHAT_QUOTA,
  normalizeWechatQuota: normalizeWechatQuota,
  grantWechatQuota: grantWechatQuota,
  afterWechatSend: afterWechatSend,
  afterWechatInvalid: afterWechatInvalid,
  wxErrorCode: wxErrorCode,
  isPermanentWxError: isPermanentWxError
};
