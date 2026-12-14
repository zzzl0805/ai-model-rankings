// pages/recommend/recommend.js
var localRankings = require('../../data/rankings.js');
var rankings = localRankings;
var meta = require('../../utils/model-meta.js');
var priceDisplay = require('../../utils/price-display.js');
var regionUtil = require('../../utils/region.js');
var identity = require('../../utils/identity.js');

var SCENES = [
  { id: 'chat', name: '日常对话', category: 'text', dimension: 'overall', desc: '通用聊天问答', reason: '综合文本排名最高' },
  { id: 'coding', name: '写代码', category: 'text', dimension: 'coding', desc: '编程、调试', reason: '编程能力排名最高' },
  { id: 'math', name: '数学推理', category: 'text', dimension: 'math', desc: '数学、逻辑、科学', reason: '数学推理排名最高' },
  { id: 'writing', name: '写作创作', category: 'text', dimension: 'writing', desc: '文案、故事、创意', reason: '创意写作排名最高' },
  { id: 'hard', name: '复杂难题', category: 'text', dimension: 'hardprompts', desc: '高难度任务', reason: '处理复杂任务排名最高' },
  { id: 'agent', name: 'Agent工具', category: 'agent', dimension: 'overall', desc: '工具调用、自动化', reason: 'Agent能力排名最高', isAgent: true },
  { id: 'vision', name: '图片理解', category: 'vision', dimension: 'overall', desc: '看图、OCR、视觉', reason: '视觉理解排名最高' },
  { id: 'document', name: '文档处理', category: 'document', dimension: 'overall', desc: '读文档、总结', reason: '文档理解排名最高' },
];


// identity enrich：生成新数组，不原地改 globalData / rankings 行
function enrichRows(rows) {
  return (rows || []).map(function (m) { return identity.apply(m); });
}

function buildRows(scene, count, region, resolved) {
  resolved = resolved || resolveRows(scene);
  var filtered = regionUtil.filter(resolved.rows, region);
  var rows = filtered.slice(0, count);
  return rows.map(function (m) {
    var pd = priceDisplay.formatPrice(m.price, resolved.category);
    return {
      rank: m.rank,
      name: m.name,
      displayName: m.displayName,
      provider: m.provider,
      providerId: m.providerId,
      providerRaw: m.providerRaw,
      isCN: m.isCN,
      confidence: meta.getConfidence(m.votes),
      elo: m.elo,
      margin: m.margin,
      votes: m.votes,
      price: m.price,
      priceText: pd.text,
      priceUnit: pd.unit,
      priceSource: (m.price && m.price.source) || '',
      context: m.context,
      isAgent: scene.isAgent,
    };
  });
}

function resolveRows(scene) {
  var catData = rankings.data[scene.category] || {};
  var dim = scene.dimension;
  var rows = catData[dim] || [];
  var reason = '';
  if (!rows.length && dim !== 'overall') {
    dim = 'overall';
    rows = catData.overall || [];
    reason = '该维度暂无数据，显示同类目综合榜';
  }
  if (!rows.length) reason = '该场景暂无数据';
  // 先 enrich（isCN/display/provider），再 filter/slice/count，全流程共用同一份行
  return { rows: enrichRows(rows), category: scene.category, dimension: dim, reason: reason };
}

