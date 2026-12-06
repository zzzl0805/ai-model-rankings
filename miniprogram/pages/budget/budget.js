// pages/budget/budget — 同档最省 / AI 月账单（v1.16 Round 6）
// 合约：docs/features/v1.16-cost-value.md §13
// 本期只做编程场景 + 国内人民币渠道；计算全部在 priced.costValue，本页只做接线。
var priced = require('../../utils/priced-models.js');

var BANDS = [
  { id: 'stat', label: '统计同档' },
  { id: 'd25', label: 'Δ25' },
  { id: 'd50', label: 'Δ50' },
  { id: 'd100', label: 'Δ100' },
];

function normalizeBand(v) {
  for (var i = 0; i < BANDS.length; i++) {
    if (BANDS[i].id === v) return v;
  }
  return 'stat';
}

Page({
  data: {
    sceneName: '编程',
    usageText: '每月 200 万输入 + 200 万输出',
    budgets: [50, 100, 300, 1000],
    budget: 100,
    customBudget: '',
    bands: BANDS,
    band: 'stat',
    priority: 'value',
    anchor: null,
    results: [],
    resultCount: 0,
    freeItem: null,
    excludedCount: 0,
    excludedText: '',
    universeCount: 0,
    minCostText: '0',
    shareTitle: '',
    asOf: '',
    dataSource: '本地缓存',
    loading: true,
  },

  onLoad: function (query) {
    var q = query || {};
    var b = parseInt(q.budget, 10);
    this.setData({
      band: normalizeBand(q.band),
      budget: (b > 0 ? b : this.data.budget)
    });
    this.run();
  },

  onCloudDataReady: function () {
    this.run();
  },

  run: function () {
    var budget = Number(this.data.budget) || 0;
    if (budget <= 0) return;
    var r = priced.costValue(null, null, {
      budget: budget,
      band: this.data.band,
      priority: this.data.priority,
    });
    var dataSource = '本地缓存（云端数据未就绪）';
    try {
      var app = getApp();
      if (app && app.globalData && app.globalData.cloudRankings) dataSource = '云端数据';
    } catch (e) {}
    var excludedText = r.excludedCount
      ? ('缺价 ' + r.excluded.missing + ' · 代理 ' + r.excluded.proxy + ' · 非人民币官方 ' + r.excluded.nonCny)
      : '';
    this.setData({
      anchor: r.anchor,
      results: r.items,
      resultCount: r.resultCount,
      freeItem: r.freeItem,
      excludedCount: r.excludedCount,
      excludedText: excludedText,
      universeCount: r.universeCount,
      minCostText: r.minCostText,
      shareTitle: r.shareTitle,
      asOf: r.asOf,
      dataSource: dataSource,
      loading: false,
    });
    // 0 结果必须禁用分享菜单；仅隐藏按钮不够。
    try {
      if (r.resultCount > 0) {
        wx.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });
      } else {
        wx.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] });
      }
    } catch (e) {}
  },

  onBudgetTap: function (e) {
    var b = Number(e.currentTarget.dataset.budget) || 0;
    if (!b) return;
    this.setData({ budget: b, customBudget: '' });
    this.run();
  },

  onCustomBudget: function (e) {
    var v = parseInt(e.detail.value, 10) || 0;
    this.setData({ customBudget: e.detail.value, budget: v });
    if (v > 0) this.run();
  },

  onBandTap: function (e) {
    var band = normalizeBand(e.currentTarget.dataset.band);
    this.setData({ band: band });
    this.run();
  },

  onPriorityTap: function (e) {
    var p = e.currentTarget.dataset.priority === 'capability' ? 'capability' : 'value';
    this.setData({ priority: p });
    this.run();
  },

  onModelTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (name) wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(name) });
  },

  goRanking: function () {
    wx.switchTab({ url: '/pages/index/index' });
  },

  sharePath: function () {
    return '/pages/budget/budget?scene=coding&usage=200x200&region=cn&budget=' +
      encodeURIComponent(this.data.budget) + '&band=' +
      encodeURIComponent(this.data.band) + '&from=share';
  },

  onShareAppMessage: function () {
    if (!this.data.resultCount) {
      return { title: 'AI模型排行', path: '/pages/budget/budget?from=share' };
    }
    return { title: this.data.shareTitle, path: this.sharePath() };
  },

  onShareTimeline: function () {
    if (!this.data.resultCount) return { title: 'AI模型排行' };
    return { title: this.data.shareTitle, query: 'from=timeline&budget=' + encodeURIComponent(this.data.budget) + '&band=' + encodeURIComponent(this.data.band) };
  },
});
