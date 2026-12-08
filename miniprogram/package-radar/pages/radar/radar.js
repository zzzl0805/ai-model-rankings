// package-radar/pages/radar/radar.js — 开源雷达（静态快照，v1.17 lean）
'use strict';

var util = require('../../utils/radar.js');

function decorate(items, categories) {
  return (items || []).map(function (it) {
    return {
      id: it.id,
      fullName: it.fullName,
      owner: it.owner,
      name: it.name,
      url: it.url,
      stars: it.stars,
      forks: it.forks,
      languageText: it.language || '未知',
      licenseText: it.license || '未标注',
      pushedText: util.formatDate(it.pushedAt),
      createdText: util.formatDate(it.createdAt),
      category: it.category,
      categoryName: util.categoryName(categories, it.category),
      noteZh: it.noteZh,
      starText: util.formatStars(it.stars),
      forkText: util.formatStars(it.forks),
    };
  });
}

Page({
  data: {
    updated: '',
    sourceLabel: '本地快照',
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
    var categories = raw.categories || [];
    var items = decorate(raw.items || [], categories);
    this.setData({
      updated: raw.updated || '',
      categories: categories,
      items: items,
      total: items.length,
      starOptions: util.starThresholds(items),
    });
    this.apply();
  },

  apply: function () {
    // Star 档位跟随当前分类重算，避免“该分类下所有档位都等于全集”的死选项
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
