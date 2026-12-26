// pages/mine/mine.js — 我的：收藏 / 对比组 / 计算记录
var localRankings = require('../../data/rankings.js');
var rankings = localRankings;
var priceDisplay = require('../../utils/price-display.js');
var identity = require('../../utils/identity.js');
var meta = require('../../utils/model-meta.js');
var store = require('../../utils/store.js');
var subscription = require('../../utils/subscription.js');

var DIM_NAMES = { overall: '综合', coding: '编程', math: '数学', writing: '写作', hardprompts: '难题', instruction: '指令', expert: '专家', multiturn: '长对话' };

// 从全部类目建索引：name -> {rank, elo, price, catId, catLabel}
// 不能只看 text.overall：文生图/视频等模型不在文本榜里。
function buildLookup() {
  var map = {};
  try {
    var data = (rankings && rankings.data) || {};
    var cats = rankings.categories || [];
    var catName = {};
    cats.forEach(function (c) { catName[c.id] = c.name; });

    // 第一遍：各类目综合榜（名次最直观）
    Object.keys(data).forEach(function (catId) {
      ((data[catId] || {}).overall || []).forEach(function (m, i) {
        if (!m || !m.name || map[m.name]) return;
        map[m.name] = {
          rank: m.rank || (i + 1),
          elo: m.elo,
          price: m.price,
          catId: catId,
          catLabel: catName[catId] || catId,
          providerRaw: m.provider || '',
        };
      });
    });

    // 第二遍：只出现在子维度的模型（标注维度）
    Object.keys(data).forEach(function (catId) {
      var dims = data[catId] || {};
      Object.keys(dims).forEach(function (dimId) {
        if (dimId === 'overall') return;
        (dims[dimId] || []).forEach(function (m, i) {
          if (!m || !m.name || map[m.name]) return;
          map[m.name] = {
            rank: m.rank || (i + 1),
            elo: m.elo,
            price: m.price,
            catId: catId,
            catLabel: (catName[catId] || catId) + (DIM_NAMES[dimId] ? '·' + DIM_NAMES[dimId] : ''),
            providerRaw: m.provider || '',
          };
        });
      });
    });
  } catch (e) {}
  return map;
}

function fmtTokens(v) {
  v = Number(v) || 0;
  if (v >= 10000) {
    var w = v / 10000;
    return (Math.round(w * 10) / 10) + '万';
  }
  return String(v);
}

function fmtMoney(v) {
  return String(Math.round((Number(v) || 0) * 100) / 100);
}

function fmtSubTime() {
  var d = new Date();
  var hh = ('0' + d.getHours()).slice(-2);
  var mm = ('0' + d.getMinutes()).slice(-2);
  return '今天 ' + hh + ':' + mm;
}

function buildSubSummary(topics, channels) {
  var tLabels = [];
  var cLabels = [];
  (subscription.TOPICS || []).forEach(function (t) { if (topics.indexOf(t.id) >= 0) tLabels.push(t.label); });
  (subscription.CHANNELS || []).forEach(function (c) { if (channels.indexOf(c.id) >= 0) cLabels.push(c.label); });
  var left = tLabels.length === 0 ? '未选主题' : (tLabels.length <= 2 ? tLabels.join(' · ') : '已选 ' + tLabels.length + ' 个主题');
  var right = cLabels.length ? cLabels.join(' + ') : '未选渠道';
  return left + '  ·  ' + right;
}

