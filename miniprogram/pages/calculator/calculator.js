// pages/calculator/calculator.js
var localRankings = require('../../data/rankings.js');
var rankings = localRankings;
var meta = require('../../utils/model-meta.js');
var store = require('../../utils/store.js');
var regionUtil = require('../../utils/region.js');
var VISUAL_CATS = { 'text-to-image':1, 'image-edit':1, 'text-to-video':1, 'image-to-video':1, 'video-edit':1 };

function getAllPricedModels() {
  var modelMap = {};
  var data = rankings.data;
  Object.keys(data).forEach(function (catId) {
    if (VISUAL_CATS[catId]) return;
    var catData = data[catId];
    if (!catData || typeof catData !== 'object') return;
    Object.keys(catData).forEach(function (dimId) {
      var arr = catData[dimId];
      if (!arr || !arr.length) return;
      arr.forEach(function (m) {
        if (m && m.price && (m.price.input > 0 || m.price.output > 0 || m.price.inputCNY > 0 || m.price.outputCNY > 0 || /免费/.test(m.price.source || '')) && !modelMap[m.name]) {
          modelMap[m.name] = {
            name: m.name,
            displayName: meta.getDisplayName(m.name),
            provider: meta.getProviderDisplay(m.provider, m.name),
            providerRaw: m.provider || '',
            inputPrice: m.price.input,
            outputPrice: m.price.output,
            inputCNY: m.price.inputCNY,
            outputCNY: m.price.outputCNY,
            currency: m.price.currency || 'USD',
            source: m.price.source || '',
            price: m.price,
            elo: m.elo,
          };
        }
      });
    });
  });
  return Object.keys(modelMap).map(function(k) { return modelMap[k]; }).sort(function (a, b) { return a.inputPrice - b.inputPrice; });
}

var ALL_MODELS = getAllPricedModels();

var SCENES = [
  { id: 'chat', name: '日常聊天', input: 50, output: 50 },
  { id: 'coding', name: '编程助手', input: 200, output: 200 },
  { id: 'writing', name: '写作', input: 100, output: 300 },
  { id: 'data', name: '数据处理', input: 1000, output: 100 },
  { id: 'enterprise', name: '企业API', input: 5000, output: 5000 },
];

