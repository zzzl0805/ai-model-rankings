// package-radar/pages/radar/radar.js — 开源雷达（v1.18 每日更新）
'use strict';

var util = require('../../utils/radar.js');
var meta = require('../../../utils/model-meta.js');

function decorate(items, categories) {
  return (items || []).map(function (it) {
    return {
      id: it.id,
      fullName: meta.normalizeGPTDisplay(it.fullName),
      owner: it.owner,
      name: meta.normalizeGPTDisplay(it.name),
      url: it.url,
      stars: it.stars,
      forks: it.forks,
      languageText: it.language || '未知',
      licenseText: it.license || '未标注',
      pushedText: util.formatDate(it.pushedAt),
      createdText: util.formatDate(it.createdAt),
      category: it.category,
      categoryName: meta.normalizeGPTDisplay(util.categoryName(categories, it.category)),
      noteZh: meta.normalizeGPTDisplay(it.noteZh),
      introText: meta.normalizeGPTDisplay(it.introZh || it.noteZh || ''),
      starText: util.formatStars(it.stars),
      forkText: util.formatStars(it.forks),
    };
  });
}

Page({
  data: {
    updated: '',
    sourceLabel: '本地快照',
    stale: false,
    staleText: '',
    contentMismatch: false,
    disabled: false,
    contentReviewedAt: '',
    categories: [],
    items: [],
    filtered: [],
    total: 0,
    count: 0,
    category: 'all',
    minStars: 0,
    sortKey: 'stars',
    query: '',
    starOptions: [{ value: 0, label: '不限' }],
    sheetItem: null,
    copyFallback: '',
    dataError: '',
  },

  onLoad: function () {
    var raw;
    try {
      raw = require('../../data/radar.js');
    } catch (e) {
      this.setData({ dataError: '本地快照缺失，请重新发布版本。' });
      return;
    }
    this.localRadar = raw;
    this.localHash = raw.contentHash || '';
    this.applySource('local', raw);
    this.tryCloud();
  },

  onShow: function () {
    if (this.localRadar) this.tryCloud();
  },

  onCloudDataReady: function () {
    this.tryCloud();
  },

  tryCloud: function () {
    var app = getApp();
    var cloud = app && app.globalData && app.globalData.cloudRankings
      ? app.globalData.cloudRankings.radar
      : null;
    if (!cloud) return;
    var key = [cloud.revision || '', cloud.updated || '', cloud.contentHash || '', cloud.enabled === false ? '0' : '1'].join('|');
    if (key === this._cloudKey) return;
    this._cloudKey = key;

    if (cloud.enabled === false) {
      this.setData({ disabled: true, contentMismatch: false });
      this.applySource('disabled', this.localRadar);
      return;
    }
    if (this.localHash && String(cloud.contentHash || '') !== String(this.localHash)) {
      this.setData({ disabled: false, contentMismatch: true });
      this.applySource('local', this.localRadar);
      return;
    }
    var pick = util.pickSource(this.localRadar, cloud);
    this.setData({ disabled: false, contentMismatch: false });
    this.applySource(pick.source, pick.radar);
  },

  applySource: function (source, radar) {
    if (!radar || !Array.isArray(radar.items)) return;
    var categories = (radar.categories || this.data.categories || []).map(function (c) {
      return Object.assign({}, c, { name: meta.normalizeGPTDisplay(c.name), desc: meta.normalizeGPTDisplay(c.desc) });
    });
    var items = decorate(radar.items, categories);
    var stale = util.isRadarStale(radar);
    var updated = radar.updated || '';
    var sourceLabel = source === 'disabled' ? '云端雷达已停用'
      : source === 'cloud' ? '在线数据' : '本地快照';
    var staleText = '';
    if (source === 'disabled') {
      staleText = '云端雷达已停用，使用本地快照 · ' + updated;
    } else if (stale) {
      staleText = source === 'local'
        ? '本地快照可能落后：' + updated
        : '数据延迟：当前为 ' + updated + ' 缓存，最新同步未完成';
    }
    this.setData({
      updated: updated,
      sourceLabel: sourceLabel,
      stale: stale,
      staleText: staleText,
      contentReviewedAt: radar.contentReviewedAt || this.data.contentReviewedAt || '',
      categories: categories,
      items: items,
      total: items.length,
    });
    this.apply();
  },

  apply: function () {
    var catItems = util.filterItems(this.data.items, { category: this.data.category });
    var starOptions = util.starThresholds(catItems);
    var minStars = this.data.minStars;
    var exists = false;
    for (var i = 0; i < starOptions.length; i++) {
      if (starOptions[i].value === minStars) exists = true;
    }
    if (!exists) minStars = 0;
    var filtered = util.apply(this.data.items, {
      category: this.data.category,
      minStars: minStars,
      sortKey: this.data.sortKey,
      query: this.data.query,
    });
    this.setData({
      filtered: filtered,
      count: filtered.length,
      starOptions: starOptions,
      minStars: minStars,
    });
  },

  onCategory: function (e) {
    this.setData({ category: e.currentTarget.dataset.id || 'all' });
    this.apply();
  },

  onStar: function (e) {
    this.setData({ minStars: Number(e.currentTarget.dataset.value) || 0 });
    this.apply();
  },

  onSort: function (e) {
    this.setData({ sortKey: e.currentTarget.dataset.key || 'stars' });
    this.apply();
  },

  onSearchInput: function (e) {
    this.setData({ query: e.detail.value || '' });
    this.apply();
  },

  onSearchClear: function () {
    this.setData({ query: '' });
    this.apply();
  },

  onReset: function () {
    this.setData({
      category: 'all',
      minStars: 0,
      sortKey: 'stars',
      query: '',
      sheetItem: null,
      copyFallback: '',
    });
    this.apply();
  },

  onRowTap: function (e) {
    var key = e.currentTarget.dataset.key;
    var items = this.data.items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].fullName === key) {
        this.setData({ sheetItem: items[i], copyFallback: '' });
        return;
      }
    }
  },

  closeSheet: function () {
    this.setData({ sheetItem: null, copyFallback: '' });
  },

  noop: function () {},

  onCopy: function () {
    var item = this.data.sheetItem;
    if (!item || !item.url) return;
    var that = this;
    wx.setClipboardData({
      data: item.url,
      success: function () {
        that.setData({ copyFallback: '' });
        wx.showToast({ title: '已复制仓库地址', icon: 'none' });
      },
      fail: function () {
        that.setData({ copyFallback: item.url });
      },
    });
  },

  onShareAppMessage: function () {
    return {
      title: '开源雷达 · GitHub 公开仓库 Star 查询',
      path: '/package-radar/pages/radar/radar',
    };
  },
});