Page({
  data: {
    statusBarHeight: 44,
    menuRight: 110,
    favorites: [],
    groups: [],
    calcHistory: [],
    stats: { favCount: 0, groupCount: 0, calcCount: 0 },
    subTopics: [],
    subChannels: [],
    subChannelMap: { email: false, wechat: false },
    subEmail: '',
    subEmailVerified: false,
    subEmailConfigured: false,
    subEmailCode: '',
    subCodeSent: false,
    subWechatQuota: 0,
    subWechatState: 'none',
    subWechatLastRevision: '',
    subWechatTemplateId: '',
    subWechatBusy: false,
    subPreferredChannel: 'email',
    subStatus: '加载中',
    subSummary: '',
    subHasSubscription: false,
    subDirty: false,
    subSaved: false,
    subSavedAt: '',
  },

  onLoad: function () {
    try {
      var info = wx.getSystemInfoSync();
      var menuRight = 110;
      try {
        var rect = wx.getMenuButtonBoundingClientRect();
        if (rect && rect.left) menuRight = Math.round(info.windowWidth - rect.left + 8);
      } catch (e2) {}
      this.setData({ statusBarHeight: info.statusBarHeight || 44, menuRight: menuRight });
    } catch (e) {}
  },

  onShow: function () {
    this.refresh();
    this.loadSubscription();
  },

  // 云端数据晚到：立即重算排名/价格变化
  onCloudDataReady: function () {
    this.refresh();
  },

  refresh: function () {
    var app = getApp();
    if (app && app.globalData && app.globalData.cloudRankings) {
      rankings = app.globalData.cloudRankings;
    }

    var lookup = buildLookup();
    var snaps = store.getFavoriteSnapshots();

    // 收藏：带排名与价格变化（同币种、同来源才比较，避免汇率/代理价造成假涨跌）
    var favorites = store.getFavorites().map(function (name) {
      var cur = lookup[name] || {};
      var snap = snaps[name] || {};
      var idRow = { name: name, providerRaw: cur.providerRaw || '' };
      var rankDelta = (snap.rank && cur.rank) ? (snap.rank - cur.rank) : 0; // 正数=上升

      var curPrice = cur.price || null;
      var currency = (curPrice && curPrice.currency) || snap.currency || 'USD';
      var pd = curPrice ? priceDisplay.formatPrice(curPrice, cur.catId) : null;
      var priceNow = curPrice
        ? (currency === 'CNY' ? (curPrice.inputCNY || 0) : (curPrice.input || 0))
        : 0;
      var priceDelta = 0;
      var sameSource = !snap.source || !curPrice || snap.source === (curPrice.source || '');
      if (snap.priceInput && priceNow && (!snap.currency || snap.currency === currency) && sameSource) {
        priceDelta = Math.round((priceNow - snap.priceInput) * 100) / 100;
      }
      // 当前数据缺失时展示收藏时的价格（不参与涨跌）
      var priceText = '';
      if (pd && pd.status === 'numeric') {
        priceText = pd.text + (pd.unit || '');
      } else if (snap.priceInput) {
        priceText = (snap.currency === 'CNY' ? '¥' : '$') + fmtMoney(snap.priceInput);
      } else if (pd) {
        priceText = pd.text;
      }

      return {
        name: name,
        displayName: identity.displayName(idRow),
        provider: identity.provider(idRow),
        providerId: identity.providerId(idRow),
        providerRaw: identity.rawProvider(idRow),
        rank: cur.rank || 0,
        rankDelta: rankDelta,
        eloText: cur.elo ? String(Math.round(cur.elo)) : '—',
        catLabel: cur.catLabel || '',
        priceText: priceText,
        priceProxy: /openrouter/i.test((curPrice && curPrice.source) || ''),
        priceDelta: priceDelta,
        priceCurrency: currency,
      };
    });

    // 对比组
    var groups = store.getGroups().map(function (g) {
      return {
        id: g.id,
        name: g.name,
        models: g.models,
        modelNames: g.models.map(function (n) { return identity.displayName({ name: n }); }).join(' vs '),
        timeText: formatTime(g.savedAt),
      };
    });

    // 计算记录（存绝对 token 数，展示成「万」）
    var calcHistory = store.getCalcHistory().map(function (r) {
      return {
        key: r.model + '@' + r.at,
        model: r.model,
        displayName: meta.normalizeGPTDisplay(r.displayName || identity.displayName({ name: r.model })),
        inputText: fmtTokens(r.inputTokens),
        outputText: fmtTokens(r.outputTokens),
        costCNY: fmtMoney(r.costCNY),
        timeText: formatTime(r.at),
      };
    });

    this.setData({
      favorites: favorites,
      groups: groups,
      calcHistory: calcHistory,
      stats: { favCount: favorites.length, groupCount: groups.length, calcCount: calcHistory.length },
    });
  },

  loadSubscription: function () {
    var that = this;
    subscription.load().then(function (r) {
      var p = r.prefs || subscription.emptyPrefs();
      that.applySubPrefs(p, r.config || {});
    }).catch(function () {
      that.setData({ subStatus: '未同步' });
    });
  },

  applySubPrefs: function (prefs, config, opts) {
    var p = subscription.normalizePrefs(prefs || subscription.emptyPrefs());
    config = config || {};
    opts = opts || {};
    var topics = (p.topics || []);
    var channels = (p.channels || []);
    var channelMap = { email: channels.indexOf('email') >= 0, wechat: channels.indexOf('wechat') >= 0 };
    var subTopics = subscription.TOPICS.map(function (t) { return { id: t.id, label: t.label, on: topics.indexOf(t.id) >= 0 }; });
    var subChannels = subscription.CHANNELS.map(function (c) { return { id: c.id, label: c.label, on: channels.indexOf(c.id) >= 0 }; });
    var has = !!p.subscribed;
    this._subPrefs = { topics: topics.slice(), channels: channels.slice(), preferredChannel: p.preferredChannel || 'email', email: p.email || '' };
    this.setData({
      subTopics: subTopics,
      subChannels: subChannels,
      subChannelMap: channelMap,
      subEmail: p.email || '',
      subEmailVerified: !!p.emailVerified,
      subEmailConfigured: !!config.emailConfigured,
      subWechatQuota: p.wechatQuota,
      subWechatState: p.wechatState,
      subWechatLastRevision: p.lastWechatRevision || '',
      subWechatTemplateId: config.wechatTemplateId || '',
      subPreferredChannel: p.preferredChannel || 'email',
      subSummary: buildSubSummary(topics, channels),
      subHasSubscription: has,
      subDirty: false,
      subSaved: has,
      subSavedAt: opts.savedAt || (has ? '已同步' : ''),
      subStatus: opts.status || subscription.statusFor(p, opts),
    });
  },

  _currentSubPrefs: function () {
    var topics = (this.data.subTopics || []).filter(function (t) { return t.on; }).map(function (t) { return t.id; });
    var channels = (this.data.subChannels || []).filter(function (c) { return c.on; }).map(function (c) { return c.id; });
    return {
      topics: topics,
      channels: channels,
      preferredChannel: this.data.subPreferredChannel || 'email',
      email: this.data.subEmail || '',
    };
  },

  _syncSubPrefsFromData: function () {
    var topics = this.data.subTopics.filter(function (t) { return t.on; }).map(function (t) { return t.id; });
    var channels = this.data.subChannels.filter(function (c) { return c.on; }).map(function (c) { return c.id; });
    this._subPrefs = {
      topics: topics,
      channels: channels,
      preferredChannel: this.data.subPreferredChannel,
      email: this.data.subEmail,
    };
    var has = topics.length > 0 || channels.length > 0;
    this.setData({
      subChannelMap: { email: channels.indexOf('email') >= 0, wechat: channels.indexOf('wechat') >= 0 },
      subSummary: buildSubSummary(topics, channels),
      subHasSubscription: has,
      subDirty: true,
      subSaved: false,
      subSavedAt: '',
      subStatus: '有修改',
    });
  },

  onToggleTopic: function (e) {
    var id = e.currentTarget.dataset.id;
    var arr = this.data.subTopics.map(function (t) { return Object.assign({}, t, { on: t.id === id ? !t.on : t.on }); });
    this.setData({ subTopics: arr });
    this._syncSubPrefsFromData();
  },

  onToggleChannel: function (e) {
    var id = e.currentTarget.dataset.id;
    var arr = this.data.subChannels.map(function (c) { return Object.assign({}, c, { on: c.id === id ? !c.on : c.on }); });
    this.setData({ subChannels: arr });
    this._syncSubPrefsFromData();
  },

  onEmailInput: function (e) { this.setData({ subEmail: e.detail.value || '', subCodeSent: false, subDirty: true, subSaved: false, subStatus: '有修改' }); },
  onEmailCodeInput: function (e) { this.setData({ subEmailCode: e.detail.value || '' }); },
  onSetPreferred: function (e) { this.setData({ subPreferredChannel: e.currentTarget.dataset.v === 'wechat' ? 'wechat' : 'email' }); },

  onSaveSubscription: function () {
    var that = this;
    var prefs = this._currentSubPrefs();
    subscription.save(prefs).then(function (data) {
      var now = fmtSubTime();
      var p = subscription.normalizePrefs(data);
      var status = subscription.statusFor(p);
      that.applySubPrefs(p, { emailConfigured: that.data.subEmailConfigured, wechatTemplateId: that.data.subWechatTemplateId }, { savedAt: now, status: status });
      wx.showToast({ title: p.emailPending ? '请先完成邮箱验证' : (p.subscribed ? '已保存' : '已保存'), icon: p.emailPending ? 'none' : 'success' });
    }).catch(function (err) {
      wx.showToast({ title: '保存失败：' + (err.message || '请重试'), icon: 'none' });
    });
  },

  onSendEmailCode: function () {
    var that = this;
    var email = (this.data.subEmail || '').trim();
    if (!email) return wx.showToast({ title: '请先填写邮箱', icon: 'none' });
    subscription.save({ topics: (this._subPrefs || {}).topics || [], channels: (this._subPrefs || {}).channels || [], preferredChannel: this.data.subPreferredChannel, email: email }).then(function (data) {
      var now = fmtSubTime();
      that.applySubPrefs(data, { emailConfigured: that.data.subEmailConfigured, wechatTemplateId: that.data.subWechatTemplateId }, { savedAt: now, status: '待验证' });
      return subscription.requestEmailVerify(email);
    }).then(function () {
      that.setData({ subCodeSent: true, subSaved: true, subDirty: false, subStatus: '待验证', subSavedAt: fmtSubTime() });
      wx.showToast({ title: '验证码已发送', icon: 'none' });
    }).catch(function (err) {
      wx.showToast({ title: err.message || '发送失败', icon: 'none' });
    });
  },

  onVerifyEmail: function () {
    var that = this;
    subscription.verifyEmail(this.data.subEmailCode).then(function (data) {
      var p = subscription.normalizePrefs(data);
      var active = !!p.active;
      that.applySubPrefs(p, { emailConfigured: that.data.subEmailConfigured, wechatTemplateId: that.data.subWechatTemplateId }, { savedAt: fmtSubTime(), status: active ? '已订阅' : '邮箱已验证' });
      wx.showToast({ title: active ? '订阅成功' : '邮箱已验证', icon: 'success' });
    }).catch(function (err) {
      wx.showToast({ title: err.message || '验证失败', icon: 'none' });
    });
  },

  onGrantWechat: function () {
    var that = this;
    if (this._grantBusy || this.data.subWechatBusy) return;
    if (this.data.subWechatQuota >= 1) return wx.showToast({ title: '已开启 1 次提醒', icon: 'none' });
    var tmpl = this.data.subWechatTemplateId;
    if (!tmpl) return wx.showToast({ title: '提醒待配置模板', icon: 'none' });
    if (!wx.requestSubscribeMessage) return wx.showToast({ title: '当前版本不支持订阅消息', icon: 'none' });
    var prefs = this._currentSubPrefs();
    var email = String(prefs.email || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return wx.showToast({ title: '请先修正或清空邮箱', icon: 'none' });
    if (prefs.channels.indexOf('email') >= 0 && !email) return wx.showToast({ title: '请先填写邮箱', icon: 'none' });
    this._grantBusy = true;
    this.setData({ subWechatBusy: true });
    wx.requestSubscribeMessage({
      tmplIds: [tmpl],
      success: function (res) {
        if (res[tmpl] === 'accept') {
          subscription.save(prefs).then(function () {
            return subscription.grantWechat();
          }).then(function (data) {
            var p = subscription.normalizePrefs(data);
            that._grantBusy = false;
            that.setData({ subWechatBusy: false });
            that.applySubPrefs(p, { emailConfigured: that.data.subEmailConfigured, wechatTemplateId: tmpl }, { savedAt: fmtSubTime() });
            wx.showToast({ title: '已开启 1 次提醒', icon: 'success' });
          }).catch(function (err) {
            that._grantBusy = false;
            that.setData({ subWechatBusy: false });
            wx.showToast({ title: '记录失败：' + (err.message || ''), icon: 'none' });
          });
        } else {
          that._grantBusy = false;
          that.setData({ subWechatBusy: false });
          wx.showToast({ title: '未授权，无法继续提醒', icon: 'none' });
        }
      },
      fail: function () {
        that._grantBusy = false;
        that.setData({ subWechatBusy: false });
        wx.showToast({ title: '授权失败', icon: 'none' });
      },
    });
  },

  onModelTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (name) wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(name) });
  },

  onRemoveFavorite: function (e) {
    var name = e.currentTarget.dataset.name;
    var that = this;
    wx.showModal({
      title: '取消收藏',
      content: '把「' + identity.displayName({ name: name }) + '」从收藏中移除？',
      success: function (res) {
        if (!res.confirm) return;
        store.removeFavorite(name);
        that.refresh();
      },
    });
  },

  onGroupTap: function (e) {
    var id = e.currentTarget.dataset.id;
    var group = null;
    store.getGroups().forEach(function (g) { if (g.id === id) group = g; });
    if (!group) return;
    try {
      wx.setStorageSync('compareList', group.models);
      wx.setStorageSync('activeGroupId', group.id);
    } catch (err) {}
    wx.navigateTo({ url: '/pages/compare/compare' });
  },

  onDeleteGroup: function (e) {
    var id = e.currentTarget.dataset.id;
    var that = this;
    wx.showModal({
      title: '删除对比组',
      content: '删除后不可恢复，确定？',
      success: function (res) {
        if (!res.confirm) return;
        store.deleteGroup(id);
        that.refresh();
      },
    });
  },

  onCalcTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (name) wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(name) });
  },

  onClearCalc: function () {
    var that = this;
    wx.showModal({
      title: '清空记录',
      content: '清空所有计算记录？',
      success: function (res) {
        if (!res.confirm) return;
        try { wx.setStorageSync('calcHistory', []); } catch (e) {}
        that.refresh();
      },
    });
  },

  goMethodology: function () {
    wx.navigateTo({ url: '/pages/methodology/methodology' });
  },

  goAbout: function () {
    wx.navigateTo({ url: '/package-about/pages/about/about' });
  },

  goPrivacy: function () {
    wx.navigateTo({ url: '/package-about/pages/privacy/privacy' });
  },


  goRanking: function () {
    wx.switchTab({ url: '/pages/index/index' });
  },
});

function formatTime(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  var now = new Date();
  var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  var hh = ('0' + d.getHours()).slice(-2);
  var mm = ('0' + d.getMinutes()).slice(-2);
  if (sameDay) return '今天 ' + hh + ':' + mm;
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm;
}
