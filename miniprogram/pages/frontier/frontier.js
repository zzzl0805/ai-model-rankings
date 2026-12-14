'use strict';
var seed = require('../../data/frontier.js');

function dateText(s) {
  if (!s) return '';
  return String(s).slice(0, 10);
}
function typeLabel(t) {
  return ({ model_release: '新模型', product_update: '新产品/更新', engineering_update: '工程', benchmark: '基准', ecosystem: '生态', workflow: '工作流' })[t] || t;
}
function cnText(c) {
  if (!c) return '未知';
  return ({ web: '网页直用', api: '官方 API', mirror: '镜像', self_host: '仅自建', unavailable: '不可用' })[c.mode] || c.mode;
}
function priceText(p) {
  if (!p) return '价格待补';
  if (p.unit === 'open_source') return p.freeQuota || '开源';
  if (p.unit === 'per_million_tokens' && (p.input != null || p.output != null)) return '$' + (p.input == null ? '?' : p.input) + '/' + (p.output == null ? '?' : p.output) + ' 每百万 token';
  return p.freeQuota || '价格待补';
}
function decorateEvent(e) {
  return Object.assign({}, e, {
    dateText: dateText(e.publishedAt),
    typeLabel: typeLabel(e.type),
    cnText: cnText(e.cnAvailability),
    priceText: priceText(e.price),
    tagsText: (e.tags || []).join(' · '),
    engLine: (e.engineerNotes && (e.engineerNotes.benchmark || e.engineerNotes.architecture || e.engineerNotes.license)) || '工程师层待补',
    invLine: (e.investorNotes && (e.investorNotes.marketStructure && e.investorNotes.marketStructure.commoditization || e.investorNotes.nextWatch && e.investorNotes.nextWatch.catalyst)) || '投资层待补',
  });
}
function decorateProduct(p) {
  return Object.assign({}, p, {
    cnText: cnText(p.cnAvailability),
    priceText: priceText(p.price),
    tagsText: (p.capabilities || []).join(' · '),
    initial: (p.name || '?').slice(0, 1),
  });
}

Page({
  data: {
    updated: '',
    events: [],
    products: [],
    filteredEvents: [],
    filteredProducts: [],
    categories: [],
    category: 'all',
    view: 'generalist',
    segment: 'feed',
    query: '',
    eventCount: 0,
    productCount: 0,
    sourceLabel: '本地种子',
    statusBarHeight: 20,
    menuRight: 110,
  },
  onLoad: function () {
    try {
      var info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      var menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      this.setData({
        statusBarHeight: info.statusBarHeight || 20,
        menuRight: menu && menu.left ? (info.windowWidth - menu.left + 8) : 110,
      });
    } catch (e) {}
    this.load(seed, '本地种子');
    this.tryCloud();
  },
  onShow: function () { this.tryCloud(); },
  onCloudDataReady: function () { this.tryCloud(); },
  tryCloud: function () {
    try {
      var app = getApp();
      var f = app && app.globalData && app.globalData.cloudRankings && app.globalData.cloudRankings.frontier;
      if (f && f.events && f.events.length) {
        if (this._cloudKey === (f.revision || f.updated)) return;
        this._cloudKey = f.revision || f.updated;
        this.load(f, '云端');
      }
    } catch (e) {}
  },
  load: function (f, sourceLabel) {
    var events = (f.events || []).map(decorateEvent).sort(function (a, b) { return a.publishedAt < b.publishedAt ? 1 : -1; });
    var products = (f.products || []).map(decorateProduct);
    this.setData({
      updated: f.updated || '',
      categories: f.categories || [],
      events: events,
      products: products,
      eventCount: events.length,
      productCount: products.length,
      sourceLabel: sourceLabel,
    });
    this.apply();
  },
  apply: function () {
    var cat = this.data.category;
    var q = (this.data.query || '').trim().toLowerCase();
    var events = this.data.events.filter(function (e) {
      if (cat !== 'all' && e.category !== cat) return false;
      if (!q) return true;
      return (e.title + ' ' + e.summaryZh + ' ' + (e.tags || []).join(' ')).toLowerCase().indexOf(q) >= 0;
    });
    var products = this.data.products.filter(function (p) {
      if (cat !== 'all' && p.category !== cat) return false;
      if (!q) return true;
      return (p.name + ' ' + p.vendor + ' ' + p.introZh + ' ' + (p.capabilities || []).join(' ')).toLowerCase().indexOf(q) >= 0;
    });
    this.setData({ filteredEvents: events, filteredProducts: products });
  },
  setView: function (e) { this.setData({ view: e.currentTarget.dataset.view }); },
  setSegment: function (e) { this.setData({ segment: e.currentTarget.dataset.segment }); },
  setCategory: function (e) { this.setData({ category: e.currentTarget.dataset.id }); this.apply(); },
  onSearchInput: function (e) { this.setData({ query: e.detail.value || '' }); this.apply(); },
  onSearchClear: function () { this.setData({ query: '' }); this.apply(); },
  openEvent: function (e) { wx.navigateTo({ url: '/package-frontier/pages/event/event?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openProduct: function (e) { wx.navigateTo({ url: '/package-frontier/pages/product/product?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openSearch: function () { wx.navigateTo({ url: '/package-frontier/pages/search/search' }); },
  openWeekly: function () { wx.navigateTo({ url: '/package-frontier/pages/weekly/weekly' }); },
  openLibrary: function () { wx.navigateTo({ url: '/package-radar/pages/radar/radar' }); },
  onShareAppMessage: function () { return { title: '前沿雷达 · 本周 AI 前沿', path: '/pages/frontier/frontier' }; },
});
