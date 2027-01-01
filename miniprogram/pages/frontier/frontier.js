'use strict';
var rules = require('../../utils/frontier-rules.js');
var source = require('../../utils/frontier-source.js');
var subscription = require('../../utils/subscription.js');
var handoffUtil = require('../../utils/agent-handoff.js');

var TAB_LIGHT = { color: '#556B72', selectedColor: '#225E8E', backgroundColor: '#FCFEFD', borderStyle: 'white' };
var TAB_HOME = { color: '#5E6675', selectedColor: '#4B55B8', backgroundColor: '#FFFFFF', borderStyle: 'white' };
var TAB_ICONS = [
  { index: 0, name: 'rank' }, { index: 1, name: 'frontier' },
  { index: 2, name: 'recommend' }, { index: 3, name: 'mine' }
];
function safeCall(fn, arg) { try { if (typeof fn === 'function') fn(arg); } catch (e) {} }
function applyTabTheme(home) {
  if (typeof wx === 'undefined') return;
  var style = home ? TAB_HOME : TAB_LIGHT;
  safeCall(wx.setTabBarStyle, Object.assign({}, style, { success: function () {}, fail: function () {} }));
  TAB_ICONS.forEach(function (it) {
    var icon = 'assets/icons/tab-' + it.name + '.png';
    var on = home ? ('assets/icons/tab-' + it.name + '-lav.png') : ('assets/icons/tab-' + it.name + '-gold.png');
    safeCall(wx.setTabBarItem, { index: it.index, iconPath: icon, selectedIconPath: on, success: function () {}, fail: function () {} });
  });
}
function restoreTabTheme() { applyTabTheme(false); }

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
    wechatState: 'none',
    wechatLastRevision: '',
    wechatTemplateId: '',
    wechatReminderBusy: false,
    investorEmpty: false,
    leadItems: [],
    filteredLeads: [],
    leadCount: 0,
    leadObservedAt: '',
    leadUpdated: '',
    leadEmpty: true,
    statusBarHeight: 20,
    menuRight: 110
  },
  consumeAgentHandoff: function (options) {
    var app = null;
    try { app = getApp(); } catch (e) {}
    var pageId = (typeof this.getPageId === 'function') ? this.getPageId() : '';
    var entry = handoffUtil.resolveAgentEntry(options || null, app, pageId);
    if (entry && entry.payload && entry.payload.kind === 'frontier') {
      this._agentFrontier = entry.payload;
      this.setData({ view: 'generalist', preset: 'all', segment: 'feed', query: '', onlySubscribed: false });
      this.renderAgentFrontier();
      return true;
    }
    return false;
  },
  renderAgentFrontier: function () {
    var payload = this._agentFrontier;
    if (!payload) return;
    var localEvents = (source.getFrontier().events || []);
    var events = handoffUtil.buildFrontierRows(payload, localEvents);
    var leadEvent = events.length ? events[0] : null;
    var restEvents = leadEvent ? events.slice(1) : [];
    var fdate = payload.frontierDate || '';
    this.setData({
      updated: fdate ? '内容 ' + fdate.slice(5) : this.data.updated,
      contentUpdated: fdate || this.data.contentUpdated,
      filteredEvents: events,
      leadEvent: leadEvent,
      restEvents: restEvents,
      eventCount: events.length,
      investorEmpty: false
    });
  },
  clearAgentFrontier: function () {
    if (this._agentFrontier) this._agentFrontier = null;
  },
  _scheduleAgentRetry: function () {
    var that = this;
    if (this._agentRetryTimer || typeof setTimeout !== 'function') return;
    this._agentRetryTimer = setTimeout(function () {
      that._agentRetryTimer = null;
      var app = null;
      try { app = getApp(); } catch (e) {}
      var pageId = (typeof that.getPageId === 'function') ? that.getPageId() : '';
      var entry = handoffUtil.resolveAgentEntry(null, app, pageId);
      if (!entry || !entry.payload || entry.payload.kind !== 'frontier') return;
      that._agentFrontier = entry.payload;
      that.setData({ view: 'generalist', preset: 'all', segment: 'feed', query: '', onlySubscribed: false });
      that.renderAgentFrontier();
    }, 300);
  },
  onLoad: function (options) {
    try {
      var info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      var menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      this.setData({
        statusBarHeight: info.statusBarHeight || 20,
        menuRight: menu && menu.left ? (info.windowWidth - menu.left + 8) : 110
      });
    } catch (e) {}
    if (!this.consumeAgentHandoff(options) && options && options.from === 'agent') {
      this._scheduleAgentRetry();
    }
    this.load();
  },
  onShow: function () {
    applyTabTheme(true);
    if (this.consumeAgentHandoff(null)) return;
    if (this._agentFrontier) {
      this.renderAgentFrontier();
      this.loadSubscription();
      return;
    }
    var appS = null;
    try { appS = getApp(); } catch (e) {}
    var lq = appS && appS.globalData && appS.globalData.launch;
    if (lq && lq.at && (Date.now() - lq.at < 60000) && lq.path && lq.path.indexOf('pages/frontier/frontier') >= 0 && lq.query && lq.query.from === 'agent') {
      this._scheduleAgentRetry();
    }
    this.load();
    this.loadSubscription();
  },
  onHide: function () {
    restoreTabTheme();
  },

  onUnload: function () {
    restoreTabTheme();
  },

  onCloudDataReady: function () { this.load(); this.loadSubscription(); },
  loadSubscription: function () {
    var that = this;
    subscription.load().then(function (r) {
      var p = r.prefs || subscription.emptyPrefs();
      var topics = p.topics || [];
      var lenses = [];
      if (topics.indexOf('frontier_generalist') >= 0) lenses.push('generalist');
      if (topics.indexOf('frontier_engineer') >= 0) lenses.push('engineer');
      if (topics.indexOf('frontier_investor') >= 0) lenses.push('investor');
      var channels = p.channels || [];
      var cfg = r.config || {};
      var f = source.getFrontier();
      var q = subscription.clampWechatQuota(p.wechatQuota);
      var state = p.wechatState || (q > 0 ? 'granted' : (p.lastWechatDate ? 'sent' : 'none'));
      if (state === 'granted' && q === 0) state = (p.lastWechatResult === 'invalid' ? 'invalid' : (p.lastWechatDate ? 'sent' : 'none'));
      if (state === 'sent' && p.lastWechatRevision && f.frontierRevision && p.lastWechatRevision !== f.frontierRevision) state = 'sent_stale';
      that.setData({
        subscribedLenses: lenses,
        wechatReminderEnabled: channels.indexOf('wechat') >= 0,
        wechatQuota: q,
        wechatState: state,
        wechatLastRevision: p.lastWechatRevision || '',
        wechatTemplateId: cfg.wechatTemplateId || '',
      });
      that.apply();
    }).catch(function () {});
  },
  onGrantWechat: function () {
    var that = this;
    if (this.data.wechatReminderBusy) return;
    if (this.data.wechatQuota >= 1) return;
    var tmpl = this.data.wechatTemplateId;
    if (!tmpl) return wx.showToast({ title: '提醒暂不可用', icon: 'none' });
    if (!wx.requestSubscribeMessage) return wx.showToast({ title: '当前版本不支持订阅消息', icon: 'none' });
    this.setData({ wechatReminderBusy: true });
    wx.requestSubscribeMessage({
      tmplIds: [tmpl],
      success: function (res) {
        if (res[tmpl] === 'accept') {
          subscription.grantWechat().then(function (data) {
            var p = subscription.normalizePrefs(data);
            var f = source.getFrontier();
            var state = p.wechatState;
            if (state === 'sent' && p.lastWechatRevision && f.frontierRevision && p.lastWechatRevision !== f.frontierRevision) state = 'sent_stale';
            that.setData({ wechatReminderBusy: false, wechatQuota: p.wechatQuota, wechatState: state, wechatLastRevision: p.lastWechatRevision });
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
    this.clearAgentFrontier();
    this.setData({ onlySubscribed: !this.data.onlySubscribed });
    this.apply();
  },
  load: function () {
    var f = source.getFrontier();
    var events = (f.events || []).filter(function (e) {
      return ({ verified: 1, snapshot: 1, repo: 1 })[e.contentStatus];
    });
    var products = f.products || [];
    var contentDate = source.getContentDate(f);
    var leads = source.getLeadCandidates ? source.getLeadCandidates() : { items: [] };
    var leadItems = (leads.items || []).map(function (it) {
      var statusLabel = it.status === 'new' ? '新线索' : (it.status === 'rising' ? '升温' : '观察');
      return {
        key: it.key,
        query: it.query,
        score: Math.round(Number(it.score) || 0),
        status: it.status,
        statusLabel: statusLabel,
        sources: (it.sourceLabels || []).join(' · '),
        observedText: it.observedAt ? String(it.observedAt).slice(5, 10) : '',
        matched: it.matched === true,
        platformMatched: it.platformMatched === true,
        matchLabel: it.matched === true ? '匹配官方候选（未核实）' : '待核实'
      };
    });
    var leadDate = leads.observedAt ? String(leads.observedAt).slice(5, 10) : '';
    this.setData({
      updated: contentDate ? '内容 ' + contentDate.slice(5) : '',
      contentUpdated: contentDate,
      presets: f.presets || [],
      lenses: f.lenses || [],
      events: events,
      products: products,
      eventCount: events.length,
      productCount: products.length,
      sourceLabel: source.getSourceLabel(),
      leadItems: leadItems,
      leadCount: leadItems.length,
      leadObservedAt: leadDate,
      leadUpdated: leadDate ? '更新 ' + leadDate : ''
    });
    this.apply();
  },
  apply: function () {
    if (this._agentFrontier) {
      this.renderAgentFrontier();
      return;
    }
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
    var filteredLeads = (this.data.leadItems || []).filter(function (it) {
      if (!q) return true;
      var blob = [it.query, it.sources, it.statusLabel, it.matchLabel].join(' ').toLowerCase();
      return blob.indexOf(q) >= 0;
    });
    this.setData({
      filteredEvents: events,
      leadEvent: leadEvent,
      restEvents: restEvents,
      filteredProducts: products,
      filteredLeads: filteredLeads,
      leadEmpty: filteredLeads.length === 0,
      investorEmpty: view === 'investor' && events.length === 0
    });
  },
  setView: function (e) {
    this.clearAgentFrontier();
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
    this.clearAgentFrontier();
    var id = e.currentTarget.dataset.id;
    var view = this.data.view;
    if (id !== 'all') {
      var p = (this.data.presets || []).filter(function (x) { return x.id === id; })[0];
      if (p) view = p.lens;
    }
    this.setData({ preset: id, view: view });
    this.apply();
  },
  setSegment: function (e) {
    this.clearAgentFrontier();
    this.setData({ segment: e.currentTarget.dataset.segment });
    this.apply();
  },
  onSearchInput: function (e) {
    this.clearAgentFrontier();
    this.setData({ query: e.detail.value || '' });
    this.apply();
  },
  onSearchClear: function () {
    this.clearAgentFrontier();
    this.setData({ query: '' });
    this.apply();
  },
  openEvent: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id || String(id).indexOf('agent_') === 0) return;
    wx.navigateTo({ url: '/package-frontier/pages/event/event?id=' + encodeURIComponent(id) });
  },
  openProduct: function (e) { wx.navigateTo({ url: '/package-frontier/pages/product/product?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openSearch: function () { wx.navigateTo({ url: '/package-frontier/pages/search/search' }); },
  openWeekly: function () { wx.navigateTo({ url: '/package-frontier/pages/weekly/weekly' }); },
  openLibrary: function () { wx.navigateTo({ url: '/package-radar/pages/radar/radar' }); },
  onShareAppMessage: function () { return { title: '前沿雷达 · 公开来源与数据快照', path: '/pages/frontier/frontier' }; }
});
