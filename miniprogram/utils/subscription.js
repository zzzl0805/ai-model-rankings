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

function emptyPrefs() {
  return { topics: [], channels: [], preferredChannel: 'email', email: '', emailVerified: false, wechatQuota: 0 };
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
    return { prefs: r.data || emptyPrefs(), config: r.config || {} };
  });
}
function save(prefs) { return call('save', prefs).then(function (r) { return r.data; }); }
function requestEmailVerify(email) { return call('requestEmailVerify', { email: email }); }
function verifyEmail(code) { return call('verifyEmail', { code: code }).then(function (r) { return r.data; }); }
function grantWechat() { return call('grantWechat').then(function (r) { return r.data; }); }
function unsubscribe() { return call('unsubscribe').then(function (r) { return r.data; }); }

module.exports = {
  TOPICS: TOPICS,
  CHANNELS: CHANNELS,
  emptyPrefs: emptyPrefs,
  load: load,
  save: save,
  requestEmailVerify: requestEmailVerify,
  verifyEmail: verifyEmail,
  grantWechat: grantWechat,
  unsubscribe: unsubscribe,
};
