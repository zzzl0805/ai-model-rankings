'use strict';
var rules = require('../../utils/frontier-rules.js');
var source = require('../../utils/frontier-source.js');
var subscription = require('../../utils/subscription.js');

Page({
  data: {
    updated: '',
    contentUpdated: '',
    events: [],
    products: [],
    filteredEvents: [],
    restEvents: [],
    leadEvent: null,
    filteredProducts: [],
    presets: [],
    lenses: [],
    preset: 'all',
    view: 'generalist',
    segment: 'feed',
    query: '',
    eventCount: 0,
    productCount: 0,
    sourceLabel: '本地种子',
    onlySubscribed: false,
    subscribedLenses: [],
    wechatReminderEnabled: false,
    wechatQuota: 0,
    wechatTemplateId: '',
    wechatReminderBusy: false,
    investorEmpty: false,
    statusBarHeight: 20,
    menuRight: 110
  },
  onLoad: function () {
    try {
      var info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      var menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      this.setData({
        statusBarHeight: info.statusBarHeight || 20,
        menuRight: menu && menu.left ? (info.windowWidth - menu.left + 8) : 110
      });
    } catch (e) {}
    this.load();
  },
  onShow: function () { this.load(); this.loadSubscription(); },
  onCloudDataReady: function () { this.load(); this.loadSubscription(); },
  loadSubscription: function () {
    var that = this;
    subscription.load().then(function (r) {
      var topics = (r.prefs && r.prefs.topics) || [];
      var lenses = [];
      if (topics.indexOf('frontier_generalist') >= 0) lenses.push('generalist');
      if (topics.indexOf('frontier_engineer') >= 0) lenses.push('engineer');
      if (topics.indexOf('frontier_investor') >= 0) lenses.push('investor');
      var channels = (r.prefs && r.prefs.channels) || [];
      var cfg = r.config || {};
      that.setData({
        subscribedLenses: lenses,
        wechatReminderEnabled: channels.indexOf('wechat') >= 0,
        wechatQuota: (r.prefs && r.prefs.wechatQuota) || 0,
        wechatTemplateId: cfg.wechatTemplateId || '',
      });
      that.apply();
    }).catch(function () {});
  },
  onGrantWechat: function () {
    var that = this;
    if (this.data.wechatReminderBusy) return;
    var tmpl = this.data.wechatTemplateId;
    if (!tmpl) return wx.showToast({ title: '微信提醒暂不可用', icon: 'none' });
    if (!wx.requestSubscribeMessage) return wx.showToast({ title: '当前版本不支持订阅消息', icon: 'none' });
    this.setData({ wechatReminderBusy: true });
    wx.requestSubscribeMessage({
      tmplIds: [tmpl],
      success: function (res) {
        if (res[tmpl] === 'accept') {
          subscription.grantWechat().then(function (data) {
            that.setData({ wechatReminderBusy: false, wechatQuota: (data && data.wechatQuota) || 0 });
            wx.showToast({ title: '已开启 1 次提醒', icon: 'success' });
          }).catch(function () {
            that.setData({ wechatReminderBusy: false });
            wx.showToast({ title: '记录失败，请重试', icon: 'none' });
          });
        } else {
          that.setData({ wechatReminderBusy: false });
          wx.showToast({ title: '未授权，无法继续提醒', icon: 'none' });
        }
      },
      fail: function () {
        that.setData({ wechatReminderBusy: false });
        wx.showToast({ title: '授权失败', icon: 'none' });
      },
    });
  },

  onToggleOnlySubscribed: function () {
    this.setData({ onlySubscribed: !this.data.onlySubscribed });
    this.apply();
  },
  load: function () {
    var f = source.getFrontier();
    var events = (f.events || []).filter(function (e) {
      return ({ verified: 1, snapshot: 1, repo: 1 })[e.contentStatus];
    });
    var products = f.products || [];
    this.setData({
      updated: source.getDataDate() || f.updated || '',
      contentUpdated: f.updated || '',
      presets: f.presets || [],
      lenses: f.lenses || [],
      events: events,
      products: products,
      eventCount: events.length,
      productCount: products.length,
      sourceLabel: source.getSourceLabel()
    });
    this.apply();
  },
  apply: function () {
    var that = this;
    var view = this.data.view;
    var preset = this.data.preset;
    var q = (this.data.query || '').trim().toLowerCase();
    var lenses = this.data.lenses;
    var events = this.data.events.filter(function (e) {
      if (that.data.onlySubscribed) {
        var allowed = that.data.subscribedLenses || [];
        if (!allowed.length) return false;
        var hit = (e.audience || []).some(function (a) { return allowed.indexOf(a) >= 0; });
        if (!hit) return false;
      }
      if (!rules.visibleInLens(e, view, preset, 'feed', lenses)) return false;
      if (!q) return true;
      var copy = (e.lensCopy && (e.lensCopy[view] || {})) || {};
      var blob = [copy.headline, copy.why, e.title, e.summaryZh, (e.tags || []).join(' '), e.what || ''].join(' ').toLowerCase();
      return blob.indexOf(q) >= 0;
    });
    events = rules.sortForLens(events, view).map(function (e) {
      return rules.decorateEvent(e, view, lenses);
    });
    var products = this.data.products.filter(function (p) {
      if (!q) return true;
      var blob = [p.name, p.vendor, p.introZh, (p.capabilities || []).join(' ')].join(' ').toLowerCase();
      return blob.indexOf(q) >= 0;
    }).map(function (p) { return rules.decorateProduct(p, view, lenses); });
    var leadEvent = events.length ? events[0] : null;
    var restEvents = leadEvent ? events.slice(1) : [];
    this.setData({
      filteredEvents: events,
      leadEvent: leadEvent,
      restEvents: restEvents,
      filteredProducts: products,
      investorEmpty: view === 'investor' && events.length === 0
    });
  },
  setView: function (e) {
    var v = e.currentTarget.dataset.view;
    var preset = this.data.preset;
    if (v === 'investor') preset = 'all';
    if (v !== 'investor' && preset !== 'all') {
      var p = (this.data.presets || []).filter(function (x) { return x.id === preset; })[0];
      if (p && p.lens !== v) preset = 'all';
    }
    this.setData({ view: v, preset: preset });
    this.apply();
  },
  setPreset: function (e) {
    var id = e.currentTarget.dataset.id;
    var view = this.data.view;
    if (id !== 'all') {
      var p = (this.data.presets || []).filter(function (x) { return x.id === id; })[0];
      if (p) view = p.lens;
    }
    this.setData({ preset: id, view: view });
    this.apply();
  },
  setSegment: function (e) { this.setData({ segment: e.currentTarget.dataset.segment }); },
  onSearchInput: function (e) { this.setData({ query: e.detail.value || '' }); this.apply(); },
  onSearchClear: function () { this.setData({ query: '' }); this.apply(); },
  openEvent: function (e) { wx.navigateTo({ url: '/package-frontier/pages/event/event?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openProduct: function (e) { wx.navigateTo({ url: '/package-frontier/pages/product/product?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openSearch: function () { wx.navigateTo({ url: '/package-frontier/pages/search/search' }); },
  openWeekly: function () { wx.navigateTo({ url: '/package-frontier/pages/weekly/weekly' }); },
  openLibrary: function () { wx.navigateTo({ url: '/package-radar/pages/radar/radar' }); },
  onShareAppMessage: function () { return { title: '前沿雷达 · 公开来源与数据快照', path: '/pages/frontier/frontier' }; }
});