Page({
  goBudget: function () { wx.navigateTo({ url: '/pages/budget/budget' }); },
  goCompare: function () { wx.navigateTo({ url: '/pages/compare/compare' }); },
  goCalculator: function () { wx.navigateTo({ url: '/pages/calculator/calculator' }); },

  syncLandingCounts: function () {
    try {
      var cat = rankings && rankings.data && rankings.data.text;
      var rows = (cat && cat.overall) || [];
      var counts = regionUtil.counts(enrichRows(rows));
      this.setData({ regionCountTotal: counts.total, regionCountCN: counts.domestic });
    } catch (e) {}
  },

  onLoad: function () {
    this.setData({ region: regionUtil.load() });
    this.syncRankings();
  },

  onShow: function () {
    var pref = regionUtil.load();
    if (pref !== this.data.region) this.setData({ region: pref });
    this.syncRankings();
    if (!this.data.selectedScene) this.syncLandingCounts();
    if (this.data.selectedScene) this.renderScene(this.data.selectedScene, this.data.maxCount);
  },

  onCloudDataReady: function () {
    this.syncRankings();
    if (!this.data.selectedScene) this.syncLandingCounts();
    if (this.data.selectedScene) this.renderScene(this.data.selectedScene, this.data.maxCount);
  },

  syncRankings: function () {
    try {
      var app = getApp();
      if (app && app.globalData && app.globalData.cloudRankings) rankings = app.globalData.cloudRankings;
    } catch (e) {}
  },

  renderScene: function (scene, count) {
    var resolved = resolveRows(scene);
    var counts = regionUtil.counts(resolved.rows);
    var rows = buildRows(scene, count, this.data.region, resolved);
    var reason = resolved.reason;
    if (this.data.region === 'cn' && !rows.length) reason = '暂无国产模型';
    this.setData({
      recommendedModels: rows,
      sceneFallback: reason,
      regionCountTotal: counts.total,
      regionCountCN: counts.domestic,
      loading: false
    });
  },

  onRegionToggle: function (e) {
    var v = regionUtil.normalize(e.detail.value);
    regionUtil.save(v);
    this.setData({ region: v });
    if (this.data.selectedScene) this.renderScene(this.data.selectedScene, this.data.maxCount);
  },

  onViewAll: function () {
    regionUtil.save('all');
    this.setData({ region: 'all' });
    if (this.data.selectedScene) this.renderScene(this.data.selectedScene, this.data.maxCount);
  },

  data: {
    scenes: SCENES,
    selectedScene: null,
    recommendedModels: [],
    maxCount: 5,
    loading: false,
    medals: ['01', '02', '03'],
    sceneFallback: '',
    region: 'all',
    regionCountTotal: 0,
    regionCountCN: 0,
  },

  onSceneTap: function (e) {
    var sceneId = e.currentTarget.dataset.id;
    var scene = null;
    for (var i = 0; i < SCENES.length; i++) {
      if (SCENES[i].id === sceneId) { scene = SCENES[i]; break; }
    }
    if (!scene) return;
    this.setData({ selectedScene: scene, loading: true });
    this.renderScene(scene, this.data.maxCount);
  },

  onCountChange: function (e) {
    var count = parseInt(e.currentTarget.dataset.count, 10);
    if (!count) return;
    this.setData({ maxCount: count });
    if (this.data.selectedScene) this.renderScene(this.data.selectedScene, count);
  },

  onBackToScenes: function () {
    this.setData({ selectedScene: null, recommendedModels: [] });
  },

  onModelTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (name) wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(name) });
  },

  goToCompare: function () {
    var incoming = this.data.recommendedModels.slice(0, 3).map(function (m) { return m.name; });
    var existing = [];
    try { existing = wx.getStorageSync('compareList') || []; } catch (e) {}
    if (!Array.isArray(existing)) existing = [];
    var merged = existing.slice();
    incoming.forEach(function (n) { if (merged.indexOf(n) < 0) merged.push(n); });
    if (merged.length > 3) {
      wx.showToast({ title: '对比列表已满', icon: 'none', duration: 1500 });
      return;
    }
    var addedCount = merged.length - existing.length;
    try { wx.setStorageSync('compareList', merged); } catch (e) {}
    try { if (getApp().globalData) getApp().globalData.compareList = merged; } catch (e) {}
    wx.showToast({ title: addedCount > 0 ? '已加入对比' : '已在对比列表', icon: 'none', duration: 1200 });
    setTimeout(function () { wx.navigateTo({ url: '/pages/compare/compare' }); }, 800);
  },
});
