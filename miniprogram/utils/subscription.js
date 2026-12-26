'use strict';

var TOPICS = [
  { id: 'frontier_generalist', label: '前沿·关注者' },
  { id: 'frontier_engineer', label: '前沿·工程师' },
  { id: 'frontier_investor', label: '前沿·投资人' },
  { id: 'ranking', label: '排行/价格变化' },
  { id: 'weekly', label: '每周摘要' },
];
var CHANNELS = [
  { id: 'email', label: '邮箱' },
  { id: 'wechat', label: '微信提醒' },
];

function clampWechatQuota(v) {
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
  return n >= 1 ? 1 : n;
}

function emptyPrefs() {
  return {
    topics: [], channels: [], preferredChannel: 'email', email: '',
    emailVerified: false, wechatQuota: 0, wechatState: 'none',
    subscribed: false, active: false, lastWechatDate: '', lastWechatRevision: ''
  };
}

// 兼容旧云函数/回滚：额度 clamp 到 0/1，缺失的新字段按旧字段推导。
function normalizePrefs(p) {
  p = p || {};
  var topics = Array.isArray(p.topics) ? p.topics : [];
  var channels = Array.isArray(p.channels) ? p.channels : [];
  var q = clampWechatQuota(p.wechatQuota);
  var state = p.wechatState;
  if (state !== 'granted' && state !== 'sent' && state !== 'invalid' && state !== 'sent_stale' && state !== 'none') {
    if (q > 0) state = 'granted';
    else if (p.lastWechatResult === 'invalid') state = 'invalid';
    else if (p.lastWechatResult === 'sent' || p.lastWechatDate) state = 'sent';
    else state = 'none';
  }
  // 旧云函数/回滚混合记录：quota=0 + 曾有发送日期 → sent；否则 granted 无效降级
  if (state === 'granted' && q === 0) {
    state = p.lastWechatResult === 'invalid' ? 'invalid' : (p.lastWechatDate ? 'sent' : 'none');
  }
  if (state === 'invalid' && q > 0) state = 'granted';
  var subscribed = typeof p.subscribed === 'boolean' ? p.subscribed : !!(topics.length || channels.length);
  return Object.assign({}, emptyPrefs(), p, {
    topics: topics,
    channels: channels,
    wechatQuota: q,
    wechatState: state,
    subscribed: subscribed,
    active: typeof p.active === 'boolean' ? p.active : false,
    lastWechatDate: p.lastWechatDate || '',
    lastWechatRevision: p.lastWechatRevision || ''
  });
}

function statusFor(prefs, opts) {
  opts = opts || {};
  if (opts.status) return opts.status;
  var p = normalizePrefs(prefs);
  if (p.emailPending) return '待验证';
  if (!p.subscribed) return '未订阅';
  return p.active ? '已订阅' : '已订阅 · 待续订';
}

function call(action, data) {
  return new Promise(function (resolve, reject) {
    if (typeof wx === 'undefined' || !wx.cloud) return reject(new Error('cloud unavailable'));
    wx.cloud.callFunction({
      name: 'subscription',
      data: Object.assign({ action: action }, data || {}),
      success: function (res) {
        var r = res && res.result;
        if (r && r.code === 0) resolve(r);
        else reject(new Error((r && r.msg) || 'subscription error'));
      },
      fail: function (err) { reject(new Error((err && err.errMsg) || 'cloud fail')); },
    });
  });
}

function load() {
  return call('get').then(function (r) {
    return { prefs: normalizePrefs(r.data), config: r.config || {} };
  });
}
function save(prefs) { return call('save', prefs).then(function (r) { return normalizePrefs(r.data); }); }
function requestEmailVerify(email) { return call('requestEmailVerify', { email: email }); }
function verifyEmail(code) { return call('verifyEmail', { code: code }).then(function (r) { return normalizePrefs(r.data); }); }
function grantWechat() { return call('grantWechat').then(function (r) { return normalizePrefs(r.data); }); }
function unsubscribe() { return call('unsubscribe').then(function (r) { return normalizePrefs(r.data); }); }

module.exports = {
  TOPICS: TOPICS,
  CHANNELS: CHANNELS,
  emptyPrefs: emptyPrefs,
  clampWechatQuota: clampWechatQuota,
  normalizePrefs: normalizePrefs,
  statusFor: statusFor,
  load: load,
  save: save,
  requestEmailVerify: requestEmailVerify,
  verifyEmail: verifyEmail,
  grantWechat: grantWechat,
  unsubscribe: unsubscribe,
};