Page({
  data: {
    scenes: SCENES,
    activeScene: 'chat',
    customInput: '',
    customOutput: '',
    useCustom: false,
    results: [],
    filteredResults: [],
    calcSearch: '',
    activeProvider: 'all',
    providers: [
      { id: 'all', label: '全部' },
      { id: 'Anthropic', label: 'Anthropic' },
      { id: 'OpenAI', label: 'OpenAI' },
      { id: 'Google', label: 'Google' },
      { id: 'DeepSeek', label: 'DeepSeek' },
      { id: '智谱', label: '智谱' },
      { id: '月之暗面', label: 'Kimi' },
      { id: '阿里', label: '通义' },
      { id: '国产', label: '其他国产' },
    ],
    sortBy: 'cost',
    region: 'all',
    regionCountTotal: 0,
    regionCountCN: 0,
    sortOrder: 'asc',
    currentInput: 0,
    currentOutput: 0,
  },

  onLoad: function () {
    this.setData({ region: 'all' });
    var app = getApp();
    if (app.globalData && app.globalData.cloudRankings) rankings = app.globalData.cloudRankings;
    ALL_MODELS = getAllPricedModels();
    this.calculate(SCENES[0].input, SCENES[0].output);
  },

  // 云端数据晚到：重建价格表并按当前用量重算
  onCloudDataReady: function () {
    var app = getApp();
    if (!app.globalData || !app.globalData.cloudRankings) return;
    if (rankings === app.globalData.cloudRankings) return;
    rankings = app.globalData.cloudRankings;
    ALL_MODELS = getAllPricedModels();
    // 用户可能只填一边（另一边为 0），也可能清空了两边；不要用 || 回退成默认值
    if (this.data.currentInput || this.data.currentOutput) {
      this.calculate(this.data.currentInput, this.data.currentOutput);
    }
  },

  onSceneTap: function (e) {
    var id = e.currentTarget.dataset.id;
    var scene = SCENES.find(function (s) { return s.id === id; });
    if (!scene) return;
    this.setData({ activeScene: id, useCustom: false, customInput: '', customOutput: '' });
    this.calculate(scene.input, scene.output);
  },

  onCustomInput: function (e) {
    this.setData({ customInput: e.detail.value, useCustom: true, activeScene: '' });
    this.calculateFromCustom();
  },

  onCustomOutput: function (e) {
    this.setData({ customOutput: e.detail.value, useCustom: true, activeScene: '' });
    this.calculateFromCustom();
  },

  calculateFromCustom: function () {
    var input = parseInt(this.data.customInput) || 0;
    var output = parseInt(this.data.customOutput) || 0;
    if (input > 0 || output > 0) {
      // 允许只填一边：另一边按 0 计算，避免结果停留在上一次用量
      this.calculate(input, output);
    } else {
      this.setData({ results: [], filteredResults: [], currentInput: 0, currentOutput: 0 });
    }
  },

  // inputTokens/outputTokens 的单位是「万 token」（界面与场景预设一致）。
  // 单价是美元/百万 token：万数 × 10000 / 1e6 = 万数 / 100
  calculate: function (inputTokens, outputTokens) {
    var that = this;
    var region = this.data.region;
    var all = ALL_MODELS;
    var counts = regionUtil.counts(all);
    var models = regionUtil.filter(all, region);
    var rate = (rankings && rankings.exchangeRate) ? rankings.exchangeRate : 7.2;
    var results = models.map(function (m) {
      var costUSD = (inputTokens / 100) * m.inputPrice + (outputTokens / 100) * m.outputPrice;
      var costCNY = (region === 'cn' && m.currency === 'CNY')
        ? (inputTokens / 100) * (m.inputCNY || 0) + (outputTokens / 100) * (m.outputCNY || 0)
        : costUSD * rate;
      costUSD = Math.round(costUSD * 100) / 100;
      costCNY = Math.round(costCNY * 100) / 100;
      return {
        name: m.name,
        displayName: m.displayName || m.name,
        provider: m.provider || '',
        providerRaw: m.providerRaw || '',
        inputPrice: m.inputPrice,
        outputPrice: m.outputPrice,
        monthlyCostUSD: costUSD,
        monthlyCostCNY: costCNY,
        monthlyCost: region === 'cn' ? costCNY : costUSD,
        currency: region === 'cn' ? 'CNY' : 'USD',
        source: m.source || '',
        elo: m.elo,
      };
    });
    this.setData({ results: results, currentInput: inputTokens, currentOutput: outputTokens, regionCountTotal: counts.total, regionCountCN: counts.domestic });
    this.applySort();
  },

  toggleSort: function () {
    this.setData({ sortOrder: this.data.sortOrder === 'asc' ? 'desc' : 'asc' });
    this.applySort();
  },

  switchSortBy: function (e) {
    this.setData({ sortBy: e.currentTarget.dataset.sort });
    this.applySort();
  },

  applySort: function () {
    var results = this.data.results.slice();
    var sortBy = this.data.sortBy;
    var order = this.data.sortOrder;
    results.sort(function (a, b) {
      var va = sortBy === 'cost' ? a.monthlyCost : a.elo;
      var vb = sortBy === 'cost' ? b.monthlyCost : b.elo;
      return order === 'asc' ? va - vb : vb - va;
    });
    var maxVal = results.length > 0 ? Math.max.apply(null, results.map(function (r) { return sortBy === 'cost' ? r.monthlyCost : r.elo; })) : 1;
    results.forEach(function (r) {
      var val = sortBy === 'cost' ? r.monthlyCost : r.elo;
      r.barWidth = maxVal > 0 ? (val / maxVal) * 100 : 0;
    });
    this.setData({ results: results });
    this.applyCalcSearch();
  },

  onCalcSearch: function (e) {
    this.setData({ calcSearch: (e.detail.value || '').toLowerCase().trim() });
    this.applyCalcSearch();
  },

  onCalcSearchClear: function () {
    this.setData({ calcSearch: '' });
    this.applyCalcSearch();
  },

  onRegionToggle: function (e) {
    var v = regionUtil.normalize(e.detail.value);
    regionUtil.save(v);
    this.setData({ region: v, activeProvider: 'all' });
    if (this.data.useCustom) this.calculateFromCustom();
    else {
      var scene = null;
      SCENES.forEach(function (s) { if (s.id === this.data.activeScene) scene = s; });
      if (scene) this.calculate(scene.input, scene.output);
    }
  },

  onViewAll: function () {
    regionUtil.save('all');
    this.setData({ region: 'all', activeProvider: 'all' });
    if (this.data.useCustom) this.calculateFromCustom();
    else {
      var scene = null;
      SCENES.forEach(function (s) { if (s.id === this.data.activeScene) scene = s; });
      if (scene) this.calculate(scene.input, scene.output);
    }
  },

  onProviderFilter: function (e) {
    if (this.data.region === 'cn') return;
    this.setData({ activeProvider: e.currentTarget.dataset.provider });
    this.applyCalcSearch();
  },

  applyCalcSearch: function () {
    var results = this.data.results;
    var search = this.data.calcSearch;
    var provider = this.data.activeProvider;

    var filtered = results;
    if (provider !== 'all') {
      if (provider === '国产') {
        // 统一走 model-meta 白名单（raw provider 优先，名称兜底）
        filtered = filtered.filter(function (r) { return meta.isDomestic(r.providerRaw, r.name); });
      } else {
        filtered = filtered.filter(function (r) {
          return (r.provider || '').indexOf(provider) >= 0 || (r.providerRaw || '').toLowerCase() === provider.toLowerCase();
        });
      }
    }
    if (search) {
      filtered = filtered.filter(function (r) {
        return (r.displayName || '').toLowerCase().indexOf(search) >= 0 ||
               (r.provider || '').toLowerCase().indexOf(search) >= 0 ||
               (r.name || '').toLowerCase().indexOf(search) >= 0;
      });
    }
    this.setData({ filteredResults: filtered });
  },

  onResultTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;

    // 记录这次计算，便于在「我的」里复用参数
    var all = (this.data.results || []);
    var hit = null;
    for (var i = 0; i < all.length; i++) { if (all[i].name === name) { hit = all[i]; break; } }
    if (hit) {
      // 记录存绝对 token 数；展示层统一换算成「万」
      store.addCalcRecord({
        model: name,
        displayName: hit.displayName,
        inputTokens: Math.round(this.data.currentInput * 10000),
        outputTokens: Math.round(this.data.currentOutput * 10000),
        costCNY: hit.monthlyCostCNY,
        at: Date.now(),
      });
    }

    wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(name) });
  },
});
